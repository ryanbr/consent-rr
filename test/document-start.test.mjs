/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The one test here that no fixture can stand in for: a resource runs where
    the CMP's own script tag is, which is in <head>, and uBlock Origin runs it
    at document_start. Everything a page parks for the CMP to free is below
    that point and has not been parsed yet.

    Every other test in this repo hands the resource a document that is already
    built, so a resource that frees parked tags in one synchronous pass passes
    them all and frees nothing on a real page. That is exactly what shipped, in
    five resources at once, until this file was written.

    So these run the built resource the way the browser does: as an inline
    script in <head>, parsed by jsdom with the parked tag below it, and nothing
    is asserted until load. runScripts is 'dangerously' here for that reason -
    the parser has to execute the resource at the point it reaches it, which is
    the whole subject of the test.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadResources, settle } from './helpers.mjs';

let resources;

before(async ( ) => {
    resources = await loadResources();
});

// The resource inline in <head>, the parked tag in the body, and the page's
// own settings ahead of both - which is where a WordPress plugin puts them.
const parse = (name, url, parked, settings = '') => {
    const virtualConsole = new VirtualConsole();
    const lines = [];
    virtualConsole.on('info', message => { lines.push(String(message)); });
    const html = '<!doctype html><html lang="en"><head>' +
        (settings !== '' ? '<script>' + settings + '</script>' : '') +
        '<script>' + resources.get(name) + '</script>' +
        '</head><body>' + parked + '<p id="content">x</p></body></html>';
    const dom = new JSDOM(html, { url, runScripts: 'dangerously', virtualConsole });
    return { dom, doc: dom.window.document, lines };
};

const loaded = dom => new Promise(resolve => {
    if ( dom.window.document.readyState === 'complete' ) { return resolve(); }
    dom.window.addEventListener('load', resolve);
});

const CASES = [
    {
        name: 'cookiez-reject-unblock.js',
        url: 'https://glockenklang.de/page',
        settings: 'window.cookiezBannerSettings = { cookiesHash: "h",' +
            ' settings: { consentExpiration: 180 } };',
        parked: '<script id="p" type="text/plain" data-cc-category="analytics"' +
            ' data-cc-src="https://a.example/a.js"></script>',
        // The copy drops the type and takes its src from data-cc-src.
        freed: doc => doc.querySelectorAll('script[src="https://a.example/a.js"]').length,
    },
    {
        name: 'cookieyes-reject-unblock.js',
        url: 'https://www.fontsquirrel.com/page',
        parked: '<script id="p" type="text/plain"' +
            ' data-cookieyes="cookieyes-analytics" src="https://a.example/a.js"></script>',
        freed: doc => doc.querySelectorAll('script[type="text/javascript"]').length,
    },
    {
        name: 'consentmanager-reject-unblock.js',
        url: 'https://www.fasthosts.co.uk/page',
        parked: '<script id="p" class="cmplazyload" type="text/plain"' +
            ' data-cmp-src="https://a.example/a.js"></script>',
        // Theirs leaves the parked node and marks the copy.
        freed: doc => doc.querySelectorAll('script[data-cmp-ab="1"]').length,
    },
    {
        name: 'complianz-accept.js',
        url: 'https://example.org/page',
        parked: '<script id="p" type="text/plain" data-category="statistics"' +
            ' data-src="https://a.example/a.js"></script>',
        freed: doc => doc.querySelectorAll('script[src="https://a.example/a.js"]').length,
    },
    {
        name: 'webtoffee-reject-unblock.js',
        url: 'https://www.cbu.edu/page',
        settings: 'window.Cli_Data = { nn_cookie_ids:' +
            ' [ "cookielawinfo-checkbox-analytics" ],' +
            ' strictlyEnabled: [ "necessary" ], consentVersion: "1",' +
            ' current_lang: "en" };',
        parked: '<script id="p" data-cli-class="cli-blocker-script"' +
            ' type="text/plain" data-cli-script-type="analytics"' +
            ' data-cli-src="https://a.example/a.js"></script>',
        freed: doc => doc.querySelectorAll('script[src="https://a.example/a.js"]').length,
    },
    {
        // Inline in <head> there is no currentScript.src for the gate to open
        // on, so the page has to have named their global - which on a real
        // page the loader itself does, and under uBO the redirect does.
        name: 'clickio-reject.js',
        url: 'https://www.meteoweb.eu/page',
        settings: 'window.__lxG__ = {};',
        // Their own MIME type, and a condition a refusing non-subscriber meets.
        parked: '<script id="p" async type="text/clickiocmp"' +
            ' data-clickio-cmp-paywall-subscribed="0"' +
            ' src="https://a.example/a.js"></script>',
        // Their xa() gives the copy type="text/javascript" and the src.
        freed: doc => doc.querySelectorAll('script[src="https://a.example/a.js"]'
            + '[type="text/javascript"]').length,
    },
    {
        name: 'termly-reject.js',
        url: 'https://example.org/page',
        parked: '<script id="p" type="text/plain" data-categories="essential"' +
            ' data-src="https://a.example/a.js" data-autoblocked="1"></script>',
        freed: doc => doc.querySelectorAll('script[src="https://a.example/a.js"]').length,
    },
];

describe('at document_start, with the page below still unparsed', ( ) => {
    for ( const testCase of CASES ) {
        it(testCase.name + ' frees what the parser delivers after it', async ( ) => {
            const { dom, doc } = parse(
                testCase.name, testCase.url, testCase.parked,
                testCase.settings || ''
            );
            // Nothing is there to free at the point the resource runs.
            await loaded(dom);
            await settle(200);
            assert.equal(testCase.freed(doc), 1);
        });

        it(testCase.name + ' does not then free it again, over and over', async ( ) => {
            const { dom, doc } = parse(
                testCase.name, testCase.url, testCase.parked,
                testCase.settings || ''
            );
            await loaded(dom);
            await settle(200);
            const settled = doc.querySelectorAll('script').length;
            await settle(300);
            assert.equal(doc.querySelectorAll('script').length, settled);
        });
    }

    // The DOMContentLoaded pass is the one that is not debounced, and nothing
    // above can tell it apart from the observer's: by the time load fires, a
    // 100ms debounce has had its chance too. So this looks at the one moment
    // where they differ - the microtask right after DOMContentLoaded has been
    // dispatched, which is after the resource's own handler for it and well
    // before any timer. A resource that waits for the debounce fails here.
    it('frees at DOMContentLoaded, not a debounce later', async ( ) => {
        const parked = '<script id="p" type="text/plain"' +
            ' data-cc-category="analytics"' +
            ' data-cc-src="https://a.example/a.js"></script>';
        const html = '<!doctype html><html lang="en"><head>' +
            '<script>window.cookiezBannerSettings = { cookiesHash: "h" };</script>' +
            '<script>' + resources.get('cookiez-reject-unblock.js') + '</script>' +
            '</head><body>' + parked + '<p id="content">x</p></body></html>';
        let atReady;
        const dom = new JSDOM(html, {
            url: 'https://glockenklang.de/page',
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
            // Registered before the resource's own listener, so the check it
            // queues runs after every synchronous DOMContentLoaded handler.
            beforeParse(window) {
                window.document.addEventListener('DOMContentLoaded', ( ) => {
                    Promise.resolve().then(( ) => {
                        atReady = window.document.querySelectorAll(
                            'script[src="https://a.example/a.js"]'
                        ).length;
                    });
                }, { once: true });
            },
        });
        await loaded(dom);
        assert.equal(atReady, 1);
    });

    it('reports a deferred free on its own line', async ( ) => {
        const { dom, lines } = parse(
            'cookiez-reject-unblock.js', 'https://glockenklang.de/page',
            '<script id="p" type="text/plain" data-cc-category="analytics"' +
            ' data-cc-src="https://a.example/a.js"></script>',
            'window.cookiezBannerSettings = { cookiesHash: "h" };'
        );
        await loaded(dom);
        await settle(200);
        assert.equal(
            lines.filter(line => / freed=1 deferred$/.test(line)).length, 1,
            lines.join('\n')
        );
    });
});

/******************************************************************************/

// The locator frame. A vendor inside a cross-origin frame - an ad slot - finds
// the CMP by walking up for a frame named __tcfapiLocator (or __gppLocator)
// and then talks to it over postMessage; with no frame, it finds no CMP and
// the refusal never reaches it. The frame goes in the body, and at
// document_start there is no body: five resources checked for one once and
// gave up, so on a real page they added none - while every test here that
// ran them in a built document saw it.
const LOCATORS = [
    { name: 'appconsent-reject.js', frame: '__tcfapiLocator' },
    { name: 'pubtech-reject.js', frame: '__tcfapiLocator' },
    // Once their stub has put up window.__cmpConfig, which is what it waits on.
    { name: 'opencmp-reject.js', frame: '__tcfapiLocator', settings: 'window.__cmpConfig = {};' },
    { name: 'rcs-reject.js', frame: '__tcfapiLocator' },
    // Once their stub has put up __sdcmpapi; theirs adds both frames.
    { name: 'sirdata-reject.js', frame: '__tcfapiLocator', settings: 'window.__sdcmpapi = function() {};' },
    { name: 'sirdata-reject.js', frame: '__sdcmpapiLocator', settings: 'window.__sdcmpapi = function() {};' },
    { name: 'cookieyes-reject.js', frame: '__tcfapiLocator' },
    { name: 'consentmanager-reject.js', frame: '__tcfapiLocator' },
    // Their GPP layer goes in only on the page's own evidence that GPP is
    // on - a __gpp stub, here one that has not added a frame - and only with
    // a TCF section to carry, which wants the page's TCF stub as well.
    {
        name: 'usercentrics-reject.js',
        frame: '__gppLocator',
        settings: 'window.__tcfapi = function() {};' +
            ' window.__gpp = function() {};',
    },
];

describe('the locator frame, at document_start', ( ) => {
    for ( const testCase of LOCATORS ) {
        it(testCase.name + ' adds ' + testCase.frame + ' once the body arrives', async ( ) => {
            const { dom, doc } = parse(
                testCase.name, 'https://www.example.com/page', '',
                testCase.settings || ''
            );
            await loaded(dom);
            await settle(50);
            const frames = doc.querySelectorAll(
                'iframe[name="' + testCase.frame + '"]');
            assert.equal(frames.length, 1);
            // In the body, where the IAB stub puts it, and findable the way a
            // caller in a child frame looks: by name, on window.frames.
            assert.equal(frames[0].parentNode, doc.body);
            assert.notEqual(dom.window.frames[testCase.frame], undefined);
            dom.window.close();
        });
    }

    it('adds no second frame where the page already has one', async ( ) => {
        // The page's own stub may have added it by the time this runs, and
        // the check is made again on every try.
        const { dom, doc } = parse(
            'cookieyes-reject.js', 'https://www.example.com/page',
            '<iframe name="__tcfapiLocator" style="display:none"></iframe>'
        );
        await loaded(dom);
        await settle(50);
        assert.equal(
            doc.querySelectorAll('iframe[name="__tcfapiLocator"]').length, 1);
        dom.window.close();
    });

    it('stops trying once the document has arrived with no body', async ( ) => {
        // Waiting for a body has to end when the document has finished
        // arriving, rather than poll every 5ms for the life of the page. An
        // HTML page always gets one - a frameset page's is its <frameset>,
        // which is where the IAB stub appends too - so the page here takes
        // its body away, the only way the guard is ever reached. Counted
        // rather than timed: the count stays flat once the trying stops.
        const before = 'window.__timers = 0; (function() {' +
            ' var set = window.setTimeout;' +
            ' window.setTimeout = function() { window.__timers += 1;' +
            '  return set.apply(window, arguments); };' +
            ' Object.defineProperty(document, "body",' +
            '  { get: function() { return null; }, configurable: true }); })();';
        const html = '<!doctype html><html><head>' +
            '<script>' + before + '</script>' +
            '<script>' + resources.get('appconsent-reject.js') + '</script>' +
            '</head><body><p>x</p></body></html>';
        const dom = new JSDOM(html, {
            url: 'https://www.example.com/page',
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        // Closed whatever happens: a resource that never stops would keep
        // the run alive for ever, and a hang is not a failure anyone reads.
        try {
            await loaded(dom);
            await settle(50);
            const settled = dom.window.__timers;
            assert.ok(settled > 0, 'it did try while the document was arriving');
            await settle(200);
            assert.equal(dom.window.__timers, settled);
            assert.equal(dom.window.document.querySelectorAll(
                'iframe[name="__tcfapiLocator"]').length, 0);
        } finally {
            dom.window.close();
        }
    });
});
