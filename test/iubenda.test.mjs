/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    iubenda's Cookie Solution. Everything asserted here was read out of the
    two files this family replaces - cdn.iubenda.com/cs/iubenda_cs.js and the
    450KB cookie_solution/iubenda_cs/1.112.0/core-en.js it fetches - and the
    TC strings are decoded with the IAB's own library rather than compared
    against themselves.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions, watchObservers,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { until } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';

const URL_PAGE = 'https://example.it/pagina';
const LOADER = 'https://cdn.iubenda.com/cs/iubenda_cs.js';

const PAGE = '<!doctype html><html lang="it"><head>' +
    '<script src="' + LOADER + '" charset="UTF-8" async></script>' +
    '</head><body>' +
    // Parked by their auto-blocker, with the three shapes it leaves behind.
    '<script id="ga" class="_iub_cs_activate" type="text/plain"' +
    ' data-iub-purposes="4" data-suppressedsrc="https://a.example/ga.js"' +
    ' data-keep="yes"></script>' +
    '<script id="ads" class="_iub_cs_activate" type="text/plain"' +
    ' data-iub-purposes="5" suppressedsrc="https://b.example/ads.js"></script>' +
    '<script id="inline" class="_iub_cs_activate-inline" type="text/plain"' +
    ' data-iub-purposes="2">window.inlineRan = 1;</script>' +
    '<iframe id="yt" class="_iub_cs_activate_iframe" data-iub-purposes="3"' +
    ' data-suppressedsrc="https://www.youtube.com/embed/x"></iframe>' +
    '<div id="cover" class="_iub_cs_activate-overlay">click to accept</div>' +
    // Theirs, and deliberately never freed: their own blocker decided against
    // this one.
    '<script id="notused" class="_iub_cs_activate_notused" type="text/plain"' +
    ' data-suppressedsrc="https://c.example/c.js"></script>' +
    // Not theirs.
    '<script id="notheirs" type="text/plain" src="https://d.example/d.js"></script>' +
    '<p id="content">x</p></body></html>';

const CONFIG = 'window._iub = window._iub || {};' +
    ' _iub.csConfiguration = { siteId: 1234567, cookiePolicyId: 7654321,' +
    ' lang: "it", perPurposeConsent: true, enableTcf: true, gdprApplies: true,' +
    ' purposes: "1,2,3,4,5" };';

let reject;
let unblock;
let accept;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('iubenda-reject.js');
    unblock = resources.get('iubenda-reject-unblock.js');
    accept = resources.get('iubenda-accept.js');
});

// These pages fetch nothing, so a freed external script would never say it
// loaded, and the release queue - one at a time, as theirs - would hold every
// tag behind it. A browser answers, load or error, for a script it fetches:
// this answers load, a turn after the script goes in. Not for a type that is
// not JavaScript or a module - text/babel - which a browser never fetches and
// never answers.
const answerLoads = w => {
    new w.MutationObserver(records => {
        for ( const record of records ) {
            for ( const node of record.addedNodes ) {
                if ( node.nodeName !== 'SCRIPT' ) { continue; }
                if ( node.hasAttribute('src') === false ) { continue; }
                const type = (node.getAttribute('type') || '').toLowerCase();
                if ( /^(module|text\/javascript)?$/.test(type) === false ) { continue; }
                w.setTimeout(( ) => { node.dispatchEvent(new w.Event('load')); }, 0);
            }
        }
    }).observe(w.document, { childList: true, subtree: true });
};

const boot = (which, options = {}) => runDom(
    which, options.url || URL_PAGE, options.html || PAGE,
    w => {
        answerLoads(w);
        w.__cb = [];
        w.dataLayer = [];
        w.eval(options.config === undefined ? CONFIG : options.config);
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

const win = (which, options = {}) => boot(which, options).window;

const plain = value => JSON.parse(JSON.stringify(value));

const record = w => {
    const raw = cookies(w).get('_iub_cs-7654321');
    if ( raw === undefined ) { return null; }
    return JSON.parse(decodeURIComponent(raw));
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

const state = (w, id) => {
    const element = w.document.getElementById(id);
    if ( element === null ) { return 'gone'; }
    return element.classList.contains('_iub_cs_activate-activated')
        ? 'freed'
        : 'parked';
};

/******************************************************************************/

describe('iubenda-reject', ( ) => {
    it('writes their record, by their own shape', ( ) => {
        const w = win(reject);
        const stored = record(w);
        assert.equal(typeof stored.timestamp, 'string');
        assert.match(stored.timestamp, /^\d{4}-\d{2}-\d{2}T/);
        assert.equal(stored.version, '1.112.0');
        // Purpose 1 is true in every mode: their own storeConsent forces it.
        assert.deepEqual(
            JSON.parse(JSON.stringify(stored.purposes)),
            { 1: true, 2: false, 3: false, 4: false, 5: false }
        );
        assert.equal(stored.consent, undefined, 'per-purpose, so no consent');
    });

    // Their own converter encodes a value that looks like JSON for cookie
    // storage and leaves it decoded for localStorage. The payload here would
    // survive either way, so the encoding is pinned on the raw cookie.
    it('url-encodes it the way their converter does', ( ) => {
        const w = win(reject);
        const raw = cookies(w).get('_iub_cs-7654321');
        assert.match(raw, /^%7B/, raw.slice(0, 40));
        assert.equal(raw.includes('{'), false);
        assert.deepEqual(
            Object.keys(JSON.parse(decodeURIComponent(raw))).sort(),
            [ 'purposes', 'timestamp', 'version' ]
        );
    });

    // Their storage id: "s" + siteId only where storage.useSiteId says so.
    it('names the cookie the way their storage id does', ( ) => {
        const plain = win(reject);
        assert.ok(cookies(plain).has('_iub_cs-7654321'), 'cookiePolicyId');
        const bySite = win(reject, {
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, storage: { useSiteId: true }'
            ),
        });
        assert.ok(cookies(bySite).has('_iub_cs-s1234567'), 'siteId');
    });

    it('writes their simple form where there is no per-purpose consent', ( ) => {
        const w = win(reject, {
            config: 'window._iub = { csConfiguration: {' +
                ' cookiePolicyId: 7654321, gdprApplies: true } };',
        });
        const stored = record(w);
        assert.equal(stored.consent, false);
        assert.equal(stored.purposes, undefined);
    });

    it('writes it with their own expiry and path', ( ) => {
        const dom = boot(reject);
        const [ cookie ] = cookiesInJar(dom, URL_PAGE, '_iub_cs-7654321');
        assert.equal(cookie.path, '/');
        assert.ok(cookie.expires instanceof Date);
        const days = (cookie.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 360 && days < 366, 'their 365 days, got ' + days);
    });

    it('carries an existing cons rather than minting one', ( ) => {
        const w = win(reject, {
            before: ww => {
                ww.document.cookie = '_iub_cs-7654321=' + encodeURIComponent(
                    JSON.stringify({
                        timestamp: '2026-01-01T00:00:00.000Z',
                        version: '1.100.0',
                        purposes: { 1: true, 2: true, 3: true, 4: true, 5: true },
                        cons: { rand: 'A1B2C3' },
                    })
                ) + '; path=/';
            },
        });
        const stored = record(w);
        assert.deepEqual(JSON.parse(JSON.stringify(stored.cons)), { rand: 'A1B2C3' });
        // And the acceptance it came with is gone.
        assert.equal(stored.purposes[5], false);
    });

    it('mints nothing where there was nothing', ( ) => {
        const w = win(reject);
        assert.equal(record(w).cons, undefined);
        assert.equal(w._iub.cs.api.getPreferenceId(), undefined);
    });

    it('answers their api with the refusal', ( ) => {
        const w = win(reject);
        const api = w._iub.cs.api;
        assert.equal(api.isConsentGiven(), false);
        assert.equal(api.isPreferenceExpressed(), true);
        assert.equal(api.getConsentAction(), 'reject');
        assert.deepEqual(
            JSON.parse(JSON.stringify(api.getPurposesState())),
            { 1: true, 2: false, 3: false, 4: false, 5: false }
        );
        const preferences = JSON.parse(JSON.stringify(api.getPreferences()));
        assert.equal(preferences.id, 7654321);
        assert.equal(preferences.purposes[4], false);
        assert.equal(api.gdprApplies(), true);
        assert.equal(api.ccpaApplies(), false);
        assert.equal(api.isCcpaOptedOut(), false);
        // Theirs answers this one true unconditionally.
        assert.equal(api.isGoogleNonPersonalizedAds(), true);
    });

    it('answers their arePurposesAccepted the way theirs does', async ( ) => {
        const w = win(reject);
        const api = w._iub.cs.api;
        assert.equal(await api.arePurposesAccepted([ 1 ]), true);
        assert.equal(await api.arePurposesAccepted([ 1, 4 ]), false);
        await assert.rejects(( ) => api.arePurposesAccepted([]));
    });

    // Every method their own api carries, so a page calling one gets an
    // answer rather than a TypeError.
    it('carries their whole api surface', ( ) => {
        const w = win(reject);
        const api = w._iub.cs.api;
        for ( const name of [
            'acceptAll', 'accessibilityWidget', 'arePurposesAccepted',
            'askCcpaOptOut', 'ccpaApplies', 'consentGiven',
            'emailMarketing', 'gdprApplies', 'getConsentAction',
            'getGoogleAdditionalConsent', 'getPreferenceId', 'getPreferences',
            'getPurposesState', 'getSupportedOptions', 'getUserPreferences',
            'isCcpaAcknowledged', 'isCcpaOptedOut', 'isConsentGiven',
            'isGoogleNonPersonalizedAds', 'isPreferenceExpressed',
            'lgpdApplies', 'openAdvertisingPreferences', 'openPreferences',
            'printErrors', 'rejectAll', 'resetCookies', 'resetStorage',
            'setConsentOnScrollOnElement', 'setPreferences', 'showBanner',
            'showCP', 'showTcfVendors', 'storeConsent',
        ] ) {
            assert.equal(typeof api[name], 'function', name);
        }
    });

    it('cannot be argued up by a page calling their own setters', ( ) => {
        const w = win(reject);
        const api = w._iub.cs.api;
        api.acceptAll();
        api.setPreferences({ purposes: { 5: true } });
        api.storeConsent(true);
        assert.equal(api.isConsentGiven(), false);
        assert.equal(record(w).purposes[5], false);
    });

    it('fires their callbacks, in their own order', async ( ) => {
        const seen = [];
        const w = win(reject, {
            config: CONFIG.replace('gdprApplies: true', 'gdprApplies: true,' +
                ' callback: {' +
                ' onReady: a => window.__cb.push("onReady:" + a),' +
                ' onConsentGiven: ( ) => window.__cb.push("onConsentGiven"),' +
                ' onConsentRejected: ( ) => window.__cb.push("onConsentRejected"),' +
                ' onPreferenceExpressed: ( ) => window.__cb.push("onPreferenceExpressed"),' +
                ' onPreferenceExpressedOrNotNeeded: ( ) => window.__cb.push("orNotNeeded"),' +
                ' onActivationDone: ( ) => window.__cb.push("onActivationDone") }'),
        });
        await settle(40);
        seen.push(...w.__cb);
        assert.deepEqual(seen, [
            'onReady:undefined',
            'onConsentRejected',
            'onPreferenceExpressed',
            'orNotNeeded',
            'onActivationDone',
        ]);
        assert.equal(w._iub.csReady, true);
    });

    // Their activator sets both flags, then calls onActivationDone.
    it('marks activation done before onActivationDone, as theirs does', async ( ) => {
        const w = win(reject, {
            config: CONFIG.replace('gdprApplies: true', 'gdprApplies: true,' +
                ' callback: { onActivationDone: ( ) => window.__cb.push(' +
                'String(window._iub.csActivationDone) + "/" +' +
                ' String(window._iub.csActivationInProgress)) }'),
        });
        assert.equal(w._iub.csActivationDone, undefined, 'not before their time');
        await settle(40);
        assert.deepEqual(w.__cb, [ 'true/false' ]);
        assert.equal(w._iub.csActivationDone, true);
    });

    // Their fireCallback prefers onConsentRead where a page defined one.
    it('prefers their onConsentRead over onConsentRejected', async ( ) => {
        const w = win(reject, {
            config: CONFIG.replace('gdprApplies: true', 'gdprApplies: true,' +
                ' callback: {' +
                ' onConsentRead: ( ) => window.__cb.push("onConsentRead"),' +
                ' onConsentRejected: ( ) => window.__cb.push("onConsentRejected") }'),
        });
        await settle(40);
        assert.deepEqual(w.__cb, [ 'onConsentRead' ]);
    });

    // boot() hands every test a dataLayer, which is why nothing here covered a
    // page without one until 1.0.25 - the same blind spot comparison.mjs had
    // with gtag, in the harness this time. Their Be.start() does
    // window[name] = window[name] || [] before anything sends.
    it('makes their data layer where the page has none, as their start does',
        async ( ) => {
            const w = win(reject, {
                // Their own gate for making it: !0 === googleConsentMode,
                // which is not the !1 !== n their sender pushes under.
                config: CONFIG.replace('purposes: "1,2,3,4,5"',
                    'purposes: "1,2,3,4,5", googleConsentMode: true'),
                before: ww => { delete ww.dataLayer; },
            });
            assert.ok(Array.isArray(w.dataLayer), 'made it');
            assert.equal(w.dataLayer.length, 1, 'the default first, on its own');
            await settle(40);
            assert.equal(w.dataLayer.length, 2);
            assert.deepEqual(Array.from(w.dataLayer[0]).slice(0, 2),
                [ 'consent', 'default' ]);
            assert.deepEqual(Array.from(w.dataLayer[1]).slice(0, 2),
                [ 'consent', 'update' ]);
        });

    // Where the tenant never set it, theirs makes no layer and its push is
    // guarded by void 0 !== t, so it sends nothing on a page without one.
    // 1.0.25 made one here and sent where theirs is silent.
    it('makes no layer on a tenant that never asked for consent mode',
        async ( ) => {
            const w = win(reject, { before: ww => { delete ww.dataLayer; } });
            await settle(40);
            assert.equal(w.dataLayer, undefined);
        });

    // And not over the page's own: only a hole is filled.
    it('leaves something else under that name to the page', async ( ) => {
        const w = win(reject, {
            before: ww => { ww.dataLayer = { mine: true }; },
        });
        await settle(40);
        assert.deepEqual(plain(w.dataLayer), { mine: true });
    });

    // Their default goes in as the resource runs; their update waits, which is
    // where their own async core would have put it.
    it('tells google consent mode denied, by their mapping', async ( ) => {
        const w = win(reject);
        assert.equal(w.dataLayer.length, 1, 'the default first, on its own');
        await settle(40);
        assert.equal(w.dataLayer.length, 2);
        const [ first, second ] = w.dataLayer;
        // Across realms, deepEqual on their array is never reference-equal.
        assert.deepEqual(Array.from(first).slice(0, 2), [ 'consent', 'default' ]);
        assert.deepEqual(Array.from(second).slice(0, 2), [ 'consent', 'update' ]);
        assert.deepEqual(JSON.parse(JSON.stringify(second[2])), {
            analytics_storage: 'denied',
            ad_storage: 'denied',
            functionality_storage: 'denied',
            personalization_storage: 'denied',
            security_storage: 'denied',
            ad_personalization: 'denied',
            ad_user_data: 'denied',
        });
    });

    it('prefers their gtag where the page has one', async ( ) => {
        const calls = [];
        const w = win(reject, {
            before: ww => {
                ww.gtag = (...args) => { calls.push(args); };
            },
        });
        await settle(40);
        assert.equal(w.dataLayer.length, 0, 'not pushed as well');
        assert.equal(calls.length, 2);
        assert.deepEqual(Array.from(calls[1]).slice(0, 2), [ 'consent', 'update' ]);
    });

    // Their template mode pushes to two data layers of their own, and strips
    // the two newer signals out of the first.
    it('honours their template mode', async ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'gdprApplies: true',
                'gdprApplies: true, googleConsentMode: "template"'
            ),
        });
        await settle(40);
        assert.equal(w.dataLayer.length, 0);
        assert.equal(w._iub.gtmDataLayer.length, 2);
        assert.equal(w._iub.gtmDataLayerV2.length, 2);
        const stripped = w._iub.gtmDataLayer[1][2];
        assert.equal(stripped.ad_user_data, undefined);
        assert.equal(stripped.ad_personalization, undefined);
        assert.equal(stripped.ad_storage, 'denied');
        assert.equal(w._iub.gtmDataLayerV2[1][2].ad_user_data, 'denied');
    });

    it('says nothing to google where their tenant turned it off', async ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'gdprApplies: true', 'gdprApplies: true, googleConsentMode: false'
            ),
        });
        await settle(40);
        assert.equal(w.dataLayer.length, 0);
    });

    // Their own sender looks for a default already in the data layer before
    // sending anything, so one the page pushed first is left alone.
    it('leaves a default the page pushed first alone', async ( ) => {
        const w = win(reject, {
            before: ww => {
                ww.dataLayer.push([
                    'consent', 'default', { ad_storage: 'denied' },
                ]);
            },
        });
        await settle(40);
        const kinds = w.dataLayer.map(entry => Array.from(entry)[1]);
        assert.deepEqual(kinds, [ 'default', 'update' ], kinds.join(','));
        assert.equal(w.iubendaConsentRR.state().told, 1, 'only the update');
    });

    // A page's own gtag default lands after a resource that runs at
    // document_start, so an update pushed then would be overridden by it.
    it('puts their update after a default the page pushes later', async ( ) => {
        const w = win(reject);
        w.dataLayer.push([ 'consent', 'default', { ad_storage: 'granted' } ]);
        await settle(40);
        const last = Array.from(w.dataLayer[w.dataLayer.length - 1]);
        assert.deepEqual(last.slice(0, 2), [ 'consent', 'update' ]);
        assert.equal(last[2].ad_storage, 'denied');
    });

    it('leaves their parked tags exactly where they are', ( ) => {
        const w = win(reject);
        for ( const id of [ 'ga', 'ads', 'inline', 'yt', 'notused' ] ) {
            assert.equal(state(w, id), 'parked', id);
        }
        assert.ok(w.document.getElementById('cover'), 'their cover stays');
        assert.equal(w.inlineRan, undefined);
    });

    it('installs their pubsub, with its replay', ( ) => {
        const w = win(reject);
        const pubSub = w._cmp.pubSub;
        assert.equal(typeof pubSub.subscribe, 'function');
        const seen = [];
        pubSub.publish('topic', 'publisher', { a: 1 }, true);
        pubSub.subscribe('topic', 'me', message => { seen.push(message.a); });
        assert.deepEqual(seen, [ 1 ], 'a replayed publisher reaches a late subscriber');
        pubSub.unsubscribe('me', 'topic');
        pubSub.publish('topic', 'publisher', { a: 2 });
        assert.deepEqual(seen, [ 1 ]);
    });

    it('sets what their loader sets on _iub', ( ) => {
        const w = win(reject);
        assert.equal(w._iub.csConfigLegacy, false);
        assert.equal(w._iub.GVL2, 224);
        assert.equal(w._iub.GVL3, 191);
        assert.equal(w._iub.vendorsCountGVL3, 1250);
        assert.equal(typeof w._iub.invTcfC, 'number');
    });

    it('asks for nothing and sends nothing', async ( ) => {
        const asked = [];
        const w = win(reject, {
            before: ww => {
                ww.fetch = url => { asked.push(String(url)); return Promise.reject(); };
                ww.navigator.sendBeacon = url => { asked.push(String(url)); return true; };
                ww.XMLHttpRequest = class {
                    open(method, url) { asked.push(String(url)); }
                    send( ) {}
                    setRequestHeader( ) {}
                };
            },
        });
        await settle(60);
        assert.deepEqual(asked, []);
        assert.equal(
            w.document.querySelectorAll('script[src*="iubenda"]').length, 1,
            'only the tag this stands in for'
        );
    });
});

/******************************************************************************/

describe('iubenda, the IAB layer', ( ) => {
    const decode = w => {
        const raw = cookies(w).get('euconsent-v2');
        assert.ok(raw, 'their tcfV2Name cookie');
        return TCString.decode(raw);
    };

    it('refuses as cmp 123, and writes the cookie their config names', ( ) => {
        const w = win(reject);
        const tc = decode(w);
        assert.equal(tc.cmpId, 123);
        assert.equal(tc.policyVersion, 5);
        assert.equal(tc.vendorListVersion, 191);
        assert.equal(tc.isServiceSpecific, true);
        assert.equal(tc.publisherCountryCode, 'AA');
        assert.equal(tc.consentLanguage, 'IT', 'the document language');
        for ( let id = 1; id <= 11; id += 1 ) {
            assert.equal(tc.purposeConsents.has(id), false, 'purpose ' + id);
            assert.equal(
                tc.purposeLegitimateInterests.has(id), false, 'li ' + id
            );
        }
        assert.equal(tc.vendorConsents.has(1), false);
        assert.equal(tc.vendorLegitimateInterests.has(1), false);
        assert.equal(tc.specialFeatureOptins.has(1), false);
    });

    it('answers their own stub shape, which hands back its queue', ( ) => {
        const answers = [];
        const w = win(reject, {
            before: ww => {
                // Their cs/tcf/stub-v2.js: no arguments returns the array.
                const parked = [ [ 'getTCData', 2, (data, ok) => {
                    answers.push([ ok, data && data.cmpId ]);
                } ] ];
                ww.__tcfapi = function() {
                    if ( arguments.length === 0 ) { return parked; }
                };
            },
        });
        assert.deepEqual(answers, [ [ true, 123 ] ]);
        assert.equal(typeof w.__tcfapi, 'function');
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (win(reject)).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('answers ping, getTCData and the listeners', ( ) => {
        const w = win(reject);
        const seen = {};
        w.__tcfapi('ping', 2, data => { seen.ping = data; });
        assert.equal(seen.ping.cmpId, 123);
        assert.equal(seen.ping.gdprApplies, true);
        assert.equal(seen.ping.cmpStatus, 'loaded');
        assert.equal(seen.ping.gvlVersion, 191);
        w.__tcfapi('getTCData', 2, data => { seen.data = data; });
        assert.equal(seen.data.addtlConsent, '2~~dv');
        assert.equal(assertDisclosure(seen.data), 0, 'nothing granted, nothing disclosed');
        assert.equal(seen.data.eventStatus, 'tcloaded');
        let listenerId;
        w.__tcfapi('addEventListener', 2, data => { listenerId = data.listenerId; });
        assert.equal(typeof listenerId, 'number');
        let removed;
        w.__tcfapi('removeEventListener', 2, ok => { removed = ok; }, listenerId);
        assert.equal(removed, true);
        let answered = 'untouched';
        w.__tcfapi('getTCData', 1, (data, ok) => { answered = ok; });
        assert.equal(answered, false, 'any version but 2 is refused');
    });

    // Their safe-tcf-v2.js is @iabtcf/cmpapi: new Set([0, 2, undefined, null]),
    // a string as its number; remove calls back (removed, removed !== null).
    it('takes the versions safe-tcf-v2.js takes, and says a removal succeeded', ( ) => {
        const w = win(reject);
        const answers = [];
        for ( const version of [ 2, '2', 0, '0', undefined, null, 1, 3, 'x' ] ) {
            w.__tcfapi('ping', version, (data, ok) => { answers.push(ok); });
        }
        assert.deepEqual(answers, [ true, true, true, true, true, true, false, false, false ]);
        let listenerId;
        w.__tcfapi('addEventListener', 2, data => { listenerId = data.listenerId; });
        const removed = [];
        w.__tcfapi('removeEventListener', 2, (value, ok) => { removed.push([ value, ok ]); }, listenerId);
        assert.deepEqual(removed, [ [ true, true ] ]);
    });

    // Their own cmp library sets apiVersion to the string "2" and their ping
    // hands back String(B.apiVersion) - not "2.2".
    it('answers the api version their own library answers', ( ) => {
        const w = win(reject);
        let ping;
        w.__tcfapi('ping', 2, data => { ping = data; });
        assert.equal(ping.apiVersion, '2');
    });

    it('carries their tenant cmpVersion where one is set', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'enableTcf: true', 'enableTcf: true, cmpVersion: { tcf: 7 }'
            ),
        });
        assert.equal(TCString.decode(cookies(w).get('euconsent-v2')).cmpVersion, 7);
        // And their TCF module's own 398 where it is undefined, or not a
        // version - theirs takes it with ||, so 0 is none too.
        const plain = win(reject);
        assert.equal(
            TCString.decode(cookies(plain).get('euconsent-v2')).cmpVersion, 398
        );
        for ( const bad of [ '0', '-1', '4096', '2.5', '"7"' ] ) {
            const other = win(reject, {
                config: CONFIG.replace('enableTcf: true', 'enableTcf: true, cmpVersion: { tcf: ' + bad + ' }'),
            });
            assert.equal(TCString.decode(cookies(other).get('euconsent-v2')).cmpVersion, 398, 'for ' + bad);
        }
    });

    it('puts their locator frame where vendors look for it', ( ) => {
        const w = win(reject);
        assert.equal(
            w.document.querySelectorAll('iframe[name="__tcfapiLocator"]').length,
            1
        );
    });

    it('stays out where their tenant has it off', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace('enableTcf: true', 'enableTcf: false'),
        });
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
        assert.equal(w.__tcfapi, undefined);
    });

    it('writes it under the name their config gives it', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'enableTcf: true',
                'enableTcf: true, preferenceCookie: { tcfV2Name: "iub-tc" }'
            ),
        });
        assert.ok(cookies(w).get('iub-tc'), 'their own name');
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
    });

    // Their core's own reading of the name: every %{cookie_policy_id} the
    // tenant's id, trimmed - so the refusal lands on the cookie an earlier
    // acceptance of theirs was written to.
    it('puts their cookie policy id into the name, as theirs does', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'enableTcf: true',
                'enableTcf: true, preferenceCookie: { tcfV2Name: "  tc-%{cookie_policy_id}-%{cookie_policy_id} " }'
            ),
        });
        assert.ok(cookies(w).get('tc-7654321-7654321'), [ ...cookies(w).keys() ].join(','));
        assert.equal([ ...cookies(w).keys() ].some(k => k.includes('%')), false);
    });

    it('falls back to euconsent-v2 where the name is blank, as theirs does', ( ) => {
        for ( const name of [ '""', '"   "', '42' ] ) {
            const w = win(reject, {
                config: CONFIG.replace(
                    'enableTcf: true',
                    'enableTcf: true, preferenceCookie: { tcfV2Name: ' + name + ' }'
                ),
            });
            assert.ok(cookies(w).get('euconsent-v2'), 'for ' + name);
            // A nameless cookie reads back with no "=" at all.
            const bare = String(w.document.cookie).split(';')
                .filter(part => part.trim() !== '' && part.indexOf('=') === -1);
            assert.deepEqual(bare, [], 'no nameless cookie for ' + name);
            assert.equal(cookies(w).has('42'), false);
        }
    });

    // Their safe-tcf-v2.js: the tenant's cmpId.tcf first, 123 behind it.
    it('answers as the tenant\'s own cmp id where it set one', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace('enableTcf: true', 'enableTcf: true, cmpId: { tcf: 300 }'),
        });
        assert.equal(TCString.decode(cookies(w).get('euconsent-v2')).cmpId, 300);
        let ping;
        w.__tcfapi('ping', 2, data => { ping = data; });
        assert.equal(ping.cmpId, 300);
        // Not a cmp id the string can carry: theirs, 123.
        for ( const bad of [ '0', '-4', '4096', '1.5', '"300"', 'null' ] ) {
            const other = win(reject, {
                config: CONFIG.replace('enableTcf: true', 'enableTcf: true, cmpId: { tcf: ' + bad + ' }'),
            });
            assert.equal(TCString.decode(cookies(other).get('euconsent-v2')).cmpId, 123, 'for ' + bad);
        }
    });
});

/******************************************************************************/

// Freed the way their own activator frees: a page that runs what it is
// given, the resource inline in <head> where a redirect lands, and their
// parked tags in <body> below it.
const live = (body, before) => {
    const dom = new JSDOM('<!doctype html><html><head><script>' +
        (before || '') + CONFIG + '</script><script>' + unblock +
        '</script></head><body>' + body + '<p id="end">end</p></body></html>', {
        url: URL_PAGE,
        runScripts: 'dangerously',
        virtualConsole: new VirtualConsole(),
    });
    return dom.window;
};

describe('iubenda-reject-unblock, as their activator frees', ( ) => {
    it('frees a script only to a url that is not code', async ( ) => {
        // restore() refuses one on everything it frees in place, and this
        // path did not, so the same markup was left parked on an iframe and
        // freed onto a script. DOMPurify's default keeps class and data-*,
        // so a visitor's post can carry their activator class.
        const w = win(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<script id="js" class="_iub_cs_activate" type="text/plain"' +
            ' data-suppressedsrc="javascript:window.pwned = 1"></script>' +
            '<script id="tab" class="_iub_cs_activate" type="text/plain"' +
            ' data-suppressedsrc="java&#9;script:window.pwned = 1"></script>' +
            // Their other spelling of the same attribute.
            '<script id="plainname" class="_iub_cs_activate" type="text/plain"' +
            ' suppressedsrc="javascript:window.pwned = 1"></script>' +
            // On a script a data: src is code this origin runs, so it has to
            // be a web address outright (1.0.22). Their img path still takes
            // a data: one - that is a real inline image.
            '<script id="data" class="_iub_cs_activate" type="text/plain"' +
            ' data-suppressedsrc="data:text/javascript,window.pwned = 1"></script>' +
            '<script id="ok" class="_iub_cs_activate" type="text/plain"' +
            ' data-suppressedsrc="https://a.example/c.js"></script>' +
            '</body></html>' });
        const by = id => w.document.getElementById(id);
        for ( let i = 0; i < 100 && by('ok').getAttribute('type') !== null; i++ ) {
            await settle(20);
        }
        // The one that is not code is freed, so the pass is seen to have run.
        assert.equal(by('ok').getAttribute('src'), 'https://a.example/c.js');
        // The rest stay parked, as their type still says, and nothing ran.
        for ( const id of [ 'js', 'tab', 'plainname', 'data' ] ) {
            assert.equal(by(id).getAttribute('type'), 'text/plain', id);
            assert.equal(by(id).hasAttribute('src'), false, id);
        }
        assert.equal(w.pwned, undefined);
    });

    it('gives a freed script the type their blocker kept', async ( ) => {
        const w = win(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<script id="m" class="_iub_cs_activate" type="text/plain"' +
            ' suppressedtype="module" data-suppressedsrc="https://a.example/m.js"></script>' +
            '<script id="t" class="_iub_cs_activate" type="text/plain"' +
            ' data-iub-type="text/babel" data-suppressedsrc="https://a.example/t.js"></script>' +
            '<script id="c" class="_iub_cs_activate" type="text/plain"' +
            ' data-suppressedsrc="https://a.example/c.js"></script>' +
            '</body></html>' });
        const by = id => w.document.getElementById(id);
        // Freed one at a time, each after the last one's load or error,
        // which jsdom fires when its fetch fails - later under a busy run.
        for ( let i = 0; i < 100 && by('c').getAttribute('type') !== null; i++ ) {
            await settle(20);
        }
        assert.equal(by('m').getAttribute('type'), 'module');
        assert.equal(by('m').getAttribute('src'), 'https://a.example/m.js');
        assert.equal(by('t').getAttribute('type'), 'text/babel');
        assert.equal(by('t').hasAttribute('data-iub-type'), false);
        assert.equal(by('c').getAttribute('type'), null, 'an ordinary script');
    });

    // A browser empties the nonce attribute once the page is parsed and
    // keeps the value on the element: that is what has to be carried.
    it('carries the nonce the element holds, not the emptied attribute', async ( ) => {
        const w = win(unblock, {
            html: '<!doctype html><html><head></head><body>' +
                '<script id="n" class="_iub_cs_activate" type="text/plain" nonce="abc"' +
                ' data-suppressedsrc="https://a.example/n.js"></script></body></html>',
            before: ww => {
                const node = ww.document.getElementById('n');
                node.setAttribute('nonce', '');
                Object.defineProperty(node, 'nonce', { value: 'abc' });
            },
        });
        await settle(40);
        assert.equal(w.document.getElementById('n').getAttribute('nonce'), 'abc');
    });

    it('frees a picture where it stands, its image and its sources', async ( ) => {
        const w = win(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<picture id="p" class="_iub_cs_activate">' +
            '<source id="s" data-suppressedsrcset="https://a.example/a.webp">' +
            '<img id="i" data-suppressedsrc="https://a.example/a.jpg"></picture>' +
            '</body></html>' });
        await settle(40);
        const by = id => w.document.getElementById(id);
        assert.ok(by('p').classList.contains('_iub_cs_activate-activated'));
        assert.equal(by('i').getAttribute('src'), 'https://a.example/a.jpg');
        assert.equal(by('s').getAttribute('srcset'), 'https://a.example/a.webp');
        assert.equal(by('s').hasAttribute('data-suppressedsrcset'), false);
    });

    it('brings back the sources and tracks inside a video', async ( ) => {
        const w = win(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<video id="v" class="_iub_cs_activate" data-suppressedposter="https://a.example/p.jpg">' +
            '<source id="vs" data-suppressedsrc="https://a.example/v.mp4">' +
            '<track id="vt" suppressedsrc="https://a.example/v.vtt"></video>' +
            '</body></html>' });
        await settle(40);
        const by = id => w.document.getElementById(id);
        assert.equal(by('v').getAttribute('poster'), 'https://a.example/p.jpg');
        assert.equal(by('vs').getAttribute('src'), 'https://a.example/v.mp4');
        assert.equal(by('vt').getAttribute('src'), 'https://a.example/v.vtt');
    });

    it('puts back the content their blocker kept, and keeps what is there', async ( ) => {
        const w = win(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<div id="e" class="_iub_cs_activate" suppressedcontent="&lt;b id=&quot;inner&quot;&gt;hi&lt;/b&gt;"></div>' +
            '<div id="k" class="_iub_cs_activate" data-suppressedsrc="https://a.example/k">' +
            '<span id="child">kept</span></div>' +
            '</body></html>' });
        await settle(40);
        const by = id => w.document.getElementById(id);
        assert.ok(by('inner'), 'the kept content');
        assert.equal(by('e').parentNode.tagName, 'BODY');
        assert.ok(by('child'), 'an element freed where it stands keeps its children');
        assert.equal(by('k').getAttribute('src'), 'https://a.example/k');
    });

    // Strict code assigning over a frozen document.write throws: the
    // snippet has to run anyway, as it did before writes were caught.
    it('still frees a snippet on a page that froze document.write', async ( ) => {
        const w = live('<script class="_iub_cs_activate-inline" type="text/plain">' +
            'window.__ranFrozen = 1;</script>',
            'Object.defineProperty(document, "write", { value: function() {},' +
            ' writable: false, configurable: false });');
        await settle(60);
        assert.equal(w.__ranFrozen, 1);
    });

    // Their activateSnippets goes one tag at a time, in document order, each
    // waiting on the one before: an external script until it loads or fails.
    // Real (intercepted) loads here, the resource inline in <head>.
    const loading = async (body, failing = '') => {
        const loads = requestInterceptor(request => new Promise(resolve => {
            const name = request.url.split('/').pop();
            // One the browser never fetches - a nomodule tag where modules
            // work - answers nothing at all.
            if ( name.startsWith('never') ) { return; }
            setTimeout(( ) => {
                resolve(failing !== '' && request.url.includes(failing)
                    ? new Response('', { status: 404 })
                    : new Response('(window.ran = window.ran || []).push("' +
                        name + '")', {
                        headers: { 'Content-Type': 'application/javascript' },
                    }));
            }, name.startsWith('slow') ? 150 : 5);
        }));
        const dom = new JSDOM('<!doctype html><html><head><script>' + CONFIG +
            '</script><script>' + unblock + '</script></head><body>' + body +
            '</body></html>', {
            url: URL_PAGE, runScripts: 'dangerously',
            resources: { interceptors: [ loads ] },
            virtualConsole: new VirtualConsole(),
        });
        await settle(600);
        return dom.window;
    };
    const external = (name, extra = '') =>
        '<script class="_iub_cs_activate" type="text/plain"' + extra +
        ' data-suppressedsrc="https://a.example/' + name + '"></script>';
    const snippet = name =>
        '<script class="_iub_cs_activate-inline" type="text/plain">' +
        '(window.ran = window.ran || []).push("' + name + '")</script>';

    it('runs freed scripts one at a time, an external one loaded before the next', async ( ) => {
        const w = await loading(external('slow-lib.js') + snippet('first') +
            external('fast.js') + snippet('second'));
        assert.deepEqual(plain(w.ran), [ 'slow-lib.js', 'first', 'fast.js', 'second' ]);
    });

    it('goes on past one that fails, and keeps an onload the page wrote', async ( ) => {
        const w = await loading(external('slow-gone.js') + snippet('after failed') +
            external('lib.js', ' onload="window.ran.push(\'page onload\')"') +
            snippet('after'), 'slow-gone');
        assert.deepEqual(plain(w.ran), [ 'after failed', 'lib.js', 'page onload', 'after' ]);
    });

    // jsdom fetches a nomodule tag and holds a later external one behind
    // it, so inline snippets follow it here.
    it('waits on neither a nomodule tag nor one with no code at all', async ( ) => {
        const w = await loading(external('never.js', ' nomodule') + snippet('first') +
            '<script class="_iub_cs_activate" type="text/plain"></script>' +
            snippet('second'));
        assert.deepEqual(plain(w.ran), [ 'first', 'second' ]);
    });

    it('runs a freed snippet wrapped as CDATA, as theirs strips it', async ( ) => {
        const w = live('<script class="_iub_cs_activate-inline" type="text/plain">' +
            '<![CDATA[ window.__cdata = 1; ]]></script>');
        await settle(60);
        assert.equal(w.__cdata, 1);
    });

    // An old ad tag writes. Freed once the page is parsed, a write left to
    // the browser opens the document again and wipes it.
    it('puts what a freed snippet writes after it, and keeps the page', async ( ) => {
        const w = live('');
        await settle(60);
        // What a browser does with a write once the page is parsed - opens
        // it again, which empties it - and jsdom does not.
        for ( const name of [ 'write', 'writeln' ] ) {
            w.Document.prototype[name] = function( ) {
                this.documentElement.innerHTML = '';
            };
        }
        const parked = w.document.createElement('script');
        parked.className = '_iub_cs_activate-inline';
        parked.type = 'text/plain';
        parked.text = 'document.write(\'<p id="wrote">w</p><script>' +
            'document.write("<i id=deep></i>")<\\/script>\');';
        w.document.body.insertBefore(parked, w.document.getElementById('end'));
        await settle(60);
        const doc = w.document;
        assert.ok(doc.getElementById('end'), 'the page is still there');
        const wrote = doc.getElementById('wrote');
        assert.ok(wrote, 'what it wrote');
        assert.ok(doc.getElementById('deep'), 'and what that wrote');
        assert.equal(wrote.compareDocumentPosition(doc.getElementById('end')) &
            w.Node.DOCUMENT_POSITION_FOLLOWING, w.Node.DOCUMENT_POSITION_FOLLOWING,
            'where the snippet stood');
        assert.equal(Object.prototype.hasOwnProperty.call(doc, 'write'), false,
            'document.write is theirs again');
    });
});

describe('iubenda-reject-unblock', ( ) => {
    it('frees what their blocker parked, by their own markers', async ( ) => {
        const w = win(unblock);
        await settle(60);
        // The copy carries their attributes over, id included, so what the
        // id now finds is the freed one.
        const freedGa = w.document.querySelector(
            'script[src="https://a.example/ga.js"]'
        );
        assert.ok(freedGa, 'the copy carries the suppressed src');
        assert.equal(freedGa.id, 'ga');
        assert.equal(state(w, 'ga'), 'freed');
        assert.equal(freedGa.getAttribute('data-keep'), 'yes', 'and the rest');
        assert.equal(freedGa.getAttribute('type'), null, 'their type goes');
        assert.equal(freedGa.getAttribute('data-suppressedsrc'), null);
        assert.ok(freedGa.classList.contains('_iub_cs_activate-activated'));
        const freedAds = w.document.querySelector(
            'script[src="https://b.example/ads.js"]'
        );
        assert.ok(freedAds, 'their undashed suppressedsrc too');
        assert.equal(
            freedAds.getAttribute('suppressedsrc'), null,
            'and the undashed marker does not ride along on the copy'
        );
        const yt = w.document.getElementById('yt');
        assert.equal(yt.getAttribute('src'), 'https://www.youtube.com/embed/x');
        assert.equal(state(w, 'yt'), 'freed');
        assert.equal(w.document.getElementById('cover'), null, 'their cover goes');
    });

    // Theirs restores href on a <link> alone; any other tag gets it here
    // only to a web address, since class and data-* survive a sanitizer.
    it('frees a link on any other tag only to a web address', async ( ) => {
        const html = '<!doctype html><html lang="it"><head>' +
            '<link id="css" class="_iub_cs_activate" rel="stylesheet"' +
            ' suppressedhref="data:text/css,p{}">' +
            '</head><body>' +
            '<a id="js" class="_iub_cs_activate"' +
            ' data-suppressedhref="javascript:alert(1)">x</a>' +
            '<a id="tab" class="_iub_cs_activate"' +
            ' data-suppressedhref="java&#9;script:alert(1)">x</a>' +
            '<a id="bad" class="_iub_cs_activate" data-suppressedhref="http://[">x</a>' +
            '<img id="gif" class="_iub_cs_activate" suppressedsrc="data:image/gif,x">' +
            '<a id="rel" class="_iub_cs_activate" data-suppressedhref="/pagina">x</a>' +
            '<a id="plain" class="_iub_cs_activate"' +
            ' data-suppressedhref="http://a.example/p">x</a>' +
            '<a id="abs" class="_iub_cs_activate"' +
            ' data-suppressedhref="https://a.example/p">x</a>' +
            '<p id="content">x</p></body></html>';
        const w = win(unblock, { html });
        await settle(80);
        const node = id => w.document.getElementById(id);
        for ( const id of [ 'js', 'tab', 'bad' ] ) {
            assert.equal(node(id).hasAttribute('href'), false, id);
        }
        assert.ok(node('bad').classList.contains('_iub_cs_activate-activated'), 'still freed');
        assert.equal(node('css').getAttribute('href'), 'data:text/css,p{}', 'theirs for a link');
        assert.equal(node('rel').getAttribute('href'), '/pagina');
        assert.equal(node('gif').getAttribute('src'), 'data:image/gif,x', 'src as theirs');
        assert.equal(node('plain').getAttribute('href'), 'http://a.example/p');
        assert.equal(node('abs').getAttribute('href'), 'https://a.example/p');
    });

    // Their own activators restore href for a link, poster for a video and
    // data for an object, through the same suppressed reader as src.
    it('frees what their blocker parked beyond src', async ( ) => {
        const html = '<!doctype html><html lang="it"><head></head><body>' +
            '<link id="css" class="_iub_cs_activate" rel="stylesheet"' +
            ' data-iub-purposes="3" suppressedhref="https://a.example/a.css">' +
            '<video id="vid" class="_iub_cs_activate" data-iub-purposes="3"' +
            ' suppressedposter="https://a.example/p.jpg"' +
            ' data-suppressedsrc="https://a.example/v.mp4"></video>' +
            '<object id="obj" class="_iub_cs_activate" data-iub-purposes="3"' +
            ' suppresseddata="https://a.example/o.swf"></object>' +
            '<p id="content">x</p></body></html>';
        const w = win(unblock, { html });
        await settle(80);
        const css = w.document.getElementById('css');
        assert.equal(css.getAttribute('href'), 'https://a.example/a.css');
        assert.equal(css.getAttribute('suppressedhref'), null, 'marker gone');
        assert.ok(css.classList.contains('_iub_cs_activate-activated'));
        const vid = w.document.getElementById('vid');
        assert.equal(vid.getAttribute('poster'), 'https://a.example/p.jpg');
        assert.equal(vid.getAttribute('src'), 'https://a.example/v.mp4');
        assert.equal(vid.getAttribute('data-suppressedsrc'), null);
        assert.equal(
            w.document.getElementById('obj').getAttribute('data'),
            'https://a.example/o.swf'
        );
    });

    it('leaves alone what their blocker marked as not used', async ( ) => {
        const w = win(unblock);
        await settle(60);
        assert.equal(state(w, 'notused'), 'parked');
        assert.equal(
            w.document.getElementById('notheirs').getAttribute('type'),
            'text/plain',
            'and a tag that is not theirs'
        );
    });

    // Their data-iub-purposes names what a tag waits for, and a purpose the
    // tenant never defined is not one this can report as on.
    it('leaves a tag waiting on a purpose their tenant never defined', async ( ) => {
        const html = PAGE.replace(
            'data-iub-purposes="4" data-suppressedsrc="https://a.example/ga.js"',
            'data-iub-purposes="5" data-suppressedsrc="https://a.example/ga.js"'
        );
        const w = win(unblock, {
            html,
            config: CONFIG.replace('purposes: "1,2,3,4,5"', 'purposes: "1,2,3"'),
        });
        await settle(80);
        assert.equal(
            w.document.querySelector('script[src="https://a.example/ga.js"]'),
            null,
            'purpose 5 is not theirs to consent to'
        );
        assert.equal(state(w, 'ga'), 'parked');
        // One the tenant does define still goes.
        assert.ok(w.document.getElementById('inline'));
    });

    it('frees a tag the parser delivers after it ran', async ( ) => {
        const w = win(unblock);
        await settle(40);
        const late = w.document.createElement('script');
        late.id = 'late';
        late.className = '_iub_cs_activate';
        late.type = 'text/plain';
        late.setAttribute('data-iub-purposes', '4');
        late.setAttribute('data-suppressedsrc', 'https://l.example/l.js');
        w.document.body.append(late);
        await settle(200);
        assert.ok(
            w.document.querySelector('script[src="https://l.example/l.js"]'),
            'the pass runs again as the document arrives'
        );
    });

    it('does not free its own work over and over', async ( ) => {
        const w = win(unblock);
        await settle(200);
        const settled = w.document.querySelectorAll('script').length;
        await settle(250);
        assert.equal(w.document.querySelectorAll('script').length, settled);
    });

    it('stores and sends the same refusal', async ( ) => {
        const w = win(unblock);
        await settle(40);
        assert.deepEqual(
            JSON.parse(JSON.stringify(record(w).purposes)),
            { 1: true, 2: false, 3: false, 4: false, 5: false }
        );
        assert.equal(w.dataLayer[1][2].ad_storage, 'denied');
        const tc = TCString.decode(cookies(w).get('euconsent-v2'));
        assert.equal(tc.purposeConsents.has(4), false);
        assert.equal(tc.vendorConsents.has(1), false);
    });

    it('and tells the page every purpose is on', ( ) => {
        const w = win(unblock);
        const api = w._iub.cs.api;
        assert.equal(api.isConsentGiven(), true);
        assert.deepEqual(
            JSON.parse(JSON.stringify(api.getPurposesState())),
            { 1: true, 2: true, 3: true, 4: true, 5: true }
        );
    });
});

/******************************************************************************/

describe('iubenda-accept', ( ) => {
    it('grants in their record', ( ) => {
        const w = win(accept);
        assert.deepEqual(
            JSON.parse(JSON.stringify(record(w).purposes)),
            { 1: true, 2: true, 3: true, 4: true, 5: true }
        );
    });

    it('grants their simple form too', ( ) => {
        const w = win(accept, {
            config: 'window._iub = { csConfiguration: {' +
                ' cookiePolicyId: 7654321, gdprApplies: true } };',
        });
        assert.equal(record(w).consent, true);
    });

    it('tells google consent mode granted', async ( ) => {
        const w = win(accept);
        await settle(40);
        assert.deepEqual(JSON.parse(JSON.stringify(w.dataLayer[1][2])), {
            analytics_storage: 'granted',
            ad_storage: 'granted',
            functionality_storage: 'granted',
            personalization_storage: 'granted',
            security_storage: 'granted',
            ad_personalization: 'granted',
            ad_user_data: 'granted',
        });
    });

    it('grants in the IAB string, to their own vendor count', ( ) => {
        const w = win(accept);
        const tc = TCString.decode(cookies(w).get('euconsent-v2'));
        assert.equal(tc.cmpId, 123);
        for ( const id of [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ] ) {
            assert.equal(tc.purposeConsents.has(id), true, 'purpose ' + id);
        }
        for ( const id of [ 2, 7, 8, 9, 10, 11 ] ) {
            assert.equal(
                tc.purposeLegitimateInterests.has(id), true, 'li ' + id
            );
        }
        assert.equal(tc.specialFeatureOptins.has(1), true);
        // Every id in list 191, up to its highest - 1682, well past the
        // 1247 their vendorsCountGVL3 counts.
        for ( const id of [ 1, 755, 1223, 1224, 1247, 1248, 1654, 1682 ] ) {
            assert.equal(tc.vendorConsents.has(id), true, 'vendor ' + id);
        }
        assert.equal(tc.vendorConsents.has(1683), false);
        assert.equal(tc.vendorListVersion, 191);
        // A granting additional-consent string is not invented.
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        assert.equal(data.addtlConsent, undefined);
        assert.ok(assertDisclosure(data) >= 1682, 'every vendor granted is disclosed');
    });

    // Their module fills the publisher segment only as far as the tenant's
    // tcfPublisher says - "consent", "li", an array, [] by default - so
    // their own acceptance grants the site's own purposes nothing unless
    // asked to.
    it('grants the publisher only what their tcfPublisher names', ( ) => {
        const run = setting => {
            const w = win(accept, {
                config: setting === undefined ? CONFIG : CONFIG.replace(
                    'enableTcf: true', 'enableTcf: true, tcfPublisher: ' + setting),
            });
            const tc = TCString.decode(cookies(w).get('euconsent-v2'));
            let data;
            w.__tcfapi('getTCData', 2, value => { data = value; });
            const on = vector => Object.keys(vector).filter(k => vector[k] === true)
                .map(Number);
            const ids = vector => { const out = []; vector.forEach((v, id) => { if ( v ) { out.push(id); } }); return out; };
            // The string and the api say the same.
            assert.deepEqual(on(data.publisher.consents), ids(tc.publisherConsents), String(setting));
            assert.deepEqual(on(data.publisher.legitimateInterests),
                ids(tc.publisherLegitimateInterests), String(setting));
            // The vendor side is untouched by it.
            assert.equal(tc.purposeConsents.has(1), true);
            return [ ids(tc.publisherConsents), ids(tc.publisherLegitimateInterests) ];
        };
        const all = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
        const li = [ 2, 7, 8, 9, 10, 11 ];
        assert.deepEqual(run(undefined), [ [], [] ], 'their default, []');
        assert.deepEqual(run('[]'), [ [], [] ]);
        assert.deepEqual(run('["consent"]'), [ all, [] ]);
        assert.deepEqual(run('["li"]'), [ [], li ]);
        assert.deepEqual(run('["consent", "li"]'), [ all, li ]);
        // Theirs takes an array only.
        assert.deepEqual(run('"consent,li"'), [ [], [] ]);
    });

    it('grants the publisher nothing in a refusal, whatever it names', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace('enableTcf: true', 'enableTcf: true, tcfPublisher: ["consent", "li"]'),
        });
        const tc = TCString.decode(cookies(w).get('euconsent-v2'));
        assert.equal(tc.publisherConsents.size, 0);
        assert.equal(tc.publisherLegitimateInterests.size, 0);
    });

    it('frees what their blocker parked, as their accept does', async ( ) => {
        const w = win(accept);
        // Wait for the outcome, not for 60ms: this is the test that failed on
        // CI with the release tagged, and it had passed here every time.
        await until(() => state(w, 'yt') === 'freed');
        assert.ok(w.document.querySelector('script[src="https://a.example/ga.js"]'));
        assert.equal(state(w, 'yt'), 'freed');
    });

    it('fires their onConsentGiven through onConsentRead, as theirs does', async ( ) => {
        const w = win(accept, {
            config: CONFIG.replace('gdprApplies: true', 'gdprApplies: true,' +
                ' callback: {' +
                ' onConsentGiven: ( ) => window.__cb.push("onConsentGiven"),' +
                ' onConsentRejected: ( ) => window.__cb.push("onConsentRejected"),' +
                ' onPreferenceExpressed: ( ) => window.__cb.push("onPreferenceExpressed") }'),
        });
        await settle(40);
        assert.deepEqual(w.__cb, [
            'onPreferenceExpressed', 'onConsentGiven',
        ]);
    });

    it('answers their api as consented', ( ) => {
        const w = win(accept);
        const api = w._iub.cs.api;
        assert.equal(api.isConsentGiven(), true);
        assert.equal(api.getConsentAction(), 'accept');
    });
});

/******************************************************************************/

describe('iubenda, their storage types', ( ) => {
    // Their reset, on a tenant writing under a domain of its own: what was
    // written with that domain has to go with it, not sit there empty.
    // On their own host a domain cookie and a host-only one are the same
    // cookie; from www. under the parent domain they are not.
    it('resets a record written under their consent domain', ( ) => {
        const w = win(reject, {
            url: 'https://www.example.it/pagina',
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, localConsentDomain: "example.it"'
            ),
        });
        assert.ok(cookies(w).get('_iub_cs-7654321'));
        w._iub.cs.api.resetCookies();
        assert.equal(cookies(w).has('_iub_cs-7654321'), false,
            String(w.document.cookie));
    });

    it('writes localStorage where their config says so', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, storage: { type: "local_storage" }'
            ),
        });
        const raw = w.localStorage.getItem('_iub_cs-7654321');
        assert.ok(raw, 'their decoded json');
        assert.equal(JSON.parse(raw).purposes[5], false);
        assert.equal(cookies(w).get('_iub_cs-7654321'), undefined);
    });

    // Theirs upper-cases it into COOKIE, LOCAL_STORAGE or ALL.
    const stored = type => {
        const w = win(reject, {
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, storage: { type: ' + type + ' }'
            ),
        });
        return [
            w.localStorage.getItem('_iub_cs-7654321') !== null,
            cookies(w).has('_iub_cs-7654321'),
        ];
    };

    it('reads their storage type as theirs does, any case', ( ) => {
        assert.deepEqual(stored('"LOCAL_STORAGE"'), [ true, false ]);
        assert.deepEqual(stored('"Local_Storage"'), [ true, false ]);
        // Not a value theirs knows, but taken all the same.
        assert.deepEqual(stored('"localStorage"'), [ true, false ]);
        assert.deepEqual(stored('"cookie"'), [ false, true ]);
        assert.deepEqual(stored('"nonsense"'), [ false, true ]);
    });

    it('writes both where their type is all', ( ) => {
        assert.deepEqual(stored('"all"'), [ true, true ]);
        assert.deepEqual(stored('"ALL"'), [ true, true ]);
    });

    // Theirs takes a per-item type only where one is set: an empty one falls
    // back to the group's.
    it('falls back to the group type where the per-item one is empty', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, storage: { type: "local_storage",' +
                ' items: { core: { type: "" } } }'
            ),
        });
        assert.ok(w.localStorage.getItem('_iub_cs-7654321'));
        assert.equal(cookies(w).has('_iub_cs-7654321'), false);
    });

    it('takes their per-item type over the group one', ( ) => {
        const w = win(reject, {
            config: CONFIG.replace(
                'perPurposeConsent: true',
                'perPurposeConsent: true, storage: { type: "cookie",' +
                ' items: { core: { type: "local_storage" } } }'
            ),
        });
        assert.ok(w.localStorage.getItem('_iub_cs-7654321'));
    });

    // With their autoSync on, a record left in the other store is read back
    // over this one.
    it('overwrites a record in the store it is not writing', ( ) => {
        const yes = JSON.stringify({
            timestamp: '2026-01-01T00:00:00.000Z',
            version: '1.100.0',
            purposes: { 1: true, 2: true, 3: true, 4: true, 5: true },
        });
        const w = win(reject, {
            before: ww => {
                ww.localStorage.setItem('_iub_cs-7654321', yes);
            },
        });
        assert.equal(
            JSON.parse(w.localStorage.getItem('_iub_cs-7654321')).purposes[5],
            false
        );
        assert.equal(record(w).purposes[5], false);
    });
});

/******************************************************************************/

// Their loader reads _iub.csConfiguration synchronously and cannot work
// without it, so a page always sets it above their script tag. A scriptlet
// runs before any of that.
describe('iubenda, before their configuration exists', ( ) => {
    const CONFIG_SCRIPT = 'window._iub = window._iub || {};' +
        ' _iub.csConfiguration = { cookiePolicyId: 7654321,' +
        ' perPurposeConsent: true, enableTcf: true, gdprApplies: true,' +
        ' purposes: "1,2,3,4,5",' +
        ' callback: { onConsentRejected: ( ) => { window.__late = 1; } } };';

    it('does nothing at all until it is there', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        assert.deepEqual(cookies(w), new Map(), 'no record under a guessed name');
        assert.equal(w._iub.cs, undefined, 'and no api answering for a tenant');
        // What their own loader sets before fetching anything is still set,
        // because an integration reads those while it waits.
        assert.equal(w._iub.GVL3, 191);
        assert.equal(w._iub.csConfigLegacy, false);
    });

    // On the tick after it appears, not on the next pass over the document:
    // a page script that reads their api right afterwards should find it, and
    // the record should be in before the rest of the page runs.
    it('installs on the tick after the page sets it', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        w.eval(CONFIG_SCRIPT);
        await settle(25);
        const stored = JSON.parse(
            decodeURIComponent(cookies(w).get('_iub_cs-7654321'))
        );
        assert.deepEqual(
            JSON.parse(JSON.stringify(stored.purposes)),
            { 1: true, 2: false, 3: false, 4: false, 5: false },
            'their per-purpose shape, not the simple one'
        );
        assert.equal(w.__late, 1, 'and the tenant own callback fires');
        assert.ok(cookies(w).get('euconsent-v2'), 'and their IAB layer goes in');
    });

    // A page that sets it from a script further down the document is past the
    // first look and past the tick after it, so the retry has to outlive both.
    it('installs when it arrives a tick later, from the document', async ( ) => {
        const dom = runDom(reject, URL_PAGE, PAGE);
        const w = dom.window;
        await settle(40);
        assert.deepEqual(cookies(w), new Map(), 'nothing yet');
        const script = w.document.createElement('script');
        script.textContent = CONFIG_SCRIPT;
        w.eval(CONFIG_SCRIPT);
        w.document.body.append(script);
        await settle(250);
        assert.ok(
            cookies(w).get('_iub_cs-7654321'),
            'the pass that runs as the document arrives catches it'
        );
        assert.equal(w.__late, 1);
    });

    // Their documented snippet is "var _iub = _iub || []", which keeps what
    // is already there - but a page that assigns window._iub outright
    // replaces it, and a reference captured before the page ran never sees
    // the configuration at all.
    it('installs when the page replaces their object outright', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        w.eval('window._iub = { csConfiguration: { cookiePolicyId: 7654321,' +
            ' perPurposeConsent: true, gdprApplies: true } };');
        await settle(25);
        assert.ok(
            cookies(w).get('_iub_cs-7654321'),
            Array.from(cookies(w).keys()).join(',')
        );
    });

    it('installs once, not once per pass', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        w.eval(CONFIG_SCRIPT);
        await settle(120);
        const first = cookies(w).get('_iub_cs-7654321');
        w.document.body.append(w.document.createElement('div'));
        await settle(250);
        assert.equal(cookies(w).get('_iub_cs-7654321'), first);
        assert.equal(w.iubendaConsentRR.state().fired, 1);
    });

    // Installed, these passes are finished: their configuration cannot
    // arrive twice, so the watch goes down with the install. The tag-freeing
    // pass is the unblock resource's and keeps its own.
    it('stops watching the page once their config arrives', async ( ) => {
        let counts;
        const w = runDom(reject, URL_PAGE, PAGE, ww => {
            counts = watchObservers(ww);
        }).window;
        await settle(40);
        assert.equal(counts.observed, 1, 'watching while it waits');
        assert.equal(counts.disconnected, 0);
        w.eval(CONFIG_SCRIPT);
        w.document.body.append(w.document.createElement('div'));
        await settle(250);
        assert.ok(cookies(w).get('_iub_cs-7654321'), 'the record went in');
        assert.equal(counts.disconnected, 1, 'and took the watch down');
    });

    it('is not fooled by an empty configuration', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        w.eval('window._iub.csConfiguration = {};');
        await settle(120);
        assert.deepEqual(cookies(w), new Map());
    });
});

/******************************************************************************/

describe('iubenda, their gdprApplies chain', ( ) => {
    // Their setGdprApplies, in their own order.
    const base = 'window._iub = { csConfiguration: { cookiePolicyId: 7654321,' +
        ' perPurposeConsent: true, ';

    it('applies globally by default, which is their own default', ( ) => {
        const w = win(reject, { config: base + '} };' });
        assert.equal(w._iub.cs.api.gdprApplies(), true);
        assert.ok(record(w).purposes, 'so the per-purpose shape is written');
    });

    it('does not apply where their tenant disabled gdpr', ( ) => {
        const w = win(reject, { config: base + 'enableGdpr: false } };' });
        assert.equal(w._iub.cs.api.gdprApplies(), false);
        // Their own reader takes the simple form in that case.
        assert.equal(record(w).consent, false);
        assert.equal(record(w).purposes, undefined);
    });

    it('takes their own flag where it is not global', ( ) => {
        const w = win(reject, {
            config: base + 'gdprAppliesGlobally: false, gdprApplies: false } };',
        });
        assert.equal(w._iub.cs.api.gdprApplies(), false);
        assert.equal(record(w).consent, false);
        const on = win(reject, {
            config: base + 'gdprAppliesGlobally: false, gdprApplies: true } };',
        });
        assert.equal(on._iub.cs.api.gdprApplies(), true);
        assert.ok(record(on).purposes);
    });

    it('is forced on by their CIPA', ( ) => {
        const w = win(reject, {
            config: base + 'enableGdpr: false, enableCipa: true } };',
        });
        assert.equal(w._iub.cs.api.gdprApplies(), true);
    });
});

/******************************************************************************/

describe('iubenda, what is theirs and what is not', ( ) => {
    // Their bundle has no _iub.api: the api hangs off _iub.cs.
    it('invents no _iub.api', ( ) => {
        const w = win(reject);
        assert.equal(w._iub.api, undefined);
        assert.equal(typeof w._iub.cs.api.isConsentGiven, 'function');
    });

    // A user with the network rule and the scriptlet gets both.
    it('installs once however many times it lands', async ( ) => {
        let fired = 0;
        const dom = runDom(reject, URL_PAGE, PAGE, ww => {
            ww.dataLayer = [];
            ww.eval(CONFIG.replace('gdprApplies: true', 'gdprApplies: true,' +
                ' callback: { onConsentRejected: ( ) => { window.__n =' +
                ' (window.__n || 0) + 1; } }'));
        });
        const w = dom.window;
        w.eval(reject);
        await settle(60);
        fired = w.__n || 0;
        assert.equal(fired, 1, 'their callback fires once');
        const kinds = w.dataLayer.map(entry => Array.from(entry)[1]);
        assert.deepEqual(kinds, [ 'default', 'update' ], kinds.join(','));
        assert.equal(w.iubendaConsentRR.state().fired, 1);
    });

    // A page holding cs.consent must not be able to move what the
    // consent-mode signals are built from.
    it('does not hand out the object its signals are built from', async ( ) => {
        const w = win(reject);
        w._iub.cs.consent.purposes[5] = true;
        await settle(40);
        const update = Array.from(w.dataLayer[w.dataLayer.length - 1]);
        assert.equal(update[2].ad_storage, 'denied');
    });
});

/******************************************************************************/

describe('iubenda, the console line and the lists', ( ) => {
    it('says what it did', async ( ) => {
        let out;
        const w = win(reject, { before: ww => { out = lines(ww); } });
        void w;
        await settle(40);
        const line = out.find(text => text.includes('iubenda-reject'));
        assert.ok(line, out.join('\n'));
        assert.match(line, /cookie=_iub_cs-7654321 stored=cookie/);
        assert.match(line, /mode=per-purpose accepted=necessary/);
        assert.match(line, /surface=denied tcf=refused told=2/);
        assert.match(line, /banner=none sent=none/);
    });

    it('says what accept did', async ( ) => {
        let out;
        win(accept, { before: ww => { out = lines(ww); } });
        await settle(40);
        const line = out.find(text => text.includes('iubenda-accept'));
        assert.match(
            line,
            /accepted=necessary,functionality,experience,measurement,marketing/
        );
        assert.match(line, /surface=granted tcf=granted/);
    });

    it('is pinned at the version the package names', ( ) => {
        assert.equal(versions.iubenda, '1.0.28');
    });

    it('names their loader and both of their cores', ( ) => {
        for ( const rule of [
            '||cdn.iubenda.com/cs/iubenda_cs.js$script,redirect=iubenda-reject.js',
            '||cdn.iubenda.com/cookie_solution/safemode/iubenda_cs.js$script,redirect=iubenda-reject.js',
            '||cdn.iubenda.com/cookie_solution/iubenda_cs/*/core-*.js$script,redirect=noopjs',
            '||cdn.iubenda.com/cs/tcf/stub-v2.js$script,redirect=noopjs',
            // Their safe mode answers __tcfapi from a stored string, an
            // earlier acceptance included: the resource stands in for it.
            '||cdn.iubenda.com/cs/tcf/safe-tcf-v2.js$script,redirect=iubenda-reject.js',
            '||cdn.iubenda.com/cs/gpp/stub.js$script,redirect=noopjs',
        ] ) {
            assert.ok(filtersText.includes(rule), rule);
        }
    });

    // Their auto-blocker is the thing stopping the trackers.
    it('never touches their auto-blocker or their per-site config', ( ) => {
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            assert.equal(/autoblocking/.test(line), false, line);
            assert.equal(/cookie-solution\/confs/.test(line), false, line);
        }
        assert.match(filtersText, /DO NOT BLOCK THEIR AUTO-BLOCKER/);
    });

    it('says in the list what is not answered yet', ( ) => {
        assert.match(filtersText, /WHAT THIS DOES NOT ANSWER YET/);
        assert.match(filtersText, /THE PREFERENCE ID IS NOT MINTED/);
        assert.match(filtersText, /THEIR IAB STUBS GO/);
    });

    it('the three built files differ by one line each', ( ) => {
        const a = reject.split('\n');
        const b = unblock.split('\n');
        const c = accept.split('\n');
        assert.equal(a.length, b.length);
        assert.equal(a.length, c.length);
        assert.deepEqual(
            a.filter((line, i) => line !== b[i]),
            [ "    consentRRIubenda('reject', consentRRIubendaTcf);" ]
        );
        assert.deepEqual(
            c.filter((line, i) => line !== a[i]),
            [ "    consentRRIubenda('accept', consentRRIubendaTcf);" ]
        );
    });
});
