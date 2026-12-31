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

// @include ../../shared/lib/scheme.js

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

    // Their privacy guard, over each [privacy-guard="true"] embed - the glomex
    // player in an article, the social and video boxes their ad code adds and
    // then calls browse() for. Its <template> stays inert until the visitor
    // asks: theirs draws a toggle, this a button, and a click frees that box as
    // theirs does - the content cloned into a ppg_content_container, each
    // script made again so it runs - and is kept per guard id in their own
    // pdPrivacyGuardData, for their 100 days. Nothing goes in without a click.
    const GUARD_DATA = 'pdPrivacyGuardData';
    const GUARD_DAYS = 100;
    const now = ( ) => Math.floor(Date.now() / 1000);
    // Theirs keeps a box marked privacy-guard-international-data-transfers
    // for the session only; this keeps every one in localStorage, as a
    // visitor's click on any other box is kept.
    const guardStore = ( ) => {
        try {
            return w.localStorage;
        } catch(ex) {
        }
        return null;
    };
    const guardRead = store => {
        try {
            const data = JSON.parse(store.getItem(GUARD_DATA));
            if ( data !== null && typeof data === 'object' && Array.isArray(data) === false ) {
                return data;
            }
        } catch(ex) {
        }
        return {};
    };
    const granted = element => {
        const id = element.getAttribute('privacy-guard-guard-id') || '';
        const store = guardStore();
        if ( id === '' || store === null ) { return false; }
        const entry = guardRead(store)[id];
        if ( entry === null || typeof entry !== 'object' ) { return false; }
        if ( entry.consentState !== 'GRANTED' ) { return false; }
        return typeof entry.expires !== 'number' || entry.expires > now();
    };
    const grant = element => {
        const id = element.getAttribute('privacy-guard-guard-id') || '';
        const store = guardStore();
        if ( id === '' || store === null ) { return; }
        const data = guardRead(store);
        data[id] = {
            consentState: 'GRANTED',
            expires: now() + GUARD_DAYS * 86400,
            guardId: id,
        };
        try {
            store.setItem(GUARD_DATA, JSON.stringify(data));
        } catch(ex) {
        }
    };
    // A frame, embed, object, link or form freed keeps its url only where
    // shared/lib/scheme.js would free it: javascript: never, data: on no frame.
    // Only the urls: inline script and handlers run as written, as theirs.
    const FRAMED = 'iframe,frame,embed,object,a,area,form,button,input';
    const URLS = [ 'src', 'data', 'href', 'xlink:href', 'action', 'formaction' ];
    const release = element => {
        const template = element.querySelector('template');
        if ( template === null ) { return; }
        const box = doc.createElement('div');
        box.className = 'ppg_content_container';
        const content = template.content.cloneNode(true);
        const scripts = Array.from(content.querySelectorAll('script'));
        for ( const script of scripts ) { script.remove(); }
        for ( const node of Array.from(content.querySelectorAll(FRAMED)) ) {
            for ( const name of URLS ) {
                if ( node.hasAttribute(name) &&
                    consentRRFreeable(node.getAttribute(name), node) === false )
                {
                    node.removeAttribute(name);
                }
            }
        }
        box.appendChild(content);
        for ( const script of scripts ) {
            if ( script.hasAttribute('src') &&
                consentRRFreeable(script.getAttribute('src'), script) === false )
            {
                continue;
            }
            const fresh = doc.createElement('script');
            for ( const attr of Array.from(script.attributes) ) {
                fresh.setAttribute(attr.name, attr.value);
            }
            fresh.textContent = script.textContent;
            box.appendChild(fresh);
        }
        element.appendChild(box);
    };
    const DONE = 'data-consent-rr';
    const BUTTON_STYLE = 'display:block;margin:24px auto;padding:12px 20px;' +
        'font:600 15px/1.2 sans-serif;color:#fff;background:#1d4f91;' +
        'border:0;border-radius:6px;cursor:pointer';
    const browse = ( ) => {
        let elements = [];
        try {
            elements = Array.from(doc.querySelectorAll('[privacy-guard="true"]'));
        } catch(ex) {
        }
        for ( const element of elements ) {
            if ( element.hasAttribute(DONE) ) { continue; }
            // Marked once its button or its content is in - each is put in
            // last - so a box that threw is tried again on the next browse().
            try {
                if ( granted(element) ) {
                    release(element);
                    element.setAttribute(DONE, '');
                    continue;
                }
                const button = doc.createElement('button');
                button.type = 'button';
                button.className = 'ppg_consent_rr';
                button.textContent = 'Externen Inhalt laden';
                // Their page styles nothing it does not expect, and a bare
                // button reads there as a line of text: so it carries its own.
                button.setAttribute('style', BUTTON_STYLE);
                button.addEventListener('click', ( ) => {
                    button.remove();
                    grant(element);
                    release(element);
                }, { once: true });
                element.appendChild(button);
                element.setAttribute(DONE, '');
            } catch(ex) {
            }
        }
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
        PrivacyGuard: { init: browse, browse },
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
        browse();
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
