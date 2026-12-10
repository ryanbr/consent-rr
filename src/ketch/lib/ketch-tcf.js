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

    The IAB layer for Ketch: a refusal, put in only where Ketch's own TCF is
    on the page.

    Ketch's TCF is a plugin of their SDK, switched on per property and per
    jurisdiction - forbes.com has it for gdpr, realtruck.com and chipotle.com
    have none - with a separate stub the page loads itself,
    cdn.ketchjs.com/plugins/v1/tcf/stub.js. That stub answers ping and
    addEventListener out of two localStorage keys the SDK refreshes on every
    page:

        _ketch_tcf_ping_v1_      base64 of their last ping answer
        _ketch_tcf_tcdata_v1_    base64 of their last TC data

    and queues everything else for the SDK. With the SDK kept out, a visitor
    who once accepted would have that acceptance served to every vendor from
    the cache, forever, and a first visit's calls would sit in the queue. So
    this answers, and both keys are rewritten with the refusal.

      cmpId 340, cmpVersion 1   their SDK's own new CmpApi(340, 1, true)
      vendor list 188           and policy version 5, from the list their
                                SDK fetches, global.ketchcdn.com/gvl/eu/
                                vendor-list.json
      publisher country AA      "not stated"; theirs is in the config this
                                never fetches

    Their stub is the evidence, so nothing starts without it - realtruck and
    chipotle get no __tcfapi and no locator frame. It is there already where
    it ran before this did, and arrives later where this runs at
    document_start, which is watched for by its script's load event. Either
    way this takes its queue and its place, and their stub's message relay
    then forwards framed calls here.

    Vendors their stub answered from the cache before this ran - which only
    happens where this is the redirect and their stub came first - have had
    that answer; the rewritten cache is what the next page serves.

*/

function consentRRKetchTcf() {
    const w = window;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const CMP_ID = 340;
    const CMP_VERSION = 1;
    const VENDOR_LIST_VERSION = 188;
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
        pushLetters(language());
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

    const encodePublisherSegment = ( ) => {
        const { push, pushFlags, toString } = bitWriter();
        push(3, 3);                     // segment type
        pushFlags([], 24);              // publisher consents: none
        pushFlags([], 24);              // publisher legitimate interests: none
        push(0, 6);                     // no custom purposes
        return toString();
    };

    // Built the first time it is asked for: a property without their TCF
    // never asks.
    let tcString = '';
    const string = ( ) => {
        if ( tcString === '' ) {
            tcString = encodeCoreString() + '.' + encodePublisherSegment();
        }
        return tcString;
    };

    const flags = count => {
        const out = {};
        for ( let id = 1; id <= count; id++ ) { out[id] = false; }
        return out;
    };

    const tcData = ( ) => ({
        tcString: string(),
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
        vendor: { consents: {}, legitimateInterests: {} },
        specialFeatureOptins: flags(12),
        publisher: {
            consents: flags(24),
            legitimateInterests: flags(24),
            customPurpose: { consents: {}, legitimateInterests: {} },
            restrictions: {},
        },
    });

    const watch = ( ) => {
        const doc = w.document;
        const listeners = new Map();
        let nextId = 0;
        // A relay the page brought with it, so a framed vendor is answered
        // once - see shared/lib/relay.js. Watched only once this starts.
        let relay = null;
        const api = (command, version, callback, parameter) => {
            if ( relay !== null ) { relay.seen(command, version); }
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
                listeners.set(nextId, callback);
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

        // Their stub hands over what it has queued when called with nothing.
        const drain = stub => {
            try {
                const parked = stub();
                if ( Array.isArray(parked) === false ) { return; }
                for ( const call of parked.slice() ) {
                    if ( Array.isArray(call) ) {
                        api(call[0], call[1], call[2], call[3]);
                    }
                }
            } catch ( ex ) {
            }
        };

        let started = false;
        const start = ( ) => {
            if ( started ) { return; }
            started = true;
            relay = consentRRRelayWatch(w);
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
                // Answered already, by their stub's relay or one of the page's
                // own: both were added before this was.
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

            // What their stub answers from on the next page, as theirs
            // writes it.
            try {
                api('ping', 2, value => {
                    w.localStorage.setItem('_ketch_tcf_ping_v1_',
                        w.btoa(JSON.stringify(value)));
                });
                w.localStorage.setItem('_ketch_tcf_tcdata_v1_',
                    w.btoa(JSON.stringify(tcData())));
            } catch ( ex ) {
            }
        };

        // Their stub, once it has run: this takes its queue and its place.
        // Its relay, added before this listener, then forwards framed calls
        // here, and the relay watch keeps this from answering them twice.
        const takeOver = ( ) => {
            const stub = w.__tcfapi;
            if ( typeof stub !== 'function' || stub === api ) { return false; }
            start();
            try {
                w.__tcfapi = api;
            } catch ( ex ) {
            }
            drain(stub);
            return w.__tcfapi === api;
        };
        if ( takeOver() ) { return 'answered'; }

        // Not there yet, where this runs at document_start. Nothing is put on
        // the window meanwhile - a page testing "__tcfapi" in window must
        // still find no CMP - and their stub's tag is watched for instead: a
        // script's load event comes straight after it has run.
        const STUB = /\/plugins\/v[0-9]+\/tcf\/stub\.js/;
        const onLoad = ev => {
            const el = ev.target;
            if ( el === null || el.tagName !== 'SCRIPT' ) { return; }
            if ( STUB.test(el.src) ) { takeOver(); }
        };
        try {
            doc.addEventListener('load', onLoad, true);
            w.addEventListener('load', ( ) => {
                doc.removeEventListener('load', onLoad, true);
            });
        } catch ( ex ) {
        }
        return 'waiting';
    };

    return { watch };
}
