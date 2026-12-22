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

    OpenCMP, in place of their stub, tcf-v2/cmp-stub-latest.js. The stub is
    their loader: it reads the tag's data- attributes into window.__cmpConfig,
    queues __tcfapi calls and adds platforms/<modern|legacy>/cmp-latest.js,
    which fetches the tenant's settings and vendor list and then ui.js. With
    the stub replaced none of that is requested, the banner included - and on
    a tenant with paywallEnabled, the consent-or-pay wall theirs puts up.

    What their core does on a refusal, read off cmp-latest.js:

      the record      unless the tenant sets ownCookie, a refusal is shared:
                      every one of their four cookies is cleared on the host
                      and on each parent domain, then written again on
                      .<registrable domain>, SameSite=None, secure, 365 days,
                      and their four localStorage keys are removed
                        euconsent-v2        the TC string
                        trf-euconsent-v2    their custom-vendor string
                        google-euconsent-v2 Google's additional consent,
                                            removed when there is none
                        trf-euconsent-meta  {"dv":<their list version>}
      consent mode    where the tenant turns it on: gtag's consent default,
                      every type denied with wait_for_update 500, unless the
                      page set one first, then an update, all denied on a
                      refusal - pushed as arguments onto dataLayer, or onto
                      the layer a googletagmanager script names with l=

    What this writes: euconsent-v2 alone, carrying the refusal, after
    clearing all four. Their custom-vendor and meta cookies are read by
    their own core and nothing else found, and the core is what this
    replaces; a returning visitor's copies of them are cleared rather than
    rewritten. Consent mode is pushed whether or not the tenant turned it
    on, because that is in their settings and this never fetches them; a
    denied update on a page that never used it denies what was never asked.

    Their parked tags - script[type="text/plain"][data-cmp-script] - stay
    parked. Theirs frees a tag on a refusal only where it is marked
    data-cmp-on-consent-once, or data-cmp-google-consent-mode on a tenant
    with consent mode; serienjunkies.de parks three, each by vendor, and a
    refusal keeps all three.

*/

// @include ../../shared/lib/present.js
// @include opencmp-tcf.js

function consentRROpenCmp() {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'opencmp-reject';

    const COOKIES = [
        'euconsent-v2', 'trf-euconsent-v2',
        'google-euconsent-v2', 'trf-euconsent-meta',
    ];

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

    // Their removeAllCookiesByName: on the host, then on every parent domain.
    // A browser keeps a host-only cookie apart from one set with domain= on
    // the same host, so both deletes are needed; jsdom's store does not tell
    // them apart, so no test here can pin the first.
    // The path chain, for the same reason as the domain chain: a browser hands
    // this document every cookie whose path is a prefix directory of its own,
    // and the path one was set with is no more readable than the domain. Theirs
    // sweeps "/" alone, and so did this - but the record here is WRITTEN as
    // well as cleared, and a browser orders a deeper path first, so a stale
    // euconsent-v2 on /sub/ was handed to a vendor ahead of the refusal rather
    // than merely surviving beside it. euconsent-v2 is the IAB's own name and
    // another CMP may have set it with a path.
    const paths = ( ) => {
        const here = String(w.location.pathname || '/');
        const out = [ '/' ];
        let at = here.indexOf('/', 1);
        while ( at !== -1 ) {
            out.push(here.slice(0, at));
            out.push(here.slice(0, at + 1));
            at = here.indexOf('/', at + 1);
        }
        if ( out.includes(here) === false ) { out.push(here); }
        return out;
    };

    const clearCookie = name => {
        // Nothing of that name in the jar is nothing to clear, and nothing
        // clearable: one this document cannot read is on a path it cannot
        // write either. Checked because the sweep below is a write per path
        // per domain and a visitor with no record is the common case.
        if ( readCookie(name) === undefined ) { return; }
        const gone = '=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        const parts = String(w.location.hostname).split('.');
        try {
            for ( const path of paths() ) {
                doc.cookie = name + gone + '; path=' + path;
                for ( let i = 0; i < parts.length - 1; i++ ) {
                    doc.cookie = name + gone + '; path=' + path +
                        '; domain=.' + parts.slice(i).join('.');
                }
            }
        } catch(ex) {
        }
    };

    // Theirs writes on the registrable domain: the broadest one the browser
    // takes a cookie on.
    const topDomain = ( ) => {
        const host = String(w.location.hostname);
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

    const writeCookie = (name, value) => {
        // SameSite=None needs secure, which a page served over http cannot
        // set; there the browser's own default stands.
        const https = w.location.protocol === 'https:';
        const attributes = '; path=/; max-age=' + (365 * 86400) +
            (https ? '; SameSite=None; secure' : '');
        try {
            const domain = topDomain();
            if ( domain !== '' ) {
                doc.cookie = name + '=' + value + attributes + '; domain=.' + domain;
                if ( readCookie(name) === value ) { return true; }
            }
            doc.cookie = name + '=' + value + attributes;
            return readCookie(name) === value;
        } catch(ex) {
        }
        return false;
    };

    // Theirs guesses the visitor's language from the browser, not the page,
    // and falls back to en where the site does not offer it - which is in
    // their settings, never fetched here.
    const language = ( ) => {
        try {
            return w.navigator.language || 'en';
        } catch(ex) {
        }
        return 'en';
    };

    // Their Google tag writer: the layer a googletagmanager script names
    // with l=, or dataLayer; a default only where the page set none.
    const consentMode = ( ) => {
        try {
            let name = 'dataLayer';
            const tag = doc.querySelector('script[src*="googletagmanager"]');
            if ( tag !== null ) {
                const named = new URL(tag.src).searchParams.get('l');
                if ( named !== null && named.trim() !== '' ) { name = named.trim(); }
            }
            if ( w[name] === null || w[name] === undefined ) { w[name] = []; }
            const layer = w[name];
            if ( typeof layer.push !== 'function' ) { return 'none'; }
            const denied = ( ) => ({
                analytics_storage: 'denied',
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
            });
            const gtag = function() { layer.push(arguments); };
            let hasDefault = false;
            for ( const entry of Array.from(layer) ) {
                if ( entry instanceof Object && entry.length >= 3 &&
                    entry[0] === 'consent' && entry[1] === 'default' )
                {
                    hasDefault = true;
                    break;
                }
            }
            if ( hasDefault === false ) {
                gtag('consent', 'default', Object.assign(denied(), { wait_for_update: 500 }));
            }
            gtag('consent', 'update', denied());
            return hasDefault ? 'update' : 'default+update';
        } catch(ex) {
        }
        return 'none';
    };

    const start = ( ) => {
        // Theirs is the stub's window.__cmpConfig, and a page's ids are named
        // properties of the window: only a plain object is adopted.
        let config = w.__cmpConfig;
        if ( Object.prototype.toString.call(config) !== '[object Object]' ) {
            config = {};
        }
        // Does nothing the second time it is injected.
        if ( config.consentRR !== undefined ) { return; }
        config.consentRR = VERSION;
        try {
            w.__cmpConfig = config;
        } catch(ex) {
        }

        const tcf = consentRROpenCmpTcf(language());
        for ( const name of COOKIES ) { clearCookie(name); }
        for ( const name of COOKIES ) {
            try {
                w.localStorage.removeItem(name);
            } catch(ex) {
            }
        }
        const written = writeCookie(COOKIES[0], tcf.tcString);
        const installed = tcf.install();
        // Theirs pushes once its settings have come down, the page parsed by
        // then: a tag manager named further down is found, and a page's own
        // window.dataLayer = [...] does not take the pushes with it.
        let gcm = 'later';
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', consentMode, { once: true });
        } else {
            gcm = consentMode();
        }

        try {
            w.console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' tcf=' + (installed ? 'refused' : 'theirs') +
                ' cookie=' + (written ? 'written' : 'blocked') +
                ' gcm=' + gcm
            );
        } catch(ex) {
        }
    };

    // Served in place of their stub, this runs at once; injected as a
    // scriptlet, only once their stub has put up window.__cmpConfig.
    consentRRWhenPresent(w, { globals: [ '__cmpConfig' ] }, start);
}
