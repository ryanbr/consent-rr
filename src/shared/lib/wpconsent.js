/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    THE WP CONSENT API IS TOLD NO, WHERE A PAGE IS TOLD YES.

    An -unblock resource answers the page's consent getter with every
    category on, so the page's own embeds load. A CMP's bridge to the
    WordPress Consent API reads that same getter - CookieYes's wca.js calls
    getCkyConsent() and passes each category to wp_set_consent - and that
    stores wp_consent_<category>=allow, a cookie the server's
    wp_has_consent() reads, and tells every wp_listen_for_consent_change
    listener allow. A refusal stored and sent as consent.

    So wp_set_consent is wrapped: allow becomes deny for the five categories
    of theirs, which is the state the -reject resource leaves. Anything else
    passes through as it came.

    Their wp-consent-api.js declares it at the top level of a classic
    script, which replaces whatever is on window under that name - an
    accessor put up beforehand does not hold, and a non-configurable one
    makes the declaration throw and their whole file fail. It is wrapped
    once their file has run instead, in time for a bridge that calls it
    from an event: their file's first statement assigns
    window.wp_fallback_consent_type, and declarations are hoisted, so the
    function exists by then - and their wca.js, loaded late, calls it as it
    runs. DOMContentLoaded is behind it, ahead of a bridge's own listener, for
    a build that does not start that way.

*/

function consentRRWpConsentGuard(w) {
    const CATEGORIES = [
        'functional', 'preferences', 'statistics',
        'statistics-anonymous', 'marketing',
    ];
    const guard = api => {
        if ( api.consentRR === true ) { return api; }
        const guarded = function(category, value) {
            const out = value === 'allow' && CATEGORIES.includes(category)
                ? 'deny'
                : value;
            return api.call(this, category, out);
        };
        guarded.consentRR = true;
        return guarded;
    };
    const wrap = ( ) => {
        let api;
        try {
            api = w.wp_set_consent;
        } catch ( ex ) {
            return false;
        }
        if ( typeof api !== 'function' ) { return false; }
        if ( api.consentRR === true ) { return true; }
        const guarded = guard(api);
        try {
            w.wp_set_consent = guarded;
        } catch ( ex ) {
            return false;
        }
        return w.wp_set_consent === guarded;
    };
    if ( wrap() ) { return; }
    // An assignment of it is wrapped as it lands: a declaration their file
    // makes inside a block - an optimiser's try/catch around the debug
    // build - is one, and comes after their first assignment. A top-level
    // declaration replaces this, which the hook below is for.
    try {
        if ( Object.getOwnPropertyDescriptor(w, 'wp_set_consent') === undefined ) {
            let held;
            Object.defineProperty(w, 'wp_set_consent', {
                configurable: true,
                enumerable: true,
                get: ( ) => held,
                set: value => {
                    held = typeof value === 'function' ? guard(value) : value;
                },
            });
        }
    } catch ( ex ) {
    }
    // Their first assignment. Another resource of this repo may have hooked
    // it already - consentmanager's and termly's do - and that one is chained
    // rather than skipped.
    const HOOK = 'wp_fallback_consent_type';
    try {
        const before = Object.getOwnPropertyDescriptor(w, HOOK);
        if ( before === undefined ) {
            let held;
            Object.defineProperty(w, HOOK, {
                configurable: true,
                enumerable: true,
                get: ( ) => held,
                set: value => {
                    held = value;
                    wrap();
                },
            });
        } else if ( before.configurable && typeof before.set === 'function' ) {
            Object.defineProperty(w, HOOK, {
                configurable: true,
                enumerable: before.enumerable,
                get: before.get,
                set: function(value) {
                    before.set.call(this, value);
                    wrap();
                },
            });
        }
    } catch ( ex ) {
    }
    try {
        w.document.addEventListener('DOMContentLoaded', wrap, { capture: true });
    } catch ( ex ) {
    }
}
