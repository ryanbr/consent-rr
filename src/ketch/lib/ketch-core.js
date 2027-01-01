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

    Stands in for Ketch's boot.js, which is the loader: it inlines the
    property's own configuration and a country-to-jurisdiction table, puts
    their command queue on the page, and then fetches the SDK - 1.9MB of it -
    which goes on to fetch the config, a geo lookup and the vendor list.
    Replacing the loader means none of that is requested.

    Read off boot.js and that SDK rather than from documentation:

      window.semaphore         their command queue, with
                               window.ketch = function() { semaphore.push(arguments) }
                               and ["init", config] unshifted ahead of it.
                               Their SDK shifts that entry off, drains the
                               rest, then replaces semaphore.push with its own
                               router and sets semaphore.ketch and
                               semaphore.loaded. All of that is reproduced,
                               because page code waits on it.
      the router               push() takes a string or an array-like whose
                               first element is the command. Trailing function
                               arguments are the resolve and reject callbacks,
                               which is how ketch("getConsent", fn) works. Its
                               commands are getConfig, getFullConfig,
                               getConsent, getConsentNoCache, getSubscriptions,
                               getProfilePreferences, setProfilePreferences,
                               getEnvironment, getGeoIP, getIdentities,
                               getJurisdiction, getJurisdictionForRegion,
                               getRegionInfo, getIsDisplayed, setIdentities,
                               setUserAttributes, showConsent, showPreferences,
                               reinit, handleKeyboardEvent,
                               returnKeyboardControl, registerPlugin, on, once,
                               off, addListener, removeListener,
                               removeAllListeners, emit and their deprecated
                               on<Event> spellings. Note showConsent and
                               showPreferences rather than the longer names
                               their SDK object uses.
      semaphore.ketch          their SDK instance rather than that router, so
                               the longer spellings belong there. One object
                               answers both here, carrying each set of names.
      the consent object       { purposes, vendors, googleVendors,
                               vendorConsents: { tcf, google } } - their own
                               retrieveConsent() answers exactly that shape
                               with everything empty when nothing is recorded
      _ketch_consent_v1_       the record third parties read, in localStorage
                               and in a cookie, base64 of JSON shaped
                               { <purpose code>: { status, canonicalPurposes } }
      their own writer         setPublicConsent() builds that map from the
                               property's purposes and returns without writing
                               anything when the map comes out empty

    The purpose codes are the part a replaced loader cannot know: they arrive
    in the config.json the SDK fetches. So the refusal is expressed where it
    does not need them - the API answers nothing consented, and Google consent
    mode is denied - and the record is rewritten only where the visitor already
    has one, with every status flipped to denied and their canonical purposes
    kept. On a first visit nothing is written, which is their own behaviour for
    an empty map rather than a shortcut taken here.

*/

// The IAB layers, for a property whose own TCF or GPP stub is on the page,
// and the relay watch they answer framed vendors with.
// @include ../../shared/lib/relay.js
// @include ketch-tcf.js
// @include ketch-gpp.js

function consentRRKetch(unblockAll) {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = unblockAll === true ? 'ketch-reject-unblock' : 'ketch-reject';

    if ( w.semaphore !== undefined && w.semaphore !== null ) {
        if ( w.semaphore.consentRR !== undefined ) { return; }
    }

    const KEY = '_ketch_consent_v1_';
    // Their writer's own: options.cookie_ttl_days, which none of realtruck,
    // chipotle or forbes sets, so their default of 400 days.
    const TTL = 34560000;
    // Their usprivacy plugin's two cookies, kept 30 days.
    const USP_TTL = 2592000;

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

    let cookieDomain;
    const findCookieDomain = ( ) => {
        const host = w.location.hostname;
        if ( /^[0-9.]+$/.test(host) || host.indexOf('.') === -1 ) { return ''; }
        const parts = host.split('.');
        const probe = 'consentrr' + Math.floor(Math.random() * 1e6);
        for ( let i = parts.length - 2; i >= 0; i-- ) {
            const candidate = parts.slice(i).join('.');
            try {
                doc.cookie = probe + '=1; path=/; domain=' + candidate;
                if ( readCookie(probe) === undefined ) { continue; }
                doc.cookie = probe + '=; path=/; max-age=0; domain=' + candidate;
                return candidate;
            } catch(ex) {
            }
        }
        return '';
    };

    const writeCookie = (name, value, ttl) => {
        if ( cookieDomain === undefined ) {
            try {
                cookieDomain = findCookieDomain();
            } catch(ex) {
                cookieDomain = '';
            }
        }
        const secure = w.location.protocol === 'https:' ? '; secure' : '';
        const attributes = '; path=/; max-age=' + ttl + '; samesite=lax' + secure;
        try {
            if ( cookieDomain !== '' ) {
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

    // Their record is base64 of JSON, in both places they keep it.
    const readRecord = ( ) => {
        const sources = [];
        try {
            const stored = w.localStorage.getItem(KEY);
            if ( typeof stored === 'string' && stored !== '' ) {
                sources.push(stored);
            }
        } catch(ex) {
        }
        const cookie = readCookie(KEY);
        if ( typeof cookie === 'string' && cookie !== '' ) {
            // Their writer encodes it; a stray % must not stop the rest.
            try {
                sources.push(decodeURIComponent(cookie));
            } catch(ex) {
            }
        }
        for ( const source of sources ) {
            try {
                const parsed = JSON.parse(atob(source));
                if ( parsed !== null && typeof parsed === 'object' ) {
                    return parsed;
                }
            } catch(ex) {
            }
        }
        return null;
    };

    // Every code the visitor already has, denied, with their canonical
    // purposes kept - those come from the config this never fetches, so a
    // record already carrying them is the only place to learn them.
    const previous = readRecord();
    const denied = {};
    const codes = [];
    const canonicalOf = new Map();
    if ( previous !== null ) {
        for ( const code of Object.keys(previous) ) {
            const entry = previous[code];
            const next = { status: 'denied' };
            if ( entry !== null && typeof entry === 'object' ) {
                if ( Array.isArray(entry.canonicalPurposes) ) {
                    next.canonicalPurposes = entry.canonicalPurposes.slice();
                    canonicalOf.set(code, next.canonicalPurposes);
                }
            }
            denied[code] = next;
            codes.push(code);
        }
    }

    // Their setPublicConsent returns without writing when the map is empty,
    // so this does too rather than inventing a record with no codes in it.
    const store = ( ) => {
        if ( codes.length === 0 ) { return 'nocodes'; }
        let encoded;
        try {
            encoded = btoa(JSON.stringify(denied));
        } catch(ex) {
            return 'refused';
        }
        let wrote = false;
        try {
            w.localStorage.setItem(KEY, encoded);
            wrote = w.localStorage.getItem(KEY) === encoded;
        } catch(ex) {
        }
        if ( writeCookie(KEY, encoded, TTL) ) { wrote = true; }
        return wrote ? 'revoked' : 'refused';
    };

    const stored = store();
    // Their usprivacy plugin writes 1Y<sale opt-out><LSPA> only where it
    // applies, and 1--- where it does not. One already saying a notice was
    // given is turned into the opt-out their own all-denied answer gives,
    // keeping the LSPA flag, which is the property's; nothing is minted.
    const optOut = ( ) => {
        // One read, and most visitors have neither.
        if ( String(doc.cookie).indexOf('privacy=1Y') === -1 ) { return 'none'; }
        let changed = 0;
        for ( const name of [ 'usprivacy', 'us_privacy' ] ) {
            const value = readCookie(name);
            if ( typeof value !== 'string' ) { continue; }
            if ( /^1Y[YN-][YN-]$/.test(value) === false ) { continue; }
            const next = '1YY' + value.charAt(3);
            if ( value === next || writeCookie(name, next, USP_TTL) ) {
                changed += 1;
            }
        }
        return changed !== 0 ? 'optout' : 'none';
    };
    const usp = optOut();
    // Their TCF and GPP stubs, each taken over where it has run already, or
    // when it does: nothing goes on the window otherwise - a page testing
    // "__tcfapi" in window must still find no CMP - so their stubs' tags are
    // watched for instead, one listener for both, since a script's load event
    // comes straight after it has run.
    const iab = [
        { layer: consentRRKetchTcf(),
            stub: /\/plugins\/v[0-9]+\/tcf\/stub\.js/ },
        { layer: consentRRKetchGpp(),
            stub: /\/plugins\/v[0-9]+\/gpp\/stub\.js/ },
    ];
    for ( const entry of iab ) {
        entry.state = entry.layer.takeOver() ? 'answered' : 'waiting';
    }
    if ( iab.some(entry => entry.state === 'waiting') ) {
        const onLoad = ev => {
            const el = ev.target;
            if ( el === null || el.tagName !== 'SCRIPT' ) { return; }
            for ( const entry of iab ) {
                if ( entry.stub.test(el.src) ) { entry.layer.takeOver(); }
            }
        };
        try {
            doc.addEventListener('load', onLoad, true);
            w.addEventListener('load', ( ) => {
                doc.removeEventListener('load', onLoad, true);
            });
        } catch(ex) {
        }
    }

    // The shape their own retrieveConsent() answers with nothing recorded,
    // plus the codes this knows about, all refused. This is what goes into
    // the record and the data layer in either mode: what is stored and what
    // is sent says no.
    const purposes = ( ) => {
        const out = {};
        for ( const code of codes ) { out[code] = false; }
        return out;
    };

    // The unblock mode answers the page differently, and only the page: a
    // purpose reads as consented unless it is tracking, including the ones
    // this cannot know the names of. A site gating content on one of them -
    // realtruck reads consent.purposes.optional - lets it through, while
    // whatever the page gates on advertising, analytics, sale or marketing
    // stays off, and the record and the consent-mode signal still refuse.
    //
    // Tracking is read first from the canonical purposes their own config
    // maps a code to, which a returning visitor's record carries: chipotle's
    // us_nonessential maps to analytics and behavioral_advertising among
    // others, forbes's functional to prod_enhancement and personalization.
    // Where the record has none - a first visit, or realtruck's optional,
    // which maps to nothing - the code's own words are read instead, and
    // their TCF purposes (tcf_purpose_1 and on, accuweather's) are all the
    // ad ecosystem's. So are OneTrust's group ids for performance and
    // targeting, C0002 and C0004, which a property migrated from OneTrust
    // carries as its codes - ticketmaster's do. Session recording is replay
    // tracking, and nova maps it to analytics. The usual names for an
    // analytics or profiling category - performance, measurement,
    // statistics, profiling, retargeting - read as what they are: as whole
    // words where another word begins the same (a profile is not profiling,
    // a performer not performance). Social media is not on the
    // list: its embeds are content, the video and posts this releases -
    // kenzo's social_media_cookies, OneTrust's C0005 - as tarteaucitron's
    // unblock grants them too. A purpose read wrongly as not tracking is
    // granted, which is what every purpose was before.
    const TRACKING = new RegExp('^(ads?$|advertis|analytic|market|mktg|target|' +
        'track|sales?$|sell|sharing|brok|nonessential|recording$|c000[24]$|' +
        'performance$|measur|statistic|profiling$|retarget)');
    // Any word of the name, as behavioral_advertising or targetedAds has it.
    const named = name => String(name).replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase().split(/[^a-z0-9]+/).some(word => TRACKING.test(word));
    const isTracking = code => {
        const canonical = canonicalOf.get(code);
        if ( canonical !== undefined && canonical.length !== 0 ) {
            return canonical.some(named);
        }
        return /^tcf_/i.test(code) || named(code);
    };
    //
    // The keys cannot be enumerated in advance, so this answers by key rather
    // than by list. The handful of names that are not purposes are left to
    // the object underneath, because a truthy "then" would make an awaited
    // answer hang and a truthy "toJSON" would break stringifying it.
    const NOT_PURPOSES = [
        'then', 'catch', 'finally', 'toJSON', 'toString', 'valueOf',
        'constructor', 'hasOwnProperty', 'isPrototypeOf',
        'propertyIsEnumerable', 'toLocaleString', 'length', 'inspect',
        // Not a purpose either, and answering a consent value to it would
        // hand back a boolean where a prototype belongs.
        '__proto__', 'prototype',
    ];

    // And a purpose code starts with a letter or a digit - every one in the
    // fifteen configs read does - while the keys frameworks probe an object
    // with do not: Vue's __v_isRef and __v_skip, React's $$typeof,
    // Immutable's @@__IMMUTABLE_ITERABLE__@@. Answered true, those make Vue
    // take the answer for a ref, or Immutable for one of its collections.
    const isPurposeKey = property => typeof property === 'string' &&
        /^[A-Za-z0-9]/.test(property) &&
        NOT_PURPOSES.indexOf(property) === -1;

    const permissive = ( ) => {
        const base = {};
        for ( const code of codes ) { base[code] = isTracking(code) === false; }
        if ( typeof Proxy !== 'function' ) { return base; }
        try {
            return new Proxy(base, {
                get(target, property) {
                    if ( isPurposeKey(property) === false ) {
                        return target[property];
                    }
                    // A code asked for is a code this now knows about, so a
                    // site that reads one and then iterates - or spreads, or
                    // stringifies - sees it there rather than an empty map.
                    if ( property in target === false ) {
                        target[property] = isTracking(property) === false;
                    }
                    return target[property];
                },
                // Mirrors get rather than answering true to everything: a
                // caller testing for Symbol.iterator and being told yes would
                // take an iterate path that then throws.
                has(target, property) {
                    if ( isPurposeKey(property) === false ) {
                        return property in target;
                    }
                    if ( property in target === false ) {
                        target[property] = isTracking(property) === false;
                    }
                    return true;
                },
            });
        } catch(ex) {
        }
        return base;
    };

    const reported = ( ) => (unblockAll === true ? permissive() : purposes());

    const consent = ( ) => ({
        purposes: reported(),
        vendors: [],
        googleVendors: [],
        vendorConsents: { tcf: {}, google: {} },
    });

    // Their Google consent mode: everything denied, redaction on, and the two
    // data-layer events their googletag plugin pushes beside it.
    const GCM = {
        ad_storage: 'denied',
        ad_personalization: 'denied',
        ad_user_data: 'denied',
        analytics_storage: 'denied',
        personalization_storage: 'denied',
        functionality_storage: 'denied',
        security_storage: 'granted',
    };

    const pushGcm = ( ) => {
        try {
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            // As their gtag plugin does: a page's own gtag is kept, and where
            // there is none one is defined - window.gtag pushing its arguments
            // onto the dataLayer - which page code after theirs may call. The
            // plugin then gives a consent default before any update.
            if ( typeof w.gtag !== 'function' ) {
                w.gtag = function() {
                    layer.push(arguments);
                };
            }
            w.gtag('consent', 'default', GCM);
            w.gtag('consent', 'update', GCM);
            w.gtag('set', 'ads_data_redaction', true);
            const permits = purposes();
            const ketchEvent = { event: 'ketchPermitChanged' };
            const switchbitEvent = { event: 'switchbitPermitChanged' };
            for ( const code of Object.keys(permits) ) {
                // Theirs skips the dotted codes.
                if ( code.indexOf('.') !== -1 ) { continue; }
                ketchEvent[code] = permits[code];
                switchbitEvent[code] = permits[code];
            }
            layer.push(ketchEvent);
            layer.push(switchbitEvent);
            return 'denied';
        } catch(ex) {
        }
        return 'refused';
    };

    const pushed = pushGcm();

    const listeners = new Map();
    // Their consent event fires once, after the queue has been drained. A
    // listener that was already queued hears it then; one registered
    // afterwards has missed it and is answered on the spot instead. Doing both
    // to the same listener would call it twice, which theirs never does.
    let announced = false;
    const emit = (name, value) => {
        const callbacks = listeners.get(name);
        if ( Array.isArray(callbacks) === false ) { return; }
        for ( const callback of callbacks.slice() ) {
            try {
                callback(value);
            } catch(ex) {
            }
        }
    };

    // A primitive can be handed out as often as asked. An object cannot: a
    // page that mutates what it was given would be mutating the answer every
    // later caller gets, and the mutation it would most likely make is
    // granting itself something. Theirs builds a fresh one per call, so this
    // does too.
    const resolved = value => ( ) => Promise.resolve(value);
    const fresh = make => ( ) => Promise.resolve(make());
    const empty = ( ) => ({});
    const config = ( ) => ({ purposes: [] });

    // Their router's commands, answering a refusal. The ones that would show
    // an experience or record a decision resolve without doing either.
    const commands = {
        getConsent: fresh(consent),
        getConsentNoCache: fresh(consent),
        getConfig: fresh(config),
        getFullConfig: fresh(config),
        getEnvironment: fresh(( ) => ({ code: 'production' })),
        getGeoIP: fresh(empty),
        getIdentities: fresh(empty),
        getJurisdiction: fresh(( ) => ({ code: '' })),
        getJurisdictionForRegion: fresh(( ) => ({ code: '' })),
        getRegionInfo: resolved(''),
        getSubscriptions: fresh(empty),
        getProfilePreferences: fresh(empty),
        setProfilePreferences: resolved(undefined),
        getIsDisplayed: resolved(false),
        setConsent: fresh(consent),
        // Their router's names.
        showConsent: resolved(undefined),
        showPreferences: resolved(undefined),
        // Routed too, and what a site calls to open their banner - realtruck
        // does. An earlier reading of their router missed it because its body
        // is not one of the one-line delegations the others are.
        showExperience: resolved(undefined),
        // A site's own buttons call these. Theirs reload the page after;
        // nothing is recorded here, so there is nothing to reload for.
        acceptAllConsent: resolved(undefined),
        rejectAllConsent: resolved(undefined),
        setIdentities: resolved(undefined),
        setUserAttributes: resolved(undefined),
        reinit: resolved(undefined),
        registerPlugin: resolved(undefined),
        handleKeyboardEvent: resolved(undefined),
        returnKeyboardControl: resolved(undefined),
        // And the spellings their SDK object carries, which is what
        // semaphore.ketch is in their world.
        showConsentExperience: resolved(undefined),
        showPreferenceExperience: resolved(undefined),
        on: (name, callback) => {
            if ( typeof callback === 'function' ) {
                if ( listeners.has(name) === false ) { listeners.set(name, []); }
                listeners.get(name).push(callback);
                // The consent event has already happened by the time this
                // runs, so a listener arriving later is answered at once.
                if ( name === 'consent' && announced ) {
                    try {
                        callback(consent());
                    } catch(ex) {
                    }
                }
            }
            return Promise.resolve();
        },
        // Their router routes these too.
        once: (name, callback) => {
            if ( typeof callback !== 'function' ) { return Promise.resolve(); }
            const wrapper = value => {
                commands.off(name, wrapper);
                callback(value);
            };
            wrapper.listener = callback;
            return commands.on(name, wrapper);
        },
        off: (name, callback) => {
            const callbacks = listeners.get(name);
            if ( Array.isArray(callbacks) ) {
                const at = callbacks.findIndex(each =>
                    each === callback || each.listener === callback);
                if ( at !== -1 ) { callbacks.splice(at, 1); }
            }
            return Promise.resolve();
        },
        addListener: (name, callback) => commands.on(name, callback),
        removeListener: (name, callback) => commands.off(name, callback),
        removeAllListeners: name => {
            if ( name === undefined ) {
                listeners.clear();
            } else {
                listeners.delete(name);
            }
            return Promise.resolve();
        },
        emit: (name, value) => {
            emit(name, value);
            return Promise.resolve();
        },
        // Their deprecated spellings, which their own router still answers.
        onConsent: callback => commands.on('consent', callback),
        onEnvironment: callback => commands.on('environment', callback),
        onJurisdiction: callback => commands.on('jurisdiction', callback),
        onIdentities: callback => commands.on('identities', callback),
        onRegionInfo: callback => commands.on('regionInfo', callback),
        onGeoIP: callback => commands.on('geoip', callback),
        onHideExperience: callback => commands.on('hideExperience', callback),
        onWillShowExperience: callback =>
            commands.on('willShowExperience', callback),
        // The rest of their router, each resolving without showing,
        // storing or registering anything. A page waiting on a callback
        // from one of these waited for ever before 1.4.5, when an unknown
        // name was dropped without a word.
        showConsentGate: resolved(undefined),
        showProgressiveExperience: resolved(undefined),
        trigger: resolved(undefined),
        setSubscriptions: resolved(undefined),
        setProfile: resolved(undefined),
        setEnvironment: resolved(undefined),
        setGeoIP: resolved(undefined),
        setJurisdiction: resolved(undefined),
        setRegionInfo: resolved(undefined),
        registerIdentityProvider: resolved(undefined),
        registerStorageProvider: resolved(undefined),
        registerExperienceServer: resolved(undefined),
    };

    // How many arguments each of their router's methods takes, read off
    // their class: their route() counts on it to tell an argument from the
    // resolve and reject callbacks after it, so a command that took fewer
    // here read a call differently - registerPlugin's plugin was taken for
    // a resolve callback and called, and setConsent given its two arguments
    // and both callbacks ran the reject one on success. Not listed is the
    // length of this one's own function, which agrees with theirs.
    const ARITY = {
        setProfilePreferences: 1, getJurisdictionForRegion: 1,
        setIdentities: 1, setUserAttributes: 1, showConsent: 1,
        showPreferences: 1, showExperience: 1, handleKeyboardEvent: 1,
        registerPlugin: 2, setConsent: 2, acceptAllConsent: 2,
        rejectAllConsent: 2, onGeoIP: 1, onHideExperience: 1,
        onWillShowExperience: 1, setEnvironment: 1, setGeoIP: 1,
        setJurisdiction: 1, setRegionInfo: 1, showConsentGate: 1,
        showProgressiveExperience: 1, registerIdentityProvider: 2,
        registerExperienceServer: 1, registerStorageProvider: 2,
        setSubscriptions: 2, setProfile: 2,
        // Theirs is emit(name, ...args), which counts one.
        emit: 1,
    };
    // Their trigger counts differently: up to its first function argument,
    // and no more than three.
    const arityOf = (name, command, args) => {
        if ( name === 'trigger' ) {
            const first = args.findIndex(arg => typeof arg === 'function');
            return Math.min(first === -1 ? args.length : first, 3);
        }
        return Object.prototype.hasOwnProperty.call(ARITY, name)
            ? ARITY[name]
            : command.length;
    };

    // Their push(): a string, or an array-like whose head is the command, with
    // trailing functions taken as resolve and reject.
    const route = entry => {
        if ( entry === undefined || entry === null ) { return; }
        let name;
        let args;
        if ( typeof entry === 'string' ) {
            name = entry;
            args = [];
        } else {
            args = Array.from(entry);
            name = args.shift();
        }
        const command = commands[name];
        if ( typeof command !== 'function' ) { return; }
        const arity = arityOf(name, command, args);
        let reject;
        let resolve;
        if ( args.length > arity ) {
            const last = args[args.length - 1];
            const second = args.length > 1 ? args[args.length - 2] : undefined;
            if ( typeof last === 'function' && typeof second === 'function' &&
                args.length === arity + 2 ) {
                reject = args.pop();
                resolve = args.pop();
            } else if ( typeof last === 'function' ) {
                resolve = args.pop();
            }
        }
        let outcome;
        try {
            outcome = command.apply(null, args);
        } catch(ex) {
            if ( typeof reject === 'function' ) {
                try {
                    reject(ex);
                } catch(inner) {
                }
            }
            return;
        }
        if ( outcome === null || typeof outcome.then !== 'function' ) { return; }
        outcome.then(value => {
            if ( typeof resolve === 'function' ) { resolve(value); }
        }).catch(error => {
            if ( typeof reject === 'function' ) { reject(error); }
        });
    };

    const queue = Array.isArray(w.semaphore) ? w.semaphore : [];
    // Their own init shifts its own entry off the front before draining.
    const pending = [];
    for ( const entry of queue ) {
        if ( Array.isArray(entry) && entry.length === 2 && entry[0] === 'init' ) {
            continue;
        }
        pending.push(entry);
    }

    let installed = false;
    try {
        queue.length = 0;
        // A PLAIN ASSIGNMENT, deliberately, and not to be "fixed" into a
        // defineProperty: this is what their own SDK does. boot.js only sets up
        //   window.semaphore = window.semaphore || [],
        //   window.ketch = function(){ window.semaphore.push(arguments) },
        //   window.semaphore.unshift(["init", e])
        // and leaves push alone, but the SDK it fetches,
        // cdn.ketchjs.com/ketchtag/stable/v2.12/ketch-sdk.js, finishes the job:
        //   window.semaphore.push = c.push.bind(c),
        //   window.semaphore.ketch = a,
        //   window.semaphore.loaded = !0;
        // an enumerable own push beside an enumerable ketch and loaded, which is
        // what the three lines here reproduce. Reading boot.js alone says the
        // opposite; it is the SDK that installs the queue a page ends up with.
        queue.push = route;
        queue.ketch = commands;
        queue.loaded = true;
        queue.consentRR = VERSION;
        w.semaphore = queue;
        w.ketch = function() {
            route(arguments);
        };
        installed = w.semaphore.loaded === true;
    } catch(ex) {
    }

    // Whatever the page had queued before this arrived is answered now.
    let answered = 0;
    for ( const entry of pending ) {
        route(entry);
        answered += 1;
    }

    emit('consent', consent());
    announced = true;

    try {
        w.console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' purposes=' + (codes.length !== 0 ? codes.length + ' denied' : 'none known') +
            (unblockAll === true ? ' surface=untracked stored=denied' : '') +
            ' record=' + stored +
            ' gcm=' + pushed +
            ' usprivacy=' + usp +
            ' tcf=' + iab[0].state +
            ' gpp=' + iab[1].state +
            ' queue=' + (installed ? 'ready' : 'refused') +
            ' drained=' + answered
        );
    } catch(ex) {
    }
}
