/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    WP GO MAPS' CONSENT COOKIE, KEPT WHERE THE PAGE WAS TOLD YES.

    CookieYes's module for WP Go Maps (their WordPress plugin's
    frontend/js/wp-google-maps.js, 3.6.0, loaded wherever their banner is,
    web app or not) sets wpgmza-api-consent-given=true for a page whose
    getCkyConsent says the maps category is on, and where WP Go Maps left
    the Maps API out on the server, reloads so the server sends it. It
    clears the cookie on a cookieyes_consent_update that does not accept
    the category.

    The WordPress -unblock resource says yes through the getter and carries
    the stored refusal in that event (the hosted one's event says yes, and
    never cleared it). So on a first visit the event cleared the cookie
    the getter had just set, the reload came back without the API, and
    their once-per-page reload guard left the map blank. The event is kept,
    since their Google consent mode reads it; the cookie is put back after
    it, as theirs writes it, where it was set before the event and the event
    cleared it.

*/

function consentRRWpgmzaKept(w, dispatch) {
    const doc = w.document;
    const given = ( ) => {
        try {
            return /(?:^|;\s*)wpgmza-api-consent-given=true(?:;|$)/.test(doc.cookie);
        } catch ( ex ) {
        }
        return false;
    };
    const before = given();
    dispatch();
    if ( before === false || given() ) { return; }
    try {
        const store = w._ckyConfig;
        const days = store && store._expiry ? store._expiry : 365;
        const expires = new Date(Date.now() + days * 864e5).toUTCString();
        const secure = w.location.protocol === 'https:' ? '; Secure' : '';
        doc.cookie = 'wpgmza-api-consent-given=true; expires=' + expires +
            '; path=/; SameSite=Lax' + secure;
    } catch ( ex ) {
    }
}
