/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    TrustArc (formerly TRUSTe). A site puts one tag on the page, the notice
    for its own domain:

      <script src="https://consent.trustarc.com/notice?domain=<domain>&c=teconsent&...">

    or, from their CCM Pro, by its consent manager id in the path:

      <script src="https://consent.trustarc.com/v2/notice/<cmId>">

    which their server answers per visitor location - an opt-in notice, an
    opt-out one, or a stub - with the tenant's configuration (bindMap) and
    their code, and which loads asset/notice.js and their consent manager.

    Read off their real notice in Chrome, served two live tenants' notices
    (mindbodyonline-business.com's, gamestopus.com's) from local copies, with
    their Reject All and Opt-Out clicked, the next page loaded, and their
    API asked. Their consent log and analytics were failed, never sent.

    THEIR RECORD. Their refusal writes, Path=/, a year, SameSite=Lax, Secure
    on https - on the host without www, or the top domain under pcookie:

      notice_preferences=0:            the lowest level, required only
      notice_gdpr_prefs=0:             the categories, required only
      cmapi_cookie_privacy=permit 1 required
      cmapi_gtm_bl=ga-ms-ua-ta-asp-...  their tag manager blocklist
      TAconsentID=<uuid>
      optout_domains_pc=               empty

    and the same, as {name, value, path, expires}, in localStorage under
    truste.eu.cookie.<name>. Both tenants, the opt-in and the opt-out one,
    wrote exactly that.

    THEIR API, after it. truste.cma and window.PrivacyManagerAPI are one
    object; callApi(action, self, domain, authority, type):
    getConsent is approved for required, denied for functional, advertising
    and the whole site; getConsentDecision is 1 and getGDPRConsentDecision
    [1], both asserted. The same getConsent is answered to a postMessage of
    {PrivacyManagerAPI: {action, self, type, ...}} as a JSON string.

    THEIR EVENTS on a returning visit go to document.body and bubble:
    truste-cookie with "0", then trustarc-ccm-ready with the categories.
    Their data layer gets nothing on a returning visit.

*/

function consentRRTrustArc(mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'trustarc-' + mode;
    const VERSION = '@@VERSION@@';

    try {
        if ( w.truste && w.truste.cma && w.truste.cma.consentRR !== undefined ) {
            return;
        }
    } catch ( ex ) {
    }

    const YEAR = 365 * 864e5;
    // Their tag manager blocklist after a refusal: their default functional
    // ids, then their advertising ones (gtm_fun_ids, gtm_adv_ids).
    const GTM_BL = 'ga-ms-ua-ta-asp-bzi-sp-awct-cts-csm-img-flc-fls-mpm-mpr-m6d-tc-tdc';
    const RECORD = [
        [ 'notice_preferences', '0:' ],
        [ 'notice_gdpr_prefs', '0:' ],
        [ 'cmapi_gtm_bl', GTM_BL ],
        [ 'cmapi_cookie_privacy', 'permit 1 required' ],
    ];
    const ID = 'TAconsentID';
    const LS_PREFIX = 'truste.eu.cookie.';
    const CAPABILITIES = [
        'getConsent', 'getConsentDecision', 'getGDPRConsentDecision',
        'getConsentCategories',
    ];

    const host = String(w.location.hostname || '');

    // Their tag, which a redirect leaves on the page as it was: its
    // parameters say what the notice was asked for.
    const tag = (( ) => {
        const parse = src => {
            try {
                const url = new URL(src, w.location.href);
                if ( /(^|\.)trustarc\.com$/.test(url.hostname) ) { return url; }
            } catch ( ex ) {
            }
            return null;
        };
        try {
            for ( const node of doc.querySelectorAll('script[src*="/notice"]') ) {
                const url = parse(node.src);
                if ( url !== null ) { return url; }
            }
        } catch ( ex ) {
        }
        return null;
    })();
    // The tenant: not always the site - gamestop.com loads gamestopus.com's.
    // A v2 tag names it in the path, where TrustArc's id may be the domain
    // or may be opaque; only the first says which domain it is.
    const tenant = (( ) => {
        if ( tag === null ) { return ''; }
        const named = tag.searchParams.get('domain');
        if ( named ) { return named.toLowerCase(); }
        const match = /^\/v2\/notice\/([^/]+)/.exec(tag.pathname);
        if ( match === null ) { return ''; }
        let id = match[1];
        try {
            id = decodeURIComponent(id);
        } catch ( ex ) {
        }
        return id.indexOf('.') !== -1 ? id.toLowerCase() : '';
    })();

    const storage = ( ) => {
        try {
            return w.localStorage;
        } catch ( ex ) {
        }
        return null;
    };

    // A sandboxed frame throws on document.cookie.
    const readCookie = name => {
        try {
            const match = String(doc.cookie || '').match(
                new RegExp('(?:^|;)\\s*' +
                    String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
                    '=([^;]*)'));
            return match === null ? null : match[1];
        } catch ( ex ) {
        }
        return null;
    };

    // Their shape, a version 4 UUID; crypto.randomUUID is for secure
    // contexts only, and an http page has none.
    const mintId = ( ) => {
        const hex = '0123456789abcdef';
        let out = '';
        for ( let i = 0; i < 36; i++ ) {
            if ( i === 8 || i === 13 || i === 18 || i === 23 ) {
                out += '-';
            } else if ( i === 14 ) {
                out += '4';
            } else {
                out += hex.charAt(Math.floor(Math.random() * 16));
            }
        }
        return out;
    };

    /**************************************************************************/

    const existingId = (( ) => {
        const value = readCookie(ID);
        if ( value !== null && /^[0-9a-f-]{36}$/i.test(value) ) { return value; }
        try {
            const item = JSON.parse(storage().getItem(LS_PREFIX + ID) || 'null');
            if ( item && /^[0-9a-f-]{36}$/i.test(String(item.value)) ) {
                return String(item.value);
            }
        } catch ( ex ) {
        }
        return null;
    })();
    const record = RECORD.concat([
        [ ID, existingId !== null ? existingId : mintId() ],
        [ 'optout_domains_pc', '' ],
    ]);

    const stored = (( ) => {
        const expires = Date.now() + YEAR;
        const tail = '; expires=' + new Date(expires).toUTCString() +
            '; path=/; SameSite=Lax' +
            (w.location.protocol === 'https:' ? '; secure' : '');
        // Where theirs writes: the host without www, or - when the tag has
        // pcookie - the top domain the browser lets a cookie be set on, found
        // as theirs finds it, with a throwaway cookie; on an IP or localhost,
        // the host alone.
        let domain = '';
        let where = 'host';
        if ( /^\d{0,3}\.\d{0,3}\.\d{0,3}\.\d{0,3}$/.test(host) === false && host !== 'localhost' ) {
            domain = host.replace(/^www\./, '');
            where = 'domain';
            if ( tag !== null && tag.searchParams.has('pcookie') ) {
                const labels = domain.split('.');
                const probe = '_gd' + Date.now();
                for ( let i = 2; i <= labels.length; i++ ) {
                    const level = labels.slice(-i).join('.');
                    try {
                        doc.cookie = probe + '=' + probe + '; path=/; domain=' + level;
                        if ( readCookie(probe) === probe ) {
                            doc.cookie = probe + '=; path=/; domain=' + level + '; Max-Age=0';
                            domain = level;
                            where = 'top';
                            break;
                        }
                    } catch ( ex ) {
                    }
                }
            }
        }
        // A copy at any other level of the host - an earlier decision, host-
        // only or on a parent - would be read first by whatever takes the
        // first match, so each goes before this one is written.
        const labels = host.split('.');
        const levels = [];
        for ( let i = 0; i < labels.length - 1; i++ ) {
            levels.push(labels.slice(i).join('.'));
        }
        for ( const [ name, value ] of record ) {
            try {
                doc.cookie = name + '=; path=/; Max-Age=0';
                for ( const level of levels ) {
                    doc.cookie = name + '=; path=/; Max-Age=0; domain=.' + level;
                }
                doc.cookie = name + '=' + value + tail +
                    (domain !== '' ? '; domain=.' + domain : '');
            } catch ( ex ) {
                where = 'failed';
            }
        }
        const ls = storage();
        if ( ls !== null ) {
            for ( const [ name, value ] of record ) {
                if ( name === 'optout_domains_pc' ) { continue; }
                try {
                    ls.setItem(LS_PREFIX + name, JSON.stringify({
                        name: LS_PREFIX + name, value, path: '/', expires,
                    }));
                } catch ( ex ) {
                }
            }
        }
        return where;
    })();

    /**************************************************************************/

    // getConsent's answer for a type, as theirs after a refusal: required
    // approved - by name or as level 1 - and the rest denied, the whole site
    // included. A tenant's own category names are in their server's list,
    // which this never fetches: one that reads as the required one is
    // approved, any other denied.
    const consentFor = type => {
        if ( type === undefined || type === null || type === '' ) { return 'denied'; }
        const value = String(type);
        if ( value === '1' || /^(required|essential|necessary|strictly necessary)$/i.test(value) ) {
            return 'approved';
        }
        return 'denied';
    };

    const callApi = function(action, self, domain, authority, type) {
        if ( !action || !self || CAPABILITIES.indexOf(action) === -1 ) {
            return { error: 'Call is missing required parameters or not allowed' };
        }
        switch ( action ) {
        case 'getConsent':
            return {
                source: 'asserted',
                consent: consentFor(type),
                origin: host,
            };
        case 'getConsentDecision':
            return { consentDecision: 1, source: 'asserted' };
        case 'getGDPRConsentDecision':
            return { consentDecision: [ 1 ], source: 'asserted' };
        case 'getConsentCategories':
            return { categories: 'no categories' };
        }
        return { error: 'Call is not available' };
    };

    const cma = {
        callApi,
        init: function() {
        },
        version: '1',
        debug: false,
    };
    Object.defineProperty(cma, 'consentRR', { value: VERSION });

    // Their postMessage form, read as theirs reads it: a JSON string or the
    // object, with an answer - capabilities or an error - taken for one, and
    // the reply only to the window that asked, as a JSON string.
    const onMessage = event => {
        let data = event.data;
        if ( typeof data === 'string' ) {
            if ( data.indexOf('PrivacyManagerAPI') === -1 ) { return; }
            try {
                data = JSON.parse(data);
            } catch ( ex ) {
            }
        }
        if ( data === null || typeof data !== 'object' ) { return; }
        const request = data.PrivacyManagerAPI;
        if ( request === null || typeof request !== 'object' ) { return; }
        if ( request.capabilities || request.error ) { return; }
        const origin = String(event.origin || '');
        // Theirs names the asker by its origin's host, a dot in front.
        const from = '.' + origin.toLowerCase()
            .replace(/^(https?:)?\/\/([^/]*@)?/, '')
            .replace(/[/:].*/, '');
        let answer = Object.assign({}, request);
        if ( origin === '' || origin === 'null' ) {
            answer = { error: 'Call is malformed and missing information' };
        } else if ( !request.timestamp || !request.action ) {
            answer = { error: 'API Object missing required fields' };
        } else if ( request.action === 'getConsent' ) {
            if ( !request.self ) {
                answer.error = 'All callers must identify themselves via their domain id. Add property \'self\' on the post message object.';
            } else {
                const asked = request.domain || request.cmId;
                answer.source = 'asserted';
                answer.consent = consentFor(request.type);
                answer.cmId = answer.domain = asked
                    ? String(asked).replace(/^\.?/, '.')
                    : from;
                answer.capabilities = CAPABILITIES.slice();
            }
        } else if ( request.action === 'getConsentDecision' ) {
            // Theirs answers this one empty by message, measured.
            answer.from = from;
            if ( !request.self ) {
                answer.error = 'Missing identity of API caller';
            } else {
                answer.consentDecision = null;
                answer.source = null;
                answer.capabilities = CAPABILITIES.slice();
            }
        } else {
            answer.from = from;
            answer.message = 'Unknown api call attempt';
            answer.error = 'Call is not available';
        }
        try {
            // No window asked - no source - and nothing is sent.
            event.source.postMessage(JSON.stringify({ PrivacyManagerAPI: answer }),
                origin === '' || origin === 'null' ? '*' : origin);
        } catch ( ex ) {
        }
    };

    const noop = function() {
    };
    try {
        // A page may set truste up before the tag; an element with
        // id="truste" is a window property too, and not one to hang this on.
        const own = w.truste;
        const truste = own && typeof own === 'object' && own instanceof w.Node === false
            ? own
            : {};
        const eu = truste.eu && typeof truste.eu === 'object' ? truste.eu : {};
        Object.assign(eu, {
            bindMap: {
                domain: tenant !== '' ? tenant : host.replace(/^www\./, ''),
                prefCookie: '0:',
                consentModel: 'opt-out',
            },
            clickListener: noop,
            COOKIE_PREF_NAME: 'notice_preferences',
            COOKIE_GDPR_PREF_NAME: 'notice_gdpr_prefs',
        });
        // Google's consent mode snippet for TrustArc reads notice_behavior
        // through this before it stops polling for truste: without it, it
        // throws every 100ms and never sends a default.
        const util = truste.util && typeof truste.util === 'object' ? truste.util : {};
        util.readCookie = function(name) {
            return readCookie(name);
        };
        truste.eu = eu;
        truste.util = util;
        truste.cma = cma;
        w.truste = truste;
        w.PrivacyManagerAPI = cma;
        w.addEventListener('message', onMessage);
    } catch ( ex ) {
    }

    /**************************************************************************/

    const categories = {
        ta_category_1: true,
        ta_category_2: false,
        ta_category_3: false,
    };

    const announce = ( ) => {
        const body = doc.body;
        try {
            if ( body ) {
                body.dispatchEvent(new w.CustomEvent('truste-cookie', {
                    detail: '0', bubbles: true,
                }));
                body.dispatchEvent(new w.CustomEvent('trustarc-ccm-ready', {
                    detail: {
                        event: 'trustarc-ccm-ready',
                        timestamp: Date.now(),
                        consent: Object.assign({}, categories),
                        consentModel: 'opt-out',
                    },
                    bubbles: true,
                }));
            }
        } catch ( ex ) {
        }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' domain=' + (tenant !== '' ? tenant : 'none') +
            ' store=' + stored +
            ' id=' + (existingId !== null ? 'kept' : 'new') +
            ' consent=required' +
            ' banner=none'
        );
    };

    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', announce, { once: true });
    } else {
        setTimeout(announce, 0);
    }
}
