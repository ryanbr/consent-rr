/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    consentmanager.net. Measured across all four files they serve, on two
    tenants' delivery - fasthosts.co.uk and dastelefonbuch.de.

    Their events go to two different targets, so the fixture listens on both:
    cmpEvent at the window, their WordPress bridge at the document. The
    parked nodes are written the way their own blocker writes them, and two
    nodes are NOT theirs, because the unblock variant has to tell them apart.

*/

import { strict as assert } from 'node:assert';
import { TCString } from '@iabtcf/core';
import { GppModel } from '@iabgpp/cmpapi';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.fasthosts.co.uk/article';
const BOOT = 'https://cdn.consentmanager.net/delivery/js/semiautomatic.min.js';

const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="' + BOOT + '" data-cmp-cdid="eeb0f89b5264c"></script>' +
    '</head><body>' +
    // Theirs, by their own contract.
    '<script id="parked" class="cmplazyload" type="text/plain"' +
    ' data-cmp-src="https://a.example/a.js" data-cmp-vendor="s1"' +
    ' data-cmp-purpose="1"></script>' +
    '<script id="typed" class="cmplazyload" type="text/plain"' +
    ' data-cmp-src="https://b.example/b.js"' +
    ' data-cmp-type="module"></script>' +
    '<iframe id="embed" class="cmplazyload"' +
    ' data-cmp-src="https://www.youtube.com/embed/x" data-cmp-hide="1"' +
    ' data-cmp-hide-display="block" style="display:none"></iframe>' +
    // Not theirs.
    '<script id="notheirs" type="text/plain" src="https://c.example/c.js"></script>' +
    '<div id="plain" class="other">x</div>' +
    '<p id="content">x</p></body></html>';

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('consentmanager-reject.js');
    unblock = resources.get('consentmanager-reject-unblock.js');
});

const boot = (which, options = {}) => runDom(
    which, options.url || URL, options.html || PAGE,
    w => {
        w.__win = [];
        w.__doc = [];
        for ( const name of [
            'cmpEvent', 'cmpEvent_init', 'cmpEvent_consent', 'cmpEvent_cmpready',
        ] ) {
            w.addEventListener(name, event => {
                w.__win.push({ name, detail: event.detail });
            });
            // Listening on the document too, so a dispatch at the wrong
            // target cannot pass unnoticed.
            w.document.addEventListener(name, ( ) => {
                w.__doc.push('document:' + name);
            });
        }
        w.document.addEventListener('wp_consent_type_defined', ( ) => {
            w.__doc.push('wp_consent_type_defined');
        });
        w.addEventListener('wp_consent_type_defined', ( ) => {
            w.__win.push({ name: 'window:wp_consent_type_defined' });
        });
        w.__told = [];
        w.wp_set_consent = (category, value) => {
            w.__told.push(category + '=' + value);
        };
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

const ask = (w, command, parameter) => {
    let answer = [ 'NOT CALLED', 'NOT CALLED' ];
    w.__cmp(command, parameter, (value, success) => {
        answer = [ value, success ];
    });
    return answer;
};
const tcData = w => {
    let data = null;
    w.__tcfapi('getTCData', 2, value => { data = value; });
    // TCF 2.3, on whatever branch the test is on.
    assertDisclosure(data);
    return data;
};
const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('consentmanager-reject', ( ) => {
    it('puts up the apis theirs puts up', ( ) => {
        const w = boot(reject);
        assert.equal(typeof w.__cmp, 'function');
        assert.equal(typeof w.__tcfapi, 'function');
        assert.equal(typeof w.__uspapi, 'function');
        assert.equal(typeof w.cmpmngr, 'object');
    });

    it('answers their own getCMPData, key for key', ( ) => {
        // Their payload, taken out of their bundle: thirty-four keys, with
        // purposeLI rather than purposeLIs, hasGlobalScope rather than
        // hasGlobalConsent, and no cmpId at all - that one is on their ping.
        const [ data, ok ] = ask(boot(reject), 'getCMPData');
        assert.equal(ok, true);
        assert.equal(data.cmpDataObject, true);
        assert.equal(data.gdprApplies, true);
        assert.equal(data.hasGlobalScope, false);
        assert.equal(data.consentstring, '');
        assert.equal(data.uspstring, '');
        assert.equal(data.regulation, 1);
        assert.equal(data.regulationKey, 'GDPR');
        assert.equal(data.publisherCC, 'eu');
        assert.equal(data.addtlConsent, '');
        // A choice exists and the visitor made it, so nothing re-prompts.
        assert.equal(data.consentExists, true);
        assert.equal(data.userChoiceExists, true);
        assert.equal(Object.values(data.purposeConsents).includes(true), false);
        assert.equal(Object.values(data.purposeLI).includes(true), false);
        assert.deepEqual(Object.keys(data.vendorConsents), []);
        assert.deepEqual(Object.keys(data.vendorLI), []);
        assert.deepEqual(Object.keys(data.googleVendorConsents), []);
        // Not theirs, so not here either.
        assert.equal(data.cmpId, undefined);
        assert.equal(data.hasConsent, undefined);
        assert.equal(data.purposeLIs, undefined);
        assert.equal(data.hasGlobalConsent, undefined);
    });

    it('answers their ping, which carries the cmp identity', ( ) => {
        const [ data ] = ask(boot(reject), 'ping');
        assert.equal(data.cmpLoaded, true);
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.displayStatus, 'hidden');
        // Theirs says 2.4, and carries the list and policy versions.
        assert.equal(data.apiVersion, '2.4');
        assert.equal(data.cmpId, 31);
        assert.equal(data.tcfPolicyVersion, 5);
        assert.equal(data.gdprApplies, true);
        // gdprAppliesGlobally was invented; theirs has no such field.
        assert.equal(data.gdprAppliesGlobally, undefined);
        let tcf;
        boot(reject).__tcfapi('ping', 2, value => { tcf = value; });
        assert.equal(tcf.apiVersion, '2.4');
    });

    it('answers a ping of the wrong version with false, as theirs does', ( ) => {
        const w = boot(reject);
        let answer = [ 'NOT CALLED', 'NOT CALLED' ];
        w.__cmp('ping', null, (value, ok) => { answer = [ value, ok ]; }, 1);
        assert.deepEqual(answer, [ false, false ]);
    });

    it('answers each command with its own payload, not one for all', ( ) => {
        const w = boot(reject);
        // Their v1-style payload is three fields, not the thirty-four.
        const [ consent ] = ask(w, 'getConsentData');
        assert.deepEqual(Object.keys(consent).sort(),
            [ 'consentData', 'gdprApplies', 'hasGlobalScope' ]);
        assert.equal(consent.consentData, '');
        // And their vendor payload carries the custom pair getCMPData has not.
        const [ vendors ] = ask(w, 'getVendorConsents');
        assert.equal(
            Object.values(vendors.customPurposeConsents).includes(true), false);
        assert.deepEqual(Object.keys(vendors.customVendorConsents), []);
        assert.equal(vendors.hasGlobalScope, false);
        // Theirs answers an empty object for the vendor list.
        assert.deepEqual(Object.keys(ask(w, 'getVendorList')[0]), []);
        // Their geo comes from the replaced file, so it is empty not invented.
        assert.deepEqual(Object.keys(ask(w, 'getUserLocation')[0]).sort(),
            [ 'cmpUserCountry', 'cmpUserRegion' ]);
        assert.equal(ask(w, 'getUserGeo')[0].cmpUserCountry, '');
        // And their check answers a refusal with no vendors.
        const [ checked ] = ask(w, 'checkConsent');
        assert.equal(checked.consent, false);
        assert.deepEqual(Object.keys(checked.vendors), []);
        // Their status says a choice exists and the visitor made it - a no
        // there is a page concluding nobody has answered yet.
        const [ status ] = ask(w, 'consentStatus');
        assert.equal(status.consentExists, true);
        assert.equal(status.userChoiceExists, true);
        assert.equal(status.regulationKey, 'GDPR');
    });

    it('answers every command their dispatcher lists', ( ) => {
        const w = boot(reject);
        for ( const command of [
            'consentStatus', 'getTCData', 'getFullTCData', 'setUserID',
            'getUserID', 'setAgeCallback', 'showScreen', 'showScreenAdvanced',
            'showCCPAScreen', 'hide', 'close', 'gpp.ping', 'dsa.collect',
        ] ) {
            const [ , ok ] = ask(w, command);
            assert.equal(ok, true, command);
        }
    });

    it('refuses a command it does not implement', ( ) => {
        assert.deepEqual(ask(boot(reject), 'nonsense'), [ null, false ]);
        // And the ones a first pass here invented are not commands either.
        for ( const invented of [
            'getPublisherConsents', 'exportData', 'importData',
            'displayConsentUi', 'setVendorConsent', 'setPurposeConsent',
        ] ) {
            assert.deepEqual(ask(boot(reject), invented), [ null, false ],
                invented);
        }
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (boot(reject)).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
        assert.equal(await freesListener(cb => w.__cmp('addEventListener', 2, cb)), true);
    });

    it('hands back a listener id and takes it off again', ( ) => {
        const w = boot(reject);
        const [ data ] = ask(w, 'addEventListener');
        assert.equal(data.listenerId, 1);
        assert.deepEqual(ask(w, 'removeEventListener', data.listenerId),
            [ true, true ]);
        assert.deepEqual(ask(w, 'removeEventListener', data.listenerId),
            [ false, false ]);
    });

    it('will not let a page set a consent or open a screen', ( ) => {
        const w = boot(reject);
        for ( const command of [
            'setConsent', 'showScreen', 'showCCPAScreenAdvanced',
        ] ) {
            // What the command's own callback is handed matters as much as
            // the state after it.
            const [ data, ok ] = ask(w, command, { purposes: [ 1, 2, 3 ] });
            assert.equal(ok, true, command);
            assert.equal(
                Object.values(data.purposeConsents).includes(true), false,
                command);
            assert.equal(data.consentstring, '', command);
        }
        const [ after ] = ask(w, 'getCMPData');
        assert.equal(Object.values(after.purposeConsents).includes(true),
            false);
        assert.equal(w.cmpmngr.getPurposeConsent(1), false);
        assert.equal(w.cmpmngr.getVendorConsent(755), false);
        assert.equal(w.cmpmngr.hasConsent(), false);
    });

    it('hangs the api off cmpmngr.api, as their wiring does', ( ) => {
        // Theirs is window.__cmp = function(...) { return
        // window.cmpmngr.api.__cmp(...) }, so a page reaching through either
        // one has to arrive at the same answer.
        const w = boot(reject);
        assert.equal(typeof w.cmpmngr.api, 'object');
        assert.equal(typeof w.cmpmngr.api.__cmp, 'function');
        assert.equal(typeof w.cmpmngr.api.__tcfapi, 'function');
        assert.equal(typeof w.cmpmngr.api.__gpp, 'function');
        assert.equal(typeof w.cmpmngr.api.__dsa, 'function');
        assert.equal(w.cmpmngr.api.getCMPData().cmpDataObject, true);
        // The delegate goes through whatever cmpmngr.api holds.
        let reached = false;
        w.cmpmngr.api.__cmp = ( ) => { reached = true; };
        w.__cmp('getCMPData', null, ( ) => {});
        assert.equal(reached, true);
    });

    it('keeps a cmpmngr the page already made, and not an element', ( ) => {
        const own = runDom(reject, URL, PAGE, w => {
            w.cmpmngr = { mine: 1 };
            w.__made = w.cmpmngr;
        }).window;
        assert.equal(own.cmpmngr, own.__made);
        assert.equal(own.cmpmngr.mine, 1);
        assert.equal(typeof own.cmpmngr.api.__cmp, 'function');
        // An element with that id is window.cmpmngr as well; the API goes on
        // an object of its own, and the element is left as the page wrote it.
        const html = PAGE.replace('<p id="content">', '<div id="cmpmngr"></div><p id="content">');
        const w = boot(reject, { html });
        const element = w.document.getElementById('cmpmngr');
        assert.notEqual(w.cmpmngr, element);
        assert.equal(Object.prototype.toString.call(w.cmpmngr), '[object Object]');
        assert.equal(element.api, undefined);
        assert.equal(element.consentRR, undefined);
        let answer;
        w.__cmp('getCMPData', null, data => { answer = data; });
        assert.equal(answer.cmpDataObject, true);
    });

    it('carries only the methods their own manager carries', ( ) => {
        const w = boot(reject);
        for ( const real of [
            'getRegulation', 'getRegulationKey', 'getConsentStatus',
            'getPurposeConsent', 'getVendorConsent', 'getPurposes',
            'hasConsent', 'setConsent', 'log',
        ] ) {
            assert.equal(typeof w.cmpmngr[real], 'function', real);
        }
        // Seventeen of these were invented by a first pass here, and a page
        // feature-detecting one would take a path their CMP never offered.
        for ( const invented of [
            'showUI', 'hideUI', 'openScreen', 'closeScreen', 'acceptAll',
            'rejectAll', 'saveConsent', 'reloadConsent', 'writeStore',
            'readStore', 'getUSPrivacyString', 'getConsentString',
            'hasPurposeConsent', 'hasVendorConsent', 'getVendors',
        ] ) {
            assert.equal(w.cmpmngr[invented], undefined, invented);
        }
        assert.equal(w.cmpmngr.iabid, 31);
        assert.equal(w.cmpmngr.getRegulationKey(), 'GDPR');
        assert.equal(w.cmpmngr.getRegulation(), 1);
    });

    it('fires their events at the window, not the document', async ( ) => {
        // Theirs dispatches cmpEvent and cmpEvent_<type> at the window. A
        // document dispatch would reach no page listener at all.
        const w = boot(reject);
        await settle();
        const names = w.__win.map(entry => entry.name);
        // Their order for a stored choice: init, then consent. Their bundle
        // has no cmpready.
        assert.deepEqual(names, [
            'cmpEvent', 'cmpEvent_init', 'cmpEvent', 'cmpEvent_consent',
        ]);
        assert.deepEqual(
            w.__doc.filter(name => name.startsWith('document:')), []);
    });

    it('fires them after the page, not in the same turn', async ( ) => {
        // A scriptlet runs before any page script: a listener the page adds
        // after it has to still hear them.
        const w = boot(reject);
        assert.deepEqual(w.__win, []);
        const late = [];
        w.addEventListener('cmpEvent_consent', ( ) => { late.push('consent'); });
        await settle();
        assert.deepEqual(late, [ 'consent' ]);
    });

    it('carries their detail shape on the event', async ( ) => {
        const w = boot(reject);
        await settle();
        const entry = w.__win.find(item => item.name === 'cmpEvent');
        assert.equal(typeof entry.detail, 'object');
        assert.equal(entry.detail.type, 'init');
        assert.equal(entry.detail.subtype, '');
        const consent = w.__win.find(item => item.name === 'cmpEvent_consent');
        assert.equal(consent.detail.subtype, 'consent-loaded');
        // Their own getCMPData payload rides along, so it is checked by the
        // fields theirs has.
        assert.equal(entry.detail.data.cmpDataObject, true);
        assert.equal(
            Object.values(entry.detail.data.purposeConsents).includes(true),
            false);
    });

    it('bridges the WordPress consent api at the document', ( ) => {
        // Theirs dispatches wp_consent_type_defined at the DOCUMENT, next to
        // window.wp_consent_type and a wp_set_consent per category.
        const w = boot(reject);
        assert.equal(w.wp_consent_type, 'optout');
        assert.ok(w.__doc.includes('wp_consent_type_defined'));
        assert.deepEqual(
            w.__win.filter(e => e.name === 'window:wp_consent_type_defined'),
            []);
        assert.deepEqual([ ...w.__told ], [
            'functional=deny', 'preferences=deny', 'statistics=deny',
            'statistics-anonymous=deny', 'marketing=deny',
        ]);
    });

    it('answers US privacy with the sale opted out', ( ) => {
        const w = boot(reject);
        let answer = null;
        w.__uspapi('getUSPData', 1, (data, ok) => {
            answer = [ data.uspString, ok ];
        });
        assert.deepEqual(answer, [ '1YYN', true ]);
        // And their own payload reports no string of its own, as theirs does.
        assert.equal(ask(w, 'getCMPData')[0].uspstring, '');
    });

    it('leaves their parked tags parked', ( ) => {
        const w = boot(reject);
        assert.equal(w.document.getElementById('parked').getAttribute('type'),
            'text/plain');
        assert.equal(w.document.getElementById('embed').getAttribute('src'),
            null);
        assert.equal(
            w.document.querySelectorAll('[src="https://a.example/a.js"]').length,
            0);
    });

    it('builds no banner', ( ) => {
        const w = boot(reject);
        assert.equal(w.document.querySelector('[id^="cmpbox"]'), null);
        assert.equal(w.document.querySelector('#cmpwrapper'), null);
    });

    it('shares nothing across domains and sends no tracking', ( ) => {
        const sent = [];
        const w = boot(reject, {
            before: ww => {
                ww.navigator.sendBeacon = url => {
                    sent.push(String(url));
                    return true;
                };
            },
        });
        // Their cross-domain frame and their tracking calls keep their shape
        // and do nothing.
        // Their senders live on cmpmngr.api, which is where theirs are.
        w.cmpmngr.api.sendMicrosoftClarityTracking();
        w.cmpmngr.api.sendMicrosoftUETTracking();
        w.cmpmngr.api.sendXandrTracking();
        w.cmpmngr.api.sendWordpressTracking();
        w.cmpmngr.api.sendDataLayerEvent('consent');
        assert.deepEqual(sent, []);
        assert.equal(w.document.querySelector('iframe[name="__cmpcdframe"]'),
            null);
    });

    it('does not write their own record, which nothing else reads', ( ) => {
        // __cmpconsent<id> is named from a consentscope and a tenant id that
        // live only in the file being replaced.
        const w = boot(reject);
        for ( const [ name ] of cookies(w) ) {
            assert.equal(name.startsWith('__cmpconsent'), false, name);
        }
    });

    it('stands down on a second evaluation', async ( ) => {
        const w = boot(reject);
        await settle();
        const events = w.__win.length;
        assert.ok(events > 0);
        w.eval(reject);
        await settle();
        assert.equal(w.__win.length, events);
    });

    it('installs anyway on a page that removed the console', ( ) => {
        const w = boot(reject, { before: ww => { ww.console = undefined; } });
        assert.equal(ask(w, 'getCMPData')[0].cmpDataObject, true);
    });

    it('announces what went in', ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => { out = lines(w); });
        assert.equal(out.length, 1);
        assert.ok(out[0].startsWith(
            '[consent-rr] consentmanager-reject ' + versions.consentmanager));
        assert.ok(out[0].includes(' purposes=none vendors=none'), out[0]);
        assert.ok(out[0].includes(
            ' tcf=refused gpp=absent gcm=denied signals=uet+hubspot+etracker freed=0'), out[0]);
        assert.ok(out[0].endsWith(' banner=none crossdomain=none'), out[0]);
    });
});

/******************************************************************************/

// Their inline code as fcn.de serves it, from cmp_addFrame to the end: the stub one
// function put up as __cmp, __tcfapi and __uspapi, keeping its calls in
// __cmp.a; the GPP stub, keeping calls in __gpp.q and listeners in __gpp.e;
// and the message handler that calls each API by name. Their locator frames
// are added by it too. The part before, which requests cmp.php and the
// bundle, is left out: the resource is run after it instead.
const THEIR_STUB = "window.cmp_addFrame=function(b){if(!window.frames[b]){if(document.body){var a=document.createElement(\"iframe\");a.style.cssText=\"display:none\";if(\"cmp_cdn\" in window&&\"cmp_ultrablocking\" in window&&window.cmp_ultrablocking>0){a.src=\"//\"+window.cmp_cdn+\"/delivery/empty.html\"}a.name=b;a.setAttribute(\"title\",\"Intentionally hidden, please ignore\");a.setAttribute(\"role\",\"none\");a.setAttribute(\"tabindex\",\"-1\");document.body.appendChild(a)}else{window.setTimeout(window.cmp_addFrame,10,b)}}};window.cmp_rc=function(h){var b=document.cookie;var f=\"\";var d=0;while(b!=\"\"&&d<100){d++;while(b.substr(0,1)==\" \"){b=b.substr(1,b.length)}var g=b.substring(0,b.indexOf(\"=\"));if(b.indexOf(\";\")!=-1){var c=b.substring(b.indexOf(\"=\")+1,b.indexOf(\";\"))}else{var c=b.substr(b.indexOf(\"=\")+1,b.length)}if(h==g){f=c}var e=b.indexOf(\";\")+1;if(e==0){e=b.length}b=b.substring(e,b.length)}return(f)};window.cmp_stub=function(){var a=arguments;__cmp.a=__cmp.a||[];if(!a.length){return __cmp.a}else{if(a[0]===\"ping\"){if(a[1]===2){a[2]({gdprApplies:gdprAppliesGlobally,cmpLoaded:false,cmpStatus:\"stub\",displayStatus:\"hidden\",apiVersion:\"2.2\",cmpId:31},true)}else{a[2](false,true)}}else{if(a[0]===\"getUSPData\"){a[2]({version:1,uspString:window.cmp_rc(\"\")},true)}else{if(a[0]===\"getTCData\"){__cmp.a.push([].slice.apply(a))}else{if(a[0]===\"addEventListener\"||a[0]===\"removeEventListener\"){__cmp.a.push([].slice.apply(a))}else{if(a.length==4&&a[3]===false){a[2]({},false)}else{__cmp.a.push([].slice.apply(a))}}}}}}};window.cmp_gpp_ping=function(){return{gppVersion:\"1.0\",cmpStatus:\"stub\",cmpDisplayStatus:\"hidden\",supportedAPIs:[\"tcfca\",\"usnat\",\"usca\",\"usva\",\"usco\",\"usut\",\"usct\"],cmpId:31}};window.cmp_gppstub=function(){var a=arguments;__gpp.q=__gpp.q||[];if(!a.length){return __gpp.q}var g=a[0];var f=a.length>1?a[1]:null;var e=a.length>2?a[2]:null;if(g===\"ping\"){return window.cmp_gpp_ping()}else{if(g===\"addEventListener\"){__gpp.e=__gpp.e||[];if(!(\"lastId\" in __gpp)){__gpp.lastId=0}__gpp.lastId++;var c=__gpp.lastId;__gpp.e.push({id:c,callback:f});return{eventName:\"listenerRegistered\",listenerId:c,data:true,pingData:window.cmp_gpp_ping()}}else{if(g===\"removeEventListener\"){var h=false;__gpp.e=__gpp.e||[];for(var d=0;d<__gpp.e.length;d++){if(__gpp.e[d].id==e){__gpp.e[d].splice(d,1);h=true;break}}return{eventName:\"listenerRemoved\",listenerId:e,data:h,pingData:window.cmp_gpp_ping()}}else{if(g===\"getGPPData\"){return{sectionId:3,gppVersion:1,sectionList:[],applicableSections:[0],gppString:\"\",pingData:window.cmp_gpp_ping()}}else{if(g===\"hasSection\"||g===\"getSection\"||g===\"getField\"){return null}else{__gpp.q.push([].slice.apply(a))}}}}}};window.cmp_msghandler=function(d){var a=typeof d.data===\"string\";try{var c=a?JSON.parse(d.data):d.data}catch(f){var c=null}if(typeof(c)===\"object\"&&c!==null&&\"__cmpCall\" in c){var b=c.__cmpCall;window.__cmp(b.command,b.parameter,function(h,g){var e={__cmpReturn:{returnValue:h,success:g,callId:b.callId}};d.source.postMessage(a?JSON.stringify(e):e,\"*\")})}if(typeof(c)===\"object\"&&c!==null&&\"__uspapiCall\" in c){var b=c.__uspapiCall;window.__uspapi(b.command,b.version,function(h,g){var e={__uspapiReturn:{returnValue:h,success:g,callId:b.callId}};d.source.postMessage(a?JSON.stringify(e):e,\"*\")})}if(typeof(c)===\"object\"&&c!==null&&\"__tcfapiCall\" in c){var b=c.__tcfapiCall;window.__tcfapi(b.command,b.version,function(h,g){var e={__tcfapiReturn:{returnValue:h,success:g,callId:b.callId}};d.source.postMessage(a?JSON.stringify(e):e,\"*\")},b.parameter)}if(typeof(c)===\"object\"&&c!==null&&\"__gppCall\" in c){var b=c.__gppCall;window.__gpp(b.command,function(h,g){var e={__gppReturn:{returnValue:h,success:g,callId:b.callId}};d.source.postMessage(a?JSON.stringify(e):e,\"*\")},\"parameter\" in b?b.parameter:null,\"version\" in b?b.version:1)}};window.cmp_setStub=function(a){if(!(a in window)||(typeof(window[a])!==\"function\"&&typeof(window[a])!==\"object\"&&(typeof(window[a])===\"undefined\"||window[a]!==null))){window[a]=window.cmp_stub;window[a].msgHandler=window.cmp_msghandler;window.addEventListener(\"message\",window.cmp_msghandler,false)}};window.cmp_setGppStub=function(a){if(!(a in window)||(typeof(window[a])!==\"function\"&&typeof(window[a])!==\"object\"&&(typeof(window[a])===\"undefined\"||window[a]!==null))){window[a]=window.cmp_gppstub;window[a].msgHandler=window.cmp_msghandler;window.addEventListener(\"message\",window.cmp_msghandler,false)}};window.cmp_addFrame(\"__cmpLocator\");if(!(\"cmp_disableusp\" in window)||!window.cmp_disableusp){window.cmp_addFrame(\"__uspapiLocator\")}if(!(\"cmp_disabletcf\" in window)||!window.cmp_disabletcf){window.cmp_addFrame(\"__tcfapiLocator\")}if(!(\"cmp_disablegpp\" in window)||!window.cmp_disablegpp){window.cmp_addFrame(\"__gppLocator\")}window.cmp_setStub(\"__cmp\");if(!(\"cmp_disabletcf\" in window)||!window.cmp_disabletcf){window.cmp_setStub(\"__tcfapi\")}if(!(\"cmp_disableusp\" in window)||!window.cmp_disableusp){window.cmp_setStub(\"__uspapi\")}if(!(\"cmp_disablegpp\" in window)||!window.cmp_disablegpp){window.cmp_setGppStub(\"__gpp\")};";

// A page that has their stub up, then made these calls before the resource
// arrived - the order on a real page, where cmp.php comes in async.
const stubbed = (which, early = '', before = undefined) => {
    const w = new JSDOM(
        '<!doctype html><html lang="en"><head></head><body></body></html>',
        { url: URL, runScripts: 'outside-only', virtualConsole: new VirtualConsole() }
    ).window;
    w.console.info = ( ) => {};
    w.eval('window.gdprAppliesGlobally = true;' + THEIR_STUB);
    w.got = {};
    if ( early !== '' ) { w.eval(early); }
    if ( typeof before === 'function' ) { before(w); }
    w.eval(which);
    return w;
};

describe('consentmanager, beside their inline stub', ( ) => {
    it('answers what a page queued in their stub before it arrived', ( ) => {
        const w = stubbed(reject,
            '__tcfapi("getTCData", 2, function(d, ok) { got.tcf = [ d.cmpId, d.purpose.consents[1], ok ]; });' +
            '__cmp("consentStatus", null, function(d, ok) { got.cmp = [ d.regulationKey, ok ]; });' +
            'got.queued = __cmp.a.length;');
        assert.equal(w.got.queued, 2, 'both really waited in their queue');
        assert.deepEqual([ ...w.got.tcf ], [ 31, false, true ]);
        assert.deepEqual([ ...w.got.cmp ], [ 'GDPR', true ]);
    });

    it('calls their own listeners, queued or added later, in their form', async ( ) => {
        const w = stubbed(reject,
            'got.heard = [];' +
            '__cmp("addEventListener", [ "consent", function(type, mngr, sub) {' +
            ' got.heard.push("queued:" + type + "/" + sub + "/" + (mngr === window.cmpmngr)); }, false ], null);');
        w.eval('__cmp("addEventListener", [ "init", function(type) { got.heard.push("later:" + type); }, false ], null);' +
            'var gone = function() { got.heard.push("removed"); };' +
            '__cmp("addEventListener", [ "consent", gone, false ], null);' +
            '__cmp("removeEventListener", [ "consent", gone, false ], null);');
        await settle();
        assert.deepEqual([ ...w.got.heard ], [
            'later:init', 'queued:consent/consent-loaded/true',
        ]);
    });

    it('takes over their GPP stub, keeping its listeners and their ids', ( ) => {
        const w = stubbed(reject,
            'got.events = [];' +
            'got.id = __gpp("addEventListener", function(e) {' +
            ' got.events.push(e.eventName + "=" + e.data + "@" + e.listenerId); }).listenerId;' +
            '__gpp("hasSection", function() {}, "tcfeuv2");' +
            'got.stubPing = __gpp("ping").cmpStatus;');
        assert.equal(w.got.stubPing, 'stub');
        assert.equal(w.__gpp.consentRR, true);
        assert.deepEqual([ ...w.got.events ], [
            'cmpStatus=loaded@' + w.got.id, 'signalStatus=ready@' + w.got.id,
        ]);
        let ping;
        w.__gpp('ping', value => { ping = value; });
        assert.equal(ping.cmpStatus, 'loaded');
        assert.equal(ping.signalStatus, 'ready');
        assert.equal(ping.cmpId, 31);
        assert.deepEqual([ ...ping.applicableSections ], [ 2 ]);
        // A listener added now gets an id past the stub's.
        let added;
        w.__gpp('addEventListener', value => { added = value; });
        assert.equal(added.eventName, 'listenerRegistered');
        assert.ok(added.listenerId > w.got.id);
    });

    it('answers a GPP call the stub queued, and obeys no setter', ( ) => {
        // Their stub answers ping and the section reads itself, by return
        // value, and queues the rest - their setMspa* setters among them.
        const w = stubbed(reject,
            '__gpp("setMspaCoveredTransaction", function(v, ok) { got.set = [ v, ok ]; }, true);' +
            'got.queued = __gpp.q.length;');
        assert.equal(w.got.queued, 1);
        assert.deepEqual([ ...w.got.set ], [ false, true ]);
    });

    it('carries a GPP string that decodes to the refusal, section 2 alone', ( ) => {
        const w = stubbed(reject);
        let ping;
        w.__gpp('ping', value => { ping = value; });
        const model = new GppModel();
        model.decode(ping.gppString);
        assert.deepEqual(model.getSectionIds(), [ 2 ]);
        const reference = JSON.parse(JSON.stringify(model.getSection('tcfeuv2')));
        let mine;
        w.__gpp('getSection', value => { mine = value; }, 'tcfeuv2');
        assert.deepEqual(JSON.parse(JSON.stringify(mine)), reference);
        assert.equal(reference.CmpId, 31);
        assert.deepEqual(reference.PurposeConsents, new Array(24).fill(false));
        assert.deepEqual(reference.VendorConsents, []);
        // And the same string the TCF layer hands out.
        assert.equal(ping.gppString.split('~')[1], tcData(w).tcString);
        let field;
        w.__gpp('getField', value => { field = value; }, 'tcfeuv2.CmpId');
        assert.equal(field, 31);
    });

    it('answers a framed vendor through their own message handler, once', async ( ) => {
        const w = stubbed(reject);
        const replies = [];
        const frame = { postMessage: message => { replies.push(message); } };
        w.dispatchEvent(new w.MessageEvent('message', {
            data: { __gppCall: { command: 'ping', callId: 7 } },
            source: frame,
        }));
        await settle();
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__gppReturn.callId, 7);
        assert.equal(replies[0].__gppReturn.returnValue.signalStatus, 'ready');
    });

    it('takes over the IAB\'s own GPP stub too, queue and listeners', ( ) => {
        // The IAB stub's shape: __gpp.queue and __gpp.events, no lastId.
        const w = boot(reject, { before: w_ => {
            w_.__heard = [];
            const stub = function() {};
            stub.queue = [ [ 'setMspaOptOutOptionMode', (v, ok) => { w_.__heard.push('queued:' + v + '/' + ok); }, true ] ];
            stub.events = [ { id: 5, callback: e => { w_.__heard.push(e.eventName + '@' + e.listenerId); } } ];
            w_.__gpp = stub;
        } });
        assert.deepEqual([ ...w.__heard ], [
            'cmpStatus@5', 'signalStatus@5', 'queued:false/true',
        ]);
        let added;
        w.__gpp('addEventListener', value => { added = value; });
        assert.ok(added.listenerId > 5, String(added.listenerId));
    });

    it('puts up no __gpp where the page had none, as theirs puts up none', ( ) => {
        const w = boot(reject);
        assert.equal(typeof w.__gpp, 'undefined');
        // Their own __cmp form still reaches it.
        const [ ping ] = ask(w, 'gpp.ping');
        assert.equal(ping.gppVersion, '1.1');
        assert.equal(ping.signalStatus, 'ready');
    });
});

describe('consentmanager, consent mode and the Microsoft signals', ( ) => {
    // Through JSON: the page's objects are another realm's.
    const plain = value => JSON.parse(JSON.stringify(value));
    const layer = (w, name = 'dataLayer') => plain(Array.from(w[name]).map(entry =>
        entry && typeof entry.length === 'number' && typeof entry !== 'string'
            ? Array.from(entry)
            : entry));

    it('sends their consent-mode default and update, denied', ( ) => {
        const w = boot(reject);
        const entries = layer(w);
        assert.deepEqual(entries[0], [ 'set', 'developer_id.dMzk4MW', true ]);
        assert.deepEqual(entries[1], [ 'consent', 'default', {
            wait_for_update: 500, ad_storage: 'denied', ad_user_data: 'denied',
            ad_personalization: 'denied', analytics_storage: 'denied',
        } ]);
        assert.deepEqual(entries[2], { event: 'default_consent' });
        assert.deepEqual(entries[3], [ 'consent', 'update', {
            ad_storage: 'denied', ad_user_data: 'denied',
            ad_personalization: 'denied', analytics_storage: 'denied',
        } ]);
    });

    it('goes through the page\'s own gtag and data layer name', ( ) => {
        const w = boot(reject, { before: w_ => {
            w_.cmp_datalayername = 'myLayer';
            w_.cmp_consentmode_timeout = 900;
            w_.__calls = [];
            w_.gtag = (...args) => { w_.__calls.push(args); };
        } });
        assert.equal(w.dataLayer, undefined);
        assert.deepEqual(layer(w, 'myLayer'), [ { event: 'default_consent' } ]);
        assert.equal(w.__calls[1][2].wait_for_update, 900);
        assert.equal(w.__calls.length, 3);
        // Their cmp_gtag follows the same name.
        w.cmp_gtag('event', 'page_view');
        assert.deepEqual(layer(w, 'myLayer')[1], [ 'event', 'page_view' ]);
        assert.equal(w.dataLayer, undefined);
    });

    it('keeps its gtag writing to the layer a page put up later', ( ) => {
        const w = boot(reject);
        w.dataLayer = [];
        w.gtag('event', 'later');
        assert.deepEqual(layer(w), [ [ 'event', 'later' ] ]);
    });

    it('sends none where the page switched it off, and no update for cmp_nogam', ( ) => {
        const off = boot(reject, { before: w_ => { w_.cmp_consentmode_disabled = true; } });
        assert.equal(off.dataLayer, undefined);
        const noGam = boot(reject, { before: w_ => { w_.cmp_nogam = true; } });
        assert.equal(layer(noGam).filter(e => Array.isArray(e) && e[1] === 'update').length, 0);
        assert.equal(layer(noGam).filter(e => Array.isArray(e) && e[1] === 'default').length, 1);
    });

    it('tells HubSpot and etracker through their own queues', ( ) => {
        const w = boot(reject, { before: w_ => {
            // A queue the page made first is kept, and added to.
            w_._hsq = [ [ 'setPath', '/' ] ];
        } });
        assert.deepEqual(plain(w._hsq), [ [ 'setPath', '/' ], [ 'doNotTrack' ] ]);
        assert.equal(w._hsp, undefined, 'no revoke at load, as theirs');
        // etracker runs the queue once it is ready.
        assert.equal(w._etrackerOnReady.length, 1);
        const off = [];
        w._etracker = { disableCookies: host => { off.push(host); } };
        w._etrackerOnReady[0]();
        assert.deepEqual(off, [ 'www.fasthosts.co.uk' ]);
        assert.equal(w._paq, undefined, 'Matomo and Piwik PRO are not told');
    });

    it('puts up their __cmapi and cmp_gtag', ( ) => {
        const w = boot(reject);
        assert.equal(ask(w, 'getCMPData')[0].cmpDataObject, true);
        let answer;
        w.__cmapi('getCMPData', null, value => { answer = value; });
        assert.equal(answer.cmpDataObject, true);
        const before = w.dataLayer.length;
        w.cmp_gtag('event', 'page_view');
        assert.deepEqual(plain(Array.from(w.dataLayer[before])), [ 'event', 'page_view' ]);
        assert.deepEqual(plain(w.cmp_dataLayer), []);
    });

    it('tells UET the refusal, and Clarity only where it is already up', ( ) => {
        const w = boot(reject);
        assert.deepEqual(plain(w.uetq), [ 'consent', 'update', { ad_storage: 'denied' } ]);
        assert.equal(w.clarity, undefined);
        const told = boot(reject, { before: w_ => {
            w_.__clarity = [];
            w_.clarity = (...args) => { w_.__clarity.push(args); };
        } });
        assert.deepEqual(plain(told.__clarity), [ [ 'consent', false ] ]);
    });
});

/******************************************************************************/

describe('consentmanager, the IAB layer', ( ) => {
    it('is cmpId 31, which their own config states', ( ) => {
        // Their cmp.php carries "iabid":31 in window.cmp_config_data, and the
        // IAB's published list agrees.
        const data = tcData(boot(reject));
        assert.equal(data.cmpId, 31);
        assert.equal(TCString.decode(data.tcString).cmpId, 31);
    });

    it('grants nothing, in every set a string carries', ( ) => {
        const decoded = TCString.decode(tcData(boot(reject)).tcString);
        assert.equal(decoded.purposeConsents.size, 0);
        assert.equal(decoded.purposeLegitimateInterests.size, 0);
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        assert.equal(decoded.specialFeatureOptins.size, 0);
        assert.equal(decoded.publisherConsents.size, 0);
        assert.equal(decoded.vendorListVersion, 191);
        assert.equal(decoded.policyVersion, 5);
    });

    it('writes euconsent-v2, because theirs does', ( ) => {
        // A third party reads that cookie without asking any API, so an
        // absent one would leave an earlier acceptance standing.
        const w = boot(reject);
        const stored = cookies(w).get('euconsent-v2');
        assert.notEqual(stored, undefined);
        assert.equal(stored, tcData(w).tcString);
        assert.equal(TCString.decode(stored).purposeConsents.size, 0);
    });

    it('writes it in every scope a stored one could be in', ( ) => {
        const w = boot(reject);
        const all = String(w.document.cookie).split(';')
            .map(pair => pair.trim())
            .filter(pair => pair.startsWith('euconsent-v2='));
        assert.ok(all.length > 1, String(all.length));
    });

    it('overwrites an acceptance from before it was installed', ( ) => {
        const w = boot(reject, {
            before: ww => {
                ww.document.cookie = 'euconsent-v2=CONSENTED; path=/';
            },
        });
        for ( const pair of String(w.document.cookie).split(';') ) {
            if ( pair.includes('euconsent-v2=') === false ) { continue; }
            assert.equal(pair.includes('CONSENTED'), false, pair);
        }
    });

    it('adds the locator frame a cross-frame caller looks for', ( ) => {
        assert.notEqual(boot(reject).frames.__tcfapiLocator, undefined);
    });

    it('says the regime applies', ( ) => {
        const w = boot(reject);
        assert.equal(tcData(w).gdprApplies, true);
        let ping = null;
        w.__tcfapi('ping', 2, value => { ping = value; });
        assert.equal(ping.gdprApplies, true);
        assert.equal(ping.cmpId, 31);
    });
});

/******************************************************************************/

describe('consentmanager-reject-unblock', ( ) => {
    it('stores and sends the same refusal', ( ) => {
        const w = boot(unblock);
        const [ data ] = ask(w, 'getCMPData');
        assert.equal(Object.values(data.purposeConsents).includes(true), false);
        assert.deepEqual(Object.keys(data.vendorConsents), []);
        assert.equal(TCString.decode(tcData(w).tcString).purposeConsents.size,
            0);
        assert.notEqual(cookies(w).get('euconsent-v2'), undefined);
    });

    it('frees a parked script as a copy, as theirs does', async ( ) => {
        const w = boot(unblock);
        await settle(40);
        const freed = [ ...w.document.querySelectorAll(
            '[src="https://a.example/a.js"]') ];
        assert.equal(freed.length, 1);
        assert.equal(freed[0].type, 'text/javascript');
        // Their own marker for a node they freed.
        assert.equal(freed[0].getAttribute('data-cmp-ab'), '1');
        // And their attributes came along.
        assert.equal(freed[0].getAttribute('data-cmp-vendor'), 's1');
    });

    it('frees only to an address theirs would, with a nonce off the element', ( ) => {
        const w = boot(unblock, {
            html: '<!doctype html><html><head></head><body>' +
                '<script id="n" class="cmplazyload" type="text/plain" nonce="n0nce"' +
                ' data-cmp-src="https://n.example/n.js"></script>' +
                '<script class="cmplazyload" type="text/plain"' +
                ' data-cmp-src="data:text/javascript,1"></script>' +
                '<iframe id="js" class="cmplazyload"' +
                ' data-cmp-src=" javascript:parent.x=1"></iframe>' +
                '<iframe id="rel" class="cmplazyload" data-cmp-src="/embed/x"></iframe>' +
                '</body></html>',
            before: ww => {
                const parked = ww.document.getElementById('n');
                parked.setAttribute('nonce', '');
                Object.defineProperty(parked, 'nonce', { value: 'n0nce' });
            },
        });
        const freed = w.document.querySelector('[src="https://n.example/n.js"]');
        assert.ok(freed);
        assert.equal(freed.getAttribute('nonce'), 'n0nce');
        assert.equal(w.document.querySelector('[src^="data:"]'), null);
        assert.equal(w.document.getElementById('js').getAttribute('src'), null);
        assert.equal(w.document.getElementById('rel').getAttribute('src'), '/embed/x');
    });

    it('puts back an onload only with their page key, as theirs', ( ) => {
        const KEY = 'k1234567890abcdef';
        const html = '<!doctype html><html><head></head><body>' +
            '<iframe id="bare" class="cmplazyload" data-cmp-src="https://e.example/"' +
            ' data-cmp-onload="window.x=1"></iframe>' +
            '<iframe id="keyed" class="cmplazyload" data-cmp-src="https://e.example/"' +
            ' data-cmp-onload="window.x=1" data-cmp-onload-key="' + KEY + '"></iframe>' +
            '</body></html>';
        const w = boot(unblock, { html, before: ww => { ww.cmp_abkey = KEY; } });
        assert.equal(w.document.getElementById('bare').getAttribute('onload'), null);
        assert.equal(w.document.getElementById('bare').getAttribute('src'), 'https://e.example/');
        assert.equal(w.document.getElementById('keyed').getAttribute('onload'), 'window.x=1');
        // Theirs makes a key of its own where the page's is short.
        const short = boot(unblock, {
            html: html.split(KEY).join('short'),
            before: ww => { ww.cmp_abkey = 'short'; },
        });
        assert.equal(short.document.getElementById('keyed').getAttribute('onload'), null);
    });

    it('puts a parked link back from their data-cmp-href, to a safe address only', ( ) => {
        const w = boot(unblock, {
            html: '<!doctype html><html><head>' +
                '<link id="css" rel="stylesheet" class="cmplazyload"' +
                ' data-cmp-href="https://fonts.example/a.css">' +
                '<link id="bad" rel="stylesheet" class="cmplazyload"' +
                ' data-cmp-href="javascript:parent.x=1">' +
                '</head><body></body></html>',
        });
        const css = w.document.getElementById('css');
        assert.equal(css.getAttribute('href'), 'https://fonts.example/a.css');
        assert.equal(css.getAttribute('data-cmp-ab'), '1');
        assert.equal(w.document.getElementById('bad').getAttribute('href'), null);
    });

    it('honours their data-cmp-type', ( ) => {
        const w = boot(unblock);
        const freed = [ ...w.document.querySelectorAll(
            '[src="https://b.example/b.js"]') ];
        assert.equal(freed.length, 1);
        assert.equal(freed[0].type, 'module');
    });

    it('puts a parked iframe back from their own attribute', ( ) => {
        const w = boot(unblock);
        const embed = w.document.getElementById('embed');
        assert.equal(embed.getAttribute('src'),
            'https://www.youtube.com/embed/x');
        // And the display their data-cmp-hide-display names.
        assert.equal(embed.style.display, 'block');
        assert.equal(embed.getAttribute('data-cmp-ab'), '1');
    });

    it('frees nothing that is not theirs', ( ) => {
        const w = boot(unblock);
        assert.equal(w.document.getElementById('notheirs').getAttribute('type'),
            'text/plain');
        assert.equal(
            w.document.querySelectorAll('[src="https://c.example/c.js"]').length,
            1);
        assert.equal(w.document.getElementById('plain').className, 'other');
    });

    it('counts what it freed, and says so', ( ) => {
        let out;
        runDom(unblock, URL, PAGE, w => { out = lines(w); });
        assert.ok(out[0].includes(' freed=3 '), out[0]);
    });
});

/******************************************************************************/

describe('filters, consentmanager', ( ) => {
    it('matches every delivery host they use', ( ) => {
        for ( const path of [
            'js\\/semiautomatic\\.min\\.js', 'cmp\\.php', 'js\\/cmp_\\*\\.min\\.js',
        ] ) {
            assert.match(filtersText, new RegExp(
                '\\|\\|consentmanager\\.net\\/delivery\\/' + path +
                '\\$script,redirect=consentmanager-reject\\.js'));
        }
    });

    it('takes the bundle under either name their loaders give it', ( ) => {
        // uBO's pattern rules: || anchors a host, * spans anything.
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('||consentmanager.net/'))
            .map(line => new RegExp('^https?://([^/]*\\.)?' + line.slice(2, line.indexOf('$'))
                .replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')));
        const hit = url => rules.some(re => re.test(url));
        // The bootstrap's name, and what their inline code builds:
        // "/delivery/js/cmp" + "_" + lang + ".min.js".
        for ( const url of [
            'https://cdn.consentmanager.net/delivery/js/cmp_final.min.js',
            'https://cdn.consentmanager.net/delivery/js/cmp_en.min.js',
            'https://cdn.consentmanager.net/delivery/js/cmp_de.min.js',
            'https://b.delivery.consentmanager.net/delivery/js/cmp_final.min.js',
        ] ) {
            assert.ok(hit(url), url);
        }
        // Their other files, which are not the CMP.
        for ( const url of [
            'https://cdn.consentmanager.net/delivery/js/modules/display_custom.min.js?2026-12-12',
            'https://cdn.consentmanager.net/delivery/js/console.min.js',
            'https://cdn.consentmanager.net/delivery/customdata/bV8xLndfMTYwMjc.js',
        ] ) {
            assert.equal(hit(url), false, url);
        }
    });

    it('never matches their custom data, which is never asked for', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.startsWith('!') === false && line !== '')
            .filter(line => line.includes('consentmanager.net'));
        for ( const rule of rules ) {
            assert.equal(rule.includes('customdata'), false, rule);
        }
    });

    it('says in the list what is not written and why', ( ) => {
        assert.match(filtersText, /THE RECORD THAT MATTERS IS NOT THEIRS/);
        assert.match(filtersText, /THEIR EVENTS GO TO TWO DIFFERENT TARGETS/);
    });
});

/******************************************************************************/

// A resource replacement runs where their script tag is, in <head>, at
// document_start - so nothing a page parks for them exists yet. Freeing
// parked tags therefore has to be a pass that runs again as the document
// arrives, and these pin both halves of that: the late tag is freed, and the
// pass does not answer its own work for ever.
describe('consentmanager, as the document arrives', ( ) => {
    const late = w => {
        const node = w.document.createElement('script');
        node.id = 'late';
        node.className = 'cmplazyload';
        node.type = 'text/plain';
        node.setAttribute('data-cmp-src', 'https://l.example/l.js');
        w.document.body.append(node);
    };

    const copies = w =>
        w.document.querySelectorAll('script[data-cmp-ab="1"]').length;

    it('frees a tag added after it ran', async ( ) => {
        const w = boot(unblock);
        await settle(40);
        const before = copies(w);
        late(w);
        await settle(200);
        assert.equal(copies(w), before + 1);
    });

    // Their copy carries the class over, so it matches .cmplazyload as well,
    // and remembering the copies it made is what stops a second pass.
    it('does not free its own work over and over', async ( ) => {
        const w = boot(unblock);
        late(w);
        await settle(200);
        const settled = copies(w);
        await settle(250);
        assert.equal(copies(w), settled);
    });

    // nn.de parks every tag with data-cmp-ab="1", its "Aktuelle Videos"
    // glomex player among them, and their unblock frees them: it skips by
    // data-cmp-done alone. A tag it already freed stays as it is.
    it('frees a tag the site marked data-cmp-ab, as theirs does', async ( ) => {
        const w = boot(unblock);
        const park = (id, done) => {
            const node = w.document.createElement('script');
            node.id = id;
            node.className = 'cmplazyload';
            node.type = 'text/plain';
            node.setAttribute('data-cmp-vendor', 's2429');
            node.setAttribute('data-cmp-src', 'https://player.glomex.com/' + id + '.js');
            node.setAttribute('data-cmp-ab', '1');
            if ( done ) { node.setAttribute('data-cmp-done', '1'); }
            w.document.body.append(node);
        };
        park('glomex', false);
        park('freed', true);
        await settle(200);
        const live = ( ) => [ ...w.document.querySelectorAll('script[src*="glomex"]') ]
            .map(node => node.getAttribute('src'));
        assert.deepEqual(live(), [ 'https://player.glomex.com/glomex.js' ]);
        await settle(250);
        assert.deepEqual(live(), [ 'https://player.glomex.com/glomex.js' ]);
    });

    // A script that has run already, class and marker left on: theirs copies
    // one without data-cmp-src only while it is still text/plain. One with
    // data-cmp-src is parked whatever its type, and freed.
    it('does not run a live script again', async ( ) => {
        const w = boot(unblock);
        const live = w.document.createElement('script');
        live.className = 'cmplazyload';
        live.setAttribute('data-cmp-ab', '1');
        live.setAttribute('src', 'https://live.example/live.js');
        w.document.body.append(live);
        const typeless = w.document.createElement('script');
        typeless.className = 'cmplazyload';
        typeless.setAttribute('data-cmp-src', 'https://live.example/parked.js');
        w.document.body.append(typeless);
        await settle(200);
        const srcs = [ ...w.document.querySelectorAll('script[src*="live.example"]') ]
            .map(node => node.getAttribute('src'));
        assert.deepEqual(srcs.sort(), [
            'https://live.example/live.js', 'https://live.example/parked.js',
        ]);
    });

    it('the plain refusal leaves a late tag parked too', async ( ) => {
        const w = boot(reject);
        late(w);
        await settle(200);
        assert.equal(copies(w), 0);
    });
});

/******************************************************************************/

// The WordPress Consent API as a WordPress page really loads it: the resource
// where the CMP's tag is, in <head>, and wp-consent-api.js in the footer -
// wp_enqueue_script(..., true) - with a plugin that depends on it right
// behind, asking at once. A stand-in written to the API's 2.1.0 behaviour,
// not a copy of their file: what matters is its first statement, the hoisted
// declarations, and its reader's rule for an opt-out type with no cookie.
// The counter starts here, ahead of their file: their first statement is
// what calls wp_set_consent, so a counter set up after it misses the calls.
const WP_CONFIG = 'var consent_api = { consent_type: "", cookie_prefix: "wp_consent",' +
    ' cookie_expiration: 30 }; window.__wpCalls = 0;';
const wpApi = ({ firstStatement = true } = {}) => [
    '"use strict";',
    firstStatement
        ? 'window.wp_fallback_consent_type = consent_api.consent_type;'
        : '',
    'function consent_api_get_cookie(name) {',
    '  name = name + "=";',
    '  var all = document.cookie.split(";");',
    '  for (var i = 0; i < all.length; i++) {',
    '    var c = all[i].trim();',
    '    if (c.indexOf(name) === 0) { return c.substring(name.length); }',
    '  }',
    '  return "";',
    '}',
    'function wp_set_consent(category, value) {',
    '  window.__wpCalls += 1;',
    '  if (value !== "allow" && value !== "deny") { return; }',
    '  document.cookie = consent_api.cookie_prefix + "_" + category + "=" +',
    '    value + ";path=/";',
    '}',
    // Their reader, rule for rule: no type is consent, an opt-out type with
    // no cookie is consent, and otherwise only "allow" is.
    'function wp_has_consent(category) {',
    '  var type = typeof window.wp_consent_type !== "undefined"',
    '    ? window.wp_consent_type : window.wp_fallback_consent_type;',
    '  var value = consent_api_get_cookie(consent_api.cookie_prefix + "_" + category);',
    '  if (!type) { return true; }',
    '  if (type.indexOf("optout") !== -1 && value === "") { return true; }',
    '  return value === "allow";',
    '}',
].join('\n');
const PLUGIN = 'window.__asked = ["functional", "preferences", "statistics",' +
    ' "statistics-anonymous", "marketing"].map(function(c) {' +
    ' return c + "=" + wp_has_consent(c); });';

// A plugin that waits for the document before it asks, as plenty do.
const PLUGIN_AT_READY = 'document.addEventListener("DOMContentLoaded", function() {' +
    ' window.__askedAtReady = wp_has_consent("marketing"); });';

const wpPage = (options = {}) => {
    const out = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('info', line => { out.push(String(line)); });
    const footer = options.api === false ? '' :
        '<script>' + WP_CONFIG + '</script>' +
        '<script>' + wpApi(options) + '</script>' +
        '<script>' + PLUGIN + '</script>' +
        '<script>' + PLUGIN_AT_READY + '</script>';
    const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
        '<script>' + reject + '</script>' +
        '</head><body><p>x</p>' + footer + '</body></html>', {
        url: URL, runScripts: 'dangerously', virtualConsole,
    });
    return { dom, w: dom.window, lines: out };
};
const loadedPage = w => new Promise(resolve => {
    if ( w.document.readyState === 'complete' ) { return resolve(); }
    w.addEventListener('load', resolve);
});

describe('the WordPress Consent API, loaded in the footer', ( ) => {
    it('denies every category before a plugin behind it can ask', async ( ) => {
        // The leak: optout with no wp_consent_<category> cookie is a yes in
        // their reader, and the plugin asks in the same parse.
        const { w } = wpPage();
        await loadedPage(w);
        assert.deepEqual([ ...w.__asked ], [
            'functional=false', 'preferences=false', 'statistics=false',
            'statistics-anonymous=false', 'marketing=false',
        ]);
        assert.equal(w.wp_consent_type, 'optout');
        w.close();
    });

    it('writes the record through their own call, so the next page has it', async ( ) => {
        const { w } = wpPage();
        await loadedPage(w);
        const jar = cookies(w);
        for ( const category of [ 'functional', 'preferences', 'statistics',
            'statistics-anonymous', 'marketing' ] ) {
            assert.equal(jar.get('wp_consent_' + category), 'deny', category);
        }
        w.close();
    });

    it('tells it once, whichever of the three ways reaches it first', async ( ) => {
        // Their first statement, DOMContentLoaded and load all try; five
        // calls, not ten or fifteen.
        const { w } = wpPage();
        await loadedPage(w);
        await settle(20);
        assert.equal(w.__wpCalls, 5);
        w.close();
    });

    it('hands their global back as a plain value', async ( ) => {
        const { w } = wpPage();
        await loadedPage(w);
        assert.equal(w.wp_fallback_consent_type, '');
        const own = Object.getOwnPropertyDescriptor(w, 'wp_fallback_consent_type');
        assert.equal(own.set, undefined);
        assert.equal(own.writable, true);
        w.close();
    });

    it('still reaches a build that does not start that way, at DOMContentLoaded', async ( ) => {
        // load would get there too, but a plugin asking at DOMContentLoaded
        // has been told yes by then.
        const { w } = wpPage({ firstStatement: false });
        await loadedPage(w);
        assert.equal(w.__askedAtReady, false);
        assert.equal(cookies(w).get('wp_consent_marketing'), 'deny');
        assert.equal(w.__wpCalls, 5);
        w.close();
    });

    it('says on a second line that it told the api, once it could', async ( ) => {
        const { w, lines } = wpPage();
        await loadedPage(w);
        const boot = lines.find(line => / purposes=none /.test(line));
        assert.match(boot, / told=waiting /);
        assert.deepEqual(lines.filter(line => / told=\d+ deferred$/.test(line)),
            [ '[consent-rr] consentmanager-reject ' + versions.consentmanager +
                ' told=5 deferred' ]);
        w.close();
    });

    it('leaves a page with no api as it found it', async ( ) => {
        const { w, lines } = wpPage({ api: false });
        await loadedPage(w);
        assert.equal('wp_fallback_consent_type' in w, false);
        assert.equal(lines.some(line => / deferred$/.test(line)), false);
        w.close();
    });
});
