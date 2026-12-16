/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Their standalone CCPA script, ccpa.sp-prod.net/ccpa.js (also served at
    cdn.privacy-mgmt.com/ccpa.js): older than either wrapper, configured
    through window._sp_ccpa rather than _sp_, and with a queue of its own,
    _sp_ccpa_queue. It does nothing at all without window._sp_ccpa.

    What it puts up, in its order (build last modified 28 Oct 2026):

      - at once: _sp_ccpa.version "1.1.0", requestUUID, addEventListener,
        removeEventListener, delete_consent_cookies, and the page's
        config.events registered as listeners;
      - once their service has answered: loadPrivacyManager and
        loadPrivacyManagerModal, the events of whichever branch the config
        picks, the page's __uspapi stub taken - its hasSeenCCPAMessage hook
        replays the stub's queue, __uspapi.a - and last the queue drained,
        each function called with _sp_ccpa, push replaced to call at once.

    The events, with no message to show:

        getDnsMsgMms set          onMessageReceiveData [{msg_id: 0}], then
                                  onConsentReady [consentUUID, euconsent]
        alwaysDisplayDns set      onSPPMObjectReady
        neither (the default)     nothing

    onConsentReady's pair is their two cookies as they stand - consentUUID,
    and euconsent or their constant BOS22d1OS22d1AGABAENBfAAAAAgmAAA where
    there is none.

    __uspapi is the US layer's, put up as their ccpa chunk puts it up: only
    over the page's stub, getuspdata answering 1YYN, getcustomvendorrejects
    (null, false), their own failure path - a list of rejected vendors is
    their service's, and an empty one would read as nothing rejected.

*/

function consentRRSourcepointCcpa(installUs, mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'sourcepoint-' + (mode === 'accept' ? 'accept' : 'reject');
    const VERSION = '@@VERSION@@';
    // Theirs: N.version, from their own package.json - not core-js's 2.6.10,
    // which is the other version string in the file.
    const CCPA_VERSION = '1.1.0';
    const NO_EUCONSENT = 'BOS22d1OS22d1AGABAENBfAAAAAgmAAA';

    const isObject = value => typeof value === 'object' && value !== null;

    // Theirs reads a cookie with "(name=\S[^;]*)" and splits on "=".
    const cookie = key => {
        try {
            for ( const part of String(doc.cookie).split(';') ) {
                const at = part.indexOf('=');
                if ( at === -1 ) { continue; }
                if ( part.slice(0, at).trim() !== key ) { continue; }
                const value = part.slice(at + 1).trim();
                return value !== '' ? value : null;
            }
        } catch ( ex ) {
        }
        return null;
    };

    const uuid = ( ) => {
        try {
            const bytes = new Uint8Array(16);
            w.crypto.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = [];
            for ( const byte of bytes ) {
                hex.push((byte < 16 ? '0' : '') + byte.toString(16));
            }
            const text = hex.join('');
            return [
                text.slice(0, 8), text.slice(8, 12), text.slice(12, 16),
                text.slice(16, 20), text.slice(20),
            ].join('-');
        } catch ( ex ) {
        }
        return '';
    };

    const install = sp => {
        const config = sp.config;
        const listeners = new Map();
        const listen = (name, fn) => {
            if ( typeof fn !== 'function' ) { return; }
            if ( listeners.has(name) === false ) { listeners.set(name, []); }
            listeners.get(name).push(fn);
        };
        // Theirs calls each with fn.apply(null, args) and logs a throw.
        let events = 0;
        const fire = (name, args) => {
            events += 1;
            for ( const fn of listeners.get(name) || [] ) {
                try {
                    fn.apply(null, args || []);
                } catch ( ex ) {
                }
            }
        };

        const surface = {
            version: CCPA_VERSION,
            requestUUID: uuid(),
            addEventListener: (name, fn) => { listen(name, fn); },
            // Theirs empties the event's whole list, whichever function is
            // named: its filter callback returns nothing.
            removeEventListener: name => { listeners.delete(name); },
            // Theirs asks their service which cookies to drop. None of theirs
            // is written here, so there is nothing to ask about.
            delete_consent_cookies: ( ) => Promise.resolve(),
        };
        for ( const key of Object.keys(surface) ) {
            try {
                sp[key] = surface[key];
            } catch ( ex ) {
            }
        }
        sp.consentRR = { name: NAME, version: VERSION };
        if ( isObject(config.events) ) {
            for ( const name of Object.keys(config.events) ) {
                listen(name, config.events[name]);
            }
        }

        const pass = ( ) => {
            // Theirs opens their privacy manager, an iframe served by what
            // was replaced. These resolve and open nothing.
            try {
                sp.loadPrivacyManager = ( ) => Promise.resolve();
                sp.loadPrivacyManagerModal = ( ) => Promise.resolve();
            } catch ( ex ) {
            }
            if ( config.alwaysDisplayDns ) {
                fire('onSPPMObjectReady');
            } else if ( config.getDnsMsgMms ) {
                fire('onMessageReceiveData', [ { msg_id: 0 } ]);
                fire('onConsentReady', [
                    cookie('consentUUID'),
                    cookie('euconsent') || NO_EUCONSENT,
                ]);
            }
            let usp = 'none';
            try {
                const us = installUs({ ccpa: {} }, (( ) => {
                    try {
                        return w.navigator.globalPrivacyControl === true;
                    } catch ( ex ) {
                    }
                    return false;
                })());
                if ( us !== null && us.install().includes('usp') ) { usp = 'usp'; }
            } catch ( ex ) {
            }
            let queued = 0;
            try {
                const run = fn => {
                    try {
                        if ( typeof fn === 'function' ) { fn(sp); }
                    } catch ( ex ) {
                    }
                };
                const queue = Array.isArray(w._sp_ccpa_queue) ? w._sp_ccpa_queue : [];
                queued = queue.length;
                queue.forEach(run);
                sp.processedQueue = queue;
                w._sp_ccpa_queue = Object.defineProperties([], {
                    push: { value: run },
                });
            } catch ( ex ) {
            }
            if ( typeof console !== 'object' ) { return; }
            if ( typeof console.info !== 'function' ) { return; }
            console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION + ' ccpa.js' +
                ' us=' + usp + ' events=' + events + ' queued=' + queued
            );
        };

        // Theirs gets here behind two calls to their service, so a listener a
        // later script adds is heard: the pass waits for the document.
        try {
            if ( doc.readyState === 'loading' ) {
                doc.addEventListener('DOMContentLoaded', pass, { once: true });
            } else {
                w.setTimeout(pass, 0);
            }
        } catch ( ex ) {
            pass();
        }
    };

    // Theirs starts with "if (window._sp_ccpa)", and so does this: on a page
    // with only _sp_, or a second copy of this, it does nothing. Returns
    // whether there is anything left to wait for. Installed once: install
    // marks _sp_ccpa, and a look after that finds the mark.
    const attempt = ( ) => {
        try {
            const sp = w._sp_ccpa;
            if ( isObject(sp) === false ) { return false; }
            if ( sp.consentRR !== undefined ) { return false; }
            if ( isObject(sp.config) === false ) { return true; }
            install(sp);
        } catch ( ex ) {
        }
        return false;
    };
    // A scriptlet sees _sp_ccpa the moment it is assigned, which can be
    // before its config is: "window._sp_ccpa = window._sp_ccpa || {}" and
    // the config a line later. Theirs only ever runs after both, so this
    // looks again where the page's own scripts have run by - the next task,
    // DOMContentLoaded, load - and stops at the first that installs. An
    // element with id="_sp_ccpa" never gets a config and is left alone.
    const start = ( ) => {
        if ( attempt() === false ) { return; }
        try {
            w.setTimeout(attempt, 0);
            if ( doc.readyState === 'loading' ) {
                doc.addEventListener('DOMContentLoaded', attempt, { once: true });
            }
            if ( doc.readyState !== 'complete' ) {
                w.addEventListener('load', attempt, { once: true });
            }
        } catch ( ex ) {
        }
    };
    consentRRWhenPresent(w, { globals: [ '_sp_ccpa' ] }, start);
}
