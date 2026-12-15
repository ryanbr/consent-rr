/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Consently, app.consently.net/consently.js, for a site that
    withholds something until a category is on.

    The same stored refusal as consently-reject.js, and the same denied
    Google consent mode default - while cc:onConsent tells the page every
    category is accepted, and the page's own tags parked with data-category
    are freed, as their Accept all frees them.

*/

(function() {
    'use strict';
    // @include lib/consently-core.js
    consentRRConsently('reject-unblock');
})();
