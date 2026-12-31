/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { filtersText, loadResources, runDom, versions } from './helpers.mjs';

const URL = 'https://www.augsburger-allgemeine.de/panorama/x';

// The page's own setup, as augsburger-allgemeine.de and mainpost.de carry it:
// PD_PS with its config and delegates, then the InitLayer callbacks, then
// their loader's tag.
const SETUP =
    'window.COPLA = { enabled: [], heard: [], reloaded: 0 };' +
    'window.PD_PS = { botMode: false, config: { purGatewayLayer: {' +
    '  suppressGatewayLayer: false,' +
    '  delegates: { getPurGrantStatus: function() { return document.cookie.indexOf("cpl-pur=1") !== -1; } }' +
    '} } };' +
    'window.PD_PS_InitLayer = window.PD_PS_InitLayer || [];' +
    'window.PD_PS_InitLayer.push(function() {' +
    '  PD_PS.EventDispatcher.addEventListener(function(event) {' +
    '    COPLA.heard.push(event);' +
    '    if ( event.source === "CMP" && event.type === "ON_DENY_ALL_SERVICES" ) { COPLA.reloaded += 1; }' +
    '  });' +
    '  PD_PS.CMP.addObserver(function(event) {' +
    '    if ( !event.cmpWorkflowCompleted ) { return; }' +
    '    document.querySelectorAll("template[data-script-consent-required]:not([data-consent-initialised])")' +
    '      .forEach(function(t) {' +
    '        if ( PD_PS.CMP.hasConsent(t.dataset.scriptConsentRequired) ) {' +
    '          t.setAttribute("data-consent-initialised", ""); COPLA.enabled.push(t.dataset.scriptConsentRequired);' +
    '        }' +
    '      });' +
    '    COPLA.observed = event;' +
    '  });' +
    '});';

const TAG = '<script id="PrivacyServiceLoader" config="Z997N9" gatewayLayerContainer="pur_layer"' +
    ' src="https://privacy-service.mgpd.de/live/PrivacyService_Loader.bundle.js"></' + 'script>';
const PAGE = '<html><head>' + TAG + '</head><body>' +
    '<template data-script-consent-required="uc_S1pcEj_jZX"><p>ad</p></template>' +
    '<div id="pur_layer"></div></body></html>';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('pdprivacy-reject.js');
});

const open = (options = {}) => runDom(reject, URL, options.html || PAGE, w => {
    w.eval(SETUP);
    if ( typeof options.before === 'function' ) { options.before(w); }
});

const tick = w => new Promise(resolve => { w.setTimeout(resolve, 20); });

describe('pdprivacy-reject', ( ) => {
    it('is in the filter list and has a version', ( ) => {
        assert.match(filtersText, /redirect=pdprivacy-reject\.js/);
        assert.equal(versions.pdprivacy, '1.0.5');
    });

    it('runs the parked callbacks with the workflow completed, refusing every vendor', async ( ) => {
        const w = open().window;
        await tick(w);
        assert.equal(w.COPLA.observed.cmpWorkflowCompleted, true);
        assert.equal(w.COPLA.observed.areAllConsentsAccepted, false);
        assert.deepEqual([ ...w.COPLA.enabled ], []);
        assert.equal(w.PD_PS.CMP.hasConsent('uc_S1pcEj_jZX'), false);
        assert.equal(w.document.querySelector('template').hasAttribute('data-consent-initialised'), false);
    });

    // Their pages reload on a deny event, so none is sent.
    it('dispatches nothing to the listener the page registers', async ( ) => {
        const w = open().window;
        await tick(w);
        assert.equal(w.COPLA.heard.length, 0);
        assert.equal(w.COPLA.reloaded, 0);
    });

    // Their loader drains the queue once its bundle is in, after the page's
    // head: so a callback pushed late still runs.
    it('runs a callback pushed after the queue is drained', async ( ) => {
        const w = open().window;
        await tick(w);
        let ran = false;
        w.PD_PS_InitLayer.push(( ) => { ran = true; });
        assert.equal(ran, true);
    });

    it('waits for the document before draining, as their bundle load does', ( ) => {
        const dom = new JSDOM('<html><head></head><body></body></html>', {
            runScripts: 'outside-only', url: URL, virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        Object.defineProperty(w.document, 'readyState', { configurable: true, get: ( ) => 'loading' });
        w.eval(SETUP);
        w.eval(reject);
        assert.equal(w.COPLA.observed, undefined);
        delete w.document.readyState;
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        assert.equal(w.COPLA.observed.cmpWorkflowCompleted, true);
    });

    it('keeps the page config and answers the footer settings link', async ( ) => {
        const w = open().window;
        assert.equal(typeof w.PD_PS.config.purGatewayLayer.delegates.getPurGrantStatus, 'function');
        assert.equal(w.PD_PS.configId, 'Z997N9');
        await w.PD_PS.CMP.showSecondLayer();
        assert.equal(w.PD_PS.CMP.isConsentRequired(), false);
        assert.equal(w.PD_PS.CMP.areAllConsentsAccepted(), false);
        assert.equal(typeof w.PD_PS.PrivacyGuard.browse, 'function');
        w.PD_PS.PrivacyGuard.browse();
    });

    it('puts up no wall and loads nothing', async ( ) => {
        const w = open().window;
        await tick(w);
        assert.equal(w.document.getElementById('pur_layer').childNodes.length, 0);
        assert.equal(w.document.querySelectorAll('script').length, 1);
        assert.equal(w.PD_PS.GatewayLayer.getPurStatus().status.showGatewayLayer, false);
    });

    it('tells a PUR subscriber so, from the page delegate', ( ) => {
        const w = open({ before: w_ => { w_.document.cookie = 'cpl-pur=1'; } }).window;
        assert.equal(w.PD_PS.GatewayLayer.hasPurGrantSync(), true);
        const w2 = open().window;
        assert.equal(w2.PD_PS.GatewayLayer.hasPurGrantSync(), false);
    });

    // Injected as a scriptlet it runs before the page's head, which then
    // assigns its own window.PD_PS.
    it('keeps its API through the page setting PD_PS after it', async ( ) => {
        const dom = new JSDOM('<html><head></head><body></body></html>', {
            runScripts: 'outside-only', url: URL, virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        w.eval(reject);
        w.document.cookie = 'cpl-pur=1';
        w.eval(SETUP);
        await tick(w);
        assert.equal(w.PD_PS.CMP.hasConsent('uc_S1pcEj_jZX'), false);
        assert.equal(w.COPLA.observed.cmpWorkflowCompleted, true);
        assert.equal(w.PD_PS.GatewayLayer.hasPurGrantSync(), true);
    });

    // A tag with id="PD_PS" makes window.PD_PS that element.
    it('answers where an element holds the name PD_PS', ( ) => {
        const dom = runDom(reject, URL, '<html><head></head><body><div id="PD_PS"></div></body></html>');
        assert.equal(typeof dom.window.PD_PS.CMP.hasConsent, 'function');
        assert.equal(dom.window.PD_PS.nodeType, undefined);
    });

    it('runs once', ( ) => {
        const w = open().window;
        const first = w.PD_PS;
        w.eval(reject);
        assert.equal(w.PD_PS, first);
    });

    // Their privacy guard's box, as the article carries it for the glomex
    // player.
    const GUARDED = '<html><head>' + TAG + '</head><body>' +
        '<div class="externalContentBox" privacy-guard="true" privacy-guard-guard-id="glomex01">' +
        '<template><div class="embedContentBox"><glomex-integration integration-id="x"></glomex-integration>' +
        '<script type="module" src="https://player.glomex.com/integration/1/glomex-integration.js"></' + 'script>' +
        '<script>window.ran = (window.ran || 0) + 1;</' + 'script>' +
        '</div></template></div></body></html>';
    const box = w => w.document.querySelector('[privacy-guard="true"]');
    const stored = w => JSON.parse(w.localStorage.getItem('pdPrivacyGuardData'));

    it('puts a load button in a guarded box and frees nothing until it is clicked', async ( ) => {
        const w = open({ html: GUARDED }).window;
        await tick(w);
        assert.equal(box(w).querySelector('.ppg_content_container'), null);
        assert.equal(box(w).querySelectorAll('button.ppg_consent_rr').length, 1);
        assert.equal(w.localStorage.getItem('pdPrivacyGuardData'), null);
        // A styled block, so it reads as a button and not a line of text.
        const style = box(w).querySelector('button.ppg_consent_rr').style;
        assert.equal(style.display, 'block');
        assert.notEqual(style.backgroundColor, '');
        assert.equal(style.cursor, 'pointer');
    });

    it('frees the box on a click, its scripts made again, and keeps the choice', async ( ) => {
        const w = open({ html: GUARDED }).window;
        await tick(w);
        box(w).querySelector('button.ppg_consent_rr').click();
        const container = box(w).querySelector('.ppg_content_container');
        assert.notEqual(container.querySelector('glomex-integration'), null);
        const scripts = container.querySelectorAll('script');
        assert.equal(scripts.length, 2);
        assert.equal(scripts[0].getAttribute('src'), 'https://player.glomex.com/integration/1/glomex-integration.js');
        assert.equal(scripts[0].getAttribute('type'), 'module');
        assert.equal(box(w).querySelector('button'), null);
        const entry = stored(w).glomex01;
        assert.equal(entry.consentState, 'GRANTED');
        assert.equal(entry.guardId, 'glomex01');
        assert.ok(entry.expires > Date.now() / 1000 + 99 * 86400);
    });

    it('runs an inline script of the box once', async ( ) => {
        const dom = new JSDOM(GUARDED, { runScripts: 'dangerously', url: URL, virtualConsole: new VirtualConsole() });
        const w = dom.window;
        w.eval(SETUP);
        w.eval(reject);
        await tick(w);
        box(w).querySelector('button.ppg_consent_rr').click();
        assert.equal(w.ran, 1);
    });

    it('frees a box already granted, and asks again once that has expired', async ( ) => {
        const later = Math.floor(Date.now() / 1000) + 3600;
        const w = open({ html: GUARDED, before: w_ => {
            w_.localStorage.setItem('pdPrivacyGuardData', JSON.stringify({
                glomex01: { consentState: 'GRANTED', expires: later, guardId: 'glomex01' },
            }));
        } }).window;
        await tick(w);
        assert.notEqual(box(w).querySelector('.ppg_content_container'), null);
        assert.equal(box(w).querySelector('button'), null);
        const w2 = open({ html: GUARDED, before: w_ => {
            w_.localStorage.setItem('pdPrivacyGuardData', JSON.stringify({
                glomex01: { consentState: 'GRANTED', expires: 1, guardId: 'glomex01' },
            }));
        } }).window;
        await tick(w2);
        assert.equal(box(w2).querySelector('.ppg_content_container'), null);
        assert.notEqual(box(w2).querySelector('button'), null);
    });

    it('writes a grant over a record that is not an object', async ( ) => {
        const w = open({ html: GUARDED, before: w_ => {
            w_.localStorage.setItem('pdPrivacyGuardData', '[]');
        } }).window;
        await tick(w);
        box(w).querySelector('button').click();
        assert.equal(stored(w).glomex01.consentState, 'GRANTED');
    });

    it('leaves out a script whose src is a data: url', async ( ) => {
        const html = GUARDED.replace('https://player.glomex.com/integration/1/glomex-integration.js',
            'data:text/javascript,window.pwned=1');
        const w = open({ html }).window;
        await tick(w);
        box(w).querySelector('button').click();
        const scripts = box(w).querySelectorAll('.ppg_content_container script');
        assert.equal(scripts.length, 1);
        assert.equal(scripts[0].hasAttribute('src'), false);
    });

    it('drops a javascript: or data: url from a frame, embed or link it frees', async ( ) => {
        const w = open().window;
        await tick(w);
        const late = w.document.createElement('div');
        late.setAttribute('privacy-guard', 'true');
        late.setAttribute('privacy-guard-guard-id', 'x');
        late.innerHTML = '<template><iframe src="javascript:parent.pwned=1"></iframe>' +
            '<embed src="data:text/html,x"><object data=" JAVASCRIPT:x"></object>' +
            '<a href="javascript:x">a</a><a href="https://example.com/">b</a>' +
            '<iframe src="https://player.glomex.com/x"></iframe><img src="data:image/gif,x">' +
            '<map><area href="javascript:x"></map><svg><a xlink:href="javascript:x"><text>s</text></a></svg>' +
            '<form action="javascript:x"><button formaction="javascript:x">f</button></form></template>';
        w.document.body.appendChild(late);
        w.PD_PS.PrivacyGuard.browse();
        late.querySelector('button').click();
        const freed = late.querySelector('.ppg_content_container');
        const frames = freed.querySelectorAll('iframe');
        assert.equal(frames[0].hasAttribute('src'), false);
        assert.equal(freed.querySelector('embed').hasAttribute('src'), false);
        assert.equal(freed.querySelector('object').hasAttribute('data'), false);
        const links = freed.querySelectorAll('a');
        assert.equal(links[0].hasAttribute('href'), false);
        assert.equal(links[0].textContent, 'a');
        assert.equal(links[1].getAttribute('href'), 'https://example.com/');
        assert.equal(frames[1].getAttribute('src'), 'https://player.glomex.com/x');
        assert.equal(freed.querySelector('img').getAttribute('src'), 'data:image/gif,x');
        assert.equal(freed.querySelector('area').hasAttribute('href'), false);
        assert.equal(freed.querySelector('svg a').hasAttribute('xlink:href'), false);
        assert.equal(freed.querySelector('form').hasAttribute('action'), false);
        assert.equal(freed.querySelector('button').hasAttribute('formaction'), false);
    });

    it('tries a box that threw again on the next browse()', async ( ) => {
        const w = open().window;
        await tick(w);
        const late = w.document.createElement('div');
        late.setAttribute('privacy-guard', 'true');
        late.setAttribute('privacy-guard-guard-id', 'y');
        let fail = true;
        const append = late.appendChild.bind(late);
        late.appendChild = node => {
            if ( fail ) { fail = false; throw new Error('x'); }
            return append(node);
        };
        w.document.body.appendChild(late);
        w.PD_PS.PrivacyGuard.browse();
        assert.equal(late.querySelectorAll('button').length, 0);
        w.PD_PS.PrivacyGuard.browse();
        assert.equal(late.querySelectorAll('button').length, 1);
    });

    it('frees a box once for a button clicked twice', async ( ) => {
        const w = open({ html: GUARDED }).window;
        await tick(w);
        const button = box(w).querySelector('button');
        button.click();
        button.click();
        assert.equal(box(w).querySelectorAll('.ppg_content_container').length, 1);
    });

    // Their ad code adds a box later and calls browse() for it.
    it('takes a box added later on browse(), once', async ( ) => {
        const w = open().window;
        await tick(w);
        const late = w.document.createElement('div');
        late.setAttribute('privacy-guard', 'true');
        late.setAttribute('privacy-guard-guard-id', 'twitter');
        late.innerHTML = '<template><p>x</p></template>';
        w.document.body.appendChild(late);
        w.PD_PS.PrivacyGuard.browse();
        w.PD_PS.PrivacyGuard.browse();
        assert.equal(late.querySelectorAll('button').length, 1);
    });
});
