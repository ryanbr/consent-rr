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

    The IAB layer for OpenCMP, Traffective's TCF v2 CMP. Their core,
    tcf-v2/platforms/modern/cmp-latest.js, is @iabtcf/core and
    @iabtcf/cmpapi bundled with their own flow on top, so the API's shapes
    are the IAB library's. Read off that core:

      cmpId 21, cmpVersion 2      constants in their config class
      apiVersion "2"              @iabtcf/cmpapi's CmpApiModel
      publisherCC DE              their consent model sets it, not the tenant
      isServiceSpecific true      the same
      vendor list 190             the published list, read 23 December 2026.
                                  189 was read off serienjunkies.de's own
                                  copy, fetched from their CDN beside its
                                  settings; that file could not be reached to
                                  read again, so this follows the published
                                  list rather than a tenant's copy of it
      policy version 5            the same list's tcfPolicyVersion
      a refusal                   their rejectEverything() empties purpose
                                  consents and legitimate interests, vendor
                                  consents and legitimate interests, and the
                                  special features alike

    Their command table, read off the enum their dispatcher keys on, is
    ping, getTCData, getInAppTCData, getVendorList, addEventListener and
    removeEventListener. All six are answered.

    getVendorList theirs answers with the list's own getJson(): the header
    below, then purposes, special purposes, features, special features,
    stacks, data categories and vendors, with standardTexts where the list
    carries them. Its parameter is a list version and theirs defaults it to
    the one its model holds; another version is fetched from their archives
    - archives/vendor-list-v<VERSION>.json - and theirs answers only once
    that fetch resolves, so a version it cannot fetch leaves it never
    calling back at all. Answered here for the one version this names, and
    refused for any other, because there is no list behind this and nothing
    fetches one. The header is the published list's own, read 17 December
    2026, and every map is empty - 1247 vendors and 11 purposes are 957 KB,
    which a resource cannot carry. An empty map reads as no vendor and no
    purpose being on the list, which only restricts: a vendor that looks
    itself up finds it is not there. standardTexts is left out, as theirs
    leaves it out for a list without them.

    Their own commands, registered on top of the IAB ones: showUi and
    openPage answer false, which is what theirs answers on its dev path,
    because there is no interface here to open. The rest of theirs - their
    getTCData extras, setConsentString, clearConsent and the like - work on
    a model this does not have, and are refused as an unknown command is.

*/

// @include ../../shared/lib/relay.js

function consentRROpenCmpTcf(language) {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 21;
    const CMP_VERSION = 2;
    const VENDOR_LIST_VERSION = 190;
    const POLICY_VERSION = 5;
    // The published list's own header, beside the version above.
    const GVL_SPEC_VERSION = 3;
    const GVL_LAST_UPDATED = '2026-12-17T16:00:19Z';
    const PUBLISHER_CC = 'DE';

    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /^[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };
    // Theirs takes the language off the vendor list it loaded, the one it
    // guessed for the visitor: the first two letters, upper case.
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

    // Midnight UTC, as their TC model's updated() sets created and
    // lastUpdated: stable for the day.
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

    // In the order the IAB's own encoder writes them: core, disclosed
    // vendors, publisher.
    const tcString = encodeCoreString() + '.' + encodeDisclosedSegment() + '.' + encodePublisherSegment();

    // Their rejectEverything() empties every vector, and @iabtcf/cmpapi's
    // createVectorField walks a vector from 1 to its maxId, which empty()
    // sets to 0 - so each map theirs answers a refusal with is {}.
    const tcData = listenerId => {
        const data = {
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
        };
        // Set always, undefined but for a listener, as @iabtcf/cmpapi's TCData.
        data.listenerId = listenerId;
        return data;
    };

    const pingData = ( ) => ({
        gdprApplies: true,
        cmpLoaded: true,
        cmpStatus: 'loaded',
        displayStatus: 'hidden',
        apiVersion: '2',
        cmpVersion: CMP_VERSION,
        cmpId: CMP_ID,
        gvlVersion: VENDOR_LIST_VERSION,
        tcfPolicyVersion: POLICY_VERSION,
    });

    // The shape their getJson() returns, carrying the list's header and
    // nothing else - see the note above.
    const vendorListData = ( ) => ({
        gvlSpecificationVersion: GVL_SPEC_VERSION,
        vendorListVersion: VENDOR_LIST_VERSION,
        tcfPolicyVersion: POLICY_VERSION,
        lastUpdated: GVL_LAST_UPDATED,
        purposes: {},
        specialPurposes: {},
        features: {},
        specialFeatures: {},
        stacks: {},
        dataCategories: {},
        vendors: {},
    });

    const callSafely = (callback, value, success) => {
        try {
            callback(value, success);
        } catch(ex) {
        }
    };

    // Their stub, the file this replaces, queues every call and hands the
    // queue back to a call with no arguments, which is how their core
    // drains it. A stub of theirs still standing is drained the same way.
    const install = ( ) => {
        const doc = w.document;
        // Ids only: the answer never changes, so no callback is called again.
        const listeners = new Set();
        let nextListenerId = 1;
        // A relay the page brought with it, so a framed vendor is answered
        // once - see shared/lib/relay.js.
        const relay = consentRRRelayWatch(w);
        const api = (command, version, callback, parameter) => {
            relay.seen(command, version);
            if ( command === undefined ) { return []; }
            if ( typeof callback !== 'function' ) { return; }
            // @iabtcf/cmpapi takes 0, 2, undefined and null, a string as its
            // number.
            const asNumber = typeof version === 'string' ? Number(version) : version;
            if ( asNumber !== undefined && asNumber !== null && asNumber !== 0 &&
                asNumber !== 2 )
            {
                callSafely(callback, null, false);
                return;
            }
            switch ( command ) {
            case 'ping':
                callSafely(callback, pingData(), true);
                break;
            case 'getTCData':
            case 'getInAppTCData':
                callSafely(callback, tcData(), true);
                break;
            case 'addEventListener': {
                const listenerId = nextListenerId;
                nextListenerId += 1;
                listeners.add(listenerId);
                callSafely(callback, tcData(listenerId), true);
                break;
            }
            case 'removeEventListener':
                // Theirs: success is whether an answer exists, which it does.
                callSafely(callback, listeners.delete(Number(parameter)), true);
                break;
            case 'getVendorList': {
                // Left out, and null with it, means the version their model
                // holds, which is the one named here.
                const asked = parameter === undefined || parameter === null
                    ? VENDOR_LIST_VERSION
                    : Number(parameter);
                if ( asked !== VENDOR_LIST_VERSION ) {
                    callSafely(callback, null, false);
                    break;
                }
                callSafely(callback, vendorListData(), true);
                break;
            }
            case 'showUi':
            case 'openPage':
                // Theirs answers false where it opens nothing, and there is
                // nothing here to open.
                callSafely(callback, false);
                break;
            default:
                callSafely(callback, null, false);
                break;
            }
        };

        let queued = [];
        try {
            const stub = w.__tcfapi;
            if ( typeof stub === 'function' ) {
                const parked = stub();
                if ( Array.isArray(parked) ) { queued = parked.slice(); }
            }
        } catch(ex) {
        }

        try {
            w.__tcfapi = api;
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

        // The frame a cross-frame caller looks for, which their stub adds.
        // At document_start there is no body yet: try again every 5ms while
        // the document is still arriving, as their stub does, and stop once
        // it has arrived.
        const addLocatorFrame = ( ) => {
            try {
                if ( w.frames.__tcfapiLocator !== undefined ) { return; }
                if ( doc.body === null ) {
                    if ( doc.readyState === 'loading' ) {
                        w.setTimeout(addLocatorFrame, 5);
                    }
                    return;
                }
                const frame = doc.createElement('iframe');
                frame.style.cssText = 'display:none';
                frame.name = '__tcfapiLocator';
                doc.body.appendChild(frame);
            } catch(ex) {
            }
        };
        addLocatorFrame();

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
            const call = payload.__tcfapiCall;
            if ( typeof call !== 'object' || call === null ) { return; }
            if ( call.callId === undefined ) { return; }
            if ( ev.source === null || ev.source === undefined ) { return; }
            // Answered already, by a relay of the page's own that runs first.
            if ( relay.answered(call.command, call.version) ) { return; }
            api(call.command, call.version, (returnValue, success) => {
                let response = {
                    __tcfapiReturn: {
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
        });
        return true;
    };

    return { tcString, install };
}
