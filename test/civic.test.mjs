/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { TCString } from '@iabtcf/core';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.example.co.uk/about';
const PAGE = '<html lang="en"><head></head><body>' +
    '<script id="parked" data-cc-category="analytics" ' +
    'data-src="https://tracker.example/a.js"></' + 'script>' +
    '<p id="content">x</p></body></html>';

// The configuration a site hands to CookieControl.load, written in the page's
// own realm so its callbacks close over the page's window.
const CONFIG = '{' +
    ' apiKey: "demo", product: "PRO",' +
    ' necessaryCookies: [ "session*" ],' +
    ' optionalCookies: [' +
    '  { name: "analytics", label: "Analytical Cookies",' +
    '    cookies: [ "_ga", "_gid" ],' +
    '    onAccept: function() { window.marks.push("accept:analytics"); },' +
    '    onRevoke: function() { window.marks.push("revoke:analytics"); } },' +
    '  { name: "marketing (social)", label: "Marketing",' +
    '    onAccept: function() { window.marks.push("accept:marketing"); },' +
    '    onRevoke: function() { window.marks.push("revoke:marketing"); } }' +
    ' ],' +
    ' statement: { name: "Cookie Statement", updated: "01/01/2026" },' +
    ' onLoad: function() { window.marks.push("load"); }' +
    '}';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('civic-reject.js');
    unblock = resources.get('civic-reject-unblock.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

const open = (options = {}) => {
    const dom = runDom(options.code || reject, options.url || URL,
        options.html || PAGE, w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
    });
    dom.window.eval('window.marks = [];');
    if ( options.load !== false ) {
        dom.window.eval('CookieControl.load(' + (options.config || CONFIG) + ');');
    }
    return dom;
};

const record = w => JSON.parse(decodeURIComponent(cookies(w).get('CookieControl')));

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

/******************************************************************************/

describe('civic-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('civic-'));
        assert.deepEqual(names, [
            'civic-reject-unblock.js', 'civic-reject.js',
        ]);
        for ( const code of [ reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(code), false);
            assert.equal(/[^\x20-\x7e\t\n]/.test(code), false);
            assert.ok(code.includes("const VERSION = '" + versions.civic + "'"));
        }
        // The two differ by the one argument that tells them apart.
        assert.equal(
            reject.replace(
                'consentRRCivic(consentRRCivicTcf);',
                'consentRRCivic(consentRRCivicTcf, true);'
            ),
            unblock
        );
    });

    it('is there before the page calls load, with their method set', ( ) => {
        const w = open({ load: false }).window;
        assert.equal(typeof w.CookieControl, 'object');
        for ( const name of [
            'load', 'update', 'open', 'hide', 'notify', 'acceptAll',
            'rejectAll', 'changeCategory', 'toggleCategory',
            'getCategoryConsent', 'getCookie', 'getAllCookies', 'saveCookie',
            'delete', 'deleteAll', 'config', 'info', 'geoInfo', 'geoTest',
        ] ) {
            assert.equal(typeof w.CookieControl[name], 'function', name);
        }
        assert.equal(w.CookieControl.geo, null);
        assert.equal(w.CookieControl.info(), 'Cookie Control Version: 9.12');
    });

    it('records every optional category as revoked, by their own key', ( ) => {
        const w = open().window;
        const saved = record(w);
        // Their _validCookieName strips the separators a cookie name may not
        // carry, so "marketing (social)" is stored as marketingsocial.
        assert.deepEqual(saved.optionalCookies, {
            analytics: 'revoked',
            marketingsocial: 'revoked',
        });
        assert.deepEqual(saved.necessaryCookies, [ 'session*' ]);
        assert.equal(w.CookieControl.getCategoryConsent(0), false);
        assert.equal(w.CookieControl.getCategoryConsent(1), false);
        // An index that is not a category at all, as theirs answers.
        assert.equal(w.CookieControl.getCategoryConsent(9), null);
    });

    it('marks the decision as made, which is what stops the banner', ( ) => {
        const saved = record(open().window);
        // Their finaliseSetup only builds a notification when this is false.
        assert.equal(saved.interactedWith, true);
        assert.equal(saved.consentExpiry, 90);
        assert.ok(saved.consentDate > 0);
        assert.ok(/^[0-9A-Za-z-]{36}$/.test(saved.user));
        // A statement the site declares is recorded as seen, so a site that
        // re-prompts on a newer statement date does not re-prompt now.
        assert.deepEqual(saved.statement, {
            shown: true,
            updated: '01/01/2026',
        });
    });

    it('writes plain JSON, because the readers on these sites do not decode',
        ( ) => {
            const w = open().window;
            const raw = cookies(w).get('CookieControl');
            // Their saveConsent passes configuration.encodeCookie as the encode
            // flag and it is false by default, so the real cookie carries the
            // record as written, quotes and all.
            assert.ok(raw.startsWith('{'), raw.slice(0, 40));
            assert.equal(raw.includes('%22'), false);
            // Goldsmiths reads it with JSON.parse over the raw value and no
            // decodeURIComponent, then asks whether a category is accepted. A
            // percent-encoded value throws there, and the site decides nothing
            // was consented to.
            const theirs = JSON.parse(raw);
            assert.equal(theirs.optionalCookies.analytics, 'revoked');
            // A site that does set it gets what theirs would write.
            const encoded = open({
                config: '{ encodeCookie: true, optionalCookies:' +
                    ' [ { name: "analytics" } ] }',
            }).window;
            const rawEncoded = cookies(encoded).get('CookieControl');
            assert.ok(rawEncoded.startsWith('%7B'), rawEncoded.slice(0, 40));
            assert.equal(
                JSON.parse(decodeURIComponent(rawEncoded))
                    .optionalCookies.analytics,
                'revoked'
            );
        }
    );

    it('is read by the check a site gates its content on', ( ) => {
        // Goldsmiths, verbatim in behaviour: read the cookie once, and show the
        // content when the category it gates on is accepted - no event needed.
        const gate = w => {
            const raw = cookies(w).get('CookieControl');
            let parsed;
            try {
                parsed = JSON.parse(raw);
            } catch(ex) {
                return false;
            }
            return Boolean(
                parsed.optionalCookies &&
                parsed.optionalCookies.embedded === 'accepted'
            );
        };
        const config = '{ optionalCookies: [ { name: "analytics" },' +
            ' { name: "embedded" } ] }';
        assert.equal(gate(open({ config }).window), false);
        assert.equal(gate(open({ config, code: unblock }).window), true);
    });

    it('matches the record their own script writes, saying no out loud', ( ) => {
        // Both of these were written by the real Cookie Control on gold.ac.uk:
        // one after accepting the embedded category, one after refusing.
        const theirs = {
            necessaryCookies: [
                'gold', 'PHPSESSID', 'info.gold.ac.uk', 'appView',
                'resolution', 'AWSALB', 'UB_UUID', 'redux:authState',
                '__cfduid', 'pusherTransportTLS', 'Firebase Device ID',
            ],
            statement: { shown: true, updated: '01/12/2020' },
            consentExpiry: 90,
            interactedWith: true,
        };
        const config = '{ necessaryCookies: ' +
            JSON.stringify(theirs.necessaryCookies) + ',' +
            ' statement: { updated: "01/12/2020" },' +
            ' optionalCookies: [ { name: "analytics" }, { name: "embedded" } ] }';
        const mine = record(open({ config }).window);
        // Field for field, and their own uuid shape.
        assert.deepEqual(
            Object.keys(mine).sort(),
            [
                'consentDate', 'consentExpiry', 'interactedWith',
                'necessaryCookies', 'optionalCookies', 'statement', 'user',
            ]
        );
        assert.deepEqual(mine.necessaryCookies, theirs.necessaryCookies);
        assert.deepEqual(mine.statement, theirs.statement);
        assert.equal(mine.consentExpiry, theirs.consentExpiry);
        assert.equal(mine.interactedWith, theirs.interactedWith);
        assert.ok(
            /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/
                .test(mine.user),
            mine.user
        );
        // The one difference, and it is deliberate. Their refusal leaves the
        // map empty; this names every category as revoked, because their own
        // code accepts anything that is not - a CCPA-mode site does it to every
        // category, and a GDPR-mode one to any category taken on legitimate
        // interest. An empty map hands those back.
        assert.deepEqual(mine.optionalCookies, {
            analytics: 'revoked',
            embedded: 'revoked',
        });
        const accepted = record(open({ config, code: unblock }).window);
        assert.deepEqual(accepted.optionalCookies, {
            analytics: 'revoked',
            embedded: 'accepted',
        });
    });

    it('scopes the cookie the way their own writer does', ( ) => {
        const dom = open();
        const found = cookiesInJar(dom, URL, 'CookieControl');
        assert.equal(found.length, 1);
        // Theirs walks out from the registered domain until one sticks.
        assert.equal(found[0].domain, 'example.co.uk');
        assert.equal(Boolean(found[0].hostOnly), false);
        assert.equal(found[0].path, '/');
        const days = (found[0].expires.getTime() - Date.now()) / 86400000;
        assert.ok(days > 89 && days < 91, 'expiry is ' + days + ' days');
        assert.equal(found[0].sameSite, 'lax');
    });

    it('scopes the cookie to a registered domain that starts with a digit', ( ) => {
        const url = 'https://9example.com/about';
        const dom = open({ url });
        const found = cookiesInJar(dom, url, 'CookieControl');
        assert.equal(found.length, 1);
        assert.equal(found[0].domain, '9example.com');
        assert.equal(Boolean(found[0].hostOnly), false);
    });

    it('takes the cookie life the site configured', ( ) => {
        const dom = open({
            config: '{ consentCookieExpiry: 30, optionalCookies: [] }',
        });
        assert.equal(record(dom.window).consentExpiry, 30);
        const found = cookiesInJar(dom, URL, 'CookieControl');
        const days = (found[0].expires.getTime() - Date.now()) / 86400000;
        assert.ok(days > 29 && days < 31, 'expiry is ' + days + ' days');
    });

    it('keeps the visitor a previous decision recorded', ( ) => {
        const w = open({
            before: w_ => {
                w_.document.cookie = 'CookieControl=' + encodeURIComponent(
                    JSON.stringify({
                        optionalCookies: {},
                        consentDate: 1700000000000,
                        user: 'kept-across-visits',
                    })
                ) + '; path=/';
            },
        }).window;
        const saved = record(w);
        assert.equal(saved.user, 'kept-across-visits');
        assert.equal(saved.consentDate, 1700000000000);
    });

    it('calls onLoad and neither of the category callbacks', async ( ) => {
        const w = open().window;
        // Theirs calls onAccept only for accepted categories, and onRevoke only
        // when somebody changes one. Nothing is accepted and nobody changed
        // anything, so neither fires.
        assert.deepEqual(plain(w.marks), []);
        // Theirs waits a second before calling it, so it is not there yet.
        await settle(300);
        assert.deepEqual(plain(w.marks), []);
        await settle(1000);
        assert.deepEqual(plain(w.marks), [ 'load' ]);
    });

    it('leaves a parked tag parked', ( ) => {
        const w = open().window;
        const tag = w.document.getElementById('parked');
        // Theirs frees one by copying data-src into src when its category is
        // accepted. None is.
        assert.equal(tag.getAttribute('src'), null);
        assert.equal(tag.getAttribute('data-src'), 'https://tracker.example/a.js');
    });

    // Their release copies data-src into src, and the unblock build does it
    // for the category that withholds content. A url that runs as code, or
    // one that carries its own, is not copied: on a script a data: url is
    // code this origin runs, and their blocker parks network tags, so it is
    // never the real url of a parked one. Nothing in this suite asked that of
    // the shared check before, so a release path that stopped asking would
    // have gone unnoticed here.
    const EMBEDDED = '{ optionalCookies: [' +
        ' { name: "embedded", label: "Embedded content" } ] }';
    const parkedScript = url => '<html><body><script id="parked" ' +
        'data-cc-category="embedded" data-src="' + url + '"></' + 'script>' +
        '</body></html>';

    it('does not copy a url that runs as code into src', ( ) => {
        for ( const url of [
            'javascript:window.PWNED=1',
            'JaVaScRiPt:window.PWNED=1',
            'java\tscript:window.PWNED=1',
            'data:text/javascript,window.PWNED=1',
        ] ) {
            const w = open({
                code: unblock, config: EMBEDDED, html: parkedScript(url),
            }).window;
            const tag = w.document.getElementById('parked');
            assert.equal(tag.getAttribute('src'), null, url);
            assert.equal(w.PWNED, undefined, url);
        }
    });

    // The control: without it the test above would pass on a build that frees
    // nothing at all.
    it('still copies a real web address into src', ( ) => {
        const w = open({
            code: unblock, config: EMBEDDED,
            html: parkedScript('https://tracker.example/a.js'),
        }).window;
        assert.equal(
            w.document.getElementById('parked').getAttribute('src'),
            'https://tracker.example/a.js'
        );
    });

    it('refuses to change the decision it just recorded', ( ) => {
        const w = open().window;
        assert.equal(w.CookieControl.changeCategory(0, true), false);
        assert.equal(w.CookieControl.toggleCategory(0), false);
        // There is no interface to open, and nothing to delete on a visitor's
        // behalf - uBlock Origin is doing the blocking half.
        assert.equal(w.CookieControl.deleteAll(), false);
        for ( const name of [
            'open', 'hide', 'notify', 'acceptAll', 'rejectAll',
            'notifyAccept', 'notifyReject', 'notifyDismiss',
        ] ) {
            w.CookieControl[name]();
        }
        assert.deepEqual(record(w).optionalCookies, {
            analytics: 'revoked',
            marketingsocial: 'revoked',
        });
        assert.equal(w.CookieControl.getCategoryConsent(0), false);
    });

    it('answers the cookie helpers a page may be using', ( ) => {
        const w = open().window;
        assert.equal(w.CookieControl.saveCookie('ccTest', 'value', 1), true);
        assert.equal(w.CookieControl.getCookie('ccTest'), 'value');
        assert.ok(w.CookieControl.getAllCookies().ccTest !== undefined);
        assert.equal(w.CookieControl.delete('ccTest'), true);
        assert.equal(w.CookieControl.getCookie('ccTest'), null);
        assert.equal(w.CookieControl.getCookie('nothing-here'), null);
    });

    it('claims no location, where theirs gets one with its key check', ( ) => {
        const w = open().window;
        assert.equal(w.CookieControl.geoInfo(), false);
        let answered;
        assert.equal(
            w.CookieControl.geoTest('PRO', 'demo', value => { answered = value; }),
            false
        );
        assert.equal(answered, false);
    });

    it('records a CCPA notice as shown in their ccpa mode', ( ) => {
        const w = open({
            config: '{ mode: "ccpa", ccpaConfig: { updated: "02/02/2026" },' +
                ' optionalCookies: [ { name: "sale" } ] }',
        }).window;
        const saved = record(w);
        assert.deepEqual(saved.ccpa, { shown: true, updated: '02/02/2026' });
        assert.deepEqual(saved.optionalCookies, { sale: 'revoked' });
    });

    it('frees what withholds content and refuses the tracking, unasked', ( ) => {
        // Goldsmiths' own three categories. A redirect carries no arguments, so
        // this resource decides from what the site called them.
        const config = '{ optionalCookies: [' +
            ' { name: "analytics", label: "Analytics",' +
            '   onAccept: function() { window.marks.push("analytics"); } },' +
            ' { name: "embedded", label: "Embedded content",' +
            '   onAccept: function() { window.marks.push("embedded"); } },' +
            ' { name: "advertising", label: "Advertising/targeting cookies",' +
            '   onAccept: function() { window.marks.push("advertising"); } }' +
            ' ] }';
        let out;
        const w = open({
            code: unblock,
            config,
            html: '<html><body><iframe id="parked" data-cc-category="embedded"' +
                ' data-src="https://player.vimeo.com/video/1"></iframe></body></html>',
            before: w_ => { out = lines(w_); },
        }).window;
        assert.deepEqual(record(w).optionalCookies, {
            analytics: 'revoked',
            embedded: 'accepted',
            advertising: 'revoked',
        });
        // Only the one that withholds content is run, so the gtag consent
        // updates the other two push are never sent.
        assert.deepEqual(plain(w.marks), [ 'embedded' ]);
        assert.equal(w.CookieControl.getCategoryConsent(0), false);
        assert.equal(w.CookieControl.getCategoryConsent(1), true);
        assert.equal(w.CookieControl.getCategoryConsent(2), false);
        assert.equal(
            w.document.getElementById('parked').getAttribute('src'),
            'https://player.vimeo.com/video/1'
        );
        assert.equal(w.CookieControl.consentRR.mode, 'reject-unblock');
        // Both lists on the console, because this is the one judgement in here
        // that is not read off anybody's code.
        assert.equal(out[0],
            '[consent-rr] civic-reject-unblock ' + versions.civic +
            ' mode=gdpr revoked=analytics,advertising accepted=embedded' +
            ' iab=off cookie=written'
        );
    });

    it('judges a category by its label as well as its name', ( ) => {
        const config = '{ optionalCookies: [' +
            ' { name: "cat1", label: "Advertising/targeting cookies" },' +
            ' { name: "cat2", label: "Statistics" },' +
            ' { name: "cat3", label: "Video and maps" },' +
            ' { name: "personalisation", label: "Tailored content" },' +
            ' { name: "advertising", label: "Adverts" },' +
            ' { name: "functional", label: "Functional" }' +
            ' ] }';
        const w = open({ code: unblock, config }).window;
        assert.deepEqual(record(w).optionalCookies, {
            cat1: 'revoked',
            cat2: 'revoked',
            cat3: 'accepted',
            personalisation: 'revoked',
            // Named for what it is, and labelled without the word the one
            // above is caught by.
            advertising: 'revoked',
            functional: 'accepted',
        });
    });

    it('refuses a category called marketing, embeds and all', ( ) => {
        // Plenty of sites park their embeds under a category called marketing.
        // The guess refuses that one, and no filter can overrule it.
        const config = '{ optionalCookies: [ { name: "marketing",' +
            ' label: "Marketing", onAccept: function() {' +
            ' window.marks.push("marketing"); } } ] }';
        const guessed = open({ code: unblock, config }).window;
        assert.deepEqual(record(guessed).optionalCookies, { marketing: 'revoked' });
        assert.deepEqual(plain(guessed.marks), []);
    });

    it('still refuses the IAB layer from the unblock resource', ( ) => {
        // Categories are one thing; consenting for a vendor list is another,
        // and unblocking a site's own content is no reason to do it.
        const w = open({
            code: unblock,
            config: '{ iabCMP: true, optionalCookies: [ { name: "ads" } ] }',
        }).window;
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        const decoded = TCString.decode(data.tcString);
        assert.equal(assertDisclosure(data), 0);
        const anyOn = model => {
            let found = false;
            model.forEach(value => { if ( value ) { found = true; } });
            return found;
        };
        assert.equal(anyOn(decoded.purposeConsents), false);
        assert.equal(anyOn(decoded.purposeLegitimateInterests), false);
        assert.equal(decoded.vendorConsents.size, 0);
    });

    it('refuses explicitly, which is what defeats their CCPA auto-accept', ( ) => {
        // Their one Global Privacy Control check is here, in ccpa mode: with
        // the signal off they accept every category that is not explicitly
        // revoked, and with it on they accept only what already was. Naming
        // each category as revoked answers both branches the same way, so the
        // signal changes nothing - which is the whole of GPC in their file.
        const config = '{ mode: "ccpa", ccpaConfig: { updated: "02/02/2026" },' +
            ' optionalCookies: [ { name: "sale" }, { name: "analytics" } ] }';
        const withSignal = open({
            config,
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true,
                    configurable: true,
                });
            },
        }).window;
        const without = open({ config }).window;
        for ( const w of [ withSignal, without ] ) {
            const saved = record(w);
            // Present and revoked, not merely absent: absent is what their
            // auto-accept turns into an acceptance.
            assert.deepEqual(saved.optionalCookies, {
                sale: 'revoked',
                analytics: 'revoked',
            });
        }
        const strip = w => {
            const saved = record(w);
            delete saved.consentDate;
            delete saved.user;
            return JSON.stringify(saved);
        };
        assert.equal(strip(withSignal), strip(without));
    });

    it('installs no TCF API where the site has not asked for one', ( ) => {
        const w = open().window;
        // Their own script installs it only when iabCMP is true, which is a
        // paid option and off by default.
        assert.equal(typeof w.__tcfapi, 'undefined');
        assert.equal(w.CookieControl.config().iabCMP, false);
        assert.equal(record(w).iabConsent, undefined);
    });

    it('installs one where the site does ask, refusing everything', ( ) => {
        const w = open({
            config: '{ iabCMP: true, iabConfig: { publisherCC: "IE",' +
                ' language: "en" }, optionalCookies: [ { name: "ads" } ] }',
        }).window;
        assert.equal(typeof w.__tcfapi, 'function');
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        const decoded = TCString.decode(data.tcString);
        assert.equal(decoded.cmpId, 259);
        assert.equal(decoded.cmpVersion, 9);
        assert.equal(decoded.vendorListVersion, 191);
        assert.equal(decoded.publisherCountryCode, 'IE');
        // Their reject-all turns legitimate interest off too, unlike the other
        // consent managers here.
        const anyOn = model => {
            let found = false;
            model.forEach(value => { if ( value ) { found = true; } });
            return found;
        };
        assert.equal(anyOn(decoded.purposeConsents), false);
        assert.equal(anyOn(decoded.purposeLegitimateInterests), false);
        assert.equal(anyOn(decoded.specialFeatureOptins), false);
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        // Local midnight, as their encoder rounds.
        const midnight = new Date();
        midnight.setHours(0, 0, 0, 0);
        assert.equal(decoded.created.getTime(), midnight.getTime());
        assert.equal(
            w.document.querySelectorAll('iframe[name="__tcfapiLocator"]').length,
            1
        );
    });

    it('answers ping with their field set, policy version and all', ( ) => {
        const w = open({ config: '{ iabCMP: true, optionalCookies: [] }' }).window;
        let pinged;
        w.__tcfapi('ping', 2, value => { pinged = value; });
        assert.deepEqual(plain(pinged), {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'hidden',
            apiVersion: '2.2',
            cmpVersion: 9,
            cmpId: 259,
            gvlVersion: 191,
            // Their 9.12 answers 5 here, as the string carries.
            tcfPolicyVersion: 5,
        });
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        assert.equal(data.tcfPolicyVersion, 5);
        assert.equal(TCString.decode(data.tcString).policyVersion, 5);
    });

    it('keeps the TC string where theirs keeps it', ( ) => {
        const w = open({
            config: '{ iabCMP: true, setCookieControlTC: true,' +
                ' optionalCookies: [ { name: "ads" } ] }',
        }).window;
        let data;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        const saved = record(w);
        // In IAB mode their own record drops the categories and carries the
        // string, which their reader takes verbatim when no compressed
        // addtlConsent sits beside it.
        assert.equal(saved.optionalCookies, undefined);
        assert.equal(saved.iabConsent, data.tcString);
        assert.equal(saved.addtlConsent, undefined);
        // And the separate cookie, which is off unless the site asks for it.
        assert.equal(cookies(w).get('CookieControlTC'), data.tcString);
        const without = open({
            config: '{ iabCMP: true, optionalCookies: [] }',
        }).window;
        assert.equal(cookies(without).has('CookieControlTC'), false);
    });

    it('answers the TCF commands theirs answers, and warns on the rest', ( ) => {
        const w = open({ config: '{ iabCMP: true, optionalCookies: [] }' }).window;
        const warned = [];
        w.console.warn = line => { warned.push(line); };
        const seen = [];
        let listenerId;
        w.__tcfapi('addEventListener', 2, (data, success) => {
            listenerId = data.listenerId;
            seen.push([ data.eventStatus, success ]);
        });
        assert.deepEqual(plain(seen), [ [ 'useractioncomplete', true ] ]);
        // Their update re-announces to every listener.
        w.__tcfapi('update', 2, '_', 'ignored');
        assert.equal(seen.length, 2);
        let removed;
        w.__tcfapi('removeEventListener', 2, ok => { removed = ok; }, listenerId);
        assert.equal(removed, true);
        w.__tcfapi('update', 2, '_', 'ignored');
        assert.equal(seen.length, 2);
        // Their own two warnings.
        w.__tcfapi('getVendorList', 2, ( ) => {});
        w.__tcfapi('ping', 3, ( ) => {});
        assert.deepEqual(warned, [
            'Unsupported CMP command: getVendorList',
            'Invalid TCF Version: 3',
        ]);
    });

    it('answers a framed vendor over postMessage', ( ) => {
        const w = open({ config: '{ iabCMP: true, optionalCookies: [] }' }).window;
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const post = data => {
            const event = new w.MessageEvent('message', {
                data,
                origin: 'https://vendor.example',
            });
            Object.defineProperty(event, 'source', { value: source });
            w.dispatchEvent(event);
        };
        post({ __tcfapiCall: { command: 'ping', version: 2, callId: 'a' } });
        assert.equal(replies[0].__tcfapiReturn.callId, 'a');
        assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 259);
        post(JSON.stringify({
            __tcfapiCall: { command: 'getTCData', version: 2, callId: 2 },
        }));
        assert.equal(typeof replies[1], 'string');
        assert.equal(JSON.parse(replies[1]).__tcfapiReturn.success, true);
    });

    it('says on the console what went in', ( ) => {
        let out;
        const w = open({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(out.length, 1);
        assert.equal(out[0],
            '[consent-rr] civic-reject ' + versions.civic +
            ' mode=gdpr revoked=analytics,marketing (social)' +
            ' iab=off cookie=written'
        );
        assert.equal(w.CookieControl.consentRR.mode, 'reject');
        assert.equal(w.CookieControl.consentRR.version, versions.civic);
    });

    it('does nothing the second time it is injected', ( ) => {
        const dom = open();
        const w = dom.window;
        const before_ = cookies(w).get('CookieControl');
        w.eval(reject);
        // The second copy returns before replacing anything. A fresh one would
        // throw away the configuration the page already handed over, and answer
        // config() with defaults it never asked for.
        assert.equal(w.CookieControl.config().optionalCookies.length, 2);
        assert.equal(w.CookieControl.getCategoryConsent(0), false);
        assert.equal(cookies(w).get('CookieControl'), before_);
    });
});

/******************************************************************************/

describe('filters, civic', ( ) => {
    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    it('replaces version 9, and leaves version 8 alone', ( ) => {
        const ours = active.split('\n').filter(line => line.includes('civic-reject'));
        assert.ok(ours.length !== 0);
        for ( const line of ours ) {
            assert.ok(/cc\.cdn\.civiccomputing\.com|\+js\(/.test(line), line);
        }
        assert.ok(active.includes('/9/cookieControl-9*.js'));
        // This was read against 9; 8 is a different build.
        assert.equal(active.includes('cookieControl-8'), false);
    });
});

/******************************************************************************/

// A page as their own instructions have it: their script and the call to
// CookieControl.load in <head>, the tags it parked in the body below - and
// one a tag manager adds once the page has loaded. The resource sits where
// their script was. A document that already holds the tags when load is
// called cannot show this: the tests above passed against the single pass
// that missed every tag on a real page.
describe('civic, a tag parked below the call to load', ( ) => {
    const EMBEDDED = '{ optionalCookies: [' +
        ' { name: "analytics", label: "Analytics" },' +
        ' { name: "embedded", label: "Embedded content" } ] }';

    const open_ = code => new Promise(resolve => {
        const dom = new JSDOM('<!doctype html><html><head>' +
            '<script>' + code + '</script>' +
            '<script>CookieControl.load(' + EMBEDDED + ');</script>' +
            '</head><body>' +
            '<iframe id="video" data-cc-category="embedded"' +
            ' data-src="https://player.vimeo.com/video/1"></iframe>' +
            '<script id="stats" data-cc-category="analytics"' +
            ' data-src="https://tracker.example/a.js"></' + 'script>' +
            '</body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        // Every write to the video's src once it is free, so a second load
        // of it shows.
        w.__srcWrites = 0;
        w.document.addEventListener('DOMContentLoaded', ( ) => {
            new w.MutationObserver(records => {
                w.__srcWrites += records.length;
            }).observe(w.document.getElementById('video'), {
                attributes: true, attributeFilter: [ 'src' ],
            });
        });
        w.addEventListener('load', ( ) => {
            // The tag manager, after everything else.
            const late = w.document.createElement('iframe');
            late.id = 'late';
            late.setAttribute('data-cc-category', 'embedded');
            late.setAttribute('data-src', 'https://player.vimeo.com/video/2');
            w.document.body.appendChild(late);
            resolve(w);
        });
    });

    it('frees it once the body arrives, and one added after load', async ( ) => {
        const w = await open_(unblock);
        try {
            await settle(300);
            const doc = w.document;
            assert.equal(doc.getElementById('video').getAttribute('src'),
                'https://player.vimeo.com/video/1');
            assert.equal(doc.getElementById('late').getAttribute('src'),
                'https://player.vimeo.com/video/2');
            // Tracking stays parked.
            assert.equal(doc.getElementById('stats').hasAttribute('src'), false);
        } finally {
            w.close();
        }
    });

    it('loads a freed embed once, however many passes come round', async ( ) => {
        const w = await open_(unblock);
        try {
            await settle(300);
            // load, and the observer's pass for the late tag, both come after
            // the video was freed.
            assert.equal(w.__srcWrites, 0, 'written again after it was freed');
        } finally {
            w.close();
        }
    });

    it('frees nothing where nothing is accepted', async ( ) => {
        const w = await open_(reject);
        try {
            await settle(300);
            const doc = w.document;
            assert.equal(doc.getElementById('video').hasAttribute('src'), false);
            assert.equal(doc.getElementById('late').hasAttribute('src'), false);
        } finally {
            w.close();
        }
    });
});

/******************************************************************************/

// Three sites where "what was accepted" is computed, and they disagreed: the
// console line read it off the name guess, getCategoryConsent off the record,
// and the callbacks and the freeing off acceptedNames. A re-review measured
// two reachable disagreements.
describe('what was accepted, said the same way everywhere', ( ) => {
    const CATS = ' optionalCookies: [ { name: "embedded",' +
        ' label: "Embedded content",' +
        ' onAccept: function(){ window.marks.push("embedded"); } } ] ';
    const PARKED = '<html><body><script id="parked"' +
        ' data-cc-category="embedded"' +
        ' data-src="https://player.vimeo.com/video/1"></' + 'script></body></html>';

    const run = (config, after) => {
        const said = [];
        const dom = runDom(unblock, URL, PARKED, w => {
            w.console.info = (...parts) => said.push(parts.join(' '));
        });
        const w = dom.window;
        w.eval('window.marks = [];');
        w.eval('CookieControl.load(' + config + ');');
        if ( typeof after === 'string' ) { w.eval(after); }
        return { w, said };
    };

    // Their initialiseSetup opens the accept path with if(!1===t.iabCMP). The
    // else branch, else if(!0===t.iabCMP), fetches the vendor list and goes to
    // finaliseSetup without calling _optionalCategoryAccept anywhere - their
    // three load-time call sites are all in the first branch, and the other
    // two want a visitor who clicked. So with the module on their own script
    // frees nothing on load, and neither does this.
    //
    // 1.4.11 freed them here, on the reasoning that the gate guarded no
    // property access. It guarded no access and was still right: reading
    // cookieControl-9.12.min.js settled it the other way.
    it('frees nothing on an IAB site, as their own load does not', async ( ) => {
        const { w, said } = run('{ iabCMP: true,' + CATS + '}');
        await settle(300);
        assert.equal(w.document.getElementById('parked').getAttribute('src'), null);
        assert.deepEqual(plain(w.marks), []);
        assert.equal(/ accepted=/.test(said.join('')), false);
    });

    // Their hidden mode runs every onAccept and frees nothing -
    // _optionalCategoryAccept is not called in that branch - so the unblock
    // keeps its callbacks, which are fewer than theirs, and frees nothing
    // either. Measured against cookieControl-9.12.min.js.
    it('frees nothing in their hidden mode, and still runs its callback', async ( ) => {
        const { w } = run('{ mode: "hidden",' + CATS + '}');
        await settle(300);
        assert.equal(w.document.getElementById('parked').getAttribute('src'), null);
        assert.deepEqual(plain(w.marks), [ 'embedded' ]);
    });

    it('still frees the embed with the module off', async ( ) => {
        const { w, said } = run('{' + CATS + '}');
        await settle(300);
        assert.equal(
            w.document.getElementById('parked').getAttribute('src'),
            'https://player.vimeo.com/video/1'
        );
        assert.deepEqual(plain(w.marks), [ 'embedded' ]);
        assert.equal(/ accepted=embedded /.test(said.join('')), true);
    });

    // The record said accepted, the callback had not run and the tag was still
    // parked: update rebuilt the record and ran no accept pass.
    it('accepts a category that arrives through update', async ( ) => {
        const { w } = run('{ optionalCookies: [] }',
            'CookieControl.update({' + CATS + '});');
        await settle(300);
        assert.equal(w.CookieControl.getCategoryConsent(0), true);
        assert.deepEqual(plain(w.marks), [ 'embedded' ]);
        assert.equal(
            w.document.getElementById('parked').getAttribute('src'),
            'https://player.vimeo.com/video/1'
        );
    });

    // And the other way: onAccept fired before the membership check, so a
    // second pass over the same category would have run a site's gtag consent
    // update twice.
    it('does not run onAccept twice for a category it already accepted', async ( ) => {
        const { w } = run('{' + CATS + '}',
            'CookieControl.update({ consentCookieExpiry: 30 });');
        await settle(300);
        assert.deepEqual(plain(w.marks), [ 'embedded' ]);
    });
});
