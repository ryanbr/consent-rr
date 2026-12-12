/// liveramp-launchpad.js
// Resource replacement for LiveRamp's LaunchPad, the loader at
// launchpad.privacymanager.io/latest/launchpad.bundle.js (2.0.3, read
// 2026-12-13). Not a consent manager: it reads the page's own CMP through
// __tcfapi, __uspapi and __gpp, and where it decides it may, loads their
// identity product, ATS, from ats-wrapper.privacymanager.io. The three
// tenant wrappers read configure ATS rules only.
// Not a cookie-consent resource: it lives outside src/ and is not built
// into dist/ by tools/build.mjs. Hand-maintained, ship as-is.
// THE NOTES ARE IN extra/liveramp-launchpad.md - their api, member by
// member, the wrappers read, and what a page keeps and loses.
// Only lines starting with // at column zero are dropped by uBO, so an
// indented comment SHIPS.
// --
// WHY IT EXISTS
// Blocked, the bundle leaves their wrapper's stub behind: __launchpad
// answers ping with loaded:false and queues every other call for good, so
// a page waiting on isReady, or on ATS settling, waits forever. This
// answers as theirs does once loaded and ATS has failed to load - which is
// what a list blocking ATS makes of theirs wherever an ATS rule matched -
// and never loads ATS, never writes storage, never makes a request.
// Their bundle, if it loads anyway, finds VERSION set on this and stops:
// that is what keeps ATS out with only the scriptlet in place.
// --
// THE RULES
// The redirect form, uBO on Firefox, and Brave's own blocker:
//   ||launchpad.privacymanager.io/*/launchpad.bundle.js$script,redirect=liveramp-launchpad.js
// Their wrapper still runs and puts up its stub, with the queue, the
// locator frame and the postMessage relay; this takes the queue over, and
// the wrapper's onload calls __launchpad.start(config), which is a no-op.
// On Chromium a redirect naming a USER resource neither injects nor blocks
// - the request is simply allowed - so there keep the block and add the
// scriptlet per site:
//   ||launchpad.privacymanager.io^$script
//   example.com##+js(liveramp-launchpad)
// As a scriptlet it is up before their wrapper, whose stub then stands
// aside, as it does for any __launchpad already there. A frame finds no
// locator in that case; nothing that would ask is loaded.
// ATS itself, ats-wrapper.privacymanager.io, is not replaced: its global,
// window.ats, belongs to a different file.
(function() {
    'use strict';
    const w = window;
    const doc = document;
    const existing = w.__launchpad;
    if ( typeof existing === 'function' ) {
        // Theirs, loaded - their processCommand carries receiveMessage -
        // or this, twice.
        if ( typeof existing.receiveMessage === 'function' ) { return; }
        if ( existing.consentRR === true ) { return; }
    }
    // Their wrapper's stub keeps what it was called with here, as
    // [command, version, callback, parameter].
    const stubQueue = typeof existing === 'function' &&
        Array.isArray(existing.commandQueue) ? existing.commandQueue : [];
    const listeners = new Map();
    let ready = false;
    // Their notify: every callback for the event, with {event, data}.
    const notify = event => {
        const set = listeners.get(event);
        if ( set === undefined ) { return; }
        for ( const callback of Array.from(set) ) {
            try { callback({ event, data: undefined }, true); } catch ( ex ) { }
        }
    };
    const wrongVersion = (version, callback) => {
        if ( version && version !== 1 ) {
            callback(null, false);
            return true;
        }
        return false;
    };
    const commands = {
        ping: (version, callback) => {
            if ( wrongVersion(version, callback) ) { return; }
            callback({
                loaded: true,
                status: 'loaded',
                apiVersion: '1.0',
                libraryVersion: 2,
                atsLoaded: false,
            }, true);
        },
        // Theirs holds it until ATS is up, and ATS never is.
        ecst: ( ) => { },
        addEventListener: (version, callback, event) => {
            if ( wrongVersion(version, callback) ) { return; }
            if ( !event ) {
                callback({ error: 'Event not provided' }, false);
                return;
            }
            let set = listeners.get(event);
            if ( set === undefined ) {
                set = new Set();
                listeners.set(event, set);
            }
            set.add(callback);
            // Theirs answers a late isLoaded at once; nothing else.
            if ( event === 'isLoaded' ) { callback({ event }, true); }
        },
        // Their answer only: it runs once ready, and by then every event
        // this sends has gone out, so there is nothing left to remove.
        removeEventListener: (version, callback, event) => {
            if ( wrongVersion(version, callback) ) { return; }
            callback(event ? isNaN(event) : true);
        },
    };
    // Their processCommand: unknown commands are dropped, and until ready
    // only ping, ecst and addEventListener go through. Theirs queues the
    // rest behind ATS loading, which never comes, so they never run.
    const api = function(command, version, callback, parameter) {
        if ( typeof commands[command] !== 'function' ) { return; }
        const answer = typeof callback === 'function' ? callback : ( ) => { };
        if (
            ready === false && command !== 'ping' && command !== 'ecst' &&
            command !== 'addEventListener'
        ) {
            return;
        }
        try { commands[command](version, answer, parameter); } catch ( ex ) { }
    };
    // Their wrapper's onload calls this with its configuration.
    api.start = ( ) => { };
    // Their init reads this off __launchpad and stops if it is set.
    api.VERSION = 2;
    api.consentRR = true;
    w.__launchpad = api;
    // Their start, in their order: the stub's queue, isReady - then the ATS
    // wrapper, which here does not load. Their isLoaded goes out before the
    // queue, to nobody: a queued listener for it is answered as it is added.
    const begin = ( ) => {
        for ( const entry of stubQueue.splice(0) ) {
            if ( Array.isArray(entry) ) { api(entry[0], entry[1], entry[2], entry[3]); }
        }
        ready = true;
        notify('isReady');
        notify('atsWrapperNotLoaded');
    };
    // Theirs is ready once a geo lookup returns, after the page's own
    // listeners are in; at document_start, the page below has not run.
    const later = ( ) => { w.setTimeout(begin, 0); };
    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', later, { once: true });
    } else {
        later();
    }
})();
