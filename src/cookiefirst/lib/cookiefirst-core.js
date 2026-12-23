/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    CookieFirst. A site puts one tag in <head>, its own settings file:

      <script src="https://consent.cookiefirst.com/sites/<host>-<key>/consent.js">

    which sets window.__COOKIE_BANNER_SETTINGS__, on some tenants pushes a
    denied Google consent mode default, and adds their banner as a module,
    consentBanner.no-autoblock.js - consentBanner.js where the tenant has
    their auto-blocker on. Their banner (3.0.37) imports its chunks from
    consent.cookiefirst.com/banner/v<version>/, a directory per build - which
    one is in docs/cookiefirst.md, not repeated here to go stale separately.

    Read off their real banner in Chrome, served one tenant's live settings,
    with their buttons clicked, the next page loaded, and stored records
    handed back to it:

    THEIR RECORD. Their Reject all writes

      {"necessary":true,"performance":false,"functional":false,
       "advertising":false,"timestamp":<unix seconds>,"type":"category",
       "version":"<widgetConfig.version>"}

    as the cookie cookiefirst-consent, encodeURIComponent'd, host-only,
    Path=/, SameSite=Lax, Secure on https, for consentLifetime seconds (360
    days), and as localStorage cookiefirst-consent. Their consent-log POST
    failing does not stop it. Their gate, measured: either copy alone is
    enough; a record of another version, or with no version, type or
    timestamp, is taken; one whose timestamp is older than consentLifetime
    is not, and the banner is back. A tenant's reconsent setting re-asks a
    refusal some days after its timestamp, so the timestamp is made fresh on
    every load here.

    THEIR EVENTS on a returning visit go to window and do not bubble:
    cf_init, then cf_consent_loaded with the category map, then
    cf_services_consent_loaded with the service map. Their data layer gets
    cf_init, a gtag consent update (security_storage granted, the rest by
    category), set ads_data_redaction, a cf_consent_<key> for each of the
    tenant's gtm_load services, the four cf_consent_<category> in their
    order, and cf_after_consent_update. All of it comes after the document
    is parsed, as their module does.

    PARKED TAGS. On every load, decided or not, their banner frees
    <script type="text/plain" data-cookiefirst-category="..."> whose
    comma-listed categories are all granted, case and all, and an
    <iframe data-cookiefirst-category data-src> likewise; and runs the
    tenant's own services that are granted - a snippet of HTML for a
    banner_load one, page tags marked data-cookiefirst-script="<key>" for an
    edit one. Measured: a necessary tag ran before any decision and after
    Reject all, a performance one did not. So necessary is freed here in
    every mode, all at once as theirs are.

*/

// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js

function consentRRCookieFirst(mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'cookiefirst-' + mode;
    const VERSION = '@@VERSION@@';
    const unblockAll = mode === 'reject-unblock';

    try {
        if ( w.CookieFirst && w.CookieFirst.consentRR !== undefined ) { return; }
    } catch ( ex ) {
    }

    const STORE = 'cookiefirst-consent';
    // Their four, in their own order (Ce), which is the record's order too.
    const CATEGORIES = [ 'necessary', 'performance', 'functional', 'advertising' ];
    // The order their data layer gets them in (sr).
    const LAYER_ORDER = [ 'necessary', 'advertising', 'performance', 'functional' ];
    const LIFETIME = 31104000;

    // The tenant's settings, where their settings file ran - that is, where
    // this stands in for their banner rather than for the settings file.
    const settings = (( ) => {
        try {
            const value = w.__COOKIE_BANNER_SETTINGS__;
            if ( value !== null && typeof value === 'object' ) { return value; }
        } catch ( ex ) {
        }
        return null;
    })();
    const config = settings !== null && settings.widgetConfig !== null &&
        typeof settings.widgetConfig === 'object' ? settings.widgetConfig : {};
    const integration = settings !== null && settings.integration !== null &&
        typeof settings.integration === 'object' ? settings.integration : {};
    const services = Array.isArray(config.scripts)
        ? config.scripts.filter(entry => entry !== null &&
            typeof entry === 'object' && typeof entry.consent_key === 'string' &&
            entry.consent_key !== '')
        : [];

    const storage = ( ) => {
        try {
            return w.localStorage;
        } catch ( ex ) {
        }
        return null;
    };

    const parse = text => {
        try {
            const value = JSON.parse(text);
            if ( value !== null && typeof value === 'object' ) { return value; }
        } catch ( ex ) {
        }
        return null;
    };

    const readRecord = ( ) => {
        const match = String(doc.cookie || '').match(
            /(?:^|;)\s*cookiefirst-consent\s*=\s*([^;]+)/);
        if ( match !== null ) {
            try {
                const found = parse(decodeURIComponent(match[1]));
                if ( found !== null ) { return found; }
            } catch ( ex ) {
            }
        }
        const ls = storage();
        try {
            return ls === null ? null : parse(ls.getItem(STORE) || '');
        } catch ( ex ) {
        }
        return null;
    };

    /**************************************************************************/

    const found = readRecord();
    const now = Math.round(Date.now() / 1000);
    const lifetime = typeof config.consentLifetime === 'number' &&
        config.consentLifetime > 0 ? config.consentLifetime : LIFETIME;
    const record = {};
    for ( const category of CATEGORIES ) {
        record[category] = category === 'necessary';
    }
    record.timestamp = now;
    record.type = 'category';
    if ( typeof config.version === 'string' && config.version !== '' ) {
        record.version = config.version;
    } else if ( found !== null && typeof found.version === 'string' ) {
        record.version = found.version;
    }

    const stored = (( ) => {
        const json = JSON.stringify(record);
        const out = [];
        // Theirs is host-only, but for a tenant sharing consent across its
        // domains, whose copy sits on the base domain. A copy above the host
        // would be read before this one by anything taking the first match,
        // so it goes: expired on every parent of the host, a public suffix
        // included, where the browser simply refuses it.
        if ( found !== null ) {
            const labels = String(w.location.hostname || '').split('.');
            for ( let i = 0; i < labels.length - 1; i++ ) {
                try {
                    doc.cookie = STORE + '=; Path=/; Max-Age=0; Domain=.' +
                        labels.slice(i).join('.');
                } catch ( ex ) {
                }
            }
        }
        try {
            doc.cookie = STORE + '=' + encodeURIComponent(json) +
                '; expires=' + new Date((now + lifetime) * 1000).toUTCString() +
                '; path=/; SameSite=Lax' +
                (w.location.protocol === 'https:' ? '; secure' : '');
            out.push('cookie');
        } catch ( ex ) {
        }
        try {
            storage().setItem(STORE, json);
            out.push('local');
        } catch ( ex ) {
        }
        return out.length !== 0 ? out.join('+') : 'failed';
    })();

    // What the page is told - CookieFirst.consent and their events carry the
    // category map alone: the refusal, or under reject-unblock their own
    // Accept all, while the stored record refuses in both.
    const granted = unblockAll ? CATEGORIES.slice() : [ 'necessary' ];
    const consent = {};
    for ( const category of CATEGORIES ) {
        consent[category] = granted.indexOf(category) !== -1;
    }

    // A service is on when every one of its categories is (their ee()).
    const serviceOn = entry => Array.isArray(entry.categories) &&
        entry.categories.every(name => consent[name] === true);
    const serviceMap = ( ) => {
        const out = {};
        for ( const entry of services ) {
            out[entry.consent_key] = serviceOn(entry);
        }
        return out;
    };

    /**************************************************************************/

    // Google consent mode. Some tenants' settings files push a denied
    // default, and some none (driversupport.com's, with consent mode on); a
    // replaced one pushes nothing, so where the page has none, an all-denied
    // one goes in here, as aboutgjirafa.com's file pushes. Their banner then sends the update, on
    // every load with a decision, unless the tenant has consent mode off or
    // turned its updates off.
    const LAYER = typeof integration.dataLayer === 'string' &&
        integration.dataLayer !== '' ? integration.dataLayer : 'dataLayer';
    const gcmOn = settings === null || config.googleConsentModeEnabled === true;
    const gcmUpdates = gcmOn && config.disableGCMUpdateEvents !== true;
    const listeners = [];

    // Their lr(): the page's gtag, or one of theirs on the data layer.
    const gtag = ( ) => {
        w[LAYER] = w[LAYER] || [];
        if ( typeof w.gtag !== 'function' ) {
            const layer = w[LAYER];
            w.gtag = function() {
                layer.push(arguments);
            };
        }
        return w.gtag;
    };

    const gcmDefault = (( ) => {
        if ( settings !== null ) { return gcmOn ? 'tenant' : 'off'; }
        try {
            w[LAYER] = w[LAYER] || [];
            const isDefault = entry =>
                entry !== null && entry !== undefined &&
                entry[0] === 'consent' && entry[1] === 'default';
            if ( Array.from(w[LAYER]).some(isDefault) ) { return 'page'; }
            const args = (function() {
                return arguments;
            })('consent', 'default', {
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
                analytics_storage: 'denied',
                personalization_storage: 'denied',
                functionality_storage: 'denied',
                security_storage: 'denied',
                wait_for_update: 2000,
            });
            w[LAYER].push(args);
            return 'denied';
        } catch ( ex ) {
        }
        return 'failed';
    })();

    // Their dr(), for a returning visit. The update is the stored refusal in
    // both modes: what reaches Google is what is stored.
    const layerPass = ( ) => {
        let gcm = 'off';
        try {
            w[LAYER] = w[LAYER] || [];
            const layer = w[LAYER];
            layer.push({ event: 'cf_init' });
            if ( gcmOn ) {
                if ( listeners.length !== 0 ) {
                    // The categories alone, as theirs (zo), and the stored
                    // refusal: this is what goes to Google.
                    const map = {};
                    for ( const category of CATEGORIES ) {
                        map[category] = record[category];
                    }
                    for ( const listener of listeners ) {
                        try {
                            listener(map);
                        } catch ( ex ) {
                        }
                    }
                    gcm = 'listener';
                } else if ( gcmUpdates ) {
                    gtag()('consent', 'update', {
                        security_storage: 'granted',
                        analytics_storage: 'denied',
                        functionality_storage: 'denied',
                        ad_storage: 'denied',
                        ad_personalization: 'denied',
                        ad_user_data: 'denied',
                        personalization_storage: 'denied',
                    });
                    gcm = 'update';
                }
                gtag()('set', 'ads_data_redaction', true);
                if ( gcm === 'off' ) { gcm = 'redaction'; }
            }
            // Theirs pushes one only where the layer does not say so already.
            const said = {};
            for ( const entry of Array.from(layer) ) {
                if ( entry !== null && typeof entry === 'object' ) {
                    Object.assign(said, entry);
                }
            }
            const push = (key, value) => {
                const field = 'cf_' + key + '_enabled';
                if ( said[field] === value ) { return; }
                const entry = { event: 'cf_consent_' + key };
                entry[field] = value;
                layer.push(entry);
            };
            for ( const entry of services ) {
                if ( entry.integration !== 'gtm_load' ) { continue; }
                push(entry.consent_key, serviceOn(entry));
            }
            for ( const category of LAYER_ORDER ) {
                push(category, consent[category]);
            }
            layer.push({ event: 'cf_after_consent_update' });
        } catch ( ex ) {
            return 'failed';
        }
        return gcm;
    };

    /**************************************************************************/

    let freed = 0;
    const JS_TYPES = [
        'text/javascript', 'application/javascript', 'application/ecmascript',
        'text/ecmascript', 'module',
    ];

    // A url safe to put on a script that is about to run: a web address, or
    // one relative to the page. Their blocker parks third-party network tags,
    // so a data: or blob: src is never the real one - and on a script it is
    // code this origin executes. The iframe pass keeps the looser test, since
    // data: on an image or a frame is not that.
    const web = value => {
        const plain = String(value).replace(/[\t\n\r]/g, '')
            .replace(/^[\u0000-\u0020]+/, '');
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(plain);
        if ( scheme !== null && /^https?$/i.test(scheme[1]) === false ) {
            return false;
        }
        // And it has to parse: "http://[" is refused where "http://a/" is
        // taken. Only the scheme is read off the string - resolving the
        // protocol against doc.baseURI instead reads a relative "/t.js" on a
        // file: page as file: and refuses it.
        try {
            new URL(plain, doc.baseURI);
        } catch ( ex ) {
            return false;
        }
        return true;
    };

    // The url release() would put on the live copy: their data-src, or the
    // src a tag parked by its type already carries, since every other
    // attribute is copied over as it stands.
    const liveUrl = node => {
        const parked = node.getAttribute('data-src');
        return parked !== null && parked !== ''
            ? parked
            : node.getAttribute('src') || '';
    };

    // Their dn(): a new script with every attribute, data-src as src, the
    // tag's code, and application/javascript for a type that is not one.
    const release = node => {
        const copy = doc.createElement('script');
        for ( const attribute of Array.from(node.attributes) ) {
            if ( attribute.name === 'data-src' ) {
                copy.src = attribute.value;
            } else {
                copy.setAttribute(attribute.name, attribute.value);
            }
        }
        // Off the element: the browser empties the attribute once parsed,
        // and a CSP that asks for one refuses the copy.
        if ( node.nonce ) { copy.setAttribute('nonce', node.nonce); }
        copy.text = node.textContent;
        const type = String(copy.getAttribute('type') || '').trim().toLowerCase();
        if ( type !== '' && JS_TYPES.indexOf(type) === -1 ) {
            copy.type = 'application/javascript';
        }
        node.parentNode.replaceChild(copy, node);
        freed += 1;
    };

    // Their an(): every comma-listed name granted, as written.
    const allowed = node => String(
        node.getAttribute('data-cookiefirst-category') || '')
        .split(',').map(name => name.trim())
        .every(name => granted.indexOf(name) !== -1);

    const editKeys = services
        .filter(entry => entry.integration === 'edit' && serviceOn(entry))
        .map(entry => entry.consent_key);

    const pass = added => {
        const before = freed;
        try {
            for ( const node of consentRRDeferredFind(doc, added,
                'script[data-cookiefirst-category]') ) {
                if ( node.type !== 'text/plain' ) { continue; }
                if ( allowed(node) === false ) { continue; }
                // As the iframe pass below refuses one: a data-src that runs
                // as code is left parked. release() copies data-src onto a
                // live script, so without this the same javascript: url that
                // is refused on an iframe was freed onto a script.
                if ( web(liveUrl(node)) === false ) { continue; }
                try {
                    release(node);
                } catch ( ex ) {
                }
            }
            for ( const node of consentRRDeferredFind(doc, added,
                'iframe[data-cookiefirst-category]') ) {
                if ( node.src ) { continue; }
                if ( allowed(node) === false ) { continue; }
                if ( consentRRFreeable(node.getAttribute('data-src') || '', node) === false ) {
                    continue;
                }
                node.src = node.getAttribute('data-src') || '';
                node.removeAttribute('data-src');
                freed += 1;
            }
            // Their edit services: the page's own tags for that service.
            // Only a parked one - theirs would also run a live inline one
            // again, on every pass.
            if ( editKeys.length !== 0 ) {
                for ( const node of consentRRDeferredFind(doc, added,
                    'script[data-cookiefirst-script]') ) {
                    const key = node.getAttribute('data-cookiefirst-script');
                    if ( editKeys.indexOf(key) === -1 ) { continue; }
                    const type = String(node.getAttribute('type') || '')
                        .trim().toLowerCase();
                    if ( type === '' || JS_TYPES.indexOf(type) !== -1 ) { continue; }
                    if ( web(liveUrl(node)) === false ) { continue; }
                    try {
                        release(node);
                    } catch ( ex ) {
                    }
                }
            }
        } catch ( ex ) {
        }
        return freed - before;
    };

    // Their banner_load services: the tenant's own HTML, in a hidden holder,
    // its scripts run. Once, at announce, with the body there.
    const snippets = ( ) => {
        for ( const entry of services ) {
            if ( entry.integration !== 'banner_load' ) { continue; }
            if ( typeof entry.content !== 'string' ) { continue; }
            if ( entry.content.trim() === '' ) { continue; }
            if ( serviceOn(entry) === false ) { continue; }
            try {
                let holder = doc.getElementById('cf-scripts');
                if ( holder === null ) {
                    holder = doc.createElement('div');
                    holder.id = 'cf-scripts';
                    doc.body.appendChild(holder);
                }
                holder.style.display = 'none';
                const box = doc.createElement('div');
                box.id = 'cf-script-' + entry.id;
                box.insertAdjacentHTML('beforeend', entry.content);
                holder.appendChild(box);
                for ( const node of Array.from(box.querySelectorAll('script')) ) {
                    release(node);
                }
            } catch ( ex ) {
            }
        }
    };

    /**************************************************************************/

    const noop = function() {
    };
    // Their methods that save a decision answer with a promise - measured,
    // every one - so a page chaining .then() on one does not throw. Here it
    // saves nothing and settles at once.
    const Settled = w.Promise;
    const later = function() {
        return Settled.resolve();
    };
    // The ones that take a name take one, as theirs.
    const later1 = function(name) {
        void name;
        return Settled.resolve();
    };
    const api = {
        stealthMode: false,
        hasConsented: true,
        consent: Object.assign({}, consent),
        acceptedServices: Object.assign({}, serviceMap()),
        consentTimestamp: record.timestamp,
        visitorId: null,
        openPanel: noop,
        closePanel: noop,
        updateConsent: later,
        acceptCategory: later1,
        declineCategory: later1,
        acceptService: later1,
        declineService: later1,
        acceptAllCategories: later,
        acceptPreselectedCategories: later,
        deny: later,
        declineAllCategories: later,
        withdrawConsent: later,
        fetchLatestScan: later,
        renderEmbeds: noop,
        notifyViewChanged: noop,
        changeLanguage: function(lang) {
            void lang;
        },
    };
    Object.defineProperty(api, 'consentRR', { value: VERSION });

    try {
        w.CookieFirst = api;
        // Theirs, spelling and all: false once there is a decision.
        w.CF_visiblity = false;
        w.cookiefirst_show_settings = noop;
        w.addCFGTMConsentListener = listener => {
            listeners.push(listener);
        };
        // No settings yet: this stands in for their settings file, or runs
        // ahead of it as a scriptlet. A page that holds the banner back calls
        // CF_CUSTOM_INIT_BANNER itself later. And their own switch for that
        // is set, so a settings file that runs after this keeps its banner
        // to itself rather than loading it - measured, without it their
        // banner loads, sends every event and push a second time, and under
        // reject-unblock takes back the yes this told the page. Replaced,
        // their settings file never reads it.
        if ( settings === null ) {
            w.initCookieFirstBannerInstance = noop;
            w.CF_CUSTOM_INIT_BANNER = noop;
            w.__CF_PREVENT_AUTO_BANNER_INIT = true;
        }
    } catch ( ex ) {
    }

    /**************************************************************************/

    // Wired once below: a once listener, or a single timer.
    const announce = ( ) => {
        snippets();
        const gcm = layerPass();
        try {
            w.dispatchEvent(new w.CustomEvent('cf_init'));
            w.dispatchEvent(new w.CustomEvent('cf_consent_loaded', {
                detail: Object.assign({}, consent),
            }));
            w.dispatchEvent(new w.CustomEvent('cf_services_consent_loaded', {
                detail: serviceMap(),
            }));
        } catch ( ex ) {
        }
        let parked = 0;
        try {
            parked = doc.querySelectorAll(
                'script[type="text/plain"][data-cookiefirst-category]').length;
        } catch ( ex ) {
        }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' settings=' + (settings !== null ? 'tenant' : 'none') +
            ' store=' + stored +
            ' categories=' + granted.join(',') +
            ' gcm=' + gcmDefault + '/' + gcm +
            ' freed=' + freed +
            ' parked=' + parked +
            ' banner=none'
        );
    };

    consentRRDeferred(w, doc, pass, NAME);
    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', announce, { once: true });
    } else {
        setTimeout(announce, 0);
    }
}
