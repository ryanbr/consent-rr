/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The IAB TCF side of the InMobi Choice resource, and the whole of it: this
    CMP is a TCF CMP, where OneTrust's categories come first and TCF is a module
    a tenant may or may not have on.

    cmp2.js is what defines window.__tcfapi. The page itself only carries the
    IAB stub, which parks calls and answers a ping with cmpStatus "stub", so
    every vendor waiting on the CMP waits forever if the replacement leaves
    __tcfapi alone.

    Values are read off cmp2.js and off a real refusal's euconsent-v2 rather
    than from documentation:
      cmpId 10, policy version 5, vendor list 189
      consents all zero, and legitimate interests kept
      created and last-updated rounded to UTC midnight, not midday as OneTrust
      rounds, so the string is stable for a day instead of per page load
    The refusal sampled kept legitimate interest for purposes 2, 7, 8, 9, 10 and
    11 - which is what the tenant's own coreConfig.legitimateInterestOptIn asks
    for - and for 212 named vendors. Which 212 is a fact about the vendor list,
    not about the page, so vendors are granted as one range here, the same way
    the OneTrust resource does it. Global Privacy Control withdraws all of it:
    that signal is the objection a plain refusal is not.

    Tenant-specific fields come from the coreConfig that choice.js passes to
    __tcfapi('init'), so the publisher country, the consent language and the
    legitimate-interest purposes are the tenant's own rather than a guess. With
    no config to read they fall back to what cmp2.js itself defaults to.

*/

function consentRRInMobiTcf(coreConfig, priorTcString, grantAll) {
    const w = window;
    const doc = w.document;

    const B64 =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const CMP_ID = 10;              // InMobi's own IAB CMP id
    const CMP_VERSION = 61;         // as the sampled refusal carried
    const POLICY_VERSION = 5;
    // Pinned rather than observed: the list version comes back with the GVL,
    // which a replaced cmp2.js never fetches. It says which list the decisions
    // were made against, and every decision here is no. 189 is a snapshot
    // of vendor-list.consensu.org, and a lag leaves it valid. A returning
    // visitor's own euconsent-v2 overrides it below, which is the only way
    // this can be the tenant's own number rather than a pin that drifts.
    const VENDOR_LIST_VERSION_FALLBACK = 189;

    // The core segment's leading fields are fixed width, so the version can be
    // lifted out of a string without a library: 6 version, 36 created, 36 last
    // updated, 12 cmpId, 12 cmpVersion, 6 consent screen, 12 language, and the
    // vendor list version at 120.
    const priorVendorListVersion = tcString => {
        try {
            if ( typeof tcString !== 'string' ) { return 0; }
            const core = tcString.split('.')[0];
            if ( core.length < 24 ) { return 0; }
            let bits = '';
            for ( const character of core.slice(0, 24) ) {
                const index = B64.indexOf(character);
                if ( index === -1 ) { return 0; }
                bits += index.toString(2).padStart(6, '0');
            }
            if ( parseInt(bits.substr(0, 6), 2) !== 2 ) { return 0; }
            // Twelve bits hold 4095 at most, and a zero falls through to the
            // pin below, so the value needs no range check of its own.
            return parseInt(bits.substr(120, 12), 2);
        } catch(ex) {
        }
        return 0;
    };

    const carried = priorVendorListVersion(priorTcString);
    const VENDOR_LIST_VERSION = carried !== 0
        ? carried
        : VENDOR_LIST_VERSION_FALLBACK;
    // Vendor ids are granted as one range, so a generous ceiling costs nothing
    // in the string. The sampled refusal carried ids up to 1645 of 1015 named.
    const VENDOR_MAX = 2000;
    // cmp2.js' own coreConfig defaults, for a page that has no config to read.
    const PURPOSES_LI_DEFAULT = [ 2, 7, 8, 9, 10, 11 ];
    // TCF 2.2 has eleven purposes and two special features; a tenant that
    // names none of them in its configuration is granted all of them.
    const PURPOSES_ALL = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
    const SPECIAL_FEATURES_ALL = [ 1, 2 ];

    const config = typeof coreConfig === 'object' && coreConfig !== null
        ? coreConfig
        : {};

    const twoLetters = (value, fallback) => {
        const text = typeof value === 'string' ? value.toUpperCase() : '';
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : fallback;
    };

    const idsFrom = (value, limit, fallback) => {
        if ( Array.isArray(value) === false ) { return fallback; }
        const out = [];
        for ( const entry of value ) {
            const id = Number(entry);
            if ( Number.isInteger(id) === false ) { continue; }
            if ( id < 1 || id > limit ) { continue; }
            if ( out.indexOf(id) !== -1 ) { continue; }
            out.push(id);
        }
        return out.length !== 0 ? out : fallback;
    };

    // A refusal is not an objection to legitimate interest, which needs its own
    // action - but Global Privacy Control is exactly that objection.
    // Read the same way the core reads it for the USP string: guarded, and
    // true only where it is exactly true. Two readers that disagree about the
    // one signal would put a refusal in one layer and not the other.
    const gpcSignal = ( ) => {
        try {
            return w.navigator.globalPrivacyControl === true;
        } catch(ex) {
        }
        return false;
    };
    const keepLegitimateInterest =
        config.legitimateInterestOptIn !== false && gpcSignal() === false;
    // Every vendor the string grants anything - consent, or legitimate
    // interest - has to be disclosed for that to count; an acceptance under
    // Global Privacy Control grants consent with legitimate interest gone.
    const discloseVendors = grantAll === true || keepLegitimateInterest;

    const purposesLi = keepLegitimateInterest
        ? idsFrom(
            config.vendorPurposeLegitimateInterestIds, 11, PURPOSES_LI_DEFAULT
        )
        : [];

    // Granting is for a wall that keeps the page shut until the answer is yes.
    // What it grants is the tenant's own lists where they carry one, because a
    // string that consents to a purpose their configuration does not name is
    // not an answer their own reader expects.
    const granted = grantAll === true;
    const purposeConsents = granted
        ? idsFrom(config.vendorPurposeIds, 24, PURPOSES_ALL)
        : [];
    const specialFeatures = granted
        ? idsFrom(config.vendorSpecialFeaturesIds, 12, SPECIAL_FEATURES_ALL)
        : [];
    const publisherConsents = granted
        ? idsFrom(config.publisherPurposeIds, 24, PURPOSES_ALL)
        : [];
    const publisherCC = twoLetters(config.publisherCountryCode, 'AA');
    const language = twoLetters(
        typeof config.lang_ === 'string' && config.lang_ !== ''
            ? config.lang_
            : doc.documentElement.lang,
        'EN'
    );
    // GDPR is what this string is about; a tenant that has the mode off is
    // still answered, because a vendor that asked is waiting on an answer.
    const gdprApplies = Array.isArray(config.privacyMode)
        ? config.privacyMode.indexOf('GDPR') !== -1
        : true;
    const serviceSpecific = typeof config.consentScope === 'string'
        ? config.consentScope === 'service'
        : true;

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
        const pushNoVendors = ( ) => {
            push(0, 16);            // max vendor id, so nothing follows
            push(0, 1);             // bit field encoding, of width zero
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
            push, pushBits, pushLetters, pushFlags,
            pushVendorRange, pushNoVendors, toString,
        };
    };

    // Midnight UTC, the way this CMP rounds: stable for the day.
    const now = new Date();
    const midnight = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    );

    // Field order and widths are the IAB core segment layout.
    const encodeCoreString = ( ) => {
        const {
            push, pushLetters, pushFlags, pushVendorRange, pushNoVendors,
            toString,
        } = bitWriter();
        push(2, 6);                     // TC string version
        push(midnight / 100, 36);       // created
        push(midnight / 100, 36);       // last updated
        push(CMP_ID, 12);
        push(CMP_VERSION, 12);
        push(0, 6);                     // consent screen
        pushLetters(language);
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(serviceSpecific ? 1 : 0, 1);
        push(0, 1);                     // standard stacks and texts
        pushFlags(specialFeatures, 12); // special features opted into
        pushFlags(purposeConsents, 24); // purpose consents
        pushFlags(purposesLi, 24);      // purpose legitimate interests
        push(0, 1);                     // purpose one treatment
        pushLetters(publisherCC);
        if ( granted ) {
            pushVendorRange();          // vendor consents, as one range
        } else {
            pushNoVendors();            // vendor consents: none at all
        }
        if ( keepLegitimateInterest ) {
            pushVendorRange();          // vendor legitimate interests, kept
        } else {
            pushNoVendors();            // objected to, by Global Privacy Control
        }
        push(0, 12);                    // publisher restrictions: none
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
        if ( discloseVendors ) {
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
        push(3, 3);                     // segment type
        pushFlags(publisherConsents, 24);   // publisher consents
        pushFlags(purposesLi, 24);          // publisher legitimate interests
        push(0, 6);                     // no custom purposes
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

    const boolList = (ids, count) => {
        const out = [];
        for ( let id = 1; id <= count; id++ ) {
            out.push(ids.indexOf(id) !== -1);
        }
        return out;
    };

    const idList = count => {
        const out = [];
        for ( let id = 1; id <= count; id++ ) { out.push(id); }
        return out;
    };

    // Built once: a vendor object runs to a few hundred entries and every
    // getTCData answer shares it.
    const purposeConsentFlags = flags(purposeConsents, 11);
    const publisherConsentFlags = flags(publisherConsents, 11);
    const specialFeatureFlags = flags(specialFeatures, 2);
    const purposeLegitimateInterests = flags(purposesLi, 11);
    const vendorLegitimateInterests = keepLegitimateInterest
        ? range(VENDOR_MAX)
        : {};
    // The same range the string carries, so what is answered and what is
    // stored cannot drift apart.
    const vendorConsentFlags = granted ? range(VENDOR_MAX) : {};

    const tcData = listenerId => {
        const data = {
            tcString,
            tcfPolicyVersion: POLICY_VERSION,
            cmpId: CMP_ID,
            cmpVersion: CMP_VERSION,
            gdprApplies,
            eventStatus: 'tcloaded',
            cmpStatus: 'loaded',
            isServiceSpecific: serviceSpecific,
            useNonStandardTexts: false,
            useNonStandardStacks: false,
            publisherCC,
            purposeOneTreatment: false,
            outOfBand: {
                allowedVendors: {},
                disclosedVendors: {},
            },
            purpose: {
                consents: purposeConsentFlags,
                legitimateInterests: purposeLegitimateInterests,
            },
            vendor: {
                consents: vendorConsentFlags,
                legitimateInterests: vendorLegitimateInterests,
                // TCF 2.3's, read off the disclosed-vendors segment.
                disclosedVendors: discloseVendors ? range(VENDOR_MAX) : {},
            },
            specialFeatureOptins: specialFeatureFlags,
            publisher: {
                consents: publisherConsentFlags,
                legitimateInterests: purposeLegitimateInterests,
                customPurpose: {
                    consents: {},
                    legitimateInterests: {},
                },
                restrictions: {},
            },
        };
        if ( listenerId !== undefined ) { data.listenerId = listenerId; }
        return data;
    };

    const pingData = ( ) => ({
        gdprApplies,
        cmpLoaded: true,
        cmpStatus: 'loaded',
        displayStatus: 'hidden',
        // Their own bundle: r(P, "apiVersion", "2"), handed back as
        // String(P.apiVersion). Not "2.2", which is what the OneTrust layer
        // in this repo answers and what this inherited from it.
        apiVersion: '2',
        cmpVersion: CMP_VERSION,
        cmpId: CMP_ID,
        gvlVersion: VENDOR_LIST_VERSION,
        tcfPolicyVersion: POLICY_VERSION,
    });

    // The same answer again in the field names @iabgpp/cmpapi parses a tcfeuv2
    // section into, for whatever asks __gpp instead of __tcfapi.
    const section = {
        Version: 2,
        Created: new Date(midnight).toISOString(),
        LastUpdated: new Date(midnight).toISOString(),
        CmpId: CMP_ID,
        CmpVersion: CMP_VERSION,
        ConsentScreen: 0,
        ConsentLanguage: language,
        VendorListVersion: VENDOR_LIST_VERSION,
        PolicyVersion: POLICY_VERSION,
        IsServiceSpecific: serviceSpecific,
        UseNonStandardStacks: false,
        SpecialFeatureOptins: boolList(specialFeatures, 12),
        PurposeConsents: boolList(purposeConsents, 24),
        PurposeLegitimateInterests: boolList(purposesLi, 24),
        PurposeOneTreatment: false,
        PublisherCountryCode: publisherCC,
        VendorConsents: granted ? idList(VENDOR_MAX) : [],
        VendorLegitimateInterests: keepLegitimateInterest
            ? idList(VENDOR_MAX)
            : [],
        PublisherRestrictions: [],
        PublisherPurposesSegmentType: 3,
        PublisherConsents: boolList(publisherConsents, 24),
        PublisherLegitimateInterests: boolList(purposesLi, 24),
        NumCustomPurposes: 0,
        PublisherCustomConsents: [],
        PublisherCustomLegitimateInterests: [],
        // The disclosed-vendors segment discloses the range anything is
        // granted to - not their 1015 named ids, which cannot be derived.
        // The allowed-vendors one is not written, and the reference
        // implementation reports it empty when a string leaves it out.
        VendorsDisclosedSegmentType: 1,
        VendorsDisclosed: discloseVendors ? idList(VENDOR_MAX) : [],
        VendorsAllowedSegmentType: 2,
        VendorsAllowed: [],
    };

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

    // cmp2.js registers these alongside the built-in commands. They are
    // answered rather than refused because the page calls them itself: this
    // tenant's footer has a privacy-settings button on displayConsentUi.
    // A relay the page brought with it, so a framed vendor is answered
    // once - see shared/lib/relay.js.
    const relay = consentRRRelayWatch(w);
    const tcfApi = (command, version, callback, parameter) => {
        relay.seen(command, version);
        // No arguments hands back the stub's queue, which is how cmp2.js itself
        // finds the init call. Nothing is parked here, so the queue is empty.
        if ( command === undefined ) { return []; }
        if ( typeof callback !== 'function' ) { return; }
        // Theirs, @iabtcf/cmpapi, takes 0, 2, undefined and null, a string as
        // its number.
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
        case 'init':
            // Already initialised, by being what answers.
            callSafely(callback, undefined, true);
            break;
        case 'getConfig':
            callSafely(callback, config, true);
            break;
        case 'displayConsentUi':
            // There is no interface to show: the decision is already made, and
            // the button that asks for one gets an honest no.
            callSafely(callback, false, true);
            break;
        case 'getNonIABVendorConsents':
            callSafely(callback, { consentedVendors: [] }, true);
            break;
        case 'setGdprApplies':
            callSafely(callback, 'set', true);
            break;
        default:
            callSafely(callback, null, false);
            break;
        }
    };

    // The stub's queue is drained by the core before this is installed, with
    // the same zero-argument call their own bundle uses - see inmobi-core.js.
    w.__tcfapi = tcfApi;

    // Vendors inside child frames locate the CMP by this frame's name and then
    // talk to it over postMessage. The page's own stub adds the frame and the
    // bridge, but a page without one still has to be answered.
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

    return {
        tcString,
        section,
        gdprApplies,
        granted,
        keptLegitimateInterest: keepLegitimateInterest,
    };
}
