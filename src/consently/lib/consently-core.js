/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Consently, app.consently.net/consently.js - a fork of CookieConsent 3.0.1
    that configures itself from their server rather than from the page: the
    script tag carries data-bannerid, and their bundle fetches the banner's
    settings from api.consently.net/api/v1/consent-banners/public/<id>.

    Read off their consently.js, run in jsdom against two live tenants'
    settings (consently.net's and dorik.com's), with their buttons clicked:

    THEIR RECORD. Their Reject all writes, as the cookie "consently",

      {"categories":[],"revision":0,"data":null,"consentTimestamp":"...",
       "services":{"advertising":[],...},"vendorConsents":[],
       "purposeConsents":[],"purposeLegitimateInterests":[],
       "specialFeatureOptions":[],"consentId":"<id>","allServices":{...},
       "consentType":"rejectAll","acceptType":"necessary","atpConsents":[],
       "lastConsentTimestamp":"...","expirationTime":<ms>}

    encodeURIComponent'd, a year out, Path=/, SameSite=Lax, Secure on https,
    no Domain. With data-storage="local" on the tag the same JSON goes to
    localStorage under the same name instead. Their gate on it, measured:
    a record without consentId, or with an empty one, or without
    lastConsentTimestamp, brings the banner back; consentType is not needed.

    THE ID. Theirs comes back from their consent log - the answer to POST
    /consents - and nothing in the browser makes one. With that request
    blocked, as a blocker blocks it, their own Reject all writes the record
    with no consentId at all, and the banner is back on every visit. So one
    is made here. They only check it is a non-empty string (!!r && Ve(r));
    the shape is the one the same API gives every other id it hands out,
    the 24 hex digits of an ObjectId, seconds first. An existing one is
    kept, with its first consentTimestamp.

    THEIR EVENTS go to window and do not bubble: on a returning visit
    cc:consently-initialized, with no detail, then cc:onConsent with
    {framework, isCCPA, cookie}. Both are sent once the document is parsed,
    since theirs come after a fetch and pages listen from below the tag.

    GOOGLE CONSENT MODE is what their own script does when it cannot load
    the banner's settings - which is exactly where a replaced script is: the
    function they call then (ks) unshifts a consent default, everything
    denied but functionality_storage and security_storage - pushed instead
    where Google's tag manager is already running - unless the page has a
    __consentlyCallback of its own or a consent default already.

    THEIR __gpp is put up on every tenant, as theirs is, and refuses: one
    usca section with both opt-outs, their own stateless implementation
    copied call for call - see gppSection below.

    THEIR API. window.Consently is, for a site like these, the three
    functions their script blocker puts there - updateConsentFromCookie,
    unblockAll, getBlockingStats - and the same object goes on
    window.__consentlyLibraryLoaded, their own marker for a second copy.
    showConsentPreferences, showConsentUI and hideConsentUI are put up as
    they put them up, so a "Cookie settings" link is not a ReferenceError, and
    so are updateConsentString and updateGPPString, which their own chain puts
    up in the same breath.

    PARKED TAGS. Their blocker keeps the page's own inline
    <script type="text/plain" data-category="..."> parked until that
    category is accepted - their selector, exactly: measured, Reject all
    left analytics and advertising tags parked and Accept all ran them, an
    inverted "!analytics" and an unknown name among them. It frees an
    "essential" one, in any case, on load whatever the decision, so that one
    is freed here in every mode. Their blocker also frees, at load and after
    their Reject all, an EXTERNAL parked tag whose url is not on their own
    tracker list - measured, a parked Facebook pixel ran after Reject all.
    That is not copied: a refusal here keeps every parked tag parked.

    A copy of their script that loads after this - the scriptlet form, with
    their file not blocked - takes __consentlyLibraryLoaded for a copy of
    itself and does nothing at all: measured, no request, no banner, and
    window.Consently left as this put it. Their blocker's own runtime
    parking goes with their script, and so does what it parked: nothing is.
    The eleven host functions it patches are in docs/consently.md, taken
    from their own registry - not repeated here, because a second copy of
    someone else's list is a second thing to go stale, and this one had.

*/

// @include ../../shared/lib/cookiepath.js
// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js

function consentRRConsently(mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'consently-' + mode;
    const VERSION = '@@VERSION@@';
    const unblockAll = mode === 'reject-unblock';

    try {
        if ( w.Consently && w.Consently.consentRR !== undefined ) { return; }
    } catch ( ex ) {
    }

    const STORE = 'consently';
    const DAY = 864e5;
    const DAYS = 365;
    // Every category both tenants' settings carry, in their order - the
    // categories their dashboard gives a banner.
    const CATEGORIES = [
        'advertising', 'analytics', 'essential', 'performance', 'social',
        'unclassified',
    ];
    const ALWAYS = 'essential';

    // Their own lookup: any script whose src includes consently.js.
    const tags = ( ) => {
        try {
            return Array.from(doc.querySelectorAll('script')).filter(node =>
                String(node.src || '').indexOf('consently.js') !== -1);
        } catch ( ex ) {
        }
        return [];
    };

    const storage = ( ) => {
        try {
            return w.localStorage;
        } catch ( ex ) {
        }
        return null;
    };

    // Their tag says where the record goes, as their Qo() reads it: any of
    // their tags with data-storage="local". A scriptlet runs before the tag
    // is parsed, and only then does a record already in localStorage say it.
    const local = (( ) => {
        const found = tags();
        if ( found.length !== 0 ) {
            return found.some(node => node.dataset.storage === 'local');
        }
        const ls = storage();
        try {
            return ls !== null && ls.getItem(STORE) !== null;
        } catch ( ex ) {
        }
        return false;
    })();

    const parse = text => {
        try {
            const value = JSON.parse(text);
            if ( value !== null && typeof value === 'object' ) { return value; }
        } catch ( ex ) {
        }
        return null;
    };

    const readRecord = ( ) => {
        if ( local ) {
            const ls = storage();
            try {
                return ls === null ? null : parse(ls.getItem(STORE) || '');
            } catch ( ex ) {
            }
            return null;
        }
        const match = String(doc.cookie || '').match(
            /(?:^|;)\s*consently\s*=\s*([^;]+)/);
        if ( match === null ) { return null; }
        try {
            return parse(decodeURIComponent(match[1]));
        } catch ( ex ) {
        }
        return null;
    };

    const hex = bytes => {
        let out = '';
        for ( const byte of bytes ) {
            out += (byte < 16 ? '0' : '') + byte.toString(16);
        }
        return out;
    };

    const mintId = ( ) => {
        const seconds = Math.floor(Date.now() / 1000).toString(16);
        const bytes = new Uint8Array(8);
        try {
            w.crypto.getRandomValues(bytes);
        } catch ( ex ) {
            for ( let i = 0; i < bytes.length; i++ ) {
                bytes[i] = Math.floor(Math.random() * 256);
            }
        }
        return ('00000000' + seconds).slice(-8) + hex(bytes);
    };

    const emptyServices = ( ) => {
        const out = {};
        for ( const category of CATEGORIES ) { out[category] = []; }
        return out;
    };

    /**************************************************************************/

    const found = readRecord();
    const previous = found || {};
    const now = new Date();
    const keep = typeof previous.consentId === 'string' &&
        previous.consentId !== '';
    const record = {
        categories: [],
        revision: Number.isInteger(previous.revision) ? previous.revision : 0,
        data: null,
        consentTimestamp: keep && typeof previous.consentTimestamp === 'string'
            ? previous.consentTimestamp
            : now.toISOString(),
        services: emptyServices(),
        vendorConsents: [],
        purposeConsents: [],
        purposeLegitimateInterests: [],
        specialFeatureOptions: [],
        consentId: keep ? previous.consentId : mintId(),
        allServices: emptyServices(),
        consentType: 'rejectAll',
        acceptType: 'necessary',
        atpConsents: [],
        lastConsentTimestamp: now.toISOString(),
        expirationTime: now.getTime() + DAYS * DAY,
    };

    const stored = (( ) => {
        const json = JSON.stringify(record);
        if ( local ) {
            try {
                storage().setItem(STORE, json);
                return 'local';
            } catch ( ex ) {
            }
            return 'failed';
        }
        // Theirs is host-only unless the tenant shares it with subdomains,
        // and then it is on Domain=.<their root domain> - a setting in the
        // configuration this never fetches. A copy on a parent domain would
        // be read before this one by anything taking the first match, so it
        // goes: expiring on every parent of the host, a public suffix
        // included, where the browser simply refuses it.
        //
        // A copy on a DEEPER PATH is read before this one for the same
        // reason - the browser hands over the deeper path first - and the
        // write below is Path=/ like theirs, so it cannot replace one.
        // Measured on /blog/post with a record planted at Path=/blog: two
        // copies, their acceptAll first, categories and all. So the walk
        // goes over both, host-only as well as on each parent, because a
        // deeper copy can be either.
        if ( found !== null ) {
            const labels = String(w.location.hostname || '').split('.');
            for ( const path of consentRRCookiePaths(w.location.pathname) ) {
                const gone = STORE + '=; Path=' + path + '; Max-Age=0';
                // Host-only, which a browser keeps apart from the domain
                // copies below - no test here can show it, because jsdom
                // merges the two: planting one of each leaves one cookie.
                // Measured, so a surviving mutation on this line is the
                // harness and not dead code.
                try {
                    doc.cookie = gone;
                } catch ( ex ) {
                }
                for ( let i = 0; i < labels.length - 1; i++ ) {
                    try {
                        doc.cookie = gone + '; Domain=.' +
                            labels.slice(i).join('.');
                    } catch ( ex ) {
                    }
                }
            }
        }
        try {
            doc.cookie = STORE + '=' + encodeURIComponent(json) +
                '; expires=' + new Date(record.expirationTime).toUTCString() +
                '; Path=/; SameSite=Lax' +
                (w.location.protocol === 'https:' ? '; Secure' : '');
            return 'cookie';
        } catch ( ex ) {
        }
        return 'failed';
    })();

    // What the page is told. Under reject-unblock, every category - their
    // own Accept all record's fields - while the stored record refuses.
    const reported = JSON.parse(JSON.stringify(record));
    reported.data = {};
    if ( unblockAll ) {
        reported.categories = CATEGORIES.slice();
        reported.consentType = 'acceptAll';
        reported.acceptType = 'all';
    }

    /**************************************************************************/

    // Their ks(), the path they take when the banner's settings cannot load.
    const gcm = (( ) => {
        try {
            if ( typeof w.__consentlyCallback === 'function' ) {
                return 'callback';
            }
            w.dataLayer = w.dataLayer || [];
            const layer = w.dataLayer;
            const isDefault = entry =>
                entry !== null && entry !== undefined &&
                entry[0] === 'consent' && entry[1] === 'default';
            if ( Array.from(layer).some(isDefault) ) { return 'page'; }
            const args = (function() {
                return arguments;
            })('consent', 'default', {
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
                analytics_storage: 'denied',
                personalization_storage: 'denied',
                functionality_storage: 'granted',
                security_storage: 'granted',
            });
            if ( w.google_tag_manager ) {
                layer.push(args);
            } else {
                layer.unshift(args);
            }
            return 'denied';
        } catch ( ex ) {
        }
        return 'failed';
    })();

    /**************************************************************************/

    // The page's own parked tags, by CookieConsent's markers. An essential
    // one in every mode, every one under reject-unblock or once the page
    // calls Consently.unblockAll() itself.
    let freeEverything = unblockAll;
    let freed = 0;
    let parked = 0;
    let queued = 0;

    // Theirs lowercases the name, and files one it does not know - an
    // inverted "!analytics" included, which their blocker does not read as
    // inverted - under unclassified, which their Accept all frees with the
    // rest.
    const wanted = node => {
        if ( freeEverything ) { return true; }
        return String(node.getAttribute('data-category') || '')
            .toLowerCase() === ALWAYS;
    };

    // Their release, _c(): a new script carrying every attribute but type and
    // data-category, as text/javascript, with the tag's own src and code.
    // data-src and data-type are CookieConsent's, not theirs: they ride
    // along on the copy and are not acted on - so a data-src tag never
    // loads, under their Accept all or here.
    const release = node => {
        const copy = doc.createElement('script');
        for ( const attribute of Array.from(node.attributes) ) {
            if ( attribute.name === 'type' ) { continue; }
            if ( attribute.name === 'data-category' ) { continue; }
            copy.setAttribute(attribute.name, attribute.value);
        }
        // Off the element: the browser empties the attribute once parsed,
        // and a CSP that asks for one refuses the copy.
        if ( node.nonce ) { copy.setAttribute('nonce', node.nonce); }
        copy.type = 'text/javascript';
        copy.textContent = node.textContent;
        node.replaceWith(copy);
        return copy;
    };

    // One at a time, in document order, the next only once an external one
    // has loaded or failed - so a library comes before the inline tag that
    // uses it. Theirs gets that order by freeing an external tag at load,
    // ahead of any decision; this keeps it parked and gets the order here.
    // A tag can be queued twice while an earlier one loads, by a later
    // pass; the first release replaces it, and the second finds it gone.
    const queue = [];
    let waiting = false;

    const drain = ( ) => {
        while ( waiting === false && queue.length !== 0 ) {
            const node = queue.shift();
            // Gone - released already, or taken out by the page. Its copy
            // would never load, and the chain would wait for ever.
            if ( node.isConnected === false ) { continue; }
            let copy;
            try {
                copy = release(node);
                freed += 1;
            } catch ( ex ) {
                continue;
            }
            // Listened for, not assigned: the onload property is the same
            // slot as an onload="..." the page wrote on its tag. A nomodule
            // one is neither fetched nor answered where modules work, so
            // it is not waited for.
            if ( copy.hasAttribute('src') && copy.hasAttribute('nomodule') === false ) {
                waiting = true;
                // A script fires one of the two, never both.
                const next = ( ) => {
                    waiting = false;
                    drain();
                };
                copy.addEventListener('load', next);
                copy.addEventListener('error', next);
            }
        }
    };

    const pass = added => {
        let count = 0;
        let nodes = [];
        try {
            nodes = consentRRDeferredFind(doc, added,
                'script[type="text/plain"][data-category]');
        } catch ( ex ) {
            return 0;
        }
        for ( const node of nodes ) {
            if ( wanted(node) === false ) { continue; }
            // A url that runs as code is not freed onto a live tag, the rule
            // eleven other families here already apply. It stays parked,
            // which is what a node this will not free does anyway - so it
            // needs no un-parking and the next pass simply refuses it again.
            // Only src: data-src rides along on the copy and is never acted
            // on, here or under their own Accept all.
            if ( consentRRFreeable(node.getAttribute('src') || '', node) === false ) {
                continue;
            }
            queue.push(node);
            count += 1;
        }
        drain();
        return count;
    };

    /**************************************************************************/

    // Their __gpp, which their script puts up on every tenant - GDPR ones,
    // with TCF off, included - as it loads, over whatever __gpp the page had.
    // It is their own, and it keeps nothing between calls: the state is made
    // afresh inside every call, so every listener is number 1, a removal
    // answers false and a setSection is answered and forgotten. The callback
    // is the last argument or there is none, so a call in GPP's own shape -
    // command, callback, parameter - to getSection, getField or
    // removeEventListener is never answered. Measured, all of it.
    //
    // One section, usca, whose two opt-outs say 1 after their Reject all -
    // here in both modes, as the stored record refuses in both. The string
    // comes from their consent log, so it is empty, as theirs is with that
    // request blocked; a stale one of theirs in localStorage is not
    // answered over a refusal. Gpc is the browser's own signal: theirs is
    // whether the tenant honours it, a setting this never fetches.
    const gpc = (( ) => {
        try {
            return w.navigator.globalPrivacyControl === true;
        } catch ( ex ) {
        }
        return false;
    })();
    const gppSection = ( ) => ({
        SaleOptOutNotice: 1,
        SharingOptOutNotice: 1,
        SaleOptOut: 1,
        SharingOptOut: 1,
        Gpc: gpc,
    });
    const gppPing = ( ) => ({
        gppVersion: '1.1',
        cmpStatus: 'loaded',
        cmpDisplayStatus: 'enabled',
        signalStatus: 'ready',
        supportedAPIs: [ '8:usca' ],
        cmpId: 472,
        sectionList: [ 8 ],
        applicableSections: [ 8 ],
        gppString: '',
        parsedSections: { 8: gppSection() },
    });
    const gpp = function(command, ...args) {
        const callback = typeof args[args.length - 1] === 'function'
            ? args.pop()
            : function() {};
        const section = gppSection();
        switch ( command ) {
        case 'ping':
            callback(gppPing(), true);
            break;
        case 'addEventListener':
            callback({
                eventName: 'listenerRegistered', listenerId: 1, data: true,
                pingData: gppPing(),
            }, true);
            break;
        case 'removeEventListener':
            callback({
                eventName: 'listenerRemoved', listenerId: args[0], data: false,
                pingData: gppPing(),
            }, true);
            break;
        case 'getSection':
            if ( args[0] === 8 ) {
                callback(section, true);
            } else {
                callback(null, false);
            }
            break;
        case 'getField': {
            const query = args[0] || {};
            if ( query.section === 8 ) {
                const value = section[query.field];
                callback(value === undefined ? null : value, true);
            } else {
                callback(null, false);
            }
            break;
        }
        case 'setSection':
            if ( args[0] === 8 ) {
                callback(Object.assign(section, args[1] || {}), true);
            } else {
                callback(null, false);
            }
            break;
        case 'getGPPData':
            callback({
                gppString: '', applicableSections: [ 8 ],
                sections: { 8: section },
            }, true);
            break;
        default:
            if ( typeof console === 'object' &&
                typeof console.warn === 'function' ) {
                console.warn('Unknown __gpp command:', command);
            }
            callback(null, false);
        }
    };

    const api = {
        updateConsentFromCookie: function() {
        },
        unblockAll: function() {
            freeEverything = true;
            pass();
        },
        getBlockingStats: function() {
            return {
                scripts: {},
                iframes: {},
                images: {},
                total: { blocked: 0, unblocked: 0 },
            };
        },
    };
    Object.defineProperty(api, 'consentRR', { value: VERSION });

    try {
        w.Consently = api;
        w.__consentlyLibraryLoaded = api;
        w.__gpp = gpp;
        w.showConsentPreferences = function() {
        };
        w.showConsentUI = function() {
        };
        w.hideConsentUI = function() {
        };
        // The same comma-chained sequence of theirs puts up two more, beside
        // __gpp and the __tcfapiLocator frame, so they are there on every
        // tenant whatever its settings:
        //
        //   window.updateConsentString=function(b,y,h){...},
        //   window.updateGPPString=function(b){...},
        //   window.showConsentUI=..., window.hideConsentUI=...
        //
        // Theirs takes a TC or a GPP string from the page and stores it -
        // updateGPPString writes consently-gpp-string into localStorage, and
        // updateConsentString sets their tcString and then fires
        // useractioncomplete at every TCF listener. That is the consent this
        // refuses, so these take the call and keep the refusal: a page calling
        // one gets neither a TypeError nor a decision. Theirs returns nothing
        // either.
        w.updateConsentString = function() {
        };
        w.updateGPPString = function() {
        };
        // Not window.additionalConsent: theirs assigns that inside
        // updateConsentString, not as it loads, so it is undefined there too
        // until a page calls it. Nor window.__tcfapiDebug, which hands back
        // their own event listeners and TCData - an introspection hook whose
        // answer here would have to be invented.
    } catch ( ex ) {
    }

    /**************************************************************************/

    let said = false;
    const announce = ( ) => {
        if ( said ) { return; }
        said = true;
        try {
            w.dispatchEvent(new w.CustomEvent('cc:consently-initialized', {}));
            w.dispatchEvent(new w.CustomEvent('cc:onConsent', {
                detail: { framework: 'tcf', isCCPA: false, cookie: reported },
            }));
        } catch ( ex ) {
        }
        // A tag still waiting its turn behind an external one is on its way
        // out, not parked: said apart, so the line does not read as refused.
        try {
            const waiting = new Set(queue);
            for ( const node of doc.querySelectorAll(
                'script[type="text/plain"][data-category]') ) {
                if ( waiting.has(node) ) {
                    queued += 1;
                } else {
                    parked += 1;
                }
            }
        } catch ( ex ) {
        }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' store=' + stored +
            ' id=' + (keep ? 'kept' : 'new') +
            ' categories=' + (reported.categories.length !== 0
                ? reported.categories.join(',')
                : 'none') +
            ' gcm=' + gcm +
            ' gpp=refused' +
            ' freed=' + freed +
            ' queued=' + queued +
            ' parked=' + parked +
            ' banner=none'
        );
    };

    consentRRDeferred(w, doc, pass, '');
    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', announce, { once: true });
    } else {
        setTimeout(announce, 0);
    }
}
