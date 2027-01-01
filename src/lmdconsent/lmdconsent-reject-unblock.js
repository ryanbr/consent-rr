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

    The Le Monde group's CMP, for a page whose embeds a refusal leaves off:
    the same refusal of ads, analytics and personalization as
    lmdconsent-reject.js, with their own two embed purposes, mediaPlatforms
    (YouTube, Dailymotion, Spotify) and social (X, Instagram, Facebook), on.

*/

(function() {
    'use strict';
    // @include lib/lmdconsent-core.js
    consentRRLmdConsent(true);
})();
