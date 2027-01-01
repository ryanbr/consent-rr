/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, versions,
} from './helpers.mjs';

const URL = 'https://www.example.com/shop';

// Their own installation: the tag the loader finds by [data-domain-uuid].
const PAGE = '<html lang="en"><head>' +
    '<script id="securiti" data-tenant-uuid="t-123" data-domain-uuid="d-456"' +
    ' src="https://cdn-prod.securiti.ai/consent/cookie-consent-sdk-loader.js">' +
    '</' + 'script></head><body><p id="content">x</p></body></html>';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('securiti-reject.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

const open = (options = {}) => runDom(
    reject, options.url || URL, options.html || PAGE, w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

const record = w => JSON.parse(
    decodeURIComponent(cookies(w).get('__privaci_cookie_consents'))
);

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const tick = w => new Promise(resolve => { w.setTimeout(resolve, 20); });

// Their callback API, as a page reaches for it.
const API_METHODS = [
    'isConsentGiven', 'getConsent', 'getCategoryConsent', 'getCategories',
    'getDefaultConsentState', 'showPreferenceCenter', 'showBanner',
    'acceptAll', 'rejectAll', 'getBannerVersion', 'getSdkVersion',
    'setLanguage', 'setLocation', 'setUuid',
];

const GCM = {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    functionality_storage: 'denied',
    personalization_storage: 'denied',
    security_storage: 'granted',
};
// The same, as their record keeps it: by place in their list, 1 or 0.
const STORED_GCM = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 1 };

/******************************************************************************/

describe('securiti-reject', ( ) => {
    // Their cookie-consent-sdk takes the data layer over with a plain
    //   o = push, push = function(){ ... o.apply(this, arguments) ... return t }
    // where Proxy is unavailable: enumerable, wrapping the original, appending,
    // and passing the original's return back. Ours has to do the same.
    it('takes the data layer over the way their own SDK does', ( ) => {
        const w = open().window;
        const list = w.SecuritiDataLayer;
        assert.ok(Array.isArray(list), 'no data layer');
        const own = Object.getOwnPropertyDescriptor(list, 'push');
        assert.equal(typeof own.value, 'function', 'push was not replaced');
        assert.equal(own.enumerable, true, 'push is not enumerable as theirs is');
        const before = list.length;
        const out = list.push({ event: 'anything' });
        assert.equal(list.length, before + 1, 'push did not append');
        assert.equal(out, before + 1, 'push did not report the new length');
    });

    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('securiti-'));
        assert.deepEqual(names, [ 'securiti-reject.js' ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.securiti + "'"));
    });

    it('records a refusal without naming categories it cannot know', ( ) => {
        const saved = record(open().window);
        // The categories live in the tenant's configuration, fetched by id, so
        // no page can supply them. Every reader in their SDK asks whether a
        // category's id is set here, and none is.
        assert.deepEqual(saved.consents, {});
        assert.deepEqual(saved.st, {});
        // Keyed as theirs keys it, so their own getConsent reads it back.
        assert.deepEqual(saved.gcm, STORED_GCM);
        assert.ok(Number.isInteger(saved.ts));
        // Their timestamp is in seconds, not milliseconds.
        assert.ok(saved.ts < 1e11 && saved.ts > 1e9);
    });

    it('writes the visitor id beside it, and keeps one already there', ( ) => {
        const fresh = open().window;
        assert.ok(/^[0-9a-f-]{36}$/.test(cookies(fresh).get('__privaci_cookie_consent_uuid')));
        const kept = open({
            before: w => {
                w.document.cookie =
                    '__privaci_cookie_consent_uuid=kept-across-visits; path=/';
                w.document.cookie = '__privaci_cookie_consents=' +
                    encodeURIComponent(JSON.stringify({ consents: {}, ts: 1700000000 })) +
                    '; path=/';
            },
        }).window;
        assert.equal(
            cookies(kept).get('__privaci_cookie_consent_uuid'),
            'kept-across-visits'
        );
        // And their timestamp, so a site does not see a decision made afresh.
        assert.equal(record(kept).ts, 1700000000);
    });

    it('clears the marker that says nobody has answered', ( ) => {
        const w = open({
            before: w_ => {
                w_.document.cookie = '__privaci_cookie_no_action=1; path=/';
            },
        }).window;
        assert.equal(cookies(w).has('__privaci_cookie_no_action'), false);
    });

    it('clears that marker on the registered domain too', ( ) => {
        const dom = open({
            before: w_ => {
                w_.document.cookie =
                    '__privaci_cookie_no_action=1; path=/; domain=example.com';
            },
        });
        assert.equal(cookiesInJar(dom, URL, '__privaci_cookie_no_action').length, 0);
    });

    it('scopes the record to a registered domain that starts with a digit', ( ) => {
        const url = 'https://9example.com/shop';
        const found = cookiesInJar(open({ url }), url, '__privaci_cookie_consents');
        assert.equal(found.length, 1);
        assert.equal(found[0].domain, '9example.com');
        assert.equal(Boolean(found[0].hostOnly), false);
    });

    it('scopes the record to the registered domain', ( ) => {
        const dom = open();
        const found = cookiesInJar(dom, URL, '__privaci_cookie_consents');
        assert.equal(found.length, 1);
        assert.equal(found[0].domain, 'example.com');
        assert.equal(Boolean(found[0].hostOnly), false);
        assert.equal(found[0].path, '/');
    });

    it('answers the API their loader parks for the SDK', ( ) => {
        const w = open().window;
        for ( const name of [
            'initCmp', 'setConsentBannerParams', 'showConsentPreferencesPopup',
            'overrideThemeMatching', 'registerSrtiCookieSDKEvents',
            'loadConfigFile',
        ] ) {
            assert.equal(typeof w[name], 'function', name);
        }
        // Calling them is what a page does; none of it throws and none of it
        // opens anything, because there is nothing to open.
        w.initCmp({});
        w.setConsentBannerParams({ uuid: 'x' });
        w.showConsentPreferencesPopup();
        w.overrideThemeMatching();
        assert.equal(typeof w.SecuritiSDK, 'object');
        assert.equal(typeof w.__ScrtSdkApiOps, 'object');
        assert.equal(w.__ScrtSdkApiOps.ns.banner, null);
        // What their loader sets from the location call this never makes.
        assert.equal(w.__isTcfEnabledForLocation, false);
        assert.equal(w.loadConfigFile('x'), 'x');
    });

    // Their fireOnConsentGiven goes on to onGCMConsentGiven with the
    // consent's gcm, and a page may wire Google's update off that alone.
    // Before 1.0.3 it never came.
    it('fires onGCMConsentGiven after onConsentGiven, as theirs', async ( ) => {
        const w = open({
            before: w_ => {
                w_.seen = [];
                w_.SecuritiDataLayer = [
                    [ 'onGCMConsentGiven', (sdk, value) => {
                        w_.seen.push([ 'queued', value,
                            typeof sdk.getConsent ]);
                    } ],
                    [ 'onConsentGiven', ( ) => { w_.seen.push('consent'); } ],
                ];
            },
        }).window;
        w.SecuritiSDK.registerEvent('onGCMConsentGiven', (sdk, value) => {
            w.seen.push([ 'registered', value, typeof sdk.getConsent ]);
        });
        await tick(w);
        assert.deepEqual(plain(w.seen), [
            'consent',
            [ 'queued', GCM, 'function' ],
            [ 'registered', GCM, 'function' ],
        ]);
    });

    it('answers the events that describe a decision already made', async ( ) => {
        const w = open().window;
        const seen = [];
        let detail;
        let given;
        w.SecuritiSDK.registerEvent('onConsentGiven', (sdk, value) => {
            seen.push('onConsentGiven');
            given = sdk;
            detail = value;
        });
        w.SecuritiSDK.registerEvent('onReady', ( ) => { seen.push('onReady'); });
        w.SecuritiSDK.registerEvent('onLoad', ( ) => { seen.push('onLoad'); });
        // One a refusal never earns.
        w.SecuritiSDK.registerEvent('onCategoryConsented', ( ) => {
            seen.push('onCategoryConsented');
        });
        // And the same registration through the name their loader parks.
        w.registerSrtiCookieSDKEvents('onLoad', ( ) => { seen.push('viaLoader'); });
        assert.deepEqual(seen, [], 'theirs fires once its fetches return');
        await tick(w);
        // In the order theirs raises them, not the order they were asked.
        assert.deepEqual(plain(seen), [
            'onLoad', 'viaLoader', 'onReady', 'onConsentGiven',
        ]);
        assert.deepEqual(plain(detail), { category: {}, gcm: GCM });
        // The getter hands the names back, not the stored numbers.
        assert.deepEqual(plain(given.getConsent().gcm), GCM);
        for ( const name of API_METHODS ) {
            assert.equal(typeof given[name], 'function', name);
        }
        // Once ready, their onReady answers at once.
        let direct = false;
        w.SecuritiSDK.onReady(sdk => { direct = typeof sdk.getConsent; });
        assert.equal(direct, 'function');
    });

    it('drains SecuritiDataLayer, and watches it', async ( ) => {
        // vox.com's own registrations, made before their loader runs.
        const w = open({
            before: w_ => {
                w_.seen = [];
                w_.SecuritiDataLayer = [
                    [ 'beforeLoad', sdk => {
                        sdk.setLanguage('en');
                        sdk.setLocation('EG');
                        w_.seen.push('beforeLoad');
                    } ],
                    [ 'onConsentGiven', sdk => {
                        w_.seen.push([ 'onConsentGiven', sdk.getConsent() ]);
                    } ],
                    [ 'not an event', ( ) => { w_.seen.push('bogus'); } ],
                    'not an entry',
                ];
            },
        }).window;
        await tick(w);
        assert.deepEqual(plain(w.seen), [
            'beforeLoad', [ 'onConsentGiven', { category: {}, gcm: GCM } ],
        ]);
        // Agora's: two entries in one push, after this is up.
        w.SecuritiDataLayer.push(
            [ 'onConsentGiven', ( ) => { w.seen.push('late consent'); } ],
            [ 'onReady', sdk => { w.seen.push('late ready ' + sdk.isConsentGiven()); } ]
        );
        assert.equal(w.seen.length, 2, 'not inside the page\'s own push');
        await tick(w);
        assert.deepEqual(plain(w.seen.slice(2)), [ 'late ready true', 'late consent' ]);
        // And it makes the queue where the page has none.
        assert.ok(Array.isArray(open().window.SecuritiDataLayer));
    });

    it('hands Tealium\'s integration a decision it can read', async ( ) => {
        const w = open().window;
        let cache;
        // Their published integration, as it reads the decision.
        const fetchAndCacheDecision = sdk => {
            const isExplicit = sdk.isConsentGiven();
            const defaults = sdk.getDefaultConsentState();
            const decision = isExplicit ? sdk.getConsent() : defaults;
            cache = { category: decision.category, isExplicit };
        };
        w.SecuritiDataLayer.push([ 'onReady', fetchAndCacheDecision ]);
        await tick(w);
        assert.deepEqual(plain(cache), { category: {}, isExplicit: true });
        assert.equal(w.SecuritiDataLayer.length, 1);
    });

    // Where their loader runs, the page below it has not; theirs answers once
    // its fetches return. Inline in <head>, with a slow script holding the
    // parser, a callback has to find what the page defines after it.
    it('waits for the page below its tag before answering', async ( ) => {
        const html = '<!doctype html><html><head>' +
            '<script>window.SecuritiDataLayer = [ [ "onConsentGiven",' +
            ' function(sdk) { window.saw = [ typeof window.Consent,' +
            '  typeof window.Voxlytics ]; } ] ];</script>' +
            '<script>' + reject + '</script>' +
            '<script src="https://www.example.com/slow.js"></script>' +
            '<script>window.Consent = {};' +
            ' document.addEventListener("DOMContentLoaded", function() {' +
            '  window.Voxlytics = {}; });</script>' +
            '</head><body></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
            resources: {
                interceptors: [ requestInterceptor(( ) => new Promise(done => {
                    setTimeout(( ) => done(new Response('/* slow */', {
                        headers: { 'Content-Type': 'application/javascript' },
                    })), 150);
                })) ],
            },
        });
        const w = dom.window;
        for ( let waited = 0; waited < 5000; waited += 25 ) {
            if ( w.saw !== undefined ) { break; }
            await new Promise(done => { setTimeout(done, 25); });
        }
        assert.deepEqual(plain(w.saw), [ 'object', 'object' ]);
        w.close();
    });

    // The same race, the other way: theirs sets up both arrays after the page
    // below its tag has run, this where the tag was. The classic GTM snippet
    // assigns dataLayer outright, and a page may do the same to
    // SecuritiDataLayer - copying what was there with concat, here.
    const slowPage = body => {
        const html = '<!doctype html><html><head>' +
            '<script>window.SecuritiDataLayer = [ [ "onConsentGiven",' +
            ' function() { window.heard.push("early"); } ] ];' +
            ' window.heard = [];</script>' +
            '<script>' + reject + '</script>' +
            '<script src="https://www.example.com/slow.js"></script>' +
            '<script>' + body + '</script></head><body></body></html>';
        return new JSDOM(html, {
            url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
            resources: {
                interceptors: [ requestInterceptor(( ) => new Promise(done => {
                    setTimeout(( ) => done(new Response('/* slow */', {
                        headers: { 'Content-Type': 'application/javascript' },
                    })), 150);
                })) ],
            },
        }).window;
    };
    const settled = async w => {
        for ( let waited = 0; waited < 5000; waited += 25 ) {
            if ( w.heard.length !== 0 ) { break; }
            await new Promise(done => { setTimeout(done, 25); });
        }
        await new Promise(done => { setTimeout(done, 50); });
    };
    const updates = w => w.dataLayer.filter(entry =>
        entry !== null && typeof entry === 'object' && entry[0] === 'consent' &&
        entry[1] === 'update'
    );

    it('takes back what a page below its tag replaced', async ( ) => {
        const w = slowPage(
            'dataLayer = [ { pageType: "article" } ];' +
            ' SecuritiDataLayer = SecuritiDataLayer.concat([ [ "onReady",' +
            '  function() { window.heard.push("late"); } ] ]);'
        );
        await settled(w);
        // Each once - the copied entry is not answered twice - and in their
        // order, onReady before onConsentGiven, across both arrays.
        assert.deepEqual(plain(w.heard), [ 'late', 'early' ]);
        assert.equal(updates(w).length, 1);
        assert.deepEqual(plain(updates(w)[0][2]), GCM);
        // And a push onto the page's own array is still heard.
        w.SecuritiDataLayer.push([ 'onReady', ( ) => { w.heard.push('after'); } ]);
        await tick(w);
        assert.ok(w.heard.includes('after'));
        w.close();
    });

    it('pushes the update once where the page keeps the layer', async ( ) => {
        const w = slowPage('window.dataLayer = window.dataLayer || [];');
        await settled(w);
        assert.equal(updates(w).length, 1);
        w.close();
    });

    it('leaves a data layer the page made something else alone', async ( ) => {
        const w = slowPage(
            'window.dataLayer = { mine: true, push: function() {} };'
        );
        await settled(w);
        assert.equal(w.dataLayer.mine, true);
        assert.equal(Array.isArray(w.dataLayer), false);
        w.close();
    });

    it('survives a callback that throws', async ( ) => {
        const w = open().window;
        w.console.error = ( ) => {};
        let after = false;
        w.SecuritiDataLayer.push(
            [ 'onReady', ( ) => { throw new Error('page bug'); } ],
            [ 'onReady', ( ) => { after = true; } ]
        );
        await tick(w);
        assert.equal(after, true);
    });

    it('pushes their Google consent mode, denied', ( ) => {
        const w = open().window;
        assert.equal(w.dataLayer.length, 1);
        const entry = w.dataLayer[0];
        // Pushed the way gtag pushes and theirs pushes: the arguments object,
        // not an array of it. Consent mode reads the first kind; an array is
        // their gtm-custom path and is not what a gtag site is listening for.
        assert.equal(Array.isArray(entry), false);
        assert.equal(typeof entry.length, 'number');
        // Their consentTypeIdMap, in their order.
        assert.deepEqual(
            plain(Array.prototype.slice.call(entry)),
            [ 'consent', 'update', GCM ]
        );
    });

    it('answers the getters a page may read instead of the cookie', async ( ) => {
        const w = open().window;
        assert.deepEqual(plain(await w.getterUtils.getConsentCookies()),
            { category: {}, gcm: GCM });
        assert.deepEqual(plain(await w.getterUtils.getCookieConsentStatus()),
            { consents: {} });
        // Theirs comes back with the location call this never makes.
        assert.equal(w.getterUtils.getUserLocationAndLanguage(), null);
    });

    it('says on the console what went in', ( ) => {
        let out;
        const w = open({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(out.length, 1);
        assert.equal(out[0],
            '[consent-rr] securiti-reject ' + versions.securiti +
            ' consents=none tenant=read gcm=denied cookie=written'
        );
        assert.equal(w.SecuritiSDK.consentRR.mode, 'reject');
        assert.equal(w.SecuritiSDK.consentRR.version, versions.securiti);
        // And it says so where their tag is not in the page at all.
        let bare;
        open({
            html: '<html><body><p>x</p></body></html>',
            before: w_ => { bare = lines(w_); },
        });
        assert.ok(bare[0].includes(' tenant=unknown '), bare[0]);
    });

    it('does nothing the second time it is injected', ( ) => {
        const dom = open();
        const w = dom.window;
        const before_ = cookies(w).get('__privaci_cookie_consents');
        const out = lines(w);
        w.eval(reject);
        assert.deepEqual(out, []);
        assert.equal(cookies(w).get('__privaci_cookie_consents'), before_);
    });
});

/******************************************************************************/

describe('filters, securiti', ( ) => {
    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    it('replaces the loader and noops what the loader would fetch', ( ) => {
        const ours = active.split('\n')
            .filter(line => line.includes('securiti-reject'));
        assert.equal(ours.length, 1);
        assert.ok(active.includes(
            '||securiti.ai/consent/cookie-consent-sdk-loader.js' +
            '$script,redirect=securiti-reject.js:5'
        ));
        // The SDK itself, which only the loader asks for.
        assert.ok(active.includes('cookie-consent-sdk-*.js$script,redirect=noopjs'));
    });

    it('matches their loader on every host it is served from', ( ) => {
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const rules = active.split('\n').filter(line => line.startsWith('||'));
        const loader = rules.filter(line => line.includes('securiti-reject'));
        for ( const host of [
            'cdn-prod.securiti.ai', 'cdn-prod.eu.securiti.ai', 'cdn-app5.securiti.ai',
        ] ) {
            const url = 'https://' + host + '/consent/cookie-consent-sdk-loader.js';
            assert.ok(loader.some(rule => matches(rule, url)), url);
        }
        // Their auto-blocking script is left alone, on purpose.
        const blocking = 'https://cdn-app3.securiti.ai/consent/auto_blocking/t/d.js';
        assert.equal(rules.some(rule => matches(rule, blocking)), false);
        // And the location lookup, on the EU backend too.
        assert.ok(rules.some(rule => matches(rule,
            'https://app.eu.securiti.ai/core/v1/utils/geo/location')));
    });
});
