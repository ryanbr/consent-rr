/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { cookies, loadResources, runDom, settle } from './helpers.mjs';

const URL = 'https://www.group.vig/en/';
const BANNER_URL = 'https://cdn.trustcommander.net/privacy/5384/privacy_v2_38.js';

// A stand-in for their container's privacy module, cut down from
// tc_VIGViennaInsuranceGroup_33.js and edf.fr's: the record read from
// TC_PRIVACY, a leading 1 an opt-out of everything; saveConsent writing it,
// logging the choice unless sendHit is false, and firing consent-ready on a
// first save; and cact('consent.onReady') waiting on consent-update while
// unset, as the container's own (version 2) does. The record is cached as
// theirs caches it: getConsent reads cookieData, which init() alone
// refreshes, and a save refreshes it only through Google consent mode -
// gcmUpdate reads the categories, which calls init() - on unless the site
// turned it off.
const CONTAINER = '(function() {' +
    ' var tC = window.tC = function() {}; var on = {};' +
    ' window.hits = []; window.fired = [];' +
    ' tC.cact = { "consent.get": function() {}, "consentCenter.show": function() {} };' +
    ' tC.cact["consentCenter.show"].theirs = true;' +
    ' tC.eventTarget = {' +
    '  addEventListener: function(n, f) { (on[n] = on[n] || []).push(f); },' +
    '  dispatchEvent: function(n) { fired.push(n); (on[n] || []).forEach(function(f) { f(); }); }' +
    ' };' +
    ' tC.privacy = {' +
    '  init: function() {' +
    '   var m = document.cookie.match(/(?:^|; )TC_PRIVACY=([^;]*)/);' +
    '   tC.privacy.cookieData = m ? decodeURIComponent(m[1]).split("@") : [];' +
    '  },' +
    '  gcmEnabled: 1,' +
    '  getConsent: function() {' +
    '   if ( tC.privacy.cookieData == null ) { tC.privacy.init(); } var d = tC.privacy.cookieData;' +
    '   return { consent: { status: d.length === 0 ? "unset" :' +
    '    Number(d[0]) === 1 ? "all-off" : "mixed" } };' +
    '  },' +
    '  saveConsent: function(e) {' +
    '   tC.eventTarget.dispatchEvent("before-consent-update");' +
    '   tC.privacy.init(); var first = tC.privacy.cookieData.length === 0;' +
    '   document.cookie = "TC_PRIVACY=" + encodeURIComponent(Number(!e.optin) +' +
    '    "@098|38|5384@" + e.categoryList + "@@1,1,1@" + e.vendorList) + "; path=/";' +
    '   if ( e.sendHit !== false ) { hits.push(e.action); }' +
    '   if ( tC.privacy.gcmEnabled ) { tC.privacy.init(); }' +
    // Their cok, where __tcfapi is up: it asks for the TC data and files it
    // under the banner's vendor list version, which is not there.
    '   if ( window.__tcfapi ) { __tcfapi("getTCData", 2, function(d) {' +
    '    d.vendorListVersion = tC.privacy.iabVendorList.vendorListVersion; }); }' +
    '   if ( first ) { tC.eventTarget.dispatchEvent("consent-ready"); }' +
    '   tC.eventTarget.dispatchEvent("consent-update");' +
    '  }' +
    ' };' +
    ' window.cact = function(cmd, cb) {' +
    '  if ( cmd !== "consent.onReady" ) { return; }' +
    '  var now = tC.privacy.getConsent();' +
    '  if ( now.consent.status !== "unset" ) { cb(now); return; }' +
    '  tC.eventTarget.addEventListener("consent-update", function() { cb(tC.privacy.getConsent()); });' +
    ' };' +
    ' window.ready = [];' +
    ' cact("consent.onReady", function(r) { ready.push(r.consent.status); });' +
    '})();';

let reject;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('trustcommander-reject.js');
});

// What uBO leaves behind on a $redirect= install: the tag their container
// added for the banner, whose request was answered with this resource.
const servedAsBanner = w => {
    const tag = w.document.createElement('script');
    tag.src = BANNER_URL;
    Object.defineProperty(w.document, 'currentScript', {
        get: ( ) => tag,
        configurable: true,
    });
};

const boot = (options = {}) => {
    const said = [];
    const html = options.html ||
        '<!doctype html><html><head></head><body><p>x</p></body></html>';
    const dom = runDom(reject, URL, html, w => {
        w.console.info = line => { said.push(line); };
        if ( options.cookie ) { w.document.cookie = options.cookie; }
        if ( options.container !== false ) { w.eval(CONTAINER); }
        if ( options.gcm === false ) { w.tC.privacy.gcmEnabled = 0; }
        if ( options.tcf ) { w.eval(options.tcf); }
        if ( options.served !== false ) { servedAsBanner(w); }
    });
    dom.window.said = said;
    return dom;
};

// Their container's __tcfapi stub, on a tenant that runs the IAB's
// framework: a queue, handed back to a call with no arguments, and one call
// already parked on it.
const TCF_STUB = '(function() { var q = [];' +
    ' window.__tcfapi = function() { var a = [].slice.call(arguments);' +
    '  if ( !a.length ) { return q; }' +
    '  if ( a[0] === "ping" ) { a[2]({ cmpLoaded: false }, true); return; } q.push(a); };' +
    // Their relay: a framed call, passed on to whatever __tcfapi is now.
    ' window.addEventListener("message", function(ev) {' +
    '  var c = ev.data && ev.data.__tcfapiCall; if ( !c ) { return; }' +
    '  window.__tcfapi(c.command, c.version, function(r, ok) {' +
    '   ev.source.postMessage({ __tcfapiReturn: { returnValue: r, success: ok, callId: c.callId } }, "*");' +
    '  }, c.parameter); });' +
    ' window.parked = [];' +
    ' __tcfapi("getTCData", 2, function(d, ok) { parked.push([ d && d.cmpId, ok ]); });' +
    '})();';

const tcf = (w, command, version, parameter) => {
    let out;
    w.__tcfapi(command, version, (...args) => { out = args; }, parameter);
    return out;
};

const plain = value => JSON.parse(JSON.stringify(value));

const record = w => decodeURIComponent(cookies(w).get('TC_PRIVACY') || '');

describe('trustcommander-reject', ( ) => {
    it('saves a refusal with their own code, and logs nothing to them', ( ) => {
        const w = boot().window;
        assert.equal(record(w).split('@')[0], '1');
        assert.equal(w.tC.privacy.getConsent().consent.status, 'all-off');
        assert.deepEqual(plain(w.hits), [], 'sendHit false: no consent log');
        assert.deepEqual(plain(w.fired),
            [ 'before-consent-update', 'consent-ready', 'consent-update' ]);
        assert.match(w.said[0], /trustcommander-reject \S+ consent=refused tcf=none gcm=/);
    });

    it('wakes what the page left waiting on consent.onReady, with the refusal', ( ) => {
        const w = boot().window;
        assert.deepEqual(plain(w.ready), [ 'all-off' ]);
    });

    it('saves over a stored choice that consents to something', ( ) => {
        const w = boot({
            cookie: 'TC_PRIVACY=' + encodeURIComponent('0@098|38|5384@2,3,4@@1,1,1@') + '; path=/',
        }).window;
        assert.equal(record(w).split('@')[0], '1');
        assert.equal(record(w).split('@')[2], '', 'no category kept');
        assert.ok(w.fired.includes('consent-update'));
        assert.match(w.said[0], /consent=refused/);
    });

    it('says so where the record could not be written', ( ) => {
        // Their saveConsent, where cookies are off: nothing saved.
        const v = runDom(reject, URL, '<!doctype html><html><head></head><body></body></html>', x => {
            x.console.info = line => { x.said = (x.said || []).concat(line); };
            x.eval(CONTAINER);
            x.tC.privacy.saveConsent = ( ) => { };
            servedAsBanner(x);
        }).window;
        assert.match(v.said[0], /consent=blocked/);
    });

    it('reads the record back fresh, where the site turned their consent mode off', ( ) => {
        const w = boot({ gcm: false }).window;
        assert.equal(record(w).split('@')[0], '1');
        assert.match(w.said[0], /consent=refused/);
    });

    it('answers their container\'s __tcfapi stub with the refusal, under their cmpId 90', ( ) => {
        const w = boot({ tcf: TCF_STUB }).window;
        assert.deepEqual(plain(w.parked), [ [ 90, true ] ], 'the parked call answered');
        const ping = tcf(w, 'ping', 2)[0];
        assert.equal(ping.cmpId, 90);
        assert.equal(ping.cmpVersion, 3);
        assert.equal(ping.apiVersion, '2.2');
        assert.equal(ping.displayStatus, 'hidden');
        const model = TCString.decode(tcf(w, 'getTCData', 2)[0].tcString);
        assert.equal(model.cmpId, 90);
        assert.equal(model.purposeConsents.size, 0);
        assert.equal(model.vendorConsents.size, 0);
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
        // Their save asked too, and threw on the vendor list it has not got.
        assert.equal(record(w).split('@')[0], '1');
        assert.match(w.said[0], /consent=refused tcf=refused/);
    });

    it('takes a version as theirs does: 5 or less, and not 1', ( ) => {
        const w = boot({ tcf: TCF_STUB }).window;
        assert.equal(tcf(w, 'ping', '2')[1], true);
        assert.equal(tcf(w, 'ping', 0)[1], true);
        assert.equal(tcf(w, 'ping', 1)[1], false);
        assert.equal(tcf(w, 'ping', 6)[1], false);
        assert.equal(tcf(w, 'ping')[1], false);
    });

    it('answers a framed caller over postMessage once, beside their stub\'s relay', ( ) => {
        const w = boot({ tcf: TCF_STUB }).window;
        const replies = [];
        const ev = new w.MessageEvent('message', {
            data: { __tcfapiCall: { command: 'ping', version: 2, callId: 'c1' } },
            origin: 'https://ads.example',
        });
        Object.defineProperty(ev, 'source', { value: { postMessage: r => { replies.push(r); } } });
        w.dispatchEvent(ev);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__tcfapiReturn.callId, 'c1');
        assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 90);
    });

    it('is quiet to a framed caller once their module has taken __tcfapi over', ( ) => {
        const w = boot({ tcf: TCF_STUB }).window;
        w.eval('window.__tcfapi = function(c, v, cb) { if ( cb ) { cb({ cmpId: 90, theirs: true }, true); } };');
        const replies = [];
        const ev = new w.MessageEvent('message', {
            data: { __tcfapiCall: { command: 'ping', version: 2, callId: 'c2' } },
            origin: 'https://ads.example',
        });
        Object.defineProperty(ev, 'source', { value: { postMessage: r => { replies.push(r); } } });
        w.dispatchEvent(ev);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__tcfapiReturn.returnValue.theirs, true);
    });

    it('leaves a __tcfapi that is not their stub alone, and puts none up', ( ) => {
        const w = boot({ tcf: 'window.__tcfapi = function() { return "other"; };' }).window;
        assert.equal(w.__tcfapi(), 'other');
        assert.match(w.said[0], /tcf=none/);
        const v = boot().window;
        assert.equal(v.__tcfapi, undefined);
    });

    it('leaves a stored refusal as it is', ( ) => {
        const stored = '1@098|38|5384@@@1,1,1@';
        const w = boot({
            cookie: 'TC_PRIVACY=' + encodeURIComponent(stored) + '; path=/',
        }).window;
        assert.equal(record(w), stored);
        assert.deepEqual(plain(w.fired), [], 'nothing saved, nothing fired');
        assert.match(w.said[0], /consent=kept/);
    });

    it('opens nothing from a settings link or a button, and does not throw', ( ) => {
        const w = boot().window;
        assert.equal(w.tC.privacyCenter.showPrivacyCenter(), undefined);
        assert.equal(w.tC.privacyCenter.getSettings(), undefined);
        for ( const name of [
            'showPrivacyCenter', 'showBanner', 'showPrivacy', 'closePrivacyCenter',
            'close', 'closeBanner', 'setOptinAll', 'setOptoutAll',
        ] ) {
            assert.equal(w.tC.privacy[name](), undefined, name);
        }
        assert.equal(record(w).split('@')[0], '1', 'a button left the refusal');
    });

    it('gives their banner cact commands where the container has none', ( ) => {
        const w = boot().window;
        for ( const name of [
            'consentBanner.show', 'consentBanner.hide',
            'consentCenter.show', 'consentCenter.hide',
        ] ) {
            assert.equal(typeof w.tC.cact[name], 'function', name);
            assert.equal(w.tC.cact[name](), undefined, name);
        }
        assert.equal(w.tC.cact['consentCenter.show'].theirs, true, 'theirs left alone');
    });

    it('denies Google consent mode, once the page is parsed', async ( ) => {
        const w = boot().window;
        assert.match(w.said[0], /gcm=later/);
        await settle();
        const consent = Array.from(w.dataLayer).filter(e => e[0] === 'consent');
        assert.deepEqual(plain(consent.map(e => e[1])), [ 'default', 'update' ]);
        assert.equal(consent[1][2].ad_storage, 'denied');
        assert.equal(consent[1][2].analytics_storage, 'denied');
    });

    it('does nothing the second time it is served', ( ) => {
        const w = boot().window;
        w.document.cookie = 'TC_PRIVACY=' + encodeURIComponent('0@@2@@@') + '; path=/';
        w.eval(reject);
        assert.equal(record(w).split('@')[0], '0');
        assert.equal(w.said.length, 1);
    });

    it('does nothing as a scriptlet: their container is no sign of the banner', ( ) => {
        const w = boot({ served: false }).window;
        assert.equal(cookies(w).has('TC_PRIVACY'), false);
        assert.equal(w.tC.privacy.consentRR, undefined);
        assert.equal(w.dataLayer, undefined);
        assert.deepEqual(w.said, []);
    });

    it('says so, and touches nothing, where there is no container', ( ) => {
        const w = boot({
            container: false,
            html: '<!doctype html><html><head></head><body><div id="tC"></div></body></html>',
        }).window;
        assert.equal(cookies(w).has('TC_PRIVACY'), false);
        assert.equal(w.tC.nodeName, 'DIV');
        assert.equal(w.tC.privacy, undefined);
        assert.match(w.said[0], /container=none/);
    });
});
