/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Cookie Tractor, cdn.cookietractor.com/cookietractor.js.

    The oracle was their own script, run in Chrome against one live site's
    config, with their Only necessary clicked, the next page loaded, and this
    resource's record handed back to it, which it took without a banner.
    What it wrote, sent and freed is pinned below. Their files are not kept
    here: see docs/cookietractor.md for how to run it again.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { cookies, cookiesInJar, runDom, settle } from './helpers.mjs';
import { loadResources } from './helpers.mjs';

const URL_PAGE = 'https://www.mathplanet.com/';
const KEY = 'dbcf1b0d-41ee-40f6-9187-6a4603437ca1';
const PAGE = '<!DOCTYPE html><html lang="en"><head></head><body><p>x</p></body></html>';

let reject;

before(async ( ) => {
    const all = await loadResources();
    reject = all.get('cookietractor-reject.js');
});

// Out of the page's realm, so strict equality compares values.
const plain = value => JSON.parse(JSON.stringify(value));

const record = w => JSON.parse(decodeURI(cookies(w).get('_cc_cookieConsent')));

// Their tag, not fetched - jsdom loads no external script here - so the
// resource finds it as theirs finds itself.
const tagOf = (attributes = '') =>
    '<script src="//cdn.cookietractor.com/cookietractor.js" data-lang="en-US"' +
    ' data-id="' + KEY + '" ' + attributes + '></' + 'script>';

// The page as uBO serves it: the resource where their tag is, run as the
// document is parsed, with whatever the page has below it. With
// options.scriptlet, ahead of their tag, as a +js() injection runs.
const page = (code, body = '', options = {}) => {
    const said = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('info', m => said.push(String(m)));
    virtualConsole.on('jsdomError', e => said.push('threw: ' + e.message));
    const dom = new JSDOM(
        '<!DOCTYPE html><html lang="en"><head>' +
        (options.head || '') +
        (options.scriptlet
            ? '<script>' + code + '</' + 'script>' + tagOf(options.attributes)
            : tagOf(options.attributes) + '<script>' + code + '</' + 'script>') +
        '</head><body>' + body + '</body></html>',
        {
            url: options.url || URL_PAGE, runScripts: 'dangerously',
            virtualConsole,
            beforeParse: options.beforeParse,
        }
    );
    dom.window.said = said;
    dom.window.dom = dom;
    return dom.window;
};

const ran = (name, attributes) =>
    '<script ' + attributes + '>(window.ran = window.ran || []).push("' +
    name + '")</' + 'script>';

const layer = (w, name = 'dataLayer') => Array.from(w[name]).map(entry =>
    entry !== null && typeof entry === 'object' && typeof entry.length === 'number'
        ? plain(Array.from(entry)) : plain(entry));

const DENIED = {
    security_storage: 'granted',
    functionality_storage: 'denied',
    analytics_storage: 'denied',
    ad_storage: 'denied',
    personalization_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
};

/******************************************************************************/

describe('their record', ( ) => {
    it('is their own Only necessary, key for key', ( ) => {
        const before = Date.now();
        const r = record(page(reject));
        assert.deepEqual(Object.keys(r), [
            'user', 'consents', 'availableConsents', 'utc',
        ]);
        assert.match(r.user,
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.deepEqual(r.consents, [ 'necessary', 'undefined' ]);
        // All four, so none reads as missing: theirs grants
        // functionality_storage on a site with no functional category.
        assert.deepEqual(r.availableConsents, [
            'undefined', 'necessary', 'functional', 'statistical', 'marketing',
        ]);
        // Milliseconds, as theirs.
        assert.ok(r.utc >= before && r.utc <= Date.now(), String(r.utc));
    });

    it('is stored as theirs is: encodeURI, host-only, 365 days, Path=/, None, Secure', ( ) => {
        const w = page(reject);
        const [ c ] = cookiesInJar(w.dom, URL_PAGE, '_cc_cookieConsent');
        assert.equal(c.path, '/');
        assert.equal(c.sameSite, 'none');
        assert.equal(c.secure, true);
        assert.equal(c.hostOnly, true);
        const days = (c.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 364.99 && days <= 365, String(days));
        // encodeURI, not encodeURIComponent: their reader is decodeURI.
        assert.ok(c.value.startsWith('%7B%22user%22:%22'), c.value);
    });

    it('is Lax without Secure on http, as theirs', ( ) => {
        const url = 'http://www.mathplanet.com/';
        const w = page(reject, '', { url });
        const [ c ] = cookiesInJar(w.dom, url, '_cc_cookieConsent');
        assert.equal(c.sameSite, 'lax');
        assert.equal(c.secure, false);
    });

    it('keeps the visitor\'s key and replaces an acceptance', ( ) => {
        const w = page(reject, '', { beforeParse: w => {
            w.document.cookie = '_cc_cookieConsent=' + encodeURI(JSON.stringify({
                user: 'kept-key', consents: [ 'necessary', 'undefined', 'marketing' ],
                availableConsents: [ 'undefined', 'necessary', 'marketing' ],
                utc: 1,
            })) + '; path=/';
        } });
        const r = record(w);
        assert.equal(r.user, 'kept-key');
        assert.deepEqual(r.consents, [ 'necessary', 'undefined' ]);
        assert.ok(r.utc > 1);
        assert.equal(w.cookieTractor.consent.key, 'kept-key');
    });

    it('takes away a copy on a parent domain, and writes its own host-only', ( ) => {
        const w = page(reject, '', { beforeParse: w => {
            w.document.cookie = '_cc_cookieConsent=' + encodeURI(JSON.stringify({
                user: 'u', consents: [ 'necessary', 'marketing' ],
            })) + '; path=/; domain=.mathplanet.com';
        } });
        const jar = w.dom.cookieJar.getCookiesSync(URL_PAGE)
            .filter(c => c.key === '_cc_cookieConsent');
        assert.equal(jar.length, 1);
        assert.equal(jar[0].hostOnly, true);
    });
});

describe('google consent mode and uet', ( ) => {
    it('is their default, then the update from the record, at boot', ( ) => {
        const w = page(reject);
        assert.deepEqual(layer(w).slice(0, 5), [
            [ 'set', 'ads_data_redaction', true ],
            [ 'set', 'url_passthrough', false ],
            [ 'set', 'developer_id.dNjQ5N2', true ],
            [ 'consent', 'default', Object.assign({}, DENIED, { wait_for_update: 1500 }) ],
            [ 'consent', 'update', DENIED ],
        ]);
        assert.deepEqual(plain(Array.from(w.uetq)), [
            'consent', 'default', { ad_storage: 'denied' },
            'consent', 'update', { ad_storage: 'denied' },
        ]);
    });

    it('goes to the layer their tag names', ( ) => {
        const w = page(reject, '', { attributes: 'data-gtm-data-layer-name="myLayer"' });
        assert.deepEqual(layer(w, 'myLayer')[4], [ 'consent', 'update', DENIED ]);
    });

    it('sends the update alone where their tag turns the defaults off', ( ) => {
        const w = page(reject, '', { attributes: 'data-gcm-defaults="false"' });
        assert.deepEqual(layer(w), [ [ 'consent', 'update', DENIED ] ]);
    });

    it('sends nothing where their tag turns consent mode off, either way', ( ) => {
        for ( const attributes of [ 'data-gcm-mode="disabled"', 'data-gcm-disabled="true"' ] ) {
            const w = page(reject, '', { attributes });
            assert.equal(w.dataLayer, undefined, attributes);
            assert.equal(w.uetq.length, 6);
        }
    });

    it('reads their tag\'s mode as theirs: an unknown one ignored, and then no data-gcm-disabled', ( ) => {
        const basic = page(reject, '', { attributes: 'data-gcm-mode="basic"' });
        assert.equal(layer(basic).length, 5);
        const unknown = page(reject, '', {
            attributes: 'data-gcm-mode="nope" data-gcm-disabled="true"',
        });
        assert.equal(layer(unknown).length, 5);
    });

    // Theirs takes these five from it, and no cmDefaults.
    const settings = value => ({
        head: '<script>window.cookieConsentSettings = ' + value + ';</' + 'script>',
    });

    it('takes the mode from their settings object, over the tag, as theirs', ( ) => {
        for ( const mode of [ '"disabled"', '"other"', 'false' ] ) {
            const w = page(reject, '', settings('{ cmMode: ' + mode + ' }'));
            assert.equal(w.dataLayer, undefined, mode);
        }
        const on = page(reject, '', Object.assign(settings('{ cmMode: "advanced" }'),
            { attributes: 'data-gcm-mode="disabled"' }));
        assert.equal(layer(on).length, 5);
        const kept = page(reject, '', settings('{ cmDefaults: false }'));
        assert.equal(layer(kept).length, 5);
    });

    it('takes their settings object\'s values for the defaults as they are', ( ) => {
        const w = page(reject, '', settings(
            '{ cmAdsDataRedaction: false, cmUrlPassthrough: true, cmWaitForUpdate: 500 }'));
        assert.deepEqual(layer(w).slice(0, 4), [
            [ 'set', 'ads_data_redaction', false ],
            [ 'set', 'url_passthrough', true ],
            [ 'set', 'developer_id.dNjQ5N2', true ],
            [ 'consent', 'default', Object.assign({}, DENIED, { wait_for_update: 500 }) ],
        ]);
    });

    it('leaves it to the page where their settings say the page set it up', ( ) => {
        const w = page(reject, '', {
            head: '<script>window.cookieConsentSettings = { cmInitialized: true };</' + 'script>',
        });
        assert.equal(w.dataLayer, undefined);
    });

    it('goes through the page\'s own gtag', ( ) => {
        const w = page(reject, '', {
            head: '<script>window.calls = []; window.gtag = function() {' +
                ' window.calls.push(arguments[1]); };</' + 'script>',
        });
        assert.deepEqual(plain(w.calls.filter(s => typeof s === 'string' &&
            !s.startsWith('['))), [
            'ads_data_redaction', 'url_passthrough', 'developer_id.dNjQ5N2',
            'default', 'update',
        ]);
    });
});

describe('their events', ( ) => {
    // Listening from below their tag, on window and on document both: theirs
    // go to window and do not bubble, so document hears nothing.
    const listen =
        '<script>window.heard = [];' +
        '["CookieConsentGiven", "CookieConsent"].forEach(function(t) {' +
        ' window.addEventListener(t, function(e) { window.heard.push(' +
        '  ["window", e.type, e.bubbles, e.detail]); });' +
        ' document.addEventListener(t, function(e) { window.heard.push(' +
        '  ["document", e.type]); });' +
        '});</' + 'script>';

    it('go to window, as their returning visit sends them, heard from below the tag', async ( ) => {
        const w = page(reject, listen);
        await settle();
        assert.deepEqual(plain(w.heard), [
            [ 'window', 'CookieConsentGiven', false,
                { consents: [ 'necessary', 'undefined' ] } ],
            [ 'window', 'CookieConsent', false, {
                added: [], removed: [], current: [ 'necessary', 'undefined' ],
                trigger: 'pageload' } ],
        ]);
    });

    it('push their cookies_ events to the data layer and to Matomo', async ( ) => {
        const w = page(reject, '', { head: '<script>window._mtm = [];</' + 'script>' });
        await settle();
        const events = [ { event: 'cookies_necessary' }, { event: 'cookies_undefined' } ];
        assert.deepEqual(layer(w).slice(5), events);
        assert.deepEqual(plain(Array.from(w._mtm)), events);
    });

    it('push once where Matomo\'s queue is the data layer', async ( ) => {
        const w = page(reject, '', {
            head: '<script>window.dataLayer = []; window._mtm = window.dataLayer;</' + 'script>',
        });
        await settle();
        assert.equal(layer(w).filter(e => e.event === 'cookies_necessary').length, 1);
    });

    it('wait for the document to be parsed, not for a turn', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.hold = true;
            w_.document.addEventListener('DOMContentLoaded', e => {
                if ( w_.hold ) { e.stopImmediatePropagation(); }
            });
        }).window;
        await settle();
        const heard = [];
        w.addEventListener('CookieConsentGiven', e => { heard.push(e.type); });
        w.hold = false;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.deepEqual(heard, [ 'CookieConsentGiven' ]);
    });

    it('tell Clarity no, as theirs does when the choice is made', async ( ) => {
        const w = page(reject, '', { head: '<script>window.cl = [];' +
            'window.clarity = function() { window.cl.push(Array.from(arguments)); };</' + 'script>' });
        await settle();
        assert.deepEqual(plain(w.cl), [
            [ 'consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' } ],
            [ 'consent', false ],
        ]);
    });
});

describe('the page\'s parked tags', ( ) => {
    const body =
        ran('nec', 'type="text/plain" data-consent-category="necessary"') +
        ran('undef', 'type="text/plain" data-consent-category="undefined"') +
        ran('stat', 'type="text/plain" data-consent-category="statistical"') +
        ran('mkt', 'type="text/plain" data-consent-category="marketing"') +
        '<iframe data-consent-category="necessary" data-consent-src="about:blank#nec"></iframe>' +
        '<iframe data-consent-category="marketing" data-consent-src="about:blank#mkt"></iframe>';

    // Their release puts data-consent-src into src. A url that runs as code,
    // or one that carries its own, is not put there: on a script a data: url
    // is code this origin runs, and their blocker parks network tags, so it is
    // never the real url of a parked one. Nothing in this suite asked that of
    // the shared check before.
    const parkedScript = url => '<script id="s" type="text/plain" ' +
        'data-consent-category="necessary" data-consent-src="' + url + '">' +
        '</' + 'script>';

    it('does not put a url that runs as code into a script src', async ( ) => {
        for ( const url of [
            'javascript:window.PWNED=1',
            'JaVaScRiPt:window.PWNED=1',
            'java\tscript:window.PWNED=1',
            'data:text/javascript,window.PWNED=1',
        ] ) {
            const w = page(reject, parkedScript(url));
            await settle();
            const node = w.document.getElementById('s');
            assert.equal(node === null ? 'gone' : node.getAttribute('src'), null, url);
            assert.equal(w.PWNED, undefined, url);
        }
    });

    // The control, so the test above is not passing on a tag nothing frees.
    it('still puts a real web address into a script src', async ( ) => {
        const w = page(reject, parkedScript('https://a.example/a.js'));
        await settle();
        assert.equal(
            w.document.getElementById('s').getAttribute('src'),
            'https://a.example/a.js'
        );
    });

    it('stay parked, but for necessary and undefined ones, as theirs after Only necessary', async ( ) => {
        const w = page(reject, body);
        await settle();
        assert.deepEqual(plain(w.ran), [ 'nec', 'undef' ]);
        const frames = w.document.querySelectorAll('iframe');
        assert.equal(frames[0].getAttribute('src'), 'about:blank#nec');
        assert.equal(frames[0].hasAttribute('data-consent-category'), false);
        assert.equal(frames[0].hasAttribute('data-consent-src'), false);
        assert.equal(frames[1].hasAttribute('src'), false);
        assert.equal(w.document.querySelectorAll('[data-consent-category]').length, 3);
    });

    it('are freed when a tag manager adds them after load', async ( ) => {
        const w = page(reject);
        await settle();
        const tag = w.document.createElement('script');
        tag.type = 'text/plain';
        tag.setAttribute('data-consent-category', 'necessary');
        tag.textContent = 'window.late = true;';
        w.document.body.appendChild(tag);
        await settle(200);
        assert.equal(w.late, true);
    });

    it('are counted on the console line', async ( ) => {
        const w = page(reject, body);
        await settle();
        const line = w.said.find(l => / banner=none/.test(l));
        assert.match(line, / freed=3 parked=3 /);
        assert.match(line, / store=cookie consents=necessary,undefined gcm=advanced\/default\+update clarity=none embeds=0 /);
    });
});

describe('youtube and vimeo', ( ) => {
    const frames =
        '<iframe id="yt" src="https://www.youtube.com/embed/x?autoplay=1"></iframe>' +
        '<iframe id="vm" src="https://player.vimeo.com/video/1?h=2"></iframe>' +
        '<iframe id="vq" src="https://player.vimeo.com/video/1"></iframe>' +
        '<iframe id="va" src="https://player.vimeo.com/video/1?a=1&amp;amp;b=2"></iframe>' +
        '<iframe id="vd" src="https://player.vimeo.com/video/1?h=2&dnt=1"></iframe>';
    const src = (w, id) => w.document.getElementById(id).getAttribute('src');

    it('move YouTube to youtube-nocookie.com, autoplay off, with no overlay', async ( ) => {
        const w = page(reject, frames);
        await settle();
        assert.equal(src(w, 'yt'), 'https://www.youtube-nocookie.com/embed/x?autoplay=0');
        assert.equal(w.document.getElementById('yt').parentNode, w.document.body);
        assert.equal(w.document.querySelector('.cc-consentwrapper'), null);
    });

    it('give Vimeo dnt=1, as theirs joins it, once', async ( ) => {
        const w = page(reject, frames);
        await settle();
        assert.equal(src(w, 'vm'), 'https://player.vimeo.com/video/1?h=2&dnt=1');
        assert.equal(src(w, 'vq'), 'https://player.vimeo.com/video/1?dnt=1');
        assert.equal(src(w, 'va'), 'https://player.vimeo.com/video/1?a=1&amp;b=2&amp;dnt=1');
        assert.equal(src(w, 'vd'), 'https://player.vimeo.com/video/1?h=2&dnt=1');
        assert.match(w.said.find(l => / banner=none/.test(l)), / embeds=4 /);
    });

    it('leave each alone where their tag says so', async ( ) => {
        const w = page(reject, frames, {
            attributes: 'data-disable-youtube-wrapper="true" data-disable-vimeo-wrapper="true"',
        });
        await settle();
        assert.equal(src(w, 'yt'), 'https://www.youtube.com/embed/x?autoplay=1');
        assert.equal(src(w, 'vm'), 'https://player.vimeo.com/video/1?h=2');
    });

    it('leave each alone where their tag says so, run as a scriptlet ahead of it', async ( ) => {
        const w = page(reject, frames, {
            scriptlet: true,
            attributes: 'data-disable-youtube-wrapper="true" data-disable-vimeo-wrapper="true"',
        });
        await settle();
        assert.equal(src(w, 'yt'), 'https://www.youtube.com/embed/x?autoplay=1');
        assert.equal(src(w, 'vm'), 'https://player.vimeo.com/video/1?h=2');
        assert.match(w.said.find(l => / banner=none/.test(l)), / embeds=0 /);
    });
});

describe('their api', ( ) => {
    it('is window.cookieTractor as theirs is after Only necessary', async ( ) => {
        const w = page(reject);
        const ct = w.cookieTractor;
        assert.deepEqual(Object.keys(ct), [
            'initCookieConsent', 'openConsentSettings', 'consent', 'category',
            'cookie', 'debug', 'consentGivenFor', 'userConsent',
        ]);
        assert.deepEqual(Object.keys(ct.consent), [
            'key', 'add', 'remove', 'contains', 'current', 'available',
        ]);
        assert.equal(ct.consent.key, record(w).user);
        assert.deepEqual(plain(ct.consent.current), [ 'necessary', 'undefined' ]);
        assert.deepEqual(plain(ct.consent.available), [
            'undefined', 'necessary', 'functional', 'statistical', 'marketing',
        ]);
        assert.equal(ct.consent.contains('necessary'), true);
        assert.equal(ct.consent.contains('marketing'), false);
        assert.equal(ct.consentGivenFor('undefined'), true);
        assert.equal(ct.consentGivenFor('statistical'), false);
        assert.deepEqual(plain(ct.category), {
            necessary: 'necessary', undefined: 'undefined', functional: 'functional',
            statistical: 'statistical', marketing: 'marketing',
        });
        assert.deepEqual(plain(ct.debug), { scriptsInjectedCount: 1 });
        // Theirs, deprecated and not enumerable.
        assert.deepEqual(Object.keys(ct.userConsent), []);
        assert.deepEqual(plain(ct.userConsent.consents), [ 'necessary', 'undefined' ]);
    });

    it('changes nothing from the page, and remove throws as theirs', async ( ) => {
        const w = page(reject);
        const ct = w.cookieTractor;
        assert.equal(ct.consent.add('marketing'), undefined);
        assert.equal(ct.openConsentSettings(), undefined);
        assert.equal(ct.initCookieConsent({ html: '<p>banner</p>' }), undefined);
        assert.equal(ct.cookie.remove(), undefined);
        assert.throws(( ) => ct.consent.remove('marketing'), /Not implemented/);
        assert.equal(ct.consent.contains('marketing'), false);
        assert.deepEqual(plain(record(w).consents), [ 'necessary', 'undefined' ]);
        assert.equal(w.document.getElementById('CookieConsent'), null);
    });

    it('keeps a settings link from following its href', async ( ) => {
        const w = page(reject, '<a class="cookie-consent-settings" href="#x">s</a>');
        await settle();
        const ev = new w.MouseEvent('click', { cancelable: true });
        w.document.querySelector('a').dispatchEvent(ev);
        assert.equal(ev.defaultPrevented, true);
    });

    it('runs once, where a second copy finds the first', async ( ) => {
        const w = page(reject + '\n' + reject);
        await settle();
        assert.equal(w.said.filter(l => / banner=/.test(l)).length, 1);
        assert.equal(layer(w).filter(e => e[1] === 'update').length, 1);
    });

    it('is not taken for a page element named cookieTractor', async ( ) => {
        const w = page(reject, '', { head: '<div id="cookieTractor"></div>' });
        await settle();
        assert.equal(typeof w.cookieTractor.consent.contains, 'function');
    });
});
