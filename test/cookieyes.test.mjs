/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    CookieYes. Measured by booting their own client_data/<id>/script.js - on
    the domain it is registered to, because it is domain-locked and throws
    anywhere else - and their banner.js.

    The fixture carries what their WordPress plugin parks in the markup, plus
    two nodes it did NOT park, because the unblock variant has to tell them
    apart.

*/

import { strict as assert } from 'node:assert';
import { TCString } from '@iabtcf/core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { before, describe, it } from 'node:test';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.fontsquirrel.com/article';
const ID = '4719bab573bc9d124efec572';
const SRC = 'https://cdn-cookieyes.com/client_data/' + ID + '/script.js';

const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script id="cookieyes" src="' + SRC + '"></script>' +
    '</head><body>' +
    // Theirs, parked by their plugin and by their runtime blocker.
    '<script id="theirs" type="text/plain"' +
    ' data-cookieyes="cookieyes-analytics" src="https://a.example/a.js"></script>' +
    '<script id="runtime" type="javascript/blocked"' +
    ' src="https://b.example/b.js"></script>' +
    '<iframe id="embed" data-cookieyes="cookieyes-functional"' +
    ' data-cky-src="https://www.youtube.com/embed/x"></iframe>' +
    // Not theirs.
    '<script id="notheirs" type="text/plain" src="https://c.example/c.js"></script>' +
    '<script id="template" type="text/template">a template</script>' +
    '<p id="content">x</p></body></html>';

// Their own first-visit record, measured.
const FRESH = 'cookieyes-consent=consentid:c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFN' +
    'ZlZVcGV3Y2c,consent:,action:,necessary:,functional:,analytics:,' +
    'performance:,advertisement:,other:';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('cookieyes-reject.js');
    unblock = resources.get('cookieyes-reject-unblock.js');
});

const boot = (which, options = {}) => runDom(
    which, options.url || URL, options.html || PAGE,
    w => {
        w.__events = [];
        w.__beacons = [];
        for ( const name of [
            'cookieyes_consent_update', 'cookieyes_banner_load',
        ] ) {
            w.document.addEventListener(name, event => {
                w.__events.push({ name, detail: event.detail });
            });
        }
        w.navigator.sendBeacon = url => {
            w.__beacons.push(String(url));
            return true;
        };
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

const record = w => cookies(w).get('cookieyes-consent');
const pairs = w => {
    const out = {};
    for ( const pair of String(record(w) || '').split(',') ) {
        const at = pair.indexOf(':');
        if ( at !== -1 ) { out[pair.slice(0, at)] = pair.slice(at + 1); }
    }
    return out;
};
const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};
const tcData = w => {
    let data = null;
    w.__tcfapi('getTCData', 2, value => { data = value; });
    // TCF 2.3, on whatever branch the test is on.
    assertDisclosure(data);
    return data;
};

/******************************************************************************/

describe('cookieyes-reject', ( ) => {
    it('writes their reject-all in their own pair format', ( ) => {
        const got = pairs(boot(reject));
        assert.equal(got.necessary, 'yes');
        assert.equal(got.functional, 'no');
        assert.equal(got.analytics, 'no');
        assert.equal(got.performance, 'no');
        assert.equal(got.advertisement, 'no');
        assert.equal(got.other, 'no');
        assert.equal(got.consent, 'no');
        // action yes: the visitor has answered, so nothing re-prompts.
        assert.equal(got.action, 'yes');
    });

    it('carries their six categories and no others', ( ) => {
        const got = Object.keys(pairs(boot(reject)));
        assert.deepEqual(got, [
            'consentid', 'consent', 'action', 'necessary', 'functional',
            'analytics', 'performance', 'advertisement', 'other',
        ]);
    });

    it('mints no consentid', ( ) => {
        const w = boot(reject);
        assert.equal(pairs(w).consentid, '');
        assert.equal(w.getCkyConsent().consentID, '');
    });

    it('keeps a consentid a visitor already carries', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie = FRESH + '; path=/';
            },
        });
        assert.equal(pairs(w).consentid,
            'c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFNZlZVcGV3Y2c');
        assert.equal(w.getCkyConsent().consentID,
            'c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFNZlZVcGV3Y2c');
    });

    it('keeps a stored consentid only in their form', ( ) => {
        // Decoded on the way in and written back as read: the ; ended the
        // value at consentid:abc, and the refusal with it.
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie = 'cookieyes-consent=consentid:abc%3Bx,' +
                    'consent:yes,action:yes,necessary:yes,functional:yes; path=/';
            },
        });
        assert.equal(pairs(w).consentid, '');
        assert.equal(pairs(w).consent, 'no');
        assert.equal(pairs(w).functional, 'no');
    });

    it('overwrites a stored yes, which is what a refusal is for', ( ) => {
        const w = boot(reject, {
            before: ww => {
                // Host-only, which is what a tenant whose configured domain
                // did not take would have.
                ww.document.cookie = 'cookieyes-consent=consentid:abc,' +
                    'consent:yes,action:yes,necessary:yes,functional:yes,' +
                    'analytics:yes,performance:yes,advertisement:yes,' +
                    'other:yes; path=/';
            },
        });
        assert.equal(pairs(w).consentid, 'abc');
        // EVERY occurrence, not the first: reading one of several duplicates
        // is how this test used to pass while a stale yes sat behind it, and
        // their own reader takes the last where this one takes the first.
        const all = String(w.document.cookie).split(';')
            .map(pair => pair.trim())
            .filter(pair => pair.startsWith('cookieyes-consent='));
        assert.ok(all.length >= 1);
        for ( const pair of all ) {
            assert.ok(pair.includes('consent:no'), pair);
            assert.ok(pair.includes('analytics:no'), pair);
            assert.equal(pair.includes('analytics:yes'), false, pair);
        }
    });

    it('answers getCkyConsent in their own shape', ( ) => {
        const got = boot(reject).getCkyConsent();
        assert.deepEqual(Object.keys(got).sort(), [
            'activeLaw', 'categories', 'consentID', 'isUserActionCompleted',
            'languageCode',
        ]);
        assert.equal(got.isUserActionCompleted, true);
        assert.equal(got.categories.necessary, true);
        assert.equal(got.categories.advertisement, false);
    });

    it('fires both of their events, at the document', async ( ) => {
        const w = boot(reject);
        await settle(50);
        const names = w.__events.map(entry => entry.name);
        assert.deepEqual(names.sort(), [
            'cookieyes_banner_load', 'cookieyes_consent_update',
        ]);
        const update = w.__events.find(
            entry => entry.name === 'cookieyes_consent_update');
        assert.deepEqual([ ...update.detail.accepted ], [ 'necessary' ]);
        assert.deepEqual([ ...update.detail.rejected ], [
            'functional', 'analytics', 'performance', 'advertisement', 'other',
        ]);
    });

    it('carries the consent state on their banner_load event', async ( ) => {
        const w = boot(reject);
        await settle(50);
        const load = w.__events.find(
            entry => entry.name === 'cookieyes_banner_load');
        assert.equal(load.detail.isUserActionCompleted, true);
        assert.equal(load.detail.categories.analytics, false);
    });

    it('sends no page view log', ( ) => {
        // Theirs beacons log.cookieyes.com/api/v1/log on load, before any
        // decision at all.
        const w = boot(reject);
        assert.deepEqual([ ...w.__beacons ], []);
        assert.equal(typeof w._ckySendPageViewLog, 'function');
        w._ckySendPageViewLog();
        assert.deepEqual([ ...w.__beacons ], []);
    });

    it('builds no banner', ( ) => {
        const w = boot(reject);
        assert.equal(w.document.querySelector('.cky-consent-container'), null);
        assert.equal(w.document.querySelector('[class^="cky-"]'), null);
    });

    it('leaves their parked tags parked', ( ) => {
        const w = boot(reject);
        assert.equal(w.document.getElementById('theirs').getAttribute('type'),
            'text/plain');
        assert.equal(w.document.getElementById('runtime').getAttribute('type'),
            'javascript/blocked');
    });

    it('writes the record in every scope a stored yes could be in', ( ) => {
        // Theirs is written with domain=_ckyStore._rootDomain, which is
        // per-tenant configuration inside the replaced file, and their own
        // reader takes the LAST duplicate where a first-match read takes the
        // first. A refusal in one scope only could be shadowed by an
        // acceptance in another.
        const w = boot(reject);
        const all = String(w.document.cookie).split(';')
            .map(pair => pair.trim())
            .filter(pair => pair.startsWith('cookieyes-consent='));
        assert.ok(all.length > 1, String(all.length));
        for ( const pair of all ) {
            assert.ok(pair.includes('consent:no'), pair);
            assert.ok(pair.includes('analytics:no'), pair);
        }
    });

    it('writes one with no domain at all, for a host-only yes', ( ) => {
        // A browser keys a cookie on its host-only flag too, so a host-only
        // yes and a domain refusal can sit side by side - and jsdom's jar
        // collapses the two, so this watches the write instead of the jar.
        const writes = [];
        boot(reject, {
            before: ww => {
                const own = Object.getOwnPropertyDescriptor(
                    ww.Document.prototype, 'cookie');
                Object.defineProperty(ww.document, 'cookie', {
                    configurable: true,
                    get: ( ) => own.get.call(ww.document),
                    set: value => {
                        writes.push(String(value));
                        own.set.call(ww.document, value);
                    },
                });
            },
        });
        const ours = writes.filter(
            value => value.startsWith('cookieyes-consent='));
        assert.ok(ours.length > 1, String(ours.length));
        assert.equal(ours.filter(
            value => value.includes('; domain=') === false).length, 1);
        assert.ok(ours.some(value => value.includes('; domain=')));
    });

    it('overwrites one stored on the registrable domain', ( ) => {
        const w = boot(reject, {
            url: 'https://www.fontsquirrel.com/a',
            before: ww => {
                ww.document.cookie = 'cookieyes-consent=consentid:abc,' +
                    'consent:yes,action:yes,necessary:yes,functional:yes,' +
                    'analytics:yes,performance:yes,advertisement:yes,' +
                    'other:yes; path=/; domain=fontsquirrel.com';
            },
        });
        // Whichever duplicate a reader picks, first or last, it says no.
        for ( const pair of String(w.document.cookie).split(';') ) {
            if ( pair.includes('cookieyes-consent=') === false ) { continue; }
            assert.ok(pair.includes('analytics:no'), pair);
        }
    });

    it('carries their own cookie attributes', ( ) => {
        // From their _ckySetCookie: their expiry in days, SameSite Strict
        // unless a tenant turned iframe support on, and secure - which
        // theirs adds even on http, where the browser then drops the cookie
        // and no decision is recorded at all.
        const dom = runDom(reject, 'https://www.fontsquirrel.com/a', PAGE);
        const [ cookie ] = cookiesInJar(
            dom, 'https://www.fontsquirrel.com/a', 'cookieyes-consent');
        assert.notEqual(cookie, undefined);
        assert.equal(cookie.secure, true);
        assert.equal(String(cookie.sameSite).toLowerCase(), 'strict');
        const days = (cookie.expires.getTime() - Date.now()) / 86400000;
        assert.ok(Math.abs(days - 365) < 2, String(days));
    });

    it('takes SameSite None where a tenant turned iframe support on', ( ) => {
        const dom = runDom(reject, 'https://www.fontsquirrel.com/a', PAGE,
            w => { w.ckySettings = { iframeSupport: true }; });
        const [ cookie ] = cookiesInJar(
            dom, 'https://www.fontsquirrel.com/a', 'cookieyes-consent');
        assert.equal(String(cookie.sameSite).toLowerCase(), 'none');
    });

    it('records a decision on http too, where secure would lose it', ( ) => {
        const w = boot(reject, { url: 'http://www.fontsquirrel.com/a' });
        assert.equal(pairs(w).consent, 'no');
    });

    it('answers the helpers their own markup reaches for', ( ) => {
        const w = boot(reject);
        for ( const name of [
            '_ckyStore', '_ckyGetFromStore', '_ckySetInStore',
            '_ckyGetCookieMap', '_ckyIsCategoryToBeBlocked',
            '_ckyShouldBlockProvider', '_ckyEscapeRegex', '_ckyReplaceAll',
            '_ckyStartsWith', '_ckySetPlaceHolder', '_ckySendPageViewLog',
        ] ) {
            assert.notEqual(w[name], undefined, name);
        }
        assert.equal(w._ckyGetFromStore('analytics'), 'no');
        assert.equal(w._ckyGetFromStore('necessary'), 'yes');
        assert.equal(w._ckyIsCategoryToBeBlocked('analytics'), true);
        assert.equal(w._ckyIsCategoryToBeBlocked('necessary'), false);
    });

    it('carries the vocabulary both tenants sampled agree on', ( ) => {
        const categories = boot(reject)._ckyStore._categories;
        assert.deepEqual([ ...categories.map(entry => entry.slug) ], [
            'necessary', 'functional', 'analytics', 'performance',
            'advertisement', 'other',
        ]);
        assert.equal(categories[0].isNecessary, true);
        assert.equal(categories[1].isNecessary, false);
        assert.equal(categories[0].defaultConsent.gdpr, true);
        assert.equal(categories[2].defaultConsent.gdpr, false);
    });

    it('will not let a page argue a category into a yes', ( ) => {
        const w = boot(reject);
        w._ckySetInStore('analytics', 'yes');
        assert.equal(w._ckyGetFromStore('analytics'), 'no');
        assert.equal(w.getCkyConsent().categories.analytics, false);
    });

    it('answers performBannerAction without granting anything', ( ) => {
        const w = boot(reject);
        w.performBannerAction('accept_all');
        assert.equal(pairs(w).analytics, 'no');
        assert.equal(w.getCkyConsent().categories.analytics, false);
    });

    it('asks their CDN for nothing at all', async ( ) => {
        // script.js requests banner.js, and banner.js is what fetches the
        // banner targeting json and the audit-table json on a newer
        // deployment. Replacing the loader takes all four.
        const net = [];
        const w = boot(reject, {
            before: ww => {
                ww.fetch = url => {
                    net.push(String(url));
                    return Promise.resolve({ ok: true });
                };
                const XHR = ww.XMLHttpRequest;
                ww.XMLHttpRequest = function() {
                    const request = new XHR();
                    const open = request.open.bind(request);
                    request.open = (method, url, ...rest) => {
                        net.push(String(url));
                        return open(method, url, ...rest);
                    };
                    return request;
                };
            },
        });
        await settle(40);
        for ( const node of w.document.querySelectorAll('script[src]') ) {
            net.push(node.src);
        }
        for ( const url of net ) {
            // The page's own tag is the one in the fixture; nothing else.
            if ( url.includes('client_data/' + ID + '/script.js') ) { continue; }
            assert.equal(url.includes('cookieyes.com'), false, url);
        }
        assert.deepEqual([ ...w.__beacons ], []);
    });

    it('checks no domain, unlike the file it replaces', ( ) => {
        // Theirs inlines a registered domain and throws on a mismatch.
        const w = boot(reject, { url: 'https://unrelated.example/page' });
        assert.equal(pairs(w).consent, 'no');
        assert.equal(w.getCkyConsent().isUserActionCompleted, true);
    });

    // Its events go out a task later, so the count is after they would.
    it('stands down on a second evaluation', async ( ) => {
        const w = boot(reject);
        await settle(20);
        const events = w.__events.length;
        w.eval(reject);
        await settle(20);
        assert.equal(w.__events.length, events);
    });

    // This also stands in for their banner.js, behind a script.js of theirs
    // that got through: its createElement calls their backup, looked up on
    // their object each time.
    it('leaves createElement working behind their own script.js', ( ) => {
        const w = boot(reject, { before: ww => {
            const real = ww.document.createElement;
            ww.cookieyes = { _ckyCreateElementBackup: real };
            ww.document.createElement = function(...args) {
                const made = ww.cookieyes._ckyCreateElementBackup.call(ww.document, ...args);
                return made.nodeName ? made : made;
            };
        } });
        assert.equal(w.document.createElement('div').nodeName, 'DIV');
    });

    // A page's own IAB stub keeps calls until a CMP comes; theirs answers them.
    it('answers the calls a stub parked before it came', ( ) => {
        const w = boot(reject, { before: ww => {
            const queue = [];
            ww.__answered = [];
            ww.__tcfapi = (...args) => {
                if ( args.length === 0 ) { return queue; }
                queue.push(args);
            };
            ww.__tcfapi('getTCData', 2, (data, ok) => { ww.__answered.push(ok); });
        } });
        assert.deepEqual(Array.from(w.__answered), [ true ]);
    });

    // Their IAB build adds this to getTCData, and to nothing else.
    it('says advertiser consent mode in getTCData, as theirs does', ( ) => {
        const w = boot(reject);
        let data = null;
        let listened = null;
        w.__tcfapi('getTCData', 2, value => { data = value; });
        w.__tcfapi('addEventListener', 2, value => { listened = value; });
        assert.equal(data.enableAdvertiserConsentMode, true);
        assert.equal(listened.enableAdvertiserConsentMode, undefined);
    });

    // An untyped tag of theirs ran when the parser met it.
    it('does not run a tag of theirs a second time', async ( ) => {
        const w = boot(unblock, { html: '<!doctype html><html><head></head><body>' +
            '<script data-cookieyes="cookieyes-analytics">window.runs = (window.runs || 0) + 1;</script>' +
            '<script type="text/plain" data-cookieyes="cookieyes-analytics">window.parked = 1;</script>' +
            '</body></html>' });
        await settle(150);
        const tags = Array.from(w.document.querySelectorAll('script[data-cookieyes]'));
        const ran = tags.filter(el => el.textContent.includes('window.runs'));
        assert.deepEqual(ran.map(el => el.getAttribute('type')), [ null ],
            'the untyped one left as it was, not copied in again');
        const parked = tags.filter(el => el.textContent.includes('window.parked'));
        assert.deepEqual(parked.map(el => el.type), [ 'text/javascript' ],
            'a parked one is still freed');
    });

    it('installs anyway on a page that removed the console', ( ) => {
        const w = boot(reject, { before: ww => { ww.console = undefined; } });
        assert.equal(pairs(w).consent, 'no');
    });

    it('announces what went in', async ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => { out = lines(w); });
        await settle(50);
        assert.equal(out.length, 1);
        assert.ok(out[0].startsWith(
            '[consent-rr] cookieyes-reject ' + versions.cookieyes));
        assert.ok(out[0].includes(' categories=necessary '), out[0]);
        assert.ok(out[0].includes(' consentid=none '), out[0]);
        assert.ok(out[0].endsWith(
            ' tcf=refused euconsent=none gpc=unset banner=none log=none'));
    });

    it('says refused where the browser kept no record', async ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => {
            out = lines(w);
            Object.defineProperty(w.document, 'cookie', {
                configurable: true, get: ( ) => '', set: ( ) => {},
            });
        });
        await settle(50);
        assert.ok(out[0].includes(' cookie=refused '), out[0]);
    });

    it('still refuses over a stored record with a stray %', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie = 'cookieyes-consent=consentid:abc%,' +
                    'consent:yes,action:yes,analytics:yes; path=/';
            },
        });
        assert.equal(pairs(w).consent, 'no');
        assert.equal(pairs(w).analytics, 'no');
        assert.equal(typeof w.getCkyConsent, 'function');
    });
});

/******************************************************************************/

describe('cookieyes, the other laws', ( ) => {
    const withGpc = which => boot(which, {
        before: ww => {
            Object.defineProperty(ww.navigator, 'globalPrivacyControl', {
                value: true, configurable: true,
            });
        },
    });

    it('reads GPC where their own script reads it', ( ) => {
        // Theirs seeds _ckyStore._gpcStatus from
        // !!navigator.globalPrivacyControl.
        assert.equal(boot(reject)._ckyStore._gpcStatus, false);
        assert.equal(withGpc(reject)._ckyStore._gpcStatus, true);
    });

    it('computes shouldFollowGPC the way theirs does', ( ) => {
        // Theirs is respectGPC && _gpcStatus.
        const off = boot(reject)._ckyStore._bannerConfig;
        assert.equal(off.respectGPC, true);
        assert.equal(off.shouldFollowGPC, false);
        const on = withGpc(reject)._ckyStore._bannerConfig;
        assert.equal(on.respectGPC, true);
        assert.equal(on.shouldFollowGPC, true);
    });

    it('refuses the same either way, because a refusal already says it', ( ) => {
        const plain = pairs(boot(reject));
        const signalled = pairs(withGpc(reject));
        assert.equal(plain.consent, 'no');
        assert.equal(signalled.consent, 'no');
        assert.equal(signalled.analytics, 'no');
        assert.equal(signalled.necessary, 'yes');
    });

    it('says whether the browser sent one', async ( ) => {
        let off;
        let on;
        runDom(reject, URL, PAGE, w => { off = lines(w); });
        runDom(reject, URL, PAGE, w => {
            on = lines(w);
            Object.defineProperty(w.navigator, 'globalPrivacyControl', {
                value: true, configurable: true,
            });
        });
        await settle(50);
        assert.ok(off[0].includes(' gpc=unset '), off[0]);
        assert.ok(on[0].includes(' gpc=set '), on[0]);
    });

    it('reports the law its own record is unambiguous under', ( ) => {
        // Under ccpa their consent token inverts - yes means opted out - and
        // their categories start as yes. Claiming ccpa would mean writing a
        // yes that a gdpr reader takes as consent.
        const w = boot(reject);
        assert.equal(w._ckyStore._bannerConfig.activeLaw, 'gdpr');
        assert.equal(w.getCkyConsent().activeLaw, 'gdpr');
        assert.equal(pairs(w).consent, 'no');
    });

    it('leaves every category refused, which reads the same under both', ( ) => {
        // The consent token is the one field whose meaning flips with the
        // law; a category set to no is refused under either.
        const got = pairs(withGpc(reject));
        for ( const slug of [
            'functional', 'analytics', 'performance', 'advertisement', 'other',
        ] ) {
            assert.equal(got[slug], 'no', slug);
        }
    });

    it('does not copy their dead DNT check', ( ) => {
        // Theirs opens its un-parking with 1 === navigator.doNotTrack, a
        // strict compare against a number where the DOM gives the string
        // "1", so the guard never holds. reject frees nothing regardless,
        // which is what the guard was for.
        const w = boot(reject, {
            before: ww => {
                Object.defineProperty(ww.navigator, 'doNotTrack', {
                    value: '1', configurable: true,
                });
            },
        });
        assert.equal(w.document.getElementById('theirs').getAttribute('type'),
            'text/plain');
        assert.equal(pairs(w).consent, 'no');
    });

    it('puts up no US privacy or GPP api, because theirs does not', ( ) => {
        // Neither __uspapi nor __gpp nor a us_privacy string appears
        // anywhere in either tenant's files: their CCPA support is their own
        // cookie and their own opt-out UI.
        const w = boot(reject);
        assert.equal(typeof w.__uspapi, 'undefined');
        assert.equal(typeof w.__gpp, 'undefined');
        assert.equal(cookies(w).get('usprivacy'), undefined);
    });
});

/******************************************************************************/

describe('cookieyes-reject-unblock', ( ) => {
    it('stores the same refusal as reject', ( ) => {
        const got = pairs(boot(unblock));
        assert.equal(got.consent, 'no');
        assert.equal(got.analytics, 'no');
        assert.equal(got.advertisement, 'no');
        assert.equal(got.necessary, 'yes');
    });

    it('tells the page every category is on', ( ) => {
        const categories = boot(unblock).getCkyConsent().categories;
        for ( const slug of [
            'necessary', 'functional', 'analytics', 'performance',
            'advertisement', 'other',
        ] ) {
            assert.equal(categories[slug], true, slug);
        }
    });

    it('frees what their plugin parked', ( ) => {
        const w = boot(unblock);
        const freed = [ ...w.document.querySelectorAll('script') ]
            .filter(node => node.src.includes('a.example'));
        assert.equal(freed.length, 1);
        assert.equal(freed[0].type, 'text/javascript');
        assert.equal(freed[0].getAttribute('data-cookieyes'),
            'cookieyes-analytics');
    });

    it('carries the nonce a browser hides off the attribute', ( ) => {
        const w = boot(unblock, {
            html: '<!doctype html><html><head></head><body>' +
                '<script id="p" type="text/plain" nonce="n0nce"' +
                ' data-cookieyes="cookieyes-analytics" src="https://a.example/a.js">' +
                '</script></body></html>',
            before: w_ => {
                const parked = w_.document.getElementById('p');
                parked.setAttribute('nonce', '');
                Object.defineProperty(parked, 'nonce', { value: 'n0nce' });
            },
        });
        assert.equal(w.document.getElementById('p').getAttribute('nonce'), 'n0nce');
        assert.equal(w.document.getElementById('p').type, 'text/javascript');
    });

    it('leaves a script parked whose src is a data: url, and frees a web one', ( ) => {
        const w = boot(unblock, {
            html: '<!doctype html><html><head></head><body>' +
                '<script id="d" type="text/plain" data-cookieyes="cookieyes-analytics"' +
                ' src="data:text/javascript,window.pwned=1"></script>' +
                '<script id="h" type="text/plain" data-cookieyes="cookieyes-analytics"' +
                ' src="https://a.example/a.js"></script></body></html>',
        });
        assert.equal(w.document.getElementById('d').getAttribute('type'), 'text/plain');
        assert.equal(w.pwned, undefined);
        assert.equal(w.document.getElementById('h').type, 'text/javascript');
    });

    it('frees what their runtime blocker parked', ( ) => {
        const w = boot(unblock);
        const freed = [ ...w.document.querySelectorAll('script') ]
            .filter(node => node.src.includes('b.example'));
        assert.equal(freed.length, 1);
        assert.equal(freed[0].type, 'text/javascript');
    });

    it('leaves an iframe alone, because none was ever parked', ( ) => {
        // Their blocker handles an iframe at runtime, by inserting a sized
        // video-placeholder after it, and leaves its own src in place -
        // neither data-src nor data-cky-src appears anywhere in their files.
        // With their script replaced there is nothing moved aside to put
        // back, and inventing an attribute to read would be inventing the
        // behaviour too.
        for ( const which of [ reject, unblock ] ) {
            const w = boot(which);
            const embed = w.document.getElementById('embed');
            assert.equal(embed.getAttribute('src'), null);
            assert.equal(embed.getAttribute('data-cookieyes'),
                'cookieyes-functional');
        }
    });

    it('replaces the node rather than retyping it', async ( ) => {
        // A type alone does not run a script already in the document, which
        // is why their own un-parking inserts a copy - and why asserting the
        // type is text/javascript cannot tell the two apart. The node has to
        // be seen going out and a new one coming in.
        const moves = { added: [], removed: [] };
        const w = boot(unblock, {
            before: ww => {
                const observer = new ww.MutationObserver(records => {
                    for ( const record of records ) {
                        for ( const node of record.addedNodes ) {
                            if ( node.nodeName === 'SCRIPT' ) {
                                moves.added.push(node.getAttribute('src'));
                            }
                        }
                        for ( const node of record.removedNodes ) {
                            if ( node.nodeName === 'SCRIPT' ) {
                                moves.removed.push(node.getAttribute('src'));
                            }
                        }
                    }
                });
                observer.observe(ww.document, {
                    childList: true, subtree: true,
                });
            },
        });
        await settle(40);
        assert.ok(moves.removed.includes('https://a.example/a.js'),
            JSON.stringify(moves));
        assert.ok(moves.added.includes('https://a.example/a.js'),
            JSON.stringify(moves));
        // And exactly one is left, with the attributes their own un-parking
        // keeps.
        const left = [ ...w.document.querySelectorAll(
            '[src="https://a.example/a.js"]') ];
        assert.equal(left.length, 1);
        assert.equal(left[0].getAttribute('type'), 'text/javascript');
        assert.equal(left[0].getAttribute('data-cookieyes'),
            'cookieyes-analytics');
    });

    it('frees nothing that is not theirs', ( ) => {
        const w = boot(unblock);
        assert.equal(w.document.getElementById('notheirs').getAttribute('type'),
            'text/plain');
        assert.equal(w.document.getElementById('template').getAttribute('type'),
            'text/template');
    });

    it('still refuses the IAB layer', ( ) => {
        const data = tcData(boot(unblock));
        assert.equal(data.gdprApplies, true);
        assert.equal(TCString.decode(data.tcString).purposeConsents.size, 0);
    });

    it('counts what it freed, and says so', async ( ) => {
        let out;
        runDom(unblock, URL, PAGE, w => { out = lines(w); });
        await settle(50);
        assert.ok(out[0].includes(' freed=2 '), out[0]);
        assert.ok(out[0].includes(
            ' categories=necessary+functional+analytics+performance' +
            '+advertisement+other '), out[0]);
    });
});

/******************************************************************************/

describe('cookieyes, the IAB layer', ( ) => {
    it('is CookieYes Limited, cmpId 401, from the IAB s own list', ( ) => {
        const data = tcData(boot(reject));
        assert.equal(data.cmpId, 401);
        assert.equal(TCString.decode(data.tcString).cmpId, 401);
    });

    it('reports the vendor list version their own file ships', ( ) => {
        // cdn-cookieyes.com/common/iab-gvl-v3.json declares
        // vendorListVersion 191 and tcfPolicyVersion 5 (December 2026).
        const decoded = TCString.decode(tcData(boot(reject)).tcString);
        assert.equal(decoded.vendorListVersion, 191);
        assert.equal(decoded.policyVersion, 5);
    });

    it('says the regime applies and grants nothing', ( ) => {
        const data = tcData(boot(reject));
        assert.equal(data.gdprApplies, true);
        const decoded = TCString.decode(data.tcString);
        assert.equal(decoded.purposeConsents.size, 0);
        assert.equal(decoded.purposeLegitimateInterests.size, 0);
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.specialFeatureOptins.size, 0);
        assert.equal(decoded.publisherConsents.size, 0);
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (boot(reject)).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('answers a ping, and refuses an unknown command', ( ) => {
        const w = boot(reject);
        let ping = null;
        w.__tcfapi('ping', 2, value => { ping = value; });
        assert.equal(ping.cmpLoaded, true);
        assert.equal(ping.cmpId, 401);
        assert.equal(ping.gdprApplies, true);
        let unknown = [ 'NOT CALLED' ];
        w.__tcfapi('nonsense', 2, (value, ok) => { unknown = [ value, ok ]; });
        assert.deepEqual(unknown, [ null, false ]);
    });

    it('adds the locator frame their own stub adds', ( ) => {
        assert.notEqual(boot(reject).frames.__tcfapiLocator, undefined);
    });

    it('makes no euconsent, euconsent-v2 or IABTCF_ key where none was', ( ) => {
        // A tenant without their IAB build never writes euconsent, and
        // which build a tenant has is not visible from here.
        const w = boot(reject);
        assert.equal(cookies(w).get('euconsent'), undefined);
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
        assert.deepEqual(
            Object.keys(w.localStorage).filter(key => key.startsWith('IABTCF')),
            []);
    });

    // What their IAB build stored after an acceptance: the TC string, a
    // comma, their encoding of the additional-consent string. Its contents
    // do not matter here, only that it does not survive.
    const accepted = ( ) => 'CONSENTED-TC-STRING,1~89.2008';

    for ( const [ name, which ] of [ [ 'reject', ( ) => reject ],
        [ 'reject-unblock', ( ) => unblock ] ] ) {
        it(name + ' rewrites a stored euconsent to the refusal', ( ) => {
            const stored = accepted();
            const w = boot(which(), {
                before: ww => {
                    ww.document.cookie = 'euconsent=' + stored + '; path=/';
                },
            });
            const value = cookies(w).get('euconsent');
            assert.notEqual(value, stored);
            assert.ok(value.endsWith(','), value);
            const string = value.slice(0, -1);
            assert.equal(string, tcData(w).tcString, 'what __tcfapi answers');
            const decoded = TCString.decode(string);
            assert.equal(decoded.cmpId, 401);
            assert.equal(decoded.purposeConsents.size, 0);
            assert.equal(decoded.vendorConsents.size, 0);
            assert.equal(w.cookieyes._ckyStore._prevTCString, string);
            assert.equal(w.cookieyes._ckyStore._prevGoogleACMString, '');
        });
    }

    it('writes it where theirs writes it, in every scope', ( ) => {
        const writes = [];
        boot(reject, {
            before: ww => {
                ww.document.cookie = 'euconsent=' + accepted() + '; path=/';
                const jar = Object.getOwnPropertyDescriptor(
                    ww.Document.prototype, 'cookie');
                Object.defineProperty(ww.document, 'cookie', {
                    configurable: true,
                    get( ) { return jar.get.call(this); },
                    set(value) {
                        writes.push(String(value));
                        jar.set.call(this, value);
                    },
                });
            },
        });
        const iab = writes.filter(line => line.startsWith('euconsent='));
        const ours = writes.filter(line => line.startsWith('cookieyes-consent='));
        // Where, not when: each expiry is its own clock read, and the two can
        // fall either side of a second.
        const attributes = line => line.replace(/^[^;]*;/, '')
            .replace(/ expires=[^;]*;/, '');
        assert.deepEqual(iab.map(attributes), ours.map(attributes));
        assert.ok(iab.length >= 2, 'host-only and the domain');
    });

    it('says so on its console line', async ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => {
            out = lines(w);
            w.document.cookie = 'euconsent=' + accepted() + '; path=/';
        });
        await settle(50);
        assert.ok(out[0].includes(' euconsent=rewritten '), out[0]);
        let none;
        runDom(reject, URL, PAGE, w => { none = lines(w); });
        await settle(50);
        assert.ok(none[0].includes(' euconsent=none '), none[0]);
    });
});

/******************************************************************************/

describe('filters, cookieyes', ( ) => {
    it('matches their loader under any client id', ( ) => {
        assert.match(
            filtersText,
            /\|\|cdn-cookieyes\.com\/client_data\/\*\/script\.js\$script,redirect=cookieyes-reject\.js/
        );
        assert.match(
            filtersText,
            /\|\|cdn-cookieyes\.com\/client_data\/\*\/banner\.js\$script,redirect=cookieyes-reject\.js/
        );
    });

    it('never matches the vendor list they ship', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('!') === false && line !== '')
            .filter(line => line.includes('cookieyes'));
        for ( const rule of rules ) {
            assert.equal(rule.includes('iab-gvl'), false, rule);
        }
    });

    it('says in the list what the record is and what is not minted', ( ) => {
        assert.match(filtersText, /THEIR RECORD is one cookie/);
        assert.match(filtersText, /THE consentid IS NOT MINTED/);
        assert.match(filtersText, /IT IS DOMAIN-LOCKED/);
    });
});

/******************************************************************************/

// A resource replacement runs where their script tag is, in <head>, at
// document_start - so nothing a page parks for them exists yet. Freeing
// parked tags therefore has to be a pass that runs again as the document
// arrives, and these pin both halves of that: the late tag is freed, and the
// pass does not answer its own work for ever.
describe('cookieyes, as the document arrives', ( ) => {
    const late = w => {
        const node = w.document.createElement('script');
        node.id = 'late';
        node.type = 'text/plain';
        node.setAttribute('data-cookieyes', 'cookieyes-analytics');
        node.setAttribute('src', 'https://l.example/l.js');
        w.document.body.append(node);
    };

    it('frees a tag added after it ran', async ( ) => {
        const w = boot(unblock);
        await settle(40);
        late(w);
        await settle(200);
        assert.equal(
            w.document.getElementById('late').type,
            'text/javascript'
        );
    });

    it('does not free its own work over and over', async ( ) => {
        const w = boot(unblock);
        const count = ( ) => w.document.querySelectorAll('script').length;
        late(w);
        await settle(200);
        const settled = count();
        await settle(250);
        assert.equal(count(), settled);
    });

    it('the plain refusal leaves a late tag parked too', async ( ) => {
        const w = boot(reject);
        late(w);
        await settle(200);
        assert.equal(
            w.document.getElementById('late').getAttribute('type'),
            'text/plain'
        );
    });
});

/******************************************************************************/

// As a page has it: the resource where their script tag was, in <head>, and
// the page's own code below it. Their banner.js works at DOMContentLoaded,
// so a listener in the body hears its events, and their data layer is the
// one the page set up above them.
describe('cookieyes, as a page meets it', ( ) => {
    const open_ = (code, { head = '', url = URL } = {}) => {
        const w = new JSDOM('<!doctype html><html><head>' + head +
            '<script id="cookieyes">' + code + '</script>' +
            '</head><body>' +
            '<script>window.__heard = [];' +
            'for ( const n of [ "cookieyes_consent_update",' +
            ' "cookieyes_banner_load" ] ) {' +
            ' document.addEventListener(n, e => __heard.push(n)); }' +
            '</script><p>x</p></body></html>', {
            url, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        }).window;
        return w;
    };
    const plain = value => JSON.parse(JSON.stringify(value));

    it('fires its events where a listener in the body hears them', async ( ) => {
        const w = open_(reject);
        await settle(50);
        assert.deepEqual(plain(w.__heard),
            [ 'cookieyes_consent_update', 'cookieyes_banner_load' ]);
    });

    // jQuery's $(fn) and plain DOMContentLoaded handlers attach late; theirs
    // fire after their configuration comes down, later than all of them.
    it('is heard by a listener the page attaches in its ready handler', async ( ) => {
        const w = new JSDOM('<!doctype html><html><head>' +
            '<script id="cookieyes">' + reject + '</script></head><body>' +
            '<script>window.__heard = [];' +
            'document.addEventListener("DOMContentLoaded", ( ) => {' +
            ' document.addEventListener("cookieyes_banner_load",' +
            ' ( ) => __heard.push(1)); });</script></body></html>', {
            url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        }).window;
        await settle(50);
        assert.equal(w.__heard.length, 1);
    });

    it('fires them once, and on a page already parsed too', async ( ) => {
        const w = open_('');
        await settle(20);
        w.eval(reject);
        assert.deepEqual(plain(w.__heard), [], 'not inside the call');
        await settle(50);
        assert.deepEqual(plain(w.__heard),
            [ 'cookieyes_consent_update', 'cookieyes_banner_load' ]);
    });

    // Their banner.js fires the update at load only where no action is
    // stored - a first visit, with the default state. A stored decision gets
    // the tags told and banner_load, and the update is left for a choice: a
    // site that reloads on it would otherwise reload on every page.
    const stored = value => '<script>document.cookie = "cookieyes-consent=' +
        value + '; path=/";</script>';

    it('leaves the update for a choice where one is stored', async ( ) => {
        for ( const action of [ 'yes', 'no' ] ) {
            const w = open_(reject, { head: stored('consentid:abc,consent:no,action:' +
                action + ',necessary:yes,functional:no,analytics:no,performance:no,' +
                'advertisement:no,other:no') + '<script>window.dataLayer = [];</script>' });
            await settle(50);
            assert.deepEqual(plain(w.__heard), [ 'cookieyes_banner_load' ], action);
            // The tags are still told, as their B() tells them.
            assert.ok(Array.from(w.dataLayer).some(entry =>
                entry && entry.event === 'cookie_consent_update'), action);
        }
    });

    it('tells a first visit, with their own empty record, the update too', async ( ) => {
        const w = open_(reject, { head: stored(FRESH.split('=').slice(1).join('=')) });
        await settle(50);
        assert.deepEqual(plain(w.__heard),
            [ 'cookieyes_consent_update', 'cookieyes_banner_load' ]);
    });

    it('does not reload a page that reloads on the update, past the first', async ( ) => {
        let jar = '';
        let reloads = 0;
        for ( let load = 0; load < 3; load += 1 ) {
            const w = open_(reject, { head: jar === '' ? '' : stored(jar) });
            w.document.addEventListener('cookieyes_consent_update', ( ) => { reloads += 1; });
            await settle(50);
            jar = cookies(w).get('cookieyes-consent');
        }
        assert.equal(reloads, 1);
    });

    it('fires the update for a choice through performBannerAction', async ( ) => {
        const w = open_(reject, { head: stored('consentid:,consent:no,action:yes,' +
            'necessary:yes,functional:no,analytics:no,performance:no,' +
            'advertisement:no,other:no') });
        await settle(50);
        w.performBannerAction('reject');
        assert.deepEqual(plain(w.__heard),
            [ 'cookieyes_banner_load', 'cookieyes_consent_update' ]);
    });

    it('tells Google consent mode what the record says', async ( ) => {
        const w = open_(reject, { head: '<script>window.dataLayer = [];</script>' });
        await settle(50);
        const layer = plain(Array.from(w.dataLayer,
            entry => entry.event !== undefined ? entry : Array.from(entry)));
        assert.deepEqual(layer, [
            [ 'consent', 'update', {
                ad_storage: 'denied', ad_user_data: 'denied',
                ad_personalization: 'denied', analytics_storage: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                security_storage: 'granted',
            } ],
            { event: 'cookie_consent_update' },
        ]);
        // gtag's own shape, an arguments object, which is what consent mode
        // reads - not an array.
        assert.equal(Array.isArray(w.dataLayer[0]), false);
        assert.equal(w.dataLayer[0].length, 3);
    });

    it('says denied in unblock too, where the page is told yes', async ( ) => {
        const w = open_(unblock, { head: '<script>window.dataLayer = [];</script>' });
        await settle(50);
        assert.equal(w.dataLayer[0][2].analytics_storage, 'denied');
        assert.equal(w.dataLayer[0][2].ad_storage, 'denied');
        assert.equal(w.getCkyConsent().categories.analytics, true);
    });

    it('uses the data layer the tenant names', async ( ) => {
        const w = open_(reject, { head: '<script>window.ckySettings =' +
            ' { dataLayerName: "dl2" }; window.dl2 = [];' +
            ' window.dataLayer = [];</script>' });
        await settle(50);
        assert.equal(w.dl2.length, 2);
        assert.equal(w.dataLayer.length, 0);
    });

    it('starts no data layer the page did not have', async ( ) => {
        const w = open_(reject);
        await settle(50);
        assert.equal(w.dataLayer, undefined);
    });

    it('tells Microsoft UET, as theirs does', async ( ) => {
        const w = open_(reject);
        await settle(50);
        assert.deepEqual(plain(w.uetq),
            [ 'consent', 'update', { ad_storage: 'denied' } ]);
    });

    it('tells them again on performBannerAction', async ( ) => {
        const w = open_(reject, { head: '<script>window.dataLayer = [];</script>' });
        await settle(50);
        w.performBannerAction('accept_all');
        assert.equal(w.dataLayer.length, 4);
        assert.equal(w.dataLayer[2][2].analytics_storage, 'denied');
    });

    it('hangs their helpers off window.cookieyes, where theirs are', async ( ) => {
        const w = open_(reject);
        await settle(50);
        const cky = w.cookieyes;
        for ( const name of [
            '_ckyStore', '_ckyGetFromStore', '_ckySetInStore',
            '_ckyGetCookieMap', '_ckyIsCategoryToBeBlocked', '_ckyConsentStore',
            '_ckySendPageViewLog',
        ] ) {
            assert.notEqual(cky[name], undefined, name);
        }
        assert.equal(cky._ckyGetFromStore('analytics'), 'no');
        assert.equal(cky._ckyConsentStore.get('necessary'), 'yes');
        assert.deepEqual(plain([ ...cky._ckyConsentStore.keys() ]), [
            'consentid', 'consent', 'action', 'necessary', 'functional',
            'analytics', 'performance', 'advertisement', 'other',
        ]);
        // id="cookieyes" makes it their script tag, as with their own file.
        assert.equal(cky.tagName, 'SCRIPT');
    });

    it('maps every cookie by name, as their _ckyGetCookieMap does', async ( ) => {
        const w = open_(reject);
        await settle(50);
        w.document.cookie = 'other=1; path=/';
        const map = w.cookieyes._ckyGetCookieMap();
        assert.equal(map.other, '1');
        assert.ok(map['cookieyes-consent'].includes('analytics:no'));
        assert.equal(map.analytics, undefined);
    });

    it('throws nothing where the page made console.info throw', async ( ) => {
        const errors = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('jsdomError', error => errors.push(error.message));
        const w = new JSDOM('<!doctype html><html><head>' +
            '<script>console.info = function() { throw new Error("x"); };' +
            'window.dataLayer = [];</script>' +
            '<script id="cookieyes">' + reject + '</script>' +
            '</head><body></body></html>', {
            url: URL, runScripts: 'dangerously', virtualConsole,
        }).window;
        await settle(50);
        assert.deepEqual(errors, []);
        assert.equal(w.dataLayer.length, 2, 'and the rest went in first');
    });

    it('takes a page key into their store, never a category', async ( ) => {
        const w = open_(reject);
        await settle(50);
        w.cookieyes._ckySetInStore('analytics', 'yes');
        w.cookieyes._ckySetInStore('custom', 'x');
        assert.equal(w.cookieyes._ckyGetFromStore('analytics'), 'no');
        assert.equal(w.cookieyes._ckyGetFromStore('custom'), 'x');
    });
});
