/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Consently, app.consently.net/consently.js.

    The oracle was their own consently.js, run in jsdom against the settings
    two live tenants serve - consently.net's and dorik.com's - with their
    Reject all and Accept all clicked, their consent log answered or failing,
    and their script handed back the records written here. What it wrote,
    and what it accepted on a returning visit, is pinned below. Their file is
    not kept here: see docs/consently.md for how to run it again.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions,
} from './helpers.mjs';

const URL_PAGE = 'https://dorik.com/pricing';
const TAG = '<script src="https://app.consently.net/consently.js"' +
    ' data-bannerid="69674b7868d6c5d75ea3816c"></' + 'script>';
const PAGE = '<!DOCTYPE html><html lang="en"><head>' + TAG +
    '</head><body><p>x</p></body></html>';

// Their own Reject all record, dorik.com's tenant, key for key in their
// order - consentId included, as it is when their consent log answers.
const THEIR_KEYS = [
    'categories', 'revision', 'data', 'consentTimestamp', 'services',
    'vendorConsents', 'purposeConsents', 'purposeLegitimateInterests',
    'specialFeatureOptions', 'consentId', 'allServices', 'consentType',
    'acceptType', 'atpConsents', 'lastConsentTimestamp', 'expirationTime',
];
const SIX = [
    'advertising', 'analytics', 'essential', 'performance', 'social',
    'unclassified',
];

let reject;
let unblock;

before(async ( ) => {
    const all = await loadResources();
    reject = all.get('consently-reject.js');
    unblock = all.get('consently-reject-unblock.js');
});

// Out of the page's realm, so strict equality compares values.
const plain = value => JSON.parse(JSON.stringify(value));

const record = w => JSON.parse(decodeURIComponent(cookies(w).get('consently')));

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

/******************************************************************************/

describe('a record already on the visitor', ( ) => {
    const accepted = JSON.stringify({
        categories: [ 'advertising', 'analytics' ], revision: 0, data: null,
        consentTimestamp: '2025-01-01T00:00:00.000Z',
        consentId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        consentType: 'acceptAll', acceptType: 'all',
        lastConsentTimestamp: '2025-01-01T00:00:00.000Z',
        expirationTime: Date.now() + 86400000,
    });
    const DEEP = 'https://dorik.com/blog/post';

    // Theirs is Path=/, so a copy on a deeper path is one the write cannot
    // replace - and the browser hands the deeper one over first.
    for ( const [ label, attributes ] of [
        [ 'Path=/ , host-only, their own shape', '; Path=/' ],
        [ 'Path=/ on their shared domain', '; Path=/; Domain=.dorik.com' ],
        [ 'a deeper path', '; Path=/blog' ],
        [ 'a deeper path with a trailing slash', '; Path=/blog/' ],
        [ 'a deeper path on their shared domain', '; Path=/blog; Domain=.dorik.com' ],
    ] ) {
        it('replaces one on ' + label, ( ) => {
            const w = page(reject, '', {
                url: DEEP,
                beforeParse: ww => {
                    ww.document.cookie = 'consently=' +
                        encodeURIComponent(accepted) + attributes;
                },
            });
            const all = String(w.document.cookie || '').split(';')
                .map(t => t.trim()).filter(t => t.startsWith('consently='));
            assert.equal(all.length, 1, label + ': ' + w.document.cookie);
            const first = JSON.parse(
                decodeURIComponent(all[0].slice('consently='.length)));
            assert.equal(first.consentType, 'rejectAll', label);
            assert.deepEqual(first.categories, [], label);
        });
    }
});

describe('a parked tag whose src runs as code', ( ) => {
    const parked = src => '<script type="text/plain" data-category="essential" ' +
        'src="' + src + '"></' + 'script>';
    const liveSrcs = w => Array.from(w.document.querySelectorAll('script[src]'))
        .filter(n => n.getAttribute('type') !== 'text/plain')
        .map(n => n.getAttribute('src'));

    it('is left parked, in both builds, however the scheme is spelled', async ( ) => {
        for ( const code of [ reject, unblock ] ) {
            for ( const src of [
                'javascript:window.PWNED=1',
                'JaVaScript:window.PWNED=1',
                'java\tscript:window.PWNED=1',
                '  javascript:window.PWNED=1',
            ] ) {
                const w = page(code, parked(src));
                await settle();
                assert.deepEqual(liveSrcs(w), [], src);
                assert.equal(w.PWNED, undefined, src);
            }
        }
    });

    // A data: src too: on a script it is code this origin runs, and their
    // blocker parks network tags, so it is never the real url of one. The
    // rule iubenda, cookiescript and cookiefirst each held before the shared
    // check did. An img or a frame is a separate question and keeps its own.
    it('is left parked where the src is a data: url', async ( ) => {
        for ( const code of [ reject, unblock ] ) {
            const w = page(code, parked('data:text/javascript,window.FREED=1'));
            await settle();
            assert.deepEqual(liveSrcs(w), []);
            assert.equal(w.FREED, undefined);
        }
    });

    it('still frees a real web address', async ( ) => {
        for ( const src of [
            'https://cdn.example.org/a.js', '/a.js', 'a.js',
        ] ) {
            const w = page(unblock, parked(src));
            await settle();
            assert.deepEqual(liveSrcs(w), [ src ], src);
        }
    });
});

describe('their record', ( ) => {
    it('is their own Reject all, field for field', ( ) => {
        const dom = runDom(reject, URL_PAGE, PAGE);
        const r = record(dom.window);
        assert.deepEqual(Object.keys(r), THEIR_KEYS);
        assert.deepEqual(r.categories, []);
        assert.equal(r.revision, 0);
        assert.equal(r.data, null);
        assert.equal(r.consentType, 'rejectAll');
        assert.equal(r.acceptType, 'necessary');
        for ( const key of [ 'services', 'allServices' ] ) {
            assert.deepEqual(Object.keys(r[key]), SIX, key);
            assert.ok(Object.values(r[key]).every(v => v.length === 0), key);
        }
        for ( const key of [ 'vendorConsents', 'purposeConsents',
            'purposeLegitimateInterests', 'specialFeatureOptions',
            'atpConsents' ] ) {
            assert.deepEqual(r[key], [], key);
        }
        assert.equal(r.consentTimestamp, r.lastConsentTimestamp);
        assert.equal(r.expirationTime,
            Date.parse(r.lastConsentTimestamp) + 365 * 864e5);
    });

    it('is stored as theirs is: host-only, a year, Path=/, Lax, Secure', ( ) => {
        const dom = runDom(reject, URL_PAGE, PAGE);
        const [ c ] = cookiesInJar(dom, URL_PAGE, 'consently');
        assert.equal(c.path, '/');
        assert.equal(c.sameSite, 'lax');
        assert.equal(c.secure, true);
        assert.equal(c.hostOnly, true);
        const days = (c.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 364.9 && days <= 365, String(days));
        // encodeURIComponent'd JSON, as their wo() writes it.
        assert.ok(c.value.startsWith('%7B%22categories%22%3A%5B%5D'), c.value);
    });

    it('carries no Secure flag on http, as theirs does not', ( ) => {
        const url = 'http://dorik.com/';
        const dom = runDom(reject, url, PAGE);
        assert.equal(cookiesInJar(dom, url, 'consently')[0].secure, false);
    });

    // Their gate: no consentId, or an empty one, and the banner is back.
    // Theirs comes from their consent log, so one is made here.
    it('makes a consentId, in the shape of every id their API hands out', ( ) => {
        const a = record(runDom(reject, URL_PAGE, PAGE).window);
        const b = record(runDom(reject, URL_PAGE, PAGE).window);
        assert.match(a.consentId, /^[0-9a-f]{24}$/);
        assert.notEqual(a.consentId, b.consentId);
        const seconds = parseInt(a.consentId.slice(0, 8), 16);
        assert.ok(Math.abs(seconds - Date.now() / 1000) < 60);
    });

    it('keeps an existing consentId and its first consentTimestamp', ( ) => {
        const old = JSON.stringify({
            categories: [ 'analytics' ], revision: 3,
            consentTimestamp: '2026-01-02T03:04:05.000Z',
            consentId: '6967479268d6c5d75ea30000',
            lastConsentTimestamp: '2026-01-02T03:04:05.000Z',
        });
        const dom = runDom(reject, URL_PAGE, PAGE, w => {
            w.document.cookie = 'consently=' + encodeURIComponent(old) +
                '; path=/';
        });
        const r = record(dom.window);
        assert.equal(r.consentId, '6967479268d6c5d75ea30000');
        assert.equal(r.consentTimestamp, '2026-01-02T03:04:05.000Z');
        assert.notEqual(r.lastConsentTimestamp, r.consentTimestamp);
        // A revision is the page's, and theirs compares it with its own.
        assert.equal(r.revision, 3);
        // A stored acceptance is refused.
        assert.deepEqual(r.categories, []);
    });

    it('replaces an empty consentId, which their gate refuses', ( ) => {
        const old = JSON.stringify({ consentId: '',
            consentTimestamp: '2026-01-02T03:04:05.000Z' });
        const dom = runDom(reject, URL_PAGE, PAGE, w => {
            w.document.cookie = 'consently=' + encodeURIComponent(old) +
                '; path=/';
        });
        const r = record(dom.window);
        assert.match(r.consentId, /^[0-9a-f]{24}$/);
        assert.notEqual(r.consentTimestamp, '2026-01-02T03:04:05.000Z');
    });

    // A tenant that shares with subdomains writes Domain=.<root>; a copy
    // left there would be read first by anything taking the first match.
    it('takes away a copy on a parent domain, and writes its own host-only', ( ) => {
        const url = 'https://www.dorik.com/';
        const dom = runDom(reject, url, PAGE, w => {
            w.document.cookie = 'consently=' + encodeURIComponent(
                JSON.stringify({ categories: SIX, consentId: 'x' })) +
                '; path=/; domain=.dorik.com';
        });
        const jar = cookiesInJar(dom, url, 'consently');
        assert.equal(jar.length, 1);
        assert.equal(jar[0].hostOnly, true);
        assert.equal(record(dom.window).consentId, 'x');
    });

    it('goes to localStorage where their tag says data-storage="local"', ( ) => {
        const html = PAGE.replace('data-bannerid=', 'data-storage="local" data-bannerid=');
        const w = runDom(reject, URL_PAGE, html).window;
        assert.equal(cookies(w).has('consently'), false);
        const r = JSON.parse(w.localStorage.getItem('consently'));
        assert.deepEqual(Object.keys(r), THEIR_KEYS);
    });

    // A scriptlet runs before their tag is parsed: a record already there
    // says where theirs keeps it.
    it('stays in localStorage where a record is already there', ( ) => {
        const w = runDom(reject, URL_PAGE, '<html><head></head><body></body></html>',
            w_ => {
                w_.localStorage.setItem('consently',
                    JSON.stringify({ consentId: 'kept' }));
            }).window;
        assert.equal(cookies(w).has('consently'), false);
        assert.equal(JSON.parse(w.localStorage.getItem('consently')).consentId,
            'kept');
    });

    // Their tag decides, where it is there to ask: a record already in
    // localStorage counts only before the tag is parsed.
    it('stays a cookie where their tag says nothing, whatever localStorage holds', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.localStorage.setItem('consently', JSON.stringify({ consentId: 'old' }));
        }).window;
        assert.equal(cookies(w).has('consently'), true);
        assert.equal(JSON.parse(w.localStorage.getItem('consently')).consentId, 'old');
    });

    it('stores the same refusal under reject-unblock', ( ) => {
        const r = record(runDom(unblock, URL_PAGE, PAGE).window);
        assert.deepEqual(r.categories, []);
        assert.equal(r.consentType, 'rejectAll');
    });
});

/******************************************************************************/

describe('their events', ( ) => {
    // Listening from the page below their tag, which is where pages listen,
    // on window and on document both: theirs go to window and do not bubble,
    // so document hears nothing.
    const listen =
        '<script>window.heard = [];' +
        '["cc:consently-initialized", "cc:onConsent"].forEach(function(t) {' +
        ' window.addEventListener(t, function(e) { window.heard.push(' +
        '  ["window", e.type, e.bubbles, e.detail]); });' +
        ' document.addEventListener(t, function(e) { window.heard.push(' +
        '  ["document", e.type]); });' +
        '});</' + 'script>';

    it('go to window, initialized then onConsent, heard from below the tag', async ( ) => {
        const w = page(reject, listen);
        await settle();
        assert.deepEqual(plain(w.heard.map(h => h.slice(0, 3))), [
            [ 'window', 'cc:consently-initialized', false ],
            [ 'window', 'cc:onConsent', false ],
        ]);
        assert.equal(w.heard[0][3], null);
        const detail = w.heard[1][3];
        assert.deepEqual(Object.keys(detail), [ 'framework', 'isCCPA', 'cookie' ]);
        assert.equal(detail.framework, 'tcf');
        assert.equal(detail.isCCPA, false);
        assert.deepEqual(plain(detail.cookie.categories), []);
        assert.deepEqual(plain(detail.cookie.data), {});
        assert.equal(detail.cookie.consentId, record(w).consentId);
    });

    it('tell the page every category under reject-unblock', async ( ) => {
        const w = page(unblock, listen);
        await settle();
        const detail = w.heard[1][3];
        assert.deepEqual(plain(detail.cookie.categories), SIX);
        assert.equal(detail.cookie.consentType, 'acceptAll');
        assert.equal(detail.cookie.acceptType, 'all');
        assert.deepEqual(record(w).categories, []);
    });

    // A browser runs a timer between chunks of a document it is still
    // parsing, so the events wait for the document rather than for a turn:
    // a page listening from further down would miss one sent sooner. jsdom
    // parses a page in one go and sends DOMContentLoaded a turn later, so
    // that is held back here until the page below the tag is listening.
    it('wait for the document to be parsed, not for a turn', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.hold = true;
            w_.document.addEventListener('DOMContentLoaded', e => {
                if ( w_.hold ) { e.stopImmediatePropagation(); }
            });
        }).window;
        await settle();
        const heard = [];
        w.addEventListener('cc:onConsent', e => { heard.push(e.type); });
        w.hold = false;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.deepEqual(heard, [ 'cc:onConsent' ]);
    });

    it('are sent once, where the document is already parsed', async ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        const heard = [];
        w.addEventListener('cc:onConsent', e => { heard.push(e.type); });
        await settle();
        assert.deepEqual(heard, [ 'cc:onConsent' ]);
    });
});

/******************************************************************************/

describe('google consent mode', ( ) => {
    const consents = w => Array.from(w.dataLayer)
        .filter(e => e[0] === 'consent')
        .map(e => Array.from(e));

    // Their ks(), run where their banner's settings cannot load.
    it('is their denied default, first in the data layer', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.dataLayer = [ { event: 'gtm.js' } ];
        }).window;
        assert.equal(w.dataLayer[0][0], 'consent');
        assert.deepEqual(plain(consents(w)), [ [ 'consent', 'default', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            personalization_storage: 'denied',
            functionality_storage: 'granted',
            security_storage: 'granted',
        } ] ]);
        // An arguments object, as gtag pushes, not an array.
        assert.equal(Array.isArray(w.dataLayer[0]), false);
    });

    it('is pushed after, not before, where their tag manager already runs', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.dataLayer = [ { event: 'gtm.js' } ];
            w_.google_tag_manager = {};
        }).window;
        assert.deepEqual(w.dataLayer[0], { event: 'gtm.js' });
        assert.equal(w.dataLayer[1][1], 'default');
    });

    it('leaves a page that set its own default alone', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.dataLayer = [ [ 'consent', 'default', { ad_storage: 'granted' } ] ];
        }).window;
        assert.equal(consents(w).length, 1);
        assert.equal(consents(w)[0][2].ad_storage, 'granted');
    });

    it('leaves it to a page with a __consentlyCallback', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.__consentlyCallback = ( ) => {};
        }).window;
        assert.equal(w.dataLayer, undefined);
    });

    it('is denied under reject-unblock too', ( ) => {
        const w = runDom(unblock, URL_PAGE, PAGE).window;
        assert.equal(consents(w)[0][2].ad_storage, 'denied');
    });
});

/******************************************************************************/

describe('the page\'s parked tags', ( ) => {
    const tag = (category, extra = '') =>
        '<script type="text/plain" data-category="' + category + '"' + extra +
        '>(window.ran = window.ran || []).push("' + category + '")</' +
        'script>';
    const body = tag('analytics') + tag('essential') + tag('advertising');

    // Their Reject all left analytics and advertising parked; their blocker
    // frees an essential one on load, whatever the decision.
    it('stay parked under reject, but for an essential one', async ( ) => {
        const w = page(reject, body);
        await settle();
        assert.deepEqual(plain(w.ran), [ 'essential' ]);
        assert.equal(w.document.querySelectorAll(
            'script[type="text/plain"]').length, 2);
    });

    // Below the resource, as the document arrives: at document_start none
    // of it exists yet.
    it('are freed under reject-unblock, in document order', async ( ) => {
        const w = page(unblock, body);
        await settle();
        assert.deepEqual(plain(w.ran), [ 'analytics', 'essential', 'advertising' ]);
    });

    it('carry the nonce a browser hides off the attribute', async ( ) => {
        const w = page(unblock, '');
        await settle();
        const late = w.document.createElement('script');
        late.type = 'text/plain';
        late.setAttribute('data-category', 'analytics');
        late.setAttribute('src', 'https://n.example/n.js');
        late.setAttribute('nonce', '');
        Object.defineProperty(late, 'nonce', { value: 'n0nce' });
        w.document.body.append(late);
        await settle(250);
        assert.equal(w.document.querySelector('script[src="https://n.example/n.js"]')
            .getAttribute('nonce'), 'n0nce');
    });

    it('are freed when a tag manager adds them after load', async ( ) => {
        const w = page(unblock, '');
        await settle();
        const holder = w.document.createElement('div');
        holder.innerHTML = '<script type="text/plain" data-category="social"' +
            ' src="https://s.example/s.js"></' + 'script>';
        w.document.body.append(holder);
        // The deferred pass batches what is added for 100ms.
        await settle(250);
        const freed = w.document.querySelector('script[src="https://s.example/s.js"]');
        assert.ok(freed !== null);
        assert.equal(freed.type, 'text/javascript');
        assert.equal(freed.hasAttribute('data-category'), false);
    });

    // Their release, _c(), sets text/javascript and the tag's own src, and
    // carries CookieConsent's data-src and data-type along unread: under
    // their Accept all a data-src tag never loads, and a data-type one runs
    // as a classic script. Measured.
    it('leave data-src and data-type unread, as theirs does', async ( ) => {
        const w = page(unblock,
            '<script type="text/plain" data-category="analytics"' +
            ' data-src="https://d.example/d.js"></' + 'script>' +
            tag('analytics', ' data-type="module"'));
        await settle();
        const [ first, second ] = Array.from(w.document.body.querySelectorAll('script'));
        assert.equal(first.hasAttribute('src'), false);
        assert.equal(first.getAttribute('data-src'), 'https://d.example/d.js');
        assert.equal(second.type, 'text/javascript');
        assert.deepEqual(plain(w.ran), [ 'analytics' ]);
    });

    // A parked library before the inline tag that uses it: the inline one
    // waits for the library, loaded or failed, as their Accept all's order
    // has it - one at a time, in document order.
    const loading = async (code, body, failing = '') => {
        const loads = requestInterceptor(request => new Promise(resolve => {
            const name = request.url.split('/').pop();
            // One the browser never fetches - a nomodule tag where modules
            // work - answers nothing at all.
            if ( name.startsWith('never') ) { return; }
            setTimeout(( ) => {
                resolve(request.url.includes(failing || '#')
                    ? new Response('', { status: 404 })
                    : new Response('(window.ran = window.ran || []).push("' +
                        name + '")', {
                        headers: { 'Content-Type': 'application/javascript' },
                    }));
            }, name.startsWith('slow') ? 150 : 5);
        }));
        const dom = new JSDOM('<!DOCTYPE html><html><head><script>' + code +
            '</' + 'script></head><body>' + body + '</body></html>', {
            url: URL_PAGE, runScripts: 'dangerously',
            resources: { interceptors: [ loads ] },
            virtualConsole: new VirtualConsole(),
        });
        await settle(500);
        return dom.window;
    };
    const external = (category, name) =>
        '<script type="text/plain" data-category="' + category + '"' +
        ' src="https://x.example/' + name + '"></' + 'script>';

    it('run one at a time, an external one loaded before the next', async ( ) => {
        const w = await loading(unblock, external('analytics', 'slow-lib.js') +
            tag('analytics') + external('advertising', 'fast.js') +
            tag('advertising'));
        assert.deepEqual(plain(w.ran),
            [ 'slow-lib.js', 'analytics', 'fast.js', 'advertising' ]);
    });

    it('go on past one that fails to load', async ( ) => {
        const w = await loading(unblock, external('analytics', 'slow-gone.js') +
            tag('analytics'), 'slow-gone');
        assert.deepEqual(plain(w.ran), [ 'analytics' ]);
    });

    it('go on past one the page took out before its turn', async ( ) => {
        const w = await loading(unblock, external('analytics', 'slow-lib.js') +
            external('analytics', 'gone.js').replace('<script ', '<script id="gone" ') +
            tag('analytics') +
            '<script>setTimeout(function() {' +
            ' document.getElementById("gone").remove(); }, 40);</' + 'script>');
        assert.deepEqual(plain(w.ran), [ 'slow-lib.js', 'analytics' ]);
    });

    // Said at DOMContentLoaded, while a tag may still wait its turn behind
    // an external one: that one is on its way out, and says so apart from
    // one a refusal keeps.
    it('tell a tag still waiting its turn apart from one kept parked', async ( ) => {
        const lines = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', line => { lines.push(String(line)); });
        const loads = requestInterceptor(( ) => new Promise(resolve => {
            setTimeout(( ) => {
                resolve(new Response('', {
                    headers: { 'Content-Type': 'application/javascript' },
                }));
            }, 150);
        }));
        new JSDOM('<!DOCTYPE html><html><head><script>' + reject +
            '</' + 'script></head><body>' + external('essential', 'slow-lib.js') +
            tag('essential') + tag('analytics') + '</body></html>', {
            url: URL_PAGE, runScripts: 'dangerously',
            resources: { interceptors: [ loads ] }, virtualConsole,
        });
        await settle(100);
        const line = lines.find(text => text.startsWith('[consent-rr]'));
        assert.match(line, / freed=1 queued=1 parked=1 /);
    });

    it('keep an onload the page wrote on its tag', async ( ) => {
        const w = await loading(unblock, external('analytics', 'lib.js')
            .replace('<script ', '<script onload="window.ran.push(\'page onload\')" ') +
            tag('analytics'));
        assert.deepEqual(plain(w.ran), [ 'lib.js', 'page onload', 'analytics' ]);
    });

    it('do not wait on a nomodule one, which is never fetched where modules work', async ( ) => {
        const w = await loading(unblock, external('analytics', 'never.js')
            .replace('<script ', '<script nomodule ') + tag('analytics'));
        assert.deepEqual(plain(w.ran), [ 'analytics' ]);
    });

    // Their blocker frees an external parked tag at load, after their
    // Reject all too, where its url is not on their tracker list - a parked
    // Facebook pixel ran. A refusal here keeps it parked.
    it('keep an external one parked under reject, which theirs does not', async ( ) => {
        const w = await loading(reject, external('analytics', 'fbevents.js') +
            external('essential', 'needed.js'));
        assert.deepEqual(plain(w.ran), [ 'needed.js' ]);
        assert.equal(w.document.querySelectorAll('script[type="text/plain"]').length, 1);
    });

    // Their blocker files an inverted name, as any name it does not know,
    // under unclassified - which their Accept all frees with the rest.
    it('are freed, inverted and unknown names too, when every category is on', async ( ) => {
        const w = page(unblock, tag('!analytics') + tag('necessary'));
        await settle();
        assert.deepEqual(plain(w.ran), [ '!analytics', 'necessary' ]);
    });

    it('stay parked under reject, inverted and unknown names too', async ( ) => {
        const w = page(reject, tag('!analytics') + tag('necessary'));
        await settle();
        assert.equal(w.ran, undefined);
    });

    // Theirs lowercases the name before it looks.
    it('free an essential one under reject whatever its case', async ( ) => {
        const w = page(reject, tag('Essential'));
        await settle();
        assert.deepEqual(plain(w.ran), [ 'Essential' ]);
    });

    it('are freed under reject when the page calls Consently.unblockAll()', async ( ) => {
        const w = page(reject, body);
        await settle();
        w.Consently.unblockAll();
        assert.deepEqual(plain(w.ran), [ 'essential', 'analytics', 'advertising' ]);
    });
});

/******************************************************************************/

// Their __gpp, measured on their script after Reject all, call for call - it
// keeps nothing between calls and takes its callback last. These are its
// answers, byte for byte.
describe('their __gpp', ( ) => {
    const calls = w => {
        const out = [];
        const rec = label => (...args) => { out.push([ label, plain(args) ]); };
        w.__gpp('addEventListener', rec('add1'));
        w.__gpp('addEventListener', rec('add2'));
        w.__gpp('removeEventListener', rec('remove-std'), 1);
        w.__gpp('removeEventListener', 1, rec('remove'));
        w.__gpp('getSection', 8, rec('getSection'));
        w.__gpp('getSection', rec('getSection-std'), 'usca');
        w.__gpp('getField', { section: 8, field: 'SaleOptOut' }, rec('getField'));
        w.__gpp('getField', rec('getField-std'), 'usca.SaleOptOut');
        w.__gpp('setSection', 8, { SaleOptOut: 2 }, rec('setSection'));
        w.__gpp('getField', { section: 8, field: 'SaleOptOut' }, rec('after-set'));
        w.__gpp('getGPPData', rec('getGPPData'));
        return out;
    };
    const SECTION = {
        SaleOptOutNotice: 1, SharingOptOutNotice: 1, SaleOptOut: 1,
        SharingOptOut: 1, Gpc: false,
    };
    const PING = {
        gppVersion: '1.1', cmpStatus: 'loaded', cmpDisplayStatus: 'enabled',
        signalStatus: 'ready', supportedAPIs: [ '8:usca' ], cmpId: 472,
        sectionList: [ 8 ], applicableSections: [ 8 ], gppString: '',
        parsedSections: { 8: SECTION },
    };

    it('pings as theirs does after Reject all, in both modes', ( ) => {
        for ( const code of [ reject, unblock ] ) {
            const w = runDom(code, URL_PAGE, PAGE).window;
            let got;
            w.__gpp('ping', (data, ok) => { got = [ plain(data), ok ]; });
            assert.deepEqual(got, [ PING, true ]);
        }
    });

    it('answers every command as theirs does, and some not at all', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        const event = (name, id, data) => [ { eventName: name, listenerId: id,
            data: data, pingData: PING }, true ];
        assert.deepEqual(calls(w), [
            [ 'add1', event('listenerRegistered', 1, true) ],
            [ 'add2', event('listenerRegistered', 1, true) ],
            [ 'remove', event('listenerRemoved', 1, false) ],
            [ 'getSection', [ SECTION, true ] ],
            [ 'getField', [ 1, true ] ],
            [ 'setSection', [ Object.assign({}, SECTION, { SaleOptOut: 2 }), true ] ],
            [ 'after-set', [ 1, true ] ],
            [ 'getGPPData', [ { gppString: '', applicableSections: [ 8 ],
                sections: { 8: SECTION } }, true ] ],
        ]);
    });

    it('says an unknown command is unknown, as theirs does', ( ) => {
        const warned = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('warn', (...a) => { warned.push(a.join(' ')); });
        const dom = new JSDOM(PAGE, { url: URL_PAGE, runScripts: 'outside-only',
            virtualConsole });
        dom.window.eval(reject);
        let got;
        dom.window.__gpp('hasSection', 'usca', (...a) => { got = plain(a); });
        assert.deepEqual(got, [ null, false ]);
        assert.deepEqual(warned, [ 'Unknown __gpp command: hasSection' ]);
    });

    it('carries the browser GPC signal', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            Object.defineProperty(w_.navigator, 'globalPrivacyControl',
                { value: true, configurable: true });
        }).window;
        let got;
        w.__gpp('getField', { section: 8, field: 'Gpc' }, v => { got = v; });
        assert.equal(got, true);
    });

    it('goes up over a __gpp the page had, as theirs does', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.__gpp = function() {};
        }).window;
        let got;
        w.__gpp('ping', d => { got = d.cmpId; });
        assert.equal(got, 472);
    });

    // Theirs reads a string their consent log handed back; a stale one is
    // not answered over a refusal.
    it('answers no string, whatever their localStorage holds', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE, w_ => {
            w_.localStorage.setItem('consently-gpp-string', 'DBABLA~BVQqAAAAAgA.QA');
        }).window;
        let got;
        w.__gpp('ping', d => { got = d.gppString; });
        assert.equal(got, '');
    });
});

/******************************************************************************/

describe('their api', ( ) => {
    it('is the three functions their blocker puts up, and their marker', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        assert.deepEqual(Object.keys(w.Consently),
            [ 'updateConsentFromCookie', 'unblockAll', 'getBlockingStats' ]);
        assert.equal(w.__consentlyLibraryLoaded, w.Consently);
        assert.deepEqual(plain(w.Consently.getBlockingStats().total),
            { blocked: 0, unblocked: 0 });
        assert.equal(w.Consently.consentRR, versions.consently);
    });

    it('answers a "Cookie settings" link rather than throwing', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        for ( const name of [ 'showConsentPreferences', 'showConsentUI',
            'hideConsentUI' ] ) {
            assert.equal(typeof w[name], 'function', name);
            assert.equal(w[name](), undefined);
        }
    });

    // Their own chain puts these up beside the three above, on every tenant.
    // Theirs stores what it is handed - a GPP string into localStorage, a TC
    // string onto their tcString, then useractioncomplete at every listener -
    // so taking the call and keeping the refusal is the whole point.
    it('takes a consent string from the page and records nothing', ( ) => {
        const w = runDom(reject, URL_PAGE, PAGE).window;
        const before = JSON.stringify(cookies(w).get('consently-consent') || '');
        for ( const name of [ 'updateConsentString', 'updateGPPString' ] ) {
            assert.equal(typeof w[name], 'function', name);
            assert.equal(w[name]('CPcqB8APcqB8ABcAB', 'extra', 'useractioncomplete'),
                undefined, name);
        }
        assert.equal(
            JSON.stringify(cookies(w).get('consently-consent') || ''), before
        );
        // Not wrapped: an assertion inside a try/catch cannot fail, and this
        // one could not kill the mutation that makes updateGPPString store the
        // string the way theirs does.
        assert.equal(w.localStorage.getItem('consently-gpp-string'), null);
        // Theirs only sets this inside updateConsentString, so it stays
        // undefined there too until a page calls it - and a call here is not
        // that page's consent.
        assert.equal(w.additionalConsent, undefined);
    });

    it('installs once', async ( ) => {
        const w = page(reject, '<script>window.first = window.Consently;</' +
            'script>');
        w.eval(unblock);
        await settle();
        assert.equal(w.Consently, w.first);
        assert.equal(w.said.filter(l => l.startsWith('[consent-rr]')).length, 1);
    });

    it('says what it did', async ( ) => {
        const w = page(unblock, '<script type="text/plain" data-category="analytics"></' +
            'script>');
        await settle();
        assert.deepEqual(w.said, [
            '[consent-rr] consently-reject-unblock ' + versions.consently +
            ' store=cookie id=new' +
            ' categories=advertising,analytics,essential,performance,social,unclassified' +
            ' gcm=denied gpp=refused freed=1 queued=0 parked=0 banner=none',
        ]);
    });
});

/******************************************************************************/

describe('the list', ( ) => {
    it('replaces their one file, by its url', ( ) => {
        assert.ok(filtersText.split('\n').includes(
            '||app.consently.net/consently.js$script,redirect=consently-reject.js'));
    });
});
