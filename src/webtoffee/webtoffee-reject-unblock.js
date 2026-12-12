/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    WebToffee's GDPR Cookie Consent for WordPress, for a site that withholds
    something until a category is on.

    Stores the same refusal as webtoffee-reject.js - their three records all
    say no - and separately tells the page that every category is allowed,
    then releases what their blocker parked, by their own contract:

        script[data-cli-class="cli-blocker-script"]
        data-cli-src, data-cli-script-type, data-cli-label,
        data-cli-placeholder, data-cli-element-position

    The copy carries the tag's own attributes, minus their data-cli-*
    markers, is typed text/javascript - data-cli-script-type is their
    category, not a type - runs from the tag's own src, or data-cli-src where
    that is all it has, and takes its id from data-cli-id. Released at ready, one after
    another in document order, each waiting for the one before to load, as
    their seq() does. An iframe or an image of theirs goes back to its own
    src in place, as their renderSrcElement does it. The page hears an
    acceptance - their event and its accept callback.

    Freeing a tag claims no consent, and uBlock Origin still blocks whatever
    it then asks for.

*/

(function() {
    'use strict';
    // @include lib/webtoffee-core.js
    consentRRWebToffee('reject-unblock');
})();
