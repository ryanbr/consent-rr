/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    extra/datadome.js is not a cookie-consent resource and is not built into
    dist/, so it is read from extra/ - but still through parseResources, so
    the uBO line rules that drop the header are exercised the way they ship.

    Every expectation was read off one build: js.datadome.co/tags.js,
    149075 bytes, version 5.12.0. See extra/datadome.md.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { parseResources, settle } from './helpers.mjs';

const HERE = path.join(import.meta.dirname, '..', 'extra', 'datadome.js');
let code = '';

before(async ( ) => {
    code = parseResources(await fs.readFile(HERE, 'utf8')).get('datadome.js');
    assert.ok(typeof code === 'string' && code.length !== 0);
});

const boot = (options = {}) => new JSDOM(
    '<!DOCTYPE html><html><head>' + (options.before || '') +
    '<script>' + code + '</script>' + (options.after || '') +
    '</head><body>' + (options.body || '<p id="content">x</p>') +
    '</body></html>',
    {
        runScripts: 'dangerously',
        url: options.url || 'https://shop.example.com/cart',
        virtualConsole: new VirtualConsole(),
    }
);
const win = (options = {}) => boot(options).window;

/******************************************************************************/

describe('datadome, the surface it publishes', ( ) => {

    it('publishes an EMPTY tag object, because theirs is empty', ( ) => {
        // Their bundle returns the module registry R and never puts a
        // property on it, so a page cannot be calling a method on it.
        const w = win();
        assert.equal(typeof w.DataDomeJsTag, 'object');
        assert.equal(Object.keys(w.DataDomeJsTag).length, 0);
    });

    it('publishes their options, every default at their value', ( ) => {
        const w = win();
        const o = w.dataDomeOptions;
        assert.equal(o.version, '5.12.0');
        assert.equal(o.endpoint, 'https://api-js.datadome.co/js/');
        assert.equal(o.collectionEnabled, true);
        assert.equal(o.eventsTrackingEnabled, true);
        assert.equal(o.overrideAbortFetch, true);
        assert.equal(o.abortAsyncOnChallengeDisplay, true);
        assert.equal(o.ddResponsePage, 'origin');
        assert.equal(o.ddCookieSessionName, 'ddSession');
        assert.equal(o.exposeCaptchaFunction, false);
        assert.equal(o.enableTagEvents, false);
        assert.equal(o.sessionByHeader, false);
        assert.equal(o.enableServiceWorkerPlugin, false);
        assert.equal(o.profiling, 0);
        assert.equal(o.customParam, null);
        assert.equal(o.challengeRoot, null);
        assert.equal(o.dryRun.length, 0);
        // Their two url-pattern defaults.
        assert.equal(o.ajaxListenerPath[0].url, 'shop.example.com');
        assert.equal(o.ajaxListenerPathExclusion[0].url,
            'https://www.google-analytics.com');
        assert.equal(o.collectionPath[0].url, '*');
        assert.equal(o.collectionPathExclusion, null);
    });

    it('takes the page ddoptions over the defaults, and keeps check', ( ) => {
        const w = win({ before: '<script>window.ddjskey = "ABCDEF";' +
            'window.ddoptions = { enableTagEvents: true,' +
            ' ddCookieSessionName: "mySession", withCredentials: true };' +
            '</script>' });
        assert.equal(w.dataDomeOptions.enableTagEvents, true);
        assert.equal(w.dataDomeOptions.withCredentials, true);
        // ddCookieSessionName is NOT one a page may set: their check()
        // reads cookieName and prefixes it. This assertion used to expect
        // "mySession" through, which was this file misreading their api.
        assert.equal(w.dataDomeOptions.ddCookieSessionName, 'ddSession');
        // Theirs leaves check() on the object for a later reconfigure.
        assert.equal(typeof w.dataDomeOptions.check, 'function');
        w.dataDomeOptions.check({ dryRun: [ 1 ] });
        assert.equal(w.dataDomeOptions.dryRun.length, 1);
    });

    it('takes the four option names theirs stores under another', ( ) => {
        // check() reads 31 names and four are renamed, so a loop over the
        // fields the object already has drops every one of them. cookieName
        // is prefixed rather than aliased - theirs builds
        // "ddSession_" + value - and that prefix is why the clearing
        // spares anything starting ddSession.
        const w = win({ before: '<script>window.ddoptions = {' +
            ' abortAsyncOnCaptchaDisplay: false,' +
            ' cookieName: "shop", responsePage: "custom", sfcc: true' +
            '};</script>' });
        const o = w.dataDomeOptions;
        assert.equal(o.abortAsyncOnChallengeDisplay, false);
        assert.equal(o.ddCookieSessionName, 'ddSession_shop');
        assert.equal(o.ddResponsePage, 'custom');
        assert.equal(o.isSalesforce, true);
        // An empty cookieName is theirs to ignore: null!=t.cookieName
        // AND ""!=t.cookieName.
        const empty = win({ before: '<script>window.ddoptions =' +
            ' { cookieName: "" };</script>' });
        assert.equal(empty.dataDomeOptions.ddCookieSessionName, 'ddSession');
    });

    it('takes debug and testingMode, which their H() never sets', ( ) => {
        // Both are read off window.dataDomeOptions by their own code -
        // the logger and the testJsData path - and copied by check(),
        // but H() does not initialise either, so they are absent until a
        // page asks.
        const off = win();
        assert.equal(off.dataDomeOptions.debug, undefined);
        assert.equal(off.dataDomeOptions.testingMode, undefined);
        assert.equal('debug' in off.dataDomeOptions, false);
        const on = win({ before: '<script>window.ddoptions =' +
            ' { debug: true, testingMode: true };</script>' });
        assert.equal(on.dataDomeOptions.debug, true);
        assert.equal(on.dataDomeOptions.testingMode, true);
    });

    it('ignores the two their check does not let a page set', ( ) => {
        // collectionEnabled is derived - this.collectionEnabled =
        // b(this.collectionPath, ...) - and version is the tag's own.
        const w = win({ before: '<script>window.ddoptions = {' +
            ' collectionEnabled: false, version: "0.0.1" };</script>' });
        assert.equal(w.dataDomeOptions.collectionEnabled, true);
        assert.equal(w.dataDomeOptions.version, '5.12.0');
    });

    it('takes a false, a zero and an empty string, as null != t.x does',
    ( ) => {
        const w = win({ before: '<script>window.ddoptions = {' +
            ' eventsTrackingEnabled: false, profiling: 0,' +
            ' challengeLanguage: "", patternToRemoveFromReferrerUrl: null' +
            '};</script>' });
        const o = w.dataDomeOptions;
        assert.equal(o.eventsTrackingEnabled, false);
        assert.equal(o.profiling, 0);
        assert.equal(o.challengeLanguage, '');
        // null is theirs to skip, so the default survives it.
        assert.equal(o.patternToRemoveFromReferrerUrl, null);
    });

    it('derives the endpoint off the tag src, as their check does', ( ) => {
        // Their rule: a src under js.datadome.co answers api-js, and any
        // other host turns its own /tags.js into /js/. An inline script
        // has no src, so currentScript is shadowed to exercise it - that
        // branch is unreachable in this harness otherwise, and a mutation
        // of it survived until this was written.
        const firstParty = win({ before: '<script>' +
            'Object.defineProperty(document, "currentScript", {' +
            '  get: function() {' +
            '    return { src: "https://dd.example.com/tags.js" }; } });' +
            'window.ddoptions = {};</script>' });
        assert.equal(firstParty.dataDomeOptions.endpoint,
            'https://dd.example.com/js/');
        // Their own host answers their collection endpoint.
        const theirs = win({ before: '<script>' +
            'Object.defineProperty(document, "currentScript", {' +
            '  get: function() {' +
            '    return { src: "https://js.datadome.co/tags.js" }; } });' +
            'window.ddoptions = {};</script>' });
        assert.equal(theirs.dataDomeOptions.endpoint,
            'https://api-js.datadome.co/js/');
        // And a page naming one keeps it.
        const given = win({ before: '<script>window.ddoptions = {' +
            ' endpoint: "https://dd.example.com/js/" };</script>' });
        assert.equal(given.dataDomeOptions.endpoint,
            'https://dd.example.com/js/');
    });

    it('derives it for each first-party host that is known', ( ) => {
        // dd.g2.com, dd.reuters.com and dd.viator.com all serve the same
        // bytes as js.datadome.co, so the host the tag came from is the
        // only thing that moves the endpoint.
        for ( const host of [ 'dd.g2.com', 'dd.reuters.com', 'dd.viator.com' ] ) {
            const w = win({ before: '<script>' +
                'Object.defineProperty(document, "currentScript", {' +
                '  get: function() { return { src:' +
                '    "https://' + host + '/tags.js" }; } });' +
                'window.ddoptions = {};</script>' });
            assert.equal(w.dataDomeOptions.endpoint,
                'https://' + host + '/js/', host);
        }
    });

    it('drops ajaxListenerPath on a captcha page, as theirs does', ( ) => {
        // ddCaptchaOptions is the marker for their own challenge page.
        const w = win({ before: '<script>window.ddCaptchaOptions = {};' +
            'window.ddoptions = {};</script>' });
        assert.equal(w.dataDomeOptions.ajaxListenerPath, null);
    });

    it('publishes the flags their own code sets', ( ) => {
        const w = win();
        assert.equal(w.dataDomeProcessed, true);
        assert.equal(w.DataDomeCaptchaDisplayed, false);
        assert.equal(w.DataDomeResponseDisplayed, false);
        assert.equal(w.DataDomeServiceWorkerConnected, false);
        assert.equal(w.ddShouldSkipFingerPrintReq, true);
        assert.equal(w.ddSbh, false);
    });

});

describe('datadome, what a person must not lose', ( ) => {

    const seeded = {
        before: '<script>' +
            'document.cookie = "datadome=PASSEDCHALLENGETOKEN; path=/";' +
            'document.cookie = "ddSession_shop=sessionpass; path=/";' +
            'sessionStorage.setItem("ddOriginalReferrer", "https://x/");' +
            'sessionStorage.setItem("ddCookieCandidateDomain", ".example.com");' +
            'sessionStorage.setItem("keepme", "keep");' +
            '</script>',
    };

    it('never assigns document.cookie at all', ( ) => {
        // The guarantee is structural, not an allow-list. Their only
        // cookies are the datadome verdict and ddSession_<name> under
        // sessionByHeader, and both are a person's pass - so there is
        // nothing of theirs to clear and no reason to hold the pen.
        const dom = new JSDOM(
            '<!DOCTYPE html><html><head>' +
            '<script>window.wrote = [];' +
            'var real = Object.getOwnPropertyDescriptor(' +
            '  Document.prototype, "cookie");' +
            'Object.defineProperty(document, "cookie", {' +
            '  get: function() { return real.get.call(document); },' +
            '  set: function(v) { window.wrote.push(v);' +
            '    real.set.call(document, v); } });' +
            '</script>' + seeded.before +
            '<script>' + code + '</script></head><body></body></html>',
            { runScripts: 'dangerously', url: 'https://shop.example.com/cart',
              virtualConsole: new VirtualConsole() });
        const w = dom.window;
        // Only the fixture's own two writes, none from the resource.
        assert.equal(w.wrote.length, 2, w.wrote.join(' | '));
        assert.ok(w.wrote.every(v => v.startsWith('datadome=') ||
            v.startsWith('ddSession_')), w.wrote.join(' | '));
    });

    it('leaves the datadome cookie and the session one as found', ( ) => {
        const w = win(seeded);
        const held = String(w.document.cookie);
        assert.ok(held.includes('datadome=PASSEDCHALLENGETOKEN'), held);
        assert.ok(held.includes('ddSession_shop=sessionpass'), held);
    });

    it('leaves a pass that is mirrored into localStorage', ( ) => {
        // Under window.ddCbh or window.ddSbh theirs mirrors the cookie:
        //   localStorage.setItem(dataDomeOptions.ddCookieSessionName, value)
        // so the pass can be in web storage too, under ddSession or
        // ddSession_<cookieName>. The clearing list is named, not
        // prefixed, exactly so a sweep cannot take it.
        const w = win({ before: '<script>' +
            'window.ddSbh = true;' +
            'localStorage.setItem("ddSession", "PASSEDCHALLENGETOKEN");' +
            'localStorage.setItem("ddSession_shop", "ALSOAPASS");' +
            'sessionStorage.setItem("ddSession", "ANDANOTHER");' +
            '</script>' });
        assert.equal(w.localStorage.getItem('ddSession'),
            'PASSEDCHALLENGETOKEN');
        assert.equal(w.localStorage.getItem('ddSession_shop'), 'ALSOAPASS');
        assert.equal(w.sessionStorage.getItem('ddSession'), 'ANDANOTHER');
    });

    it('takes their two sessionStorage keys and nothing else', ( ) => {
        // Both are telemetry. ddCookieCandidateDomain is storage, not a
        // cookie - theirs removes it with sessionStorage.removeItem.
        const w = win(seeded);
        assert.equal(w.sessionStorage.getItem('ddOriginalReferrer'), null);
        assert.equal(w.sessionStorage.getItem('ddCookieCandidateDomain'), null);
        assert.equal(w.sessionStorage.getItem('keepme'), 'keep');
    });

    it('does not chase the three names that are events, not cookies', ( ) => {
        // datadome-det-a, datadome-det-d and datadome-jstag-ch are window
        // event names in their build - the tag listens for det-d,
        // dispatches jstag-ch and listens for that. They were in the
        // clearing list until a re-review read the call sites.
        const w = win({ before: '<script>' +
            'document.cookie = "datadome-det-a=notacookie; path=/";' +
            '</script>' });
        // Left alone, because it is not theirs to take - and in a real
        // page there is no such cookie to begin with.
        assert.ok(String(w.document.cookie).includes('datadome-det-a'),
            String(w.document.cookie));
    });

    it('says what it took on the console line', ( ) => {
        const dom = new JSDOM(
            '<!DOCTYPE html><html><head>' + seeded.before +
            '<script>console.info = function(t) { window.said = t; };</script>' +
            '<script>' + code + '</script></head><body></body></html>',
            { runScripts: 'dangerously', url: 'https://shop.example.com/cart',
              virtualConsole: new VirtualConsole() });
        const line = String(dom.window.said || '');
        assert.ok(line.startsWith('[consent-rr] datadome '), line);
        assert.ok(line.includes('tag=5.12.0'), line);
        assert.ok(line.includes('storage=2'), line);
        // There is no cleared= field any more: it counted cookies, and it
        // never touches one.
        assert.equal(line.includes('cleared='), false, line);
    });

});

describe('datadome, what it must not do', ( ) => {

    it('asks for nothing and registers nothing', async ( ) => {
        const w = win();
        let images = 0;
        const RealImage = w.Image;
        w.Image = function() { images += 1; return new RealImage(); };
        await settle();
        assert.equal(w.document.querySelectorAll('script[src]').length, 0);
        assert.equal(w.document.querySelectorAll('iframe').length, 0);
        assert.equal(images, 0);
        // Nothing was written anywhere.
        assert.equal(w.document.cookie, '');
        assert.equal(w.localStorage.length, 0);
        assert.equal(w.sessionStorage.length, 0);
    });

    it('leaves fetch and Request alone, where theirs wraps both', ( ) => {
        // Theirs patches window.fetch and window.Request to add a header
        // and to notice a blocked response. A replacement standing between
        // a page and its own traffic buys nothing.
        // Marked rather than compared to [native code]: this jsdom has
        // neither global, so an identity check is the portable assertion
        // and it is the one that matters anyway.
        const w = win({ before: '<script>' +
            'window.fetch = function marker() {};' +
            'window.Request = function marker() {};' +
            'window.fetchWas = window.fetch;' +
            'window.requestWas = window.Request;' +
            '</script>' });
        assert.equal(w.fetch, w.fetchWas, 'fetch was wrapped');
        assert.equal(w.Request, w.requestWas, 'Request was wrapped');
    });

    it('forges nothing: no token, no signature, no id', ( ) => {
        // The whole surface is config and flags. Nothing here produces a
        // value that could stand in for a sensor payload or a pass.
        const w = win();
        const held = JSON.stringify(w.dataDomeOptions);
        assert.equal(/[A-Za-z0-9+/]{40,}={0,2}/.test(held), false, held);
        assert.equal(w.document.cookie, '');
    });

});

describe('datadome, their events', ( ) => {

    it('fires dd_ready on WINDOW with their detail, when asked', async ( ) => {
        // Their dispatchEvent is window.dispatchEvent(new CustomEvent(
        // name, { detail: payload })) with payload.context = "tags".
        const w = win({ before: '<script>' +
            'window.heardOnWindow = null; window.heardOnDocument = null;' +
            'window.addEventListener("dd_ready", function(e) {' +
            '  window.heardOnWindow = e.detail; });' +
            'document.addEventListener("dd_ready", function(e) {' +
            '  window.heardOnDocument = e.detail; });' +
            'window.ddoptions = { enableTagEvents: true };' +
            '</script>' });
        await settle();
        assert.equal(typeof w.heardOnWindow, 'object');
        assert.equal(w.heardOnWindow.context, 'tags');
        // Theirs does not reach a document listener either: the event is
        // dispatched AT window and does not bubble down.
        assert.equal(w.heardOnDocument, null);
    });

    it('stays silent when the page did not ask for events', async ( ) => {
        const w = win({ before: '<script>window.heard = 0;' +
            'window.addEventListener("dd_ready", function() {' +
            '  window.heard += 1; });</script>' });
        await settle();
        assert.equal(w.heard, 0);
    });

});

describe('datadome, the challenge', ( ) => {

    it('exposes the captcha functions only when the page asked', ( ) => {
        const off = win();
        assert.equal(off.displayDataDomeCaptchaPage, undefined);
        assert.equal(off.displayDataDomeResponsePage, undefined);
        const on = win({ before: '<script>window.ddoptions =' +
            ' { exposeCaptchaFunction: true };</script>' });
        assert.equal(typeof on.displayDataDomeCaptchaPage, 'function');
        assert.equal(typeof on.displayDataDomeResponsePage, 'function');
    });

    it('renders no challenge and says so, rather than pretending', async ( ) => {
        // A challenge comes from their trusted origins and is not a thing
        // a replacement can stand in for. So it answers false and fires
        // their own responseError, which is the truthful event - a no-op
        // returning undefined would read as success.
        const w = win({ before: '<script>' +
            'window.errors = [];' +
            'window.addEventListener("dd_response_error", function(e) {' +
            '  window.errors.push(e.detail.context); });' +
            'window.ddoptions = { exposeCaptchaFunction: true };' +
            '</script>' });
        const answered = w.displayDataDomeCaptchaPage('<html>blocked</html>');
        await settle();
        assert.equal(answered, false);
        assert.deepEqual([ ...w.errors ], [ 'tags' ]);
        // And nothing was put in the page.
        assert.equal(w.document.querySelectorAll('iframe').length, 0);
        assert.equal(w.document.getElementById('content').textContent, 'x');
    });

});

describe('datadome, standing down', ( ) => {

    it('leaves a real tag that already ran alone', ( ) => {
        const theirs = '<script>window.dataDomeProcessed = true;' +
            'window.dataDomeOptions = { version: "5.11.0", mine: true };' +
            'window.DataDomeJsTag = { theirs: 1 };</script>';
        const w = win({ before: theirs });
        assert.equal(w.dataDomeOptions.version, '5.11.0');
        assert.equal(w.dataDomeOptions.mine, true);
        assert.equal(w.dataDomeOptions.consentRR, undefined);
        assert.equal(w.DataDomeJsTag.theirs, 1);
    });

    it('leaves its own first copy standing', ( ) => {
        const w = win({ after: '<script>' + code + '</script>' });
        assert.equal(w.dataDomeOptions.consentRR.length !== 0, true);
        assert.equal(w.dataDomeProcessed, true);
    });

});

describe('filters, datadome', ( ) => {

    let rules = [];

    before(async ( ) => {
        const text = await fs.readFile(HERE, 'utf8');
        rules = text.split('\n')
            .map(line => line.replace(/^\/\/\s*/, '').trim())
            .filter(line => line.startsWith('||'));
    });

    it('leads with the redirect on their tag, then the known hosts', ( ) => {
        const redirects = rules.filter(rule => rule.includes('redirect='));
        // Their own host, plus the three first-party ones that are known.
        assert.equal(redirects.length, 4);
        assert.ok(rules.indexOf(redirects[0]) === 0, 'the redirect moved down');
        for ( const rule of redirects ) {
            assert.ok(rule.endsWith('$script,redirect=datadome.js'), rule);
        }
        assert.equal(redirects[0],
            '||js.datadome.co/tags.js$script,redirect=datadome.js');
        for ( const host of [ 'dd.g2.com', 'dd.reuters.com', 'dd.viator.com' ] ) {
            assert.ok(
                redirects.includes('||' + host +
                    '/tags.js$script,redirect=datadome.js'),
                host + ' lost its line'
            );
        }
        // No generic form: that filename is far too common to wildcard.
        for ( const rule of redirects ) {
            assert.equal(rule.includes('*'), false, rule);
        }
    });

    it('never names a challenge origin', ( ) => {
        // captcha-delivery.com and datado.me are their trusted origins and
        // serve what a real visitor needs to get past a block.
        for ( const rule of rules ) {
            assert.equal(rule.includes('captcha-delivery'), false, rule);
            assert.equal(rule.includes('datado.me'), false, rule);
        }
    });

    it('offers a plain block for Chromium, with no option at all', ( ) => {
        const blocks = rules.filter(rule => rule.includes('$') === false);
        assert.equal(blocks.length, 1, 'the Chromium rule moved');
        assert.equal(blocks[0], '||js.datadome.co/tags.js');
    });

});
