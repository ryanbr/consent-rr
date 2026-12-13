/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The IAB GPP side of the Usercentrics resource.

    Their SDK installs window.__gpp through the bundled reference CmpApi, and
    only where the tenant has it on: gppEnabled is a setting, and the API is
    built with the same identity as the TCF one -

      this.cmpId = tcf2.cmpId || 5
      this.cmpVersion = tcf2.cmpVersion || 3
      this.gppApi = new CmpApi(this.cmpId, this.cmpVersion)

    so this is handed the identity the TCF layer resolved rather than one of
    its own. Their stub answers a ping with cmpId 31 and cmpStatus "stub",
    which is the placeholder before that API exists; the loaded API answers
    with the tenant's.

    supportedAPIs is theirs verbatim: 2:tcfeuv2, 5:tcfcav1 and 6:uspv1 off v2,
    and 7:usnat and 13:usfl off v3 - WebSdk 4.37.0 lists those two for every
    tenant, TCF ones included, so the caller hands in the v3 list. What is
    actually carried is section 2 alone, whose payload is the TC string, so
    sectionList and applicableSections name only that. The US and Canadian
    sections are left out rather than guessed: which one applies needs the
    jurisdiction their location lookup returns, and a replaced CMP never makes
    it.

    The header is DBABMA, which is what @iabgpp/cmpapi encodes for a string
    carrying section 2 alone. The tests decode what this builds with that
    library and compare section for section.

*/

function consentRRUsercentricsGpp(tcString, section, cmpId, cmpVersion, supportedApis) {
    const w = window;
    const doc = w.document;
    const SECTION_ID = 2;
    const SECTION_NAME = 'tcfeuv2';
    const HEADER = 'DBABMA';
    // Theirs, in their order.
    const SUPPORTED_APIS = Array.isArray(supportedApis)
        ? supportedApis
        : [ '2:tcfeuv2', '5:tcfcav1', '6:uspv1' ];

    const gppString = HEADER + '~' + tcString;

    // Field for field what the reference implementation answers a ping with.
    const pingData = ( ) => ({
        gppVersion: '1.1',
        cmpStatus: 'loaded',
        cmpDisplayStatus: 'hidden',
        signalStatus: 'ready',
        supportedAPIs: SUPPORTED_APIS.slice(),
        cmpId,
        cmpVersion,
        sectionList: [ SECTION_ID ],
        applicableSections: [ SECTION_ID ],
        gppString,
        parsedSections: { tcfeuv2: section },
    });

    const listeners = new Map();
    let nextListenerId = 1;

    const callSafely = (callback, value, success) => {
        try {
            callback(value, success);
        } catch(ex) {
        }
    };

    const sectionFrom = name => {
        if ( name === SECTION_NAME ) { return section; }
        if ( Number(name) === SECTION_ID ) { return section; }
        return null;
    };

    const fieldFrom = path => {
        if ( typeof path !== 'string' ) { return undefined; }
        const pos = path.indexOf('.');
        if ( pos === -1 ) { return undefined; }
        if ( sectionFrom(path.slice(0, pos)) === null ) { return undefined; }
        return section[path.slice(pos + 1)];
    };

    // getGPPData is deliberately absent: it is not a command in GPP 1.1, and
    // the reference implementation refuses it, so this refuses it too.
    // A relay the page brought with it, so a framed vendor is answered
    // once - see shared/lib/relay.js.
    const relay = consentRRRelayWatch(w);
    const gppApi = (command, callback, parameter) => {
        relay.seen(command);
        // No arguments, or the two names, hand back the arrays the stub keeps.
        if ( command === undefined || command === 'queue' ) {
            return gppApi.queue;
        }
        if ( command === 'events' ) { return gppApi.events; }
        if ( typeof callback !== 'function' ) { return; }
        switch ( command ) {
        case 'ping':
            callSafely(callback, pingData(), true);
            break;
        case 'hasSection':
            callSafely(callback, sectionFrom(parameter) !== null, true);
            break;
        case 'getSection': {
            const found = sectionFrom(parameter);
            callSafely(callback, found, found !== null);
            break;
        }
        case 'getField': {
            const value = fieldFrom(parameter);
            if ( value === undefined ) {
                callSafely(callback, null, false);
                break;
            }
            callSafely(callback, value, true);
            break;
        }
        case 'addEventListener': {
            const listenerId = nextListenerId;
            nextListenerId += 1;
            listeners.set(listenerId, callback);
            gppApi.events.push({ id: listenerId, callback, parameter });
            callSafely(callback, {
                eventName: 'listenerRegistered',
                listenerId,
                data: true,
                pingData: pingData(),
            }, true);
            break;
        }
        case 'removeEventListener': {
            const listenerId = Number(parameter);
            const removed = listeners.delete(listenerId);
            // Off the public list as well, or it only ever grew - and went on
            // naming listeners that were gone. Ids are never reused, so the
            // first match is the only one, and from the end it is near.
            for ( let i = gppApi.events.length - 1; i >= 0; i-- ) {
                const entry = gppApi.events[i];
                if ( entry !== null && typeof entry === 'object' &&
                    entry.id === listenerId ) {
                    gppApi.events.splice(i, 1);
                    break;
                }
            }
            callSafely(callback, {
                eventName: 'listenerRemoved',
                listenerId,
                data: removed,
                pingData: pingData(),
            }, removed);
            break;
        }
        default:
            callSafely(callback, null, false);
            break;
        }
    };

    // A stub parks calls on these two, and whatever is already on the page's
    // stub is answered rather than left unread.
    const previous = w.__gpp;
    // A run of this before - the scriptlet, where the redirect follows - has
    // the frame and the message listener up already, and a second listener
    // would answer every framed call again. So this takes over the first
    // one's: the listener asks whichever API and relay the handoff holds.
    let handoff = null;
    try {
        if ( typeof previous === 'function' &&
            previous.consentRRHandoff !== null &&
            typeof previous.consentRRHandoff === 'object' )
        {
            handoff = previous.consentRRHandoff;
        }
    } catch(ex) {
    }
    const queued = [];
    try {
        if ( typeof previous === 'function' ) {
            const parked = previous('queue');
            if ( Array.isArray(parked) ) {
                for ( const call of parked ) { queued.push(call); }
            } else if ( Array.isArray(previous.queue) ) {
                for ( const call of previous.queue ) { queued.push(call); }
            }
        }
    } catch(ex) {
    }

    gppApi.queue = [];
    gppApi.events = [];

    try {
        w.__gpp = gppApi;
    } catch(ex) {
        return '';
    }
    if ( w.__gpp !== gppApi ) { return ''; }
    const holder = handoff !== null ? handoff : {};
    holder.api = gppApi;
    holder.relay = relay;
    gppApi.consentRRHandoff = holder;

    for ( const call of queued ) {
        if ( Array.isArray(call) === false ) { continue; }
        try {
            gppApi(call[0], call[1], call[2]);
        } catch(ex) {
        }
    }
    if ( handoff !== null ) { return gppString; }

    // The frame a cross-frame caller looks for, which their own CmpApi adds.
    // A resource runs where the CMP's tag is, in <head>, so at document_start
    // there is no body yet: try again every 5ms while the document is still
    // arriving, as the IAB's own stub does - and, unlike theirs, stop once
    // it has arrived without one, rather than poll for the life of the page.
    const addLocatorFrame = ( ) => {
        try {
            if ( w.frames.__gppLocator !== undefined ) { return; }
            if ( doc.body === null ) {
                if ( doc.readyState === 'loading' ) {
                    w.setTimeout(addLocatorFrame, 5);
                }
                return;
            }
            const frame = doc.createElement('iframe');
            frame.style.display = 'none';
            frame.name = '__gppLocator';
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
        const call = payload.__gppCall;
        if ( typeof call !== 'object' || call === null ) { return; }
        if ( call.callId === undefined ) { return; }
        if ( ev.source === null || ev.source === undefined ) { return; }
        // Answered already, by a relay of the page's own that runs first.
        if ( holder.relay.answered(call.command) ) { return; }
        holder.api(call.command, (returnValue, success) => {
            let response = {
                __gppReturn: {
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

    return gppString;
}
