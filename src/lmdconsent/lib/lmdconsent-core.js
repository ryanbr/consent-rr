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

    Stands in for the Le Monde group's CMP, built per title and served off the
    title's own cmp. host: lemonde.min.js (lemonde-en.min.js in English), telerama.min.js, courrier.min.js,
    mp.min.js (lavie.fr), nouvelobs.min.js, huffpost.min.js. Read off
    cmp.lemonde.fr/js/lemonde.min.js and the pages that carry them.

      purposes        five of their own, not the IAB's: ads, analytics,
                      personalization, mediaPlatforms and social. The embeds
                      are the last two - YouTube, Dailymotion and Spotify,
                      and X, Instagram and Facebook - by each title's
                      GDPR_CONFIG.
      lmd_consent     their record, a cookie of JSON whose .purposes the pages
                      read themselves: nouvelobs.com's inline getPurposes()
                      parses document.cookie for it, on load and on every
                      gdprConsentGiven, and sets cmp-allowed-<purpose> or
                      cmp-refused-<purpose> on <html>. Theirs is written by
                      their server, from a POST to cmp.<site>/api/consent;
                      this writes it here and sends nothing.
      gdprConsentGiven
                      a CustomEvent at document, with detail.purposes and the
                      purposes on the event itself, and window.gdprConsentGiven
                      true - telerama.fr listens for it. Sent once the document
                      has arrived, so a listener the page adds below the tag is
                      there for it.
      window.gdpr     their api: hasConsent, getPurposes, saveConsent,
                      getOptoutAnalytics, setOptoutAnalytics, configuration.
      __tcfapi        theirs too, CMP id 371. Answered with their own deny-all
                      string out of the same bundle - 371, nothing consented,
                      no legitimate interest - and whatever a page's
                      tcfv2-stub.min.js parked is answered from it.

    With the script blocked instead, none of that happens: no record, no event,
    and a page waiting on either to decide its embeds waits for good.

    As a scriptlet it waits for GDPR_CONFIG, which every title's page sets
    inline above the tag - var GDPR_CONFIG = { ... } - and does nothing on a
    page that never sets it. As the redirect it runs at once.

*/

// @include ../../shared/lib/present.js
// @include ../../shared/lib/scheme.js

function consentRRLmdConsent(unblock) {
    const w = window;
    consentRRWhenPresent(w, { globals: [ 'GDPR_CONFIG' ] }, ( ) => {
        consentRRLmdConsentRun(w, unblock);
    });
}

function consentRRLmdConsentRun(w, unblock) {
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = unblock ? 'lmdconsent-reject-unblock' : 'lmdconsent-reject';
    const COOKIE = 'lmd_consent';

    try {
        if ( w.gdpr && w.gdpr.consentRR !== undefined ) { return; }
    } catch(ex) {
    }

    const purposes = ( ) => ({
        ads: false,
        analytics: false,
        personalization: false,
        mediaPlatforms: unblock === true,
        social: unblock === true,
    });

    // Their cookie library's domain: the last two labels of the host.
    let prefix = '';
    try {
        const config = w.GDPR_CONFIG;
        if ( config && typeof config.cookiePrefix === 'string' ) { prefix = config.cookiePrefix; }
    } catch(ex) {
    }
    const domain = String(w.location.hostname).split('.').slice(-2).join('.');
    let written = false;
    try {
        // optoutAnalytics as their panel's toggle records it: their CMP, Le
        // Monde's bundles and lavie.fr then put Piano in optout rather than
        // the consent-exempt measurement a refusal leaves on.
        const record = { purposes: purposes(), optoutAnalytics: true,
            timestamp: Math.floor(Date.now() / 1000) };
        const value = encodeURIComponent(JSON.stringify(record));
        const secure = w.location.protocol === 'https:' ? '; Secure' : '';
        // A copy on the host alone - an earlier consent written without a
        // domain - is handed to the page beside this one, and the older
        // usually first: nouvelobs.com's reader takes the first. Cleared.
        doc.cookie = prefix + COOKIE + '=; Max-Age=0; Path=/';
        doc.cookie = prefix + COOKIE + '=' + value +
            '; Max-Age=' + (390 * 86400) + '; Path=/; Domain=' + domain +
            '; SameSite=Lax' + secure;
        // This value, not merely the name: a copy left over would pass that.
        written = ('; ' + doc.cookie + ';').indexOf('; ' + prefix + COOKIE + '=' + value + ';') !== -1;
    } catch(ex) {
    }

    // Their own deny-all string, from the same bundle: cmpId 371, nothing
    // consented, no legitimate interest.
    const TC_STRING = 'CPZe57IPZe57IFzABCFRBdCgAAAAAAAAAAAAAAAAAAAA';
    const listeners = new Map();
    let listenerId = 0;
    const tcData = id => ({
        tcString: TC_STRING,
        tcfPolicyVersion: 2,
        cmpId: 371,
        cmpVersion: 1,
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        listenerId: id,
        isServiceSpecific: true,
        useNonStandardTexts: false,
        // As their string encodes it.
        publisherCC: 'AA',
        purposeOneTreatment: false,
        purpose: { consents: {}, legitimateInterests: {} },
        vendor: { consents: {}, legitimateInterests: {} },
        specialFeatureOptins: {},
        publisher: { consents: {}, legitimateInterests: {}, customPurpose: { consents: {}, legitimateInterests: {} }, restrictions: {} },
    });
    const tcfapi = function(command, version, callback, parameter) {
        if ( typeof callback !== 'function' ) { return; }
        if ( command === 'ping' ) {
            callback({ gdprApplies: true, cmpLoaded: true, cmpStatus: 'loaded', displayStatus: 'hidden',
                apiVersion: '2.2', cmpVersion: 1, cmpId: 371, gvlVersion: 93, tcfPolicyVersion: 2 }, true);
            return;
        }
        if ( command === 'getTCData' ) {
            callback(tcData(undefined), true);
            return;
        }
        if ( command === 'addEventListener' ) {
            listenerId += 1;
            listeners.set(listenerId, callback);
            callback(tcData(listenerId), true);
            return;
        }
        if ( command === 'removeEventListener' ) {
            const existed = listeners.delete(parameter);
            callback(existed, existed);
            return;
        }
        callback(null, false);
    };
    // What a page's IAB stub parked: the standard stub answers a call with no
    // arguments with its queue. Taken again once the document has arrived,
    // because as a scriptlet this runs at GDPR_CONFIG, and nouvelobs.com's
    // inline stub sits below that and replaces __tcfapi with one queueing for
    // a CMP that is blocked.
    const takeTcf = ( ) => {
        if ( w.__tcfapi === tcfapi ) { return; }
        let queued = [];
        try {
            if ( typeof w.__tcfapi === 'function' ) {
                const parked = w.__tcfapi();
                if ( Array.isArray(parked) ) { queued = parked.slice(); }
            }
        } catch(ex) {
        }
        try {
            w.__tcfapi = tcfapi;
        } catch(ex) {
        }
        for ( const call of queued ) {
            if ( Array.isArray(call) === false ) { continue; }
            try {
                tcfapi(call[0], call[1], call[2], call[3]);
            } catch(ex) {
            }
        }
    };
    takeTcf();

    let config = {};
    try {
        if ( w.GDPR_CONFIG && typeof w.GDPR_CONFIG === 'object' ) { config = w.GDPR_CONFIG; }
    } catch(ex) {
    }
    // A fresh object: an element with id="gdpr" is in that name otherwise.
    w.gdpr = {
        configuration: config,
        hasConsent: function() { return true; },
        getPurposes: purposes,
        getOptoutAnalytics: function() { return true; },
        // A promise, as theirs: nouvelobs.com's opt-out checkbox chains .then
        // on it to enable itself again.
        setOptoutAnalytics: function() { return Promise.resolve(); },
        // Theirs posts to their api; nothing is sent, and the callback is
        // answered as theirs answers it once the post is back.
        saveConsent: function(expression, callback) {
            if ( typeof callback === 'function' ) {
                try {
                    callback();
                } catch(ex) {
                }
            }
        },
        consentRR: { mode: unblock ? 'reject-unblock' : 'reject', version: VERSION },
    };

    // Their loadContent, run as theirs runs it for a returning visitor, once
    // the document has arrived and before the event: the tags a page parked
    // with data-gdpr-purposes="<purpose>", for each purpose and their
    // always-on essential. A purpose given frees data-gdpr-src and runs
    // data-gdpr-inline; a purpose refused frees data-gdpr-no-consent-src, the
    // page's stand-in for a refusal. Their blocklist of Google Analytics and
    // gtag stays, for every title rather than huffingtonpost.fr's alone.
    //
    // Scripts only, and no url that runs as code: theirs sets a src on any
    // element carrying the marker, but every tag the six titles park is a
    // <script> - 24 of 24 on their homepages - and a sanitiser that keeps
    // data-* lets a visitor's post carry the marker on an <img> or an
    // <iframe>. consentRRFreeable is the rule every family here frees by.
    const BARRED = /googletagmanager\.com\/gtag\/js|google-analytics\.com\/analytics\.js/;
    const free = (node, attr) => {
        const url = node.getAttribute(attr);
        if ( BARRED.test(url) || consentRRFreeable(url, node) === false ) { return; }
        node.setAttribute('type', 'text/javascript');
        node.setAttribute('src', url);
        node.removeAttribute(attr);
    };
    const rerun = node => {
        if ( node.tagName === 'SCRIPT' ) {
            const copy = doc.createElement('script');
            copy.text = node.innerHTML;
            for ( const attr of Array.from(node.attributes) ) {
                copy.setAttribute(attr.name, attr.value);
            }
            node.parentNode.replaceChild(copy, node);
            return;
        }
        for ( const child of Array.from(node.children) ) { rerun(child); }
    };
    const loadContent = ( ) => {
        const given = purposes();
        given.essential = true;
        for ( const key of Object.keys(given) ) {
            const on = given[key] === true;
            for ( const node of doc.querySelectorAll('script[data-gdpr-purposes="' + key + '"]') ) {
                try {
                    if ( on && node.hasAttribute('data-gdpr-src') ) { free(node, 'data-gdpr-src'); }
                    if ( on === false && node.hasAttribute('data-gdpr-no-consent-src') ) {
                        free(node, 'data-gdpr-no-consent-src');
                    }
                    if ( on && node.hasAttribute('data-gdpr-inline') && BARRED.test(node.innerHTML) === false ) {
                        node.removeAttribute('data-gdpr-inline');
                        node.setAttribute('type', 'application/javascript');
                        rerun(node);
                    }
                } catch(ex) {
                }
            }
        }
    };

    const announce = ( ) => {
        takeTcf();
        try {
            loadContent();
        } catch(ex) {
        }
        try {
            w.gdprConsentGiven = true;
            const given = purposes();
            const event = new w.CustomEvent('gdprConsentGiven', {
                detail: { purposes: given, optoutAnalytics: true },
            });
            event.purposes = given;
            doc.dispatchEvent(event);
        } catch(ex) {
        }
    };
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', announce, { once: true });
        } else {
            announce();
        }
    } catch(ex) {
    }

    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info('[consent-rr] ' + NAME + ' ' + VERSION +
            ' ads=false analytics=false personalization=false' +
            ' mediaPlatforms=' + (unblock === true) + ' social=' + (unblock === true) +
            ' optoutAnalytics=true cookie=' + (written ? 'written' : 'failed'));
    }
}
