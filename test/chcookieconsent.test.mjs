/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    ConnectHolland's CookieConsentBundle for Symfony, where the consent is
    written by their server rather than by their script.

    That removes the usual oracle - their file stores nothing to compare with
    - and puts a better one in its place: their click handler POSTs the form,
    and the body it posts is exactly what their server turns into cookies. So
    their real cookie_consent.js was loaded onto the live banner markup with
    XMLHttpRequest stubbed, their refusal button clicked, and the body read
    off the wire:

      cookie_consent[analytics]=false&cookie_consent[tracking]=false
      &cookie_consent[marketing]=false&cookie_consent[_token]=...
      &cookie_consent[use_only_functional_cookies]=

    The cookies pinned below are what their CookieHandler writes from that.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { CookieJar, JSDOM, VirtualConsole } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions,
} from './helpers.mjs';

const URL_PAGE = 'https://www.trapicheos.net/page';
const SRC = 'https://www.trapicheos.net/bundles/chcookieconsent/js/cookie_consent.js';

// Their own markup, from the live page: the script tag their template emits
// sits inside the banner, one line above it.
const category = (slug, allowed) =>
    '<div class="ch-cookie-consent__category">' +
    '<div class="ch-cookie-consent__category-toggle">' +
    '<input type="radio" id="cookie_consent_' + slug + '_0"' +
    ' name="cookie_consent[' + slug + ']" required="required" value="true"' +
    (allowed ? ' checked="checked"' : '') + ' />' +
    '<input type="radio" id="cookie_consent_' + slug + '_1"' +
    ' name="cookie_consent[' + slug + ']" required="required" value="false"' +
    (allowed ? '' : ' checked="checked"') + ' />' +
    '</div></div>';

const banner = (slugs = [ 'analytics', 'tracking', 'marketing' ]) =>
    '<div class="trapicheos-cookies-manager">' +
    '<div class="ch-cookie-consent ch-cookie-consent--light-theme' +
    ' ch-cookie-consent--top ch-cookie-consent--simplified">' +
    '<h3 class="ch-cookie-consent__title">Cookies</h3>' +
    '<form name="cookie_consent" method="post" action="/cookies/save"' +
    ' class="ch-cookie-consent__form">' +
    '<div class="ch-cookie-consent__category-group">' +
    slugs.map(slug => category(slug, false)).join('') +
    '</div><div class="ch-cookie-consent__btn-group">' +
    '<button type="button" id="cookie_consent_use_only_functional_cookies"' +
    ' name="cookie_consent[use_only_functional_cookies]"' +
    ' class="btn ch-cookie-consent__btn">Configurar cookies</button>' +
    '<button type="button" id="cookie_consent_use_all_cookies"' +
    ' name="cookie_consent[use_all_cookies]"' +
    ' class="btn ch-cookie-consent__btn ch-cookie-consent__btn--secondary">' +
    'Aceptar cookies</button>' +
    '<input type="hidden" id="cookie_consent__token"' +
    ' name="cookie_consent[_token]" value="e3b09130cb4d7e3f.uXQkDI80txHz" />' +
    '</div></form></div></div>';

// Their simplified option defaults to FALSE, so this - one save button, no
// accept-all - is the shape most of their deployments render. Measured on
// zoo-frankfurt.de, which carries five categories of its own naming and a
// save button beside the other two.
const saveOnly = (slugs = [ 'matomo', 'youtube', 'open_street_map' ]) =>
    '<div class="ch-cookie-consent ch-cookie-consent--light-theme' +
    ' ch-cookie-consent--bottom ">' +
    '<form name="cookie_consent" method="post"' +
    ' action="/cookie-consent-form-action" class="ch-cookie-consent__form">' +
    '<div class="ch-cookie-consent__category-group">' +
    slugs.map(slug => category(slug, false)).join('') +
    '</div><div class="ch-cookie-consent__btn-group">' +
    '<button type="button" id="cookie_consent_save"' +
    ' name="cookie_consent[save]" class="btn ch-cookie-consent__btn">' +
    'Speichern</button>' +
    '<input type="hidden" name="cookie_consent[_token]" value="abc.def" />' +
    '</div></form></div>';

const PAGE = '<!doctype html><html lang="es"><head>' +
    '<script src="' + SRC + '"></script>' +
    '</head><body><p id="content">page</p>' + banner() + '</body></html>';

const CATEGORY = 'Cookie_Category_';

let reject;
let unblock;

before(async ( ) => {
    const all = await loadResources();
    reject = all.get('chcookieconsent-reject.js');
    unblock = all.get('chcookieconsent-reject-unblock.js');
});

// uBlock Origin passes a scriptlet's arguments to a resource like this one by
// substituting {{1}}, {{2}}... textually - see patchScriptlet in
// scriptlet-filtering-core.js. This is that substitution, argument for
// argument, so the tests exercise what uBO would actually inject.
const withArgs = (...args) => {
    let out = reject;
    args.forEach((value, i) => {
        out = out.replace('{{' + (i + 1) + '}}', value);
    });
    return out;
};

const boot = (options = {}) => runDom(
    options.code || reject, options.url || URL_PAGE,
    options.html !== undefined ? options.html : PAGE,
    w => {
        w.__events = [];
        w.__atWindow = [];
        w.document.addEventListener(
            'cookie-consent-form-submit-successful',
            event => { w.__events.push(event); }
        );
        w.addEventListener(
            'cookie-consent-form-submit-successful',
            ( ) => { w.__atWindow.push(1); }
        );
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

const win = (options = {}) => boot(options).window;

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('chcookieconsent-reject', ( ) => {
    // What their server writes from their own refusal POST.
    it('writes the record their server writes', ( ) => {
        const held = cookies(win());
        const stamp = held.get('Cookie_Consent');
        assert.match(
            stamp,
            /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), \d\d (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d\d:\d\d:\d\d \+0000$/,
            'their date("r"), in UTC as their server\u0027s is'
        );
        // Their own, off the live site: 31 characters, so the same shape.
        assert.equal(stamp.length, 'Tue, 06 Oct 2026 08:00:20 +0000'.length);
        assert.match(held.get('Cookie_Consent_Key'), /^[0-9a-f]{13}$/,
            'their uniqid()');
        assert.equal(held.get(CATEGORY + 'analytics'), 'false');
        assert.equal(held.get(CATEGORY + 'tracking'), 'false');
        assert.equal(held.get(CATEGORY + 'marketing'), 'false');
    });

    // Their gate is an exact compare with the string true, so false and
    // absent both refuse - but their own refusal writes false, and their
    // form is rendered from these cookies next time.
    it('refuses in their own value, not by leaving it out', ( ) => {
        const w = win();
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'analytics', 'tracking', 'marketing' ]
        );
        assert.equal(w.chCookieConsentRR.state().written, 5);
        assert.equal(w.chCookieConsentRR.state().blocked, 0);
    });

    // Measured against what their server sets on the live https page: path /,
    // host-only, SameSite=Lax, and no Secure flag.
    it('writes them with their own attributes', ( ) => {
        const url = 'https://www.trapicheos.net/deep/page';
        const dom = boot({ url: url });
        for ( const name of [ 'Cookie_Consent', CATEGORY + 'tracking' ] ) {
            const [ cookie ] = cookiesInJar(dom, url, name);
            assert.ok(cookie, name);
            assert.equal(cookie.path, '/', name);
            assert.equal(cookie.sameSite, 'lax', name);
            assert.equal(cookie.domain, 'www.trapicheos.net', name);
            assert.equal(cookie.hostOnly, true, name);
            const days = (cookie.expires.getTime() - Date.now()) / 864e5;
            assert.ok(days > 360 && days < 370, name + ' a year: ' + days);
        }
    });

    // Theirs is their server's clock in UTC. A stamp built from the
    // visitor's own clock and then labelled +0000 is a wrong timestamp, and
    // in any zone but UTC it is wrong by hours - so the zone is moved out
    // from under it here, because a runner in UTC cannot tell the difference.
    it('stamps it in UTC, not in the visitor\u0027s zone', ( ) => {
        const held = process.env.TZ;
        try {
            // A zone whose calendar date is not UTC's right now, so every
            // part of the stamp is pinned and not just its offset: one of
            // these two always is, whatever the hour in UTC.
            for ( const zone of [ 'Pacific/Midway', 'Pacific/Kiritimati' ] ) {
                process.env.TZ = zone;
                if ( new Date().getDate() !== new Date().getUTCDate() ) {
                    break;
                }
            }
            assert.notEqual(
                new Date().getDate(), new Date().getUTCDate(),
                'the zone moved the date'
            );
            const stamp = cookies(win()).get('Cookie_Consent');
            const expected = [ 0, 1, 2 ].map(back => new Date(Date.now() - back * 1000)
                .toUTCString().replace('GMT', '+0000'));
            assert.ok(
                expected.indexOf(stamp) !== -1,
                stamp + ' is not one of ' + expected.join(' / ')
            );
        } finally {
            if ( held === undefined ) {
                delete process.env.TZ;
            } else {
                process.env.TZ = held;
            }
        }
    });

    // Their own carry no Secure flag even on an https page - their Symfony
    // Cookie takes a null secure flag, which resolves to the request as the
    // app sees it, and theirs is behind a proxy. A cookie without it is sent
    // on both schemes, which is what their server reading a refusal wants.
    it('leaves Secure off, as their own server does', ( ) => {
        for ( const url of [
            'https://www.trapicheos.net/page', 'http://www.trapicheos.net/page',
        ] ) {
            const dom = boot({ url: url });
            const [ cookie ] = cookiesInJar(dom, url, 'Cookie_Consent');
            assert.equal(cookie.secure, false, url);
        }
    });

    // Their getCookieConsentKey: the key the visitor already has, else a new
    // one.
    it('keeps the key their server gave this visitor', ( ) => {
        const w = win({
            before: ww => {
                ww.document.cookie = 'Cookie_Consent_Key=68e1f0a1b2c3d; path=/';
            },
        });
        assert.equal(cookies(w).get('Cookie_Consent_Key'), '68e1f0a1b2c3d');
        assert.equal(w.chCookieConsentRR.state().key, '68e1f0a1b2c3d');
    });

    /**************************************************************************/

    // Their category list is a config list, so the form is the authority.
    it('takes their categories off their form', ( ) => {
        const w = win({
            html: PAGE.replace(
                banner(),
                banner([ 'analytics', 'social_media', 'partner_profiling' ])
            ),
        });
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'analytics', 'social_media', 'partner_profiling' ],
            'including a name no enum of theirs has'
        );
        assert.equal(cookies(w).get(CATEGORY + 'partner_profiling'), 'false');
    });

    it('does not mistake their buttons or their token for a category', ( ) => {
        const held = cookies(win());
        for ( const name of [
            'use_all_cookies', 'use_only_functional_cookies', 'save', '_token',
        ] ) {
            assert.equal(held.get(CATEGORY + name), undefined, name);
        }
    });

    // The four their enum names, for a page that turns out to carry no form -
    // and not before the document is done, because until then a form is
    // still possible.
    it('falls back to their four names with no form in the page', async ( ) => {
        const w = win({
            html: '<!doctype html><html lang="es"><head>' +
                '<script src="' + SRC + '"></script></head>' +
                '<body><p id="content">page</p></body></html>',
        });
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused), [],
            'nothing while their form could still be parsed'
        );
        await settle(80);
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'analytics', 'tracking', 'marketing', 'social_media' ]
        );
    });

    // Their banner is one line below their script tag, so a fallback at that
    // point would write a category the site does not have - and the pass runs
    // again after the banner has been taken out, where the form is gone.
    // Their banner is rendered only until Cookie_Consent exists, so later
    // pages have no form: the record is the list then, and a category a
    // filter names later is found there and allowed.
    it('takes the categories off the record on a page with no form', async ( ) => {
        const w = win({
            code: withArgs('youtube'),
            html: '<!doctype html><html lang="es"><head>' +
                '<script src="' + SRC + '"></script></head>' +
                '<body><p id="content">page</p></body></html>',
            before: ww => {
                ww.document.cookie = 'Cookie_Consent=old; path=/';
                ww.document.cookie = CATEGORY + 'youtube=false; path=/';
                ww.document.cookie = CATEGORY + 'matomo=true; path=/';
            },
        });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), 'true');
        assert.equal(cookies(w).get(CATEGORY + 'matomo'), 'false');
        // And their four names are not written beside them.
        assert.equal(cookies(w).get(CATEGORY + 'social_media'), undefined);
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().allowed), [ 'youtube' ]);
    });

    // Measured on lookandfin.com: a functional category their form will not
    // let anyone refuse - its false radio disabled - so their own refusal
    // posts it true.
    const lookandfin = (slug = 'functional') => saveOnly([ 'analytics' ]).replace(
        '<div class="ch-cookie-consent__category">',
        '<div class="ch-cookie-consent__category">' +
        '<input type="radio" id="cookie_consent_' + slug + '_0"' +
        ' name="cookie_consent[' + slug + ']" required="required" value="true"' +
        ' checked="checked" />' +
        '<input type="radio" id="cookie_consent_' + slug + '_1"' +
        ' name="cookie_consent[' + slug + ']" required="required"' +
        ' disabled="disabled" value="false" /></div>' +
        '<div class="ch-cookie-consent__category">');
    const page = body => '<!doctype html><html><head>' +
        '<script src="' + SRC + '"></script></head><body>' + body +
        '</body></html>';

    it('writes true for a category their form will not let anyone refuse', async ( ) => {
        const w = win({ html: page(lookandfin()) });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'functional'), 'true');
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), 'false');
    });

    // Their serializeForm sends the checked radio, disabled or not: one
    // locked off posts false, and is refused like any other.
    it('refuses a category their form locks off', async ( ) => {
        const locked = lookandfin().replace(' checked="checked" />', ' disabled="disabled" />')
            .replace(' disabled="disabled" value="false" />',
                ' disabled="disabled" value="false" checked="checked" />');
        assert.ok(locked.includes('value="false" checked="checked"'));
        const w = win({ html: page(locked) });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'functional'), 'false');
    });

    // Their banner is gone on the next page, so the record is the list -
    // where a pass reads functional=true before any form can say it is
    // required.
    it('leaves a required-sounding category alone off the record', async ( ) => {
        const w = win({
            html: page('<p id="content">page</p>'),
            before: ww => {
                ww.document.cookie = 'Cookie_Consent=old; path=/';
                ww.document.cookie = CATEGORY + 'functional=true; path=/';
                ww.document.cookie = CATEGORY + 'analytics=true; path=/';
            },
        });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'functional'), 'true');
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), 'false');
    });

    // And where the record refused it at boot - under a name that gives
    // nothing away - their form, once parsed, puts it right.
    it('takes back a refusal their form says it cannot make', async ( ) => {
        // Inline in <head>, so the boot pass runs before their form is
        // parsed and refuses the category off the record first.
        const jar = new CookieJar();
        const url = 'https://www.trapicheos.net/';
        jar.setCookieSync('Cookie_Consent=old; Path=/', url);
        jar.setCookieSync(CATEGORY + 'basis=true; Path=/', url);
        let early = null;
        const dom = new JSDOM('<!doctype html><html><head><script>' + reject +
            '</script><script>window.__early = ' +
            'window.chCookieConsentRR.state().refused.slice();</script>' +
            '</head><body><div class="cookie-consent-div" style="display:none">' +
            lookandfin('basis') + '</div></body></html>',
            { url, cookieJar: jar, runScripts: 'dangerously',
                virtualConsole: new VirtualConsole() });
        early = Array.from(dom.window.__early);
        assert.deepEqual(early, [ 'basis' ], 'refused off the record at boot');
        await settle(150);
        const w = dom.window;
        assert.equal(cookies(w).get(CATEGORY + 'basis'), 'true');
        assert.ok(w.chCookieConsentRR.state().allowed.includes('basis'));
        assert.equal(w.chCookieConsentRR.state().refused.includes('basis'), false);
    });

    // Measured on teigundzeug.de: their form with no category in it, only
    // their two buttons. The site has none of their four.
    it('writes none of their four names beside a form with no category', async ( ) => {
        const w = win({ html: page(saveOnly([])) });
        await settle(150);
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().refused), []);
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), undefined);
        assert.equal(w.chCookieConsentRR.state().removed, 1);
    });

    it('writes none of them on a later page of such a site', async ( ) => {
        const w = win({
            html: page('<p id="content">page</p>'),
            before: ww => { ww.document.cookie = 'Cookie_Consent=old; path=/'; },
        });
        await settle(150);
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().refused), []);
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), undefined);
    });

    it('never widens past the form once it has read one', async ( ) => {
        const w = win();
        await settle(300);
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'analytics', 'tracking', 'marketing' ]
        );
        assert.equal(cookies(w).get(CATEGORY + 'social_media'), undefined);
    });

    /**************************************************************************/

    it('takes their banner out and leaves the page', ( ) => {
        const w = win();
        assert.equal(w.document.querySelector('.ch-cookie-consent'), null);
        assert.ok(w.document.getElementById('content'));
        assert.ok(
            w.document.querySelector('.trapicheos-cookies-manager'),
            'their wrapper is the site\u0027s own markup, not theirs'
        );
        assert.equal(w.chCookieConsentRR.state().removed, 1);
    });

    // Their own positioning sets one of these to the banner's height and
    // their own submit clears both, so this clears both - which only shows
    // on a page where something has set one, their own script being gone.
    it('clears the margins their positioning sets', ( ) => {
        const w = win({
            before: ww => {
                ww.document.body.style.marginTop = '180px';
                ww.document.body.style.marginBottom = '40px';
            },
        });
        assert.equal(w.document.body.style.marginTop, '');
        assert.equal(w.document.body.style.marginBottom, '');
    });

    /**************************************************************************/

    // Their own event, at their own target, carrying the button theirs would
    // have carried for this answer.
    it('fires their event where theirs fires it', ( ) => {
        const w = win();
        assert.equal(w.__events.length, 1);
        assert.equal(w.__atWindow.length, 0, 'not at the window');
        const event = w.__events[0];
        assert.equal(event.type, 'cookie-consent-form-submit-successful');
        assert.equal(event.target, w.document);
        assert.equal(
            event.detail.getAttribute('name'),
            'cookie_consent[use_only_functional_cookies]',
            'their refusal button, as a click on it would have'
        );
    });

    it('hands the listener a button that is still in the document', ( ) => {
        const w = win();
        const button = w.__events[0].detail;
        assert.ok(button.closest('form'), 'theirs fires before the banner goes');
    });

    // Their README hands this event to a site for its own functionality,
    // and a reload is the usual one: with no banner, nothing was clicked.
    it('fires nothing on a page with no banner to answer', async ( ) => {
        const w = win({
            html: '<!doctype html><html lang="es"><head>' +
                '<script src="' + SRC + '"></script></head>' +
                '<body><p id="content">page</p></body></html>',
            before: ww => {
                ww.document.cookie = 'Cookie_Consent=old; path=/';
                ww.document.cookie = CATEGORY + 'analytics=false; path=/';
            },
        });
        await settle(150);
        assert.equal(w.__events.length, 0);
        assert.equal(w.chCookieConsentRR.state().told, 0);
    });

    // Their event runs the page's own listeners in the middle of the pass,
    // and a listener that takes the banner out itself must not cut it short.
    it('finishes the pass where a listener removes their banner itself', ( ) => {
        const w = win({
            before: ww => {
                ww.document.body.style.marginTop = '180px';
                ww.document.addEventListener(
                    'cookie-consent-form-submit-successful',
                    event => { event.detail.closest('.ch-cookie-consent').remove(); });
            },
        });
        assert.equal(w.document.querySelector('.ch-cookie-consent'), null);
        assert.equal(w.chCookieConsentRR.state().removed, 1);
        assert.equal(w.document.body.style.marginTop, '', 'margins cleared');
    });

    it('fires it once, not once a pass', async ( ) => {
        const w = win();
        await settle(300);
        assert.equal(w.__events.length, 1);
        assert.equal(w.chCookieConsentRR.state().told, 1);
    });

    // Their default shape, and the one this had no fixture for: no
    // accept-all button, a save that posts whatever the radios say, and
    // category names that are the site's own.
    it('answers their default shape, with only a save button', ( ) => {
        const w = win({
            html: '<!doctype html><html lang="de"><head>' +
                '<script src="' + SRC + '"></script></head><body>' +
                '<p id="content">page</p>' + saveOnly() + '</body></html>',
        });
        const held = cookies(w);
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'matomo', 'youtube', 'open_street_map' ]
        );
        assert.equal(held.get(CATEGORY + 'matomo'), 'false');
        assert.equal(held.get(CATEGORY + 'save'), undefined);
        assert.ok(held.get('Cookie_Consent'));
        assert.equal(w.document.querySelector('.ch-cookie-consent'), null);
        assert.equal(
            w.__events[0].detail.getAttribute('name'),
            'cookie_consent[save]',
            'the only button there is to carry'
        );
    });

    // A form of theirs can have no action at all - measured on
    // commune-cransmontana.ch, where their own script falls back to
    // location.href. Nothing is posted here either way.
    it('answers a form of theirs with no action', ( ) => {
        const w = win({
            html: '<!doctype html><html lang="fr"><head>' +
                '<script src="' + SRC + '"></script></head><body>' +
                saveOnly([ 'analytics' ])
                    .replace(' action="/cookie-consent-form-action"', '') +
                '</body></html>',
        });
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused), [ 'analytics' ]
        );
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), 'false');
    });

    /**************************************************************************/

    it('posts nothing to their form action', async ( ) => {
        const asked = [];
        const w = win({
            before: ww => {
                ww.fetch = url => {
                    asked.push(String(url));
                    return Promise.reject();
                };
                ww.XMLHttpRequest = class {
                    open(method, url) { asked.push(String(url)); }
                    send( ) {}
                    setRequestHeader( ) {}
                };
                ww.navigator.sendBeacon = url => {
                    asked.push(String(url));
                    return true;
                };
            },
        });
        await settle(300);
        assert.deepEqual(asked, []);
        assert.ok(w.chCookieConsentRR, 'and it still ran');
    });

    // Their other global, a top-level function declaration in their file.
    // The string pinned here is the body their own script posted on the live
    // markup, read off a stubbed XMLHttpRequest.
    it('answers their serializeForm with what theirs posts', ( ) => {
        const w = win({ html: PAGE });
        assert.equal(typeof w.serializeForm, 'function');
        const dom2 = boot();
        const form = dom2.window.document.createElement('div');
        form.innerHTML = banner();
        const inner = form.querySelector('form');
        const button = inner.querySelector(
            '[name="cookie_consent[use_only_functional_cookies]"]'
        );
        assert.equal(
            decodeURIComponent(w.serializeForm(inner, button)),
            'cookie_consent[analytics]=false' +
            '&cookie_consent[tracking]=false' +
            '&cookie_consent[marketing]=false' +
            '&cookie_consent[_token]=e3b09130cb4d7e3f.uXQkDI80txHz' +
            '&cookie_consent[use_only_functional_cookies]='
        );
    });
});

/******************************************************************************/

// Their categories are content categories as often as they are tracking
// ones - a site puts its videos, its maps and its podcast player behind
// them, and their gating is server-side, so nothing is rendered in their
// place until the category reads true.
describe('chcookieconsent-reject, with categories a filter allows', ( ) => {
    const ZOO = [ 'matomo', 'youtube', 'open_street_map', 'podigee' ];
    // Their save button beside the other two, which is what that site
    // renders: its banner is not their simplified one.
    const zooBanner = banner(ZOO).replace(
        '<button type="button" id="cookie_consent_use_only_functional_cookies"',
        '<button type="button" id="cookie_consent_save"' +
        ' name="cookie_consent[save]" class="btn ch-cookie-consent__btn">' +
        'Speichern</button>' +
        '<button type="button" id="cookie_consent_use_only_functional_cookies"'
    );
    const zooPage = '<!doctype html><html lang="de"><head>' +
        '<script src="' + SRC + '"></script></head><body>' +
        '<p id="content">page</p>' + zooBanner + '</body></html>';

    it('writes true for the ones it names and false for the rest', ( ) => {
        const w = win({
            code: withArgs('youtube', 'open_street_map', 'podigee'),
            html: zooPage,
        });
        const held = cookies(w);
        assert.equal(held.get(CATEGORY + 'youtube'), 'true');
        assert.equal(held.get(CATEGORY + 'open_street_map'), 'true');
        assert.equal(held.get(CATEGORY + 'podigee'), 'true');
        assert.equal(held.get(CATEGORY + 'matomo'), 'false');
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().allowed).sort(),
            [ 'open_street_map', 'podigee', 'youtube' ]
        );
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused), [ 'matomo' ]
        );
    });

    // One argument, three arguments, and their own name for all of them.
    it('takes one name, or three, or a star', ( ) => {
        const one = cookies(win({ code: withArgs('youtube'), html: zooPage }));
        assert.equal(one.get(CATEGORY + 'youtube'), 'true');
        assert.equal(one.get(CATEGORY + 'podigee'), 'false');
        const all = cookies(win({ code: withArgs('*'), html: zooPage }));
        for ( const slug of ZOO ) {
            assert.equal(all.get(CATEGORY + slug), 'true', slug);
        }
    });

    it('does not care how the filter cases a name', ( ) => {
        const held = cookies(win({
            code: withArgs('YouTube', ' Open_Street_Map '), html: zooPage,
        }));
        assert.equal(held.get(CATEGORY + 'youtube'), 'true');
        assert.equal(held.get(CATEGORY + 'open_street_map'), 'true');
    });

    // Nor how the site cases its own - their categories are a config list,
    // and their getCookieCategoryName pastes the name on verbatim, so the
    // cookie keeps the site's spelling while the filter need not.
    it('does not care how the site cases its own', ( ) => {
        const w = win({
            code: withArgs('openstreetmap'),
            html: '<!doctype html><html lang="de"><head>' +
                '<script src="' + SRC + '"></script></head><body>' +
                banner([ 'Matomo', 'OpenStreetMap' ]) + '</body></html>',
        });
        const held = cookies(w);
        assert.equal(held.get(CATEGORY + 'OpenStreetMap'), 'true');
        assert.equal(held.get(CATEGORY + 'openstreetmap'), undefined);
        assert.equal(held.get(CATEGORY + 'Matomo'), 'false');
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().allowed),
            [ 'OpenStreetMap' ]
        );
    });

    // A name the site does not use writes nothing, and the line's two lists
    // are the site's own, so a typo shows up as a name in neither.
    it('ignores a name the site does not have', ( ) => {
        let out;
        const w = win({
            code: withArgs('vimeo'), html: zooPage,
            before: ww => { out = lines(ww); },
        });
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().allowed), []);
        assert.equal(cookies(w).get(CATEGORY + 'vimeo'), undefined);
        const line = out.find(text => text.includes('chcookieconsent'));
        assert.match(line, /allowed=none/);
        assert.match(line, /refused=matomo,youtube,open_street_map,podigee/);
    });

    // Their save button posts a mixed answer; their functional-only button
    // posts a flat refusal. The event carries the one that fits.
    it('carries their save button for a mixed answer', ( ) => {
        const w = win({ code: withArgs('youtube'), html: zooPage });
        assert.equal(
            w.__events[0].detail.getAttribute('name'),
            'cookie_consent[save]'
        );
    });

    it('carries their functional-only button for a flat refusal', ( ) => {
        const w = win({ html: zooPage });
        assert.equal(
            w.__events[0].detail.getAttribute('name'),
            'cookie_consent[use_only_functional_cookies]'
        );
    });

    it('says both lists on its line', ( ) => {
        let out;
        win({
            code: withArgs('youtube', 'podigee'), html: zooPage,
            before: ww => { out = lines(ww); },
        });
        const line = out.find(text => text.includes('chcookieconsent'));
        assert.match(line, /refused=matomo,open_street_map/);
        assert.match(line, /allowed=youtube,podigee/);
    });

    // uBO calls a resource that opens with "function name(" by name and
    // substitutes {{1}} into anything else. This one has to stay the second
    // kind: were it the first, the placeholders would ship as written and a
    // filter naming a category would do nothing at all, silently, because
    // uBO wraps a scriptlet in an empty catch.
    it('takes its arguments the way uBO hands them to a resource', ( ) => {
        assert.equal(/^function\s+([^(\s]+)\s*\(/.test(reject), false);
        assert.ok(reject.includes("'{{1}}', '{{2}}', '{{3}}'"));
        // And as a redirect, which carries no arguments, the placeholders
        // stay as they are and match no category.
        const w = win({ html: zooPage });
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().allowed), []);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), 'false');
    });

    // A site that needs the names needs two lines, and both of them are this
    // resource: the scriptlet carries the names, the redirect keeps their
    // real file from loading. Whichever runs first has to win.
    it('leaves the first copy of itself alone', ( ) => {
        const dom = boot({
            code: withArgs('youtube', 'podigee'), html: zooPage,
        });
        const w = dom.window;
        const first = cookies(w).get(CATEGORY + 'youtube');
        const before = w.chCookieConsentRR.state();
        // The redirect's copy, arriving where their script tag is.
        w.eval(reject);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), first, 'still true');
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().allowed),
            Array.from(before.allowed)
        );
        assert.equal(w.chCookieConsentRR.state().written, before.written);
    });
});

/******************************************************************************/

// Their http_only option defaults to true, and a page is not allowed to
// replace an HttpOnly cookie. So a visitor who accepted before this was
// installed cannot be walked back from here - and the resource says so
// rather than reporting a refusal it did not manage to store.
describe('chcookieconsent-reject, against their HttpOnly default', ( ) => {
    const withJar = async (given, options = {}) => {
        const jar = new CookieJar();
        const url = 'https://www.trapicheos.net/';
        for ( const line of given ) { jar.setCookieSync(line, url); }
        const virtualConsole = new VirtualConsole();
        const lines = [];
        virtualConsole.on('info', message => { lines.push(String(message)); });
        const markup = options.wrapper !== undefined
            ? '<div class="cookie-consent-div" style="' + options.wrapper +
                '">' + banner() + '</div>'
            : banner();
        const dom = new JSDOM(
            '<!doctype html><html lang="es"><head></head><body' +
            (options.margin !== undefined
                ? ' style="margin-bottom: ' + options.margin + '"'
                : '') +
            '><script>' + reject + '</script>' + markup + '</body></html>',
            { url, runScripts: 'dangerously', virtualConsole, cookieJar: jar }
        );
        await settle(60);
        return { w: dom.window, jar, url, lines };
    };

    it('reports the writes their own flag blocks', async ( ) => {
        const { w, jar, url } = await withJar([
            'Cookie_Consent=Mon, 05 Oct 2026 10:00:00 +0200; Path=/; HttpOnly',
            'Cookie_Consent_Key=68e1f0a1b2c3d; Path=/; HttpOnly',
            'Cookie_Category_analytics=true; Path=/; HttpOnly',
            'Cookie_Category_tracking=true; Path=/; HttpOnly',
            'Cookie_Category_marketing=true; Path=/; HttpOnly',
        ]);
        const state = w.chCookieConsentRR.state();
        assert.equal(state.written, 0, 'not one of them took');
        assert.equal(state.blocked, 5);
        const stored = jar.getCookiesSync(url, { http: true });
        assert.equal(
            stored.find(c => c.key === 'Cookie_Category_analytics').value,
            'true',
            'theirs stands, and nothing in a page can change that'
        );
        // And their form stays. With the record unreplaceable, their own
        // banner is the only place the visitor can change the answer, so
        // taking it out would stand them with the answer they have.
        assert.ok(
            w.document.querySelector('.ch-cookie-consent'),
            'their form is the only route left, so it stays'
        );
        assert.equal(state.removed, 0);
        assert.equal(state.left, 1);
        assert.equal(state.told, 0, 'and no event, because nothing was stored');
    });

    // The other half of leaving their banner: the space the page has
    // reserved for it stays reserved. Their own submit clears those margins
    // because their own banner has gone with it.
    it('keeps the space the page reserved for a banner it leaves', async ( ) => {
        const { w } = await withJar([
            'Cookie_Consent=old; Path=/; HttpOnly',
            'Cookie_Consent_Key=68e1f0a1b2c3d; Path=/; HttpOnly',
            'Cookie_Category_analytics=true; Path=/; HttpOnly',
            'Cookie_Category_tracking=true; Path=/; HttpOnly',
            'Cookie_Category_marketing=true; Path=/; HttpOnly',
        ], { margin: '180px' });
        assert.ok(w.document.querySelector('.ch-cookie-consent'));
        assert.equal(w.document.body.style.marginBottom, '180px');
    });

    // Measured on zoo-frankfurt.de: once a record exists they serve the
    // banner again inside the site's own hidden wrapper, as a settings panel
    // to re-open. Nobody can see it, and it is the only way to change an
    // answer.
    it('leaves a banner the page is keeping out of sight', async ( ) => {
        const { w } = await withJar([ 'Cookie_Category_matomo=true; Path=/' ], {
            wrapper: 'position: fixed; display: none;',
        });
        assert.ok(w.document.querySelector('.ch-cookie-consent'));
        assert.equal(w.chCookieConsentRR.state().left, 1);
        assert.equal(w.chCookieConsentRR.state().removed, 0);
        // The refusal is still stored - this flag is theirs to set and that
        // site does not set it.
        // Their consent, their key, the form's three categories - and the
        // matomo their record already carries as true, which is a category of
        // the site's even where this page's form does not list it.
        assert.equal(w.chCookieConsentRR.state().written, 6);
        assert.ok(w.document.cookie.includes(CATEGORY + 'matomo=false'));
        // Their event is their click's: a panel nobody clicked is not
        // announced, and the panel is served on every page once a record
        // exists, so announcing it would fire on every page.
        assert.equal(w.chCookieConsentRR.state().told, 0);
    });

    // Left standing, their banner is wired as their own file wires it, so
    // the visitor's own click still posts their form - the only way past
    // their http_only flag - and the site's settings panel is not dead.
    it('lets the visitor answer on a banner it leaves', async ( ) => {
        const { w } = await withJar([
            'Cookie_Consent=old; Path=/; HttpOnly',
            'Cookie_Consent_Key=68e1f0a1b2c3d; Path=/; HttpOnly',
            'Cookie_Category_analytics=true; Path=/; HttpOnly',
            'Cookie_Category_tracking=true; Path=/; HttpOnly',
            'Cookie_Category_marketing=true; Path=/; HttpOnly',
        ]);
        const sent = [];
        w.XMLHttpRequest = function() {
            const xhr = { status: 200, setRequestHeader( ) {} };
            xhr.open = (method, url) => { sent.push(method + ' ' + url); };
            xhr.send = body => { sent.push(body); xhr.onload(); };
            return xhr;
        };
        const heard = [];
        w.document.addEventListener('cookie-consent-form-submit-successful',
            event => { heard.push(event.detail.getAttribute('name')); });
        assert.deepEqual(sent, [], 'nothing until the visitor clicks');
        const button = w.document.querySelector(
            '[name="cookie_consent[use_only_functional_cookies]"]');
        button.click();
        assert.equal(sent[0], 'POST https://www.trapicheos.net/cookies/save');
        assert.ok(sent[1].includes('cookie_consent%5Banalytics%5D=false'));
        assert.ok(sent[1].endsWith('cookie_consent%5Buse_only_functional_cookies%5D='));
        assert.deepEqual(heard, [ 'cookie_consent[use_only_functional_cookies]' ]);
        assert.equal(w.document.querySelector('.ch-cookie-consent').style.display, 'none');
        assert.equal(w.chCookieConsentRR.state().posted, 1);
    });

    // Their file lifts a banner that sits right in the body out of the page
    // flow - fixed to the bottom, or over the top - and this replaces it.
    it('positions a banner it leaves, as their file does', async ( ) => {
        const jar = new CookieJar();
        const url = 'https://www.trapicheos.net/';
        jar.setCookieSync('Cookie_Consent=old; Path=/; HttpOnly', url);
        jar.setCookieSync('Cookie_Consent_Key=k; Path=/; HttpOnly', url);
        for ( const slug of [ 'matomo', 'youtube', 'open_street_map' ] ) {
            jar.setCookieSync(CATEGORY + slug + '=true; Path=/; HttpOnly', url);
        }
        const dom = new JSDOM('<!doctype html><html><head></head><body>' +
            '<script>' + reject + '</script>' + saveOnly() + '</body></html>',
            { url, runScripts: 'dangerously', cookieJar: jar,
                virtualConsole: new VirtualConsole() });
        await settle(60);
        const node = dom.window.document.querySelector('.ch-cookie-consent');
        assert.equal(node.style.position, 'fixed');
        assert.equal(node.style.bottom, '0px');
    });

    // The pass keeps running after load. A panel the site opens is the
    // visitor's own doing, and the next change to the page must not take
    // it out from under them.
    it('keeps a settings panel the site opens', async ( ) => {
        const { w } = await withJar([], {
            wrapper: 'position: fixed; display: none;',
        });
        w.document.querySelector('.cookie-consent-div').style.display = 'block';
        w.document.body.appendChild(w.document.createElement('span'));
        await settle(200);
        assert.ok(w.document.querySelector('.ch-cookie-consent'));
        assert.equal(w.chCookieConsentRR.state().removed, 0);
    });

    // A banner that arrives in more than one chunk is wired once it is
    // whole, as theirs is at DOMContentLoaded.
    it('wires the buttons that arrive after the banner does', async ( ) => {
        const jar = new CookieJar();
        const url = 'https://www.trapicheos.net/';
        jar.setCookieSync('Cookie_Consent=old; Path=/; HttpOnly', url);
        jar.setCookieSync('Cookie_Consent_Key=k; Path=/; HttpOnly', url);
        jar.setCookieSync(CATEGORY + 'analytics=true; Path=/; HttpOnly', url);
        const html = banner([ 'analytics' ]);
        const cut = html.indexOf('<div class="ch-cookie-consent__btn-group">');
        const head = html.slice(0, cut) + '</div></form></div></div>';
        let state = 'loading';
        const dom = new JSDOM('<!doctype html><html><head></head><body>' +
            '<script>' + reject + '</script></body></html>', {
            url, cookieJar: jar, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
            beforeParse: ww => {
                Object.defineProperty(ww.document, 'readyState',
                    { get: ( ) => state, configurable: true });
                // jsdom's own ready events come at once; held back here
                // until the test says the parse is done.
                for ( const type of [ 'DOMContentLoaded', 'load' ] ) {
                    ww.addEventListener(type, event => {
                        if ( state === 'loading' ) {
                            event.stopImmediatePropagation();
                        }
                    }, true);
                }
            },
        });
        const d = dom.window.document;
        // The parser's own path: the banner's first part, a pass, the rest.
        d.body.insertAdjacentHTML('beforeend', head);
        // Past the observer's 100ms debounce, so a pass sees the half banner.
        await settle(250);
        assert.equal(
            d.querySelectorAll('.ch-cookie-consent__btn').length, 0,
            'only the first part is in when that pass runs'
        );
        d.querySelector('.ch-cookie-consent__form').insertAdjacentHTML(
            'beforeend', html.slice(cut, html.indexOf('</div></form>')));
        await settle(60);
        state = 'interactive';
        d.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
        await settle(60);
        const sent = [];
        dom.window.XMLHttpRequest = function() {
            return { open( ) {}, setRequestHeader( ) {},
                send: body => { sent.push(body); } };
        };
        d.querySelector('.ch-cookie-consent__btn').click();
        assert.equal(sent.length, 1);
    });

    it('wires one only once, however many passes see it', async ( ) => {
        const { w } = await withJar([ 'Cookie_Category_matomo=true; Path=/' ], {
            wrapper: 'position: fixed; display: none;',
        });
        await settle(200);
        const sent = [];
        w.XMLHttpRequest = function() {
            return { open( ) {}, setRequestHeader( ) {},
                send: body => { sent.push(body); } };
        };
        w.document.querySelector('.ch-cookie-consent__btn').click();
        assert.equal(sent.length, 1);
    });

    it('stores the refusal where they turned their flag off', async ( ) => {
        const { w, jar, url } = await withJar([
            'Cookie_Category_analytics=true; Path=/',
            'Cookie_Category_tracking=true; Path=/',
        ]);
        assert.equal(w.chCookieConsentRR.state().blocked, 0);
        const stored = jar.getCookiesSync(url, { http: true });
        assert.equal(
            stored.find(c => c.key === 'Cookie_Category_analytics').value,
            'false'
        );
    });
});

/******************************************************************************/

describe('chcookieconsent, at document_start', ( ) => {
    // Their template puts their script tag inside the banner, immediately
    // above the markup, so at the point this runs there is no form to read
    // the categories off and no banner to take out.
    const parse = () => {
        const virtualConsole = new VirtualConsole();
        const lines = [];
        virtualConsole.on('info', message => { lines.push(String(message)); });
        const heard = [];
        const dom = new JSDOM(
            '<!doctype html><html lang="es"><head><title>t</title></head>' +
            '<body><p id="content">page</p>' +
            '<script>' + reject + '</script>' + banner() +
            '<p id="after">tail</p></body></html>',
            {
                url: URL_PAGE, runScripts: 'dangerously', virtualConsole,
                beforeParse(w) {
                    // A page's own listener, registered where a page
                    // registers one - after the resource has already run.
                    w.document.addEventListener('DOMContentLoaded', ( ) => {
                        w.document.addEventListener(
                            'cookie-consent-form-submit-successful',
                            event => { heard.push(event.detail); }
                        );
                    });
                },
            }
        );
        return { dom, w: dom.window, lines, heard };
    };

    it('reads their form and takes their banner out', async ( ) => {
        const { w } = parse();
        await settle(400);
        assert.equal(w.document.querySelector('.ch-cookie-consent'), null);
        assert.ok(w.document.getElementById('content'));
        assert.ok(w.document.getElementById('after'), 'and the rest parsed');
        assert.deepEqual(
            Array.from(w.chCookieConsentRR.state().refused),
            [ 'analytics', 'tracking', 'marketing' ]
        );
        assert.equal(cookies(w).get(CATEGORY + 'social_media'), undefined);
    });

    it('fires their event late enough for a page to hear it', async ( ) => {
        const { w, heard } = parse();
        await settle(400);
        assert.equal(heard.length, 1);
        assert.equal(
            heard[0].getAttribute('name'),
            'cookie_consent[use_only_functional_cookies]'
        );
    });

    // A line said at the top of the script would report refused=none on
    // every page that loads the way a page actually loads.
    it('says its line once, with what settled', async ( ) => {
        const { lines } = parse();
        await settle(400);
        const said = lines.filter(line => line.includes('chcookieconsent'));
        assert.equal(said.length, 1, said.join('\n'));
        assert.match(said[0], /cookie=Cookie_Consent written=5 blocked=0/);
        assert.match(said[0], /refused=analytics,tracking,marketing/);
        assert.match(said[0], /removed=1 told=1/);
        assert.match(said[0], /banner=none parked=none posted=none logged=none/);
    });

    it('says so on the line where it left their banner alone', async ( ) => {
        const jar = new CookieJar();
        const url = URL_PAGE;
        // All of them, as their own server sets them: a run where only the
        // consent cookie is theirs still stores the categories, and those
        // are a working refusal, so the banner goes in that case.
        for ( const line of [
            'Cookie_Consent=old; Path=/; HttpOnly',
            'Cookie_Consent_Key=68e1f0a1b2c3d; Path=/; HttpOnly',
            'Cookie_Category_analytics=true; Path=/; HttpOnly',
            'Cookie_Category_tracking=true; Path=/; HttpOnly',
            'Cookie_Category_marketing=true; Path=/; HttpOnly',
        ] ) { jar.setCookieSync(line, url); }
        const virtualConsole = new VirtualConsole();
        const lines = [];
        virtualConsole.on('info', message => { lines.push(String(message)); });
        new JSDOM(
            '<!doctype html><html lang="es"><head></head><body>' +
            '<script>' + reject + '</script>' + banner() + '</body></html>',
            { url, runScripts: 'dangerously', virtualConsole, cookieJar: jar }
        );
        await settle(80);
        const said = lines.filter(line => line.includes('chcookieconsent'));
        assert.equal(said.length, 1);
        assert.match(said[0], /written=0 blocked=5/);
        assert.match(said[0], /removed=0 told=0 banner=left/);
    });
});

/******************************************************************************/

describe('chcookieconsent, after load', ( ) => {
    const plain = '<!doctype html><html><head><script src="' + SRC +
        '"></script></head><body><p id="content">page</p>' + banner() +
        '</body></html>';
    const spy = w => {
        const calls = [];
        const qsa = w.document.querySelectorAll;
        w.document.querySelectorAll = function(selector) {
            calls.push(String(selector));
            return qsa.call(this, selector);
        };
        return calls;
    };

    // Their categories are read off a selector that walks the page; a
    // change that brings no form or banner of theirs does not pay for it.
    it('does not read their categories again for an unrelated change', async ( ) => {
        const w = win({ html: plain });
        await settle(250);
        const calls = spy(w);
        const before = w.chCookieConsentRR.state().passes;
        w.document.body.appendChild(w.document.createElement('span'));
        await settle(250);
        assert.ok(w.chCookieConsentRR.state().passes > before, 'a pass ran');
        assert.equal(calls.filter(c => c.includes('cookie_consent[')).length, 0);
    });

    // A panel of theirs loaded in after the page is a new form, and its
    // categories are read.
    it('reads the categories of a form that arrives later', async ( ) => {
        const w = win({ html: '<!doctype html><html><head><script src="' +
            SRC + '"></script></head><body><p id="content">page</p>' +
            '<form name="other"></form></body></html>',
            before: ww => { ww.document.cookie = 'Cookie_Consent=old; path=/'; } });
        await settle(250);
        // Their form alone, as a settings page renders it - no banner of
        // theirs around it, so only the count of forms says it came.
        const markup = saveOnly([ 'youtube' ]);
        w.document.body.insertAdjacentHTML('beforeend', markup.slice(
            markup.indexOf('<form'), markup.lastIndexOf('</div>')));
        assert.equal(w.document.querySelector('.ch-cookie-consent'), null);
        await settle(250);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), 'false');
    });

    // A form's fields are named properties of it in a browser - jsdom does
    // not do this, so it is done by hand here - and a field called name,
    // classList or getAttribute answers for the form's own.
    it('finds their form by name even where its fields shadow it', async ( ) => {
        const w = win({ html: '<!doctype html><html><head><script src="' +
            SRC + '"></script></head><body>' +
            '<form id="odd"><input name="classList"></form>' +
            '<form name="cookie_consent"><input name="name" value="x">' +
            '</form></body></html>',
            before: ww => {
                const [ odd, theirs ] = ww.document.forms;
                const field = theirs.elements[0];
                for ( const form of [ odd, theirs ] ) {
                    for ( const key of [ 'name', 'classList', 'getAttribute' ] ) {
                        Object.defineProperty(form, key,
                            { value: field, configurable: true });
                    }
                }
            } });
        await settle(250);
        assert.equal(cookies(w).get(CATEGORY + 'analytics'), undefined,
            'their form is here, so not their four names');
    });

    // Their show route fetched behind a "cookie settings" link: a banner of
    // theirs that the page's own script adds once the document is parsed.
    // Theirs never touches one that comes later, and it is the visitor's
    // only way back to their answer.
    const bare = '<!doctype html><html><head><script src="' + SRC +
        '"></script></head><body><p id="content">page</p>' +
        '<a id="settings" href="#">Cookie settings</a></body></html>';
    const opened = async (before) => {
        const w = win({ html: bare, before });
        await settle(250);
        w.document.body.insertAdjacentHTML('beforeend', saveOnly());
        await settle(250);
        return w;
    };

    it('leaves a banner the page adds after load', async ( ) => {
        for ( const before of [ undefined, ww => {
            ww.document.cookie = 'Cookie_Consent=old; path=/';
        } ] ) {
            const w = await opened(before);
            const panel = w.document.querySelector('.ch-cookie-consent');
            assert.ok(panel, 'still there');
            assert.equal(w.chCookieConsentRR.state().removed, 0);
            assert.equal(w.chCookieConsentRR.state().left, 1);
            // A change after it does not take it either.
            w.document.body.appendChild(w.document.createElement('span'));
            await settle(250);
            assert.ok(w.document.querySelector('.ch-cookie-consent'));
        }
    });

    it('says nothing for it, since nobody clicked', async ( ) => {
        const w = await opened();
        assert.equal(w.__events.length, 0);
        assert.equal(w.chCookieConsentRR.state().told, 0);
    });

    // The site that adds it wires it, as it has to with theirs; wiring it
    // here as well would post its form twice.
    it('leaves its buttons and its place to the page', async ( ) => {
        const w = await opened();
        const panel = w.document.querySelector('.ch-cookie-consent');
        assert.equal(panel.style.position, '');
        assert.equal(w.document.body.style.marginBottom, '');
        w.document.querySelector('[name="cookie_consent[save]"]').click();
        assert.equal(w.chCookieConsentRR.state().posted, 0);
    });
});

/******************************************************************************/

describe('chcookieconsent-reject-unblock', ( ) => {
    // Their five on zoo-frankfurt.de, in the order their /de page has them.
    const ZOO = [ 'podigee', 'youtube', 'open_street_map', 'kulturkurier', 'matomo' ];
    const zooPage = slugs => '<!doctype html><html lang="de"><head>' +
        '<script src="' + SRC + '"></script></head><body>' +
        saveOnly(slugs) + '</body></html>';

    it('allows the categories their embeds sit behind, and no others', async ( ) => {
        const w = win({ code: unblock, html: zooPage(ZOO) });
        await settle(150);
        const c = cookies(w);
        assert.equal(c.get(CATEGORY + 'youtube'), 'true');
        assert.equal(c.get(CATEGORY + 'podigee'), 'true');
        assert.equal(c.get(CATEGORY + 'open_street_map'), 'true');
        assert.equal(c.get(CATEGORY + 'matomo'), 'false', 'their analytics');
        assert.equal(c.get(CATEGORY + 'kulturkurier'), 'false', 'a name it does not know');
        assert.equal(w.chCookieConsentRR.name, 'chcookieconsent-reject-unblock');
        assert.equal(w.chCookieConsentRR.mode, 'reject-unblock');
    });

    it('matches whole names, not words inside one', async ( ) => {
        const w = win({ code: unblock,
            html: zooPage([ 'social_media', 'heatmaps', 'youtube_tracking', 'Media' ]) });
        await settle(150);
        const c = cookies(w);
        assert.equal(c.get(CATEGORY + 'social_media'), 'false');
        assert.equal(c.get(CATEGORY + 'heatmaps'), 'false');
        assert.equal(c.get(CATEGORY + 'youtube_tracking'), 'false');
        assert.equal(c.get(CATEGORY + 'Media'), 'true', 'but not their case');
    });

    // The list is the unblock resource's alone: the plain one, served as a
    // redirect with no names, refuses all five.
    it('leaves the plain resource refusing them', async ( ) => {
        const w = win({ html: zooPage(ZOO) });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), 'false');
        assert.deepEqual(Array.from(w.chCookieConsentRR.state().allowed), []);
    });

    // On a later page there is no form; the record is the list, and the
    // embeds stay allowed off it.
    it('keeps them allowed on a later page', async ( ) => {
        const w = win({ code: unblock,
            html: '<!doctype html><html><head><script src="' + SRC +
                '"></script></head><body><p>page</p></body></html>',
            before: ww => {
                ww.document.cookie = 'Cookie_Consent=old; path=/';
                for ( const slug of ZOO ) {
                    ww.document.cookie = CATEGORY + slug + '=false; path=/';
                }
            },
        });
        await settle(150);
        assert.equal(cookies(w).get(CATEGORY + 'youtube'), 'true');
        assert.equal(cookies(w).get(CATEGORY + 'matomo'), 'false');
    });

    it('says its own name on its line', async ( ) => {
        const w = win({ code: unblock, html: zooPage(ZOO),
            before: ww => { ww.__lines = lines(ww); } });
        await settle(150);
        assert.ok(w.__lines.some(line =>
            line.startsWith('[consent-rr] chcookieconsent-reject-unblock ') &&
            line.includes('allowed=podigee,youtube,open_street_map')), w.__lines.join('\n'));
    });

    it('is pointed at zoo-frankfurt.de, above the plain rule', ( ) => {
        const rules = filtersText.split('\n').filter(line =>
            line.startsWith('!') === false &&
            line.includes('redirect=chcookieconsent-reject-unblock.js'));
        assert.deepEqual(rules, [
            '/chcookieconsent/js/cookie_consent.js$script,' +
            'redirect=chcookieconsent-reject-unblock.js:10,domain=zoo-frankfurt.de',
        ]);
    });
});

/******************************************************************************/

describe('chcookieconsent, the list', ( ) => {
    it('is pinned at the version the package names', ( ) => {
        assert.equal(versions.chcookieconsent, '1.2.2');
    });

    // Every Symfony app serves the bundle's assets from the same path.
    it('names their bundle path, not a host', ( ) => {
        assert.ok(filtersText.includes(
            '\n/chcookieconsent/js/cookie_consent.js$script,' +
            'redirect=chcookieconsent-reject.js'
        ));
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            if ( line.includes('chcookieconsent') === false ) { continue; }
            assert.equal(/trapicheos/.test(line), false, line);
        }
    });

    // Every one of these served on a live page; expodom.hu's is a theme's
    // own copy, deeper than the bundle path.
    it('matches the urls their sites serve', ( ) => {
        const rule = filtersText.split('\n').find(line =>
            line.includes('redirect=chcookieconsent-reject.js'));
        const path = rule.slice(0, rule.indexOf('$'));
        for ( const url of [
            'https://www.guichetdusavoir.org/bundles/chcookieconsent/js/cookie_consent.js',
            'https://scientaomicron.com/bundles/chcookieconsent/js/cookie_consent.js',
            'https://www.trapicheos.net/bundles/chcookieconsent/js/cookie_consent.js',
            'https://commune-cransmontana.ch/bundles/chcookieconsent/js/cookie_consent.js',
            'https://www.expodom.hu/bundles/_themes/expodom/hu/chcookieconsent/js/cookie_consent.js?v=1795701499',
            'https://teigundzeug.de/bundles/chcookieconsent/js/cookie_consent.js',
            'https://static.lookandfin.com/bundles/chcookieconsent/js/cookie_consent.js',
            'https://www.zoo-frankfurt.de/bundles/chcookieconsent/js/cookie_consent.js',
        ] ) {
            assert.ok(url.includes(path), url);
        }
    });

    it('leaves their stylesheet and their endpoint alone', ( ) => {
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            assert.equal(/cookie_consent\.css/.test(line), false, line);
            assert.equal(/cookies\/save/.test(line), false, line);
        }
    });

    it('says in the list why it cannot be blocked instead', ( ) => {
        assert.match(filtersText, /THEIR SERVER WRITES THE CONSENT/);
        assert.match(filtersText, /type="button"/);
        assert.match(filtersText, /THEIR HTTP_ONLY DEFAULT/);
    });
});
