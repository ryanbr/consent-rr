/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { cookies, cookiesInJar, filtersText, loadResources, runDom, versions } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.corriere.it/';

const PAGE = '<!doctype html><html lang="it"><head>' +
    '<script crossorigin="anonymous" src="https://components2.corriereobjects.it/rcs_iabtfc2/v6/index.min.js?v=1"></script>' +
    '</head><body><p id="content">x</p></body></html>';

// The page's inline stub, as corriere.it and gazzetta.it carry it: a queue,
// returned when called with nothing.
const STUB = '(function() {' +
    ' var queue = [];' +
    ' window.__tcfapi = function() {' +
    '  var args = [].slice.call(arguments);' +
    '  if ( args.length === 0 ) { return queue; }' +
    '  if ( args[0] === "ping" ) { args[2]({ cmpStatus: "stub" }); return; }' +
    '  queue.push(args);' +
    ' };' +
    '})();';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('rcs-reject.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

const boot = (options = {}) => runDom(
    reject, options.url || URL, options.html || PAGE,
    w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const tcData = w => {
    let data;
    w.__tcfapi('getTCData', 2, d => { data = d; });
    assertDisclosure(data);
    return data;
};

/******************************************************************************/

describe('rcs-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('rcs-'));
        assert.deepEqual(names, [ 'rcs-reject.js' ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.rcs + "'"));
    });

    it('defines no CmpRcs and no cmp, so their chunk builds no wall', ( ) => {
        const fired = [];
        const w = boot({
            before: w_ => {
                for ( const target of [ w_, w_.document ] ) {
                    for ( const name of [ 'cmpFileLoaded', 'purposeReady' ] ) {
                        target.addEventListener(name, ( ) => { fired.push(name); });
                    }
                }
            },
        }).window;
        // Their <Site>-CMP-feature chunk, as it starts: new CmpRcs, or wait
        // for purposeReady. Its wall needs window.cmp.
        w.eval('window.__waiting = false;' +
            'try { window.cmp = new window.CmpRcs({});' +
            ' document.dispatchEvent(new CustomEvent("cmpFileLoaded")); }' +
            'catch (e) { window.__waiting = true; }');
        assert.equal(w.__waiting, true);
        assert.equal(w.cmp, undefined);
        assert.equal(w.CmpRcs, undefined);
        assert.deepEqual(fired, []);
    });

    it('answers __tcfapi with a string the IAB library reads as a refusal', ( ) => {
        const w = boot().window;
        const data = tcData(w);
        const t = TCString.decode(data.tcString);
        assert.equal(t.cmpId, 218);
        assert.equal(t.cmpVersion, 0);
        assert.equal(t.vendorListVersion, 191);
        assert.equal(t.policyVersion, 5);
        assert.equal(t.isServiceSpecific, true);
        assert.equal(t.publisherCountryCode, 'IT');
        assert.equal(t.consentLanguage, 'EN');
        assert.equal(t.purposeOneTreatment, false);
        assert.equal(t.purposeConsents.size, 0);
        assert.equal(t.purposeLegitimateInterests.size, 0);
        assert.equal(t.specialFeatureOptins.size, 0);
        assert.equal(t.vendorConsents.size, 0);
        assert.equal(t.vendorLegitimateInterests.size, 0);
        assert.equal(t.vendorsDisclosed.size, 0);
        assert.equal(t.publisherRestrictions.numRestrictions, 0);
        const day = new Date();
        day.setUTCHours(0, 0, 0, 0);
        assert.equal(t.created.getTime(), day.getTime());
        assert.equal(t.lastUpdated.getTime(), day.getTime());
    });

    it('writes the language IT for an Italian browser, as theirs', ( ) => {
        const w = boot({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'language', {
                    value: 'it-IT', configurable: true,
                });
            },
        }).window;
        assert.equal(TCString.decode(tcData(w).tcString).consentLanguage, 'IT');
    });

    it('answers getTCData in their shape, field for field', ( ) => {
        const w = boot().window;
        const data = tcData(w);
        assert.deepEqual(plain(Object.assign({}, data, { tcString: 'x' })), {
            tcString: 'x',
            tcfPolicyVersion: 5,
            cmpId: 218,
            apiVersion: '2.3',
            cmpVersion: 0,
            gdprApplies: true,
            eventStatus: 'tcloaded',
            cmpStatus: 'loaded',
            isServiceSpecific: true,
            useNonStandardStacks: false,
            publisherCC: 'IT',
            purposeOneTreatment: false,
            purpose: { consents: {}, legitimateInterests: {} },
            vendor: { consents: {}, legitimateInterests: {}, disclosedVendors: {} },
            specialFeatureOptins: {},
            addtlConsent: '2~',
        });
        assert.ok('listenerId' in data);
        assert.equal(data.listenerId, undefined);
    });

    it('answers ping as theirs, cmpVersion "2" and all', ( ) => {
        const w = boot().window;
        let ping;
        let ok;
        w.__tcfapi('ping', 2, (d, s) => { ping = d; ok = s; });
        assert.equal(ok, true);
        assert.deepEqual(plain(ping), {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'hidden',
            apiVersion: '2.3',
            cmpVersion: '2',
            cmpId: 218,
            gvlVersion: 191,
            tcfPolicyVersion: 5,
        });
    });

    it('numbers listeners from 1 and removes them as theirs, loosely', ( ) => {
        const w = boot().window;
        const ids = [];
        w.__tcfapi('addEventListener', 2, d => { ids.push(d.listenerId); });
        w.__tcfapi('addEventListener', 2, d => { ids.push(d.listenerId); });
        assert.deepEqual(ids, [ 1, 2 ]);
        const removed = [];
        w.__tcfapi('removeEventListener', 2, r => { removed.push(r); }, '1');
        w.__tcfapi('removeEventListener', 2, r => { removed.push(r); }, 1);
        w.__tcfapi('removeEventListener', 2, undefined, 2);
        w.__tcfapi('removeEventListener', 2, r => { removed.push(r); }, 2);
        assert.deepEqual(removed, [ true, false, false ]);
    });

    it('lets a listener remove itself from its own first call, as their video manager does', ( ) => {
        const w = boot().window;
        const removed = [];
        // rcs_video-manager's pushIabTracking, which fires CMP_IAB_LOADED
        // for its preroll only when the removal says true.
        w.__tcfapi('addEventListener', 2, (d, ok) => {
            if ( ok && d.eventStatus === 'tcloaded' ) {
                w.__tcfapi('removeEventListener', 2, r => { removed.push(r); }, d.listenerId);
            }
        });
        assert.deepEqual(removed, [ true ]);
    });

    it('takes no listener without a callback, so ids stay theirs', ( ) => {
        const w = boot().window;
        const ids = [];
        w.__tcfapi('addEventListener', 2);
        w.__tcfapi('addEventListener', 2, d => { ids.push(d.listenerId); });
        assert.deepEqual(ids, [ 1 ]);
    });

    it('replays the rest of the queue past a callback that throws', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval(STUB);
                w_.eval('window.__answers = [];' +
                    'window.__tcfapi("getTCData", 2, function() { throw new Error("x"); });' +
                    'window.__tcfapi("getTCData", 2, function(d) { window.__answers.push(d.cmpId); });');
            },
        }).window;
        assert.deepEqual(plain(w.__answers), [ 218 ]);
    });

    it('lets a malformed framed call by without an error', ( ) => {
        const w = boot().window;
        const errors = [];
        w.addEventListener('error', ev => { errors.push(ev.message); });
        const replies = [];
        const source = { postMessage: data => { replies.push(data); } };
        for ( const data of [ { __tcfapiCall: null }, '{"__tcfapiCall":null}' ] ) {
            w.dispatchEvent(new w.MessageEvent('message', { data, source }));
        }
        assert.deepEqual(errors, []);
        assert.deepEqual(replies, []);
    });

    it('ignores what theirs ignores, and any version', ( ) => {
        const w = boot().window;
        const calls = [];
        w.__tcfapi('getVendorList', 2, ( ) => { calls.push('gvl'); });
        w.__tcfapi('getInAppTCData', 2, ( ) => { calls.push('inapp'); });
        w.__tcfapi('getTCData', 1, d => { calls.push(d.cmpId); });
        w.__tcfapi('getTCData', 2);
        assert.deepEqual(calls, [ 218 ]);
    });

    it('answers what the page stub queued before it, as theirs replays it', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval(STUB);
                w_.eval('window.__answers = [];' +
                    'window.__tcfapi("getTCData", 2, function(d, ok) {' +
                    ' window.__answers.push([ "tc", d.cmpId, ok ]); });' +
                    'window.__tcfapi("addEventListener", 2, function(d) {' +
                    ' window.__answers.push([ "listener", d.listenerId ]); });' +
                    'window.__tcfapi("removeEventListener", 2, function(r) {' +
                    ' window.__answers.push([ "removed", r ]); }, 99);' +
                    'window.__tcfapi("getTCData", 2);' +
                    'window.__tcfapi.call(null, 7, 2, function() {' +
                    ' window.__answers.push([ "odd" ]); });');
            },
        }).window;
        assert.deepEqual(plain(w.__answers), [
            [ 'tc', 218, true ], [ 'listener', 1 ], [ 'removed', true ],
        ]);
    });

    it('adds the locator frame a framed caller looks for, once', ( ) => {
        const w = boot().window;
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
        const w2 = boot({
            html: '<!doctype html><html><head></head><body>' +
                '<iframe name="__tcfapiLocator"></iframe></body></html>',
        }).window;
        assert.equal(
            w2.document.querySelectorAll('iframe[name="__tcfapiLocator"]').length, 1
        );
    });

    it('answers a framed caller through postMessage', async ( ) => {
        const w = boot().window;
        const replies = [];
        const source = { postMessage: (data, origin) => { replies.push([ data, origin ]); } };
        const send = data => {
            w.dispatchEvent(new w.MessageEvent('message', {
                data, source, origin: 'https://frame.example',
            }));
        };
        send({ __tcfapiCall: { command: 'ping', version: 2, callId: 'a' } });
        send(JSON.stringify({ __tcfapiCall: { command: 'getTCData', version: 2, callId: 'b' } }));
        send({ other: 1 });
        assert.equal(replies.length, 2);
        assert.equal(replies[0][0].__tcfapiReturn.callId, 'a');
        assert.equal(replies[0][0].__tcfapiReturn.returnValue.cmpId, 218);
        assert.equal(replies[0][1], 'https://frame.example');
        const second = JSON.parse(replies[1][0]);
        assert.equal(second.__tcfapiReturn.callId, 'b');
        assert.equal(second.__tcfapiReturn.success, true);
    });

    it('writes the string as euconsent-v2 where theirs does, and nothing else', ( ) => {
        // A page below the root, where a cookie without a path would stay.
        const url = 'https://style.corriere.it/moda/news/';
        const dom = boot({ url });
        const w = dom.window;
        assert.equal(cookies(w).get('euconsent-v2'), tcData(w).tcString);
        assert.deepEqual(Array.from(cookies(w).keys()), [ 'euconsent-v2' ]);
        const [ c ] = cookiesInJar(dom, url, 'euconsent-v2');
        // Shared with www.corriere.it, as their cookie helper's domain is.
        assert.equal(c.domain, 'corriere.it');
        assert.equal(c.hostOnly, false);
        assert.equal(c.path, '/');
        assert.equal(c.secure, true);
        assert.equal(c.sameSite, 'none');
        const days = (c.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 364 && days <= 365, String(days));
        assert.equal(w.localStorage.length, 0);
    });

    it('replaces a string the visitor already has, an accept included', ( ) => {
        const dom = boot({
            before: w_ => {
                w_.document.cookie = 'euconsent-v2=granted; path=/; domain=.corriere.it';
            },
        });
        const w = dom.window;
        assert.equal(cookiesInJar(dom, URL, 'euconsent-v2').length, 1);
        assert.equal(cookies(w).get('euconsent-v2'), tcData(w).tcString);
    });

    it('replaces one on a deeper path too, which a write on / cannot', ( ) => {
        // Their video manager reads this cookie, and a browser hands it the
        // DEEPER path first - so a record a previous CMP left below the root
        // was read ahead of the refusal rather than replaced by it.
        for ( const path of [ '/', '/moda', '/moda/', '/moda/news', '/moda/news/' ] ) {
            const url = 'https://style.corriere.it/moda/news/';
            const dom = boot({
                url,
                before: w_ => {
                    w_.document.cookie = 'euconsent-v2=granted; path=' + path;
                },
            });
            const w = dom.window;
            const all = String(w.document.cookie).split(/;\s*/)
                .filter(c => c.startsWith('euconsent-v2='));
            assert.equal(all.length, 1, path + ': ' + w.document.cookie);
            assert.equal(cookies(w).get('euconsent-v2'), tcData(w).tcString, path);
        }
    });

    it('says stored=failed where the cookie did not go', ( ) => {
        // Their helper's domain is the last two labels, so on a host whose
        // last two are a public suffix a browser refuses it. Whatever the
        // reason - this, cookies off, a quota - the line reports what is in
        // the jar rather than that a write was attempted.
        let out;
        const dom = boot({
            url: 'https://www.example.co.uk/article',
            before: w_ => { out = lines(w_); },
        });
        assert.equal(cookiesInJar(dom, 'https://www.example.co.uk/article', 'euconsent-v2').length, 0);
        assert.ok(out.some(l => l.includes(' stored=failed ')), String(out));
        assert.ok(out.every(l => l.includes('stored=euconsent-v2') === false), String(out));
    });

    it('drops Secure and SameSite=None on plain http, where a browser refuses them', ( ) => {
        const url = 'http://www.corriere.it/';
        const dom = boot({ url });
        const [ c ] = cookiesInJar(dom, url, 'euconsent-v2');
        assert.equal(c.secure, false);
        assert.notEqual(c.sameSite, 'none');
    });

    it('does nothing the second time it is injected', ( ) => {
        const w = boot().window;
        const api = w.__tcfapi;
        const ids = [];
        w.__tcfapi('addEventListener', 2, d => { ids.push(d.listenerId); });
        w.eval(reject);
        assert.equal(w.__tcfapi, api);
        w.__tcfapi('addEventListener', 2, d => { ids.push(d.listenerId); });
        assert.deepEqual(ids, [ 1, 2 ]);
    });

    it('says on the console what it did', ( ) => {
        let out;
        boot({
            before: w_ => {
                out = lines(w_);
                w_.eval(STUB);
                w_.eval('window.__tcfapi("getTCData", 2, function() {});');
            },
        });
        assert.deepEqual(out, [
            '[consent-rr] rcs-reject ' + versions.rcs +
            ' cmpId=218 purposes=0 vendors=0 lang=EN replayed=1' +
            ' stored=euconsent-v2' +
            ' cmp=absent banner=none',
        ]);
    });
});

/******************************************************************************/

describe('filters, rcs', ( ) => {
    const matches = (pattern, url) => {
        const body = pattern.slice(2, pattern.indexOf('$'));
        const re = new RegExp(
            '^https?://([^/]*\\.)?' +
            body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
        );
        return re.test(url);
    };
    const rules = filtersText.split('\n')
        .filter(line => line.startsWith('||') && line.includes('rcs-reject'));

    it('replaces the CMP on their component hosts and on la7', ( ) => {
        assert.deepEqual(rules, [
            '||components2.corriereobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js',
            '||components2.gazzettaobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js',
            // The host their own consent bootstrap names, on cairorcsmedia.it,
            // giroditalia.it and trekking.it. Same bytes as the other two.
            '||components2.rcsobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js',
            // La7 serves the same bundle first-party, under its own prefix:
            // Cairo Communication owns both. Its export name is CmpRcs.
            '||la7.it/la7_iabtcf2/*index.min.js$script,redirect=rcs-reject.js',
        ]);
        for ( const url of [
            'https://components2.corriereobjects.it/rcs_iabtfc2/v6/index.min.js?v=7d44e476a8d5d1cfa87e9fefb3f8a6a0',
            'https://components2.gazzettaobjects.it/rcs_iabtfc2/v6/index.min.js?v=7d44e476a8d5d1cfa87e9fefb3f8a6a0',
            // Picked by ?tcfVersion=v5 on the page.
            'https://components2.corriereobjects.it/rcs_iabtfc2/v5/index.min.js?v=2026121700',
            'https://components2.rcsobjects.it/rcs_iabtfc2/v6/index.min.js',
            'https://www.la7.it/la7_iabtcf2/v7/index.min.js?v=202611301710',
            'https://tg.la7.it/la7_iabtcf2/v7/index.min.js',
        ] ) {
            assert.ok(rules.some(r => matches(r, url)), 'no rule matches ' + url);
        }
    });

    it('leaves their tag manager and its CMP chunks alone', ( ) => {
        for ( const url of [
            'https://components2.corriereobjects.it/rcs_tag-manager/v1/index.min.js?v=96afa157bab5fb532263888eafe1574b',
            'https://components2.corriereobjects.it/rcs_tag-manager/v1/20261216084957955.extra/chunks/Corriere-CMP-feature.min.js',
            'https://components2.gazzettaobjects.it/rcs_tag-manager/v1/20261216084957955.extra/chunks/Gazzetta-CMP-feature.min.js',
            // La7's equivalent of those chunks: it names CmpRcs and constructs
            // it, but it also holds the page's other wiring, and without the
            // constructor it builds no wall. Same reasoning, same treatment.
            // Their consent bootstrap, left alone for the same reason: it
            // builds the banner, but reads cmp.getVendorNumber() first.
            'https://components2.rcsobjects.it/rcs_cpmt/v1/distro/trekking_ct.js',
            // Only cpmt.dev reaches this one, and it is a different host label.
            'https://dev-components2.rcsobjects.it/rcs_iabtfc2/v6/index.js',
            'https://tg.la7.it/la7_iabtcf2/cmp_v7.js?v=53252523523',
            // And the site's own bundle, which only looks like the target.
            'https://tg.la7.it/sites/all/themes/bootstrap/js/index.js?v=2024030817',
        ] ) {
            for ( const rule of rules ) {
                assert.equal(matches(rule, url), false, rule + ' matches ' + url);
            }
        }
    });
});
