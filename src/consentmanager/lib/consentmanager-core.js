/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/ryanbr/consent-rr

    Shared implementation for consentmanager-reject.js and
    consentmanager-reject-unblock.js.

    consentmanager.net, from Jaeger & Kloss. Measured on two tenants'
    delivery, fasthosts.co.uk and dastelefonbuch.de, across all four files
    they serve.

    WHAT A PAGE ACTUALLY DOWNLOADS, and why one rule is worth having:

      delivery/js/semiautomatic.min.js    18KB   the bootstrap: it builds the
                                                 cmp.php url from window
                                                 globals and loads the bundle
      delivery/cmp.php?cdid=...&h=...      6KB   per tenant: window
                                                 .cmp_config_data, the loader
                                                 functions, and the request
                                                 for the custom data
      delivery/js/cmp_final.min.js       493KB   the CMP itself
      delivery/customdata/<base64>.js  43-147KB  per tenant vendor data

    Replacing the bootstrap or cmp.php takes the rest with it: better than
    half a megabyte a visitor stops fetching, and the customdata name is
    itself the configuration - base64 of
    m_1.w_170577.r_GDPR.l_en.d_53863.x_130.v.p.t_53863.xt_118.

    THE RECORD THAT MATTERS IS NOT THEIRS. Their own consent record is
    __cmpconsent<id> or __cmpconsentx<id> or __cmpconsents<id>, keyed on
    consentscope with a per-tenant id, both of which live in cmp_config_data
    inside the file being replaced - so the name cannot be known from
    outside. NOTHING ELSE READS IT: grepped across their bootstrap, their
    cmp.php, and both tenants' customdata, the only reader is the 493KB
    bundle, and that is the file being replaced. So it is not written here,
    and an invented name would be a record of this repo's making.

    What third parties read is the IAB layer, and theirs writes the standard
    cookie for it:

        r.alt = o > 0 ? (s ? "euconsent-v2" : "nc_euconsent-v2")
                      : (s ? "euconsent" : "nc_euconsent");

    so euconsent-v2 is written here, by lib/consentmanager-tcf.js, with a
    string that grants nothing.

    THEIR EVENTS GO TO TWO DIFFERENT TARGETS, which is the sort of thing that
    quietly reaches nobody if it is assumed:

        window.dispatchEvent(new CustomEvent("cmpEvent",
            {detail: {type: e, subtype: t, data: i}}));
        window.dispatchEvent(new CustomEvent("cmpEvent_" + e, {detail: ...}));
        ...
        document.dispatchEvent(new CustomEvent("wp_consent_type_defined"));

    cmpEvent and cmpEvent_<type> at the WINDOW, and their WordPress Consent
    API bridge at the DOCUMENT, next to window.wp_consent_type and a
    wp_set_consent call per category.

    NOT DONE HERE, deliberately:

      no banner          nothing is built, and their own markup is left as
                         the page wrote it.
      no cross-domain    their writeStore posts cmpcd:set:<key>=<value> into a
                         __cmpcdframe iframe, which is how a choice is shared
                         between a customer's domains through their server.
                         Nothing is shared from here.
      no tracking        theirs reports a decision to Microsoft Clarity,
                         Microsoft UET and Xandr, and pushes a data layer
                         event. Only the refusal is sent, as theirs sends
                         one: see consent mode and the signals below.
      no cookie purge    theirs deletes the cookies of non-consented vendors
                         from a per-tenant list in the replaced file. uBlock
                         Origin blocks the requests that would set them.

*/

// @include ../../shared/lib/deferred.js

// For this family's own IAB libs, which answer framed vendors: an include
// is taken once per resource, so it comes in here for all of them.
// @include ../../shared/lib/relay.js
// @include consentmanager-gpp.js

function consentRRConsentManager(mode, installTcf) {
    const w = window;
    const doc = w.document;
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    const NAME = 'consentmanager-' + mode;
    // reject-unblock refuses exactly as reject does and still lets the parked
    // tags go: un-parking one claims no consent, and uBlock Origin still
    // blocks whatever it then asks for.
    const reviveAll = mode === 'reject-unblock';

    // A plain object only: an element with the id cmpmngr is a named
    // property of the window too, and the API hung on it would be a DOM node.
    const standing = Object.prototype.toString.call(w.cmpmngr) === '[object Object]'
        ? w.cmpmngr
        : null;
    if ( standing !== null && standing.consentRR !== undefined ) { return; }

    const noopfn = function() {
    }.bind();
    const noopfalsefn = function() {
        return false;
    }.bind();
    const nooparrayfn = function() {
        return [];
    }.bind();

    // Their IAB identity, which their own cmp.php states as "iabid":31.
    const CMP_ID = 31;
    const PURPOSES = 11;

    /**************************************************************************/

    // Their events: two targets, and that is theirs rather than a choice.
    let events = 0;
    const fireWindow = (name, detail) => {
        try {
            w.dispatchEvent(new w.CustomEvent(name, { detail: detail }));
            events += 1;
        } catch ( ex ) {
        }
    };
    const fireDocument = name => {
        try {
            doc.dispatchEvent(new w.CustomEvent(name));
            events += 1;
        } catch ( ex ) {
        }
    };

    /**************************************************************************/

    // THEIR PAYLOADS, KEY FOR KEY. Each command answers a different object,
    // and these were taken out of their own bundle rather than guessed - a
    // first pass here invented a dozen field names and missed as many real
    // ones. getCMPData carries thirty-four:
    //
    //   {cmpDataObject:!0, consentstring:..., uspstring:"",
    //    gdprApplies:..., hasGlobalScope:!1, tcfversion:...,
    //    tcfcaversion:..., gppversions:..., gppdata:this.gpp_ping(),
    //    gppmanifests:..., tcfcompliant:..., regulation:getRegulation(),
    //    regulationKey:getRegulationKey(), purposeConsents:..., ...}
    //
    // Note purposeLI and vendorLI, not purposeLIs; hasGlobalScope, not
    // hasGlobalConsent; and no cmpId at all - that one lives on their ping.
    const flags = count => {
        const out = {};
        for ( let id = 1; id <= count; id += 1 ) { out[id] = false; }
        return out;
    };

    const cmpData = ( ) => ({
        cmpDataObject: true,
        consentstring: '',
        uspstring: '',
        gdprApplies: true,
        hasGlobalScope: false,
        tcfversion: 2,
        tcfcaversion: 0,
        gppversions: [],
        gppdata: {},
        gppmanifests: {},
        tcfcompliant: true,
        regulation: 1,
        regulationKey: 'GDPR',
        purposeConsents: flags(PURPOSES),
        vendorConsents: {},
        purposeLI: flags(PURPOSES),
        vendorLI: {},
        googleVendorConsents: {},
        vendorsList: [],
        // Theirs is cmp_gc("pubcc","EU").substr(0,2).toLowerCase().
        publisherCC: 'eu',
        addtlConsent: '',
        purposesList: [],
        purModeActive: false,
        purModeLoggedIn: false,
        purModeLogic: 0,
        // A choice exists and the visitor made it, so nothing re-prompts.
        consentExists: true,
        userChoiceExists: true,
        pauseChoice: false,
        pauseChoiceUntil: 0,
        lastButtonEvent: '',
        dataLayerCounter: 0,
        choiceType: -1,
        consentCreated: 0,
        consentUpdated: 0,
    });

    // Their v1-style payload, which is three fields and not the one above.
    const consentData = ( ) => ({
        consentData: '',
        gdprApplies: true,
        hasGlobalScope: false,
    });

    // Their vendor-consents payload, which carries the custom pair that
    // getCMPData does not.
    const vendorConsents = ( ) => ({
        consentstring: '',
        gdprApplies: true,
        hasGlobalScope: false,
        purposeConsents: flags(PURPOSES),
        customPurposeConsents: {},
        vendorConsents: {},
        customVendorConsents: {},
        googleVendorConsents: {},
        addtlConsent: '',
    });

    // Their geo, from the configuration in the file being replaced - so
    // empty here rather than invented. Theirs reads cmp_gc("usr_cc") and
    // cmp_gc("usr_regio"), which their server fills in.
    const userGeo = ( ) => ({ cmpUserCountry: '', cmpUserRegion: '' });

    // Their ping, which is version-gated: anything but 2 answers FALSE.
    const ping = version => {
        if (Number(version) !== 2) { return false; }
        return {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'hidden',
            apiVersion: '2.4',
            // Theirs is wsid % 2000, from the website id in the replaced
            // file. Informational.
            cmpVersion: 1,
            cmpId: CMP_ID,
            gvlVersion: 1,
            tcfPolicyVersion: 5,
        };
    };

    // Their consentStatus and checkConsent, each its own shape.
    const consentStatus = ( ) => ({
        consentExists: true,
        userChoiceExists: true,
        regulation: 1,
        regulationKey: 'GDPR',
    });
    const checkConsent = ( ) => ({ consent: false, vendors: {} });

    /**************************************************************************/

    // Their parked markup, and their own un-parking contract - measured,
    // because an invented attribute is an invented behaviour:
    //
    //   .cmplazyload                 the parked element
    //   data-cmp-src                 the source moved aside
    //   data-cmp-href                a link's href moved aside
    //   data-cmp-type                the type to restore, text/javascript
    //                                where it is absent or text/plain
    //   data-cmp-hide-display        the display to put back
    //   data-cmp-onload              an onload to reattach, only with
    //                                their page key: data-cmp-onload-key
    //                                equal to cmp_abkey
    //   data-cmp-ab="1"              "leave this alone" to their
    //                                autoblocker, not to their unblock:
    //                                sites put it on their own parked tags
    //                                (nn.de, every one), and theirs frees
    //                                those, then sets it on what it freed
    //   data-cmp-done                what their unblock skips by
    //
    // A script gets a COPY inserted before it, which is what theirs does: a
    // type alone does not run a script already in the document.
    let revived = 0;
    // Theirs marks the copy with data-cmp-ab and leaves the parked node where
    // it is, so the node keeps its .cmplazyload class and keeps matching. A
    // pass over the page therefore has to remember what it has already freed,
    // or a second pass copies the same tag again - and the copy's own
    // insertion is a mutation, so an observer would do it without end. Held
    // here rather than written onto the page, because the page is theirs.
    const seen = new WeakSet();
    // The copies this made, which carry the class and data-cmp-ab over.
    const made = new WeakSet();
    // Their isSafeUnblockUrl: no scheme, or one of theirs - and data: never
    // for a script. A javascript: address in an attribute a page lets
    // through is not freed to.
    const safeUrl = (url, named) => {
        if ( typeof url !== 'string' ) { return false; }
        const scheme = /^([a-z][a-z0-9+.-]*):/.exec(
            url.replace(/[\u0000-\u0020\u007f]+/g, '').toLowerCase());
        if ( scheme === null ) { return true; }
        if ( scheme[1] === 'data' ) { return named !== 'script'; }
        return [ 'http', 'https', 'blob', 'about', 'mailto', 'tel' ]
            .includes(scheme[1]);
    };
    // Their getTrustedOnload: data-cmp-onload only with the key their bundle
    // makes for the page, cmp_abkey, so markup alone cannot carry one.
    const trustedOnload = node => {
        try {
            const key = w.cmp_abkey;
            if ( typeof key !== 'string' || key.length < 16 ) { return null; }
            if ( node.getAttribute('data-cmp-onload-key') !== key ) { return null; }
            return node.getAttribute('data-cmp-onload');
        } catch ( ex ) {
        }
        return null;
    };
    const revive = added => {
        if ( reviveAll === false ) { return 0; }
        let freed = 0;
        let nodes = [];
        try {
            nodes = consentRRDeferredFind(doc, added, '.cmplazyload');
        } catch ( ex ) {
            return 0;
        }
        for ( const node of nodes ) {
            // Their unblock skips by data-cmp-done alone. A copy made here
            // carries the class over and matches too, so it is skipped by
            // being remembered.
            if ( node.hasAttribute('data-cmp-done') || made.has(node) ) {
                continue;
            }
            if ( seen.has(node) ) { continue; }
            seen.add(node);
            try {
                const src = node.getAttribute('data-cmp-src');
                const named = node.nodeName.toLowerCase();
                if ( src !== null && safeUrl(src, named) === false ) { continue; }
                let type = node.getAttribute('data-cmp-type') || '';
                if ( type === '' || type === 'text/plain' ) {
                    type = 'text/javascript';
                }
                if ( node.hasAttribute('data-cmp-hide') ||
                    node.hasAttribute('data-cmp-hide-display') ) {
                    node.style.display =
                        node.getAttribute('data-cmp-hide-display') || '';
                }
                if ( named === 'iframe' ) {
                    if ( src === null ) { continue; }
                    const onload = trustedOnload(node);
                    if ( onload !== null ) {
                        node.setAttribute('onload', onload);
                    }
                    node.setAttribute('src', src);
                    node.setAttribute('data-cmp-ab', '1');
                    revived += 1;
                    freed += 1;
                    continue;
                }
                // Their autoblocker parks a link's href aside as well - a
                // link only, their blockElementsHref - and theirs puts it
                // back where there is no data-cmp-src, to an address its
                // check takes. Their image list (img, video, audio, embed,
                // object, picture) is off on every autoblocking tenant read
                // - cmp_block_img=false - so its data-cmp-src, -srcset and
                // -data are not freed here.
                const href = node.getAttribute('data-cmp-href');
                if ( named === 'link' && src === null && href !== null ) {
                    if ( safeUrl(href, named) ) {
                        node.setAttribute('href', href);
                        node.setAttribute('data-cmp-ab', '1');
                        revived += 1;
                        freed += 1;
                    }
                    continue;
                }
                if ( named !== 'script' ) { continue; }
                // Theirs: without data-cmp-src, only a script still parked as
                // text/plain - one that already ran would run twice.
                if ( src === null && node.getAttribute('type') !== 'text/plain' ) {
                    continue;
                }
                const copy = doc.createElement('script');
                for ( const attribute of Array.from(node.attributes) ) {
                    if ( attribute.name === 'type' ) { continue; }
                    if ( attribute.name === 'src' ) { continue; }
                    copy.setAttribute(attribute.name, attribute.value);
                }
                copy.setAttribute('data-cmp-ab', '1');
                made.add(copy);
                // Theirs, off the element: the browser empties the attribute
                // once parsed, and a CSP that asks for one refuses the copy.
                const nonce = node.nonce || node.getAttribute('nonce') || '';
                if ( nonce !== '' ) { copy.setAttribute('nonce', nonce); }
                copy.type = type;
                copy.async = true;
                if ( src !== null ) {
                    copy.src = src;
                } else if ( node.getAttribute('src') !== null ) {
                    copy.src = node.getAttribute('src');
                } else {
                    copy.textContent = node.textContent;
                }
                node.parentElement.insertBefore(copy, node);
                revived += 1;
                freed += 1;
            } catch ( ex ) {
            }
        }
        return freed;
    };

    /**************************************************************************/

    // THEIR COMMAND TABLE, measured out of their own dispatcher rather than
    // guessed. A first pass here invented nine command names and missed most
    // of these:
    const COMMANDS = [
        'ping', 'addEventListener', 'removeEventListener', 'getVendorList',
        'consentStatus', 'setUserID', 'setUserID2', 'setUserID3', 'getUserID',
        'setAgeCallback', 'setConsent', 'showScreen', 'showScreenAdvanced',
        'showCCPAScreen', 'showCCPAScreenAdvanced', 'hide', 'close',
        'getTCData', 'getCMPData', 'getUserLocation', 'getUserGeo',
        'getConsentData', 'getVendorConsents', 'checkConsent',
        'getFullTCData', 'gpp.ping', 'gpp.addEventListener',
        'gpp.removeEventListener', 'gpp.hasSection', 'gpp.getSection',
        'gpp.getField', 'gpp.getGPPData', 'dsa.collect',
    ];

    // Ids only: the answer never changes, so no callback is called again,
    // and keeping one would keep a framed caller's window alive with it.
    const listeners = new Set();
    let nextId = 0;
    // Their own listeners, the documented form: __cmp('addEventListener',
    // [type, fn, capture]). Theirs calls fn(type, cmpmngr, subtype) for each
    // event of that type, and so does this.
    const typed = [];
    // The GPP layer, once the TCF one has built the string it carries.
    let gpp = null;

    // Their own callback shape: cb(callback, data, success).
    const cb = (callback, value, success) => {
        if ( typeof callback !== 'function' ) { return value; }
        try {
            callback(value, success !== false);
        } catch ( ex ) {
        }
        return value;
    };

    // Their __cmp takes (command, parameter, callback, version), and every
    // command answers its own payload. A page asking for a decision does not
    // get to make one: their setters and screen openers are answered rather
    // than obeyed, because the answer is already no.
    const cmp = (command, parameter, callback, version) => {
        const name = String(command);
        if ( name === 'ping' ) {
            const answer = ping(version === undefined ? 2 : version);
            return cb(callback, answer, answer !== false);
        }
        // Their routing: version 2 is a TCF listener, a three-item array is
        // one of their own, anything else their default callback.
        if ( name === 'addEventListener' && version !== 2 &&
            Array.isArray(parameter) && parameter.length === 3 ) {
            if ( typeof parameter[1] === 'function' ) {
                typed.push({ type: String(parameter[0]), fn: parameter[1] });
            }
            return cb(callback, true, true);
        }
        if ( name === 'removeEventListener' && version !== 2 &&
            Array.isArray(parameter) && parameter.length === 3 ) {
            const at = typed.findIndex(entry =>
                entry.type === String(parameter[0]) && entry.fn === parameter[1]);
            if ( at !== -1 ) { typed.splice(at, 1); }
            return cb(callback, at !== -1, true);
        }
        if ( name.startsWith('gpp.') && gpp !== null ) {
            return gpp.api(name.slice(4), callback, parameter);
        }
        if ( name === 'addEventListener' ) {
            nextId += 1;
            listeners.add(nextId);
            const data = cmpData();
            data.listenerId = nextId;
            return cb(callback, data, true);
        }
        if ( name === 'removeEventListener' ) {
            const existed = listeners.delete(parameter);
            return cb(callback, existed, existed);
        }
        if ( name === 'getCMPData' || name === 'getFullTCData' ) {
            return cb(callback, cmpData(), true);
        }
        if ( name === 'getConsentData' ) {
            return cb(callback, consentData(), true);
        }
        if ( name === 'getVendorConsents' ) {
            return cb(callback, vendorConsents(), true);
        }
        if ( name === 'getUserLocation' || name === 'getUserGeo' ) {
            return cb(callback, userGeo(), true);
        }
        if ( name === 'consentStatus' ) {
            return cb(callback, consentStatus(), true);
        }
        if ( name === 'checkConsent' ) {
            return cb(callback, checkConsent(), true);
        }
        // Theirs answers an empty object here.
        if ( name === 'getVendorList' ) { return cb(callback, {}, true); }
        if ( COMMANDS.includes(name) ) {
            return cb(callback, cmpData(), true);
        }
        return cb(callback, null, false);
    };

    /**************************************************************************/

    // THEIR OBJECT LAYOUT, which is the part a first pass here got wrong
    // outright. Everything page-facing hangs off cmpmngr.api, and the window
    // functions are thin delegates:
    //
    //   window.__cmp = function(e,t,i,n) {
    //       return window.cmpmngr.api.__cmp(e,t,i,n); };
    //   "__tcfapi" in window && (window.__tcfapi = ...api.__tcfapi...);
    //   "__gpp" in window && (window.__gpp = ...api.__gpp...);
    //   "__dsa" in window && (window.__dsa = ...api.__dsa...);
    //
    // Note the "in window" guards: theirs only replaces a stub a page already
    // installed. The IAB layer here installs __tcfapi regardless, because a
    // page that waits on it would otherwise wait forever once the request is
    // blocked - the same call made for CookieYes, and the console line
    // reports it either way.
    const apiObject = {
        __cmp: cmp,
        __tcfapi: (command, version, callback, parameter) =>
            cmp(command, parameter, callback, version),
        __gpp: (command, callback, parameter, version) =>
            cmp('gpp.' + command, parameter, callback, version),
        __dsa: (command, callback, parameter, version) =>
            cmp('dsa.' + command, parameter, callback, version),
        getCMPData: cmpData,
        getConsentData: consentData,
        getVendorConsents: vendorConsents,
        getUserGeo: userGeo,
        ping: ping,
        consentStatus: consentStatus,
        checkConsent: checkConsent,
        getVendorList: ( ) => ({}),
        fireEvent: noopfn,
        cb: cb,
        // Their reporting, kept inert: theirs posts to Microsoft Clarity,
        // Microsoft UET and Xandr, and pushes a data layer event.
        sendMicrosoftClarityTracking: noopfn,
        sendMicrosoftUETTracking: noopfn,
        sendXandrTracking: noopfn,
        sendWordpressTracking: noopfn,
        sendDataLayerEvent: noopfn,
        lastButtonEvent: '',
        dataLayerCounter: 0,
    };

    // And cmpmngr itself, with the methods theirs actually carries. A first
    // pass put seventeen here that their bundle has no trace of, which is a
    // page feature-detecting its way down a path their CMP never offered.
    const api = {
        api: apiObject,
        consentstring: '',
        gdprApplies: true,
        tcfversion: 2,
        tcfcaversion: 0,
        tcfcompliant: true,
        iabid: CMP_ID,
        purposes: [],
        vendors: [],
        hasExistingChoice: true,
        hasExistingUserChoice: true,
        getRegulation: ( ) => 1,
        getRegulationKey: ( ) => 'GDPR',
        getConsentStatus: ( ) => -1,
        getPurposeConsent: noopfalsefn,
        getVendorConsent: noopfalsefn,
        getPurposes: nooparrayfn,
        hasConsent: noopfalsefn,
        setConsent: noopfn,
        log: noopfn,
        consentRR: { name: NAME, version: VERSION, mode: mode },
    };

    const out = standing !== null ? standing : {};
    for ( const key of Object.keys(api) ) { out[key] = api[key]; }
    w.cmpmngr = out;

    // THEIR STUB'S QUEUE. Their inline code puts one stub function up as
    // __cmp, __tcfapi and __uspapi alike, and it keeps every call it cannot
    // answer in __cmp.a - found by that global name. So it has to be taken
    // before __cmp is replaced: after, the stub's own __cmp.a = __cmp.a || []
    // lands on the replacement and hands back an empty list, and the calls a
    // page made before this arrived - a vendor's getTCData, a listener - were
    // never answered. Answered below, once everything is up, as their
    // takeoverStub answers them.
    let parked = [];
    try {
        const stub = w.__cmp;
        if ( (typeof stub === 'function' || typeof stub === 'object') &&
            stub !== null && Array.isArray(stub.a) ) {
            parked = stub.a.splice(0);
        }
    } catch ( ex ) {
    }

    // Their own wiring: a thin delegate, so a page that reassigns
    // cmpmngr.api still reaches what it put there.
    try {
        w.__cmp = (command, parameter, callback, version) =>
            w.cmpmngr.api.__cmp(command, parameter, callback, version);
        w.__cmp.consentRR = VERSION;
        // Their older name for it, which theirs always puts up beside it.
        w.__cmapi = (command, parameter, callback, version) =>
            w.cmpmngr.api.__cmp(command, parameter, callback, version);
    } catch ( ex ) {
    }

    // A US privacy answer their own bundle does not leave standing. Their
    // removeStub("__uspapi", "__uspapiLocator", 1) drains the stub's queue and
    // then does window[t] = function(){}, delete window[t], renaming the
    // locator frame to __uspapiLocatorold; nothing in cmp_en.min.js assigns
    // __uspapi again. So on their live page a caller finds none, and a page
    // that calls it gets a TypeError instead of an answer. One is answered
    // here rather than left missing, and only where nothing holds the name.
    //
    // 1YYN - notice given, sale opted out, not an LSPA deal - is this
    // resource's value, not a reading of theirs: their string lives in
    // __cmpccpausps and falls back to "1---" where that is empty, their
    // setCCPANotice building it from layerLogic. 1YYN appears nowhere in
    // their bundle. It is the refusal this writes everywhere else, said in
    // the form that API takes.
    const uspString = '1YYN';
    const uspapi = (command, version, callback) => {
        if ( typeof callback !== 'function' ) { return; }
        if ( version > 1 ) { return callback(null, false); }
        if ( String(command).toLowerCase() !== 'getuspdata' ) {
            return callback(null, false);
        }
        callback({ version: 1, uspString: uspString }, true);
    };
    if ( typeof w.__uspapi !== 'function' ) {
        w.__uspapi = uspapi;
    }

    /**************************************************************************/

    const tcfLayer = typeof installTcf === 'function' ? installTcf() : null;
    const tcf = tcfLayer !== null
        ? (tcfLayer.install() ? 'refused' : 'theirs')
        : 'absent';
    let gppState = 'absent';
    if ( tcfLayer !== null ) {
        gpp = consentRRConsentManagerGpp(tcfLayer);
        gppState = gpp.install();
    }

    // The stub's calls, split as their takeoverStub splits them: a version of
    // 2 in second place is an IAB call, (command, version, callback,
    // parameter); anything else is theirs, (command, parameter, callback).
    for ( const call of parked ) {
        if ( Array.isArray(call) === false ) { continue; }
        try {
            if ( call[1] === 2 ) {
                if ( tcf === 'refused' ) {
                    w.__tcfapi(call[0], call[1], call[2], call[3]);
                }
                continue;
            }
            cmp(call[0], call[1], call[2], call[3]);
        } catch ( ex ) {
        }
    }

    // GOOGLE CONSENT MODE, as their bundle sends it: their initGtag - the
    // data layer, a gtag where the page has none, their developer id - then
    // the default, denied, with their own wait_for_update, a default_consent
    // event, and for a visitor with a stored choice the update. Theirs sends
    // it only where the tenant switched it on, which lives in the file being
    // replaced and cannot be asked, so it goes in on every page: a refusal
    // restricts, and a page with no Google tags reads none of it. Their own
    // switches are honoured: cmp_consentmode_disabled, cmp_datalayername,
    // cmp_consentmode_timeout, and cmp_nogam for the update.
    const DENIED = {
        ad_storage: 'denied', ad_user_data: 'denied',
        ad_personalization: 'denied', analytics_storage: 'denied',
    };
    let consentMode = 'off';
    if ( w.cmp_consentmode_disabled !== true ) {
        try {
            const layerName = typeof w.cmp_datalayername === 'string' &&
                w.cmp_datalayername !== ''
                ? w.cmp_datalayername
                : 'dataLayer';
            if ( (layerName in w) === false ) { w[layerName] = []; }
            const layer = w[layerName];
            // Theirs looks the layer up on every call, so a page that
            // replaces it later is still where the calls go.
            if ( typeof w.gtag !== 'function' ) {
                w.gtag = function() {
                    const current = w[layerName];
                    if ( current && typeof current.push === 'function' ) {
                        current.push(arguments);
                    }
                };
            }
            w.gtag('set', 'developer_id.dMzk4MW', true);
            const wait = typeof w.cmp_consentmode_timeout === 'number'
                ? w.cmp_consentmode_timeout
                : 500;
            w.gtag('consent', 'default',
                Object.assign({ wait_for_update: wait }, DENIED));
            if ( typeof layer.push === 'function' ) {
                layer.push({ event: 'default_consent' });
            }
            if ( w.cmp_nogam !== true ) {
                w.gtag('consent', 'update', Object.assign({}, DENIED));
            }
            consentMode = 'denied';
        } catch ( ex ) {
        }
    }

    // Their cmp_gtag, a gtag that holds calls in cmp_dataLayer until a choice
    // is stored and passes them to the data layer after. A choice is stored
    // here from the start, so it passes them on, as theirs then does.
    try {
        if ( Array.isArray(w.cmp_dataLayer) === false ) { w.cmp_dataLayer = []; }
        w.cmp_gtag = function() {
            const name = typeof w.cmp_datalayername === 'string' &&
                w.cmp_datalayername !== ''
                ? w.cmp_datalayername
                : 'dataLayer';
            if ( (name in w) === false ) { w[name] = []; }
            w[name].push(arguments);
        };
    } catch ( ex ) {
    }

    // Microsoft UET and Clarity, the refusals theirs sends per tenant
    // setting - which, again, cannot be asked. UET as their own: a uetq made
    // where there is none, and the update denied. Clarity only where it is
    // already a function, which is the only case theirs calls it. An element
    // with the id uetq is a named property of the window, and pushing to that
    // throws.
    const signals = [];
    try {
        w.uetq = w.uetq || [];
        w.uetq.push('consent', 'update', { ad_storage: 'denied' });
        signals.push('uet');
    } catch ( ex ) {
    }
    try {
        if ( typeof w.clarity === 'function' ) {
            w.clarity('consent', false);
            signals.push('clarity');
        }
    } catch ( ex ) {
    }
    // The two theirs reaches through queues of the tool's own, which it makes
    // where they are missing, so they hold whichever loads first: HubSpot
    // told doNotTrack - at load theirs sends only that; revokeCookieConsent is
    // for a choice changed on the page - and etracker its cookies off.
    // Matomo and Piwik PRO are not told: both read _paq, theirs sends each
    // only the command the tenant's own tool knows, and Matomo throws on one
    // it does not, part-way through the page's own queue.
    try {
        w._hsq = w._hsq || [];
        w._hsq.push([ 'doNotTrack' ]);
        signals.push('hubspot');
    } catch ( ex ) {
    }
    try {
        w._etrackerOnReady = w._etrackerOnReady || [];
        w._etrackerOnReady.push(function() {
            w._etracker.disableCookies(w.location.hostname);
        });
        signals.push('etracker');
    } catch ( ex ) {
    }

    // Only where there is something to free: the plain refusal frees nothing
    // by design, so it does not want an observer watching the page for it.
    if ( reviveAll ) {
        consentRRDeferred(w, doc, revive, NAME + ' ' + VERSION);
    }

    // Their WordPress Consent API bridge: the type at the document, the
    // global next to it, and a call per category where the site has one.
    //
    // "Where the site has one" is never at document_start, and the type on
    // its own is a yes. The API's own reader, wp-consent-api.js 2.1.0:
    //
    //     } else if (consent_type.indexOf('optout') !== -1 &&
    //                cookie_value === '') {
    //         //if it's opt out and no cookie is set we should also
    //         //return true
    //
    // so with 'optout' set and the deny calls never made, every plugin that
    // asks wp_has_consent('marketing') is told yes. The calls were made only
    // where wp_set_consent existed when this ran - and WordPress enqueues
    // wp-consent-api.js in the footer, so it never did.
    //
    // The calls go in the moment their file arrives instead, before the
    // plugins that depend on it run: function declarations are hoisted, so
    // wp_set_consent already exists when their file's first statement,
    //
    //     window.wp_fallback_consent_type = consent_api.consent_type;
    //
    // assigns the global this watches - in the minified build as well.
    // DOMContentLoaded and load are there behind it, for a build that does
    // not start that way.
    const WP_CATEGORIES = [
        'functional', 'preferences', 'statistics',
        'statistics-anonymous', 'marketing',
    ];
    const WP_HOOK = 'wp_fallback_consent_type';
    let told = 0;
    let delivered = false;
    // Once only: the first call below runs before anything is delivered,
    // and every later one comes through tellLate, which checks first.
    const tell = ( ) => {
        let api;
        try {
            api = w.wp_set_consent;
        } catch ( ex ) {
            return false;
        }
        if ( typeof api !== 'function' ) { return false; }
        delivered = true;
        for ( const category of WP_CATEGORIES ) {
            try {
                api(category, 'deny');
                told += 1;
            } catch ( ex ) {
            }
        }
        return true;
    };
    let hooked = false;
    const tellLate = ( ) => {
        if ( delivered || tell() === false ) { return; }
        if ( typeof console === 'object' && typeof console.info === 'function' ) {
            console.info('[consent-rr] ' + NAME + ' ' + VERSION +
                ' told=' + told + ' deferred');
        }
    };
    try {
        w.wp_consent_type = 'optout';
        fireDocument('wp_consent_type_defined');
    } catch ( ex ) {
    }
    if ( tell() === false ) {
        // Only where their file has not run: a value already there means
        // it has, and then wp_set_consent would have been found above.
        try {
            if ( Object.getOwnPropertyDescriptor(w, WP_HOOK) === undefined ) {
                let held;
                Object.defineProperty(w, WP_HOOK, {
                    configurable: true,
                    enumerable: true,
                    get: function() { return held; },
                    set: function(value) {
                        held = value;
                        // Back to a plain property first, so their file and
                        // their reader see exactly what they wrote.
                        try {
                            Object.defineProperty(w, WP_HOOK, {
                                value: value,
                                writable: true,
                                enumerable: true,
                                configurable: true,
                            });
                        } catch ( ex ) {
                        }
                        tellLate();
                    },
                });
                hooked = true;
            }
        } catch ( ex ) {
        }
        try {
            doc.addEventListener('DOMContentLoaded', tellLate, { once: true });
            w.addEventListener('load', ( ) => {
                tellLate();
                // A page with no API at all gets its window back as it was,
                // rather than a name that is there and undefined for ever.
                try {
                    const own = Object.getOwnPropertyDescriptor(w, WP_HOOK);
                    if ( hooked && own !== undefined && own.set !== undefined ) {
                        delete w[WP_HOOK];
                    }
                } catch ( ex ) {
                }
            }, { once: true });
        } catch ( ex ) {
        }
    }

    // THEIR EVENTS, in their order for a visitor with a stored choice: init,
    // then consent with the subtype consent-loaded. Each goes to the
    // listeners of that type, fn(type, cmpmngr, subtype), then out at the
    // window as cmpEvent and cmpEvent_<type> carrying getCMPData. Theirs fires
    // them when their bundle has loaded, which is after the page has set up
    // its listeners; this can run at document_start, before any page script,
    // so they wait for the document and a task more.
    const fireType = (type, subtype) => {
        for ( const entry of typed.slice() ) {
            if ( entry.type !== type ) { continue; }
            try {
                entry.fn(type, w.cmpmngr, subtype);
            } catch ( ex ) {
            }
        }
        const data = cmpData();
        fireWindow('cmpEvent', { type: type, subtype: subtype, data: data });
        fireWindow('cmpEvent_' + type, { type: type, subtype: subtype, data: data });
    };
    const announce = ( ) => {
        fireType('init', '');
        fireType('consent', 'consent-loaded');
    };
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', ( ) => {
                w.setTimeout(announce, 0);
            }, { once: true });
        } else {
            w.setTimeout(announce, 0);
        }
    } catch ( ex ) {
    }

    // Said once, at the end, so it reports what actually went in.
    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' purposes=none vendors=none' +
            ' api=__cmp+__uspapi' +
            ' tcf=' + tcf +
            ' gpp=' + gppState +
            ' gcm=' + consentMode +
            ' signals=' + (signals.length !== 0 ? signals.join('+') : 'none') +
            ' freed=' + revived +
            ' events=' + events +
            // waiting: there was no API to tell yet, and a second line says
            // so when there is.
            ' told=' + (delivered ? told : 'waiting') +
            ' banner=none crossdomain=none'
        );
    }
}
