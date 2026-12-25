/// datadome2.js
// Resource replacement for the DataDome client tag, js.datadome.co/tags.js
// (144195 bytes, version 5.13.3, md5 8dd8046ecd589747dbde1d0fa4b347a4, whose
// own banner calls it "a cyberfraud solution to detect bot activity").
// Hand-maintained, outside src/, not built into dist/ by tools/build.mjs.
// Ship as-is. NOT IN dist/: add this file's own raw URL to uBO's
// userResourcesLocation, and never as a filter list.
// THE NOTES ARE IN extra/datadome2.md - the build read, every global and
// event and where each came from, and what each decision traded.
// --
// WHY THERE ARE TWO. extra/datadome.js was derived from 5.12.0. This one was
// derived again from 5.13.3, read 2026-12-25 off dd.blackhawknetwork.com, and
// their defaults object was compared property by property: all 30, in their
// order, with their values, are unchanged, as are the twelve dd_* events and
// the four cookie names. So this is the same behaviour on a current read, not
// a new decision - the differences are the provenance above, the endpoint
// re-derivation in check() below, and the rules.
// --
// READ THIS FIRST, IT IS THE WHOLE SHAPE OF THE PROBLEM.
// This vendor is anti-bot, not analytics, and that makes it the same kind
// of resource as extra/perimeterx.js rather than the same kind as
// extra/tealium.js. Two consequences, both absolute:
//   NOTHING IS FAKED AND NO TOKEN IS FORGED. This answers their page-side
//   api and collects nothing. It does not sign anything, does not solve
//   anything, and does not try to look like a client that passed. A stub
//   that tried would be an evasion tool and this is not one.
//   NEVER BLOCK THE CHALLENGE. captcha-delivery.com and datado.me are
//   their two trusted origins - the list is theirs, from w.isTrustedOrigin
//   - and they serve the page a real visitor needs in order to get past a
//   block. Blocking either, or a served block page's own html, turns a
//   solvable challenge into a dead end for a person. Two hosts by name,
//   read off live block pages from three sites: ct.captcha-delivery.com
//   serves c.js, the challenge runtime, and geo.captcha-delivery.com is
//   the host their inline config names.
// WHICH SITES THIS IS SAFE ON, measured rather than assumed.
// A NAVIGATION BLOCK IS NOT AFFECTED. Their block page is self-contained
// server-served html - an inline var dd={ cid, hsh, t, s, e, host,
// cookie } plus one script from ct.captcha-delivery.com/c.js - and it
// does not reference tags.js at all. So the block, challenge and pass
// flow works with this resource in place, or with tags.js blocked
// outright. Checked on three sites; their block pages differ only in the
// ids.
// WHAT IS LOST IS THE MID-SESSION CHALLENGE: a background fetch that
// comes back 403 while the page is already open. That path lives
// entirely inside tags.js, which wraps fetch and XMLHttpRequest to
// notice it and renders the response itself. With the tag replaced the
// request simply fails and the page does whatever it does with a failed
// request. Their default ajaxListenerPath is
// [{ url: document.location.host }], so every same-host XHR is watched
// by default - this is the default configuration, not an exotic one -
// and whether it bites depends on whether a site answers 403 mid-session
// at all, rather than only at navigation.
// --
// THE RULES
//   ||js.datadome.co/tags.js$script,redirect=datadome2.js
// A tenant can serve the same file from its own host, and their endpoint
// derivation says so: check() reads document.currentScript.src and, when
// it is not on js.datadome.co, turns /tags.js into /js/ - so the
// collection endpoint becomes first-party too, which is the point of
// serving it that way. Three such hosts are known, and all three answer
// with the SAME BYTES as js.datadome.co - md5 8dd8046ecd589747dbde1d0fa4b347a4,
// 144195 bytes, version 5.13.3, no per-tenant customisation at all, across
// five hosts now. The
// tenant is named by window.ddjskey on the page, not in the file.
//   ||dd.g2.com/tags.js$script,redirect=datadome2.js
//   ||dd.reuters.com/tags.js$script,redirect=datadome2.js
//   ||dd.viator.com/tags.js$script,redirect=datadome2.js
//   ||dd.blackhawknetwork.com/tags.js$script,redirect=datadome2.js
// One line per host, named, with no generic /tags.js form - that filename
// is far too common to wildcard, and a redirect that misfires replaces
// somebody else's script.
// Their collection endpoint is a block, not a redirect, and it is not
// reachable from a challenge:
//   ||api-js.datadome.co/js$xhr
// A first-party host collects on its own /js/ path, so one of these per
// host goes with the line above it:
//   ||dd.g2.com/js$xhr
//   ||dd.blackhawknetwork.com/js$xhr
// A REDIRECT ON /js/ IS A MISTAKE, because someone made it. That path is the
// collection endpoint and it is POST-only JSON: measured 2026-12-25, GET
// answers HTTP 405 and POST answers 200 with
// {"status":400,"body":"Content-Length HTTP header can not be 0"}. Pointing
// redirect=datadome2.js at it hands their XHR a JavaScript file where a JSON
// verdict belongs. A plain block, typed $xhr, is the whole of what it wants.
// NOTE THE MISSING SLASH on the lines above, and keep it missing. A rule
// whose path ends in a slash just before its options is read as a REGEX when
// this file is subscribed as a filter list - the pattern then starts and ends
// with a slash - and the two pipes of a host anchor become, in a regex, an
// alternation with an empty branch, which matches every url there is. That
// happened and it blanked a page. A prefix match needs no trailing slash.
// tools/lint.mjs fails the build over it, and caught this very paragraph when
// it first quoted the bad form verbatim.
// --
// On Chromium a redirect naming a USER resource neither injects nor
// blocks, so pair it with a plain block there:
//   ||js.datadome.co/tags.js
// --
// THE DECISIONS, every one load-bearing. Reversing one needs the .md and
// field evidence, not a tidy-up.
//   The datadome cookie is left EXACTLY as found. It is where a passed
//   challenge lives, and clearing it costs a person their pass - the same
//   reason extra/perimeterx.js leaves _px3 alone. So is ddSession and
//   anything prefixed with it, because that is where the pass lives when
//   a tenant runs sessionByHeader.
//   What does go is the telemetry: datadome-det-a, datadome-det-d,
//   datadome-jstag-ch and the ddOriginalReferrer their tag keeps in
//   sessionStorage.
//   window.DataDomeJsTag is an EMPTY OBJECT, because theirs is. Their
//   bundle returns the registry object R and never puts a property on it,
//   so a page cannot be calling a method on it - everything goes in
//   through window.ddjskey and window.ddoptions and comes out through the
//   globals and the dd_* events below.
//   fetch and Request are NOT patched. Theirs wraps both to add a header
//   and to notice a blocked response; a replacement that wrapped them
//   would be standing between a page and its own traffic for no gain.
//   No request is made, nothing is fingerprinted, and no service worker
//   is registered.
//   The events go to WINDOW, with detail.context "tags", because that is
//   what their dispatchEvent does: window.dispatchEvent(new CustomEvent(
//   name, { detail: payload })) with payload.context set to "tags", and
//   neither bubbling nor cancelable. A page listening on document hears
//   nothing from theirs either.
//   Only dd_ready is dispatched, and only when the page asked for events.
//   The other eleven names describe things that did not happen.
//   The console line stays.
// --
// A blank line ends the resource, so none may appear below.
(function() {
    'use strict';
    const w = window;
    const doc = w.document;
    const NAME = 'datadome2';
    const VERSION = '1.0.0';
    // Their own version string, from the banner comment on their build.
    const TAG_VERSION = '5.13.3';
    let from = 'fresh';
    let taken = { storage: 0 };
    const report = took => {
        let where = '';
        try { where = String(w.location.href || ''); } catch ( ex ) { }
        try {
            if ( typeof console !== 'object' ) { return; }
            if ( typeof console.info !== 'function' ) { return; }
            console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' tag=' + TAG_VERSION +
                ' from=' + from +
                ' took=' + took +
                ' storage=' + taken.storage +
                (where !== '' ? ' on ' + where : '')
            );
        } catch ( ex ) {
        }
    };
    // A page element with id="DataDomeJsTag" would make that global a
    // node; nothing here is hung off one.
    const isBag = value => {
        if ( value === null || typeof value !== 'object' ) { return false; }
        try { if ( typeof value.nodeType === 'number' ) { return false; } }
        catch ( ex ) { return false; }
        return true;
    };
    // Theirs sets this once and reads it to know it has run, so the
    // second copy leaves the first standing.
    let processed;
    try { processed = w.dataDomeProcessed; } catch ( ex ) { }
    if ( processed ) {
        let mine = false;
        try { mine = w.dataDomeOptions !== null &&
            typeof w.dataDomeOptions === 'object' &&
            w.dataDomeOptions.consentRR === VERSION; } catch ( ex ) { }
        from = 'adopted';
        report(mine ? 'again' : 'theirs');
        return;
    }
    const started = Date.now();
/******************************************************************************/
    // NEVER WRITES document.cookie. Both of their cookies - datadome and
    // ddSession_<name> - are a person's pass, so there is nothing of theirs
    // to clear and no reason to hold the pen. That is the guarantee, and
    // the .md says why it is structural rather than an allow-list.
    // The pass can also be in LOCALSTORAGE: under ddCbh or ddSbh theirs
    // mirrors the cookie to localStorage under ddCookieSessionName. So the
    // two named below are the whole list, and it is named rather than
    // prefixed for that reason - a ddSession* or dd* sweep would take it.
    const STORED = [ 'ddOriginalReferrer', 'ddCookieCandidateDomain' ];
    const forget = ( ) => {
        const done = { storage: 0 };
        for ( const store of [ 'localStorage', 'sessionStorage' ] ) {
            let store_;
            try { store_ = w[store]; } catch ( ex ) { continue; }
            if ( store_ === null || store_ === undefined ) { continue; }
            for ( const name of STORED ) {
                let had = null;
                try { had = store_.getItem(name); } catch ( ex ) { continue; }
                if ( had === null ) { continue; }
                try { store_.removeItem(name); done.storage += 1; }
                catch ( ex ) { }
            }
        }
        return done;
    };
    taken = forget();
/******************************************************************************/
    // Their dispatchEvent: WINDOW, a CustomEvent, detail.context "tags",
    // and neither bubbling nor cancelable. A document listener hears
    // nothing from theirs either.
    // The two of their twelve that this file has any truthful occasion to
    // fire. All twelve names are in extra/datadome.md; shipping the other
    // ten here was data nothing read.
    const EVENTS = {
        ready: 'dd_ready',
        responseError: 'dd_response_error',
    };
    const fire = (name, detail) => {
        const payload = isBag(detail) ? detail : {};
        payload.context = 'tags';
        try {
            if ( typeof w.CustomEvent !== 'function' ) { return; }
            w.dispatchEvent(new w.CustomEvent(name, { detail: payload }));
        } catch ( ex ) {
        }
    };
    // Their check(): the endpoint comes off the tag's own src, so a
    // first-party host answers with its own /js/ path. Nothing fetches it.
    const endpointFrom = given => {
        if ( typeof given === 'string' && given !== '' ) { return given; }
        let src = 'https://js.datadome.co/';
        try {
            const mine = doc.currentScript;
            if ( mine !== null && mine !== undefined && mine.src ) {
                src = String(mine.src);
            }
        } catch ( ex ) {
        }
        if ( src.indexOf('https://js.datadome.co/') === 0 ) {
            return 'https://api-js.datadome.co/js/';
        }
        if ( src.indexOf('/tags.js') !== -1 ) {
            return src.replace('/tags.js', '/js/');
        }
        return src;
    };
    let host = '';
    try { host = String(doc.location.host || ''); } catch ( ex ) { }
    // Their H(), property for property and in their order, with their
    // values. profiling is their Profiling.DISABLED, which is 0.
    const defaults = ( ) => ({
        endpoint: 'https://api-js.datadome.co/js/',
        version: TAG_VERSION,
        ajaxListenerPath: [ { url: host } ],
        ajaxListenerPathExclusion: [ { url: 'https://www.google-analytics.com' } ],
        collectionPath: [ { url: '*' } ],
        collectionPathExclusion: null,
        collectionEnabled: true,
        customParam: null,
        exposeCaptchaFunction: false,
        abortAsyncOnChallengeDisplay: true,
        patternToRemoveFromReferrerUrl: null,
        eventsTrackingEnabled: true,
        overrideAbortFetch: true,
        ddResponsePage: 'origin',
        isSalesforce: false,
        disableAutoRefreshOnCaptchaPassed: false,
        enableTagEvents: false,
        withCredentials: false,
        overrideCookieDomain: false,
        dryRun: [],
        sessionByHeader: false,
        ddCookieSessionName: 'ddSession',
        enableServiceWorkerPlugin: false,
        deferSignals: false,
        replayAfterChallenge: false,
        enableCookieDomainFallback: false,
        readResponseHeadersByName: false,
        challengeLanguage: null,
        challengeRoot: null,
        profiling: 0,
    });
    const options = defaults();
    // What a page may SET, which is NOT the list the options carry: 31
    // names, four stored under another. See the .md.
    const TAKEN = [
        'abortAsyncOnChallengeDisplay', 'ajaxListenerPath',
        'ajaxListenerPathExclusion', 'challengeLanguage', 'challengeRoot',
        'collectionPath', 'collectionPathExclusion', 'customParam',
        'debug', 'deferSignals', 'disableAutoRefreshOnCaptchaPassed',
        'dryRun', 'enableCookieDomainFallback', 'enableServiceWorkerPlugin',
        'enableTagEvents', 'endpoint', 'eventsTrackingEnabled',
        'exposeCaptchaFunction', 'overrideAbortFetch', 'overrideCookieDomain',
        'patternToRemoveFromReferrerUrl', 'profiling',
        'readResponseHeadersByName', 'replayAfterChallenge',
        'sessionByHeader', 'testingMode', 'withCredentials',
    ];
    // Their four renamed ones. cookieName is handled below, separately,
    // because theirs PREFIXES it rather than aliasing it. Their lines are
    // quoted in the .md.
    const ALIASED = {
        abortAsyncOnCaptchaDisplay: 'abortAsyncOnChallengeDisplay',
        responsePage: 'ddResponsePage',
        sfcc: 'isSalesforce',
    };
    // collectionEnabled and version are NOT page-settable.
    const configure = given => {
        if ( isBag(given) === false ) { return; }
        // null != t.x is their test, so false, 0 and '' are all taken and
        // only null and undefined are skipped.
        const offered = name => {
            let value;
            try { value = given[name]; } catch ( ex ) { return undefined; }
            return value === null ? undefined : value;
        };
        for ( const name of TAKEN ) {
            const value = offered(name);
            if ( value === undefined ) { continue; }
            options[name] = value;
        }
        for ( const name of Object.keys(ALIASED) ) {
            const value = offered(name);
            if ( value === undefined ) { continue; }
            options[ALIASED[name]] = value;
        }
        const named = offered('cookieName');
        if ( named !== undefined && named !== '' ) {
            options.ddCookieSessionName = 'ddSession_' + named;
        }
        // Theirs drops ajaxListenerPath entirely when the page is a
        // captcha page, which ddCaptchaOptions is the marker for.
        try {
            if ( given.ajaxListenerPath === undefined &&
                w.ddCaptchaOptions !== null &&
                w.ddCaptchaOptions !== undefined )
            {
                options.ajaxListenerPath = null;
            }
        } catch ( ex ) {
        }
    };
    let asked;
    try { asked = w.ddoptions; } catch ( ex ) { }
    configure(asked);
    // Derived once, here, not inside configure() as well - two paths for
    // one job, which a sweep caught. See the .md.
    if ( options.endpoint === 'https://api-js.datadome.co/js/' ) {
        options.endpoint = endpointFrom(undefined);
    }
    // Ours, so a second copy of this file can tell itself from their tag.
    options.consentRR = VERSION;
    // Their check stays callable: a page that reconfigures after load
    // calls it, and theirs leaves it on the object.
    // Theirs RE-DERIVES the endpoint here, not only on load:
    //   this.endpoint = (t = ...).endpoint || (currentScript ? ... : default)
    // so a page calling check() after load gets it recomputed, and with
    // currentScript gone by then that is their generic host. Matching it costs
    // nothing, because nothing here fetches either way.
    options.check = function(given) {
        configure(given);
        let named;
        try {
            if ( isBag(given) && typeof given.endpoint === 'string' ) {
                named = given.endpoint;
            }
        } catch ( ex ) {
        }
        try { this.endpoint = endpointFrom(named); } catch ( ex ) { }
        return this;
    };
/******************************************************************************/
    try { w.dataDomeOptions = options; } catch ( ex ) { }
    // Theirs returns its module registry and never puts a member on it, so
    // an empty object is the whole of that global. See the header.
    try {
        if ( isBag(w.DataDomeJsTag) === false ) { w.DataDomeJsTag = {}; }
    } catch ( ex ) {
    }
    // The flags their own code sets and a page can read. Nothing was
    // displayed, nothing was connected, and nothing was skipped because
    // nothing was going to be sent.
    const flags = {
        dataDomeProcessed: true,
        DataDomeCaptchaDisplayed: false,
        DataDomeResponseDisplayed: false,
        DataDomeServiceWorkerConnected: false,
        dataDomeUnpartitionedCookieCleanupExecuted: true,
        ddSbh: false,
        ddShouldSkipFingerPrintReq: true,
    };
    for ( const name of Object.keys(flags) ) {
        try {
            if ( w[name] === undefined ) { w[name] = flags[name]; }
        } catch ( ex ) {
        }
    }
    // Only when the page asked, and both names get the one function, as
    // theirs does. It renders NOTHING - a challenge comes from their
    // trusted origins - so it answers false rather than undefined, which a
    // page testing the return would read as success.
    if ( options.exposeCaptchaFunction === true ) {
        const refuse = function(response) {
            fire(EVENTS.responseError, { reason: 'no-tag' });
            return false;
        };
        try {
            if ( w.displayDataDomeCaptchaPage === undefined ) {
                w.displayDataDomeCaptchaPage = refuse;
            }
            if ( w.displayDataDomeResponsePage === undefined ) {
                w.displayDataDomeResponsePage = refuse;
            }
        } catch ( ex ) {
        }
    }
    // Theirs ends its bootstrap on this, and only with events enabled.
    // The other eleven names are for things that did not happen here.
    if ( options.enableTagEvents === true ) {
        fire(EVENTS.ready, {});
    }
    report(String(Date.now() - started) + 'ms');
})();
