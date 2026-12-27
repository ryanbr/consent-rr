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

    Stands in for Clickio's per-tenant loader, consent_<sid>.js. No banner,
    nothing consented, and __tcfapi answering with a refusal under their own
    cmpId 63 instead of a stub nothing will replace. Their window.__lxG__consent__
    answers a decided state with Google declined and TCF purpose 1 refused.

    Tags a publisher parked as type="text/clickiocmp" are swept the way their
    own loader sweeps them, and the ones a refusing visitor meets - the paywall
    conditions - are freed, while anything resting on purpose or vendor consent
    is left parked. On meteoweb.eu that frees fifteen of seventeen. See
    lib/clickio-core.js.

*/

(function() {
    'use strict';
    // @include lib/clickio-core.js
    consentRRClickio('reject', consentRRClickioTcf);
})();
