/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Cookie Tractor, cdn.cookietractor.com/cookietractor.js or
    cdn-eu.cookietractor.com/cookietractor.js, and the site's config it
    would load.

    No banner, and their own Only necessary in their own _cc_cookieConsent
    cookie. Google consent mode and Microsoft UET get their denied default
    and update, their returning-visit events go to window, and
    window.cookieTractor answers as theirs does after it. YouTube embeds go
    to youtube-nocookie.com, as theirs moves them, and Vimeo gets dnt=1.

    The page's own tags parked with data-consent-category stay parked, but
    for a necessary one, which theirs frees on every load.

*/

(function() {
    'use strict';
    // @include lib/cookietractor-core.js
    consentRRCookieTractor('reject');
})();
