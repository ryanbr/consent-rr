/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';

const URL = 'https://www.asket.com/collection';

// A site's tag as Cookiebot's own installation puts it, carrying the
// configuration this reads, plus tags parked the two ways they park them.
const PAGE = '<html lang="en"><head>' +
    '<script id="Cookiebot" data-cbid="df50ecbc-61eb-4c83-9bde-3ac95023ce42"' +
    ' data-blockingmode="auto"></' + 'script>' +
    '<script id="nec" type="text/plain" data-cookieconsent="necessary"' +
    ' src="https://n.example/n.js"></' + 'script>' +
    '<script id="stat" type="text/plain" data-cookieconsent="statistics"' +
    ' src="https://s.example/s.js"></' + 'script>' +
    '<script id="ignored" type="text/plain" data-cookieconsent="ignore"' +
    ' src="https://i.example/i.js"></' + 'script>' +
    '</head><body>' +
    '<iframe id="yt" data-cookieconsent="marketing"' +
    ' data-cookieblock-src="https://www.youtube.com/embed/x"></iframe>' +
    '<img id="px" data-cookieconsent="statistics" data-src="https://p.example/p.gif">' +
    '<img id="nec-img" data-cookieconsent="necessary" data-src="https://n.example/n.gif">' +
    '<img id="ignored-img" data-cookieconsent="ignore" data-src="https://i.example/i.gif">' +
    '<p id="content">x</p></body></html>';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('cookiebot-reject.js');
    unblock = resources.get('cookiebot-reject-unblock.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

const open = (options = {}) => runDom(
    reject, options.url || URL, options.html || PAGE, w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

// Their own reader: unescape, quote the bare keys, turn the single quotes into
// double ones, then JSON.parse.
const theirParse = w => {
    const raw = cookies(w).get('CookieConsent');
    const text = unescape(raw);
    return JSON.parse(
        text.replace(/%2c/g, ',')
            .replace(/'/g, '"')
            .replace(/([{\[,])\s*([a-zA-Z0-9_]+?):/g, '$1"$2":')
    );
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

/******************************************************************************/

describe('cookiebot-reject', ( ) => {
    it('ships as two resources, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('cookiebot-'));
        assert.deepEqual(names, [ 'cookiebot-reject-unblock.js', 'cookiebot-reject.js' ]);
        for ( const text of [ reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(text), false);
            assert.equal(/[^\x20-\x7e\t\n]/.test(text), false);
            assert.ok(text.includes("const VERSION = '" + versions.cookiebot + "'"));
        }
    });

    it('answers as their own default state does: necessary and no more', ( ) => {
        const w = open().window;
        // Both names, and the same object, as theirs are.
        assert.equal(typeof w.CookieConsent, 'object');
        assert.equal(w.Cookiebot, w.CookieConsent);
        assert.deepEqual(plain(w.Cookiebot.consent), {
            stamp: '0',
            necessary: true,
            preferences: false,
            statistics: false,
            marketing: false,
            method: 'explicit',
        });
        assert.equal(w.Cookiebot.consented, false);
        assert.equal(w.Cookiebot.declined, true);
        // What stops the banner being built at all.
        assert.equal(w.Cookiebot.hasResponse, true);
        assert.equal(w.Cookiebot.responseMode, 'leveloptin');
    });

    it('writes the cookie in the shape their own reader takes', ( ) => {
        const w = open().window;
        const raw = cookies(w).get('CookieConsent');
        // Theirs writes the quotes and commas already escaped, and unescapes on
        // the way back in.
        assert.ok(raw.startsWith('{stamp:%27'), raw.slice(0, 30));
        assert.ok(raw.includes('%2Cnecessary:true%2Cpreferences:false'));
        assert.ok(raw.includes('%2Cmethod:%27explicit%27%2Cver:1%2Cutc:'));
        const theirs = theirParse(w);
        assert.equal(theirs.necessary, true);
        assert.equal(theirs.preferences, false);
        assert.equal(theirs.statistics, false);
        assert.equal(theirs.marketing, false);
        assert.equal(theirs.method, 'explicit');
        assert.equal(theirs.ver, 1);
        assert.ok(theirs.utc > 0);
        // Which is the test their own code makes to call it declined.
        assert.equal(
            theirs.preferences || theirs.statistics || theirs.marketing,
            false
        );
    });

    it('keeps a stamp already issued, and stands in for one it cannot be', ( ) => {
        const fresh = open().window;
        // Their own placeholder: the real stamp is a hash their server issues.
        assert.equal(theirParse(fresh).stamp, '0');
        const kept = open({
            before: w => {
                w.document.cookie = 'CookieConsent={stamp:%27AlnxYqDy4pdJ%27' +
                    '%2Cnecessary:true%2Cpreferences:true%2Cstatistics:false' +
                    '%2Cmarketing:false%2Cmethod:%27explicit%27%2Cver:1' +
                    '%2Cutc:1790663897796%2Cregion:%27gb%27}; path=/';
            },
        }).window;
        assert.equal(theirParse(kept).stamp, 'AlnxYqDy4pdJ');
        assert.equal(kept.Cookiebot.consentID, 'AlnxYqDy4pdJ');
        // And the decision is this resource's, not the one that was stored.
        assert.equal(theirParse(kept).preferences, false);
    });

    it('keeps a stamp only in their own form, so a ; cannot cut the record short', ( ) => {
        const w = open({
            before: win => {
                win.document.cookie = 'CookieConsent={stamp:%27ab%3Bpath%3D/x%27' +
                    '%2Cnecessary:true%2Cpreferences:false%2Cstatistics:false' +
                    '%2Cmarketing:false%2Cmethod:%27explicit%27%2Cver:1' +
                    '%2Cutc:1790663897796%2Cregion:%27gb%27}; path=/';
            },
        }).window;
        assert.equal(theirParse(w).stamp, '0');
        assert.equal(theirParse(w).region, 'gb');
        assert.equal(w.Cookiebot.consentID, '0');
    });

    it('names the region only where the site says which it is', ( ) => {
        assert.equal(cookies(open().window).get('CookieConsent').includes('region'), false);
        const known = open({
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-user-country="GB"'),
        }).window;
        assert.equal(theirParse(known).region, 'gb');
        assert.equal(known.Cookiebot.userCountry, 'gb');
    });

    // Their uc.js installs __uspapi on every page and answers it from the
    // record: marketing refused is 1YYY. 1--- only where the country is known
    // and not on regulationRegions.ccpa, which is ["us-06"].
    it('answers the US Privacy API as theirs does', ( ) => {
        const ask = (w, command, version) => {
            let got;
            w.__uspapi(command, version, (data, ok) => { got = [ plain(data), ok ]; });
            return got;
        };
        const w = open().window;
        assert.deepEqual(ask(w, 'getUSPData', 1), [ { version: 1, uspString: '1YYY' }, true ]);
        assert.deepEqual(ask(w, 'getUSPData', '1'), [ null, false ], 'theirs compares strictly');
        assert.deepEqual(ask(w, 'ping', 1), [ null, false ]);
        const country = code => open({
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-user-country="' + code + '"'),
        }).window;
        assert.equal(ask(country('US-06'), 'getUSPData', 1)[0].uspString, '1YYY');
        assert.equal(ask(country('DE'), 'getUSPData', 1)[0].uspString, '1---');
    });

    it('puts up the locator frame once there is a body to hold it', async ( ) => {
        let body;
        const w = open({ before: ww => {
            body = ww.document.body;
            body.remove();
        } }).window;
        assert.equal(w.frames.__uspapiLocator, undefined);
        w.document.documentElement.appendChild(body);
        await settle(5);
        const frames = w.document.querySelectorAll('iframe[name="__uspapiLocator"]');
        assert.equal(frames.length, 1);
        assert.equal(frames[0].style.display, 'none');
        // A document that finished loading with no body is not polled on.
        let timers = 0;
        const bare = open({ before: ww => {
            ww.document.body.remove();
            const original = ww.setTimeout;
            ww.setTimeout = (fn, ms, ...rest) => {
                if ( ms === 5 ) { timers += 1; }
                return original.call(ww, fn, ms, ...rest);
            };
        } }).window;
        await settle(5);
        assert.equal(bare.document.readyState, 'complete');
        const polled = timers;
        await settle(10);
        assert.equal(timers, polled, 'no poll once it has loaded');
        // One a page's own stub put up is left as the only one.
        const stubbed = open({ html: PAGE.replace('<p id="content">',
            '<iframe name="__uspapiLocator"></iframe><p id="content">') }).window;
        await settle(5);
        assert.equal(stubbed.document.querySelectorAll('iframe[name="__uspapiLocator"]').length, 1);
    });

    // Theirs answers a framed vendor only from an https origin, to that
    // origin, and once where the page's own relay answered first.
    it('answers a framed vendor over postMessage, once', async ( ) => {
        const post = (w, origin) => {
            const replies = [];
            const source = { postMessage: (data, target) => { replies.push([ plain(data), target ]); } };
            w.dispatchEvent(new w.MessageEvent('message', {
                data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c1' } },
                origin,
                source,
            }));
            return replies;
        };
        const w = open().window;
        assert.deepEqual(post(w, 'https://ads.example'), [ [
            { __uspapiReturn: { returnValue: { version: 1, uspString: '1YYY' }, success: true, callId: 'c1' } },
            'https://ads.example',
        ] ]);
        assert.deepEqual(post(w, 'http://ads.example'), []);
        const relayed = open({ before: ww => {
            ww.addEventListener('message', ev => {
                const call = ev.data && ev.data.__uspapiCall;
                if ( call ) { ww.__uspapi(call.command, call.version, ( ) => {}); }
            });
        } }).window;
        assert.deepEqual(post(relayed, 'https://ads.example'), []);
    });

    it('frees a tag that needs nothing and parks the rest', async ( ) => {
        const w = open().window;
        await settle(30);
        const doc = w.document;
        // Only preferences, statistics and marketing are checked, so one marked
        // necessary runs - as it does with their own script, the copy in
        // the parked tag's place, so its id finds the one that runs. The page
        // above is data-blockingmode="auto", which is where that parity holds:
        // on a manual tenant theirs frees nothing under a stored refusal.
        assert.equal(
            doc.querySelectorAll('script[src="https://n.example/n.js"]').length,
            1
        );
        assert.equal(doc.getElementById('nec').type, 'text/javascript');
        assert.equal(doc.getElementById('nec-img').getAttribute('src'),
            'https://n.example/n.gif');
        // And everything behind a refused category stays as it was.
        assert.equal(doc.getElementById('stat').type, 'text/plain');
        assert.equal(
            doc.querySelectorAll('script[src="https://s.example/s.js"]').length,
            1
        );
        assert.equal(doc.getElementById('px').getAttribute('src'), null);
        assert.equal(doc.getElementById('yt').getAttribute('src'), null);
        assert.ok(doc.getElementById('yt').hasAttribute('data-cookieblock-src'));
        // Their own opt-in classes go on either way.
        assert.ok(doc.getElementById('px').className
            .includes('cookieconsent-optin-statistics'));
        assert.ok(doc.getElementById('yt').className
            .includes('cookieconsent-optin-marketing'));
        // A tag marked ignore is not theirs to touch - and the original stays
        // text/plain whatever happens, so what says so is that no live copy of
        // it was made.
        assert.equal(doc.getElementById('ignored').type, 'text/plain');
        assert.equal(
            doc.querySelectorAll('script[src="https://i.example/i.js"]').length,
            1
        );
        assert.equal(doc.getElementById('ignored-img').getAttribute('src'), null);
    });

    it('carries a nonce the browser hid on to the copy it frees', async ( ) => {
        // A page whose script-src names a nonce and no unsafe-inline: the
        // copy put in the parked tag's place has to carry that nonce or the
        // page refuses the very script this just freed. The browser blanks
        // the nonce content attribute once the document is parsed and keeps
        // the value on the property alone, which is why theirs reads
        // sanitizeNonce(tag.nonce) and not the attribute - so the attribute
        // copy cannot be what carries it. defineProperty because jsdom
        // reflects .nonce back to the attribute and so cannot hide one by
        // itself: this is the state a real browser leaves behind.
        const html = '<html lang="en"><head>' +
            '<script id="Cookiebot"' +
            ' data-cbid="df50ecbc-61eb-4c83-9bde-3ac95023ce42"></' + 'script>' +
            '<script id="nnc" type="text/plain" data-cookieconsent="necessary">' +
            'window.ran = 1;</' + 'script>' +
            '</head><body><p id="content">x</p></body></html>';
        const w = open({ html, before: win => {
            const node = win.document.getElementById('nnc');
            node.setAttribute('nonce', '');
            Object.defineProperty(node, 'nonce', { value: 'KtjwHj+Xc7Fhsec5' });
        } }).window;
        await settle(30);
        const live = w.document.getElementById('nnc');
        assert.equal(live.type, 'text/javascript');
        assert.equal(live.nonce, 'KtjwHj+Xc7Fhsec5');
    });

    // Their runScriptTags frees one tag at a time, in document order, and
    // an external one holds the rest until it loads or fails. The resource
    // inline in <head>, the parked tags below it, real (intercepted) loads.
    const loading = async (body, failing = '') => {
        const loads = requestInterceptor(request => new Promise(resolve => {
            const name = request.url.split('/').pop();
            // One the browser never fetches - a nomodule tag where modules
            // work - answers nothing at all.
            if ( name.startsWith('never') ) { return; }
            setTimeout(( ) => {
                resolve(failing !== '' && request.url.includes(failing)
                    ? new Response('', { status: 404 })
                    : new Response('(window.ran = window.ran || []).push("' +
                        name + '")', {
                        headers: { 'Content-Type': 'application/javascript' },
                    }));
            }, name.startsWith('slow') ? 150 : 5);
        }));
        const dom = new JSDOM('<!DOCTYPE html><html lang="en"><head><script>' +
            reject + '</' + 'script><script id="Cookiebot"' +
            ' data-cbid="df50ecbc-61eb-4c83-9bde-3ac95023ce42"></' + 'script>' +
            '</head><body>' + body + '</body></html>', {
            url: URL, runScripts: 'dangerously',
            resources: { interceptors: [ loads ] },
            virtualConsole: new VirtualConsole(),
        });
        await settle(600);
        return dom.window;
    };
    const external = (name, extra = '') =>
        '<script type="text/plain" data-cookieconsent="necessary"' + extra +
        ' src="https://n.example/' + name + '"></' + 'script>';
    const inline = name =>
        '<script type="text/plain" data-cookieconsent="necessary">' +
        '(window.ran = window.ran || []).push("' + name + '")</' + 'script>';

    it('leaves a script parked whose src is a data: url, and frees a web one', async ( ) => {
        const w = await loading(external('web.js') +
            '<script type="text/plain" data-cookieconsent="necessary"' +
            ' src="data:text/javascript,window.pwned=1"></' + 'script>');
        assert.deepEqual(Array.from(w.ran), [ 'web.js' ]);
        assert.equal(w.pwned, undefined);
        assert.equal(w.document.querySelectorAll('script[src^="data:"][type="text/plain"]').length, 1);
    });

    it('runs freed tags one at a time, an external one loaded before the next', async ( ) => {
        const w = await loading(external('slow-lib.js', ' async') +
            inline('first') + external('fast.js') + inline('second'));
        assert.deepEqual(plain(w.ran), [ 'slow-lib.js', 'first', 'fast.js', 'second' ]);
        // Their copy loses async, as theirs does.
        const copy = w.document.querySelector(
            'script[src="https://n.example/slow-lib.js"]:not([type="text/plain"])');
        assert.equal(copy.hasAttribute('async'), false);
    });

    it('goes on past a tag that fails to load, or that the page took out', async ( ) => {
        const w = await loading(external('slow-gone.js') + inline('after failed') +
            external('slow-lib.js') + external('taken.js', ' id="taken"') +
            inline('after taken') +
            '<script>setTimeout(function() {' +
            ' document.getElementById("taken").remove(); }, 40);</' + 'script>',
            'slow-gone');
        assert.deepEqual(plain(w.ran), [ 'after failed', 'slow-lib.js', 'after taken' ]);
    });

    it('does not wait on a nomodule tag, and keeps an onload the page wrote', async ( ) => {
        // jsdom fetches a nomodule tag, and holds a later external script
        // behind it; an inline tag it does not hold, so one follows here.
        const w = await loading(
            external('lib.js', ' onload="window.ran.push(\'page onload\')"') +
            external('never.js', ' nomodule') + inline('after'));
        assert.deepEqual(plain(w.ran), [ 'lib.js', 'page onload', 'after' ]);
    });

    it('takes a setting from their script url as theirs does', ( ) => {
        // Their own getURLParam reads the script's src, which a redirect leaves
        // as it was - uBO swaps what is served, not what the element says.
        const w = open({
            html: PAGE.replace('id="Cookiebot"',
                'id="Cookiebot" src="https://consent.cookiebot.com/uc.js' +
                '?framework=IAB&user_country=SE"'),
        }).window;
        assert.equal(w.Cookiebot.hasFramework, true);
        assert.equal(w.Cookiebot.userCountry, 'se');
    });

    it('does not leave a caller of getScript waiting', async ( ) => {
        const w = open().window;
        let called = false;
        w.Cookiebot.getScript('https://x.example/x.js', true, ( ) => {
            called = true;
        });
        await settle(30);
        // Nothing third-party is fetched, and nothing waits on it either.
        assert.equal(called, true);
    });

    it('executes the tags once, as their own guard does', async ( ) => {
        const fired = [];
        const w = open({
            before: w_ => {
                w_.addEventListener('CookiebotOnTagsExecuted', ( ) => {
                    fired.push('tags');
                });
            },
        }).window;
        await settle(30);
        assert.deepEqual(plain(fired), [ 'tags' ]);
        // A site may call this itself; theirs fires the event once either way.
        w.Cookiebot.runScripts();
        w.Cookiebot.runScripts();
        assert.deepEqual(plain(fired), [ 'tags' ]);
    });

    it('fires their events, in their order, with the declined half', async ( ) => {
        const seen = [];
        const w = open({
            before: w_ => {
                for ( const name of [
                    'CookiebotOnLoad', 'CookieConsentOnLoad',
                    'CookiebotOnAccept', 'CookiebotOnDecline',
                    'CookiebotOnTagsExecuted', 'CookiebotOnConsentReady',
                ] ) {
                    w_.addEventListener(name, ( ) => { seen.push(name); });
                }
                w_.CookiebotCallback_OnLoad = ( ) => { seen.push('cb:OnLoad'); };
                w_.CookiebotCallback_OnDecline = ( ) => {
                    seen.push('cb:OnDecline');
                };
                w_.CookiebotCallback_OnAccept = ( ) => { seen.push('cb:OnAccept'); };
            },
        }).window;
        await settle(30);
        assert.deepEqual(plain(seen), [
            'cb:OnLoad',
            'CookiebotOnLoad',
            'CookieConsentOnLoad',
            'cb:OnDecline',
            'CookiebotOnDecline',
            'CookiebotOnTagsExecuted',
            'CookiebotOnConsentReady',
        ]);
        // Nothing was accepted, so their accepted half never runs.
        assert.equal(seen.indexOf('CookiebotOnAccept'), -1);
        assert.equal(seen.indexOf('cb:OnAccept'), -1);
        assert.equal(w.CB_OnTagsExecuted_Processed, 1);
    });

    it('signals the consent modes theirs signals, all denied', async ( ) => {
        const w = open().window;
        await settle(30);
        const layer = Array.from(w.dataLayer).map(entry =>
            Array.isArray(entry) || typeof entry.length === 'number'
                ? Array.prototype.slice.call(entry)
                : entry
        );
        assert.deepEqual(plain(layer[0]), [ 'set', 'developer_id.dMWZhNz', true ]);
        assert.deepEqual(plain(layer[1]), [ 'consent', 'update', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            functionality_storage: 'denied',
            personalization_storage: 'denied',
            // Theirs grants this one whatever the decision.
            security_storage: 'granted',
        } ]);
        assert.deepEqual(plain(layer[2]), [ 'set', 'ads_data_redaction', true ]);
        assert.deepEqual(plain(layer[3]), { event: 'cookie_consent_update' });
        assert.deepEqual(plain(Array.from(w.uetq)),
            [ 'consent', 'update', { ad_storage: 'denied' } ]);
    });

    // Their getGTMDataLayer, on their dataLayerName: the tag's
    // data-layer-name, else a GTM container's own layer, else dataLayer.
    const updates = layer => Array.from(layer || []).filter(entry =>
        entry && entry[0] === 'consent' && entry[1] === 'update').length;

    it('signals into the data layer the tag names, as theirs does', async ( ) => {
        const w = open({ html: PAGE.replace('data-blockingmode="auto"',
            'data-blockingmode="auto" data-layer-name="cbLayer"') }).window;
        await settle(30);
        assert.equal(updates(w.cbLayer), 1);
        assert.equal(w.dataLayer, undefined);
        assert.ok(Array.from(w.cbLayer).some(entry =>
            entry && entry.event === 'cookie_consent_update'));
    });

    it('signals into a GTM container\'s own layer, unless the tag names one', async ( ) => {
        const gtm = w_ => {
            w_.google_tag_manager = {
                'GTM-ABC': { dataLayer: { name: 'gtmLayer' } },
            };
        };
        const w = open({ before: gtm }).window;
        await settle(30);
        assert.equal(updates(w.gtmLayer), 1);
        assert.equal(w.dataLayer, undefined);
        const named = open({ before: gtm, html: PAGE.replace('data-blockingmode="auto"',
            'data-blockingmode="auto" data-layer-name="cbLayer"') }).window;
        await settle(30);
        assert.equal(updates(named.cbLayer), 1);
        assert.equal(named.gtmLayer, undefined);
    });

    it('leaves a data layer that is not an array, and UET\'s queue, in place', async ( ) => {
        const w = open({ before: w_ => {
            w_.dataLayer = { mine: true };
            w_.uetq = { seen: [], push: function() {
                this.seen.push(Array.prototype.slice.call(arguments));
            } };
        } }).window;
        await settle(30);
        assert.deepEqual(plain(w.dataLayer), { mine: true });
        assert.equal(typeof w.uetq.push, 'function');
        assert.deepEqual(plain(w.uetq.seen),
            [ [ 'consent', 'update', { ad_storage: 'denied' } ] ]);
    });

    // Theirs is false until triggerOnloadEvents sets it, before onload.
    it('is loaded by the time onload runs, and not before', async ( ) => {
        const w = open({ before: w_ => {
            w_.__loaded = [];
            w_.CookiebotCallback_OnLoad = ( ) => {
                w_.__loaded.push(w_.Cookiebot.loaded);
            };
        } }).window;
        assert.equal(w.Cookiebot.loaded, false);
        // Their own onload is the first thing called, and it sees it too.
        w.Cookiebot.onload = ( ) => { w.__loaded.push('onload:' + w.Cookiebot.loaded); };
        await settle(30);
        assert.deepEqual(plain(w.__loaded), [ 'onload:true', true ]);
        assert.equal(w.Cookiebot.loaded, true);
    });

    it('reads the site configuration off their own script tag', ( ) => {
        const w = open().window;
        assert.equal(w.Cookiebot.serial, 'df50ecbc-61eb-4c83-9bde-3ac95023ce42');
        assert.equal(w.Cookiebot.hasFramework, false);
        // Injected as a scriptlet there is no currentScript, and the tag is
        // found the way their own code finds it.
        const noCurrent = open({
            html: PAGE.replace('id="Cookiebot"', 'id="Cookiebot" data-culture="en"'),
        }).window;
        assert.equal(noCurrent.Cookiebot.serial,
            'df50ecbc-61eb-4c83-9bde-3ac95023ce42');
    });

    it('finds their tag even when it lands before the tag is parsed', async ( ) => {
        // Injected as a scriptlet this runs at document_start, when the
        // parser has not reached their script tag: a lookup then finds
        // nothing, so everything read off it is read when it is asked for.
        const w = open({ html: '<html><head></head><body><p>x</p></body></html>' }).window;
        assert.equal(w.Cookiebot.serial, '');
        const tag = w.document.createElement('script');
        tag.id = 'Cookiebot';
        tag.setAttribute('data-cbid', 'late-arrival');
        tag.setAttribute('data-framework', 'IAB');
        tag.setAttribute('data-user-country', 'DK');
        w.document.head.appendChild(tag);
        assert.equal(w.Cookiebot.serial, 'late-arrival');
        assert.equal(w.Cookiebot.hasFramework, true);
        assert.equal(w.Cookiebot.userCountry, 'dk');
        // And the region it carries reaches the cookie, which is settled again
        // once the document has been parsed.
        await settle(30);
        assert.equal(theirParse(w).region, 'dk');
        // So do their regulations.
        assert.deepEqual(plain(w.Cookiebot.regulations),
            { gdprApplies: true, ccpaApplies: false, lgpdApplies: false });
    });

    // Their regulationRegions: gdpr a list of countries, ccpa us-06 and lgpd
    // br. Until a country is known all three stand at their default, true.
    it('answers its regulations from the country, as theirs does', ( ) => {
        const regs = code => plain(open(code === undefined ? {} : {
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-user-country="' + code + '"'),
        }).window.Cookiebot.regulations);
        assert.deepEqual(regs(), { gdprApplies: true, ccpaApplies: true, lgpdApplies: true });
        assert.deepEqual(regs('GB'), { gdprApplies: true, ccpaApplies: false, lgpdApplies: false });
        assert.deepEqual(regs('US-06'), { gdprApplies: false, ccpaApplies: true, lgpdApplies: false });
        assert.deepEqual(regs('BR'), { gdprApplies: false, ccpaApplies: false, lgpdApplies: true });
        assert.deepEqual(regs('JP'), { gdprApplies: false, ccpaApplies: false, lgpdApplies: false });
        // Theirs, called by a page with no country known, says none applies.
        const w = open().window;
        w.Cookiebot.updateRegulations();
        assert.deepEqual(plain(w.Cookiebot.regulations),
            { gdprApplies: false, ccpaApplies: false, lgpdApplies: false });
    });

    // A return visit to a site the visitor answered before: no country on
    // the tag, and theirs takes the region off its own stored record.
    it('takes the country off their stored record where the tag names none', ( ) => {
        const w = open({ before: w_ => {
            w_.document.cookie = 'CookieConsent={stamp:%27abc%27%2Cnecessary:true' +
                '%2Cpreferences:false%2Cstatistics:false%2Cmarketing:false' +
                '%2Cmethod:%27explicit%27%2Cver:1%2Cutc:1%2Cregion:%27de%27}; path=/';
        } }).window;
        assert.equal(w.Cookiebot.userCountry, 'de');
        let got;
        w.__uspapi('getUSPData', 1, data => { got = data; });
        assert.equal(got.uspString, '1---');
        assert.deepEqual(plain(w.Cookiebot.regulations),
            { gdprApplies: true, ccpaApplies: false, lgpdApplies: false });
        assert.equal(theirParse(w).region, 'de');
        assert.equal(theirParse(w).stamp, 'abc');
    });

    // The country goes back into their cookie as written, and their record is
    // unescaped on the way in - so a region that unescapes to a semicolon
    // would end the value and add attributes of its own choosing.
    it('takes a country only in their own shape', ( ) => {
        const w = open({ before: w_ => {
            w_.document.cookie = 'CookieConsent={stamp:%27abc%27%2Cnecessary:true' +
                '%2Cpreferences:false%2Cstatistics:false%2Cmarketing:false' +
                '%2Cmethod:%27explicit%27%2Cver:1%2Cutc:1' +
                '%2Cregion:%27de%3Bpath%3D%2Fx%27}; path=/';
        } }).window;
        assert.equal(w.Cookiebot.userCountry, '');
        assert.equal(theirParse(w).region, undefined);
        assert.equal(theirParse(w).marketing, false);
        const tagged = open({
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-user-country="DE;path=/x"'),
        }).window;
        assert.equal(tagged.Cookiebot.userCountry, '');
        assert.equal(cookies(tagged).get('CookieConsent').includes('path'), false);
    });

    // Theirs is a plain property, which their own code and the page assign;
    // the country assigned is the one the regulations, __uspapi and the
    // cookie then use - still only in their own shape.
    it('takes a country the page assigns, as theirs does', async ( ) => {
        const dom = open({
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-user-country="de"'),
        });
        const w = dom.window;
        w.eval('"use strict"; window.Cookiebot.userCountry = "BR";');
        assert.equal(w.Cookiebot.userCountry, 'br');
        let usp;
        w.__uspapi('getUSPData', 1, data => { usp = data.uspString; });
        assert.equal(usp, '1---');
        await settle();
        assert.deepEqual(plain(w.Cookiebot.regulations),
            { gdprApplies: false, ccpaApplies: false, lgpdApplies: true });
        assert.equal(theirParse(w).region, 'br');
        w.Cookiebot.userCountry = 'DE;path=/x';
        assert.equal(w.Cookiebot.userCountry, '');
    });

    // Their getCookie hands the value back unescaped, where this reads it as
    // written; for their own cookie set twice, the longest copy.
    it('hands a cookie back unescaped from getCookie, as theirs does', ( ) => {
        const w = open().window;
        const raw = cookies(w).get('CookieConsent');
        assert.equal(raw.includes('%27'), true);
        assert.equal(w.Cookiebot.getCookie('CookieConsent'), unescape(raw));
        assert.equal(
            w.Cookiebot.getCookie('CookieConsent').startsWith("{stamp:'0',necessary:true"),
            true);
        w.document.cookie = 'other=a%20b; path=/';
        assert.equal(w.Cookiebot.getCookie('other'), 'a b');
        assert.equal(w.Cookiebot.getCookie('missing'), undefined);
        w.document.cookie = 'CookieConsent=short; path=/; domain=asket.com';
        assert.equal(String(w.document.cookie).endsWith('CookieConsent=short'), true);
        assert.equal(w.Cookiebot.getCookie('CookieConsent'), unescape(raw));
    });

    it('says so on the console where a site asked for the IAB framework',
        async ( ) => {
        let out;
        const w = open({
            html: PAGE.replace('data-blockingmode="auto"',
                'data-blockingmode="auto" data-framework="IAB"'),
            before: w_ => { out = lines(w_); },
        }).window;
        // That module is not in either of their files, so no __tcfapi is put
        // back and the site is named rather than left silent.
        assert.equal(w.Cookiebot.hasFramework, true);
        assert.equal(typeof w.__tcfapi, 'undefined');
        await settle(30);
        assert.ok(out[0].includes(' iab=IAB '), out[0]);
    });

    // Their auto-blocking blocks against the site's own configuration, which
    // their server sends and this never asks for - so it is named.
    it('says on the console which blocking mode the site asked for', async ( ) => {
        const said = async html => {
            let out;
            open({ html, before: w_ => { out = lines(w_); } });
            await settle(30);
            return out[0];
        };
        assert.ok((await said(PAGE)).includes(' blocking=auto '));
        assert.ok((await said(PAGE.replace(' data-blockingmode="auto"', '')))
            .includes(' blocking=manual '));
        assert.ok((await said(PAGE.replace(' data-blockingmode="auto"',
            ' src="https://consent.cookiebot.com/uc.js?blockingmode=auto"')))
            .includes(' blocking=auto '));
    });

    it('has no dialog to show, renew or withdraw from', ( ) => {
        const w = open().window;
        for ( const name of [
            'show', 'hide', 'renew', 'withdraw', 'submitCustomConsent',
            'deleteConsentCookie', 'resetCookies', 'updateRegulations',
        ] ) {
            assert.equal(typeof w.Cookiebot[name], 'function', name);
            w.Cookiebot[name]();
        }
        // And none of it changed the decision.
        assert.equal(w.Cookiebot.consent.marketing, false);
        assert.equal(theirParse(w).marketing, false);
    });

    it('says on the console what went in', async ( ) => {
        let out;
        const w = open({ before: w_ => { out = lines(w_); } }).window;
        await settle(30);
        assert.equal(out.length, 1);
        assert.equal(out[0],
            '[consent-rr] cookiebot-reject ' + versions.cookiebot +
            ' necessary=true denied=preferences,statistics,marketing' +
            ' iab=off blocking=auto cookie=written'
        );
        assert.equal(w.Cookiebot.consentRR.mode, 'reject');
        assert.equal(w.Cookiebot.consentRR.version, versions.cookiebot);
    });

    it('mirrors their DNT state rather than claiming it is off', ( ) => {
        // Their setDNTState: the browser's signal, or cookies being off. Not a
        // consent state - everything is refused either way - but a page
        // reading CookieConsent.doNotTrack should get what theirs gives.
        const plainRun = open().window;
        assert.equal(plainRun.CookieConsent.doNotTrack, false);
        for ( const value of [ '1', 'yes' ] ) {
            const w = open({
                before: w_ => {
                    Object.defineProperty(w_.navigator, 'doNotTrack', {
                        value, configurable: true,
                    });
                },
            }).window;
            assert.equal(w.CookieConsent.doNotTrack, true, 'doNotTrack=' + value);
            // And the refusal is unchanged by it.
            assert.equal(w.CookieConsent.consent.statistics, false);
            assert.equal(w.CookieConsent.consent.necessary, true);
        }
        // Theirs counts cookies being unavailable as the same thing.
        const noCookies = open({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'cookieEnabled', {
                    value: false, configurable: true,
                });
            },
        }).window;
        assert.equal(noCookies.CookieConsent.doNotTrack, true);
    });

    it('does nothing the second time it is injected', async ( ) => {
        const dom = open();
        const w = dom.window;
        await settle(30);
        const before_ = cookies(w).get('CookieConsent');
        const out = lines(w);
        w.eval(reject);
        await settle(30);
        assert.deepEqual(out, []);
        assert.equal(cookies(w).get('CookieConsent'), before_);
    });
});

/******************************************************************************/

// japan.go.jp builds its video only when Cookiebot.consent says all three.
describe('cookiebot-reject-unblock', ( ) => {
    const openUnblock = ( ) => runDom(unblock, URL, PAGE, ( ) => { }).window;

    it('reads all three categories as on to the page', ( ) => {
        const w = openUnblock();
        const c = w.Cookiebot.consent;
        assert.equal(c.preferences && c.statistics && c.marketing, true);
        assert.equal(w.Cookiebot.consentRR.mode, 'reject-unblock');
    });

    it('lets the parked tags go, and keeps ignore parked', async ( ) => {
        const w = openUnblock();
        await settle(30);
        const doc = w.document;
        // One at a time, as theirs: the freed necessary tag holds the rest
        // until it loads, which jsdom never does on its own.
        doc.getElementById('nec').dispatchEvent(new w.Event('load'));
        await settle(30);
        assert.equal(doc.getElementById('stat').type, 'text/javascript');
        assert.equal(doc.getElementById('yt').getAttribute('src'),
            'https://www.youtube.com/embed/x');
        assert.equal(doc.getElementById('px').getAttribute('src'),
            'https://p.example/p.gif');
        assert.equal(doc.getElementById('ignored').type, 'text/plain');
    });

    it('stores and signals the same refusal', async ( ) => {
        const w = openUnblock();
        await settle(30);
        const theirs = theirParse(w);
        assert.equal(theirs.preferences || theirs.statistics || theirs.marketing,
            false);
        const update = Array.from(w.dataLayer).map(entry =>
            Array.prototype.slice.call(entry)).find(entry =>
            entry[0] === 'consent' && entry[1] === 'update');
        assert.equal(update[2].ad_storage, 'denied');
        assert.equal(update[2].analytics_storage, 'denied');
        assert.equal(w.Cookiebot.declined, true);
    });
});

describe('filters, cookiebot', ( ) => {
    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    it('replaces the engine on both hosts, and leaves the dialog noop', ( ) => {
        const ours = active.split('\n')
            .filter(line => line.includes('cookiebot-reject'));
        assert.equal(ours.length, 2);
        assert.ok(active.includes('||consent.cookiebot.com/uc.js$script,redirect=cookiebot-reject.js'));
        assert.ok(active.includes('||consent.cookiebot.eu/uc.js$script,redirect=cookiebot-reject.js'));
        // cc.js is the dialog, and is never asked for once uc.js is replaced.
        assert.ok(active.includes('/cc.js$script,redirect=noopjs'));
    });
});
