/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { filtersText, loadResources, versions } from './helpers.mjs';

// nouvelobs.com's own inline reader, cut to one purpose: it parses
// lmd_consent out of document.cookie and sets classes on <html>, on every
// gdprConsentGiven at document.
const NOUVELOBS =
    'function getPurposes() {' +
    '  const cs = RegExp("lmd_consent=[^;]+").exec(document.cookie);' +
    '  if (cs) { try { const cc = JSON.parse(decodeURIComponent(cs.toString().replace(/^[^=]+./, "")));' +
    '    if (cc.purposes) { return cc.purposes; } } catch (e) { return false; } }' +
    '  return false;' +
    '}' +
    'document.addEventListener("gdprConsentGiven", function() {' +
    '  const p = getPurposes();' +
    '  const html = document.documentElement;' +
    '  html.classList.toggle("cmp-not-defined", !p);' +
    '  html.classList.add(p && p.mediaPlatforms ? "cmp-allowed-mediaPlatforms" : "cmp-refused-mediaPlatforms");' +
    '});';

// telerama.fr's: the purposes off the event itself.
const TELERAMA =
    'window.GOT = [];' +
    'document.addEventListener("gdprConsentGiven", function(event) {' +
    '  GOT.push({ target: event.target === document, ads: event.purposes.ads, detail: event.detail.purposes.social });' +
    '});';

// The IAB stub their tcfv2-stub.min.js is: it queues, and answers a call with
// no arguments with its queue.
const STUB =
    'window.QUEUE = [];' +
    'window.__tcfapi = function() { if (!arguments.length) { return QUEUE; } QUEUE.push([].slice.call(arguments)); };' +
    'window.PINGED = []; __tcfapi("addEventListener", 2, function(d, ok) { PINGED.push(d, ok); });';

let resources;

before(async ( ) => {
    resources = await loadResources();
});

const script = code => '<script>' + code + '</' + 'script>';

// The resource inline in <head>, as a scriptlet runs, then the page's own
// config as every title sets it - a var, below the resource - and the page's
// scripts in the body: the document is still arriving when it runs.
const open = async (name, { head = '', body = '', config = '{}', url = 'https://www.nouvelobs.com/' } = {}) => {
    const logs = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('info', line => logs.push(line));
    const dom = new JSDOM('<!DOCTYPE html><html><head>' + head +
        script(resources.get(name)) + script('var GDPR_CONFIG = ' + config + ';') +
        '</head><body><p>x</p>' + body + '</body></html>',
        { url, runScripts: 'dangerously', virtualConsole });
    if ( dom.window.document.readyState !== 'complete' ) {
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
    }
    return { w: dom.window, logs };
};

describe('lmdconsent', ( ) => {
    it('is in the filter list for all six titles and has a version', ( ) => {
        assert.match(filtersText, /^\|\|cmp\.lemonde\.fr\/js\/lemonde\*\.min\.js\$script,redirect=lmdconsent-reject\.js$/m);
        for ( const host of [ 'telerama.fr/js/telerama', 'courrierinternational.com/js/courrier',
            'lavie.fr/js/mp', 'nouvelobs.com/js/nouvelobs', 'huffingtonpost.fr/js/huffpost' ] ) {
            assert.ok(filtersText.includes('||cmp.' + host + '.min.js$script,redirect=lmdconsent-reject.js\n'), host);
        }
        assert.equal(versions.lmdconsent, '1.0.1');
    });

    it('writes a refusal the page reads off the cookie, on their event', async ( ) => {
        const { w, logs } = await open('lmdconsent-reject.js', { body: script(NOUVELOBS) });
        const html = w.document.documentElement;
        assert.ok(html.classList.contains('cmp-refused-mediaPlatforms'));
        assert.equal(html.classList.contains('cmp-not-defined'), false);
        const record = JSON.parse(decodeURIComponent(/lmd_consent=([^;]+)/.exec(w.document.cookie)[1]));
        assert.deepEqual(record.purposes, { ads: false, analytics: false, personalization: false,
            mediaPlatforms: false, social: false });
        assert.match(logs.join('\n'), /lmdconsent-reject .* mediaPlatforms=false social=false cookie=written/);
    });

    it('clears an earlier consent kept on the host alone', async ( ) => {
        const accepted = encodeURIComponent(JSON.stringify({ purposes: { ads: true, mediaPlatforms: true } }));
        const { w, logs } = await open('lmdconsent-reject.js', {
            head: script('document.cookie = "lmd_consent=' + accepted + '; Path=/";'),
            body: script(NOUVELOBS),
        });
        assert.equal(w.document.cookie.split('lmd_consent=').length, 2);
        assert.ok(w.document.documentElement.classList.contains('cmp-refused-mediaPlatforms'));
        assert.match(logs.join('\n'), /cookie=written/);
    });

    it('says failed when the write does not hold, past a copy already there', async ( ) => {
        const { logs } = await open('lmdconsent-reject.js', {
            url: 'https://www.nouvelobs.com/',
            head: script('document.cookie = "lmd_consent=old; Path=/; Domain=nouvelobs.com";' +
                'const d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");' +
                'Object.defineProperty(document, "cookie", { get: () => d.get.call(document), set: () => {} });'),
        });
        assert.match(logs.join('\n'), /cookie=failed/);
    });

    it('turns the embeds on and nothing else, as reject-unblock', async ( ) => {
        const { w } = await open('lmdconsent-reject-unblock.js', { body: script(NOUVELOBS) });
        assert.ok(w.document.documentElement.classList.contains('cmp-allowed-mediaPlatforms'));
        assert.deepEqual(JSON.parse(JSON.stringify(w.gdpr.getPurposes())), { ads: false, analytics: false, personalization: false,
            mediaPlatforms: true, social: true });
    });

    it('sends gdprConsentGiven at document to a listener below the tag', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', { body: script(TELERAMA), url: 'https://www.telerama.fr/' });
        assert.deepEqual(JSON.parse(JSON.stringify(w.GOT)), [ { target: true, ads: false, detail: false } ]);
        assert.equal(w.gdprConsentGiven, true);
    });

    it('sends it once for a second run', async ( ) => {
        const twice = script(resources.get('lmdconsent-reject.js'));
        const { w } = await open('lmdconsent-reject.js', { head: script(TELERAMA), body: twice });
        assert.equal(w.GOT.length, 1);
    });

    it('answers what their tcf stub queued, with their own refusal', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', { head: script(STUB) });
        const [ data, ok ] = w.PINGED;
        assert.equal(ok, true);
        assert.equal(data.cmpId, 371);
        assert.equal(data.tcString, 'CPZe57IPZe57IFzABCFRBdCgAAAAAAAAAAAAAAAAAAAA');
        assert.deepEqual({ ...data.purpose.consents }, {});
        assert.equal(data.gdprApplies, true);
        assert.equal(data.publisherCC, 'AA');
    });

    it('takes __tcfapi back from a stub set up below it, with what it queued', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', { body: script(STUB) });
        assert.equal(w.PINGED[0].cmpId, 371);
        let answered = null;
        w.__tcfapi('ping', 2, data => { answered = data.cmpId; });
        assert.equal(answered, 371);
    });

    it('keeps its api off an element named gdpr, and honours a cookie prefix', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', {
            head: '<div id="gdpr"></div>', config: '{ cookiePrefix: "pre_" }',
        });
        assert.equal(typeof w.gdpr.hasConsent, 'function');
        assert.equal(w.gdpr.hasConsent(), true);
        assert.match(w.document.cookie, /(?:^|; )pre_lmd_consent=/);
    });
});
