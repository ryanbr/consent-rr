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

    The TCF layer for Clickio, read off consent_<sid>.js rather than from
    their documentation. Their own config object is in the bundle, whole:

      let Xs = { cmpId: 63, cmpVersion: 5,
                 baseUrl: "https://clickiocmp.com/t/cmp/v3/",
                 addtlConsent: "",
                 backupBaseUrls: [ ... ] }

    so cmpId 63 and cmpVersion 5 are theirs and not a guess, and their stub
    path answers tcfPolicyVersion 5. addtlConsent is empty in their config,
    so no AC string is written here either - a page reading tcData.addtlConsent
    gets the empty string theirs would give it.

    THE OTHER cmpId IN THAT BUNDLE IS NOT THEIRS TO COPY. Where the visitor is
    out of scope their stub answers { gdprApplies: false, cmpStatus: "loaded",
    eventStatus: "tcloaded", tcfPolicyVersion: 5, cmpId: 0, cmpVersion: 0 },
    and they call __tcfapi("setGdprApplies", 2, fn, false) beside it. That is
    the non-EEA path - by their own documentation __tcfapi is not published to
    non-EEA visitors at all - and a resource that copied it would tell every
    page that no consent framework applies, which is a louder claim than a
    refusal and not one a filter list should make on a visitor's behalf.

    publisherCC IS A FALLBACK EVERY TIME, and GB - Clickio's own country -
    rather than the publisher's, which a replaced bundle cannot know: it
    arrives with the configuration this never fetches. There is nothing to
    recover it from either. Their loader writes no cookie and no localStorage,
    and a reading of laleggepertutti.it and navigaweb.net found no
    euconsent-v2 and no consent record of any kind, so an earlier string to
    decode a country out of does not exist. An earlier cut of this carried
    appconsent's recovery code for one; it could never run, and it is gone.
    An EEA reading would settle what theirs actually puts there.

*/

// @include ../../shared/lib/relay.js

function consentRRClickioTcf(grantAll, language) {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 63;                  // theirs, from Xs.cmpId
    const CMP_VERSION = 5;              // theirs, from Xs.cmpVersion
    const POLICY_VERSION = 5;           // their stub answers 5
    const VENDOR_MAX = 4000;
    const PURPOSES = 11;
    const SPECIAL_FEATURES = 2;
    const PUBLISHER_PURPOSES = 24;
    // Pinned rather than observed: the list version arrives with the
    // configuration a replaced bundle never fetches. A snapshot of the
    // published list, and a lag leaves it valid.
    const VENDOR_LIST_VERSION = 191;
    const GVL_SPEC_VERSION = 3;
    const GVL_LAST_UPDATED = '2026-12-24T16:00:21Z';

    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };
    const consentLanguage = twoLetters(language, 'EN');
    const publisherCC = 'GB';           // see the note above


    const ids = count => {
        const out = [];
        for ( let id = 1; id <= count; id++ ) { out.push(id); }
        return out;
    };

    const granted = grantAll === true;
    const purposeIds = granted ? ids(PURPOSES) : [];
    const specialFeatureIds = granted ? ids(SPECIAL_FEATURES) : [];
    const publisherIds = granted ? ids(PUBLISHER_PURPOSES) : [];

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
        const pushFlags = (list, width) => {
            let text = '';
            for ( let position = 1; position <= width; position++ ) {
                text += list.indexOf(position) !== -1 ? '1' : '0';
            }
            chunks.push(text);
        };
        // One range covering every vendor, which is how a string says all of
        // them rather than a bit each.
        const pushVendorRange = ( ) => {
            push(VENDOR_MAX, 16);
            push(1, 1);
            push(1, 12);
            push(1, 1);
            push(1, 16);
            push(VENDOR_MAX, 16);
        };
        const pushNoVendors = ( ) => {
            push(0, 16);
            push(0, 1);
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
        return {
            push, pushLetters, pushFlags, pushVendorRange, pushNoVendors,
            toString,
        };
    };

    const now = new Date();
    const midnight = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    );

    const encodeCoreString = ( ) => {
        const {
            push, pushLetters, pushFlags, pushVendorRange, pushNoVendors,
            toString,
        } = bitWriter();
        push(2, 6);
        push(midnight / 100, 36);
        push(midnight / 100, 36);
        push(CMP_ID, 12);
        push(CMP_VERSION, 12);
        push(0, 6);
        pushLetters(consentLanguage);
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(1, 1);                     // service specific
        push(0, 1);
        pushFlags(specialFeatureIds, 12);
        pushFlags(purposeIds, 24);
        pushFlags(purposeIds, 24);      // legitimate interests follow consent
        push(0, 1);
        pushLetters(publisherCC);
        if ( granted ) {
            pushVendorRange();
            pushVendorRange();
        } else {
            pushNoVendors();
            pushNoVendors();
        }
        push(0, 12);
        return toString();
    };

    // Segment type 1, the vendors disclosed to the visitor, which TCF 2.3
    // makes mandatory: a string without one can be read as invalid, and a
    // vendor not disclosed has no basis at all, legitimate interest included.
    const encodeDisclosedSegment = ( ) => {
        const { push, pushVendorRange, toString } = bitWriter();
        push(1, 3);
        if ( granted ) {
            pushVendorRange();
        } else {
            push(0, 16);
            push(0, 1);
        }
        return toString();
    };

    const encodePublisherSegment = ( ) => {
        const { push, pushFlags, toString } = bitWriter();
        push(3, 3);
        pushFlags(publisherIds, 24);
        pushFlags(publisherIds, 24);
        push(0, 6);
        return toString();
    };

    const tcString = encodeCoreString() + '.' +
        encodeDisclosedSegment() + '.' + encodePublisherSegment();

    const flags = (list, count) => {
        const out = {};
        for ( let id = 1; id <= count; id++ ) {
            out[id] = list.indexOf(id) !== -1;
        }
        return out;
    };

    const everyVendor = ( ) => {
        const out = {};
        if ( granted === false ) { return out; }
        for ( let id = 1; id <= VENDOR_MAX; id++ ) { out[id] = true; }
        return out;
    };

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
        publisherCC,
        purposeOneTreatment: false,
        // Empty in their own config object, so empty here.
        addtlConsent: '',
        outOfBand: { allowedVendors: {}, disclosedVendors: everyVendor() },
        purpose: {
            consents: flags(purposeIds, PURPOSES),
            legitimateInterests: flags(purposeIds, PURPOSES),
        },
        vendor: {
            consents: everyVendor(),
            legitimateInterests: everyVendor(),
            disclosedVendors: everyVendor(),
        },
        specialFeatureOptins: flags(specialFeatureIds, 12),
        publisher: {
            consents: flags(publisherIds, PUBLISHER_PURPOSES),
            legitimateInterests: flags(publisherIds, PUBLISHER_PURPOSES),
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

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

    // The list's header and nothing else: the vendor list arrives with the
    // configuration a replaced bundle never fetches, so the entries cannot be
    // invented. A caller reading the header gets the version this encodes.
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
                const data = tcData();
                data.listenerId = listenerId;
                callSafely(callback, data, true);
                break;
            }
            case 'removeEventListener':
                callSafely(callback, listeners.delete(Number(parameter)), true);
                break;
            case 'getVendorList': {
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
            // Theirs, not the IAB's: their bundle calls
            // __tcfapi("setGdprApplies", 2, fn, false) on the path where the
            // visitor is out of scope. Nothing of theirs is left to call it
            // once the bundle is replaced, and a page that calls it is
            // acknowledged rather than obeyed - switching GDPR off would
            // discard the refusal this exists to carry, which is a larger
            // claim than a filter list should make for a visitor.
            case 'setGdprApplies':
                callSafely(callback, undefined, true);
                break;
            // showUi and openPage are NOT handled, and that is deliberate:
            // neither string appears in their bundle once. An earlier cut
            // answered them false, copied from a sibling family and justified
            // with a claim about Clickio that was never checked. An unsupported
            // command falls through here, which is what the IAB's own cmpapi
            // does with one.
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

        // The frame a cross-frame caller looks for. At document_start there is
        // no body yet: try again every 5ms while the document is still
        // arriving, and stop once it has.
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

    return { tcString, cmpId: CMP_ID, cmpVersion: CMP_VERSION, publisherCC,
        tcData, granted, install };
}
