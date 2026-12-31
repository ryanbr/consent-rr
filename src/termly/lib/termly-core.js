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

    Stands in for Termly's resource-blocker, which is their whole CMP: the
    auto-blocker, the banner, the tenant configuration and the visitor's geo,
    all inlined in a 460kB file served per request from app.termly.io.

    Read off that file rather than from documentation:

      TERMLY_API_CACHE        one localStorage key holding a namespaced cache,
                              { <name>: { createdAt, value } }, and the consent
                              entry is named TERMLY_COOKIE_CONSENT
      the categories          advertising, analytics, essential, performance,
                              social_networking and unclassified, plus
                              do_not_sell beside them
      the polarity            true is consented, which took checking: their
                              OPT_IN constant is the refusal - essential true
                              and the rest false - and their consentAll() sets
                              OPT_OUT. Their own isAllDeclined() reads
                              every(c => c === ESSENTIAL || !state[c])
      [data-categories]       what the auto-blocker parks, with the real url in
                              data-src or data-href and scripts typed
                              text/plain. Releasing one clones the node, puts
                              the url back, retypes a script text/javascript
                              and replaces the original
      their essentials path   where their CMP is disabled for a region and the
                              visitor sends GPC, they release the elements
                              whose categories include essential and leave the
                              rest parked. That is what a refusal does here -
                              and a captcha goes too, whatever its category
                              (CAPTCHA below).
      window.Termly           consentAll, getConsentState, checkConsentLoadOrder,
                              isGCMConsentLate, on, off and initialize. Their
                              emitter knows two events, consent and
                              initialized, and both carry categories as the
                              LIST of consented names - ['essential'] for a
                              refusal - beside consentState, the object
      their boot              waits for the document to be interactive, then
                              fires initialized, releases what it releases and
                              dispatches termlyConsent at the document with
                              that list as its detail, then onWidgetLoadComplete
                              at the window. The consent event, and the
                              getUpdatedCookieWhitelistByTermly hook a page
                              defines, come after a fetch of the cookie list
      their load guard        TERMLY_RESOURCE_BLOCKER_LOADED, which both their
                              files check first and throw on
      displayPreferenceModal  the window function their Consent Preferences
                              links and placeholders call
      their WordPress bridge  window.wp_consent_type from the region's
                              consent_mode, wp_consent_type_defined at the
                              document, and wp_set_consent per category:
                              essential to functional, analytics to
                              statistics and statistics-anonymous,
                              performance to preferences, advertising and
                              social_networking to marketing
      Google consent mode     gtag is window.dataLayer.push(arguments), with a
                              developer id set first, and their own denied map
                              grants security_storage alone. The keys map to
                              categories: ad_* to advertising, analytics_storage
                              to analytics, functionality_storage and
                              personalization_storage to performance,
                              security_storage to essential, social_storage to
                              social_networking, unclassified_storage to
                              unclassified. So a refusal derives exactly their
                              map rather than inventing one.
      userPrefUpdate          the data-layer event that follows, carrying
                              cookiesAccepted and termlyConsentSettings, then
                              Termly.consentSaveDone
      their disabled ping     a TCF tenant's __tcfapi comes from this same
                              file, and where their CMP is off for a region
                              they leave behind a ping answering cmpId 412,
                              cmpVersion 1, cmpStatus "error", cmpLoaded false
                              and displayStatus "disabled", preserving whatever
                              gdprApplies the page's own stub had. That is put
                              back rather than a TC string invented: a vendor
                              reading it has no consent to act on, which is the
                              answer, and the alternative would be guessing a
                              vendor list and a policy version for a framework
                              this tenant may not even have enabled.

*/

// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js

function consentRRTermly() {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'termly-reject';

    if ( w.Termly !== null && typeof w.Termly === 'object' ) {
        if ( w.Termly.consentRR !== undefined ) { return; }
    }

    // Their own guard, which both their files check before anything else and
    // throw on: a copy of theirs that gets past the filter - another path, a
    // self-hosted file - stops there rather than putting a banner over this.
    try {
        w.TERMLY_RESOURCE_BLOCKER_LOADED = true;
    } catch(ex) {
    }

    // What a Consent Preferences link calls. There is nothing to open, and
    // without it the click throws.
    try {
        if ( typeof w.displayPreferenceModal !== 'function' ) {
            w.displayPreferenceModal = function() {};
        }
    } catch(ex) {
    }

    const CACHE = 'TERMLY_API_CACHE';
    const ENTRY = 'TERMLY_COOKIE_CONSENT';
    const ESSENTIAL = 'essential';
    const CATEGORIES = [
        'advertising', 'analytics', 'essential', 'performance',
        'social_networking', 'unclassified',
    ];

    // Their state, with nothing consented but the category they never block.
    // do_not_sell is true where theirs leaves it false: a visitor refusing is
    // refusing that too, and it is the only field in here a US tenant reads.
    const state = { do_not_sell: true };
    for ( const category of CATEGORIES ) {
        state[category] = category === ESSENTIAL;
    }

    // Their own denied map, which these categories derive exactly.
    const GCM = {
        ad_personalization: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        analytics_storage: 'denied',
        functionality_storage: 'denied',
        personalization_storage: 'denied',
        security_storage: 'granted',
        social_storage: 'denied',
        unclassified_storage: 'denied',
    };

    const readCache = ( ) => {
        try {
            const raw = w.localStorage.getItem(CACHE);
            if ( typeof raw !== 'string' || raw === '' ) { return {}; }
            const parsed = JSON.parse(raw);
            return parsed !== null && typeof parsed === 'object' ? parsed : {};
        } catch(ex) {
        }
        return {};
    };

    // Their cache writer merges into whatever is there, so the entries beside
    // this one - and a document version already recorded against it - survive.
    const store = ( ) => {
        const cache = readCache();
        const previous = cache[ENTRY];
        const value = Object.assign({}, state);
        try {
            if ( previous !== null && typeof previous === 'object' ) {
                const old = previous.value;
                if ( old !== null && typeof old === 'object' ) {
                    if ( old.document_version_id !== undefined ) {
                        value.document_version_id = old.document_version_id;
                    }
                }
            }
        } catch(ex) {
        }
        cache[ENTRY] = { createdAt: Date.now(), value };
        try {
            w.localStorage.setItem(CACHE, JSON.stringify(cache));
            return w.localStorage.getItem(CACHE) !== null ? 'written' : 'refused';
        } catch(ex) {
        }
        return 'refused';
    };

    const stored = store();

    // Their gtag, which is the arguments object into the data layer.
    const pushGcm = ( ) => {
        try {
            if ( w.TERMLY_FORCE_DISABLE_GCM ) { return 'disabled'; }
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            const gtag = function() {
                layer.push(arguments);
            };
            gtag('set', 'developer_id.dNzg2MD', true);
            gtag('consent', 'default', GCM);
            const accepted = CATEGORIES.filter(category => state[category]);
            layer.push({
                event: 'userPrefUpdate',
                cookiesAccepted: accepted,
                termlyConsentSettings: Object.assign({}, state),
            });
            layer.push({ event: 'Termly.consentSaveDone' });
            return 'denied';
        } catch(ex) {
        }
        return 'refused';
    };

    const pushed = pushGcm();

    // Their release, element for element: clone, put the url back, retype a
    // script, drop the markers, replace. Only the elements whose categories
    // include the one they never block, which is their own behaviour where
    // the CMP is off and the visitor sends GPC.
    // The clone release() puts in keeps data-categories - only data-src and
    // data-autoblocked come off - so it still matches the selector below, and
    // so does the clone's own clone. A pass over the page therefore has to
    // remember both the element it released AND the clone it put in, or the
    // next pass clones the clone - and each insertion is itself a mutation,
    // so with an observer watching it never stops. Remembering only the
    // original is not enough; that was tried, and it clones for ever.
    // A web address, or one relative to the page: never a scheme that
    // carries its own content. Their data-href rule, asked of a freed
    // script's src as well now.
    const webAddress = value => {
        const scheme = String(value).replace(/[\u0000-\u0020]+/g, '')
            .match(/^([a-z][a-z0-9+.-]*):/i);
        return scheme === null || /^https?$/i.test(scheme[1]);
    };

    const seen = new WeakSet();

    const release = element => {
        try {
            const clone = element.cloneNode(true);
            clone.onload = element.onload;
            if ( clone.tagName === 'SCRIPT' ) {
                clone.setAttribute('type', 'text/javascript');
            } else if ( clone.tagName === 'IFRAME' ) {
                if ( clone.dataset.display ) {
                    clone.style.display = clone.dataset.display;
                    clone.removeAttribute('data-display');
                } else {
                    clone.style.display = null;
                }
            }
            if ( clone.hasAttribute('data-src') ) {
                const src = element.getAttribute('data-src');
                // A script is retyped text/javascript above, so whatever goes
                // in its src runs: there it has to be a web address, because
                // a data: one is code this origin executes and their blocker
                // parks network tags. An image or a frame keeps the looser
                // test - a data: image is a real inline image.
                const ok = clone.tagName === 'SCRIPT'
                    ? webAddress(src)
                    : consentRRFreeable(src, clone);
                if ( src && src !== 'null' && src !== 'undefined' && ok ) {
                    clone.setAttribute('src', src);
                }
                clone.removeAttribute('data-src');
            }
            if ( clone.hasAttribute('data-href') ) {
                // A web address only, or one relative to the page: never a
                // scheme that would carry its own content.
                const href = element.getAttribute('data-href');
                if ( webAddress(href) ) { clone.setAttribute('href', href); }
                clone.removeAttribute('data-href');
            }
            // And the src a script parked by hand already carries, which the
            // clone keeps: the same test its data-src is put to, or it stays
            // parked.
            if ( clone.tagName === 'SCRIPT' && clone.hasAttribute('src') &&
                webAddress(clone.getAttribute('src')) === false )
            {
                return false;
            }
            clone.removeAttribute('data-autoblocked');
            element.replaceWith(clone);
            seen.add(clone);
            return true;
        } catch(ex) {
        }
        return false;
    };

    // A captcha is released whatever category it was parked under. Their
    // own list never blocks www.google.com/recaptcha/api and files
    // recaptcha.net as essential, but hCaptcha, Turnstile and the rest are
    // filed by the site's scan - as advertising or unclassified, often - and
    // a refusal then leaves a form nobody can send, with no banner here to
    // change it. By the parked url's host and path, not its query.
    const CAPTCHA = /captcha|turnstile/i;
    const isCaptcha = element => {
        // src too: release() keeps it on the clone, so a tag parked by hand
        // with only its type changed goes in on the essentials path.
        const raw = element.getAttribute('data-src') ||
            element.getAttribute('data-href') ||
            element.getAttribute('src') || '';
        if ( raw === '' ) { return false; }
        try {
            const url = new URL(raw, doc.baseURI);
            // A web address only: javascript:x//captcha names one in
            // its path, and a visitor's post can carry that.
            return /^https?:$/.test(url.protocol) &&
                CAPTCHA.test(url.hostname + url.pathname);
        } catch(ex) {
        }
        return false;
    };

    // Their gate, isElementManuallyBlocked, before anything is released: a
    // tag they park, still parked - embed, iframe, img and object with a
    // data-src and no src, a link with a data-href and no href, a script
    // typed text/plain - and nothing else. Without it an <a> with
    // data-href="javascript:..." in a page's own comments came out a live
    // link, which theirs never does.
    const parkedBy = (element, name) => Boolean(element.getAttribute('data-' + name)) &&
        Boolean(element.getAttribute(name)) === false;
    const isParked = element => {
        switch ( element.tagName ) {
        case 'EMBED': case 'IFRAME': case 'IMG': case 'OBJECT':
            return parkedBy(element, 'src');
        case 'LINK':
            return parkedBy(element, 'href');
        case 'SCRIPT':
            return element.getAttribute('type') === 'text/plain';
        }
        return false;
    };

    const releaseEssentials = added => {
        let freed = 0;
        try {
            const parked = consentRRDeferredFind(doc, added, '[data-categories]');
            for ( const element of Array.from(parked) ) {
                if ( seen.has(element) ) { continue; }
                seen.add(element);
                if ( isParked(element) === false ) { continue; }
                const categories = String(element.dataset.categories || '')
                    .split(',')
                    .map(entry => entry.trim());
                // Their filter is some(), so an element naming essential
                // among others is released by their essentials path too.
                if ( categories.indexOf(ESSENTIAL) === -1 &&
                    isCaptcha(element) === false ) { continue; }
                if ( release(element) ) { freed += 1; }
            }
        } catch(ex) {
        }
        return freed;
    };

    let freed = 0;
    // Their essentials path is the only one here that frees anything, and it
    // is always on, so this watches the page for as long as the page loads.
    consentRRDeferred(w, doc, added => {
        const released = releaseEssentials(added);
        freed += released;
        return released;
    }, NAME + ' ' + VERSION);

    // Their consent event, and the hook a page can define beside it. Their
    // categories is the list of consented names, not the state object -
    // that goes beside it as consentState - so a page asking
    // categories.includes('analytics') is answered rather than thrown at.
    const consented = ( ) => CATEGORIES.filter(category => state[category]);
    const listeners = new Map();
    const detail = ( ) => ({
        categories: consented(),
        consentState: Object.assign({}, state),
        cookies: [],
        uuid: undefined,
    });

    // Their initialized event carries their account and the visitor's geo,
    // neither of which exists here: the keys are theirs, so a page reading
    // one is not thrown at, and the values are left empty rather than
    // guessed - a page reading location.country gets nothing, not a
    // country.
    const initialized = ( ) => ({
        consents_count: undefined,
        consents_quota: undefined,
        has_cookie_report: undefined,
        is_over_consent_quota: undefined,
        location: {},
        region_settings: {},
        website_last_modified_at: undefined,
    });
    const EVENTS = { consent: detail, initialized: initialized };

    // Their moments, not this one's. Theirs boots once the document is
    // interactive, so a page has had its whole head and body to define a hook
    // or register a listener - and a handler may read the body. initialized,
    // termlyConsent and onWidgetLoadComplete go then; consent and the hook
    // follow a fetch in theirs, so a task later here.
    const done = { initialized: false, consent: false };

    const notify = name => {
        for ( const callback of (listeners.get(name) || []).slice() ) {
            try {
                callback(EVENTS[name]());
            } catch(ex) {
            }
        }
    };

    const finish = ( ) => {
        if ( done.consent ) { return; }
        done.consent = true;
        try {
            const hook = w.getUpdatedCookieWhitelistByTermly;
            if ( typeof hook === 'function' ) {
                hook({
                    categories: consented(),
                    cookies: [],
                    uuid: undefined,
                });
            }
        } catch(ex) {
        }
        notify('consent');
    };

    const ready = ( ) => {
        if ( done.initialized ) { return; }
        done.initialized = true;
        notify('initialized');
        // Not bubbling, at the document and the window, where theirs puts
        // them - a listener at the other one hears nothing from theirs.
        try {
            doc.dispatchEvent(new w.CustomEvent('termlyConsent', {
                detail: consented(),
            }));
        } catch(ex) {
        }
        try {
            w.dispatchEvent(new w.Event('onWidgetLoadComplete'));
        } catch(ex) {
        }
        try {
            w.setTimeout(finish, 0);
        } catch(ex) {
            finish();
        }
    };

    const interactive = ( ) =>
        doc.readyState === 'interactive' || doc.readyState === 'complete';

    const api = {
        consentRR: VERSION,
        // Theirs grants everything and reloads nothing. This grants nothing:
        // the refusal stands, and the promise resolves as theirs does.
        consentAll: ( ) => Promise.resolve(),
        getConsentState: ( ) => Object.assign({}, state),
        checkConsentLoadOrder: ( ) => undefined,
        isGCMConsentLate: ( ) => false,
        initialize: ( ) => Promise.resolve(),
        on: (name, callback) => {
            if ( typeof callback !== 'function' ) { return; }
            if ( listeners.has(name) === false ) { listeners.set(name, []); }
            listeners.get(name).push(callback);
            // One registered before the event is answered with everyone else
            // when it happens. One for an event that has already happened is
            // answered rather than left waiting for one that will not come
            // again - but not from inside this call. Theirs never calls a
            // listener while it is being registered, so a page may register
            // one and only then set up what it reads,
            //
            //     Termly.on('consent', handler); const config = ...;
            //
            // and answering here would run handler before config exists. A
            // microtask runs once the page's own script has finished, and a
            // listener taken off again by then is not called.
            if ( Object.prototype.hasOwnProperty.call(EVENTS, name) && done[name] ) {
                const deliver = ( ) => {
                    const current = listeners.get(name);
                    if ( current === undefined ) { return; }
                    if ( current.indexOf(callback) === -1 ) { return; }
                    try {
                        callback(EVENTS[name]());
                    } catch(ex) {
                    }
                };
                try {
                    Promise.resolve().then(deliver);
                } catch(ex) {
                }
            }
        },
        off: (name, callback) => {
            const callbacks = listeners.get(name);
            if ( Array.isArray(callbacks) === false ) { return; }
            const at = callbacks.indexOf(callback);
            if ( at !== -1 ) { callbacks.splice(at, 1); }
        },
    };

    let installed = false;
    try {
        w.Termly = Object.assign({}, w.Termly, api);
        installed = w.Termly.consentRR === VERSION;
    } catch(ex) {
    }

    // Only where the page shows a TCF stub or its locator frame: whether a
    // tenant has that framework on is in the configuration this replaced, and
    // a page with neither is not handed an API their CMP would not have had.
    const tcfWanted = ( ) => {
        try {
            if ( typeof w.__tcfapi === 'function' ) { return 'stub'; }
        } catch(ex) {
        }
        try {
            if ( w.frames.__tcfapiLocator !== undefined ) { return 'locator'; }
        } catch(ex) {
        }
        return '';
    };

    const installTcf = ( ) => {
        const evidence = tcfWanted();
        if ( evidence === '' ) { return 'off'; }
        let gdprApplies;
        try {
            const previous = w.__tcfapi;
            if ( typeof previous === 'function' ) {
                previous('ping', 2, data => {
                    if ( data !== null && typeof data === 'object' ) {
                        gdprApplies = data.gdprApplies;
                    }
                });
            }
        } catch(ex) {
        }
        const ping = (command, version, callback) => {
            if ( typeof callback !== 'function' ) { return; }
            if ( command !== 'ping' ) {
                callback(null, false);
                return;
            }
            callback({
                apiVersion: '2',
                cmpId: 412,
                cmpVersion: 1,
                cmpLoaded: false,
                cmpStatus: 'error',
                displayStatus: 'disabled',
                gdprApplies,
            }, true);
        };
        try {
            w.__tcfapi = ping;
            return w.__tcfapi === ping ? evidence : 'refused';
        } catch(ex) {
        }
        return 'refused';
    };

    const tcf = installTcf();

    // Their WordPress Consent API bridge, which their file runs on every
    // page: the type, the event at the document, and a call per category
    // where the site has the API. The type is optin rather than the site's
    // own, which is in the configuration this replaced - with optin a
    // plugin asking wp_has_consent is told no even before, or without, the
    // calls; with optout it would be told yes.
    //
    // WordPress enqueues wp-consent-api.js in the footer, so wp_set_consent
    // is not there at document_start. As in consentmanager-reject: the
    // calls go in the moment that file's first statement assigns
    // wp_fallback_consent_type - function declarations are hoisted, so
    // wp_set_consent exists by then - with DOMContentLoaded and load behind
    // it for a build that does not start that way.
    const WP = [
        [ 'advertising', [ 'marketing' ] ],
        [ 'analytics', [ 'statistics', 'statistics-anonymous' ] ],
        [ ESSENTIAL, [ 'functional' ] ],
        [ 'performance', [ 'preferences' ] ],
        [ 'social_networking', [ 'marketing' ] ],
    ];
    const WP_HOOK = 'wp_fallback_consent_type';
    let told = 0;
    let delivered = false;
    const tellWp = ( ) => {
        let api;
        try {
            api = w.wp_set_consent;
        } catch(ex) {
            return false;
        }
        if ( typeof api !== 'function' ) { return false; }
        delivered = true;
        for ( const [ category, names ] of WP ) {
            const value = category === ESSENTIAL || state[category]
                ? 'allow'
                : 'deny';
            for ( const wpName of names ) {
                try {
                    api(wpName, value);
                    told += 1;
                } catch(ex) {
                }
            }
        }
        return true;
    };
    let hooked = false;
    const tellWpLate = ( ) => {
        if ( delivered || tellWp() === false ) { return; }
        try {
            w.console.info('[consent-rr] ' + NAME + ' ' + VERSION +
                ' wp=' + told + ' deferred');
        } catch(ex) {
        }
    };
    try {
        w.wp_consent_type = 'optin';
        doc.dispatchEvent(new w.CustomEvent('wp_consent_type_defined'));
    } catch(ex) {
    }
    if ( tellWp() === false ) {
        try {
            if ( Object.getOwnPropertyDescriptor(w, WP_HOOK) === undefined ) {
                let held;
                Object.defineProperty(w, WP_HOOK, {
                    configurable: true,
                    enumerable: true,
                    get: function() { return held; },
                    set: function(value) {
                        held = value;
                        // Back to a plain property first, so their file and
                        // their reader see exactly what they wrote.
                        try {
                            Object.defineProperty(w, WP_HOOK, {
                                value: value,
                                writable: true,
                                enumerable: true,
                                configurable: true,
                            });
                        } catch(ex) {
                        }
                        tellWpLate();
                    },
                });
                hooked = true;
            }
        } catch(ex) {
        }
        try {
            doc.addEventListener('DOMContentLoaded', tellWpLate, { once: true });
            w.addEventListener('load', ( ) => {
                tellWpLate();
                // A page with no API at all gets its window back as it was.
                try {
                    const own = Object.getOwnPropertyDescriptor(w, WP_HOOK);
                    if ( hooked && own !== undefined && own.set !== undefined ) {
                        delete w[WP_HOOK];
                    }
                } catch(ex) {
                }
            }, { once: true });
        } catch(ex) {
        }
    }

    try {
        if ( interactive() ) {
            // As theirs: already past loading, so the next microtask.
            Promise.resolve().then(ready);
        } else {
            const onChange = ( ) => {
                if ( interactive() === false ) { return; }
                doc.removeEventListener('readystatechange', onChange);
                ready();
            };
            doc.addEventListener('readystatechange', onChange);
        }
    } catch(ex) {
    }

    try {
        w.console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' consented=' + ESSENTIAL +
            ' denied=' + CATEGORIES.filter(c => c !== ESSENTIAL).join(',') +
            ' dns=true' +
            ' gcm=' + pushed +
            ' freed=' + freed +
            ' api=' + (installed ? 'ready' : 'refused') +
            ' tcf=' + (tcf === 'off' ? 'off' : 'disabled/' + tcf) +
            ' wp=' + (delivered ? told : 'waiting') +
            ' cache=' + stored
        );
    } catch(ex) {
    }
}
