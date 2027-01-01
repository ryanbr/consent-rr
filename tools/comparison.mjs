/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Writes COMPARISON.md by running the three built resources and recording what
    each one does. Generated rather than written, because a table like this rots
    the moment a resource changes and a wrong one is worse than none. `npm run
    build` regenerates it and CI fails if the committed copy has drifted.

*/

import { TCString } from '@iabtcf/core';
import { JSDOM } from 'jsdom';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const manifest = JSON.parse(
    await fs.readFile(path.join(root, 'package.json'), 'utf8')
);
const MODES = [ 'reject', 'reject-unblock', 'accept' ];

// The clock every resource here is booted under, pinned so the two runs of
// each one differ only in the GPC signal.
//
// Pinned to the start of the current UTC day, not to a constant, and that is
// the whole point: a constant goes stale and then lies. jsdom reads a cookie's
// expires against the real system clock, never the page's Date, so a record
// written at a pinned clock that the real date has overtaken by more than the
// record's own lifetime is set already expired. Every resource here verifies
// its write by reading the cookie back, so the write reports as refused, and
// the table says a resource stores nothing when it stores exactly what it
// always did.
//
// It was 1790000000000 - 21 Sep 2026 - and civic's ninety days ran out on
// 20 Dec 2026: four rows flipped to cookie=refused, cookiescript's guard
// stood its reload down with reload=nocookie, and the only symptom was CI
// failing the committed-output diff on whatever landed next.
//
// Flooring to the day keeps a regeneration stable for anyone who runs it
// twice, and nothing date-derived reaches the file - asserted below, because
// that is what makes a moving pin safe.
const FIXED = Math.floor(Date.now() / 86400000) * 86400000;

const PAGE = '<html lang="en"><head>' +
    '<script id="c1" type="text/plain" class="optanon-category-C0001">a</' + 'script>' +
    '<script id="c2" type="text/plain" class="optanon-category-C0002" src="https://p.example/p.js"></' + 'script>' +
    '<script id="c4" type="text/plain" class="optanon-category-C0004" src="https://t.example/t.js"></' + 'script>' +
    '<script id="c5" type="text/plain" class="optanon-category-C0005" src="https://s.example/s.js"></' + 'script>' +
    '<script id="stack" type="text/plain" class="optanon-category-V2STACK42" src="https://v.example/v.js"></' + 'script>' +
    '<script id="own" type="text/plain" class="my-optanon-managed" ' +
    'data-optanon-category="C0002" data-src="//o.example/o.js"></' + 'script>' +
    '</head><body><div id="onetrust-banner-sdk">banner</div>' +
    '<iframe id="c3" class="optanon-category-C0003" data-src="https://e.example/v"></iframe>' +
    '<p id="content">x</p></body></html>';

const observe = async mode => {
    const code = await fs.readFile(
        path.join(root, 'dist', `onetrust-${mode}.js`), 'utf8'
    );
    const dom = new JSDOM(PAGE, {
        runScripts: 'outside-only',
        url: 'https://example.com/',
    });
    const w = dom.window;
    const doc = w.document;
    const logs = [];
    w.console.info = (...args) => { logs.push(args.join(' ')); };
    w.eval(code);
    let consentChanged = 0;
    let groupsUpdated = 0;
    w.OneTrust.OnConsentChanged(( ) => { consentChanged += 1; });
    w.addEventListener('OneTrustGroupsUpdated', ( ) => { groupsUpdated += 1; });
    await new Promise(resolve => { setTimeout(resolve, 150); });

    const cookies = new Map(String(doc.cookie).split(/;\s*/).map(pair => {
        const pos = pair.indexOf('=');
        return [ pair.slice(0, pos), decodeURIComponent(pair.slice(pos + 1)) ];
    }));
    const consent = new URLSearchParams(cookies.get('OptanonConsent') || '');
    let tc;
    let gpp;
    w.__tcfapi('getTCData', 2, data => { tc = data; });
    w.__gpp('ping', data => { gpp = data; });
    const decoded = TCString.decode(tc.tcString);
    const usnat = gpp.parsedSections.usnat;
    const live = id => {
        const el = doc.getElementById(id);
        if ( el === null ) { return 'removed'; }
        if ( el.tagName === 'SCRIPT' ) {
            return el.getAttribute('type') === 'text/javascript' ? 'freed' : 'parked';
        }
        return el.hasAttribute('src') ? 'freed' : 'parked';
    };
    const count = vector => {
        let n = 0;
        vector.forEach(value => { if ( value ) { n += 1; } });
        return n;
    };

    // Per category: what the cookie says, whether the page is told, whether a
    // tag gated on it is freed, and whether an InsertScript naming it goes in.
    const CATEGORIES = [
        [ 'C0001', 'c1' ], [ 'C0002', 'c2' ], [ 'C0003', 'c3' ],
        [ 'C0004', 'c4' ], [ 'C0005', 'c5' ], [ 'V2STACK42', 'stack' ],
    ];
    const categories = {};
    for ( const [ id, tagId ] of CATEGORIES ) {
        const stored = (consent.get('groups') || '').split(',')
            .find(pair => pair.split(':')[0] === id);
        const reported = String(w.OptanonActiveGroups).includes(id);
        const before = doc.querySelectorAll('body > script').length;
        w.OneTrust.InsertScript(
            'https://i.example/' + id + '.js', 'body', undefined, undefined, id
        );
        const inserted = doc.querySelectorAll('body > script').length > before;
        categories[id] = [
            stored === undefined ? '-' : stored.split(':')[1],
            reported ? 'told' : 'hidden',
            live(tagId),
            inserted ? 'inserted' : 'refused',
        ].join(' · ');
    }

    return {
        categories,
        bytes: code.length,
        console: logs[0],
        stored: {
            'cookie `groups`': '`' + (consent.get('groups') || '') + '`',
            'cookie `intType`': consent.get('intType') +
                (consent.get('intType') === '1'
                    ? ' (Banner - Allow All)'
                    : ' (Banner - Reject All)'),
            '`OptanonAlertBoxClosed`': cookies.has('OptanonAlertBoxClosed')
                ? 'written' : 'absent',
            '`OTAdditionalConsentString`':
                '`' + cookies.get('OTAdditionalConsentString') + '`',
            'localStorage `cookieChoiceMade`':
                '`' + w.localStorage.getItem('cookieChoiceMade') + '`',
        },
        sent: {
            'TCF purpose consents': count(decoded.purposeConsents) + ' of 11',
            'TCF purpose legitimate interests':
                count(decoded.purposeLegitimateInterests) + ' of 11',
            'TCF special feature opt-ins':
                count(decoded.specialFeatureOptins) + ' of 2',
            'TCF vendor consents': String(decoded.vendorConsents.size),
            'TCF vendor legitimate interests':
                String(decoded.vendorLegitimateInterests.size),
            'GPP sale / sharing / targeted': usnat.SaleOptOut === 1
                ? 'opted out' : 'not opted out',
        },
        read: {
            '`OnetrustActiveGroups`': '`' + w.OnetrustActiveGroups + '`',
            '`OptanonActiveGroups`': '`' + w.OptanonActiveGroups + '`',
            '`GetDomainData()` C0004': w.OneTrust.GetDomainData().Groups
                .find(group => group.CustomGroupId === 'C0004').Status,
            '`IsAlertBoxClosed()`': String(w.OneTrust.IsAlertBoxClosed()),
        },
        page: {
            'tag gated on C0001': live('c1'),
            'tag gated on C0002': live('c2'),
            'embed gated on C0003': live('c3'),
            'tag gated on C0004': live('c4'),
            'tag the site parked itself (C0002)': live('own'),
            'banner markup': live('onetrust-banner-sdk'),
            '`OneTrustGroupsUpdated` fired': String(groupsUpdated),
            '`consent.onetrust` fired': String(consentChanged),
        },
    };
};

const results = {};
for ( const mode of MODES ) { results[mode] = await observe(mode); }

const table = section => {
    const keys = Object.keys(results[MODES[0]][section]);
    const out = [
        '| | ' + MODES.map(m => '`' + m + '`').join(' | ') + ' |',
        '| --- | --- | --- | --- |',
    ];
    for ( const key of keys ) {
        const cells = MODES.map(m => results[m][section][key]);
        const same = cells.every(cell => cell === cells[0]);
        out.push('| ' + (same ? key : '**' + key + '**') + ' | ' +
            cells.join(' | ') + ' |');
    }
    return out.join('\n');
};

/******************************************************************************/

// Every resource, measured the same way: boot it on a page its own consent
// manager would recognise, then record what it installed, wrote and signalled.
// Nothing here is described from memory - a cell is wrong only if the code is.

// Didomi's snippet stub, as a tenant with IAB vendors serves it; the TCF
// layer answers only in its place. The same copy test/didomi.test.mjs uses.
const DIDOMI_STUB = '(function(){function a(e){if(!window.frames[e]){if(document.body&&document.body.firstChild){var t=document.body;var n=document.createElement("iframe");n.style.display="none";n.name=e;n.title=e;t.insertBefore(n,t.firstChild)}' +
    'else{setTimeout(function(){a(e)},5)}}}function e(n,r,o,c,s){function e(e,t,n,a){if(typeof n!=="function"){return}if(!window[r]){window[r]=[]}var i=false;if(s){i=s(e,t,n)}if(!i){window[r].push({command:e,parameter:t,callback:n,version:a})}}e.stub=true;function t(a){if(!window[n]||window[n].stub!==true){return}if(!a.data){return}' +
    'var i=typeof a.data==="string";var e;try{e=i?JSON.parse(a.data):a.data}catch(t){return}if(e[o]){var r=e[o];window[n](r.command,r.parameter,function(e,t){var n={};n[c]={returnValue:e,success:t,callId:r.callId};a.source.postMessage(i?JSON.stringify(n):n,"*")},r.version)}}' +
    'if(typeof window[n]!=="function"){window[n]=e;if(window.addEventListener){window.addEventListener("message",t,false)}else{window.attachEvent("onmessage",t)}}}e("__tcfapi","__tcfapiBuffer","__tcfapiCall","__tcfapiReturn");a("__tcfapiLocator");})();';

const FIXTURES = [
    {
        resource: 'onetrust-reject.js',
        cmp: 'OneTrust',
        page: '<html lang="en"><head>' +
            '<script id="nec" type="text/plain" class="optanon-category-C0001">a</' + 'script>' +
            '<script id="ads" type="text/plain" class="optanon-category-C0004" src="https://t.example/t.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    { resource: 'onetrust-accept.js', cmp: 'OneTrust', sameAs: 'onetrust-reject.js' },
    { resource: 'onetrust-reject-unblock.js', cmp: 'OneTrust', sameAs: 'onetrust-reject.js' },
    {
        resource: 'chcookieconsent-reject.js',
        cmp: 'ConnectHolland CookieConsentBundle',
        page: '<html lang="es"><head>' +
            '<script src="https://example.com/bundles/chcookieconsent/js/cookie_consent.js"></' + 'script>' +
            '</head><body>' +
            '<div class="ch-cookie-consent ch-cookie-consent--light-theme ch-cookie-consent--top">' +
            '<form name="cookie_consent" method="post" action="/cookies/save" class="ch-cookie-consent__form">' +
            '<input type="radio" name="cookie_consent[analytics]" value="true">' +
            '<input type="radio" name="cookie_consent[analytics]" value="false" checked>' +
            '<input type="radio" name="cookie_consent[tracking]" value="true">' +
            '<input type="radio" name="cookie_consent[tracking]" value="false" checked>' +
            '<button type="button" name="cookie_consent[use_only_functional_cookies]">no</button>' +
            '</form></div>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookieinformation-reject.js',
        cmp: 'Cookie Information',
        page: '<html lang="da"><head>' +
            '<script id="nec" data-category-consent="cookie_cat_necessary" data-consent-src="https://n.example/n.js"></' + 'script>' +
            '<script id="stat" data-category-consent="cookie_cat_statistic" data-consent-src="https://s.example/s.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'cookieinformation-reject-unblock.js',
        cmp: 'Cookie Information',
        page: '<html lang="da"><head>' +
            '<script id="nec" data-category-consent="cookie_cat_necessary" data-consent-src="https://n.example/n.js"></' + 'script>' +
            '<script id="stat" data-category-consent="cookie_cat_statistic" data-consent-src="https://s.example/s.js"></' + 'script>' +
            '</head><body>' +
            '<iframe id="yt" data-category-consent="cookie_cat_marketing" data-consent-src="https://www.youtube.com/embed/x"></iframe>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'inmobi-reject.js',
        cmp: 'InMobi Choice',
        page: '<html lang="it"><body><p>x</p></body></html>',
        drive: w => {
            w.eval('window.__tcfapi = (function(){var q=[];return function(){' +
                'var a=arguments; if(!a.length){return q;} q.push(a);};})();');
            w.eval('window.__tcfapi("init", 2, function(){}, { "coreConfig": ' +
                '{ "publisherCountryCode": "IT", "lang_": "it" } });');
        },
    },
    { resource: 'inmobi-accept.js', cmp: 'InMobi Choice', sameAs: 'inmobi-reject.js' },
    { resource: 'sourcepoint-accept.js', cmp: 'Sourcepoint', sameAs: 'sourcepoint-reject.js' },
    {
        resource: 'osano-reject.js',
        cmp: 'Osano',
        page: '<html lang="en"><body><p>x</p></body></html>',
    },
    {
        resource: 'civic-reject.js',
        cmp: 'Civic Cookie Control',
        page: '<html lang="en"><head>' +
            '<script id="stat" data-cc-category="analytics" data-src="https://s.example/s.js"></' + 'script>' +
            '</head><body>' +
            '<iframe id="content" data-cc-category="embedded" data-src="https://player.example/v"></iframe>' +
            '<p>x</p></body></html>',
        after: w => {
            w.eval('CookieControl.load({ optionalCookies: [' +
                ' { name: "analytics", label: "Analytics" },' +
                ' { name: "embedded", label: "Embedded content" } ] });');
        },
    },
    { resource: 'civic-reject-unblock.js', cmp: 'Civic Cookie Control', sameAs: 'civic-reject.js' },
    { resource: 'cookiebot-reject-unblock.js', cmp: 'Cookiebot', sameAs: 'cookiebot-reject.js' },
    {
        resource: 'cookiebot-reject.js',
        cmp: 'Cookiebot',
        page: '<html lang="en"><head>' +
            '<script id="Cookiebot" data-cbid="uuid-1"></' + 'script>' +
            '<script id="nec" type="text/plain" data-cookieconsent="necessary" src="https://n.example/n.js"></' + 'script>' +
            '<script id="stat" type="text/plain" data-cookieconsent="statistics" src="https://s.example/s.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'securiti-reject.js',
        cmp: 'Securiti',
        page: '<html lang="en"><head>' +
            '<script id="s" data-tenant-uuid="t-1" data-domain-uuid="d-1"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'pdprivacy-reject.js',
        cmp: 'PD Privacy Service',
        page: '<html lang="de"><head>' +
            '<script id="PrivacyServiceLoader" config="Z997N9"></' + 'script>' +
            '</head><body><div id="pur_layer"></div><p>x</p></body></html>',
    },
    {
        resource: 'lmdconsent-reject.js',
        cmp: 'Le Monde group',
        page: '<html lang="fr"><head>' +
            '<script>var GDPR_CONFIG = {};</' + 'script>' +
            '<script src="https://cmp.lemonde.fr/js/lemonde.min.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    { resource: 'lmdconsent-reject-unblock.js', cmp: 'Le Monde group', sameAs: 'lmdconsent-reject.js' },
    {
        resource: 'uimconsent-reject.js',
        cmp: 'United Internet (web.de, gmx, mail.com)',
        page: '<html lang="de"><head></head><body><p>x</p></body></html>',
    },
    {
        resource: 'trustarc-reject.js',
        cmp: 'TrustArc',
        page: '<html lang="en"><head>' +
            '<script src="https://consent.trustarc.com/notice?domain=mindbodyonline-business.com&c=teconsent&js=nj&noticeType=bb&text=true&gtm=1&pcookie"></' + 'script>' +
            '</head><body><div id="teconsent"></div><p>x</p></body></html>',
    },
    {
        resource: 'transcend-reject.js',
        cmp: 'Transcend',
        page: '<html lang="en"><body><p>x</p></body></html>',
        // Their engine, which the resource records the refusal through. Its
        // requireAuth is off, as a tenant's is when its own manager records a
        // choice nobody clicked.
        drive: w => {
            w.eval('window.airgap = { loadOptions: { requireAuth: "off" },' +
                ' readyQueue: [], ready: function(c) { c(window.airgap); },' +
                ' getConsent: function() { return { purposes: {' +
                ' Advertising: "Auto", Analytics: true, Functional: true,' +
                ' SaleOfInfo: false } }; },' +
                ' setConsent: function() { return true; } };');
        },
    },
    {
        resource: 'complianz-reject-unblock.js',
        cmp: 'Complianz',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/complianz-gdpr/cookiebanner/js/complianz.min.js"></' + 'script>' +
            '</head><body>' +
            '<script id="stat" type="text/plain" data-category="statistics" data-service="google-analytics" data-cmplz-src="https://s.example/s.js"></' + 'script>' +
            '<iframe id="embed" data-category="marketing" data-service="youtube" data-src-cmplz="https://www.youtube.com/embed/x"></iframe>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.complianz = { prefix: "cmplz_", cookie_expiry: 365,' +
                ' current_policy_id: 17, consenttype: "optin", region: "eu",' +
                ' cookie_domain: "", cookie_path: "/", clean_cookies: 0,' +
                ' tm_categories: 0 };');
        },
    },
    {
        resource: 'complianz-reject.js',
        cmp: 'Complianz',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/complianz-gdpr/cookiebanner/js/complianz.min.js"></' + 'script>' +
            '</head><body>' +
            '<script id="stat" type="text/plain" data-category="statistics" data-service="google-analytics" data-cmplz-src="https://s.example/s.js"></' + 'script>' +
            '<iframe id="embed" data-category="marketing" data-service="youtube" data-src-cmplz="https://y.example/e"></iframe>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.complianz = { prefix: "cmplz_",' +
                ' cookie_expiry: 365, current_policy_id: 17,' +
                ' consenttype: "optin", region: "eu", cookie_domain: "",' +
                ' cookie_path: "/", clean_cookies: 0, tm_categories: 0 };');
        },
    },
    {
        resource: 'complianz-accept.js',
        cmp: 'Complianz',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/complianz-gdpr/cookiebanner/js/complianz.min.js"></' + 'script>' +
            '</head><body>' +
            '<script id="stat" type="text/plain" data-category="statistics" data-service="google-analytics" data-cmplz-src="https://s.example/s.js"></' + 'script>' +
            '<iframe id="embed" data-category="marketing" data-service="youtube" data-src-cmplz="https://y.example/e"></iframe>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.complianz = { prefix: "cmplz_",' +
                ' cookie_expiry: 365, current_policy_id: 17,' +
                ' consenttype: "optin", region: "eu", cookie_domain: "",' +
                ' cookie_path: "/", clean_cookies: 0, tm_categories: 0 };');
        },
    },
    {
        resource: 'zdconsent-reject.js',
        cmp: 'Ziff Davis zdconsent',
        page: '<html lang="en"><head>' +
            '<script>window.zdconsent = window.zdconsent || { run: [], cmd: [], useractioncomplete: [], analytics: [], functional: [], social: [] };</' + 'script>' +
            '<script id="zdconsent" src="https://cdn.ziffstatic.com/jst/zdconsent.js" async="true"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'zdconsent-accept.js',
        cmp: 'Ziff Davis zdconsent',
        page: '<html lang="en"><head>' +
            '<script>window.zdconsent = window.zdconsent || { run: [], cmd: [], useractioncomplete: [], analytics: [], functional: [], social: [] };</' + 'script>' +
            '<script id="zdconsent" src="https://cdn.ziffstatic.com/jst/zdconsent_eu.js" async="true"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'consently-reject.js',
        cmp: 'Consently',
        page: '<html lang="en"><head>' +
            '<script src="https://app.consently.net/consently.js" data-bannerid="69674b7868d6c5d75ea3816c"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-category="analytics" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'consently-reject-unblock.js',
        cmp: 'Consently',
        page: '<html lang="en"><head>' +
            '<script src="https://app.consently.net/consently.js" data-bannerid="69674b7868d6c5d75ea3816c"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-category="analytics" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookiefirst-reject.js',
        cmp: 'CookieFirst',
        page: '<html lang="en"><head>' +
            '<script src="https://consent.cookiefirst.com/sites/aboutgjirafa.com-dbdb6685-5e06-4327-bd47-54df46dc9428/consent.js"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-cookiefirst-category="performance" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookiefirst-reject-unblock.js',
        cmp: 'CookieFirst',
        page: '<html lang="en"><head>' +
            '<script src="https://consent.cookiefirst.com/sites/aboutgjirafa.com-dbdb6685-5e06-4327-bd47-54df46dc9428/consent.js"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-cookiefirst-category="performance" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookietractor-reject.js',
        cmp: 'Cookie Tractor',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.cookietractor.com/cookietractor.js" data-lang="en-US" data-id="dbcf1b0d-41ee-40f6-9187-6a4603437ca1"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-consent-category="statistical">window.ga = 1</' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'consentmanager-reject.js',
        cmp: 'consentmanager.net',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.consentmanager.net/delivery/js/semiautomatic.min.js" data-cmp-cdid="eeb0f89b5264c"></' + 'script>' +
            '</head><body>' +
            '<script class="cmplazyload" type="text/plain" data-cmp-src="https://a.example/a.js" data-cmp-vendor="s1"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'consentmanager-reject-unblock.js',
        cmp: 'consentmanager.net',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.consentmanager.net/delivery/js/semiautomatic.min.js" data-cmp-cdid="eeb0f89b5264c"></' + 'script>' +
            '</head><body>' +
            '<script class="cmplazyload" type="text/plain" data-cmp-src="https://a.example/a.js" data-cmp-vendor="s1"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'ampconsent-reject.js',
        cmp: 'AMP amp-consent',
        page: '<html amp lang="en"><head>' +
            '<script async custom-element="amp-consent"' +
            ' src="https://cdn.ampproject.org/v0/amp-consent-0.1.mjs"></' + 'script>' +
            '</head><body>' +
            '<amp-consent id="consent" layout="nodisplay" type="didomi">' +
            '<script type="application/json">{"consentInstanceId":"my-consent"}</' + 'script>' +
            '</amp-consent>' +
            '<amp-pixel data-block-on-consent></' + 'amp-pixel>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'ampconsent-reject-unblock.js',
        cmp: 'AMP amp-consent',
        page: '<html amp lang="en"><head>' +
            '<script async custom-element="amp-consent"' +
            ' src="https://cdn.ampproject.org/v0/amp-consent-0.1.mjs"></' + 'script>' +
            '</head><body>' +
            '<amp-consent id="consent" layout="nodisplay" type="didomi">' +
            '<script type="application/json">{"consentInstanceId":"my-consent"}</' + 'script>' +
            '</amp-consent>' +
            '<amp-pixel data-block-on-consent></' + 'amp-pixel>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'iubenda-reject.js',
        cmp: 'iubenda',
        page: '<html lang="it"><head>' +
            '<script src="https://cdn.iubenda.com/cs/iubenda_cs.js" charset="UTF-8" async></' + 'script>' +
            '</head><body>' +
            '<script class="_iub_cs_activate" type="text/plain" data-iub-purposes="4"' +
            ' data-suppressedsrc="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window._iub = { csConfiguration: { siteId: 1234567,' +
                ' cookiePolicyId: 7654321, lang: "it", perPurposeConsent: true,' +
                ' enableTcf: true, gdprApplies: true, purposes: "1,2,3,4,5" } };');
        },
    },
    {
        resource: 'iubenda-reject-unblock.js',
        cmp: 'iubenda',
        page: '<html lang="it"><head>' +
            '<script src="https://cdn.iubenda.com/cs/iubenda_cs.js" charset="UTF-8" async></' + 'script>' +
            '</head><body>' +
            '<script class="_iub_cs_activate" type="text/plain" data-iub-purposes="4"' +
            ' data-suppressedsrc="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window._iub = { csConfiguration: { siteId: 1234567,' +
                ' cookiePolicyId: 7654321, lang: "it", perPurposeConsent: true,' +
                ' enableTcf: true, gdprApplies: true, purposes: "1,2,3,4,5" } };');
        },
    },
    {
        resource: 'iubenda-accept.js',
        cmp: 'iubenda',
        page: '<html lang="it"><head>' +
            '<script src="https://cdn.iubenda.com/cs/iubenda_cs.js" charset="UTF-8" async></' + 'script>' +
            '</head><body>' +
            '<script class="_iub_cs_activate" type="text/plain" data-iub-purposes="4"' +
            ' data-suppressedsrc="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window._iub = { csConfiguration: { siteId: 1234567,' +
                ' cookiePolicyId: 7654321, lang: "it", perPurposeConsent: true,' +
                ' enableTcf: true, gdprApplies: true, purposes: "1,2,3,4,5" } };');
        },
    },
    {
        resource: 'cookieconsent-reject.js',
        cmp: 'CookieConsent (Orest Bida)',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.jsdelivr.net/gh/orestbida/cookieconsent@3.1.0/dist/cookieconsent.umd.js"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-category="analytics" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.__ccRun = config => { window.CookieConsent.run(config); };');
        },
        after: w => {
            w.eval('window.__ccRun({ revision: 0, categories: {' +
                ' necessary: { readOnly: true }, analytics: {} },' +
                ' language: { default: "en" } });');
        },
    },
    {
        resource: 'cookieconsent-reject-unblock.js',
        cmp: 'CookieConsent (Orest Bida)',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.jsdelivr.net/gh/orestbida/cookieconsent@3.1.0/dist/cookieconsent.umd.js"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-category="analytics" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.__ccRun = config => { window.CookieConsent.run(config); };');
        },
        after: w => {
            w.eval('window.__ccRun({ revision: 0, categories: {' +
                ' necessary: { readOnly: true }, analytics: {} },' +
                ' language: { default: "en" } });');
        },
    },
    {
        resource: 'cookieconsent-accept.js',
        cmp: 'CookieConsent (Orest Bida)',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.jsdelivr.net/gh/orestbida/cookieconsent@3.1.0/dist/cookieconsent.umd.js"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-category="analytics" data-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.__ccRun = config => { window.CookieConsent.run(config); };');
        },
        after: w => {
            w.eval('window.__ccRun({ revision: 0, categories: {' +
                ' necessary: { readOnly: true }, analytics: {} },' +
                ' language: { default: "en" } });');
        },
    },
    {
        resource: 'cookielawinfo-reject.js',
        cmp: 'Cookie Law Info (legacy)',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/cookie-law-info/js/cookielawinfo.js?ver=1.6.3"></' + 'script>' +
            '</head><body>' +
            '<div id="cookie-law-info-bar"><span>Cookies.</span></div>' +
            '<div id="cookie-law-info-again">Privacy</div>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'webtoffee-reject.js',
        cmp: 'WebToffee GDPR Cookie Consent',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/webtoffee-gdpr-cookie-consent/public/js/cookie-law-info-public.js?ver=2.5.3"></' + 'script>' +
            '</head><body>' +
            '<div id="cookie-law-info-bar"><span>Cookies.</span></div>' +
            '<div id="cookie-law-info-again">Manage consent</div>' +
            '<div id="cliSettingsPopup" class="cli-modal">' +
            '<input type="checkbox" class="cli-user-preference-checkbox" data-id="checkbox-necessary" checked disabled>' +
            '<input type="checkbox" class="cli-user-preference-checkbox" data-id="checkbox-analytics">' +
            '</div>' +
            '<script data-cli-class="cli-blocker-script" type="text/plain" data-cli-script-type="analytics" data-cli-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.Cli_Data = { nn_cookie_ids: [ "cookielawinfo-checkbox-analytics" ],' +
                ' strictlyEnabled: [ "necessary" ], consentVersion: "1", current_lang: "en",' +
                ' cookieDomain: "", secure_cookies: "", cookielist: [], non_necessary_cookies: {},' +
                ' ccpaEnabled: "", ccpaRegionBased: "", ccpaBarEnabled: "", ccpaType: "gdpr",' +
                ' ajax_url: "https://example.com/wp-admin/admin-ajax.php", geoIP: "disabled",' +
                ' eu_countries: [], privacy_length: "250", triggerDomRefresh: "" };');
        },
    },
    {
        resource: 'webtoffee-reject-unblock.js',
        cmp: 'WebToffee GDPR Cookie Consent',
        sameAs: 'webtoffee-reject.js',
    },
    {
        resource: 'webtoffee-wcc-reject.js',
        cmp: 'WebToffee Cookie Consent 3.x',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/webtoffee-cookie-consent/lite/frontend/js/script.min.js?ver=3.5.6"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        drive: w => {
            w.eval('window._wccConfig = { _lawSelected: [ "GDPR" ],' +
                ' _publicURL: "https://example.com", _ssl: true,' +
                ' _categories: [' +
                ' { slug: "necessary", isNecessary: true, cookies: [] },' +
                ' { slug: "analytics", isNecessary: false,' +
                ' cookies: [ { cookieID: "_ga_*", domain: "example.com" } ] },' +
                ' { slug: "advertisement", isNecessary: false, cookies: [] } ],' +
                ' _bannerConfig: { GDPR: { settings: { applicableLaw: "gdpr",' +
                ' consentExpiry: 365 } } }, _providersToBlock: [] };');
        },
    },
    {
        resource: 'webtoffee-wcc-reject-unblock.js',
        cmp: 'WebToffee Cookie Consent 3.x',
        sameAs: 'webtoffee-wcc-reject.js',
    },
    {
        resource: 'cookiez-reject.js',
        cmp: 'Cookiez',
        page: '<html lang="de"><head>' +
            '<script src="https://example.com/wp-content/plugins/cookiez/assets/build/banner.js?ver=6b562b9aa0a8cbe0378b"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-cc-category="analytics" data-cc-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.cookiezBannerSettings = { cookiesHash: "79a37b2f51fbb37963e67d8d7061484e",' +
                ' settings: { consentExpiration: 180, supportGcm: true },' +
                ' integrations: { wpConsentApiActive: true, delegateGcmToSiteKit: false } };');
        },
    },
    {
        resource: 'cookiez-reject-unblock.js',
        cmp: 'Cookiez',
        page: '<html lang="de"><head>' +
            '<script src="https://example.com/wp-content/plugins/cookiez/assets/build/banner.js?ver=6b562b9aa0a8cbe0378b"></' + 'script>' +
            '</head><body>' +
            '<script type="text/plain" data-cc-category="analytics" data-cc-src="https://a.example/ga.js"></' + 'script>' +
            '<p>x</p></body></html>',
        drive: w => {
            w.eval('window.cookiezBannerSettings = { cookiesHash: "79a37b2f51fbb37963e67d8d7061484e",' +
                ' settings: { consentExpiration: 180, supportGcm: true },' +
                ' integrations: { wpConsentApiActive: true, delegateGcmToSiteKit: false } };');
        },
    },
    {
        resource: 'cookieyes-reject.js',
        cmp: 'CookieYes',
        page: '<html lang="en"><head>' +
            '<script id="cookieyes" src="https://cdn-cookieyes.com/client_data/4719bab573bc9d124efec572/script.js"></' + 'script>' +
            '</head><body>' +
            '<script id="theirs" type="text/plain" data-cookieyes="cookieyes-analytics" src="https://a.example/a.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookieyes-reject-unblock.js',
        cmp: 'CookieYes',
        page: '<html lang="en"><head>' +
            '<script id="cookieyes" src="https://cdn-cookieyes.com/client_data/4719bab573bc9d124efec572/script.js"></' + 'script>' +
            '</head><body>' +
            '<script id="theirs" type="text/plain" data-cookieyes="cookieyes-analytics" src="https://a.example/a.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'cookieyes-wp-reject.js',
        cmp: 'CookieYes WordPress plugin',
        page: '<html lang="en"><head>' +
            '<script src="https://example.com/wp-content/plugins/cookie-law-info/lite/frontend/js/script.min.js?ver=3.6.0"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        drive: w => {
            w.eval('window._ckyConfig = { _expiry: 365, _rootDomain: "",' +
                ' _categories: [' +
                ' { slug: "necessary", isNecessary: true, cookies: [] },' +
                ' { slug: "functional", isNecessary: false, cookies: [] },' +
                ' { slug: "analytics", isNecessary: false,' +
                ' cookies: [ { cookieID: "_ga", domain: "example.com" } ] },' +
                ' { slug: "advertisement", isNecessary: false, cookies: [] } ],' +
                ' _bannerConfig: { settings: { applicableLaw: "gdpr" } },' +
                ' _language: "en", _providersToBlock: [] };');
        },
    },
    {
        resource: 'cookieyes-wp-reject-unblock.js',
        cmp: 'CookieYes WordPress plugin',
        sameAs: 'cookieyes-wp-reject.js',
    },
    {
        resource: 'tarteaucitron-reject.js',
        cmp: 'tarteaucitron',
        page: '<html lang="fr"><head>' +
            '<script src="https://cdntag.tarteaucitron.io/load.js?domain=example.fr&uuid=abc"></' + 'script>' +
            '</head><body><div class="youtube_player" data-videoID="aaaaaaaaaaa"></div><p>x</p></body></html>',
        drive: w => {
            // The shape their hosted loader inlines, which is what this
            // resource replaces: the service list is already there.
            w.eval('window.tarteaucitron = { job: ["googleads", "xiti"] };');
        },
    },
    {
        resource: 'tarteaucitron-reject-unblock.js',
        cmp: 'tarteaucitron',
        page: '<html lang="fr"><head>' +
            '<script src="https://cdntag.tarteaucitron.io/load.js?domain=example.fr&uuid=abc"></' + 'script>' +
            '</head><body><div class="youtube_player" data-videoID="aaaaaaaaaaa"></div><p>x</p></body></html>',
        drive: w => {
            w.eval('window.tarteaucitron = { job: ["youtube", "googleads"],' +
                ' services: { youtube: { key: "youtube", type: "video",' +
                ' name: "YouTube", js: function() {} },' +
                ' googleads: { key: "googleads", type: "ads",' +
                ' name: "Google Ads", js: function() {} } } };');
        },
    },
    {
        resource: 'fundingchoices-reject.js',
        cmp: 'Google Funding Choices',
        page: '<html lang="en"><head>' +
            '<script async src="https://fundingchoicesmessages.google.com/i/pub-1234567890123456?ers=1"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        drive: w => {
            w.eval('(function(){function s(){' +
                'if(!window.frames["googlefcPresent"]){' +
                'if(document.body){var i=document.createElement("iframe");' +
                'i.name="googlefcPresent";i.style.display="none";' +
                'document.body.appendChild(i);}else{setTimeout(s,0);}}}s();})();');
        },
    },
    {
        resource: 'didomi-reject.js',
        cmp: 'Didomi',
        page: '<html lang="es"><head>' +
            '<script src="https://sdk.privacy-center.org/6e7011c3-735d-4a5c-b4d8-c8b97a71fd01/loader.js?target=www.example.com"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        drive: w => { w.eval(DIDOMI_STUB); },
    },
    {
        resource: 'didomi-accept.js',
        cmp: 'Didomi',
        page: '<html lang="es"><head>' +
            '<script src="https://sdk.privacy-center.org/6e7011c3-735d-4a5c-b4d8-c8b97a71fd01/loader.js?target=www.example.com"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        drive: w => { w.eval(DIDOMI_STUB); },
    },
    {
        resource: 'cookiescript-reject.js',
        cmp: 'CookieScript',
        page: '<html lang="en"><head>' +
            '<script src="https://cdn.cookie-script.com/s/abc123.js"></' + 'script>' +
            '</head><body>' +
            '<script id="nec" type="text/plain" data-cookiescript="accepted" data-cookiecategory="strict" data-src="https://n.example/n.js"></' + 'script>' +
            '<script id="stat" type="text/plain" data-cookiescript="accepted" data-cookiecategory="performance" data-src="https://s.example/s.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    { resource: 'cookiescript-reject-unblock.js', cmp: 'CookieScript', sameAs: 'cookiescript-reject.js' },
    {
        resource: 'appconsent-reject.js',
        cmp: 'AppConsent',
        page: '<html lang="fr"><head>' +
            '<script src="https://cdn.appconsent.io/tcf2-clear/current/core.bundle.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    { resource: 'appconsent-accept.js', cmp: 'AppConsent', sameAs: 'appconsent-reject.js' },
    {
        resource: 'ketch-reject.js',
        cmp: 'Ketch',
        page: '<html lang="en"><head>' +
            '<script src="https://global.ketchcdn.com/web/v3/config/org/prop/boot.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        // Their boot leaves this on the page before the SDK arrives, and a
        // returning visitor's record is what carries the purpose codes.
        drive: w => {
            w.eval('window.semaphore = window.semaphore || [];' +
                'window.ketch = function() { window.semaphore.push(arguments); };' +
                'window.semaphore.unshift([ "init", { organization: { code: "x" } } ]);');
            w.localStorage.setItem('_ketch_consent_v1_',
                w.btoa(JSON.stringify({
                    analytics: { status: 'granted' },
                    behavioral_advertising: { status: 'granted' },
                })));
        },
    },
    { resource: 'ketch-reject-unblock.js', cmp: 'Ketch', sameAs: 'ketch-reject.js' },
    { resource: 'chcookieconsent-reject-unblock.js', cmp: 'ConnectHolland CookieConsentBundle', sameAs: 'chcookieconsent-reject.js' },
    {
        resource: 'termly-reject.js',
        cmp: 'Termly',
        page: '<html lang="en"><head>' +
            '<script src="https://app.termly.io/resource-blocker/64bc9ee4-ef55-4cbe-b0ae-78a06a508235?autoBlock=on"></' + 'script>' +
            '</head><body>' +
            '<script id="nec" type="text/plain" data-categories="essential" data-src="https://n.example/n.js"></' + 'script>' +
            '<script id="stat" type="text/plain" data-categories="analytics" data-src="https://s.example/s.js"></' + 'script>' +
            '<p>x</p></body></html>',
    },
    {
        resource: 'pubtech-reject.js',
        cmp: 'PubTech CMP',
        page: '<html lang="it"><head>' +
            '<script type="module" src="https://cmp.pubtech.ai/312/pubtech-cmp-v2-esm.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'opencmp-reject.js',
        cmp: 'OpenCMP',
        page: '<html lang="de"><head>' +
            '<script async src="https://cdn.opencmp.net/tcf-v2/cmp-stub-latest.js" id="open-cmp-stub"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        // Served in place of their stub, as the redirect does: the page's own
        // tag is the current script. Inline, it waits for their stub.
        drive: w => {
            const tag = w.document.getElementById('open-cmp-stub');
            Object.defineProperty(w.document, 'currentScript', {
                get: ( ) => tag, configurable: true,
            });
        },
    },
    {
        resource: 'clickio-reject.js',
        cmp: 'Clickio Consent',
        page: '<html lang="it"><head>' +
            '<script src="https://clickiocmp.com/t/consent_201911.js" id="clickio-loader"></' + 'script>' +
            '</head><body>' +
            // What meteoweb.eu parks: a tag a refusing non-subscriber meets,
            // and one resting on purposes that a refusal does not.
            '<script async type="text/clickiocmp"' +
            ' data-clickio-cmp-paywall-subscribed="0"' +
            ' src="https://cdn.example/prebid.js"></' + 'script>' +
            '<script async type="text/clickiocmp"' +
            ' data-clickio-cmp-purpose-consent="1,3,4"' +
            ' src="https://cdn.example/ads.js"></' + 'script>' +
            '<p>x</p></body></html>',
        // Served in place of their loader, as the redirect does: the page's own
        // tag is the current script, and its name carries the site id their
        // bundle reads back. Inline, it waits for a global of theirs.
        drive: w => {
            const tag = w.document.getElementById('clickio-loader');
            Object.defineProperty(w.document, 'currentScript', {
                get: ( ) => tag, configurable: true,
            });
        },
    },
    { resource: 'clickio-accept.js', cmp: 'Clickio Consent', sameAs: 'clickio-reject.js' },
    {
        resource: 'sirdata-reject.js',
        cmp: 'Sirdata',
        page: '<html lang="fr"><head>' +
            '<script src="https://cache.consentframework.com/js/pa/24697/c/7n5p2/stub" id="sd-stub"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        // Served in place of their stub, as the redirect does.
        drive: w => {
            const tag = w.document.getElementById('sd-stub');
            Object.defineProperty(w.document, 'currentScript', {
                get: ( ) => tag, configurable: true,
            });
        },
    },
    { resource: 'sirdata-reject-unblock.js', cmp: 'Sirdata', sameAs: 'sirdata-reject.js' },
    {
        resource: 'trustcommander-reject.js',
        cmp: 'TrustCommander',
        page: '<html lang="de"><head>' +
            '<script src="https://cdn.tagcommander.com/5384/tc_VIGViennaInsuranceGroup_33.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        // Their container's privacy module, cut down: the record, and the
        // save that writes it. Then this, served in place of the banner the
        // container adds.
        drive: w => {
            w.eval('window.tC = function() {}; tC.eventTarget = { dispatchEvent: function() {} };' +
                'tC.privacy = { getConsent: function() { return { consent: { status:' +
                ' /TC_PRIVACY=1/.test(document.cookie) ? "all-off" : "unset" } }; },' +
                ' saveConsent: function(e) { document.cookie = "TC_PRIVACY=" +' +
                ' encodeURIComponent(Number(!e.optin) + "@098|38|5384@" + e.categoryList + "@@@") + "; path=/"; } };');
            const tag = w.document.createElement('script');
            tag.src = 'https://cdn.trustcommander.net/privacy/5384/privacy_v2_38.js';
            Object.defineProperty(w.document, 'currentScript', {
                get: ( ) => tag, configurable: true,
            });
        },
    },
    {
        resource: 'rcs-reject.js',
        cmp: 'RCS MediaGroup',
        page: '<html lang="it"><head>' +
            '<script crossorigin="anonymous" src="https://components2.corriereobjects.it/rcs_iabtfc2/v6/index.min.js?v=7d44e476a8d5d1cfa87e9fefb3f8a6a0"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    {
        resource: 'usercentrics-reject.js',
        cmp: 'Usercentrics',
        page: '<html lang="de"><head>' +
            '<script id="usercentrics-cmp" data-settings-id="sROYKApBP" data-language="de" src="https://web.eu1.cmp.usercentrics.eu/ui/loader.js"></' + 'script>' +
            '<script id="stat" type="text/plain" data-usercentrics="Google Analytics" src="https://s.example/s.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
    },
    { resource: 'usercentrics-accept.js', cmp: 'Usercentrics', sameAs: 'usercentrics-reject.js' },
    { resource: 'usercentrics-reject-unblock.js', cmp: 'Usercentrics', sameAs: 'usercentrics-reject.js' },
    {
        resource: 'sourcepoint-reject.js',
        cmp: 'Sourcepoint',
        page: '<html lang="de"><head>' +
            '<script async src="https://cdn.privacy-mgmt.com/unified/wrapperMessagingWithoutDetection.js"></' + 'script>' +
            '</head><body><p>x</p></body></html>',
        // Their publisher snippet: the config object first, then the tag
        // this stands in for - the same shape test/sourcepoint.test.mjs uses.
        drive: w => {
            w.eval('window._sp_ = { config: { accountId: 1234,' +
                ' baseEndpoint: "https://cdn.privacy-mgmt.com",' +
                ' propertyHref: "https://www.example.com", gdpr: {} } };');
        },
    },
];

const bootResource = async (fixture, source, gpc, noGtag) => {
    const code = await fs.readFile(
        path.join(root, 'dist', fixture.resource), 'utf8'
    );
    const dom = new JSDOM(source.page, {
        runScripts: 'outside-only',
        url: 'https://www.example.com/',
    });
    const w = dom.window;
    const doc = w.document;
    const logs = [];
    w.console.info = (...args) => { logs.push(args.join(' ')); };
    w.console.warn = ( ) => {};
    if ( gpc ) {
        Object.defineProperty(w.navigator, 'globalPrivacyControl', {
            value: true, configurable: true,
        });
    }
    // Both runs have to differ only in the signal, so the two things that
    // would differ anyway are pinned: the clock, because these records carry a
    // timestamp, and the randomness, because some of them mint a visitor id.
    w.eval('(function() {' +
        'var fixed = ' + FIXED + ';' +
        'var Real = window.Date;' +
        'function Fixed() {' +
        ' if ( arguments.length === 0 ) { return new Real(fixed); }' +
        ' return new (Function.prototype.bind.apply(' +
        '  Real, [ null ].concat(Array.prototype.slice.call(arguments))))();' +
        '}' +
        'Fixed.now = function() { return fixed; };' +
        'Fixed.parse = Real.parse; Fixed.UTC = Real.UTC;' +
        'Fixed.prototype = Real.prototype;' +
        'window.Date = Fixed;' +
        'var n = 0;' +
        'Math.random = function() { n += 1; return (n % 97) / 97; };' +
        'try { window.crypto.randomUUID = function() {' +
        ' n += 1; return "00000000-0000-4000-8000-" + String(n).padStart(12, "0");' +
        '}; } catch (ex) {}' +
        '})();');
    // What a page with Google's tag has. Some of these call gtag and some push
    // to the layer directly; with this here the column measures the same thing
    // for all of them.
    //
    // Unless the boot is the no-gtag one, which models a page carrying no
    // Google tag at all - neither the function nor the layer. A resource that
    // only calls a gtag the page supplied sends nothing there, and until
    // cookiescript 1.1.13 one did, unmeasured, because every boot here handed
    // it one.
    if ( noGtag !== true ) {
        w.eval('window.dataLayer = window.dataLayer || [];' +
            'window.gtag = function() { window.dataLayer.push(arguments); };');
    }
    if ( typeof source.drive === 'function' ) { source.drive(w); }
    // How each tag was parked, before anything ran: these consent managers
    // park in two different ways, and freed means something different for each.
    const keysBefore = new Set();
    for ( let i = 0; i < w.localStorage.length; i += 1 ) {
        keysBefore.add(w.localStorage.key(i));
    }
    const TAG_IDS = [ 'nec', 'stat', 'ads', 'content' ];
    const parkedAs = {};
    for ( const id of TAG_IDS ) {
        const el = doc.getElementById(id);
        if ( el === null ) { continue; }
        const type = el.getAttribute('type');
        parkedAs[id] = {
            byType: type !== null && type.toLowerCase() === 'text/plain',
            url: el.getAttribute('src') ||
                el.getAttribute('data-src') ||
                el.getAttribute('data-consent-src') ||
                el.getAttribute('data-cookieblock-src') ||
                el.getAttribute('data-cmplz-src') || '',
        };
    }
    const before = new Set(Object.keys(w));
    w.eval(code);
    if ( typeof source.after === 'function' ) { source.after(w); }
    await new Promise(resolve => { setTimeout(resolve, 60); });

    const installed = Object.keys(w).filter(name =>
        before.has(name) === false && /^\d+$/.test(name) === false
    );
    const cookies = String(doc.cookie).split(/;\s*/)
        .map(pair => pair.slice(0, pair.indexOf('=')))
        .filter(name => name !== '');
    const layer = Array.isArray(w.dataLayer)
        ? Array.from(w.dataLayer).map(entry =>
            Array.isArray(entry) || typeof entry.length === 'number'
                ? Array.prototype.slice.call(entry)
                : entry)
        : [];
    const consentMode = layer.find(entry =>
        Array.isArray(entry) && entry[0] === 'consent'
    );
    const iab = [];
    let tcString = '';
    if ( typeof w.__tcfapi === 'function' ) {
        iab.push('`__tcfapi`');
        w.__tcfapi('getTCData', 2, data => {
            if ( data && data.tcString ) { tcString = data.tcString; }
        });
    }
    if ( typeof w.__gpp === 'function' ) { iab.push('`__gpp`'); }
    if ( typeof w.__uspapi === 'function' ) { iab.push('`__uspapi`'); }
    // Freed means the tag's real url is now being fetched, and each of these
    // goes about that differently: some put src back on the element, some
    // insert a live copy beside it, and OneTrust revives an inline one in
    // place by changing its type. So how it was parked decides what to look at.
    const state = id => {
        const el = doc.getElementById(id);
        if ( el === null ) { return 'gone'; }
        const parked = parkedAs[id];
        if ( parked === undefined ) { return 'gone'; }
        const copy = parked.url !== '' && Array.from(
            doc.querySelectorAll('script[src], iframe[src], img[src]')
        ).some(node => node !== el && node.getAttribute('src') === parked.url);
        if ( copy ) { return 'freed'; }
        if ( parked.byType ) {
            const type = el.getAttribute('type');
            return type !== null && type.toLowerCase() === 'text/plain'
                ? 'parked'
                : 'freed';
        }
        // Parked by holding the url in an attribute of their own.
        return el.getAttribute('src') ? 'freed' : 'parked';
    };
    const freed = TAG_IDS
        .filter(id => doc.getElementById(id) !== null)
        .map(id => id + ': ' + state(id));
    const stored = [];
    const values = {};
    for ( let i = 0; i < w.localStorage.length; i += 1 ) {
        const key = w.localStorage.key(i);
        if ( keysBefore.has(key) === false ) { stored.push(key); }
        values[key] = w.localStorage.getItem(key);
    }
    stored.sort();
    return {
        bytes: code.length,
        installed,
        cookies,
        stored,
        // Everything the visitor is left carrying, values and all, which is
        // what the GPC column compares.
        record: JSON.stringify([ doc.cookie, values ]),
        consentMode: consentMode !== undefined
            ? consentMode[1] + ' ' + Object.entries(consentMode[2] || {})
                .filter(pair => pair[1] === 'granted')
                .map(pair => pair[0]).join(', ')
            : '',
        iab,
        tcString,
        tags: freed,
        console: logs[0] || '',
    };
};

const crossRows = [];
for ( const fixture of FIXTURES ) {
    const source = fixture.sameAs
        ? FIXTURES.find(entry => entry.resource === fixture.sameAs)
        : fixture;
    const plain = await bootResource(fixture, source, false);
    const withGpc = await bootResource(fixture, source, true);
    const noGtag = await bootResource(fixture, source, false, true);
    // What it stored and what it sent - not what it said. A resource whose
    // console line mentions the signal has not thereby changed its answer.
    const same = JSON.stringify([ plain.record, plain.tcString ]) ===
        JSON.stringify([ withGpc.record, withGpc.tcString ]);
    crossRows.push({
        fixture,
        plain,
        gpcChanges: same === false,
        // What the same refusal reaches on a page with no Google tag.
        withoutGtag: plain.consentMode === ''
            ? '-'
            : noGtag.consentMode === plain.consentMode
                ? 'same'
                : noGtag.consentMode === ''
                    ? '**nothing**'
                    : 'differs',
    });
}

const doc = `# Resources compared

Measured, not described: this file is written by \`tools/comparison.mjs\`, which
boots each built resource on a page its own consent manager would recognise and
records what it did. \`npm run build\` regenerates it and CI fails if the
committed copy has drifted.

Two parts: the three OneTrust modes row by row, because they are the same CMP
answered three ways and worth comparing closely, then every resource in the
repo side by side.

# The three OneTrust modes

From the OneTrust resources at **${manifest.resourceVersions.onetrust}**.
A row in bold is one where the three differ.

## What is stored

Written to the visitor's own browser, and read back by the site on the next page.

${table('stored')}

## What is sent

The IAB strings, which is what a vendor is handed and may act on.

${table('sent')}

## What the page can read

Variables and API answers, local to the page. Nothing here leaves the browser.

${table('read')}

## What happens on the page

${table('page')}

## By category

Each cell reads: the value in the cookie \`groups\` field · whether the page is
told the category is on · what happens to a tag gated on it · whether an
\`InsertScript()\` call naming it goes in.

${table('categories')}

\`C0001\` is strictly necessary and is never refused. \`V2STACK42\` is the IAB
stack group, which every IAB-enabled tenant sampled carries. A tag naming more
than one category needs all of them, so one marked \`C0001,C0004\` stays parked
wherever \`C0004\` does.

## Choosing

\`reject\` refuses, and nothing gated on a category other than \`C0001\` runs.

\`reject-unblock\` is **reject's record with accept's page surface**: every row
under *stored* and *sent* matches \`reject\` exactly, every row under *read* and
*page* matches \`accept\`. It is for a site that withholds content until you
agree - it satisfies the site's own check and frees its parked tags, while no
vendor or server is ever told you consented. The cost is precisely that those
tags execute; uBlock Origin still filters what they request.

\`accept\` grants: the cookie, every TCF vendor and the GPP string all say yes,
and a vendor receiving that string is entitled to act on it.

Keep \`reject\` global and escalate per site. The console line names which one ran:

\`\`\`
${MODES.map(m => results[m].console).join('\n')}
\`\`\`

Sizes: ${MODES.map(m => '`' + m + '` ' +
    (results[m].bytes / 1024).toFixed(1) + ' KB').join(', ')}.

# Every resource, side by side

${new Set(crossRows.map(row => row.fixture.cmp)).size} consent managers, ${crossRows.length} resources. Each one was booted on a page its own
consent manager would recognise, and the rows below are what it did there - the
globals it defined, the cookies it wrote, the signals it sent. ${crossRows.filter(row => row.fixture.sameAs !== undefined).length} of them share a
page with a sibling of the same consent manager, and were measured on its
fixture: ${crossRows.filter(row => row.fixture.sameAs !== undefined).map(row => '`' + row.fixture.resource.replace('.js', '') + '`').join(', ')}.

| Resource | Size | What it defines |
| --- | --- | --- |
${crossRows.map(row =>
    '| `' + row.fixture.resource.replace('.js', '') + '` | ' +
    (row.plain.bytes / 1024).toFixed(1) + ' KB | ' +
    (row.plain.installed.length !== 0
        ? row.plain.installed.slice(0, 6).map(n => '`' + n + '`').join(', ') +
            (row.plain.installed.length > 6
                ? ' +' + (row.plain.installed.length - 6) + ' more'
                : '')
        : '-') +
    ' |'
).join('\n')}

## What each one stores and sends

| Resource | Cookies written | In localStorage | Google consent mode | Without a page \`gtag\` | IAB APIs | GPC changes it |
| --- | --- | --- | --- | --- | --- | --- |
${crossRows.map(row =>
    '| `' + row.fixture.resource.replace('.js', '') + '` | ' +
    (row.plain.cookies.length !== 0
        ? [ ...new Set(row.plain.cookies) ].map(n => {
            const times = row.plain.cookies.filter(m => m === n).length;
            return '`' + n + '`' + (times > 1 ? ' \u00d7' + times : '');
        }).join(', ')
        : '-') + ' | ' +
    (row.plain.stored.length !== 0
        ? row.plain.stored.slice(0, 4).map(n => '`' + n + '`').join(', ') +
            (row.plain.stored.length > 4
                ? ' +' + (row.plain.stored.length - 4) + ' more'
                : '')
        : '-') + ' | ' +
    (row.plain.consentMode !== ''
        ? row.plain.consentMode.replace(/^(default|update) ?/, '$1: granted ') +
            (row.plain.consentMode.trim().split(' ').length === 1
                ? 'nothing' : '')
        : '-') + ' | ' +
    row.withoutGtag + ' | ' +
    (row.plain.iab.length !== 0 ? row.plain.iab.join(', ') : '-') + ' | ' +
    (row.gpcChanges ? 'yes' : 'no') +
    ' |'
).join('\n')}

${crossRows.filter(row => /-accept\.js$/.test(row.fixture.resource)).length} of them grant - the \`-accept\` ones - and the other ${crossRows.filter(row => /-accept\.js$/.test(row.fixture.resource) === false).length} refuse; what
differs is what each consent manager gives a page to read, and therefore what
an answer has to cover. A cookie marked \u00d72 is one name written twice -
once for the host alone and once for the site's domain - so a page on either
reads it.

\`Without a page \`gtag\`\` is a third boot, on a page carrying no Google tag at
all - no \`gtag\` and no layer. Every other boot here hands one over, so a
resource that only calls a \`gtag\` the page supplied looked identical to one
that makes its own until this column existed; cookiescript did, and shipped
that way. \`same\` means the refusal still reached the layer, \`**nothing**\`
that it did not. ${crossRows.filter(row => row.withoutGtag === '**nothing**').length} do not, and that is a flag to check rather than a verdict:
cookiez is right to send nothing, because its own plugin prints a \`gtag\` and
its default at the top of every page it runs on, so the page this models is one
it never sees. iubenda is right too, on this fixture: their own \`start()\` makes
a layer only where the tenant set \`googleConsentMode\` true, which this tenant
does not, and their push is guarded by \`void 0 !== t\` - so theirs sends nothing
here either. Set that option on the fixture and the cell moves to \`same\`.
cookieyes is right as well: their own sender is gated on
\`Array.isArray(window[dataLayerName])\`, read on both tenant banners, so a page
without a layer gets nothing from theirs - while their \`uetq\` queue, which they
do make, is made here too. Every \`**nothing**\` above is therefore accounted
for, which is the point of the column: a new one is a question to answer.

The last column is measured by booting each one twice, with the clock and the
randomness pinned so the two runs differ in nothing but the signal, and then
comparing what the visitor is left carrying. The ${crossRows.filter(row => row.gpcChanges).length} it changes carry a
field for it to change - OneTrust's own \`browserGpcFlag\`, InMobi's
legitimate interest, Osano's opt-out. The ${crossRows.filter(row => row.gpcChanges === false).length} it does not have nowhere to
put it: the answer is the same with or without the signal.

## What each one does to a parked tag

A tag the site parked behind a category, and one it parked behind nothing but
its necessary category, on the fixtures that have them.

| Resource | Parked tags after it ran |
| --- | --- |
${crossRows.filter(row => row.plain.tags.length !== 0).map(row =>
    '| `' + row.fixture.resource.replace('.js', '') + '` | ' +
    row.plain.tags.map(t => '`' + t + '`').join(', ') + ' |'
).join('\n')}

Where a consent manager parks tags in the markup, a refusal leaves them parked -
except the ones gated on nothing but a necessary category, which its own script
would run too. Osano and Securiti do not park tags in the markup at all: they
patch the DOM at runtime, so with them replaced there is nothing parked and
uBlock Origin does the blocking.

## What each one says

\`\`\`
${crossRows.map(row => row.plain.console).filter(line => line !== '').join('\n')}
\`\`\`
`;

// The pinned clock moves with the day, so a regeneration tomorrow has to write
// the same file as one today. It does for as long as nothing the resources are
// booted under reaches the page: a timestamp in a console line or a cookie
// value here would make the committed copy drift by a day and fail CI with no
// cause named anywhere in the diff.
for ( const leak of [ String(FIXED), String(Math.floor(FIXED / 1000)) ] ) {
    assert.ok(
        doc.includes(leak) === false,
        'COMPARISON.md carries the pinned clock (' + leak + '), so the file ' +
        'changes with the day it was written - record what the resource did ' +
        'with the timestamp, not the timestamp'
    );
}

await fs.writeFile(path.join(root, 'COMPARISON.md'), doc, 'utf8');
console.log(`wrote COMPARISON.md from ${MODES.length} resources at ${manifest.version}`);
