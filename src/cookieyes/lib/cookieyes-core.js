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

    Shared implementation for cookieyes-reject.js and
    cookieyes-reject-unblock.js.

    CookieYes, from cdn-cookieyes.com/client_data/<id>/script.js. Measured by
    booting that file and their banner.js on TWO tenants - fontsquirrel.com
    and domaintools.com - which agree on everything below and differ in two
    ways worth writing down.

    WHAT THE TWO TENANTS AGREE ON: the same six categories with the same
    isNecessary flags, the same cookie name and pair order, a consentid minted
    on the first visit either way, the same sendBeacon to log.cookieyes.com on
    load, and script.js requesting nothing but banner.js.

    THE CATEGORIES ARE A TENANT'S OWN, though, which four more tenants in
    December 2026 showed: domaintools.com and fontspace.com carry those six,
    prezi.com four - necessary, functional, analytics, advertisement, with
    functional defaulting to yes - and zamzar.com two, necessary and
    analytics. The list is in the file being replaced, so this writes all six
    the first two carry, every one but necessary as no. A tenant with fewer
    gets a category or two it never asks about, each a refusal, and readers
    look a category up by name. One defaulting to yes is no difference:
    their own reject-all writes no for it, as this does.

    WHERE THEY DIFFER:

      _rootDomain   "www.fontsquirrel.com" on one and "" on the other, which
                    is why the record here is written host-only AS WELL as on
                    each domain above: an empty one makes their own cookie
                    host-only, since the browser drops a domain attribute it
                    cannot use.

      the IAB layer  one carries the TCF stub and the __tcfapiLocator frame,
                    the other carries neither - so whether a tenant is
                    IAB-enabled is configuration, and it is in the file being
                    replaced. The refusal is installed either way. On a tenant
                    that had no CMP that is more than the file did, and it is
                    deliberate: a vendor that asks is told no, which is never
                    weaker than no answer at all, and a page that waits on
                    __tcfapi gets an answer rather than stalling. The console
                    line says tcf=refused so it is visible.

    THE NEWER DEPLOYMENT SPLITS THE CONFIGURATION OUT into more files -
    client_data/<id>/<random>.json, the banner targeting rules, and
    client_data/<id>/config/<banner>.json, the banner itself - and both are
    fetched by banner.js, not by script.js. So replacing script.js still takes
    all of it: two files of about 26KB each, measured on domaintools.com in
    December 2026, and the JSON nobody asks for.

    THEIR HELPERS HANG OFF window.cookieyes. script.js opens with
    window.cookieyes = window.cookieyes || {} and puts all fourteen there -
    _ckyStore, _ckyGetFromStore, _ckySetInStore and the rest - with the
    record itself in a Map, _ckyConsentStore. They are put there here, and
    on the window as well, where this file has always put them.

    THEIR banner.js WORKS AT DOMContentLoaded, or at once where the document
    is already parsed, and fires its events only after its configuration has
    come down - so a page's listener in the body, or one attached in its own
    ready handler, is in time to hear them. Fired from here at document_start
    they reached nobody, so they wait for a task after DOMContentLoaded.

    GOOGLE CONSENT MODE AND MICROSOFT UET are told on every load, where the
    page has a data layer:

        s("consent", "update", {ad_storage: t, ad_user_data: t,
            ad_personalization: t, analytics_storage: i("analytics"),
            functionality_storage: e, personalization_storage: e,
            security_storage: "granted"}), s({event: "cookie_consent_update"})

    with e the functional category and t the advertisement one, into
    window[ckySettings.dataLayerName || "dataLayer"] where that is an array,
    and window.uetq.push("consent", "update", {ad_storage: t}). Each is a
    tenant's own setting, compiled into its banner.js or left out: of 16
    tenants with a banner, 14 push consent mode and 5 tell UET (with
    Clarity's consentv2 on a click); factorydirectcraft.com tells UET
    and not consent mode, and rotowire.com neither. Which a tenant has cannot
    be seen from outside, so both are told here on every page - on one
    without them, a denied update nothing reads, or one in a window.uetq
    nothing reads. The same pushes go in here, each value off the record -
    so denied, in both modes, as the TCF answer is.

    TWO STUBS ARE SERVED AT THE SAME URL in place of their loader: 15KB of
    browser polyfills ending in console.log("Pageview limit exceeded: Banner
    disabled") where a site's plan is over its quota, or console.log("Banner
    disabled") where its owner switched the banner off. Neither has a banner,
    a blocker, a record or a request for banner.js - the page has no CMP at
    all. The rule still takes it, so there this does more than theirs: the
    refusal is stored and answered, as on a tenant without their IAB build,
    because a stored no is never weaker than no answer. Their developer_id set is left out: it is
    CookieYes's own Google partner id.

    ONE FILE IS THE WHOLE INSTALL. script.js carries the IAB TCF stub, their
    auto-blocker, their per-tenant configuration AND the request for
    banner.js, so replacing it means banner.js is never asked for either -
    nor their 917KB common/iab-gvl-v3.json.

    IT IS DOMAIN-LOCKED, which is worth knowing before testing one: the
    registered domain is inlined in the file and compared against
    location.hostname by suffix, and a mismatch THROWS -

        registeredDomain: "www.fontsquirrel.com"

    - so booting a tenant's loader anywhere else gets "Looks like your
    website URL has changed" and nothing else. Nothing here checks a domain.

    THEIR RECORD is one cookie, cookieyes-consent, of comma-separated pairs,
    measured on a first visit:

        consentid:c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFNZlZVcGV3Y2c,consent:,
        action:,necessary:,functional:,analytics:,performance:,
        advertisement:,other:

    Six categories, each yes or no; consent is the decision, action is
    whether the visitor answered. Their own reject-all leaves necessary yes
    and the rest no, with consent no and action yes.

    THE consentid IS NOT MINTED HERE. Theirs is 32 random characters base64'd
    by _ckyRandomString, and an id this repo invented would be an id of its
    own making in a page's analytics. One already in the cookie is kept, and
    otherwise it is empty - which getCkyConsent reports as "", the same as
    theirs does before their own code has run.

    THEIR EVENTS GO TO THE DOCUMENT, through one dispatcher:

        function C(e, t) {
            const n = new CustomEvent(e, {detail: t});
            document.dispatchEvent(n);
        }

    cookieyes_banner_load carries getCkyConsent(), and
    cookieyes_consent_update carries {accepted: [slug], rejected: [slug]}.

    THEIR BLOCKER IS IN THE FILE BEING REPLACED, and that is a trade worth
    stating. script.js patches document.createElement so a script whose src
    matches their provider list has its type flipped to javascript/blocked,
    and _ckyIsCategoryToBeBlocked treats an EMPTY store as blocked for every
    category that is not necessary - their default-deny. With the file
    replaced that machinery is gone, and uBlock Origin is what blocks. What
    their WordPress plugin parked in the markup - type="text/plain" with
    data-cookieyes="cookieyes-analytics" - stays parked either way, because
    nothing here turns it back on.

    CCPA, GPC AND DNT, measured on both tenants' banner.js, because the record
    this file writes has to mean the right thing under either law.

    THEIR DEFAULT STATE, which is the function a first visit lands in:

        _ckySetInStore("consent", activeLaw === "ccpa" && shouldFollowGPC
            ? "yes" : "no");
        for (const cat of _ckyStore._categories) {
            let s = "yes";
            if ( (activeLaw === "gdpr" && !cat.isNecessary
                      && !cat.defaultConsent.gdpr)
                || (activeLaw === "ccpa" && optedOut
                      && !cat.defaultConsent.ccpa) ) { s = "no"; }
            _ckySetInStore(cat.slug, s);
        }

    Under GDPR a category is no unless it is necessary, which is exactly the
    record written here - their own default confirms it. Under CCPA the
    categories START as yes and the consent token INVERTS: "yes" there means
    the visitor opted out, which is why their opt-out checkbox is pre-checked
    when consent is yes or GPC is set.

    So the consent token is the one ambiguous field, and every CATEGORY being
    no is not ambiguous at all - it reads as refused under either law. This
    reports activeLaw gdpr, under which its own token is the protective one
    and the whole record is consistent; the tenant's real law is in the file
    being replaced, and claiming ccpa would mean writing yes in a field a
    gdpr reader takes as consent.

    GPC IS READ AND REPORTED. Their script.js seeds
    _ckyStore._gpcStatus = !!navigator.globalPrivacyControl, and their
    banner.js re-reads it and computes
    shouldFollowGPC = respectGPC && _gpcStatus, where respectGPC is a
    tenant's setting. Both are kept here, with respectGPC true - the
    privacy-forward default of the two - and the console line says whether
    the browser sent one. Nothing about the refusal changes with it: a
    refusal already says what GPC asks for.

    THEIR DNT CHECK CANNOT FIRE, and this does not copy it. Their un-parking
    routine opens with

        if (1 === navigator.doNotTrack) return;

    which is a strict comparison against a NUMBER where the DOM gives the
    string "1", so the guard never holds and DNT reaches nothing. The intent
    is plain - do not free parked tags for a visitor who asked not to be
    tracked - and reject frees nothing anyway, so the intent is met without
    reproducing dead code.

    NOT DONE HERE, deliberately:

      no banner          nothing is built, and their placeholder markup is
                         left as the page wrote it.
      no log             theirs sends a sendBeacon to
                         log.cookieyes.com/api/v1/log on load, BEFORE any
                         decision, carrying a consent session id and the
                         banner id. It is a page view reported to a third
                         party and it is most of the reason to replace the
                         file.
      no cookie purge    theirs deletes the cookies it lists per category -
                         _ga, lidc, demdex and the rest - but that list is
                         per tenant and inlined in the replaced file, so it
                         cannot be known from outside. uBlock Origin blocks
                         the requests that would set them in the first place.

*/

// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js

// For this family's own IAB libs, which answer framed vendors: an include
// is taken once per resource, so it comes in here for all of them.
// @include ../../shared/lib/relay.js
// @include ../../shared/lib/wpconsent.js

function consentRRCookieYes(mode, installTcf) {
    const w = window;
    const doc = w.document;
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    const NAME = 'cookieyes-' + mode;
    // reject-unblock refuses exactly as reject does, and still lets the
    // parked tags go: un-parking one claims no consent, and uBlock Origin
    // still blocks whatever it then asks for.
    const reviveAll = mode === 'reject-unblock';

    const COOKIE = 'cookieyes-consent';
    // The six in the _categories array of the first tenants sampled:
    // necessary carries isNecessary true and a default consent of true under
    // both gdpr and ccpa, and the other five default to false under both. A
    // tenant's own list can be shorter - see above.
    const CATEGORIES = [
        'necessary', 'functional', 'analytics', 'performance',
        'advertisement', 'other',
    ];

    const noopfn = function() {
    }.bind();
    const noopstrfn = function() {
        return '';
    }.bind();
    const noopfalsefn = function() {
        return false;
    }.bind();

    // A page's ids are named properties of the window. One element with the
    // id is what theirs adopts too; two are a collection, and an API hung on
    // that throws on the first name an element there already holds.
    const collection = v => v instanceof w.HTMLCollection;
    const standing = typeof w.cookieyes === 'object' && w.cookieyes !== null &&
        collection(w.cookieyes) === false
        ? w.cookieyes
        : null;
    if ( standing !== null && standing.consentRR !== undefined ) { return; }

    // A WordPress site connected to their web app prints their wca.js too,
    // which passes getCkyConsent to the WP Consent API - where this mode's
    // every-category-on would be stored and sent as consent.
    if ( reviveAll ) {
        try {
            consentRRWpConsentGuard(w);
        } catch ( ex ) {
        }
    }

    /**************************************************************************/

    const readCookie = name => {
        const prefix = name + '=';
        for ( const pair of String(doc.cookie || '').split(';') ) {
            let text = pair;
            while ( text.charAt(0) === ' ' ) { text = text.substring(1); }
            if ( text.indexOf(prefix) === 0 ) {
                // A stray % must not stop the refusal from going in.
                try {
                    return decodeURIComponent(text.substring(prefix.length));
                } catch ( ex ) {
                    return text.substring(prefix.length);
                }
            }
        }
        return '';
    };

    // Their own pairs, parsed the way their _ckyGetCookieMap does: comma
    // separated, each a key and a value either side of the first colon.
    const parse = text => {
        const out = {};
        for ( const pair of String(text || '').split(',') ) {
            const at = pair.indexOf(':');
            if ( at === -1 ) { continue; }
            out[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
        }
        return out;
    };

    const store = parse(readCookie(COOKIE));
    // Whether a decision was already stored before this ran - theirs reads
    // the same field, and any value counts, "no" included (their no-banner
    // path writes that). It decides whether a load tells the page a choice.
    const decidedBefore = typeof store.action === 'string' && store.action !== '';

    // Theirs mints 32 random characters here. An id invented by this repo
    // would be an id of its own making, so one already stored is kept and
    // nothing new is made - in their form only, base64: it goes back into
    // the cookie as read, decoded, and a ; there ended the value before the
    // refusal, a , put pairs of its own ahead of it.
    const consentId = typeof store.consentid === 'string' &&
        /^[A-Za-z0-9+/=_-]*$/.test(store.consentid)
        ? store.consentid
        : '';

    const compose = ( ) => {
        const parts = [
            'consentid:' + consentId,
            'consent:no',
            'action:yes',
        ];
        for ( const slug of CATEGORIES ) {
            parts.push(slug + ':' + (slug === 'necessary' ? 'yes' : 'no'));
        }
        return parts.join(',');
    };

    // Every scope a stored yes could be sitting in. Theirs is written with
    // domain=_ckyStore._rootDomain, which is per-tenant configuration INSIDE
    // the file being replaced - "www.fontsquirrel.com" on the one sampled, a
    // registrable domain on another - so it cannot be known from outside. And
    // the two readers disagree on which duplicate wins: their own
    // _ckyGetCookieMap assigns over the map as it goes, so the LAST wins,
    // while a first-match read takes the first. A refusal written to only one
    // scope could therefore be shadowed by an acceptance in another. Writing
    // it to all of them leaves every reader, either way round, with a no.
    // The empty scope is the host-only write, and it is not redundant: a
    // browser keys a cookie on its host-only flag as well as its name and
    // domain, so a host-only yes and a domain refusal can sit side by side.
    // jsdom's jar collapses the two, which is why the test for this watches
    // the write rather than the jar.
    const scopes = ( ) => {
        const out = [ '' ];
        const host = String(w.location.hostname || '');
        if ( /^[0-9.]+$/.test(host) || host.indexOf('.') === -1 ) { return out; }
        const labels = host.split('.');
        for ( let at = 0; at < labels.length - 1; at += 1 ) {
            out.push(labels.slice(at).join('.'));
        }
        return out;
    };

    // Their own attributes, from their _ckySetCookie: path, their expiry in
    // days, SameSite Strict unless a tenant turned iframe support on, and
    // secure. Theirs adds secure unconditionally, which on an http page means
    // the browser drops the cookie and no decision is recorded at all - so it
    // is added where it can hold.
    const put = (name, value) => {
        // Their own default, and the only value available: a tenant's
        // scriptExpiry comes down with the banner configuration inside the
        // file being replaced, and there is no page-side way to set it - so
        // reading it back off the store this file put up would be reading
        // this file's own constant through two more lines.
        const days = 365;
        let sameSite = 'Strict';
        try {
            if ( w.ckySettings && w.ckySettings.iframeSupport ) {
                sameSite = 'None';
            }
        } catch ( ex ) {
        }
        const https = String(w.location.protocol) === 'https:';
        if ( sameSite === 'None' && https === false ) { sameSite = 'Strict'; }
        for ( const domain of scopes() ) {
            try {
                doc.cookie = name + '=' + value +
                    // expires, as theirs writes it, not max-age.
                    '; expires=' +
                    new Date(Date.now() + days * 86400000).toUTCString() +
                    '; path=/' +
                    (domain !== '' ? '; domain=' + domain : '') +
                    '; SameSite=' + sameSite +
                    (https ? '; secure' : '');
            } catch ( ex ) {
            }
        }
    };

    const write = ( ) => {
        for ( const slug of CATEGORIES ) {
            store[slug] = slug === 'necessary' ? 'yes' : 'no';
        }
        store.consent = 'no';
        store.action = 'yes';
        store.consentid = consentId;
        put(COOKIE, compose());
    };

    // Their IAB build keeps its TC string in a cookie of its own, euconsent,
    // as the string, a comma, and their encoding of Google's additional
    // consent string:
    //
    //     e._ckySetCookie("euconsent", tcStringValue + "," +
    //         e._ckyEncodeACString(e._addtlConsent || ""), scriptExpiry)
    //
    // and their encoding of an empty one is empty. Where one is already
    // there - an IAB tenant, and a decision stored - it carries whatever the
    // visitor chose before, which may be acceptance, beside a __tcfapi that
    // now refuses. So it is rewritten to the refusal, as theirs stores one.
    // Where none is, none is made: a tenant without their IAB build never
    // writes it, and which build a tenant has is in the file being replaced.
    const IAB_COOKIE = 'euconsent';
    let euconsent = 'none';
    const rewriteIab = tcString => {
        if ( typeof tcString !== 'string' || tcString === '' ) { return; }
        if ( readCookie(IAB_COOKIE) === '' ) { return; }
        const value = tcString + ',';
        put(IAB_COOKIE, value);
        ckyStore._prevTCString = tcString;
        ckyStore._prevGoogleACMString = '';
        euconsent = readCookie(IAB_COOKIE) === value ? 'rewritten' : 'refused';
    };

    /**************************************************************************/

    // Their dispatcher, which is one function and goes to the document.
    let events = 0;
    const fire = (name, detail) => {
        try {
            doc.dispatchEvent(new w.CustomEvent(name, { detail: detail }));
            events += 1;
        } catch ( ex ) {
        }
    };

    // What getCkyConsent answers. reject-unblock reports every category on,
    // which is the same split this repo's other unblock resources make: the
    // record says no, the page's own scripts are told yes, and uBlock Origin
    // decides what any of them may fetch.
    const reported = slug => reviveAll || slug === 'necessary';

    const consentState = ( ) => {
        const categories = {};
        for ( const slug of CATEGORIES ) { categories[slug] = reported(slug); }
        return {
            activeLaw: 'gdpr',
            categories: categories,
            isUserActionCompleted: true,
            consentID: consentId,
            languageCode: '',
        };
    };

    /**************************************************************************/

    // Their parked markup: their WordPress plugin writes type="text/plain"
    // with data-cookieyes="cookieyes-<category>", and their blocker uses
    // javascript/blocked at runtime. A type alone does not run a script that
    // is already in the document, so it is replaced by a copy, which is what
    // their own un-parking does.
    //
    // SCRIPTS ONLY, and that is not an omission. An iframe is never parked in
    // the markup: their blocker handles one at runtime by inserting a sized
    // video-placeholder div - with the YouTube thumbnail where the src is a
    // YouTube url - and takes the iframe out, keeping it in _backupNodes.
    // Neither data-src nor any data-cky-src appears anywhere in their files.
    // With their script replaced that blocker never runs, so an iframe is
    // simply an iframe and uBlock Origin decides what it may fetch; there is
    // nothing moved aside for this to put back.
    // Only what THEY parked: their attribute, or the type their own blocker
    // writes at runtime. A bare type="text/plain" script is not necessarily
    // theirs - a template or another CMP parks the same way - and freeing one
    // on a guess would be this resource running code nobody asked it to.
    const PARKED = 'script[data-cookieyes],' +
        'script[type="javascript/blocked"]';
    const DEAD = [ 'text/plain', 'javascript/blocked' ];

    let revived = 0;
    const revive = added => {
        if ( reviveAll === false ) { return 0; }
        let freed = 0;
        let nodes = [];
        try {
            nodes = consentRRDeferredFind(doc, added, PARKED);
        } catch ( ex ) {
            return 0;
        }
        for ( const node of nodes ) {
            try {
                const type = String(node.getAttribute('type') || '')
                    .toLowerCase();
                // Untyped, it ran when the parser met it - nothing of theirs
                // took it out - and a copy would run it a second time.
                if ( DEAD.includes(type) === false ) { continue; }
                // The src the copy takes: a data: one is code this origin
                // runs, and a javascript: one never a real tag. Left parked.
                if ( node.hasAttribute('src') &&
                    consentRRFreeable(node.getAttribute('src'), node) === false )
                {
                    continue;
                }
                const copy = doc.createElement('script');
                for ( const attribute of Array.from(node.attributes) ) {
                    if ( attribute.name === 'type' ) { continue; }
                    copy.setAttribute(attribute.name, attribute.value);
                }
                copy.type = 'text/javascript';
                // Off the element: the browser empties the attribute once
                // parsed, and a CSP that asks for one refuses the copy.
                const nonce = node.nonce || node.getAttribute('nonce') || '';
                if ( nonce !== '' ) { copy.setAttribute('nonce', nonce); }
                if ( node.src === '' && node.textContent !== '' ) {
                    copy.textContent = node.textContent;
                }
                node.parentNode.insertBefore(copy, node);
                node.parentNode.removeChild(node);
                revived += 1;
                freed += 1;
            } catch ( ex ) {
            }
        }
        return freed;
    };

    /**************************************************************************/

    // Their internal store, by the names their own code and a tenant's
    // markup reach for. _providersToBlock is empty because the list is per
    // tenant and inlined in the file being replaced - and with their blocker
    // gone there is nothing here for it to drive.
    // What the browser is asking for, read where their own script.js reads
    // it. A refusal already says what GPC asks for, so nothing here turns on
    // it - it is reported, and their own field is filled in.
    let gpc = false;
    try {
        gpc = w.navigator.globalPrivacyControl === true;
    } catch ( ex ) {
    }

    const ckyStore = {
        _backupNodes: [],
        _categories: CATEGORIES.map(slug => ({
            slug: slug,
            isNecessary: slug === 'necessary',
            defaultConsent: {
                gdpr: slug === 'necessary',
                ccpa: slug === 'necessary',
            },
            cookies: [],
        })),
        _providersToBlock: [],
        _bannerConfig: {
            // gdpr, because the record written here is unambiguous and
            // protective under it. See the note above on the consent token
            // inverting under ccpa.
            activeLaw: 'gdpr',
            // Theirs is respectGPC && _gpcStatus, where respectGPC is the
            // tenant's setting - true here, the privacy-forward one of the
            // two it can be.
            respectGPC: true,
            shouldFollowGPC: gpc,
            scriptExpiry: 365,
            placeHolder: { status: false, styles: {} },
        },
        _language: { _active: '', _default: '' },
        _bannerDisplayState: 'hidden',
        _isPreview: false,
        // Seeded in their script.js, from the same place.
        _gpcStatus: gpc,
        _resetConsentID: false,
        _bannerAttached: false,
        _prevTCString: '',
        _prevGoogleACMString: '',
        _consent: store,
    };

    // Their record in their own shape: a Map, in the cookie's pair order.
    const consentMap = new Map();
    const fillMap = ( ) => {
        consentMap.clear();
        for ( const key of [ 'consentid', 'consent', 'action', ...CATEGORIES ] ) {
            consentMap.set(key, String(store[key] || ''));
        }
    };

    const getFromStore = key => consentMap.get(String(key)) || '';

    // Theirs: every cookie on the page by name, its value as stored.
    const cookieMap = ( ) => {
        const out = {};
        try {
            for ( const pair of String(doc.cookie || '').split(';') ) {
                const [ name, value ] = pair.split('=');
                if ( name ) { out[name.trim()] = value; }
            }
        } catch ( ex ) {
        }
        return out;
    };

    const helpers = {
        _ckyStore: ckyStore,
        _ckyGetFromStore: getFromStore,
        _ckySetInStore: (key, value) => {
            // The decision is this resource's, not the caller's: a page
            // cannot argue a refused category into a yes.
            const name = String(key);
            if ( CATEGORIES.includes(name) ) { return; }
            store[name] = String(value);
            consentMap.set(name, String(value));
        },
        _ckyGetCookieMap: cookieMap,
        _ckySetCookie: noopfn,
        _ckyIsCategoryToBeBlocked: slug => reported(String(slug)) === false,
        _ckyShouldBlockProvider: noopfalsefn,
        _ckyEscapeRegex: text => String(text)
            .replace(/[.*+?^${}()[\]\\]/g, '\\$&'),
        _ckyReplaceAll: (text, from, to) => String(text).split(from).join(to),
        _ckyStartsWith: (text, start) => String(text)
            .slice(0, String(start).length) === String(start),
        _ckyConsentStore: consentMap,
        // Theirs makes 32 random characters. Nothing here needs one, and one
        // made here would be an id of this repo's making.
        _ckyRandomString: noopstrfn,
        _ckySetPlaceHolder: noopfn,
        // Their blocker's document.createElement calls this, looked up on
        // their object each time. Where their script.js ran before this one -
        // this also stands in for banner.js - it holds the real
        // createElement; a noop there made every createElement on the page
        // throw. Kept, or else the one the page has.
        _ckyCreateElementBackup: standing !== null &&
            typeof standing._ckyCreateElementBackup === 'function'
            ? standing._ckyCreateElementBackup
            : doc.createElement,
        _ckyEncodeACString: noopstrfn,
        _ckyDecodeACString: noopstrfn,
        // Their reporting. Theirs posts to log.cookieyes.com/api/v1/log.
        _ckySendPageViewLog: noopfn,
        _ckyXHR: noopfn,
        _ckyFetch: noopfn,
    };
    // Where theirs puts them, and the window, where this always has. The
    // object may be their script tag itself - id="cookieyes" makes it
    // window.cookieyes - which is what their own file adopts too.
    const out = standing !== null ? standing : {};
    for ( const key of Object.keys(helpers) ) {
        for ( const target of [ w, out ] ) {
            try {
                target[key] = helpers[key];
            } catch ( ex ) {
            }
        }
    }

    /**************************************************************************/

    write();
    fillMap();

    // Their T() and D(): Google consent mode and Microsoft UET, each value
    // off the record.
    let told = 0;
    const granted = slug => (store[slug] === 'yes' ? 'granted' : 'denied');
    const tellTags = ( ) => {
        let name = 'dataLayer';
        try {
            if ( w.ckySettings && w.ckySettings.dataLayerName ) {
                name = String(w.ckySettings.dataLayerName);
            }
        } catch ( ex ) {
        }
        try {
            const layer = w[name];
            if ( Array.isArray(layer) ) {
                const push = function() {
                    layer.push(arguments);
                };
                const ads = granted('advertisement');
                const functional = granted('functional');
                push('consent', 'update', {
                    ad_storage: ads,
                    ad_user_data: ads,
                    ad_personalization: ads,
                    analytics_storage: granted('analytics'),
                    functionality_storage: functional,
                    personalization_storage: functional,
                    security_storage: 'granted',
                });
                layer.push({ event: 'cookie_consent_update' });
                told += 1;
            }
        } catch ( ex ) {
        }
        try {
            w.uetq = w.uetq || [];
            w.uetq.push('consent', 'update', {
                ad_storage: granted('advertisement'),
            });
            told += 1;
        } catch ( ex ) {
        }
    };

    let tcf = 'absent';
    if ( typeof installTcf === 'function' ) {
        const iab = installTcf();
        tcf = iab.install() ? 'refused' : 'theirs';
        rewriteIab(iab.tcString);
    }

    // Their public three, and the object their script puts up.
    try {
        w.getCkyConsent = consentState;
        w.revisitCkyConsent = noopfn;
        // Theirs reopens the banner or applies accept_all, accept_partial or
        // reject. There is no banner, and the answer is already no.
        w.performBannerAction = action => {
            void action;
            fire('cookieyes_consent_update', {
                accepted: CATEGORIES.filter(slug => reported(slug)),
                rejected: CATEGORIES.filter(slug => reported(slug) === false),
            });
            tellTags();
        };
    } catch ( ex ) {
    }

    out.consentRR = { name: NAME, version: VERSION, mode: mode };
    out.getCkyConsent = consentState;
    w.cookieyes = out;

    // Only where there is something to free: the plain refusal frees nothing
    // by design, so it does not want an observer watching the page for it.
    if ( reviveAll ) {
        consentRRDeferred(w, doc, revive, NAME + ' ' + VERSION);
    }

    // Said once, at the end, so it reports what actually went in.
    // A page that has swapped console.info for one that throws gets no
    // line, rather than an error out of this resource's timer.
    const say = ( ) => {
        try {
            if ( typeof console === 'object' && typeof console.info === 'function' ) {
                console.info(
                    '[consent-rr] ' + NAME + ' ' + VERSION +
                    ' categories=' + CATEGORIES.filter(slug => reported(slug)).join('+') +
                    ' cookie=' + (readCookie(COOKIE) === compose() ? 'written' : 'refused') +
                    ' consentid=' + (consentId !== '' ? 'kept' : 'none') +
                    ' freed=' + revived +
                    ' events=' + events +
                    ' tags=' + told +
                    ' tcf=' + tcf +
                    ' euconsent=' + euconsent +
                    ' gpc=' + (gpc ? 'set' : 'unset') +
                    ' banner=none log=none'
                );
            }
        } catch ( ex ) {
        }
    };

    // Their banner.js, read on a live tenant in December 2026: a first visit,
    // with no action stored, gets the default state as a
    // cookieyes_consent_update, then the tags told; a visit with one stored
    // gets the tags told and nothing else - the update is theirs to fire for
    // a choice, and a site that reloads on it would otherwise reload on every
    // page. Then banner_load, either way.
    const ready = ( ) => {
        if ( decidedBefore === false ) {
            fire('cookieyes_consent_update', {
                accepted: CATEGORIES.filter(slug => reported(slug)),
                rejected: CATEGORIES.filter(slug => reported(slug) === false),
            });
        }
        tellTags();
        fire('cookieyes_banner_load', consentState());
        say();
    };
    // A task after DOMContentLoaded, not inside it: a page that attaches its
    // listener in its own ready handler - jQuery's $(fn) is one - runs after
    // a listener added here at document_start, and theirs fire later still,
    // after their configuration has come down.
    const soon = ( ) => {
        try {
            w.setTimeout(ready, 0);
        } catch ( ex ) {
            ready();
        }
    };
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', soon, { once: true });
        } else {
            soon();
        }
    } catch ( ex ) {
        ready();
    }
}
