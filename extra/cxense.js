/// cxense.js
// Resource replacement for the Cxense / Piano Browser SDK, which ships as
// TWO start scripts: cdn.cxense.com/cx.js (119945 bytes, the one that
// carries the version string "Piano Browser SDK-cx@3.6.1") and
// cdn.cxense.com/cx.cce.js (26364 bytes, "2.0.67", not minified). Both are
// init scripts, loaded in the head; the widget request they go on to make
// is secondary. scdn.cxense.com answers both paths with the same bytes.
// Not a cookie-consent resource: it lives outside src/ and is not built
// into dist/ by tools/build.mjs. Hand-maintained, ship as-is.
// THE NOTES ARE IN extra/cxense.md - which builds were read, every member
// and where it came from, and what a page keeps and loses.
// --
// THE RULES. Both files, on any cxense.com host, because two of them serve
// the same bytes:
//   ||cxense.com/cx.js$script,redirect=cxense.js
//   ||cxense.com/cx.cce.js$script,redirect=cxense.js
// Point BOTH there, not one. Each file loads the other: cx.cce.js ends on
// cX.CCE.library._loadCxJs(), which appends cdn.cxense.com/cx.js, and a
// page that only names cx.js in its head gets cce pulled in by its tag
// manager instead. Replacing one and letting the other through is the one
// arrangement that does not work.
// A white-labelled tenant serves the same two filenames from its own host -
// _whiteLabeledUrl() builds https://cx-cdn.<their domain>/cx.js from
// cX.options.whiteLabel - so one of these is needed per such host:
//   ||cx-cdn.example.com/cx.js$script,redirect=cxense.js
// --
// On Chromium a redirect naming a USER resource neither injects nor blocks,
// so pair it with a plain block there:
//   ||cxense.com/cx.js
//   ||cxense.com/cx.cce.js
// A bare block costs a page the calls that return something and the queue
// that is never drained - see the .md - which is what this file is for. No
// $important: a plain block composes with another list's exception.
// --
// WHAT THIS VENDOR IS. A DMP, not a tag manager. cx.js alone carries 124
// page-facing members, a cookie-sync hub whose partner table has 36
// entries and 33 hardcoded third-party endpoints - pubmatic, liveramp,
// appnexus, the trade desk, adform, bluekai, demdex, doubleclick - plus
// a user-segment lookup, a pageview gif, an ad server, an activity poller
// that reports time-on-screen, and a client-storage iframe on
// clientstorage.cxense.com.
// cx.cce.js is the recommendation and A/B widget layer on top of it. The
// request pattern a filter list sees first is usually the widget one,
// api.cxense.com/public/widget/data?json=...&callback=cXJsonpCB2, and that
// is the LAST thing to fire, not the first.
// --
// THE DECISIONS, every one load-bearing. Reversing one needs the .md and
// field evidence, not a tidy-up.
//   Nothing is requested. jsonpRequest, loadScript, sync, cint, decrypt,
//   the client-storage iframe and every pixel are no-ops. loadScript is the
//   one that matters most: it is how their own code reaches cx.js,
//   rscdn.cxense.com/cxense-toolkit.js and sandbox.tinypass.com.
//   Nothing is stored. No cookie is written, hasLocalStorage() and
//   hasSessionStorage() answer false, and their records are cleared on the
//   way in - cX_* and _cX_* in both web storages and in document.cookie,
//   plus gckp and _cookie_test by name.
//   cX.library.jsonpRequest exists, and cX.CCE.library is set. Those two
//   are their own stand-down tests, read off cx.cce.js: _loadCxJs() returns
//   early on the first and the whole CCE definition block is skipped on the
//   second. So a real cx.cce.js arriving after this file fetches nothing
//   and overwrites nothing.
//   The callQueue drains asynchronously, as theirs does. A page that
//   pushes ['invoke', function(){ use(later) }] and declares later on the
//   next line works only that way.
//   getUserSegmentIds answers with the caller's defaultValue, which is
//   their own no-consent path, and getSegments with an empty array.
//   sendPageViewEvent and insertWidget run the page's callback. A page's
//   own script has to carry on past the call, and theirs answers on the
//   gif's onload and on the jsonp, so a no-op leaves it waiting for ever.
//   insertWidget answers with { response: { items: [] } } and not with
//   undefined, because the real cx.cce.js may be the thing reading it and
//   it goes straight to data.response.items.
//   Nothing is rendered into the page. CCE displayResult() appends
//   data.response.head to the head as a <script> - remote code from their
//   endpoint - and _executeCallback() will eval a string callback the same
//   way. Both are no-ops here.
//   No IAB API is installed. setupTcfApi, requireTcf20 and setupIabCmp do
//   nothing: __tcfapi belongs to the site's real CMP, which has its own
//   resource under src/.
//   hasConsent() answers false. Nothing here records consent, so claiming
//   any is a lie a page can act on.
//   The console line stays.
// --
// THE FIVE OTHER GLOBALS IT DOES NOT CREATE. initCampaignReporting() -
// their nc(), reached only when the page sets cX.options.campaignReporting
// - hooks four other vendors' globals to measure ad impressions:
//   window.googletag = window.googletag || { cmd: [] }, then a cmd that
//     subscribes to slotRenderEnded, impressionViewable and
//     slotVisibilityChanged, plus a message listener for gptEvent=click
//   window.OBREvents = window.OBREvents || [], two Outbrain callbacks
//   window._taboola = window._taboola || [], a listenTo: "render" handler
//   window.ntv = window.ntv || {}, a cmd subscribing to Nativo's
//     adRenderingComplete
// Those four belong to Outbrain, Taboola, Google Publisher Tag and Nativo,
// and the page loads them itself. Creating them would mean standing in for
// four more vendors, and the only reason theirs touches them is the
// reporting this file is removing. initCampaignReporting is a no-op here.
// The fifth is not a hook but a hand-off: Da() installs
//   window.__pctx_connection__ = function (factory) {
//       if (factory) { var c = factory("get-data");
//           cached = Object.assign({}, c.getCachedData()); c.terminate() }
//       return "uvm42pas28m" }
// so another Piano script hands over its cached data and gets a token
// back. Not installed, for the obvious reason.
// cX.options is the PAGE's, read by both of their files and created by
// neither, so it is left alone - their own code guards it.
// --
// WHAT IT MUST NOT ADOPT. A page element with id="cX" makes window.cX that
// node, and their own snippet - window.cX = window.cX || {} - would hang
// the SDK off it. This hangs nothing off a node: it salvages a queue
// expando and installs a fresh object. See the .md.
// --
// A blank line ends the resource, so none may appear below.
(function() {
    'use strict';
    const w = window;
    const doc = w.document;
    const NAME = 'cxense';
    const VERSION = '1.0.0';
    // Their two version strings, published as theirs are: a page that
    // branches on cX.version or cX.CCE.version sees what it expects.
    const SDK_VERSION = '3.6.1';
    const CCE_VERSION = '2.0.67';
    const noopfn = ( ) => { };
    const truefn = ( ) => true;
    const falsefn = ( ) => false;
    let from = 'fresh';
    let taken = { cleared: 0, storage: 0 };
    // One guarded read, because a detached or cross-origin window throws on
    // any of them. Six call sites wanted their own copy of this.
    const locOf = key => {
        try { return String(w.location[key] || ''); } catch ( ex ) { }
        return '';
    };
    // A bag is an options or params object. Not the same question as
    // usable() below, which also refuses a DOM node, and not the same as
    // the published library.isObject, which also refuses an array -
    // setCustomParameters([ ... ]) relies on an array being a bag.
    const isBag = value => value !== null && typeof value === 'object';
    const bag = value => isBag(value) ? value : {};
    const report = took => {
        const where = locOf('href');
        try {
            if ( typeof console !== 'object' ) { return; }
            if ( typeof console.info !== 'function' ) { return; }
            console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' sdk=' + SDK_VERSION + ' cce=' + CCE_VERSION +
                ' from=' + from +
                ' took=' + took +
                ' cleared=' + taken.cleared +
                ' storage=' + taken.storage +
                (where !== '' ? ' on ' + where : '')
            );
        } catch ( ex ) {
        }
    };
    // A node is not an object to build on - see the header.
    const usable = value => {
        if ( value === null || typeof value !== 'object' ) { return false; }
        try { if ( typeof value.nodeType === 'number' ) { return false; } }
        catch ( ex ) { return false; }
        return true;
    };
    let held;
    try { held = w.cX; } catch ( ex ) { }
    const cx = usable(held) ? held : {};
    if ( cx === held ) {
        from = 'adopted';
    } else if ( held !== null && held !== undefined ) {
        // An element, or a string. The page's snippet may still have put
        // its queues on it, and those queues are the point - all four of
        // them, because cX.CCE is reached through the same refused value.
        from = 'shadowed';
        try {
            for ( const name of [ 'callQueue', '_consentCallQueue',
                '_prebidCallQueue' ] )
            {
                if ( Array.isArray(held[name]) ) { cx[name] = held[name]; }
            }
            if ( isBag(held.CCE) && Array.isArray(held.CCE.callQueue) ) {
                cx.CCE = { callQueue: held.CCE.callQueue };
            }
        } catch ( ex ) {
        }
    }
    // Their own stand-down test is cX.library.jsonpRequest, from
    // cx.cce.js. consentRR tells this file apart from their SDK, because
    // both of their start scripts can point here and the second copy must
    // leave the first one standing.
    const standing = cx.library;
    if ( usable(standing) ) {
        report(standing.consentRR === VERSION ? 'again' : 'theirs');
        return;
    }
    const started = Date.now();
/******************************************************************************/
    // getRandomString, from hr(): now in base 36, padded with random base
    // 36 to sixteen characters. Their usi and prnd parameters are these.
    const rand = ( ) => {
        let out = Date.now().toString(36);
        while ( out.length < 16 ) {
            out += Math.floor(2147483647 * Math.random()).toString(36);
        }
        return out.slice(0, 16);
    };
    // Every record of theirs goes by prefix. cX_P, cX_G, cX_S, cX_SA,
    // cX_GAttempt, cX_cons, cX_segmentInfo, cX_lst, cX_atfr, cX_expires,
    // cX_cintSet, cX_clearId, cX_lastP1Time and cX_partner are all cX_, and
    // in web storage each of those carries their leading underscore.
    const mine = name => name.indexOf('cX_') === 0 ||
        name.indexOf('_cX_') === 0;
    // The two of theirs that do not: their consent list names both.
    const BY_NAME = [ '_cookie_test', 'gckp' ];
    const suffixes = ( ) => {
        const out = [ '' ];
        const host = locOf('hostname');
        if ( host === '' ) { return out; }
        const parts = host.split('.');
        while ( parts.length >= 2 ) {
            out.push(parts.join('.'));
            parts.shift();
        }
        return out;
    };
    const forget = ( ) => {
        const done = { cleared: 0, storage: 0 };
        for ( const store of [ 'localStorage', 'sessionStorage' ] ) {
            let store_;
            try { store_ = w[store]; } catch ( ex ) { continue; }
            if ( store_ === null || store_ === undefined ) { continue; }
            let was = 0;
            try { was = store_.length; } catch ( ex ) { }
            if ( was === 0 ) { continue; }
            const names = [];
            try {
                // was is that length, read once, and nothing is removed
                // until this walk is done - removing inside it reindexes.
                for ( let i = 0; i < was; i++ ) {
                    const name = store_.key(i);
                    if ( typeof name === 'string' && mine(name) ) {
                        names.push(name);
                    }
                }
            } catch ( ex ) { }
            for ( const name of names ) {
                try { store_.removeItem(name); } catch ( ex ) { }
            }
            try { done.storage += Math.max(0, was - store_.length); }
            catch ( ex ) { }
        }
        let cookie = '';
        try { cookie = String(doc.cookie || ''); } catch ( ex ) { return done; }
        if ( cookie === '' ) { return done; }
        const theirs = [];
        for ( const part of cookie.split(';') ) {
            const at = part.indexOf('=');
            const name = (at === -1 ? part : part.slice(0, at)).trim();
            if ( mine(name) || BY_NAME.indexOf(name) !== -1 ) {
                theirs.push(name);
            }
        }
        if ( theirs.length === 0 ) { return done; }
        const where = suffixes();
        for ( const name of theirs ) {
            done.cleared += 1;
            for ( const domain of where ) {
                const parts = [ name + '=', 'path=/',
                    'expires=Thu, 01 Jan 1970 00:00:01 GMT' ];
                if ( domain !== '' ) { parts.push('domain=' + domain); }
                try { doc.cookie = parts.join('; '); } catch ( ex ) { }
            }
        }
        return done;
    };
    taken = forget();
/******************************************************************************/
    // Their three helper namespaces, published on the library AND on cX, as
    // the real bootstrap does. cx.cce.js reaches for all three.
    const forEachArray = (array, fn, scope) => {
        for ( let i = 0; i < array.length; i++ ) {
            fn.call(scope, array[i], i, array);
        }
    };
    const forEachObject = (object, fn, scope) => {
        for ( const key in object ) {
            if ( Object.prototype.hasOwnProperty.call(object, key) === false ) {
                continue;
            }
            fn.call(scope, object[key], key, object);
        }
    };
    // Their some() accumulates and does NOT stop early - or.some and
    // cr.some are both `r = r || t.call(...)` inside their forEach - so a
    // page's predicate runs for every element even after a true. Faithful,
    // and written once here rather than twice.
    const someOf = each => (target, fn, scope) => {
        let out = false;
        each(target, (value, key) => {
            out = out || fn.call(scope, value, key, target);
        });
        return out;
    };
    const cxArray = {
        some: someOf(forEachArray),
        forEach: forEachArray,
        remove: (array, value) => {
            const at = array.indexOf(value);
            if ( at > -1 ) { array.splice(at, 1); }
            return array;
        },
    };
    const cxObject = {
        forEach: forEachObject,
        some: someOf(forEachObject),
        // Their keys() is for-in plus hasOwnProperty, which is what
        // Object.keys answers; the guard keeps their no-throw on null.
        keys: object => object ? Object.keys(object) : [],
    };
    const cxJSON = { stringify: JSON.stringify, parse: JSON.parse };
    const combine = function() {
        const out = {};
        for ( let i = 0; i < arguments.length; i++ ) {
            const from_ = arguments[i];
            if ( isBag(from_) === false ) { continue; }
            forEachObject(from_, (value, key) => {
                if ( key === '__proto__' || key === 'prototype' ) { return; }
                if ( key === 'constructor' ) { return; }
                out[key] = value;
            });
        }
        return out;
    };
    const keywords = function() {
        const out = [];
        const take = value => {
            if ( typeof value !== 'string' ) { return; }
            if ( out.indexOf(value) !== -1 ) { return; }
            out.push(value);
        };
        for ( let i = 0; i < arguments.length; i++ ) {
            const value = arguments[i];
            if ( Array.isArray(value) ) { forEachArray(value, take); }
            else { take(value); }
        }
        return out;
    };
    const decodePairs = text => {
        const out = {};
        if ( typeof text !== 'string' ) { return out; }
        const parts = text.replace(/\?/, '').replace(/#/, '').split('&');
        forEachArray(parts, part => {
            const pair = part.split('=');
            if ( pair.length !== 2 ) { return; }
            let name = pair[0];
            let value = pair[1];
            try {
                name = decodeURIComponent(name);
                value = decodeURIComponent(value);
            } catch ( ex ) { return; }
            if ( out[name] === undefined ) { out[name] = value; return; }
            if ( Array.isArray(out[name]) === false ) { out[name] = [ out[name] ]; }
            out[name].push(value);
        });
        return out;
    };
    const encodePairs = object => {
        let out = '';
        const add = (name, value) => {
            out += (out === '' ? '' : '&') +
                encodeURIComponent(name) + '=' +
                encodeURIComponent('' + value);
        };
        forEachObject(object, (value, name) => {
            const kind = typeof value;
            if ( kind === 'string' || kind === 'number' || kind === 'boolean' ) {
                add(name, value);
                return;
            }
            if ( Array.isArray(value) ) {
                forEachArray(value, each => { add(name, each); });
            }
        });
        return out;
    };
    const hashOf = text => {
        const from_ = text || locOf('href');
        const at = from_.indexOf('#');
        return at > -1 ? from_.slice(at + 1) : '';
    };
/******************************************************************************/
    // Their endpoint table, from ei: makeUrlEndpoint() is a string builder a
    // page can call, and it builds a url it will not be fetching.
    const HOSTS = {
        cdn: 'cdn.cxense.com',
        event: 'comcluster.cxense.com',
        id: 'id.cxense.com',
        api: 'api.cxense.com',
        csyn: 'csyn.cxense.com',
        csynR: 'csyn-r.cxense.com',
        stats: 'stats-collector.cxense.com',
    };
    // Their consent classes, which a page reads to build its own ui, and
    // the map from a call name to the class that gates it.
    const CLASSES = [ 'pv', 'segment', 'ad', 'recs' ];
    // Their _isEmptyType list, hoisted like the rest rather than rebuilt
    // on every call.
    const EMPTY_TYPES = [ 'noImpact', 'noVisual', 'free', 'abTest', 'piano' ];
    const CLASSES_V2 = [ 'geo', 'device' ];
    const GATED = {
        sendPageViewEvent: 'pv',
        sendActivityEvent: 'pv',
        addExternalId: 'pv',
        sendEvent: 'pv',
        getUserSegmentIds: 'segment',
        cint: 'segment',
        sync: 'ad',
        insertAdSpace: 'ad',
        insertMultipleAdSpaces: 'ad',
    };
    // One per page, made here and never written down. getSessionId() with
    // no argument CREATES a session id in their build, so answering
    // undefined would break a page using it as a key; answering a stored
    // one would be storage. This dies with the page.
    const session = rand();
    const pageView = rand();
    let reported = false;
    // Theirs keeps these in sessionStorage as _cX_SA and has no property
    // for them, so this is a closure rather than an invented m_ member.
    let annotations = {};
    // What a blocked widget request leaves a reader of the response with.
    // The shape, not undefined: a real cx.cce.js may be the reader, and it
    // goes straight to data.response.items.
    const empty = ( ) => ({
        response: { items: [], template: '', style: '', head: '' },
    });
    const later = fn => {
        try { return w.setTimeout(fn, 1); } catch ( ex ) { }
    };
    // Their _i(): the consent queue empties into the main one, through
    // push, so the drain is scheduled by it. Both queues exist by the time
    // any page call can reach this.
    const release = ( ) => {
        if ( Array.isArray(cx._consentCallQueue) === false ) { return; }
        // Bounded by the length read once rather than by the queue
        // emptying. A page that aliased its two queues would otherwise
        // have this move one array into itself for ever, and a hang is the
        // worst thing a resource can do to a page - a mutation written
        // that way cost an afternoon of sweeps, which is the same bug one
        // level up.
        let left = cx._consentCallQueue.length;
        while ( left > 0 ) {
            left -= 1;
            const entry = cx._consentCallQueue.shift();
            if ( entry === undefined ) { return; }
            cx.callQueue.push(entry);
        }
    };
    // Their no()/ro(): the element's own method, with their options
    // normalisation. One body, their two names.
    // Both of their libraries publish a clickTracker, with different
    // arguments and the same answer.
    const linkId = ( ) => 'cXLinkId' + rand();
    const listenerFor = kind => (target, type, fn, options) => {
        if ( !target || !target[kind] ) { return; }
        target[kind](type, fn, isBag(options) ? options : !!options);
    };
    const answer = (fn, ...args) => {
        if ( typeof fn !== 'function' ) { return; }
        later(( ) => {
            try { fn.apply(w, args); } catch ( ex ) { }
        });
    };
/******************************************************************************/
    // The state their library keeps ON THE LIBRARY, reduced to what their
    // own cx.cce.js reads back and what a page can reach.
    // m_rawCustomParameters is the one that is not optional: CCE
    // _applyContext() walks cX.library.m_rawCustomParameters by that name.
    const library = {
        consentRR: VERSION,
        m_siteId: '0',
        m_accountId: '0',
        m_rnd: '',
        m_logs: [],
        m_timerIds: [],
        m_useCases: 0,
        m_customParameters: [],
        m_rawCustomParameters: {},
        m_customEventAttributes: {},
        m_externalUserIds: [],
        m_previousSegmentReport: [],
        m_previousPageViewReport: null,
        m_referrer: '',
        m_usesConsent: false,
        m_consentVersion: 1,
        m_hasSetConsent: false,
        m_consentParameters: {},
        m_noConsentCache: false,
        m_usesSecureCookies: false,
        m_thirdPartyIds: false,
        m_activityEvents: false,
        m_isNewUser: false,
        m_spaRecsClickUrl: null,
        m_atfr: null,
        m_widgetSpecs: {},
        m_maxCookieExpires: 395,
        m_scriptStartTime: Date.now(),
        m_isSpaRecsDestination: false,
        // Both shapes are theirs, emptied. Nothing walks them here, but a
        // page that reads one gets an object rather than a throw.
        m_activityState: {
            parentMetrics: undefined,
            prevActivityTime: Date.now(),
            prevTime: Date.now(),
            exitLink: '',
            activeTime: 0,
            prevScreenX: 0,
            prevScreenY: 0,
            maxViewLeft: 0,
            maxViewTop: 0,
            prevScrollLeft: 0,
            prevScrollTop: 0,
            currScrollLeft: 0,
            currScrollTop: 0,
        },
        m_clientStorage: {
            messageContexts: {},
            messageQueue: [],
            iframeEl: null,
            iframeIsLoaded: false,
            iframeOrigin: 'https://clientstorage.cxense.com',
            iframePath: '/clientstorage_v2.html',
        },
        shouldPoll: false,
        // Their helper namespaces.
        Array: cxArray,
        Object: cxObject,
        JSON: cxJSON,
        // Consent. Nothing here records any, so nothing here claims any.
        consent: {
            get: name => undefined,
            set: noopfn,
            setByPreset: noopfn,
            getByPurpose: ( ) => ({}),
            setByPurpose: noopfn,
            setAllPurposes: noopfn,
        },
        consentClasses: CLASSES,
        consentClassesV2: CLASSES_V2,
        denyWithoutConsent: GATED,
        requireConsent: value => {
            library.m_usesConsent = typeof value === 'number' || value !== false;
            library.m_consentVersion = typeof value === 'number' ? value : 1;
            // Their Ii(): m_usesConsent || _i(). The parked queue is
            // released when consent stops being required, and a page that
            // put calls there is waiting on exactly this.
            if ( library.m_usesConsent === false ) { release(); }
        },
        isConsentRequired: ( ) => !!library.m_usesConsent,
        setConsent: (given, options) => {
            const merged = combine(library.m_consentParameters, given);
            library.m_consentParameters = merged;
            library.m_hasSetConsent = true;
            // Their Ai(): t && r && o && _i() - something given, their
            // runCallQueue option, and at least one consent granted.
            const granted = cxObject.some(merged, value => !!value);
            if ( isBag(given) && bag(options).runCallQueue && granted ) {
                release();
            }
        },
        allUserConsents: ( ) => ({}),
        hasConsent: falsefn,
        ignoreConsentCache: value => {
            library.m_noConsentCache = value !== false;
        },
        isConsentCacheIgnored: ( ) => !!library.m_noConsentCache,
        setAllConsentsTo: noopfn,
        // __tcfapi is the site cmp's, not this vendor's. See the header.
        setupIabCmp: noopfn,
        setupTcfApi: noopfn,
        requireTcf20: noopfn,
        setRestrictionsToConsentClasses: noopfn,
        // Identity and configuration, in memory only.
        getSiteId: ( ) => library.m_siteId,
        setSiteId: value => { library.m_siteId = '' + value; },
        getAccountId: ( ) => library.m_accountId,
        setAccountId: value => { library.m_accountId = value; },
        setGeoPosition: noopfn,
        requireOnlyFirstPartyIds: ( ) => {
            library.m_thirdPartyIds = false;
            library.m_useCases &= ~(1 << 3);
        },
        requireSecureCookies: ( ) => { library.m_usesSecureCookies = true; },
        makeUrlEndpoint: (key, path) => 'https://' + HOSTS[key] + '/' + path,
        // null is their own answer when the pv class is denied.
        getUserId: ( ) => null,
        getCxenseUserId: ( ) => null,
        getSessionId: ( ) => session,
        getRandomId: ( ) => pageView,
        setRandomId: value => { library.m_rnd = value; },
        getRandomString: rand,
        getPageContext: ( ) => ({
            pageViewRandom: pageView,
            userId: null,
            location: locOf('href'),
        }),
        clearIds: ( ) => { forget(); },
        onClearIds: noopfn,
        // Theirs caps this at five ids of its own; nothing leaves the page.
        addExternalId: id => {
            if ( isBag(id) === false ) { return; }
            if ( library.m_externalUserIds.length >= 5 ) { return; }
            library.m_externalUserIds.push(id);
        },
        // Their key is truncated at twenty characters and an array value is
        // capped at ten, sorted and joined - a page that reads the raw map
        // back sees what theirs would have put there.
        setCustomParameters: (given, prefix) => {
            if ( isBag(given) === false ) { return; }
            const head = prefix === undefined ? '' : prefix;
            forEachObject(given, (value, key) => {
                if ( value === undefined ) { return; }
                let name = '' + key;
                name = head + (name.length > 20 ? name.slice(0, 20) : name);
                library.m_rawCustomParameters[name] = value;
                let flat;
                if ( Array.isArray(value) ) {
                    flat = value.slice(0, 10).map(each => '' + each)
                        .sort().join(',');
                } else {
                    flat = '' + value;
                }
                const entry = 'cp_' + encodeURIComponent(name);
                for ( let i = 0; i < library.m_customParameters.length; i++ ) {
                    if ( library.m_customParameters[i].indexOf(entry + '=') !== 0 ) {
                        continue;
                    }
                    library.m_customParameters.splice(i, 1);
                    break;
                }
                library.m_customParameters.push(
                    entry + '=' + encodeURIComponent(flat)
                );
            });
        },
        clearCustomParameters: ( ) => {
            library.m_customParameters = [];
            library.m_rawCustomParameters = {};
        },
        setRetargetingParameters: given => {
            library.setCustomParameters(given, 't_');
        },
        setUserProfileParameters: given => {
            library.setCustomParameters(given, 'u_');
        },
        setEventAttributes: given => {
            library.m_customEventAttributes = given;
        },
        // Theirs keeps these in sessionStorage as _cX_SA; in memory here.
        startSessionAnnotation: given => {
            annotations = combine(annotations, given);
        },
        stopSessionAnnotation: given => {
            if ( isBag(given) === false ) { return; }
            forEachObject(given, (value, key) => { delete annotations[key]; });
        },
        stopAllSessionAnnotations: ( ) => { annotations = {}; },
        _getSessionAnnotations: ( ) => annotations,
        _setSessionAnnotations: given => { annotations = combine({}, given); },
        // Reporting. None of it leaves the page.
        initializePage: noopfn,
        initCampaignReporting: noopfn,
        isPageViewReported: ( ) => reported,
        // Theirs answers on the gif's onload with this object. isAnonymous
        // is true here because nothing was sent at all.
        sendPageViewEvent: (args, callback) => {
            reported = true;
            const context = bag(args);
            answer(callback, { url: '', context: context, isAnonymous: true });
        },
        sendActivityEvent: noopfn,
        sendARIEvent: noopfn,
        // Theirs calls back with the jsonp response and the request it made.
        sendEvent: (type, params, options) => {
            answer(bag(options).callback, {}, { url: '', request: {} });
        },
        // Their validation comes BEFORE the consent check, so a bad
        // persistedQueryId still throws here. defaultValue is what theirs
        // answers with when the segment class is denied.
        getUserSegmentIds: (options, body) => {
            if (
                isBag(options) === false ||
                typeof options.persistedQueryId !== 'string' ||
                options.persistedQueryId.length < 5
            ) {
                throw new Error('A valid persistedQueryId is required');
            }
            const out = Array.isArray(options.defaultValue)
                ? options.defaultValue
                : [];
            answer(options.callback, out);
            return out;
        },
        getSegments: (options, body, timeout) => {
            const asBag = isBag(options);
            const id = asBag ? options.persistedQueryId : options;
            if ( typeof id !== 'string' || id.length < 5 ) {
                throw new Error('A valid persistedQueryId is required');
            }
            let callback = asBag ? options.callback : undefined;
            if ( typeof callback !== 'function' && typeof body === 'function' ) {
                callback = body;
            }
            answer(callback, []);
        },
        // Cookie syncing, the third-party id exchange, and Cint.
        sync: noopfn,
        cint: noopfn,
        prebid: noopfn,
        decrypt: (options, body) => {
            if ( isBag(options) === false ) { return; }
            answer(options.callback, '');
        },
        // Activity polling - time on screen, scroll depth, mouse movement.
        reportActivity: noopfn,
        requireActivityEvents: noopfn,
        // Theirs writes BOTH: shouldPollActivity:function(t){
        //   e.shouldPoll=t, e.library.shouldPoll=t }
        // so this is the one data property that reaches cX, and the mirror
        // loop at the end - functions only - cannot be what puts it there.
        shouldPollActivity: value => {
            library.shouldPoll = value;
            cx.shouldPoll = value;
        },
        setupPolling: noopfn,
        stopPolling: noopfn,
        trackElement: noopfn,
        trackAmpIFrame: noopfn,
        isAmpIFrame: ( ) => hashOf().indexOf('amp=1') > -1,
        // The widget and ad-space surface. Theirs answers the page's
        // renderFunction with the jsonp body and then onImpressionResult
        // with the counts; both run here, on nothing.
        // Hand-rolled rather than two answer() calls, for two reasons
        // that would not survive a tidy-up: both callbacks must share one
        // tick in their order, and theirs calls renderFunction with the
        // widget spec as the receiver, which answer()'s apply(w, ...)
        // would change.
        insertWidget: (params, context) => {
            const spec = bag(params);
            later(( ) => {
                const data = empty();
                try {
                    if ( typeof spec.renderFunction === 'function' ) {
                        spec.renderFunction(data, spec);
                    }
                } catch ( ex ) { }
                try {
                    if ( typeof spec.onImpressionResult === 'function' ) {
                        spec.onImpressionResult({}, data, spec);
                    }
                } catch ( ex ) { }
            });
        },
        insertAdSpace: params => { library.insertWidget(params); },
        insertMultipleAdSpaces: (specs, options) => {
            forEachArray(Array.isArray(specs) ? specs : [], spec => {
                library.insertWidget(spec);
            });
        },
        calculateAdSpaceSize: (count, size, before, after) =>
            count * (size + before + after),
        // Nothing is rendered: the only source of a template is their
        // endpoint, and their renderer evaluates what comes back.
        renderTemplate: noopfn,
        _renderTemplate: noopfn,
        renderContainedImage: ( ) => '',
        defaultAdRenderer: ( ) => '',
        // The five their defaultAdRenderer delegates to, and the alias
        // their own insertWidget wraps. Underscore members, but these are
        // the only ones of the 62 a page has any route to: a template with
        // a custom renderer falls back to one of them.
        _defaultImageCreativeRenderer: ( ) => '',
        _defaultTextCreativeRenderer: ( ) => '',
        _defaultFlashCreativeRenderer: ( ) => '',
        _defaultComboCreativeRenderer: ( ) => '',
        _defaultThirdPartyCreativeRenderer: ( ) => '',
        _insertWidget: (params, context) => {
            library.insertWidget(params, context);
        },
        // A tracking url, and this one goes nowhere - so the link is left
        // alone. The id is theirs in shape, because a template uses it as
        // an element id.
        clickTracker: (url, element, callback) => linkId(),
        sendSpaRecsClick: (url, callback) => { answer(callback); },
        // Their client storage, which is an iframe on
        // clientstorage.cxense.com. There is nothing there to read.
        // One answer, three vendor arities. answer() drops a non-function,
        // so the bag need not be guarded separately.
        getClientStorageVariable: (namespace, name, options) => {
            answer(bag(options).success, null);
        },
        setClientStorageVariable: (namespace, name, value, options) => {
            answer(bag(options).success, null);
        },
        removeClientStorageVariable: (namespace, name, options) => {
            answer(bag(options).success, null);
        },
        startLocalStats: noopfn,
        getLocalStats: ( ) => ({
            prevSessionStartTime: new Date(),
            currSessionStartTime: new Date(),
        }),
        // The two that fetch. loadScript is how their own code reaches
        // cx.js, the toolkit and tinypass; jsonpRequest is everything else.
        loadScript: noopfn,
        jsonpRequest: (url, callback, options) => { },
        // Cookies: none written, none read back, and none deleted on
        // request either - forget() took theirs on the way in.
        setCookie: noopfn,
        getCookie: name => undefined,
        deleteCookie: noopfn,
        // slice(-2) answers the whole of a one-label hostname by itself,
        // so there is no short branch - which is what the sweep said after
        // a ReferenceError had been fixed ON that branch rather than by
        // removing it. Theirs reaches the Piano data layer's public-suffix
        // list; this only picks the domains a cookie is cleared at, and
        // every suffix is tried anyway.
        getTopLevelDomain: ( ) => locOf('hostname').split('.')
            .slice(-2).join('.'),
        // Nothing here stores, so there is no storage to have.
        hasLocalStorage: falsefn,
        hasSessionStorage: falsefn,
        hasPostMessage: truefn,
        hasHistory: truefn,
        hasPassiveEventListeners: truefn,
        // Pure helpers, kept working: a page's own code and their templates
        // call these, and not one of them reports anything.
        isArray: value => Array.isArray(value),
        isObject: value => typeof value === 'object' && value !== null &&
            Array.isArray(value) === false,
        isTopWindow: ( ) => {
            try { return w.top === w.self; } catch ( ex ) { return false; }
        },
        isSafari: ( ) => {
            try {
                const ua = navigator.userAgent;
                return /Safari/.test(ua) &&
                    /Android|Chrome|bot|link/.test(ua) === false;
            } catch ( ex ) { return false; }
        },
        isFirefox: ( ) => {
            try { return /Firefox/.test(navigator.userAgent); }
            catch ( ex ) { return false; }
        },
        isIE6Or7: falsefn,
        isEdge: falsefn,
        isCompatModeActive: noopfn,
        setCompatMode: noopfn,
        isRecsDestination: falsefn,
        trim: text => ('' + text).trim(),
        combineArgs: combine,
        combineKeywordsIntoArray: keywords,
        createDelegate: function(scope, fn) {
            const bound = Array.prototype.slice.call(arguments, 2);
            return function() {
                return fn.apply(scope, bound.length === 0
                    ? arguments
                    : Array.prototype.slice.call(arguments, 0).concat(bound));
            };
        },
        decodeUrlEncodedNameValuePairs: decodePairs,
        _encodeUrlEncodedNameValuePairs: encodePairs,
        parseUrlArgs: text => decodePairs(text || locOf('search')),
        parseHashArgs: text => decodePairs(hashOf(text)),
        getHashFragment: hashOf,
        parseMargins: text => {
            const out = { left: 0, top: 0, right: 0, bottom: 0 };
            if ( typeof text !== 'string' ) { return out; }
            const parts = text.trim().replace(/\s+/g, ' ').split(' ')
                .map(each => parseInt(each, 10));
            // Their four shorthand forms as the index table they are:
            // 1 value all round, 2 vertical/horizontal, 3 with the left
            // taken from the right, 4 clockwise.
            const take = [ [ 0, 0, 0, 0 ], [ 0, 1, 0, 1 ],
                [ 0, 1, 2, 1 ], [ 0, 1, 2, 3 ] ][Math.min(parts.length, 4) - 1];
            out.top = parts[take[0]];
            out.right = parts[take[1]];
            out.bottom = parts[take[2]];
            out.left = parts[take[3]];
            return out;
        },
        getAllText: function text(node) {
            if ( typeof node === 'string' ) { return node; }
            let out = '';
            forEachObject(node, value => {
                if ( typeof value === 'string' ) { out += value; }
                else if ( value !== null && typeof value === 'object' ) {
                    out += text(value);
                }
            });
            return out;
        },
        isTextNode: node => ('' + node.nodeName).toLowerCase() === '#text',
        getNodeValue: node =>
            library.isTextNode(node) ? node.data : node.value,
        setNodeValue: (node, value) => {
            if ( library.isTextNode(node) ) { node.data = value; return; }
            node.value = value;
        },
        _domMatches: (node, selector) =>
            Element.prototype.matches.call(node, selector),
        _domClosest: (node, selector) =>
            Element.prototype.closest.call(node, selector),
        addEventListener: listenerFor('addEventListener'),
        removeEventListener: listenerFor('removeEventListener'),
        getElementPosition: node => {
            const out = { left: 0, top: 0 };
            // Theirs contributes nothing for a node with no offsetParent,
            // which the entry test keeps.
            let at = node && node.offsetParent ? node : null;
            while ( at ) {
                out.left += at.offsetLeft;
                out.top += at.offsetTop;
                at = at.offsetParent;
            }
            return out;
        },
        getWindowSize: ( ) => ({ width: w.innerWidth, height: w.innerHeight }),
        getDocumentSize: ( ) => {
            const body = doc.body || {};
            const root = doc.documentElement || {};
            return {
                width: Math.max(root.clientWidth || 0, body.scrollWidth || 0,
                    root.scrollWidth || 0, body.offsetWidth || 0,
                    root.offsetWidth || 0),
                height: Math.max(root.clientHeight || 0, body.scrollHeight || 0,
                    root.scrollHeight || 0, body.offsetHeight || 0,
                    root.offsetHeight || 0),
            };
        },
        getScrollPos: ( ) => ({ left: w.scrollX, top: w.scrollY }),
        getNowSeconds: ( ) => Math.floor(Date.now() / 1000),
        getTimezoneOffset: ( ) => new Date().getTimezoneOffset(),
        // Theirs posts to the parent for widget resizing. Nothing of theirs
        // is in an iframe here.
        postMessageToParent: truefn,
        // Their queue entry, and the reason a page's own code runs at all.
        invoke: function(fn) {
            fn.apply(w, Array.prototype.slice.call(arguments, 1));
        },
    };
/******************************************************************************/
    // cX.CCE, from cx.cce.js. Its own callQueue wraps each call as an
    // ['invoke', fn] on the main one, so one drain orders both.
    const cce = {
        version: CCE_VERSION,
        ccePushUrl: 'https://comcluster.cxense.com/cce/push?callback={{callback}}',
        prefix: null,
        persistedQueryId: null,
        testGroup: -1,
        testVariant: null,
        previewTestId: null,
        previewCampaign: null,
        previewDiv: null,
        previewId: null,
        offerProductId: null,
        feReport: {},
        startTime: new Date(),
        visibilityField: 'timeHalf',
        trackTime: 0.5,
        trackVisibleTime: 1,
        noCache: false,
        activeSnapPoint: null,
        snapPoints: [],
        activeWidgets: [],
        utmParams: [],
        // Theirs builds a white-labelled host from cX.options; the string
        // is all that is wanted from it.
        _whiteLabeledUrl: (key, host, path) => 'https://' + host + '/' + path,
        // The guard their own cce.js uses before appending cx.js. It is
        // already standing, so this does nothing.
        _loadCxJs: noopfn,
        init: function(pattern, prefix, persistedQueryId, field, callback) {
            this.prefix = prefix;
            this.persistedQueryId = persistedQueryId;
            const args = library.parseUrlArgs();
            forEachObject(args, (value, key) => {
                if ( value === undefined ) { return; }
                if ( /utm_(source|medium|content|campaign|term)/i.test(key) === false ) {
                    return;
                }
                // Theirs pushes without looking, and init() runs again on
                // every CCE.sendPageViewEvent, so an SPA reporting a
                // pageview per route grew this by three a time and
                // _applyContext copied every one of them into every widget
                // context. A divergence, deliberately: the parameters are
                // never sent from here, so the duplicates were growth and
                // nothing else.
                const had = cxArray.some(this.utmParams, param =>
                    param.key === key && param.value === value);
                if ( had ) { return; }
                this.utmParams.push({ key: key, value: value });
            });
            this.testVariant = args.testVariant;
            this.previewTestId = args.testId;
            this.previewCampaign = args.previewCampaign;
            this.previewDiv = args.previewDiv || 'current';
            this.previewId = args.previewId;
            this.offerProductId = args.cx_productId;
            this.noCache = args.cx_nocache === '1';
            if ( this.testGroup === -1 ) { this.testGroup = this.getTestGroup(); }
            if ( this.prefix && this.persistedQueryId ) {
                library.setEventAttributes({
                    origin: this.prefix + '-web',
                    persistedQueryId: this.persistedQueryId,
                });
            }
            library.setCustomParameters({ testGroup: this.testGroup });
            if ( field && field.length ) { this.visibilityField = field; }
            this.startTime = null;
            if ( typeof callback === 'function' ) { callback(); }
        },
        sendPageViewEvent: function(prefix, persistedQueryId, args, callback) {
            this.init(null, prefix, persistedQueryId, this.visibilityField,
                ( ) => { library.sendPageViewEvent(args, callback); });
        },
        // Theirs reads and writes _cX_showTools in localStorage; nothing
        // here stores, so the url argument is the whole answer.
        _parseSavedParameter: function(name, args, params) {
            try {
                return args[name] === '1' ||
                    (params !== null && typeof params === 'object' &&
                        params[name] === '1');
            } catch ( ex ) { }
            return false;
        },
        setVisibilityField: function(field) { this.visibilityField = field; },
        setSnapPoints: function(viewPorts) {
            this.snapPoints = viewPorts;
            this.activeSnapPoint = this._getSnapPoint();
        },
        _getSnapPoint: function() {
            const points = this.snapPoints;
            if ( !points.length ) { return ''; }
            const width = library.getWindowSize().width;
            for ( let i = 0; i < points.length; i++ ) {
                if ( width >= points[i].min ) { return points[i].name; }
            }
            return points[points.length - 1].name;
        },
        _renderResizedWidgets: noopfn,
        // Theirs buckets on the user id and falls back to random when there
        // is none. There is never one here, so it is always the fallback.
        getTestGroup: function() {
            const id = library.getUserId();
            if ( id && id.length ) {
                let hash = 0;
                for ( let i = 0; i < id.length; i++ ) {
                    hash = (hash << 5) - hash + id.charCodeAt(i);
                    hash |= 0;
                }
                return Math.abs(hash) % 100;
            }
            return Math.floor(Math.random() * 100);
        },
        setTestGroup: function(testGroup) { this.testGroup = testGroup; },
        // Theirs also scrapes the target element's links into ctrlUrl
        // parameters, which is measurement for a request that is not made.
        _applyContext: function(context, widgetParams) {
            const out = bag(context);
            if ( !out.context ) { out.context = {}; }
            if ( !out.context.categories ) { out.context.categories = {}; }
            if ( !out.context.parameters ) { out.context.parameters = []; }
            forEachObject(library.m_rawCustomParameters, (value, key) => {
                if ( !key || value === undefined ) { return; }
                const has = cxArray.some(out.context.parameters,
                    param => param.key === key);
                if ( has ) { return; }
                if ( Array.isArray(value) ) {
                    forEachArray(value, each => {
                        out.context.parameters.push({
                            key: key, value: '' + each,
                        });
                    });
                    return;
                }
                out.context.parameters.push({ key: key, value: '' + value });
            });
            forEachArray(this.utmParams, param => {
                out.context.parameters.push({
                    key: param.key, value: '' + param.value,
                });
            });
            if ( this.testGroup === -1 ) { this.testGroup = this.getTestGroup(); }
            out.context.categories.testgroup = '' + this.testGroup;
            out.context.parameters.push({
                key: 'testgroup', value: '' + this.testGroup,
            });
            if ( this.noCache ) { out.context.uncachedSettings = true; }
            return out;
        },
        // Impression and click reporting, all of it.
        reportTestImpression: noopfn,
        _reportWidgetVisible: noopfn,
        trackVisibility: noopfn,
        instrumentClickLinks: noopfn,
        _instrumentClickLinks: noopfn,
        _getElemLink: (node, attribute) =>
            attribute ? node.getAttribute(attribute) : node.href,
        _updateClickUrls: noopfn,
        updateRecsClickUrls: noopfn,
        sendFrequencyEvent: noopfn,
        _ctrlClickTracker: noopfn,
        cXClickTracker: (url, node) => library.clickTracker(url, node),
        cXSendSpaRecsClick: (url, callback) => {
            library.sendSpaRecsClick(url, callback);
        },
        // Their CCE one takes (item, callback, redirectParams), which is
        // not library.clickTracker's (url, element, callback) - so the id
        // is shared, not the call.
        clickTracker: function(item, callback, redirectParams) {
            return linkId();
        },
        // Theirs names a single matching element and returns the id, making
        // one up if it has none. A page uses what comes back.
        getDivId: className => {
            if ( !className || !className.length ) { return null; }
            let found;
            try { found = doc.getElementsByClassName(className); }
            catch ( ex ) { return null; }
            if ( !found || found.length !== 1 ) { return null; }
            const div = found[0];
            if ( !(div.id && div.id.length) ) { div.id = className + '-01'; }
            return div.id;
        },
        _isEmptyType: type => EMPTY_TYPES.indexOf(type) >= 0,
        _isIgnoredResponse: function(data) {
            try {
                const items = data.response.items;
                if ( items && items.length ) {
                    return this._isEmptyType(items[0].type);
                }
            } catch ( ex ) { }
            return true;
        },
        _processResult: noopfn,
        processCxResult: noopfn,
        // The one that appends data.response.head to the head as a script.
        displayResult: noopfn,
        // Theirs will eval a callback passed as a STRING, by writing a
        // script element. Only a function is run here.
        _executeCallback: (callback, data, context) => {
            if ( typeof callback !== 'function' ) { return; }
            callback(data, context);
        },
        // With no items there is nothing to render, so this is the callback
        // and nothing else.
        _renderFunction: function(data, context, widgetParams, callback) {
            this._executeCallback(callback, data, context);
        },
        render: function(targetDiv, data, context, callback) {
            this._renderFunction(data, context,
                { targetElementId: targetDiv }, callback);
        },
        run: function(widgetParams, context, callback) {
            if ( !widgetParams || !widgetParams.widgetId ) {
                throw "Please provide 'widgetId'";
            }
            // Past the guard this is runCxVersion exactly: same receiver,
            // same spec, same context. displayWidget already delegates.
            this.runCxVersion(null, null, widgetParams, context, callback);
        },
        runCxVersion: function(testId, divId, widgetParams, context, callback) {
            const spec = bag(widgetParams);
            const self = this;
            spec.renderFunction = function(data, ctx) {
                self._renderFunction(data, ctx, spec, callback);
            };
            library.insertWidget(spec, this._applyContext(context, spec));
        },
        displayWidget: function(divId, widgetParams, context, callback) {
            this.runCxVersion(null, divId, widgetParams, context, callback);
        },
        // The control arm of their test is the page as it already is, which
        // is what a page without this vendor has. So every test is control.
        runCtrlVersion: function(testId, divId, callback) {
            answer(callback);
        },
        runTest: function(testId, divId, testSize, params, context, callback) {
            this.runCtrlVersion(testId, divId, callback);
        },
        _runDuplicateRemoval: noopfn,
        runMulti: function(widgets, duplicateRemoval, alreadyDisplayed) {
            forEachArray(Array.isArray(widgets) ? widgets : [], widget => {
                if ( !widget || !widget.widgetParams ) { return; }
                try {
                    this.run(widget.widgetParams, widget.widgetContext,
                        widget.widgetCallback);
                } catch ( ex ) { }
            });
        },
        insertMaster: function(widgetId, context, duplicateRemoval) {
            const self = this;
            library.insertWidget({
                widgetId: widgetId,
                renderFunction: function(data) {
                    self.runMulti([], duplicateRemoval);
                },
            }, context);
        },
        _insertPreview: noopfn,
        // rscdn.cxense.com/cxense-toolkit.js, and a cx-toolkit element.
        _showTools: noopfn,
        invoke: function(fn) {
            fn.apply(w, Array.prototype.slice.call(arguments, 1));
        },
        // comcluster.cxense.com/cce/push. Theirs calls back with the jsonp
        // response, the url and the request body.
        sendConversionEvent: function(conversionParams, options) {
            answer(bag(options).callback, {}, { url: '', request: {} });
        },
    };
    cce['__cx-toolkit__'] = { isShown: false, data: [] };
/******************************************************************************/
    // Their bootstrap, in their order. The queues first: the page's snippet
    // has already pushed onto them.
    if ( Array.isArray(cx.callQueue) === false ) { cx.callQueue = []; }
    if ( Array.isArray(cx._consentCallQueue) === false ) {
        cx._consentCallQueue = [];
    }
    if ( Array.isArray(cx._prebidCallQueue) === false ) {
        cx._prebidCallQueue = [];
    }
    cx.library = library;
    // Each entry is [ name, ...args ] and goes to the member of that name,
    // as theirs does - cX.library[name].apply(cX.library, args) - inside a
    // catch of its own, so one bad entry does not strand the rest.
    // ['prebid', ...] is parked and never drained, which is theirs too: a
    // prebid module takes that queue over.
    const drain = ( ) => {
        for ( ;; ) {
            const entry = cx.callQueue.shift();
            if ( entry === undefined ) { return; }
            if ( Array.isArray(entry) === false ) { continue; }
            const name = entry[0];
            if ( name === 'prebid' ) {
                cx._prebidCallQueue.push(entry);
                continue;
            }
            // Own members only: Object.prototype has functions too, and
            // ['toString'] is a name a page can put on the queue. combine()
            // makes the same decision for its own keys.
            const fn = Object.prototype.hasOwnProperty.call(library, name)
                ? library[name]
                : undefined;
            if ( typeof fn !== 'function' ) { continue; }
            try { fn.apply(library, entry.slice(1)); } catch ( ex ) { }
        }
    };
    // Asynchronously, because theirs is - see the header. One scheduled
    // drain at a time: a page that pushes twenty entries used to register
    // twenty timers, nineteen of which found an empty queue. The flag
    // clears before the drain runs, so a push from inside a handler still
    // schedules, and an entry pushed during a drain is picked up by the
    // loop it is already in.
    const pump = (queue, fn) => {
        let pending = false;
        const schedule = ( ) => {
            if ( pending ) { return; }
            pending = true;
            later(( ) => { pending = false; fn(); });
        };
        const push = queue.push;
        queue.push = function(...args) {
            const count = push.apply(this, args);
            schedule();
            return count;
        };
        schedule();
    };
    pump(cx.callQueue, drain);
    // cX.CCE, the same way: their library, then every own property mirrored
    // onto cX.CCE itself.
    const ccetop = usable(cx.CCE) ? cx.CCE : {};
    const queued = Array.isArray(ccetop.callQueue) ? ccetop.callQueue : [];
    ccetop.callQueue = queued;
    ccetop.library = cce;
    const cceDrain = ( ) => {
        for ( ;; ) {
            const entry = queued.shift();
            if ( entry === undefined ) { return; }
            if ( Array.isArray(entry) === false ) { continue; }
            const name = entry[0];
            const args = entry.slice(1);
            // Through the main queue, as theirs does, so a CCE call and a
            // cX call pushed in that order still happen in it.
            cx.callQueue.push([ 'invoke', function() {
                const fn = Object.prototype.hasOwnProperty.call(cce, name)
                    ? cce[name]
                    : undefined;
                if ( typeof fn !== 'function' ) { return; }
                fn.apply(cce, args);
            } ]);
        }
    };
    pump(queued, cceDrain);
    forEachObject(cce, (value, name) => { ccetop[name] = value; });
    cx.CCE = ccetop;
    // Theirs, and it is how a page's debug code finds the CCE object.
    if ( w.cxTest === undefined ) { w.cxTest = ccetop; }
    // Every non-underscore member of the library, mirrored onto cX itself -
    // their bootstrap does exactly this, with the same function objects, so
    // cX.getUserId === cX.library.getUserId holds here as it does there.
    forEachObject(library, (value, name) => {
        if ( typeof value !== 'function' ) { return; }
        if ( name.indexOf('_') === 0 ) { return; }
        cx[name] = value;
    });
    cx.consent = library.consent;
    cx.JSON = library.JSON;
    cx.Array = library.Array;
    cx.Object = library.Object;
    cx.version = SDK_VERSION;
    // '' is what locOf answers on a throw, where theirs defaults to true.
    const scheme = locOf('protocol');
    cx.env = {
        nodeEnv: 'production',
        canSetSameSite: true,
        isSafari: library.isSafari(),
        isFirefox: library.isFirefox(),
        isSecureProtocol: scheme === '' || scheme === 'https:',
        // Through the library, not restated: one answer, one place to
        // change it. The two above derive the same way.
        hasHistory: library.hasHistory(),
        hasLocalStorage: library.hasLocalStorage(),
        hasSessionStorage: library.hasSessionStorage(),
    };
    // Theirs is created empty and filled only by campaign reporting.
    // Theirs is window.ari = window.ari || {} on its first line - the same
    // form the header quotes for the four sibling globals - so a page that
    // owns the name keeps it. usable() is the other question, may this be
    // built on, and is not the one being asked here.
    if ( !w.ari ) {
        try { w.ari = {}; } catch ( ex ) { }
    }
    cx.loaded = true;
    try { w.cX = cx; } catch ( ex ) { }
    report(String(Date.now() - started) + 'ms');
})();
