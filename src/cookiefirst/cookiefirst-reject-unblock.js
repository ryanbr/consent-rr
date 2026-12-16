/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for CookieFirst, for a site that withholds something until a
    category is on.

    The same stored refusal as cookiefirst-reject.js, and the same denied
    Google consent mode update - while window.CookieFirst, their events and
    their cf_consent_* data-layer pushes tell the page every category is
    accepted, and the page's own parked tags are freed, as their Accept all
    frees them.

*/

(function() {
    'use strict';
    // @include lib/cookiefirst-core.js
    consentRRCookieFirst('reject-unblock');
})();
