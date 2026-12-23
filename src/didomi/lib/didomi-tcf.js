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

    The IAB layer for Didomi, wherever no other CMP has one up.

    A tenant with IAB vendors gets a snippet from Didomi that puts up the
    standard stub before their loader: __tcfapi queues every call into
    window.__tcfapiBuffer, and a frame named __tcfapiLocator is added for
    framed vendors. Their SDK replaces the stub and replays the buffer.
    Replacing the loader leaves the stub in place for ever, so every ad tag
    on the page waits on a callback that never comes. That stub - a
    __tcfapi with stub === true - is answered, and so is a page with no
    __tcfapi at all: a tenant can load IAB vendors without the stub, as
    opodo.co.uk does. A __tcfapi that is not their stub is another CMP's,
    left alone.

      cmpId 7, cmpVersion 1     their defaultCMPID and defaultCMPVersion,
                                read off the SDK their loader fetches; 7 is
                                Didomi in the IAB's CMP list. Theirs takes a
                                tenant's own vendors.iab.cmpId from the
                                config's app and website blocks first - a
                                white-label CMP has its own id - so this does
                                too, where the page's didomiConfig says.
      consent screen 1          their encoder's default.
      vendor list 190           the published list on 2026-12-23, policy
                                version 5. 188 was the didomiVendorListCore
                                their loader carried on 2026-12-03 (its tpv
                                gave the policy); no reachable tenant was
                                found to read that global again, so this
                                follows the published list rather than a
                                number of theirs. The list moves on, so a returning
                                visitor's own euconsent-v2 answers this
                                instead where it carries one, as the
                                onetrust layer does.
      publisher country AA      "not stated": theirs is per tenant, in the
                                loader this replaces.

    THEIR STUB'S BUFFER LABELS ITS FIELDS BY POSITION, NOT BY MEANING. The
    stub is a generic one, called e(command, parameter, callback, version),
    so a page calling __tcfapi('removeEventListener', 2, cb, id) is stored
    as { parameter: 2, version: id }. A call the stub's own postMessage
    listener forwarded is stored the other way round, with the fields
    meaning what they say. Their SDK tells them apart by whether the
    callback's source mentions postMessage, and so does this.

    The answer follows the resource: reject refuses everything, consent and
    legitimate interest both, which is what the didomi_token beside it says;
    accept grants the eleven purposes, the two special features and every
    vendor id, as the onetrust layer does.

*/

// @include ../../shared/lib/relay.js

function consentRRDidomiTcf(grant, priorTcString) {
    const w = window;
    const doc = w.document;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    // Theirs merges website and app; app is read last here, so it wins.
    const configuredCmpId = ( ) => {
        let found = 0;
        try {
            const config = w.didomiConfig || {};
            for ( const block of [ config.website, config.app ] ) {
                const id = block && block.vendors && block.vendors.iab &&
                    block.vendors.iab.cmpId;
                // Twelve bits in the string, and 0 and 1 are not issued.
                if ( Number.isInteger(id) && id > 1 && id < 4096 ) {
                    found = id;
                }
            }
        } catch ( ex ) {
        }
        return found;
    };
    const CMP_ID = configuredCmpId() || 7;
    const CMP_VERSION = 1;
    const CONSENT_SCREEN = 1;
    const VENDOR_LIST_VERSION_FALLBACK = 190;
    const POLICY_VERSION = 5;
    const PUBLISHER_CC = 'AA';
    // One range covers every id, so a generous ceiling costs nothing.
    const VENDOR_MAX = 2000;
    const PURPOSES = [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
    // The purposes TCF 2.2 allows to rest on legitimate interest.
    const PURPOSES_LI = [ 2, 7, 8, 9, 10, 11 ];
    const SPECIAL_FEATURES = [ 1, 2 ];

    // The list version out of a string the visitor already carries: the
    // core segment's first fields are fixed width, and the version sits at
    // bit 120.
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

    const language = ( ) => {
        const named = doc.documentElement !== null
            ? doc.documentElement.getAttribute('lang')
            : '';
        const text = String(named || w.navigator.language || '').toUpperCase();
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : 'EN';
    };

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
        const pushVendors = all => {
            if ( all === false ) {
                push(0, 16);            // max vendor id, so nothing follows
                push(0, 1);             // bit field, of width zero
                return;
            }
            push(VENDOR_MAX, 16);       // max vendor id
            push(1, 1);                 // range encoding
            push(1, 12);                // one entry
            push(1, 1);                 // which is a range
            push(1, 16);                // from
            push(VENDOR_MAX, 16);       // to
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
        return { push, pushLetters, pushFlags, pushVendors, toString };
    };

    // Midday UTC: stable for the day, so a reload does not mint a new one.
    const now = new Date();
    const midday = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12
    );

    const encodeCoreString = ( ) => {
        const { push, pushLetters, pushFlags, pushVendors, toString } =
            bitWriter();
        push(2, 6);                     // TC string version
        push(midday / 100, 36);         // created
        push(midday / 100, 36);         // last updated
        push(CMP_ID, 12);
        push(CMP_VERSION, 12);
        push(CONSENT_SCREEN, 6);
        pushLetters(language());
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(1, 1);                     // service specific
        push(0, 1);                     // standard stacks and texts
        pushFlags(grant ? SPECIAL_FEATURES : [], 12);
        pushFlags(grant ? PURPOSES : [], 24);
        pushFlags(grant ? PURPOSES_LI : [], 24);
        push(0, 1);                     // purpose one treatment
        pushLetters(PUBLISHER_CC);
        pushVendors(grant);             // vendor consents
        pushVendors(grant);             // vendor legitimate interests
        push(0, 12);                    // publisher restrictions: none
        return toString();
    };

    // Segment type 1, the vendors disclosed to the visitor, which TCF 2.3
    // makes mandatory: a string without one can be read as invalid, and a
    // vendor not disclosed has no basis at all, legitimate interest
    // included. So it discloses exactly the range the core grants anything
    // to, and nothing where the core grants no vendor anything.
    const encodeDisclosedSegment = ( ) => {
        const { push, pushVendors, toString } = bitWriter();
        push(1, 3);                     // segment type
        pushVendors(grant);
        return toString();
    };

    const encodePublisherSegment = ( ) => {
        const { push, pushFlags, toString } = bitWriter();
        push(3, 3);                     // segment type
        pushFlags(grant ? PURPOSES : [], 24);
        pushFlags(grant ? PURPOSES_LI : [], 24);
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
    const everyVendor = ( ) => {
        const out = {};
        if ( grant === false ) { return out; }
        for ( let id = 1; id <= VENDOR_MAX; id++ ) { out[id] = true; }
        return out;
    };

    // Built once: a granted vendor object runs to two thousand entries.
    const purposeConsents = flags(grant ? PURPOSES : [], 11);
    const purposeLegitimateInterests = flags(grant ? PURPOSES_LI : [], 11);
    const vendors = everyVendor();

    const tcData = ( ) => ({
        tcString,
        tcfPolicyVersion: POLICY_VERSION,
        cmpId: CMP_ID,
        cmpVersion: CMP_VERSION,
        // A refusal has to say the regime applies: false would tell every
        // vendor it may go ahead without asking. Their snippet sets
        // gdprAppliesGlobally for the same reason.
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        isServiceSpecific: true,
        useNonStandardTexts: false,
        useNonStandardStacks: false,
        publisherCC: PUBLISHER_CC,
        purposeOneTreatment: false,
        outOfBand: { allowedVendors: {}, disclosedVendors: {} },
        purpose: {
            consents: purposeConsents,
            legitimateInterests: purposeLegitimateInterests,
        },
        vendor: {
            consents: vendors,
            legitimateInterests: vendors,
            // TCF 2.3's, read off the disclosed-vendors segment.
            disclosedVendors: vendors,
        },
        specialFeatureOptins: flags(grant ? SPECIAL_FEATURES : [], 12),
        publisher: {
            consents: purposeConsents,
            legitimateInterests: purposeLegitimateInterests,
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

    // Their stub, or no __tcfapi at all, is this one's to answer. A stub is
    // not the only way a tenant with IAB vendors loads them: opodo.co.uk's
    // own bundle injects the loader of a tenant listing 28 IAB vendors with
    // no stub before it, and their SDK puts __tcfapi up itself. So no stub
    // is not no TCF; a refusal where none was asked for tells a vendor
    // nothing it would act on, and a vendor finding no CMP may go ahead as
    // if none applied. Another __tcfapi is another CMP's.
    const pageAsked = ( ) => {
        try {
            const there = w.__tcfapi;
            if ( there === undefined || there === null ) { return 'on'; }
            if ( typeof there !== 'function' ) { return 'off'; }
            return there.stub === true ? 'on' : 'theirs';
        } catch ( ex ) {
        }
        return 'off';
    };

    // 'on' where this answers, 'theirs' where another __tcfapi is up
    // already, 'off' where __tcfapi is something that is not a function.
    const install = ( ) => {
        const asked = pageAsked();
        if ( asked !== 'on' ) { return asked; }
        // Ids only: the answer never changes, so no callback is called again,
        // and keeping one would keep a framed caller's window alive with it.
        const listeners = new Set();
        let nextId = 0;
        // A relay the page brought with it, so a framed vendor is answered
        // once - see shared/lib/relay.js.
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
                    apiVersion: '2.2',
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

        try {
            w.__tcfapi = api;
        } catch ( ex ) {
            return 'off';
        }
        if ( w.__tcfapi !== api ) { return 'off'; }

        // Their buffer, replayed as their SDK replays it: see above for why
        // the version and the parameter trade places.
        let parked = [];
        try {
            if ( Array.isArray(w.__tcfapiBuffer) ) {
                parked = w.__tcfapiBuffer.splice(0);
            }
        } catch ( ex ) {
        }
        for ( const call of parked ) {
            if ( typeof call !== 'object' || call === null ) { continue; }
            try {
                const framed =
                    String(call.callback).indexOf('postMessage') !== -1;
                api(
                    call.command,
                    framed ? call.version : call.parameter,
                    call.callback,
                    framed ? call.parameter : call.version
                );
            } catch ( ex ) {
            }
        }

        // Their snippet adds the locator frame; this covers a page with no
        // snippet, and one whose snippet had no body to add it to.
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
            } catch ( ex ) {
            }
        };
        addLocatorFrame();

        // Their stub's own message listener stops once __tcfapi is no longer
        // the stub, and a page with no stub has none, so this one is the only
        // answer.
        w.addEventListener('message', ev => {
            let payload = ev.data;
            let wasString = false;
            if ( typeof payload === 'string' ) {
                try {
                    payload = JSON.parse(payload);
                    wasString = true;
                } catch ( ex ) {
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
                } catch ( ex ) {
                }
            }, call.parameter);
        });
        return 'on';
    };

    return { tcString, install };
}
