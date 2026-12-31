/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Complianz. A WordPress plugin, served first-party, whose every cookie name
    comes from a configuration object the page declares - so the fixtures here
    set that object, and one of them changes the prefix to prove nothing is
    hardcoded.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
    cookiesInJar,
} from './helpers.mjs';

const URL = 'https://www.newdelhitimes.com/world/';
const SCRIPT = 'https://www.newdelhitimes.com/wp-content/plugins/' +
    'complianz-gdpr/cookiebanner/js/complianz.min.js';

// Their configuration, as WordPress prints it before their script, and the
// tags their blocker parks: the category on the element, the real url moved
// aside, and a notice over the hole.
const CONFIG = 'window.complianz = { prefix: "cmplz_", cookie_expiry: 365,' +
    ' current_policy_id: 17, consenttype: "optin", region: "eu",' +
    ' cookie_domain: "", cookie_path: "/", clean_cookies: 0,' +
    ' tm_categories: 0 };';

// Parked as their class-cookie-blocker.php parks them (7.5.9): src= turned
// into data-cmplz-src=, the type into text/plain.
const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="' + SCRIPT + '"></script>' +
    '</head><body>' +
    '<script id="stat" type="text/plain" data-category="statistics"' +
    ' data-service="google-analytics" data-script-type="text/javascript"' +
    ' data-cmplz-src="https://s.example/s.js"></script>' +
    '<script id="mkt" type="text/plain" data-category="marketing"' +
    ' data-service="facebook" data-cmplz-src="https://m.example/m.js"></script>' +
    '<script id="fun" type="text/plain" data-category="functional"' +
    ' data-cmplz-src="https://f.example/f.js"></script>' +
    '<iframe id="embed" data-category="marketing" data-service="youtube"' +
    ' data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
    '<div class="cmplz-blocked-content-notice">click to accept</div>' +
    '<p id="content">x</p></body></html>';

let reject;
let accept;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('complianz-reject.js');
    accept = resources.get('complianz-accept.js');
    unblock = resources.get('complianz-reject-unblock.js');
});

const boot = (which, options = {}) => runDom(
    which, options.url || URL, options.html || PAGE,
    w => {
        w.eval(options.config === undefined ? CONFIG : options.config);
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('complianz-reject', ( ) => {
    it('writes deny for every category but functional', ( ) => {
        const jar = cookies(boot(reject));
        assert.equal(jar.get('cmplz_functional'), 'allow');
        assert.equal(jar.get('cmplz_preferences'), 'deny');
        assert.equal(jar.get('cmplz_statistics'), 'deny');
        assert.equal(jar.get('cmplz_marketing'), 'deny');
    });

    it('writes deny rather than leaving the record absent', ( ) => {
        // Their cmplz_has_consent reads an EMPTY cookie as consent where
        // consenttype is optout or other. Writing nothing would consent on
        // exactly the sites that assume consent.
        const w = boot(reject, {
            config: CONFIG.replace('"optin"', '"optout"'),
        });
        assert.equal(cookies(w).get('cmplz_marketing'), 'deny');
        assert.equal(w.cmplz_has_consent('marketing'), false);
    });

    it('keeps their policy id, so the record is not wiped', ( ) => {
        // Their cmplz_check_cookie_policy_id denies everything, clears every
        // cmplz cookie and re-shows the banner when the stored id does not
        // match complianz.current_policy_id.
        assert.equal(cookies(boot(reject)).get('cmplz_policy_id'), '17');
    });

    it('follows the prefix the page configured', ( ) => {
        const w = boot(reject, {
            config: CONFIG.replace('"cmplz_"', '"wp_consent_"'),
        });
        const jar = cookies(w);
        assert.equal(jar.get('wp_consent_marketing'), 'deny');
        assert.equal(jar.get('cmplz_marketing'), undefined,
            'nothing is written under a name this invented');
    });

    it('dismisses the banner and records what was saved', ( ) => {
        const jar = cookies(boot(reject));
        assert.equal(jar.get('cmplz_banner-status'), 'dismissed');
        assert.deepEqual(
            JSON.parse(decodeURIComponent(jar.get('cmplz_saved_categories'))),
            [ 'functional' ]
        );
    });

    it('records their services as denied, by the names on the page', ( ) => {
        const jar = cookies(boot(reject));
        const map = JSON.parse(decodeURIComponent(jar.get('cmplz_consented_services')));
        assert.equal(map['google-analytics'], false);
        assert.equal(map.facebook, false);
        assert.equal(map.youtube, false);
    });

    it('leaves every parked tag parked', ( ) => {
        const w = boot(reject);
        const doc = w.document;
        assert.equal(doc.getElementById('stat').type, 'text/plain');
        assert.equal(doc.getElementById('mkt').type, 'text/plain');
        assert.equal(doc.getElementById('embed').getAttribute('src'), null);
        assert.equal(
            doc.querySelectorAll('script[src="https://s.example/s.js"]').length, 0
        );
    });

    // Theirs fires it from cmplz_set_consent only - a choice, never a load.
    it('says no status changed when the page merely loads', ( ) => {
        for ( const which of [ reject, accept ] ) {
            const seen = [];
            boot(which, {
                before: w_ => {
                    w_.document.addEventListener('cmplz_status_change', event => {
                        seen.push(event.detail.category);
                    });
                },
            });
            assert.deepEqual(seen, []);
        }
    });

    it('tells one status change, for the category a page sets', ( ) => {
        const seen = [];
        const w = boot(reject, {
            before: w_ => {
                w_.document.addEventListener('cmplz_status_change', event => {
                    seen.push(JSON.parse(JSON.stringify(event.detail)));
                });
            },
        });
        // Theirs returns at once where the value is the stored one: the
        // refusal is stored, so the page's own deny says nothing.
        assert.equal(w.cmplz_set_consent('marketing', 'deny'), true);
        assert.deepEqual(seen, []);
        // A record the page lost is a change, and is told as one.
        w.document.cookie = 'cmplz_marketing=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        assert.equal(w.cmplz_set_consent('marketing', 'deny'), true);
        assert.deepEqual(seen, [ { category: 'marketing', value: 'deny',
            region: 'eu', categories: [ 'functional' ] } ]);
        assert.equal(cookies(w).get('cmplz_marketing'), 'deny');
    });

    it('dispatches at the document, where theirs does', ( ) => {
        // A window listener hears a bubbling document event too, so it cannot
        // tell the two apart - this one listens where their own pages do.
        let atDocument = 0;
        boot(reject, {
            before: w_ => {
                w_.document.addEventListener(
                    'cmplz_cookie_warning_loaded', ( ) => { atDocument += 1; }
                );
            },
        });
        assert.equal(atDocument, 1);
    });

    // Their conditionally_show_banner, every load, with functional alone
    // consented: their names, their order, their detail shapes.
    const LOAD_EVENTS = [ 'wp_consent_type_defined', 'cmplz_before_cookiebanner',
        'cmplz_before_categories_consent', 'cmplz_tag_manager_event',
        'cmplz_before_category', 'cmplz_enable_category',
        'cmplz_run_after_all_scripts', 'cmplz_cookie_banner_data',
        'cmplz_set_category_as_bodyclass', 'cmplz_fire_categories',
        'cmplz_banner_status', 'cmplz_cookie_warning_loaded',
        'cmplz_status_change' ];
    const record = (which, options = {}) => {
        const seen = [];
        const w = boot(which, Object.assign({}, options, {
            before: w_ => {
                for ( const name of LOAD_EVENTS ) {
                    w_.document.addEventListener(name, event => {
                        seen.push([ name, JSON.parse(JSON.stringify(
                            event.detail === undefined ? null : event.detail)) ]);
                    });
                }
            },
        }));
        return { w, seen };
    };

    it('fires their load events in their order, with their details', ( ) => {
        const { w, seen } = record(reject);
        assert.deepEqual(seen.map(([ name ]) => name), [
            'wp_consent_type_defined', 'cmplz_before_cookiebanner',
            'cmplz_before_categories_consent', 'cmplz_before_category',
            'cmplz_cookie_banner_data', 'cmplz_set_category_as_bodyclass',
            'cmplz_fire_categories', 'cmplz_banner_status',
            'cmplz_cookie_warning_loaded',
        ]);
        const detail = name => seen.find(([ n ]) => n === name)[1];
        assert.deepEqual(detail('cmplz_before_categories_consent'),
            { categories: [ 'functional' ], region: 'eu' });
        assert.deepEqual(detail('cmplz_before_category'),
            { category: 'functional', categories: [ 'functional' ], region: 'eu' });
        assert.equal(detail('cmplz_cookie_banner_data').current_policy_id, 17);
        assert.deepEqual(detail('cmplz_fire_categories'), { category: 'functional',
            categories: [ 'functional' ], region: 'eu', source: 'init' });
        assert.equal(detail('cmplz_banner_status'), 'dismissed');
        assert.equal(detail('cmplz_cookie_warning_loaded'), 'eu');
        assert.equal(w.wp_consent_type, 'optin');
    });

    it('enables each category but functional under accept, and says all-scripts once', ( ) => {
        const { seen } = record(accept);
        const enabled = seen.filter(([ n ]) => n === 'cmplz_enable_category')
            .map(([ , d ]) => d.category);
        assert.deepEqual(enabled, [ 'preferences', 'statistics', 'marketing' ]);
        const after = seen.filter(([ n ]) => n === 'cmplz_run_after_all_scripts');
        assert.deepEqual(after, [ [ 'cmplz_run_after_all_scripts', 'preferences' ] ]);
        const first = seen.find(([ n ]) => n === 'cmplz_enable_category')[1];
        assert.equal(first.service, 'do_not_match');
        assert.equal(first.region, 'eu');
    });

    it('pushes their tag-manager events where the site has them on', ( ) => {
        const on = CONFIG.replace('tm_categories: 0', 'tm_categories: 1');
        const { w, seen } = record(reject, { config: on });
        assert.deepEqual([ ...w.dataLayer ].map(e => e.event), [ 'cmplz_event_functional' ]);
        assert.deepEqual(seen.filter(([ n ]) => n === 'cmplz_tag_manager_event'),
            [ [ 'cmplz_tag_manager_event', 'functional' ] ]);
        const all = boot(accept, { config: on });
        assert.deepEqual([ ...all.dataLayer ].map(e => e.event), [
            'cmplz_event_functional', 'cmplz_event_preferences',
            'cmplz_event_statistics', 'cmplz_event_marketing' ]);
        const off = boot(reject);
        assert.equal(off.dataLayer, undefined);
    });

    it('sets their body classes, clearing their own first', ( ) => {
        const w = boot(reject, { html: PAGE.replace('<body>',
            '<body class="home cmplz-marketing cmplz-document">') });
        assert.deepEqual([ ...w.document.body.classList ].sort(), [
            'cmplz-document', 'cmplz-eu', 'cmplz-functional', 'cmplz-optin', 'home' ]);
        const a = boot(accept);
        for ( const name of [ 'cmplz-marketing', 'cmplz-facebook', 'cmplz-youtube' ] ) {
            assert.ok(a.document.body.classList.contains(name), name);
        }
    });

    // data-service is the page's own text, a comment's included.
    it('is not stopped by a service name with a space in it', ( ) => {
        const a = boot(accept, { html: PAGE.replace('<body>',
            '<body><div data-service="a b">x</div>') });
        assert.ok(a.document.body.classList.contains('cmplz-youtube'));
        assert.ok(a.document.body.classList.contains('cmplz-optin'), 'ran to the end');
    });

    it('keeps a service name with a ; out of the services record', ( ) => {
        // Written raw into a cookie, the ; ended the value at {"a, and
        // nothing after it - youtube - read as denied any more.
        const r = boot(reject, { html: PAGE.replace('<body>',
            '<body><div data-category="marketing" data-service="a;b">x</div>') });
        const map = JSON.parse(r.cmplz_get_cookie('consented_services'));
        assert.equal(map.youtube, false);
        assert.equal(Object.prototype.hasOwnProperty.call(map, 'a;b'), false);
        assert.equal(r.cmplz_is_service_denied('youtube'), true);
    });

    it('sets the body classes once there is a body, run from the head', async ( ) => {
        const { JSDOM, VirtualConsole } = await import('jsdom');
        const dom = new JSDOM('<!doctype html><html><head><script>' + CONFIG +
            '</script><script>' + reject + '</script></head><body class="x">' +
            '<p>x</p></body></html>', { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        assert.ok(dom.window.document.body.classList.contains('cmplz-functional'));
    });

    it('tells a page-set banner status with the status as the detail', ( ) => {
        const seen = [];
        const w = boot(reject);
        w.document.addEventListener('cmplz_banner_status', event => {
            seen.push(event.detail);
        });
        w.cmplz_set_banner_status('show');
        assert.deepEqual(seen, [ 'show' ]);
    });

    it('says which copy it kept, on a second', ( ) => {
        const w = boot(reject);
        const out = lines(w);
        w.eval(reject);
        assert.equal(out.length, 1);
        assert.match(out[0], / kept=consent-rr$/);
    });

    it('says theirs where their script got there first', ( ) => {
        const out = [];
        boot(reject, { before: w_ => {
            w_.cmplz_set_consent = function() {};
            w_.console.info = line => { out.push(String(line)); };
        } });
        assert.match(out[0], / kept=theirs$/);
    });

    it('answers their public surface', ( ) => {
        const w = boot(reject);
        assert.equal(w.cmplz_has_consent('functional'), true);
        assert.equal(w.cmplz_has_consent('marketing'), false);
        assert.equal(w.cmplz_get_banner_status(), 'dismissed');
        // Theirs falls back to functional, not to nothing.
        assert.equal(w.cmplz_highest_accepted_category(), 'functional');
        assert.equal(w.cmplz_is_service_denied('facebook'), true);
        assert.equal(w.cmplz_has_service_consent('facebook', 'marketing'), false);
        // Theirs reads the services record: one it does not name is not
        // denied, and answers for its category - functional is consented.
        assert.equal(w.cmplz_is_service_denied('recaptcha'), false);
        assert.equal(w.cmplz_has_service_consent('recaptcha', 'functional'), true);
        assert.equal(w.cmplz_has_service_consent('recaptcha', 'marketing'), false);
        // A yes the page writes into that record does not overturn the refusal.
        w.cmplz_set_cookie('consented_services', '{"vimeo":true}');
        assert.equal(w.cmplz_is_service_denied('vimeo'), true);
        assert.equal(w.cmplz_has_service_consent('vimeo', 'marketing'), false);
        assert.equal(w.cmplz_deny_all(), true);
        assert.equal(w.cmplz_accept_all(), false);
        assert.equal(w.cmplz_get_cookie('marketing'), 'deny');
        assert.deepEqual(Array.from(w.cmplz_categories), [
            'functional', 'preferences', 'statistics', 'marketing',
        ]);
    });

    // Their own integrations call these from inline scripts: Beaver Builder
    // PowerPack every two seconds, Elementor on every popup.
    it('answers the page-level functions their integrations call', ( ) => {
        const html = PAGE.replace('<p id="content">',
            '<div id="box" class="cmplz-blocked-content-container cmplz-placeholder-2"' +
            ' data-placeholder_class_index="2"><iframe id="inner" class="cmplz-iframe' +
            ' cmplz-iframe-styles video-wrap keep"></iframe></div><p id="content">');
        const w = boot(reject, { html });
        assert.equal(w.eval('cmplz_set_blocked_content_container()'), undefined);
        const services = w.eval('cmplz_get_services_on_page()');
        assert.deepEqual(JSON.parse(JSON.stringify(services)), [
            { category: 'statistics', service: 'google-analytics' },
            { category: 'marketing', service: 'facebook' },
            { category: 'marketing', service: 'youtube' },
        ]);
        w.eval('cmplz_remove_placeholder(document.getElementById("inner"))');
        assert.equal(w.document.getElementById('box').className, '');
        assert.equal(w.document.getElementById('inner').className, 'keep');
    });

    it('refuses a page that asks it to allow a category', ( ) => {
        const w = boot(reject);
        assert.equal(w.cmplz_set_consent('marketing', 'allow'), false);
        assert.equal(cookies(w).get('cmplz_marketing'), 'deny');
    });

    // Their wp_set_consent says nothing where the value is unchanged, so it
    // is told on every load: the first records the answer, the rest are quiet.
    it('tells the WordPress consent API every category, as their choice would', ( ) => {
        const seen = [];
        const w = boot(reject, {
            before: w_ => {
                w_.wp_set_consent = (category, value) => {
                    seen.push(category + '=' + value);
                };
            },
        });
        assert.deepEqual(seen, [ 'functional=allow', 'preferences=deny',
            'statistics=deny', 'statistics-anonymous=allow', 'marketing=deny' ]);
        // Unchanged, so theirs makes no call at all.
        seen.length = 0;
        w.cmplz_set_consent('statistics', 'deny');
        assert.deepEqual(seen, []);
        w.document.cookie = 'cmplz_statistics=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        w.cmplz_set_consent('statistics', 'deny');
        assert.deepEqual(seen, [ 'statistics=deny', 'statistics-anonymous=allow' ]);
    });

    it('tells the accept resource\'s yes to the WordPress consent API', ( ) => {
        const seen = [];
        boot(accept, { before: w_ => {
            w_.wp_set_consent = (category, value) => { seen.push(category + '=' + value); };
        } });
        assert.ok(seen.includes('marketing=allow'), seen.join(' '));
    });

    it('tells their API once the document is in, where its script comes later', async ( ) => {
        const { JSDOM, VirtualConsole } = await import('jsdom');
        const dom = new JSDOM('<!doctype html><html><head><script>' + CONFIG +
            '</script><script>' + reject + '</script></head><body>' +
            '<script>window.__told = []; window.wp_set_consent = function(c, v) {' +
            ' __told.push(c + "=" + v); };</script></body></html>', { url: URL,
            runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        assert.ok([ ...dom.window.__told ].includes('marketing=deny'));
        assert.equal(dom.window.__told.length, 5);
    });

    it('stands aside where their own script already ran', ( ) => {
        const w = boot(reject, {
            before: w_ => {
                w_.cmplz_set_consent = ( ) => 'theirs';
            },
        });
        assert.equal(w.cmplz_set_consent(), 'theirs');
        assert.equal(cookies(w).get('cmplz_banner-status'), undefined);
    });

    it('says what it did, and what it read', ( ) => {
        let out;
        boot(reject, { before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.ok(out[0].includes('complianz-reject ' + versions.complianz), out[0]);
        assert.ok(out[0].includes('categories=functional'), out[0]);
        assert.ok(out[0].includes('prefix=cmplz_'), out[0]);
        assert.ok(out[0].includes('policy=kept'), out[0]);
        assert.ok(out[0].includes('consenttype=optin'), out[0]);
    });
});

/******************************************************************************/

// Premium's TCF mode. Their stub (pro/tcf-stub/) is the IAB's standard one,
// reduced: a queue, answered with itself when called with no arguments. Their
// build (pro/tcf/) is kept out by the list, so nothing else answers.
/******************************************************************************/

describe('complianz, the three built files', ( ) => {
    // The unblock's code is in all three, because the core is shared and the
    // bundler emits one file per entry. So an edit meant for the unblock
    // changes what every -reject user fetches, and the only thing stopping it
    // changing their BEHAVIOUR is that every branch of it is gated on a mode
    // they are not in. This holds that line: released against unreleased, the
    // reject resource had to come out byte-identical, and a hand-built
    // differential over sixteen fixtures is what established it once. This is
    // the same question asked by the suite instead.
    it('differ only in the mode they select', ( ) => {
        for ( const [ mode, code ] of [
            [ 'reject', reject ],
            [ 'reject-unblock', unblock ],
            [ 'accept', accept ],
        ] ) {
            assert.ok(
                code.includes("consentRRComplianz('" + mode + "')"), mode
            );
        }
        // reject and reject-unblock take the same includes, so once the mode
        // argument is normalised nothing whatever may differ.
        const strip = code =>
            code.replace(/consentRRComplianz\('[a-z-]+'\)/, 'consentRRComplianz()');
        assert.equal(strip(reject), strip(unblock));
    });

    it('give accept no IAB layer, which it answers for rather than assumes', ( ) => {
        // accept is the one that differs by more than its mode: it leaves
        // their TCF build alone, so the layer is not included and the core
        // feature-detects it rather than calling into nothing. typeof on an
        // undeclared name is safe, which is what makes that legal.
        assert.ok(/function consentRRComplianzTcf/.test(reject));
        assert.ok(/function consentRRComplianzTcf/.test(unblock));
        assert.equal(/function consentRRComplianzTcf/.test(accept), false);
        assert.ok(
            accept.includes("typeof consentRRComplianzTcf !== 'function'"),
            'accept checks before it calls'
        );
    });
});

/******************************************************************************/

describe('complianz-reject-unblock', ( ) => {
    // Their own markup for a blocked embed, as a reporter pasted it off a
    // live page: the notice carries the service and the category, and the
    // iframe beside it carries the url their blocker moved.
    const EMBEDS = '<!doctype html><html lang="en"><head></head><body>' +
        '<div id="box" class="cmplz-blocked-content-container">' +
        '<button id="notice" class="cmplz-blocked-content-notice' +
        ' cmplz-accept-category cmplz-accept-marketing" data-service="youtube"' +
        ' data-category="marketing">Click to accept marketing cookies</button>' +
        '<iframe id="yt" data-category="marketing" data-service="youtube"' +
        ' data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
        '</div>' +
        '<iframe id="vim" data-category="marketing" data-service="vimeo"' +
        ' data-src-cmplz="https://player.vimeo.com/video/1"></iframe>' +
        '<iframe id="map" data-category="marketing" data-service="google-maps"' +
        ' data-src-cmplz="https://maps.googleapis.com/maps/embed"></iframe>' +
        // Not an embed: a marketing tag, which stays parked.
        '<script id="mkt" type="text/plain" data-category="marketing"' +
        ' data-service="facebook" data-cmplz-src="https://m.example/m.js"></scr' + 'ipt>' +
        // An embed host under a category, with no service named at all.
        '<iframe id="bare" data-category="marketing"' +
        ' data-src-cmplz="https://www.youtube.com/embed/y"></iframe>' +
        '</body></html>';

    const at = (w, id) => w.document.getElementById(id);

    it('frees the embeds and leaves every other marketing tag parked', async ( ) => {
        const w = boot(unblock, { html: EMBEDS });
        await settle(120);
        assert.equal(at(w, 'yt').getAttribute('src'), 'https://www.youtube.com/embed/x');
        assert.equal(at(w, 'vim').getAttribute('src'), 'https://player.vimeo.com/video/1');
        assert.equal(at(w, 'map').getAttribute('src'), 'https://maps.googleapis.com/maps/embed');
        assert.equal(at(w, 'bare').getAttribute('src'), 'https://www.youtube.com/embed/y');
        // Their tracker is not an embed, whatever category it was filed under.
        assert.equal(at(w, 'mkt').getAttribute('type'), 'text/plain');
        assert.equal(at(w, 'mkt').hasAttribute('src'), false);
    });

    it('takes away only the freed service\'s own notice', async ( ) => {
        const w = boot(unblock, { html: EMBEDS });
        await settle(120);
        assert.equal(at(w, 'notice'), null);
    });

    it('keeps every category denied while the service says yes', async ( ) => {
        const w = boot(unblock, { html: EMBEDS });
        await settle(120);
        // The record their own readers consult, unchanged from a refusal.
        assert.equal(cookies(w).get('cmplz_marketing'), 'deny');
        assert.equal(cookies(w).get('cmplz_statistics'), 'deny');
        assert.equal(w.cmplz_has_consent('marketing'), false);
        // And the service half, which is their clean_cookies path: a freed
        // one is consented, one that stayed parked is not.
        const map = JSON.parse(
            decodeURIComponent(cookies(w).get('cmplz_consented_services'))
        );
        assert.equal(map.youtube, true);
        assert.equal(map.vimeo, true);
        assert.equal(map['google-maps'], true);
        assert.equal(map.facebook, false);
        assert.equal(w.cmplz_has_service_consent('youtube', 'marketing'), true);
        assert.equal(w.cmplz_is_service_denied('youtube'), false);
        // The one that stayed parked must not read as consented, or a page
        // would run it on the strength of the answer alone.
        assert.equal(w.cmplz_has_service_consent('facebook', 'marketing'), false);
        assert.equal(w.cmplz_is_service_denied('facebook'), true);
    });

    it('reaches an embed that arrives after it, and records it then', async ( ) => {
        // A resource runs at document_start, so the first record is written
        // before any of this exists. Without the second write their reader
        // answers no for a video that is already playing.
        const w = boot(unblock, { html:
            '<!doctype html><html><head></head><body></body></html>' });
        await settle(60);
        const frame = w.document.createElement('iframe');
        frame.id = 'late';
        frame.setAttribute('data-category', 'marketing');
        frame.setAttribute('data-service', 'youtube');
        frame.setAttribute('data-src-cmplz', 'https://www.youtube.com/embed/z');
        w.document.body.appendChild(frame);
        await settle(250);
        assert.equal(at(w, 'late').getAttribute('src'), 'https://www.youtube.com/embed/z');
        const map = JSON.parse(
            decodeURIComponent(cookies(w).get('cmplz_consented_services'))
        );
        assert.equal(map.youtube, true);
        assert.equal(w.cmplz_has_service_consent('youtube', 'marketing'), true);
    });

    it('differs from the refusal by the embeds alone', async ( ) => {
        const w = boot(reject, { html: EMBEDS });
        await settle(120);
        // Same page under the plain refusal: nothing freed, notice kept.
        for ( const id of [ 'yt', 'vim', 'map', 'bare' ] ) {
            assert.equal(at(w, id).hasAttribute('src'), false, id);
        }
        assert.ok(at(w, 'notice') !== null);
        assert.equal(w.cmplz_has_service_consent('youtube', 'marketing'), false);
    });

    it('leaves the notice and the record alone where it frees nothing', async ( ) => {
        // revive() releases a link, an image, a frame and a script, and
        // nothing else. A tag it has no branch for must not lose its "click
        // to accept" button and must not read as consented: that is their own
        // control taken away with nothing put in its place, and a record
        // saying yes to something that never ran.
        const w = boot(unblock, { html:
            '<!doctype html><html lang="en"><head></head><body>' +
            '<div class="cmplz-blocked-content-container">' +
            '<button id="notice" class="cmplz-blocked-content-notice"' +
            ' data-service="vimeo" data-category="marketing">click</button>' +
            '<object id="obj" data-category="marketing" data-service="vimeo"' +
            ' data-src-cmplz="https://player.vimeo.com/video/1"></object>' +
            '</div></body></html>' });
        await settle(200);
        assert.equal(at(w, 'obj').hasAttribute('data'), false, 'nothing released');
        assert.ok(at(w, 'notice') !== null, 'their button stays');
        assert.equal(w.cmplz_has_service_consent('vimeo', 'marketing'), false);
        const map = JSON.parse(
            decodeURIComponent(cookies(w).get('cmplz_consented_services'))
        );
        assert.equal(map.vimeo, false);
    });

    it('does not let a crafted service name reach another notice', async ( ) => {
        // data-service is the page's own text - their own guard beside the
        // class writer says so - so it is read back off each notice rather
        // than written into a selector. Built into one, this closed the
        // attribute and matched wider, and a visitor's post carrying an
        // embed-host url took away the button for a service nobody had
        // consented to.
        const crafted = 'a&quot;], .cmplz-blocked-content-notice[data-category=&quot;marketing';
        const w = boot(unblock, { html:
            '<!doctype html><html lang="en"><head></head><body>' +
            '<button id="other" class="cmplz-blocked-content-notice"' +
            ' data-service="facebook" data-category="marketing">click</button>' +
            '<iframe id="evil" data-category="marketing" data-service="' + crafted + '"' +
            ' data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
            '</body></html>' });
        await settle(200);
        assert.ok(at(w, 'other') !== null, 'another service keeps its notice');
        // Facebook was never freed here, so it must not read as consented.
        assert.equal(w.cmplz_has_service_consent('facebook', 'marketing'), false);
    });

    it('fires their enable-category event for the service it freed', async ( ) => {
        // Their cmplz_enable_category('', service) dispatches the event with
        // that service in its detail, and cmplzLoadConsentAreaContent listens
        // for it, as do nine of their plugin integrations. Freeing the embed
        // without it leaves all of them unaware the service is live. The
        // category reads do_not_match, which is what theirs substitutes for
        // the empty one it is called with.
        const heard = [];
        const w = boot(unblock, {
            html: '<!doctype html><html lang="en"><head></head><body>' +
                '<iframe id="yt" data-category="marketing" data-service="youtube"' +
                ' data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
                '</body></html>',
            before: w_ => {
                w_.document.addEventListener('cmplz_enable_category', ev => {
                    heard.push(JSON.parse(JSON.stringify({
                        category: ev.detail.category,
                        service: ev.detail.service,
                        categories: ev.detail.categories,
                        services: ev.detail.services,
                        region: ev.detail.region,
                    })));
                });
            },
        });
        await settle(250);
        const one = heard.find(e => e.service === 'youtube');
        assert.ok(one !== undefined, 'an event names the freed service');
        assert.equal(one.category, 'do_not_match');
        // Their payload, field for field: the categories still refuse while
        // the service map says yes to this one.
        assert.deepEqual(one.categories, [ 'functional' ]);
        assert.equal(one.services.youtube, true);
        assert.equal(one.region, 'eu');
        // Once per service, and the pass that frees a SECOND one must not
        // say the first again: a later embed is what makes the block run, so
        // a test that only adds something inert never reaches the guard.
        const late = w.document.createElement('iframe');
        late.id = 'late';
        late.setAttribute('data-category', 'marketing');
        late.setAttribute('data-service', 'vimeo');
        late.setAttribute('data-src-cmplz', 'https://player.vimeo.com/video/1');
        w.document.body.appendChild(late);
        await settle(250);
        assert.equal(at(w, 'late').getAttribute('src'), 'https://player.vimeo.com/video/1');
        assert.equal(heard.filter(e => e.service === 'vimeo').length, 1, 'the new one');
        assert.equal(heard.filter(e => e.service === 'youtube').length, 1, 'not again');
    });

    it('sweeps the notices once a pass, and not at all where it freed nothing',
        async ( ) => {
        // The observer stays for the life of the page, so a document-wide
        // query per embed - or one on every pass whether or not anything was
        // freed - is a cost the page pays for ever. Counted, because nothing
        // about the result would show it.
        const scans = [];
        const w = boot(unblock, {
            html: '<!doctype html><html lang="en"><head></head><body>' +
                '<iframe id="a" data-category="marketing" data-service="youtube"' +
                ' data-src-cmplz="https://www.youtube.com/embed/a"></iframe>' +
                '<iframe id="b" data-category="marketing" data-service="vimeo"' +
                ' data-src-cmplz="https://player.vimeo.com/video/b"></iframe>' +
                '</body></html>',
            before: w_ => {
                const real = w_.Document.prototype.querySelectorAll;
                w_.Document.prototype.querySelectorAll = function(sel) {
                    if ( String(sel).indexOf('cmplz-blocked-content-notice') !== -1 ) {
                        scans.push(sel);
                    }
                    return real.call(this, sel);
                };
            },
        });
        await settle(250);
        assert.equal(at(w, 'a').getAttribute('src'), 'https://www.youtube.com/embed/a');
        assert.equal(at(w, 'b').getAttribute('src'), 'https://player.vimeo.com/video/b');
        // Two embeds freed, one sweep - not one each.
        const freeing = scans.length;
        assert.ok(freeing <= 1, 'one sweep for the pass, saw ' + freeing);
        // A pass that frees nothing must not sweep at all.
        w.document.body.appendChild(w.document.createElement('div'));
        await settle(250);
        assert.equal(scans.length, freeing, 'no sweep where nothing was freed');
    });

    it('stands down on their own do-not-track switch, and only then', async ( ) => {
        // Their cmplz_do_not_track() is do_not_track_enabled && (GPC || DNT).
        // With it true their own script shows no banner and their
        // cmplz_has_consent reads the stored value alone, so their CMP
        // consents to nothing it was not told to - and this mode is the one
        // that consents, so it has to follow. tarteaucitron's unblock is the
        // same case.
        const html = '<!doctype html><html lang="en"><head></head><body>' +
            '<iframe id="yt" data-category="marketing" data-service="youtube"' +
            ' data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
            '</body></html>';
        const cfg = on => CONFIG.replace('tm_categories: 0 };',
            'tm_categories: 0, do_not_track_enabled: ' + on + ' };');
        const signal = key => w_ => {
            Object.defineProperty(w_.navigator, key, {
                value: key === 'doNotTrack' ? '1' : true, configurable: true,
            });
        };

        // Their switch on, GPC sent: nothing freed, nothing consented.
        for ( const key of [ 'globalPrivacyControl', 'doNotTrack' ] ) {
            const w = boot(unblock, { html, config: cfg(1), before: signal(key) });
            await settle(200);
            assert.equal(at(w, 'yt').hasAttribute('src'), false, key);
            assert.equal(
                w.cmplz_has_service_consent('youtube', 'marketing'), false, key
            );
            const map = JSON.parse(
                decodeURIComponent(cookies(w).get('cmplz_consented_services'))
            );
            assert.equal(map.youtube, false, key);
        }

        // Their switch off: the site has said the signal changes nothing, so
        // the embeds come back as before.
        const off = boot(unblock, {
            html, config: cfg(0), before: signal('globalPrivacyControl'),
        });
        await settle(200);
        assert.equal(
            at(off, 'yt').getAttribute('src'), 'https://www.youtube.com/embed/x'
        );

        // Switch on, no signal: nothing to honour, so the embeds come back.
        const quiet = boot(unblock, { html, config: cfg(1) });
        await settle(200);
        assert.equal(
            at(quiet, 'yt').getAttribute('src'), 'https://www.youtube.com/embed/x'
        );
    });

    it('says so on the line when it stands down', async ( ) => {
        const said = [];
        boot(unblock, {
            html: '<!doctype html><html lang="en"><head></head><body></body></html>',
            config: CONFIG.replace('tm_categories: 0 };',
                'tm_categories: 0, do_not_track_enabled: 1 };'),
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true, configurable: true,
                });
                w_.console.info = l => said.push(String(l));
            },
        });
        await settle(150);
        const line = said.find(l => l.indexOf('complianz-reject-unblock') !== -1);
        assert.ok(line !== undefined);
        assert.match(line, /embeds=dnt/);
    });

    it('says which embeds it freed', async ( ) => {
        const said = [];
        boot(unblock, {
            html: EMBEDS,
            before: w_ => { w_.console.info = l => said.push(String(l)); },
        });
        await settle(120);
        const line = said.find(l => l.indexOf('complianz-reject-unblock') !== -1);
        assert.ok(line !== undefined, 'a line is said');
        assert.match(line, /categories=functional/);
        assert.match(line, /embeds=/);
        for ( const service of [ 'youtube', 'vimeo', 'google-maps' ] ) {
            assert.ok(line.indexOf(service) !== -1, service + ' in: ' + line);
        }
    });
});

const TCF_CONFIG = CONFIG.replace('tm_categories: 0 };',
    'tm_categories: 0, tcf_active: "1" };');
const TCF_SETTINGS = 'window.cmplz_tcf = { publisherCountryCode: "DE",' +
    ' lspact: "N", ccpa_applies: "" };';
const TCF_STUB = '(function() { var q = [];' +
    ' window.__tcfapi = function() { if ( !arguments.length ) { return q; }' +
    ' q.push(Array.prototype.slice.call(arguments)); }; })();' +
    'window.early = [];' +
    'window.__tcfapi("addEventListener", 2, function(d, ok) {' +
    ' window.early.push([ d, ok ]); });';

const bootTcf = (which, options = {}) => boot(which, {
    config: (options.config || TCF_CONFIG) + (options.settings === undefined
        ? TCF_SETTINGS : options.settings) + TCF_STUB,
    before: options.before,
});

// The core string's leading fields, read the way the IAB's decoder does.
const decodeCore = tcString => {
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let bits = '';
    for ( const c of tcString.split('.')[0] ) {
        bits += B64.indexOf(c).toString(2).padStart(6, '0');
    }
    let at = 0;
    const take = n => { const v = parseInt(bits.slice(at, at + n), 2); at += n; return v; };
    const letters = ( ) => String.fromCharCode(65 + take(6), 65 + take(6));
    const out = {};
    out.version = take(6); take(36); take(36);
    out.cmpId = take(12); out.cmpVersion = take(12); take(6);
    out.language = letters();
    out.vendorListVersion = take(12); out.policyVersion = take(6);
    out.serviceSpecific = take(1); take(1);
    out.specialFeatures = take(12); out.purposeConsents = take(24);
    out.purposeLegitimate = take(24); take(1);
    out.publisherCC = letters();
    return out;
};

describe('complianz-reject, their TCF mode', ( ) => {
    it('answers the refusal, and the call their stub parked', ( ) => {
        const w = bootTcf(reject);
        assert.equal(w.early.length, 1);
        const [ data, ok ] = w.early[0];
        assert.equal(ok, true);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.gdprApplies, true);
        assert.equal(data.cmpId, 332);
        assert.equal(data.publisherCC, 'DE');
        assert.equal(data.isServiceSpecific, false);
        assert.equal(typeof data.listenerId, 'number');
        assert.ok(Object.values(data.purpose.consents).every(v => v === false));
        let ping = null;
        w.__tcfapi('ping', 2, value => { ping = value; });
        assert.equal(ping.cmpId, 332);
        assert.equal(ping.gvlVersion, 149);
        assert.equal(ping.cmpStatus, 'loaded');
    });

    it('writes their identity into the string, as their build would', ( ) => {
        const w = bootTcf(reject);
        let data = null;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        assert.equal(data.addtlConsent, undefined);
        assert.equal(data.enableAdvertiserConsentMode, undefined);
        assert.equal(data.tcString.split('.').length, 3);
        assert.deepEqual(decodeCore(data.tcString), {
            version: 2, cmpId: 332, cmpVersion: 1, language: 'EN',
            vendorListVersion: 149, policyVersion: 5, serviceSpecific: 0,
            specialFeatures: 0, purposeConsents: 0, purposeLegitimate: 0,
            publisherCC: 'DE',
        });
    });

    it('follows their service-specific switch, and says AA with no country', ( ) => {
        const w = bootTcf(reject, {
            settings: 'window.cmplz_tcf = { isServiceSpecific: "1",' +
                ' publisherCountryCode: "Germany" };',
        });
        let data = null;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        assert.equal(data.isServiceSpecific, true);
        assert.equal(data.publisherCC, 'AA');
        const core = decodeCore(data.tcString);
        assert.equal(core.serviceSpecific, 1);
        assert.equal(core.publisherCC, 'AA');
        const bare = bootTcf(reject, { settings: '' });
        let none = null;
        bare.__tcfapi('getTCData', 2, value => { none = value; });
        assert.equal(none.publisherCC, 'AA');
    });

    // A visitor who once accepted has their string stored; their build reads
    // it back while the policy id matches, which this resource keeps.
    it('rewrites a stored acceptance to the refusal, and drops the AC string', ( ) => {
        const w = bootTcf(reject, { before: w_ => {
            w_.localStorage.setItem('cmplz_tcf_consent', 'CQaccepted.YAAAAAAAAAAA');
            w_.localStorage.setItem('cmplz_ac_string', '1~89.2008');
        } });
        let data = null;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        assert.equal(w.localStorage.getItem('cmplz_tcf_consent'), data.tcString);
        assert.equal(w.localStorage.getItem('cmplz_ac_string'), null);
    });

    it('makes no stored string where there was none', ( ) => {
        const w = bootTcf(reject);
        assert.equal(w.localStorage.getItem('cmplz_tcf_consent'), null);
    });

    it('leaves __tcfapi alone where the site has TCF off', ( ) => {
        let out;
        const w = boot(reject, {
            config: CONFIG + TCF_SETTINGS + TCF_STUB,
            before: w_ => { out = lines(w_); },
        });
        assert.equal(w.early.length, 0);
        assert.ok(Array.isArray(w.__tcfapi()), 'their stub is still there');
        assert.ok(out[0].includes('tcf=off'), out[0]);
    });

    it('leaves it to their build under accept', ( ) => {
        let out;
        const w = bootTcf(accept, { before: w_ => { out = lines(w_); } });
        assert.equal(w.early.length, 0);
        assert.ok(out[0].includes('tcf=left'), out[0]);
    });

    it('says it answered', ( ) => {
        let out;
        bootTcf(reject, { before: w_ => { out = lines(w_); } });
        assert.ok(out[0].includes('tcf=refused'), out[0]);
    });
});

/******************************************************************************/

// Their cmplz_get_cookie_domain: the domain only with root cookies on, and
// never a short or localhost one. Their PHP prints cookie_domain either way.
describe('complianz, where the record is scoped', ( ) => {
    const withDomain = (domain, root) => CONFIG.replace('cookie_domain: ""',
        'cookie_domain: "' + domain + '", set_cookies_on_root: "' + root + '"');
    // The jar is on the JSDOM, which boot() does not hand back.
    const bootDom = (which, options = {}) => runDom(
        which, options.url || URL, options.html || PAGE,
        w => {
            w.eval(options.config);
            if ( typeof options.before === 'function' ) { options.before(w); }
        }
    );
    const scope = (dom, url, name) => cookiesInJar(dom, url || URL, 'cmplz_' + name)
        .map(c => (c.hostOnly ? 'host:' : 'domain:') + c.domain + '=' + c.value);

    it('keeps it to the host where root cookies are off, domain or no', ( ) => {
        for ( const root of [ '', '0' ] ) {
            const dom = bootDom(reject, { config: withDomain('newdelhitimes.com', root) });
            assert.deepEqual(scope(dom, URL, 'marketing'),
                [ 'host:www.newdelhitimes.com=deny' ], 'root=' + root);
        }
    });

    it('scopes it to the domain where root cookies are on, as theirs does', ( ) => {
        for ( const root of [ '1', 1, true ] ) {
            const config = CONFIG.replace('cookie_domain: ""',
                'cookie_domain: "newdelhitimes.com", set_cookies_on_root: ' +
                JSON.stringify(root));
            const dom = bootDom(reject, { config });
            assert.deepEqual(scope(dom, URL, 'marketing'),
                [ 'domain:newdelhitimes.com=deny' ], 'root=' + root);
        }
    });

    it('keeps a short or localhost domain to the host, as theirs does', ( ) => {
        // Three characters is short to theirs; four is not.
        const short = bootDom(reject, { url: 'https://www.x.y/x',
            config: withDomain('x.y', '1') });
        assert.deepEqual(scope(short, 'https://www.x.y/x', 'marketing'),
            [ 'host:www.x.y=deny' ]);
        const four = bootDom(reject, { url: 'https://www.a.io/x',
            config: withDomain('a.io', '1') });
        assert.deepEqual(scope(four, 'https://www.a.io/x', 'marketing'),
            [ 'domain:a.io=deny' ]);
        const local = bootDom(reject, { url: 'https://www.localhost-shop.com/x',
            config: withDomain('localhost-shop.com', '1') });
        assert.deepEqual(scope(local, 'https://www.localhost-shop.com/x', 'marketing'),
            [ 'host:www.localhost-shop.com=deny' ]);
    });

    // Their own host-only allow, from before this was installed, is what their
    // server's $_COOKIE reads first. The refusal has to land on it.
    it('overwrites their own host-only allow rather than sitting beside it', ( ) => {
        const dom = bootDom(reject, {
            config: withDomain('newdelhitimes.com', '0'),
            before: w => {
                w.document.cookie = 'cmplz_marketing=allow;path=/';
                w.document.cookie = 'cmplz_statistics=allow;path=/';
            },
        });
        assert.deepEqual(scope(dom, URL, 'marketing'), [ 'host:www.newdelhitimes.com=deny' ]);
        assert.deepEqual(scope(dom, URL, 'statistics'), [ 'host:www.newdelhitimes.com=deny' ]);
        assert.equal(dom.window.cmplz_set_cookie('marketing', 'deny'), true);
        assert.equal(scope(dom, URL, 'marketing').length, 1);
    });
});

describe('complianz-accept', ( ) => {
    it('allows every category', ( ) => {
        const jar = cookies(boot(accept));
        for ( const name of [ 'functional', 'preferences', 'statistics', 'marketing' ] ) {
            assert.equal(jar.get('cmplz_' + name), 'allow', name);
        }
        assert.deepEqual(
            JSON.parse(decodeURIComponent(jar.get('cmplz_saved_categories'))),
            [ 'functional', 'preferences', 'statistics', 'marketing' ]
        );
    });

    it('frees a frame into its data-cmplz-target, with autoplay and lazy, as theirs', ( ) => {
        const w = boot(accept, { html: '<!doctype html><html><head></head><body>' +
            '<iframe id="t" data-category="marketing" data-cmplz-target="data-lazy-src"' +
            ' data-lazy-src="about:blank?autoplay=1" data-deferlazy="1"' +
            ' data-src-cmplz="https://www.youtube.com/embed/x?rel=0"></iframe>' +
            '<iframe id="h" data-category="marketing" data-cmplz-target="onload"' +
            ' data-src-cmplz="https://www.youtube.com/embed/y"></iframe>' +
            '<img id="i" data-category="marketing" data-deferlazy="1"' +
            ' data-src-cmplz="https://i.example/a.png">' +
            '</body></html>' });
        const t = w.document.getElementById('t');
        assert.equal(t.getAttribute('data-lazy-src'),
            'https://www.youtube.com/embed/x?rel=0&autoplay=1');
        assert.equal(t.getAttribute('src'), null);
        assert.equal(t.getAttribute('loading'), 'lazy');
        const h = w.document.getElementById('h');
        assert.equal(h.getAttribute('onload'), null, 'never a handler');
        assert.equal(h.getAttribute('src'), 'https://www.youtube.com/embed/y');
        assert.equal(w.document.getElementById('i').getAttribute('loading'), 'lazy');
    });

    it('releases a parked script the way theirs does', ( ) => {
        const w = boot(accept);
        const copies = w.document.querySelectorAll(
            'script[src="https://s.example/s.js"]'
        );
        assert.equal(copies.length, 1, 'a copy runs; the parked one cannot');
        assert.equal(copies[0].type, 'text/javascript');
        assert.ok(copies[0].classList.contains('cmplz-activated'));
    });

    it('carries the parked script attributes over, in its place', ( ) => {
        const w = boot(accept, { html: '<!doctype html><html><head></head><body>' +
            '<script id="s" nonce="n0nce" crossorigin="anonymous" type="text/plain"' +
            ' data-category="statistics" data-cmplz-src="https://s.example/s.js">' +
            '</script></body></html>', before: w_ => {
            // As a browser hides it once parsed: on the element, not the
            // attribute.
            const parked = w_.document.getElementById('s');
            parked.setAttribute('nonce', '');
            Object.defineProperty(parked, 'nonce', { value: 'n0nce' });
        } });
        const copy = w.document.getElementById('s');
        assert.equal(copy.getAttribute('src'), 'https://s.example/s.js');
        assert.equal(copy.getAttribute('nonce'), 'n0nce');
        assert.equal(copy.getAttribute('crossorigin'), 'anonymous');
        assert.equal(w.document.querySelectorAll('script[type="text/plain"]').length, 0);
    });

    it('frees only to a web address, as theirs', ( ) => {
        const w = boot(accept, { html: '<!doctype html><html><head></head><body>' +
            '<script id="d" type="text/plain" data-category="statistics"' +
            ' data-cmplz-src="data:text/javascript,1"></script>' +
            '<iframe id="j" data-category="marketing"' +
            ' data-src-cmplz=" javascript:alert(1)"></iframe>' +
            '<iframe id="r" data-category="marketing"' +
            ' data-src-cmplz="/embed/x"></iframe>' +
            '<link id="lj" rel="stylesheet" data-category="marketing" data-href=" javascript:alert(1)">' +
            '<link id="ld" rel="stylesheet" data-category="marketing" data-href="DATA:text/css,a{}">' +
            '<link id="lr" rel="stylesheet" data-category="marketing" data-href="/c.css">' +
            '</body></html>' });
        const doc = w.document;
        assert.equal(doc.querySelectorAll('script[src^="data:"]').length, 0);
        assert.equal(doc.getElementById('d').type, 'text/plain');
        assert.equal(doc.getElementById('j').getAttribute('src'), null);
        assert.equal(doc.getElementById('r').getAttribute('src'), '/embed/x');
        assert.equal(doc.getElementById('lj').getAttribute('href'), null);
        assert.equal(doc.getElementById('ld').getAttribute('href'), null);
        assert.equal(doc.getElementById('lr').getAttribute('href'), '/c.css');
    });

    // Their data-waitfor: a parked script held until one whose src - or,
    // inline, whose code - contains that text has loaded. Real (intercepted)
    // loads, the resource inline in <head>, the parked tags below it.
    const waiting = async (body, failing = '') => {
        const { JSDOM, VirtualConsole, requestInterceptor } = await import('jsdom');
        const loads = requestInterceptor(request => new Promise(resolve => {
            const name = request.url.split('/').pop();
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
            '</script><script>' + accept + '</script></head><body>' + body +
            '</body></html>', {
            url: URL, runScripts: 'dangerously',
            resources: { interceptors: [ loads ] },
            virtualConsole: new VirtualConsole(),
        });
        await settle(600);
        return dom.window;
    };
    const parkedSrc = (name, extra = '') =>
        '<script type="text/plain" data-category="statistics"' + extra +
        ' data-cmplz-src="https://s.example/' + name + '"></script>';
    const parkedCode = (name, extra = '') =>
        '<script type="text/plain" data-category="statistics"' + extra + '>' +
        '(window.ran = window.ran || []).push("' + name + '")</script>';

    it('holds a data-waitfor script until the one it names has loaded', async ( ) => {
        const w = await waiting(parkedCode('waits', ' data-waitfor="slow-lib"') +
            parkedCode('also waits', ' data-waitfor="slow-lib"') +
            parkedSrc('slow-lib.js') + parkedCode('free'));
        assert.deepEqual([ ...w.ran ], [ 'free', 'slow-lib.js', 'waits', 'also waits' ]);
    });

    it('holds one until an inline script naming it has run', async ( ) => {
        // Its own code names what it waits for, as a call to it would.
        const w = await waiting('<script type="text/plain" data-category="statistics"' +
            ' data-waitfor="initLib">window.initLib;' +
            ' (window.ran = window.ran || []).push("waits")</script>' +
            '<script type="text/plain" data-category="statistics">' +
            'window.initLib = 1; (window.ran = window.ran || []).push("lib")</script>');
        assert.deepEqual([ ...w.ran ], [ 'lib', 'waits' ]);
    });

    // Theirs waits for ever where the match fails to load or is not one it
    // frees; this does not hold a script back for nothing.
    it('runs one whose match failed, or that nothing it frees matches', async ( ) => {
        const w = await waiting(parkedCode('after failed', ' data-waitfor="slow-gone"') +
            parkedSrc('slow-gone.js') +
            parkedCode('no match', ' data-waitfor="not-here"') +
            // A functional tag is never freed here, so not waited for.
            parkedCode('functional', ' data-waitfor="fn-lib"') +
            '<script type="text/plain" data-category="functional"' +
            ' data-cmplz-src="https://s.example/fn-lib.js"></script>', 'slow-gone');
        assert.deepEqual([ ...w.ran ], [ 'no match', 'functional', 'after failed' ]);
    });

    it('releases a parked frame from their own attribute', ( ) => {
        const w = boot(accept);
        assert.equal(
            w.document.getElementById('embed').getAttribute('src'),
            'https://www.youtube.com/embed/x'
        );
    });

    it('leaves a functional tag alone, as theirs does', ( ) => {
        // Their cmplz_enable_category skips data-category="functional": it was
        // never parked for consent.
        const w = boot(accept);
        assert.equal(
            w.document.querySelectorAll('script[src="https://f.example/f.js"]').length,
            0
        );
    });

    it('takes their click-to-accept notice away', ( ) => {
        const w = boot(accept);
        assert.equal(
            w.document.querySelector('.cmplz-blocked-content-notice'), null
        );
    });

    it('records their services as consented', ( ) => {
        const jar = cookies(boot(accept));
        const map = JSON.parse(decodeURIComponent(jar.get('cmplz_consented_services')));
        assert.equal(map.facebook, true);
        assert.equal(map.youtube, true);
    });

    it('answers their surface the other way', ( ) => {
        const w = boot(accept);
        assert.equal(w.cmplz_has_consent('marketing'), true);
        assert.equal(w.cmplz_highest_accepted_category(), 'marketing');
        assert.equal(w.cmplz_is_service_denied('facebook'), false);
        assert.equal(w.cmplz_accept_all(), true);
        assert.equal(w.cmplz_deny_all(), false);
    });

    it('says what it did', ( ) => {
        let out;
        boot(accept, { before: w_ => { out = lines(w_); } });
        assert.ok(out[0].includes('categories=all'), out[0]);
        assert.ok(/revived=[1-9]/.test(out[0]), out[0]);
    });
});

/******************************************************************************/

describe('filters, complianz', ( ) => {
    it('matches the file under any plugins path, not a host', ( ) => {
        assert.match(
            filtersText,
            /\/wp-content\/plugins\/\*\/complianz\.min\.js\$script,redirect=complianz-reject\.js/
        );
    });

    it('keeps their TCF build out, and their stub in', ( ) => {
        const rule = '/wp-content/plugins/*/pro/tcf/build/index.js' +
            '$script,redirect=noopjs';
        assert.ok(filtersText.split('\n').includes(rule));
        assert.equal(/pro\/tcf-stub/.test(filtersText.split('\n')
            .filter(line => line.startsWith('!') === false).join('\n')), false);
    });

    it('says in the list that nothing in the record is hardcoded', ( ) => {
        assert.match(filtersText, /NOTHING IN THEIR RECORD CAN BE HARDCODED/);
        assert.match(filtersText, /AN EMPTY COOKIE CAN MEAN YES/);
    });
});

/******************************************************************************/

// A resource replacement runs where their script tag is, in <head>, at
// document_start - so nothing a page parks for them exists yet. Freeing
// parked tags therefore has to be a pass that runs again as the document
// arrives, and these pin both halves of that: the late tag is freed, and the
// pass does not answer its own work for ever.
describe('complianz, as the document arrives', ( ) => {
    const late = w => {
        const node = w.document.createElement('script');
        node.id = 'late';
        node.type = 'text/plain';
        node.setAttribute('data-category', 'statistics');
        node.setAttribute('data-src', 'https://l.example/l.js');
        w.document.body.append(node);
    };

    const freed = w =>
        w.document.querySelectorAll('script[src="https://l.example/l.js"]')
            .length;

    it('frees a tag added after it ran', async ( ) => {
        const w = boot(accept);
        await settle(40);
        late(w);
        await settle(200);
        assert.equal(freed(w), 1);
    });

    it('does not free its own work over and over', async ( ) => {
        const w = boot(accept);
        late(w);
        await settle(200);
        assert.equal(freed(w), 1);
        await settle(250);
        assert.equal(freed(w), 1);
    });

    it('the refusal leaves a late tag parked too', async ( ) => {
        const w = boot(reject);
        late(w);
        await settle(200);
        assert.equal(freed(w), 0);
        assert.equal(
            w.document.getElementById('late').getAttribute('type'),
            'text/plain'
        );
    });
});

/******************************************************************************/

// A characterisation test, not an endorsement: it says what the accept build
// does today on a tcf_active site, which is nothing, so that closing the gap has
// to be a decision somebody takes rather than something that drifts. See
// docs/complianz.md - their build cannot answer once the banner script is
// replaced, and the list keeps it out besides, so the stub's queue is left
// standing.
describe('complianz-accept, their TCF mode', ( ) => {
    it('leaves their __tcfapi alone, where the refusal takes it over', ( ) => {
        const theirs = bootTcf(accept);
        const ours = bootTcf(reject);
        // The refusal takes the stub's place and answers.
        let answered = null;
        ours.__tcfapi('getTCData', 2, (data, ok) => { answered = ok; });
        assert.equal(answered, true, 'the refusal did not answer getTCData');
        // The accept build does not, and their stub is still the one in place.
        let got = 'none';
        theirs.__tcfapi('getTCData', 2, (data, ok) => { got = String(ok); });
        assert.equal(got, 'none',
            'the accept build answered getTCData: ' + got);
    });

    it('carries no TCF layer at all, which is why', ( ) => {
        // Including the refusal here would answer an accept with a refusal,
        // which is worse than answering nothing; a grant mode is what it wants.
        assert.equal(/consentRRComplianzTcf\s*=/.test(accept), false,
            'the accept build now defines a TCF layer - update this test and ' +
            'docs/complianz.md, the gap is closed');
        assert.ok(/consentRRComplianzTcf/.test(reject),
            'the reject build lost its TCF layer');
    });
});
