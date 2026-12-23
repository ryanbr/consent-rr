/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { JSDOM, VirtualConsole } from 'jsdom';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { cookiesInJar, filtersText, loadResources, runDom, settle, versions } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.serienjunkies.de/';
const STUB_URL = 'https://cdn.opencmp.net/tcf-v2/cmp-stub-latest.js';

// Their tag, as serienjunkies.de writes it.
const PAGE = '<!doctype html><html lang="de"><head>' +
    '<script async type="text/javascript" src="' + STUB_URL + '" id="open-cmp-stub"></script>' +
    '</head><body><p id="content">x</p></body></html>';

// Their stub's own queue: every call parked, handed back to a call with no
// arguments, ping answered as a stub - and window.__cmpConfig set up.
const STUB = '(function() {' +
    ' var n = [];' +
    ' window.__tcfapi = function() {' +
    '  var e = [].slice.call(arguments);' +
    '  if ( !e.length ) { return n; }' +
    '  if ( e[0] === "ping" ) { e[2]({ gdprApplies: undefined, cmpLoaded: false, cmpStatus: "stub" }); return; }' +
    '  n.push(e);' +
    ' };' +
    ' if ( window.__cmpConfig === undefined ) { window.__cmpConfig = {}; }' +
    ' window.__cmpConfig.productionMode = false;' +
    '})();';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('opencmp-reject.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

// What uBO leaves behind on a $redirect= install: the page's own tag, whose
// request was answered with this resource.
const servedAsStub = w => {
    const served = w.document.getElementById('open-cmp-stub') ||
        w.document.createElement('script');
    if ( served.src === '' ) { served.src = STUB_URL; }
    Object.defineProperty(w.document, 'currentScript', {
        get: ( ) => served,
        configurable: true,
    });
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const boot = (options = {}) => {
    let said;
    const dom = runDom(reject, options.url || URL, options.html || PAGE, w => {
        said = lines(w);
        if ( typeof options.before === 'function' ) { options.before(w); }
        servedAsStub(w);
    });
    dom.window.said = said;
    return dom;
};

const call = (w, command, version = 2, parameter) => {
    let out;
    w.__tcfapi(command, version, (value, success) => {
        out = { value, success };
    }, parameter);
    return out;
};

describe('opencmp-reject', ( ) => {
    it('ships as one resource, at the version the package names', ( ) => {
        assert.ok(reject.includes(versions.opencmp));
        assert.ok(reject.includes('consentRRWhenPresent'), 'gated');
    });

    it('answers ping with their cmp id, version and list', ( ) => {
        const { window: w } = boot();
        const ping = plain(call(w, 'ping').value);
        assert.deepEqual(ping, {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'hidden',
            apiVersion: '2',
            cmpVersion: 2,
            cmpId: 21,
            gvlVersion: 190,
            tcfPolicyVersion: 5,
        });
    });

    it('answers getTCData with a string the IAB library agrees is a refusal', ( ) => {
        // Theirs takes the language from the browser, not the page's lang.
        const { window: w } = boot({
            before: ww => {
                Object.defineProperty(ww.navigator, 'language', { get: ( ) => 'fr-FR' });
            },
        });
        const { value: data, success } = call(w, 'getTCData');
        assert.equal(success, true);
        assertDisclosure(data);
        const model = TCString.decode(data.tcString);
        assert.equal(model.cmpId, 21);
        assert.equal(model.cmpVersion, 2);
        assert.equal(model.vendorListVersion, 190);
        assert.equal(model.policyVersion, 5);
        assert.equal(model.isServiceSpecific, true);
        assert.equal(model.publisherCountryCode, 'DE');
        assert.equal(model.consentLanguage, 'FR');
        assert.equal(model.purposeConsents.size, 0);
        assert.equal(model.purposeLegitimateInterests.size, 0);
        assert.equal(model.vendorConsents.size, 0);
        assert.equal(model.vendorLegitimateInterests.size, 0);
        assert.equal(model.specialFeatureOptins.size, 0);
        // Their rejectEverything() empties every vector, so each map is {}.
        assert.deepEqual(plain(data.purpose), { consents: {}, legitimateInterests: {} });
        assert.equal(data.listenerId, undefined);
    });

    it('takes the versions @iabtcf/cmpapi takes, and refuses the rest', ( ) => {
        const { window: w } = boot();
        for ( const version of [ 2, '2', 0, undefined, null ] ) {
            assert.equal(call(w, 'ping', version).success, true, String(version));
        }
        for ( const version of [ 1, 3, '3' ] ) {
            assert.deepEqual(call(w, 'ping', version), { value: null, success: false });
        }
    });

    it('answers a removal as theirs does: whether it existed, and success', ( ) => {
        const { window: w } = boot();
        const added = call(w, 'addEventListener');
        assert.equal(typeof added.value.listenerId, 'number');
        assert.deepEqual(call(w, 'removeEventListener', 2, added.value.listenerId),
            { value: true, success: true });
        assert.deepEqual(call(w, 'removeEventListener', 2, added.value.listenerId),
            { value: false, success: true });
    });

    it('answers their showUi and openPage with false, and an unknown command with an error', ( ) => {
        const { window: w } = boot();
        assert.deepEqual(call(w, 'showUi'), { value: false, success: undefined });
        assert.deepEqual(call(w, 'openPage', 2, { page: 'settings' }),
            { value: false, success: undefined });
        assert.deepEqual(call(w, 'clearConsent'), { value: null, success: false });
    });

    it('answers getVendorList with the list header theirs carries, maps empty', ( ) => {
        const { window: w } = boot();
        // Their dispatcher defaults the parameter to the version its model
        // holds, so no parameter and that version are the same ask.
        for ( const parameter of [ undefined, 190, '190' ] ) {
            const got = call(w, 'getVendorList', 2, parameter);
            assert.equal(got.success, true, String(parameter));
            assert.deepEqual(plain(got.value), {
                gvlSpecificationVersion: 3,
                vendorListVersion: 190,
                tcfPolicyVersion: 5,
                lastUpdated: '2026-12-17T16:00:19Z',
                purposes: {},
                specialPurposes: {},
                features: {},
                specialFeatures: {},
                stacks: {},
                dataCategories: {},
                vendors: {},
            }, String(parameter));
        }
        // Theirs fetches any other version from its archives; there is no
        // list here to fetch, so it is refused rather than answered wrong.
        assert.deepEqual(call(w, 'getVendorList', 2, 189),
            { value: null, success: false });
    });

    it('answers what their stub was asked before it was replaced', ( ) => {
        const asked = [];
        const { window: w } = boot({
            before: ww => {
                ww.eval(STUB);
                ww.__tcfapi('getTCData', 2, (d, ok) => { asked.push([ d.cmpId, ok ]); });
                ww.__tcfapi('addEventListener', 2, (d, ok) => { asked.push([ d.eventStatus, ok ]); });
            },
        });
        assert.deepEqual(asked, [ [ 21, true ], [ 'tcloaded', true ] ]);
        // As theirs: no arguments hands back a queue, and nothing is parked.
        assert.deepEqual(plain(w.__tcfapi()), []);
    });

    it('stores the refusal in euconsent-v2 on the registrable domain, as theirs', ( ) => {
        const dom = boot();
        const jar = cookiesInJar(dom, URL, 'euconsent-v2');
        assert.equal(jar.length, 1);
        assert.equal(jar[0].domain, 'serienjunkies.de');
        assert.equal(jar[0].sameSite, 'none');
        assert.equal(jar[0].secure, true);
        assert.equal(jar[0].value, call(dom.window, 'getTCData').value.tcString);
    });

    it('clears their record off every path a browser matches, not just the root', ( ) => {
        // The record is written as well as cleared here, and a browser hands a
        // deeper path first - so a stale euconsent-v2 on /sub/ was given to a
        // vendor ahead of the refusal rather than merely surviving beside it.
        for ( const path of [ '/', '/a', '/a/', '/a/b', '/a/b/', '/a/b/page.html' ] ) {
            const w = boot({
                url: 'https://www.serienjunkies.de/a/b/page.html',
                before: ww => {
                    ww.document.cookie = 'euconsent-v2=STALE; path=' + path;
                },
            }).window;
            const all = String(w.document.cookie).split(/;\s*/)
                .filter(c => c.startsWith('euconsent-v2='));
            assert.equal(all.length, 1, path + ': ' + w.document.cookie);
            assert.doesNotMatch(all[0], /STALE/, path);
        }
    });

    it('clears a returning visitor\'s four cookies, wherever they were set, and their storage', ( ) => {
        const dom = boot({
            before: ww => {
                for ( const name of [ 'euconsent-v2', 'trf-euconsent-v2',
                    'google-euconsent-v2', 'trf-euconsent-meta' ] )
                {
                    ww.document.cookie = name + '=OLD; path=/; domain=.serienjunkies.de';
                    ww.document.cookie = name + '=HOST; path=/';
                    ww.localStorage.setItem(name, 'OLD');
                }
            },
        });
        const w = dom.window;
        assert.doesNotMatch(w.document.cookie, /OLD|HOST/);
        assert.deepEqual(w.document.cookie.split('; ').map(c => c.split('=')[0]), [ 'euconsent-v2' ]);
        for ( const name of [ 'euconsent-v2', 'trf-euconsent-v2',
            'google-euconsent-v2', 'trf-euconsent-meta' ] )
        {
            assert.equal(w.localStorage.getItem(name), null, name);
        }
    });

    it('denies Google consent mode: a default where the page set none, then an update', async ( ) => {
        const { window: w } = boot();
        await settle(10);
        const pushed = Array.from(w.dataLayer, entry => plain(Array.from(entry)));
        const denied = {
            analytics_storage: 'denied', ad_storage: 'denied',
            ad_user_data: 'denied', ad_personalization: 'denied',
        };
        assert.deepEqual(pushed, [
            [ 'consent', 'default', Object.assign({}, denied, { wait_for_update: 500 }) ],
            [ 'consent', 'update', denied ],
        ]);
        // As gtag pushes: arguments, not an array.
        assert.equal(Array.isArray(w.dataLayer[0]), false);
    });

    it('leaves a default the page set, and uses the layer its tag manager names', async ( ) => {
        const html = PAGE.replace('</head>',
            '<script src="https://www.googletagmanager.com/gtm.js?id=GTM-X&l=myLayer"></script></head>');
        const { window: w } = boot({
            html,
            before: ww => {
                ww.eval('window.myLayer = []; (function() { myLayer.push(arguments); })' +
                    '("consent", "default", { ad_storage: "denied" });');
            },
        });
        await settle(10);
        assert.equal(w.dataLayer, undefined);
        assert.deepEqual(Array.from(w.myLayer, entry => Array.from(entry)[1]),
            [ 'default', 'update' ]);
    });

    it('pushes consent mode once the page is parsed, as theirs does', async ( ) => {
        // Inline in <head>, as at document_start: the tag manager naming its
        // layer, and the page setting that layer afresh, come below it.
        const html = '<!doctype html><html lang="de"><head>' +
            '<script>window.__cmpConfig = {};</script>' +
            '<script>' + reject + '</script>' +
            '<script src="https://www.googletagmanager.com/gtm.js?id=GTM-X&l=myLayer"></script>' +
            '</head><body><script>window.myLayer = [ { page: 1 } ];</script>' +
            '<p>x</p></body></html>';
        const virtualConsole = new VirtualConsole();
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously', virtualConsole });
        const w = dom.window;
        await new Promise(resolve => {
            if ( w.document.readyState !== 'loading' ) { return resolve(); }
            w.document.addEventListener('DOMContentLoaded', resolve);
        });
        await settle(10);
        assert.equal(w.dataLayer, undefined);
        assert.deepEqual(Array.from(w.myLayer, entry => entry.page || Array.from(entry)[1]),
            [ 1, 'default', 'update' ]);
        w.close();
    });

    it('adds the locator frame a cross-frame caller looks for', ( ) => {
        const { window: w } = boot();
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
    });

    it('answers a framed caller over postMessage', async ( ) => {
        const { window: w } = boot();
        const replies = [];
        const source = { postMessage: reply => { replies.push(reply); } };
        const ev = new w.MessageEvent('message', {
            data: JSON.stringify({ __tcfapiCall: { command: 'ping', version: 2, callId: 'c1' } }),
            origin: 'https://ads.example',
        });
        Object.defineProperty(ev, 'source', { value: source });
        w.dispatchEvent(ev);
        await settle(10);
        assert.equal(replies.length, 1);
        const reply = JSON.parse(replies[0]).__tcfapiReturn;
        assert.equal(reply.callId, 'c1');
        assert.equal(reply.returnValue.cmpId, 21);
    });

    it('does nothing the second time it is injected', async ( ) => {
        const { window: w } = boot();
        w.eval(reject);
        await settle(10);
        assert.equal(w.said.length, 1);
        assert.equal(w.dataLayer.length, 2);
        assert.equal(w.__cmpConfig.consentRR, versions.opencmp);
    });

    it('says on the console what it did', ( ) => {
        const { window: w } = boot();
        assert.deepEqual(w.said, [
            '[consent-rr] opencmp-reject ' + versions.opencmp +
            ' tcf=refused cookie=written gcm=later',
        ]);
    });

    it('waits, injected as a scriptlet, until their stub is on the page', ( ) => {
        let said;
        const dom = runDom(reject, URL, PAGE, w => { said = lines(w); });
        const w = dom.window;
        assert.equal(w.__tcfapi, undefined);
        assert.deepEqual(said, []);
        assert.equal(w.document.cookie, '');
        w.eval(STUB);
        assert.equal(call(w, 'ping').value.cmpId, 21);
        assert.equal(w.__cmpConfig.productionMode, false, 'their config kept');
        assert.equal(said.length, 1);
    });

    it('does not adopt an element with their id as their config', ( ) => {
        const html = PAGE.replace('<p id="content">', '<a id="__cmpConfig"></a><p id="content">');
        const { window: w } = boot({ html });
        assert.equal(Object.prototype.toString.call(w.__cmpConfig), '[object Object]');
        assert.equal(w.__cmpConfig.consentRR, versions.opencmp);
    });
});

describe('filters, opencmp', ( ) => {
    it('replaces their stub, by name, and nothing else', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.includes('opencmp') && /^[^!]/.test(line));
        assert.deepEqual(rules, [
            '||opencmp.net/*/cmp-stub-latest.js$script,redirect=opencmp-reject.js',
        ]);
    });
});
