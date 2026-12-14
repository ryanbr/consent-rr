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

    Stands in for Cookie Information's uc.js, for a site that withholds a video,
    a map or another embed until a category is on. The same stored and sent
    refusal as cookieinformation-reject.js - the cookie approves the necessary
    category alone, and consent mode is denied - while the page is told the
    functional category is on as well, the iframes they parked are let go - not
    one filed under statistic - and YouTube, Vimeo and Google Maps go in any
    category and form. Other scripts and images behind marketing, statistic and
    unclassified stay parked.

    Un-parking an embed claims no consent, and uBlock Origin still blocks
    whatever it then asks for.

*/

(function() {
    'use strict';
    // @include lib/cookieinformation-core.js
    consentRRCookieInformation('reject-unblock');
})();
