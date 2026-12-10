/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    WebToffee Cookie Consent 3.x, webtoffee-cookie-consent: stands in for
    lite/frontend/js/script.min.js. No banner; the site's own categories,
    read from the _wccConfig the page prints, refused in their own wt_consent
    record at the site's own cookie path - necessary yes, the rest no - with
    the cookies the site files under each refused category erased, as theirs
    does, and their wcc_consent_update and dataLayer push.

    Their gcm.min.js stays and reads the record, so Google consent mode is
    told denied. No consentid is minted, and no geo lookup is made.

*/

(function() {
    'use strict';
    // @include ../shared/lib/wplite.js
    consentRRWpLite('webtoffee', 'reject');
})();
