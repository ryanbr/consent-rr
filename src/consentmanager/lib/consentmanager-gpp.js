/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The IAB GPP side of the consentmanager.net resource, read off their
    cmp_final.min.js and the inline code fcn.de pastes into its page.

    WHERE IT GOES IN. Their inline code installs a GPP stub as window.__gpp -
    it keeps calls in __gpp.q and listeners in __gpp.e, numbered from
    __gpp.lastId - and their bundle takes it over: takeoverStub("__gpp")
    answers every queued call and re-registers every listener under its own
    id, and only then

        "__gpp" in window && (window.__gpp = ...api.__gpp...)

    So theirs puts __gpp up only where a stub is already there, and so does
    this. Without it, the stub answered ping with cmpStatus "stub" for the
    life of the page, and a listener added to it never heard anything.

    WHAT IT ANSWERS. Their gpp_ping, for a visitor with a stored choice: the
    CMP loaded, the display hidden, the signal ready, section 2 (tcfeuv2) as
    the applicable section where TCF is on, and their own supportedAPIs list.
    The string is the header for section 2 alone, DBABMA, which is what
    @iabgpp/cmpapi encodes, then the TC string the TCF layer wrote; the tests
    decode it with that library. Their commands are ping, addEventListener,
    removeEventListener, hasSection, getSection and getField - the section
    by its apiPrefix, as theirs looks it up - and three setMspa* setters,
    which are answered rather than obeyed.

    Their stub's message handler stays where it is: it calls window.__gpp by
    name, so a framed vendor's __gppCall reaches this through it, once.

*/

function consentRRConsentManagerGpp(tcf) {
    const w = window;
    const HEADER = 'DBABMA';            // section 2 alone
    const SUPPORTED = [
        '2:tcfeuv2', '5:tcfcav1', '7:usnat', '8:usca', '9:usva', '10:usco',
        '11:usut', '12:usct', '13:usfl', '14:usmt', '15:usor', '16:ustx',
        '17:usde', '18:usia', '19:usne', '20:usnh', '21:usnj', '22:ustn',
        '23:usmn', '24:usmd', '25:usin', '26:usky', '27:usri',
    ];
    const gppString = HEADER + '~' + tcf.tcString;

    const pingData = ( ) => ({
        gppVersion: '1.1',
        cmpStatus: 'loaded',
        cmpDisplayStatus: 'hidden',
        signalStatus: 'ready',
        supportedAPIs: SUPPORTED.slice(),
        cmpId: tcf.cmpId,
        sectionList: [ 2 ],
        applicableSections: [ 2 ],
        gppString,
        parsedSections: { tcfeuv2: tcf.section },
    });

    // Ids only: the answer never changes, so no listener is called again.
    const listeners = new Set();
    let nextId = 0;

    const callSafely = (callback, value, success) => {
        if ( typeof callback !== 'function' ) { return; }
        try {
            callback(value, success);
        } catch ( ex ) {
        }
    };

    // Theirs answers through cb(callback, value, true) and returns the value.
    const answer = (callback, value) => {
        callSafely(callback, value, true);
        return value;
    };

    const event = (name, data, id) => ({
        eventName: name, listenerId: id, data: data, pingData: pingData(),
    });

    const api = (command, callback, parameter) => {
        switch ( command ) {
        case 'ping':
            return answer(callback, pingData());
        case 'addEventListener': {
            nextId += 1;
            listeners.add(nextId);
            return answer(callback, event('listenerRegistered', true, nextId));
        }
        case 'removeEventListener':
            return answer(callback, listeners.delete(Number(parameter)));
        case 'hasSection':
            return answer(callback, parameter === 'tcfeuv2');
        case 'getSection':
            return answer(callback, parameter === 'tcfeuv2' ? tcf.section : null);
        case 'getField': {
            const path = String(parameter);
            const pos = path.indexOf('.');
            const value = pos !== -1 && path.slice(0, pos) === 'tcfeuv2'
                ? tcf.section[path.slice(pos + 1)]
                : undefined;
            return answer(callback, value === undefined ? null : value);
        }
        case 'setMspaCoveredTransaction':
        case 'setMspaOptOutOptionMode':
        case 'setMspaServiceProviderMode':
            return answer(callback, false);
        default:
            callSafely(callback, null, false);
            return null;
        }
    };

    // Their stub, where the page has one, taken over as theirs takes it over.
    const install = ( ) => {
        if ( ('__gpp' in w) === false ) { return 'absent'; }
        const stub = w.__gpp;
        let queued = [];
        let registered = [];
        // Theirs keeps q and e; the IAB's own stub, which a page may have
        // pasted instead, keeps queue and events. Either is taken.
        const taken = (a, b) => {
            if ( stub === null || stub === undefined ) { return []; }
            if ( Array.isArray(stub[a]) ) { return stub[a].splice(0); }
            if ( Array.isArray(stub[b]) ) { return stub[b].splice(0); }
            return [];
        };
        try {
            queued = taken('q', 'queue');
            registered = taken('e', 'events');
        } catch ( ex ) {
        }
        const own = (command, callback, parameter) =>
            api(command, callback, parameter);
        own.consentRR = true;
        try {
            w.__gpp = own;
        } catch ( ex ) {
            return 'theirs';
        }
        if ( w.__gpp !== own ) { return 'theirs'; }
        // Their listeners keep the ids their stub handed out, and hear the
        // CMP load and the signal go ready, as theirs fires them.
        for ( const entry of registered ) {
            if ( entry === null || typeof entry !== 'object' ) { continue; }
            const id = Number(entry.id);
            listeners.add(id);
            // New ids start past every one the stub gave: no listener can
            // leave theirs (its remove throws), and the IAB's keeps no lastId.
            if ( id > nextId ) { nextId = id; }
            callSafely(entry.callback, event('cmpStatus', 'loaded', id), true);
            callSafely(entry.callback, event('signalStatus', 'ready', id), true);
        }
        for ( const call of queued ) {
            if ( Array.isArray(call) ) { api(call[0], call[1], call[2]); }
        }
        return 'stub';
    };

    return { api, install, gppString };
}
