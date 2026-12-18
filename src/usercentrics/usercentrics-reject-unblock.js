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

    Usercentrics, for a site that withholds a map or a video.

    Stores and sends the same refusal as usercentrics-reject.js - TCF and
    Google consent mode denied, analytics and marketing refused - and
    separately turns on the tenant's maps and videos, by the names in its
    published settings: Google Maps, YouTube, Vimeo, OpenStreetMap, Mapbox,
    Bing Maps, HERE, and Amazon Web Services or Amazon Location. Nothing
    else: a tag manager or a monitoring service filed beside them stays off.
    Where the settings cannot be read, it is usercentrics-reject.js.

*/

(function() {
    'use strict';
    // @include lib/usercentrics-tcf.js
    // @include lib/usercentrics-gpp.js
    // @include lib/usercentrics-core.js
    consentRRUsercentrics('reject-unblock');
})();
