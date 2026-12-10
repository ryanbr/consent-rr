/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    WebToffee Cookie Consent 3.x, for a site that withholds something until
    a category is on. Stores and sends the same refusal as
    webtoffee-wcc-reject - and Google consent mode is still told denied -
    while getWccConsent and _wccIsConsentGrantedForCategory tell the page's
    own scripts every category is on.

    Un-parking a tag claims no consent, and uBlock Origin still blocks
    whatever it then asks for.

*/

(function() {
    'use strict';
    // @include ../shared/lib/wplite.js
    consentRRWpLite('webtoffee', 'reject-unblock');
})();
