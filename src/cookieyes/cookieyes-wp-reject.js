/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    CookieYes's WordPress plugin, cookie-law-info 3.x: stands in for
    lite/frontend/js/script.min.js. No banner; the site's own categories,
    read from the _ckyConfig the page prints, refused in their own
    cookieyes-consent record - necessary yes, the rest no - with the cookies
    the site files under each refused category erased, as theirs does, and
    their cookieyes_consent_update at the document.

    Their video-player and WP Go Maps modules keep what they hold, because
    getCkyConsent answers no. Their consent log is not posted, and no
    consentid is minted.

*/

(function() {
    'use strict';
    // @include ../shared/lib/wplite.js
    consentRRWpLite('cookieyes', 'reject');
})();
