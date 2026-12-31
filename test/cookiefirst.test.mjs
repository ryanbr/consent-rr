/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    CookieFirst, consent.cookiefirst.com.

    The oracle was their own banner, 3.0.37, run in Chrome against one live
    tenant's settings file, with their Reject all and Accept all clicked, the
    next page loaded, and stored records handed back to it - this resource's
    own among them, which it took without a banner. What it wrote, sent and
    freed is pinned below. Their files are not kept here: see
    docs/cookiefirst.md for how to run it again.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { cookies, cookiesInJar, runDom, settle, versions } from './helpers.mjs';
import { loadResources } from './helpers.mjs';

const URL_PAGE = 'https://aboutgjirafa.com/';
const PAGE = '<!DOCTYPE html><html lang="en"><head></head><body><p>x</p></body></html>';
const VERSION = '7b19df70-bf0c-48d7-9146-a6e9419695b0';

let reject;
let unblock;

before(async ( ) => {
    const all = await loadResources();
    reject = all.get('cookiefirst-reject.js');
    unblock = all.get('cookiefirst-reject-unblock.js');
});

// Out of the page's realm, so strict equality compares values.
const plain = value => JSON.parse(JSON.stringify(value));

const record = w => JSON.parse(decodeURIComponent(
    cookies(w).get('cookiefirst-consent')));

// The tenant's settings file as theirs sets it, trimmed to what is read.
const settingsTag = (config = {}, integration = {}) =>
    '<script>window.__COOKIE_BANNER_SETTINGS__ = ' + JSON.stringify({
        autoblock: [],
        integration: Object.assign({ dataLayer: 'dataLayer' }, integration),
        widgetConfig: Object.assign({
            version: VERSION,
            consentLifetime: 31104000,
            googleConsentModeEnabled: true,
            disableGCMUpdateEvents: false,
            scripts: [ {
                id: 'cf', name: 'CookieFirst', categories: [ 'necessary' ],
                consent_key: 'cookiefirst', integration: null, content: '',
            } ],
        }, config),
    }).replace(/<\//g, '<\\/') + ';</' + 'script>';

// The page as uBO serves it: the resource where their tag is, run as the
// document is parsed, with whatever the page has below it.
const page = (code, body = '', options = {}) => {
    const said = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('info', m => said.push(String(m)));
    virtualConsole.on('jsdomError', e => said.push('threw: ' + e.message));
    const dom = new JSDOM(
        '<!DOCTYPE html><html lang="en"><head>' +
        (options.head || '') +
        '<script>' + code + '</' + 'script>' +
        '</head><body>' + body + '</body></html>',
        {
            url: options.url || URL_PAGE, runScripts: 'dangerously',
            virtualConsole,
            beforeParse: options.beforeParse,
        }
    );
    dom.window.said = said;
    return dom.window;
};

const ran = (name, attributes) =>
    '<script ' + attributes + '>(window.ran = window.ran || []).push("' +
    name + '")</' + 'script>';

/******************************************************************************/

describe('their record', ( ) => {
    it('is their own Reject all, key for key, in the cookie and in localStorage', ( ) => {
        const before = Math.round(Date.now() / 1000);
        const w = runDom(reject, URL_PAGE, PAGE).window;
        const r = record(w);
        assert.deepEqual(Object.keys(r), [
            'necessary', 'performance', 'functional', 'advertising',
            'timestamp', 'type',
        ]);
        assert.deepEqual(r, Object.assign({
            necessary: true, performance: false, functional: false,
            advertising: false,
        }, { timestamp: r.timestamp, type: 'category' }));
        // Unix seconds, as theirs.
        assert.ok(r.timestamp >= before && r.timestamp <= before + 1, String(r.timestamp));
        assert.deepEqual(JSON.parse(w.localStorage.getItem('cookiefirst-consent')), r);
    });

    it('is stored as theirs is: host-only, 360 days, Path=/, Lax, Secure', ( ) => {
        const dom = runDom(reject, URL_PAGE, PAGE);
        const [ c ] = cookiesInJar(dom, URL_PAGE, 'cookiefirst-consent');
        assert.equal(c.path, '/');
        assert.equal(c.sameSite, 'lax');
        assert.equal(c.secure, true);
        assert.equal(c.hostOnly, true);
        const days = (c.expires.getTime() - Date.now()) / 864e5;
        // Seconds rounded, as theirs: up to half a second past.
        assert.ok(days > 359.9 && days < 360.0001, String(days));
        assert.ok(c.value.startsWith('%7B%22necessary%22%3Atrue'), c.value);
    });

    it('carries no Secure flag on http', ( ) => {
        const url = 'http://aboutgjirafa.com/';
        const dom = runDom(reject, url, PAGE);
        assert.equal(cookiesInJar(dom, url, 'cookiefirst-consent')[0].secure, false);
    });

    it('takes the tenant\'s version and lifetime where their settings file ran', ( ) => {
        const w = page(reject, '', { head: settingsTag({ consentLifetime: 86400 }) });
        assert.equal(record(w).version, VERSION);
        const dom = new JSDOM('', { url: URL_PAGE });
        void dom;
        const w2 = runDom(reject, URL_PAGE, PAGE, win => {
            win.__COOKIE_BANNER_SETTINGS__ = { widgetConfig: { consentLifetime: 86400 } };
        });
        const [ c ] = cookiesInJar(w2, URL_PAGE, 'cookiefirst-consent');
        const days = (c.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 0.99 && days < 1.0001, String(days));
    });

    // Their gate re-asks once the timestamp is older than consentLifetime,
    // and a tenant's reconsent setting re-asks a refusal days after it.
    it('replaces an old timestamp and an acceptance, and keeps their version', ( ) => {
        const old = { necessary: true, performance: true, functional: true,
            advertising: true, timestamp: 1000, type: 'category', version: 'v1' };
        const w = runDom(reject, URL_PAGE, PAGE, win => {
            win.document.cookie = 'cookiefirst-consent=' +
                encodeURIComponent(JSON.stringify(old)) + '; path=/';
        }).window;
        const r = record(w);
        assert.equal(r.performance, false);
        assert.equal(r.advertising, false);
        assert.ok(r.timestamp > 1e9);
        assert.equal(r.version, 'v1');
    });

    it('reads one only in localStorage, as theirs does', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, win => {
            win.localStorage.setItem('cookiefirst-consent', JSON.stringify({
                necessary: true, timestamp: 5, version: 'from-ls' }));
        }).window;
        assert.equal(record(w).version, 'from-ls');
    });

    it('takes away a copy on a parent domain, and writes its own host-only', ( ) => {
        const url = 'https://www.aboutgjirafa.com/';
        const dom = runDom(reject, url, PAGE, w => {
            w.document.cookie = 'cookiefirst-consent=' + encodeURIComponent(
                JSON.stringify({ necessary: true, advertising: true })) +
                '; path=/; domain=.aboutgjirafa.com';
        });
        const jar = cookiesInJar(dom, url, 'cookiefirst-consent');
        assert.equal(jar.length, 1);
        assert.equal(jar[0].hostOnly, true);
    });

    it('stores the same refusal under reject-unblock', ( ) => {
        const r = record(runDom(unblock, URL_PAGE, PAGE).window);
        assert.equal(r.necessary, true);
        assert.equal(r.performance, false);
        assert.equal(r.functional, false);
        assert.equal(r.advertising, false);
    });
});

/******************************************************************************/

describe('their events', ( ) => {
    // Listening from below their tag, on window and on document both: theirs
    // go to window and do not bubble, so document hears nothing.
    const listen =
        '<script>window.heard = [];' +
        '["cf_init", "cf_consent_loaded", "cf_services_consent_loaded"]' +
        '.forEach(function(t) {' +
        ' window.addEventListener(t, function(e) { window.heard.push(' +
        '  ["window", e.type, e.bubbles, e.detail]); });' +
        ' document.addEventListener(t, function(e) { window.heard.push(' +
        '  ["document", e.type]); });' +
        '});</' + 'script>';

    it('go to window, as their returning visit sends them, heard from below the tag', async ( ) => {
        const w = page(reject, listen);
        await settle();
        assert.deepEqual(plain(w.heard), [
            [ 'window', 'cf_init', false, null ],
            [ 'window', 'cf_consent_loaded', false, {
                necessary: true, performance: false, functional: false,
                advertising: false } ],
            [ 'window', 'cf_services_consent_loaded', false, {} ],
        ]);
    });

    it('name the tenant\'s services where their settings file ran', async ( ) => {
        const w = page(reject, listen, { head: settingsTag({ scripts: [
            { id: 'a', categories: [ 'necessary' ], consent_key: 'cookiefirst' },
            { id: 'b', categories: [ 'performance' ], consent_key: 'ga' },
            { id: 'c', categories: [ 'necessary', 'advertising' ], consent_key: 'ads' },
        ] }) });
        await settle();
        assert.deepEqual(plain(w.heard[2][3]),
            { cookiefirst: true, ga: false, ads: false });
    });

    it('tell the page every category under reject-unblock', async ( ) => {
        const w = page(unblock, listen, { head: settingsTag({ scripts: [
            { id: 'b', categories: [ 'performance' ], consent_key: 'ga' },
        ] }) });
        await settle();
        assert.deepEqual(plain(w.heard[1][3]), {
            necessary: true, performance: true, functional: true,
            advertising: true });
        assert.deepEqual(plain(w.heard[2][3]), { ga: true });
    });

    // jsdom parses a page in one go and sends DOMContentLoaded a turn later,
    // so that is held back here until the page below the tag is listening.
    it('wait for the document to be parsed, not for a turn', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.hold = true;
            w_.document.addEventListener('DOMContentLoaded', e => {
                if ( w_.hold ) { e.stopImmediatePropagation(); }
            });
        }).window;
        await settle();
        const heard = [];
        w.addEventListener('cf_consent_loaded', e => { heard.push(e.type); });
        w.hold = false;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.deepEqual(heard, [ 'cf_consent_loaded' ]);
    });
});

/******************************************************************************/

describe('their data layer', ( ) => {
    const entries = w => plain(Array.from(w.dataLayer).map(e =>
        e && typeof e === 'object' && 'length' in e ? Array.from(e) : e));
    const UPDATE = [ 'consent', 'update', {
        security_storage: 'granted',
        analytics_storage: 'denied',
        functionality_storage: 'denied',
        ad_storage: 'denied',
        ad_personalization: 'denied',
        ad_user_data: 'denied',
        personalization_storage: 'denied',
    } ];
    const TAIL = [
        { event: 'cf_consent_necessary', cf_necessary_enabled: true },
        { event: 'cf_consent_advertising', cf_advertising_enabled: false },
        { event: 'cf_consent_performance', cf_performance_enabled: false },
        { event: 'cf_consent_functional', cf_functional_enabled: false },
        { event: 'cf_after_consent_update' },
    ];

    // In place of their settings file: its denied default where it stood,
    // then their banner's returning visit once the document is parsed.
    it('is their settings file\'s default, then their returning visit, in place of it', async ( ) => {
        const w = page(reject, '<script>window.atParse = dataLayer.length;</' + 'script>');
        assert.equal(w.atParse, 1);
        await settle();
        assert.deepEqual(entries(w), [
            [ 'consent', 'default', {
                ad_storage: 'denied', ad_user_data: 'denied',
                ad_personalization: 'denied', analytics_storage: 'denied',
                personalization_storage: 'denied',
                functionality_storage: 'denied', security_storage: 'denied',
                wait_for_update: 2000 } ],
            { event: 'cf_init' },
            UPDATE,
            [ 'set', 'ads_data_redaction', true ],
            ...TAIL,
        ]);
    });

    it('leaves a default the page set alone', async ( ) => {
        const w = page(reject, '', { head:
            '<script>window.dataLayer = [ [ "consent", "default", { ad_storage: "granted" } ] ];</' + 'script>' });
        await settle();
        const defaults = entries(w).filter(e => e[1] === 'default');
        assert.equal(defaults.length, 1);
        assert.deepEqual(entries(w)[2], UPDATE);
    });

    it('sends no default of its own where their settings file ran', async ( ) => {
        const w = page(reject, '', { head: settingsTag() });
        await settle();
        assert.deepEqual(entries(w), [
            { event: 'cf_init' }, UPDATE, [ 'set', 'ads_data_redaction', true ],
            ...TAIL,
        ]);
    });

    it('sends nothing for consent mode where the tenant has it off', async ( ) => {
        const w = page(reject, '', { head: settingsTag({ googleConsentModeEnabled: false }) });
        await settle();
        assert.deepEqual(entries(w), [ { event: 'cf_init' }, ...TAIL ]);
        assert.equal(typeof w.gtag, 'undefined');
    });

    it('sends no update where the tenant turned updates off', async ( ) => {
        const w = page(reject, '', { head: settingsTag({ disableGCMUpdateEvents: true }) });
        await settle();
        assert.deepEqual(entries(w), [
            { event: 'cf_init' }, [ 'set', 'ads_data_redaction', true ], ...TAIL,
        ]);
    });

    it('is the same denied update under reject-unblock, while the cf_ pushes say yes', async ( ) => {
        const w = page(unblock);
        await settle();
        const all = entries(w);
        assert.deepEqual(all[2], UPDATE);
        assert.deepEqual(all.slice(4, 8).map(e => Object.values(e)[1]),
            [ true, true, true, true ]);
    });

    // Their dr(): a listener added through addCFGTMConsentListener is given
    // the categories instead of the update going out.
    it('hands the categories to a consent listener instead of the update', async ( ) => {
        const w = page(reject,
            '<script>window.got = []; addCFGTMConsentListener(function(c) { got.push(c); });</' + 'script>');
        await settle();
        assert.deepEqual(plain(w.got), [ { necessary: true,
            performance: false, functional: false, advertising: false } ]);
        assert.equal(entries(w).some(e => e[1] === 'update'), false);
        // The stored refusal, under reject-unblock too: it goes to Google.
        const v = page(unblock,
            '<script>window.got = []; addCFGTMConsentListener(function(c) { got.push(c); });</' + 'script>');
        await settle();
        assert.equal(v.got[0].advertising, false);
    });

    it('pushes the tenant\'s gtm_load services first, and only what the layer does not say', async ( ) => {
        const w = page(reject, '', { head: settingsTag({ scripts: [
            { id: 'g', categories: [ 'advertising' ], consent_key: 'adsgtm', integration: 'gtm_load' },
            { id: 'h', categories: [ 'performance' ], consent_key: 'other', integration: 'banner_load' },
        ] }) + '<script>window.dataLayer = [ { cf_functional_enabled: false } ];</' + 'script>' });
        await settle();
        const events = entries(w).filter(e => e.event).map(e => e.event);
        assert.deepEqual(events, [
            'cf_init', 'cf_consent_adsgtm', 'cf_consent_necessary',
            'cf_consent_advertising', 'cf_consent_performance',
            'cf_after_consent_update',
        ]);
    });

    it('goes to the tenant\'s own data layer, through the page\'s gtag', async ( ) => {
        const w = page(reject, '', { head: settingsTag({}, { dataLayer: 'myLayer' }) +
            '<script>window.myLayer = []; window.viaPage = [];' +
            ' window.gtag = function() { viaPage.push(Array.from(arguments)); };</' + 'script>' });
        await settle();
        assert.equal(w.dataLayer, undefined);
        assert.deepEqual(plain(w.myLayer[0]), { event: 'cf_init' });
        assert.deepEqual(plain(w.viaPage), [ UPDATE, [ 'set', 'ads_data_redaction', true ] ]);
    });
});

/******************************************************************************/

describe('the page\'s parked tags', ( ) => {
    const body =
        ran('nec', 'type="text/plain" data-cookiefirst-category="necessary"') +
        ran('perf', 'type="text/plain" data-cookiefirst-category="performance"') +
        ran('upper', 'type="text/plain" data-cookiefirst-category="Necessary"') +
        ran('both', 'type="text/plain" data-cookiefirst-category="necessary, performance"') +
        ran('other', 'type="text/plain" data-cookiefirst-category="other"') +
        '<iframe data-cookiefirst-category="necessary" data-src="about:blank#nec"></iframe>' +
        '<iframe data-cookiefirst-category="functional" data-src="about:blank#fn"></iframe>';

    // Measured: theirs ran the necessary tag with no decision and after
    // Reject all, and the rest only under Accept all - "Necessary" and an
    // unknown name never.
    it('stay parked under reject, but for a necessary one, case and all', async ( ) => {
        const w = page(reject, body);
        await settle();
        assert.deepEqual(plain(w.ran), [ 'nec' ]);
        const frames = w.document.querySelectorAll('iframe');
        assert.equal(frames[0].getAttribute('src'), 'about:blank#nec');
        assert.equal(frames[0].hasAttribute('data-src'), false);
        assert.equal(frames[1].hasAttribute('src'), false);
    });

    it('are freed under reject-unblock, all four categories, an unknown name not', async ( ) => {
        const w = page(unblock, body);
        await settle();
        assert.deepEqual(plain(w.ran), [ 'nec', 'perf', 'both' ]);
        assert.equal(w.document.querySelectorAll('iframe')[1].getAttribute('src'),
            'about:blank#fn');
    });

    // Their dn(): data-src becomes src, and a type that is not one of
    // JavaScript's becomes application/javascript; the rest rides along.
    it('are released as theirs are', async ( ) => {
        const w = page(reject,
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="https://d.example/d.js" id="lib"></' + 'script>');
        await settle();
        const copy = w.document.getElementById('lib');
        assert.equal(copy.getAttribute('src'), 'https://d.example/d.js');
        assert.equal(copy.type, 'application/javascript');
        assert.equal(copy.getAttribute('data-cookiefirst-category'), 'necessary');
    });

    it('are released only to a url that is not code', async ( ) => {
        // Their iframe pass refused a javascript: data-src and the two script
        // passes did not, so the same markup was left parked on one tag and
        // freed onto the other. A script's src has to be a web address
        // outright: a data: one is code this origin runs.
        const w = page(reject,
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="javascript:window.pwned = 1" id="js"></' + 'script>' +
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="java&#9;script:window.pwned = 1" id="tab"></' + 'script>' +
            // Parked by its type with the real url still in src, which their
            // release copies over with every other attribute.
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' src="javascript:window.pwned = 1" id="onsrc"></' + 'script>' +
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="data:text/javascript,1" id="data"></' + 'script>' +
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="https://d.example/d.js" id="ok"></' + 'script>');
        await settle();
        // Left parked, which is their type still on it: a script whose type
        // is not JavaScript never loads its src.
        for ( const id of [ 'js', 'tab', 'onsrc' ] ) {
            const el = w.document.getElementById(id);
            assert.equal(el.getAttribute('type'), 'text/plain', id);
        }
        // The invariant underneath: nothing live carries a url that runs as
        // code, and nothing of theirs ran.
        const live = Array.from(w.document.querySelectorAll('script[src]'))
            .filter(el => /^\s*java\s*script:/i.test(
                String(el.getAttribute('src')).replace(/[\t\n\r]/g, '')
            ))
            .filter(el => el.getAttribute('type') !== 'text/plain')
            .map(el => el.id);
        assert.deepEqual(live, []);
        assert.equal(w.pwned, undefined);
        // A data: src is refused here too (1.0.5): on a script it is code this
        // origin runs. Their iframe pass still takes one.
        assert.equal(
            w.document.getElementById('data').getAttribute('type'), 'text/plain'
        );
        // A web address is released as before.
        assert.equal(
            w.document.getElementById('ok').getAttribute('src'),
            'https://d.example/d.js'
        );
        assert.equal(w.document.getElementById('ok').type, 'application/javascript');
    });

    it('are not released where either url is code, whichever comes last', async ( ) => {
        // release() copies the attributes in order, so the last of data-src
        // and src is the one that ends up live: both are asked.
        const w = page(reject,
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' data-src="https://d.example/d.js"' +
            ' src="data:text/javascript,window.pwned=1" id="last"></' + 'script>' +
            '<script type="text/plain" data-cookiefirst-category="necessary"' +
            ' src="data:text/javascript,window.pwned=1"' +
            ' data-src="https://d.example/d.js" id="first"></' + 'script>');
        await settle();
        for ( const id of [ 'last', 'first' ] ) {
            assert.equal(w.document.getElementById(id).getAttribute('type'),
                'text/plain', id);
        }
        assert.equal(w.pwned, undefined);
    });

    it('carry the nonce a browser hides off the attribute', async ( ) => {
        const w = page(reject, '');
        await settle();
        const late = w.document.createElement('script');
        late.type = 'text/plain';
        late.setAttribute('data-cookiefirst-category', 'necessary');
        late.setAttribute('data-src', 'https://n.example/n.js');
        late.setAttribute('nonce', '');
        Object.defineProperty(late, 'nonce', { value: 'n0nce' });
        w.document.body.append(late);
        await settle(250);
        assert.equal(w.document.querySelector('script[src="https://n.example/n.js"]')
            .getAttribute('nonce'), 'n0nce');
    });

    it('are freed when a tag manager adds them after load', async ( ) => {
        const w = page(reject, '');
        await settle();
        const holder = w.document.createElement('div');
        holder.innerHTML = '<script type="text/plain"' +
            ' data-cookiefirst-category="necessary" data-src="https://s.example/s.js"></' +
            'script>';
        w.document.body.append(holder);
        await settle(250);
        assert.equal(w.document.querySelector('script[src="https://s.example/s.js"]')
            .type, 'application/javascript');
        assert.ok(w.said.some(line => / freed=1 deferred$/.test(line)), w.said.join('\n'));
    });

    // Their edit services: the page's own tags marked with the service's key.
    it('free the tags of a tenant\'s granted edit service, and leave a live one be', async ( ) => {
        const w = page(reject,
            ran('edit-nec', 'type="text/plain" data-cookiefirst-script="necedit"') +
            ran('edit-perf', 'type="text/plain" data-cookiefirst-script="perfedit"') +
            ran('live', 'data-cookiefirst-script="necedit"'),
            { head: settingsTag({ scripts: [
                { id: '1', categories: [ 'necessary' ], consent_key: 'necedit', integration: 'edit' },
                { id: '2', categories: [ 'performance' ], consent_key: 'perfedit', integration: 'edit' },
            ] }) });
        await settle();
        // The live one ran as it was parsed, and not again.
        assert.deepEqual(plain(w.ran), [ 'live', 'edit-nec' ]);
    });

    it('free an edit service\'s tag only to a url that is not code', async ( ) => {
        // The other half of the same guard: their edit pass releases a tag
        // marked with the service's key, by the same release() that copies
        // data-src onto a live script.
        const w = page(reject,
            '<script type="text/plain" data-cookiefirst-script="necedit"' +
            ' data-src="javascript:window.pwned = 1" id="js"></' + 'script>' +
            '<script type="text/plain" data-cookiefirst-script="necedit"' +
            ' data-src="https://d.example/d.js" id="ok"></' + 'script>',
            { head: settingsTag({ scripts: [
                { id: '1', categories: [ 'necessary' ], consent_key: 'necedit',
                    integration: 'edit' },
            ] }) });
        await settle();
        // Left parked, and nothing of theirs ran.
        assert.equal(
            w.document.getElementById('js').getAttribute('type'), 'text/plain'
        );
        assert.equal(w.pwned, undefined);
        // The one beside it is released, so the pass is seen to have run.
        assert.equal(
            w.document.getElementById('ok').getAttribute('src'),
            'https://d.example/d.js'
        );
        assert.equal(w.document.getElementById('ok').type, 'application/javascript');
    });

    // Their banner_load services: the tenant's HTML, in a hidden holder.
    it('run a tenant\'s granted banner_load snippet', async ( ) => {
        const snippet = (id, category, name) => ({
            id, categories: [ category ], consent_key: 'k' + id,
            integration: 'banner_load',
            content: '<script>(window.ran = window.ran || []).push("' + name +
                '")</' + 'script>',
        });
        const w = page(reject, '', { head: settingsTag({ scripts: [
            snippet('s1', 'necessary', 'bl-nec'),
            snippet('s2', 'performance', 'bl-perf'),
        ] }) });
        await settle();
        assert.deepEqual(plain(w.ran), [ 'bl-nec' ]);
        const holder = w.document.getElementById('cf-scripts');
        assert.equal(holder.style.display, 'none');
        assert.ok(w.document.getElementById('cf-script-s1') !== null);
        assert.equal(w.document.getElementById('cf-script-s2'), null);
    });

    it('are counted on the console line', async ( ) => {
        const w = page(reject, body);
        await settle();
        const line = w.said.find(l => / banner=/.test(l));
        assert.match(line, / settings=none store=cookie\+local categories=necessary gcm=denied\/update freed=2 parked=4 banner=none$/);
    });
});

/******************************************************************************/

describe('their api', ( ) => {
    it('is window.CookieFirst as theirs is after a refusal', async ( ) => {
        const w = page(reject, '', { head: settingsTag() });
        const api = w.CookieFirst;
        assert.equal(api.hasConsented, true);
        assert.equal(api.stealthMode, false);
        assert.equal(api.visitorId, null);
        assert.equal(api.consentTimestamp, record(w).timestamp);
        assert.deepEqual(plain(api.consent), {
            necessary: true, performance: false, functional: false,
            advertising: false });
        assert.deepEqual(plain(api.acceptedServices), { cookiefirst: true });
        for ( const name of [ 'openPanel', 'closePanel', 'updateConsent',
            'acceptCategory', 'declineCategory', 'acceptService',
            'declineService', 'acceptAllCategories',
            'acceptPreselectedCategories', 'deny', 'declineAllCategories',
            'withdrawConsent', 'fetchLatestScan', 'renderEmbeds',
            'notifyViewChanged', 'changeLanguage' ] ) {
            assert.equal(typeof api[name], 'function', name);
        }
        assert.equal(typeof w.cookiefirst_show_settings, 'function');
        assert.equal(w.CF_visiblity, false);
        // Measured on theirs: these answer with a promise, the rest nothing;
        // the ones that take a name take one.
        const settles = [ 'updateConsent', 'acceptCategory', 'declineCategory',
            'acceptService', 'declineService', 'acceptAllCategories',
            'acceptPreselectedCategories', 'deny', 'declineAllCategories',
            'withdrawConsent', 'fetchLatestScan' ];
        for ( const name of settles ) {
            const answer = api[name]('x');
            assert.ok(answer instanceof w.Promise, name);
            assert.equal(await answer, undefined, name);
        }
        for ( const name of [ 'openPanel', 'closePanel', 'renderEmbeds',
            'notifyViewChanged', 'changeLanguage' ] ) {
            assert.equal(api[name]('x'), undefined, name);
        }
        assert.deepEqual(plain([ 'updateConsent', 'acceptCategory',
            'declineCategory', 'acceptService', 'declineService',
            'changeLanguage', 'deny', 'openPanel' ].map(n => api[n].length)),
            [ 0, 1, 1, 1, 1, 1, 0, 0 ]);
        assert.equal(api.consentRR, versions.cookiefirst);
        // A "Cookie settings" link, and an accept button calling theirs,
        // change nothing.
        api.acceptAllCategories();
        w.cookiefirst_show_settings();
        assert.equal(record(w).advertising, false);
    });

    it('puts up the settings file\'s own functions where it stands in for that', ( ) => {
        const w = page(reject);
        assert.equal(typeof w.CF_CUSTOM_INIT_BANNER, 'function');
        assert.equal(typeof w.initCookieFirstBannerInstance, 'function');
        const v = page(reject, '', { head: settingsTag() });
        assert.equal(v.initCookieFirstBannerInstance, undefined);
        assert.equal(v.__CF_PREVENT_AUTO_BANNER_INIT, undefined);
    });

    // As a scriptlet, ahead of their settings file: its own tail, copied
    // from theirs, then holds the banner back rather than adding it.
    // Measured in Chrome: without this their banner loads, sends every event
    // and push again, and takes back reject-unblock's yes.
    it('keeps a settings file that runs after it from loading their banner', async ( ) => {
        const tail = '<script>window.__COOKIE_BANNER_SETTINGS__ = {};' +
            ' function initCookieFirstBannerInstance() {' +
            '  var cf_s = document.createElement("script");' +
            '  cf_s.src = "https://consent.cookiefirst.com/consentBanner.no-autoblock.js";' +
            '  cf_s.type = "module"; document.head.appendChild(cf_s); }' +
            ' if (window.__CF_PREVENT_AUTO_BANNER_INIT) {' +
            '  window.CF_CUSTOM_INIT_BANNER = initCookieFirstBannerInstance; }' +
            ' else { initCookieFirstBannerInstance(); }</' + 'script>';
        const v = new JSDOM('<!DOCTYPE html><html><head><script>' + unblock +
            '</' + 'script>' + tail + '</head><body></body></html>',
            { url: URL_PAGE, runScripts: 'dangerously', virtualConsole: new VirtualConsole() }).window;
        await settle();
        assert.equal(v.document.querySelector('script[src*="consentBanner"]'), null);
        assert.equal(typeof v.CF_CUSTOM_INIT_BANNER, 'function');
        assert.equal(v.CookieFirst.consent.advertising, true);
    });

    it('runs once, where a second copy finds the first', async ( ) => {
        const w = page(reject + '\n' + reject);
        await settle();
        assert.equal(w.said.filter(l => / banner=/.test(l)).length, 1);
        assert.equal(Array.from(w.dataLayer).filter(e => e.event === 'cf_init').length, 1);
    });
});
