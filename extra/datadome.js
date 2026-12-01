/// datadome.js
// Resource replacement for the DataDome client tag, js.datadome.co/tags.js
// (149075 bytes, version 5.12.0, whose own banner calls it "a cyberfraud
// solution to detect bot activity"). Hand-maintained, outside src/, not
// built into dist/ by tools/build.mjs. Ship as-is.
// THE NOTES ARE IN extra/datadome.md - the build read, every global and
// event and where each came from, and what each decision traded.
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
//   solvable challenge into a dead end for a person.
// And the trade this file cannot pay off, which belongs in any list that
// carries the rule: tags.js is also the thing that renders an in-page
// challenge when a background fetch comes back blocked. Replacing it means
// that no longer happens. A top-level navigation block still works,
// because that page is served as html by their edge, but a site that
// challenges users mid-session is a site to leave alone.
// --
// THE RULES
//   ||js.datadome.co/tags.js$script,redirect=datadome.js
// A tenant can serve the same file from its own host, and their endpoint
// derivation says so: check() reads document.currentScript.src and, when
// it is not on js.datadome.co, turns /tags.js into /js/ - so the
// collection endpoint becomes first-party too, which is the point of
// serving it that way. Three such hosts are known, and all three answer
// with the SAME BYTES as js.datadome.co - md5 c13de52315740bfce75b2f411cf3e985,
// 149075 bytes, version 5.12.0, no per-tenant customisation at all. The
// tenant is named by window.ddjskey on the page, not in the file.
//   ||dd.g2.com/tags.js$script,redirect=datadome.js
//   ||dd.reuters.com/tags.js$script,redirect=datadome.js
//   ||dd.viator.com/tags.js$script,redirect=datadome.js
// One line per host, named, with no generic /tags.js form - that filename
// is far too common to wildcard, and a redirect that misfires replaces
// somebody else's script.
// Their collection endpoint is a block, not a redirect, and it is not
// reachable from a challenge:
//   ||api-js.datadome.co/js/$xhr
// A first-party host collects on its own /js/ path, so one of these per
// host goes with the line above it:
//   ||dd.g2.com/js/$xhr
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
    const NAME = 'datadome';
    const VERSION = '1.0.0';
    // Their own version string, from the banner comment on their build.
    const TAG_VERSION = '5.12.0';
    const noopfn = ( ) => { };
    let from = 'fresh';
    let taken = { cleared: 0, storage: 0 };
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
                ' cleared=' + taken.cleared +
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
    // Theirs sets this once and reads it to know it has run. If it is
    // there, something already stood up - theirs or an earlier copy of
    // this - and the second copy leaves the first standing.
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
    // Their records, NAMED one by one and never matched by prefix. That
    // is the whole protection for a person's pass: a datadome* sweep would
    // take the datadome cookie itself, which is where a solved challenge
    // lives, and a ddSession* sweep would take it under sessionByHeader.
    // There is deliberately no second guard beside this list - one was
    // written, and the sweep showed it was dead code, because an explicit
    // list already cannot name what is not in it.
    const MINE = [ 'datadome-det-a', 'datadome-det-d', 'datadome-jstag-ch',
        'ddCookieCandidateDomain' ];
    const STORED = [ 'ddOriginalReferrer' ];
    const theirs = name => MINE.indexOf(name) !== -1;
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
            for ( const name of STORED ) {
                let had = null;
                try { had = store_.getItem(name); } catch ( ex ) { continue; }
                if ( had === null ) { continue; }
                try { store_.removeItem(name); done.storage += 1; }
                catch ( ex ) { }
            }
        }
        let cookie = '';
        try { cookie = String(doc.cookie || ''); } catch ( ex ) { return done; }
        if ( cookie === '' ) { return done; }
        const found = [];
        for ( const part of cookie.split(';') ) {
            const at = part.indexOf('=');
            const name = (at === -1 ? part : part.slice(0, at)).trim();
            if ( theirs(name) ) { found.push(name); }
        }
        if ( found.length === 0 ) { return done; }
        const where = suffixes();
        for ( const name of found ) {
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
    // Their dispatchEvent, which a page's listener is shaped around:
    // window, a CustomEvent, detail carrying context "tags", and neither
    // bubbling nor cancelable.
    const EVENTS = {
        ready: 'dd_ready',
        posting: 'dd_post',
        posted: 'dd_post_done',
        blocked: 'dd_blocked',
        responseDisplayed: 'dd_response_displayed',
        responseError: 'dd_response_error',
        responsePassed: 'dd_response_passed',
        responseUnload: 'dd_response_unload',
        captchaDisplayed: 'dd_captcha_displayed',
        captchaError: 'dd_captcha_error',
        captchaPassed: 'dd_captcha_passed',
        replayRequest: 'dd_replay_request',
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
    // first-party host answers with its own /js/ path rather than theirs.
    // Nothing here fetches it; a page that reads the value gets what
    // theirs would have put there.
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
    // What a page may SET, which is not the same list as what the options
    // CARRY - theirs reads 31 names in check() and four of them are stored
    // under another name. A loop over the fields this object already has
    // would drop all six of the ones that differ, which is what it did.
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
    // Their four, each with the line of check() that renames it. cookieName
    // is NOT a plain alias - it is prefixed, and that prefix is the reason
    // the clearing above spares anything starting ddSession.
    //   null!=t.abortAsyncOnCaptchaDisplay&&(this.abortAsyncOnChallengeDisplay=...)
    //   null!=t.cookieName)&&""!=t.cookieName&&(this.ddCookieSessionName="ddSession_"+t.cookieName)
    //   null!=t.responsePage&&(this.ddResponsePage=t.responsePage)
    //   null!=t.sfcc&&(this.isSalesforce=t.sfcc)
    const ALIASED = {
        abortAsyncOnCaptchaDisplay: 'abortAsyncOnChallengeDisplay',
        responsePage: 'ddResponsePage',
        sfcc: 'isSalesforce',
    };
    // collectionEnabled and version are NOT page-settable: theirs derives
    // the first from whether the page url matches collectionPath, and the
    // second is the tag's own.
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
    // Derived once, here, and not inside configure() as well: the page's
    // own value arrives through the loop above, and this fires only when
    // it is still the default. Theirs derives inside check(), so a page
    // that reconfigures after load keeps the endpoint it already has
    // rather than having it recomputed - the one place this is simpler
    // than theirs, and nothing fetches it either way.
    if ( options.endpoint === 'https://api-js.datadome.co/js/' ) {
        options.endpoint = endpointFrom(undefined);
    }
    // Ours, so a second copy of this file can tell itself from their tag.
    options.consentRR = VERSION;
    // Their check stays callable: a page that reconfigures after load
    // calls it, and theirs leaves it on the object.
    options.check = function(given) { configure(given); return this; };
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
    // Only when the page asked, exactly as theirs gates it on
    // exposeCaptchaFunction - and both of their names get the one
    // function, because theirs assigns the same value to both.
    // It renders NOTHING: a challenge comes from their trusted origins and
    // is not something a replacement can stand in for. It answers false so
    // a page testing the return learns that nothing was shown, and fires
    // their own responseError, which is the truthful event.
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
