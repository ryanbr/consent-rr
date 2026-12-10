/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for ConnectHolland's CookieConsentBundle for Symfony, served by
    the site itself from /bundles/chcookieconsent/js/cookie_consent.js, for a
    site that renders its videos, podcasts or maps only once their category
    is true.

    chcookieconsent-reject.js's refusal, except that a category named for an
    embedded player or map - youtube, podigee, open_street_map and the like,
    a fixed list of whole names - is written true. Every other category,
    their analytics and anything the list does not know, is refused.

    A redirect carries no arguments, so this is the one to point at a site
    that needs its embeds back, and only at that site:

        /chcookieconsent/js/cookie_consent.js$script,
            redirect=chcookieconsent-reject-unblock.js:10,domain=example.com

    The :10 raises its priority above the plain chcookieconsent-reject.js
    rule, which matches the same request. Where the exact categories are
    known, chcookieconsent-reject.js takes their names as a scriptlet
    argument instead - and a scriptlet line on the same site wins, because
    it runs first.

*/

(function() {
    'use strict';
    // @include lib/chcookieconsent-core.js
    consentRRChCookieConsent(true);
})();
