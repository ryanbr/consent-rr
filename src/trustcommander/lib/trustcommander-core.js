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

    Commanders Act's TrustCommander, the consent banner of their TagCommander
    tag manager. A site loads its container,

      cdn.tagcommander.com/<site>/tc_<name>_<n>.js

    which is window.tC and carries the whole privacy module - the cookie,
    the gating of its tags, the cact('consent.*') api and the events - and
    which then adds the banner with tC.script.add:

      cdn.trustcommander.net/privacy/<site>/privacy_v2_<id>.js

    or the page adds it with a tag of its own, after the container. The
    banner is that site's settings - its categories, vendors and texts -
    and the interface. Read off privacy_v2_38.js (group.vig) and
    privacy_v2_129.js (edf.fr), and the containers that load them:

      the record      TC_PRIVACY (a site may rename it with
                      window.tc_privacy_cookie_name) and TC_PRIVACY_CENTER,
                      written by the container's tC.privacy.saveConsent;
                      a leading 1 is an opt-out of everything
      a refusal       saveConsent({ optin: false }) - the cookie, then
                      before-consent-update, consent-ready on a first
                      save, consent-update and consent-updated on
                      tC.eventTarget, which is what cact('consent.onReady')
                      callbacks wait on
      their log       saveConsent sends the choice to their servers unless
                      sendHit is false; here it is false
      the IAB         on a tenant that runs it, the container's __tcfapi
                      stub, for their iab-tcfapi/tcfapi.js - see
                      trustcommander-tcf.js
      their window    tC.privacyCenter.showPrivacyCenter, which a site's
                      "cookie settings" link calls, and the banner's other
                      entry points and cact('consentCenter.show') and kin

    So this saves a refusal with their own code, which writes their record in
    their format and wakes whatever waits on it, and puts nothing on screen.

    Served in place of the banner only. Their container is window.tC on
    sites that use the tag manager without the banner - tf1info.fr, which
    moved to Didomi - so the global is no sign the banner is wanted, and
    injected as a scriptlet this does nothing.

*/

// @include ../../shared/lib/present.js
// @include trustcommander-tcf.js

function consentRRTrustCommander(mode = 'reject') {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'trustcommander-' + mode;
    const noop = ( ) => { };

    const say = line => {
        try {
            w.console.info('[consent-rr] ' + NAME + ' ' + VERSION + ' ' + line);
        } catch(ex) {
        }
    };

    const consentMode = ( ) => {
        try {
            if ( w.dataLayer === null || w.dataLayer === undefined ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            if ( typeof layer.push !== 'function' ) { return 'none'; }
            const denied = ( ) => ({
                ad_storage: 'denied',
                analytics_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
            });
            const gtag = function() { layer.push(arguments); };
            let hasDefault = false;
            for ( const entry of Array.from(layer) ) {
                if ( entry instanceof Object && entry.length >= 3 &&
                    entry[0] === 'consent' && entry[1] === 'default' )
                {
                    hasDefault = true;
                    break;
                }
            }
            if ( hasDefault === false ) {
                gtag('consent', 'default', Object.assign(denied(), { wait_for_update: 500 }));
            }
            gtag('consent', 'update', denied());
            return hasDefault ? 'update' : 'default+update';
        } catch(ex) {
        }
        return 'none';
    };

    // Their container, with its privacy module. A page element with
    // id="tC" is window.tC too, and has no privacy module.
    const container = ( ) => {
        try {
            const tC = w.tC;
            const privacy = tC && tC.privacy;
            if ( privacy && typeof privacy.saveConsent === 'function' &&
                typeof privacy.getConsent === 'function' )
            {
                return tC;
            }
        } catch(ex) {
        }
        return null;
    };

    const start = ( ) => {
        const tC = container();
        if ( tC === null ) {
            say('container=none');
            return;
        }
        const privacy = tC.privacy;
        // Does nothing the second time it is served.
        if ( privacy.consentRR !== undefined ) { return; }
        privacy.consentRR = VERSION;

        // Their banner, which a site's own links and buttons open, close or
        // answer: there is none. The banner's own entry points, so a click
        // on one does nothing rather than throw.
        try {
            if ( tC.privacyCenter === null || typeof tC.privacyCenter !== 'object' ) {
                tC.privacyCenter = {};
            }
            tC.privacyCenter.showPrivacyCenter = noop;
            tC.privacyCenter.getSettings = noop;
            for ( const name of [
                'showPrivacyCenter', 'showBanner', 'showPrivacy', 'closePrivacyCenter',
                'close', 'closeBanner', 'setOptinAll', 'setOptoutAll',
            ] ) {
                privacy[name] = noop;
            }
        } catch(ex) {
        }
        // And their cact commands for it, which the container does not have:
        // the banner adds them. Theirs are left where the container has one.
        try {
            const cact = tC.cact;
            if ( cact !== null && typeof cact === 'object' ) {
                for ( const name of [
                    'consentBanner.show', 'consentBanner.hide',
                    'consentCenter.show', 'consentCenter.hide',
                ] ) {
                    if ( typeof cact[name] === 'function' ) { continue; }
                    cact[name] = noop;
                    cact[name]._tc_version = 3;
                }
            }
        } catch(ex) {
        }

        // On a tenant that runs the IAB's framework, their container has put
        // up a __tcfapi stub - a queue - for their tcfapi.js, which waits on
        // the banner: answered here instead, with the refusal, before the
        // save, whose own getTCData call it answers too. A __tcfapi that is
        // not such a queue is somebody else's, and left alone.
        let tcf = 'none';
        try {
            if ( typeof w.__tcfapi === 'function' && Array.isArray(w.__tcfapi()) ) {
                let language = 'en';
                try {
                    language = w.navigator.language || 'en';
                } catch(ex) {
                }
                tcf = consentRRTrustCommanderTcf(language).install() ? 'refused' : 'theirs';
            }
        } catch(ex) {
        }

        // A stored refusal is left as it is: their container read it as it
        // loaded and has said so. Anything else - no record, or a choice
        // that consents to something - is saved over with a refusal.
        let status = 'unset';
        try {
            status = privacy.getConsent({ pretty: true }).consent.status;
        } catch(ex) {
        }
        let consent = 'kept';
        if ( status !== 'all-off' ) {
            try {
                privacy.saveConsent({
                    optin: false,
                    action: 'banner_button',
                    categoryList: '',
                    vendorList: '',
                    sendHit: false,
                });
                // Theirs saves nothing, silently, where cookies are off.
                // getConsent reads a cached copy of the record, which only
                // init() refreshes - theirs does it in a save only through
                // consent mode, which a site can turn off.
                if ( typeof privacy.init === 'function' ) { privacy.init(); }
                consent = privacy.getConsent({ pretty: true }).consent.status === 'all-off'
                    ? 'refused' : 'blocked';
            } catch(ex) {
                consent = 'failed';
            }
        }

        let gcm = 'later';
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', consentMode, { once: true });
        } else {
            gcm = consentMode();
        }
        say('consent=' + consent + ' tcf=' + tcf + ' gcm=' + gcm);
    };

    // Served in place of the banner, this runs at once: the container that
    // asked for it is there. No global is named, so injected as a scriptlet
    // it never runs - their container is no sign of the banner.
    consentRRWhenPresent(w, { globals: [] }, start);
}
