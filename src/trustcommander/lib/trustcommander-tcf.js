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

    The IAB layer for Commanders Act's TrustCommander, on a tenant that runs
    the IAB's framework. There the container itself puts up a __tcfapi stub
    and its locator frame, and adds their module,
    cdn.trustcommander.net/iab-tcfapi/tcfapi.js, which takes the stub over
    only once the banner has set the vendor list, or a record is cached from
    an earlier visit - and until then looks again every 100ms. With the
    banner replaced, nothing would ever answer. Read off tcfapi.js 0.8.37:

      cmpId 90, cmpVersion 3      their constants
      apiVersion "2.2"            their ping
      publisherCC FR              their default
      isServiceSpecific true      their constant
      vendor list 190, policy 5   the list current as this was written;
                                  theirs takes the banner's
      displayStatus hidden        theirs, with a choice on record
      a refusal                   no purpose, vendor, special feature or
                                  publisher purpose selected

    Theirs answers ping, getTCData, addEventListener and
    removeEventListener, and refuses anything else. It takes a version that
    is a number of 5 or less and not 1 - so 2, "2" and 0, but not none.
    removeEventListener answers with one argument, true or false. Their
    module still loads, and takes __tcfapi over wherever it finds a record
    it cached; this relay is quiet from then on.

*/

// @include ../../shared/lib/relay.js

function consentRRTrustCommanderTcf(language) {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 90;
    const CMP_VERSION = 3;
    const VENDOR_LIST_VERSION = 190;
    const POLICY_VERSION = 5;
    const PUBLISHER_CC = 'FR';

    // Theirs: the first two letters of the language it shows, upper case.
    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /^[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };
    const consentLanguage = twoLetters(language, 'EN');

    const bitWriter = ( ) => {
        const chunks = [];
        const push = (value, width) => {
            let text = Math.max(0, Math.floor(value)).toString(2);
            if ( text.length > width ) { text = text.slice(-width); }
            chunks.push(text.padStart(width, '0'));
        };
        const pushLetters = letters => {
            for ( const letter of letters ) {
                push(letter.charCodeAt(0) - 65, 6);
            }
        };
        const pushNone = width => {
            chunks.push(''.padStart(width, '0'));
        };
        const pushNoVendors = ( ) => {
            push(0, 16);                // max vendor id, so nothing follows
            push(0, 1);                 // bit field encoding, of width zero
        };
        const toString = ( ) => {
            let stream = chunks.join('');
            while ( stream.length % 6 !== 0 ) { stream += '0'; }
            let out = '';
            for ( let i = 0; i < stream.length; i += 6 ) {
                out += B64.charAt(parseInt(stream.slice(i, i + 6), 2));
            }
            return out;
        };
        return { push, pushLetters, pushNone, pushNoVendors, toString };
    };

    const now = new Date();
    const midnight = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    );

    const encodeCoreString = ( ) => {
        const {
            push, pushLetters, pushNone, pushNoVendors, toString,
        } = bitWriter();
        push(2, 6);                     // TC string version
        push(midnight / 100, 36);       // created
        push(midnight / 100, 36);       // last updated
        push(CMP_ID, 12);
        push(CMP_VERSION, 12);
        push(0, 6);                     // consent screen
        pushLetters(consentLanguage);
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(1, 1);                     // service specific
        push(0, 1);                     // standard stacks and texts
        pushNone(12);                   // special features: none opted into
        pushNone(24);                   // purpose consents: none
        pushNone(24);                   // purpose legitimate interests: none
        push(0, 1);                     // purpose one treatment
        pushLetters(PUBLISHER_CC);
        pushNoVendors();                // vendor consents: none
        pushNoVendors();                // vendor legitimate interests: none
        push(0, 12);                    // publisher restrictions: none
        return toString();
    };

    // The vendors disclosed to the visitor: none, as this grants no vendor
    // anything.
    const encodeDisclosedSegment = ( ) => {
        const { push, toString } = bitWriter();
        push(1, 3);                     // segment type
        push(0, 16);                    // max vendor id: none disclosed
        push(0, 1);                     // bit field, of width zero
        return toString();
    };

    const encodePublisherSegment = ( ) => {
        const { push, pushNone, toString } = bitWriter();
        push(3, 3);                     // segment type
        pushNone(24);                   // publisher consents: none
        pushNone(24);                   // publisher legitimate interests: none
        push(0, 6);                     // no custom purposes
        return toString();
    };

    const tcString = encodeCoreString() + '.' + encodeDisclosedSegment() + '.' +
        encodePublisherSegment();

    const tcData = ( ) => ({
        tcString,
        tcfPolicyVersion: POLICY_VERSION,
        cmpId: CMP_ID,
        cmpVersion: CMP_VERSION,
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        isServiceSpecific: true,
        useNonStandardTexts: false,
        publisherCC: PUBLISHER_CC,
        purposeOneTreatment: false,
        purpose: { consents: {}, legitimateInterests: {} },
        vendor: { consents: {}, legitimateInterests: {}, disclosedVendors: {} },
        specialFeatureOptins: {},
        publisher: {
            consents: {},
            legitimateInterests: {},
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

    const pingData = ( ) => ({
        gdprApplies: true,
        cmpLoaded: true,
        cmpStatus: 'loaded',
        displayStatus: 'hidden',
        apiVersion: '2.2',
        cmpVersion: CMP_VERSION,
        cmpId: CMP_ID,
        gvlVersion: VENDOR_LIST_VERSION,
        tcfPolicyVersion: POLICY_VERSION,
    });

    const callSafely = (callback, ...args) => {
        try {
            callback(...args);
        } catch(ex) {
        }
    };

    // The api, the frame their stub names it by, and its message keys.
    const APIS = [
        [ '__tcfapi', '__tcfapiLocator', '__tcfapiCall', '__tcfapiReturn' ],
    ];

    const install = ( ) => {
        const doc = w.document;
        const listeners = [];
        let nextListenerId = 0;
        const relay = consentRRRelayWatch(w);
        const api = (command, version, callback, parameter) => {
            relay.seen(command, version);
            if ( typeof callback !== 'function' ) { return; }
            const asked = Number(version);
            if ( (asked !== 1 && asked <= 5) === false ) {
                callSafely(callback, null, false);
                return;
            }
            switch ( command ) {
            case 'ping':
                callSafely(callback, pingData(), true);
                break;
            case 'getTCData':
                if ( parameter && (Array.isArray(parameter) === false ||
                    parameter.some(id => typeof id !== 'number' || (id > 0) === false)) )
                {
                    callSafely(callback, null, false);
                    break;
                }
                callSafely(callback, tcData(), true);
                break;
            case 'addEventListener': {
                nextListenerId += 1;
                listeners.push(nextListenerId);
                callSafely(callback,
                    Object.assign(tcData(), { listenerId: nextListenerId }), true);
                break;
            }
            case 'removeEventListener': {
                const at = listeners.indexOf(parameter);
                if ( at !== -1 ) { listeners.splice(at, 1); }
                callSafely(callback, at !== -1);
                break;
            }
            default:
                callSafely(callback, null, false);
                break;
            }
        };

        const queued = [];
        for ( const [ name ] of APIS ) {
            try {
                const stub = w[name];
                if ( typeof stub !== 'function' ) { continue; }
                const parked = stub();
                if ( Array.isArray(parked) ) { queued.push(...parked); }
            } catch(ex) {
            }
        }

        try {
            for ( const [ name ] of APIS ) { w[name] = api; }
        } catch(ex) {
            return false;
        }
        if ( w.__tcfapi !== api ) { return false; }

        for ( const call of queued ) {
            if ( Array.isArray(call) === false ) { continue; }
            try {
                api(call[0], call[1], call[2], call[3]);
            } catch(ex) {
            }
        }

        // At document_start there is no body yet: try again every 5ms while
        // the document is still arriving, and stop once it has arrived.
        const addLocatorFrames = ( ) => {
            try {
                if ( doc.body === null ) {
                    if ( doc.readyState === 'loading' ) {
                        w.setTimeout(addLocatorFrames, 5);
                    }
                    return;
                }
                for ( const [ , locator ] of APIS ) {
                    if ( w.frames[locator] !== undefined ) { continue; }
                    const frame = doc.createElement('iframe');
                    frame.style.cssText = 'display:none';
                    frame.name = locator;
                    doc.body.appendChild(frame);
                }
            } catch(ex) {
            }
        };
        addLocatorFrames();

        w.addEventListener('message', ev => {
            let payload = ev.data;
            let wasString = false;
            if ( typeof payload === 'string' ) {
                try {
                    payload = JSON.parse(payload);
                    wasString = true;
                } catch(ex) {
                    return;
                }
            }
            if ( typeof payload !== 'object' || payload === null ) { return; }
            for ( const [ , , callKey, returnKey ] of APIS ) {
                const call = payload[callKey];
                if ( typeof call !== 'object' || call === null ) { continue; }
                if ( ev.source === null || ev.source === undefined ) { return; }
                // Their module has taken __tcfapi over - from a record it
                // cached - and their stub's relay answers by it now.
                if ( w.__tcfapi !== api ) { return; }
                // Answered already, by a relay of the page's own that runs
                // first - their container's stub's.
                if ( relay.answered(call.command, call.version) ) { return; }
                api(call.command, call.version, (returnValue, success) => {
                    let response = {
                        [returnKey]: {
                            returnValue,
                            success,
                            callId: call.callId,
                        },
                    };
                    if ( wasString ) { response = JSON.stringify(response); }
                    try {
                        ev.source.postMessage(
                            response,
                            ev.origin === 'null' ? '*' : ev.origin
                        );
                    } catch(ex) {
                    }
                }, call.parameter);
                return;
            }
        });
        return true;
    };

    return { tcString, install };
}
