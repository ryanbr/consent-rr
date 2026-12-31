/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    CookieYes's WordPress plugin (cookie-law-info 3.x) and WebToffee Cookie
    Consent 3.x, which run one engine under two sets of names. Measured
    against CookieYes 3.0.0 to 3.6.0 from the wordpress.org repository and
    WebToffee 3.5.6 as a live site serves it; their own script.min.js was
    booted on a page this resource had written for, and read the record back
    as refused, and their gcm.min.js turned these events into a denied
    Google consent update over a site default of granted.

    The configuration in each fixture has the shape their PHP prints with
    wp_localize_script, cut to what is read - including that WordPress
    prints every TOP-LEVEL scalar as a string, true as "1" and false as "",
    while anything nested keeps its type.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions,
} from './helpers.mjs';

let res;

before(async ( ) => {
    res = await loadResources();
});

const CKY = {
    _publicURL: 'https://www.example.com',
    _expiry: '180',
    _categories: [
        { slug: 'necessary', isNecessary: true, cookies: [
            { cookieID: 'wordpress_test_cookie', domain: 'example.com' },
        ] },
        { slug: 'functional', isNecessary: false, cookies: [] },
        { slug: 'analytics', isNecessary: false, cookies: [
            { cookieID: '_ga', domain: 'example.com' },
            { cookieID: '_gid*', domain: 'example.com' },
        ] },
        // A site's own category, which no default list carries.
        { slug: 'marketing', isNecessary: false, cookies: [] },
    ],
    _rootDomain: '',
    _bannerConfig: { settings: { applicableLaw: 'gdpr', type: 'box' } },
    _language: 'en',
    _providersToBlock: [],
};

const WCC = {
    _lawSelected: [ 'GDPR' ],
    _publicURL: 'https://www.example.com/blog',
    _ssl: '1',
    _enableConsentSharing: '',
    _categories: [
        { slug: 'necessary', isNecessary: true, cookies: [] },
        { slug: 'analytics', isNecessary: false, cookies: [
            { cookieID: '_ga_*', domain: '.example.com' },
        ] },
        { slug: 'others', isNecessary: false, cookies: [] },
    ],
    _bannerConfig: {
        GDPR: { settings: { applicableLaw: 'gdpr', consentExpiry: 100 } },
    },
    _language: 'en',
    _customEvents: '1',
    _providersToBlock: [],
};

const config = (name, base, patch) => {
    const value = JSON.parse(JSON.stringify(base));
    if ( typeof patch === 'function' ) { patch(value); }
    return 'var ' + name + ' = ' + JSON.stringify(value) + ';';
};

// The page's configuration first, as WordPress prints it ahead of the file
// this replaces, and listeners where a page puts them.
const boot = (name, options = {}) => {
    const dom = runDom(
        res.get(name),
        options.url || 'https://www.example.com/blog/post',
        options.html || '<!doctype html><html><head></head><body></body></html>',
        w => {
            w.__events = [];
            for ( const type of [
                'cookieyes_consent_update', 'wcc_consent_update',
                '_wccBannerVisible',
            ] ) {
                w.document.addEventListener(type, ev => {
                    w.__events.push({
                        type,
                        target: ev.target === w.document
                            ? 'document'
                            : ev.target.nodeName,
                        bubbles: ev.bubbles,
                        detail: JSON.parse(JSON.stringify(ev.detail)),
                    });
                });
            }
            w.__said = [];
            w.console.info = m => { w.__said.push(String(m)); };
            if ( typeof options.before === 'function' ) { options.before(w); }
            if ( options.config !== false ) { w.eval(options.config); }
        }
    );
    return dom;
};

const pairs = text => {
    const out = [];
    for ( const pair of String(text || '').split(',') ) {
        const at = pair.indexOf(':');
        out.push([ pair.slice(0, at), pair.slice(at + 1) ]);
    }
    return out;
};

describe('cookieyes-wp: their WordPress plugin', ( ) => {
    const CFG = config('_ckyConfig', CKY);

    it('refuses the site\'s own categories in their record, in their key order', ( ) => {
        const w = boot('cookieyes-wp-reject.js', { config: CFG }).window;
        const record = pairs(cookies(w).get('cookieyes-consent'));
        assert.deepEqual(record.map(p => p[0]), [
            'consentid', 'consent', 'action',
            'necessary', 'functional', 'analytics', 'marketing',
        ]);
        assert.deepEqual(Object.fromEntries(record), {
            consentid: '', consent: 'no', action: 'yes',
            necessary: 'yes', functional: 'no', analytics: 'no',
            marketing: 'no',
        });
    });

    it('writes at /, for the site\'s expiry, without secure', ( ) => {
        const dom = boot('cookieyes-wp-reject.js', { config: CFG });
        const jar = cookiesInJar(dom, 'https://www.example.com/blog/post',
            'cookieyes-consent');
        assert.ok(jar.length >= 1);
        for ( const cookie of jar ) {
            assert.equal(cookie.path, '/');
            assert.equal(cookie.secure, false);
            assert.equal(cookie.sameSite, 'strict');
            const days = (cookie.expires.getTime() - Date.now()) / 86400000;
            assert.ok(days > 179 && days <= 180, String(days));
        }
    });

    it('answers getCkyConsent with the site\'s categories and law', ( ) => {
        const w = boot('cookieyes-wp-reject.js', { config: CFG }).window;
        assert.deepEqual(JSON.parse(JSON.stringify(w.getCkyConsent())), {
            activeLaw: 'gdpr',
            categories: {
                necessary: true, functional: false, analytics: false,
                marketing: false,
            },
            isUserActionCompleted: true,
            consentID: '',
            languageCode: 'en',
        });
    });

    it('keeps a stored consentid and mints none', ( ) => {
        const w = boot('cookieyes-wp-reject.js', {
            config: CFG,
            before: w => {
                w.document.cookie = 'cookieyes-consent=consentid:abc123,' +
                    'consent:yes,action:yes,necessary:yes,analytics:yes; path=/';
            },
        }).window;
        const record = Object.fromEntries(pairs(cookies(w).get('cookieyes-consent')));
        assert.equal(record.consentid, 'abc123');
        assert.equal(record.analytics, 'no');
        assert.equal(w.getCkyConsent().consentID, 'abc123');
    });

    it('keeps no stored consentid that would break the record', ( ) => {
        // Decoded on the way in and written back as read: a ; ended the
        // value at consentid:abc, and a control character lost the write.
        for ( const id of [ 'abc%3Bx', 'abc%01x' ] ) {
            const w = boot('cookieyes-wp-reject.js', {
                config: CFG,
                before: w => {
                    w.document.cookie = 'cookieyes-consent=consentid:' + id +
                        ',consent:yes,action:yes,necessary:yes,analytics:yes; path=/';
                },
            }).window;
            const record = Object.fromEntries(pairs(cookies(w).get('cookieyes-consent')));
            assert.equal(record.consentid, '', id);
            assert.equal(record.analytics, 'no', id);
        }
    });

    it('writes consent yes for a CCPA site, their token for an opt-out', ( ) => {
        const w = boot('cookieyes-wp-reject.js', {
            config: config('_ckyConfig', CKY, c => {
                c._bannerConfig.settings.applicableLaw = 'ccpa';
            }),
        }).window;
        const record = Object.fromEntries(pairs(cookies(w).get('cookieyes-consent')));
        assert.equal(record.consent, 'yes');
        assert.equal(record.analytics, 'no');
        assert.equal(w.getCkyConsent().activeLaw, 'ccpa');
    });

    it('erases the cookies filed under a refused category, not a necessary one', ( ) => {
        const w = boot('cookieyes-wp-reject.js', {
            config: CFG,
            before: w => {
                w.document.cookie = '_ga=GA1.1; path=/';
                w.document.cookie = 'wordpress_test_cookie=1; path=/';
                // Theirs takes a CookieYes cookieID literally.
                w.document.cookie = '_gidx=1; path=/';
            },
        }).window;
        const jar = cookies(w);
        assert.equal(jar.has('_ga'), false);
        assert.equal(jar.get('wordpress_test_cookie'), '1');
        assert.equal(jar.get('_gidx'), '1');
    });

    it('overwrites an acceptance stored on the parent domain as well as host-only', ( ) => {
        const dom = boot('cookieyes-wp-reject.js', {
            config: CFG,
            before: w => {
                w.document.cookie = 'cookieyes-consent=consentid:x,consent:yes,' +
                    'action:yes,necessary:yes,analytics:yes; path=/; domain=example.com';
            },
        });
        const jar = cookiesInJar(dom, 'https://www.example.com/blog/post',
            'cookieyes-consent');
        assert.ok(jar.some(c => c.domain === 'example.com'));
        for ( const cookie of jar ) {
            assert.match(cookie.value, /analytics:no/, cookie.domain);
        }
    });

    it('counts only what it erased: a cookie at a deeper path is still there', async ( ) => {
        const w = boot('cookieyes-wp-reject.js', {
            config: CFG,
            before: w => {
                w.document.cookie = '_ga=GA1.1; path=/blog/post';
            },
        }).window;
        await settle(20);
        assert.equal(cookies(w).get('_ga'), 'GA1.1');
        assert.ok(w.__said.some(line => / erased=0 /.test(line)), w.__said[0]);
    });

    it('fires their event at the document, carrying the refusal', async ( ) => {
        const w = boot('cookieyes-wp-reject.js', { config: CFG }).window;
        await settle(20);
        const update = w.__events.filter(e => e.type === 'cookieyes_consent_update');
        assert.equal(update.length, 1);
        assert.equal(update[0].target, 'document');
        assert.equal(update[0].bubbles, false, 'theirs does not bubble');
        assert.deepEqual(update[0].detail, {
            accepted: [ 'necessary' ],
            rejected: [ 'functional', 'analytics', 'marketing' ],
        });
        assert.equal(w.__events.some(e => e.type === '_wccBannerVisible'), false);
    });

    // Their plugin fires it at load only from _ckySetInitialState, which
    // runs where no action is stored; a stored decision is left alone.
    it('leaves the update for a choice where one is stored', async ( ) => {
        for ( const action of [ 'yes', 'no' ] ) {
            const w = boot('cookieyes-wp-reject.js', {
                config: CFG,
                before: w_ => {
                    w_.document.cookie = 'cookieyes-consent=consentid:abc,consent:no,' +
                        'action:' + action + ',necessary:yes,functional:no; path=/';
                },
            }).window;
            await settle(20);
            assert.equal(w.__events.filter(e =>
                e.type === 'cookieyes_consent_update').length, 0, action);
        }
    });

    // Renewal is WebToffee's alone; their CookieYes plugin has no such rule.
    it('does not take a WebToffee renewal for its own', async ( ) => {
        const w = boot('cookieyes-wp-reject.js', {
            config: config('_ckyConfig', CKY, c => { c._renewConsent = Date.now(); }),
            before: w_ => {
                w_.document.cookie = 'cookieyes-consent=consentid:abc,consent:no,' +
                    'action:yes,necessary:yes,functional:no; path=/';
            },
        }).window;
        await settle(20);
        assert.equal(w.__events.filter(e =>
            e.type === 'cookieyes_consent_update').length, 0);
    });

    it('waits for DOMContentLoaded to fire, as their init does', async ( ) => {
        const dom = runDom(
            res.get('cookieyes-wp-reject.js'),
            'https://www.example.com/',
            '<!doctype html><html><head></head><body></body></html>',
            w => {
                w.eval(CFG);
                w.__seen = [];
                w.document.addEventListener('cookieyes_consent_update',
                    ( ) => { w.__seen.push(w.document.readyState); });
                Object.defineProperty(w.document, 'readyState', {
                    configurable: true, get: ( ) => 'loading',
                });
            }
        );
        const w = dom.window;
        assert.equal(w.__seen.length, 0);
        assert.ok(cookies(w).has('cookieyes-consent'));
        // A head tag's cookie, set after this ran and before their init:
        // theirs erases at init, so this does again then.
        w.document.cookie = '_ga=GA1.1; path=/';
        delete w.document.readyState;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.equal(w.__seen.length, 1);
        assert.equal(cookies(w).has('_ga'), false);
    });

    it('stands their 3.6 down: window.cookieyes._ckyStore is the page\'s config', ( ) => {
        const w = boot('cookieyes-wp-reject.js', { config: CFG }).window;
        assert.equal(w.cookieyes._ckyStore, w._ckyConfig);
        assert.equal(w.cookieyes.consentRR.name, 'cookieyes-wp-reject');
    });

    // Their render takes their inline style out on every load.
    it('takes out the style that hides their placeholders, as theirs does', async ( ) => {
        for ( const [ name, cfg, id ] of [
            [ 'cookieyes-wp-reject.js', CFG, 'cky-style-inline' ],
            [ 'webtoffee-wcc-reject.js', config('_wccConfig', WCC), 'wcc-style-inline' ],
        ] ) {
            const w = boot(name, { config: cfg, html: '<!doctype html><html><head></head><body>' +
                '<style id="' + id + '">[data-cky-tag]{visibility:hidden;}</style></body></html>' }).window;
            await settle(20);
            assert.equal(w.document.getElementById(id), null, name);
            assert.equal(typeof w[name.startsWith('cookieyes') ? 'revisitCkyConsent' : 'revisitWccConsent'],
                'function', 'their placeholders call it');
        }
    });

    it('will not let the page set a category, consent or action', ( ) => {
        const w = boot('cookieyes-wp-reject.js', { config: CFG }).window;
        w.cookieyes._ckySetInStore('analytics', 'yes');
        w.cookieyes._ckySetInStore('consent', 'yes');
        w.cookieyes._ckySetInStore('action', '');
        assert.equal(w.cookieyes._ckyGetFromStore('analytics'), 'no');
        assert.equal(w.cookieyes._ckyGetFromStore('consent'), 'no');
        assert.equal(w.cookieyes._ckyGetFromStore('action'), 'yes');
        assert.equal(w.getCkyConsent().categories.analytics, false);
    });

    it('reject-unblock answers every category on and stores the same refusal', async ( ) => {
        const w = boot('cookieyes-wp-reject-unblock.js', { config: CFG }).window;
        await settle(20);
        const record = Object.fromEntries(pairs(cookies(w).get('cookieyes-consent')));
        assert.equal(record.analytics, 'no');
        assert.equal(record.consent, 'no');
        assert.deepEqual(Object.values(w.getCkyConsent().categories),
            [ true, true, true, true ]);
        // The event is the record, not the answer.
        const update = w.__events.find(e => e.type === 'cookieyes_consent_update');
        assert.deepEqual(update.detail.accepted, [ 'necessary' ]);
    });

    // Their WP Go Maps module (frontend/js/wp-google-maps.js, 3.6.0),
    // reduced to its cookie: set off getCkyConsent - with a reload where
    // WP Go Maps left the Maps API out server-side, stubbed here - and
    // cleared by a cookieyes_consent_update not accepting the category.
    // Under unblock the event cleared what the getter set, so the reload
    // came back without the API and the map stayed blank.
    it('keeps WP Go Maps\' consent cookie under unblock', async ( ) => {
        const MAPS = '(function() { var name = "wpgmza-api-consent-given";' +
            ' function set(given) { document.cookie = name + "=" + (given ? "true" : "") +' +
            '  "; expires=" + new Date(given ? Date.now() + 864e5 : 0).toUTCString() + "; path=/"; }' +
            ' document.addEventListener("cookieyes_consent_update", function(e) {' +
            '  if (e.detail.accepted.indexOf("functional") === -1) set(false); });' +
            ' if (window.getCkyConsent().categories.functional === true) {' +
            '  set(true); window.reloaded = 1; } else { set(false); } })();';
        const run = async (name, head, body) => {
            const dom = new JSDOM('<!doctype html><html><head>' + head +
                '<script>window.told = []; document.addEventListener(' +
                '"cookieyes_consent_update", function(e) {' +
                ' window.told.push(e.detail.accepted.join(",")); });</script>' +
                '<script>' + res.get(name) + '</script></head><body>' + body +
                '</body></html>',
                { url: 'https://www.example.com/', runScripts: 'dangerously',
                  virtualConsole: new VirtualConsole() });
            await settle(30);
            return dom.window;
        };
        for ( const [ name, head ] of [
            [ 'cookieyes-wp-reject-unblock.js', '<script>' + CFG + '</script>' ],
            [ 'cookieyes-reject-unblock.js', '' ],
        ] ) {
            let w = await run(name, head, '<script>' + MAPS + '</script>');
            assert.equal(w.reloaded, 1, name);
            assert.equal(cookies(w).get('wpgmza-api-consent-given'), 'true', name);
            // The WordPress build's event still carries the refusal, for
            // their Google consent mode; the hosted one's says yes.
            if ( name === 'cookieyes-wp-reject-unblock.js' ) {
                assert.deepEqual(Array.from(w.told), [ 'necessary' ], name);
            }
            // Nothing is written where their module did not set it.
            w = await run(name, head, '');
            assert.equal(cookies(w).has('wpgmza-api-consent-given'), false, name);
        }
        for ( const [ name, head ] of [
            [ 'cookieyes-wp-reject.js', '<script>' + CFG + '</script>' ],
            [ 'cookieyes-reject.js', '' ],
        ] ) {
            const w = await run(name, head, '<script>' + MAPS + '</script>');
            assert.equal(cookies(w).has('wpgmza-api-consent-given'), false, name);
        }
    });

    // Their wca.js passes getCkyConsent to the WP Consent API, whose
    // wp_set_consent stores wp_consent_<category> for the server and tells
    // wp_listen_for_consent_change listeners. Under unblock the getter says
    // every category is on; what is stored and sent is still the refusal.
    // Their two files, reduced, run as the page's own scripts below this.
    it('tells the WP Consent API deny under unblock, as under reject', async ( ) => {
        const API = 'window.wp_fallback_consent_type = "optin";' +
            'function wp_set_consent(c, v) { if (v !== "allow" && v !== "deny") return;' +
            ' document.cookie = "wp_consent_" + c + "=" + v + "; path=/";' +
            ' window.heard.push(c + "=" + v); }';
        const WCA = '(function() { var map = { functional: "preferences",' +
            ' analytics: ["statistics", "statistics-anonymous"], performance: "functional",' +
            ' advertisement: "marketing" };' +
            ' document.addEventListener("DOMContentLoaded", function() {' +
            '  var d = window.getCkyConsent();' +
            '  Object.keys(map).forEach(function(k) { [].concat(map[k]).forEach(function(c) {' +
            '   wp_set_consent(c, d.categories[k] ? "allow" : "deny"); }); });' +
            '  wp_set_consent("custom-category", "allow"); }); })();';
        for ( const [ name, head ] of [
            [ 'cookieyes-wp-reject-unblock.js', '<script>' + CFG + '</script>' ],
            [ 'cookieyes-reject-unblock.js', '' ],
        ] ) {
            const dom = new JSDOM('<!doctype html><html><head>' + head +
                '<script>window.heard = [];</script><script>' + res.get(name) + '</script>' +
                '</head><body><script>' + API + '</script><script>' + WCA + '</script></body></html>',
                { url: 'https://www.example.com/', runScripts: 'dangerously',
                  virtualConsole: new VirtualConsole() });
            await settle(30);
            const w = dom.window;
            assert.equal(w.getCkyConsent().categories.functional, true,
                name + ': the page is still told yes');
            assert.deepEqual(Array.from(w.heard), [
                'preferences=deny', 'statistics=deny', 'statistics-anonymous=deny',
                'functional=deny', 'marketing=deny', 'custom-category=allow',
            ], name);
            assert.equal(cookies(w).get('wp_consent_marketing'), 'deny', name);
        }
        // Their wca.js loaded late calls it as it runs, before any ready
        // event: their file's first assignment is what is in time for that.
        // And a build of theirs not starting with it, called at ready.
        const runNow = '(function() { var map = { functional: "preferences",' +
            ' analytics: ["statistics", "statistics-anonymous"], performance: "functional",' +
            ' advertisement: "marketing" }; var d = window.getCkyConsent();' +
            ' Object.keys(map).forEach(function(k) { [].concat(map[k]).forEach(function(c) {' +
            '  wp_set_consent(c, d.categories[k] ? "allow" : "deny"); }); });' +
            ' wp_set_consent("custom-category", "allow"); })();';
        for ( const [ label, api, wca ] of [
            [ 'called as it runs', API, runNow ],
            [ 'no first assignment', API.replace('window.wp_fallback_consent_type = "optin";', ''), WCA ],
        ] ) {
            const dom = new JSDOM('<!doctype html><html><head><script>' + CFG + '</script>' +
                '<script>window.heard = [];</script><script>' +
                res.get('cookieyes-wp-reject-unblock.js') + '</script>' +
                '</head><body><script>' + api + '</script><script>' + wca + '</script></body></html>',
                { url: 'https://www.example.com/', runScripts: 'dangerously',
                  virtualConsole: new VirtualConsole() });
            await settle(30);
            assert.equal(dom.window.heard.filter(e => e.endsWith('=allow')).length, 1,
                label + ': ' + Array.from(dom.window.heard).join(' '));
        }
        const page = (head, body) => new JSDOM('<!doctype html><html><head>' +
            '<script>' + CFG + '</script><script>window.heard = [];</script>' + head +
            '</head><body>' + body + '</body></html>',
            { url: 'https://www.example.com/', runScripts: 'dangerously',
              virtualConsole: new VirtualConsole() }).window;
        const tag = text => '<script>' + text + '</script>';
        const WP = tag(res.get('cookieyes-wp-reject-unblock.js'));
        const allows = w => w.heard.filter(e => e.endsWith('=allow')).length;
        // An optimiser's try/catch around their debug build: the declaration
        // is a block function, assigned after their first assignment.
        let w = page(WP, tag('try {' + API + '} catch (e) {}') + tag(runNow));
        await settle(30);
        assert.equal(allows(w), 1, 'try/catch: ' + Array.from(w.heard).join(' '));
        // Another resource of this repo hooked their first assignment first.
        w = page(tag('(function() { var held; Object.defineProperty(window,' +
            ' "wp_fallback_consent_type", { configurable: true, get: function() { return held; },' +
            ' set: function(v) { held = v; } }); })();') + WP, tag(API) + tag(runNow));
        await settle(30);
        assert.equal(allows(w), 1, 'hooked first: ' + Array.from(w.heard).join(' '));
        // Their bridge's ready listener was there before this was, and their
        // file has no first assignment to catch.
        w = page('', tag(WCA) + WP +
            tag(API.replace('window.wp_fallback_consent_type = "optin";', '')));
        await settle(30);
        assert.equal(allows(w), 1, 'their listener first: ' + Array.from(w.heard).join(' '));
    });

    // The hosted script injected once their two files have run: the bridge
    // answers its update through the function already there.
    it('tells the WP Consent API deny where it arrives after their files', async ( ) => {
        const API = 'window.wp_fallback_consent_type = "optin";' +
            'function wp_set_consent(c, v) { window.heard.push(c + "=" + v); }';
        const WCA = 'document.addEventListener("cookieyes_consent_update", function() {' +
            ' var d = window.getCkyConsent(); wp_set_consent("marketing",' +
            ' d.categories.advertisement ? "allow" : "deny"); });';
        const dom = new JSDOM('<!doctype html><html><head><script>window.heard = [];</script>' +
            '</head><body><script>' + API + '</script><script>' + WCA + '</script></body></html>',
            { url: 'https://www.example.com/', runScripts: 'dangerously',
              virtualConsole: new VirtualConsole() });
        const w = dom.window;
        await settle(20);
        const late = w.document.createElement('script');
        late.textContent = res.get('cookieyes-reject-unblock.js');
        w.document.body.append(late);
        await settle(50);
        assert.equal(w.getCkyConsent().categories.advertisement, true);
        assert.deepEqual(Array.from(w.heard), [ 'marketing=deny' ]);
    });

    it('frees their video-player module through getCkyConsent, under unblock only', ( ) => {
        // Their module's own test, from class-video-players.php.
        const allowed = 'function allowed(c){try{var s=window.getCkyConsent&&' +
            'window.getCkyConsent();return !!(s&&s.categories&&s.categories[c]);}' +
            'catch(e){return false;}}';
        for ( const [ name, want ] of [
            [ 'cookieyes-wp-reject.js', false ],
            [ 'cookieyes-wp-reject-unblock.js', true ],
        ] ) {
            const w = boot(name, { config: CFG }).window;
            assert.equal(w.eval('(' + allowed + ')("functional")'), want, name);
        }
    });
});

describe('webtoffee-wcc: WebToffee Cookie Consent 3.x', ( ) => {
    const CFG = config('_wccConfig', WCC);

    it('writes their record at the site\'s folder, with a cookie_path to match', ( ) => {
        const dom = boot('webtoffee-wcc-reject.js', { config: CFG });
        const w = dom.window;
        const record = pairs(cookies(w).get('wt_consent'));
        assert.deepEqual(record.map(p => p[0]), [
            'consent', 'action', 'necessary', 'analytics', 'others',
            'cookie_path', 'consentid', 'consent_time',
        ]);
        const map = Object.fromEntries(record);
        assert.equal(map.consent, 'no');
        assert.equal(map.action, 'yes');
        assert.equal(map.necessary, 'yes');
        assert.equal(map.analytics, 'no');
        assert.equal(map.others, 'no');
        assert.equal(map.cookie_path, '/blog/');
        assert.ok(Math.abs(Number(map.consent_time) - Date.now()) < 60000);
        const jar = cookiesInJar(dom, 'https://www.example.com/blog/post',
            'wt_consent');
        assert.ok(jar.length >= 1);
        for ( const cookie of jar ) {
            assert.equal(cookie.path, '/blog/');
            assert.equal(cookie.secure, true);
            const days = (cookie.expires.getTime() - Date.now()) / 86400000;
            assert.ok(days > 99 && days <= 100, String(days));
        }
        // Outside the folder there is no record: their path, not /.
        assert.equal(cookiesInJar(dom, 'https://www.example.com/shop',
            'wt_consent').length, 0);
    });

    it('writes at / where consent is shared across the site', ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => {
                c._enableConsentSharing = '1';
            }),
        }).window;
        const map = Object.fromEntries(pairs(cookies(w).get('wt_consent')));
        assert.equal(map.cookie_path, '/');
    });

    it('writes / for a page outside the site\'s folder', ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            url: 'https://www.example.com/shop/item', config: CFG,
        }).window;
        const map = Object.fromEntries(pairs(cookies(w).get('wt_consent')));
        assert.equal(map.cookie_path, '/');
    });

    it('takes GDPR where the site has both laws, and their CCPA token is no', async ( ) => {
        const both = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => {
                c._lawSelected = [ 'CCPA' ];
                c._bannerConfig = {
                    CCPA: { settings: { applicableLaw: 'ccpa' } },
                    GDPR: { settings: { applicableLaw: 'gdpr' } },
                };
            }),
        }).window;
        await settle(20);
        assert.equal(both.getWccConsent().currentLaw, 'gdpr');
        const ccpa = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => {
                c._lawSelected = [ 'CCPA' ];
                c._bannerConfig = {
                    CCPA: { settings: { applicableLaw: 'ccpa' } },
                };
            }),
        }).window;
        await settle(20);
        assert.equal(ccpa.getWccConsent().currentLaw, 'ccpa');
        const map = Object.fromEntries(pairs(cookies(ccpa).get('wt_consent')));
        assert.equal(map.consent, 'no');
        assert.equal(map.analytics, 'no');
        const update = ccpa.__events.find(e => e.type === 'wcc_consent_update');
        assert.equal(update.detail.currentLaw, 'CCPA');
    });

    it('erases a refused category\'s wildcard cookie at their path and at /', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            config: CFG,
            before: w => {
                // Set by a tag at /, which is where a tag sets one.
                w.document.cookie = '_ga_ABC123=GS1.1; path=/';
                w.document.cookie = '_gax=1; path=/';
            },
        }).window;
        await settle(20);
        const jar = cookies(w);
        assert.equal(jar.has('_ga_ABC123'), false);
        assert.equal(jar.get('_gax'), '1');
        assert.ok(w.__said.some(line => / erased=1 /.test(line)), w.__said[0]);
    });

    it('fires their wcc_consent_update at the document, and pushes their dataLayer entries', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            config: CFG,
            before: w => { w.eval('window.dataLayer = [];'); },
        }).window;
        await settle(20);
        const update = w.__events.filter(e => e.type === 'wcc_consent_update');
        assert.equal(update.length, 1);
        assert.equal(update[0].target, 'document');
        assert.deepEqual(update[0].detail, {
            status: 'reject',
            categories: {
                accepted: [ 'necessary' ],
                rejected: [ 'analytics', 'others' ],
            },
            currentLaw: 'GDPR',
        });
        const pushed = JSON.parse(JSON.stringify(w.dataLayer));
        assert.deepEqual(pushed, [
            { event: 'cookie_consent_updated' },
            {
                event: 'wcc_cookie_consent_update',
                cookie_consent_status: 'reject',
                cookie_consent_categories: {
                    accepted: [ 'necessary' ],
                    rejected: [ 'analytics', 'others' ],
                },
            },
        ]);
    });

    // Theirs fires these from _wccSetInitialState and a choice only: where no
    // action is stored, or the site renewed consent after the stored time.
    // As theirs keeps it on this site: cookie_path /blog/, at /blog/.
    const storedWcc = (action, time, at = '/blog/') => w_ => {
        w_.eval('window.dataLayer = [];');
        w_.document.cookie = 'wt_consent=consentid:abc,consent:no,action:' + action +
            (at === null ? '' : ',cookie_path:' + at) +
            (time === undefined ? '' : ',consent_time:' + time) +
            ',necessary:yes,analytics:no,others:no; path=' + (at || '/');
    };
    const told = w => ({
        update: w.__events.filter(e => e.type === 'wcc_consent_update').length,
        pushed: Array.from(w.dataLayer).length,
        visible: w.__events.filter(e => e.type === '_wccBannerVisible').length,
    });

    it('tells a returning visitor nothing but that the banner rendered', async ( ) => {
        for ( const action of [ 'yes', 'no' ] ) {
            const w = boot('webtoffee-wcc-reject.js', {
                config: CFG, before: storedWcc(action, Date.now() - 1000),
            }).window;
            await settle(20);
            assert.deepEqual(told(w), { update: 0, pushed: 0, visible: 1 }, action);
        }
    });

    // Their isCorrectPath: where consent is not shared, a record counts only
    // if it was kept for this site's own path, or has none and that path is
    // /. A multisite visitor who decided on the main site, at /, is on a
    // first visit as far as a subsite at /blog/ is concerned.
    it('takes a record kept for another path as no decision, as theirs does', async ( ) => {
        const main = boot('webtoffee-wcc-reject.js', {
            config: CFG, before: storedWcc('yes', Date.now() - 1000, '/'),
        }).window;
        const pathless = boot('webtoffee-wcc-reject.js', {
            config: CFG, before: storedWcc('yes', Date.now() - 1000, null),
        }).window;
        const shared = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => { c._enableConsentSharing = '1'; }),
            before: storedWcc('yes', Date.now() - 1000, '/blog/'),
        }).window;
        const root = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => { c._publicURL = 'https://www.example.com'; }),
            before: storedWcc('yes', Date.now() - 1000, null),
        }).window;
        await settle(20);
        assert.deepEqual(told(main), { update: 1, pushed: 2, visible: 1 }, 'kept for /');
        assert.deepEqual(told(pathless), { update: 1, pushed: 2, visible: 1 }, 'none, site at /blog/');
        assert.deepEqual(told(shared), { update: 0, pushed: 0, visible: 1 }, 'shared: any');
        assert.deepEqual(told(root), { update: 0, pushed: 0, visible: 1 }, 'none, site at /');
    });

    // Theirs takes nothing from a record kept for another path, its id
    // included: another site's consent-log id is not carried into this one.
    it('keeps a stored consent id only from a record of this site', async ( ) => {
        const idOf = w => {
            const own = String(w.document.cookie).split('; ')
                .find(pair => pair.startsWith('wt_consent=') && pair.includes('cookie_path:/blog/'));
            return /consentid:([^,]*)/.exec(own)[1];
        };
        const main = boot('webtoffee-wcc-reject.js', {
            config: CFG, before: storedWcc('yes', Date.now() - 1000, '/'),
        }).window;
        const own = boot('webtoffee-wcc-reject.js', {
            config: CFG, before: storedWcc('yes', Date.now() - 1000, '/blog/'),
        }).window;
        await settle(20);
        assert.equal(idOf(main), '', 'not the main site\'s');
        assert.equal(main.getWccConsent().consentID, '');
        assert.equal(idOf(own), 'abc');
    });

    // Shared, theirs writes at / - and an accept from before sharing was on,
    // still at the site's folder, comes first in document.cookie there, which
    // is the one their GCM reads. It is expired.
    it('clears a record left at the folder when consent is shared', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            config: config('_wccConfig', WCC, c => { c._enableConsentSharing = '1'; }),
            before: w_ => {
                w_.document.cookie = 'wt_consent=consent:yes,action:yes,necessary:yes,analytics:yes,' +
                    'others:yes,cookie_path:/blog/; path=/blog/';
            },
        }).window;
        await settle(20);
        const first = String(w.document.cookie).split('; ')
            .find(pair => pair.startsWith('wt_consent='));
        assert.match(first, /analytics:no/);
        assert.doesNotMatch(String(w.document.cookie), /analytics:yes/);
    });

    it('tells a visitor whose decision the site renewed, as theirs does', async ( ) => {
        const renewed = config('_wccConfig', WCC, c => { c._renewConsent = Date.now(); });
        const old = boot('webtoffee-wcc-reject.js', {
            config: renewed, before: storedWcc('yes', Date.now() - 60000),
        }).window;
        // Their consent_time is null without one, and a renewal beats null.
        const untimed = boot('webtoffee-wcc-reject.js', {
            config: renewed, before: storedWcc('yes'),
        }).window;
        const newer = boot('webtoffee-wcc-reject.js', {
            config: renewed, before: storedWcc('yes', Date.now() + 60000),
        }).window;
        await settle(20);
        assert.deepEqual(told(old), { update: 1, pushed: 2, visible: 1 });
        assert.deepEqual(told(untimed), { update: 1, pushed: 2, visible: 1 });
        assert.deepEqual(told(newer), { update: 0, pushed: 0, visible: 1 });
    });

    it('fires _wccBannerVisible at the body, bubbling, as VISIBLE - false grants all in their GCM', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', { config: CFG }).window;
        await settle(10);
        const seen = w.__events.filter(e => e.type === '_wccBannerVisible');
        assert.equal(seen.length, 1);
        assert.equal(seen[0].target, 'BODY');
        assert.equal(seen[0].bubbles, true);
        assert.deepEqual(seen[0].detail, {
            bannerVisibility: true, currentLaw: 'GDPR',
        });
    });

    it('counts _wccBannerVisible in its line, which is said after it', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', { config: CFG }).window;
        await settle(10);
        assert.equal(w.__said.length, 1);
        assert.match(w.__said[0], / events=2 /);
        assert.match(w.__said[0], / cookie=written /);
    });

    it('says refused where the browser kept no record', async ( ) => {
        const w = boot('webtoffee-wcc-reject.js', {
            config: CFG,
            before: w => {
                Object.defineProperty(w.document, 'cookie', {
                    configurable: true, get: ( ) => '', set: ( ) => {},
                });
            },
        }).window;
        await settle(10);
        assert.match(w.__said[0], / cookie=refused /);
    });

    it('reject-unblock answers every category on; the events still carry the refusal', async ( ) => {
        const w = boot('webtoffee-wcc-reject-unblock.js', { config: CFG }).window;
        await settle(10);
        assert.deepEqual(Object.values(w.getWccConsent().categories),
            [ true, true, true ]);
        assert.equal(w.webtoffee._wccIsConsentGrantedForCategory('analytics'), true);
        assert.equal(w.webtoffee._wccIsConsentGrantedForCategory(''), false);
        const map = Object.fromEntries(pairs(cookies(w).get('wt_consent')));
        assert.equal(map.analytics, 'no');
        const update = w.__events.find(e => e.type === 'wcc_consent_update');
        assert.deepEqual(update.detail.categories.accepted, [ 'necessary' ]);
    });

    it('reject answers the record through _wccIsConsentGrantedForCategory', ( ) => {
        const w = boot('webtoffee-wcc-reject.js', { config: CFG }).window;
        assert.equal(w.webtoffee._wccIsConsentGrantedForCategory('analytics'), false);
        assert.equal(w.webtoffee._wccIsConsentGrantedForCategory('necessary'), true);
    });
});

describe('cookieyes-wp and webtoffee-wcc as a scriptlet', ( ) => {
    it('waits at document_start for the configuration WordPress prints', ( ) => {
        for ( const [ name, global, base, cookie ] of [
            [ 'cookieyes-wp-reject.js', '_ckyConfig', CKY, 'cookieyes-consent' ],
            [ 'webtoffee-wcc-reject.js', '_wccConfig', WCC, 'wt_consent' ],
        ] ) {
            const dom = boot(name, { config: false });
            const w = dom.window;
            assert.equal(cookies(w).has(cookie), false, name);
            // Their inline script, after the resource.
            w.eval(config(global, base));
            assert.ok(cookies(w).has(cookie), name);
            // The site's own categories, so it read what was assigned.
            const record = Object.fromEntries(pairs(cookies(w).get(cookie)));
            assert.equal(record.analytics, 'no', name);
            assert.equal(w[global].constructor.name, 'Object', name);
        }
    });

    it('runs once where the redirect and the scriptlet both arrive', async ( ) => {
        const dom = boot('cookieyes-wp-reject.js', {
            config: config('_ckyConfig', CKY),
        });
        await settle(20);
        const w = dom.window;
        const said = w.__said.length;
        w.eval(res.get('cookieyes-wp-reject.js'));
        assert.equal(w.__said.length, said);
        assert.equal(w.__events.filter(e =>
            e.type === 'cookieyes_consent_update').length, 1);
    });

    // A site with the plugin and their cloud snippet as well - pasted, or a
    // GTM tag - gets both resources. Theirs has the first copy win and the
    // other skip itself, and so do these, either way round.
    it('stands aside for their cloud script\'s resource, and it for this', async ( ) => {
        for ( const [ first, second ] of [
            [ 'cookieyes-wp-reject.js', 'cookieyes-reject.js' ],
            [ 'cookieyes-reject.js', 'cookieyes-wp-reject.js' ],
        ] ) {
            const dom = boot(first, { config: config('_ckyConfig', CKY) });
            const w = dom.window;
            await settle(20);
            const record = cookies(w).get('cookieyes-consent');
            const said = w.__said.filter(m => m.startsWith('[consent-rr]'));
            const events = w.__events.length;
            assert.equal(said.length, 1, first);
            w.eval(res.get(second));
            await settle(20);
            assert.equal(w.cookieyes.consentRR.name,
                first.replace(/\.js$/, ''), first);
            assert.deepEqual(
                w.__said.filter(m => m.startsWith('[consent-rr]')), said, first);
            assert.equal(w.__events.length, events, first);
            assert.equal(cookies(w).get('cookieyes-consent'), record, first);
        }
    });
});

describe('cookieyes-wp and webtoffee-wcc filters', ( ) => {
    it('replace both plugins\' script, minified and not', ( ) => {
        for ( const line of [
            '/cookie-law-info/lite/frontend/js/script.min.js$script,redirect=cookieyes-wp-reject.js',
            '/cookie-law-info/lite/frontend/js/script.js$script,redirect=cookieyes-wp-reject.js',
            '/webtoffee-cookie-consent/lite/frontend/js/script.min.js$script,redirect=webtoffee-wcc-reject.js',
            '/webtoffee-cookie-consent/lite/frontend/js/script.js$script,redirect=webtoffee-wcc-reject.js',
        ] ) {
            assert.ok(filtersText.split('\n').includes(line), line);
        }
    });

    it('carry their families\' versions', ( ) => {
        assert.ok(res.get('cookieyes-wp-reject.js')
            .includes("const VERSION = '" + versions.cookieyes + "';"));
        assert.ok(res.get('webtoffee-wcc-reject.js')
            .includes("const VERSION = '" + versions.webtoffee + "';"));
    });
});
