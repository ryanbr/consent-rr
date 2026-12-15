/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Consently, app.consently.net/consently.js - a fork of
    CookieConsent 3.0.1 that loads its settings from their own server.

    No banner, and their own Reject all in their own record, the "consently"
    cookie - or localStorage, where their tag says data-storage="local" -
    with a consentId made here, because theirs comes from a consent log a
    blocker keeps it from, and without one their banner is back every visit.
    Google consent mode gets the denied default their script sends when it
    cannot load its settings. cc:consently-initialized and cc:onConsent go
    to window, as theirs do.

    The page's own tags parked with data-category stay parked, but for an
    essential one, which their blocker frees on every load. Use
    consently-reject-unblock.js on a site that withholds something until a
    category is on.

*/

(function() {
    'use strict';
    // @include lib/consently-core.js
    consentRRConsently('reject');
})();
