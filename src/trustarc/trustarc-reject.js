/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for TrustArc, consent.trustarc.com/notice?domain=<domain> or
    /v2/notice/<cmId>, and consent.truste.com/notice -
    the notice a site loads for its own domain.

    No banner, and their own refusal in their own cookies and localStorage,
    where theirs writes it: notice_preferences and notice_gdpr_prefs at
    required only, their cmapi_cookie_privacy and tag manager blocklist, and
    a TAconsentID. truste.cma and PrivacyManagerAPI answer as theirs do
    after it, by call and by postMessage, and their returning-visit events
    go to document.body.
    __uspapi answers opted out, and a captcha their auto-blocker holds is
    let go.

*/

(function() {
    'use strict';
    // @include lib/trustarc-usp.js
    // @include lib/trustarc-core.js
    consentRRTrustArc('reject');
})();
