/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    The US layer for Sourcepoint: __uspapi and __gpp, refused, put up where
    their own US chunks would put them up.

    Their wrapper picks one chunk per page from the config (4.42.0):

        usnat set     includeGppApi false    usnat          neither API
                      includeUspApi true     usnat-uspapi   __gpp, __uspapi
                      otherwise              usnat-gpp      __gpp
        ccpa set      includeGppApi truthy   ccpa-gpp       __gpp, __uspapi
        (no usnat)    otherwise              ccpa           __uspapi
        globalcmp                            globalcmp      neither API

    __uspapi. Theirs never puts one up of its own: each chunk hangs a
    hasSeenCCPAMessage hook on the __uspapi the page's stub put up, and once
    the campaign has run, that hook replaces it and replays the stub's
    queue, __uspapi.a. Only where that stub is there, then. Their answer is
    built in the page, not by their service:

        getUspString(1, status, applies, signedLspa)
            -> "1YY" + (signedLspa ? "Y" : "N")    rejected, ccpa
        "1" + (sellStatus ? "YNN" : "YYN")         usnat

    so a refusal is 1YYN either way. Their usnat-gpp chunk carries the same
    code and never calls the hook, so it is not put up for that one.

    __gpp. The IAB's own @iabgpp/cmpapi, which their chunks embed as
    new CmpApi(6, 1): it keeps the listeners the stub registered, under
    their ids - __gpp("events") hands them over - takes the stub's queue -
    __gpp() - and sets window.__gpp whether or not a stub was there. Its own
    listener ids start at 1000. Every listener is told each status as it
    changes: cmpStatus loaded at once, then, for a stored choice, the rest
    in their chunk's order (EVENTS below). The section is
    usnat, 7, in both. ccpa-gpp builds it in the page from a constant -
    BVQVAAAAAgA for a refusal - with the MSPA fields from the page's own
    includeGppApi object and a GPC segment; usnat-gpp takes it from their
    service, which also chooses a state section where one applies. So their
    own refusal is what is carried for both, and the state sections are not
    invented. Their CmpApi answers framed calls only through the page's
    stub, which calls __gpp by name, so nothing here listens for them.

*/


function consentRRSourcepointUs(config, gpc) {
    const w = window;
    const CMP_ID = 6;
    const CMP_VERSION = 1;
    const SECTION_ID = 7;
    const SECTION_NAME = 'usnat';
    const USP_STRING = '1YYN';
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

    const isObject = value => typeof value === 'object' && value !== null;
    // Any truthy value, as their loader tests "_ && ..." - a usnat: true
    // reads its options off a boolean, which has none.
    const usnat = config.usnat ? config.usnat : null;
    const ccpa = usnat === null && config.ccpa ? config.ccpa : null;
    if ( usnat === null && ccpa === null ) { return null; }

    // Their wrapper's choice of chunk, test for test.
    let wantsGpp = false;
    let wantsUsp = false;
    if ( usnat !== null ) {
        wantsGpp = usnat.includeGppApi !== false;
        wantsUsp = wantsGpp && usnat.includeUspApi === true;
    } else {
        wantsGpp = Boolean(ccpa.includeGppApi);
        wantsUsp = true;
    }

    // ccpa-gpp's MSPA fields, normalised as theirs normalises them - on a
    // copy, where theirs writes back into the page's config.
    const VALUES = { na: 0, yes: 1, no: 2 };
    const mspa = { covered: 2, optOutMode: 0, providerMode: 0 };
    if ( ccpa !== null && isObject(ccpa.includeGppApi) ) {
        const a = Object.assign({}, ccpa.includeGppApi);
        if ( a.MspaCoveredTransaction === 'na' ) { a.MspaCoveredTransaction = 'no'; }
        if ( a.MspaCoveredTransaction === 'yes' ) {
            if ( a.MspaOptOutOptionMode === 'yes' ) {
                a.MspaServiceProviderMode = 'no';
            } else if ( a.MspaServiceProviderMode === 'yes' ) {
                a.MspaOptOutOptionMode = 'no';
            } else {
                a.MspaCoveredTransaction = 'no';
            }
        }
        if ( a.MspaCoveredTransaction === 'no' ) {
            a.MspaOptOutOptionMode = 'na';
            a.MspaServiceProviderMode = 'na';
        }
        const read = (name, fallback) => {
            const value = VALUES[String(a[name] || '').toLowerCase()];
            return value === undefined ? fallback : value;
        };
        mspa.covered = read('MspaCoveredTransaction', mspa.covered);
        mspa.optOutMode = read('MspaOptOutOptionMode', mspa.optOutMode);
        mspa.providerMode = read('MspaServiceProviderMode', mspa.providerMode);
    }

    // BVQVAAAAAgA is 60 bits of fields padded out to 66, and the three MSPA
    // fields are its last six: the tenth character, and nothing else.
    const core = 'BVQVAAAAA' +
        B64.charAt((mspa.covered << 4) | (mspa.optOutMode << 2) | mspa.providerMode) +
        'A';
    const gppString = 'DBABLA~' + core + '.' + (gpc ? 'YA' : 'QA');

    // Field for field what @iabgpp/cmpapi decodes that string to.
    const none = count => new Array(count).fill(0);
    const section = {
        Version: 1,
        SharingNotice: 1,
        SaleOptOutNotice: 1,
        SharingOptOutNotice: 1,
        TargetedAdvertisingOptOutNotice: 1,
        SensitiveDataProcessingOptOutNotice: 0,
        SensitiveDataLimitUseNotice: 0,
        SaleOptOut: 1,
        SharingOptOut: 1,
        TargetedAdvertisingOptOut: 1,
        SensitiveDataProcessing: none(12),
        KnownChildSensitiveDataConsents: none(2),
        PersonalDataConsents: 0,
        MspaCoveredTransaction: mspa.covered,
        MspaOptOutOptionMode: mspa.optOutMode,
        MspaServiceProviderMode: mspa.providerMode,
        GpcSegmentType: 1,
        Gpc: gpc,
    };

    const callSafely = (callback, value, success) => {
        if ( typeof callback !== 'function' ) { return; }
        try {
            callback(value, success);
        } catch ( ex ) {
        }
    };

    const later = fn => {
        Promise.resolve().then(fn).catch(( ) => {});
    };

    /**************************************************************************/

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

    // The library's event queue: id to listener, in the order added.
    const listeners = new Map();
    let nextListener = 1000;

    const tell = (eventName, data) => {
        for ( const [ listenerId, entry ] of listeners ) {
            callSafely(entry.callback, {
                eventName,
                listenerId,
                data,
                pingData: pingData(),
            }, true);
        }
    };

    // After cmpStatus, what each chunk's updateCmpPost fires once a choice
    // is stored - the two differ in order.
    const EVENTS = usnat !== null
        ? [ [ 'sectionChange', SECTION_NAME ], [ 'cmpDisplayStatus', 'hidden' ],
            [ 'signalStatus', 'ready' ] ]
        : [ [ 'cmpDisplayStatus', 'hidden' ], [ 'sectionChange', SECTION_NAME ],
            [ 'signalStatus', 'ready' ] ];

    // Their usnat chunks hand their CmpApi custom commands: each function of
    // their usnat API with Usnat on the end, answered as _sp_.usnat answers.
    // viki.com asks getUserConsentsUsnat before it plays anything and reads
    // .applies off the answer, so a (null, false) threw there and the page
    // never loaded. ccpa-gpp registers none of these. Both usnat chunks add
    // GetCustomVendorRejectsUspv1, their __uspapi's getCustomVendorRejects
    // again, and it is answered as that is: empty lists would read as
    // consented to all, which is what theirs hands back for one.
    const custom = usnat === null ? {} : {
        GetCustomVendorRejectsUspv1: callback => {
            uspCommands.getcustomvendorrejects(1, callback);
        },
        getUserConsentsUsnat: callback => {
            callSafely(callback, { categories: [], vendors: [] }, true);
        },
        postRejectAllUsnat: callback => {
            later(( ) => { callSafely(callback, null, true); });
        },
    };

    // Their library's commands, answer for answer: by section name, null
    // where there is nothing, and (null, false) for what it does not know.
    const gpp = function(command, callback, parameter) {
        if ( typeof command !== 'string' ) {
            callSafely(callback, null, false);
            return;
        }
        if ( Object.prototype.hasOwnProperty.call(custom, command) ) {
            custom[command](callback, parameter);
            return;
        }
        switch ( command ) {
        case 'ping':
            callSafely(callback, pingData(), true);
            return;
        case 'addEventListener': {
            const listenerId = nextListener;
            nextListener += 1;
            listeners.set(listenerId, { callback, parameter });
            callSafely(callback, {
                eventName: 'listenerRegistered',
                listenerId,
                data: true,
                pingData: pingData(),
            }, true);
            return;
        }
        case 'removeEventListener': {
            const removed = listeners.delete(parameter);
            callSafely(callback, {
                eventName: 'listenerRemoved',
                listenerId: parameter,
                data: removed,
                pingData: pingData(),
            }, true);
            return;
        }
        case 'hasSection':
            if ( typeof parameter !== 'string' || parameter === '' ) {
                callSafely(callback, null, false);
                return;
            }
            callSafely(callback, parameter === SECTION_NAME, true);
            return;
        case 'getSection': {
            const found = parameter === SECTION_NAME ? section : null;
            callSafely(callback, found, found !== null);
            return;
        }
        case 'getField': {
            const parts = typeof parameter === 'string' ? parameter.split('.') : [];
            const value = parts.length === 2 && parts[0] === SECTION_NAME &&
                Object.prototype.hasOwnProperty.call(section, parts[1])
                ? section[parts[1]]
                : null;
            callSafely(callback, value, value !== null);
            return;
        }
        default:
            callSafely(callback, null, false);
        }
    };
    gpp.consentRR = true;

    // Their chunks' own table, lower-cased as theirs lower-cases it.
    const created = new Date().toISOString();
    const uspCommands = {
        getuspdata: (version, callback) => {
            callSafely(callback, {
                version,
                uspString: USP_STRING,
                newUser: false,
                dateCreated: created,
                gpcEnabled: gpc,
            }, true);
        },
        // Theirs asks their service and answers (null, false) when that fails.
        getcustomvendorrejects: (version, callback) => {
            later(( ) => { callSafely(callback, null, false); });
        },
        // Theirs posts to their service, then answers; stored already here.
        postrejectall: (version, callback) => {
            later(( ) => { callSafely(callback, null, true); });
        },
    };
    const usp = function(command, version, callback) {
        const name = typeof command === 'string' ? command.toLowerCase() : command;
        const handler = Object.prototype.hasOwnProperty.call(uspCommands, name)
            ? uspCommands[name]
            : undefined;
        if ( handler !== undefined ) { handler(version, callback); }
    };
    usp.consentRR = true;

    /**************************************************************************/

    const install = ( ) => {
        const put = [];
        if ( wantsGpp ) {
            let queued = [];
            let registered = [];
            try {
                if ( typeof w.__gpp === 'function' ) {
                    const events = w.__gpp('events');
                    if ( Array.isArray(events) ) { registered = events.slice(); }
                    const value = w.__gpp();
                    if ( Array.isArray(value) ) { queued = value.slice(); }
                }
            } catch ( ex ) {
            }
            for ( const entry of registered ) {
                if ( isObject(entry) && typeof entry.callback === 'function' ) {
                    listeners.set(entry.id, {
                        callback: entry.callback,
                        parameter: entry.parameter,
                    });
                }
            }
            try {
                w.__gpp = gpp;
            } catch ( ex ) {
            }
            if ( w.__gpp === gpp ) {
                put.push('gpp');
                for ( const call of queued ) {
                    if ( Array.isArray(call) ) { gpp(call[0], call[1], call[2]); }
                }
                tell('cmpStatus', 'loaded');
                for ( const [ name, data ] of EVENTS ) { tell(name, data); }
            }
        }
        if ( takeUsp() ) { put.push('usp'); }
        return put;
    };

    // The page's USP stub, its queue and its place. Theirs does this when
    // its campaign has run, so a stub the page puts up after its config is
    // there by then - while a scriptlet installs this the moment the config
    // is, which can be before. So the core asks again at the message pass,
    // the point theirs would have; a stub taken already is left alone.
    const takeUsp = ( ) => {
        if ( wantsUsp === false ) { return false; }
        if ( typeof w.__uspapi !== 'function' || w.__uspapi === usp ) {
            return false;
        }
        // One of ours already - the other half of this file, answering
        // _sp_ccpa where this answers _sp_, or the other way round. Same
        // answers; taking it again would only replace it.
        try {
            if ( w.__uspapi.consentRR === true ) { return false; }
        } catch ( ex ) {
        }
        let queued = [];
        try {
            if ( Array.isArray(w.__uspapi.a) ) { queued = w.__uspapi.a.slice(); }
        } catch ( ex ) {
        }
        try {
            w.__uspapi = usp;
        } catch ( ex ) {
        }
        if ( w.__uspapi !== usp ) { return false; }
        // Theirs replays with __uspapi.apply(null, entry), so an entry is any
        // array-like: a stub that pushes its arguments object is answered
        // too, not only one that pushes [].slice.apply(arguments).
        for ( const call of queued ) {
            if ( call !== null && typeof call === 'object' && typeof call.length === 'number' ) {
                usp(call[0], call[1], call[2]);
            }
        }
        return true;
    };

    return {
        install,
        takeUsp,
        gppString: wantsGpp ? gppString : null,
        uspString: USP_STRING,
    };
}
