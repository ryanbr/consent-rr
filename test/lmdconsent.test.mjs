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
        assert.equal(versions.lmdconsent, '1.0.3');
    });

    it('writes a refusal the page reads off the cookie, on their event', async ( ) => {
        const { w, logs } = await open('lmdconsent-reject.js', { body: script(NOUVELOBS) });
        const html = w.document.documentElement;
        assert.ok(html.classList.contains('cmp-refused-mediaPlatforms'));
        assert.equal(html.classList.contains('cmp-not-defined'), false);
        const record = JSON.parse(decodeURIComponent(/lmd_consent=([^;]+)/.exec(w.document.cookie)[1]));
        assert.deepEqual(record.purposes, { ads: false, analytics: false, personalization: false,
            mediaPlatforms: false, social: false });
        assert.match(logs.join('\n'), /lmdconsent-reject .* mediaPlatforms=false social=false optoutAnalytics=true cookie=written/);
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

    // Tags as the titles park them, below the tag in the body.
    const PARKED =
        '<script type="text/plain" data-gdpr-purposes="essential" data-gdpr-src="https://example.org/essential.js"></' + 'script>' +
        '<script type="text/plain" data-gdpr-purposes="ads" data-gdpr-src="https://example.org/ads.js"' +
        ' data-gdpr-no-consent-src="https://example.org/no-consent.js"></' + 'script>' +
        '<script type="text/plain" data-gdpr-purposes="mediaPlatforms" data-gdpr-src="https://example.org/video.js"></' + 'script>' +
        '<script type="text/plain" data-gdpr-purposes="social" data-gdpr-inline>window.SOCIAL = 1;</' + 'script>' +
        '<script type="text/plain" data-gdpr-purposes="social" data-gdpr-src="https://www.googletagmanager.com/gtag/js?id=G-1"></' + 'script>' +
        script('window.SEEN_SRC = []; document.addEventListener("gdprConsentGiven", () => {' +
            ' SEEN_SRC = [ ...document.querySelectorAll("script[src]") ].map(n => n.getAttribute("src")); });');
    const srcs = w => [ ...w.document.querySelectorAll('script[src]') ].map(n => n.getAttribute('src'));

    it('frees what theirs frees for a refusal: essential, and the no-consent stand-ins', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', { body: PARKED });
        assert.deepEqual(srcs(w), [ 'https://example.org/essential.js', 'https://example.org/no-consent.js' ]);
        assert.equal(w.document.querySelector('[data-gdpr-purposes="essential"]').type, 'text/javascript');
        assert.equal(w.SOCIAL, undefined);
        assert.deepEqual([ ...w.SEEN_SRC ], srcs(w));
    });

    it('frees the embeds under reject-unblock, runs their inline, and not gtag', async ( ) => {
        const { w } = await open('lmdconsent-reject-unblock.js', { body: PARKED });
        assert.deepEqual(srcs(w), [ 'https://example.org/essential.js', 'https://example.org/no-consent.js',
            'https://example.org/video.js' ]);
        assert.equal(w.SOCIAL, 1);
        assert.ok(w.document.querySelector('[data-gdpr-src*="googletagmanager"]'));
    });

    it('frees a parked script and nothing else carrying the marker', async ( ) => {
        const { w } = await open('lmdconsent-reject.js', {
            body: '<img data-gdpr-purposes="essential" data-gdpr-src="https://tracker.example/p.gif">',
        });
        assert.equal(w.document.querySelector('img').hasAttribute('src'), false);
    });

    // Their own reading of it, as Le Monde's bundle and their CMP both have
    // it: optout when opted out, else optin on analytics, else exempt.
    const MEASURE =
        'window.MEASURE = function() {' +
        '  const m = document.cookie.match(/(^|;)\\s*lmd_consent=([^;]+)/);' +
        '  const fromCookie = m ? JSON.parse(decodeURIComponent(m[2])).optoutAnalytics : false;' +
        '  const api = gdpr.getOptoutAnalytics();' +
        '  return [ fromCookie, api ].map(o => o === true ? "optout" : "exempt");' +
        '};' +
        'window.DETAIL = null; document.addEventListener("gdprConsentGiven", e => { DETAIL = e.detail.optoutAnalytics; });';

    it('opts out of their consent-exempt measurement, everywhere it is read', async ( ) => {
        for ( const name of [ 'lmdconsent-reject.js', 'lmdconsent-reject-unblock.js' ] ) {
            const { w, logs } = await open(name, { body: script(MEASURE) });
            assert.deepEqual([ ...w.MEASURE() ], [ 'optout', 'optout' ], name);
            assert.equal(w.DETAIL, true, name);
            assert.match(logs.join('\n'), / optoutAnalytics=true /, name);
        }
    });

    it('answers setOptoutAnalytics with a promise', async ( ) => {
        const { w } = await open('lmdconsent-reject.js');
        assert.equal(typeof w.gdpr.setOptoutAnalytics(true).then, 'function');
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
