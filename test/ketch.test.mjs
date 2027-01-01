/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import { GppModel } from '@iabgpp/cmpapi';
import { before, describe, it } from 'node:test';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.realtruck.com/';

const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="https://global.ketchcdn.com/web/v3/config/realtruck/' +
    'realtruck_com/boot.js"></script>' +
    '</head><body><p id="content">x</p></body></html>';

// What their boot script leaves on the page before the SDK arrives.
const BOOT = 'window.semaphore = window.semaphore || [];' +
    'window.ketch = function() { window.semaphore.push(arguments); };' +
    'window.semaphore.unshift([ "init", { organization: { code: "x" } } ]);';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('ketch-reject.js');
    unblock = resources.get('ketch-reject-unblock.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64');
const decode = value => JSON.parse(
    Buffer.from(value, 'base64').toString('utf8')
);

const boot = (options = {}) => runDom(
    reject, options.url || URL, options.html || PAGE,
    w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
        if ( options.boot !== false ) { w.eval(BOOT); }
    }
);

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const GRANTED = {
    analytics: { status: 'granted', canonicalPurposes: [ 'analytics' ] },
    behavioral_advertising: {
        status: 'granted',
        canonicalPurposes: [ 'behavioral_advertising' ],
    },
    essential_services: { status: 'granted' },
};

/******************************************************************************/

describe('ketch-reject', ( ) => {
    // Their ketch-sdk.js takes the queue over with
    //   window.semaphore.push = c.push.bind(c),
    //   window.semaphore.ketch = a,
    //   window.semaphore.loaded = !0;
    // so an enumerable own push beside an enumerable ketch and loaded is what a
    // page gets from them, and what this has to keep looking like. Installing
    // it with defineProperty would be less faithful, not more.
    it('takes the semaphore over the way their own SDK does', ( ) => {
        const { window: w } = boot();
        const queue = w.semaphore;
        const own = Object.getOwnPropertyDescriptor(queue, 'push');
        assert.equal(typeof own.value, 'function', 'push was not replaced');
        assert.equal(own.enumerable, true, 'push is not enumerable as theirs is');
        for ( const name of [ 'ketch', 'loaded' ] ) {
            const beside = Object.getOwnPropertyDescriptor(queue, name);
            assert.ok(beside, 'no ' + name + ' beside push');
            assert.equal(beside.enumerable, true, name + ' is not enumerable');
        }
    });

    it('ships as two resources, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('ketch-'));
        assert.deepEqual(names,
            [ 'ketch-reject-unblock.js', 'ketch-reject.js' ]);
        for ( const code of [ reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(code), false);
            assert.equal(/[^\x20-\x7e\t\n]/.test(code), false);
        }
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.ketch + "'"));
        // One line apart: the mode, and nothing else.
        assert.ok(reject.includes('consentRRKetch(false)'));
        assert.ok(unblock.includes('consentRRKetch(true)'));
    });

    it('takes over their queue the way their SDK does', ( ) => {
        let out;
        const w = boot({ before: w_ => { out = lines(w_); } }).window;
        // Their own init replaces push, sets semaphore.ketch and marks it
        // loaded. Page code waits on exactly that.
        assert.equal(w.semaphore.loaded, true);
        assert.equal(typeof w.semaphore.push, 'function');
        assert.equal(typeof w.semaphore.ketch, 'object');
        assert.equal(typeof w.ketch, 'function');
        assert.ok(out[0].includes(' queue=ready'), out[0]);
    });

    it('answers what the page asked before it arrived', async ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval(BOOT);
                w_.eval('window.__got = [];' +
                    'window.ketch("getConsent", function(c) {' +
                    ' window.__got.push(Object.keys(c.purposes).length); });' +
                    'window.ketch("on", "consent", function(c) {' +
                    ' window.__got.push("event:" + c.vendors.length); });');
            },
            boot: false,
        }).window;
        await settle(10);
        // Their init drains the queue; so does this, rather than leaving the
        // page waiting on an SDK that will not arrive.
        assert.deepEqual(plain(w.__got), [ 'event:0', 0 ]);
    });

    // Their router reads trailing functions as resolve and reject by each
    // method's own argument count. Before 1.4.5 fourteen of their commands
    // were dropped without a word, and eleven routed ones counted none, so
    // a plugin was called as a callback and a reject ran on success.
    it('reads callbacks after their arguments, command for command', async ( ) => {
        const w = boot().window;
        w.eval('window.__got = [];' +
            'var ok = function(n) { return function() { __got.push(n); }; };' +
            'var bad = function(n) { return function() { __got.push("x" + n); }; };' +
            // One argument each, then a resolve.
            '["showConsentGate", "showProgressiveExperience", "setEnvironment",' +
            ' "setGeoIP", "setJurisdiction", "setRegionInfo",' +
            ' "registerExperienceServer", "showExperience", "setIdentities"]' +
            ' .forEach(function(c) { ketch(c, {}, ok(c)); });' +
            // Two arguments each, then a resolve and a reject.
            '["setSubscriptions", "setProfile", "registerIdentityProvider",' +
            ' "registerStorageProvider", "setConsent", "acceptAllConsent"]' +
            ' .forEach(function(c) { ketch(c, {}, false, ok(c), bad(c)); });' +
            // A plugin is an argument, not a callback.
            'ketch("registerPlugin", "p", bad("plugin"));' +
            // Their trigger counts to its first function.
            'ketch("trigger", "t", ok("trigger"));' +
            'ketch("trigger", "t", {}, "f", ok("trigger3"));' +
            // Both callbacks: theirs counts to the first function, so the
            // resolve is the resolve, and at most three arguments come first.
            'ketch("trigger", "t", ok("trigger2cb"), bad("trigger2cb"));' +
            'ketch("trigger", "t", {}, "f", ok("trigger3cb"), bad("trigger3cb"));' +
            // The deprecated spellings register, as on does.
            'ketch("onHideExperience", bad("hide"));' +
            'ketch("onGeoIP", bad("geo"));' +
            'ketch("onWillShowExperience", bad("show"));' +
            // Their emit takes a name and then any number of values, so a
            // function straight after the name is its resolve.
            'ketch("on", "ping", function(v) { __got.push(typeof v); });' +
            'ketch("emit", "ping", ok("emit"));');
        await settle(10);
        assert.deepEqual(plain(w.__got).sort(), [
            'acceptAllConsent', 'emit', 'registerExperienceServer',
            'registerIdentityProvider', 'registerStorageProvider',
            'setConsent', 'setEnvironment', 'setGeoIP', 'setIdentities',
            'setJurisdiction', 'setProfile', 'setRegionInfo',
            'setSubscriptions', 'showConsentGate', 'showExperience',
            'showProgressiveExperience', 'trigger', 'trigger2cb', 'trigger3',
            'trigger3cb', 'undefined',
        ]);
        // And they are listeners, kept like any other.
        w.eval('ketch("emit", "geoip", {});');
        await settle(10);
        assert.ok(plain(w.__got).includes('xgeo'));
    });

    it('answers their consent shape, with nothing in it', async ( ) => {
        const w = boot().window;
        const consent = await w.semaphore.ketch.getConsent();
        // Their own retrieveConsent() answers exactly this when nothing is
        // recorded.
        assert.deepEqual(plain(consent), {
            purposes: {},
            vendors: [],
            googleVendors: [],
            vendorConsents: { tcf: {}, google: {} },
        });
        assert.equal(await w.semaphore.ketch.getIsDisplayed(), false);
    });

    it('writes no record where it knows no purpose codes', ( ) => {
        let out;
        const w = boot({ before: w_ => { out = lines(w_); } }).window;
        // The codes live in the config.json their SDK fetches, and their own
        // setPublicConsent returns without writing when the map is empty.
        assert.equal(w.localStorage.getItem('_ketch_consent_v1_'), null);
        assert.equal(cookies(w).has('_ketch_consent_v1_'), false);
        assert.ok(out[0].includes(' purposes=none known'), out[0]);
        assert.ok(out[0].includes(' record=nocodes'), out[0]);
    });

    it('revokes every code a returning visitor already carries', ( ) => {
        let out;
        const w = boot({
            before: w_ => {
                out = lines(w_);
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
        assert.deepEqual(plain(stored), {
            analytics: { status: 'denied', canonicalPurposes: [ 'analytics' ] },
            behavioral_advertising: {
                status: 'denied',
                canonicalPurposes: [ 'behavioral_advertising' ],
            },
            essential_services: { status: 'denied' },
        });
        // Their canonical purposes come from the config, so a record carrying
        // them is the only place to learn them - they are kept, not dropped.
        assert.ok(out[0].includes(' purposes=3 denied'), out[0]);
        assert.ok(out[0].includes(' record=revoked'), out[0]);
    });

    it('writes that record where they write it, both places', ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        const fromCookie = decode(
            decodeURIComponent(cookies(w).get('_ketch_consent_v1_'))
        );
        assert.equal(fromCookie.analytics.status, 'denied');
        assert.equal(
            w.localStorage.getItem('_ketch_consent_v1_'),
            cookies(w).get('_ketch_consent_v1_')
        );
    });

    it('reads their record out of the cookie when that is all there is', ( ) => {
        const w = boot({
            before: w_ => {
                w_.document.cookie = '_ketch_consent_v1_=' + encode(GRANTED);
            },
        }).window;
        const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
        assert.equal(stored.behavioral_advertising.status, 'denied');
    });

    it('reports those codes as refused through their API', async ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        const consent = await w.semaphore.ketch.getConsent();
        assert.deepEqual(plain(consent.purposes), {
            analytics: false,
            behavioral_advertising: false,
            essential_services: false,
        });
    });

    it('denies their Google consent mode and pushes their two events', ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        const calls = Array.from(w.dataLayer);
        assert.deepEqual(plain(Array.from(calls[0])).slice(0, 2),
            [ 'consent', 'default' ]);
        assert.deepEqual(plain(Array.from(calls[0]))[2],
            plain(Array.from(calls[1]))[2]);
        assert.deepEqual(plain(Array.from(calls[1])), [
            'consent', 'update', {
                ad_storage: 'denied',
                ad_personalization: 'denied',
                ad_user_data: 'denied',
                analytics_storage: 'denied',
                personalization_storage: 'denied',
                functionality_storage: 'denied',
                security_storage: 'granted',
            },
        ]);
        assert.deepEqual(plain(Array.from(calls[2])),
            [ 'set', 'ads_data_redaction', true ]);
        // Their googletag plugin pushes both of these, with a key per purpose.
        assert.deepEqual(plain(calls[3]), {
            event: 'ketchPermitChanged',
            analytics: false,
            behavioral_advertising: false,
            essential_services: false,
        });
        assert.equal(plain(calls[4]).event, 'switchbitPermitChanged');
    });

    // Their gtag plugin: window.gtag || (window.gtag = function() {
    // window.dataLayer.push(arguments) }), then a consent default.
    it('defines a gtag where the page has none, as theirs does', ( ) => {
        const w = boot().window;
        assert.equal(typeof w.gtag, 'function');
        assert.equal(Object.prototype.toString.call(w.dataLayer[0]),
            '[object Arguments]');
        assert.deepEqual(Array.from(w.dataLayer[0]).slice(0, 2),
            [ 'consent', 'default' ]);
    });

    it('keeps a gtag the page already has', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.dataLayer = [];' +
                    'window.__gtagCalls = [];' +
                    'window.gtag = function() {' +
                    ' window.__gtagCalls.push(Array.from(arguments)); };');
            },
        }).window;
        // Theirs calls window.gtag, so a page that defined one sees the calls.
        assert.equal(w.__gtagCalls.length, 3);
        assert.equal(w.__gtagCalls[0][1], 'default');
        assert.equal(w.__gtagCalls[1][1], 'update');
        assert.equal(w.__gtagCalls[2][1], 'ads_data_redaction');
    });

    it('answers a consent listener registered after the fact', ( ) => {
        const w = boot().window;
        w.eval('window.__late = [];' +
            'window.ketch("on", "consent", function(c) {' +
            ' window.__late.push(c.vendors.length); });');
        // The event has been and gone by then, so it is answered at once.
        assert.deepEqual(plain(w.__late), [ 0 ]);
    });

    it('hands out a fresh answer every time it is asked', async ( ) => {
        // A page mutating what it was given would otherwise be mutating the
        // answer every later caller gets - and the mutation it would most
        // likely make is granting itself something. Theirs builds a fresh
        // object per call.
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        const first = await w.semaphore.ketch.getConsent();
        first.purposes.analytics = true;
        first.vendors.push('a-vendor');
        const second = await w.semaphore.ketch.getConsent();
        assert.notEqual(first, second);
        assert.equal(second.purposes.analytics, false);
        assert.deepEqual(plain(second.vendors), []);
        // The same for the configuration they answer with.
        const config = await w.semaphore.ketch.getConfig();
        config.purposes.push({ code: 'injected' });
        assert.deepEqual(plain((await w.semaphore.ketch.getConfig()).purposes), []);
        // And for the listener payload.
        w.eval('window.__seen = [];' +
            'window.ketch("on", "consent", function(c) {' +
            ' c.purposes.analytics = true; window.__seen.push(c); });' +
            'window.ketch("on", "consent", function(c) {' +
            ' window.__seen.push(c.purposes.analytics); });');
        assert.equal(plain(w.__seen)[1], false);
    });

    it('answers the command names their router actually routes', ( ) => {
        const w = boot().window;
        const router = w.semaphore.ketch;
        // Read off their router rather than guessed: these are its own names.
        for ( const name of [
            'getConfig', 'getFullConfig', 'getConsent', 'getConsentNoCache',
            'getSubscriptions', 'getProfilePreferences',
            'setProfilePreferences', 'getEnvironment', 'getGeoIP',
            'getIdentities', 'getJurisdiction', 'getJurisdictionForRegion',
            'getRegionInfo', 'getIsDisplayed', 'setIdentities',
            'setUserAttributes', 'showConsent', 'showPreferences',
            // Routed as well, and what realtruck calls to open their banner.
            'showExperience', 'reinit',
            'handleKeyboardEvent', 'returnKeyboardControl', 'registerPlugin',
            'on', 'off', 'onConsent',
            // Their router routes the emitter's own names as well.
            'once', 'addListener', 'removeListener', 'removeAllListeners',
            'emit',
            // And the rest of their v2.12 router, routed since 1.4.5.
            'setEnvironment', 'setGeoIP', 'setJurisdiction', 'setRegionInfo',
            'showConsentGate', 'showProgressiveExperience', 'trigger',
            'setSubscriptions', 'setProfile', 'registerIdentityProvider',
            'registerStorageProvider', 'registerExperienceServer',
            'onGeoIP', 'onHideExperience', 'onWillShowExperience',
        ] ) {
            assert.equal(typeof router[name], 'function', name);
        }
        // And the two their SDK object spells out, since semaphore.ketch is
        // that object in their world.
        assert.equal(typeof router.showConsentExperience, 'function');
        assert.equal(typeof router.showPreferenceExperience, 'function');
        // Not theirs, so not invented here. (setEnvironment stood here once,
        // read off an older SDK; their v2.12 router routes it.)
        assert.equal(router.acceptAll, undefined);
    });

    it('grants nothing when the page asks it to show or save', async ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        await w.semaphore.ketch.showConsent();
        await w.semaphore.ketch.showPreferences();
        await w.semaphore.ketch.showConsentExperience();
        await w.semaphore.ketch.setConsent({ purposes: { analytics: true } });
        const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
        assert.equal(stored.analytics.status, 'denied');
        const consent = await w.semaphore.ketch.getConsent();
        assert.equal(consent.purposes.analytics, false);
    });

    it('does nothing the second time it is injected', ( ) => {
        const w = boot().window;
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.dataLayer.length, pushes);
    });

    it('says on the console what it did', ( ) => {
        let out;
        boot({ before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.equal(
            out[0],
            '[consent-rr] ketch-reject ' + versions.ketch +
            ' purposes=none known record=nocodes gcm=denied usprivacy=none' +
            ' tcf=waiting gpp=waiting queue=ready drained=0'
        );
    });

    it('refuses the same with GPC on, which changes only their side', ( ) => {
        const w = boot({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true, configurable: true,
                });
                w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            },
        }).window;
        // They read it, and strictly: navigator.globalPrivacyControl true AND
        // a gpcsignal cookie, then only in a jurisdiction their gpc plugin
        // lists. This refuses with or without any of that.
        const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
        assert.equal(stored.analytics.status, 'denied');
    });
});

/******************************************************************************/

describe('ketch-reject-unblock', ( ) => {
    // realtruck.com's own gate, verbatim from their bundle: the video is
    // withheld until consent.purposes.optional reads true, and an update
    // event saying otherwise reloads the page.
    const SITE = 'window.semaphore = window.semaphore || [];' +
        'window.ketch = function() { window.semaphore.push(arguments); };' +
        'window.__hasConsent = null;' +
        'window.__reloads = 0;' +
        'window.ketch("on", "consent", function(e) {' +
        ' window.__hasConsent = (e && e.purposes && e.purposes.optional)' +
        '  || false; });' +
        'window.ketch("on", "userConsentUpdated", function(e) {' +
        ' if ( !(e && e.purposes && e.purposes.optional) ) {' +
        '  window.__reloads += 1; } });';

    const onSite = (code, options = {}) => runDom(
        code, 'https://realtruck.com/america-250/', PAGE,
        w => {
            w.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
            if ( typeof options.before === 'function' ) { options.before(w); }
            w.eval(SITE);
        }
    );

    it('says its own name on the console', ( ) => {
        let out;
        onSite(unblock, { before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1, out.join(' | '));
        assert.ok(out[0].startsWith('[consent-rr] ketch-reject-unblock ' +
            versions.ketch + ' '), out[0]);
    });

    it('releases what the site withheld', ( ) => {
        const w = onSite(unblock).window;
        // Their gate reads a purpose code this cannot know the name of, so
        // the answer is by key rather than by list.
        assert.equal(w.__hasConsent, true);
        const blocked = onSite(reject).window;
        assert.equal(blocked.__hasConsent, false);
    });

    it('answers tracking purposes off and the rest on', async ( ) => {
        const w = onSite(unblock).window;
        const consent = await w.semaphore.ketch.getConsent();
        // Before anything asks, the enumerable codes are the ones the
        // visitor's own record carried - nothing is invented - and the ones
        // their config maps to analytics or advertising read off.
        assert.deepEqual(plain(consent.purposes), {
            analytics: false,
            behavioral_advertising: false,
            essential_services: true,
        });
        // A code this has never heard of still answers, which is the point:
        // the names are the property's own and arrive in a config a replaced
        // loader never fetches. Not tracking by its name, so on.
        assert.equal(consent.purposes.optional, true);
        assert.equal(consent.purposes.something_else_entirely, true);
        // And having been asked, it is there for a site that iterates next.
        assert.deepEqual(plain(Object.keys(consent.purposes)), [
            'analytics', 'behavioral_advertising', 'essential_services',
            'optional', 'something_else_entirely',
        ]);
    });

    it('reads a code it has no record of by its words', async ( ) => {
        const w = runDom(unblock, 'https://realtruck.com/america-250/', PAGE,
            w_ => { w_.eval(SITE); }
        ).window;
        const purposes = (await w.semaphore.ketch.getConsent()).purposes;
        // Codes from forbes, accuweather and chipotle's own configs.
        for ( const code of [ 'targeted_advertising', 'behavioral_advertising',
            'analytics', 'us_nonessential', 'tcf_purpose_1', 'tcf_purpose_10',
            'personalizedAds', 'data_sales', 'email_marketing', 'sms_mktg',
            'data_broking', 'cross_context_sharing', 'ads',
            // OneTrust's group ids, which ticketmaster carries over:
            // performance and targeting. And replay, which nova maps to
            // analytics, and klaviyo's sale of information.
            'C0002', 'C0004', 'targeting_cookies_', 'session_recording',
            'sale_of_info',
            // The usual names for an analytics or profiling category.
            'performance', 'performance_cookies', 'measurement',
            'audience_measurement', 'statistics', 'profiling',
            'retargeting' ] ) {
            assert.equal(purposes[code], false, code);
        }
        // Words that only start like one stay on.
        for ( const code of [ 'functional', 'required', 'essential_services',
            'us_essential', 'optional', 'address', 'admin', 'personalization',
            'video', 'salesforce_chat', 'C0001', 'C0003', 'C00021',
            // Social media is content: embeds, as kenzo and OneTrust name it.
            'social_media_cookies', 'C0005', 'functional_cookies',
            'records_access',
            // Other words that only begin like one.
            'profile_settings', 'performer_bios' ] ) {
            assert.equal(purposes[code], true, code);
        }
        // Off is still a key that is there.
        assert.equal(w.eval('(function(o) { return "analytics" in o; })')(purposes), true);
        // And asking whether it is there first does not turn it on.
        assert.equal(w.eval('(function(o) { return "ad_targeting" in o; })')(purposes), true);
        assert.equal(purposes.ad_targeting, false);
    });

    it('takes the mapping in their config over the name of a code', async ( ) => {
        const w = onSite(unblock, { before: w_ => {
            w_.localStorage.setItem('_ketch_consent_v1_', encode({
                // Named innocently, mapped to tracking: off.
                functional: { status: 'granted',
                    canonicalPurposes: [ 'prod_enhancement', 'analytics' ] },
                // Named like tracking, mapped to nothing of it: on.
                marketing_hub: { status: 'granted',
                    canonicalPurposes: [ 'essential_services' ] },
                // Mapped to nothing at all: read by name, as realtruck's
                // optional and accuweather's TCF purposes are.
                optional: { status: 'granted', canonicalPurposes: [] },
                tcf_purpose_1: { status: 'granted', canonicalPurposes: [] },
            }));
        } }).window;
        const purposes = (await w.semaphore.ketch.getConsent()).purposes;
        assert.equal(purposes.functional, false);
        assert.equal(purposes.marketing_hub, true);
        assert.equal(purposes.optional, true);
        assert.equal(purposes.tcf_purpose_1, false);
    });

    it('resolves their accept-all and reject-all without a reload', ( ) => {
        const w = onSite(unblock).window;
        const done = [];
        // Their two take two arguments - whether to reload, and a flag -
        // so a resolve callback comes after both.
        w.ketch('rejectAllConsent', false, false, ( ) => { done.push('reject'); });
        w.ketch('acceptAllConsent', false, false, ( ) => { done.push('accept'); });
        // A lone function is their first argument, not a callback: theirs
        // takes it for the reload flag and reloads, and never calls it.
        w.ketch('rejectAllConsent', ( ) => { done.push('lone'); });
        return settle(10).then(( ) => {
            assert.deepEqual(done, [ 'reject', 'accept' ]);
            // Recorded nothing: still refused.
            const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
            assert.equal(stored.analytics.status, 'denied');
        });
    });

    it('remembers a code it was asked for, so iterating sees it', async ( ) => {
        // A gate that reads by key works either way, but one that spreads or
        // stringifies the map would otherwise see nothing consented on a
        // first visit, when no record has told this any code names.
        const w = runDom(unblock, 'https://realtruck.com/america-250/', PAGE,
            w_ => { w_.eval(SITE); }
        ).window;
        const purposes = (await w.semaphore.ketch.getConsent()).purposes;
        assert.deepEqual(plain(Object.keys(purposes)), []);
        assert.equal(purposes.optional, true);
        assert.equal(purposes.something_else, true);
        // Asked for, so now there to be found.
        assert.deepEqual(plain(Object.keys(purposes)),
            [ 'optional', 'something_else' ]);
        assert.deepEqual(plain({ ...purposes }),
            { optional: true, something_else: true });
    });

    it('does not claim to have what is not a purpose', async ( ) => {
        const w = runDom(unblock, 'https://realtruck.com/america-250/', PAGE,
            w_ => { w_.eval(SITE); }
        ).window;
        const purposes = (await w.semaphore.ketch.getConsent()).purposes;
        // A caller testing for Symbol.iterator and being told yes would take
        // an iterate path that then throws.
        assert.equal(
            w.eval('(function(o) { return Symbol.iterator in o; })')(purposes),
            false
        );
        assert.equal(w.eval('(function(o) { return "optional" in o; })')(purposes), true);
        // And a prototype read gets a prototype, not a consent value.
        assert.equal(typeof purposes.__proto__, 'object');
    });

    it('answers no consent value to the keys frameworks probe with', async ( ) => {
        const w = runDom(unblock, 'https://realtruck.com/america-250/', PAGE,
            w_ => { w_.eval(SITE); }
        ).window;
        const purposes = (await w.semaphore.ketch.getConsent()).purposes;
        // Answered true, Vue would take the answer for a ref, or for
        // something already reactive, and Immutable for its own collection.
        for ( const key of [ '__v_isRef', '__v_isReactive', '__v_skip',
            '__ob__', '_isVue', '$$typeof', '@@__IMMUTABLE_ITERABLE__@@' ] ) {
            assert.equal(purposes[key], undefined, key);
            assert.equal(w.eval('(function(o, k) { return k in o; })')(purposes, key),
                false, key);
        }
        // Nor does asking leave one behind for a site that iterates.
        assert.deepEqual(plain(Object.keys(purposes)), []);
        // A code still answers, digits first included.
        assert.equal(purposes.optional, true);
        assert.equal(purposes['1st_party'], true);
    });

    it('leaves the object methods alone, so an await does not hang',
        async ( ) => {
            const w = onSite(unblock).window;
            const consent = await w.semaphore.ketch.getConsent();
            // A truthy "then" would make an awaited answer hang, and a truthy
            // "toJSON" would break stringifying it, so those read through to
            // the object underneath rather than answering true.
            assert.equal(typeof consent.purposes.then, 'undefined');
            assert.equal(typeof consent.purposes.toJSON, 'undefined');
            assert.equal(typeof consent.purposes.hasOwnProperty, 'function');
            // And awaiting it really does resolve rather than hang.
            const awaited = await Promise.resolve(consent.purposes);
            assert.equal(awaited.optional, true);
        }
    );

    it('stores and sends the same refusal as reject does', ( ) => {
        const w = onSite(unblock).window;
        const stored = decode(w.localStorage.getItem('_ketch_consent_v1_'));
        // Stored: denied, code for code.
        assert.equal(stored.analytics.status, 'denied');
        assert.equal(stored.behavioral_advertising.status, 'denied');
        // Sent: denied, and their permit events say so too.
        const gcm = Array.from(w.dataLayer[0])[2];
        assert.equal(gcm.analytics_storage, 'denied');
        assert.equal(gcm.ad_storage, 'denied');
        const permit = w.dataLayer.find(entry => entry.event === 'ketchPermitChanged');
        assert.equal(permit.analytics, false);
    });

    it('never fires the update event that reloads their page', ( ) => {
        const w = onSite(unblock).window;
        // Their listener reloads when an update says the purpose is off. This
        // emits consent once and never userConsentUpdated, so that path is
        // not taken - in either mode.
        assert.equal(w.__reloads, 0);
        assert.equal(onSite(reject).window.__reloads, 0);
    });

    it('says which way round it is', ( ) => {
        let out;
        onSite(unblock, { before: w_ => { out = lines(w_); } });
        assert.ok(out[0].includes(' surface=untracked stored=denied'), out[0]);
        let other;
        onSite(reject, { before: w_ => { other = lines(w_); } });
        assert.equal(other[0].includes(' surface='), false, other[0]);
    });
});

/******************************************************************************/

describe('filters, ketch', ( ) => {
    it('replaces the loader and noops the sdk it would fetch', ( ) => {
        const active = filtersText.split('\n')
            .filter(line => line !== '' && line.startsWith('!') === false)
            .filter(line => line.includes('ketch'));
        assert.deepEqual(active, [
            '||ketchcdn.com/web/*/config/*/boot.js' +
                '$script,redirect=ketch-reject.js',
            '||cdn.ketchjs.com/ketchtag/*/ketch-sdk.js$script,redirect=noopjs',
            // realtruck withholds video behind consent.purposes.optional, and
            // the higher priority is what makes this win over the rule above.
            '||ketchcdn.com/web/*/config/*/boot.js' +
                '$script,redirect=ketch-reject-unblock.js:10,domain=realtruck.com',
        ]);
    });

    it('matches the urls their properties serve', ( ) => {
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('||') && line.includes('ketch'));
        const loader = rules.filter(line => line.includes('ketch-reject'));
        for ( const url of [
            'https://global.ketchcdn.com/web/v3/config/realtruck/realtruck_com/boot.js',
            'https://global.ketchcdn.com/web/v3/config/other/other_com/boot.js',
            // forbes.com, beside their TCF stub, which is left to load.
            'https://global.ketchcdn.com/web/v3/config/forbes/website_smart_tag/boot.js',
            'https://global.ketchcdn.com/web/v3/config/blackberry/blackberry_com/boot.js',
            'https://global.ketchcdn.com/web/v3/config/live_nation/ticketmaster_es/boot.js',
            // Their v2 path, and their EU host, with the same loader behind.
            'https://global.ketchcdn.com/web/v2/config/renaissance_learning/flocabulary/boot.js',
            'https://eu.ketchcdn.com/web/v3/config/skyscanner_eu/web_production/boot.js',
            'https://eu.ketchcdn.com/web/v3/config/kenzo/website_smart_tag/boot.js',
            'https://global.ketchcdn.com/web/v2/config/nova/website_smart_tag/boot.js',
            'https://global.ketchcdn.com/web/v3/config/klaviyo/klaviyo_com/boot.js',
            'https://global.ketchcdn.com/web/v3/config/network_streaming/comedycentral_co_uk/boot.js',
            'https://global.ketchcdn.com/web/v3/config/dish/dishanywhere_com/boot.js',
            // A retry their loader snippet adds on a failed first load.
            'https://global.ketchcdn.com/web/v3/config/flexport/flexport_com/boot.js?retry=2',
        ] ) {
            assert.ok(loader.some(r => matches(r, url)), 'no rule matches ' + url);
        }
        // Their TCF and GPP stubs are what the IAB layers take over, so
        // nothing keeps them out: blocked, a framed vendor would have nothing
        // to answer it.
        for ( const rule of rules ) {
            for ( const api of [ 'tcf', 'gpp' ] ) {
                assert.equal(matches(rule,
                    'https://cdn.ketchjs.com/plugins/v1/' + api + '/stub.js'), false, rule);
            }
        }
        const noops = rules.filter(line => line.includes('noopjs'));
        assert.ok(noops.some(r => matches(r,
            'https://cdn.ketchjs.com/ketchtag/stable/v2.12/ketch-sdk.js')));
        // The config and the geo lookup are fetched by the SDK this keeps out,
        // and a rule for them would break a property whose SDK still runs.
        for ( const url of [
            'https://global.ketchcdn.com/web/v3/config/realtruck/realtruck_com/production/default/en/config.json?hash=3763001968271299280',
            'https://global.ketchcdn.com/web/v3/ip',
            'https://eu.ketchcdn.com/web/v3/config/skyscanner_eu/web_production/production/gdpr/en/config.json',
            'https://eu.ketchcdn.com/web/v3/ip',
        ] ) {
            for ( const rule of rules ) {
                assert.equal(matches(rule, url), false, rule + ' matches ' + url);
            }
        }
    });
});

/******************************************************************************/

// Their TCF stub, plugins/v1/tcf/stub.js, as it behaves: it stands down where
// a locator frame is already in this window; otherwise it answers ping and
// addEventListener out of the two caches their SDK keeps, queues the rest,
// and relays framed calls to whatever window.__tcfapi is when they arrive.
const KETCH_STUB = '(function() {' +
    ' if ( window.frames.__tcfapiLocator ) { return; }' +
    ' var queue = [];' +
    ' window.__tcfapi = function() {' +
    '  var a = [].slice.call(arguments);' +
    '  if ( a.length === 0 ) { return queue; }' +
    '  var cached = a[0] === "ping" ? "_ketch_tcf_ping_v1_"' +
    '   : a[0] === "addEventListener" ? "_ketch_tcf_tcdata_v1_" : null;' +
    '  var hit = cached && localStorage.getItem(cached);' +
    '  if ( hit ) { a[2](JSON.parse(atob(hit)), true); return; }' +
    '  queue.push(a);' +
    ' };' +
    ' window.addEventListener("message", function(e) {' +
    '  var d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;' +
    '  var c = d && d.__tcfapiCall; if ( !c ) { return; }' +
    '  window.__tcfapi(c.command, c.version, function(v, ok) {' +
    '   e.source.postMessage({ __tcfapiReturn: { returnValue: v, success: ok,' +
    '    callId: c.callId } }, "*");' +
    '  }, c.parameter);' +
    ' }, false);' +
    '})();';

// Their GPP stub, plugins/v1/gpp/stub.js, as it behaves: it stands down
// beside a __gpp already there; otherwise it answers ping and
// addEventListener out of the cache their SDK keeps, keeping its queue and
// its listeners on the function, read through the global at call time, and
// relays framed calls to whatever window.__gpp is when they arrive.
const KETCH_GPP_STUB = '(function() {' +
    ' if ( typeof window.__gpp === "function" ) { return; }' +
    ' window.__gpp = function(c, cb, p) {' +
    '  __gpp.queue = __gpp.queue || []; __gpp.events = __gpp.events || [];' +
    '  if ( arguments.length === 0 ) { return __gpp.queue; }' +
    '  var hit = localStorage.getItem("_ketch_gpp_v1_");' +
    '  var cached = hit ? JSON.parse(atob(hit)) : { cmpStatus: "stub", gppString: "" };' +
    '  if ( c === "ping" ) { cb(cached, true); return; }' +
    '  if ( c === "addEventListener" ) {' +
    '   __gpp.events.push({ id: __gpp.events.length + 1, callback: cb, parameter: p });' +
    '   cb({ eventName: "listenerRegistered", data: true, pingData: cached }, true);' +
    '   return;' +
    '  }' +
    '  __gpp.queue.push([].slice.call(arguments));' +
    ' };' +
    ' window.addEventListener("message", function(e) {' +
    '  var d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;' +
    '  var c = d && d.__gppCall; if ( !c ) { return; }' +
    '  window.__gpp(c.command, function(v, ok) {' +
    '   e.source.postMessage({ __gppReturn: { returnValue: v, success: ok,' +
    '    callId: c.callId } }, "*");' +
    '  }, c.parameter, c.version);' +
    ' }, false);' +
    '})();';

// A "did not opt out" their SDK cached on an earlier page.
const NOT_OPTED_OUT = { gppVersion: '1.1', cmpStatus: 'loaded', cmpId: 340,
    gppString: 'DBABLA~BVVqqqqqAqA.QA', sectionList: [ 7 ],
    applicableSections: [ 7 ], parsedSections: { usnat: { SaleOptOut: 2 } } };

// An acceptance their SDK cached on an earlier page.
const ACCEPTED_TC = { cmpId: 340, tcString: 'accepted', eventStatus: 'tcloaded',
    purpose: { consents: { 1: true } } };

// A page in the order given. A string is an inline script; STUB_TAG is their
// stub loaded from their CDN, as a page does, so its load event is the real
// one - the redirect comes after their stub's tag, the scriptlet before it.
const STUB_TAG = { src: 'https://cdn.ketchjs.com/plugins/v1/tcf/stub.js' };
const GPP_TAG = { src: 'https://cdn.ketchjs.com/plugins/v1/gpp/stub.js' };
const page = async (parts, before) => {
    const html = '<!doctype html><html lang="en"><head>' + parts.map(part =>
        typeof part === 'string'
            ? '<script>' + part.replace(/<\/script/g, '<\\/script') + '</script>'
            : '<script src="' + part.src + '"></script>').join('') +
        '</head><body><iframe></iframe></body></html>';
    const dom = new JSDOM(html, {
        url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        resources: { interceptors: [ requestInterceptor(request => new Response(
            request.url === STUB_TAG.src ? KETCH_STUB
                : request.url === GPP_TAG.src ? KETCH_GPP_STUB : '',
            { headers: { 'content-type': 'application/javascript' } })) ] },
        beforeParse: before,
    });
    const w = dom.window;
    if ( w.document.readyState !== 'complete' ) {
        await new Promise(resolve => { w.addEventListener('load', resolve); });
    }
    return w;
};

const frameCall = async (w, command) => {
    const child = w.frames[0];
    const replies = [];
    child.addEventListener('message', ev => {
        const answer = ev.data && ev.data.__tcfapiReturn;
        if ( answer !== undefined ) { replies.push(answer); }
    });
    w.dispatchEvent(new w.MessageEvent('message', {
        data: { __tcfapiCall: { command, version: 2, callId: 7 } },
        origin: 'https://www.realtruck.com', source: child,
    }));
    await settle(30);
    return replies;
};

const cached = (w, key) => {
    const value = w.localStorage.getItem(key);
    return value === null ? null : JSON.parse(Buffer.from(value, 'base64').toString());
};

describe('ketch-reject, their TCF stub', ( ) => {
    it('puts up nothing where the property has no TCF', async ( ) => {
        const w = await page([ BOOT, reject ]);
        // Not even an empty property: vendors test "__tcfapi" in window.
        assert.equal('__tcfapi' in w, false);
        assert.equal(w.frames.__tcfapiLocator, undefined);
        assert.equal(w.localStorage.getItem('_ketch_tcf_tcdata_v1_'), null);
        w.close();
    });

    it('answers what their stub queued, and rewrites both caches', async ( ) => {
        const w = await page([ STUB_TAG, 'var got = []; __tcfapi("getTCData", 2,' +
            ' function(d, ok) { got.push(d); });', BOOT, reject ], w_ => {
            w_.localStorage.setItem('_ketch_tcf_tcdata_v1_', encode(ACCEPTED_TC));
            w_.localStorage.setItem('_ketch_tcf_ping_v1_', encode({ cmpId: 340, cmpStatus: 'loaded' }));
        });
        assert.equal(w.got.length, 1);
        assert.equal(w.got[0].cmpId, 340);
        assert.equal(assertDisclosure(w.got[0]), 0);
        assert.equal(Object.values(w.got[0].purpose.consents).includes(true), false);
        const tc = cached(w, '_ketch_tcf_tcdata_v1_');
        assert.notEqual(tc.tcString, 'accepted');
        assert.equal(tc.tcString, w.got[0].tcString);
        assert.equal(Object.values(tc.purpose.consents).includes(true), false);
        assert.equal(cached(w, '_ketch_tcf_ping_v1_').cmpId, 340);
        assert.equal(cached(w, '_ketch_tcf_ping_v1_').gdprApplies, true);
        w.close();
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (await page([ BOOT, reject, STUB_TAG ])).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('takes over a stub that arrives after it, and answers once', async ( ) => {
        const w = await page([ BOOT, reject, STUB_TAG,
            // A vendor straight after their tag, before anything else runs.
            'var heard; __tcfapi("addEventListener", 2,' +
            ' function(d) { heard = d; });' ], w_ => {
            w_.localStorage.setItem('_ketch_tcf_tcdata_v1_', encode(ACCEPTED_TC));
        });
        const heard = w.heard;
        assert.notEqual(heard.tcString, 'accepted');
        assert.equal(Object.values(heard.purpose.consents).includes(true), false);
        assert.equal(cached(w, '_ketch_tcf_tcdata_v1_').tcString, heard.tcString);
        const replies = await frameCall(w, 'ping');
        assert.equal(replies.length, 1);
        assert.equal(replies[0].returnValue.cmpId, 340);
        w.close();
    });

    it('answers a framed vendor once beside a stub that came first', async ( ) => {
        const w = await page([ STUB_TAG, BOOT, reject ]);
        const replies = await frameCall(w, 'ping');
        assert.equal(replies.length, 1);
        assert.equal(replies[0].returnValue.cmpId, 340);
        // A snapshot of the list their SDK fetches.
        assert.equal(replies[0].returnValue.gvlVersion, 191);
        w.close();
    });
});

const gppFrameCall = async w => {
    const child = w.frames[0];
    const replies = [];
    child.addEventListener('message', ev => {
        const answer = ev.data && ev.data.__gppReturn;
        if ( answer !== undefined ) { replies.push(answer); }
    });
    w.dispatchEvent(new w.MessageEvent('message', {
        data: { __gppCall: { command: 'ping', version: '1.1', callId: 7 } },
        origin: 'https://www.realtruck.com', source: child,
    }));
    await settle(30);
    return replies;
};

const LISTEN = 'var told = []; __gpp("addEventListener", function(d) {' +
    ' told.push(d.pingData.gppString); });';

describe('ketch-reject, their GPP stub', ( ) => {
    it('puts up nothing where the property has no GPP', async ( ) => {
        const w = await page([ BOOT, reject ]);
        assert.equal('__gpp' in w, false);
        assert.equal(w.document.querySelector('iframe[name="__gppLocator"]'), null);
        w.close();
    });

    it('takes a listener off the public list when it is removed', async ( ) => {
        const w = await page([ GPP_TAG, BOOT, reject ]);
        // Three in, two out: the public list keeps the one still there,
        // where it used to keep all three for ever.
        const before = w.__gpp('events').length;
        const ids = [];
        for ( let i = 0; i < 3; i++ ) {
            w.__gpp('addEventListener', d => { ids.push(d.listenerId); });
        }
        w.__gpp('removeEventListener', ( ) => {}, ids[0]);
        w.__gpp('removeEventListener', ( ) => {}, ids[2]);
        const left = [ ...w.__gpp('events') ].slice(before);
        assert.deepEqual(left.map(entry => entry.id), [ ids[1] ]);
        w.close();
    });

    it('answers a usnat refusal, as the IAB library reads it', async ( ) => {
        const w = await page([ GPP_TAG, BOOT, reject ]);
        let ping;
        w.__gpp('ping', d => { ping = d; });
        assert.equal(ping.cmpId, 340);
        assert.deepEqual(plain(ping.applicableSections), [ 7 ]);
        const model = new GppModel(ping.gppString);
        assert.equal(model.getFieldValue('usnat', 'SaleOptOut'), 1);
        assert.equal(model.getFieldValue('usnat', 'SharingOptOut'), 1);
        assert.equal(model.getFieldValue('usnat', 'TargetedAdvertisingOptOut'), 1);
        w.close();
    });

    it('tells what their stub registered the refusal, and rewrites the cache', async ( ) => {
        const w = await page([ GPP_TAG, LISTEN,
            'var later = []; __gpp("getGPPData", function(v, ok) { later.push(ok); });',
            BOOT, reject ], w_ => {
            w_.localStorage.setItem('_ketch_gpp_v1_', encode(NOT_OPTED_OUT));
        });
        // The cached answer first, from their stub; then this one's.
        assert.equal(w.told.length, 2);
        assert.equal(w.told[0], NOT_OPTED_OUT.gppString);
        assert.equal(new GppModel(w.told[1]).getFieldValue('usnat', 'SaleOptOut'), 1);
        // What it queued is answered, not left waiting.
        assert.deepEqual(plain(w.later), [ false ]);
        const cache = JSON.parse(Buffer.from(
            w.localStorage.getItem('_ketch_gpp_v1_'), 'base64').toString());
        assert.equal(cache.gppString, w.told[1]);
        assert.equal(cache.cmpId, 340);
        w.close();
    });

    it('takes over a stub that arrives after it, and answers once', async ( ) => {
        const w = await page([ BOOT, reject, GPP_TAG, LISTEN ], w_ => {
            w_.localStorage.setItem('_ketch_gpp_v1_', encode(NOT_OPTED_OUT));
        });
        assert.equal(w.told.length, 1);
        assert.notEqual(w.told[0], NOT_OPTED_OUT.gppString);
        const replies = await gppFrameCall(w);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].returnValue.gppString, w.told[0]);
        w.close();
    });

    it('takes over both stubs with one watch', async ( ) => {
        const w = await page([ BOOT, reject, STUB_TAG, GPP_TAG ]);
        let tc;
        let gpp;
        w.__tcfapi('ping', 2, d => { tc = d; });
        w.__gpp('ping', d => { gpp = d; });
        assert.equal(tc.cmpId, 340);
        assert.equal(gpp.cmpId, 340);
        w.close();
    });
});

describe('ketch-reject, their usprivacy cookies', ( ) => {
    it('turns a notice-given string into the sale opt-out, keeping LSPA', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = 'usprivacy=1YNY; path=/';
            w_.document.cookie = 'us_privacy=1YNN; path=/';
        } }).window;
        assert.equal(cookies(w).get('usprivacy'), '1YYY');
        assert.equal(cookies(w).get('us_privacy'), '1YYN');
    });

    it('rewrites only the one that says a notice was given', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = 'usprivacy=1YNN; path=/';
            w_.document.cookie = 'us_privacy=1NNN; path=/';
        } }).window;
        assert.equal(cookies(w).get('usprivacy'), '1YYN');
        assert.equal(cookies(w).get('us_privacy'), '1NNN');
    });

    it('leaves one saying it does not apply, and mints none', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = 'usprivacy=1---; path=/';
        } }).window;
        assert.equal(cookies(w).get('usprivacy'), '1---');
        assert.equal(cookies(w).has('us_privacy'), false);
    });
});

describe('ketch-reject, fixes from the v2.12 review', ( ) => {
    it('keeps the record their 400 days', ( ) => {
        const dom = boot({ before: w_ => {
            w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
        } });
        const [ cookie ] = cookiesInJar(dom, URL, '_ketch_consent_v1_');
        const days = (cookie.expiryTime() - Date.now()) / 86400000;
        assert.ok(days > 399 && days <= 400, String(days));
    });

    it('still refuses over a stored cookie with a stray %', ( ) => {
        const w = boot({ before: w_ => {
            w_.document.cookie = '_ketch_consent_v1_=eyJ%; path=/';
            w_.localStorage.setItem('_ketch_consent_v1_', encode(GRANTED));
        } }).window;
        assert.equal(w.semaphore.loaded, true);
        assert.equal(decode(w.localStorage.getItem('_ketch_consent_v1_'))
            .analytics.status, 'denied');
    });

    it('routes once, addListener and their removal', async ( ) => {
        const w = boot().window;
        const heard = [];
        const once = ( ) => heard.push('once');
        w.ketch('once', 'thing', once);
        w.ketch('addListener', 'thing', ( ) => heard.push('added'));
        w.ketch('emit', 'thing', 1);
        w.ketch('emit', 'thing', 2);
        assert.deepEqual(heard, [ 'once', 'added', 'added' ]);
        w.ketch('once', 'other', once);
        w.ketch('removeListener', 'other', once);
        w.ketch('emit', 'other');
        w.ketch('removeAllListeners', 'thing');
        w.ketch('emit', 'thing');
        assert.deepEqual(heard, [ 'once', 'added', 'added' ]);
        // A once on consent, which has already been announced, hears it now.
        let consent;
        w.ketch('once', 'consent', value => { consent = value; });
        assert.equal(typeof consent, 'object');
    });
});
