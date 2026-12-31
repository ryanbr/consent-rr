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

    Stands in for PD Privacy Service's PrivacyService_Loader.bundle.js. The page
    sees a visitor who consented to nothing: no consent wall, no Usercentrics
    loaded behind it, and the PD_PS API their pages call answering no for every
    vendor.

*/

(function() {
    'use strict';
    // @include lib/pdprivacy-core.js
    consentRRPdPrivacy();
})();
