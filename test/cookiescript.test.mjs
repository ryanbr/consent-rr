/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';

const URL = 'https://www.example.com/';

// Their entry, and the tags their auto-blocker parks: the url in data-src,
// scripts typed text/plain, the category on data-cookiecategory.
const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="https://cdn.cookie-script.com/s/' +
    'e879476f7846d0f3101e83b498791e52.js"></script>' +
    '</head><body>' +
    '<script id="strict" type="text/plain" data-cookiescript="accepted"' +
    ' data-cookiecategory="strict" data-src="https://n.test/n.js"></script>' +
    '<script id="ads" type="text/plain" data-cookiescript="accepted"' +
    ' data-cookiecategory="targeting" data-src="https://t.test/t.js"></script>' +
    '<script id="both" type="text/plain" data-cookiescript="accepted"' +
    ' data-cookiecategory="strict targeting" data-src="https://m.test/m.js"></script>' +
    '<img id="pixel" data-cookiescript="accepted" data-cookiecategory="strict"' +
    ' data-src="https://p.test/p.gif">' +
    '<iframe id="embed" data-cookiescript="accepted"' +
    ' data-cookiecategory="performance" data-src="https://e.test/e"></iframe>' +
    '<p id="content">x</p></body></html>';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('cookiescript-reject.js');
    unblock = resources.get('cookiescript-reject-unblock.js');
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

// Read as their converter reads it: %3B back to a semicolon, nothing else.
const record = w => JSON.parse(
    cookies(w).get('CookieScriptConsent').replace(/%3B/g, ';')
);

const node = (w, id) => w.document.getElementById(id);

/******************************************************************************/

describe('cookiescript-reject', ( ) => {
    it('ships as two resources, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('cookiescript-')).sort();
        assert.deepEqual(names, [
            'cookiescript-reject-unblock.js', 'cookiescript-reject.js',
        ]);
        for ( const code of [ reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(code), false);
            assert.equal(/[^\x20-\x7e\t\n]/.test(code), false);
            assert.ok(code.includes("const VERSION = '" + versions.cookiescript + "'"));
        }
    });

    it('writes the record their own refusal writes', ( ) => {
        const w = boot().window;
        // Their save-with-nothing-ticked path, yt(), writes
        // a('categories', []) - the bare array, which is what refusal records
        // off real sites carry - and their a() puts bannershown alongside it.
        // consenttime and key are absent: a first refusal has no key from
        // their collector, and consenttime is a tenant constant.
        assert.deepEqual(plain(record(w)), {
            action: 'reject',
            categories: [],
            bannershown: 1,
        });
    });

    it('lands on the record a real refusal leaves', ( ) => {
        // Captured from a site running their own script, refusing through
        // their banner. Everything in it that a refusal decides is written
        // here; everything in it that comes from their tenant config or their
        // collector is carried, not invented.
        const REAL = {
            googleconsentmap: {
                ad_storage: 'targeting',
                analytics_storage: 'performance',
                ad_personalization: 'targeting',
                ad_user_data: 'targeting',
                functionality_storage: 'functionality',
                personalization_storage: 'functionality',
                security_storage: 'functionality',
            },
            bannershown: 1,
            action: 'reject',
            consenttime: 1770372134,
            categories: [],
            key: '8d649403-0c2b-4948-af88-b9842cb7a1df',
        };
        // The same visitor, with that record already on them, accepting
        // nothing: what this writes has to be that record again.
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'CookieScriptConsent=' +
                    encodeURIComponent(JSON.stringify(
                        Object.assign({}, REAL, {
                            action: 'accept',
                            categories: '["strict","targeting","performance"]',
                        })
                    ));
            },
        }).window;
        assert.deepEqual(plain(record(w)), REAL);
        // And their state off it, which is their U() plus their key.
        assert.deepEqual(plain(w.CookieScript.instance.currentState()), {
            action: 'reject',
            key: REAL.key,
            categories: [ 'strict' ],
        });
    });

    it('keeps the fields of theirs it cannot know', ( ) => {
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'CookieScriptConsent=' +
                    encodeURIComponent(JSON.stringify({
                        action: 'accept',
                        categories: '["strict","targeting"]',
                        key: 'abc123',
                        consenttime: 1770372134,
                    }));
            },
        }).window;
        const stored = record(w);
        // Their key comes back from their collector, which nothing here talks
        // to, and their consenttime is configuration. Both are left as they
        // were; the decision is the part that changes.
        assert.equal(stored.key, 'abc123');
        assert.equal(stored.consenttime, 1770372134);
        assert.equal(stored.action, 'reject');
        assert.deepEqual(plain(stored.categories), []);
    });

    it('frees what they never block, by their own every-category rule', ( ) => {
        const w = boot().window;
        // Freed: a fresh element with the url back and the marker gone.
        assert.equal(node(w, 'strict').getAttribute('type'), 'text/javascript');
        assert.equal(node(w, 'strict').getAttribute('src'), 'https://n.test/n.js');
        assert.equal(node(w, 'strict').hasAttribute('data-cookiescript'), false);
        assert.equal(node(w, 'pixel').getAttribute('src'), 'https://p.test/p.gif');
        // Parked, and still holding its url out of reach.
        assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
        assert.equal(node(w, 'ads').hasAttribute('src'), false);
        assert.equal(node(w, 'embed').hasAttribute('src'), false);
        // And the one that matters: theirs frees an element only when EVERY
        // category on it is allowed - they strip the allowed names and skip
        // whatever is left - so "strict targeting" stays parked.
        assert.equal(node(w, 'both').getAttribute('type'), 'text/plain');
        assert.equal(node(w, 'both').hasAttribute('src'), false);
    });

    it('pushes their events and denies their consent mode', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.dataLayer = []; window.__gtag = [];' +
                    'window.gtag = function() {' +
                    ' window.__gtag.push(Array.from(arguments)); };');
            },
        }).window;
        assert.deepEqual(plain(w.dataLayer), [
            { event: 'CookieScriptConsentUpdated[strict]' },
            { event: 'CookieScriptGoogleConsentUpdated' },
        ]);
        assert.deepEqual(plain(w.__gtag), [ [
            'consent', 'update', {
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
                analytics_storage: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                // Their default map puts this one on a category they never
                // block. A tenant that maps it elsewhere is the test below.
                security_storage: 'granted',
            },
        ] ]);
    });

    // A real record, from saving their banner without accepting. Their map is
    // the tenant's, and on this one nothing lands on strict - not even
    // security_storage, which goes to functionality.
    const THEIR_RECORD = {
        googleconsentmap: {
            ad_storage: 'targeting',
            analytics_storage: 'performance',
            ad_personalization: 'targeting',
            ad_user_data: 'targeting',
            functionality_storage: 'functionality',
            personalization_storage: 'functionality',
            security_storage: 'functionality',
        },
        bannershown: 1,
        action: 'reject',
        consenttime: 1770372134,
        categories: [],
        key: '2e22a4ca-0d64-448d-87aa-481848181e20',
    };

    const withRecord = (map, extra = {}) => ({
        before: w_ => {
            const value = JSON.stringify(
                Object.assign({}, THEIR_RECORD, { googleconsentmap: map }, extra)
            );
            w_.document.cookie = 'CookieScriptConsent=' +
                encodeURIComponent(value);
            w_.eval('window.dataLayer = []; window.__gtag = [];' +
                'window.gtag = function() {' +
                ' window.__gtag.push(Array.from(arguments)); };');
        },
    });

    it('takes the consent-mode keys from the tenant\'s own map', ( ) => {
        let out;
        const options = withRecord(THEIR_RECORD.googleconsentmap);
        const before_ = options.before;
        options.before = w_ => { out = lines(w_); before_(w_); };
        const w = boot(options).window;
        // Every key denied, security_storage included: their map sends it to
        // functionality, and a refusal refuses functionality. Hardcoding it
        // granted would have granted more than their own refusal does.
        assert.deepEqual(plain(w.__gtag), [ [
            'consent', 'update', {
                ad_storage: 'denied',
                analytics_storage: 'denied',
                ad_personalization: 'denied',
                ad_user_data: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                security_storage: 'denied',
            },
        ] ]);
        assert.ok(out[0].includes(' gcm=denied/theirs'), out[0]);
        // Their fields are carried, the map among them.
        const kept = record(w);
        assert.deepEqual(kept.googleconsentmap, THEIR_RECORD.googleconsentmap);
        assert.equal(kept.key, THEIR_RECORD.key);
        assert.equal(kept.bannershown, 1);
        assert.equal(kept.action, 'reject');
        assert.deepEqual(plain(kept.categories), []);
    });

    it('grants a key their map puts on the category they never block', ( ) => {
        const map = Object.assign({}, THEIR_RECORD.googleconsentmap, {
            security_storage: 'strict',
        });
        const w = boot(withRecord(map)).window;
        const pushed = plain(w.__gtag)[0][2];
        assert.equal(pushed.security_storage, 'granted');
        assert.equal(pushed.functionality_storage, 'denied');
        assert.equal(pushed.ad_storage, 'denied');
    });

    it('falls back to its own keys where their map is unusable', ( ) => {
        for ( const map of [ {}, null, 'strict', 7 ] ) {
            let out;
            const options = withRecord(map);
            const before_ = options.before;
            options.before = w_ => { out = lines(w_); before_(w_); };
            const w = boot(options).window;
            const pushed = plain(w.__gtag)[0][2];
            assert.equal(pushed.security_storage, 'granted', String(map));
            assert.equal(pushed.ad_storage, 'denied', String(map));
            assert.ok(out[0].includes(' gcm=denied/default'), out[0]);
        }
    });

    // Their De() invents window.gtag where a page has none, so the denial
    // waits in the layer for gtag.js. This runs before a page's own
    // function gtag(){...}, so without the shim every page whose tag comes
    // first lost the refusal.
    it('invents their gtag shim where the page has none, as their De() does',
        ( ) => {
            let out;
            const w = boot({ before: w_ => { out = lines(w_); } }).window;
            const layer = plain(w.dataLayer);
            assert.deepEqual(layer[0],
                { event: 'CookieScriptConsentUpdated[strict]' });
            // The arguments object their shim pushes, not an array: gtag.js
            // reads an arguments-like entry as a command, and a mutation that
            // pushed [ 'consent', 'update', state ] passed every other
            // assertion here, since JSON gives both a '0'.
            assert.equal(Array.isArray(w.dataLayer[1]), false);
            assert.equal(layer[1]['0'], 'consent');
            assert.equal(layer[1]['1'], 'update');
            assert.equal(layer[1]['2'].ad_storage, 'denied');
            assert.equal(layer[1]['2'].security_storage, 'granted');
            assert.deepEqual(layer[2],
                { event: 'CookieScriptGoogleConsentUpdated' });
            assert.equal(typeof w.gtag, 'function');
            assert.ok(out[0].includes(' gcm=shim/default'), out[0]);
        });

    // An element with id="gtag" is a named property of the window. Theirs
    // does window.gtag = window.gtag || fn, keeps the node and calls it; this
    // leaves the page's node alone and says so instead.
    it('leaves a page node called gtag alone, and says nogtag', ( ) => {
        let out;
        const w = boot({
            html: PAGE.replace('<p id="content">x</p>',
                '<div id="gtag"></div><p id="content">x</p>'),
            before: w_ => { out = lines(w_); },
        }).window;
        assert.equal(typeof w.gtag, 'object');
        assert.equal(w.gtag.id, 'gtag');
        assert.deepEqual(plain(w.dataLayer),
            [ { event: 'CookieScriptConsentUpdated[strict]' } ]);
        assert.ok(out[0].includes(' gcm=nogtag'), out[0]);
    });

    it('answers their instance, under their own method names', ( ) => {
        const w = boot().window;
        const instance = w.CookieScript.instance;
        for ( const name of [
            'currentState', 'expireDays', 'hash', 'categories', 'show', 'hide',
            'showDetails', 'showIABSpecificTab', 'acceptAllAction',
            'acceptAction', 'rejectAllAction', 'getCMPId', 'getIABSdkUrl',
            'getIABVendorsIds', 'getGoogleVendorsIds', 'getIABLegIntPurposes',
            'getLanguagesKeys', 'getCMPCookie', 'setCMPCookie',
            'getGoogleACStringCookie', 'setGoogleACStringCookie',
            'getCookieValueForQueryArg', 'getGeoTargeting', 'isCdn',
            'applyTranslation', 'applyCurrentCookiesState',
            'forceDispatchCSLoadEvent',
        ] ) {
            assert.equal(typeof instance[name], 'function', name);
        }
        // Theirs: action off the record, and categories from their U(),
        // which parses the stored string and then adds strict - so a refusal
        // leaves strict allowed, and saying [] here would tell a page that
        // nothing at all is.
        assert.deepEqual(plain(instance.currentState()),
            { action: 'reject', categories: [ 'strict' ] });
        // Theirs, from getCMPId().
        assert.equal(instance.getCMPId(), 374);
        // Theirs is a build number page code compares against, never zero.
        assert.ok(instance.version >= 20260210, String(instance.version));
        assert.equal(instance.expireDays(), 90);
        assert.deepEqual(plain(instance.categories()), [
            'functionality', 'targeting', 'strict', 'performance',
            'unclassified',
        ]);
    });

    it('grants nothing when the page calls their accept', ( ) => {
        const w = boot().window;
        w.CookieScript.instance.acceptAllAction();
        w.CookieScript.instance.acceptAction([ 'targeting' ]);
        assert.equal(record(w).action, 'reject');
        assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
        assert.deepEqual(plain(w.CookieScript.instance.currentState().categories),
            [ 'strict' ]);
    });

    it('fires their events where a page listens for them', async ( ) => {
        // Their s() dispatches on the document. A page hooks them with
        // document.addEventListener, which an event dispatched at the window
        // never reaches - so this listens exactly where a page does, and the
        // window listener below it only hears them because theirs bubble.
        const onDocument = [];
        const onWindow = [];
        const w = boot({
            before: w_ => {
                w_.__d = onDocument;
                w_.__w = onWindow;
                for ( const name of [
                    'CookieScriptLoaded', 'CookieScriptReject',
                    'CookieScriptCurrentState', 'CookieScriptCategory-strict',
                ] ) {
                    w_.document.addEventListener(name, ev => {
                        w_.__d.push([ name, ev.target === w_.document, ev.bubbles ]);
                    });
                    w_.addEventListener(name, ( ) => { w_.__w.push(name); });
                }
            },
        }).window;
        await settle(10);
        assert.deepEqual(plain(onDocument), [
            [ 'CookieScriptLoaded', true, true ],
            [ 'CookieScriptReject', true, true ],
            [ 'CookieScriptCurrentState', true, true ],
            [ 'CookieScriptCategory-strict', true, true ],
        ]);
        // Their p() also puts the category name on the instance and the data
        // layer, which is what a tag manager reads.
        assert.deepEqual(plain(w.CookieScript.instance.dispatchEventNames),
            [ 'CookieScriptCategory-strict' ]);
        assert.ok(
            w.dataLayer.some(entry => entry.event === 'CookieScriptCategory-strict'),
            JSON.stringify(plain(w.dataLayer))
        );
        assert.deepEqual(plain(onWindow), [
            'CookieScriptLoaded', 'CookieScriptReject',
            'CookieScriptCurrentState', 'CookieScriptCategory-strict',
        ]);
    });

    it('creates their data global the way their bundle does', ( ) => {
        const w = boot().window;
        // Theirs: if(!window.CookieScriptData){window.CookieScriptData={...}}
        assert.deepEqual(plain(w.CookieScriptData), {
            enabledConsentMode: false,
            useGoogleTemplate: false,
            correctGoogleTemplateTrigger: false,
            gtagRequiredCategory: null,
            gtagCorrectOrder: null,
            gtagDefaultConsent: null,
            isVerifyGoogleConsentMode: false,
        });
        // And a page that set its own keeps it.
        const mine = boot({
            before: w_ => { w_.eval('window.CookieScriptData = { mine: 1 };'); },
        }).window;
        assert.deepEqual(plain(mine.CookieScriptData), { mine: 1 });
    });

    it('fires their reject path, and not their accept one', async ( ) => {
        const seen = [];
        const w = boot({
            before: w_ => {
                w_.__seen = seen;
                for ( const name of [
                    'CookieScriptLoaded', 'CookieScriptReject',
                    'CookieScriptCurrentState', 'CookieScriptAcceptAll',
                    'CookieScriptAccept',
                ] ) {
                    w_.addEventListener(name, ev => {
                        w_.__seen.push([ name, ev.detail && ev.detail.action ]);
                    });
                }
            },
        }).window;
        // Nothing yet: their load step is a task later, setTimeout(..., Z),
        // so a page assigning its callback - or its listener - in the script
        // after theirs is still heard. detail is null rather than undefined
        // on a CustomEvent with none.
        assert.deepEqual(plain(seen), []);
        w.eval('window.__calls = [];' +
            'window.CookieScript.instance.onReject = function() {' +
            ' window.__calls.push("onReject"); };');
        await settle(10);
        assert.deepEqual(plain(seen), [
            [ 'CookieScriptLoaded', null ],
            [ 'CookieScriptReject', null ],
            [ 'CookieScriptCurrentState', 'reject' ],
        ]);
        // Their own order: the page's callback, then the events.
        assert.deepEqual(plain(w.__calls), [ 'onReject' ]);
        // CookieScriptAcceptAll is their accept-all event. An earlier pass
        // fired it on a refusal, which is page code being told the opposite
        // of what was recorded.
        assert.equal(seen.some(entry => entry[0].indexOf('Accept') !== -1), false);
    });

    // Their load step tells Loaded and CurrentState on every page, and
    // se() frees strict; their Cn() - onReject, CookieScriptReject - runs
    // from the reject-all button only. A refusal already stored is not told
    // as a choice again.
    const hear = w_ => {
        w_.__seen = [];
        w_.__calls = [];
        for ( const name of [ 'CookieScriptLoaded', 'CookieScriptReject', 'CookieScriptCurrentState', 'CookieScriptCategory-strict' ] ) {
            w_.document.addEventListener(name, ( ) => { w_.__seen.push(name); });
        }
    };
    const stored = action => w_ => {
        hear(w_);
        w_.document.cookie = 'CookieScriptConsent=' + encodeURIComponent(
            JSON.stringify({ action, categories: '[]' })) + '; path=/';
    };
    const onReject = w => {
        w.eval('window.CookieScript.instance.onReject = function() {' +
            ' window.__calls.push("onReject"); };');
    };

    it('tells a returning refusal only what theirs tells every load', async ( ) => {
        const w = boot({ before: stored('reject') }).window;
        onReject(w);
        await settle(20);
        assert.deepEqual(plain(w.__seen), [
            'CookieScriptLoaded', 'CookieScriptCurrentState',
            'CookieScriptCategory-strict',
        ]);
        assert.deepEqual(plain(w.__calls), []);
    });

    it('tells a refusal that replaces an acceptance as the choice it is', async ( ) => {
        const w = boot({ before: stored('accept') }).window;
        onReject(w);
        await settle(20);
        assert.deepEqual(plain(w.__seen), [ 'CookieScriptLoaded', 'CookieScriptReject', 'CookieScriptCurrentState', 'CookieScriptCategory-strict' ]);
        assert.deepEqual(plain(w.__calls), [ 'onReject' ]);
    });

    it('tells the refusal once across loads, not on every one', async ( ) => {
        let jar;
        let rejects = 0;
        for ( let load = 0; load < 3; load += 1 ) {
            const w = boot({ before: w_ => {
                hear(w_);
                if ( jar !== undefined ) {
                    w_.document.cookie = 'CookieScriptConsent=' + jar + '; path=/';
                }
            } }).window;
            await settle(20);
            rejects += w.__seen.filter(name => name === 'CookieScriptReject').length;
            jar = cookies(w).get('CookieScriptConsent');
        }
        assert.equal(rejects, 1);
    });

    it('is heard by a listener the page adds after it', async ( ) => {
        const w = boot().window;
        // The script after theirs, run once this has.
        w.__late = [];
        w.document.addEventListener('CookieScriptLoaded', ( ) => { w.__late.push('loaded'); });
        await settle(20);
        assert.deepEqual(plain(w.__late), [ 'loaded' ]);
    });

    // Their u() and y(): window.dataLayer = window.dataLayer || [].
    it('leaves a data layer that is not an array to the page', async ( ) => {
        const w = boot({ before: w_ => { w_.dataLayer = { mine: true }; } }).window;
        await settle(20);
        assert.deepEqual(plain(w.dataLayer), { mine: true });
        // And no shim over it. The gtag this installs outlives the pass, so
        // installing one that closes over a layer with no push would hand the
        // page a global that throws on its own next call - outside the try
        // here. What stops that is only the order: the event push above runs
        // first and throws, so the shim is never reached. Moving the shim
        // ahead of it failed no test until this line existed.
        assert.equal(w.gtag, undefined);
    });

    it('carries their own instance fields', ( ) => {
        const w = boot().window;
        const instance = w.CookieScript.instance;
        assert.deepEqual(plain(instance.dispatchEventNames), []);
        assert.equal(instance.currentLang, null);
        assert.equal(instance.iabCMP, null);
        assert.equal(instance.tcString, undefined);
        assert.equal(instance.googleAcString, undefined);
    });

    it('sweeps again later, for what had not parsed yet', async ( ) => {
        // At the point their script tag is reached the rest of the page is
        // not there, so the first sweep sees nothing. Theirs runs at load and
        // again half a second later; this is that second pass.
        let out;
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
            before: w_ => { out = lines(w_); },
        });
        const w = dom.window;
        assert.ok(out[0].includes(' freed=0'), out[0]);
        w.document.body.insertAdjacentHTML('beforeend',
            '<script id="late" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://n.test/n.js">' +
            '</scr' + 'ipt>' +
            '<iframe id="lateframe" data-cookiescript="accepted"' +
            ' data-cookiecategory="targeting" data-src="https://e.test/e">' +
            '</iframe>');
        await settle(700);
        assert.equal(node(w, 'late').getAttribute('src'), 'https://n.test/n.js');
        assert.equal(node(w, 'late').getAttribute('type'), 'text/javascript');
        // And the refused one is still parked.
        assert.equal(node(w, 'lateframe').hasAttribute('src'), false);
        // The watch takes it as it arrives rather than at the next sweep.
        assert.ok(out[0].includes(' watch=watching'), out[0]);
    });

    it('dispatches their ready event again for a data-reload script',
    async ( ) => {
        let out;
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
            before: w_ => { out = lines(w_); },
        });
        const w = dom.window;
        // Wait for the real event to be gone, then listen like a script that
        // was freed too late to hear it.
        await settle(50);
        const heard = [];
        w.document.addEventListener('DOMContentLoaded', ev => {
            heard.push(ev.bubbles);
        });
        w.document.body.insertAdjacentHTML('beforeend',
            '<script id="late" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-reload="true"' +
            ' data-src="https://n.test/n.js"></scr' + 'ipt>');
        await settle(700);
        // Freed, and the ready event dispatched again for it.
        assert.equal(node(w, 'late').getAttribute('type'), 'text/javascript');
        assert.deepEqual(heard, [ true ]);
    });

    it('leaves the ready event alone without their flag', async ( ) => {
        let out;
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
            before: w_ => { out = lines(w_); },
        });
        const w = dom.window;
        await settle(50);
        const heard = [];
        w.document.addEventListener('DOMContentLoaded', ( ) => {
            heard.push(1);
        });
        w.document.body.insertAdjacentHTML('beforeend',
            '<script id="late" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://n.test/n.js">' +
            '</scr' + 'ipt>');
        await settle(700);
        // Freed just the same, and the ready event left alone.
        assert.equal(node(w, 'late').getAttribute('type'), 'text/javascript');
        assert.deepEqual(heard, []);
    });

    it('carries the nonce a browser hides off the attribute', ( ) => {
        const w = boot({
            html: '<!doctype html><html><head></head><body>' +
                '<script id="n" type="text/plain" nonce="n0nce" data-cookiescript="accepted"' +
                ' data-cookiecategory="strict" src="https://n.test/n.js"></script>' +
                '</body></html>',
            before: w_ => {
                const parked = w_.document.getElementById('n');
                parked.setAttribute('nonce', '');
                Object.defineProperty(parked, 'nonce', { value: 'n0nce' });
            },
        }).window;
        assert.equal(node(w, 'n').getAttribute('type'), 'text/javascript');
        assert.equal(node(w, 'n').getAttribute('nonce'), 'n0nce');
    });

    it('frees the tags theirs frees, by the attribute theirs uses', ( ) => {
        const html = '<!doctype html><html><head>' +
            '<link id="css" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" rel="stylesheet"' +
            ' data-href="https://s.test/s.css">' +
            '</head><body>' +
            '<object id="obj" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-data="https://o.test/o.swf">' +
            '</object>' +
            '<embed id="emb" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://m.test/m.swf">' +
            '<object id="objad" data-cookiescript="accepted"' +
            ' data-cookiecategory="targeting" data-data="https://o.test/a.swf">' +
            '</object>' +
            '<div id="notice" data-cookienotice="strict">no cookies</div>' +
            '<div id="adnotice" data-cookienotice="targeting">no ads</div>' +
            '</body></html>';
        const w = boot({ html }).window;
        // link is href, object is data - not src, which is what theirs uses
        // for img, iframe and embed.
        assert.equal(node(w, 'css').getAttribute('href'), 'https://s.test/s.css');
        assert.equal(node(w, 'obj').getAttribute('data'), 'https://o.test/o.swf');
        assert.equal(node(w, 'emb').getAttribute('src'), 'https://m.test/m.swf');
        assert.equal(node(w, 'objad').hasAttribute('data'), false);
        // Their notice handler, with their category rule on it.
        assert.equal(node(w, 'notice').style.display, 'none');
        assert.equal(node(w, 'adnotice').style.display, '');
    });

    it('frees a link on any other tag only to a web address', ( ) => {
        // DOMPurify's default keeps <a>, class and data-*, so a visitor's
        // post could carry the marker; theirs frees data-href on <link>
        // alone.
        const mark = ' data-cookiescript="accepted" data-cookiecategory="strict"';
        const html = '<!doctype html><html><head></head><body>' +
            '<a id="js"' + mark + ' data-href="javascript:alert(1)">x</a>' +
            '<a id="tab"' + mark + ' data-href="java&#9;script:alert(1)">x</a>' +
            '<a id="data"' + mark + ' data-href="data:text/html,x">x</a>' +
            '<a id="rel"' + mark + ' data-href="/page">x</a>' +
            '<a id="abs"' + mark + ' data-href="https://s.test/page">x</a>' +
            '<a id="plain"' + mark + ' data-href="http://s.test/page">x</a>' +
            '</body></html>';
        const w = boot({ html }).window;
        for ( const id of [ 'js', 'tab', 'data' ] ) {
            assert.equal(node(w, id).hasAttribute('href'), false, id);
        }
        assert.equal(node(w, 'rel').getAttribute('href'), '/page');
        assert.equal(node(w, 'abs').getAttribute('href'), 'https://s.test/page');
        assert.equal(node(w, 'plain').getAttribute('href'), 'http://s.test/page');
    });

    it('frees a parked script only to a url that is not code', ( ) => {
        // Their iframe path refused a javascript: data-src and this one did
        // not, so the same markup was left parked on one tag and freed onto
        // the other. A script's src has to be a web address outright: a data:
        // one is code this origin runs.
        const mark = ' data-cookiescript="accepted" data-cookiecategory="strict"';
        const html = '<!doctype html><html><head></head><body>' +
            '<script id="js" type="text/plain"' + mark +
            ' data-src="javascript:alert(1)"></scr' + 'ipt>' +
            '<script id="tab" type="text/plain"' + mark +
            ' data-src="java&#9;script:alert(1)"></scr' + 'ipt>' +
            '<script id="pad" type="text/plain"' + mark +
            ' data-src=" JaVaScRiPt:alert(1)"></scr' + 'ipt>' +
            // Parked by its type alone, with the real url still in src -
            // every attribute is copied onto the live node, so this is the
            // same hole by another route.
            '<script id="onsrc" type="text/plain"' + mark +
            ' src="javascript:alert(1)"></scr' + 'ipt>' +
            '<script id="data" type="text/plain"' + mark +
            ' data-src="data:text/javascript,1"></scr' + 'ipt>' +
            '<script id="rel" type="text/plain"' + mark +
            ' data-src="/t.js"></scr' + 'ipt>' +
            '<script id="abs" type="text/plain"' + mark +
            ' data-src="https://t.test/t.js"></scr' + 'ipt>' +
            '</body></html>';
        const w = boot({ html }).window;
        // Left parked, which is their type still on it: a script whose type
        // is not JavaScript never loads its src, so a url already in the
        // markup stays as the page wrote it - the resource refuses to make
        // it live, it does not rewrite the page.
        for ( const id of [ 'js', 'tab', 'pad', 'onsrc' ] ) {
            assert.equal(node(w, id).getAttribute('type'), 'text/plain', id);
        }
        // The invariant underneath all four: nothing in the document is both
        // live and carrying a url that runs as code.
        const live = Array.from(w.document.querySelectorAll('script[src]'))
            .filter(el => /^\s*java\s*script:/i.test(
                String(el.getAttribute('src')).replace(/[\t\n\r]/g, '')
            ))
            .filter(el => [ 'text/javascript', 'module', null ]
                .indexOf(el.getAttribute('type')) !== -1)
            .map(el => el.id);
        assert.deepEqual(live, []);
        // And the marker is off, so the sweep does not come back to it: the
        // console line counts it once, not once per pass.
        for ( const id of [ 'js', 'onsrc' ] ) {
            assert.equal(node(w, id).hasAttribute('data-cookiescript'), false, id);
        }
        // A data: src is refused here too (1.1.10): on a script it is code
        // this origin runs, and their blocker parks network tags, so it is
        // never the real url. Their img and iframe paths still take one.
        assert.equal(node(w, 'data').getAttribute('type'), 'text/plain');
        // A web address, or one relative to the page, is freed as before.
        for ( const id of [ 'rel', 'abs' ] ) {
            assert.equal(
                node(w, id).getAttribute('type'), 'text/javascript', id
            );
        }
        assert.equal(node(w, 'rel').getAttribute('src'), '/t.js');
        assert.equal(node(w, 'abs').getAttribute('src'), 'https://t.test/t.js');
    });

    it('frees a relative src whatever the page is served over', ( ) => {
        // The rule reads the scheme off the string. Resolving the protocol
        // against doc.baseURI instead reads a relative "/t.js" on a file: page
        // as file: and refuses it, which parked every relative src there - a
        // regression this caught once already.
        const mark = ' data-cookiescript="accepted" data-cookiecategory="strict"';
        const html = '<!doctype html><html><head></head><body>' +
            '<script id="rel" type="text/plain"' + mark +
            ' data-src="/t.js"></scr' + 'ipt>' +
            '<script id="proto" type="text/plain"' + mark +
            ' data-src="//cdn.test/t.js"></scr' + 'ipt>' +
            '<script id="data" type="text/plain"' + mark +
            ' data-src="data:text/javascript,1"></scr' + 'ipt>' +
            '</body></html>';
        for ( const url of [ URL, 'file:///tmp/page.html' ] ) {
            const w = boot({ html, url }).window;
            for ( const id of [ 'rel', 'proto' ] ) {
                assert.equal(
                    node(w, id).getAttribute('type'), 'text/javascript',
                    id + ' under ' + url
                );
            }
            // And the scheme rule still holds off http, both ways.
            assert.equal(
                node(w, 'data').getAttribute('type'), 'text/plain',
                'data: under ' + url
            );
        }
    });

    it('does not keep freeing a refused script on every pass', async ( ) => {
        // The sweep selects on [data-cookiescript="accepted"], which freeing
        // takes off by replacing the node. A refusal that left it on would
        // have the deferred pass answer the same tag for the life of the
        // page, and cookiescript counts every non-null free() as one freed.
        const mark = ' data-cookiescript="accepted" data-cookiecategory="strict"';
        const html = '<!doctype html><html><head></head><body>' +
            '<script id="js" type="text/plain"' + mark +
            ' data-src="javascript:alert(1)"></scr' + 'ipt>' +
            '</body></html>';
        const dom = boot({ html });
        const w = dom.window;
        await settle(50);
        const marked = ( ) => w.document
            .querySelectorAll('[data-cookiescript="accepted"]').length;
        assert.equal(marked(), 0);
        // A later batch must not bring it back, and must not find it again.
        const late = w.document.createElement('div');
        w.document.body.appendChild(late);
        await settle(150);
        assert.equal(marked(), 0);
        assert.equal(node(w, 'js').getAttribute('type'), 'text/plain');
    });

    it('frees a data: url onto an image but not onto a frame', ( ) => {
        // A data: document gets an opaque origin, so it cannot read the page
        // that holds it - but it is a visitor's markup painted inside that
        // page, and it can navigate the top window from there. No CMP parks
        // one: a data: url makes no request, so a blocker has nothing to
        // hold. An image is the opposite case and keeps it, which is what
        // their own activator does.
        const mark = ' data-cookiescript="accepted" data-cookiecategory="strict"';
        const gif = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
        const html = '<!doctype html><html><head></head><body>' +
            '<iframe id="frame"' + mark + ' data-src="data:text/html,x"></iframe>' +
            '<embed id="emb"' + mark + ' data-src="data:text/html,x">' +
            '<object id="obj"' + mark + ' data-data="data:text/html,x"></object>' +
            '<img id="gif"' + mark + ' data-src="' + gif + '">' +
            '<iframe id="ok"' + mark + ' data-src="https://e.test/e"></iframe>' +
            '</body></html>';
        const w = boot({ html }).window;
        // Refused, and their url left where it was parked.
        assert.equal(node(w, 'frame').hasAttribute('src'), false);
        assert.equal(node(w, 'emb').hasAttribute('src'), false);
        assert.equal(node(w, 'obj').hasAttribute('data'), false);
        // An inline image is a real one.
        assert.equal(node(w, 'gif').getAttribute('src'), gif);
        // And a web address on a frame is freed as before, so the pass ran.
        assert.equal(node(w, 'ok').getAttribute('src'), 'https://e.test/e');
    });

    it('puts back the two tags theirs reinserts', ( ) => {
        const html = '<!doctype html><html><head></head><body>' +
            '<object id="obj" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-data="https://o.test/o.swf">' +
            '</object>' +
            '<embed id="emb" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://m.test/m.swf">' +
            '<iframe id="frame" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://e.test/e">' +
            '</iframe></body></html>';
        const dom = new JSDOM(html, { runScripts: 'outside-only', url: URL });
        const w = dom.window;
        const was = {
            obj: node(w, 'obj'),
            emb: node(w, 'emb'),
            frame: node(w, 'frame'),
        };
        w.eval(reject);
        // A url written onto an embed or object in place does not take, so
        // theirs puts the markup back - the node in the document is a new
        // one. An iframe takes it, and theirs leaves the node alone.
        assert.equal(w.document.contains(was.obj), false);
        assert.equal(w.document.contains(was.emb), false);
        assert.equal(w.document.contains(was.frame), true);
        assert.equal(node(w, 'obj').getAttribute('data'), 'https://o.test/o.swf');
        assert.equal(node(w, 'emb').getAttribute('src'), 'https://m.test/m.swf');
    });

    it('waits for the real ready event before dispatching one', async ( ) => {
        // Injected while the document is still parsing, with their flag
        // already on the page: the page's own listener must not be called
        // before the event it was waiting for.
        const html = '<!doctype html><html><head></head><body>' +
            '<script id="late" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-reload="true"' +
            ' data-src="https://n.test/n.js"></scr' + 'ipt></body></html>';
        const dom = new JSDOM(html, { runScripts: 'outside-only', url: URL });
        const w = dom.window;
        const order = [];
        assert.equal(w.document.readyState, 'loading');
        w.document.addEventListener('DOMContentLoaded', ( ) => {
            order.push(w.document.readyState);
        });
        w.eval(reject);
        await settle(700);
        // Two calls, and neither while the document was still parsing: the
        // real event comes first and ours goes on its back, as a later
        // listener on it. Dispatching at injection time instead would have
        // called the page with readyState 'loading'.
        assert.deepEqual(order, [ 'interactive', 'interactive' ]);
    });

    // Their s flag is set by however many scripts one sweep frees, and their
    // Vt() runs once after it: several flagged scripts are one more ready
    // event, not one each.
    it('dispatches it once for several flagged scripts while the page parses', async ( ) => {
        const flagged = id => '<script id="' + id + '" type="text/plain"' +
            ' data-cookiescript="accepted" data-cookiecategory="strict"' +
            ' data-reload="true" data-src="https://n.test/' + id + '.js"></scr' + 'ipt>';
        // Two asks while the document is still loading: the sweep at
        // injection frees one already in the page, and the watch frees one
        // the parser adds after it. jsdom delivers a single batch before it
        // leaves loading, so that is as many as it can show - and a document
        // freed in one sweep would show none, since one sweep asks once.
        const html = '<!doctype html><html><head></head><body>' + flagged('a') +
            '</body></html>';
        const dom = new JSDOM(html, { runScripts: 'outside-only', url: URL });
        const w = dom.window;
        let heard = 0;
        w.document.addEventListener('DOMContentLoaded', ( ) => { heard += 1; });
        w.eval(reject);
        assert.equal(node(w, 'a').getAttribute('type'), 'text/javascript');
        w.document.body.insertAdjacentHTML('beforeend', flagged('b'));
        await Promise.resolve();
        assert.equal(node(w, 'b').getAttribute('type'), 'text/javascript');
        await settle(700);
        assert.equal(heard, 2, 'the real one and one more');
    });

    it('dispatches it once for a batch of flagged scripts after load', async ( ) => {
        const w = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
        }).window;
        await settle(50);
        let heard = 0;
        w.document.addEventListener('DOMContentLoaded', ( ) => { heard += 1; });
        w.document.body.insertAdjacentHTML('beforeend', [ 'x', 'y', 'z' ].map(id =>
            '<script id="' + id + '" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-reload="true"' +
            ' data-src="https://n.test/' + id + '.js"></scr' + 'ipt>').join(''));
        await settle(20);
        assert.equal(node(w, 'z').getAttribute('type'), 'text/javascript');
        assert.equal(heard, 1);
        // And a later batch is a sweep of its own, as their next one is -
        // while the watch is still up, which their last sweep, 500ms after
        // load, bounds.
        w.document.body.insertAdjacentHTML('beforeend',
            '<script id="later" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-reload="true"' +
            ' data-src="https://n.test/later.js"></scr' + 'ipt>');
        await settle(20);
        assert.equal(node(w, 'later').getAttribute('type'), 'text/javascript');
        assert.equal(heard, 2);
    });

    // Their converter escapes the semicolon in the value and nothing else,
    // so their record is raw JSON: a field may hold = and % as they are, and
    // a semicolon as %3B. Read and written back that way, every field
    // survives as their own reader sees it - and the semicolon stays inside
    // the value rather than ending it.
    it('reads and writes their record through their converter', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = 'CookieScriptConsent=' +
                '{"action":"accept","key":"k%3Bpath=/x,50%",' +
                '"googleconsentmap":{"security_storage":"strict"}}; path=/';
        } }).window;
        const raw = cookies(w).get('CookieScriptConsent');
        assert.ok(raw.includes('"k%3Bpath=/x,50%"'), raw);
        const got = record(w);
        assert.equal(got.action, 'reject');
        assert.equal(got.key, 'k;path=/x,50%');
        assert.deepEqual(got.googleconsentmap, { security_storage: 'strict' });
        assert.equal(w.CookieScript.instance.currentState().key, 'k;path=/x,50%');
        // Their getCookieValueForQueryArg encodes the value their reader
        // gives back, not the raw one.
        assert.equal(
            w.CookieScript.instance.getCookieValueForQueryArg(),
            'CookieScriptConsent=' + encodeURIComponent(raw.replace(/%3B/g, ';'))
        );
    });

    // Not their shape - their reader throws on it - but read as it always
    // was, so a visitor carrying one keeps what it says.
    it('still reads a record url-encoded whole', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = 'CookieScriptConsent=' + encodeURIComponent(
                JSON.stringify({ action: 'accept', key: 'k=1' })) + '; path=/';
        } }).window;
        const got = record(w);
        assert.equal(got.action, 'reject');
        assert.equal(got.key, 'k=1');
        assert.ok(cookies(w).get('CookieScriptConsent').startsWith('{'),
            'written back in their shape');
    });

    it('takes out the banner markup a page already carries', ( ) => {
        // Their own Mt() does this on every load before injecting a fresh
        // banner. A page that ships their markup itself - server-rendered or
        // from a cache - is left with a position:fixed full-screen overlay
        // over everything if it is not removed, and the page cannot scroll.
        let out;
        const html = '<!doctype html><html class="cookiescript_overlay"><head>' +
            '<style data-type="cookiescriptstyles">' +
            '.cookiescript_overlay{overflow:hidden;height:100vh}</style>' +
            '</head><body>' +
            '<div data-cs-id="cookiescript_injected" id="cookiescript_injected">' +
            'banner</div>' +
            '<div id="cookiescript_injected_fsd">dialog</div>' +
            '<div id="cookiescript_badge">badge</div>' +
            '<p id="content">x</p></body></html>';
        const w = boot({ html, before: w_ => { out = lines(w_); } }).window;
        assert.equal(w.document.querySelector('style[data-type="cookiescriptstyles"]'), null);
        assert.equal(w.document.querySelector('[data-cs-id="cookiescript_injected"]'), null);
        assert.equal(node(w, 'cookiescript_injected_fsd'), null);
        assert.equal(node(w, 'cookiescript_badge'), null);
        // Their overlay class, which is what carries the overflow rule.
        assert.equal(
            w.document.documentElement.classList.contains('cookiescript_overlay'),
            false
        );
        // The page itself is untouched.
        assert.equal(node(w, 'content').textContent, 'x');
        assert.ok(out[0].includes(' removed=5'), out[0]);
    });

    it('takes out banner markup that arrives later too', async ( ) => {
        let out;
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
            before: w_ => { out = lines(w_); },
        });
        const w = dom.window;
        assert.ok(out[0].includes(' removed=0'), out[0]);
        w.document.body.insertAdjacentHTML('beforeend',
            '<div id="cookiescript_injected_fsd">dialog</div>');
        await settle(700);
        assert.equal(node(w, 'cookiescript_injected_fsd'), null);
        assert.ok(out.some(l => l.includes(' removed=+1')), out.join(' | '));
    });

    it('carries their key into the state where the record has one', ( ) => {
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'CookieScriptConsent=' +
                    encodeURIComponent(JSON.stringify({
                        action: 'reject',
                        categories: '[]',
                        key: '2e22a4ca-0d64-448d-87aa-481848181e20',
                        consenttime: 1770372134,
                    }));
            },
        }).window;
        // Theirs puts key on the state only when the record carries one - it
        // comes back from their collector, so a first refusal has none.
        assert.deepEqual(plain(w.CookieScript.instance.currentState()), {
            action: 'reject',
            key: '2e22a4ca-0d64-448d-87aa-481848181e20',
            categories: [ 'strict' ],
        });
        assert.equal(
            Object.keys(plain(boot().window.CookieScript.instance.currentState()))
                .indexOf('key'),
            -1
        );
    });

    // A reload is a navigation, which jsdom reports rather than performs, so
    // that report is the evidence it was asked for.
    const bootWatchingNavigation = (html, before) => {
        const navigations = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('jsdomError', ex => { navigations.push(ex.message); });
        const dom = new JSDOM(html || PAGE, {
            runScripts: 'outside-only', url: URL, virtualConsole,
        });
        const out = lines(dom.window);
        if ( typeof before === 'function' ) { before(dom.window); }
        dom.window.eval(reject);
        return { w: dom.window, navigations, out };
    };

    it('writes the record under the cookie name the tenant configured', ( ) => {
        // Their j(): the name comes off a script tag where one is set. The
        // default name on such a tenant is a record nothing reads.
        const html = '<!doctype html><html><head>' +
            '<script data-cs-cookiename="MyConsent" src="https://cdn.cookie-script.com' +
            '/s/e879476f7846d0f3101e83b498791e52.js"></scr' + 'ipt>' +
            '</head><body><p id="content">x</p></body></html>';
        const w = boot({ html }).window;
        const named = cookies(w).get('MyConsent');
        assert.equal(cookies(w).get('CookieScriptConsent'), undefined);
        assert.equal(JSON.parse(decodeURIComponent(named)).action, 'reject');
        // Their getCookieValueForQueryArg, which carries the record to
        // another domain, uses the same name.
        assert.equal(
            w.CookieScript.instance.getCookieValueForQueryArg(),
            'MyConsent=' + encodeURIComponent(named)
        );
        // And their hash(), off the src a redirected script still carries.
        assert.equal(w.CookieScript.instance.hash(),
            'e879476f7846d0f3101e83b498791e52');
    });

    it('frees what the page parked without a category', ( ) => {
        // Their refusal reaches the unblocker as k(['strict']), and with a
        // non-empty list their selector requires data-cookiecategory to be
        // there at all, their script selector requiring type="text/plain"
        // besides. Matching that exactly stopped a working page from
        // scrolling, because the element it needs carries no category. The
        // category rule alone is what decides here.
        const html = '<!doctype html><html><head></head><body>' +
            '<iframe id="nocat" data-cookiescript="accepted"' +
            ' data-src="https://e.test/e"></iframe>' +
            '<script id="typed" type="text/javascript"' +
            ' data-cookiescript="accepted" data-cookiecategory="strict"' +
            ' data-src="https://n.test/n.js"></scr' + 'ipt>' +
            '<div id="div" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://d.test/d"></div>' +
            // Their own bucket for a tracker they could not identify, which
            // a refusal refuses like any other.
            '<iframe id="unclassified" data-cookiescript="accepted"' +
            ' data-cookiecategory="unclassified" data-src="https://u.test/u">' +
            '</iframe>' +
            '<p id="content">x</p></body></html>';
        const w = boot({ html }).window;
        assert.equal(node(w, 'nocat').getAttribute('src'), 'https://e.test/e');
        assert.equal(node(w, 'typed').getAttribute('src'), 'https://n.test/n.js');
        assert.equal(node(w, 'div').getAttribute('src'), 'https://d.test/d');
        // And nothing refused came out with them.
        assert.equal(node(w, 'unclassified').hasAttribute('src'), false);
        assert.equal(
            node(w, 'unclassified').getAttribute('data-cookiescript'),
            'accepted'
        );
    });
    it('frees a parked tag the moment it appears', async ( ) => {
        // The point of watching: a tag freed while the document is still
        // being built has a chance of running before the ready event, which
        // is what a page's own setup waits for. One freed at a later sweep
        // has none.
        //
        // Injected into a document that has already loaded, so neither the
        // ready-event sweep nor the load one is even registered and their
        // 500ms pass is far away: nothing but the watch can free anything
        // here. jsdom delivers its ready event in the same turn as an
        // insertion, so a test that injects while loading passes whether the
        // watch works or not - this one does not.
        const dom = new JSDOM(
            '<!doctype html><html><head></head><body></body></html>',
            { runScripts: 'outside-only', url: URL }
        );
        const w = dom.window;
        await settle(50);
        assert.equal(w.document.readyState, 'complete');
        lines(w);
        w.eval(reject);
        w.document.body.insertAdjacentHTML('beforeend',
            '<script id="a" type="text/plain" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://n.test/a.js">' +
            '</scr' + 'ipt>' +
            '<div id="wrap"><script id="b" type="text/plain"' +
            ' data-cookiescript="accepted" data-cookiecategory="strict"' +
            ' data-src="https://n.test/b.js"></scr' + 'ipt></div>' +
            '<iframe id="ads" data-cookiescript="accepted"' +
            ' data-cookiecategory="targeting" data-src="https://t.test/t">' +
            '</iframe>');
        // A mutation record is delivered in a microtask, so this is the same
        // turn the markup appeared in.
        await Promise.resolve();
        assert.equal(node(w, 'a').getAttribute('src'), 'https://n.test/a.js');
        // And one nested inside an element that was added, which arrives as
        // the subtree of a single record.
        assert.equal(node(w, 'b').getAttribute('src'), 'https://n.test/b.js');
        // Refused all the same: the watch applies the same category rule.
        assert.equal(node(w, 'ads').hasAttribute('src'), false);
        // Two freed scripts that depend on each other would otherwise race:
        // a script node inserted by script is async unless told otherwise.
        assert.equal(node(w, 'a').async, false);
        assert.equal(node(w, 'b').async, false);
    });
    it('stops watching once their last sweep has gone by', async ( ) => {
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
        });
        const w = dom.window;
        await settle(1400);
        w.document.body.insertAdjacentHTML('beforeend',
            '<iframe id="verylate" data-cookiescript="accepted"' +
            ' data-cookiecategory="strict" data-src="https://e.test/e">' +
            '</iframe>');
        await Promise.resolve();
        // Their own last chance is 500ms after load; nothing of theirs frees
        // a tag that turns up after that, and neither does this.
        assert.equal(node(w, 'verylate').hasAttribute('src'), false);
    });

    it('schedules their extra pass off load, not just off injection',
    async ( ) => {
        // Theirs runs the sweep and then once more 500ms later, and the one
        // that matters is the pair at load: on a real page load is long past
        // the 500ms after injection, so a single early timer leaves the gap
        // their second pass exists to cover. jsdom reaches load in a few
        // milliseconds, which no amount of waiting can separate - so this
        // pins the schedule instead of the timing.
        const timers = [];
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
            before: w_ => {
                const real = w_.setTimeout;
                w_.setTimeout = (fn, delay) => {
                    timers.push([ delay, w_.document.readyState ]);
                    return real.call(w_, fn, delay);
                };
            },
        });
        await settle(900);
        const halves = timers.filter(entry => entry[0] === 500);
        assert.equal(halves.length, 2, JSON.stringify(timers));
        // The first goes on while the document is still parsing, the second
        // once it is loaded.
        assert.equal(halves[0][1], 'loading');
        assert.equal(halves[1][1], 'complete');
        dom.window.setTimeout = undefined;
    });

    it('sweeps once more after load, as their Ve() does', async ( ) => {
        const dom = boot({
            html: '<!doctype html><html><head></head><body></body></html>',
        });
        const w = dom.window;
        // A tag that appears at load, which is what their extra pass 500ms
        // after it is there for. Their own last chance is load+500 too, so
        // this is their window and not a longer one.
        w.addEventListener('load', ( ) => {
            w.document.body.insertAdjacentHTML('beforeend',
                '<iframe id="afterload" data-cookiescript="accepted"' +
                ' data-cookiecategory="strict" data-src="https://e.test/e">' +
                '</iframe>');
        });
        await settle(900);
        assert.equal(node(w, 'afterload').getAttribute('src'), 'https://e.test/e');
    });

    it('reloads the page once, as their own refusal does', ( ) => {
        // Their qt() and yt() both end in oe(), which reloads. The watch
        // above is the quieter path to the same place; this is theirs.
        const first = bootWatchingNavigation();
        assert.deepEqual(first.navigations,
            [ 'Not implemented: navigation to another Document' ]);
        assert.ok(first.out[0].includes(' reload=reloading'), first.out[0]);
    });

    it('never paints the document it is about to replace', ( ) => {
        // Asked for while the document is still parsing, the navigation
        // cancels the stylesheet fetch and the first document paints unstyled
        // until the new one commits - the page visibly breaking first.
        const first = bootWatchingNavigation();
        assert.equal(first.w.document.documentElement.style.visibility,
            'hidden');
    });

    it('shows the page again if the reload never happens', async ( ) => {
        const first = bootWatchingNavigation();
        assert.equal(first.w.document.documentElement.style.visibility,
            'hidden');
        // jsdom reports the navigation rather than performing it, which is
        // the case the backstop is for: the document is still here.
        await settle(2200);
        assert.equal(first.w.document.documentElement.style.visibility, '');
    });

    it('reloads for a visitor who had accepted', ( ) => {
        const accepted = bootWatchingNavigation(PAGE, w_ => {
            w_.document.cookie = 'CookieScriptConsent=' +
                encodeURIComponent(JSON.stringify({
                    action: 'accept',
                    categories: '["strict","targeting"]',
                    bannershown: 1,
                }));
        });
        assert.deepEqual(accepted.navigations,
            [ 'Not implemented: navigation to another Document' ]);
        assert.ok(accepted.out[0].includes(' reload=reloading'), accepted.out[0]);
    });

    it('does not reload a visitor who had already refused', ( ) => {
        const again = bootWatchingNavigation(PAGE, w_ => {
            w_.document.cookie = 'CookieScriptConsent=' +
                encodeURIComponent(JSON.stringify({
                    action: 'reject', categories: [], bannershown: 1,
                }));
        });
        assert.deepEqual(again.navigations, []);
        assert.ok(again.out[0].includes(' reload=had'), again.out[0]);
        // And the document was never hidden for a reload that is not coming.
        assert.equal(again.w.document.documentElement.style.visibility, '');
    });

    it('does not reload twice in a session on a record that will not stick',
    ( ) => {
        const second = bootWatchingNavigation(PAGE, w_ => {
            w_.sessionStorage.setItem('consent-rr-cookiescript', '1');
        });
        assert.deepEqual(second.navigations, []);
        assert.ok(second.out[0].includes(' reload=done'), second.out[0]);
    });

    it('does not reload where the record did not land', ( ) => {
        // A reload with nothing recorded comes back to the same page in the
        // same state, and asks again.
        const blocked = bootWatchingNavigation(PAGE, w_ => {
            Object.defineProperty(w_.document, 'cookie', {
                get: ( ) => '',
                set: ( ) => {},
                configurable: true,
            });
        });
        assert.deepEqual(blocked.navigations, []);
        assert.ok(blocked.out[0].includes(' reload=nocookie'), blocked.out[0]);
    });

    it('does not reload a page from inside one of its frames', ( ) => {
        const dom = new JSDOM(
            '<!doctype html><html><body><iframe id="f"></iframe></body></html>',
            { runScripts: 'outside-only', url: URL }
        );
        const frame = dom.window.document.getElementById('f').contentWindow;
        const out = lines(frame);
        frame.eval(reject);
        assert.ok(out[0].includes(' reload=framed'), out[0]);
    });

    it('does nothing the second time it is injected', ( ) => {
        const w = boot().window;
        const before_ = w.document.cookie;
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.document.cookie, before_);
        assert.equal(w.dataLayer.length, pushes);
    });

    it('says on the console what it did', ( ) => {
        let out;
        boot({ before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.equal(
            out[0],
            '[consent-rr] cookiescript-reject ' + versions.cookiescript +
            ' action=reject categories=strict cookie=written freed=2' +
            ' removed=0 gcm=shim/default uet=denied tcf=refused api=ready watch=watching' +
            ' reload=reloading'
        );
    });

    it('refuses the same with DNT on, which they only report', ( ) => {
        const w = boot({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'doNotTrack', {
                    value: '1', configurable: true,
                });
            },
        }).window;
        // Their bundle reads it, but only to put &dnt= on a request to their
        // collector - never to decide anything. Nothing is reported here.
        assert.equal(record(w).action, 'reject');
        assert.deepEqual(plain(record(w).categories), []);
    });
});

/******************************************************************************/

describe('cookiescript-reject, as a scriptlet and a redirect both', ( ) => {
    const BUNDLE = 'https://cdn.cookie-script.com/s/e879476f7846d0f3101e83b498791e52.js';

    // The scriptlet inline in <head>, at document_start, ahead of their tag;
    // the same file served where their bundle was, as the redirect. A
    // fixture whose tag is already parsed cannot show what the scriptlet
    // could not see.
    const both = ({ name, scriptlet = true, cookie, listen = false } = {}) => new Promise(resolve => {
        const out = [];
        const navigations = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', line => { out.push(String(line)); });
        virtualConsole.on('jsdomError', ex => { navigations.push(ex.message); });
        const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
            (listen
                ? '<script>window.__rejects = 0; window.__loaded = 0;' +
                    ' document.addEventListener("CookieScriptReject",' +
                    ' function() { window.__rejects += 1; });' +
                    ' document.addEventListener("CookieScriptLoaded",' +
                    ' function() { window.__loaded += 1; });</script>'
                : '') +
            (cookie !== undefined
                ? '<script>document.cookie = ' + JSON.stringify(cookie) + ';</script>'
                : '') +
            (scriptlet ? '<script>' + reject + '</script>' : '') +
            '<script>window.visibleBeforeTag =' +
            ' document.documentElement.style.visibility;</script>' +
            '<script' + (name !== undefined ? ' data-cs-cookiename="' + name + '"' : '') +
            ' src="' + BUNDLE + '"></script>' +
            // Right behind their tag, long before the ready event.
            '<script>window.namedAtTag = document.cookie;</script>' +
            '</head><body><p id="content">x</p></body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole,
            resources: {
                interceptors: [
                    requestInterceptor(request => request.url === BUNDLE
                        ? new Response(reject, {
                            headers: { 'content-type': 'application/javascript' },
                        })
                        : new Response('', { status: 404 })),
                ],
            },
        });
        dom.window.addEventListener('load', ( ) => {
            resolve({
                w: dom.window, out, navigations,
                visibleBeforeTag: dom.window.visibleBeforeTag,
                namedAtTag: dom.window.namedAtTag,
            });
        });
    });

    const refusal = 'MyConsent=' + encodeURIComponent(JSON.stringify({
        action: 'reject', categories: [], key: 'k1',
    })) + '; path=/';

    // Blind, the default name is all there is until their tag parses; the
    // choice waits for the tenant's own record, which is what says whether
    // there was a refusal before.
    it('tells a blind run\'s choice against the tenant\'s own record', async ( ) => {
        // Read after their load step has had its task, not at window load.
        // The announce is scheduled once the tag is seen, and only then: one
        // CookieScriptLoaded, as theirs sends one.
        const back = await both({ name: 'MyConsent', listen: true, cookie: refusal });
        await settle(30);
        assert.equal(back.w.__rejects, 0, 'a refusal they had');
        assert.equal(back.w.__loaded, 1);
        const first = await both({ name: 'MyConsent', listen: true });
        await settle(30);
        assert.equal(first.w.__rejects, 1, 'a first visit');
        assert.equal(first.w.__loaded, 1);
    });

    it('writes under the tenant\'s own name, though the scriptlet ran blind', async ( ) => {
        const { w, out, navigations, namedAtTag } = await both({ name: 'MyConsent' });
        try {
            // Settled as their tag parsed, not left to the ready event: the
            // page's own scripts behind it already read the record.
            assert.match(namedAtTag, /(^|; )MyConsent=/);
            const named = cookies(w).get('MyConsent');
            assert.equal(JSON.parse(decodeURIComponent(named)).action, 'reject');
            // The default name it wrote while blind is taken back.
            assert.equal(cookies(w).get('CookieScriptConsent'), undefined);
            assert.equal(
                w.CookieScript.instance.getCookieValueForQueryArg(),
                'MyConsent=' + encodeURIComponent(named)
            );
            // Two lines: the blind run waiting, then its second half. The
            // redirect met the guard and said nothing.
            assert.equal(out.length, 2, out.join('\n'));
            assert.match(out[0], / reload=waiting$/);
            assert.match(out[1], / cookie=MyConsent written reload=reloading deferred$/);
            // One reload, for the record their code reads.
            assert.equal(navigations.length, 1);
        } finally {
            w.close();
        }
    });

    it('does not reload a visitor whose refusal is under the tenant\'s name', async ( ) => {
        // Blind, the default name says undecided; the tenant's says refused.
        // Decided against the default, this reloaded every new session.
        const { w, out, navigations, visibleBeforeTag } =
            await both({ name: 'MyConsent', cookie: refusal });
        try {
            assert.deepEqual(navigations, []);
            assert.match(out[1], / cookie=MyConsent written reload=had deferred$/);
            assert.equal(JSON.parse(decodeURIComponent(
                cookies(w).get('MyConsent'))).key, 'k1');
            assert.equal(cookies(w).get('CookieScriptConsent'), undefined);
            // Hidden while it waited for their tag, and shown again with no
            // reload to make.
            assert.equal(visibleBeforeTag, 'hidden');
            assert.equal(w.document.documentElement.style.visibility, '');
        } finally {
            w.close();
        }
    });

    it('keeps a default-name record the visitor already carried', async ( ) => {
        const { w } = await both({
            name: 'MyConsent',
            cookie: 'CookieScriptConsent=' + encodeURIComponent(JSON.stringify({
                action: 'reject', categories: [],
            })) + '; path=/',
        });
        try {
            assert.notEqual(cookies(w).get('CookieScriptConsent'), undefined);
            assert.notEqual(cookies(w).get('MyConsent'), undefined);
        } finally {
            w.close();
        }
    });

    it('settles on the default name where the tenant set none', async ( ) => {
        const { w, out, navigations } = await both();
        try {
            assert.equal(record(w).action, 'reject');
            assert.match(out[1], / cookie=CookieScriptConsent written reload=reloading deferred$/);
            assert.equal(navigations.length, 1);
        } finally {
            w.close();
        }
    });

    it('runs once, and not blind, where the redirect is alone', async ( ) => {
        const { w, out, navigations } = await both({ name: 'MyConsent', scriptlet: false });
        try {
            assert.equal(out.length, 1);
            assert.match(out[0], / reload=reloading/);
            assert.notEqual(cookies(w).get('MyConsent'), undefined);
            assert.equal(cookies(w).get('CookieScriptConsent'), undefined);
            assert.equal(navigations.length, 1);
        } finally {
            w.close();
        }
    });
});

describe('cookiescript-reject-unblock', ( ) => {
    // What a site withholds, filed every way a tenant files it.
    const EMBEDS = '<!doctype html><html lang="en"><head>' +
        '<script src="https://cdn.cookie-script.com/s/' +
        'e879476f7846d0f3101e83b498791e52.js"></script>' +
        '</head><body>' +
        '<script id="fn" type="text/plain" data-cookiescript="accepted"' +
        ' data-cookiecategory="functionality" data-src="https://f.test/chat.js"></script>' +
        '<script id="ads" type="text/plain" data-cookiescript="accepted"' +
        ' data-cookiecategory="targeting" data-src="https://t.test/t.js"></script>' +
        '<script id="other" type="text/plain" data-cookiescript="accepted"' +
        ' data-cookiecategory="unclassified" data-src="https://u.test/u.js"></script>' +
        '<script id="maps" type="text/plain" data-cookiescript="accepted"' +
        ' data-cookiecategory="targeting"' +
        ' data-src="https://maps.googleapis.com/maps/api/js?key=k"></script>' +
        '<img id="pixel" data-cookiescript="accepted" data-cookiecategory="targeting"' +
        ' data-src="https://t.test/p.gif">' +
        '<img id="thumb" data-cookiescript="accepted" data-cookiecategory="targeting"' +
        ' data-src="https://i.ytimg.com/vi/x/0.jpg">' +
        '<iframe id="video" data-cookiescript="accepted" data-cookiecategory="targeting"' +
        ' data-src="https://www.example-video.test/embed/1"></iframe>' +
        '<iframe id="stats" data-cookiescript="accepted" data-cookiecategory="performance"' +
        ' data-src="https://s.test/frame"></iframe>' +
        // Their own matching is by substring, so any separator.
        '<iframe id="stats2" data-cookiescript="accepted"' +
        ' data-cookiecategory="targeting,performance"' +
        ' data-src="https://s.test/frame2"></iframe>' +
        '<iframe id="yt" data-cookiescript="accepted" data-cookiecategory="performance"' +
        ' data-src="https://www.youtube.com/embed/x"></iframe>' +
        '<div id="fn-notice" data-cookienotice="functionality">turn it on</div>' +
        '<div id="ads-notice" data-cookienotice="targeting">turn it on</div>' +
        '<p id="content">x</p></body></html>';

    const parked = (w, id) => {
        const element = w.document.getElementById(id);
        return element.getAttribute('data-cookiescript') === 'accepted';
    };

    const run = (code, before) => runDom(code, URL, EMBEDS, before).window;

    it('lets go of what a site withholds, and not the tags', ( ) => {
        const w = run(unblock);
        for ( const id of [ 'fn', 'maps', 'thumb', 'video', 'yt' ] ) {
            assert.equal(parked(w, id), false, id + ' freed');
        }
        for ( const id of [ 'ads', 'other', 'pixel', 'stats', 'stats2' ] ) {
            assert.equal(parked(w, id), true, id + ' stays parked');
        }
        assert.equal(w.document.getElementById('yt').getAttribute('src'),
            'https://www.youtube.com/embed/x');
        assert.equal(w.document.getElementById('fn').getAttribute('src'),
            'https://f.test/chat.js');
        assert.equal(w.document.getElementById('fn-notice').style.display, 'none');
        assert.equal(w.document.getElementById('ads-notice').style.display, '');
    });

    it('is not what the reject resource does', ( ) => {
        const w = run(reject);
        for ( const id of [ 'fn', 'maps', 'thumb', 'video', 'yt', 'ads', 'stats' ] ) {
            assert.equal(parked(w, id), true, id + ' stays parked');
        }
        assert.deepEqual(plain(w.CookieScript.instance.currentState().categories),
            [ 'strict' ]);
        assert.equal(w.document.getElementById('fn-notice').style.display, '');
    });

    it('stores and sends the same refusal', ( ) => {
        const w = run(unblock, w_ => {
            w_.eval('window.dataLayer = []; window.__gtag = [];' +
                'window.gtag = function() {' +
                ' window.__gtag.push(Array.from(arguments)); };');
        });
        assert.equal(record(w).action, 'reject');
        assert.deepEqual(record(w).categories, []);
        assert.equal(w.__gtag[0][2].functionality_storage, 'denied');
        assert.equal(w.__gtag[0][2].ad_storage, 'denied');
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        const tc = TCString.decode(data.tcString);
        assert.equal(tc.purposeConsents.size, 0);
        assert.equal(tc.vendorConsents.size, 0);
    });

    it('tells the page functionality is on, where theirs says so', async ( ) => {
        let out;
        const w = run(unblock, w_ => {
            out = lines(w_);
            w_.eval('window.dataLayer = []; window.__heard = [];' +
                ' ["CookieScriptCategory-functionality", "CookieScriptCategory-strict",' +
                ' "CookieScriptCategory-targeting"].forEach(function(name) {' +
                ' document.addEventListener(name, function() {' +
                ' window.__heard.push(name); }); });');
        });
        assert.deepEqual(plain(w.CookieScript.instance.currentState().categories),
            [ 'functionality', 'strict' ]);
        assert.deepEqual(plain(w.dataLayer)[0],
            { event: 'CookieScriptConsentUpdated[functionality,strict]' });
        await settle(20);
        assert.deepEqual(plain(w.__heard), [
            'CookieScriptCategory-functionality', 'CookieScriptCategory-strict',
        ]);
        assert.ok(w.dataLayer.some(entry =>
            entry.event === 'CookieScriptCategory-functionality'));
        assert.ok(/^\[consent-rr\] cookiescript-reject-unblock /.test(out[0]), out[0]);
        // What is stored, and apart from it what the page is told.
        assert.ok(out[0].includes(' action=reject categories=strict' +
            ' told=functionality,strict cookie='), out[0]);
    });

    // The watch, on its own: injected into a document already loaded, so no
    // ready-event or load sweep is left to do it - see the reject test of the
    // same shape for why one injected while loading proves nothing.
    it('lets go of them the moment they appear, by the same rule', async ( ) => {
        const dom = new JSDOM(
            '<!doctype html><html><head></head><body></body></html>',
            { runScripts: 'outside-only', url: URL }
        );
        const w = dom.window;
        await settle(50);
        assert.equal(w.document.readyState, 'complete');
        lines(w);
        w.eval(unblock);
        w.document.body.insertAdjacentHTML('beforeend',
            '<iframe id="yt" data-cookiescript="accepted"' +
            ' data-cookiecategory="performance"' +
            ' data-src="https://www.youtube.com/embed/x"></iframe>' +
            '<iframe id="video" data-cookiescript="accepted"' +
            ' data-cookiecategory="targeting" data-src="https://v.test/1"></iframe>' +
            '<iframe id="stats" data-cookiescript="accepted"' +
            ' data-cookiecategory="performance" data-src="https://s.test/f"></iframe>');
        await Promise.resolve();
        assert.equal(parked(w, 'yt'), false);
        assert.equal(parked(w, 'video'), false);
        assert.equal(parked(w, 'stats'), true);
    });

    // Their consent mode follows the record, not the page: a tenant mapping
    // a key onto functionality still has it denied.
    it('denies consent mode by their map, functionality included', ( ) => {
        const w = run(unblock, w_ => {
            w_.document.cookie = 'CookieScriptConsent=' + encodeURIComponent(
                JSON.stringify({ action: 'reject', categories: [],
                    googleconsentmap: { functionality_storage: 'functionality',
                        security_storage: 'strict' } }));
            w_.eval('window.__gtag = []; window.gtag = function() {' +
                ' window.__gtag.push(Array.from(arguments)); };');
        });
        assert.deepEqual(plain(w.__gtag[0][2]), {
            functionality_storage: 'denied', security_storage: 'granted',
        });
    });

    // Their own partial choice - functionality ticked - is action accept,
    // with onAccept and CookieScriptAccept on the choice. The record stays a
    // refusal.
    const choice = (code, cookie) => run(code, w_ => {
        if ( cookie !== undefined ) { w_.document.cookie = cookie; }
        w_.eval('window.__seen = []; window.__accepted = [];' +
            ' ["CookieScriptAccept", "CookieScriptReject"].forEach(function(name) {' +
            ' document.addEventListener(name, function(ev) {' +
            ' window.__seen.push([ name, ev.detail ]); }); });');
    });

    it('tells the page their partial choice, not a refusal', async ( ) => {
        const w = choice(unblock);
        w.CookieScript.instance.onAccept = detail => { w.__accepted.push(detail); };
        w.CookieScript.instance.onReject = ( ) => { w.__accepted.push('rejected'); };
        await settle(20);
        assert.equal(w.CookieScript.instance.currentState().action, 'accept');
        assert.deepEqual(plain(w.__accepted), [
            { categories: [ 'functionality', 'strict' ] },
        ]);
        assert.deepEqual(plain(w.__seen), [
            [ 'CookieScriptAccept', { categories: [ 'functionality', 'strict' ] } ],
        ]);
        assert.equal(record(w).action, 'reject', 'the record stays a refusal');
    });

    it('tells a returning visitor nothing new, as theirs does', async ( ) => {
        const w = choice(unblock, 'CookieScriptConsent=' +
            JSON.stringify({ action: 'reject', categories: [] }));
        await settle(20);
        assert.deepEqual(plain(w.__seen), []);
        assert.equal(w.CookieScript.instance.currentState().action, 'accept');
    });

    it('leaves the reject resource telling a refusal', async ( ) => {
        const w = choice(reject);
        await settle(20);
        assert.equal(w.CookieScript.instance.currentState().action, 'reject');
        assert.deepEqual(plain(w.__seen), [ [ 'CookieScriptReject', null ] ]);
    });

    // At document_start the parked tags are not there yet: they are let go as
    // the document arrives.
    it('lets go of them as the document arrives', async ( ) => {
        const html = EMBEDS.replace('<head>', '<head><script>' + unblock + '</script>');
        const dom = new JSDOM(html, {
            runScripts: 'dangerously', url: URL, virtualConsole: new VirtualConsole(),
        });
        await settle(60);
        const w = dom.window;
        assert.equal(parked(w, 'yt'), false);
        assert.equal(parked(w, 'video'), false);
        assert.equal(parked(w, 'stats'), true);
        assert.equal(parked(w, 'ads'), true);
    });
});

describe('cookiescript-reject, their IAB layer', ( ) => {
    const call = (w, command, parameter) => {
        let out;
        w.__tcfapi(command, 2, (value, ok) => { out = { value, ok }; }, parameter);
        return out;
    };

    it('answers as their CMP, refusing', ( ) => {
        const w = boot().window;
        const ping = call(w, 'ping').value;
        assert.equal(ping.cmpId, 374);
        assert.equal(ping.cmpVersion, 2);
        assert.equal(ping.cmpLoaded, true);
        assert.equal(ping.cmpStatus, 'loaded');
        assert.equal(ping.displayStatus, 'disabled');
        assert.equal(ping.gdprApplies, true);
        assert.equal(ping.gvlVersion, 189);
        assert.equal(ping.tcfPolicyVersion, 5);
        const { value: data, ok } = call(w, 'getTCData');
        assert.equal(ok, true);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.addtlConsent, '2~~dv.');
        assert.equal(data.enableAdvertiserConsentMode, false);
        const tc = TCString.decode(data.tcString);
        assert.equal(tc.cmpId, 374);
        assert.equal(tc.cmpVersion, 2);
        assert.equal(tc.consentScreen, 1);
        assert.equal(tc.vendorListVersion, 189);
        assert.equal(tc.policyVersion, 5);
        assert.equal(tc.isServiceSpecific, true);
        assert.equal(tc.purposeConsents.size, 0);
        assert.equal(tc.purposeLegitimateInterests.size, 0);
        assert.equal(tc.specialFeatureOptins.size, 0);
        assert.equal(tc.vendorConsents.size, 0);
        assert.equal(tc.vendorLegitimateInterests.size, 0);
        assert.equal(tc.publisherConsents.size, 0);
        assert.equal(Object.values(data.purpose.consents).some(Boolean), false);
        // Their SDK adds those two to getTCData and nothing else.
        const listened = call(w, 'addEventListener').value;
        assert.equal(listened.tcString, data.tcString);
        assert.equal(typeof listened.listenerId, 'number');
        assert.equal(listened.addtlConsent, undefined);
    });

    // Their bundle's own stub, left behind by a bundle that ran: the queue
    // it kept comes back from a call with no arguments.
    it('answers what their stub kept waiting', ( ) => {
        let heard;
        boot({
            before: w_ => {
                const queue = [ [ 'getTCData', 2, value => { heard = value; } ] ];
                w_.__tcfapi = function( ) {
                    if ( arguments.length === 0 ) { return queue; }
                    queue.push(Array.from(arguments));
                };
            },
        });
        assert.equal(TCString.decode(heard.tcString).cmpId, 374);
    });

    it('stores their string where their getCMPCookie reads it', ( ) => {
        const accepted = 'CQ-accepted';
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('CookieScriptConsentString',
                    JSON.stringify({ CMP: accepted, GoogleACString: '2~1.2~dv.', other: 7 }));
            },
        }).window;
        const held = JSON.parse(w.localStorage.getItem('CookieScriptConsentString'));
        const { value: data } = call(w, 'getTCData');
        assert.equal(held.CMP, data.tcString);
        assert.equal(held.GoogleACString, '2~~dv.');
        assert.equal(held.other, 7, 'the rest of their object kept');
        const instance = w.CookieScript.instance;
        assert.equal(instance.getCMPCookie(), data.tcString);
        assert.equal(instance.getGoogleACStringCookie(), '2~~dv.');
        // Not a field this adds to their cookie where there was none.
        assert.equal(record(w).CMP, undefined);
    });

    // Their getCMPCookie falls back to the consent cookie's own field.
    it('replaces a string their record carries, and reads it as theirs does', ( ) => {
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'CookieScriptConsent=' + JSON.stringify({
                    action: 'accept', categories: [ 'targeting' ],
                    CMP: 'CQ-accepted', GoogleACString: '2~1.2~dv.',
                });
            },
        }).window;
        const { value: data } = call(w, 'getTCData');
        assert.equal(record(w).CMP, data.tcString);
        assert.equal(record(w).GoogleACString, '2~~dv.');
        w.localStorage.removeItem('CookieScriptConsentString');
        assert.equal(w.CookieScript.instance.getCMPCookie(), data.tcString);
        assert.equal(w.CookieScript.instance.getGoogleACStringCookie(), '2~~dv.');
    });

    // Served as sdk_cmp.js behind their own bundle, still running: the SDK
    // is their IAB layer, so that is all this stands in for.
    it('stands in for their SDK alone where their bundle runs', ( ) => {
        let out;
        let heard;
        const theirs = { version: '0.1', getCMPId: ( ) => 374 };
        const w = boot({
            before: w_ => {
                out = lines(w_);
                w_.CookieScript = { instance: theirs };
                const queue = [ [ 'ping', 2, value => { heard = value; } ] ];
                w_.__tcfapi = function( ) {
                    if ( arguments.length === 0 ) { return queue; }
                    queue.push(Array.from(arguments));
                };
            },
        }).window;
        assert.equal(heard.cmpId, 374);
        assert.equal(heard.cmpStatus, 'loaded');
        assert.equal(w.CookieScript.instance, theirs, 'their instance left');
        assert.equal(w.CookieScript.consentRR, undefined);
        assert.equal(cookies(w).has('CookieScriptConsent'), false, 'their record left');
        assert.equal(w.localStorage.getItem('CookieScriptConsentString'), null);
        assert.equal(w.document.querySelector('#ads').getAttribute('type'), 'text/plain');
        // Nor their UET push: their bundle makes it.
        assert.equal(w.uetq, undefined);
        assert.deepEqual(out, [
            '[consent-rr] cookiescript-reject ' + versions.cookiescript +
            ' sdk=theirs-live tcf=refused',
        ]);
    });

    // At document_start there is no body for the frame a framed vendor looks
    // for; it goes in as the document arrives.
    it('adds their locator frame as the document arrives', async ( ) => {
        const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
            '<script>' + reject + '</script></head><body>' +
            '<p>x</p></body></html>', {
            runScripts: 'dangerously', url: URL, virtualConsole: new VirtualConsole(),
        });
        await settle(60);
        const frame = dom.window.document.querySelector('iframe[name="__tcfapiLocator"]');
        assert.ok(frame);
        assert.equal(typeof dom.window.__tcfapi, 'function');
    });
});

describe('filters, cookiescript', ( ) => {
    it('replaces the bundle - either host - and the IAB sdk, all with the resource', ( ) => {
        const active = filtersText.split('\n')
            .filter(line => line !== '' && line.startsWith('!') === false)
            .filter(line => line.includes('cookie-script'));
        assert.deepEqual(active, [
            '||cdn.cookie-script.com/s/*.js' +
                '$script,redirect=cookiescript-reject.js',
            '||geo.cookie-script.com/s/*.js' +
                '$script,redirect=cookiescript-reject.js',
            '||cdn.cookie-script.com/iabtcf/*/sdk_cmp.js' +
                '$script,redirect=cookiescript-reject.js',
        ]);
    });

    it('matches the urls they serve, and not their vendor lists', ( ) => {
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('||') && line.includes('cookie-script'));
        const ours = rules.filter(line => line.includes('cookiescript-reject'));
        assert.ok(ours.some(r => matches(r,
            'https://cdn.cookie-script.com/s/e879476f7846d0f3101e83b498791e52.js')));
        assert.ok(ours.some(r => matches(r,
            'https://cdn.cookie-script.com/iabtcf/2.3/sdk_cmp.js')));
        // Their geo host: the bundle inside the tenant's regions, the
        // grant-everything script outside them.
        assert.ok(ours.some(r => matches(r,
            'https://geo.cookie-script.com/s/69b69794ad7d17f149945e8a6664d063.js' +
            '?country=gb-ch&region=eu')));
        assert.equal(rules.some(r => r.includes('noopjs')), false);
        // The vendor lists are fetched by the SDK this keeps out, and a rule
        // for them would only break a site whose CMP still runs.
        for ( const url of [
            'https://cdn.cookie-script.com/iabtcf/2.3/vendor-list.json',
            'https://cdn.cookie-script.com/iabtcf/2.3/google-vendors.json',
        ] ) {
            for ( const rule of rules ) {
                assert.equal(matches(rule, url), false, rule + ' matches ' + url);
            }
        }
    });
});

/******************************************************************************/

// Their m(), built into a bundle whose tenant has Microsoft consent on:
// uetq ('consent', 'update', { ad_storage }) on every load, from targeting.
describe('cookiescript, Microsoft UET', ( ) => {
    it('tells UET the refusal, under both resources', ( ) => {
        for ( const code of [ reject, unblock ] ) {
            let out;
            const w = runDom(code, URL, PAGE, w_ => { out = lines(w_); }).window;
            assert.ok(Array.isArray(w.uetq));
            assert.deepEqual(plain(Array.from(w.uetq)),
                [ 'consent', 'update', { ad_storage: 'denied' } ]);
            assert.match(out.join('\n'), / uet=denied /);
        }
    });

    it('pushes to the queue UET\'s tag left, rather than replacing it', ( ) => {
        const seen = [];
        const queue = { push: (...args) => { seen.push(args); } };
        const w = boot({ before: w_ => { w_.uetq = queue; } }).window;
        assert.equal(w.uetq, queue);
        assert.deepEqual(plain(seen), [ [ 'consent', 'update', { ad_storage: 'denied' } ] ]);
    });

    it('runs served from their geo host, and reads the tenant off it', ( ) => {
        let out;
        const html = PAGE.replace(
            'https://cdn.cookie-script.com/s/e879476f7846d0f3101e83b498791e52.js',
            'https://geo.cookie-script.com/s/69b69794ad7d17f149945e8a6664d063.js' +
            '?country=gb-ch&amp;region=eu');
        assert.notEqual(html, PAGE);
        const w = runDom(reject, URL, html, w_ => { out = lines(w_); }).window;
        assert.equal(w.CookieScript.instance.hash(), '69b69794ad7d17f149945e8a6664d063');
        // Their tag seen, so not the blind scriptlet run that waits for one.
        assert.doesNotMatch(out.join('\n'), / reload=waiting/);
        assert.equal(record(w).action, 'reject');
    });

    // An element with the id uetq is a named property of the window.
    it('survives an element named uetq', ( ) => {
        let out;
        const html = PAGE.replace('<p id="content">', '<div id="uetq"></div><p id="content">');
        const w = runDom(reject, URL, html, w_ => {
            out = lines(w_);
            w_.uetq = w_.document.createElement('div');
        }).window;
        assert.match(out.join('\n'), / uet=none /);
        assert.ok(w.CookieScript.consentRR, 'installed all the same');
    });

    // Two elements with id="CookieScript" are a collection, and a second one
    // named consentRR would read as this having run already.
    it('is not stopped by two elements with their id, one named consentRR', ( ) => {
        const html = PAGE.replace('<p id="content">',
            '<a id="CookieScript"></a><a id="CookieScript" name="consentRR"></a><p id="content">');
        const w = runDom(reject, URL, html).window;
        assert.equal(Object.prototype.toString.call(w.CookieScript), '[object Object]');
        assert.equal(typeof w.CookieScript.consentRR, 'string');
        assert.equal(record(w).action, 'reject');
    });
});
