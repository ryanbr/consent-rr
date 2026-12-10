/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The IAB GPP layer for Ketch: a refusal, put in only where Ketch's own GPP
    stub is on the page.

    Their GPP is a plugin of their SDK, with US state and national sections,
    and a separate stub a page can load itself,
    cdn.ketchjs.com/plugins/v1/gpp/stub.js. Like their TCF stub, it answers
    ping and addEventListener out of a localStorage key the SDK refreshes on
    every page:

        _ketch_gpp_v1_      base64 of their last ping data, GPP string and
                            parsed sections included

    so with the SDK kept out, a visitor's earlier "did not opt out" would be
    served to every vendor from the cache, forever. This takes the stub's
    place and its queue, tells the listeners it registered the refusal, and
    rewrites the cache with it.

      cmpId 340                 their SDK's own new CmpApi(340, 1), the same
                                id as their TCF
      the section               usnat, section 7, opted out of everything -
                                the constant string the OneTrust layer
                                carries, which its tests regenerate with
                                @iabgpp/cmpapi. Their state sections are not
                                invented; usnat is the national one.

    Their stub keeps its queue and its listeners on the function itself, as
    __gpp.queue and __gpp.events, read through the global at call time - so
    they are taken off it before window.__gpp is replaced. Its message
    handler calls window.__gpp when a framed call arrives, which is this from
    then on, and the relay watch keeps those answered once.

*/


function consentRRKetchGpp() {
    const w = window;
    const doc = w.document;
    const CMP_ID = 340;             // Ketch's own id, as for TCF
    const SECTION_ID = 7;
    const SECTION_NAME = 'usnat';
    const gpc = w.navigator.globalPrivacyControl === true;

    const gppString = 'DBABLA~BVVVVVVVAmA.' + (gpc ? 'YA' : 'QA');

    // 1 is opted out, 2 is did not opt out, 0 is not applicable.
    const optOut = 1;
    const sensitive = [];
    for ( let i = 0; i < 12; i++ ) { sensitive.push(optOut); }

    const section = {
        Version: 1,
        SharingNotice: 1,
        SaleOptOutNotice: 1,
        SharingOptOutNotice: 1,
        TargetedAdvertisingOptOutNotice: 1,
        SensitiveDataProcessingOptOutNotice: 1,
        SensitiveDataLimitUseNotice: 1,
        SaleOptOut: optOut,
        SharingOptOut: optOut,
        TargetedAdvertisingOptOut: optOut,
        SensitiveDataProcessing: sensitive,
        KnownChildSensitiveDataConsents: [ 0, 0 ],
        PersonalDataConsents: 0,
        MspaCoveredTransaction: 2,
        MspaOptOutOptionMode: optOut,
        MspaServiceProviderMode: 2,
        GpcSegmentType: 1,
        GpcSegmentIncluded: true,
        Gpc: gpc,
    };

    // Field for field what the reference implementation answers a ping with.
    const pingData = ( ) => ({
        gppVersion: '1.1',
        cmpStatus: 'loaded',
        cmpDisplayStatus: 'hidden',
        signalStatus: 'ready',
        supportedAPIs: [ SECTION_ID + ':' + SECTION_NAME ],
        cmpId: CMP_ID,
        sectionList: [ SECTION_ID ],
        applicableSections: [ SECTION_ID ],
        gppString,
        parsedSections: { usnat: section },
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
        const value = section[path.slice(pos + 1)];
        return value;
    };

    // A relay the page brought with it, so a framed vendor is answered
    // once - see shared/lib/relay.js. Watched only once this starts.
    let relay = null;
    const gppApi = (command, callback, parameter) => {
        if ( relay !== null ) { relay.seen(command); }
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
            // getGPPData among them: it is not a command in GPP 1.1, and the
            // reference implementation refuses it too.
            callSafely(callback, null, false);
            break;
        }
    };

    gppApi.queue = [];
    gppApi.events = [];

    let started = false;
    const start = ( ) => {
        if ( started ) { return; }
        started = true;
        relay = consentRRRelayWatch(w);
        const addLocatorFrame = ( ) => {
            try {
                if ( doc.querySelector('iframe[name="__gppLocator"]') !== null ) {
                    return;
                }
                const parent = doc.body || doc.documentElement;
                if ( parent === null ) {
                    w.setTimeout(addLocatorFrame, 5);
                    return;
                }
                const frame = doc.createElement('iframe');
                frame.name = '__gppLocator';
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
            const call = payload.__gppCall;
            if ( typeof call !== 'object' || call === null ) { return; }
            if ( call.callId === undefined ) { return; }
            if ( ev.source === null || ev.source === undefined ) { return; }
            // Answered already, by a relay of the page's own that runs first.
            if ( relay.answered(call.command) ) { return; }
            gppApi(call.command, (returnValue, success) => {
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

        // What their stub answers from on the next page, as theirs writes it.
        try {
            w.localStorage.setItem('_ketch_gpp_v1_',
                w.btoa(JSON.stringify(pingData())));
        } catch(ex) {
        }
    };

    // Their stub, once it has run: its queue, its listeners and its place.
    const takeOver = ( ) => {
        const stub = w.__gpp;
        if ( typeof stub !== 'function' || stub === gppApi ) { return false; }
        const queued = Array.isArray(stub.queue) ? stub.queue.slice() : [];
        const registered = Array.isArray(stub.events) ? stub.events.slice() : [];
        start();
        try {
            w.__gpp = gppApi;
        } catch(ex) {
        }
        if ( w.__gpp !== gppApi ) { return false; }
        for ( const call of queued ) {
            if ( Array.isArray(call) ) { gppApi(call[0], call[1], call[2]); }
        }
        // Each was told the cached answer; each is told the refusal.
        for ( const entry of registered ) {
            if ( typeof entry !== 'object' || entry === null ) { continue; }
            if ( typeof entry.callback !== 'function' ) { continue; }
            gppApi('addEventListener', entry.callback, entry.parameter);
        }
        return true;
    };

    return { takeOver };
}
