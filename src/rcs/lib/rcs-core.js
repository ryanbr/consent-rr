/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    RCS MediaGroup's own CMP, rcs_iabtfc2/<v>/index.min.js on
    components2.corriereobjects.it or components2.gazzettaobjects.it, which
    their tag manager loads on corriere.it, gazzetta.it and the group's other
    Italian titles.

    That file only defines a constructor, window.CmpRcs. The page's own
    <Site>-CMP-feature chunk, loaded after it, is what calls
    new CmpRcs(config), sets window.cmp to the result and fires cmpFileLoaded
    at document - and the same chunk then builds the pay-or-accept wall
    (Accetta e continua, or Rifiuta e abbonati) unless their __ric or cpmt_xa
    cookie says a choice was made. After a refusal it asks
    window.cmp.needToSubscribe(), which is true unless purposes 1 and 3 to 8
    and vendors 755 and 361 all have consent, and puts up the subscription
    offer instead.

    So this defines neither CmpRcs nor window.cmp, and fires neither
    cmpFileLoaded nor purposeReady. With no constructor their chunk's
    new CmpRcs throws, it waits for a purposeReady that never comes, and no
    wall is built: measured in Chrome on corriere.it and gazzetta.it, which
    then show no overlay and the whole home page. Their other readers of
    window.cmp already treat it missing as a refusal: Permutive's chunk calls
    permutive.consent({ opt_in: false }), and the video manager's Comscore
    takes it as opted out.

    What it does stand in for is the TCF API their CMP installs, which the
    page's inline stub ("ASK TO TRC / ADV TEAM") queues for until then. The
    queue is drained the way theirs drains it and everything is answered with
    a refusal, in their shape:
      cmpId 218; ping says cmpVersion "2" and apiVersion "2.3", while the
        string and getTCData carry cmpVersion 0, as their TC model leaves it
      the vendor list they bundle, version 189 at policy 5 - a snapshot, which
        a lag behind their rebuilds leaves valid
      service-specific, publisherCC IT, and the language IT for an Italian
        browser and EN otherwise, as their encoder sets it
      created and lastUpdated at the start of the UTC day, as theirs rounds
      eventStatus tcloaded and cmpStatus loaded, their returning visit
      addtlConsent "2~", and no publisher or outOfBand fields, which theirs
        does not send
    Their own refusal discloses their whole vendor list and adds publisher
    restrictions; this discloses nobody, as a vendor not disclosed has no
    basis at all, and has nothing to restrict.

    The string is also written as euconsent-v2, where theirs writes it: the
    site's two-label domain, a year, SameSite=None and Secure. Their video
    manager builds no player without that cookie on corriere.it and
    gazzetta.it - "Euconsent not available: no player." - and their own
    refusal writes it, so a refusal here plays video as theirs does. Any
    string already there is replaced, an accept from their own CMP
    included. Their pubconsent-v2 and cpmt cookies are not written: what
    reads them is their wall code, which does not run.

*/

// @include ../../shared/lib/relay.js
// @include ../../shared/lib/cookiepath.js

function consentRRRcs() {
    const w = window;
    const doc = w.document;

    const VERSION = '@@VERSION@@';
    const NAME = 'rcs-reject';

    // Once only: a second copy would drain an empty queue and orphan the
    // listeners the first one holds.
    if ( typeof w.__tcfapi === 'function' &&
         w.__tcfapi.consentRR !== undefined ) {
        return;
    }

    const B64 =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const CMP_ID = 218;
    const STRING_CMP_VERSION = 0;   // their TC model's, never set
    const PING_CMP_VERSION = '2';   // what their ping says instead
    // Theirs, not the IAB's: the list bundled in their v6, which is the
    // CMP a page gets without ?tcfVersion=v5. Still 189 on 29 December
    // 2026 (lastUpdated 10 December), where their v5 bundles 191 - so
    // v5 tracks the published list and v6 does not, and a string from
    // the default CMP says 189. gvl-check has it pinned for that reason.
    const VENDOR_LIST_VERSION = 189;
    const POLICY_VERSION = 5;
    const PUBLISHER_CC = 'IT';
    const YEAR = 365 * 864e5;

    const language = String(w.navigator.language || '').slice(0, 2);
    const consentLanguage = language === 'it' ? 'IT' : 'EN';

    const bitWriter = ( ) => {
        const chunks = [];
        const push = (value, width) => {
            chunks.push(Math.floor(value).toString(2).padStart(width, '0'));
        };
        const pushLetters = letters => {
            for ( const letter of letters ) {
                push(letter.charCodeAt(0) - 65, 6);
            }
        };
        const pushNoVendors = ( ) => {
            push(0, 16);            // max vendor id, so nothing follows
            push(0, 1);             // bit field encoding, of width zero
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
        return { push, pushLetters, pushNoVendors, toString };
    };

    // The start of the UTC day, which is where their string's dates fall.
    const now = new Date();
    const deciseconds = Date.UTC(
        now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    ) / 100;

    const encodeCore = ( ) => {
        const { push, pushLetters, pushNoVendors, toString } = bitWriter();
        push(2, 6);                     // version
        push(deciseconds, 36);          // created
        push(deciseconds, 36);          // lastUpdated
        push(CMP_ID, 12);
        push(STRING_CMP_VERSION, 12);
        push(0, 6);                     // consentScreen
        pushLetters(consentLanguage);
        push(VENDOR_LIST_VERSION, 12);
        push(POLICY_VERSION, 6);
        push(1, 1);                     // isServiceSpecific
        push(0, 1);                     // useNonStandardTexts
        push(0, 12);                    // specialFeatureOptins: none
        push(0, 24);                    // purpose consents: none
        push(0, 24);                    // purpose legitimate interests: none
        push(0, 1);                     // purposeOneTreatment
        pushLetters(PUBLISHER_CC);
        pushNoVendors();                // vendor consents
        pushNoVendors();                // vendor legitimate interests
        push(0, 12);                    // numPubRestrictions
        return toString();
    };

    // Segment type 1, the vendors disclosed, which TCF 2.3 requires. Empty.
    const encodeDisclosed = ( ) => {
        const { push, toString } = bitWriter();
        push(1, 3);                     // segment type
        push(0, 16);                    // max vendor id: none disclosed
        push(0, 1);                     // bit field, of width zero
        return toString();
    };

    const tcString = encodeCore() + '.' + encodeDisclosed();

    const readCookie = name => {
        for ( const pair of String(doc.cookie).split(';') ) {
            const at = pair.indexOf('=');
            if ( at === -1 ) { continue; }
            if ( pair.slice(0, at).trim() !== name ) { continue; }
            return pair.slice(at + 1).trim();
        }
        return undefined;
    };

    // Their cookie helper's domain: the last two labels, so style.corriere.it
    // shares corriere.it's.
    const writeCookie = ( ) => {
        const domain = '; domain=.' +
            w.location.hostname.split('.').slice(-2).join('.');
        const secure = w.location.protocol === 'https:'
            ? '; SameSite=None; Secure'
            : '';
        // "Any string already there is replaced" is the promise above, and a
        // write on "/" does not keep it: a browser hands this document every
        // cookie whose path is a prefix directory of its own and orders the
        // DEEPER one first, so a record a previous CMP left on /a/b/ was read
        // by their video manager ahead of this refusal. euconsent-v2 is the
        // IAB's own name, so that previous CMP need not have been theirs.
        // cookiepath.js says the rest. Host-only and their own domain both,
        // because a browser keeps those apart.
        for ( const path of consentRRCookiePaths(w.location.pathname) ) {
            const gone = 'euconsent-v2=; max-age=0; path=' + path;
            doc.cookie = gone;
            doc.cookie = gone + domain;
        }
        doc.cookie = 'euconsent-v2=' + tcString +
            '; expires=' + new Date(Date.now() + YEAR).toUTCString() +
            '; path=/' + domain + secure;
        // Read back rather than assume: their video manager builds no player
        // without this cookie, so whether it is really there is the one thing
        // worth saying on the console.
        return readCookie('euconsent-v2') === tcString;
    };
    const stored = writeCookie();

    // Their getTCData, field for field. Their maps carry only what is set,
    // so a refusal's are empty.
    const tcData = listenerId => ({
        tcString,
        tcfPolicyVersion: POLICY_VERSION,
        cmpId: CMP_ID,
        apiVersion: '2.3',
        cmpVersion: STRING_CMP_VERSION,
        gdprApplies: true,
        eventStatus: 'tcloaded',
        cmpStatus: 'loaded',
        listenerId,
        isServiceSpecific: true,
        useNonStandardStacks: false,
        publisherCC: PUBLISHER_CC,
        purposeOneTreatment: false,
        purpose: { consents: {}, legitimateInterests: {} },
        vendor: { consents: {}, legitimateInterests: {}, disclosedVendors: {} },
        specialFeatureOptins: {},
        addtlConsent: '2~',
    });

    const callSafely = (callback, value, success) => {
        try {
            callback(value, success);
        } catch(ex) {
        }
    };

    // Their listeners get an id when first told, counting from 1.
    let listeners = [];
    let nextListenerId = 1;

    const relay = consentRRRelayWatch(w);
    const tcfApi = function(command, version, callback, parameter) {
        relay.seen(command, version);
        if ( typeof callback !== 'function' &&
             command !== 'removeEventListener' ) {
            return;
        }
        switch ( command ) {
        case 'ping':
            callSafely(callback, {
                gdprApplies: true,
                cmpLoaded: true,
                cmpStatus: 'loaded',
                displayStatus: 'hidden',
                apiVersion: '2.3',
                cmpVersion: PING_CMP_VERSION,
                cmpId: CMP_ID,
                gvlVersion: VENDOR_LIST_VERSION,
                tcfPolicyVersion: POLICY_VERSION,
            }, true);
            break;
        case 'getTCData':
            callSafely(callback, tcData(undefined), true);
            break;
        case 'addEventListener': {
            const listenerId = nextListenerId;
            nextListenerId += 1;
            listeners.push(listenerId);
            callSafely(callback, tcData(listenerId), true);
            break;
        }
        case 'removeEventListener': {
            // Theirs compares loosely, so '1' removes listener 1.
            const before = listeners.length;
            listeners = listeners.filter(id => id != parameter);
            // callSafely swallows a missing callback, as theirs checks.
            callSafely(callback, listeners.length < before);
            break;
        }
        default:
            // Theirs answers nothing else, and says nothing about it.
            break;
        }
    };
    Object.defineProperty(tcfApi, 'consentRR', { value: VERSION });

    // What the page's stub was asked before this ran, replayed as theirs
    // replays it: a removeEventListener is told yes, a call with no callback
    // is dropped.
    let queued = [];
    try {
        if ( typeof w.__tcfapi === 'function' ) {
            const queue = w.__tcfapi();
            if ( Array.isArray(queue) ) { queued = queue.slice(); }
        }
    } catch(ex) {
    }
    w.__tcfapi = tcfApi;
    for ( const args of queued ) {
        if ( args[0] === 'removeEventListener' ) {
            if ( typeof args[2] === 'function' ) { callSafely(args[2], true); }
            continue;
        }
        tcfApi(args[0], args[1], args[2], args[3]);
    }

    // The frame a framed caller looks for. The page's stub adds it too, and
    // theirs checks first, as this does.
    const addLocatorFrame = ( ) => {
        try {
            if ( w.frames.__tcfapiLocator !== undefined ) { return; }
            if ( doc.body === null ) {
                // Only while the document is still arriving: one that has
                // finished without a body never grows one.
                if ( doc.readyState === 'loading' ) {
                    w.setTimeout(addLocatorFrame, 5);
                }
                return;
            }
            const frame = doc.createElement('iframe');
            frame.style.display = 'none';
            frame.name = '__tcfapiLocator';
            frame.setAttribute('aria-hidden', 'true');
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
        const call = payload.__tcfapiCall;
        if ( typeof call !== 'object' || call === null ) { return; }
        // Answered already, by the page's stub's own relay.
        if ( relay.answered(call.command, call.version) ) { return; }
        tcfApi(call.command, call.version, (returnValue, success) => {
            let response = {
                __tcfapiReturn: { returnValue, success, callId: call.callId },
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

    if ( typeof w.console === 'object' && w.console !== null ) {
        w.console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' cmpId=' + CMP_ID +
            ' purposes=0 vendors=0 lang=' + consentLanguage +
            ' replayed=' + queued.length +
            ' stored=' + (stored ? 'euconsent-v2' : 'failed') +
            ' cmp=absent banner=none'
        );
    }
}
