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

    The IAB layer for Google Funding Choices: a refusal, answered rather than
    stored.

    Their own messaging script is the TCF CMP, and it is the one thing the
    inactive path this resource mirrors does not put up - so a page or a
    vendor waiting on __tcfapi waits forever once the request is blocked. That
    is what this closes.

      cmpId 300                 Google LLC, from the IAB's own published list
                                at cmplist.consensu.org/v2/cmp-list.json,
                                where it is the only Google entry and carries
                                environments Web and Native App (Mobile).
      cmpVersion 1              not derivable. Theirs is a constant inside the
                                messaging script, which is served from a
                                token-bound url that answers 403 to anything
                                but the page it was minted for. It is
                                informational in the string, so it says 1
                                rather than guessing at theirs.
      vendor list 190           and policy version 5, read off
                                vendor-list.consensu.org/v3/vendor-list.json:
                                a snapshot, and a lag leaves it valid.
      publisher country AA      which is what "not stated" looks like. The one
                                place a real one could be recovered from is
                                the TC string inside the FCCDCF cookie - the
                                record the reject resource deletes as a banked
                                consent. Reusing a byte of a record this repo
                                has just called untrustworthy would not be
                                coherent, so it is left unstated.

    NOTHING IS STORED, and that is the point of the pair: the API answers a
    refusal, while the cookie Google's own ad scripts read is cleared and not
    rewritten. gpt.js and adsbygoogle.js take the TC string out of FCCDCF
    field 4, so an absent cookie tells them there is no consent at all, which
    is the stronger of the two statements. A vendor that asks the API gets a
    string that grants nothing. Neither says yes, and there is no euconsent-v2
    and no IABTCF_ key, because theirs does not write either - the string
    lives in their own cookie, which is the one being refused.

*/

function consentRRFundingChoicesTcf(whenBody) {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 300;
    const CMP_VERSION = 1;
    const VENDOR_LIST_VERSION = 191;
    const POLICY_VERSION = 5;
    const PUBLISHER_CC = 'AA';

    // The document's own language, which is the only one on offer here.
    const language = ( ) => {
        const doc = w.document;
        const named = doc.documentElement !== null
            ? doc.documentElement.getAttribute('lang')
            : '';
        const text = String(named || w.navigator.language || '').toUpperCase();
        const match = /[A-Z]{2}/.exec(text);
        return match !== null ? match[0] : 'EN';
    };

    const consentLanguage = language();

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

    // Midnight UTC: stable for the day, so a reload does not mint a new one.
    const now = new Date();
    const midnight = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    );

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
        push(1, 1);                     // service specific
        push(0, 1);                     // standard stacks and texts
        pushFlags([], 12);              // special features: none opted into
        pushFlags([], 24);              // purpose consents: none
        pushFlags([], 24);              // purpose legitimate interests: none
        push(0, 1);                     // purpose one treatment
        pushLetters(PUBLISHER_CC);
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

    const tcData = ( ) => ({
        tcString,
        tcfPolicyVersion: POLICY_VERSION,
        cmpId: CMP_ID,
        cmpVersion: CMP_VERSION,
        // A refusal has to say the regime applies. Answering false would tell
        // every vendor on the page it may proceed without asking, which is the
        // opposite of what the string says.
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        isServiceSpecific: true,
        useNonStandardTexts: false,
        publisherCC: PUBLISHER_CC,
        purposeOneTreatment: false,
        outOfBand: { allowedVendors: {}, disclosedVendors: {} },
        purpose: { consents: flags(11), legitimateInterests: flags(11) },
        vendor: { consents: {}, legitimateInterests: {}, disclosedVendors: {} },
        specialFeatureOptins: flags(12),
        publisher: {
            consents: flags(24),
            legitimateInterests: flags(24),
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

    const install = ( ) => {
        const doc = w.document;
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

        // Whatever a page's own IAB stub parked before this arrived. Theirs is
        // the standard one, which answers a call with no arguments with the
        // queue it has been keeping.
        //
        // Only a stub, and only one that waits for no other CMP. Their
        // script is loaded on many pages for ad-block recovery alone, beside
        // another CMP: one already answering hands back no queue, and one
        // still loading - InMobi's - parks an init its own file comes back
        // for. Either is that page's CMP, and stays.
        //
        // And a queue is not proof of a stub: the api sourcepoint-reject.js
        // installs hands back [] with no arguments, and taking it left a later getCustomVendorConsents with
        // nothing to answer it (azet.sk loads both). What tells them apart is
        // the IAB's own ping: a CMP answers cmpLoaded true at once, a stub
        // says false or only queues it.
        let queued = [];
        try {
            const stub = w.__tcfapi;
            if ( typeof stub === 'function' ) {
                let loaded = false;
                const probe = data => {
                    if ( data && data.cmpLoaded === true ) { loaded = true; }
                };
                stub('ping', 2, probe);
                if ( loaded ) { return false; }
                const parked = stub();
                if ( Array.isArray(parked) === false ) { return false; }
                // A stub that only queued the ping keeps it: taken back out,
                // so neither this nor the CMP the stub waits for replays a
                // call the page never made.
                for ( let i = parked.length - 1; i >= 0; i -= 1 ) {
                    if ( parked[i] && parked[i][2] === probe ) { parked.splice(i, 1); }
                }
                if ( parked.some(call => Array.isArray(call) && call[0] === 'init') ) {
                    return false;
                }
                queued = parked.slice();
            }
        } catch ( ex ) {
            // A stub never throws there; whatever does is a CMP's own.
            return false;
        }

        try {
            w.__tcfapi = api;
        } catch ( ex ) {
            return false;
        }
        if ( w.__tcfapi !== api ) { return false; }

        for ( const call of queued ) {
            if ( Array.isArray(call) === false ) { continue; }
            try {
                api(call[0], call[1], call[2], call[3]);
            } catch ( ex ) {
            }
        }

        // The frame a cross-frame caller looks for, which the IAB stub adds.
        // There is no body yet where this runs at document_start, and a
        // vendor in a frame has nothing to find without it, so the append
        // waits for one rather than dropping the frame - on the wait the core
        // hands in, which is the one the googlefc iframes are already on.
        const addLocator = ( ) => {
            try {
                if ( w.frames.__tcfapiLocator !== undefined ) { return; }
                // Redundant where the wait handed one in, and the whole wait
                // where this lib is used without a core to hand one in.
                if ( doc.body === null ) {
                    // Only while the document is still arriving: one that has
                    // finished without a body never grows one.
                    if ( doc.readyState === 'loading' ) {
                        w.setTimeout(addLocator, 5);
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
        if ( typeof whenBody === 'function' ) {
            whenBody(addLocator);
        } else {
            addLocator();
        }

        w.addEventListener('message', ev => {
            let payload = ev.data;
            let wasString = false;
            if ( typeof payload === 'string' ) {
                // Ad frames chatter in string messages for the whole life of
                // a page, and parsing each one is work for nothing: a call
                // carries this key, so a string without it is not one.
                if ( payload.indexOf('__tcfapiCall') === -1 ) { return; }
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
        return true;
    };

    return { tcString, cmpId: CMP_ID, publisherCC: PUBLISHER_CC, install };
}
