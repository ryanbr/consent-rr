/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    CookieYes's WordPress plugin, for a site that withholds something until a
    category is on. Stores and sends the same refusal as cookieyes-wp-reject,
    while getCkyConsent tells the page's own scripts every category is on -
    which is what their video-player and WP Go Maps modules free their held
    scripts on. Their event still carries the refusal.

    Un-parking a tag claims no consent, and uBlock Origin still blocks
    whatever it then asks for.

*/

(function() {
    'use strict';
    // @include ../shared/lib/wplite.js
    consentRRWpLite('cookieyes', 'reject-unblock');
})();
