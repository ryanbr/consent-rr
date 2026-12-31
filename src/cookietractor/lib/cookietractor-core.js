/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Cookie Tractor. A site puts their one script in <head>:

      <script src="https://cdn.cookietractor.com/cookietractor.js"
              data-lang="en-US" data-id="<website key>">

    cdn-eu.cookietractor.com on some. It loads the site's own config,
    /ext/<key>/<host>/<lang>.js, once the body is there, and the config
    calls cookieTractor.initCookieConsent() with the banner and the site's
    categories.

    Read off theirs in Chrome, served one site's live config, with their
    Only necessary clicked and the next page loaded:

    THEIR RECORD. Only necessary writes the cookie _cc_cookieConsent,
    encodeURI'd JSON

      {"user":"<uuid v4>","consents":["necessary","undefined"],
       "availableConsents":["undefined","necessary",<the site's>],
       "utc":<ms>}

    host-only (or the config's cookieDomain), Path=/, for 365 days from utc,
    SameSite=None;Secure on https and Lax on http. Their consent-log POST,
    app.cookietractor.com/consent/save, failing does not stop it: the
    cookie is the decision, and with it the banner stays down.

    AT BOOT, with a record: a Google consent mode default, all denied but
    security_storage, and an update from the record; then Microsoft UET's
    default and update, ad_storage denied.

    ONCE THEIR CONFIG HAS RUN: cookies_<category> pushes to the data layer
    and Matomo's _mtm, CookieConsentGiven {consents} at window, the page's
    tags parked with data-consent-category freed for what is granted, and
    CookieConsent {added, removed, current, trigger: "pageload"} at window.
    Neither event bubbles. And, for a site without marketing consent,
    YouTube embeds moved to youtube-nocookie.com with autoplay off, under an
    overlay whose one button accepts marketing; Vimeo embeds given dnt=1.

*/

// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js

function consentRRCookieTractor(mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'cookietractor-' + mode;
    const VERSION = '@@VERSION@@';

    try {
        const existing = w.cookieTractor;
        if ( existing && existing.consentRR !== undefined ) { return; }
    } catch ( ex ) {
    }

    const STORE = '_cc_cookieConsent';
    // All four, so no category is read as missing - theirs grants
    // functionality_storage on a site that has no functional category.
    const AVAILABLE = [
        'undefined', 'necessary', 'functional', 'statistical', 'marketing',
    ];
    // Their Only necessary.
    const GRANTED = [ 'necessary', 'undefined' ];
    const YEAR = 365 * 864e5;

    // Their tag, as theirs finds it, for its data- settings. Run as a
    // scriptlet, this is ahead of it, so it is looked for again until found:
    // the embed settings, read once the document is parsed, find it.
    let tag = null;
    const attr = name => {
        try {
            if ( tag === null ) {
                tag = doc.querySelector('script[src*="/cookietractor.js"]');
            }
            return tag === null ? null : tag.getAttribute(name);
        } catch ( ex ) {
        }
        return null;
    };
    const settings = (( ) => {
        try {
            const value = w.cookieConsentSettings;
            if ( value !== null && typeof value === 'object' ) { return value; }
        } catch ( ex ) {
        }
        return {};
    })();

    const LAYER = attr('data-gtm-data-layer-name') || 'dataLayer';
    // As theirs reads them: a data-gcm-mode they do not know is ignored,
    // and with one there at all, data-gcm-disabled is not read. Their
    // settings object comes last and is taken as it is.
    let gcmMode = 'advanced';
    const modeAttr = attr('data-gcm-mode');
    if ( modeAttr !== null && modeAttr !== '' ) {
        if ( [ 'advanced', 'basic', 'disabled' ].indexOf(modeAttr) !== -1 ) {
            gcmMode = modeAttr;
        }
    } else if ( attr('data-gcm-disabled') === 'true' ) {
        gcmMode = 'disabled';
    }
    if ( settings.cmMode !== undefined ) { gcmMode = settings.cmMode; }
    const gcmDefaults = attr('data-gcm-defaults') !== 'false';
    const setting = (name, value) =>
        settings[name] !== undefined ? settings[name] : value;

    /**************************************************************************/

    const found = (( ) => {
        const match = String(doc.cookie || '').match(
            /(?:^|;)\s*_cc_cookieConsent=([^;]+)/);
        if ( match === null ) { return null; }
        try {
            const value = JSON.parse(decodeURI(match[1]));
            if ( value !== null && typeof value === 'object' ) { return value; }
        } catch ( ex ) {
        }
        return null;
    })();

    const uuid = ( ) => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : r & 3 | 8).toString(16);
    });

    const record = {
        user: found !== null && typeof found.user === 'string' && found.user !== ''
            ? found.user : uuid(),
        consents: GRANTED.slice(),
        availableConsents: AVAILABLE.slice(),
        utc: Date.now(),
    };

    const stored = (( ) => {
        // A copy above the host, from a config's cookieDomain, would be read
        // before this one by anything taking the first match, so it goes:
        // expired on every parent of the host, a public suffix included,
        // where the browser simply refuses it.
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
            doc.cookie = STORE + '=' + encodeURI(JSON.stringify(record)) +
                ';expires=' + new Date(record.utc + YEAR).toUTCString() +
                ';path=/;SameSite=' +
                (w.location.protocol === 'https:' ? 'None;Secure' : 'Lax');
            return 'cookie';
        } catch ( ex ) {
        }
        return 'failed';
    })();

    const has = name => GRANTED.indexOf(name) !== -1;

    /**************************************************************************/

    // Google consent mode and UET, at boot, as theirs with a record.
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
    const DENIED = {
        security_storage: 'granted',
        functionality_storage: 'denied',
        analytics_storage: 'denied',
        ad_storage: 'denied',
        personalization_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
    };
    const gcm = (( ) => {
        // Theirs sends it for these two alone, and basic only with a record,
        // which there always is here.
        if ( gcmMode !== 'advanced' && gcmMode !== 'basic' ) { return 'off'; }
        if ( settings.cmInitialized ) { return 'page'; }
        try {
            const send = gtag();
            let said = 'update';
            if ( gcmDefaults ) {
                send('set', 'ads_data_redaction', setting('cmAdsDataRedaction', true));
                send('set', 'url_passthrough', setting('cmUrlPassthrough', false));
                send('set', 'developer_id.dNjQ5N2', true);
                send('consent', 'default', Object.assign({}, DENIED, {
                    wait_for_update: setting('cmWaitForUpdate', 1500),
                }));
                said = 'default+update';
            }
            send('consent', 'update', Object.assign({}, DENIED));
            return said;
        } catch ( ex ) {
        }
        return 'failed';
    })();
    try {
        w.uetq = w.uetq || [];
        w.uetq.push('consent', 'default', { ad_storage: 'denied' });
        w.uetq.push('consent', 'update', { ad_storage: 'denied' });
    } catch ( ex ) {
    }

    /**************************************************************************/

    // Their x(): an element whose category is granted gets its
    // data-consent-src as src, or, a text/plain one, its type taken off and
    // a copy put in its place, which runs.
    let freed = 0;
    const pass = added => {
        const before = freed;
        try {
            for ( const node of consentRRDeferredFind(doc, added,
                '[data-consent-category]') ) {
                if ( has(node.getAttribute('data-consent-category')) === false ) {
                    continue;
                }
                try {
                    const src = node.getAttribute('data-consent-src');
                    if ( src && consentRRFreeable(src, node) === false ) { continue; }
                    let live = node;
                    if ( src ) {
                        node.setAttribute('src', src);
                    } else if ( node.getAttribute('type') === 'text/plain' ) {
                        node.removeAttribute('type');
                        live = node.cloneNode(true);
                        node.replaceWith(live);
                    }
                    // Off the copy, where theirs takes them off the node it
                    // just replaced - t, not the clone - and so leaves
                    // data-consent-category on what is now live until a
                    // later pass of its own clears it.
                    live.removeAttribute('data-consent-category');
                    live.removeAttribute('data-consent-src');
                    freed += 1;
                } catch ( ex ) {
                }
            }
        } catch ( ex ) {
        }
        return freed - before;
    };

    // Without marketing consent theirs moves YouTube to youtube-nocookie.com,
    // autoplay off, and gives Vimeo dnt=1 without statistics. Their overlay
    // over the video is left out: its one button accepts marketing, which
    // this does not, so it would cover the video for good.
    const embeds = ( ) => {
        let moved = 0;
        try {
            const frames = Array.from(doc.getElementsByTagName('iframe'));
            if ( !attr('data-disable-youtube-wrapper') ) {
                for ( const frame of frames ) {
                    const src = frame.getAttribute('src');
                    if ( !src || src.indexOf('www.youtube.com') === -1 ) { continue; }
                    frame.setAttribute('src', src
                        .replace('www.youtube.com', 'www.youtube-nocookie.com')
                        .replace('autoplay=1', 'autoplay=0'));
                    moved += 1;
                }
            }
            if ( !attr('data-disable-vimeo-wrapper') ) {
                for ( const frame of frames ) {
                    const src = frame.getAttribute('src');
                    if ( !src || src.indexOf('player.vimeo.com') === -1 ) { continue; }
                    if ( src.indexOf('&dnt') !== -1 || src.indexOf('amp;dnt') !== -1 ) {
                        continue;
                    }
                    const joint = src.indexOf('amp;') === -1 ? '&' : '&amp;';
                    frame.setAttribute('src', src +
                        (src.indexOf('?') !== -1 ? joint : '?') + 'dnt=1');
                    moved += 1;
                }
            }
        } catch ( ex ) {
        }
        return moved;
    };

    /**************************************************************************/

    const noop = function() {
    };
    const api = {
        initCookieConsent: function(model) {
            void model;
        },
        openConsentSettings: noop,
        consent: {
            get key() {
                return record.user;
            },
            add: function(category) {
                void category;
            },
            remove: function(category) {
                void category;
                throw 'Not implemented';
            },
            contains: function(category) {
                return has(category);
            },
            get current() {
                return GRANTED.slice();
            },
            get available() {
                return AVAILABLE.slice();
            },
        },
        category: {
            necessary: 'necessary',
            undefined: 'undefined',
            functional: 'functional',
            statistical: 'statistical',
            marketing: 'marketing',
        },
        cookie: {
            remove: function(name) {
                void name;
            },
        },
        get debug() {
            return { scriptsInjectedCount: 1 };
        },
        consentGivenFor: function(category) {
            return has(category);
        },
        userConsent: {},
    };
    Object.defineProperty(api.userConsent, 'consents', {
        get: ( ) => GRANTED.slice(),
    });
    Object.defineProperty(api, 'consentRR', { value: VERSION });
    try {
        w.cookieTractor = api;
    } catch ( ex ) {
    }

    /**************************************************************************/

    // Wired once below: a once listener, or a single timer.
    const announce = ( ) => {
        const moved = embeds();
        try {
            const detail = { consents: GRANTED.slice() };
            const layer = w[LAYER];
            const mtm = w._mtm;
            // Matomo's queue too, unless it is the data layer itself.
            for ( const target of mtm === layer ? [ layer ] : [ layer, mtm ] ) {
                if ( target === undefined || target === null ) { continue; }
                for ( const name of detail.consents ) {
                    target.push({ event: 'cookies_' + name });
                }
            }
            w.dispatchEvent(new w.CustomEvent('CookieConsentGiven', { detail }));
        } catch ( ex ) {
        }
        pass();
        try {
            w.dispatchEvent(new w.CustomEvent('CookieConsent', {
                detail: {
                    added: [],
                    removed: [],
                    current: GRANTED.slice(),
                    trigger: 'pageload',
                },
            }));
        } catch ( ex ) {
        }
        // Clarity, told as theirs tells it when the choice is made.
        let clarity = 'none';
        try {
            if ( typeof w.clarity === 'function' ) {
                w.clarity('consentv2', {
                    analytics_Storage: 'denied',
                    ad_Storage: 'denied',
                });
                w.clarity('consent', false);
                clarity = 'denied';
            }
        } catch ( ex ) {
        }
        // Their settings links open nothing, and do not follow their href.
        try {
            for ( const link of Array.from(
                doc.getElementsByClassName('cookie-consent-settings')) ) {
                link.onclick = ev => {
                    ev.preventDefault();
                };
            }
        } catch ( ex ) {
        }
        let parked = 0;
        try {
            parked = doc.querySelectorAll('[data-consent-category]').length;
        } catch ( ex ) {
        }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' store=' + stored +
            ' consents=' + GRANTED.join(',') +
            ' gcm=' + String(gcmMode) + '/' + gcm +
            ' clarity=' + clarity +
            ' embeds=' + moved +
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
