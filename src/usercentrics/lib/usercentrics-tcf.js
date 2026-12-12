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

    The IAB layer for Usercentrics, which only a TCF tenant has. Read off their
    browser-sdk bundle and off two real tenants' settings:

      policyVersion        5, hard-coded in their TCF model
      scope                SERVICE on both tenants sampled, so the string is
                           service-specific and carries no out-of-band segment
      cmpId, cmpVersion    the tenant's own tcf2.cmpId and tcf2.cmpVersion -
                           318 and 1 on the TCF tenant sampled, null on the
                           other - falling back in their own code to
                             cmpId = tcf2.cmpId || 5
                             cmpVersion = tcf2.cmpVersion || 3
      uc_tcf               { acString, tcString, timestamp, vendors }, vendors
                           being [ id, legIntPurposes, purposes,
                           specialPurposes ] tuples
      denyAllDisclosed()   their deny-all: unsetAllVendorConsents,
                           unsetAllVendorLegitimateInterests, then purpose
                           consents and purpose legitimate interests unset too.
                           So a refusal here objects to legitimate interest as
                           well, which is their behaviour rather than a choice
                           made here - InMobi's keeps it, and that is theirs.

    The identity is the one part a replaced CMP cannot know, because it is per
    tenant and arrives from their settings API. Where the visitor already has a
    uc_tcf string, the identity is read back out of it and reused, which is
    exact. Where there is none, their own fallback is used and the string says
    so. Either way every field in it is a no.

*/

function consentRRUsercentricsTcf(language, previous) {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    // Their own fallbacks, for a tenant whose settings this never sees.
    const CMP_ID_FALLBACK = 5;
    const CMP_VERSION_FALLBACK = 3;
    const POLICY_VERSION = 5;
    // Pinned rather than observed: the list version comes back with the GVL,
    // which a replaced CMP never fetches. It says which list the decisions
    // were made against, and every decision here is no.
    const VENDOR_LIST_VERSION_FALLBACK = 230;

    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };

    // Reading a string back: the core segment's first fields are fixed width,
    // so the identity of whoever wrote it can be lifted out without a library.
    const decodeIdentity = tcString => {
        try {
            if ( typeof tcString !== 'string' ) { return null; }
            const core = tcString.split('.')[0];
            if ( core.length < 24 ) { return null; }
            let bits = '';
            for ( const character of core ) {
                const index = B64.indexOf(character);
                if ( index === -1 ) { return null; }
                bits += index.toString(2).padStart(6, '0');
            }
            const at = (offset, width) => parseInt(bits.substr(offset, width), 2);
            const letters = offset => String.fromCharCode(
                65 + at(offset, 6), 65 + at(offset + 6, 6)
            );
            if ( at(0, 6) !== 2 ) { return null; }
            const identity = {
                cmpId: at(78, 12),
                cmpVersion: at(90, 12),
                consentLanguage: letters(108),
                vendorListVersion: at(120, 12),
                isServiceSpecific: at(138, 1) === 1,
                // 140 special features, 152 purpose consents, 176 purpose
                // legitimate interests, 200 purpose one treatment, so 201.
                publisherCC: letters(201),
            };
            if ( identity.cmpId < 1 || identity.cmpId > 4095 ) { return null; }
            return identity;
        } catch(ex) {
        }
        return null;
    };

    const theirs = decodeIdentity(
        previous !== null && typeof previous === 'object'
            ? previous.tcString
            : undefined
    );

    const CMP_ID = theirs !== null ? theirs.cmpId : CMP_ID_FALLBACK;
    const CMP_VERSION = theirs !== null
        ? theirs.cmpVersion
        : CMP_VERSION_FALLBACK;
    const VENDOR_LIST_VERSION = theirs !== null
        ? theirs.vendorListVersion
        : VENDOR_LIST_VERSION_FALLBACK;
    const publisherCC = theirs !== null ? theirs.publisherCC : 'AA';
    // Both tenants sampled are SERVICE scope, and a reused string says which.
    const serviceSpecific = theirs !== null ? theirs.isServiceSpecific : true;
    const consentLanguage = twoLetters(language, 'EN');

    // Bits in, base64url out, 6 bits per character.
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
        const pushFlags = (ids, width) => {
            let text = '';
            for ( let position = 1; position <= width; position++ ) {
                text += ids.indexOf(position) !== -1 ? '1' : '0';
            }
            chunks.push(text);
        };
        // Nothing consented, and no vendor section to walk.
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
        return { push, pushLetters, pushFlags, pushNoVendors, toString };
    };

    // Midnight UTC: stable for the day, so a reload does not mint a new string.
    const now = new Date();
    const midnight = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    );

    // Field order and widths are the IAB core segment layout.
    const encodeCoreString = ( ) => {
        const {
            push, pushLetters, pushFlags, pushNoVendors, toString,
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
        push(serviceSpecific ? 1 : 0, 1);
        push(0, 1);                     // standard stacks and texts
        pushFlags([], 12);              // special features: none opted into
        pushFlags([], 24);              // purpose consents: none
        pushFlags([], 24);              // purpose legitimate interests: none,
                                        // which is their own deny-all
        push(0, 1);                     // purpose one treatment, false on both
                                        // tenants sampled
        pushLetters(publisherCC);
        pushNoVendors();                // vendor consents: none
        pushNoVendors();                // vendor legitimate interests: none
        push(0, 12);                    // publisher restrictions: none
        return toString();
    };

    // Segment type 1, the vendors disclosed to the visitor, which TCF 2.3
    // makes mandatory: a string without one can be read as invalid. Empty,
    // as this grants no vendor anything - and a vendor not disclosed has no
    // basis at all, legitimate interest included.
    const encodeDisclosedSegment = ( ) => {
        const { push, toString } = bitWriter();
        push(1, 3);                     // segment type
        push(0, 16);                    // max vendor id: none disclosed
        push(0, 1);                     // bit field, of width zero
        return toString();
    };

    // Segment type 3, which a real string carries alongside the core: the same
    // answer again, for the publisher's own purposes.
    const encodePublisherSegment = ( ) => {
        const { push, pushFlags, toString } = bitWriter();
        push(3, 3);                     // segment type
        pushFlags([], 24);              // publisher consents: none
        pushFlags([], 24);              // publisher legitimate interests: none
        push(0, 6);                     // no custom purposes
        return toString();
    };

    // In the order the IAB's own encoder writes them: core, disclosed
    // vendors, publisher.
    const tcString = encodeCoreString() + '.' + encodeDisclosedSegment() + '.' + encodePublisherSegment();

    const flags = count => {
        const out = {};
        for ( let id = 1; id <= count; id++ ) { out[id] = false; }
        return out;
    };

    const falseList = count => {
        const out = [];
        for ( let id = 1; id <= count; id++ ) { out.push(false); }
        return out;
    };

    // The same answer again in the field names @iabgpp/cmpapi parses a tcfeuv2
    // section into, for whatever asks __gpp instead of __tcfapi.
    const section = {
        Version: 2,
        Created: new Date(midnight).toISOString(),
        LastUpdated: new Date(midnight).toISOString(),
        CmpId: CMP_ID,
        CmpVersion: CMP_VERSION,
        ConsentScreen: 0,
        ConsentLanguage: consentLanguage,
        VendorListVersion: VENDOR_LIST_VERSION,
        PolicyVersion: POLICY_VERSION,
        IsServiceSpecific: serviceSpecific,
        UseNonStandardStacks: false,
        SpecialFeatureOptins: falseList(12),
        PurposeConsents: falseList(24),
        PurposeLegitimateInterests: falseList(24),
        PurposeOneTreatment: false,
        PublisherCountryCode: publisherCC,
        VendorConsents: [],
        VendorLegitimateInterests: [],
        PublisherRestrictions: [],
        PublisherPurposesSegmentType: 3,
        PublisherConsents: falseList(24),
        PublisherLegitimateInterests: falseList(24),
        NumCustomPurposes: 0,
        PublisherCustomConsents: [],
        PublisherCustomLegitimateInterests: [],
        // The two optional vendor segments are not written, and the reference
        // implementation reports them empty when a string leaves them out.
        VendorsDisclosedSegmentType: 1,
        VendorsDisclosed: [],
        VendorsAllowedSegmentType: 2,
        VendorsAllowed: [],
    };

    // What a vendor asking __tcfapi is handed. Nothing in it is granted.
    const tcData = ( ) => ({
        tcString,
        tcfPolicyVersion: POLICY_VERSION,
        cmpId: CMP_ID,
        cmpVersion: CMP_VERSION,
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        isServiceSpecific: serviceSpecific,
        useNonStandardTexts: false,
        publisherCC,
        purposeOneTreatment: false,
        outOfBand: {
            allowedVendors: {},
            disclosedVendors: {},
        },
        purpose: {
            consents: flags(11),
            legitimateInterests: flags(11),
        },
        vendor: {
            consents: {},
            legitimateInterests: {},
            // TCF 2.3's, read off the disclosed-vendors segment.
            disclosedVendors: {},
        },
        specialFeatureOptins: flags(12),
        publisher: {
            consents: flags(24),
            legitimateInterests: flags(24),
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

    // A TCF publisher's stub parks calls until a CMP arrives, and their own
    // CmpApi drains them. Both common shapes: a call with no arguments hands
    // the queue back, and the other kind parks it on a property.
    const drainQueue = previousApi => {
        if ( typeof previousApi !== 'function' ) { return []; }
        let calls = [];
        try {
            const queue = previousApi();
            if ( queue !== null && typeof queue === 'object' ) {
                calls = Array.prototype.slice.call(queue);
            }
        } catch(ex) {
        }
        if ( Array.isArray(previousApi.a) ) {
            calls = calls.concat(previousApi.a);
        }
        return calls;
    };

    // Their CmpApi answers these; the rest of the surface is not invented.
    const install = ( ) => {
        const doc = w.document;
        // Ids only: the answer never changes, so no callback is called again,
        // and keeping one would keep a framed caller's window alive with it.
        const listeners = new Set();
        let nextId = 0;
        // A relay the page brought with it - their own stub.js has one - so
        // a framed vendor is answered once: see shared/lib/relay.js.
        const relay = consentRRRelayWatch(w);
        const api = (command, version, callback, parameter) => {
            relay.seen(command, version);
            if ( typeof callback !== 'function' ) { return; }
            if ( command === 'ping' ) {
                callback({
                    gdprApplies: true,
                    cmpLoaded: true,
                    cmpStatus: 'loaded',
                    displayStatus: 'hidden',
                    apiVersion: '2',
                    cmpVersion: CMP_VERSION,
                    cmpId: CMP_ID,
                    gvlVersion: VENDOR_LIST_VERSION,
                    tcfPolicyVersion: POLICY_VERSION,
                }, true);
                return;
            }
            if ( command === 'getTCData' ) {
                callback(tcData(), true);
                return;
            }
            if ( command === 'addEventListener' ) {
                nextId += 1;
                listeners.add(nextId);
                const data = tcData();
                data.listenerId = nextId;
                callback(data, true);
                return;
            }
            if ( command === 'removeEventListener' ) {
                const existed = listeners.delete(parameter);
                callback(existed, existed);
                return;
            }
            callback(null, false);
        };
        // A run of this before - the scriptlet, where the redirect follows -
        // already has the frame and the message listener up. A second
        // listener would answer every framed call again, so this one takes
        // over the first one's instead: the listener asks whichever API and
        // relay the handoff holds.
        let handoff = null;
        try {
            const standing = w.__tcfapi;
            if ( typeof standing === 'function' &&
                standing.consentRRHandoff !== null &&
                typeof standing.consentRRHandoff === 'object' )
            {
                handoff = standing.consentRRHandoff;
            }
        } catch(ex) {
        }
        const queued = drainQueue(w.__tcfapi);
        try {
            w.__tcfapi = api;
        } catch(ex) {
            return false;
        }
        if ( w.__tcfapi !== api ) { return false; }
        const holder = handoff !== null ? handoff : {};
        holder.api = api;
        holder.relay = relay;
        api.consentRRHandoff = holder;
        // Whatever the page asked before this arrived is answered now, rather
        // than left in a queue nothing will ever read.
        for ( const call of queued ) {
            if ( call === null || typeof call !== 'object' ) { continue; }
            try {
                api(call[0], call[1], call[2], call[3]);
            } catch(ex) {
            }
        }
        if ( handoff !== null ) { return true; }

        // The frame a cross-frame caller looks for. Their stub.js adds one and
        // relays through it; where the layer went in on a uc_tcf record with
        // no stub on the page, nothing would. It matters the other way too:
        // their stub, arriving after this, takes __tcfapi over unless it finds
        // the frame up, and stands aside - relay and all - if it does. So the
        // frame and the listener below go in together. At document_start
        // there is no body: try again every 5ms while the document arrives,
        // and stop once it has.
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
            // Answered already, by their stub's relay, which runs first.
            if ( holder.relay.answered(call.command, call.version) ) { return; }
            holder.api(call.command, call.version, (returnValue, success) => {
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

    return {
        tcString,
        cmpId: CMP_ID,
        cmpVersion: CMP_VERSION,
        section,
        reusedIdentity: theirs !== null,
        install,
        // The record their own storage service keeps. The AC string is left
        // empty rather than invented: it lists Google's additional-consent
        // vendors, and a refusal consents to none of them - their own
        // resurface check reads an empty one as nothing to compare.
        record: ( ) => ({
            acString: '',
            tcString,
            timestamp: Date.now(),
            vendors: [],
        }),
    };
}
