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

    Stands in for the Le Monde group's own CMP - cmp.<site>/js/<brand>.min.js
    on lemonde.fr, telerama.fr, courrierinternational.com, lavie.fr,
    nouvelobs.com and huffingtonpost.fr. The page reads a visitor who refused
    all five of their purposes: no banner and no wall, nothing sent to their
    consent api, and their embeds left behind the page's own refusal.

*/

(function() {
    'use strict';
    // @include lib/lmdconsent-core.js
    consentRRLmdConsent(false);
})();
