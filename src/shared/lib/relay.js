/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Answering a framed vendor once, when the page has its own relay too.

    A vendor in a child frame posts { __tcfapiCall: {...} } up to the frame
    that holds the locator, and expects one reply carrying its callId. A
    publisher who pastes the IAB stub into the page gets the stub's relay with
    it: a message listener that hands the call to window.__tcfapi - which by
    then is the resource's - and posts the answer back. The resource's own
    relay then answered the same message again. Two replies to one callId.

    Not answering wherever a stub was there first would stop that, and is
    what lib/sourcepoint-tcf.js does - but a stub that keeps a queue and no
    relay, which is not rare, would then leave every framed vendor with no
    answer at all, which is the failure that matters. So this asks the
    question that decides it, per message: did a relay ahead of this one
    already hand this call to the API while the message was being delivered?

    It can tell because of how the stub's relay is built. It listens on the
    window, not capturing, and was added before the resource ran; it calls
    the API synchronously. A capturing listener at the target runs before
    every non-capturing one, so one added here marks the start of each
    message; the API notes each call made while that message is current; and
    the resource's own relay, last in line, stays quiet where the same command
    and version were already passed through. A browser that still runs
    target listeners in the order they were added, capturing or not, never
    marks a start, and answers twice, as before - never fewer than once.

    The API calls seen(command, version) as it is entered; the relay asks
    answered(command, version) before it answers. The list is emptied at the
    start of every message, before any relay sees it, so what is in it is
    always this message's.

    And only while that message is being delivered: a call is noted only
    where window.event is still the message marked. Without that, every call
    after the first message went in, so a page polling the API with no
    message arriving grew the list without end. Not a reset after the
    message, because a microtask would run between the listeners of an event
    the browser dispatches and clear the mark before the page's relay ran,
    and a timer per message is a timer for every message ad frames send. A
    browser without window.event notes nothing and answers twice, as before.

*/

function consentRRRelayWatch(w) {
    'use strict';
    let current = null;
    let calls = [];
    try {
        w.addEventListener('message', ev => {
            current = ev;
            calls = [];
        }, true);
    } catch ( ex ) {
    }
    return {
        seen: (command, version) => {
            if ( current === null || w.event !== current ) { return; }
            calls.push([ command, version ]);
        },
        answered: (command, version) => {
            for ( const call of calls ) {
                if ( call[0] === command && call[1] === version ) { return true; }
            }
            return false;
        },
    };
}
