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

    Stands in for OneTrust's otSDKStub.js - and, served for their tcf.stub.js
    or gpp.stub.js, for that stub alone until otSDKStub.js comes; see
    consentRROneTrustStubTag in lib/onetrust-core.js. The page sees a visitor who has
    already turned everything but C0001 down: no banner and no re-prompt - but
    every tag parked behind a category is let go anyway.

    For sites that put the content itself behind a category and would otherwise
    show a placeholder: the compatible one of the two, where onetrust-reject.js
    is the strict one. What is stored and sent carries the same refusal
    onetrust-reject.js does - the OptanonConsent cookie, TCF and GPP.

    What the page itself reads says every category is active, because that is
    what its own gates ask: OnetrustActiveGroups and OptanonActiveGroups, the
    OneTrustLoaded, OptanonLoaded and OneTrustGroupsUpdated entries in
    dataLayer, and the OneTrustGroupsUpdated event. So a tag manager keyed on
    those - GTM's usual OneTrust triggers - fires its tags as it would after
    an accept, and uBlock Origin's own lists are what stand between them and
    the network. Where that matters more than the content, onetrust-reject.js
    is the one to use.

    IAB TCF vendors are answered separately. See lib/onetrust-tcf.js.

*/

(function() {
    'use strict';
    // @include lib/onetrust-core.js
    // @include lib/onetrust-tcf.js
    // @include lib/onetrust-gpp.js
    consentRROneTrust('reject-unblock', consentRRTcf, consentRRGpp);
})();
