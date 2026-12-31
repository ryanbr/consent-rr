/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    tarteaucitron. Two deployments - their hosted loader, which inlines the
    site's configuration and service list in the file being replaced, and a
    self-hosted build, where the page calls init() and pushes services
    afterwards - so the fixtures cover both arrival orders.

    The service registry here is written in the shape theirs uses rather than
    vendored: a launcher of theirs builds its embed through this resource's own
    fallback and getElemAttr, and REGISTRY.youtube.js below is their youtube
    launcher's shape, attribute for attribute. The resource was separately
    driven against their real 1.35.0 bundle, which builds the same iframe.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';

const URL = 'https://www.culture.gouv.fr/article';
const SRC = 'https://cdntag.tarteaucitron.io/load.js?domain=culture.gouv.fr&uuid=abc123';

const PAGE = '<!doctype html><html lang="fr"><head>' +
    '<script src="' + SRC + '"></script>' +
    '</head><body>' +
    '<div class="youtube_player" data-videoID="aaaaaaaaaaa" data-width="560"' +
    ' data-height="315"></div>' +
    '<div class="tac_twitter" data-url="https://twitter.com/x/status/1"></div>' +
    '<p id="content">x</p></body></html>';

// Their own definition shape: key, type, and a js() that reaches its elements
// through tarteaucitron.fallback and tarteaucitron.getElemAttr.
const REGISTRY = 'window.tarteaucitron.services.youtube = {' +
    ' key: "youtube", type: "video", name: "YouTube", needConsent: true,' +
    ' cookies: ["VISITOR_INFO1_LIVE"], js: function() {' +
    '   tarteaucitron.fallback(["youtube_player"], function(x) {' +
    '     var id = tarteaucitron.getElemAttr(x, "videoID"),' +
    '         w = tarteaucitron.getElemAttr(x, "width"),' +
    '         h = tarteaucitron.getElemAttr(x, "height");' +
    '     return "<iframe title=\\"Youtube iframe\\" width=\\"" + w +' +
    '       "\\" height=\\"" + h + "\\" src=\\"//www.youtube-nocookie.com/embed/" +' +
    '       id + "\\"></iframe>";' +
    '   });' +
    ' } };' +
    'window.tarteaucitron.services.twitterembed = {' +
    ' key: "twitterembed", type: "social", name: "Twitter", js: function() {' +
    '   tarteaucitron.addScript("https://platform.twitter.com/widgets.js");' +
    ' } };' +
    'window.tarteaucitron.services.googleads = {' +
    ' key: "googleads", type: "ads", name: "Google Ads", js: function() {' +
    '   window.adsLaunched = true;' +
    ' } };' +
    'window.tarteaucitron.services.xiti = {' +
    ' key: "xiti", type: "analytic", name: "AT Internet", js: function() {' +
    '   window.analyticsLaunched = true;' +
    ' } };' +
    'window.tarteaucitron.services.disqus = {' +
    ' key: "disqus", type: "comment", name: "Disqus", js: function() {' +
    '   window.commentsLaunched = true;' +
    ' } };';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('tarteaucitron-reject.js');
    unblock = resources.get('tarteaucitron-reject-unblock.js');
});

const boot = (which, options = {}) => runDom(
    which, options.url || URL, options.html || PAGE,
    w => {
        w.dataLayer = [];
        w.uetq = [];
        w.__events = [];
        const watch = [
            'youtube_consentModeOk', 'youtube_consentModeKo',
            'twitterembed_consentModeOk', 'googleads_consentModeKo',
            'xiti_consentModeKo', 'disqus_consentModeKo',
            'tac.root_available', 'tac.consent_updated', 'tac_consent_update',
        ];
        for ( const name of watch ) {
            w.document.addEventListener(name, ( ) => { w.__events.push(name); });
        }
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

// The registry a page loaded itself, before pushing its services.
const withRegistry = (which, options = {}) => {
    const w = boot(which, options);
    w.eval(REGISTRY);
    return w;
};

const record = w => cookies(w).get('tarteaucitron');

// Their registry request answering - onload after the definitions landed, or
// onerror where it never came.
const registryNode = w => [ ...w.document.querySelectorAll('script[src]') ]
    .find(node => node.id === 'tarteaucitronServices');
const answerRegistry = (w, how = 'onload') => { registryNode(w)[how](); };
const entries = text => String(text).split('!').filter(Boolean).sort();

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('tarteaucitron-reject', ( ) => {
    // Theirs puts no _push on the job array, so neither do we: the native one
    // is held in a closure. The replacement still appends and reports a length.
    it('keeps no _push on their job array', ( ) => {
        const w = boot(reject);
        const job = w.tarteaucitron.job;
        assert.ok(Array.isArray(job), 'no job array');
        assert.equal(Object.prototype.hasOwnProperty.call(job, '_push'), false,
            '_push is hung off the job array');
        const seen = [];
        for ( const key in job ) { seen.push(key); }
        assert.equal(seen.includes('_push'), false, 'for..in yields _push');
        const before = job.length;
        const out = job.push('youtube');
        assert.ok(job.length >= before, 'push dropped entries');
        assert.equal(out, job.length, 'push did not report the new length');
        assert.equal(job.indexOf('youtube') !== -1, true, 'youtube not queued');
    });

    it('writes their refusal in their own cookie shape', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.job.push('googleads');
        assert.equal(record(w), '!youtube=false!googleads=false');
    });

    it('refuses whatever the loader had already queued', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.eval('window.tarteaucitron = { job: ["xiti", "googleads"] };');
            },
        });
        assert.equal(record(w), '!xiti=false!googleads=false');
        assert.deepEqual({ ...w.tarteaucitron.state },
            { xiti: false, googleads: false });
    });

    it('rewrites an entry rather than repeating it, as theirs does', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie = 'tarteaucitron=!youtube=true; path=/';
            },
        });
        w.tarteaucitron.job.push('youtube');
        assert.equal(record(w), '!youtube=false');
    });

    it('takes the cookie name from the page configuration', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.init({ cookieName: 'monChoix' });
        w.tarteaucitron.job.push('youtube');
        assert.equal(cookies(w).get('monChoix'), '!youtube=false');
        assert.equal(record(w), undefined);
    });

    it('keeps their defaults where the page sets nothing', ( ) => {
        const parameters = boot(reject).tarteaucitron.parameters;
        assert.equal(parameters.cookieName, 'tarteaucitron');
        assert.equal(parameters.highPrivacy, true);
        assert.equal(parameters.serviceDefaultState, 'wait');
        assert.equal(parameters.hashtag, '#tarteaucitron');
    });

    it('lets the page win over a default, by hasOwnProperty as theirs does', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.init({ highPrivacy: false, privacyUrl: 'https://x/p' });
        assert.equal(w.tarteaucitron.parameters.highPrivacy, false);
        assert.equal(w.tarteaucitron.parameters.privacyUrl, 'https://x/p');
        // And the ones it did not name are still theirs.
        assert.equal(w.tarteaucitron.parameters.cookieName, 'tarteaucitron');
    });

    it('fires their per-service event at the document', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('googleads');
        assert.ok(w.__events.includes('googleads_consentModeKo'));
    });

    it('denies consent mode for Google and Bing', ( ) => {
        const w = boot(reject);
        // Compared through JSON: these were built in the page's realm, so
        // deepEqual holds them not reference-equal to ones built here.
        assert.deepEqual(JSON.parse(JSON.stringify(w.dataLayer[0])), {
            0: 'consent', 1: 'default', 2: {
                ad_storage: 'denied', analytics_storage: 'denied',
                ad_user_data: 'denied', ad_personalization: 'denied',
                wait_for_update: 800,
            },
        });
        assert.deepEqual(JSON.parse(JSON.stringify(w.dataLayer[1])), {
            0: 'consent', 1: 'update', 2: {
                ad_storage: 'denied', analytics_storage: 'denied',
                ad_user_data: 'denied', ad_personalization: 'denied',
            },
        });
        assert.deepEqual(JSON.parse(JSON.stringify([ ...w.uetq ])), [
            'consent', 'default', { ad_storage: 'denied' },
            'consent', 'update', { ad_storage: 'denied' },
        ]);
    });

    it('pushes consent mode as an arguments object, as theirs does', ( ) => {
        // Measured on their own file: Object.keys "0","1","2" and not an
        // array. Tag Manager reads a consent command out of that shape, and
        // an array only looks the same under indexing - a denial pushed as
        // one can be passed over.
        const w = boot(reject);
        assert.equal(w.Array.isArray(w.dataLayer[0]), false);
        assert.deepEqual(Object.keys(w.dataLayer[0]), [ '0', '1', '2' ]);
        assert.equal(w.dataLayer[0][0], 'consent');
        assert.equal(w.dataLayer[0].length, 3);
        // And no window.gtag invented, which theirs does not define either.
        assert.equal(typeof w.gtag, 'undefined');
    });

    // Their load step fires tac.root_available at the WINDOW, and their own
    // glue listens for it there. A document listener hears nothing of it.
    it('fires tac.root_available at the window once the page has loaded', async ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.__win = [];
                ww.addEventListener('tac.root_available', ( ) => {
                    ww.__win.push(ww.document.getElementById('tarteaucitronRoot') !== null);
                });
            },
        });
        assert.deepEqual([ ...w.__win ], [], 'not before load');
        w.tarteaucitron.job.push('googleads');
        await settle(50);
        assert.deepEqual([ ...w.__win ], [ true ], 'once, with the root there');
        assert.equal(w.__events.includes('tac.root_available'), false, 'not at the document');
        // Theirs sends this with a cookie write, which a refusal made.
        assert.ok(w.__events.includes('tac.consent_updated'));
    });

    it('says nothing was updated where nothing was written', async ( ) => {
        const w = boot(reject);
        await settle(50);
        assert.equal(w.__events.includes('tac.consent_updated'), false);
    });

    // tac_consent_update is a dataLayer event name in theirs, never a DOM one.
    it('dispatches no tac_consent_update event of its own invention', async ( ) => {
        const w = boot(reject);
        await settle(50);
        assert.equal(w.__events.includes('tac_consent_update'), false);
    });

    it('launches nothing, even with their registry present', async ( ) => {
        const w = withRegistry(reject);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.job.push('googleads');
        await settle(40);
        assert.equal(w.document.querySelector('.youtube_player').innerHTML, '');
        assert.equal(w.adsLaunched, undefined);
        assert.equal(w.tarteaucitron.launch.youtube, false);
    });

    it('asks for no services bundle', async ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        await settle(40);
        const srcs = [ ...w.document.querySelectorAll('script[src]') ]
            .map(node => node.src);
        assert.equal(srcs.some(src => src.includes('services')), false);
    });

    it('builds no banner and leaves the embed as the page wrote it', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        // No banner, no alert, no "click to allow" box over the embed.
        assert.equal(w.document.getElementById('tarteaucitronAlertBig'), null);
        assert.equal(w.document.getElementById('tarteaucitronAlertSmall'), null);
        assert.equal(w.document.querySelector('.tac_activate'), null);
        assert.equal(w.document.querySelector('.youtube_player').innerHTML, '');
    });

    it('puts an empty hidden root up, so their event is not a lie', async ( ) => {
        // tac.root_available means the markup is there to reach, and pages
        // hook it to put their own button inside the root. One empty
        // container is not a banner, and it keeps a page's handler from
        // throwing on a null.
        const w = boot(reject);
        await settle(50);
        const root = w.document.getElementById('tarteaucitronRoot');
        assert.notEqual(root, null);
        assert.equal(root.children.length, 0);
        assert.equal(root.style.display, 'none');
    });

    it('leaves a root the page already had alone', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.eval('var r = document.createElement("div");' +
                    'r.id = "tarteaucitronRoot"; r.dataset.mine = "1";' +
                    'document.body.appendChild(r);');
            },
        });
        const roots = w.document.querySelectorAll('#tarteaucitronRoot');
        assert.equal(roots.length, 1);
        assert.equal(roots[0].dataset.mine, '1');
    });

    it('feeds a job list through rather than letting it replace the live one', ( ) => {
        // A page that assigns instead of pushing would otherwise replace the
        // live list with a plain array and nothing would be decided at all.
        const w = boot(reject);
        w.tarteaucitron.job = [ 'googleads', 'xiti' ];
        assert.equal(record(w), '!googleads=false!xiti=false');
        assert.equal(typeof w.tarteaucitron.job.push, 'function');
        // Was `job._push === (undefined || job._push)` until 1.2.7, which is
        // X === X and could not fail: _push was taken off the array in 1.2.7
        // and this said nothing either way. Theirs keeps nothing beside push.
        assert.equal(w.tarteaucitron.job._push, undefined);
    });

    // Their README's line for every service assigns the list to itself. Fed
    // through its own push, the live list grew as it was walked: a page's
    // second service took 12s and 1.3GB to a RangeError, and every push
    // after it threw.
    it('takes their own idiom, the list assigned to itself', ( ) => {
        const w = boot(reject);
        const started = Date.now();
        for ( const key of [ 'youtube', 'googleads', 'xiti' ] ) {
            w.eval('(tarteaucitron.job = tarteaucitron.job || []).push("' +
                key + '");');
        }
        assert.ok(Date.now() - started < 2000, 'at once');
        assert.deepEqual([ ...w.tarteaucitron.job ],
            [ 'youtube', 'googleads', 'xiti' ]);
        assert.deepEqual(entries(record(w)),
            [ 'googleads=false', 'xiti=false', 'youtube=false' ]);
    });

    // Theirs: if (tarteaucitron.job.indexOf(id) === -1) { push; addService }.
    it('skips a service already listed, as their push does', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.job.push('youtube', 'googleads');
        assert.deepEqual([ ...w.tarteaucitron.job ], [ 'youtube', 'googleads' ]);
        assert.equal(
            w.__events.filter(name => name === 'youtube_consentModeKo').length,
            1, 'told once'
        );
    });

    it('keeps listing what the page had queued, and skips it again', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.eval('window.tarteaucitron = { job: ["xiti", "googleads"] };');
            },
        });
        assert.deepEqual([ ...w.tarteaucitron.job ], [ 'xiti', 'googleads' ]);
        const told = w.__events.length;
        w.tarteaucitron.job.push('xiti');
        assert.equal(w.__events.length, told);
        assert.deepEqual([ ...w.tarteaucitron.job ], [ 'xiti', 'googleads' ]);
    });

    it('honours their own expiry globals', ( ) => {
        // Theirs reads tarteaucitronForceExpire in days, or in hours when
        // tarteaucitronExpireInDay is false, and only below its own ceilings
        // of 365 days and 8760 hours. document.cookie does not report an
        // expiry, so this reads the jar.
        const DAY = 86400000;
        const expiryOf = (before, key) => {
            const dom = runDom(reject, URL, PAGE, before);
            dom.window.tarteaucitron.job.push(key || 'googleads');
            const [ cookie ] = cookiesInJar(dom, URL, 'tarteaucitron');
            assert.notEqual(cookie, undefined);
            return cookie.expires.getTime() - Date.now();
        };
        const near = (got, days) => Math.abs(got - days * DAY) < 2 * DAY;

        // Nothing set: their ceiling.
        assert.ok(near(expiryOf(( ) => {}), 365));
        // Days.
        assert.ok(near(expiryOf(w => { w.tarteaucitronForceExpire = 30; }), 30));
        // Hours, where they say hours.
        assert.ok(near(expiryOf(w => {
            w.tarteaucitronForceExpire = 48;
            w.tarteaucitronExpireInDay = false;
        }), 2));
        // Past their own ceiling falls back rather than honouring it.
        assert.ok(near(expiryOf(w => {
            w.tarteaucitronForceExpire = 99999;
        }), 365));
        // And a page parameter, which the self-hosted deployment sets.
        const dom = runDom(reject, URL, PAGE);
        dom.window.tarteaucitron.init({ expireindays: 7 });
        dom.window.tarteaucitron.job.push('googleads');
        const [ cookie ] = cookiesInJar(dom, URL, 'tarteaucitron');
        assert.ok(near(cookie.expires.getTime() - Date.now(), 7));
    });

    it('sends no beacon and keeps their reporting shape inert', ( ) => {
        const sent = [];
        const w = boot(reject, {
            before: ww => {
                ww.navigator.sendBeacon = url => { sent.push(url); return true; };
            },
        });
        w.tarteaucitron.pro('!youtube=engage');
        w.tarteaucitron.proPing();
        assert.deepEqual(sent, []);
        assert.equal(w.tarteaucitron.proTemp, '');
        assert.equal(w.tarteaucitron.uuid, '');
    });

    it('never asks for a reload, because nothing launched', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.userInterface.respondAll(false);
        assert.equal(w.tarteaucitron.reloadThePage, false);
    });

    it('answers their own cookie reader', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        assert.equal(w.tarteaucitron.cookie.read(), '!youtube=false');
        w.tarteaucitron.cookie.create('vimeo', 'false');
        assert.equal(w.tarteaucitron.cookie.read(), '!youtube=false!vimeo=false');
    });

    it('answers any language key rather than throwing', ( ) => {
        const w = boot(reject);
        assert.equal(w.tarteaucitron.lang.reload, '');
        assert.equal(w.tarteaucitron.lang.somethingNobodyPinned, '');
    });

    it('does not answer a language key where a function belongs', ( ) => {
        // An '' for hasOwnProperty or toString hands a caller a string where
        // it called a function.
        const lang = boot(reject).tarteaucitron.lang;
        assert.equal(typeof lang.hasOwnProperty, 'function');
        assert.equal(typeof lang.toString, 'function');
        assert.equal(lang.hasOwnProperty('reload'), true);
        assert.equal(lang.hasOwnProperty('neverPinned'), false);
    });

    it('invents no type for a service it has never heard of', ( ) => {
        // A record of this resource's own making must stay distinguishable
        // from a real definition, or a registry arriving later could not move
        // the decision.
        const w = boot(reject);
        w.tarteaucitron.job.push('somethingCustom');
        assert.equal(w.tarteaucitron.services.somethingCustom.type, '');
        assert.equal(w.tarteaucitron.services.somethingCustom.key,
            'somethingCustom');
    });

    it('keeps what the page put on tarteaucitron.user', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.eval('window.tarteaucitron = { user: { gtagUa: "G-X" } };');
            },
        });
        assert.equal(w.tarteaucitron.user.gtagUa, 'G-X');
    });

    it('rewrites a dotted key without wiping its neighbour', ( ) => {
        // A tenant defines its own service names, and the key goes into a
        // pattern: an unescaped dot matches any character.
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie =
                    'tarteaucitron=!adxplayer=true!ad.player=true; path=/';
            },
        });
        w.tarteaucitron.job.push('ad.player');
        assert.equal(record(w), '!adxplayer=true!ad.player=false');
    });

    it('ignores a service name that is not one', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('<img src=x>');
        w.tarteaucitron.job.push('');
        w.tarteaucitron.job.push(null);
        assert.equal(record(w), undefined);
    });

    it('stands down on a second evaluation', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.job.push('youtube');
        const job = w.tarteaucitron.job;
        const entries = w.dataLayer.length;
        const events = w.__events.length;
        w.eval(reject);
        assert.equal(w.tarteaucitron.job, job);
        assert.equal(record(w), '!youtube=false');
        // And it says nothing twice: a second consent-mode default or a
        // second tac.root_available is a page told the same thing twice.
        assert.equal(w.dataLayer.length, entries);
        assert.equal(w.__events.length, events);
    });

    it('announces what went in', ( ) => {
        let out;
        const w = runDom(reject, URL, PAGE, ww => { out = lines(ww); });
        w.window.tarteaucitron.job.push('googleads');
        assert.equal(out.length, 1);
        assert.ok(out[0].startsWith(
            '[consent-rr] tarteaucitron-reject ' + versions.tarteaucitron));
        assert.ok(out[0].includes(' banner=none reload=no beacon=none'));
    });
});

/******************************************************************************/

// Their own DNT read, and their own switch for it:
//
//   isDNTRequested = (navigator.doNotTrack === "1" ||
//       navigator.doNotTrack === "yes" || navigator.msDoNotTrack === "1" ||
//       window.doNotTrack === "1")
//   } else if ( !isResponded && isDNTRequested &&
//       tarteaucitron.handleBrowserDNTRequest ) {
//       tarteaucitron.cookie.create(service.key, 'false');
describe('tarteaucitron, their do-not-track switch', ( ) => {
    const withDnt = (which, value, flag, which2) => {
        const w = withRegistry(which, {
            before: ww => {
                if ( value === null ) { return; }
                const name = value === 'ms' ? 'msDoNotTrack' : 'doNotTrack';
                Object.defineProperty(ww.navigator, name, {
                    value: value === 'ms' ? '1' : value,
                    configurable: true,
                });
            },
        });
        w.tarteaucitron.init({ handleBrowserDNTRequest: flag });
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.job.push('eulerian');
        // eulerian is a tenant's own, not in the registry: held until it
        // answers. Where nothing is allowed nothing was asked for.
        if ( registryNode(w) !== undefined ) { answerRegistry(w); }
        void which2;
        return w;
    };

    it('consents to video where their switch is off, header or not', ( ) => {
        for ( const value of [ null, '1', 'yes' ] ) {
            const w = withDnt(unblock, value, false);
            assert.equal(
                record(w), '!youtube=true!eulerian=false', 'dnt=' + value
            );
        }
    });

    it('consents to nothing where their switch is on and the header is sent', ( ) => {
        for ( const value of [ '1', 'yes', 'ms' ] ) {
            const w = withDnt(unblock, value, true);
            assert.equal(
                record(w), '!youtube=false!eulerian=false', 'dnt=' + value
            );
        }
    });

    it('still consents to video where the header is absent', ( ) => {
        const w = withDnt(unblock, null, true);
        assert.equal(record(w), '!youtube=true!eulerian=false');
    });

    // Theirs is a boolean off their parameters, assigned inside init - a page
    // reading it must not find a function here, which is always truthy.
    it('exposes their flag as the boolean theirs is', ( ) => {
        const w = boot(unblock);
        assert.equal(w.tarteaucitron.handleBrowserDNTRequest, false);
        w.tarteaucitron.init({ handleBrowserDNTRequest: true });
        assert.equal(w.tarteaucitron.handleBrowserDNTRequest, true);
        w.tarteaucitron.init({ handleBrowserDNTRequest: false });
        assert.equal(w.tarteaucitron.handleBrowserDNTRequest, false);
    });

    // A refusal is a refusal either way: their switch cannot make it weaker.
    it('changes nothing for the plain refusal', ( ) => {
        const w = withDnt(reject, '1', true);
        assert.equal(record(w), '!youtube=false!eulerian=false');
    });
});

/******************************************************************************/

describe('tarteaucitron-reject-unblock', ( ) => {
    it('consents to video and social, and refuses the rest', ( ) => {
        const w = withRegistry(unblock);
        for ( const key of [
            'youtube', 'twitterembed', 'googleads', 'xiti', 'disqus',
        ] ) {
            w.tarteaucitron.job.push(key);
        }
        assert.deepEqual({ ...w.tarteaucitron.state }, {
            youtube: true, twitterembed: true,
            googleads: false, xiti: false, disqus: false,
        });
        assert.equal(record(w),
            '!youtube=true!twitterembed=true!googleads=false!xiti=false' +
            '!disqus=false');
    });

    it('starts a consented service through their own launcher', async ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('youtube');
        await settle(40);
        const built = w.document.querySelector('.youtube_player').innerHTML;
        assert.match(built, /<iframe/);
        assert.match(built, /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);
        assert.match(built, /width="560"/);
    });

    it('lets a social launcher fetch its own widget code', async ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('twitterembed');
        await settle(40);
        const srcs = [ ...w.document.querySelectorAll('script[src]') ]
            .map(node => node.src);
        assert.ok(srcs.some(src => src.includes('platform.twitter.com')));
    });

    it('never starts an ad or analytics service', async ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('googleads');
        w.tarteaucitron.job.push('xiti');
        await settle(40);
        assert.equal(w.adsLaunched, undefined);
        assert.equal(w.analyticsLaunched, undefined);
        assert.ok(w.__events.includes('googleads_consentModeKo'));
        assert.ok(w.__events.includes('xiti_consentModeKo'));
    });

    it('leaves consent mode denied, whatever the embeds do', ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('youtube');
        assert.deepEqual(JSON.parse(JSON.stringify(w.dataLayer[1])), {
            0: 'consent', 1: 'update', 2: {
                ad_storage: 'denied', analytics_storage: 'denied',
                ad_user_data: 'denied', ad_personalization: 'denied',
            },
        });
    });

    it('fires the Ok event for what it consented to', ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('youtube');
        assert.ok(w.__events.includes('youtube_consentModeOk'));
        assert.equal(w.__events.includes('youtube_consentModeKo'), false);
    });

    it('holds what it cannot yet place at wait, and asks for their registry', async ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        await settle(40);
        // Their own undecided status, and nothing said: a Ko now would be
        // taken back by an Ok when the registry lands.
        assert.equal(record(w), '!youtube=wait');
        assert.equal(w.tarteaucitron.state.youtube, undefined);
        assert.equal(w.__events.includes('youtube_consentModeKo'), false);
        const srcs = [ ...w.document.querySelectorAll('script[src]') ]
            .map(node => node.src);
        assert.ok(srcs.some(
            src => src === 'https://cdn.tarteaucitron.io/tarteaucitron.services.min.js'
        ), srcs.join(' '));
    });

    it('decides once their registry answers, with no Ko taken back', async ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.job.push('googleads');
        await settle(20);
        assert.equal(record(w), '!youtube=wait!googleads=wait');
        // What the bundle arriving looks like: the definitions, then onload.
        w.eval(REGISTRY);
        answerRegistry(w);
        await settle(40);
        assert.equal(record(w), '!youtube=true!googleads=false');
        assert.equal(w.__events.includes('youtube_consentModeKo'), false);
        assert.ok(w.__events.includes('youtube_consentModeOk'));
        assert.ok(w.__events.includes('googleads_consentModeKo'));
        assert.match(
            w.document.querySelector('.youtube_player').innerHTML, /<iframe/);
    });

    it('asks for their registry once, not per service', async ( ) => {
        const w = boot(unblock);
        for ( const key of [ 'youtube', 'vimeo', 'googleads' ] ) {
            w.tarteaucitron.job.push(key);
        }
        await settle(40);
        const asked = [ ...w.document.querySelectorAll('script[src]') ]
            .filter(node => node.src.includes('tarteaucitron.services'));
        assert.equal(asked.length, 1);
    });

    it('reconsiders a service the site defines after it', async ( ) => {
        // The self-hosted case: a site's own services file can land after
        // this one, and a custom video service should not stay refused just
        // because it was late.
        const w = boot(unblock);
        w.tarteaucitron.job.push('maVideo');
        await settle(20);
        answerRegistry(w);
        assert.equal(record(w), '!maVideo=false');
        w.tarteaucitron.addService('maVideo', {
            key: 'maVideo', type: 'video', name: 'Ma video',
            js: ( ) => { w.maVideoLaunched = true; },
        });
        await settle(20);
        assert.equal(record(w), '!maVideo=true');
        assert.equal(w.maVideoLaunched, true);
    });

    it('asks for nothing when their registry is already there', async ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('youtube');
        await settle(40);
        const asked = [ ...w.document.querySelectorAll('script[src]') ]
            .filter(node => node.src.includes('tarteaucitron.services'));
        assert.deepEqual(asked, []);
    });

    it('will not let a page argue an ad service into a yes', ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('googleads');
        w.tarteaucitron.userInterface.respondAll(true);
        w.tarteaucitron.setConsent('googleads', true);
        assert.equal(w.tarteaucitron.state.googleads, false);
        assert.equal(w.adsLaunched, undefined);
    });

    it('names the types it consented to in the console line', ( ) => {
        let out;
        const w = runDom(unblock, URL, PAGE, ww => { out = lines(ww); });
        w.window.eval(REGISTRY);
        w.window.tarteaucitron.job.push('youtube');
        assert.ok(out[0].includes(' types=video+social'), out[0]);
    });
});

/******************************************************************************/

describe('tarteaucitron-reject-unblock, against a real record', ( ) => {
    // A visitor's own cookie from a site running 1.35.0, having chosen the
    // videos and the social embeds. Eleven of the sixteen are in their public
    // bundle; the other five are that tenant's own, and are refused here
    // because an unknown type is refused.
    const REAL = '!eulerian=false!locala=false!kword=false!doubleclick=false' +
        '!criteo=false!azerion=false!amazondsp=false!adform=false' +
        '!brevonotification=false!acast=false!youtube=true!vimeo=true' +
        '!dailymotion=true!facebook=true!instagram=true!twitterembed=true';

    // The types their own bundle gives the ones it carries.
    const TYPES = {
        eulerian: 'analytic', doubleclick: 'ads', criteo: 'ads',
        adform: 'ads', acast: 'video', youtube: 'video', vimeo: 'video',
        dailymotion: 'video', facebook: 'social', instagram: 'social',
        twitterembed: 'social',
    };
    const ORDER = [
        'eulerian', 'locala', 'kword', 'doubleclick', 'criteo', 'azerion',
        'amazondsp', 'adform', 'brevonotification', 'acast', 'youtube',
        'vimeo', 'dailymotion', 'facebook', 'instagram', 'twitterembed',
    ];

    it('writes the same record a real visitor ended up with', ( ) => {
        const w = boot(unblock);
        w.eval('window.__types = ' + JSON.stringify(TYPES) + ';' +
            'for (var key in window.__types) {' +
            ' window.tarteaucitron.services[key] = { key: key,' +
            '  type: window.__types[key], name: key, js: function() {} }; }');
        for ( const key of ORDER ) { w.tarteaucitron.job.push(key); }
        answerRegistry(w);
        // Entry for entry. The five the registry does not carry are decided
        // when it answers, and a rewrite moves an entry to the end - as
        // their writer does - so the order is not the reader's.
        assert.deepEqual(entries(record(w)), entries(REAL));
    });

    it('refuses acast, which two of their bundles type differently', ( ) => {
        // info.gouv.fr's own build says type "other" and their CDN bundle
        // says "video" for the same key, and the record from that page
        // refuses it. Replacing a site's build takes its typings with it, so
        // the registry this falls back to must not be the more permissive of
        // the two.
        const w = boot(unblock);
        w.eval('window.tarteaucitron.services.acast = { key: "acast",' +
            ' type: "video", name: "Acast", js: function() {' +
            '  window.acastLaunched = true; } };');
        w.tarteaucitron.job.push('acast');
        assert.equal(w.tarteaucitron.state.acast, false);
        assert.equal(w.acastLaunched, undefined);
        assert.equal(record(w), '!acast=false');
    });

    it('refuses acast pushed before their registry arrives', async ( ) => {
        // The usual order with the site's build replaced: the push comes
        // first, the type is unknown, and the key waits in pending. Their CDN
        // registry then types it "video" - and reconsidering it must still
        // honour the exception, not just the type.
        const w = boot(unblock);
        w.tarteaucitron.job.push('acast');
        await settle(20);
        assert.equal(record(w), '!acast=false');
        w.eval('window.tarteaucitron.services.acast = { key: "acast",' +
            ' type: "video", name: "Acast", js: function() {' +
            '  window.acastLaunched = true; } };');
        const node = [ ...w.document.querySelectorAll('script[src]') ]
            .find(script => script.src.includes('tarteaucitron.services'));
        node.onload();
        await settle(40);
        assert.equal(w.tarteaucitron.state.acast, false);
        assert.equal(w.acastLaunched, undefined);
        assert.equal(record(w), '!acast=false');
    });

    it('refuses acast defined late through addService', async ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('acast');
        await settle(20);
        w.eval('window.tarteaucitron.addService("acast", { key: "acast",' +
            ' type: "video", name: "Acast", js: function() {' +
            '  window.acastLaunched = true; } });');
        await settle(20);
        assert.equal(w.tarteaucitron.state.acast, false);
        assert.equal(w.acastLaunched, undefined);
        assert.equal(record(w), '!acast=false');
    });

    it('refuses it under either of their two typings', ( ) => {
        for ( const type of [ 'video', 'other' ] ) {
            const w = boot(unblock);
            w.eval('window.tarteaucitron.services.acast = { key: "acast",' +
                ' type: "' + type + '", name: "Acast", js: function() {} };');
            w.tarteaucitron.job.push('acast');
            assert.equal(w.tarteaucitron.state.acast, false, type);
        }
    });

    it('refuses a service their bundle does not carry at all', ( ) => {
        // Five of the sixteen are that tenant's own. An unknown type is
        // refused, so a tenant's private ad service cannot ride in on the
        // video exception.
        const w = boot(unblock);
        for ( const key of [ 'locala', 'kword', 'azerion' ] ) {
            w.tarteaucitron.job.push(key);
        }
        answerRegistry(w);
        assert.equal(record(w), '!locala=false!kword=false!azerion=false');
    });

    it('keeps a page\'s own no for a held service when their registry lands', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.setConsent('youtube', false);
        w.eval(REGISTRY);
        answerRegistry(w);
        assert.equal(record(w), '!youtube=false');
        assert.equal(w.__events.includes('youtube_consentModeOk'), false);
    });

    it('keeps a page\'s own no through their respondAll, as a Refuse all link calls it', ( ) => {
        const w = withRegistry(unblock);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.setConsent('youtube', false);
        // Consented on the push, before the page said no: that one Ok stands.
        const oks = ( ) => w.__events.filter(n => n === 'youtube_consentModeOk').length;
        assert.equal(oks(), 1);
        w.tarteaucitron.userInterface.respondAll(false);
        assert.equal(record(w), '!youtube=false');
        assert.equal(w.tarteaucitron.state.youtube, false);
        assert.equal(oks(), 1);
    });

    it('takes a page\'s own yes after its no, answered by type', ( ) => {
        for ( const yes of [
            w => w.tarteaucitron.setConsent('youtube', true),
            w => w.tarteaucitron.userInterface.respondAll(true),
        ] ) {
            const w = withRegistry(unblock);
            w.tarteaucitron.job.push('youtube', 'googleads');
            w.tarteaucitron.setConsent('youtube', false);
            w.tarteaucitron.setConsent('googleads', false);
            yes(w);
            assert.equal(w.tarteaucitron.state.youtube, true);
            assert.equal(w.tarteaucitron.state.googleads, false);
        }
    });

    it('keeps holding where a page says yes to a held service', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        w.tarteaucitron.setConsent('youtube', true);
        assert.equal(record(w), '!youtube=wait');
        assert.equal(w.__events.includes('youtube_consentModeKo'), false);
    });

    it('refuses everything it held where their registry fails', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        answerRegistry(w, 'onerror');
        assert.equal(record(w), '!youtube=false');
        assert.ok(w.__events.includes('youtube_consentModeKo'));
    });

    it('holds nothing once their registry has answered', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        answerRegistry(w);
        w.tarteaucitron.job.push('maVideo');
        assert.equal(record(w), '!youtube=false!maVideo=false');
    });

    it('refuses at once what is refused by name, rather than holding it', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('gcmsecurity');
        assert.equal(record(w), '!gcmsecurity=false');
    });

    it('asks for their registry without the page address', ( ) => {
        const w = boot(unblock);
        w.tarteaucitron.job.push('youtube');
        assert.equal(registryNode(w).getAttribute('referrerpolicy'), 'no-referrer');
    });
});

/******************************************************************************/

describe('tarteaucitron, their own helpers', ( ) => {
    it('reads an attribute their way: data- first, then bare', ( ) => {
        const w = boot(reject);
        const node = w.document.querySelector('.youtube_player');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'videoID'), 'aaaaaaaaaaa');
        node.setAttribute('poster', 'bare');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'poster'), 'bare');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'nothing'), '');
    });

    it('escapes what it returns, so a launcher cannot be handed markup', async ( ) => {
        // Reported against Brave's copy: their YouTube launcher builds
        // '<iframe title="' + getElemAttr(x, 'title') + '"', fallback
        // assigns that to innerHTML, and a page that lets a visitor post
        // class and data-* (DOMPurify's default does) became script.
        const w = boot(unblock);
        const node = w.document.querySelector('.youtube_player');
        const payload = 'x" onload="window.pwned = 1" data-y="';
        node.setAttribute('data-title', payload);
        w.eval('window.tarteaucitron.services.titled = {' +
            ' key: "titled", type: "video", name: "Titled", js: function() {' +
            '   tarteaucitron.fallback(["youtube_player"], function(x) {' +
            '     return "<iframe title=\\"" + tarteaucitron.getElemAttr(x, "title") +' +
            '       "\\" src=\\"//www.youtube-nocookie.com/embed/" +' +
            '       tarteaucitron.getElemAttr(x, "videoID") + "\\"></iframe>";' +
            '   });' +
            ' } };');
        w.tarteaucitron.job.push('titled');
        await settle(40);
        const frame = node.querySelector('iframe');
        assert.notEqual(frame, null);
        assert.equal(frame.hasAttribute('onload'), false);
        assert.equal(frame.hasAttribute('data-y'), false);
        assert.equal(frame.getAttribute('title'), payload);
        assert.equal(w.pwned, undefined);
    });

    it('escapes all five characters, in getElemAttr and fixSelfXSS, as theirs', ( ) => {
        const w = boot(reject);
        const node = w.document.querySelector('.youtube_player');
        node.setAttribute('data-title', '&<>"\'');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'title'), '&amp;&lt;&gt;&quot;&#039;');
        assert.equal(w.tarteaucitron.fixSelfXSS('&<>"\''), '&amp;&lt;&gt;&quot;&#039;');
    });

    it('reads srcdoc only from the plain attribute, as theirs', ( ) => {
        const w = boot(reject);
        const node = w.document.querySelector('.youtube_player');
        node.setAttribute('data-srcdoc', '<script>window.pwned = 1</script>');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'srcdoc'), '');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'data-srcdoc'), '');
        node.setAttribute('srcdoc', '<b>x</b>');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'srcdoc'), '&lt;b&gt;x&lt;/b&gt;');
    });

    it('passes over an empty data- attribute to the bare one, as theirs', ( ) => {
        const w = boot(reject);
        const node = w.document.querySelector('.youtube_player');
        node.setAttribute('data-poster', '');
        node.setAttribute('poster', 'bare');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'poster'), 'bare');
    });

    it('answers a locale from their list, which a Facebook launcher puts in a url', ( ) => {
        const w = boot(reject);
        const speak = value => {
            Object.defineProperty(w.navigator, 'language', { value, configurable: true });
        };
        speak('en-US');
        assert.equal(w.tarteaucitron.getLocale(), 'en_US');
        speak('fr-CA');
        assert.equal(w.tarteaucitron.getLocale(), 'fr_FR');
        speak('el');
        assert.equal(w.tarteaucitron.getLocale(), 'el_EL');
        speak('ja-JP');
        assert.equal(w.tarteaucitron.getLocale(), 'en_US');
    });

    it('answers a language from their list only: forced, page, browser, then en', ( ) => {
        const w = boot(reject);
        const root = w.document.documentElement;
        const speak = value => {
            Object.defineProperty(w.navigator, 'language', { value, configurable: true });
        };
        speak('de-DE');
        root.setAttribute('lang', 'fr-FR');
        assert.equal(w.tarteaucitron.getLanguage(), 'fr');
        // Not on their list, as theirs compares it: the browser's instead.
        root.setAttribute('lang', 'FR');
        assert.equal(w.tarteaucitron.getLanguage(), 'de');
        // Markup in the page's lang never comes back.
        root.setAttribute('lang', '"><img src=x>');
        assert.equal(w.tarteaucitron.getLanguage(), 'de');
        w.tarteaucitronForceLanguage = 'it';
        assert.equal(w.tarteaucitron.getLanguage(), 'it');
        w.tarteaucitronForceLanguage = 'xx';
        assert.equal(w.tarteaucitron.getLanguage(), 'de');
        speak('xx-YY');
        assert.equal(w.tarteaucitron.getLanguage(), 'en');
    });

    it('sizes an embed from its attributes, as theirs, not its rendered box', ( ) => {
        // Their RumbleTalk launcher sizes its chat box from these; a
        // rendered size is 0 for the empty placeholder it fills.
        const w = boot(reject);
        const node = w.document.querySelector('.youtube_player');
        node.setAttribute('data-height', '500');
        assert.equal(w.tarteaucitron.getElemWidth(node), '560');
        assert.equal(w.tarteaucitron.getElemHeight(node), '500');
        node.removeAttribute('data-width');
        Object.defineProperty(node, 'clientWidth', { value: 320 });
        assert.equal(w.tarteaucitron.getElemWidth(node), 320);
    });

    it('refuses a url attribute that is not a url', ( ) => {
        const w = boot(reject);
        const node = w.document.querySelector('.tac_twitter');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'url'),
            'https://twitter.com/x/status/1');
        node.setAttribute('data-url', 'javascript:alert(1)');
        assert.equal(w.tarteaucitron.getElemAttr(node, 'url'), '');
    });

    it('calls the callback without loading where execute is false', ( ) => {
        // Theirs reads execute === false that way, and a launcher uses it to
        // do its own work without a fetch.
        const w = boot(reject);
        let called = 0;
        w.tarteaucitron.addScript('https://x.example/a.js', '',
            ( ) => { called += 1; }, false);
        assert.equal(called, 1);
        const srcs = [ ...w.document.querySelectorAll('script[src]') ]
            .map(node => node.src);
        assert.equal(srcs.some(src => src.includes('x.example')), false);
    });

    it('loads and keeps the callback where execute is not false', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.addScript('https://x.example/b.js', 'tacTest',
            ( ) => {});
        const node = w.document.getElementById('tacTest');
        assert.equal(node.src, 'https://x.example/b.js');
        assert.equal(typeof node.onload, 'function');
        assert.equal(node.async, true);
    });

    it('sizes the way theirs does', ( ) => {
        const size = boot(reject).tarteaucitron.getStyleSize;
        assert.equal(size('560'), '560px');
        assert.equal(size('50%'), '50%');
        assert.equal(size('20rem'), '20rem');
        assert.equal(size(null), 'auto');
        assert.equal(size('nonsense'), 'auto');
    });

    it('fills every matching element, and honours noInner', ( ) => {
        const w = boot(reject);
        w.tarteaucitron.fallback([ 'youtube_player' ], 'replaced');
        assert.equal(w.document.querySelector('.youtube_player').innerHTML,
            'replaced');
        let got = null;
        w.tarteaucitron.fallback([ 'youtube_player' ], node => {
            got = node.className;
            return 'ignored';
        }, true);
        assert.equal(got, 'youtube_player');
        // noInner means the callback got the element and nothing was written.
        assert.equal(w.document.querySelector('.youtube_player').innerHTML,
            'replaced');
    });
});

/******************************************************************************/

describe('filters, tarteaucitron', ( ) => {
    it('matches the hosted loader and a file anywhere', ( ) => {
        assert.match(filtersText,
            /^\|\|tarteaucitron\.io\/load\.js\$script,redirect=tarteaucitron-reject\.js$/m);
        assert.match(filtersText,
            /^\/tarteaucitron\.js\$script,redirect=tarteaucitron-reject\.js$/m);
        assert.match(filtersText,
            /tarteaucitron\\\.\[0-9a-f\]\{6,\}/);
    });

    it('never matches their services bundle, which unblock needs', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('!') === false && line !== '')
            .filter(line => line.includes('tarteaucitron'));
        for ( const rule of rules ) {
            assert.equal(rule.includes('services'), false, rule);
            assert.equal(rule.includes('lang'), false, rule);
        }
        // And the two file patterns are written so they cannot catch it.
        assert.equal(
            'tarteaucitron.services.min.js'.includes('tarteaucitron.js'), false);
        assert.equal(
            'tarteaucitron.services.min.js'.includes('tarteaucitron.min.js'),
            false);
    });

    it('says in the list why the bundle is left alone', ( ) => {
        assert.match(filtersText, /THEIR SERVICES BUNDLE AND LANGUAGE FILE ARE NOT MATCHED/);
        assert.match(filtersText, /THE RECORD IS ONE COOKIE/);
    });
});

/******************************************************************************/

// The page their own instructions give: the script and its job pushes in
// <head>, the player's placeholder in the body below. Theirs starts nothing
// until the window has loaded - their init hangs off the load event, and only
// there walks the job list - so a launcher finds its placeholder. This one
// started a consented service the moment it was pushed, from <head>, and the
// launcher's single querySelectorAll found nothing. A document that already
// holds the placeholder cannot show that; the tests above passed against it.
describe('tarteaucitron-reject-unblock, a job pushed from <head>', ( ) => {
    const open_ = (code, { push = 'youtube' } = {}) => new Promise(resolve => {
        const out = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', line => { out.push(String(line)); });
        const dom = new JSDOM('<!doctype html><html lang="fr"><head>' +
            '<script>' + code + '</script>' +
            '<script>' + REGISTRY +
            // When the launcher actually runs, said by the launcher.
            ' var js = tarteaucitron.services.youtube.js;' +
            ' tarteaucitron.services.youtube.js = function() {' +
            '  window.__startedAt = document.readyState;' +
            '  return js.apply(this, arguments); };' +
            (push !== '' ? ' tarteaucitron.job.push("' + push + '");' : '') +
            '</script>' +
            '</head><body>' +
            '<div class="youtube_player" data-videoID="aaaaaaaaaaa"' +
            ' data-width="560" data-height="315"></div>' +
            '</body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole,
        });
        const w = dom.window;
        w.addEventListener('load', ( ) => resolve({ w, out }));
    });

    it('starts the player once the page has loaded, and finds its placeholder', async ( ) => {
        const { w } = await open_(unblock);
        try {
            const built = w.document.querySelector('.youtube_player').innerHTML;
            assert.match(built, /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);
            // Decided at once, as before: the state, and the record.
            assert.equal(w.tarteaucitron.state.youtube, true);
            assert.match(record(w), /!youtube=true/);
        } finally {
            w.close();
        }
    });

    it('starts nothing before load, as theirs does not', async ( ) => {
        const { w } = await open_(unblock);
        try {
            assert.equal(w.__startedAt, 'complete');
        } finally {
            w.close();
        }
    });

    it('starts a service pushed after load at once', async ( ) => {
        const { w } = await open_(unblock, { push: '' });
        try {
            w.tarteaucitron.job.push('youtube');
            assert.match(w.document.querySelector('.youtube_player').innerHTML,
                /youtube-nocookie/);
        } finally {
            w.close();
        }
    });

    it('says on a second line what it started late', async ( ) => {
        const { w, out } = await open_(unblock);
        try {
            // Said at boot, before the page's own script pushed the job.
            assert.match(out[0], / launched=0 /);
            assert.deepEqual(out.slice(1), [
                '[consent-rr] tarteaucitron-reject-unblock ' +
                    versions.tarteaucitron + ' launched=1 deferred',
            ]);
        } finally {
            w.close();
        }
    });

    it('starts nothing at all under reject', async ( ) => {
        const { w, out } = await open_(reject);
        try {
            assert.equal(w.document.querySelector('.youtube_player').innerHTML, '');
            assert.equal(out.length, 1);
        } finally {
            w.close();
        }
    });
});

/******************************************************************************/

// The page as it arrives: the resource in <head> where their tag is, the
// page's own code and markup in the body below it.
describe('tarteaucitron, as a page meets it', ( ) => {
    const open = (code, head, body) => new Promise(resolve => {
        const dom = new JSDOM('<!doctype html><html lang="fr"><head>' +
            head + '<script>' + code + '</script></head><body>' + body +
            '</body></html>', { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        dom.window.addEventListener('load', ( ) => {
            setTimeout(( ) => resolve(dom), 250);
        });
    });

    it('builds the root under the body and tells a window listener in the body', async ( ) => {
        const dom = await open(reject, '', '<script>window.__heard = [];' +
            'window.addEventListener("tac.root_available", function() {' +
            ' __heard.push(!!document.getElementById("tarteaucitronRoot")); });' +
            '</script><p>x</p>');
        const w = dom.window;
        assert.deepEqual([ ...w.__heard ], [ true ]);
        assert.equal(w.document.getElementById('tarteaucitronRoot').parentNode,
            w.document.body);
    });

    it('fires <key>_added at the document for each service, after load', async ( ) => {
        const dom = await open(reject, '', '<script>window.__added = [];' +
            '[ "googleads_added", "xiti_added" ].forEach(function(n) {' +
            ' document.addEventListener(n, function() { __added.push(n); }); });' +
            'tarteaucitron.job.push("googleads");' +
            '</script>');
        const w = dom.window;
        assert.deepEqual([ ...w.__added ], [ 'googleads_added' ]);
        // One arriving after their load step is announced at once.
        w.eval('tarteaucitron.job.push("xiti");');
        assert.deepEqual([ ...w.__added ], [ 'googleads_added', 'xiti_added' ]);
        w.eval('tarteaucitron.job.push("xiti");');
        assert.equal(w.__added.length, 2, 'once per service');
    });

    it('tells Piano Analytics to opt out before its SDK loads', async ( ) => {
        const dom = await open(reject, '<script>window.pdl = { site: 42 };</script>', '');
        const pdl = JSON.parse(JSON.stringify(dom.window.pdl));
        assert.deepEqual(pdl, {
            site: 42,
            requireConsent: 'v2',
            consent: { products: [ 'PA' ], defaultPreset: { PA: 'opt-out' } },
        });
    });

    it('leaves Piano alone where the site turned their switch off', async ( ) => {
        const dom = await open(reject, '<script>window.tarteaucitron =' +
            ' { parameters: { pianoConsentMode: false } };</script>', '');
        assert.equal(dom.window.pdl, undefined);
    });

    it('tells Bing on its own switch, not Google\'s', async ( ) => {
        const google = await open(reject, '<script>window.tarteaucitron =' +
            ' { parameters: { googleConsentMode: false } };</script>', '');
        assert.equal(google.window.uetq.length, 6);
        assert.equal(google.window.dataLayer, undefined);
        const bing = await open(reject, '<script>window.tarteaucitron =' +
            ' { parameters: { bingConsentMode: false } };</script>', '');
        assert.equal(bing.window.uetq, undefined);
        assert.ok(bing.window.dataLayer.length > 0);
    });

    it('denies the signals of their consent-mode services, after the default', async ( ) => {
        const dom = await open(reject, '', '<script>tarteaucitron.job.push(' +
            '"gcmfunctionality", "gcmpersonalization", "gcmsecurity",' +
            ' "gcmadsuserdata");</script>');
        const commands = [ ...dom.window.dataLayer ]
            .filter(e => Object.prototype.toString.call(e) === '[object Arguments]')
            .map(e => JSON.parse(JSON.stringify([ ...e ])));
        assert.deepEqual(commands[0].slice(0, 2), [ 'consent', 'default' ]);
        const updates = commands.slice(1).map(c => c[2]);
        for ( const signal of [ 'functionality_storage', 'personalization_storage',
            'security_storage', 'ad_user_data', 'ad_personalization' ] ) {
            assert.ok(updates.some(u => u[signal] === 'denied'), signal);
        }
    });

    // A job queued before the resource runs is decided in the same pass as
    // the signals: its denied update must follow the default, not precede it.
    it('denies a queued consent-mode service after the default, not before', async ( ) => {
        const dom = await open(reject, '<script>window.tarteaucitron =' +
            ' { job: [ "gcmsecurity" ] };</script>', '');
        const commands = [ ...dom.window.dataLayer ]
            .filter(e => Object.prototype.toString.call(e) === '[object Arguments]')
            .map(e => JSON.parse(JSON.stringify([ ...e ])));
        assert.deepEqual(commands[0].slice(0, 2), [ 'consent', 'default' ]);
        assert.ok(commands.slice(1).some(c => c[2].security_storage === 'denied'));
    });

    it('reports authorised vendors to the dataLayer where the site asks', async ( ) => {
        const dom = await open(unblock, '<script>window.tarteaucitron =' +
            ' { parameters: { dataLayer: true } };</script>' +
            '<script>window.tarteaucitron.services = {};' + REGISTRY + '</script>',
            '<script>tarteaucitron.job.push("youtube", "googleads");</script>');
        const reports = [ ...dom.window.dataLayer ]
            .filter(e => e && e.event === 'tac_consent_update');
        assert.deepEqual(JSON.parse(JSON.stringify(reports)), [
            { event: 'tac_consent_update', tacAuthorizedVendors: [ 'youtube' ] },
        ]);
    });

    // Theirs sends tac.consent_updated on every cookie.create, and their
    // dataLayer option reports on it: a service pushed after load is one.
    it('announces a write made after load, and reports it where the site asks', async ( ) => {
        const dom = await open(unblock, '<script>window.tarteaucitron =' +
            ' { parameters: { dataLayer: true } };</script>' +
            '<script>window.tarteaucitron.services = {};' + REGISTRY + '</script>',
            '<script>window.__updated = 0;' +
            'document.addEventListener("tac.consent_updated", function() {' +
            ' __updated += 1; });</script>');
        const w = dom.window;
        const before = w.__updated;
        w.eval('tarteaucitron.job.push("youtube");');
        assert.equal(w.__updated, before + 1);
        const reports = [ ...w.dataLayer ].filter(e => e && e.event === 'tac_consent_update');
        assert.deepEqual(JSON.parse(JSON.stringify(reports)), [
            { event: 'tac_consent_update', tacAuthorizedVendors: [ 'youtube' ] },
        ]);
    });

    it('announces the writes made at document_start once, at load', async ( ) => {
        const dom = await open(reject, '<script>window.__updated = [];' +
            'document.addEventListener("tac.consent_updated", function() {' +
            ' __updated.push(document.readyState); });' +
            'window.tarteaucitron = { job: [ "googleads", "xiti" ] };</script>', '');
        assert.deepEqual([ ...dom.window.__updated ], [ 'complete' ]);
    });

    it('reports nothing where nothing was authorised, or the site did not ask', async ( ) => {
        const refused = await open(reject, '<script>window.tarteaucitron =' +
            ' { parameters: { dataLayer: true } };</script>',
            '<script>tarteaucitron.job.push("googleads");</script>');
        assert.equal([ ...refused.window.dataLayer ]
            .some(e => e && e.event === 'tac_consent_update'), false);
        const unasked = await open(unblock,
            '<script>window.tarteaucitron = { services: {} };' + REGISTRY + '</script>',
            '<script>tarteaucitron.job.push("youtube");</script>');
        assert.equal([ ...unasked.window.dataLayer ]
            .some(e => e && e.event === 'tac_consent_update'), false);
    });
});

describe('tarteaucitron, their record', ( ) => {
    const jar = (cookie, init) => {
        const dom = runDom(reject, URL, PAGE, ww => {
            if ( cookie !== '' ) { ww.document.cookie = cookie + '; path=/'; }
        });
        if ( init !== undefined ) { dom.window.tarteaucitron.init(init); }
        dom.window.tarteaucitron.job.push('googleads');
        return dom;
    };

    it('writes into the cookie a hosted site named for itself', ( ) => {
        const w = jar('tarteaucitronbnf=!xiti=false').window;
        const all = cookies(w);
        assert.equal(all.get('tarteaucitronbnf'), '!xiti=false!googleads=false');
        assert.equal(all.has('tarteaucitron'), false);
    });

    // Sites name it anything: the value is what says it is theirs.
    for ( const name of [ 'nf_cookieconsent', 'cookie', 'Site Ircam' ] ) {
        it('writes into a record of theirs named ' + name, ( ) => {
            const w = jar(name + '=!xiti=wait!gtag=false').window;
            const all = cookies(w);
            assert.equal(all.get(name), '!xiti=wait!gtag=false!googleads=false');
            assert.equal(all.has('tarteaucitron'), false);
        });
    }

    it('adopts no cookie whose value is only partly their shape', ( ) => {
        const dom = runDom(reject, URL, PAGE, ww => {
            ww.document.cookie = 'session=!xiti=maybe; path=/';
            ww.document.cookie = 'other=x!xiti=false; path=/';
            ww.document.cookie = 'third=!xiti=false!; path=/';
        });
        dom.window.tarteaucitron.job.push('googleads');
        const all = cookies(dom.window);
        assert.equal(all.get('tarteaucitron'), '!googleads=false');
        assert.equal(all.get('session'), '!xiti=maybe');
        assert.equal(all.get('other'), 'x!xiti=false');
        assert.equal(all.get('third'), '!xiti=false!');
    });

    it('keeps their default where their default record is there', ( ) => {
        const w = jar('tarteaucitron=!xiti=false').window;
        assert.equal(cookies(w).get('tarteaucitron'), '!xiti=false!googleads=false');
    });

    it('adopts nothing that is not one of their records', ( ) => {
        const w = jar('tarteaucitronfoo=bar').window;
        assert.equal(cookies(w).get('tarteaucitron'), '!googleads=false');
        assert.equal(cookies(w).get('tarteaucitronfoo'), 'bar');
    });

    it('lets the page\'s own init name it, as theirs does', ( ) => {
        const w = jar('tarteaucitronbnf=!xiti=false', { cookieName: 'monChoix' }).window;
        assert.equal(cookies(w).get('monChoix'), '!googleads=false');
    });

    it('stays with their default record where a named one is there too', ( ) => {
        const dom = runDom(reject, URL, PAGE, ww => {
            ww.document.cookie = 'tarteaucitronbnf=!xiti=false; path=/';
            ww.document.cookie = 'tarteaucitron=!xiti=false; path=/';
        });
        dom.window.tarteaucitron.job.push('googleads');
        const all = cookies(dom.window);
        assert.equal(all.get('tarteaucitron'), '!xiti=false!googleads=false');
        assert.equal(all.get('tarteaucitronbnf'), '!xiti=false');
    });

    it('keeps a name the page configured before it, over a record in the jar', ( ) => {
        const dom = runDom(reject, URL, PAGE, ww => {
            ww.document.cookie = 'tarteaucitronbnf=!xiti=false; path=/';
            ww.tarteaucitron = { parameters: { cookieName: 'monChoix' } };
        });
        dom.window.tarteaucitron.job.push('googleads');
        assert.equal(cookies(dom.window).get('monChoix'), '!googleads=false');
        assert.equal(cookies(dom.window).get('tarteaucitronbnf'), '!xiti=false');
    });

    it('writes their attributes, Secure and SameSite=Lax', ( ) => {
        const dom = jar('');
        const [ entry ] = cookiesInJar(dom, URL, 'tarteaucitron');
        assert.equal(entry.secure, true);
        assert.equal(entry.sameSite, 'lax');
    });
});

describe('tarteaucitron, a captcha', ( ) => {
    // Their own shapes: reCAPTCHA typed api, hCaptcha typed other - both
    // types this resource refuses - each loading its widget through addScript.
    const CAPTCHAS = 'window.tarteaucitron.services.recaptcha = {' +
        ' key: "recaptcha", type: "api", name: "reCAPTCHA", js: function() {' +
        '   tarteaucitron.addScript("https://www.google.com/recaptcha/api.js");' +
        ' } };' +
        'window.tarteaucitron.services.fcap = {' +
        ' key: "fcap", type: "other", name: "Friendly Captcha", js: function() {' +
        '   window.friendlyLaunched = true;' +
        ' } };';
    const scripts = w => [ ...w.document.querySelectorAll('script[src]') ]
        .map(node => node.src);

    for ( const [ label, which ] of [ [ 'reject', ( ) => reject ], [ 'reject-unblock', ( ) => unblock ] ] ) {
        it('is consented to and launched under ' + label + ', by key or by name', async ( ) => {
            const w = withRegistry(which());
            w.eval(CAPTCHAS);
            w.eval('tarteaucitron.job.push("recaptcha", "fcap", "googleads", "xiti")');
            await settle(40);
            assert.ok(scripts(w).includes('https://www.google.com/recaptcha/api.js'));
            assert.equal(w.friendlyLaunched, true);
            assert.equal(w.tarteaucitron.state.recaptcha, true);
            assert.equal(w.tarteaucitron.state.fcap, true);
            assert.equal(w.adsLaunched, undefined);
            assert.equal(w.analyticsLaunched, undefined);
            const listed = entries(record(w));
            assert.ok(listed.includes('recaptcha=true'));
            assert.ok(listed.includes('fcap=true'));
            assert.ok(listed.includes('googleads=false'));
            assert.ok(listed.includes('xiti=false'));
        });
    }

    it('pushed before their registry under reject, waits for it and is launched', async ( ) => {
        const w = boot(reject);
        w.eval('tarteaucitron.job.push("recaptcha", "googleads")');
        assert.ok(registryNode(w) !== undefined, 'the registry is asked for');
        assert.ok(entries(record(w)).includes('recaptcha=wait'));
        assert.ok(entries(record(w)).includes('googleads=false'));
        w.eval(CAPTCHAS);
        answerRegistry(w);
        await settle(40);
        assert.equal(w.tarteaucitron.state.recaptcha, true);
        assert.ok(scripts(w).includes('https://www.google.com/recaptcha/api.js'));
    });
});

describe('tarteaucitron, their page hooks', ( ) => {
    const open_ = code => new Promise(resolve => {
        const dom = new JSDOM('<!doctype html><html lang="fr"><head>' +
            '<script>' + code + '</script>' +
            // A self-hosted page: hooks set, then init called.
            '<script>window.__calls = [];' +
            ' tarteaucitron.events.load();' +
            ' tarteaucitron.events.init = function() { __calls.push("init:" + document.readyState); };' +
            ' tarteaucitron.events.load = function() { __calls.push("load:" + document.readyState); };' +
            ' tarteaucitron.init({ cookieName: "tac" });' +
            '</script>' +
            '</head><body></body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        w.addEventListener('load', ( ) => resolve(w));
    });

    it('starts as their two no-ops, and runs init at init() and load once loaded', async ( ) => {
        const w = await open_(reject);
        try {
            assert.deepEqual([ ...w.__calls ], [ 'init:loading', 'load:complete' ]);
        } finally {
            w.close();
        }
    });
});
