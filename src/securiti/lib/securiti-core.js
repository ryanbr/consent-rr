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

    Stands in for Securiti's cookie-consent-sdk-loader.js, the bootstrapper: it
    asks app.securiti.ai where the visitor is, decides whether TCF applies, and
    then loads the SDK itself - 600kB of it - along with its CSS, its utils and
    the site's configuration. Replacing the loader means none of that is asked
    for.

    Read off the loader and the SDK rather than from documentation:
      the script tag        carries data-tenant-uuid and data-domain-uuid, and
                            is found by [data-domain-uuid] as their loader does
      the queued API        initCmp, setConsentBannerParams,
                            showConsentPreferencesPopup, overrideThemeMatching
                            and registerSrtiCookieSDKEvents are parked by the
                            loader before the SDK arrives
      window.SecuritiSDK    { registerEvent, onReady }, and the events are
                            onLoad, onReady, onConsentGiven and the rest
      SecuritiDataLayer     how pages register: an array of [event,
                            callback] the SDK creates if the page has not,
                            drains, then watches. vox.com, Tealium's own
                            Securiti integration and others push onto it;
                            registerEvent is a push onto it too
      the callback's object their API - isConsentGiven, getConsent,
                            getCategoryConsent, getCategories,
                            getDefaultConsentState, showPreferenceCenter
                            and the rest, with setLanguage, setLocation and
                            setUuid for beforeLoad. Callbacks reach for
                            these: Tealium's calls sdk.isConsentGiven()
      __privaci_cookie_consents   the record: { consents, st, gcm, ts }
      __privaci_cookie_consent_uuid   the visitor id beside it
      consentTypeIdMap      their Google consent-mode keys, the standard seven

    The categories are the part no page can supply. They live in the tenant's
    configuration, fetched from their CDN by id, so a refusal cannot name them -
    and does not have to: every reader in their SDK asks whether a category id
    is set in the record's consents map, so a record whose map is empty refuses
    all of them, whatever they turn out to be called.

*/

function consentRRSecuriti() {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'securiti-reject';

    if ( w.SecuritiSDK !== null && typeof w.SecuritiSDK === 'object' ) {
        if ( w.SecuritiSDK.consentRR !== undefined ) { return; }
    }

    const CONSENTS = '__privaci_cookie_consents';
    const UUID = '__privaci_cookie_consent_uuid';
    // The third of their PRIVACI_COOKIES_LIST: the no-action marker, which
    // tells their SDK nobody has answered yet - so it is cleared, not written.
    const NO_ACTION = '__privaci_cookie_no_action';
    // Their consentTypeIdMap, in their order.
    const GCM_KEYS = [
        'ad_storage', 'ad_user_data', 'ad_personalization',
        'analytics_storage', 'functionality_storage',
        'personalization_storage', 'security_storage',
    ];

    const script = doc.querySelector('[data-domain-uuid]');

    const attribute = name => {
        if ( script === null ) { return ''; }
        try {
            const value = script.getAttribute(name);
            return typeof value === 'string' ? value : '';
        } catch(ex) {
        }
        return '';
    };

    const readCookie = name => {
        const pairs = String(doc.cookie).split(';');
        for ( const pair of pairs ) {
            const pos = pair.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( pair.slice(0, pos).trim() !== name ) { continue; }
            return pair.slice(pos + 1).trim();
        }
        return undefined;
    };

    // Their own reader tries base64 before falling back to the raw value.
    const decode = value => {
        try {
            if ( /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value) ) {
                return atob(value);
            }
        } catch(ex) {
        }
        return value;
    };

    const readRecord = ( ) => {
        const raw = readCookie(CONSENTS);
        if ( typeof raw !== 'string' || raw === '' ) { return null; }
        try {
            return JSON.parse(decode(decodeURIComponent(raw)));
        } catch(ex) {
        }
        try {
            return JSON.parse(decode(raw));
        } catch(ex) {
        }
        return null;
    };

    const uuid = ( ) => {
        try {
            if ( typeof w.crypto.randomUUID === 'function' ) {
                return w.crypto.randomUUID();
            }
        } catch(ex) {
        }
        let out = '';
        for ( let i = 0; i < 36; i++ ) {
            if ( i === 8 || i === 13 || i === 18 || i === 23 ) {
                out += '-';
                continue;
            }
            if ( i === 14 ) { out += '4'; continue; }
            const digit = Math.floor(Math.random() * 16);
            out += (i === 19 ? (digit & 3) | 8 : digit).toString(16);
        }
        return out;
    };

    const previous = readRecord();
    let visitor = readCookie(UUID);
    if ( typeof visitor !== 'string' || visitor === '' ) { visitor = uuid(); }

    // Everything denied, and security_storage granted as every consent manager
    // in here grants it.
    const gcm = {};
    for ( const key of GCM_KEYS ) {
        gcm[key] = key === 'security_storage' ? 'granted' : 'denied';
    }

    // The record keeps it as theirs does: by the type's place in
    // consentTypeIdMap, counting from 1, and 1 or 0 - their Yt() writes
    // t[indexOf + 1], and their getConsent maps those back through the
    // same list. Keyed by name, as earlier versions wrote it, their reader
    // dropped every key.
    const storedGcm = {};
    GCM_KEYS.forEach((key, at) => {
        storedGcm[at + 1] = gcm[key] === 'granted' ? 1 : 0;
    });

    // Their own record shape. An empty consents map is the refusal: their
    // readers ask whether a category's id is set in it, and none is.
    const record = {
        consents: {},
        st: {},
        gcm: storedGcm,
        ts: Math.floor(Date.now() / 1000),
    };
    if ( previous !== null && typeof previous.ts === 'number' ) {
        record.ts = previous.ts;
    }

    let cookieDomain;

    const findCookieDomain = ( ) => {
        const host = String(w.location.hostname);
        // An address has no parent domain to try; a name that merely starts
        // with a digit, 9gag.com, does - and theirs tries it.
        if ( host === '' || host.charAt(0) === '[' ||
             /^[\d.]+$/.test(host) ) { return ''; }
        const labels = host.split('.');
        const probe = 'consentRRProbe';
        for ( let i = labels.length - 2; i >= 0; i-- ) {
            const candidate = labels.slice(i).join('.');
            try {
                doc.cookie = probe + '=1; path=/; domain=' + candidate;
                if ( readCookie(probe) !== '1' ) { continue; }
                doc.cookie = probe + '=; path=/; max-age=0; domain=' + candidate;
                return candidate;
            } catch(ex) {
            }
        }
        return '';
    };

    const writeCookie = (name, value) => {
        if ( cookieDomain === undefined ) {
            try {
                cookieDomain = findCookieDomain();
            } catch(ex) {
                cookieDomain = '';
            }
        }
        const secure = w.location.protocol === 'https:' ? '; secure' : '';
        const attributes = '; path=/; max-age=31536000; samesite=lax' + secure;
        try {
            if ( cookieDomain !== '' ) {
                doc.cookie = name + '=; path=/; max-age=0';
                doc.cookie = name + '=' + value + attributes +
                    '; domain=' + cookieDomain;
                if ( readCookie(name) === value ) { return true; }
            }
            doc.cookie = name + '=' + value + attributes;
            return readCookie(name) === value;
        } catch(ex) {
        }
        return false;
    };

    const stored = writeCookie(CONSENTS, JSON.stringify(record)) &&
        writeCookie(UUID, visitor);
    // Whatever said nobody had answered is no longer true: host-only, and on
    // the domain the record went to, where their SDK may have scoped it too.
    try {
        doc.cookie = NO_ACTION + '=; path=/; max-age=0';
        if ( cookieDomain !== '' ) {
            doc.cookie = NO_ACTION + '=; path=/; max-age=0; domain=' + cookieDomain;
        }
    } catch(ex) {
    }

    // Their GCM push, which is gtag's own shape: the arguments object goes
    // into the data layer. Kept, so it can be found again: see below.
    let consentPushed = null;
    const pushConsentMode = ( ) => {
        try {
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            (function() {
                consentPushed = arguments;
                layer.push(arguments);
            })('consent', 'update', gcm);
        } catch(ex) {
        }
    };
    pushConsentMode();

    // What their SDK hands to an onConsentGiven listener: a category map, and
    // the Google one. The names are the tenant's, so none can be listed.
    const consentDetail = ( ) => ({
        category: {},
        gcm,
    });

    const noopfn = function() {
    }.bind();

    // What their callbacks are handed: their API object, one here for every
    // event. The getters answer the refusal - the categories are the
    // tenant's, so none is named - and what would show, accept, reject or
    // re-ask does nothing, as there is nothing to show and the answer is in.
    const api = Object.freeze({
        isConsentGiven: ( ) => true,
        getConsent: ( ) => consentDetail(),
        // Theirs, for a category its record does not name.
        getCategoryConsent: ( ) => 'not_available',
        getCategories: ( ) => [],
        getDefaultConsentState: ( ) => ({ category: {} }),
        // Theirs answers null until its configuration has loaded.
        getBannerVersion: ( ) => null,
        getSdkVersion: ( ) => null,
        getCookiesByCategory: ( ) => ({}),
        showBanner: noopfn,
        closeBanner: noopfn,
        showPreferenceCenter: noopfn,
        closePreferenceCenter: noopfn,
        acceptAll: noopfn,
        rejectAll: noopfn,
        changeLanguage: noopfn,
        setSubjectId: noopfn,
        // And the ones beforeLoad's is given.
        setUuid: noopfn,
        setLanguage: noopfn,
        setLocation: noopfn,
        stopShowingBanner: noopfn,
        enableSPA: noopfn,
    });

    // The events a decided visit raises, in the order theirs raises them on
    // load, and what each callback is handed. onConsentGiven is theirs on a
    // decision, and the decision is this load's; their fireOnConsentGiven
    // then fires onGCMConsentGiven with the consent's gcm, which this
    // consent carries - "o.gcm && t.fireOnGCMConsentGiven(o.gcm)". The rest
    // wait for a click that never comes.
    const ORDER = [
        'beforeLoad', 'onConfigLoad', 'onLoad', 'onReady', 'onConsentGiven',
        'onGCMConsentGiven',
    ];
    const argsFor = name => {
        if ( name === 'onConfigLoad' || name === 'onConsentGiven' ) {
            return [ api, consentDetail() ];
        }
        if ( name === 'onGCMConsentGiven' ) {
            return [ api, consentDetail().gcm ];
        }
        return [ api ];
    };

    const callSafely = (entry, args) => {
        try {
            entry[1].apply(entry, args);
        } catch(ex) {
            if ( typeof console === 'object' ) {
                console.error('Error in ' + entry[0] + ' callback', ex);
            }
        }
    };

    // Theirs fires only once its own fetches return; this is where their
    // loader was, and the page below it has not run. So nothing is answered
    // until the document is parsed - every parser-blocking script run - and a
    // task more; after that, a registration is answered a task later rather
    // than inside the page's own push.
    let ready = false;
    let pending = [];
    let flushing = false;
    const flush = ( ) => {
        flushing = false;
        const batch = pending;
        pending = [];
        for ( const name of ORDER ) {
            for ( const entry of batch ) {
                if ( entry[0] === name ) { callSafely(entry, argsFor(name)); }
            }
        }
    };
    const taken = new WeakSet();
    const take = entry => {
        if ( Array.isArray(entry) === false || entry.length < 2 ) { return; }
        if ( typeof entry[1] !== 'function' ) { return; }
        if ( taken.has(entry) ) { return; }
        taken.add(entry);
        pending.push(entry);
        if ( ready === false || flushing ) { return; }
        flushing = true;
        try {
            w.setTimeout(flush, 0);
        } catch(ex) {
        }
    };

    // Their queue: created if the page has none, drained, then watched.
    let layer;
    const adopt = list => {
        layer = list;
        try {
            for ( const entry of list ) { take(entry); }
            // A PLAIN ASSIGNMENT, deliberately, and not to be "fixed" into a
            // defineProperty. Their loader and their sdk-stub.js leave push
            // alone, but cookie-consent-sdk-latest.js is where their data layer
            // is really taken over, and where Proxy is missing it does exactly
            // this:
            //   o = window.SecuritiDataLayer.push,
            //   window.SecuritiDataLayer.push = function(){
            //       for ( var e = window.SecuritiDataLayer.length,
            //             t = o.apply(this, arguments), n = 0;
            //             n < arguments.length; n++ ) { fr(e + n, arguments[n]); }
            //       return t }
            // - the original kept, applied, every argument taken in turn, the
            // original's return passed back. That is the shape below.
            const push = list.push;
            list.push = function() {
                const out = push.apply(this, arguments);
                for ( const entry of arguments ) { take(entry); }
                return out;
            };
        } catch(ex) {
        }
    };
    try {
        if ( Array.isArray(w.SecuritiDataLayer) === false ) {
            w.SecuritiDataLayer = [];
        }
        adopt(w.SecuritiDataLayer);
    } catch(ex) {
    }

    // Theirs sets both of these up only after its fetches return, so after
    // the page below its tag has run; this does it where their tag was. A
    // page that then assigns either outright - the classic GTM snippet is
    // "dataLayer = [{...}]", and "SecuritiDataLayer = [[...]]" is the same
    // idiom - replaced what was there: its registrations went unanswered
    // and the denied update was gone. So once the page has been parsed, a
    // replaced queue is taken over, and a lost update is pushed again.
    const reclaim = ( ) => {
        try {
            const now = w.SecuritiDataLayer;
            if ( Array.isArray(now) && now !== layer ) { adopt(now); }
        } catch(ex) {
        }
        // Only into an array, or where there is none: a page may have put an
        // object of its own there, which is not this resource's to replace.
        try {
            const now = w.dataLayer;
            if ( now === undefined || now === null ) {
                pushConsentMode();
            } else if ( Array.isArray(now) ) {
                if ( now.indexOf(consentPushed) === -1 ) { pushConsentMode(); }
            }
        } catch(ex) {
        }
    };

    const sdk = {
        // Theirs puts a registration on the queue.
        registerEvent: function(name, callback) {
            if ( typeof callback !== 'function' ) { return; }
            try {
                layer.push([ name, callback ]);
            } catch(ex) {
                take([ name, callback ]);
            }
        },
        // Theirs answers at once when ready, and queues until it is.
        onReady: function(callback) {
            if ( typeof callback !== 'function' ) {
                if ( typeof console === 'object' ) {
                    console.error('Callback should be a function');
                }
                return;
            }
            if ( ready ) {
                callSafely([ 'onReady', callback ], [ api ]);
                return;
            }
            take([ 'onReady', callback ]);
        },
        consentRR: {
            mode: 'reject',
            version: VERSION,
        },
    };

    const later = ( ) => {
        try {
            w.setTimeout(( ) => {
                reclaim();
                ready = true;
                flush();
            }, 0);
        } catch(ex) {
        }
    };
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', later, { once: true });
        } else {
            later();
        }
    } catch(ex) {
    }

    w.SecuritiSDK = sdk;
    w.__ScrtSdkApiOps = {
        events: {},
        processDataLayer: noopfn,
        ns: {
            showBanner: null,
            banner: null,
            allowSingleUpload: false,
            basicOptions: null,
        },
    };

    // The five their loader parks for the SDK to drain. There is no banner to
    // show, no theme to match and no parameters to set.
    w.initCmp = noopfn;
    w.setConsentBannerParams = noopfn;
    w.showConsentPreferencesPopup = noopfn;
    w.overrideThemeMatching = noopfn;
    w.registerSrtiCookieSDKEvents = function(name, callback) {
        sdk.registerEvent(name, callback);
    };

    // What their loader sets from the location call it makes. No call is made,
    // and no location is claimed: TCF applies where a tenant says so, and that
    // answer is not in the page.
    w.__isTcfEnabledForLocation = false;
    w.loadConfigFile = function(value) {
        return value;
    };

    w.getterUtils = {
        getConsentCookies: function() {
            return Promise.resolve(consentDetail());
        },
        getCookieConsentStatus: function() {
            return Promise.resolve({ consents: {} });
        },
        getUserLocationAndLanguage: function() {
            return null;
        },
    };

    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' consents=none' +
            ' tenant=' + (attribute('data-tenant-uuid') !== '' ? 'read' : 'unknown') +
            ' gcm=denied' +
            ' cookie=' + (stored ? 'written' : 'refused')
        );
    }
}
