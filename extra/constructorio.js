/// constructorio.js
// Resource replacement for the Constructor.io Beacon, the per-tenant
// behavioural-tracking bundle served from cnstrc.com/js/cust/. Read off
// cnstrc.com/js/cust/sephora_L16704.js - 279551 bytes, version string
// "Constructor.io Beacon, version 2.1502.3", sha1 859f93bbbba73988e04ee73,
// last-modified 2026-12-04, served from S3 behind CloudFront.
// Checked against two more tenant builds at the same version:
// dummies_ZcRTZy.js (406067 bytes, sha1 bd07facd5d97ee228494fa9e) and
// gamestop_kgR6-w.js (401093 bytes, sha1 aa8b6235402cc40d871fa6a3). The
// tracker prototype is the same 92 members in all three. What differs is
// the tenant tail - and on those two, a whole autocomplete widget. See
// WHICH DELIVERY below before writing a redirect for a shop.
// Not a cookie-consent resource: it lives outside src/ and is not built
// into dist/ by tools/build.mjs. Hand-maintained, ship as-is.
// THE NOTES ARE IN extra/constructorio.md - which build was read, every
// member and where it came from, and what a page keeps and loses.
// --
// THE RULES
//   ||cnstrc.com/js/cust/$script,redirect=constructorio.js
// The DIRECTORY, not a filename. The filename is the tenant's bundle name
// and nothing else: their own install doc is
//   <script defer src="https://cnstrc.com/js/cust/CUSTOM_BUNDLE_NAME.js">
// and sephora_L16704.js is one of those names. A rule naming the file
// covers one shop. Only the beacon is published under /js/cust/, so the
// directory cannot catch a second product the way js.monitor.azure.com
// /scripts/ does. The HOST does carry one, on another path:
//   cdn.cnstrc.com/ui/autocomplete/1.23.31.js - 280996 bytes, 200, and
//   the same bytes on the apex host
// is their autocomplete UI, the search box itself. It carries its own
// copy of the results client and sets window.ConstructorioClient on its
// own. Never block or redirect that one, and never widen this rule to
// the host: /js/cust/ is the whole of what this file answers for.
// --
// On Chromium a redirect naming a USER resource neither injects nor
// blocks, so pair it with a plain block there:
//   ||cnstrc.com/js/cust/
// A bare block is mild for this vendor. Their docs call the beacon
// "largely made up of event listeners to track your users' clickstream
// activity"; it renders nothing and gates no content, and the results on
// the page come from the site's own integration. What a block loses is
// every call that returns something - getSearchTerm(), getRecentSearches(),
// getClientID() - and the cio.beacon.loaded event a page may be waiting
// on. That is what this file is for.
// No $important: a plain block composes with an allowlist exception for a
// site that genuinely needs their bundle.
// --
// THE SCRIPTLET FORM IS NOT THE SAME TOOL
//   example.com##+js(constructorio)
// Use it INSTEAD of the redirect on a site the redirect breaks. It runs at
// document_start and sets their own kill switch - see below - so the real
// bundle still loads, still answers every call a page makes, and sends
// nothing. The cost is that it is their file doing the answering: the
// listeners are still attached and the identifiers are still minted. It
// gags the beacon, it does not remove it.
// --
// WHICH DELIVERY: THE TENANT BUILD DECIDES, AND ITS LAST LINE SAYS SO
// The bundle's last statement is the tell. sephora's ends
//   window.ConstructorioTracker=w,window.ConstructorioAutocomplete={}
// - an empty object, which is what this file writes, so the redirect is
// a like-for-like swap. dummies' and gamestop's end
//   window.ConstructorioAutocomplete=r
// where r is their jQuery autocomplete widget, 41890 bytes of it in the
// same file: the class behind $.fn.constructorAutocomplete, the
// cio-autocomplete-<hash> dropdown, and an ajax call of its own to
// ac.cnstrc.com/autocomplete/<term> that does not go through the
// tracker at all. Redirect that build and the search box loses its
// suggestions. So check the tail before writing a redirect for a shop,
//   curl -s https://cnstrc.com/js/cust/NAME.js | tail -c 120
// and where the widget is in there, use the scriptlet: their own kill
// switch leaves the widget whole and still sends nothing, which is why
// there are two deliveries.
// Where a page brings that widget in a file of its own and the beacon
// is redirected, the widget comes up against THIS object, and it is
// answered: it calls updateTrackingParams() while initialising, then
// trackInputFocus, trackSearchSubmit, trackAutocompleteSelect and
// parsePageContentForTracking, and it SETS canTrackAutocompleteSearch
// on the tracker. All five are no-ops here and the flag is a plain
// property, so nothing it does throws and nothing it does is sent.
// --
// THEIR OWN KILL SWITCH, which is why this resource has two deliveries
// A cookie named ConstructorioDisableBeaconTracking, value "true" in any
// case, read by their tracker's checkDisableTrackingCookie(). It is their
// code, not ours: when it finds the cookie it calls
//   setClientOptions({ sendTrackingEvents: false })
// which writes that flag to FOUR places - options.queryParams,
// jsClientTracker.options, jsClientTracker.requests and
// requests.options - and requests.queue() and requests.send() are both
// guarded by it, so nothing is queued and nothing is sent.
// It is read synchronously in their constructor, down both branches: with
// window.cookieStore they also listen for its change event, and without
// one they poll it every 500ms for 120 ticks. So a cookie set at
// document_start is in place before their first event, and a cookie set
// later still lands within half a second.
// A session cookie, deliberately: it is gone when the browser closes and
// written again by every page this runs on, so a user who drops the rule
// is not left carrying a flag they cannot see. Their own identifier
// cookie, for contrast, is 365 days.
// --
// WHAT IS NOT FAKED: window.ConstructorioClient
// Their bundle also carries constructorio-client-javascript and leaves it
// on the window as a side effect, and that library is how results are
// FETCHED - search, browse, autocomplete, recommendations. This file does
// not publish it, and getSearchModule() answers undefined, because the
// alternative is worse: a client that resolves empty turns a broken search
// into a search with no products, which is the failure nobody can
// diagnose. Left absent, a page that takes its client off the window
// throws on the line that needs the real file, and says so.
// Their documented route for that library is npm, bundled into the site's
// own JavaScript, where this resource cannot reach it and does not need
// to. A site that instead rides the beacon's copy wants the scriptlet
// form above, not the redirect. If search goes empty under the redirect,
// that is the site, and that is the switch.
// Measured since: their /ui/autocomplete/ bundle carries that library
// too and sets window.ConstructorioClient itself, so on a page running
// their widget the class is on the window whatever happens to the
// beacon file.
// --
// WHY IT DISPATCHES cio.beacon.loaded
// Not decoration. Their client's event dispatcher starts with
// active = false and holds every cio.client.* event until either one of
// ConstructorioAutocomplete, ConstructorioBeacon or ConstructorioTracker
// exists when it is constructed, or cio.beacon.loaded arrives. Their own
// install is a DEFERRED script, so a page bundle that made its client
// during parse is already waiting on the event by the time this runs, and
// a stub that only sets the global would leave that queue growing for the
// life of the page. Theirs fires it from a setTimeout, and so does this.
// --
// WHAT IT FORGETS
// Their identifiers outlive the rule otherwise. The cookies
// ConstructorioID_client_id (365 days), _session_id and _session, and
// every local or session storage key holding _constructorio_ - which is
// the search client id, the session id, the recent-search and
// recent-action lists, the url stack, the selected autocomplete item, the
// is-human flag, and _constructorio_requests, a retry queue of events
// their code POSTs on a LATER page load. Leaving that queue in place
// means the first unblocked load flushes it.
// --
// WHAT IT PUBLISHES, and why
//   window.ConstructorioTracker - all 92 members of their q.prototype,
//     plus trackUsage, which their own tenant config calls and this build
//     does not define
//   the sixteen that return something a page reads, with their shapes:
//     getSearchTerm '' - a string, not their null, because a page doing
//       getSearchTerm().trim() breaks on null and theirs is a string
//       whenever a search has happened
//     getConversionTerm(term) term || 'TERM_UNKNOWN', theirs exactly
//     getRecentSearches [] getRecentActions [] isRecentSearch -1
//     getLastAction null getLastSelectedItem null getTermFromUrls null
//     getSearchTermCrossTab null - theirs, with no TTL configured
//     getClientID '' getSessionID 1 - shaped, and nobody
//     checkDisableTrackingCookie true - it is, and this answers honestly
//     urlStack() their six-member object, getSearchInfo included
//     onHasUserEvents() a resolved promise, so nothing waits for ever
//     cleanTerm(term) the term as a string
//     getProductInsightsAgentViewStatusAndQuestions { questions, inView }
//   statics off the constructor: onCapture offCapture clearManagedListeners
//     createUserEventPromise hasUserEvents eventKeys parsedPageForContent
//   instance state a tenant config and a page read: CONSTANTS, session,
//     options, storageKeyPrefix, usedDefaultIndexKey, and the two gates
//     their initialize() sets and their trackSearchSubmit and
//     trackAssistantSubmit read: canTrackAutocompleteSearch,
//     canTrackAssistantSubmit. initialize() here sets them again, as
//     theirs does, and returns nothing, as theirs does
//   window.ConstructorioAutocomplete {}, as their sephora build's last
//     line does, and only where the page has nothing at that name. On a
//     build that ships the widget there, the answer is the scriptlet,
//     not a better stub - see WHICH DELIVERY
// Nothing is written to window.cnstrc. That object is the page's side of
// the contract - indexKey, userId, userSegments, testCells - and their
// code only ever reads it.
// --
// A blank line ends the resource, so none may appear below.
(function() {
    'use strict';
    const w = window;
    const doc = document;
    const NAME = 'constructorio';
    const VERSION = '1.0.0';
    const BEACON_VERSION = '2.1502.3';
    const noopfn = ( ) => { };
    const GAG = 'ConstructorioDisableBeaconTracking';
    const COOKIE = 'ConstructorioID';
    const STORED = '_constructorio_';
    let from = 'fresh';
    const href = ( ) => {
        try { return String(w.location.href || ''); } catch ( ex ) { }
        return '';
    };
    // Every parent of this host that could carry one of their cookies,
    // plus the empty string for the host-only form. Theirs deletes with
    // no domain at all, so the host-only form is the one that matters -
    // the rest are for a cookie_domain their tenant config set.
    const suffixes = ( ) => {
        const out = [ '' ];
        let host = '';
        try { host = String(w.location.hostname || ''); } catch ( ex ) { }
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
                // until this walk is done - removing inside it reindexes
                // the store under key(i). See the .md.
                for ( let i = 0; i < was; i++ ) {
                    const name = store_.key(i);
                    // indexOf, not a prefix: with their
                    // usePrefixedStorageKeys the tenant's index key sits
                    // in front of every one of these.
                    if ( typeof name === 'string' &&
                        name.indexOf(STORED) !== -1 ) {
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
        let held = '';
        try { held = String(doc.cookie || ''); } catch ( ex ) { return done; }
        if ( held === '' ) { return done; }
        const theirs = [];
        for ( const part of held.split(';') ) {
            const at = part.indexOf('=');
            const name = (at === -1 ? part : part.slice(0, at)).trim();
            if ( name.indexOf(COOKIE) === 0 ) { theirs.push(name); }
        }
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
    // Their switch. Set before anything else, because the branches below
    // can return - and a gagged real beacon is the whole point of the
    // scriptlet delivery.
    const gag = ( ) => {
        try {
            doc.cookie = GAG + '=true; path=/; samesite=lax';
            return doc.cookie.indexOf(GAG + '=true') !== -1 ? 1 : 0;
        } catch ( ex ) { }
        return 0;
    };
    const taken = forget();
    const gagged = gag();
    const report = ( ) => {
        const where = href();
        try {
            if ( typeof console !== 'object' ) { return; }
            if ( typeof console.info !== 'function' ) { return; }
            console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' beacon=' + BEACON_VERSION +
                ' from=' + from +
                ' gagged=' + gagged +
                ' cleared=' + taken.cleared +
                ' storage=' + taken.storage +
                (where !== '' ? ' on ' + where : '')
            );
        } catch ( ex ) {
        }
    };
    const held = w.ConstructorioTracker;
    if ( held !== null && typeof held === 'object' ) {
        // Theirs, already running: jsClientTracker is the instance it
        // wraps, and only a real one has it. Use their own api on it
        // rather than replacing it - the listeners are already attached.
        if ( held.jsClientTracker !== undefined &&
            typeof held.setClientOptions === 'function' ) {
            try { held.setClientOptions({ sendTrackingEvents: false }); }
            catch ( ex ) { }
            from = 'theirs';
            report();
            return;
        }
        // Ours, from a second delivery. A page element with
        // id="ConstructorioTracker" is an object here too and answers
        // neither test, so it is replaced below rather than mistaken for
        // one of these - see CLAUDE.md.
        if ( typeof held.trackSearchSubmit === 'function' ) {
            from = 'again';
            report();
            return;
        }
    }
    const prefix = '';
    const key = (scope, name) => ({ scope: scope, key: prefix + name });
    const tracker = {
        // Read by their tenant configs and by getLastAction() callers.
        CONSTANTS: {
            SEARCH_SUBMIT: 'SEARCH_SUBMIT',
            SEARCH_RESULTS_LOADED: 'SEARCH_RESULTS_LOADED',
            BROWSE_RESULTS_LOADED: 'BROWSE_RESULTS_LOADED',
            BROWSE_REDIRECT: 'BROWSE_REDIRECT',
            DISABLE_BEACON_TRACKING_COOKIE: GAG,
            SEARCH_TERM_STORAGE_KEY:
                key('session', '_constructorio_search_term'),
            SEARCH_TERM_LOCAL_STORAGE_KEY:
                key('local', '_constructorio_search_term_local'),
            AUTOCOMPLETE_ITEM_STORAGE_KEY:
                key('session', '_constructorio_selected_item'),
            RECENT_SEARCHES_STORAGE_KEY:
                key('local', '_constructorio_recent_searches'),
            RECENT_ACTIONS_STORAGE_KEY:
                key('session', '_constructorio_recent_actions'),
            ASSISTANT_INTENT_STORAGE_KEY:
                key('session', '_constructorio_assistant_intent'),
            RECENT_SEARCHES_STORAGE_COUNT: 100,
            RECENT_ACTION_STORAGE_COUNT: 5,
            CLICKTHROUGH_EVENT_TYPES: [ 'click' ],
        },
        // No identifier is invented. '' is a string a page can slice and
        // 1 is their first session number, and neither says who this is.
        session: { client_id: '', session_id: 1 },
        // sendTrackingEvents false is the truth about this object, and
        // their static createUserEventPromise reads humanityCheckLocation
        // off exactly this path.
        options: {
            serviceUrl: 'https://ac.cnstrc.com',
            queryParams: {},
            sendTrackingEvents: false,
            humanityCheckLocation: 'session',
        },
        storageKeyPrefix: prefix,
        usedDefaultIndexKey: false,
        // Their initialize() sets both of these true, their
        // trackSearchSubmit and trackAssistantSubmit read them as
        // gates, and their autocomplete widget writes the first one.
        canTrackAutocompleteSearch: true,
        canTrackAssistantSubmit: true,
        onCapture: noopfn,
        offCapture: noopfn,
    };
    for ( const name of [
        'addDefaultAnalyticsTags', 'trackSessionStart',
        'scheduleClientEnvironment', 'trackClientEnvironment',
        'trackInputFocus', 'trackAutocompleteSelect', 'trackSearchSubmit',
        'trackSearchResultClick', 'trackRecommendationClick',
        'trackMediaImpressionView', 'trackMediaImpressionClick',
        'trackResultsImpressionView', 'trackConversion', 'trackPurchase',
        'sendTrackItemDetailLoad', 'browsePageLoaded', 'itemDetailLoaded',
        'purchasePageLoaded', 'quizResultsLoaded',
        'trackAssistantResultLoadStarted', 'trackAssistantSubmit',
        'trackAssistantSubmitFromListener', 'openAssistantSubmitGate',
        'addAssistantSubmitGateReset', 'addTrackAssistantSubmitOnEnter',
        'addTrackAssistantSubmitButton',
        'addTrackAssistantSuggestedQuestionClick',
        'sendTrackAssistantResultsLoaded',
        'trackAssistantResultLoadFinished',
        'addTrackAssistantClickThrough', 'assistantResultsLoaded',
        'addTrackProductInsightsAgentAnswerFeedbackClick',
        'observeProductInsightsAgentAnswer',
        'addTrackProductInsightsAgentSubmitButton',
        'addTrackProductInsightsAgentSubmitOnEnter',
        'addTrackProductInsightsAgentInputFocus',
        'addTrackProductInsightsAgentViewAggregate',
        'addTrackProductInsightsAgentView',
        'addTrackProductInsightsAgentQuestionClick',
        'addTrackProductInsightsAgentClickThrough',
        'productInsightsAgentResultsLoaded', 'parsePageContentForTracking',
        'sendTrackSearchResults', 'sendTrackBrowseResults',
        'sendTrackQuizResultLoad', 'sendTrackQuizResultClick',
        'sendTrackQuizConversion', 'addTrackSearchClickThrough',
        'addTrackInputFocus', 'addTrackSearchSubmitOnEnter',
        'addTrackSearchSubmit', 'addTrackSearchSubmitButton',
        'addTrackAutocompleteSelect', 'addTrackAutocompleteSelectOnEnter',
        'addTrackBrowseClickThrough', 'addTrackGenericResultClick',
        'sendBrowseRedirect', 'addTrackConversion', 'addTrackItemDetail',
        'addTrackQuizResultClick', 'addTrackQuizConversion',
        'clearClickThroughListeners', 'updateTrackingParams',
        'getSearchModule', 'setClientOptions', 'setSearchTerm',
        'hydrateSearchTerm', 'clearSearchTerm', 'storeRecentSearch',
        'storeRecentAction', 'sendTrackingEventCallback',
        'startDisableTrackingCookieInterval',
        'addTrackBrowseUsingEmittedCioEvents',
        'addTrackSearchUsingEmittedCioEvents',
        'addTrackRecommendationsUsingEmittedCioEvents', 'trackUsage',
    ] ) {
        tracker[name] = noopfn;
    }
    // The sixteen a page reads back. Shapes are in the header.
    tracker.getSearchTerm = ( ) => '';
    tracker.getSearchTermCrossTab = ( ) => null;
    tracker.getTermFromUrls = ( ) => null;
    tracker.getConversionTerm = term => term || 'TERM_UNKNOWN';
    tracker.getRecentSearches = ( ) => [];
    tracker.getRecentActions = ( ) => [];
    tracker.getLastAction = ( ) => null;
    tracker.getLastSelectedItem = ( ) => null;
    tracker.getClientID = ( ) => '';
    tracker.getSessionID = ( ) => 1;
    tracker.isRecentSearch = ( ) => -1;
    tracker.cleanTerm = term =>
        term === null || term === undefined ? '' : String(term);
    tracker.onHasUserEvents = ( ) => Promise.resolve(true);
    tracker.checkDisableTrackingCookie = ( ) => true;
    tracker.getProductInsightsAgentViewStatusAndQuestions = ( ) =>
        ({ questions: [], inView: false });
    // Theirs is a closure over a session-storage array. This one holds
    // nothing and writes nothing, and answers the shape its two readers
    // take apart: getSearchInfo for { isNewSearch, term }, get for a list.
    tracker.urlStack = ( ) => ({
        restore: noopfn,
        save: noopfn,
        push: ( ) => [],
        pop: ( ) => undefined,
        get: ( ) => [],
        getSearchInfo: ( ) => ({ isNewSearch: false, term: null }),
    });
    // The 92nd member. Theirs is two assignments and no return, and a
    // page or a widget calling it must not land on undefined.
    tracker.initialize = ( ) => {
        tracker.canTrackAutocompleteSearch = true;
        tracker.canTrackAssistantSubmit = true;
    };
    // Statics off their constructor - onCapture and offCapture are both,
    // and are already on the object above. hasUserEvents is a promise
    // there, not a function, and a page may hold either.
    tracker.clearManagedListeners = noopfn;
    tracker.createUserEventPromise = ( ) => Promise.resolve(true);
    tracker.hasUserEvents = Promise.resolve(true);
    tracker.eventKeys = {};
    tracker.parsedPageForContent = {};
    w.ConstructorioTracker = tracker;
    // Their bundle's last line, and only if the page has nothing there -
    // a real autocomplete ui is not ours to replace.
    if ( w.ConstructorioAutocomplete === undefined ) {
        w.ConstructorioAutocomplete = {};
    }
    // See the header: their client's queue is waiting on this.
    const announce = ( ) => {
        let event;
        try {
            event = new w.CustomEvent('cio.beacon.loaded');
        } catch ( ex ) {
            try {
                event = doc.createEvent('CustomEvent');
                event.initCustomEvent('cio.beacon.loaded', false, false);
            } catch ( ex2 ) { return; }
        }
        try { w.dispatchEvent(event); } catch ( ex ) { }
    };
    try { setTimeout(announce, 0); } catch ( ex ) { }
    report();
})();
