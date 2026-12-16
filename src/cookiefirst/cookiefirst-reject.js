/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for CookieFirst: a site's settings file,
    consent.cookiefirst.com/sites/<host>-<key>/consent.js, or their banner,
    consentBanner.no-autoblock.js.

    No banner, and their own Reject all in their own record, the
    cookiefirst-consent cookie and localStorage, with a fresh timestamp.
    Their returning-visit events go to window, their data layer gets their
    pushes and a denied Google consent mode update, and window.CookieFirst
    answers as theirs does after a refusal.

    The page's own tags parked with data-cookiefirst-category stay parked,
    but for a necessary one, which their banner frees on every load. Use
    cookiefirst-reject-unblock.js on a site that withholds something until
    a category is on.

*/

(function() {
    'use strict';
    // @include lib/cookiefirst-core.js
    consentRRCookieFirst('reject');
})();
