/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    extra/cxense.js is not a cookie-consent resource and is not built into
    dist/, so it is read from extra/ - but still through parseResources, so
    the uBO line rules that drop the header are exercised the way they ship.

    Every expectation about their SDK was read off the two start scripts:
    cdn.cxense.com/cx.js (119945 bytes, "Piano Browser SDK-cx@3.6.1") and
    cdn.cxense.com/cx.cce.js (26364 bytes, "2.0.67", not minified).
    See extra/cxense.md.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { parseResources, settle } from './helpers.mjs';

const HERE = path.join(import.meta.dirname, '..', 'extra', 'cxense.js');
let code = '';

before(async ( ) => {
    code = parseResources(await fs.readFile(HERE, 'utf8')).get('cxense.js');
    assert.ok(typeof code === 'string' && code.length !== 0);
});

// Their documented page-side snippet: the object and the queue, with calls
// already on it before either of their files arrives.
const SNIPPET = '<script>' +
    'window.cX = window.cX || {};' +
    'cX.callQueue = cX.callQueue || [];' +
    'cX.callQueue.push([ "setSiteId", "9222222222222222" ]);' +
    'cX.callQueue.push([ "sendPageViewEvent" ]);' +
    '</script>';

const boot = (options = {}) => {
    const head = (options.before || '') +
        '<script>' + code + '</script>' + (options.after || '');
    const dom = new JSDOM(
        '<!DOCTYPE html><html><head>' + head + '</head>' +
        '<body>' + (options.body || '<p id="content">x</p>') + '</body></html>',
        {
            runScripts: 'dangerously',
            url: options.url || 'https://www.example.com/page',
            virtualConsole: new VirtualConsole(),
        }
    );
    return dom;
};

const win = (options = {}) => boot(options).window;

/******************************************************************************/

describe('cxense, the surface it publishes', ( ) => {

    it('publishes their library and mirrors it onto cX, as theirs does', ( ) => {
        const w = win();
        assert.equal(typeof w.cX, 'object');
        assert.equal(typeof w.cX.library, 'object');
        assert.equal(w.cX.loaded, true);
        assert.equal(w.cX.version, '3.6.1');
        assert.equal(w.cX.CCE.version, '2.0.67');
        // Their bootstrap puts the SAME function objects on both, which is
        // why a page can hold either reference.
        assert.equal(w.cX.getUserId, w.cX.library.getUserId);
        assert.equal(w.cX.insertWidget, w.cX.library.insertWidget);
        assert.equal(w.cX.consent, w.cX.library.consent);
        assert.equal(w.cX.JSON, w.cX.library.JSON);
        assert.equal(w.cX.Array, w.cX.library.Array);
        assert.equal(w.cX.Object, w.cX.library.Object);
    });

    it('keeps an underscore member off cX, as theirs does', ( ) => {
        const w = win();
        assert.equal(typeof w.cX.library._domClosest, 'function');
        assert.equal(w.cX._domClosest, undefined);
    });

    it('carries both of the guards their own cx.cce.js stands down on', ( ) => {
        // _loadCxJs() returns early on the first, and the whole CCE
        // definition block is skipped on the second - so a real cx.cce.js
        // arriving after this file fetches nothing and replaces nothing.
        const w = win();
        assert.equal(typeof w.cX.library.jsonpRequest, 'function');
        assert.equal(typeof w.cX.CCE.library, 'object');
    });

    it('publishes window.ari and window.cxTest, as their two files do', ( ) => {
        const w = win();
        assert.equal(typeof w.ari, 'object');
        assert.equal(w.cxTest, w.cX.CCE);
    });

    it('leaves a global the page already owns, as their own line does', ( ) => {
        // Theirs is window.ari = window.ari || {}, so an id on the page
        // keeps the node. Refusing to BUILD on a node is a different
        // question, and it is only asked of cX.
        const w = win({ before: '<div id="ari"></div>' });
        assert.equal(w.ari, w.document.getElementById('ari'));
        assert.equal(typeof w.cX.library, 'object');
    });

});

describe('cxense, what it must not do', ( ) => {

    it('requests nothing, through any of the ways theirs does', async ( ) => {
        const w = win();
        const was = w.document.querySelectorAll('script').length;
        let images = 0;
        const RealImage = w.Image;
        w.Image = function() { images += 1; return new RealImage(); };
        w.cX.loadScript('https://cdn.cxense.com/cx.js');
        w.cX.jsonpRequest('https://api.cxense.com/public/widget/data?x=1',
            ( ) => { });
        w.cX.sync({ partner: 'liveramp', customerId: '1' });
        w.cX.cint('ttd');
        w.cX.sendPageViewEvent();
        w.cX.sendEvent('conversion', {}, {});
        w.cX.insertWidget({ widgetId: 'w' });
        w.cX.CCE.sendConversionEvent({}, {});
        await settle();
        assert.equal(w.document.querySelectorAll('script').length, was);
        assert.equal(images, 0);
        assert.equal(w.document.querySelectorAll('iframe').length, 0);
    });

    it('stores nothing of its own', async ( ) => {
        const w = win({ before: SNIPPET });
        await settle();
        assert.equal(w.document.cookie, '');
        w.cX.setCookie('cX_P', 'abc', 395, '/');
        w.cX.getSessionId();
        w.cX.CCE.init(null, 'recs', 'abcdefgh', 'timeHalf', ( ) => { });
        assert.equal(w.document.cookie, '');
        assert.equal(w.localStorage.length, 0);
        assert.equal(w.sessionStorage.length, 0);
    });

    it('answers false for the storage it does not use', ( ) => {
        const w = win();
        assert.equal(w.cX.hasLocalStorage(), false);
        assert.equal(w.cX.hasSessionStorage(), false);
        assert.equal(w.cX.env.hasLocalStorage, false);
        assert.equal(w.cX.env.hasSessionStorage, false);
        // Their Hr(): "https:" === protocol. The fixture is https.
        assert.equal(w.cX.env.isSecureProtocol, true);
        assert.equal(
            win({ url: 'http://www.example.com/page' }).cX.env.isSecureProtocol,
            false
        );
    });

    it('creates none of the five other globals theirs hooks', ( ) => {
        // initCampaignReporting() hooks Google Publisher Tag, Outbrain,
        // Taboola and Nativo to measure ad impressions, and installs
        // __pctx_connection__ so another Piano script can hand over its
        // cached data. Four of those belong to other vendors and the page
        // loads them itself; the fifth is a data hand-off.
        // Every entry point of theirs that reaches nc() or Da(): the
        // bootstrap, the campaign reporting it turns on, and the pageview
        // that installs the hand-off.
        const w = win();
        w.cX.initializePage(true);
        w.cX.initCampaignReporting();
        w.cX.sendPageViewEvent();
        w.cX.callQueue.push([ 'initCampaignReporting' ]);
        for ( const name of [ 'googletag', 'OBREvents', '_taboola', 'ntv',
            '__pctx_connection__' ] )
        {
            assert.equal(w[name], undefined, name);
        }
        // Their own options object is the page's, and stays the page's.
        assert.equal(w.cX.options, undefined);
    });

    it('claims no consent and installs no IAB api', ( ) => {
        const w = win();
        assert.equal(w.cX.hasConsent('pv'), false);
        assert.equal(w.cX.hasConsent('segment'), false);
        assert.equal(Object.keys(w.cX.allUserConsents()).length, 0);
        w.cX.setupTcfApi();
        w.cX.requireTcf20();
        w.cX.setupIabCmp();
        // __tcfapi is the site's real cmp's, and that has its own resource.
        assert.equal(w.__tcfapi, undefined);
        assert.equal(w.__gpp, undefined);
    });

    it('renders nothing, and will not run a response head', async ( ) => {
        const w = win();
        const was = w.document.querySelectorAll('script').length;
        w.eval('window.ranFromResponse = false;');
        w.cX.CCE.displayResult('content', {
            response: {
                items: [ { type: 'cx', url: 'https://x/', click_url: 'https://c/' } ],
                template: '<p>widget</p>',
                style: 'p{color:red}',
                head: 'window.ranFromResponse = true;',
            },
        }, {});
        w.cX.library._renderTemplate('<p>t</p>', 'content', {}, {});
        await settle();
        assert.equal(w.ranFromResponse, false);
        assert.equal(w.document.querySelectorAll('script').length, was);
        assert.equal(w.document.querySelectorAll('style').length, 0);
        assert.equal(w.document.getElementById('content').textContent, 'x');
    });

    it('will not eval a callback handed over as a string', async ( ) => {
        const w = win();
        w.eval('window.ranFromString = false;');
        w.cX.CCE._executeCallback('function(){ window.ranFromString = true; }',
            {}, {});
        await settle();
        assert.equal(w.ranFromString, false);
    });

});

describe('cxense, their records', ( ) => {

    const seeded = {
        before: '<script>' +
            'document.cookie = "cX_P=pppppppppppppppp; path=/";' +
            'document.cookie = "cX_S=ssssssssssssssss; path=/";' +
            'document.cookie = "gckp=gggggggggggggggg; path=/";' +
            'document.cookie = "_cookie_test=1; path=/";' +
            'document.cookie = "_ga=GA1.2.3; path=/";' +
            'document.cookie = "mine=keep; path=/";' +
            'localStorage.setItem("_cX_segmentInfo", "q_1_a.b");' +
            'localStorage.setItem("cX_lst", "1");' +
            'localStorage.setItem("theirs_not", "keep");' +
            'sessionStorage.setItem("_cX_S", "ssss");' +
            'sessionStorage.setItem("keepme", "keep");' +
            '</script>',
    };

    it('clears their cookies and web storage on the way in', ( ) => {
        const w = win(seeded);
        const held = String(w.document.cookie);
        assert.equal(held.includes('cX_P='), false, held);
        assert.equal(held.includes('cX_S='), false, held);
        assert.equal(held.includes('gckp='), false, held);
        assert.equal(held.includes('_cookie_test='), false, held);
        assert.equal(w.localStorage.getItem('_cX_segmentInfo'), null);
        assert.equal(w.localStorage.getItem('cX_lst'), null);
        assert.equal(w.sessionStorage.getItem('_cX_S'), null);
    });

    it('leaves everything that is not theirs alone', ( ) => {
        const w = win(seeded);
        const held = String(w.document.cookie);
        assert.ok(held.includes('_ga=GA1.2.3'), held);
        assert.ok(held.includes('mine=keep'), held);
        assert.equal(w.localStorage.getItem('theirs_not'), 'keep');
        assert.equal(w.sessionStorage.getItem('keepme'), 'keep');
    });

    it('says what it took on the console line', ( ) => {
        let line = '';
        const dom = new JSDOM(
            '<!DOCTYPE html><html><head>' + seeded.before +
            '<script>' +
            'console.info = function(text) { window.said = text; };' +
            '</script>' +
            '<script>' + code + '</script>' +
            '</head><body></body></html>',
            {
                runScripts: 'dangerously',
                url: 'https://www.example.com/page',
                virtualConsole: new VirtualConsole(),
            }
        );
        line = String(dom.window.said || '');
        assert.ok(line.startsWith('[consent-rr] cxense '), line);
        assert.ok(line.includes('sdk=3.6.1'), line);
        assert.ok(line.includes('cleared=4'), line);
        assert.ok(line.includes('storage=3'), line);
    });

});

describe('cxense, the call queue', ( ) => {

    it('adopts what the page pushed before it ran, and dispatches it',
    async ( ) => {
        const w = win({ before: SNIPPET });
        // Nothing has run yet: the drain is a timer, as theirs is.
        assert.equal(w.cX.getSiteId(), '0');
        await settle();
        assert.equal(w.cX.getSiteId(), '9222222222222222');
        assert.equal(w.cX.isPageViewReported(), true);
        assert.equal(w.cX.callQueue.length, 0);
    });

    it('drains a later push too, and asynchronously', async ( ) => {
        const w = win();
        w.eval(
            'window.seen = "never";' +
            'cX.callQueue.push([ "invoke", function() { window.seen = later; } ]);' +
            'var later = "declared after the push";'
        );
        assert.equal(w.seen, 'never');
        await settle();
        assert.equal(w.seen, 'declared after the push');
    });

    it('is not stranded by an entry it cannot use', async ( ) => {
        // Queued by the page BEFORE this ran, which is the case that
        // matters: those entries share one drain, so an early return
        // strands every entry after the bad one. A push made afterwards
        // schedules a drain of its own and would hide that.
        const w = win({ before: '<script>' +
            'window.reached = false;' +
            'window.cX = { callQueue: [' +
            '  [ "noSuchMember", 1 ],' +
            '  "not an array",' +
            '  [ "getUserSegmentIds", { persistedQueryId: "x" } ],' +
            '  [ "invoke", function() { window.reached = true; } ]' +
            '] };' +
            '</script>' });
        await settle();
        assert.equal(w.reached, true);
        assert.equal(w.cX.callQueue.length, 0);
    });

    it('drains a CCE queue the page filled before this ran', async ( ) => {
        // Their cce.js snippet, which comes with its own queue.
        const w = win({ before: '<script>' +
            'window.cX = window.cX || {};' +
            'cX.CCE = cX.CCE || {};' +
            'cX.CCE.callQueue = cX.CCE.callQueue || [];' +
            'window.cceRan = false;' +
            'cX.CCE.callQueue.push([ "invoke",' +
            '  function() { window.cceRan = true; } ]);' +
            '</script>' });
        await settle();
        assert.equal(w.cceRan, true);
        assert.equal(w.cX.CCE.callQueue.length, 0);
    });

    it('releases the consent queue when consent stops being required',
    async ( ) => {
        // Their _i(), from Ii(): m_usesConsent || _i(). A page that parked
        // calls there is waiting on exactly this.
        const w = win();
        w.eval(
            'window.freed = 0;' +
            'cX.requireConsent(true);' +
            'cX._consentCallQueue.push([ "invoke",' +
            '  function() { window.freed += 1; } ]);'
        );
        await settle();
        assert.equal(w.freed, 0, 'it ran before consent changed');
        w.cX.requireConsent(false);
        await settle();
        assert.equal(w.freed, 1);
        assert.equal(w.cX._consentCallQueue.length, 0);
    });

    it('releases the consent queue on their setConsent runCallQueue',
    async ( ) => {
        // Their Ai(): t && r && o && _i() - something given, the
        // runCallQueue option, and at least one consent granted.
        const w = win();
        w.eval(
            'window.freed = 0;' +
            'cX._consentCallQueue.push([ "invoke",' +
            '  function() { window.freed += 1; } ]);'
        );
        await settle();
        assert.equal(w.freed, 0);
        // No option: still parked, as theirs leaves it.
        w.cX.setConsent({ pv: true });
        await settle();
        assert.equal(w.freed, 0, 'runCallQueue was not asked for');
        // Granted nothing: still parked.
        w.cX.setConsent({ pv: false }, { runCallQueue: true });
        await settle();
        assert.equal(w.freed, 0, 'no consent was granted');
        w.cX.setConsent({ pv: true }, { runCallQueue: true });
        await settle();
        assert.equal(w.freed, 1);
    });

    it('terminates when a page has aliased its two queues', async ( ) => {
        // Moving one array into itself never empties it, so the release is
        // bounded by the length it read rather than by the queue going
        // empty. If this regresses the test hangs rather than fails, which
        // is why the bound is there and not a special case.
        const w = win();
        w.eval(
            'window.freed = 0;' +
            'cX._consentCallQueue = cX.callQueue;' +
            'cX._consentCallQueue.push([ "invoke",' +
            '  function() { window.freed += 1; } ]);'
        );
        w.cX.requireConsent(false);
        await settle();
        assert.equal(w.freed, 1);
    });

    it('schedules one drain for a run of pushes, not one each', async ( ) => {
        const w = win();
        // Past the drain this file schedules at startup, so the count below
        // is only what the pushes cost.
        await settle();
        let timers = 0;
        const real = w.setTimeout;
        w.setTimeout = function(...args) {
            timers += 1;
            return real.apply(w, args);
        };
        w.eval(
            'window.ran = 0;' +
            'for ( var i = 0; i < 20; i++ ) {' +
            '  cX.callQueue.push([ "invoke", function() { window.ran += 1; } ]);' +
            '}'
        );
        assert.equal(timers, 1, 'one timer per push rather than one in all');
        await settle();
        assert.equal(w.ran, 20);
        // The flag clears before the drain runs, so the next push schedules.
        w.cX.callQueue.push([ 'invoke', ( ) => { } ]);
        assert.equal(timers, 2);
    });

    it('dispatches only to an own member, not an inherited one', async ( ) => {
        // toString and constructor are reached but do nothing observable,
        // so the test has to plant a member on the prototype chain to see
        // whether the lookup walks it.
        const w = win();
        w.eval(
            'window.inherited = 0;' +
            'window.after = false;' +
            'Object.prototype.plantedByTest = function() {' +
            '  window.inherited += 1; };' +
            'cX.callQueue.push([ "plantedByTest" ]);' +
            'cX.callQueue.push([ "toString" ]);' +
            'cX.callQueue.push([ "invoke", function() { window.after = true; } ]);'
        );
        await settle();
        w.eval('delete Object.prototype.plantedByTest;');
        assert.equal(w.inherited, 0, 'the drain walked the prototype chain');
        assert.equal(w.after, true, 'and it stranded the rest');
        assert.equal(w.cX.callQueue.length, 0);
    });

    it('parks a prebid call and never drains it, as theirs does', async ( ) => {
        const w = win();
        w.cX.callQueue.push([ 'prebid', 'setConfig', {} ]);
        await settle();
        assert.equal(w.cX._prebidCallQueue.length, 1);
        assert.equal(w.cX._prebidCallQueue[0][1], 'setConfig');
        assert.equal(w.cX.callQueue.length, 0);
    });

});

describe('cxense, the calls a page waits on', ( ) => {

    it('answers getUserSegmentIds with the caller defaultValue', async ( ) => {
        const w = win();
        const got = [];
        const out = w.cX.getUserSegmentIds({
            persistedQueryId: 'abcdefgh',
            defaultValue: [ 'all' ],
            callback: ids => { got.push(ids); },
        });
        assert.equal(out.length, 1);
        assert.equal(out[0], 'all');
        await settle();
        assert.equal(got.length, 1);
        assert.equal(got[0][0], 'all');
    });

    it('validates persistedQueryId before anything else, as theirs does',
    ( ) => {
        const w = win();
        assert.throws(
            ( ) => w.cX.getUserSegmentIds({ persistedQueryId: 'abc' }),
            /persistedQueryId/
        );
        assert.throws(( ) => w.cX.getSegments('abc'), /persistedQueryId/);
    });

    it('answers getSegments with an empty list, in both call forms',
    async ( ) => {
        const w = win();
        const got = [];
        w.cX.getSegments('abcdefgh', list => { got.push(list); });
        w.cX.getSegments({
            persistedQueryId: 'abcdefgh',
            callback: list => { got.push(list); },
        });
        await settle();
        assert.equal(got.length, 2);
        assert.equal(got[0].length, 0);
        assert.equal(got[1].length, 0);
    });

    it('runs the sendPageViewEvent callback, with their own object',
    async ( ) => {
        const w = win();
        let answered;
        w.cX.sendPageViewEvent({ assetId: 'a1' }, result => { answered = result; });
        await settle();
        assert.equal(typeof answered, 'object');
        assert.equal(answered.url, '');
        assert.equal(answered.isAnonymous, true);
        assert.equal(answered.context.assetId, 'a1');
    });

    it('answers insertWidget with a response shape, not undefined',
    async ( ) => {
        // A real cx.cce.js may be the reader, and it goes straight to
        // data.response.items.
        const w = win();
        let data;
        let impression = 0;
        w.cX.insertWidget({
            widgetId: 'abcdef',
            targetElementId: 'content',
            renderFunction: body => { data = body; },
            onImpressionResult: ( ) => { impression += 1; },
        });
        await settle();
        assert.equal(typeof data, 'object');
        assert.equal(data.response.items.length, 0);
        assert.equal(data.response.template, '');
        assert.equal(impression, 1);
    });

    it('runs a CCE widget callback through insertWidget', async ( ) => {
        const w = win();
        let seen;
        w.cX.CCE.run({ widgetId: 'abcdef', targetElementId: 'content' }, {},
            body => { seen = body; });
        await settle();
        assert.equal(typeof seen, 'object');
        assert.equal(seen.response.items.length, 0);
    });

    it('still throws on a CCE run with no widgetId, as theirs does', ( ) => {
        const w = win();
        assert.throws(( ) => w.cX.CCE.run({}, {}, ( ) => { }));
    });

    it('answers a CCE test with the control arm, which is the page as it is',
    async ( ) => {
        const w = win();
        let ran = 0;
        w.cX.CCE.runTest('t1', 'content', 0.5, { widgetId: 'abcdef' }, {},
            ( ) => { ran += 1; });
        await settle();
        assert.equal(ran, 1);
        assert.equal(w.document.getElementById('content').textContent, 'x');
    });

    it('orders a CCE queue call against a cX one, through the main queue',
    async ( ) => {
        const w = win();
        w.eval(
            'window.order = [];' +
            'cX.callQueue.push([ "invoke", function() { window.order.push("cx"); } ]);' +
            'cX.CCE.callQueue = cX.CCE.callQueue || [];' +
            'cX.CCE.callQueue.push([ "invoke", function() { window.order.push("cce"); } ]);'
        );
        await settle();
        assert.deepEqual([ ...w.order ], [ 'cx', 'cce' ]);
    });

    it('answers client storage, where there is nothing to read', async ( ) => {
        const w = win();
        const got = [];
        w.cX.getClientStorageVariable('ns', 'name', {
            success: value => { got.push(value); },
            error: ( ) => { got.push('error'); },
        });
        await settle();
        assert.deepEqual(got, [ null ]);
    });

});

describe('cxense, the helpers a page and their templates call', ( ) => {

    it('keeps the pure ones working', ( ) => {
        const w = win({ url: 'https://www.example.com/p?a=1&b=2#c=3' });
        // jsdom objects carry its realm's prototypes, so these compare as
        // json rather than by deepEqual, which checks the prototype too.
        const same = (value, want) =>
            assert.equal(JSON.stringify(value), JSON.stringify(want));
        same(w.cX.parseUrlArgs(), { a: '1', b: '2' });
        same(w.cX.parseHashArgs(), { c: '3' });
        assert.equal(w.cX.getHashFragment(), 'c=3');
        same(w.cX.decodeUrlEncodedNameValuePairs('?x=y&x=z'),
            { x: [ 'y', 'z' ] });
        assert.equal(w.cX.trim('  a  '), 'a');
        assert.equal(w.cX.isArray([]), true);
        assert.equal(w.cX.isObject({}), true);
        assert.equal(w.cX.isObject([]), false);
        same(w.cX.combineKeywordsIntoArray('a', [ 'a', 'b' ]), [ 'a', 'b' ]);
        same(w.cX.parseMargins('1 2 3 4'),
            { left: 4, top: 1, right: 2, bottom: 3 });
        // Their shorthand: one value all round, two vertical/horizontal,
        // and three takes the left from the right.
        same(w.cX.parseMargins('5'), { left: 5, top: 5, right: 5, bottom: 5 });
        same(w.cX.parseMargins('1 2'), { left: 2, top: 1, right: 2, bottom: 1 });
        same(w.cX.parseMargins('1 2 3'), { left: 2, top: 1, right: 2, bottom: 3 });
        assert.equal(w.cX.getRandomString().length, 16);
        assert.equal(w.cX.getSessionId(), w.cX.getSessionId());
        assert.equal(w.cX.makeUrlEndpoint('api', 'public/widget/data'),
            'https://api.cxense.com/public/widget/data');
        same(w.cX.Object.keys({ a: 1, b: 2 }), [ 'a', 'b' ]);
        assert.equal(w.cX.Array.some([ 1, 2 ], n => n === 2), true);
    });

    it('keeps the raw custom parameters their CCE reads back', ( ) => {
        const w = win();
        w.cX.setCustomParameters({ userState: 'anon', tags: [ 'b', 'a' ] });
        assert.equal(w.cX.library.m_rawCustomParameters.userState, 'anon');
        const context = w.cX.CCE._applyContext({}, { widgetId: 'w' });
        const found = context.context.parameters
            .filter(param => param.key === 'userState');
        assert.equal(found.length, 1);
        assert.equal(found[0].value, 'anon');
        assert.ok(context.context.categories.testgroup.length !== 0);
    });

    it('does not grow the utm parameters on every pageview', async ( ) => {
        // Their init() pushes without looking and CCE.sendPageViewEvent
        // calls init() each time, so an SPA reporting per route grew this
        // by three a call - and _applyContext copies all of them into
        // every widget context.
        const w = win({
            url: 'https://www.example.com/p?utm_source=a&utm_medium=b' +
                '&utm_campaign=c',
        });
        await settle();
        for ( let i = 0; i < 5; i++ ) {
            w.cX.CCE.sendPageViewEvent('recs', 'abcdefgh', {}, ( ) => { });
        }
        await settle();
        assert.equal(w.cX.CCE.library.utmParams.length, 3);
        const context = w.cX.CCE.library._applyContext({}, { widgetId: 'w' });
        const utm = context.context.parameters
            .filter(param => param.key.indexOf('utm_') === 0);
        assert.equal(utm.length, 3);
    });

    it('names an element for getDivId and gives the id back', ( ) => {
        const w = win({ body: '<div class="cx-recs"></div>' });
        assert.equal(w.cX.CCE.getDivId('cx-recs'), 'cx-recs-01');
        assert.equal(w.document.querySelector('.cx-recs').id, 'cx-recs-01');
        assert.equal(w.cX.CCE.getDivId('nothing-here'), null);
    });

    it('carries their state set, on the library where theirs lives', ( ) => {
        // cx.cce.js reads cX.library.m_rawCustomParameters by that name,
        // and a page can read any of them. Their initialised values.
        const w = win();
        const lib = w.cX.library;
        assert.equal(lib.m_siteId, '0');
        assert.equal(lib.m_accountId, '0');
        assert.equal(lib.m_previousPageViewReport, null);
        assert.equal(lib.m_useCases, 0);
        assert.equal(typeof lib.m_rawCustomParameters, 'object');
        assert.equal(Array.isArray(lib.m_customParameters), true);
        assert.equal(typeof lib.m_activityState, 'object');
        assert.equal(typeof lib.m_clientStorage.messageContexts, 'object');
        // Their own bit 3, which requireOnlyFirstPartyIds clears.
        lib.m_useCases = 15;
        w.cX.requireOnlyFirstPartyIds();
        assert.equal(lib.m_useCases, 7);
    });

    it('answers a click tracker with their own id shape', ( ) => {
        // A template uses what comes back as an element id, so the shape
        // is the contract: cXLinkId plus their sixteen base-36 characters.
        const w = win();
        for ( const id of [
            w.cX.clickTracker('https://c.example/1', null, ( ) => { }),
            w.cX.CCE.clickTracker({ click_url: 'https://c.example/1' },
                ( ) => { }, {}),
        ] ) {
            assert.equal(typeof id, 'string');
            assert.ok(id.startsWith('cXLinkId'), id);
            assert.equal(id.length, 'cXLinkId'.length + 16, id);
        }
        // Two calls, two ids - a template can place more than one link.
        assert.notEqual(w.cX.clickTracker('u'), w.cX.clickTracker('u'));
    });

    it('answers getTopLevelDomain on a host with one label too', ( ) => {
        // A single-label host - localhost, an intranet name - takes the
        // branch no other test did, and a refactor once left a free
        // variable on it.
        assert.equal(
            win({ url: 'https://www.example.co.uk/p' }).cX.getTopLevelDomain(),
            'co.uk'
        );
        assert.equal(
            win({ url: 'https://example.com/p' }).cX.getTopLevelDomain(),
            'example.com'
        );
        assert.equal(
            win({ url: 'http://localhost/p' }).cX.getTopLevelDomain(),
            'localhost'
        );
    });

    it('answers every published member rather than throwing', ( ) => {
        // The guard that would have caught the free variable above: call
        // the whole surface with benign arguments, on a one-label host so
        // the short branches are taken. The four exceptions each throw in
        // their build too, on the same input - mi(e) is e || location.href,
        // and _domMatches is Element.prototype.matches.call(e, t).
        const args = {
            getUserSegmentIds: [ { persistedQueryId: 'abcdefgh' } ],
            getSegments: [ 'abcdefgh', ( ) => { } ],
            run: [ { widgetId: 'abcdef' }, {}, ( ) => { } ],
            runCxVersion: [ null, null, { widgetId: 'w' }, {}, ( ) => { } ],
            render: [ 'content', { response: { items: [] } }, {}, ( ) => { } ],
            _renderFunction: [ { response: { items: [] } }, {}, {}, ( ) => { } ],
            _isIgnoredResponse: [ { response: { items: [] } } ],
            displayResult: [ 'content', { response: { items: [] } }, {} ],
            setSnapPoints: [ [ { min: 0, name: 'a' } ] ],
            isTextNode: [ { nodeName: '#text', data: 'x' } ],
            getNodeValue: [ { nodeName: '#text', data: 'x' } ],
            setNodeValue: [ { nodeName: '#text', data: 'x' }, 'y' ],
            getAllText: [ { a: 'x' } ],
            makeUrlEndpoint: [ 'api', 'p' ],
            getElementPosition: [ null ],
            runMulti: [ [] ],
            init: [ null, 'p', 'abcdefgh', 'timeHalf', ( ) => { } ],
            sendPageViewEvent: [ {}, ( ) => { } ],
            _executeCallback: [ ( ) => { }, {}, {} ],
            invoke: [ ( ) => { } ],
        };
        // Theirs throws on the same input, so this file does too.
        const theirs = new Set([ 'parseHashArgs', 'getHashFragment',
            '_domMatches', '_domClosest', '_getElemLink' ]);
        const w = win({ url: 'http://localhost/page' });
        const threw = [];
        for ( const obj of [ w.cX.library, w.cX.CCE.library ] ) {
            for ( const name of Object.keys(obj) ) {
                if ( typeof obj[name] !== 'function' ) { continue; }
                if ( theirs.has(name) ) { continue; }
                try { obj[name].apply(obj, args[name] || [ {}, {}, ( ) => { } ]); }
                catch ( ex ) {
                    // The three that validate are meant to throw on this.
                    if ( /persistedQueryId|widgetId/.test(ex.message) ) { continue; }
                    threw.push(name + ': ' + ex.message);
                }
            }
        }
        assert.deepEqual(threw, []);
    });

    it('answers getUserId with their own denied-consent null', ( ) => {
        const w = win();
        assert.equal(w.cX.getUserId(), null);
        assert.equal(w.cX.getCxenseUserId(), null);
        assert.equal(w.cX.getPageContext().userId, null);
        assert.equal(w.cX.getCookie('cX_P'), undefined);
    });

});

describe('cxense, standing down', ( ) => {

    it('leaves a real SDK that is already up alone', ( ) => {
        const theirs = '<script>' +
            'window.cX = { library: { jsonpRequest: function() {}, ' +
            'getUserId: function() { return "theirs"; } }, version: "3.5.0" };' +
            '</script>';
        const w = win({ before: theirs });
        assert.equal(w.cX.version, '3.5.0');
        assert.equal(w.cX.library.getUserId(), 'theirs');
        assert.equal(w.cX.library.consentRR, undefined);
        assert.equal(w.cX.CCE, undefined);
    });

    it('leaves its own first copy standing when both files point here',
    async ( ) => {
        // Both of their start scripts can carry the same redirect.
        const w = win({ after: '<script>' + code + '</script>' });
        const first = w.cX.library;
        assert.equal(first.consentRR.length !== 0, true);
        w.eval(
            'window.ran = 0;' +
            'cX.callQueue.push([ "invoke", function() { window.ran += 1; } ]);'
        );
        await settle();
        assert.equal(w.cX.library, first);
        assert.equal(w.ran, 1, 'the queue drained twice');
    });

    it('hangs nothing off a page element that shadows the global', async ( ) => {
        // An id makes a named property of the window, and their own
        // snippet - window.cX = window.cX || {} - would build on the node.
        const w = win({
            before: '<div id="cX"></div>',
            body: '<p id="content">x</p>',
        });
        assert.equal(typeof w.cX.library, 'object');
        assert.equal(w.cX.nodeType, undefined);
        assert.equal(w.document.getElementById('cX').library, undefined);
    });

    it('takes every queue off the shadowing element, not only the first',
    async ( ) => {
        // cX.CCE is reached through the same refused value, so their cce
        // snippet's queue is on the node too.
        const w = win({
            before: '<div id="cX"></div><script>' +
                'window.ran = [];' +
                'window.cX.callQueue = [ [ "setSiteId", "7777777777777777" ] ];' +
                'window.cX._consentCallQueue = [ [ "invoke",' +
                '  function() { window.ran.push("consent"); } ] ];' +
                'window.cX._prebidCallQueue = [ [ "prebid", "parked" ] ];' +
                'window.cX.CCE = { callQueue: [ [ "invoke",' +
                '  function() { window.ran.push("cce"); } ] ] };' +
                '</script>',
        });
        await settle();
        assert.equal(w.cX.getSiteId(), '7777777777777777');
        assert.deepEqual([ ...w.ran ], [ 'cce' ], 'the CCE queue was dropped');
        // Theirs never drains either of these two; both must survive.
        assert.equal(w.cX._consentCallQueue.length, 1);
        assert.equal(w.cX._prebidCallQueue.length, 1);
        w.cX.requireConsent(false);
        await settle();
        assert.deepEqual([ ...w.ran ], [ 'cce', 'consent' ]);
    });

});

// cx.cce.js reduced to the parts a replacement meets: the two guards, the
// queue drain that routes through cX.callQueue, the loop that copies the
// library onto cX.CCE, and window.cxTest. Reproduced from the real file,
// which ships unminified - the real file is never run here.
const THEIR_CCE = '<script>' +
    'try {' +
    'var cX = window.cX = window.cX || {};' +
    'cX.callQueue = cX.callQueue || [];' +
    'cX.CCE = cX.CCE || {};' +
    'cX.CCE.callQueue = cX.CCE.callQueue || [];' +
    'if (!cX.CCE.library) {' +
    '  cX.CCE.library = { version: "2.0.67", theirs: true,' +
    '    run: function() { window.theirRunRan = true; },' +
    '    _loadCxJs: function() {' +
    '      if (cX.library && cX.library.jsonpRequest) { return }' +
    '      var e = document.createElement("script");' +
    '      e.src = "https://cdn.cxense.com/cx.js";' +
    '      var t = document.getElementsByTagName("script")[0];' +
    '      t.parentNode.insertBefore(e, t)' +
    '    } };' +
    '  cX.CCE.library._loadCxJs()' +
    '}' +
    'function cxCCE_callQueueExecute() {' +
    '  try { var c = null; while (c = cX.CCE.callQueue.shift()) {' +
    '    try { var n = c[0]; var a = c.slice(1);' +
    '      cX.callQueue.push([ "invoke", function(ln, la) {' +
    '        return function() {' +
    '          cX.CCE.library[ln].apply(cX.CCE.library, la) } }(n, a) ])' +
    '    } catch (e) {} } } catch (e) {}' +
    '}' +
    'setTimeout(cxCCE_callQueueExecute, 25);' +
    'cX.CCE.callQueue.push = function() {' +
    '  Array.prototype.push.apply(this, arguments);' +
    '  setTimeout(cxCCE_callQueueExecute, 1); return this.length };' +
    '(function() { for (var p in cX.CCE.library) {' +
    '  if (cX.CCE.library.hasOwnProperty(p)) {' +
    '    cX.CCE[p] = cX.CCE.library[p] } } })();' +
    'if (!window.cxTest) { window.cxTest = cX.CCE }' +
    '} catch (e) {}' +
    '</script>';

describe('cxense, a real page call sequence', ( ) => {

    // Reconstructed from a widget request a live publisher page made:
    //   context.parameters  userState=anon, hasSubThisMarket=no,
    //                       newsMarket=sanfrancisco, testgroup=37
    //   context.categories  testgroup "37"
    //   user.ids            usi=<16 base36>, acb=<30 hex>
    //   widgetId 8d0ab3f9..., resizeToContentSize, useSecureUrls
    // So the page calls setSiteId, setCustomParameters, addExternalId,
    // sendPageViewEvent, CCE.setTestGroup and CCE.run - and reads
    // getUserId back inside its own invoke.
    const THEIR_PAGE = '<script>' +
        'window.cX = window.cX || {}; cX.callQueue = cX.callQueue || [];' +
        'cX.callQueue.push([ "setSiteId", "1136312745665585376" ]);' +
        'cX.callQueue.push([ "setCustomParameters", {' +
        '  userState: "anon", hasSubThisMarket: "no",' +
        '  newsMarket: "sanfrancisco" } ]);' +
        'cX.callQueue.push([ "addExternalId",' +
        '  { id: "cbdb51309a6977cdcfd84f6c7d6752", type: "acb" } ]);' +
        'cX.callQueue.push([ "sendPageViewEvent" ]);' +
        'cX.CCE = cX.CCE || {}; cX.CCE.callQueue = cX.CCE.callQueue || [];' +
        'cX.CCE.callQueue.push([ "setTestGroup", 37 ]);' +
        'window.out = { threw: [], read: [], segments: null, items: null };' +
        'cX.callQueue.push([ "invoke", function() {' +
        '  try {' +
        '    window.out.read.push(String(cX.getUserId()));' +
        '    window.out.read.push(cX.getSiteId());' +
        '    cX.getUserSegmentIds({ persistedQueryId: "abcdefghij",' +
        '      defaultValue: [ "anon" ],' +
        '      callback: function(s) { window.out.segments = s.join(","); } });' +
        '    cX.CCE.run({ widgetId: "8d0ab3f9", targetElementId: "cx-recs",' +
        '      resizeToContentSize: true, useSecureUrls: true },' +
        '      { context: { categories: { testgroup: "37" } } },' +
        '      function(data) { window.out.items = data.response.items.length; });' +
        '  } catch ( ex ) { window.out.threw.push(String(ex)); }' +
        '} ]);' +
        '</script>';

    it('runs it end to end, and asks for nothing', async ( ) => {
        const w = win({
            before: THEIR_PAGE,
            body: '<div id="cx-recs"></div><p id="content">article</p>',
            url: 'https://www.example.com/sanfrancisco/news/x.html',
        });
        await settle(60);
        assert.deepEqual([ ...w.out.threw ], []);
        // Their own fo() answers Fi("cX_P"), which is undefined before the
        // cookie exists, so a page that survives a first visit survives
        // this answer too.
        assert.equal(w.out.read[0], 'null');
        assert.equal(w.out.read[1], '1136312745665585376');
        assert.equal(w.out.segments, 'anon', 'the page got its own default');
        assert.equal(w.out.items, 0, 'the widget callback never ran');
        assert.equal(w.cX.isPageViewReported(), true);
        assert.equal(
            w.cX.library.m_rawCustomParameters.newsMarket, 'sanfrancisco');
        assert.equal(w.cX.library.m_externalUserIds.length, 1);
        assert.equal(w.cX.library.m_externalUserIds[0].type, 'acb');
        // And the whole point: nothing left the page, nothing was stored,
        // and their container is untouched.
        assert.equal(w.document.cookie, '');
        assert.equal(w.localStorage.length, 0);
        assert.equal(
            w.document.querySelectorAll('script[src],iframe,img').length, 0);
        assert.equal(w.document.getElementById('cx-recs').innerHTML, '');
    });

});

describe('cxense, a real cx.cce.js arriving after it', ( ) => {

    const after = ( ) => win({ after: THEIR_CCE });

    it('fetches no cx.js, because jsonpRequest is standing', ( ) => {
        const w = after();
        const srcs = [ ...w.document.querySelectorAll('script') ]
            .map(tag => tag.src)
            .filter(src => src !== '');
        assert.deepEqual(srcs, [], 'their _loadCxJs ran');
    });

    it('redefines no CCE library, because one is standing', ( ) => {
        const w = after();
        assert.equal(w.cX.CCE.library.theirs, undefined);
        assert.equal(w.cX.CCE.library.version, '2.0.67');
        assert.equal(typeof w.cX.CCE.library.insertMaster, 'function');
    });

    it('still runs a CCE call through this file, on their own drain',
    async ( ) => {
        // Their tail replaces the push override with their own, so the
        // route is theirs from here: CCE queue -> cX.callQueue invoke ->
        // cX.CCE.library[name], which is this file's member.
        const w = after();
        let seen;
        w.cX.CCE.callQueue.push([ 'run',
            { widgetId: 'abcdef', targetElementId: 'content' }, {},
            body => { seen = body; } ]);
        await settle(80);
        assert.equal(typeof seen, 'object');
        assert.equal(seen.response.items.length, 0);
        assert.equal(w.theirRunRan, undefined, 'their run() was reached');
    });

});

describe('filters, cxense', ( ) => {

    let rules = [];

    before(async ( ) => {
        const text = await fs.readFile(HERE, 'utf8');
        rules = text.split('\n')
            .map(line => line.replace(/^\/\/\s*/, '').trim())
            .filter(line => line.startsWith('||'));
    });

    it('leads with a redirect for each of the two start scripts', ( ) => {
        const redirects = rules.filter(rule => rule.includes('redirect='));
        // Two for cxense.com, plus the white-label example.
        assert.equal(redirects.length, 3);
        assert.ok(rules.indexOf(redirects[0]) === 0, 'the redirect moved down');
        for ( const rule of redirects ) {
            assert.ok(rule.endsWith('$script,redirect=cxense.js'), rule);
        }
        assert.ok(redirects.some(rule => rule.startsWith('||cxense.com/cx.js$')),
            'cx.js lost its rule');
        assert.ok(
            redirects.some(rule => rule.startsWith('||cxense.com/cx.cce.js$')),
            'cx.cce.js lost its rule - each of their files loads the other'
        );
    });

    it('offers a plain block for Chromium, with no option at all', ( ) => {
        const blocks = rules.filter(rule => rule.includes('$') === false);
        assert.equal(blocks.length, 2, 'the Chromium rules moved');
        for ( const rule of blocks ) {
            assert.equal(rule.includes('$'), false, rule);
        }
    });

    it('reaches both of their hosts, because both serve the same bytes', ( ) => {
        const patterns = rules
            .filter(rule => rule.startsWith('||cxense.com/'))
            .map(rule => rule.slice(2).split('$')[0]);
        const matches = url => patterns.some(pattern => {
            const [ host, ...rest ] = pattern.split('/');
            const at = url.indexOf('://');
            const after = url.slice(at + 3);
            const slash = after.indexOf('/');
            const seen = after.slice(0, slash);
            const tail = after.slice(slash);
            if ( seen !== host && seen.endsWith('.' + host) === false ) {
                return false;
            }
            return tail.startsWith('/' + rest.join('/'));
        });
        assert.ok(matches('https://cdn.cxense.com/cx.js'));
        assert.ok(matches('https://scdn.cxense.com/cx.js'));
        assert.ok(matches('https://cdn.cxense.com/cx.cce.js'));
        assert.ok(matches('https://scdn.cxense.com/cx.cce.js'));
        // Not the widget request, which is a different rule's job.
        assert.equal(
            matches('https://api.cxense.com/public/widget/data?json=%7B%7D'),
            false
        );
    });

});
