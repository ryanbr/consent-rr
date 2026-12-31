/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import {
    filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';

const URL = 'https://www.jobscan.co/';

// Their entry, and the tags their auto-blocker parks: the real url in
// data-src, scripts typed text/plain, and the category list on the element.
const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="https://app.termly.io/resource-blocker/' +
    '64bc9ee4-ef55-4cbe-b0ae-78a06a508235?autoBlock=on"></script>' +
    '</head><body>' +
    '<script id="ess" type="text/plain" data-categories="essential"' +
    ' data-src="https://e.test/e.js" data-autoblocked="1"></script>' +
    '<script id="ads" type="text/plain" data-categories="advertising"' +
    ' data-src="https://a.test/a.js" data-autoblocked="1"></script>' +
    '<script id="both" type="text/plain" data-categories="essential,analytics"' +
    ' data-src="https://b.test/b.js" data-autoblocked="1"></script>' +
    '<iframe id="emb" data-categories="social_networking"' +
    ' data-src="https://s.test/s" style="display:none"></iframe>' +
    '<p id="content">x</p></body></html>';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('termly-reject.js');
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

const record = w => JSON.parse(
    w.localStorage.getItem('TERMLY_API_CACHE')
).TERMLY_COOKIE_CONSENT;

const node = (w, id) => w.document.getElementById(id);

/******************************************************************************/

describe('termly-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('termly-'));
        assert.deepEqual(names, [ 'termly-reject.js' ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.termly + "'"));
    });

    it('writes their refusal where they read it from', ( ) => {
        const w = boot().window;
        const entry = record(w);
        assert.equal(typeof entry.createdAt, 'number');
        // true is consented in their model - their own isAllDeclined() reads
        // every(c => c === essential || !state[c]) - so this is their OPT_IN
        // constant, which is the refusal.
        assert.deepEqual(plain(entry.value), {
            do_not_sell: true,
            advertising: false,
            analytics: false,
            essential: true,
            performance: false,
            social_networking: false,
            unclassified: false,
        });
    });

    it('keeps the rest of their cache, and the document version in it', ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem('TERMLY_API_CACHE', JSON.stringify({
                    SOMETHING_ELSE: { createdAt: 1, value: { keep: true } },
                    TERMLY_COOKIE_CONSENT: {
                        createdAt: 2,
                        value: { essential: true, analytics: true,
                            document_version_id: 7373 },
                    },
                }));
            },
        }).window;
        const cache = JSON.parse(w.localStorage.getItem('TERMLY_API_CACHE'));
        // Their writer merges, so the entries beside this one survive.
        assert.deepEqual(plain(cache.SOMETHING_ELSE.value), { keep: true });
        // And the version already recorded against the consent is carried.
        assert.equal(cache.TERMLY_COOKIE_CONSENT.value.document_version_id, 7373);
        // What the visitor had consented to is revoked.
        assert.equal(cache.TERMLY_COOKIE_CONSENT.value.analytics, false);
    });

    it('releases what they never block, and parks the rest', ( ) => {
        const w = boot().window;
        // Their release: the url back, a script retyped, the markers gone.
        assert.equal(node(w, 'ess').getAttribute('type'), 'text/javascript');
        assert.equal(node(w, 'ess').getAttribute('src'), 'https://e.test/e.js');
        assert.equal(node(w, 'ess').hasAttribute('data-src'), false);
        assert.equal(node(w, 'ess').hasAttribute('data-autoblocked'), false);
        // Still parked, and still holding its url out of reach.
        assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
        assert.equal(node(w, 'ads').hasAttribute('src'), false);
        assert.equal(node(w, 'ads').getAttribute('data-src'), 'https://a.test/a.js');
        assert.equal(node(w, 'emb').hasAttribute('src'), false);
    });

    it('releases a parked script only to a web address', ( ) => {
        // Their clone is retyped text/javascript, so whatever lands in its src
        // runs: a data: one there is code this origin executes, and their
        // blocker parks network tags. The same rule their data-href already
        // had, asked of a script's src too. An image keeps a data: one.
        const ess = 'data-categories="essential"';
        const w = boot({ html: '<!doctype html><html><head></head><body>' +
            '<script id="js" type="text/plain" ' + ess +
            ' data-src="javascript:window.pwned = 1"></script>' +
            '<script id="data" type="text/plain" ' + ess +
            ' data-src="data:text/javascript,window.pwned = 1"></script>' +
            '<script id="rel" type="text/plain" ' + ess +
            ' data-src="/t.js"></script>' +
            '<script id="abs" type="text/plain" ' + ess +
            ' data-src="https://t.test/t.js"></script>' +
            '<img id="gif" ' + ess +
            ' data-src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' +
            '</body></html>' }).window;
        // Neither goes live, and nothing of theirs ran.
        for ( const id of [ 'js', 'data' ] ) {
            assert.equal(node(w, id).hasAttribute('src'), false, id);
        }
        assert.equal(w.pwned, undefined);
        // A web address, or one relative to the page, is released as before.
        assert.equal(node(w, 'rel').getAttribute('src'), '/t.js');
        assert.equal(node(w, 'abs').getAttribute('src'), 'https://t.test/t.js');
        assert.equal(node(w, 'abs').getAttribute('type'), 'text/javascript');
        // And an image still takes a data: url, which is a real inline image.
        assert.equal(
            node(w, 'gif').getAttribute('src'),
            'data:image/gif;base64,R0lGODlhAQABAAAAACw='
        );
    });

    it('leaves a script parked whose own src is a data: url, and frees a web one', ( ) => {
        // One parked by hand, with only its type changed: the clone keeps
        // that src, and is retyped text/javascript, so it would run.
        const ess = 'data-categories="essential"';
        const w = boot({ html: '<!doctype html><html><head></head><body>' +
            '<script id="data" type="text/plain" ' + ess +
            ' src="data:text/javascript,window.pwned = 1"></script>' +
            '<script id="web" type="text/plain" ' + ess +
            ' src="https://t.test/t.js"></script>' +
            '</body></html>' }).window;
        assert.equal(node(w, 'data').getAttribute('type'), 'text/plain');
        assert.equal(w.pwned, undefined);
        assert.equal(node(w, 'web').getAttribute('type'), 'text/javascript');
        assert.equal(node(w, 'web').getAttribute('src'), 'https://t.test/t.js');
    });

    it('releases only a tag they park, still parked, as their gate does', ( ) => {
        const ess = 'data-categories="essential"';
        const w = boot({ html: '<!doctype html><html><head></head><body>' +
            '<a id="a" ' + ess + ' data-href="javascript:alert(1)">Read more</a>' +
            '<div id="div" ' + ess + ' data-src="https://d.test/d"></div>' +
            '<iframe id="ifr" ' + ess + ' data-src="https://f.test/f"></iframe>' +
            '<iframe id="kept" ' + ess + ' src="about:blank" data-src="https://k.test/k"></iframe>' +
            '<iframe id="bare" ' + ess + ' style="display:none"></iframe>' +
            '<img id="img" ' + ess + ' data-src="https://i.test/i.png">' +
            '<embed id="emb" ' + ess + ' data-src="https://m.test/m">' +
            '<object id="obj" ' + ess + ' data-src="https://o.test/o"></object>' +
            '<link id="css" rel="stylesheet" ' + ess + ' data-href="https://c.test/c.css">' +
            '<link id="cssj" rel="stylesheet" ' + ess + ' data-href=" JAVA&#9;SCRIPT:alert(1)">' +
            '<link id="cssd" rel="stylesheet" ' + ess + ' data-href="data:text/css,a{}">' +
            '<link id="cssr" rel="stylesheet" ' + ess + ' data-href="/c.css">' +
            '<script id="typed" type="text/javascript" ' + ess +
            ' data-src="https://t.test/t.js"></script>' +
            '</body></html>' }).window;
        // Never theirs to release: the link stays dead, its url still parked.
        assert.equal(node(w, 'a').hasAttribute('href'), false);
        assert.equal(node(w, 'a').getAttribute('data-href'), 'javascript:alert(1)');
        assert.equal(node(w, 'div').hasAttribute('src'), false);
        // Theirs, parked: released.
        assert.equal(node(w, 'ifr').getAttribute('src'), 'https://f.test/f');
        assert.equal(node(w, 'img').getAttribute('src'), 'https://i.test/i.png');
        assert.equal(node(w, 'emb').getAttribute('src'), 'https://m.test/m');
        assert.equal(node(w, 'obj').getAttribute('src'), 'https://o.test/o');
        assert.equal(node(w, 'css').getAttribute('href'), 'https://c.test/c.css');
        // A link freed to a web address only, or one relative to the page.
        assert.equal(node(w, 'cssj').hasAttribute('href'), false);
        assert.equal(node(w, 'cssd').hasAttribute('href'), false);
        assert.equal(node(w, 'cssr').getAttribute('href'), '/c.css');
        // Theirs, but not parked: a src already there, a script not text/plain.
        assert.equal(node(w, 'kept').getAttribute('src'), 'about:blank');
        assert.equal(node(w, 'bare').style.display, 'none', 'nothing parked, so not shown');
        assert.equal(node(w, 'typed').hasAttribute('src'), false);
    });

    it('releases an element naming essential among others, as theirs does',
        ( ) => {
            // Their filter is some(), not every(), so a tag marked
            // essential,analytics goes in on their essentials path too. That
            // is their behaviour rather than a choice made here.
            const w = boot().window;
            assert.equal(node(w, 'both').getAttribute('src'), 'https://b.test/b.js');
            assert.equal(node(w, 'both').getAttribute('type'), 'text/javascript');
        }
    );

    it('sends their denied consent mode, the way their gtag sends it', ( ) => {
        const w = boot().window;
        const entries = Array.from(w.dataLayer);
        // The arguments object, not an array of it, for the gtag calls.
        assert.equal(Array.isArray(entries[0]), false);
        assert.deepEqual(plain(Array.from(entries[0])),
            [ 'set', 'developer_id.dNzg2MD', true ]);
        assert.deepEqual(plain(Array.from(entries[1])), [
            'consent', 'default', {
                ad_personalization: 'denied',
                ad_storage: 'denied',
                ad_user_data: 'denied',
                analytics_storage: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                // Theirs grants this one alone, because it maps to the
                // category they never block.
                security_storage: 'granted',
                social_storage: 'denied',
                unclassified_storage: 'denied',
            },
        ]);
        // Then the two events theirs pushes after a decision.
        assert.deepEqual(plain(entries[2]), {
            event: 'userPrefUpdate',
            cookiesAccepted: [ 'essential' ],
            termlyConsentSettings: plain(record(w).value),
        });
        assert.deepEqual(plain(entries[3]), { event: 'Termly.consentSaveDone' });
    });

    it('sends nothing to the data layer where the page forbids it', ( ) => {
        let out;
        const w = boot({
            before: w_ => {
                out = lines(w_);
                w_.eval('window.TERMLY_FORCE_DISABLE_GCM = true;');
            },
        }).window;
        // Their own switch, which this honours.
        assert.equal(w.dataLayer, undefined);
        assert.ok(out[0].includes(' gcm=disabled'), out[0]);
    });

    it('answers the API a page calls, with the refusal', ( ) => {
        const w = boot().window;
        assert.equal(typeof w.Termly, 'object');
        assert.deepEqual(plain(w.Termly.getConsentState()), plain(record(w).value));
        assert.equal(w.Termly.isGCMConsentLate(), false);
        assert.equal(w.Termly.checkConsentLoadOrder(), undefined);
    });

    it('grants nothing when the page calls consentAll', async ( ) => {
        const w = boot().window;
        // Theirs grants every category. This one cannot - not in what it
        // stored, and not in what it answers afterwards either.
        await w.Termly.consentAll();
        assert.equal(record(w).value.advertising, false);
        assert.equal(w.Termly.getConsentState().advertising, false);
        assert.equal(w.Termly.getConsentState().analytics, false);
        assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
        // And a listener registered after it still hears a refusal.
        w.eval('window.__after = [];' +
            'window.Termly.on("consent", function(d) {' +
            ' window.__after.push(d.consentState.advertising); });');
        await settle(0);
        assert.deepEqual(plain(w.__after), [ false ]);
    });

    it('answers a consent listener registered after the fact', async ( ) => {
        const w = boot().window;
        w.eval('window.__seen = [];' +
            'window.Termly.on("consent", function(detail) {' +
            ' window.__seen.push([ detail.consentState.essential,' +
            '  detail.consentState.advertising ]); });');
        // The event has already happened, so a listener arriving later is
        // answered rather than left waiting for one that will not come again.
        await settle(50);
        assert.deepEqual(plain(w.__seen), [ [ true, false ] ]);
        w.eval('window.Termly.off("consent", function(){});');
    });

    // Their categories is the list of consented names; the state object
    // is consentState beside it. A page written for theirs asks the list.
    it('hands a consent listener their list of consented names', async ( ) => {
        const w = boot().window;
        w.eval('window.__seen = [];' +
            'window.Termly.on("consent", function(detail) {' +
            ' window.__seen.push(detail.categories.includes("analytics"),' +
            '  detail.categories.includes("essential")); });');
        await settle(50);
        assert.deepEqual(plain(w.__seen), [ false, true ]);
    });

    // Their emitter's other event, which a page may wait on.
    it('answers an initialized listener, without guessing their geo', async ( ) => {
        const w = boot().window;
        w.eval('window.__init = [];' +
            'window.Termly.on("initialized", function(detail) {' +
            ' window.__init.push(detail); });');
        await settle(0);
        assert.equal(w.__init.length, 1);
        const detail = w.__init[0];
        assert.deepEqual(plain(detail.location), {});
        assert.deepEqual(plain(detail.region_settings), {});
        assert.equal(detail.location.country, undefined);
        assert.ok('website_last_modified_at' in detail, 'their keys');
    });

    // Their emitter knows consent and initialized, and nothing else.
    it('answers no event name of its own invention', async ( ) => {
        const w = boot().window;
        w.eval('window.__other = [];' +
            'window.Termly.on("banner", function(d) { window.__other.push(d); });');
        await settle(0);
        assert.equal(w.__other.length, 0);
    });

    // Theirs never calls a listener while it is being registered, so a page
    // may register one and only then set up what it reads.
    it('answers a late listener after the page script, not inside on()', async ( ) => {
        const w = boot().window;
        w.eval('window.__got = null;' +
            'Termly.on("consent", handler);' +
            'const config = { name: "site" };' +
            'function handler(d) { window.__got = config.name + ":" + d.categories; }');
        await settle(50);
        assert.equal(w.__got, 'site:essential');
    });

    it('does not answer a listener taken off before the answer', async ( ) => {
        const w = boot().window;
        w.eval('window.__n = 0; var f = function() { window.__n += 1; };' +
            'Termly.on("consent", f); Termly.off("consent", f);');
        await settle(0);
        assert.equal(w.__n, 0);
    });

    it('calls the whitelist hook a page may define', async ( ) => {
        const seen = [];
        boot({
            before: w_ => {
                w_.__seen = seen;
                w_.eval('window.getUpdatedCookieWhitelistByTermly =' +
                    ' function(arg) { window.__seen.push(arg.categories); };');
            },
        });
        await settle(50);
        assert.equal(seen.length, 1);
        assert.deepEqual(plain(seen[0]), [ 'essential' ]);
    });

    it('adds no TCF api where the page shows no sign of one', ( ) => {
        let out;
        const w = boot({ before: w_ => { out = lines(w_); } }).window;
        // Whether a tenant has that framework on is in the configuration this
        // replaced, so a page with neither stub nor locator gets nothing.
        assert.equal(w.__tcfapi, undefined);
        assert.ok(out[0].includes(' tcf=off'), out[0]);
    });

    it('answers a TCF stub the way their own disabled CMP does', ( ) => {
        let out;
        const w = boot({
            before: w_ => {
                out = lines(w_);
                w_.eval('window.__tcfapi = function(cmd, v, cb) {' +
                    ' if ( cmd === "ping" ) { cb({ gdprApplies: true }); } };');
            },
        }).window;
        assert.ok(out[0].includes(' tcf=disabled/stub'), out[0]);
        let ping;
        w.__tcfapi('ping', 2, data => { ping = data; });
        // Theirs, field for field: an error rather than a string invented for
        // a framework this tenant may not even have enabled.
        assert.equal(ping.cmpId, 412);
        assert.equal(ping.cmpVersion, 1);
        assert.equal(ping.cmpStatus, 'error');
        assert.equal(ping.cmpLoaded, false);
        assert.equal(ping.displayStatus, 'disabled');
        // And whatever the page's own stub had said about GDPR is kept.
        assert.equal(ping.gdprApplies, true);
        let other;
        w.__tcfapi('getTCData', 2, (data, ok) => { other = [ data, ok ]; });
        assert.deepEqual(plain(other), [ null, false ]);
    });

    it('does nothing the second time it is injected', ( ) => {
        const w = boot().window;
        const stored = w.localStorage.getItem('TERMLY_API_CACHE');
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.localStorage.getItem('TERMLY_API_CACHE'), stored);
        assert.equal(w.dataLayer.length, pushes);
    });

    it('says on the console what it did', ( ) => {
        let out;
        boot({ before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.equal(
            out[0],
            '[consent-rr] termly-reject ' + versions.termly +
            ' consented=essential' +
            ' denied=advertising,analytics,performance,social_networking,unclassified' +
            ' dns=true gcm=denied freed=2 api=ready tcf=off wp=waiting cache=written'
        );
    });

    it('refuses the same with GPC on, which changes only their side', ( ) => {
        const w = boot({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true, configurable: true,
                });
            },
        }).window;
        // Their own code reads the signal: in a region where their CMP is off
        // it releases essentials only and forces denied consent-mode defaults,
        // which is what this does with or without it.
        assert.deepEqual(plain(record(w).value.advertising), false);
        assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
    });
});

/******************************************************************************/

describe('termly-reject, their WordPress Consent API bridge', ( ) => {
    const THEIRS = [
        [ 'marketing', 'deny' ],
        [ 'statistics', 'deny' ],
        [ 'statistics-anonymous', 'deny' ],
        [ 'functional', 'allow' ],
        [ 'preferences', 'deny' ],
        [ 'marketing', 'deny' ],
    ];
    // wp-consent-api.js, as WordPress enqueues it: in the footer, and its
    // first statement the assignment the resource watches for.
    const WP_API = '<script>' +
        'window.wp_fallback_consent_type = "optin";' +
        'function wp_set_consent(name, value) { window.__wp.push([ name, value ]); }' +
        '</script>';
    const page = footer => '<!doctype html><html><head>' +
        '<script>window.__wp = [];</script>' +
        '<script>' + reject + '</script></head><body><p>x</p>' +
        footer + '</body></html>';
    const open = footer => new JSDOM(page(footer), {
        url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    }).window;

    it('says optin, at the document, as their file does', ( ) => {
        const w = open('');
        assert.equal(w.wp_consent_type, 'optin');
    });

    it('fires wp_consent_type_defined at the document', ( ) => {
        const w = new JSDOM('<!doctype html><html><head><script>' +
            'window.__heard = []; document.addEventListener(' +
            '"wp_consent_type_defined", function() { window.__heard.push(1); });' +
            '</script><script>' + reject + '</script></head><body></body></html>',
            { url: URL, runScripts: 'dangerously',
                virtualConsole: new VirtualConsole() }).window;
        assert.equal(w.__heard.length, 1);
    });

    // A plugin right behind the API in the footer asks before
    // DOMContentLoaded, so the calls have to be in by then.
    it('tells the API their mapping when it arrives in the footer', async ( ) => {
        const w = open(WP_API +
            '<script>window.__atPlugin = window.__wp.length;</script>');
        assert.equal(w.__atPlugin, THEIRS.length, 'in before the next script');
        await settle(50);
        assert.deepEqual(plain(w.__wp), THEIRS);
        assert.equal(w.wp_fallback_consent_type, 'optin', 'their value stands');
    });

    it('tells an API already there at once, and only once', async ( ) => {
        const w = new JSDOM('<!doctype html><html><head>' +
            '<script>window.__wp = [];</script>' + WP_API +
            '<script>' + reject + '</script></head><body></body></html>',
            { url: URL, runScripts: 'dangerously',
                virtualConsole: new VirtualConsole() }).window;
        await settle(50);
        assert.deepEqual(plain(w.__wp), THEIRS);
    });

    it('gives the window back where the site has no API', async ( ) => {
        const w = open('');
        await settle(50);
        assert.equal(Object.getOwnPropertyDescriptor(w, 'wp_fallback_consent_type'),
            undefined);
    });
});

/******************************************************************************/

describe('filters, termly', ( ) => {
    it('replaces both their installs and leaves their documents alone', ( ) => {
        const active = filtersText.split('\n')
            .filter(line => line !== '' && line.startsWith('!') === false)
            .filter(line => line.includes('termly'));
        assert.deepEqual(active, [
            '||app.termly.io/resource-blocker/$script,redirect=termly-reject.js',
            '||app.termly.io/embed.min.js$script,redirect=termly-reject.js',
        ]);
    });

    it('matches both their installs, and not their documents', ( ) => {
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('||') && line.includes('termly'));
        const uuid = '64bc9ee4-ef55-4cbe-b0ae-78a06a508235';
        for ( const url of [
            'https://app.termly.io/resource-blocker/' + uuid + '?autoBlock=on',
            // A group of sites sharing one consent passes its origin along.
            'https://app.termly.io/resource-blocker/' + uuid +
                '?autoBlock=on&masterConsentsOrigin=https://www.jobscan.co',
        ] ) {
            assert.ok(rules.some(r => matches(r, url)), 'no rule matches ' + url);
        }
        // Their older install, the same CMP bundle under another name.
        assert.ok(rules.some(r =>
            matches(r, 'https://app.termly.io/embed.min.js')));
        // Their documents are content a visitor asked for, not consent
        // machinery.
        for ( const rule of rules ) {
            for ( const url of [
                'https://app.termly.io/embed-policy.min.js',
                'https://app.termly.io/document/privacy-policy/' + uuid,
            ] ) {
                assert.equal(matches(rule, url), false, rule + ' ' + url);
            }
        }
    });
});

/******************************************************************************/

// A resource replacement runs where their script tag is, in <head>, at
// document_start - so nothing a page parks for them exists yet. Freeing
// parked tags therefore has to be a pass that runs again as the document
// arrives, and these pin both halves of that: the late tag is freed, and the
// pass does not answer its own work for ever.
describe('termly, as the document arrives', ( ) => {
    const late = dom => {
        const node = dom.window.document.createElement('script');
        node.id = 'late';
        node.type = 'text/plain';
        node.setAttribute('data-categories', 'essential');
        node.setAttribute('data-src', 'https://l.test/l.js');
        node.setAttribute('data-autoblocked', '1');
        dom.window.document.body.append(node);
    };

    const freed = dom =>
        dom.window.document
            .querySelectorAll('script[src="https://l.test/l.js"]').length;

    it('frees a tag added after it ran', async ( ) => {
        const dom = boot();
        await settle(40);
        late(dom);
        await settle(200);
        assert.equal(freed(dom), 1);
    });

    // The clone keeps data-categories, so it matches the selector too, and
    // only this resource's own memory of what it released stops a second pass.
    it('does not free its own work over and over', async ( ) => {
        const dom = boot();
        late(dom);
        await settle(200);
        assert.equal(freed(dom), 1);
        await settle(250);
        assert.equal(freed(dom), 1);
    });

    it('leaves a late tag of another category parked', async ( ) => {
        const dom = boot();
        const node = dom.window.document.createElement('script');
        node.id = 'ads-late';
        node.type = 'text/plain';
        node.setAttribute('data-categories', 'advertising');
        node.setAttribute('data-src', 'https://a.test/late.js');
        node.setAttribute('data-autoblocked', '1');
        dom.window.document.body.append(node);
        await settle(200);
        assert.equal(
            dom.window.document.getElementById('ads-late')
                .getAttribute('type'),
            'text/plain'
        );
    });
});

/******************************************************************************/

// Their boot waits for the document to be interactive. This one is in the
// head, as their tag is, and the page's own code is in the body below it.
describe('termly-reject, as a page meets it', ( ) => {
    const open = (head, body) => new JSDOM('<!doctype html><html><head>' +
        head + '<script>' + reject + '</script></head><body>' + body +
        '<p id="late">x</p></body></html>',
    { url: URL, runScripts: 'dangerously',
        virtualConsole: new VirtualConsole() }).window;

    it('calls a whitelist hook the page defines in the body', async ( ) => {
        const w = open('', '<script>window.__hook = [];' +
            'window.getUpdatedCookieWhitelistByTermly = function(arg) {' +
            ' window.__hook.push(arg.categories); };</script>');
        await settle(50);
        assert.deepEqual(plain(w.__hook), [ [ 'essential' ] ]);
    });

    it('calls a hook defined before it once, and not at document_start', async ( ) => {
        const w = open('<script>window.__hook = [];' +
            'window.getUpdatedCookieWhitelistByTermly = function(arg) {' +
            ' window.__hook.push(document.getElementById("late") !== null); };' +
            '</script>', '');
        assert.deepEqual(plain(w.__hook), [], 'nothing while the head loads');
        await settle(50);
        assert.deepEqual(plain(w.__hook), [ true ]);
    });

    it('answers listeners registered while loading once the body is there', async ( ) => {
        const w = open('', '<script>window.__got = [];</script>' +
            '<script>' +
            'Termly.on("initialized", function() {' +
            ' window.__got.push("initialized:" + !!document.getElementById("late")); });' +
            'Termly.on("consent", function(d) {' +
            ' window.__got.push("consent:" + !!document.getElementById("late") +' +
            ' ":" + d.categories); });' +
            '</script>');
        await settle(50);
        assert.deepEqual(plain(w.__got),
            [ 'initialized:true', 'consent:true:essential' ]);
    });

    it('answers a consent listener added between their two moments once', async ( ) => {
        const w = open('', '<script>window.__n = 0;' +
            'Termly.on("initialized", function() {' +
            ' Termly.on("consent", function() { window.__n += 1; }); });' +
            '</script>');
        await settle(50);
        assert.equal(w.__n, 1);
    });

    it('dispatches termlyConsent at the document, with the released list', async ( ) => {
        const w = open('<script>window.__doc = []; window.__win = 0;' +
            'document.addEventListener("termlyConsent", function(e) {' +
            ' window.__doc.push(e.detail); });' +
            'window.addEventListener("termlyConsent", function() {' +
            ' window.__win += 1; });</script>', '');
        await settle(50);
        assert.deepEqual(plain(w.__doc), [ [ 'essential' ] ]);
        // Not bubbling, as theirs is not: the window hears nothing.
        assert.equal(w.__win, 0);
    });

    it('dispatches onWidgetLoadComplete at the window', async ( ) => {
        const w = open('<script>window.__win = 0; window.__doc = 0;' +
            'window.addEventListener("onWidgetLoadComplete", function() {' +
            ' window.__win += 1; });' +
            'document.addEventListener("onWidgetLoadComplete", function() {' +
            ' window.__doc += 1; });</script>', '');
        await settle(50);
        assert.equal(w.__win, 1);
        assert.equal(w.__doc, 0);
    });

    it('fires in their order: initialized, termlyConsent, the window event, then consent',
        async ( ) => {
            const w = open('', '<script>window.__order = [];' +
                'Termly.on("initialized", function() { __order.push("initialized"); });' +
                'Termly.on("consent", function() { __order.push("consent"); });' +
                'document.addEventListener("termlyConsent", function() {' +
                ' __order.push("termlyConsent"); });' +
                'window.addEventListener("onWidgetLoadComplete", function() {' +
                ' __order.push("onWidgetLoadComplete"); });' +
                'window.getUpdatedCookieWhitelistByTermly = function() {' +
                ' __order.push("hook"); };</script>');
            await settle(50);
            assert.deepEqual(plain(w.__order), [ 'initialized', 'termlyConsent',
                'onWidgetLoadComplete', 'hook', 'consent' ]);
        }
    );

    // jsdom parses a whole page inside its constructor, so a microtask queued
    // in the head runs after the body exists there and cannot show that this
    // waits. A page still loading can: nothing is answered until it is not.
    // One gap this cannot close: jsdom flips readyState from Node's nextTick
    // queue, which drains before promise microtasks, so here a microtask
    // queued at boot already lands after interactive - in a browser it would
    // run while the head is still loading. Answering at boot itself is caught.
    it('answers nothing while the document is still loading', async ( ) => {
        const w = boot({
            before: w_ => {
                // Registered before the resource's own, so this runs first at
                // the moment the document turns interactive.
                w_.eval('window.__got = []; window.__doc = 0;' +
                    'window.__atInteractive = null;' +
                    'document.addEventListener("readystatechange", function() {' +
                    ' if (document.readyState === "interactive")' +
                    '  window.__atInteractive = __got.length + __doc; });');
            },
        }).window;
        assert.equal(w.document.readyState, 'loading');
        w.eval('Termly.on("initialized", function() { __got.push("initialized"); });' +
            'document.addEventListener("termlyConsent", function() { __doc += 1; });');
        await settle(50);
        assert.equal(w.__atInteractive, 0, 'nothing before interactive');
        assert.deepEqual(plain(w.__got), [ 'initialized' ]);
        assert.equal(w.__doc, 1);
    });

    it('fires them where it is injected after the page loaded', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>',
            { url: URL, runScripts: 'outside-only',
                virtualConsole: new VirtualConsole() });
        const w = dom.window;
        await settle(50);
        assert.equal(w.document.readyState, 'complete');
        w.eval('window.__doc = 0; document.addEventListener("termlyConsent",' +
            ' function() { window.__doc += 1; });');
        w.eval(reject);
        await settle(50);
        assert.equal(w.__doc, 1);
    });

    it('lets a Consent Preferences link call displayPreferenceModal', ( ) => {
        const w = open('', '<a id="prefs" href="#"' +
            ' onclick="displayPreferenceModal(); window.__clicked = true;' +
            ' return false;">Consent Preferences</a>');
        w.document.getElementById('prefs').click();
        assert.equal(w.__clicked, true);
    });

    it('keeps a displayPreferenceModal the page already has', ( ) => {
        const w = open('<script>window.__own = function() {};' +
            'window.displayPreferenceModal = window.__own;</script>', '');
        assert.equal(w.displayPreferenceModal, w.__own);
    });

    it('sets their load guard, so a copy of theirs stops at its own check', ( ) => {
        const w = open('', '<script>window.__stopped = false; try {' +
            ' if (window.TERMLY_RESOURCE_BLOCKER_LOADED) throw new Error("loaded");' +
            '} catch (e) { window.__stopped = true; }</script>');
        assert.equal(w.TERMLY_RESOURCE_BLOCKER_LOADED, true);
        assert.equal(w.__stopped, true);
    });
});

/******************************************************************************/

describe('termly-reject, a captcha', ( ) => {
    // As a page meets it: the resource in <head> where their tag is, the
    // parked tags in the body below, filed as a site's scan files them.
    const open_ = ( ) => new Promise(resolve => {
        const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
            '<script>' + reject + '</script>' +
            '</head><body><form>' +
            '<script id="hcap" type="text/plain" data-categories="advertising"' +
            ' data-src="https://js.hcaptcha.com/1/api.js" data-autoblocked="1"></script>' +
            '<script id="turn" type="text/plain" data-categories="unclassified"' +
            ' data-src="https://challenges.cloudflare.com/turnstile/v0/api.js"' +
            ' data-autoblocked="1"></script>' +
            '<script id="mt" type="text/plain" data-categories="analytics"' +
            ' src="https://service.mtcaptcha.com/mtcv1/client/mtcaptcha.min.js"></script>' +
            '<script id="ads" type="text/plain" data-categories="advertising"' +
            ' data-src="https://a.test/a.js" data-autoblocked="1"></script>' +
            '<script id="query" type="text/plain" data-categories="analytics"' +
            ' data-src="https://t.test/t.js?from=captcha" data-autoblocked="1"></script>' +
            '</form></body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        dom.window.addEventListener('load', ( ) => resolve(dom.window));
    });

    it('is a web address: javascript: naming one in its path stays parked', ( ) => {
        const w = boot({ html: '<!doctype html><html><head></head><body>' +
            '<iframe id="cap" data-categories="advertising"' +
            ' data-src="https://challenges.cloudflare.com/turnstile/x"></iframe>' +
            '<iframe id="js" data-categories="advertising"' +
            ' data-src="javascript:alert(1)//captcha"></iframe>' +
            '<iframe id="http" data-categories="advertising"' +
            ' data-src="http://www.google.com/recaptcha/api2/anchor"></iframe>' +
            '</body></html>' }).window;
        assert.equal(node(w, 'cap').getAttribute('src'),
            'https://challenges.cloudflare.com/turnstile/x');
        assert.equal(node(w, 'js').hasAttribute('src'), false);
        assert.equal(node(w, 'http').getAttribute('src'),
            'http://www.google.com/recaptcha/api2/anchor', 'http is a web address');
    });

    it('is released whatever category it was parked under, and nothing else is', async ( ) => {
        const w = await open_();
        try {
            const src = url => w.document.querySelector('script[src="' + url + '"]');
            assert.equal(src('https://js.hcaptcha.com/1/api.js').type, 'text/javascript');
            assert.equal(
                src('https://challenges.cloudflare.com/turnstile/v0/api.js').type,
                'text/javascript');
            assert.equal(
                src('https://service.mtcaptcha.com/mtcv1/client/mtcaptcha.min.js').type,
                'text/javascript', 'parked with its src, only retyped');
            assert.equal(node(w, 'ads').getAttribute('type'), 'text/plain');
            assert.equal(node(w, 'ads').hasAttribute('src'), false);
            assert.equal(node(w, 'query').getAttribute('type'), 'text/plain',
                'a query naming a captcha is not one');
            assert.deepEqual(plain(record(w).value).advertising, false);
        } finally {
            w.close();
        }
    });
});
