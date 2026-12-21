/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Complianz's cookiebanner script, refusing every optional
    category exactly as complianz-reject.js does - and freeing the embeds a
    site most often withholds anyway: YouTube, Vimeo and Google Maps, matched
    by the host the parked tag would load rather than by the category a site
    filed it under.

    The grant is per service, which is their own path rather than ours. On a
    clean_cookies tenant their button for a blocked embed runs
    cmplz_set_service_consent(service, true) and
    cmplz_enable_category('', service) and flips no category at all - read off
    7.5.10's cookiebanner/js/complianz.js. So cmplz_has_consent still answers
    no for marketing, the record still carries deny for every optional
    category, and a tag that is not one of these embeds stays parked.

    What the embed then loads is still the network's to block, as anything
    else is. The url is freed as the page wrote it: there is no rewrite to
    youtube-nocookie.com, because a page whose CSP frame-src names YouTube
    alone would refuse that host.

*/

(function() {
    'use strict';
    // @include lib/complianz-core.js
    // @include lib/complianz-tcf.js
    consentRRComplianz('reject-unblock');
})();
