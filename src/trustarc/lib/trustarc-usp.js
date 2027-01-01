/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    The IAB US Privacy side of the TrustArc resource.

    Their notice loads asset/uspapi.js where a tenant has CCPA on (crain-
    adage.com's does), and their opt-out writes a usprivacy cookie that it
    answers from: version 1, notice given, opted out, and the tenant's LSPA
    answer - 1YYN for crain. Behind the redirect neither arrives, and a US ad
    stack that finds no __uspapi reads no opt-out at all.

    Theirs writes the opted-out string only where their server says CCPA
    applies, which comes from the visitor's location; this has none. It says
    1YYN everywhere: opted out, which only ever restricts.

    Their commands, from uspapi.js: getUSPData, registerDeletion,
    performDeletion, and __uspapi, which answers true - the check theirs
    makes before replacing one already on the page. Framed callers post
    { __uspapiCall } objects through the __uspapiLocator frame and are
    answered to '*', as theirs answers.

*/

function consentRRTrustArcUsp(w) {
    'use strict';

    const doc = w.document;
    const USP_STRING = '1YYN';
    // The platforms their performDeletion passes on; any other parameter
    // goes to the registered callbacks as null.
    const PLATFORMS = [ 'google', 'amazon', 'ios', 'samsung', 'huawei', 'sony', 'lg' ];

    // One already there that says it is a real one is kept, as theirs keeps
    // it; anything else - a stub, another vendor's queue - is replaced.
    try {
        if ( typeof w.__uspapi === 'function' && w.__uspapi('__uspapi') === true ) {
            return 'theirs';
        }
    } catch ( ex ) {
    }

    // A relay the page brought with it, so a framed vendor is answered
    // once - see shared/lib/relay.js.
    const relay = consentRRRelayWatch(w);
    const deletions = [];

    const uspApi = function(command, version, callback, parameter) {
        relay.seen(command, version);
        if ( command === '__uspapi' ) { return true; }
        const other = version !== undefined && version !== null && Number(version) !== 1;
        switch ( command ) {
        case 'getUSPData':
            if ( typeof callback !== 'function' ) { return; }
            if ( other ) {
                callback(null, false);
            } else {
                callback({ version: 1, uspString: USP_STRING }, true);
            }
            return;
        case 'registerDeletion':
            if ( typeof callback !== 'function' || other ) { return; }
            deletions.push(callback);
            return;
        case 'performDeletion': {
            if ( other ) { return; }
            const given = parameter && PLATFORMS.indexOf(parameter.platform) !== -1
                ? parameter
                : null;
            for ( const registered of deletions ) {
                try {
                    registered(given);
                } catch ( ex ) {
                }
            }
            return;
        }
        }
    };

    try {
        w.__uspapi = uspApi;
    } catch ( ex ) {
        return 'failed';
    }

    const addLocatorFrame = ( ) => {
        try {
            if ( w.frames.__uspapiLocator ) { return; }
            if ( doc.body === null ) {
                // Only while the document is still arriving: one that has
                // finished without a body never grows one.
                if ( doc.readyState === 'loading' ) {
                    w.setTimeout(addLocatorFrame, 5);
                }
                return;
            }
            const frame = doc.createElement('iframe');
            frame.name = '__uspapiLocator';
            frame.style.cssText = 'display:none';
            doc.body.appendChild(frame);
        } catch ( ex ) {
        }
    };
    addLocatorFrame();

    w.addEventListener('message', event => {
        const call = event && event.data && event.data.__uspapiCall;
        if ( typeof call !== 'object' || call === null ) { return; }
        // Answered already, by a relay of the page's own that runs first.
        if ( relay.answered(call.command, call.version) ) { return; }
        let reply = null;
        if ( call.command === 'getUSPData' ) {
            reply = (returnValue, success) => {
                event.source.postMessage({ __uspapiReturn: {
                    returnValue, success, callId: call.callId,
                } }, '*');
            };
        } else if ( call.command === 'registerDeletion' ) {
            reply = ( ) => {
                event.source.postMessage({ __uspapiReturn: {
                    callId: call.callId,
                } }, '*');
            };
        }
        try {
            uspApi(call.command, call.version, reply, call.parameter);
        } catch ( ex ) {
        }
    });

    return USP_STRING;
}
