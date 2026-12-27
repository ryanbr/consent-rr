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

    Stands in for Clickio's per-tenant loader, consent_<sid>.js. The page sees
    a visitor who has already agreed: no banner, no re-prompt, Google Consent
    Mode granted, and __tcfapi answering with consent for every purpose and
    vendor under their own cmpId 63.

    For the pages that gate an embed or a player on the consent signal, and for
    the ones that park it as type="text/clickiocmp" behind purpose consent, this
    is the build that answers them: granting is the one thing that frees a
    purpose-gated tag. See lib/clickio-core.js.

*/

(function() {
    'use strict';
    // @include lib/clickio-core.js
    consentRRClickio('accept', consentRRClickioTcf);
})();
