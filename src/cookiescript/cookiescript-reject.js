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

    Stands in for CookieScript's per-site bundle: no banner, their own
    reject-all record in their cookie, and only the tags they never block
    released. Their IAB layer answers a refusal, as cmpId 374, and the same
    file stands in for their IAB SDK, sdk_cmp.js, where that is fetched.

*/

(function() {
    'use strict';
    // @include lib/cookiescript-core.js
    // @include lib/cookiescript-tcf.js
    consentRRCookieScript('reject', consentRRCookieScriptTcf);
})();
