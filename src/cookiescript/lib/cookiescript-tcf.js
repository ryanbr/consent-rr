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

    The IAB layer for CookieScript: a refusal.

    An IAB tenant's per-site bundle installs the standard IAB stub - the
    queue and the __tcfapiLocator frame - on every load, and fetches their
    SDK, cdn.cookie-script.com/iabtcf/2.3/sdk_cmp.js, straight away to
    replace it. Replacing the bundle takes both, so a page calling __tcfapi
    would throw and a vendor looking for it would find no CMP. This answers
    instead. Read off two live IAB tenants' bundles and their SDK, December
    2026.

      cmpId 374                 theirs, from their bundle and getCMPId()
      cmpVersion 2              their SDK's own, a class default nothing
                                overwrites
      vendor list 189           and policy version 5, read off the vendor
                                list THEY SHIP beside the SDK -
                                cdn.cookie-script.com/iabtcf/2.3/
                                vendor-list.json - which declared, on 15
                                December 2026, vendorListVersion 189
                                (lastUpdated the 10th), tcfPolicyVersion 5
                                and 1247 vendors
      consent screen 1          what their unSelectTCModel sets
      service specific          theirs, isServiceSpecific true
      publisher country AA      the IAB encoder's own default: theirs sets
                                none
      addtlConsent 2~~dv.       their getTCData adds it, and their reject-all
                                writes version 2, nobody consented - the
                                disclosed list is their Google vendor list,
                                which comes with the bundle replaced
      enableAdvertiserConsentMode  false, their SDK's default; a tenant
                                switches it on in the bundle replaced

    THEIR STRING IS NOT A COOKIE OF ITS OWN. Their setCMPCookie(t) puts it
    in field CMP of a JSON object in localStorage.CookieScriptConsentString,
    beside their Google string in field GoogleACString, and their
    getCMPCookie reads that field - falling back to field CMP of their
    consent cookie. Their reader empties the object whenever the consent
    cookie has no action, which the core's record always has.

*/

function consentRRCookieScriptTcf() {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 374;
    const CMP_VERSION = 2;
    const VENDOR_LIST_VERSION = 189;
    const POLICY_VERSION = 5;
    const CONSENT_SCREEN = 1;
    const PUBLISHER_CC = 'AA';
    // Their encodeGoogleACString: version 2, nobody consented, and the
    // vendors disclosed, which here is nobody either.
    const AC_STRING = '2~~dv.';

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
        push(CONSENT_SCREEN, 6);        // consent screen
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
                    // Their SDK's, answering from a stored string.
                    displayStatus: 'disabled',
                    apiVersion: '2',
                    cmpVersion: CMP_VERSION,
                    cmpId: CMP_ID,
                    gvlVersion: VENDOR_LIST_VERSION,
                    tcfPolicyVersion: POLICY_VERSION,
                }, true);
                return;
            }
            if ( command === 'getTCData' ) {
                // Their SDK wraps getTCData, and only getTCData, to add
                // these two.
                const data = tcData();
                data.addtlConsent = AC_STRING;
                data.enableAdvertiserConsentMode = false;
                callback(data, true);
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
        let queued = [];
        try {
            const stub = w.__tcfapi;
            if ( typeof stub === 'function' ) {
                const parked = stub();
                if ( Array.isArray(parked) ) { queued = parked.slice(); }
            }
        } catch ( ex ) {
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
        // A resource runs where the CMP's tag is, in <head>, so at document_start
        // there is no body yet: try again every 5ms while the document is still
        // arriving, as the IAB's own stub does - and, unlike theirs, stop once
        // it has arrived without one, rather than poll for the life of the page.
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
        return true;
    };

    return { tcString, acString: AC_STRING, cmpId: CMP_ID, install };
}
