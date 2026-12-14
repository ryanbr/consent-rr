/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/ryanbr/consent-rr

    CookieScript, for a site that withholds a video, a map or another embed.

    Stores and sends the same refusal as cookiescript-reject.js - their
    record says reject, Google consent mode is told denied, and the IAB
    string grants nothing - and separately tells the page that their
    functionality category is on, the one that by their own definition
    tracks nothing: their instance, their category events and the data
    layer's. The tags their blocker parked behind strict or functionality are
    freed, and so is every parked iframe not filed under performance, and
    YouTube, Vimeo and Google Maps in any category and any form. Scripts and
    images behind performance, targeting and unclassified stay parked.

    Freeing a tag claims no consent, and uBlock Origin still blocks whatever
    it then asks for.

*/

(function() {
    'use strict';
    // @include lib/cookiescript-core.js
    // @include lib/cookiescript-tcf.js
    consentRRCookieScript('reject-unblock', consentRRCookieScriptTcf);
})();
