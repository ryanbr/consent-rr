/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The IAB TCF side of both resources.

    otSDKStub.js installs window.__tcfapi, a __tcfapiLocator frame and a
    postMessage bridge wherever a tenant has the IAB module on, so a
    replacement that leaves them out hangs every vendor waiting on the CMP.

    The answer follows the resource: reject refuses, accept grants.

    Shapes and values are taken from TC strings real OneTrust reject-alls wrote:
    policy version 5, and consents all zero while vendor legitimate interests
    stay intact - rejecting does not object to those, which needs a separate
    action. Those real strings grant nothing and sites work under them, so
    nothing is claimed on the visitor's behalf here either.

    A refusal leaves legitimate interest with the vendors, because refusing is
    not the same as objecting to it - unless the browser is sending Global
    Privacy Control, which is that objection. A real refusal on a GPC browser
    carries no vendor legitimate interest at all, where refusals without it
    carried 15, 22 and 390.

    What varies between tenants is left alone rather than guessed at. Five sites
    sampled disagreed on the publisher country (DE, DE, US, DE), on whether a
    refusal keeps legitimate interest at the purpose level (two of three did
    not), on how many vendors keep it, and on publisher restrictions (none,
    none, ten, eleven). None of that is derivable from the page.

    Timestamps are rounded to midday UTC, as real CMPs do, so the string is
    stable for a day instead of unique per page load.

*/

function consentRRTcf(grant, priorTcString) {
    const w = window;
    const doc = w.document;

    const B64 =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const CMP_ID = 28;              // OneTrust's own IAB CMP id
    const CMP_VERSION = 1;
    const POLICY_VERSION = 5;       // as a real reject-all writes
    // Their layer is @iabtcf/core with a GVL, and that GVL is the live
    // vendor-list.json their page fetches - so the version a real OneTrust
    // writes is whatever the list says on the day, not a constant. Measured
    // in otTCF.js, which carries the library whole, and against the list
    // itself: v3 was on 190 in December 2026, a snapshot, which a lag
    // behind the live list leaves valid; 189, 188 and 184 were pinned before.
    const VENDOR_LIST_VERSION_FALLBACK = 190;
    // Vendor ids are granted as one range, so a generous ceiling costs nothing
    // in the string. A real one carried ids up to 1650.
    const VENDOR_MAX = 2000;
    // Tenant-specific in every sample, so nothing is claimed: AA is the
    // user-assigned code, not a country.
    const PUBLISHER_CC = 'AA';
    const PURPOSES = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
    // Purposes that may be taken on legitimate interest rather than consent.
    const PURPOSES_LI = [ 2, 7, 8, 9, 10, 11 ];
    const SPECIAL_FEATURES = [ 1, 2 ];
    // Consent overrides the signal; a refusal alongside it does not.
    const keepLegitimateInterest =
        grant || w.navigator.globalPrivacyControl !== true;

    // A returning visitor's own string answers the list version instead of
    // the fallback: it carries the list their service last wrote, which is as
    // close as a replacement gets without a network call, and it leaves the
    // constant above for a first visit. The core segment's leading fields are
    // fixed width, so those twelve bits can be lifted out without a library:
    // 6 version, 36 created, 36 last updated, 12 cmpId, 12 cmpVersion, 6
    // consent screen, 12 language, then the list version at bit 120. The
    // sourcepoint layer reads it the same way and keeps its own copy, for the
    // reason every IAB layer here does: a constant adapted from another
    // family is a constant nobody measured.
    const priorVendorListVersion = text => {
        try {
            if ( typeof text !== 'string' ) { return 0; }
            const core = text.split('.')[0];
            if ( core.length < 24 ) { return 0; }
            let bits = '';
            for ( const character of core.slice(0, 24) ) {
                const index = B64.indexOf(character);
                if ( index === -1 ) { return 0; }
                bits += index.toString(2).padStart(6, '0');
            }
            if ( parseInt(bits.substr(0, 6), 2) !== 2 ) { return 0; }
            return parseInt(bits.substr(120, 12), 2);
        } catch ( ex ) {
        }
        return 0;
    };

    const carried = priorVendorListVersion(priorTcString);
    const VENDOR_LIST_VERSION = carried !== 0
        ? carried
        : VENDOR_LIST_VERSION_FALLBACK;

    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };

    // Bits in, base64url out, 6 bits per character.
    const bitWriter = ( ) => {
        const chunks = [];
        const pushBits = text => {
            chunks.push(text);
        };
        const push = (value, width) => {
            let text = Math.max(0, Math.floor(value)).toString(2);
            if ( text.length > width ) { text = text.slice(-width); }
            pushBits(text.padStart(width, '0'));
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
            pushBits(text);
        };
        // One range covering every vendor id, rather than a bit per vendor.
        const pushVendorRange = ( ) => {
            push(VENDOR_MAX, 16);   // max vendor id
            push(1, 1);             // range encoding
            push(1, 12);            // one entry
            push(1, 1);             // which is a range
            push(1, 16);            // from
            push(VENDOR_MAX, 16);   // to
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
        return { push, pushBits, pushLetters, pushFlags, pushVendorRange, toString };
    };

    // Field order and widths are the IAB core segment layout.
    const encodeCoreString = ( ) => {
        const { push, pushLetters, pushFlags, pushVendorRange, toString } =
            bitWriter();
        const now = new Date();
        const deciseconds = Math.floor(Date.UTC(
            now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12
        ) / 100);
        push(2, 6);                 // TC string version
        push(deciseconds, 36);      // created
        push(deciseconds, 36);      // last updated
        push(CMP_ID, 12);
        push(CMP_VERSION, 12);
        push(0, 6);                 // consent screen
        pushLetters(twoLetters(doc.documentElement.lang, 'EN'));
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(1, 1);                 // service specific, not global
        push(0, 1);                 // standard stacks and texts
        pushFlags(grant ? SPECIAL_FEATURES : [], 12);
        pushFlags(grant ? PURPOSES : [], 24);
        pushFlags(grant ? PURPOSES_LI : [], 24);
        push(0, 1);                 // purpose one treatment
        pushLetters(PUBLISHER_CC);  // what OneTrust itself writes
        if ( grant ) {
            pushVendorRange();      // vendor consents
        } else {
            push(0, 16);            // no vendor consents at all
            push(0, 1);
        }
        if ( keepLegitimateInterest ) {
            pushVendorRange();      // vendor legitimate interests, left intact
        } else {
            push(0, 16);            // objected to, by Global Privacy Control
            push(0, 1);
        }
        push(0, 12);                // publisher restrictions: none
        return toString();
    };

    // Segment type 1, the vendors disclosed to the visitor, which TCF 2.3
    // makes mandatory: a string without one can be read as invalid, and a
    // vendor not disclosed has no basis at all, legitimate interest
    // included. So it discloses exactly the range the core grants anything
    // to, and nothing where the core grants no vendor anything.
    const encodeDisclosedSegment = ( ) => {
        const { push, pushVendorRange, toString } = bitWriter();
        push(1, 3);                     // segment type
        if ( keepLegitimateInterest ) {
            pushVendorRange();
        } else {
            push(0, 16);
            push(0, 1);
        }
        return toString();
    };

    // Segment type 3, which a real string carries alongside the core: the same
    // answer again, for the publisher's own purposes.
    const encodePublisherSegment = ( ) => {
        const { push, pushFlags, toString } = bitWriter();
        push(3, 3);                             // segment type
        pushFlags(grant ? PURPOSES : [], 24);   // publisher consents
        pushFlags(grant ? PURPOSES_LI : [], 24); // publisher legitimate interests
        push(0, 6);                             // no custom purposes
        return toString();
    };

    // In the order the IAB's own encoder writes them: core, disclosed
    // vendors, publisher.
    const tcString = encodeCoreString() + '.' + encodeDisclosedSegment() + '.' + encodePublisherSegment();

    const flags = (ids, count) => {
        const out = {};
        for ( let id = 1; id <= count; id++ ) {
            out[id] = ids.indexOf(id) !== -1;
        }
        return out;
    };

    const range = count => {
        const out = {};
        for ( let id = 1; id <= count; id++ ) { out[id] = true; }
        return out;
    };

    // Built once: a vendor object runs to a few hundred entries and every
    // getTCData answer shares it.
    const purposeConsents = flags(grant ? PURPOSES : [], 11);
    const purposeLegitimateInterests = flags(grant ? PURPOSES_LI : [], 11);
    const specialFeatureOptins = flags(grant ? SPECIAL_FEATURES : [], 2);
    const vendorConsents = grant ? range(VENDOR_MAX) : {};
    const vendorLegitimateInterests = keepLegitimateInterest
        ? range(VENDOR_MAX)
        : {};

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
            useNonStandardStacks: false,
            publisherCC: PUBLISHER_CC,
            purposeOneTreatment: false,
            outOfBand: {
                allowedVendors: {},
                disclosedVendors: {},
            },
            purpose: {
                consents: purposeConsents,
                legitimateInterests: purposeLegitimateInterests,
            },
            vendor: {
                consents: vendorConsents,
                legitimateInterests: vendorLegitimateInterests,
                // TCF 2.3's, read off the disclosed-vendors segment.
                disclosedVendors: vendorLegitimateInterests,
            },
            specialFeatureOptins,
            publisher: {
                consents: purposeConsents,
                legitimateInterests: purposeLegitimateInterests,
                customPurpose: {
                    consents: {},
                    legitimateInterests: {},
                },
                restrictions: {},
            },
            // Matches the OTAdditionalConsentString cookie: an AC string
            // consenting to nothing, rather than no AC string at all.
            addtlConsent: '2~~dv',
        };
        if ( listenerId !== undefined ) { data.listenerId = listenerId; }
        return data;
    };

    const pingData = ( ) => ({
        gdprApplies: true,
        cmpLoaded: true,
        cmpStatus: 'loaded',
        displayStatus: 'hidden',
        // Their otTCF.js, the loaded CMP this answers as, is @iabtcf-based
        // and answers "2" (d(E,"apiVersion","2")). Their otSDKStub.js
        // answers "2.0", but only alongside cmpStatus "stub". Measured
        // rather than assumed: Civic answers "2.2".
        apiVersion: '2',
        cmpVersion: CMP_VERSION,
        cmpId: CMP_ID,
        gvlVersion: VENDOR_LIST_VERSION,
        tcfPolicyVersion: POLICY_VERSION,
    });

    // Ids only: the answer never changes, so no callback is called again,
    // and keeping one would keep a framed caller's window alive with it.
    const listeners = new Set();
    let nextListenerId = 1;

    const callSafely = (callback, value, success) => {
        try {
            callback(value, success);
        } catch(ex) {
        }
    };

    // A relay the page brought with it, so a framed vendor is answered
    // once - see shared/lib/relay.js.
    const relay = consentRRRelayWatch(w);
    const tcfApi = (command, version, callback, parameter) => {
        relay.seen(command, version);
        if ( typeof callback !== 'function' ) { return; }
        // Theirs takes 0, 2, undefined and null, a string as its number.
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
        default:
            callSafely(callback, null, false);
            break;
        }
    };

    // A stub the page installed first holds its calls: OneTrust's own parks
    // them on __tcfapi.a, the IAB's @iabtcf/stub in a closure it hands back
    // when called with nothing. Their otTCF.js takes either the same way -
    // callQueue = window.__tcfapi() || [] - and so does this, answering them
    // once the real thing is in place.
    const previous = w.__tcfapi;
    let queued = [];
    if ( typeof previous === 'function' ) {
        if ( Array.isArray(previous.a) ) {
            queued = previous.a.slice();
        } else {
            try {
                const held = previous();
                if ( Array.isArray(held) ) { queued = held.slice(); }
            } catch(ex) {
            }
        }
    }
    w.__tcfapi = tcfApi;
    for ( const call of queued ) {
        if ( Array.isArray(call) === false ) { continue; }
        tcfApi(call[0], call[1], call[2], call[3]);
    }

    // Their stub's postMessage bridge, window.receiveOTMessage, never calls
    // __tcfapi: it answers a framed ping itself, as a stub, and parks the rest
    // on __tcfapi.a. Their otTCF.js retires it the moment it takes over -
    // initializeTCF removes the listener and deletes the name - and so does
    // this. Left in place, a framed ping is answered twice, "stub" first, and
    // every other framed call is parked on this __tcfapi's .a, where nothing
    // drains it, holding the caller's frame. Only met where their real stub
    // ran: served at otBannerSdk.js, or behind a list that excepts the stub.
    try {
        if ( typeof w.receiveOTMessage === 'function' ) {
            w.removeEventListener('message', w.receiveOTMessage);
            delete w.receiveOTMessage;
        }
    } catch(ex) {
    }

    // Vendors inside child frames locate the CMP by this frame's name and then
    // talk to it over postMessage.
    const addLocatorFrame = ( ) => {
        try {
            if ( doc.querySelector('iframe[name="__tcfapiLocator"]') !== null ) {
                return;
            }
            const parent = doc.body || doc.documentElement;
            if ( parent === null ) {
                w.setTimeout(addLocatorFrame, 5);
                return;
            }
            const frame = doc.createElement('iframe');
            frame.name = '__tcfapiLocator';
            frame.style.display = 'none';
            frame.setAttribute('aria-hidden', 'true');
            parent.appendChild(frame);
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
        tcfApi(call.command, call.version, (returnValue, success) => {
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

    return tcString;
}
