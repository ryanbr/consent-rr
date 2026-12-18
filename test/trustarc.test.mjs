/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    TrustArc, consent.trustarc.com/notice.

    The oracle was their own notice, run in Chrome from local copies of two
    live tenants' (an opt-in, an opt-out), with their Reject All and Opt-Out
    clicked, the next page loaded, their API asked - and this resource's
    record handed to their notice, which took it without a banner. What it
    wrote and answered is pinned below. Their files are not kept here: see
    docs/trustarc.md for how to run it again.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { cookies, cookiesInJar, runDom, settle } from './helpers.mjs';
import { loadResources } from './helpers.mjs';

const URL_PAGE = 'https://www.mindbodyonline-business.com/';
const NOTICE = 'https://consent.trustarc.com/notice?domain=mindbodyonline-business.com' +
    '&c=teconsent&js=nj&noticeType=bb&text=true&gtm=1&pcookie';
const GTM_BL = 'ga-ms-ua-ta-asp-bzi-sp-awct-cts-csm-img-flc-fls-mpm-mpr-m6d-tc-tdc';
const NAMES = [
    'notice_preferences', 'notice_gdpr_prefs', 'cmapi_gtm_bl',
    'cmapi_cookie_privacy', 'TAconsentID',
];

let reject;

before(async ( ) => {
    const all = await loadResources();
    reject = all.get('trustarc-reject.js');
});

// Out of the page's realm, so strict equality compares values.
const plain = value => JSON.parse(JSON.stringify(value));

// Their tag, not fetched - jsdom loads no external script here - so the
// resource finds it as it finds the one it stands in for.
const tagOf = src => '<script src="' + src + '"></' + 'script>';

const PAGE = (src = NOTICE) => '<!DOCTYPE html><html lang="en"><head>' +
    tagOf(src) + '</head><body><p>x</p></body></html>';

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
        tagOf(options.src || NOTICE) +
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

/******************************************************************************/

describe('their record', ( ) => {
    it('is their own Reject All, in the cookies and in localStorage', ( ) => {
        const before = Date.now();
        const w = runDom(reject, URL_PAGE, PAGE()).window;
        const c = cookies(w);
        assert.equal(c.get('notice_preferences'), '0:');
        assert.equal(c.get('notice_gdpr_prefs'), '0:');
        assert.equal(c.get('cmapi_gtm_bl'), GTM_BL);
        assert.equal(c.get('cmapi_cookie_privacy'), 'permit 1 required');
        assert.equal(c.get('optout_domains_pc'), '');
        assert.match(c.get('TAconsentID'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        for ( const name of NAMES ) {
            const item = JSON.parse(w.localStorage.getItem('truste.eu.cookie.' + name));
            assert.deepEqual(Object.keys(item), [ 'name', 'value', 'path', 'expires' ]);
            assert.equal(item.name, 'truste.eu.cookie.' + name);
            assert.equal(item.value, c.get(name));
            assert.equal(item.path, '/');
            const days = (item.expires - before) / 864e5;
            assert.ok(days >= 365 && days < 365.001, String(days));
        }
        assert.equal(w.localStorage.getItem('truste.eu.cookie.optout_domains_pc'), null);
    });

    it('is stored as theirs is: the top domain under pcookie, a year, Path=/, Lax, Secure', ( ) => {
        const dom = runDom(reject, URL_PAGE, PAGE());
        for ( const name of NAMES ) {
            const [ c ] = cookiesInJar(dom, URL_PAGE, name);
            assert.equal(c.domain, 'mindbodyonline-business.com', name);
            assert.equal(c.hostOnly, false, name);
            assert.equal(c.path, '/');
            assert.equal(c.sameSite, 'lax');
            assert.equal(c.secure, true);
            const days = (c.expires.getTime() - Date.now()) / 864e5;
            assert.ok(days > 364.99 && days <= 365, String(days));
        }
        // Their throwaway probe goes again.
        assert.deepEqual([ ...cookies(dom.window).keys() ].filter(k => /^_gd/.test(k)), []);
    });

    it('goes on the host without www where the tag has no pcookie, whatever its domain says', ( ) => {
        // gamestop.com loads gamestopus.com's notice; theirs writes .gamestop.com.
        const url = 'https://www.gamestop.com/';
        const src = 'https://consent.trustarc.com/notice?domain=gamestopus.com&c=teconsent&js=nj';
        const dom = runDom(reject, url, PAGE(src));
        assert.equal(cookiesInJar(dom, url, 'notice_preferences')[0].domain, 'gamestop.com');
        // And no higher: a subdomain keeps its own.
        const deep = 'https://shop.www.example.co.uk/';
        const dom2 = runDom(reject, deep, PAGE(src));
        assert.equal(cookiesInJar(dom2, deep, 'notice_preferences')[0].domain, 'shop.www.example.co.uk');
        // Under pcookie, the top domain a cookie can go on, past a public suffix.
        const dom3 = runDom(reject, deep, PAGE(src + '&pcookie'));
        assert.equal(cookiesInJar(dom3, deep, 'notice_preferences')[0].domain, 'example.co.uk');
    });

    it('reads only TrustArc\'s own tag, not another /notice on the page', ( ) => {
        const deep = 'https://shop.www.example.co.uk/';
        const html = '<!DOCTYPE html><html><head>' +
            tagOf('https://shop.www.example.co.uk/notice?pcookie') +
            tagOf('https://consent.trustarc.com/notice?domain=example.co.uk&c=teconsent') +
            '</head><body></body></html>';
        const dom = runDom(reject, deep, html);
        assert.equal(cookiesInJar(dom, deep, 'notice_preferences')[0].domain, 'shop.www.example.co.uk');
        assert.equal(dom.window.truste.eu.bindMap.domain, 'example.co.uk');
    });

    it('reads a tag on their older host, consent.truste.com, and not on a look-alike', ( ) => {
        const at = src => runDom(reject, URL_PAGE, '<!DOCTYPE html><html><head>' + tagOf(src) +
            '</head><body></body></html>').window.truste.eu.bindMap.domain;
        assert.equal(at('https://consent.truste.com/notice?domain=napier.ac.uk&c=teconsent'), 'napier.ac.uk');
        assert.equal(at('https://notruste.com/notice?domain=napier.ac.uk'), 'mindbodyonline-business.com');
        assert.equal(at('https://trustearc.com/notice?domain=napier.ac.uk'), 'mindbodyonline-business.com');
    });

    // CCM Pro's tag names the tenant in the path, by an id that may be the
    // domain or opaque.
    it('takes the tenant from a v2 tag\'s path where the id is a domain', async ( ) => {
        const v2 = 'https://consent.trustarc.com/v2/notice/';
        let w = page(reject, '', { src: v2 + 'MindbodyOnline-Business.com' });
        await settle();
        assert.equal(w.truste.eu.bindMap.domain, 'mindbodyonline-business.com');
        assert.match(w.said[0], / domain=mindbodyonline-business\.com store=domain /);
        w = page(reject, '', { src: v2 + 'a1b2c3d4' });
        await settle();
        assert.equal(w.truste.eu.bindMap.domain, 'mindbodyonline-business.com');
        assert.match(w.said[0], / domain=none /);
        w = page(reject, '', { src: v2 + 'example%2Ecom' });
        await settle();
        assert.equal(w.truste.eu.bindMap.domain, 'example.com');
        w = page(reject, '', { src: v2 + 'a1b2c3d4?domain=gamestopus.com&pcookie' });
        await settle();
        assert.equal(w.truste.eu.bindMap.domain, 'gamestopus.com');
        assert.match(w.said[0], / store=top /);
    });

    it('is host-only on an IP, and carries no Secure flag on http', ( ) => {
        const url = 'http://127.0.0.1/';
        const dom = runDom(reject, url, PAGE());
        const [ c ] = cookiesInJar(dom, url, 'notice_preferences');
        assert.equal(c.hostOnly, true);
        assert.equal(c.secure, false);
    });

    it('keeps the visitor\'s TAconsentID, from the cookie or from localStorage', ( ) => {
        const id = '7570461f-e4c6-402f-9c7d-7523c18af833';
        let w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.document.cookie = 'TAconsentID=' + id + '; path=/';
        }).window;
        assert.equal(cookies(w).get('TAconsentID'), id);
        w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.localStorage.setItem('truste.eu.cookie.TAconsentID',
                JSON.stringify({ value: id }));
        }).window;
        assert.equal(cookies(w).get('TAconsentID'), id);
        w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.document.cookie = 'TAconsentID=nope; path=/';
        }).window;
        assert.notEqual(cookies(w).get('TAconsentID'), 'nope');
    });

    it('says on the console whether the TAconsentID was kept', async ( ) => {
        const w = page(reject, '', { beforeParse: w_ => {
            w_.document.cookie = 'TAconsentID=7570461f-e4c6-402f-9c7d-7523c18af833; path=/';
        } });
        await settle();
        assert.match(w.said[0], / id=kept /);
    });

    // crypto.randomUUID is for secure contexts only: an http page has none.
    it('makes a TAconsentID of their shape without crypto.randomUUID', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            Object.defineProperty(w_.crypto, 'randomUUID', { value: undefined });
        }).window;
        assert.match(cookies(w).get('TAconsentID'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    });

    it('still answers where the document will not take a cookie', async ( ) => {
        const w = page(reject, '', { beforeParse: w_ => {
            Object.defineProperty(w_.document, 'cookie', {
                get() { throw new Error('sandboxed'); },
                set() { throw new Error('sandboxed'); },
            });
        } });
        await settle();
        assert.equal(w.truste.cma.callApi('getConsentDecision', 'x').consentDecision, 1);
        assert.match(w.said.join('\n'), / store=failed id=new /);
        assert.equal(JSON.parse(w.localStorage.getItem('truste.eu.cookie.notice_preferences')).value, '0:');
    });

    it('replaces an earlier acceptance, host-only or on a parent, with one copy', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.document.cookie = 'notice_preferences=2:; path=/';
            w_.document.cookie = 'notice_gdpr_prefs=0,1,2:; path=/; domain=.www.mindbodyonline-business.com';
        }).window;
        const all = String(w.document.cookie).split('; ');
        assert.deepEqual(all.filter(c => c.startsWith('notice_preferences=')), [ 'notice_preferences=0:' ]);
        assert.deepEqual(all.filter(c => c.startsWith('notice_gdpr_prefs=')), [ 'notice_gdpr_prefs=0:' ]);
    });

    it('takes away an earlier choice on a parent above where this one goes', ( ) => {
        const deep = 'https://shop.www.example.co.uk/';
        const src = 'https://consent.trustarc.com/notice?domain=example.co.uk&c=teconsent';
        const dom = runDom(reject, deep, PAGE(src), w_ => {
            w_.document.cookie = 'notice_preferences=2:; path=/; domain=.example.co.uk';
            w_.document.cookie = 'notice_gdpr_prefs=0,1,2:; path=/; domain=.www.example.co.uk';
        });
        for ( const name of [ 'notice_preferences', 'notice_gdpr_prefs' ] ) {
            assert.deepEqual(cookiesInJar(dom, deep, name).map(c => c.domain + ' ' + c.value),
                [ 'shop.www.example.co.uk 0:' ], name);
        }
    });
});

/******************************************************************************/

describe('their events', ( ) => {
    // From below the tag, on body and on document: theirs go to body and
    // bubble, so both hear them.
    const listen =
        '<script>window.heard = [];' +
        '["truste-cookie", "trustarc-ccm-ready"].forEach(function(t) {' +
        ' document.addEventListener(t, function(e) { window.heard.push(' +
        '  [e.target.tagName, e.type, e.bubbles, e.detail]); });' +
        '});</' + 'script>';

    it('go to body and bubble, as their returning visit sends them', async ( ) => {
        const w = page(reject, listen);
        await settle();
        const heard = plain(w.heard);
        assert.deepEqual(heard[0], [ 'BODY', 'truste-cookie', true, '0' ]);
        assert.deepEqual(heard[1].slice(0, 3), [ 'BODY', 'trustarc-ccm-ready', true ]);
        assert.equal(typeof heard[1][3].timestamp, 'number');
        delete heard[1][3].timestamp;
        assert.deepEqual(heard[1][3], {
            event: 'trustarc-ccm-ready',
            consent: { ta_category_1: true, ta_category_2: false, ta_category_3: false },
            consentModel: 'opt-out',
        });
        assert.equal(heard.length, 2);
    });

    // jsdom parses a page in one go and sends DOMContentLoaded a turn later,
    // so that is held back here until the page below the tag is listening.
    it('wait for the document to be parsed, not for a turn', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.hold = true;
            w_.document.addEventListener('DOMContentLoaded', e => {
                if ( w_.hold ) { e.stopImmediatePropagation(); }
            });
        }).window;
        await settle();
        const heard = [];
        w.document.addEventListener('truste-cookie', e => { heard.push(e.type); });
        w.hold = false;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.deepEqual(heard, [ 'truste-cookie' ]);
    });

    it('come on the next turn where the notice is added after the page is parsed', async ( ) => {
        const dom = new JSDOM(PAGE(), {
            url: URL_PAGE, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        await settle();
        const heard = [];
        w.document.addEventListener('truste-cookie', e => { heard.push(e.type); });
        w.eval(reject);
        assert.deepEqual(heard, []);
        await settle();
        assert.deepEqual(heard, [ 'truste-cookie' ]);
    });

    it('say what was stored on the console', async ( ) => {
        const w = page(reject);
        await settle();
        assert.equal(w.said.length, 1);
        assert.match(w.said[0], /^\[consent-rr\] trustarc-reject \d+\.\d+\.\d+ domain=mindbodyonline-business\.com store=top id=new consent=required usp=1YYN blocker=none banner=none$/);
    });
});

/******************************************************************************/

describe('their api', ( ) => {
    const D = 'mindbodyonline-business.com';

    it('answers callApi as theirs does after a refusal', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE()).window;
        assert.equal(w.PrivacyManagerAPI, w.truste.cma);
        const call = (...a) => plain(w.truste.cma.callApi(...a));
        const yes = { source: 'asserted', consent: 'approved', origin: 'www.' + D };
        const no = { source: 'asserted', consent: 'denied', origin: 'www.' + D };
        assert.deepEqual(call('getConsent', D, D, D), no);
        assert.deepEqual(call('getConsent', D, D, D, 'required'), yes);
        assert.deepEqual(call('getConsent', D, D, D, '1'), yes);
        assert.deepEqual(call('getConsent', D, D, D, 'Essential'), yes);
        for ( const t of [ 'functional', 'advertising', '2', '3', 'Marketing & Advertising' ] ) {
            assert.deepEqual(call('getConsent', D, D, D, t), no, t);
        }
        assert.deepEqual(call('getConsentDecision', D), { consentDecision: 1, source: 'asserted' });
        assert.deepEqual(call('getGDPRConsentDecision', D), { consentDecision: [ 1 ], source: 'asserted' });
        assert.deepEqual(call('getConsentCategories', D), { categories: 'no categories' });
        const refused = { error: 'Call is missing required parameters or not allowed' };
        assert.deepEqual(call('getConsent'), refused);
        assert.deepEqual(call('setConsentLevels', D), refused);
    });

    // jsdom gives a postMessage neither source nor origin, so the message is
    // sent as a browser sends it: from a frame, which hears the reply.
    const asker = async (code = reject) => {
        const w = page(code, '<iframe srcdoc="<p>f</p>"></iframe>');
        await settle();
        const frame = w.frames[0];
        const got = [];
        frame.addEventListener('message', e => { got.push(JSON.parse(e.data).PrivacyManagerAPI); });
        const ask = (data, origin = 'https://www.' + D) => {
            w.dispatchEvent(new w.MessageEvent('message', { data, origin, source: frame }));
        };
        return { w, got, ask };
    };

    it('answers a postMessage to the window that asked, as theirs does', async ( ) => {
        const { w, got, ask } = await asker();
        const json = m => JSON.stringify({ PrivacyManagerAPI: m });
        const caps = [ 'getConsent', 'getConsentDecision', 'getGDPRConsentDecision', 'getConsentCategories' ];
        ask(json({ action: 'getConsent', timestamp: 1, self: D, type: 'advertising' }));
        ask(json({ action: 'getConsent', timestamp: 2, self: D, type: 'required', domain: D }));
        ask(json({ action: 'getConsent', timestamp: 3 }));
        ask(json({ action: 'getConsentDecision', timestamp: 4, self: D }));
        ask(json({ action: 'getConsentDecision', timestamp: 5 }));
        ask(json({ action: 'getGDPRConsentDecision', timestamp: 6, self: D }));
        // The object form, which theirs reads too, answered as a string.
        ask({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 7, self: D } });
        // The reply goes to the asker's origin: one the frame is not is
        // dropped, and the origin names the asker, port and all taken off.
        ask(json({ action: 'getConsent', timestamp: 8, self: 'b.example' }), 'https://b.example');
        ask(json({ action: 'getConsentDecision', timestamp: 9, self: D }), 'https://WWW.' + D + ':443');
        await settle(50);
        assert.deepEqual(plain(got), [
            { action: 'getConsent', timestamp: 1, self: D, type: 'advertising',
                source: 'asserted', consent: 'denied',
                cmId: '.www.' + D, domain: '.www.' + D, capabilities: caps },
            { action: 'getConsent', timestamp: 2, self: D, type: 'required',
                domain: '.' + D, source: 'asserted', consent: 'approved',
                cmId: '.' + D, capabilities: caps },
            { action: 'getConsent', timestamp: 3,
                error: 'All callers must identify themselves via their domain id. Add property \'self\' on the post message object.' },
            { action: 'getConsentDecision', timestamp: 4, self: D,
                from: '.www.' + D, consentDecision: null, source: null, capabilities: caps },
            { action: 'getConsentDecision', timestamp: 5,
                from: '.www.' + D, error: 'Missing identity of API caller' },
            { action: 'getGDPRConsentDecision', timestamp: 6, self: D,
                from: '.www.' + D, message: 'Unknown api call attempt',
                error: 'Call is not available' },
            { action: 'getConsent', timestamp: 7, self: D,
                source: 'asserted', consent: 'denied',
                cmId: '.www.' + D, domain: '.www.' + D, capabilities: caps },
            { action: 'getConsentDecision', timestamp: 9, self: D,
                from: '.www.' + D, consentDecision: null, source: null, capabilities: caps },
        ]);
        assert.deepEqual(w.said.filter(m => /threw/.test(m)), []);
    });

    it('answers a malformed question as theirs does, and an answer not at all', async ( ) => {
        const { w, got, ask } = await asker();
        ask(JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', self: D } }));
        ask(JSON.stringify({ PrivacyManagerAPI: { timestamp: 1, self: D } }));
        ask(JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 1, self: D } }), 'null');
        // Answers - theirs or this one's - and what is not theirs at all.
        ask(JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 1, capabilities: [] } }));
        ask(JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 1, error: 'x' } }));
        ask(JSON.stringify({ PrivacyManagerAPI: null }));
        ask({ PrivacyManagerAPI: 'x' });
        ask(null);
        ask('PrivacyManagerAPI {');
        ask(JSON.stringify({ other: 1 }));
        await settle(50);
        assert.deepEqual(plain(got), [
            { error: 'API Object missing required fields' },
            { error: 'API Object missing required fields' },
            { error: 'Call is malformed and missing information' },
        ]);
        assert.deepEqual(w.said.filter(m => /threw/.test(m)), []);
    });

    it('sends nothing where no window asked', async ( ) => {
        const { w, got } = await asker();
        const heard = [];
        w.addEventListener('message', e => { heard.push(e.data); });
        w.dispatchEvent(new w.MessageEvent('message', {
            data: JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 1, self: D } }),
            origin: 'https://www.' + D,
        }));
        await settle(50);
        assert.equal(heard.length, 1);
        assert.deepEqual(got, []);
    });

    // Google's consent mode snippet for TrustArc (CCM Pro), its TrustArc lines
    // as their guide has them: it polls for truste, and stops only once
    // readCookie and callApi have both answered.
    it('lets Google\'s consent mode snippet for TrustArc send its default and stop', async ( ) => {
        const snippet = '<script>' +
            'window.dataLayer = []; function gtag() { dataLayer.push(arguments); }' +
            'var ids = { ad_storage: 3, analytics_storage: 2, security_storage: 1 };' +
            'var runOnceGCM = 0;' +
            'var getConsentState = function(prefCookie) {' +
            ' var noticeBehavior = window.truste.util.readCookie("notice_behavior");' +
            ' var impliedLocation = noticeBehavior && noticeBehavior.includes("na");' +
            ' var s = {};' +
            ' for (var k in ids) { s[k] = prefCookie && !prefCookie.includes(0)' +
            '  ? (prefCookie.includes(ids[k]) ? "granted" : "denied")' +
            '  : (impliedLocation ? "granted" : "denied"); }' +
            ' return s; };' +
            'var interval = setInterval(function() {' +
            ' if (window.truste) {' +
            '  var consentDecision = truste.cma.callApi("getGDPRConsentDecision", "' + D + '");' +
            '  gtag("consent", runOnceGCM++ ? "update" : "default", getConsentState(consentDecision.consentDecision));' +
            '  clearInterval(interval);' +
            ' }' +
            '}, 10);</' + 'script>';
        const w = page(reject, '', { head: snippet });
        await settle(80);
        assert.deepEqual(w.said.filter(m => /threw/.test(m)), []);
        assert.deepEqual(plain(Array.from(w.dataLayer, a => Array.from(a))), [
            [ 'consent', 'default', {
                ad_storage: 'denied', analytics_storage: 'denied', security_storage: 'granted' } ],
        ]);
    });

    it('reads a cookie through truste.util as theirs does, by its exact name', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.document.cookie = 'aXb=1; path=/';
            w_.document.cookie = 'notice_behavior=implied,us; path=/';
        }).window;
        assert.equal(w.truste.util.readCookie('notice_behavior'), 'implied,us');
        assert.equal(w.truste.util.readCookie('notice_preferences'), '0:');
        assert.equal(w.truste.util.readCookie('a.b'), null);
        assert.equal(w.truste.util.readCookie('nope'), null);
    });

    it('keeps the page\'s own truste, and not an element with its id', ( ) => {
        let w = runDom(reject, URL_PAGE, PAGE(), w_ => {
            w_.truste = { mine: 1, eu: { noticeLP: { pcookie: '' } }, util: { own: 1 } };
        }).window;
        assert.equal(w.truste.mine, 1);
        assert.equal(w.truste.util.own, 1);
        assert.equal(typeof w.truste.util.readCookie, 'function');
        assert.deepEqual(plain(w.truste.eu.noticeLP), { pcookie: '' });
        assert.equal(w.truste.eu.bindMap.domain, 'mindbodyonline-business.com');
        assert.equal(typeof w.truste.eu.clickListener, 'function');
        w = runDom(reject, URL_PAGE,
            '<!DOCTYPE html><html><head><meta id="truste">' + tagOf(NOTICE) +
            '</head><body></body></html>').window;
        assert.equal(w.truste instanceof w.Node, false);
        assert.equal(typeof w.truste.cma.callApi, 'function');
        // Two of them are a collection, which is not a Node either.
        w = runDom(reject, URL_PAGE,
            '<!DOCTYPE html><html><head><meta id="truste">' + tagOf(NOTICE) +
            '</head><body><a id="truste" name="eu">x</a></body></html>').window;
        assert.equal(Object.prototype.toString.call(w.truste), '[object Object]');
        assert.equal(typeof w.truste.cma.callApi, 'function');
    });

    it('runs once, where a second copy finds the first', async ( ) => {
        const { w, got, ask } = await asker(reject + '\n' + reject);
        assert.equal(w.said.length, 1);
        ask(JSON.stringify({ PrivacyManagerAPI: { action: 'getConsent', timestamp: 1, self: D } }));
        await settle(50);
        assert.equal(got.length, 1);
    });
});

/******************************************************************************/

// Their auto-blocker, as it leaves what it holds: a script typed ta-blocked,
// an iframe with its url moved to data-ta-src and an empty srcdoc, both
// marked data-ta-blocked="1". Its engine is not kept here; trustarc.ccm.cab
// is what says it is on the page.
describe('their auto-blocker', ( ) => {
    const CAB = '<script>window.trustarc = { ccm: { cab: {} } };</' + 'script>';
    const heldScript = src =>
        '<script type="ta-blocked" data-ta-blocked="1" async src="' + src + '"></' + 'script>';
    const heldFrame = (src, id) =>
        '<iframe id="' + id + '" data-ta-blocked="1" data-ta-src="' + src + '" srcdoc="<div></div>"></iframe>';
    const BODY =
        heldScript('https://challenges.cloudflare.com/turnstile/v0/api.js') +
        heldScript('https://www.google.com/recaptcha/api.js') +
        heldScript('https://a.clarity.ms/tag.js') +
        heldScript('https://t.example/t.js?from=captcha') +
        heldScript('https://js.hcaptcha.com/1/api.js') +
        heldScript('https://cdn.example/forms/ReCAPTCHA/v3.js') +
        heldFrame('https://www.google.com/recaptcha/api2/anchor?k=x', 'anchor') +
        heldFrame('https://www.google.com/maps/embed?pb=x', 'maps') +
        // captcha in its path, and no web address: a visitor's post.
        heldFrame('javascript:alert(1)//captcha', 'jscap') +
        heldFrame('http://www.google.com/recaptcha/api2/anchor', 'httpcap');

    const scripts = w => Array.from(w.document.querySelectorAll('script[src]'), s =>
        [ s.getAttribute('src'), s.getAttribute('type'), s.getAttribute('data-ta-blocked'), s.getAttribute('data-ta-type') ]);

    it('lets a held captcha go, by its url, and leaves the rest it holds', async ( ) => {
        const w = page(reject, BODY, { head: CAB });
        await settle(150);
        assert.deepEqual(scripts(w).filter(s => /^https/.test(s[0])), [
            [ 'https://consent.trustarc.com/notice?domain=mindbodyonline-business.com&c=teconsent&js=nj&noticeType=bb&text=true&gtm=1&pcookie', null, null, null ],
            [ 'https://challenges.cloudflare.com/turnstile/v0/api.js', null, null, 'ignore' ],
            [ 'https://www.google.com/recaptcha/api.js', null, null, 'ignore' ],
            [ 'https://a.clarity.ms/tag.js', 'ta-blocked', '1', null ],
            [ 'https://t.example/t.js?from=captcha', 'ta-blocked', '1', null ],
            [ 'https://js.hcaptcha.com/1/api.js', null, null, 'ignore' ],
            [ 'https://cdn.example/forms/ReCAPTCHA/v3.js', null, null, 'ignore' ],
        ]);
        // The copy keeps the page's own attributes.
        assert.equal(w.document.querySelector('script[src*="turnstile"]').hasAttribute('async'), true);
        const anchor = w.document.getElementById('anchor');
        assert.equal(anchor.getAttribute('src'), 'https://www.google.com/recaptcha/api2/anchor?k=x');
        assert.equal(anchor.getAttribute('data-ta-blocked'), '0');
        assert.equal(anchor.getAttribute('data-ta-type'), 'ignore');
        assert.equal(anchor.hasAttribute('data-ta-src'), false);
        assert.equal(anchor.hasAttribute('srcdoc'), false);
        const maps = w.document.getElementById('maps');
        assert.equal(maps.hasAttribute('src'), false);
        assert.equal(maps.getAttribute('data-ta-blocked'), '1');
        assert.equal(w.document.getElementById('jscap').hasAttribute('src'), false);
        assert.equal(w.document.getElementById('httpcap').getAttribute('src'),
            'http://www.google.com/recaptcha/api2/anchor', 'http is a web address');
        assert.match(w.said.join('\n'), / blocker=watched /);
    });

    // Theirs patches an iframe's own src, and that setter does not look at
    // data-ta-type: the url has to go in past it.
    it('sets a freed iframe\'s src past the setter theirs puts on it', async ( ) => {
        const w = page(reject, heldFrame('https://www.google.com/recaptcha/api2/anchor', 'anchor') +
            '<script>Object.defineProperty(document.getElementById("anchor"), "src", {' +
            ' get: function() { return ""; }, set: function(v) { window.refused = v; } });</' + 'script>',
        { head: CAB });
        await settle(150);
        assert.equal(w.refused, undefined);
        assert.equal(w.document.getElementById('anchor').getAttribute('src'),
            'https://www.google.com/recaptcha/api2/anchor');
    });

    it('frees a captcha held after load, as theirs holds what a script adds', async ( ) => {
        const w = page(reject, '', { head: CAB });
        await settle(150);
        w.document.body.insertAdjacentHTML('beforeend',
            heldFrame('https://newassets.hcaptcha.com/captcha/v1/x', 'late'));
        await settle(250);
        assert.equal(w.document.getElementById('late').getAttribute('src'),
            'https://newassets.hcaptcha.com/captcha/v1/x');
    });

    // Their document.createElement, as theirs patches what it makes: an own
    // src setter that holds the url, and an own setAttribute that sends src
    // to it - through the property on an iframe, straight to the setter on
    // a script. Theirs does not look at data-ta-type on an iframe's setter,
    // so neither does this.
    const MAKER = '<script>window.trustarc = { ccm: { cab: {} } }; (function() {' +
        ' var made = document.createElement;' +
        ' document.createElement = function(tag) {' +
        '  var e = made.call(document, tag);' +
        '  if (["IFRAME", "SCRIPT", "IMG"].indexOf(e.tagName) === -1) { return e; }' +
        '  var d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "src");' +
        '  var plain = e.setAttribute;' +
        '  var hold = function(u) { plain.call(e, "data-ta-blocked", "1"); plain.call(e, "data-ta-src", u); };' +
        '  Object.defineProperty(e, "src", { configurable: true,' +
        '   get: function() { return d.get.call(this); }, set: hold });' +
        '  e.setAttribute = function(n, v) {' +
        '   if (n !== "src") { plain.call(this, n, v); } else if (e.tagName === "IFRAME") { this.src = v; } else { hold(v); } };' +
        '  return e;' +
        ' };' +
        '})();</' + 'script>';
    const made = el => [ el.getAttribute('src'), el.getAttribute('data-ta-blocked'), el.getAttribute('data-ta-type') ];
    const TS = 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/f/av0/rch/x/0x4/light/new/normal';

    // Turnstile sets its widget's src by setAttribute, then puts it in a
    // closed shadow root, where no search of the document reaches.
    it('lets a captcha a script makes go as theirs makes it, shadow root and all', async ( ) => {
        const w = page(reject, '<div id="host"></div>', { head: MAKER });
        await settle(50);
        const ce = w.document.createElement('iframe');
        ce.setAttribute('src', TS);
        ce.setAttribute('title', 'Widget');
        w.document.getElementById('host').attachShadow({ mode: 'closed' }).appendChild(ce);
        const script = w.document.createElement('script');
        script.src = 'https://www.gstatic.com/recaptcha/releases/x/recaptcha__en.js';
        const other = w.document.createElement('script');
        other.setAttribute('src', 'https://js.hcaptcha.com/1/api.js');
        assert.deepEqual(made(ce), [ TS, null, 'ignore' ]);
        assert.equal(ce.src, TS);
        assert.equal(ce.getAttribute('title'), 'Widget');
        assert.deepEqual(made(script), [ 'https://www.gstatic.com/recaptcha/releases/x/recaptcha__en.js', null, 'ignore' ]);
        assert.deepEqual(made(other), [ 'https://js.hcaptcha.com/1/api.js', null, 'ignore' ]);
        const img = w.document.createElement('img');
        img.src = 'https://forms.example/captcha.php?id=1';
        assert.deepEqual(made(img), [ 'https://forms.example/captcha.php?id=1', null, 'ignore' ]);
        const div = w.document.createElement('div');
        div.setAttribute('src', 'https://forms.example/captcha.php');
        assert.equal(Object.getOwnPropertyDescriptor(div, 'src'), undefined);
        assert.deepEqual(made(div), [ 'https://forms.example/captcha.php', null, null ]);
    });

    it('hands back what theirs made where its src cannot be redefined', async ( ) => {
        const fixed = MAKER.replace('configurable: true', 'configurable: false');
        assert.notEqual(fixed, MAKER);
        const w = page(reject, '', { head: fixed });
        await settle(50);
        const script = w.document.createElement('script');
        script.src = 'https://other.example/x.js';
        assert.deepEqual(made(script), [ null, '1', null ]);
    });

    it('leaves theirs to hold whatever else a script makes', async ( ) => {
        const w = page(reject, '', { head: MAKER });
        await settle(50);
        const maps = w.document.createElement('iframe');
        maps.src = 'https://www.google.com/maps/embed?pb=y';
        const also = w.document.createElement('iframe');
        also.setAttribute('src', 'https://www.google.com/maps/embed?pb=z');
        const tag = w.document.createElement('script');
        tag.src = 'https://a.clarity.ms/s/0.7/clarity.js';
        const pixel = w.document.createElement('img');
        pixel.src = 'https://c.clarity.ms/c.gif';
        assert.deepEqual(made(pixel), [ null, '1', null ]);
        const tag2 = w.document.createElement('script');
        tag2.setAttribute('src', 'https://a.clarity.ms/tag.js');
        assert.deepEqual([ made(maps), made(also), made(tag), made(tag2) ], [
            [ null, '1', null ], [ null, '1', null ], [ null, '1', null ], [ null, '1', null ],
        ]);
    });

    it('wraps theirs from the start, for what the page makes while it loads', async ( ) => {
        const w = page(reject, '<script>window.early = document.createElement("iframe");' +
            ' window.early.setAttribute("src", "' + TS + '");</' + 'script>', { head: MAKER });
        await settle(50);
        assert.deepEqual(made(w.early), [ TS, null, 'ignore' ]);
    });

    it('wraps theirs where it comes after the notice', async ( ) => {
        const w = page(reject, MAKER);
        await settle(50);
        const ce = w.document.createElement('iframe');
        ce.setAttribute('src', TS);
        assert.deepEqual(made(ce), [ TS, null, 'ignore' ]);
    });

    it('does nothing, and watches nothing, where no auto-blocker is on the page', async ( ) => {
        const w = page(reject, BODY);
        await settle(150);
        assert.equal(w.document.getElementById('anchor').hasAttribute('src'), false);
        assert.equal(scripts(w).filter(s => s[1] === 'ta-blocked').length, 6);
        assert.match(w.said.join('\n'), / blocker=none /);
    });

    it('watches one put on the page after the notice', async ( ) => {
        const w = page(reject, CAB + heldFrame('https://www.google.com/recaptcha/api2/anchor', 'anchor'));
        await settle(150);
        assert.equal(w.document.getElementById('anchor').getAttribute('src'),
            'https://www.google.com/recaptcha/api2/anchor');
    });
});

/******************************************************************************/

describe('their __uspapi', ( ) => {
    it('answers opted out, version 1, as their uspapi.js answers', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE()).window;
        const got = [];
        w.__uspapi('getUSPData', 1, (data, ok) => { got.push([ plain(data), ok ]); });
        w.__uspapi('getUSPData', null, (data, ok) => { got.push([ plain(data), ok ]); });
        w.__uspapi('getUSPData', 2, (data, ok) => { got.push([ data, ok ]); });
        assert.deepEqual(got, [
            [ { version: 1, uspString: '1YYN' }, true ],
            [ { version: 1, uspString: '1YYN' }, true ],
            [ null, false ],
        ]);
        assert.equal(w.__uspapi('__uspapi'), true);
    });

    it('hands performDeletion to what registerDeletion registered', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE()).window;
        const got = [];
        w.__uspapi('registerDeletion', 1, p => { got.push(p); });
        w.__uspapi('registerDeletion', 2, p => { got.push('v2 ' + p); });
        w.__uspapi('performDeletion', 1, undefined, { platform: 'google' });
        w.__uspapi('performDeletion', 1);
        w.__uspapi('performDeletion', 1, undefined, { platform: 'bogus' });
        w.__uspapi('performDeletion', 2, undefined, { platform: 'google' });
        assert.deepEqual(plain(got), [ { platform: 'google' }, null, null ]);
    });

    it('answers a framed caller through its locator frame', async ( ) => {
        const w = page(reject, '<iframe srcdoc="<p>f</p>"></iframe>');
        await settle(50);
        assert.equal(w.document.querySelectorAll('iframe[name="__uspapiLocator"]').length, 1);
        const frame = Array.from(w.frames).find(f => f.name !== '__uspapiLocator');
        const got = [];
        frame.addEventListener('message', e => { got.push(plain(e.data)); });
        const ask = call => w.dispatchEvent(new w.MessageEvent('message', {
            data: { __uspapiCall: call }, origin: 'https://www.mindbodyonline-business.com', source: frame,
        }));
        ask({ command: 'getUSPData', version: 1, callId: 'a' });
        ask({ command: 'registerDeletion', version: 1, callId: 'b' });
        ask({ command: 'performDeletion', version: 1, callId: 'c' });
        await settle(50);
        assert.deepEqual(got, [
            { __uspapiReturn: { returnValue: { version: 1, uspString: '1YYN' }, success: true, callId: 'a' } },
            { __uspapiReturn: { callId: 'b' } },
        ]);
    });

    it('adds no second locator frame where the page has one', async ( ) => {
        const w = page(reject, '<iframe name="__uspapiLocator"></iframe>');
        await settle(50);
        assert.equal(w.document.querySelectorAll('iframe[name="__uspapiLocator"]').length, 1);
    });

    // A page that pasted the IAB stub keeps its relay, which hands a framed
    // call to window.__uspapi - this one's, by then - and answers it.
    it('answers a framed call once where the page\'s own relay answers it first', async ( ) => {
        const relay = '<script>window.addEventListener("message", function(e) {' +
            ' var c = e.data && e.data.__uspapiCall; if (!c) { return; }' +
            ' window.__uspapi(c.command, c.version, function(r, ok) {' +
            '  e.source.postMessage({ __uspapiReturn: { returnValue: r, success: ok, callId: c.callId } }, "*"); });' +
            '});</' + 'script>';
        const w = page(reject, '<iframe srcdoc="<p>f</p>"></iframe>', { head: relay });
        await settle(50);
        const frame = Array.from(w.frames).find(f => f.name !== '__uspapiLocator');
        const got = [];
        frame.addEventListener('message', e => { got.push(e.data.__uspapiReturn.callId); });
        w.dispatchEvent(new w.MessageEvent('message', {
            data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'a' } },
            origin: 'https://www.mindbodyonline-business.com', source: frame,
        }));
        await settle(50);
        assert.deepEqual(got, [ 'a' ]);
    });

    it('keeps one already there that says it is a real one, and replaces a stub', async ( ) => {
        let w = page(reject, '', { head: '<script>window.__uspapi = function(c, v, cb) {' +
            ' if (c === "__uspapi") { return true; } cb({ version: 1, uspString: "1---" }, true); };</' + 'script>' });
        await settle();
        let got = null;
        w.__uspapi('getUSPData', 1, d => { got = d.uspString; });
        assert.equal(got, '1---');
        assert.match(w.said[0], / usp=theirs /);
        w = page(reject, '', { head: '<script>window.__uspapi = function() { (window.q = window.q || []).push(arguments); };</' + 'script>' });
        await settle();
        w.__uspapi('getUSPData', 1, d => { got = d.uspString; });
        assert.equal(got, '1YYN');
        assert.match(w.said[0], / usp=1YYN /);
    });
});
