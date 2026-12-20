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

    Sirdata's CMP, consentframework.com, refused as sirdata-reject.js does,
    but every tag the site parked with data-cmp-src is freed, as theirs
    frees one only on consent, and YouTube embeds are taken back from the
    wall their youtube-iframe.js puts them behind. For a site whose comments
    or video wait on consent; the record, the TCF answer and consent mode
    stay a refusal.

*/

(function() {
    'use strict';
    // @include lib/sirdata-core.js
    consentRRSirdata('reject-unblock');
})();
