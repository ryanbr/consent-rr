/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    The IAB layer for iubenda, which follows the resource: reject refuses,
    accept grants. Their own tenants switch it on with "enableTcf": true in
    _iub.csConfiguration, and the core only installs this where they do.

    Every constant below is read from something of theirs:

      cmpId 123         iubenda, from the IAB's published list at
                        cmplist.consensu.org/v2/cmp-list.json - their own
                        bundle does not state it: the core reads
                        _iub.IUBENDA_CMP_ID, which arrives with the per-tenant
                        configuration, and carries a migration that rewrites a
                        cmpId of 31 to it. A tenant's own cmpId.tcf comes
                        first: their TCF module, cs/tcf/versions/
                        tcf-v2-0.31.16.js, takes options.cmpId.tcf || 123.
      cmpVersion 398    their TCF module's own: options.cmpVersion.tcf ||
                        398, the tenant's where it set one; their safe mode
                        falls back to 398 too (397 until 0.31.16, December
                        2026). Informational in
                        the string - but 1, which no iubenda page writes,
                        told the string apart from theirs.
      vendor list 191   the IAB's published list, 191 since 24 December 2026.
                        Not read off their loader this round - their core is
                        fetched by their own script rather than named in a
                        page's markup, and cdn.iubenda.com serves no path that
                        gives it up - but their loader tracked the list weekly
                        when it was last read: _iub.GVL3 = 190 on 23 December
                        2026 (1.112.0), and 189 the week before that.
      policy version 5  their own TCF module sets B.tcfPolicyVersion = 5.
      vendors 1-1682    the highest vendor id in list 191, which the grant
                        case consents to as one range. Their loader's
                        _iub.vendorsCountGVL3 = 1250 is a COUNT, list 191
                        carrying 1250 vendors - not the highest id, which ids
                        left unused by departed vendors put well above it: the
                        1250 of list 191 run to 1682.
                        Until iubenda 1.0.8 the count was taken for the
                        ceiling, and list 179's 1223 left every vendor from
                        1224 to its 1654 without consent.
      publisher CC AA   "not stated": theirs is tcfPublisherCC, null by
                        default and per tenant where it is set.
      apiVersion "2"    what their own cmp library answers - it sets
                        apiVersion to the string "2" and their ping hands back
                        String(B.apiVersion). Not "2.2", which is the shape
                        the OneTrust layer in this repo answers.

    The cookie is written by the core, under the name their own configuration
    gives it - preferenceCookie.tcfV2Name, "euconsent-v2" by default - because
    a third party reads that without asking any API, and leaving an acceptance
    from before this was installed standing would undo the refusal.

    An additional-consent string is carried in the refusal only. Theirs comes
    from googleAdditionalConsentMode with the tenant's own Google vendor list
    behind it, so there is nothing to build a granting one out of; a refusing
    one is the shape the spec gives for consenting to nothing.

*/

function consentRRIubendaTcf(grant, tenantVersion, tenantCmpId, tenantPublisher) {
    const w = window;
    const doc = w.document;

    const B64 =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    // The tenant's own cmpId.tcf, where it is one - a positive whole number
    // the string's 12 bits can hold - and iubenda's 123 otherwise.
    const CMP_ID = typeof tenantCmpId === 'number' &&
        Number.isInteger(tenantCmpId) && tenantCmpId > 0 && tenantCmpId < 4096
        ? tenantCmpId
        : 123;
    // Their cmpVersion.tcf where the tenant set one - a whole number the
    // string's 12 bits can hold; theirs takes it with ||, so 0 is none -
    // and their module's own 398 otherwise.
    const CMP_VERSION = typeof tenantVersion === 'number' &&
        Number.isInteger(tenantVersion) && tenantVersion > 0 &&
        tenantVersion < 4096
        ? tenantVersion
        : 398;
    const POLICY_VERSION = 5;       // their own TCF module sets this
    const VENDOR_LIST_VERSION = 191; // their loader: _iub.GVL3
    // Vendor ids are granted as one range, up to the highest id in list 191
    // - not their vendorsCountGVL3, which is how many there are.
    const VENDOR_MAX = 1682;
    // tcfPublisherCC is null by default and per tenant where it is set, so
    // nothing is claimed: AA is the user-assigned code, not a country.
    const PUBLISHER_CC = 'AA';
    const PURPOSES = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
    // Purposes that may be taken on legitimate interest rather than consent.
    const PURPOSES_LI = [ 2, 7, 8, 9, 10, 11 ];
    const SPECIAL_FEATURES = [ 1, 2 ];
    // What the publisher segment grants: only what the tenant's tcfPublisher
    // names - their module sets publisherConsents where it includes
    // "consent" and publisherLegitimateInterests where it includes "li", an
    // array only, [] by default. So their own acceptance grants the site's
    // own purposes nothing unless the tenant asked for it.
    const publisherNames = Array.isArray(tenantPublisher) ? tenantPublisher : [];
    const PUBLISHER_CONSENTS = grant && publisherNames.indexOf('consent') !== -1
        ? PURPOSES : [];
    const PUBLISHER_LI = grant && publisherNames.indexOf('li') !== -1
        ? PURPOSES_LI : [];
    // A refusal here refuses legitimate interest as well, which is not the
    // choice the OneTrust layer in this repo makes: there, a measured
    // reject-all left vendor legitimate interests standing. Nothing of
    // iubenda's says that, and the one thing theirs does say points the other
    // way - their setTcfOptions leaves LIRestricted true for a tenant that has
    // not singled a purpose out. So the refusal grants nothing at all, which
    // is also the shape the consentmanager layer here writes.
    const keepLegitimateInterest = grant;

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
        pushLetters(PUBLISHER_CC);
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
        pushFlags(PUBLISHER_CONSENTS, 24);      // publisher consents
        pushFlags(PUBLISHER_LI, 24);            // publisher legitimate interests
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
    const publisherConsents = flags(PUBLISHER_CONSENTS, 11);
    const publisherLegitimateInterests = flags(PUBLISHER_LI, 11);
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
                consents: publisherConsents,
                legitimateInterests: publisherLegitimateInterests,
                customPurpose: {
                    consents: {},
                    legitimateInterests: {},
                },
                restrictions: {},
            },
        };
        // Their gacVersion is 2, and this is that version's shape for
        // consenting to nothing. A granting one would need the tenant's own
        // Google vendor list, which is not on the page.
        if ( grant === false ) {
            data.addtlConsent = '2~~dv';
        }
        if ( listenerId !== undefined ) { data.listenerId = listenerId; }
        return data;
    };

    const pingData = ( ) => ({
        gdprApplies: true,
        cmpLoaded: true,
        cmpStatus: 'loaded',
        displayStatus: 'hidden',
        // Their own cmp library answers "2": o(B, "apiVersion", "2"), and
        // their ping hands back String(B.apiVersion).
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
        default:
            callSafely(callback, null, false);
            break;
        }
    };

    // Their own stub, which the page loads separately from cs/tcf/stub-v2.js,
    // parks its calls in a closure array and hands it back when __tcfapi is
    // called with no arguments at all:
    //
    //   __tcfapi = function(...e) { if ( !e.length ) return a; ... a.push(e) }
    //
    // so that is how the queue is drained here - not off __tcfapi.a, which is
    // the shape OneTrust's stub uses. A stub of either shape is answered.
    const previous = w.__tcfapi;
    let queued = [];
    if ( typeof previous === 'function' ) {
        try {
            const parked = previous();
            if ( Array.isArray(parked) ) { queued = parked.slice(); }
        } catch ( ex ) {
        }
        if ( queued.length === 0 && Array.isArray(previous.a) ) {
            queued = previous.a.slice();
        }
    }
    w.__tcfapi = tcfApi;
    for ( const call of queued ) {
        if ( Array.isArray(call) === false ) { continue; }
        tcfApi(call[0], call[1], call[2], call[3]);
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
