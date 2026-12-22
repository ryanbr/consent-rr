/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { JSDOM, VirtualConsole } from 'jsdom';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { cookiesInJar, filtersText, loadResources, runDom, settle, versions } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://kotaku.com/some-article-2000730208';
const STUB_URL = 'https://cache.consentframework.com/js/pa/41707/c/KGWlR/stub';

// Their tags, as kotaku.com writes them, and its comments, parked.
const COMMENTS = '<script type="text/javascript" async' +
    ' data-cmp-src="https://launcher.spot.im/spot/sp_V2joexZh"' +
    ' data-spotim-module="spotim-launcher" data-post-id="2000730208"></script>';
const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script type="text/javascript" src="' + STUB_URL + '" id="sd-stub"></script>' +
    '</head><body><p id="content">x</p>' + COMMENTS + '</body></html>';

// Their stub's queue, for each api: every call parked, and handed back to a
// call with no arguments.
const STUB = '(function() {' +
    ' var make = function() { var q = []; return function() {' +
    '  var e = [].slice.call(arguments); if ( !e[0] ) { return q; } q.push(e); }; };' +
    ' window.__tcfapi = make(); window.__sdcmpapi = make();' +
    '})();';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('sirdata-reject.js');
    unblock = resources.get('sirdata-reject-unblock.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

// What uBO leaves behind on a $redirect= install: the page's own tag, whose
// request was answered with this resource.
const servedAsStub = w => {
    const served = w.document.getElementById('sd-stub') ||
        w.document.createElement('script');
    if ( served.src === '' ) { served.src = STUB_URL; }
    Object.defineProperty(w.document, 'currentScript', {
        get: ( ) => served,
        configurable: true,
    });
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const boot = (options = {}) => {
    let said;
    const dom = runDom(options.code || reject, options.url || URL, options.html || PAGE, w => {
        said = lines(w);
        if ( typeof options.before === 'function' ) { options.before(w); }
        servedAsStub(w);
    });
    dom.window.said = said;
    return dom;
};

const call = (w, command, version = 2, parameter, api = '__tcfapi') => {
    let out;
    w[api](command, version, (...args) => { out = args; }, parameter);
    return out;
};

const page = body => '<!doctype html><html><head>' +
    '<script src="' + STUB_URL + '" id="sd-stub"></script>' +
    '</head><body>' + body + '</body></html>';

describe('sirdata-reject', ( ) => {
    it('clears their record off every path a browser matches, not just the root', async ( ) => {
        // A browser hands the deeper path FIRST, so a stale euconsent-v2 on
        // /a/b/ went to a vendor ahead of the refusal. writeCookie's own check
        // cannot see it: readCookies finds this value among the copies and
        // reports a success either way.
        for ( const path of [ '/', '/a', '/a/', '/a/b', '/a/b/', '/a/b/page.html' ] ) {
            const dom = boot({
                url: 'https://www.example.com/a/b/page.html',
                before: ww => {
                    ww.document.cookie = 'euconsent-v2=STALE; path=' + path;
                },
            });
            await settle(50);
            const w = dom.window;
            const all = String(w.document.cookie).split(/;\s*/)
                .filter(c => c.startsWith('euconsent-v2='));
            assert.equal(all.length, 1, path + ': ' + w.document.cookie);
            assert.doesNotMatch(all[0], /STALE/, path);
        }
    });

    it('ships as two resources, at the version the package names', ( ) => {
        for ( const code of [ reject, unblock ] ) {
            assert.ok(code.includes(versions.sirdata));
            assert.ok(code.includes('consentRRWhenPresent'), 'gated');
        }
    });

    it('answers ping with their cmp id, version and list', ( ) => {
        const { window: w } = boot();
        const [ ping, success ] = call(w, 'ping');
        assert.equal(success, true);
        assert.deepEqual(plain(ping), {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'disabled',
            apiVersion: '2.0',
            cmpVersion: 23,
            cmpId: 92,
            gvlVersion: 190,
            tcfPolicyVersion: 5,
        });
    });

    it('answers getTCData with a string the IAB library agrees is a refusal', ( ) => {
        const { window: w } = boot({
            before: ww => {
                Object.defineProperty(ww.navigator, 'language', { get: ( ) => 'fr-FR' });
            },
        });
        const [ data, success ] = call(w, 'getTCData');
        assert.equal(success, true);
        assertDisclosure(data);
        const model = TCString.decode(data.tcString);
        assert.equal(model.cmpId, 92);
        assert.equal(model.cmpVersion, 23);
        assert.equal(model.vendorListVersion, 190);
        assert.equal(model.policyVersion, 5);
        assert.equal(model.isServiceSpecific, true);
        assert.equal(model.publisherCountryCode, 'FR');
        assert.equal(model.consentLanguage, 'FR');
        assert.equal(model.purposeConsents.size, 0);
        assert.equal(model.purposeLegitimateInterests.size, 0);
        assert.equal(model.vendorConsents.size, 0);
        assert.equal(model.vendorLegitimateInterests.size, 0);
        assert.equal(model.specialFeatureOptins.size, 0);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal('listenerId' in data, false);
    });

    it('takes version 2, 0 or none, as theirs, and refuses the rest - "2" too', ( ) => {
        const { window: w } = boot();
        for ( const version of [ 2, 0, undefined, null ] ) {
            assert.equal(call(w, 'ping', version)[1], true, String(version));
        }
        for ( const version of [ '2', 1, 3 ] ) {
            assert.deepEqual(call(w, 'ping', version), [ null, false ], String(version));
        }
    });

    it('answers getTCData for a list of vendor ids, and refuses one that is not', ( ) => {
        const { window: w } = boot();
        assert.equal(call(w, 'getTCData', 2, [ 1, 755 ])[1], true);
        for ( const bad of [ [ '1' ], [ 0 ], [ 1, -2 ], 'x' ] ) {
            assert.deepEqual(call(w, 'getTCData', 2, bad), [ null, false ], JSON.stringify(bad));
        }
    });

    it('answers a removal as theirs does: one argument, whether it existed', ( ) => {
        const { window: w } = boot();
        const [ added ] = call(w, 'addEventListener');
        assert.equal(added.listenerId, 1);
        assert.deepEqual(call(w, 'removeEventListener', 2, added.listenerId), [ true ]);
        assert.deepEqual(call(w, 'removeEventListener', 2, added.listenerId), [ false ]);
        assert.equal(call(w, 'addEventListener')[0].listenerId, 2);
    });

    it('answers __sdcmpapi with the same handler, and an unknown command with an error', ( ) => {
        const { window: w } = boot();
        assert.equal(w.__sdcmpapi, w.__tcfapi);
        assert.deepEqual(call(w, 'getVendorList', 2, undefined, '__sdcmpapi'), [ null, false ]);
        assert.equal(w.__tcfapi(), undefined);
    });

    it('answers what both their stubs were asked before they were replaced', ( ) => {
        const asked = [];
        boot({
            before: ww => {
                ww.eval(STUB);
                ww.__tcfapi('ping', 2, (d, ok) => { asked.push([ 'tcf', d.cmpId, ok ]); });
                ww.__sdcmpapi('getTCData', 2, (d, ok) => { asked.push([ 'sd', d.eventStatus, ok ]); });
            },
        });
        assert.deepEqual(asked, [ [ 'tcf', 92, true ], [ 'sd', 'tcloaded', true ] ]);
    });

    it('stores the refusal in euconsent-v2 on the registrable domain, as theirs', ( ) => {
        const dom = boot({ url: 'https://www.kotaku.com/x' });
        const jar = cookiesInJar(dom, 'https://www.kotaku.com/x', 'euconsent-v2');
        assert.equal(jar.length, 1);
        assert.equal(jar[0].domain, 'kotaku.com');
        assert.equal(jar[0].sameSite, 'lax');
        assert.equal(jar[0].secure, true);
        assert.equal(jar[0].maxAge, 180 * 86400);
        assert.equal(jar[0].value, call(dom.window, 'getTCData')[0].tcString);
    });

    it('clears a returning visitor\'s earlier copies, wherever they were set', ( ) => {
        // A parent between the host and the registrable domain: only the
        // clearing reaches a copy there, which the write does not replace.
        const url = 'https://news.fr.kotaku.com/x';
        const dom = boot({
            url,
            before: ww => {
                ww.document.cookie = 'euconsent-v2=OLD; path=/; domain=kotaku.com';
                ww.document.cookie = 'euconsent-v2=MID; path=/; domain=fr.kotaku.com';
                ww.document.cookie = 'euconsent-v2=HOST; path=/';
            },
        });
        assert.doesNotMatch(dom.window.document.cookie, /OLD|MID|HOST/);
        assert.equal(cookiesInJar(dom, url, 'euconsent-v2').length, 1);
    });

    it('denies Google consent mode: a default where the page set none, then an update', async ( ) => {
        const { window: w } = boot();
        await settle(10);
        const denied = {
            ad_storage: 'denied', analytics_storage: 'denied',
            ad_user_data: 'denied', ad_personalization: 'denied',
        };
        assert.deepEqual(Array.from(w.dataLayer, entry => plain(Array.from(entry))), [
            [ 'consent', 'default', Object.assign({}, denied, { wait_for_update: 500 }) ],
            [ 'consent', 'update', denied ],
        ]);
    });

    it('leaves a default the page set', async ( ) => {
        const { window: w } = boot({
            before: ww => {
                ww.eval('window.dataLayer = [];' +
                    ' (function() { dataLayer.push(arguments); })' +
                    '("consent", "default", { ad_storage: "denied" });');
            },
        });
        await settle(10);
        assert.deepEqual(Array.from(w.dataLayer, entry => Array.from(entry)[1]),
            [ 'default', 'update' ]);
    });

    it('adds both locator frames their stub adds', ( ) => {
        const { window: w } = boot();
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
        assert.notEqual(w.frames.__sdcmpapiLocator, undefined);
    });

    it('answers a framed caller of either api over postMessage, under its own key', async ( ) => {
        const { window: w } = boot();
        const replies = [];
        const source = { postMessage: reply => { replies.push(reply); } };
        const send = data => {
            const ev = new w.MessageEvent('message', { data, origin: 'https://ads.example' });
            Object.defineProperty(ev, 'source', { value: source });
            w.dispatchEvent(ev);
        };
        send(JSON.stringify({ __sdcmpapiCall: { command: 'ping', version: 2, callId: 's1' } }));
        send({ __tcfapiCall: { command: 'ping', version: 2, callId: 't1' } });
        await settle(10);
        assert.equal(replies.length, 2);
        const sd = JSON.parse(replies[0]).__sdcmpapiReturn;
        assert.equal(sd.callId, 's1');
        assert.equal(sd.returnValue.cmpId, 92);
        assert.equal(replies[1].__tcfapiReturn.callId, 't1');
    });

    it('puts up their displayUI, so a site\'s settings link does not throw', ( ) => {
        const { window: w } = boot();
        assert.equal(w.Sddan.cmp.displayUI(), undefined);
    });

    it('does nothing the second time it is injected - the loader answered too', async ( ) => {
        const { window: w } = boot();
        w.eval(reject);
        await settle(10);
        assert.equal(w.said.length, 1);
        assert.equal(w.dataLayer.length, 2);
        assert.equal(w.Sddan.cmp.consentRR, versions.sirdata);
    });

    it('says on the console what it did', ( ) => {
        const { window: w } = boot();
        assert.deepEqual(w.said, [
            '[consent-rr] sirdata-reject ' + versions.sirdata +
            ' tcf=refused cookie=written gcm=later',
        ]);
    });

    it('waits, injected as a scriptlet, until their stub is on the page', ( ) => {
        let said;
        const dom = runDom(reject, URL, PAGE, w => { said = lines(w); });
        const w = dom.window;
        assert.equal(w.__tcfapi, undefined);
        assert.deepEqual(said, []);
        assert.equal(w.document.cookie, '');
        w.eval(STUB);
        assert.equal(call(w, 'ping')[0].cmpId, 92);
        assert.equal(said.length, 1);
    });

    it('does not adopt an element with their id as their namespace', ( ) => {
        const html = PAGE.replace('<p id="content">', '<a id="Sddan"></a><p id="content">');
        const { window: w } = boot({ html });
        assert.equal(Object.prototype.toString.call(w.Sddan), '[object Object]');
        assert.equal(w.Sddan.cmp.consentRR, versions.sirdata);
    });
});

describe('sirdata parked tags', ( ) => {
    const spot = w => Array.from(w.document.querySelectorAll('script[src*="spot.im"]'));

    it('leaves a tag with no conditions parked, as their refusal does - Kotaku\'s comments', async ( ) => {
        const { window: w } = boot();
        await settle(10);
        assert.equal(spot(w).length, 0);
        assert.equal(w.document.querySelector('[data-cmp-src]').getAttribute('data-cmp-handled'), '1');
    });

    it('frees what theirs frees under a refusal: an unchecked tag, or a fallback, with no purpose', async ( ) => {
        const html = page(
            '<img id="a" data-cmp-src="https://a.example/a.png" data-cmp-disable-check="true">' +
            '<img id="b" data-cmp-src="https://a.example/b.png" data-cmp-disable-check="true" data-cmp-purposes="1">' +
            '<img id="c" data-cmp-src="https://a.example/c.png" data-cmp-fallback-src="https://a.example/c-off.png">' +
            '<img id="d" data-cmp-src="https://a.example/d.png" data-cmp-fallback-src="https://a.example/d-off.png" data-cmp-fallback-provider="89">' +
            '<img id="e" data-cmp-src="https://a.example/e.png" data-cmp-disable-check="true" data-cmp-provider="89">' +
            '<img id="f" data-cmp-src="https://a.example/f.png" data-cmp-disable-check="true" data-cmp-publisher-purposes="1">');
        const { window: w } = boot({ html });
        await settle(10);
        const src = id => w.document.getElementById(id).getAttribute('src');
        assert.equal(src('a'), 'https://a.example/a.png');
        assert.equal(src('b'), null);
        assert.equal(src('c'), 'https://a.example/c-off.png');
        assert.equal(src('d'), null);
        assert.equal(src('e'), null);
        assert.equal(src('f'), null);
    });
});

describe('sirdata-reject-unblock', ( ) => {
    const spot = w => Array.from(w.document.querySelectorAll('script[src*="spot.im"]'));

    it('frees Kotaku\'s comments into <head>, with every attribute but theirs', async ( ) => {
        const { window: w } = boot({ code: unblock });
        await settle(10);
        const copies = spot(w);
        assert.equal(copies.length, 1);
        assert.equal(copies[0].parentNode, w.document.head);
        assert.equal(copies[0].src, 'https://launcher.spot.im/spot/sp_V2joexZh');
        assert.equal(copies[0].getAttribute('data-spotim-module'), 'spotim-launcher');
        assert.equal(copies[0].getAttribute('data-post-id'), '2000730208');
        assert.equal(copies[0].hasAttribute('async'), true);
        assert.equal(copies[0].getAttribute('data-cmp-src'), null);
        // Theirs leaves the parked tag where it was, marked handled.
        assert.equal(w.document.querySelector('[data-cmp-src]').getAttribute('data-cmp-handled'), '1');
    });

    it('frees a tag with conditions, into the parent it names, with their macros filled', async ( ) => {
        const html = page('<div id="slot"></div>' +
            '<script data-cmp-src="https://v.example/t.js?c=${SDDAN_GDPR_CONSENT}&g=${SDDAN_GDPR_APPLIES}"' +
            ' data-cmp-vendor="755" data-cmp-purposes="1,2" data-cmp-parent="slot"></script>' +
            '<iframe id="v" data-cmp-src="https://www.youtube.com/embed/x" data-cmp-purposes="1"></iframe>' +
            '<div id="n" data-cmp-src="https://n.example/"></div>');
        const { window: w } = boot({ code: unblock, html });
        await settle(10);
        const copy = w.document.querySelector('#slot > script');
        const tc = call(w, 'getTCData')[0].tcString;
        assert.equal(copy.getAttribute('src'), 'https://v.example/t.js?c=' + tc + '&g=1');
        assert.equal(w.document.getElementById('v').getAttribute('src'), 'https://www.youtube.com/embed/x');
        assert.equal(w.document.getElementById('n').getAttribute('src'), null);
    });

    it('never copies a script whose url is data:, however it is written', async ( ) => {
        const html = page(
            '<script data-cmp-src="data:text/javascript,window.ranA=1"></script>' +
            '<script data-cmp-src=" DA&#9;TA:text/javascript,window.ranB=1"></script>' +
            '<img id="i" data-cmp-src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">');
        const { window: w } = boot({ code: unblock, html });
        await settle(10);
        assert.equal(w.document.querySelectorAll('script[src]').length, 1, 'only their stub');
        // An image is no code: it is freed as theirs frees it.
        assert.match(w.document.getElementById('i').getAttribute('src'), /^data:image\/gif/);
    });

    it('frees a tag once, and never a javascript: one', async ( ) => {
        const html = page(COMMENTS +
            '<img id="j" data-cmp-src="javascript:alert(1)">');
        const { window: w } = boot({ code: unblock, html });
        await settle(10);
        w.eval(unblock);
        w.document.body.appendChild(w.document.createElement('p'));
        await settle(50);
        assert.equal(spot(w).length, 1);
        assert.equal(w.document.getElementById('j').getAttribute('src'), null);
    });

    it('frees a tag below it in the page, run at document_start', async ( ) => {
        const html = '<!doctype html><html><head>' +
            '<script>window.__sdcmpapi = function() {};</script>' +
            '<script>' + unblock + '</script>' +
            '</head><body><p>x</p>' + COMMENTS + '</body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        await new Promise(resolve => { w.addEventListener('load', resolve); });
        await settle(20);
        assert.equal(spot(w).length, 1);
        w.close();
    });

    it('still refuses: the record, the TCF answer and consent mode', async ( ) => {
        const { window: w } = boot({ code: unblock });
        await settle(10);
        const model = TCString.decode(call(w, 'getTCData')[0].tcString);
        assert.equal(model.purposeConsents.size, 0);
        assert.equal(model.vendorConsents.size, 0);
        assert.match(w.document.cookie, /euconsent-v2=/);
        assert.equal(Array.from(w.dataLayer).pop()[2].ad_storage, 'denied');
        assert.match(w.said[0], /^\[consent-rr\] sirdata-reject-unblock /);
    });
});

// Their cdn.sirdata.eu/youtube-iframe.js, cut to how it walls a frame: a
// createElement whose frames get a src setter and setAttribute of their own,
// and an observer that walls a frame as it goes in.
const WRAPPER = '(function() {' +
    ' var wall = function(u) { return "https://cdn.sirdata.eu/load_with_tcf.php?url=" + encodeURIComponent(u) + "&bg=ffffff"; };' +
    ' var yt = function(u) { return String(u || "").indexOf("https://www.youtube") === 0; };' +
    ' var make = document.createElement;' +
    ' document.createElement = function(t) {' +
    '  var e = make.call(document, t);' +
    '  if ( String(t).toLowerCase() !== "iframe" ) { return e; }' +
    '  Object.defineProperty(e, "src", { configurable: true,' +
    '   get: function() { return e.getAttribute("src"); },' +
    '   set: function(v) { Element.prototype.setAttribute.call(e, "src", yt(v) ? wall(v) : v); } });' +
    '  e.setAttribute = function(n, v) { if ( n === "src" ) { e.src = v; } else { Element.prototype.setAttribute.call(e, n, v); } };' +
    '  return e;' +
    ' };' +
    ' new MutationObserver(function(records) { records.forEach(function(r) {' +
    '  r.addedNodes.forEach(function(n) {' +
    '   if ( n.nodeName === "IFRAME" && yt(n.getAttribute("src")) ) { n.src = wall(n.getAttribute("src")); }' +
    '  }); }); }).observe(document.documentElement, { childList: true, subtree: true });' +
    '})();';

const WALLED = 'https://cdn.sirdata.eu/load_with_tcf.php?url=' +
    encodeURIComponent('https://www.youtube.com/embed/AAA') + '&bg=ffffff';

describe('sirdata YouTube wall', ( ) => {
    const walled = (code, html) => {
        const dom = boot({ code, html: page(html) });
        dom.window.eval(WRAPPER);
        return dom.window;
    };
    const add = (w, make) => {
        const frame = make();
        w.document.body.appendChild(frame);
        return frame;
    };

    it('unblock takes back a frame walled before it ran', async ( ) => {
        const w = walled(unblock, '<iframe id="p" src="' + WALLED + '"></iframe>');
        await settle(10);
        assert.equal(w.document.getElementById('p').getAttribute('src'), 'https://www.youtube.com/embed/AAA');
    });

    it('unblock takes back a frame their wrapper walls as it goes in, made either way', async ( ) => {
        const w = walled(unblock, '<p>x</p>');
        const made = add(w, ( ) => {
            const f = w.document.createElement('iframe');
            f.src = 'https://www.youtube.com/embed/BBB';
            return f;
        });
        w.document.body.insertAdjacentHTML('beforeend',
            '<iframe id="h" src="https://www.youtube.com/embed/CCC"></iframe>');
        await settle(20);
        assert.equal(made.getAttribute('src'), 'https://www.youtube.com/embed/BBB');
        assert.equal(w.document.getElementById('h').getAttribute('src'), 'https://www.youtube.com/embed/CCC');
        // A frame already in the page, given another video: walled again by
        // its setter, with nothing added to the page.
        made.src = 'https://www.youtube.com/embed/DDD';
        await settle(20);
        assert.equal(made.getAttribute('src'), 'https://www.youtube.com/embed/DDD');
    });

    it('unblock takes back a frame that goes in walled at once, before the next pass', async ( ) => {
        const w = walled(unblock, '<p>x</p>');
        await settle(150);
        // Made through their createElement, so walled before it is in the
        // page; and one inside another element.
        const made = add(w, ( ) => {
            const f = w.document.createElement('iframe');
            f.src = 'https://www.youtube.com/embed/BBB';
            return f;
        });
        const box = w.document.createElement('div');
        box.innerHTML = '<iframe id="in" src="' + WALLED + '"></iframe>';
        w.document.body.appendChild(box);
        await settle(5);
        assert.equal(made.getAttribute('src'), 'https://www.youtube.com/embed/BBB');
        assert.equal(w.document.getElementById('in').getAttribute('src'), 'https://www.youtube.com/embed/AAA');
    });

    it('unblock leaves a wall alone whose url is not YouTube', async ( ) => {
        const other = 'https://cdn.sirdata.eu/load_with_tcf.php?url=' +
            encodeURIComponent('https://evil.example/x') + '&bg=ffffff';
        // Nor a frame that is not the wall, carrying a YouTube url= of its own.
        const elsewhere = 'https://other.example/p?url=' +
            encodeURIComponent('https://www.youtube.com/embed/AAA');
        const w = walled(unblock, '<iframe id="p" src="' + other + '"></iframe>' +
            '<iframe id="q"></iframe>');
        await settle(10);
        w.document.getElementById('q').setAttribute('src', elsewhere);
        await settle(10);
        assert.equal(w.document.getElementById('p').getAttribute('src'), other);
        assert.equal(w.document.getElementById('q').getAttribute('src'), elsewhere);
    });

    it('reject leaves their wall, as their refusal does', async ( ) => {
        const w = walled(reject, '<iframe id="p" src="' + WALLED + '"></iframe>');
        w.document.body.insertAdjacentHTML('beforeend',
            '<iframe id="h" src="https://www.youtube.com/embed/CCC"></iframe>');
        await settle(20);
        assert.equal(w.document.getElementById('p').getAttribute('src'), WALLED);
        assert.match(w.document.getElementById('h').getAttribute('src'), /^https:\/\/cdn\.sirdata\.eu\//);
    });
});

describe('filters, sirdata', ( ) => {
    it('replaces every file of theirs under /js/, and nothing else', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.includes('consentframework') && /^[^!]/.test(line));
        assert.deepEqual(rules, [
            '||consentframework.com/js/$script,redirect=sirdata-reject.js',
        ]);
    });
});
