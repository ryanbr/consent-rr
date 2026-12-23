/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
} from './helpers.mjs';

const URL = 'https://www.almbrand.dk/';

// Parked the way Cookie Information parks: no src at all, the real url in
// data-consent-src, the category in data-category-consent.
const PAGE = '<html lang="da"><head>' +
    '<script id="nec" data-category-consent="cookie_cat_necessary" ' +
    'data-consent-src="https://n.example/n.js"></' + 'script>' +
    '<script id="stat" data-category-consent="cookie_cat_statistic" ' +
    'data-consent-src="https://s.example/s.js"></' + 'script>' +
    '</head><body>' +
    '<iframe id="yt" data-category-consent="cookie_cat_marketing" ' +
    'data-consent-src="https://www.youtube.com/embed/x"></iframe>' +
    '<img id="px" data-category-consent="cookie_cat_unclassified" ' +
    'data-consent-src="https://p.example/p.gif">' +
    '<p id="content">x</p></body></html>';

let reject;
let unblock;
// The last thing announced is Matomo's queue, so once it is there the round
// is over: wait for that rather than for a guessed time.
const announced = async (...doms) => {
    for ( let waited = 0; waited < 3000; waited += 10 ) {
        if ( doms.every(dom => dom.window._mtm !== undefined) ) { return; }
        await settle(10);
    }
    throw new Error('never announced');
};
const plainLayer = w => Array.from(w.dataLayer, entry =>
    JSON.parse(JSON.stringify(entry.length === undefined ? entry : Array.from(entry))));

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('cookieinformation-reject.js');
    unblock = resources.get('cookieinformation-reject-unblock.js');
});

const open = (html = PAGE, before_ = undefined) => {
    const dom = runDom(reject, URL, html, before_);
    return dom;
};
const state = (dom, id) => {
    const el = dom.window.document.getElementById(id);
    if ( el === null ) { return 'gone'; }
    const src = el.getAttribute('src');
    if ( src !== null && src !== '' ) { return src; }
    return el.style.display === 'none' ? 'hidden' : 'parked';
};
const record = dom => JSON.parse(
    cookies(dom.window).get('CookieInformationConsent')
        .split('%').length > 1
        ? decodeURIComponent(cookies(dom.window).get('CookieInformationConsent'))
        : cookies(dom.window).get('CookieInformationConsent')
);

/******************************************************************************/

describe('cookieinformation-reject', ( ) => {
    it('ships as two resources, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('cookieinformation-')).sort();
        assert.deepEqual(names, [
            'cookieinformation-reject-unblock.js', 'cookieinformation-reject.js',
        ]);
        for ( const code of [ reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(code), false);
            assert.equal(/[^\x20-\x7e\t\n]/.test(code), false);
        }
    });

    it('publishes the consent map the page reads', ( ) => {
        const w = open().window;
        assert.deepEqual(JSON.parse(JSON.stringify(w.cicc)), {
            cookie_cat_necessary: true,
            cookie_cat_functional: false,
            cookie_cat_statistic: false,
            cookie_cat_marketing: false,
            cookie_cat_unclassified: false,
        });
        assert.equal(w.isCookieInformationAPIReady, true);
        assert.ok(Array.from(w.cicl).includes('cookie_cat_marketing'));
    });

    it('answers getConsentGivenFor, which is all that reads cicc', ( ) => {
        const w = open().window;
        assert.equal(w.CookieInformation.getConsentGivenFor('cookie_cat_necessary'), true);
        assert.equal(w.CookieInformation.getConsentGivenFor('cookie_cat_marketing'), false);
        // Theirs returns cicc[c] as it is: nothing for a category not in use.
        assert.equal(w.CookieInformation.getConsentGivenFor('nonsense'), undefined);
        const status = w.CookieInformation.getStatusOfUsedConsentTypes();
        assert.equal(status.cookie_cat_statistic, false);
        assert.equal(w.CookieInformation.wasBannerConfirmed(), true);
        assert.equal(w.CookieInformation.wasBannerShown(), false);
    });

    it('records the refusal in their own cookie shape', ( ) => {
        const dom = open();
        const consent = record(dom);
        assert.deepEqual(consent.consents_approved, [ 'cookie_cat_necessary' ]);
        assert.deepEqual(consent.consents_denied, [
            'cookie_cat_functional', 'cookie_cat_statistic',
            'cookie_cat_marketing', 'cookie_cat_unclassified',
        ]);
        assert.equal(consent.consent_domain, 'www.almbrand.dk');
        assert.equal(consent.consent_url, URL);
        assert.ok(consent.timestamp.endsWith('Z'));
        assert.ok(consent.user_uid.length >= 32);
        // In their format, and it stays in the browser.
        assert.equal(typeof consent.user_agent, 'string');
    });

    it('keeps the tenant fields it cannot know, rather than inventing them', ( ) => {
        const dom = open(PAGE, w => {
            w.document.cookie = 'CookieInformationConsent=' + encodeURIComponent(
                JSON.stringify({
                    website_uuid: '3939fe6a-87d9-4644-9314-dde0f11842bc',
                    consent_website: 'Almbrand Sites',
                    user_uid: 'kept-across-visits',
                })
            ) + '; path=/';
        });
        const consent = record(dom);
        assert.equal(consent.website_uuid, '3939fe6a-87d9-4644-9314-dde0f11842bc');
        assert.equal(consent.consent_website, 'Almbrand Sites');
        assert.equal(consent.user_uid, 'kept-across-visits');
    });

    // A refusal as theirs keeps it: 14 days, SameSite=Lax, secure on https,
    // and the value through their encoder, brackets included.
    it('keeps the cookie as theirs keeps a refusal', ( ) => {
        const dom = open(PAGE, w => {
            Object.defineProperty(w.navigator, 'userAgent', {
                configurable: true, get: ( ) => 'Mozilla/5.0 (X11; Linux x86_64)',
            });
        });
        const [ found ] = cookiesInJar(dom, URL, 'CookieInformationConsent');
        assert.equal(found.maxAge, 14 * 86400);
        assert.equal(found.secure, true);
        assert.equal(String(found.sameSite).toLowerCase(), 'lax');
        assert.equal(/[()]/.test(found.value), false);
        assert.equal(found.value.includes('%28X11'), true);
        assert.equal(record(dom).user_agent, 'Mozilla/5.0 (X11; Linux x86_64)');
        const plain = runDom(reject, 'http://www.almbrand.dk/', PAGE);
        const [ insecure ] = cookiesInJar(plain, 'http://www.almbrand.dk/', 'CookieInformationConsent');
        assert.equal(insecure.secure, false);
    });

    it('scopes the cookie the way their own code does', ( ) => {
        const dom = open();
        const found = cookiesInJar(dom, URL, 'CookieInformationConsent');
        assert.equal(found.length, 1);
        assert.equal(found[0].domain, 'almbrand.dk');
        assert.equal(Boolean(found[0].hostOnly), false);
    });

    it('frees a necessary tag and hides the rest', ( ) => {
        const dom = open();
        assert.equal(state(dom, 'nec'), 'https://n.example/n.js');
        assert.equal(state(dom, 'stat'), 'hidden');
        assert.equal(state(dom, 'yt'), 'hidden');
        assert.equal(state(dom, 'px'), 'hidden');
        assert.equal(dom.window.document.getElementById('content').textContent, 'x');
    });

    // Their release puts data-consent-src into src. A url that runs as code,
    // or one that carries its own, is not put there: on a script a data: url
    // is code this origin runs, and their blocker parks network tags, so it is
    // never the real url of a parked one. The necessary category above is the
    // control - it is freed, so this is not passing on a build that frees
    // nothing.
    it('does not put a url that runs as code into src', ( ) => {
        for ( const url of [
            'javascript:window.PWNED=1',
            'JaVaScRiPt:window.PWNED=1',
            'java\tscript:window.PWNED=1',
            'data:text/javascript,window.PWNED=1',
        ] ) {
            const dom = open(PAGE.replace('https://n.example/n.js', url));
            assert.equal(state(dom, 'nec'), 'parked', url);
            assert.equal(dom.window.PWNED, undefined, url);
        }
    });

    // The freed copy keeps data-category-consent, so without a guard the
    // observer sees its own work and frees it again, for ever.
    it('does not free its own work over and over', async ( ) => {
        const dom = open();
        const count = ( ) => dom.window.document
            .querySelectorAll('[data-category-consent]').length;
        const first = count();
        await settle(250);
        assert.equal(count(), first);
    });

    // At document_start, as uBO runs it: the resource in the head, the tags
    // still to come in the body.
    const early = body => new JSDOM('<!doctype html><html><head><script>' +
        reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt></head><body>' +
        body + '</body></html>', {
        url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
    });

    // Theirs acts on every [data-category-consent]: a consented one rebuilt
    // with its src from data-consent-src, any other hidden - whatever src the
    // page parked it with.
    it('treats a placeholder src as parked, either way', async ( ) => {
        const dom = early(
            '<iframe id="adBlank" src="about:blank" data-category-consent="cookie_cat_marketing" ' +
            'data-consent-src="https://ads.example/x"></iframe>' +
            '<img id="adGif" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" ' +
            'data-category-consent="cookie_cat_marketing" data-consent-src="https://ads.example/p.png">' +
            '<iframe id="needBlank" src="about:blank" data-category-consent="cookie_cat_necessary" ' +
            'data-consent-src="https://maps.example/m"></iframe>');
        await settle(300);
        const doc = dom.window.document;
        assert.equal(doc.getElementById('adBlank').style.display, 'none');
        assert.equal(doc.getElementById('adBlank').getAttribute('src'), 'about:blank');
        assert.equal(doc.getElementById('adGif').style.display, 'none');
        assert.equal(doc.getElementById('needBlank').getAttribute('src'), 'https://maps.example/m');
        assert.equal(doc.querySelectorAll('#needBlank').length, 1);
    });

    // Their image and iframe copies leave a style that hides them behind; a
    // script's keeps it, as does any other style.
    it('shows a freed image or iframe the page had hidden', async ( ) => {
        const dom = early(
            '<iframe id="f" style="display:none" data-category-consent="cookie_cat_necessary" ' +
            'data-consent-src="https://maps.example/n"></iframe>' +
            '<img id="i" style="width: 2px; display: none" data-category-consent="cookie_cat_necessary" ' +
            'data-consent-src="https://cdn.example/i.png">' +
            '<img id="k" style="width: 3px" data-category-consent="cookie_cat_necessary" ' +
            'data-consent-src="https://cdn.example/k.png">' +
            '<script id="s" style="display:none" data-category-consent="cookie_cat_necessary" ' +
            'data-consent-src="https://n.example/s.js"></scr' + 'ipt>');
        await settle(300);
        const doc = dom.window.document;
        assert.equal(doc.getElementById('f').getAttribute('src'), 'https://maps.example/n');
        assert.equal(doc.getElementById('f').hasAttribute('style'), false);
        assert.equal(doc.getElementById('i').getAttribute('src'), 'https://cdn.example/i.png');
        assert.equal(doc.getElementById('i').hasAttribute('style'), false);
        assert.equal(doc.getElementById('k').getAttribute('style'), 'width: 3px');
        assert.equal(doc.getElementById('s').getAttribute('style'), 'display:none');
    });

    // A batch of added nodes is one pass, and one set of globals.
    it('publishes the globals once for a batch', async ( ) => {
        const dom = open();
        await settle(60);
        const w = dom.window;
        let sets = 0;
        let value = w.cicc;
        Object.defineProperty(w, 'cicc', {
            configurable: true,
            get: ( ) => value,
            set: v => { sets += 1; value = v; },
        });
        for ( let i = 0; i < 5; i++ ) {
            const late = w.document.createElement('div');
            late.setAttribute('data-category-consent', 'cookie_cat_custom' + i);
            w.document.body.append(late);
        }
        await settle(200);
        assert.equal(sets, 1);
        assert.equal(Object.keys(w.cicc).includes('cookie_cat_custom4'), true);
    });

    it('frees a tag added after it ran', async ( ) => {
        const dom = open();
        await settle(60);
        const doc = dom.window.document;
        const late = doc.createElement('script');
        late.id = 'late';
        late.setAttribute('data-category-consent', 'cookie_cat_necessary');
        late.setAttribute('data-consent-src', 'https://l.example/l.js');
        doc.body.append(late);
        await settle(200);
        assert.equal(state(dom, 'late'), 'https://l.example/l.js');
    });

    it('carries the nonce a browser hides off the attribute', async ( ) => {
        const dom = open();
        await settle(60);
        const doc = dom.window.document;
        const late = doc.createElement('script');
        late.id = 'nonced';
        late.setAttribute('data-category-consent', 'cookie_cat_necessary');
        late.setAttribute('data-consent-src', 'https://n.example/n.js');
        late.setAttribute('nonce', '');
        Object.defineProperty(late, 'nonce', { value: 'n0nce' });
        doc.body.append(late);
        await settle(200);
        assert.equal(doc.getElementById('nonced').getAttribute('nonce'), 'n0nce');
    });

    it('fires what their init fires, and seeds the data layer', async ( ) => {
        const dom = open();
        const seen = [];
        let consents;
        for ( const name of [
            'CookieInformationAPIReady', 'CookieInformationConsentGiven',
            'CookieInformationConsentSubmitted',
            'CookieInformationConsentForGCMTemplate',
        ] ) {
            dom.window.addEventListener(name, ev => {
                seen.push(name);
                if ( name === 'CookieInformationConsentGiven' ) {
                    consents = ev.detail.consents;
                }
            });
        }
        await settle(80);
        // Their order: ready, the integrations, consent given.
        assert.deepEqual(seen, [
            'CookieInformationAPIReady',
            'CookieInformationConsentForGCMTemplate',
            'CookieInformationConsentGiven',
            'CookieInformationConsentSubmitted',
        ]);
        assert.equal(consents.cookie_cat_marketing, false);
        assert.deepEqual(
            plainLayer(dom.window).slice(-1),
            [ { event: 'cookie_cat_necessary' } ]
        );
    });

    // Theirs, on every load with an answer stored, for gtag pages with no
    // template in GTM: ad and functional keys denied, security granted.
    it('updates consent mode the way theirs does', async ( ) => {
        const dom = open();
        await announced(dom);
        assert.deepEqual(plainLayer(dom.window), [
            [ 'consent', 'update', {
                ad_storage: 'denied',
                analytics_storage: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                security_storage: 'granted',
                wait_for_update: 500,
            } ],
            [ 'set', 'ads_data_redaction', true ],
            [ 'set', 'developer_id.dNmIyNz', true ],
            { event: 'cookie_cat_necessary' },
        ]);
    });

    it('follows the switches on their tag', async ( ) => {
        const UC = 'https://policy.app.cookieinformation.com/uc.js';
        const tagged = (attrs, src = UC) => open(
            '<html><head><script ' + attrs + ' src="' + src + '"></' +
            'script></head><body></body></html>'
        );
        // Found by its src, and - self-hosted - by the id their snippet gives.
        const v2 = tagged('data-gcm-version="2.0"');
        const off = tagged('id="CookieConsent" data-gcm-enabled="false"',
            '/assets/consent.js');
        const byLibrary = tagged('', UC + '?culture=da&gcmEnabledByConsentLibrary=false');
        const tcf = tagged('data-gcm-version="2.0" data-tcf-v2-enabled="true"');
        await announced(v2, off, byLibrary, tcf);
        const update = dom => plainLayer(dom.window)
            .find(entry => entry[0] === 'consent');
        assert.deepEqual(Object.keys(update(v2)[2]), [
            'ad_storage', 'ad_user_data', 'ad_personalization',
            'analytics_storage', 'functionality_storage',
            'personalization_storage', 'security_storage',
        ]);
        assert.equal(update(off), undefined);
        assert.equal(update(byLibrary), undefined);
        assert.deepEqual(plainLayer(off.window), [ { event: 'cookie_cat_necessary' } ]);
        assert.equal(update(tcf)[2].ad_storage, undefined);
        assert.equal(update(tcf)[2].security_storage, 'granted');
        // With their tag there, Tealium hears it unless the tag says not to.
        assert.deepEqual(Array.from(v2.window.utag_data.cookie_information_categories),
            [ 'cookie_cat_necessary' ]);
        const quiet = tagged('data-tealium-enabled="false"');
        await announced(quiet);
        assert.equal(quiet.window.utag_data, undefined);
    });

    it('answers Matomo, and leaves Tealium alone without their tag', async ( ) => {
        const dom = open();
        await announced(dom);
        assert.deepEqual(JSON.parse(JSON.stringify(dom.window._mtm)),
            [ { event: 'cookie_cat_necessary' } ]);
        assert.equal(dom.window.utag_data, undefined);
    });

    it('uses the page gtag, and leaves a data layer that is not an array', async ( ) => {
        const calls = [];
        const mine = open(PAGE, w => {
            w.dataLayer = [];
            w.gtag = (...args) => { calls.push(args[0] + ' ' + args[1]); };
        });
        const odd = open(PAGE, w => {
            w.dataLayer = { mine: true, push( ) {} };
        });
        await announced(mine, odd);
        assert.deepEqual(calls, [
            'consent update', 'set ads_data_redaction', 'set developer_id.dNmIyNz',
        ]);
        assert.deepEqual(plainLayer(mine.window), [ { event: 'cookie_cat_necessary' } ]);
        assert.equal(odd.window.dataLayer.mine, true);
        assert.equal(Array.isArray(odd.window.dataLayer), false);
    });

    it('keeps the buttons their dialog object has', ( ) => {
        const w = open().window;
        assert.equal(w.CookieConsent.dialog, w.CookieConsentDialog);
        w.CookieConsent.dialog.submitDecline();
        w.CookieConsentDialog.submitConsent();
        w.CookieInformation.changeCategoryConsentDecision('cookie_cat_marketing', true);
        w.CookieInformation.injectCategoriesConsent('', '');
        assert.equal(w.cicc.cookie_cat_marketing, false);
    });

    // Theirs answers after its fetches, so after the page's own ready
    // handlers; this runs where the tag was, and must wait as long. Inline in
    // <head>, a slow script after it, the listener added in the page's own
    // DOMContentLoaded handler.
    it('answers a listener the page adds once it is ready', async ( ) => {
        const html = '<!doctype html><html><head>' +
            '<script>' + reject + '</script>' +
            '<script src="https://www.example.com/slow.js"></script>' +
            '<script>window.heard = [];' +
            ' document.addEventListener("DOMContentLoaded", function() {' +
            '  window.addEventListener("CookieInformationConsentGiven",' +
            '   function() { window.heard.push("given"); });' +
            ' });</script></head><body></body></html>';
        const w = new JSDOM(html, {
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
        for ( let waited = 0; waited < 3000; waited += 25 ) {
            if ( w.heard !== undefined && w.heard.length !== 0 ) { break; }
            await settle(25);
        }
        await settle(50);
        assert.deepEqual(Array.from(w.heard), [ 'given' ]);
        w.close();
    });

    // "no cookie" and "never ran" looked identical from the console, which cost
    // a round of guessing on a live site.
    it('says on the console whether the cookie stuck', ( ) => {
        const logs = [];
        runDom(reject, URL, PAGE, w => {
            w.console.info = (...args) => { logs.push(args.join(' ')); };
        });
        assert.ok(logs[0].endsWith('cookie=written'), logs[0]);

        const refused = [];
        runDom(reject, URL, PAGE, w => {
            w.console.info = (...args) => { refused.push(args.join(' ')); };
            Object.defineProperty(w.document, 'cookie', {
                configurable: true,
                get( ) { return ''; },
                set( ) {},
            });
        });
        assert.ok(refused[0].endsWith('cookie=refused'), refused[0]);
    });

    it('does nothing the second time it is injected', async ( ) => {
        const dom = open();
        dom.window.eval(reject);
        assert.equal(dom.window.CookieInformation.consentRR.mode, 'reject');
        await settle(80);
        // One round, not two: the second injection returned at the guard.
        assert.equal(dom.window.dataLayer.filter(entry =>
            entry.event === 'cookie_cat_necessary').length, 1);
    });
});

/******************************************************************************/

describe('cookieinformation, the hosts their own config names', ( ) => {
    // Their config object inside uc.js, verbatim:
    //   { cdnUrl: "https://policy.app.cookieinformation.com", version: "latest",
    //     mainEndpoint: "https://consent.app.cookieinformation.com",
    //     apiPrefix: "/api", consentAcceptanceEndpoint: "/consent",
    //     IABendpoint: "https://vendorlist.consensu.org",
    //     IABLibraryFileName: "cmp.js" }
    it('replaces the loader and noops what only it asks for', ( ) => {
        for ( const rule of [
            '||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject.js',
            '||policy.app.cookieinformation.com/latest/*$script,redirect=noopjs',
            '||policy.app.cookieinformation.com/cookiesharingiframe.html$subdocument,redirect=noopframe',
            '||policy.app.cookieinformation.com/cookie-data/*$xhr,redirect=noopjson',
        ] ) {
            assert.ok(filtersText.includes(rule), rule);
        }
    });

    // Their mainEndpoint is where their own submitConsent posts, and their
    // IABendpoint is the whole of their IAB layer. Neither is blocked.
    it('leaves their consent endpoint and their IAB host alone', ( ) => {
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            assert.equal(
                /consent\.app\.cookieinformation\.com/.test(line), false, line
            );
            assert.equal(/vendorlist\.consensu\.org/.test(line), false, line);
        }
        assert.match(filtersText, /TWO HOSTS OF THEIRS ARE LEFT ALONE/);
        assert.match(filtersText, /WHAT THIS DOES NOT ANSWER: IAB TCF/);
    });
});

describe('cookieinformation-reject-unblock', ( ) => {
    const TAG = '<script id="CookieConsent" src="https://policy.app.cookieinformation.com/uc.js"' +
        ' data-culture="DA"></scr' + 'ipt>';
    // At document_start, as uBO runs it: the resource in the head, their tag
    // and the parked ones still to come.
    const early = (code, body) => {
        const lines = [];
        const heard = [];
        const vc = new VirtualConsole();
        vc.on('info', line => lines.push(String(line)));
        const dom = new JSDOM('<!doctype html><html><head><script>' +
            'window.heard = [];' +
            ' [ "CookieInformationConsentGiven", "CookieInformationConsentForGCMTemplate" ]' +
            '.forEach(function(name) { addEventListener(name, function(e) {' +
            ' heard.push([ name, JSON.parse(JSON.stringify(e.detail)) ]); }); });' +
            '</scr' + 'ipt><script>' +
            code.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' + TAG +
            '</head><body>' + body + '</body></html>', {
            url: URL, runScripts: 'dangerously', virtualConsole: vc,
        });
        void heard;
        return { dom, w: dom.window, lines };
    };
    const BODY =
        '<iframe id="yt" data-category-consent="cookie_cat_marketing" style="display:none"' +
        ' data-consent-src="https://www.youtube.com/embed/x"></iframe>' +
        '<iframe id="map" src="about:blank" data-category-consent="cookie_cat_unclassified"' +
        ' data-consent-src="https://maps.example/m"></iframe>' +
        '<iframe id="stats" data-category-consent="cookie_cat_statistic"' +
        ' data-consent-src="https://stats.example/f"></iframe>' +
        '<script id="ads" data-category-consent="cookie_cat_marketing"' +
        ' data-consent-src="https://ads.example/a.js"></scr' + 'ipt>' +
        '<script id="ga" data-category-consent="cookie_cat_statistic"' +
        ' data-consent-src="https://ga.example/ga.js"></scr' + 'ipt>' +
        '<img id="px" data-category-consent="cookie_cat_marketing"' +
        ' data-consent-src="https://px.example/p.gif">' +
        '<script id="chat" data-category-consent="cookie_cat_functional"' +
        ' data-consent-src="https://chat.example/c.js"></scr' + 'ipt>' +
        '<img id="fimg" data-category-consent="cookie_cat_functional"' +
        ' data-consent-src="https://cdn.example/f.png">';
    const src = (w, id) => w.document.getElementById(id).getAttribute('src');
    const hidden = (w, id) => w.document.getElementById(id).style.display === 'none';

    it('lets parked iframes go, not one filed under statistic, nor a tag it does not tell', async ( ) => {
        const { w } = early(unblock, BODY);
        await settle(300);
        assert.equal(src(w, 'yt'), 'https://www.youtube.com/embed/x');
        assert.equal(w.document.getElementById('yt').hasAttribute('style'), false);
        assert.equal(src(w, 'map'), 'https://maps.example/m');
        // Filed under analytics: a measuring frame, far more often than content.
        assert.equal(src(w, 'stats'), null);
        assert.equal(hidden(w, 'stats'), true);
        assert.equal(src(w, 'ads'), null);
        assert.equal(hidden(w, 'ads'), true);
        assert.equal(src(w, 'ga'), null);
        assert.equal(src(w, 'px'), null);
        assert.equal(hidden(w, 'px'), true);
        assert.equal(src(w, 'chat'), 'https://chat.example/c.js');
        assert.equal(src(w, 'fimg'), 'https://cdn.example/f.png');
    });

    it('leaves reject as it was: the same page, nothing but necessary', async ( ) => {
        const { w } = early(reject, BODY);
        await settle(300);
        for ( const id of [ 'yt', 'map', 'stats', 'ads', 'px', 'chat', 'fimg' ] ) {
            assert.equal(hidden(w, id), true, id);
        }
        assert.equal(src(w, 'map'), 'about:blank');
    });

    // YouTube, Vimeo and Maps in any category and any form: the iframe, the
    // script a page builds a player or a map with, the thumbnail.
    const PROVIDERS = [
        [ 'ytStat', 'iframe', 'cookie_cat_statistic', 'https://www.youtube.com/embed/abc' ],
        [ 'ytNo', 'iframe', 'cookie_cat_statistic', 'https://www.youtube-nocookie.com/embed/abc' ],
        [ 'ytApi', 'script', 'cookie_cat_marketing', 'https://www.youtube.com/iframe_api' ],
        [ 'ytThumb', 'img', 'cookie_cat_marketing', 'https://i.ytimg.com/vi/abc/hqdefault.jpg' ],
        [ 'vmApi', 'script', 'cookie_cat_marketing', 'https://player.vimeo.com/api/player.js' ],
        [ 'vmThumb', 'img', 'cookie_cat_statistic', 'https://i.vimeocdn.com/video/1.jpg' ],
        [ 'mapJs', 'script', 'cookie_cat_marketing', 'https://maps.googleapis.com/maps/api/js?key=k&callback=initMap' ],
        [ 'mapEmbed', 'iframe', 'cookie_cat_statistic', 'https://www.google.com/maps/embed?pb=x' ],
        [ 'mapDk', 'iframe', 'cookie_cat_statistic', 'https://maps.google.dk/maps?q=x&output=embed' ],
        [ 'mapStatic', 'img', 'cookie_cat_marketing', 'https://maps.googleapis.com/maps/api/staticmap?center=x' ],
    ];
    // What is not theirs, a lookalike included, stays where its category puts it.
    const OTHERS = [
        [ 'gAds', 'script', 'cookie_cat_marketing', 'https://www.google.com/pagead/conversion.js' ],
        [ 'gtm', 'script', 'cookie_cat_statistic', 'https://www.googletagmanager.com/gtm.js?id=x' ],
        [ 'fake', 'script', 'cookie_cat_marketing', 'https://youtube.com.evil.example/x.js' ],
        [ 'fake2', 'img', 'cookie_cat_marketing', 'https://notyoutube.com/p.gif' ],
        [ 'gAna', 'iframe', 'cookie_cat_statistic', 'https://www.google.com/analytics/x' ],
    ];
    const parkedTag = ([ id, tag, category, url ]) => '<' + tag + ' id="' + id + '"' +
        ' data-category-consent="' + category + '" data-consent-src="' + url.replace(/&/g, '&amp;') + '">' +
        (tag === 'img' ? '' : '</' + tag + '>');
    it('lets YouTube, Vimeo and Maps go in any category and any form', async ( ) => {
        const { w } = early(unblock, PROVIDERS.concat(OTHERS).map(parkedTag).join(''));
        await settle(300);
        for ( const [ id, , , url ] of PROVIDERS ) {
            assert.equal(src(w, id), url, id);
            assert.equal(hidden(w, id), false, id);
        }
        for ( const [ id ] of OTHERS ) {
            assert.equal(src(w, id), null, id);
            assert.equal(hidden(w, id), true, id);
        }
    });

    it('lets none of them go under reject', async ( ) => {
        const { w } = early(reject, PROVIDERS.map(parkedTag).join(''));
        await settle(300);
        for ( const [ id ] of PROVIDERS ) { assert.equal(hidden(w, id), true, id); }
    });

    // Vimeo's own switch for a player that tracks nothing.
    it('asks a Vimeo player not to track', async ( ) => {
        const { w } = early(unblock,
            '<iframe id="vm" data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://player.vimeo.com/video/76979871?h=8272103f6e&amp;autoplay=1"></iframe>' +
            '<iframe id="vm2" data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://player.vimeo.com/video/1?dnt=0"></iframe>' +
            '<iframe id="yt" data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://www.youtube.com/embed/x?rel=0"></iframe>');
        await settle(300);
        assert.equal(src(w, 'vm'), 'https://player.vimeo.com/video/76979871?h=8272103f6e&autoplay=1&dnt=1');
        assert.equal(src(w, 'vm2'), 'https://player.vimeo.com/video/1?dnt=0');
        assert.equal(src(w, 'yt'), 'https://www.youtube.com/embed/x?rel=0');
        // Freed once: the copy reads as freed, so the observer leaves it be.
        const first = w.document.getElementById('vm');
        await settle(350);
        assert.equal(w.document.getElementById('vm'), first);
        assert.equal(w.document.querySelectorAll('iframe').length, 3);
    });

    // A page that marks the box around the embed rather than the embed.
    it('leaves a box holding an embed showing, and hides one holding a tag', async ( ) => {
        const { w } = early(unblock,
            '<div id="box" style="display: flex" data-category-consent="cookie_cat_marketing">' +
            '<iframe id="in" data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://www.youtube.com/embed/x"></iframe></div>' +
            '<div id="plain" data-category-consent="cookie_cat_marketing">' +
            '<iframe id="real" src="https://player.example/v"></iframe></div>' +
            '<div id="pixel" data-category-consent="cookie_cat_marketing">' +
            '<img data-category-consent="cookie_cat_marketing" data-consent-src="https://px.example/p.gif"></div>' +
            '<div id="stat" data-category-consent="cookie_cat_statistic">' +
            '<iframe data-category-consent="cookie_cat_statistic" data-consent-src="https://stats.example/f"></iframe></div>');
        await settle(300);
        assert.equal(w.document.getElementById('box').style.display, 'flex');
        assert.equal(src(w, 'in'), 'https://www.youtube.com/embed/x');
        assert.equal(hidden(w, 'plain'), false);
        assert.equal(hidden(w, 'pixel'), true);
        assert.equal(hidden(w, 'stat'), true);
        const { w: r } = early(reject, '<div id="box" data-category-consent="cookie_cat_marketing">' +
            '<iframe data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://www.youtube.com/embed/x"></iframe></div>' +
            '<div id="plain" data-category-consent="cookie_cat_marketing">' +
            '<iframe src="https://player.example/v"></iframe></div>');
        await settle(300);
        assert.equal(hidden(r, 'box'), true);
        assert.equal(hidden(r, 'plain'), true);
    });

    it('shows a box again when its embed comes after it was hidden', async ( ) => {
        const { w } = early(unblock, '<div id="box" style="display: grid" data-category-consent="cookie_cat_marketing"></div>');
        await settle(300);
        assert.equal(hidden(w, 'box'), true);
        const frame = w.document.createElement('iframe');
        frame.setAttribute('data-category-consent', 'cookie_cat_marketing');
        frame.setAttribute('data-consent-src', 'https://player.vimeo.com/video/2');
        w.document.getElementById('box').append(frame);
        await settle(250);
        assert.equal(w.document.getElementById('box').style.display, 'grid');
        assert.equal(w.document.querySelector('#box iframe').getAttribute('src'),
            'https://player.vimeo.com/video/2?dnt=1');
    });

    // Boxes inside boxes: each one hid before the embed arrived is shown again.
    it('shows every box around an embed that comes late, not just the nearest', async ( ) => {
        const { w } = early(unblock,
            '<section id="outer" style="display: block" data-category-consent="cookie_cat_marketing">' +
            '<div><div id="inner" style="display: flex" data-category-consent="cookie_cat_marketing">' +
            '</div></div></section>' +
            '<div id="other" data-category-consent="cookie_cat_marketing"></div>');
        await settle(300);
        assert.equal(hidden(w, 'outer'), true);
        assert.equal(hidden(w, 'inner'), true);
        const frame = w.document.createElement('iframe');
        frame.setAttribute('data-category-consent', 'cookie_cat_marketing');
        frame.setAttribute('data-consent-src', 'https://www.youtube.com/embed/late');
        w.document.getElementById('inner').append(frame);
        await settle(250);
        assert.equal(w.document.getElementById('inner').style.display, 'flex');
        assert.equal(w.document.getElementById('outer').style.display, 'block');
        assert.equal(hidden(w, 'other'), true);
        assert.equal(w.document.querySelector('#inner iframe').getAttribute('src'),
            'https://www.youtube.com/embed/late');
    });

    it('lets an iframe go that comes later', async ( ) => {
        const { w } = early(unblock, '<p>x</p>');
        await settle(100);
        w.document.body.insertAdjacentHTML('beforeend',
            '<iframe id="late" data-category-consent="cookie_cat_marketing"' +
            ' data-consent-src="https://player.example/v"></iframe>');
        await settle(250);
        assert.equal(src(w, 'late'), 'https://player.example/v');
    });

    it('stores and sends the same refusal as reject', async ( ) => {
        const { dom, w } = early(unblock, BODY);
        await settle(300);
        const consent = record(dom);
        assert.deepEqual(consent.consents_approved, [ 'cookie_cat_necessary' ]);
        assert.equal(consent.consents_denied.includes('cookie_cat_functional'), true);
        const update = plainLayer(w).find(entry => entry[0] === 'consent');
        assert.equal(update[2].functionality_storage, 'denied');
        assert.equal(update[2].personalization_storage, 'denied');
        assert.equal(update[2].ad_storage, 'denied');
        assert.equal(update[2].analytics_storage, 'denied');
        // Their GTM template sets consent mode from this one.
        const template = w.heard.find(([ name ]) => name === 'CookieInformationConsentForGCMTemplate');
        assert.equal(JSON.stringify(template[1]), '{"cookie_cat_necessary":true}');
    });

    it('tells the page the functional category is on, and no more', async ( ) => {
        const { w } = early(unblock, BODY);
        await settle(300);
        assert.equal(w.cicc.cookie_cat_functional, true);
        assert.equal(w.cicc.cookie_cat_marketing, false);
        assert.equal(w.cicc.cookie_cat_statistic, false);
        assert.equal(w.CookieInformation.getConsentGivenFor('cookie_cat_functional'), true);
        assert.equal(w.CookieInformation.getStatusOfUsedConsentTypes().cookie_cat_functional, true);
        const given = w.heard.find(([ name ]) => name === 'CookieInformationConsentGiven');
        assert.equal(given[1].consents.cookie_cat_functional, true);
        assert.equal(given[1].consents.cookie_cat_marketing, false);
        const events = plainLayer(w).filter(entry => typeof entry.event === 'string')
            .map(entry => entry.event);
        assert.deepEqual(events, [ 'cookie_cat_necessary', 'cookie_cat_functional' ]);
        assert.deepEqual(Array.from(w._mtm, entry => entry.event),
            [ 'cookie_cat_necessary', 'cookie_cat_functional' ]);
        assert.deepEqual(Array.from(w.utag_data.cookie_information_categories),
            [ 'cookie_cat_necessary', 'cookie_cat_functional' ]);
        assert.equal(w.CookieInformation.consentRR.mode, 'reject-unblock');
    });

    it('says what it told the page on the console', async ( ) => {
        const { lines } = early(unblock, '<p>x</p>');
        const line = lines.find(text => text.startsWith('[consent-rr] cookieinformation-reject-unblock '));
        assert.ok(line, lines.join('|'));
        assert.match(line, / approved=cookie_cat_necessary /);
        assert.match(line, / told=cookie_cat_necessary,cookie_cat_functional /);
        const plain = early(reject, '<p>x</p>').lines
            .find(text => text.startsWith('[consent-rr] cookieinformation-reject '));
        assert.equal(plain.includes('told='), false);
    });
});
