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

    For United Internet's portals - web.de, gmx and mail.com. A visit without
    their consent cookies is sent to a full-page consent wall,
    /consent-management/ or /consentpage, by an inline script at the top of
    the page's head: there is no file of theirs to replace, so this runs as a
    scriptlet before it, and the wall's form is not sent. The page stays, in
    their own default with no consent.

*/

(function() {
    'use strict';
    // @include lib/uimconsent-core.js
    consentRRUimConsent();
})();
