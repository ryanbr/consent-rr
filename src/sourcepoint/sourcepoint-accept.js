/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Sourcepoint's unified wrapper, as sourcepoint-reject.js
    does, granting rather than refusing - for a wall that keeps the page shut
    until the answer is yes. Per site, never a default.

    The TC string in euconsent-v2 and from __tcfapi consents to every
    purpose and to every vendor id up to 2000, discloses them, and consents
    to the publisher's own purposes; their consentedAll and consentedToAll
    say yes. No legitimate interest, no special feature, no Google
    additional consent. Everything else - their _sp_ surface, their event
    callbacks in their order, a US campaign's refusal, their standalone
    ccpa.js - is as under sourcepoint-reject.js.

    A string that consents to 2000 vendor ids is read by every one of them
    that asks.

*/

(function() {
    'use strict';
    // @include lib/sourcepoint-tcf.js
    // @include lib/sourcepoint-us.js
    // @include lib/sourcepoint-core.js
    // @include lib/sourcepoint-ccpa.js
    consentRRSourcepoint(consentRRSourcepointTcf, consentRRSourcepointUs, 'accept');
    consentRRSourcepointCcpa(consentRRSourcepointUs, 'accept');
})();
