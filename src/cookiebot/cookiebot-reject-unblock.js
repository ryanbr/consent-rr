/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Cookiebot, for a site that withholds something until a category is
    consented to - japan.go.jp builds its video player only when
    Cookiebot.consent says preferences, statistics and marketing.

    Stores and sends the same refusal as reject: their cookie with necessary
    alone, Google's consent mode denied, the decline events. The page reads
    the three categories as on, so its own checks pass and the tags their
    blocker parked are let go by their own rules.

    Un-parking a tag claims no consent, and uBlock Origin still blocks
    whatever it then asks for.

*/

(function() {
    'use strict';
    // @include lib/cookiebot-core.js
    consentRRCookiebot('reject-unblock');
})();
