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

    Stands in for PD Privacy Service's PrivacyService_Loader.bundle.js, the
    consent wall of Mediengruppe Pressedruck's titles - augsburger-allgemeine.de
    and mainpost.de among them. Their loader reads the tag's config id, fetches
    /live/<build>/assets/config/<id>.json and loads one of three bundles; the
    FULL_SERVICE one loads Usercentrics and puts up a wall - subscribe, or
    accept all - for as long as not everything is accepted. Replacing the loader
    means none of that is fetched and no wall goes up.

    Read off their loader and PurGatewayLayer bundle (build 261211115042) and
    off the pages that carry them:
      window.PD_PS          set by the page first, with botMode and config -
                            the delegates their wall calls - and replaced by
                            their loader with LoggerList, EventDispatcher and
                            CMP beside those
      PD_PS_InitLayer       callbacks the page parks for once the bundle is
                            in; theirs drains it on the bundle's load. The
                            pages register their EventDispatcher listener and
                            a CMP.addObserver callback there
      CMP                   hasConsent(id), hasVendor, addObserver,
                            addVendorObserver, getCMPInfo, showSecondLayer -
                            the footer's Privatsphaere link - and the rest
      addObserver           an rxjs BehaviorSubject's subscribe: the callback
                            is called at once with the CMP info. The pages
                            call enableScripts there once cmpWorkflowCompleted
                            is true, which frees a parked template only where
                            hasConsent says yes for its vendor
      EventDispatcher       on CMP ON_DENY_ALL_SERVICES the pages reload, so
                            nothing is dispatched here
      PrivacyGuard          init and browse, which their ad code calls to
                            redraw the boxes over embeds it adds
      GatewayLayer          the wall itself

    The vendors are the part this cannot name: their ids come from the tenant's
    Usercentrics settings, through a mapping in their bundle. Every reader asks
    by id, so a refusal answers no to every id - including the essentials their
    own deny would have kept.

*/

function consentRRPdPrivacy() {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'pdprivacy-reject';

    // What the page put there, with its config and delegates - and, below,
    // what it puts there later. Either is read, not built on: the API goes on
    // a fresh object, so an element with id="PD_PS" in that name is replaced.
    let page = {};
    try {
        const there = w.PD_PS;
        if ( there !== null && typeof there === 'object' ) {
            if ( there.consentRR !== undefined ) { return; }
            page = there;
        }
    } catch(ex) {
    }

    const noopfn = function() {};
    const resolved = value => function() { return Promise.resolve(value); };
    const no = function() { return false; };

    // Their CMP info once the workflow is done: a visitor who answered, and
    // did not accept all.
    const cmpInfo = ( ) => ({
        initialized: true,
        cmpWorkflowCompleted: true,
        isConsentRequired: false,
        areAllConsentsAccepted: false,
        consentInfo: {},
    });

    const cmp = {
        init: resolved(undefined),
        createCMPConfig: function(config) { return config; },
        showFirstLayer: resolved(undefined),
        showSecondLayer: resolved(undefined),
        isConsentRequired: no,
        areAllConsentsAccepted: no,
        acceptAllConsents: resolved(undefined),
        clearConsentStatus: resolved(undefined),
        getActiveSettingsId: function() { return 'N/A'; },
        calculateVendorCount: function() { return 0; },
        hasConsent: no,
        hasVendor: no,
        hasConsentByVendorName: no,
        // Theirs is a BehaviorSubject's subscribe: called at once, and handed
        // back a subscription.
        addObserver: function(callback) {
            if ( typeof callback === 'function' ) {
                try {
                    callback(cmpInfo());
                } catch(ex) {
                }
            }
            return { closed: false, unsubscribe: noopfn };
        },
        // Theirs calls back only for a vendor its consent state lists, and
        // this lists none.
        addVendorObserver: noopfn,
        getCMPInfo: cmpInfo,
        isEssentialMode: no,
        isPurgedMode: no,
        getEssentialVendorDescriptions: resolved([]),
        swapToEssentialMode: noopfn,
    };

    const handlers = {};
    let handlerId = 0;
    const dispatcher = {
        handlerList: handlers,
        addEventListener: function(handler) {
            handlerId += 1;
            const id = 'CRR' + handlerId;
            handlers[id] = handler;
            return id;
        },
        removeEventListener: function(id) {
            delete handlers[id];
        },
        dispatch: function(event) {
            for ( const id of Object.keys(handlers) ) {
                try {
                    handlers[id](event);
                } catch(ex) {
                }
            }
        },
    };

    // Their wall's own answers: never shown. A PUR subscriber is still told
    // so, from the page's own delegate.
    const purGrant = ( ) => {
        try {
            const delegates = api.config.purGatewayLayer.delegates;
            return delegates.getPurGrantStatus() === true;
        } catch(ex) {
        }
        return false;
    };
    const gateway = {
        init: resolved(undefined),
        clickHandler: noopfn,
        showPurGatewayLayerIfNecessary: no,
        resetUI: noopfn,
        prepare: resolved(undefined),
        hasPurGrant: function() { return Promise.resolve(purGrant()); },
        hasPurGrantSync: purGrant,
        dumpConfigInfo: noopfn,
        getPurStatus: function() {
            return { status: { showGatewayLayer: false, requiresReload: false } };
        },
        showPrivacySettings: noopfn,
    };

    let configId = '';
    try {
        const tag = doc.getElementById('PrivacyServiceLoader');
        if ( tag !== null ) { configId = tag.getAttribute('config') || ''; }
    } catch(ex) {
    }

    const api = {
        LoggerList: [],
        EventDispatcher: dispatcher,
        CMP: cmp,
        PrivacyGuard: { init: noopfn, browse: noopfn },
        GatewayLayer: gateway,
        botMode: false,
        essentialMode: false,
        purgedMode: false,
        config: {},
        configId,
        consentRR: { mode: 'reject', version: VERSION },
    };
    // The page's own object: its flags and its config - the delegates their
    // wall calls - go onto this one.
    const adopt = value => {
        if ( value === null || typeof value !== 'object' || value === api ) { return; }
        for ( const key of [ 'botMode', 'essentialMode', 'purgedMode' ] ) {
            api[key] = value[key] === true;
        }
        if ( value.config !== null && typeof value.config === 'object' ) {
            api.config = value.config;
        }
    };
    adopt(page);
    // As a scriptlet this runs before the page's head, which then sets
    // window.PD_PS = { botMode, config } - and a plain property would be
    // replaced by it, CMP and all. So the page's assignment is adopted.
    try {
        Object.defineProperty(w, 'PD_PS', {
            configurable: true,
            enumerable: true,
            get: ( ) => api,
            set: adopt,
        });
    } catch(ex) {
        w.PD_PS = api;
    }

    // Their loader drains PD_PS_InitLayer once the bundle is in, which is
    // after the page's own head has run - so this waits for the document, and
    // a callback pushed after that runs at once.
    const run = callback => {
        if ( typeof callback !== 'function' ) { return; }
        try {
            callback();
        } catch(ex) {
        }
    };
    const drain = ( ) => {
        let queued = [];
        try {
            if ( Array.isArray(w.PD_PS_InitLayer) ) { queued = w.PD_PS_InitLayer.slice(); }
        } catch(ex) {
        }
        const layer = [];
        layer.push = function() {
            for ( const callback of arguments ) { run(callback); }
            return 0;
        };
        try {
            w.PD_PS_InitLayer = layer;
        } catch(ex) {
        }
        for ( const callback of queued ) { run(callback); }
    };
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', drain, { once: true });
        } else {
            drain();
        }
    } catch(ex) {
    }

    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' consent=refused wall=none' +
            // Injected, it runs before their tag is in the page.
            ' config=' + (configId !== '' ? 'read' : 'later')
        );
    }
}
