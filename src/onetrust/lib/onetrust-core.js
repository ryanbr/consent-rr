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

    Shared implementation for onetrust-accept.js, onetrust-reject.js and
    onetrust-reject-unblock.js.

    The globals, cookie fields, class names and event names below were read off
    OneTrust's own otSDKStub.js and otBannerSdk.js so that page code cannot
    tell the difference. No OneTrust code is reproduced here.

*/

// For this family's own IAB libs, which answer framed vendors: an include
// is taken once per resource, so it comes in here for all of them.
// @include ../../shared/lib/relay.js
// @include ../../shared/lib/scheme.js

// Served in place of their standalone tcf.stub.js or gpp.stub.js, which a
// site puts above otSDKStub.js, the resource stands in for that stub alone
// and leaves the install to the otSDKStub.js tag: that one's rule may be a
// site's override - accept, reject-unblock - and its tag carries the
// data-dLayer settings. Installing from the earlier tag would take both
// away, as the install there is the one that counts. So, as their stubs
// do: a __tcfapi or __gpp that holds the calls made before the real one is
// in place, where there is none yet. Then, once the page is parsed, the
// install - unless the otSDKStub.js tag made it already, or their real stub
// ran there instead: that keeps the __tcfapi and __gpp it finds, parks on
// them, and their modules take the calls over from them. Where there is no
// otSDKStub.js tag at all - a tag manager uBO's lists stopped was to add it
// - the install is this one's. Returns whether the tag was such a stub's.
function consentRROneTrustStubTag(w, install) {
    const doc = w.document;
    let src = '';
    try {
        src = String(doc.currentScript.getAttribute('src') || '');
    } catch(ex) {
    }
    const which = /\/(tcf|gpp)\.stub\.js(?:[?#]|$)/.exec(src);
    if ( which === null ) { return false; }
    const installed = ( ) => {
        try {
            return w.OneTrust.consentRR !== undefined;
        } catch(ex) {
        }
        return false;
    };
    // Their otSDKStub.js leaves otStubData behind, the gtmUpdated key always
    // in it; an element with that id has no such key.
    const theirsRan = ( ) => {
        try {
            return Object.prototype.hasOwnProperty.call(w.otStubData, 'gtmUpdated');
        } catch(ex) {
        }
        return false;
    };
    if ( installed() ) { return true; }
    let tcfStub = null;
    let gppStub = null;
    if ( which[1] === 'tcf' && typeof w.__tcfapi !== 'function' ) {
        // Parked on .a as OneTrust's own stub parks them, which is where the
        // TCF layer and their otTCF.js both look.
        tcfStub = function(command, version, callback) {
            if ( arguments.length === 0 ) { return tcfStub.a; }
            if ( typeof callback !== 'function' ) { return; }
            if ( command === 'ping' ) {
                callback({
                    gdprApplies: undefined,
                    cmpLoaded: false,
                    cmpStatus: 'stub',
                    apiVersion: '2.0',
                }, true);
                return;
            }
            tcfStub.a.push(Array.prototype.slice.call(arguments, 0, 4));
        };
        tcfStub.a = [];
        w.__tcfapi = tcfStub;
    }
    if ( which[1] === 'gpp' && typeof w.__gpp !== 'function' ) {
        // queue and events, as the GPP stubs keep them.
        let lastId = 0;
        const ping = ( ) => ({
            gppVersion: '1.1',
            cmpStatus: 'stub',
            cmpDisplayStatus: 'hidden',
            signalStatus: 'not ready',
            supportedAPIs: [],
            cmpId: 28,
            sectionList: [],
            applicableSections: [ -1 ],
            gppString: '',
            parsedSections: {},
        });
        gppStub = function(command, callback, parameter) {
            if ( command === undefined || command === 'queue' ) {
                return gppStub.queue;
            }
            if ( command === 'events' ) { return gppStub.events; }
            if ( command === 'ping' ) {
                const data = ping();
                if ( typeof callback === 'function' ) { callback(data, true); }
                return data;
            }
            if ( command === 'addEventListener' ) {
                lastId += 1;
                gppStub.events.push({ id: lastId, callback, parameter });
                return {
                    eventName: 'listenerRegistered',
                    listenerId: lastId,
                    data: true,
                    pingData: ping(),
                };
            }
            if ( command === 'removeEventListener' ) {
                const before = gppStub.events.length;
                gppStub.events = gppStub.events.filter(entry =>
                    String(entry.id) !== String(parameter));
                return {
                    eventName: 'listenerRemoved',
                    listenerId: parameter,
                    data: gppStub.events.length !== before,
                    pingData: ping(),
                };
            }
            gppStub.queue.push([ command, callback, parameter ]);
        };
        gppStub.queue = [];
        gppStub.events = [];
        w.__gpp = gppStub;
        // Their locator frame and relay with it, as gpp.stub.js has them:
        // their otSDKStub.js puts up neither where a __gpp is there already,
        // and the IAB library their GPP module is built on has no relay of
        // its own, so a framed vendor would find nothing. The relay hands
        // each call to whatever __gpp is by then, as theirs does; once the
        // install is in, its own relay knows this one answered.
        const addFrame = ( ) => {
            try {
                if ( doc.querySelector('iframe[name="__gppLocator"]') !== null ) {
                    return;
                }
                const parent = doc.body || doc.documentElement;
                if ( parent === null ) {
                    w.setTimeout(addFrame, 5);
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
        addFrame();
        w.addEventListener('message', ev => {
            let payload = ev.data;
            const wasString = typeof payload === 'string';
            if ( wasString ) {
                try {
                    payload = JSON.parse(payload);
                } catch(ex) {
                    return;
                }
            }
            if ( typeof payload !== 'object' || payload === null ) { return; }
            const call = payload.__gppCall;
            if ( typeof call !== 'object' || call === null ) { return; }
            if ( ev.source === null || ev.source === undefined ) { return; }
            try {
                w.__gpp(call.command, (returnValue, success) => {
                    let response = {
                        __gppReturn: { returnValue, success, callId: call.callId },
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
            } catch(ex) {
            }
        });
    }
    let done = false;
    const finish = ( ) => {
        if ( done ) { return; }
        done = true;
        if ( theirsRan() ) { return; }
        install();
    };
    // An otSDKStub.js tag still to load - async, or added late - is waited
    // for: its own load or error, or the page's, which a script still
    // loading holds back. Once the page has loaded, nothing is left to come.
    const settle = ( ) => {
        let tag = null;
        try {
            tag = doc.querySelector('script[src*="otSDKStub"]');
        } catch(ex) {
        }
        if ( tag === null || installed() || doc.readyState === 'complete' ) {
            finish();
            return;
        }
        tag.addEventListener('load', finish, { once: true });
        tag.addEventListener('error', finish, { once: true });
        w.addEventListener('load', finish, { once: true });
    };
    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', settle, { once: true });
    } else {
        settle();
    }
    return true;
}

function consentRROneTrust(mode, installTcf, installGpp, named, deferred) {
    const w = window;
    const doc = w.document;
    if ( deferred !== true && consentRROneTrustStubTag(w, ( ) => {
        consentRROneTrust(mode, installTcf, installGpp, named, true);
    }) ) {
        return;
    }
    // What the page is told, and whether parked tags are let go, are two
    // separate things. reject-unblock refuses exactly as reject does, and still
    // un-parks everything: un-parking a tag is mechanical, it claims no consent,
    // and uBlock Origin still blocks whatever the tag then asks for.
    const accept = mode === 'accept';
    const reviveAll = accept || mode === 'reject-unblock';
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    // A resource built on top of this one says its own name, so the console
    // line names the file the user installed rather than the layer.
    const NAME = named || ('onetrust-' + (accept ? 'accept' : mode));

    // A site can preset window.OneTrust (geolocationResponse, for one) before
    // the SDK loads, and the SDK assigns over whatever is there rather than
    // replacing it. Bail out when a consent-rr stub is already installed, i.e.
    // when two requests in the same document were both redirected here.
    const preset = typeof w.OneTrust === 'object' && w.OneTrust !== null
        ? w.OneTrust
        : null;
    if ( preset !== null && preset.consentRR !== undefined ) { return; }

    // https://developer.onetrust.com/onetrust/docs/javascript-api
    // Bound, as uBO's own resources do it, so that a stubbed method reports
    // itself as native code.
    const noopfn = function() {
    }.bind();
    const noopstrfn = function() {
        return '';
    }.bind();
    const nooptruefn = function() {
        return true;
    }.bind();

    // C0001 strictly necessary, C0002 performance, C0003 functional,
    // C0004 targeting, C0005 social media. Sites can add their own ids, so
    // the set is extended with whatever the document turns out to reference.
    const alwaysActive = 'C0001';
    // V2STACK42 is the IAB stack group, present in every IAB-enabled tenant
    // sampled, and sites do read it by name.
    const groupIds = new Set([
        'C0001', 'C0002', 'C0003', 'C0004', 'C0005', 'V2STACK42',
    ]);

    // Gated tags are tagged optanon-category-C0002, optanon-category-C0002-C0004
    // or ot-vscat-<id> (vendor service categories). Mirrors the SDK's matcher,
    // which accepts alphanumerics and commas only.
    const reCategoryClass = /(?:optanon-category|ot-vscat)((?:-[a-zA-Z0-9,]+)+)/;
    // Sites also park tags themselves rather than letting OtAutoBlock.js do it,
    // carrying the categories in an attribute and the real source in data-src or
    // base64 in data-obfuscated-src. Their own loader reads the attribute.
    const categorySelector = '[class*="optanon-category"],[class*="ot-vscat"],' +
        '[data-optanon-category]';

    const nodeCategories = node => {
        const attribute = node.getAttribute('data-optanon-category');
        if ( attribute !== null ) {
            return attribute.split(',').map(id => id.trim())
                .filter(id => id !== '');
        }
        const match = reCategoryClass.exec(node.getAttribute('class') || '');
        if ( match === null ) { return []; }
        return match[1].split(/[-,]/).filter(id => id !== '');
    };

    const collectGroupIds = nodes => {
        for ( const node of nodes ) {
            for ( const id of nodeCategories(node) ) { groupIds.add(id); }
        }
    };

    // What the page's own scripts can read, and what is stored in a cookie or
    // sent to a vendor, are separate things. reject-unblock reports every
    // category to the page - a global is a local variable, no more transmitted
    // than un-parking a tag is - while the cookie, TCF and GPP carry the
    // refusal. Sites gate their own players on exactly this read:
    //   window.OptanonActiveGroups.includes('C0004')
    const consentedIds = ( ) => accept
        ? Array.from(groupIds)
        : [ alwaysActive ];

    // Save the groups the page names on OneTrust's own CCPA tag, otCCPAiab.js,
    // as ccpa-opt-out-ids: that script reads OnetrustActiveGroups and writes
    // the usprivacy cookie vendors read - opted out unless every one of them
    // is active. So under reject-unblock those stay out of what the page is
    // told, or the cookie would say 1YNN, not opted out of sale.
    const ccpaIds = new Set();

    const reportedIds = ( ) => {
        if ( reviveAll === false ) { return consentedIds(); }
        const all = Array.from(groupIds);
        if ( accept || ccpaIds.size === 0 ) { return all; }
        return all.filter(id => ccpaIds.has(id) === false);
    };

    /**************************************************************************/

    // otSDKStub.js publishes ",<id>,<id>," under both names.
    const setGlobals = ( ) => {
        const active = ',' + reportedIds().join(',') + ',';
        w.OnetrustActiveGroups = active;
        w.OptanonActiveGroups = active;
        return active;
    };

    // Which data layer, if any, is the site's own setting, carried on the stub
    // tag: data-dLayer-name names it, data-dLayer-ignore (present, and empty
    // or "true") turns the pushes off. The name may also come as a query
    // parameter on the tag's src. Their stub finds its own tag by
    // script[src*='otSDKStub'], and a redirected resource is still that tag.
    const dataLayerSetting = ( ) => {
        const out = { name: 'dataLayer', ignore: false };
        try {
            let tag = doc.currentScript;
            const src = tag && tag.getAttribute('src');
            if ( typeof src !== 'string' || src.indexOf('otSDKStub') === -1 ) {
                tag = doc.querySelector('script[src*="otSDKStub"]');
            }
            if ( tag === null || tag === undefined ) { return out; }
            const ignore = tag.getAttribute('data-dLayer-ignore');
            out.ignore = ignore === '' || ignore === 'true';
            let name = tag.getAttribute('data-dLayer-name');
            if ( name === null || name === '' ) {
                const query = String(tag.getAttribute('src') || '').split('?');
                name = query.length < 2
                    ? null
                    : new URLSearchParams(query[1]).get('data-dLayer-name');
            }
            if ( typeof name === 'string' && name !== '' ) { out.name = name; }
        } catch(ex) {
        }
        return out;
    };
    const dataLayer = dataLayerSetting();

    // ... and seeds the data layer with its own two load events, creating the
    // array when the page has not done so yet.
    const pushDataLayer = active => {
        if ( dataLayer.ignore ) { return; }
        const events = [
            { event: 'OneTrustLoaded', OnetrustActiveGroups: active },
            { event: 'OptanonLoaded', OptanonActiveGroups: active },
        ];
        const dl = w[dataLayer.name];
        if ( dl === undefined ) {
            w[dataLayer.name] = events;
            return;
        }
        if ( Array.isArray(dl) === false ) { return; }
        for ( const event of events ) {
            try {
                dl.push(event);
            } catch(ex) {
            }
        }
    };

    // Google Consent Mode. Where the tenant has it on (GCEnable), their banner
    // SDK's updateGCMTags sends gtag('consent', 'update', ...) on every load
    // with a stored decision - through the page's gtag, or one of its own
    // that pushes onto this same data layer - and never a default: that is
    // the page's, or its GTM template's. Which key follows which group is
    // the tenant's mapping, in the configuration this never reads, so the
    // page having pushed a default is taken as the sign the tenant uses it,
    // and the keys go as the stored decision has them: granted under accept,
    // denied otherwise - reject-unblock tells the page more, but stores and
    // sends a refusal. security_storage is left out: tenants map it to the
    // strictly necessary group, which is never refused, and a guess at it
    // could only be wrong one way or the other.
    const GCM_KEYS = [
        'ad_storage', 'analytics_storage', 'functionality_storage',
        'personalization_storage', 'ad_user_data', 'ad_personalization',
    ];
    const hasConsentDefault = ( ) => {
        try {
            const dl = w[dataLayer.name];
            if ( Array.isArray(dl) === false ) { return false; }
            for ( const entry of dl ) {
                if ( entry === null || typeof entry !== 'object' ) { continue; }
                if ( entry[0] === 'consent' && entry[1] === 'default' ) {
                    return true;
                }
            }
        } catch(ex) {
        }
        return false;
    };
    const updateConsentMode = ( ) => {
        if ( dataLayer.ignore || hasConsentDefault() === false ) { return; }
        const state = {};
        for ( const key of GCM_KEYS ) {
            state[key] = accept ? 'granted' : 'denied';
        }
        try {
            if ( typeof w.gtag === 'function' ) {
                w.gtag('consent', 'update', state);
            } else {
                // As gtag itself pushes: the arguments object, which is what
                // Google's tag reads a consent command from - an array is not.
                const dl = w[dataLayer.name];
                (function() { dl.push(arguments); })('consent', 'update', state);
            }
        } catch(ex) {
        }
    };

    /**************************************************************************/

    const pushGroupsUpdated = active => {
        if ( dataLayer.ignore ) { return; }
        const dl = w[dataLayer.name];
        if ( Array.isArray(dl) === false ) { return; }
        try {
            dl.push({
                event: 'OneTrustGroupsUpdated',
                OnetrustActiveGroups: active,
            });
        } catch(ex) {
        }
    };

    const readCookie = name => {
        for ( const cookie of String(doc.cookie).split(';') ) {
            const pos = cookie.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( cookie.slice(0, pos).trim() !== name ) { continue; }
            return cookie.slice(pos + 1).trim();
        }
        return '';
    };

    // The interaction type stored before this page wrote its own: theirs
    // compares against this, read from the cookie, to decide whether a call
    // changed anything. See answerDecision.
    let storedIntType = null;
    // And whether it named a consented group: their stub announces those -
    // consent.onetrust, OneTrustGroupsUpdated - only where it did.
    let storedConsented = false;
    try {
        const stored = new URLSearchParams(readCookie('OptanonConsent'));
        storedIntType = stored.get('intType');
        storedConsented = /:1(?:,|$)/.test(stored.get('groups') || '');
    } catch(ex) {
    }

    // The SDK scopes its cookies to the registered domain. A host-only copy
    // does not replace one of those, it shadows it - leaving two OptanonConsent
    // cookies, and code that takes the first match reads whichever is older.
    // There is no public suffix list in a page, so find the broadest domain the
    // browser will accept: setting a cookie on a public suffix fails silently.
    let cookieDomain;

    const findCookieDomain = ( ) => {
        const host = String(w.location.hostname);
        // An address has no parent domain to try; a name that merely starts
        // with a digit, 9gag.com, does - and theirs tries it.
        if ( host === '' || host.charAt(0) === '[' ||
             /^[\d.]+$/.test(host) ) { return ''; }
        const labels = host.split('.');
        const probe = 'consentRRProbe';
        for ( let i = labels.length - 2; i >= 0; i-- ) {
            const candidate = labels.slice(i).join('.');
            try {
                doc.cookie = probe + '=1; path=/; domain=' + candidate;
                if ( readCookie(probe) !== '1' ) { continue; }
                doc.cookie = probe + '=; path=/; max-age=0; domain=' + candidate;
                return candidate;
            } catch(ex) {
            }
        }
        return '';
    };

    const writeCookie = (name, value) => {
        if ( cookieDomain === undefined ) {
            try {
                cookieDomain = findCookieDomain();
            } catch(ex) {
                cookieDomain = '';
            }
        }
        const attributes = '; path=/; max-age=31536000; samesite=lax';
        try {
            // Clear a host-only copy first, whoever wrote it, so the one that
            // remains is the one the SDK's own scope would have used.
            if ( cookieDomain !== '' ) {
                doc.cookie = name + '=; path=/; max-age=0';
                doc.cookie =
                    name + '=' + value + attributes + '; domain=' + cookieDomain;
                return;
            }
            doc.cookie = name + '=' + value + attributes;
        } catch(ex) {
        }
    };

    const randomConsentId = ( ) => {
        try {
            if ( typeof crypto.randomUUID === 'function' ) {
                return crypto.randomUUID();
            }
        } catch(ex) {
        }
        let out = '';
        for ( let i = 0; i < 36; i++ ) {
            out += i === 8 || i === 13 || i === 18 || i === 23
                ? '-'
                : Math.floor(Math.random() * 16).toString(16);
        }
        return out;
    };

    // OptanonConsent holds the decision, OptanonAlertBoxClosed suppresses the
    // banner. intType 1 is the SDK's "Banner - Allow All", 2 its
    // "Banner - Reject All". An existing consentId is kept so that a site does
    // not see a new visitor on every page load.
    const writeDecision = ( ) => {
        const previous = new URLSearchParams(readCookie('OptanonConsent'));
        const consented = new Set(consentedIds());
        const groups = [];
        for ( const id of groupIds ) {
            groups.push(id + ':' + (consented.has(id) ? '1' : '0'));
        }
        const now = new Date();
        // Both GPC fields follow the browser in every mode, as their SDK's
        // populateGPCSignal and populateGPCBrowserSignal write them on every
        // load whatever the decision - Allow All never touches them. Theirs
        // has isGpcEnabled also need a group the tenant set to honour GPC, a
        // setting in the configuration this never reads, so the signal is
        // taken as honoured. A 0 under accept would read, to their SDK on a
        // later load, as GPC newly turned on.
        const gpc = w.navigator.globalPrivacyControl === true ? '1' : '0';
        const params = new URLSearchParams();
        params.set('isGpcEnabled', gpc);
        params.set('datestamp', now.toString());
        params.set('version', previous.get('version') || '202612.1.0');
        params.set('browserGpcFlag', gpc);
        params.set('isIABGlobal', 'false');
        params.set('hosts', '');
        params.set('genVendors', '');
        params.set('consentId', previous.get('consentId') || randomConsentId());
        params.set('interactionCount', '1');
        params.set('isAnonUser', '1');
        params.set('prevHadToken', '0');
        params.set('landingPath', 'NotLandingPage');
        params.set('groups', groups.join(','));
        params.set('AwaitingReconsent', 'false');
        params.set('intType', accept ? '1' : '2');
        // crTime is the SDK's LAST_CONSENT_RECEIPT, written where a tenant logs
        // receipts. Nothing was sent anywhere, so this is only the moment the
        // decision was recorded, same as datestamp.
        params.set('crTime', String(now.getTime()));
        // Their SDK keeps the visitor's location here, "CC;ST", and their stub
        // reads it back on the next page rather than look it up again.
        if ( previous.get('geolocation') ) {
            params.set('geolocation', previous.get('geolocation'));
        }
        // URLSearchParams escapes the parentheses in a timezone name and the
        // SDK does not, so put them back.
        writeCookie('OptanonConsent', params.toString()
            .replace(/%28/g, '(').replace(/%29/g, ')'));
        return now;
    };

    // Where the visitor is, in their stub's order, and nothing looked up here:
    // what setGeoLocation was told; else, where their real stub ran first, the
    // location it settled on, which is what their SDK returns; else the
    // site's own window.OneTrust.geolocationResponse; else the geolocation
    // field their SDK kept in OptanonConsent; else theirs before any of it.
    let placed = null;
    const geolocation = ( ) => {
        if ( placed !== null ) { return placed; }
        try {
            const settled = w.otStubData && w.otStubData.userLocation;
            if ( settled && typeof settled === 'object' ) { return settled; }
        } catch(ex) {
        }
        try {
            const given = w.OneTrust && w.OneTrust.geolocationResponse;
            if ( given && typeof given === 'object' ) {
                return {
                    country: given.countryCode,
                    state: given.stateCode === undefined ? '' : given.stateCode,
                    stateName: given.stateName === undefined ? '' : given.stateName,
                };
            }
        } catch(ex) {
        }
        try {
            const stored = new URLSearchParams(readCookie('OptanonConsent'))
                .get('geolocation');
            if ( stored ) {
                const parts = stored.split(';');
                return { country: parts[0], state: parts[1] || '', stateName: '' };
            }
        } catch(ex) {
        }
        return { country: '', state: '', stateName: '' };
    };

    // How many groups the stored decision names. Their SDK writes every group
    // the tenant has; this learns a site's own ids (C0007, SPD_BG...) as the
    // page shows them - and reject-unblock from the tenant's own list, see
    // learnTenantGroups - so the record is written again whenever that list
    // grows - otherwise the globals would carry a group the cookie does not,
    // and a server reading the cookie would answer differently from the page.
    let recordedGroups = 0;

    const writeConsentCookies = ( ) => {
        const now = writeDecision();
        recordedGroups = groupIds.size;
        writeCookie('OptanonAlertBoxClosed', now.toISOString());
        // Google's Additional Consent string: version, the consented ids, then
        // the disclosed ones. Both lists are empty here - a refusal consents to
        // no AC vendor either, and the several hundred ids a real string carries
        // are Google's own global list, not anything derivable from the page.
        writeCookie('OTAdditionalConsentString', '2~~dv');
    };

    // Sites commonly keep their own record of the choice beside OneTrust's and
    // re-prompt until it is set. cookieChoiceMade is the cookiechoices.js
    // convention; OneTrust itself never touches it. The key records that a
    // choice was made, not which way it went, so both resources set it.
    const siteChoiceKeys = [ 'cookieChoiceMade' ];

    // Called more than once on purpose: a page that clears storage while
    // booting, or writes its own value over ours, would otherwise win. Storage
    // throws outright when it is blocked, and a page that re-prompts is a far
    // smaller problem than a stub that died half installed.
    const writeSiteChoice = ( ) => {
        for ( const key of siteChoiceKeys ) {
            try {
                const storage = w.localStorage;
                if ( storage.getItem(key) === 'true' ) { continue; }
                storage.setItem(key, 'true');
            } catch(ex) {
            }
        }
    };

    /**************************************************************************/

    // The banner can be server-rendered, and OtAutoBlock.js can have put the
    // overlay in place before this stub runs.
    const bannerSelector = [
        '#onetrust-consent-sdk',
        '#onetrust-banner-sdk',
        '#onetrust-pc-sdk',
        '.onetrust-pc-dark-filter',
        '#ot-sdk-btn-floating',
    ].join(',');

    // Matched in one pass, and against the root itself as well, since a scan of
    // an added subtree is handed the added node.
    const matching = (root, selector) => {
        const out = [];
        if ( typeof root.matches === 'function' && root.matches(selector) ) {
            out.push(root);
        }
        for ( const node of root.querySelectorAll(selector) ) { out.push(node); }
        return out;
    };

    // One selector for both, because the observer hands a scan one root per
    // added node, and two passes over each subtree was twice the walk for the
    // same answer. A node can belong to both lists - their banner markup
    // carries a category on some tenants - so each is tested on its own
    // rather than as an else, which would collect such a node and then leave
    // it on the page.
    // That CCPA tag's groups are the tenant's, so they are learnt as any
    // other: accept consents to them, the record names them.
    const ccpaSelector = 'script[ccpa-opt-out-ids]';
    const bothSelector = categorySelector + ',' + bannerSelector + ',' +
        ccpaSelector;

    /**************************************************************************/

    // A captcha is revived whatever category holds it, as the Termly,
    // tarteaucitron, TrustArc and Usercentrics resources let one go: a form
    // behind it could never be sent, with no banner here to change that.
    // GE Appliances' tenant files www.google.com/recaptcha/api.js under
    // C0004, so OtAutoBlock.js parks it under reject. By the url's host and
    // path, not its query. The copy carries data-ot-ignore, OtAutoBlock.js's
    // own exemption, which its observer and its src and type setters all
    // honour - without it, the copy would be parked again.
    const CAPTCHA = /captcha|turnstile/i;
    const isCaptcha = node => {
        const raw = node.getAttribute('src') || node.getAttribute('data-src') || '';
        if ( raw === '' ) { return false; }
        try {
            const url = new URL(raw, doc.baseURI);
            // A web address only: javascript:x//captcha names one in
            // its path, and a visitor's post can carry that.
            return /^https?:$/.test(url.protocol) &&
                CAPTCHA.test(url.hostname + url.pathname);
        } catch(ex) {
        }
        return false;
    };

    // Both halves of the SDK's substitutePlainTextScriptTags(): a tag carrying
    // data-src gets its src back, a script parked at type="text/plain" is
    // replaced by a live copy of itself.
    const reactivateSrcTag = node => {
        const src = node.getAttribute('data-src');
        if ( src === null || consentRRFreeable(src, node) === false ) { return; }
        // Before the src, which is what OtAutoBlock.js's observer looks at.
        if ( isCaptcha(node) ) { node.setAttribute('data-ot-ignore', ''); }
        node.setAttribute('src', src);
        node.removeAttribute('data-src');
    };

    const reactivateScriptTag = node => {
        const parent = node.parentNode;
        if ( parent === null ) { return; }
        const clone = doc.createElement(node.tagName);
        clone.textContent = node.textContent;
        // First, so OtAutoBlock.js's setters see it when src goes on.
        if ( isCaptcha(node) ) { clone.setAttribute('data-ot-ignore', ''); }
        for ( const attr of node.attributes ) {
            try {
                clone.setAttribute(
                    attr.name,
                    attr.name === 'type' ? 'text/javascript' : attr.value
                );
            } catch(ex) {
            }
        }
        // A tag parked by the site rather than by OtAutoBlock.js keeps its real
        // source out of src, and its own loader moves it across. OneTrust's own
        // tags keep theirs where they are, so this only applies to the former.
        if ( node.hasAttribute('data-optanon-category') ) {
            if ( clone.hasAttribute('src') === false ) {
                const src = clone.getAttribute('data-src');
                const hidden = clone.getAttribute('data-obfuscated-src');
                if ( src !== null ) {
                    clone.setAttribute('src', src);
                } else if ( hidden !== null ) {
                    try {
                        clone.setAttribute('src', w.atob(hidden));
                    } catch(ex) {
                    }
                }
            }
        }
        // Whichever way the copy got its src - its own, data-src or the
        // obfuscated one - a data: or javascript: url leaves the tag parked:
        // a blocker parks network tags, so neither is ever the real url of
        // one. The shared check the data-src tags above are freed with.
        const src = clone.getAttribute('src');
        if ( src !== null && consentRRFreeable(src, clone) === false ) { return; }
        parent.appendChild(clone);
        parent.removeChild(node);
    };

    // reactivateTag() asks canInsertForGroup() about each tag's own categories,
    // so a tag gated on nothing but C0001 is revived even by a reject-all. Only
    // the categories decide, never the mode.
    // Every category a tag names has to be consented, as canInsertForGroup
    // requires. A site's own loader may be looser - Honda's asks whether any one
    // of them is - but being looser here would load an advertising tag off the
    // back of a consented necessary one.
    const mayRevive = (node, consented) => {
        if ( reviveAll || isCaptcha(node) ) { return true; }
        const ids = nodeCategories(node);
        if ( ids.length === 0 ) { return false; }
        return ids.every(id => consented.has(id));
    };

    // Two passes over one list, keeping the SDK's order - tags carrying data-src
    // first, then scripts parked at text/plain. Each script in its own try:
    // one whose text is refused under Trusted Types stays parked, and does
    // not leave every script after it parked too.
    const activateGatedTags = nodes => {
        const consented = new Set(consentedIds());
        for ( const node of nodes ) {
            if ( node.tagName === 'SCRIPT' ) { continue; }
            if ( node.hasAttribute('data-src') === false ) { continue; }
            if ( mayRevive(node, consented) === false ) { continue; }
            reactivateSrcTag(node);
        }
        for ( const node of nodes ) {
            if ( node.tagName !== 'SCRIPT' ) { continue; }
            if ( node.getAttribute('type') !== 'text/plain' ) { continue; }
            if ( mayRevive(node, consented) === false ) { continue; }
            try {
                reactivateScriptTag(node);
            } catch(ex) {
            }
        }
    };

    /**************************************************************************/

    let scanTimer;

    const learnCcpaIds = node => {
        for ( const id of node.getAttribute('ccpa-opt-out-ids').split(',') ) {
            const trimmed = id.trim();
            if ( trimmed === '' ) { continue; }
            ccpaIds.add(trimmed);
            groupIds.add(trimmed);
        }
    };

    const scan = (root = doc) => {
        const nodes = [];
        const banners = [];
        for ( const node of matching(root, bothSelector) ) {
            if ( node.matches(categorySelector) ) { nodes.push(node); }
            if ( node.matches(bannerSelector) ) { banners.push(node); }
            if ( node.matches(ccpaSelector) ) { learnCcpaIds(node); }
        }
        collectGroupIds(nodes);
        const active = setGlobals();
        for ( const node of banners ) { node.remove(); }
        activateGatedTags(nodes);
        return active;
    };

    // The document can bite: a tag that will not be replaced, a page that has
    // tampered with querySelectorAll. None of that may cost the page its
    // consent state, so every scan is fenced off and whatever this one missed is
    // picked up by the next.
    const safeScan = root => {
        let active;
        try {
            active = scan(root);
        } catch(ex) {
            active = setGlobals();
        }
        recordNewGroups();
        return active;
    };

    // Only once the first record is down, and only OptanonConsent: when the
    // banner was closed does not change because a group turned up.
    const recordNewGroups = ( ) => {
        if ( recordedGroups === 0 || groupIds.size === recordedGroups ) { return; }
        recordedGroups = groupIds.size;
        try {
            writeDecision();
        } catch(ex) {
        }
    };

    // A site's own groups can be gates nothing on the page names until they
    // open: Sony's blogs play a YouTube embed only once OnetrustActiveGroups
    // has SEU21, checked on the click, before any tag carries it. Their
    // banner SDK has the tenant's whole list from consent/<id>/<ruleset>/
    // <lang>.json, the ruleset named in the <id>.json their stub fetched
    // first. reject-unblock reads the same two files; a failure leaves it
    // with what the page shows, as before.
    const learnTenantGroups = ( ) => {
        if ( mode !== 'reject-unblock' ) { return; }
        // Where their stub looks: beside its own scripttemplates/, so on
        // CookiePro's CDN, onetrust.com or a site's own host as well. Run as
        // a scriptlet this is ahead of their tag, so it is looked for again
        // once the document is parsed.
        const tag = doc.querySelector('script[data-domain-script]');
        if ( tag === null ) {
            if ( doc.readyState === 'loading' ) {
                doc.addEventListener('DOMContentLoaded', ( ) => {
                    try {
                        if ( doc.querySelector('script[data-domain-script]') !== null ) {
                            learnTenantGroups();
                        }
                    } catch(ex) {
                    }
                }, { once: true });
            }
            return;
        }
        const id = tag.getAttribute('data-domain-script');
        const base = tag.getAttribute('src').split('/scripttemplates/')[0] +
            '/consent/' + id + '/';
        // No cookies and no referrer: where this stands in for their stub,
        // nothing else on the page asks OneTrust for anything. The site is
        // still known to them - its id is in the url, its origin goes with
        // the fetch - but not the page path, nor anything tying it to a
        // visitor's record.
        const json = url => w.fetch(url, {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
        }).then(response => response.ok ? response.json() : null);
        json(base + id + '.json').then(data => {
            const sets = data.RuleSet;
            const set = sets.find(entry => entry.Default === true) || sets[0];
            const lang = (set.LanguageSwitcherPlaceholder || {}).default || 'en';
            return json(base + set.Id + '/' + lang + '.json');
        }).then(data => {
            for ( const group of data.DomainData.Groups ) {
                const groupId = group.OptanonGroupId;
                if ( typeof groupId === 'string' && groupId !== '' ) {
                    groupIds.add(groupId);
                }
            }
            setGlobals();
            recordNewGroups();
        }).catch(( ) => { });
    };

    // Gated tags and the banner markup arrive as the document is parsed, and
    // single-page apps keep adding them after that, so the observer stays. It
    // looks only at what was added: a document-wide pass costs the same whether
    // one node changed or none did, and on a busy page it would run all day.
    let pendingRoots;

    const flushScan = ( ) => {
        scanTimer = undefined;
        const roots = pendingRoots;
        pendingRoots = undefined;
        if ( roots === undefined ) {
            safeScan();
            return;
        }
        for ( const root of roots ) { safeScan(root); }
    };

    const scanDeferred = records => {
        if ( Array.isArray(records) ) {
            for ( const record of records ) {
                for ( const node of record.addedNodes ) {
                    if ( node.nodeType !== 1 ) { continue; }
                    // Their CCPA tag reads OnetrustActiveGroups as soon as it
                    // runs, and one added after the page is ready - GTM adds
                    // it so - can run inside the batch's 100ms. Observers are
                    // told before an added script can run, so its groups go
                    // in here, at once.
                    if ( node.localName === 'script' && node.hasAttribute('ccpa-opt-out-ids') ) {
                        try {
                            learnCcpaIds(node);
                            setGlobals();
                        } catch(ex) {
                        }
                    }
                    if ( pendingRoots === undefined ) { pendingRoots = new Set(); }
                    pendingRoots.add(node);
                }
            }
            if ( pendingRoots === undefined ) { return; }
        }
        if ( scanTimer !== undefined ) { return; }
        scanTimer = w.setTimeout(flushScan, 100);
    };

    /**************************************************************************/

    const domainData = ( ) => {
        const consented = new Set(reportedIds());
        return {
            ShowAlertNotice: false,
            IsIabEnabled: false,
            // OptanonGroupId as well: their domain data carries both, the
            // same id, and their SDK finds a parent group by it - as does
            // Tealium's OneTrust integration, a consented group by it.
            Groups: Array.from(groupIds).map(id => ({
                CustomGroupId: id,
                OptanonGroupId: id,
                GroupId: id,
                GroupName: id,
                Parent: '',
                Status: id === alwaysActive
                    ? 'always active'
                    : consented.has(id) ? 'active' : 'inactive',
                IsIabPurpose: false,
                Cookies: [],
                FirstPartyCookies: [],
                Hosts: [],
                SubGroups: [],
            })),
        };
    };

    // Mirrors canInsertForGroup(): a tag goes in when every category it names
    // is consented, and options.ignoreGroupCheck skips the check outright. A
    // call naming no category has nothing to check, so it follows the mode.
    // What was actually consented to - the stored decision, whatever the
    // page is told - for every category a call names. Naming none is a no.
    const isConsented = groupId => {
        const requested = Array.isArray(groupId)
            ? groupId.map(String)
            : String(groupId === undefined || groupId === null ? '' : groupId)
                .split(',')
                .map(id => id.trim())
                .filter(id => id !== '');
        if ( requested.length === 0 ) { return false; }
        const consented = new Set(consentedIds());
        return requested.every(id => consented.has(id));
    };

    const mayInsert = (groupId, options) => {
        if ( typeof options === 'object' && options !== null &&
            options.ignoreGroupCheck === true )
        {
            return true;
        }
        if ( reviveAll ) { return true; }
        return isConsented(groupId);
    };

    // Their InsertScript and InsertHtml name the target by element id - it is
    // getElementById in both, with "head" and "body" meaning those elements
    // for a script. A CSS selector such as "#player" is tried after that,
    // because a page written against this stub may already pass one. A bare
    // word is not: theirs reads it as an id that is not there, and taken as a
    // tag name it would find some other element - a <main> to empty, say.
    const byId = id => {
        if ( typeof id !== 'string' || id === '' ) { return null; }
        try {
            return doc.getElementById(id);
        } catch(ex) {
        }
        return null;
    };

    const findTarget = (selector, forScript) => {
        if ( typeof selector !== 'string' || selector === '' ) { return null; }
        if ( forScript && selector === 'head' ) { return doc.head; }
        if ( forScript && selector === 'body' ) { return doc.body; }
        const found = byId(selector);
        if ( found !== null ) { return found; }
        if ( /^[A-Za-z][\w-]*$/.test(selector) ) { return null; }
        try {
            return doc.querySelector(selector);
        } catch(ex) {
        }
        return null;
    };

    const optionSet = options => typeof options === 'object' && options !== null
        ? options
        : {};

    // Their show() sets display:block over whatever style the element has.
    const showElement = node => {
        try {
            node.style.setProperty('display', 'block');
        } catch(ex) {
        }
    };

    // The options both calls share, each naming elements by id and only by
    // id, as theirs do: makeElementsVisible shows some, deleteElements
    // removes some.
    const applyAfterInsert = opts => {
        if ( Array.isArray(opts.makeElementsVisible) ) {
            for ( const id of opts.makeElementsVisible ) {
                const node = byId(id);
                if ( node !== null ) { showElement(node); }
            }
        }
        if ( Array.isArray(opts.deleteElements) ) {
            for ( const id of opts.deleteElements ) {
                const node = byId(id);
                if ( node !== null ) { node.remove(); }
            }
        }
    };

    const insertScript = (url, selector, callback, options, groupId, isAsync) => {
        if ( mayInsert(groupId, options) === false ) { return; }
        if ( typeof url !== 'string' || url === '' ) { return; }
        const opts = optionSet(options);
        const named = findTarget(selector, true);
        const target = named || doc.body || doc.head || doc.documentElement;
        if ( target === null ) { return; }
        // These two go by id alone in theirs, even where the script itself
        // went to "head" or "body": emptying <body> because a call named it
        // is not something theirs can do.
        const own = byId(selector);
        if ( own !== null && opts.deleteSelectorContent === true ) {
            own.textContent = '';
        }
        const script = doc.createElement('script');
        if ( typeof callback === 'function' ) {
            script.addEventListener('load', callback, { once: true });
        }
        script.type = 'text/javascript';
        if ( isAsync === true ) { script.async = true; }
        script.src = url;
        target.appendChild(script);
        if ( own !== null && opts.makeSelectorVisible === true &&
            selector !== 'head' && selector !== 'body' )
        {
            showElement(own);
        }
        applyAfterInsert(opts);
    };

    const insertHtml = (content, selector, callback, options, groupId) => {
        if ( mayInsert(groupId, options) === false ) { return; }
        const target = findTarget(selector, false);
        const opts = optionSet(options);
        // Theirs still shows, removes and calls back with no target found.
        if ( target === null ) {
            applyAfterInsert(opts);
            if ( typeof callback === 'function' ) {
                try {
                    callback();
                } catch(ex) {
                }
            }
            return;
        }
        if ( opts.deleteSelectorContent === true ) {
            target.textContent = '';
        }
        // Theirs puts the markup in a div of its own and appends that.
        if ( content instanceof w.Node ) {
            target.appendChild(content);
        } else if ( typeof content === 'string' && content !== '' ) {
            try {
                const holder = doc.createElement('div');
                holder.innerHTML = content;
                target.appendChild(holder);
            } catch(ex) {
                return;
            }
        }
        if ( opts.makeSelectorVisible === true ) { showElement(target); }
        applyAfterInsert(opts);
        if ( typeof callback === 'function' ) {
            try {
                callback();
            } catch(ex) {
            }
        }
    };

    // Theirs sets ga-disable-<property> to whether the group is refused, which
    // is how analytics.js is told to stay quiet - and a call naming no group
    // is refused there whatever was consented. It answers from the stored
    // decision, not from what reject-unblock tells the page: it decides what
    // analytics.js sends, and what is sent carries the refusal.
    const blockGoogleAnalytics = (propertyId, groupId) => {
        if ( typeof propertyId !== 'string' || propertyId === '' ) { return; }
        try {
            w['ga-disable-' + propertyId] = isConsented(groupId) === false;
        } catch(ex) {
        }
    };

    // The SDK's OnConsentChanged() is a deduplicated window listener for
    // "consent.onetrust". Theirs only exists once the banner SDK has loaded,
    // after the stub's load-time event has gone, so nothing registered here
    // ever hears that one - see onReady. This object exists from the start,
    // so a callback handed over before that event is added once it has gone:
    // the callback itself, so the page can still remove it.
    const consentChangedSeen = new Set();
    let heldListeners = reviveAll === false || accept ? [] : null;
    // reject-unblock's own look-again event, see onReady, is held back from
    // what OptanonWrapper registers while it runs: their documented pattern
    // is OnConsentChanged(function(){ location.reload(); }) from inside the
    // wrapper, and hearing it on every load would reload the page forever.
    let wrapperHeld = reviveAll && accept === false ? [] : null;
    let inWrapper = false;

    const onConsentChanged = callback => {
        if ( typeof callback !== 'function' ) { return; }
        const key = callback.toString();
        if ( consentChangedSeen.has(key) ) { return; }
        consentChangedSeen.add(key);
        if ( heldListeners !== null ) {
            heldListeners.push(callback);
            return;
        }
        if ( inWrapper && wrapperHeld !== null ) {
            wrapperHeld.push(callback);
            return;
        }
        w.addEventListener('consent.onetrust', callback);
    };

    // Their AllowAll and RejectAll fire OTConsentApplied at window once the
    // decision is applied, and only when it changes the stored interaction
    // type - so on the first call in a page, never on a repeat. Here the
    // call that matches the decision this resource recorded is answered the
    // same way; the other is not, since it changes nothing. Volksfreund's
    // consent wall (rp-online.de, ga.de, wz.de, saarbruecker-zeitung.de)
    // calls AllowAll and waits for it before going back to the article,
    // adding its listener only after an await: theirs, logging receipts,
    // fires it when the receipt comes back, so this fires a turn later.
    // A visitor whose stored decision is already this one hears nothing, as
    // with theirs - a page that calls RejectAll on every load and reloads on
    // the event would otherwise never stop.
    let applied = storedIntType === (accept ? '1' : '2');
    // Bound, as noopfn is, so that it too reports itself as native code.
    const answerDecision = matches => function() {
        if ( matches === false || applied ) { return; }
        applied = true;
        w.setTimeout(( ) => {
            let event;
            try {
                event = new CustomEvent('OTConsentApplied');
            } catch(ex) {
                return;
            }
            w.dispatchEvent(event);
        }, 0);
    }.bind();

    const api = {
        consentRR: { mode, version: VERSION },
        // There is no banner and no preference centre to drive.
        Init: noopfn,
        InitializeBanner: noopfn,
        LoadBanner: noopfn,
        Close: noopfn,
        ToggleInfoDisplay: noopfn,
        FetchAndDownloadPC: noopfn,
        initializeCookiePolicyHtml: noopfn,
        getCSS: noopstrfn,
        getHTML: noopstrfn,
        // The decision is fixed by which resource the filter redirected to;
        // these only announce it, see answerDecision.
        AllowAll: answerDecision(accept),
        RejectAll: answerDecision(accept === false),
        UpdateConsent: noopfn,
        ReconsentGroups: noopfn,
        SetAlertBoxClosed: noopfn,
        IsAlertBoxClosed: nooptruefn,
        IsAlertBoxClosedAndValid: nooptruefn,
        IsVendorServiceEnabled: ( ) => false,
        GetDomainData: domainData,
        OnConsentChanged: onConsentChanged,
        InsertScript: insertScript,
        InsertHtml: insertHtml,
        // The SDK ships InsertHtml; the public docs call it InsertHTML.
        InsertHTML: insertHtml,
        // The site's own location where it has one, never one made up.
        getGeolocationData: geolocation,
        // Theirs: country and state as given, stateName always empty.
        setGeoLocation: (country, state) => {
            placed = {
                country,
                state: state === undefined ? '' : state,
                stateName: '',
            };
        },
        // The SDK's own default is true.
        useGeoLocationService: true,
        changeLanguage: noopfn,
        getDataSubjectId: noopstrfn,
        getDSDefaultIdentifier: noopstrfn,
        setDataSubjectId: noopfn,
        syncConsentProfile: noopfn,
        setConsentProfile: noopfn,
        SendReceipt: noopfn,
        BlockGoogleAnalytics: blockGoogleAnalytics,
        TriggerGoogleAnalyticsEvent: noopfn,
        UpdateGCM: noopfn,
        testLog: noopfn,
        Api: { TriggerReceiptAction: noopfn },
    };

    /**************************************************************************/

    let wrapperDone = false;

    // Called as a property of window, exactly as the SDK does, so that a
    // wrapper reading "this" still sees the window.
    const executeOptanonWrapper = ( ) => {
        if ( wrapperDone ) { return; }
        if ( typeof w.OptanonWrapper !== 'function' ) { return; }
        wrapperDone = true;
        inWrapper = true;
        try {
            w.OptanonWrapper();
        } catch(ex) {
        }
        inWrapper = false;
    };

    const dispatchOn = (name, detail) => {
        let event;
        try {
            event = new CustomEvent(name, { detail });
        } catch(ex) {
            return;
        }
        w.dispatchEvent(event);
    };

    const dispatchGroupsUpdated = ( ) => {
        let event;
        try {
            event = new CustomEvent('OneTrustGroupsUpdated', {
                detail: reportedIds(),
            });
        } catch(ex) {
            return;
        }
        w.dispatchEvent(event);
    };

    const onReady = ( ) => {
        writeSiteChoice();
        const active = safeScan();
        // Where their real stub ran first and announced the stored groups
        // itself, their banner SDK does not again (dispatchEvents, under
        // gtmUpdatedinStub), so neither does this: GTM would hear
        // OneTrustGroupsUpdated twice. reject-unblock still does, as it
        // reports every group where the stub reported the refusal.
        const stubAnnounced = stubPushed && storedConsented &&
            (reviveAll === false || accept);
        // A return visit hears consent.onetrust once: their stub fires it as
        // it reads the stored groups, before the banner SDK - and so before
        // OptanonWrapper - has run. A listener the page added itself hears
        // it; one added through OnConsentChanged does not, which is what
        // keeps a wrapper that reloads on a change from reloading here.
        if ( heldListeners !== null ) {
            if ( stubAnnounced === false ) {
                dispatchOn('consent.onetrust', reportedIds());
            }
            const held = heldListeners;
            heldListeners = null;
            for ( const callback of held ) {
                w.addEventListener('consent.onetrust', callback);
            }
        }
        // Their banner SDK sends the consent-mode update as it sets the
        // active groups, ahead of the events that announce them.
        updateConsentMode();
        // Their stub tells the groups updated with consent.onetrust, and the
        // wrapper comes later, with the banner SDK.
        if ( stubAnnounced === false ) { pushGroupsUpdated(active); }
        // Their banner SDK pushes the two load events again from Init, after
        // the stub's: a page that set dataLayer = [...] after the tag still
        // has them for GTM. Not where their stub ran without pushing: then
        // the one pair theirs makes went in at install.
        if ( stubRan === false || stubPushed ) { pushDataLayer(active); }
        if ( stubAnnounced === false ) { dispatchGroupsUpdated(); }
        executeOptanonWrapper();
        // reject-unblock fires it after the wrapper instead, to make the page
        // look again: a site that drew a placeholder before this ran re-checks
        // from OnConsentChanged, which is a listener on this event.
        // What the wrapper registered just now joins after it.
        if ( wrapperHeld !== null ) {
            dispatchOn('consent.onetrust', reportedIds());
            const held = wrapperHeld;
            wrapperHeld = null;
            for ( const callback of held ) {
                w.addEventListener('consent.onetrust', callback);
            }
        }
        if ( wrapperDone ) { return; }
        // OptanonWrapper is often declared later than the SDK tag - a deferred
        // bundle, or an inline script further down the page.
        let tries = 0;
        const timer = w.setInterval(( ) => {
            executeOptanonWrapper();
            tries += 1;
            if ( wrapperDone === false && tries < 20 ) { return; }
            w.clearInterval(timer);
        }, 250);
    };

    /**************************************************************************/

    // Four more where the tenant has the IAB module. Every build here passes
    // a TCF layer and installs it whatever the tenant, so these four are
    // published wherever that layer is.
    //
    // Their two request helpers do not answer anything themselves: each calls
    // the page's own __tcfapi and hands what came back to the caller's
    // callback - ping's first argument only, getInAppTCData's pair - so these
    // do that rather than answering in the layer's place. Measured in
    // otBannerSdk.js 202609.2.0, where they are getPingRequestForTcf and
    // getVendorConsentsRequestV2.
    const tcfRequest = (command, keep, callback) => {
        if ( typeof callback !== 'function' ) { return; }
        let answer = [];
        try {
            w.__tcfapi(command, 2, (...given) => {
                answer = given.slice(0, keep);
            });
        } catch ( ex ) {
        }
        try {
            return callback(...answer);
        } catch ( ex ) {
        }
    };

    if ( typeof installTcf === 'function' ) {
        api.getPingRequest = callback => tcfRequest('ping', 1, callback);
        api.getVendorConsentsRequestV2 = callback =>
            tcfRequest('getInAppTCData', 2, callback);
        // Theirs is async and ends by loading the banner. There is no banner
        // to load and the record is already written, so the work is done - but
        // it still has to be a promise, because a page can wait on it.
        api.updateConsentFromCookies = ( ) => Promise.resolve();
        // Opens the vendor list layer of their preference centre, which is
        // not in the page.
        api.showVendorsList = noopfn;
    }

    w.OneTrust = w.Optanon = Object.assign({}, preset, api);

    // Independent of each other by design: whichever of these a page manages to
    // break, the rest still land. The site's own key goes first, being the
    // cheapest and the one a page is most likely to re-check later.
    writeSiteChoice();
    const active = safeScan();
    try {
        writeConsentCookies();
    } catch(ex) {
    }
    try {
        learnTenantGroups();
    } catch(ex) {
    }

    // The IAB layers, for a resource that carries them. eupubconsent-v2 is the
    // cookie OneTrust keeps the publisher TC string in; the GPP string is not
    // stored in one.
    if ( typeof installTcf === 'function' ) {
        // In its own try: a document whose cookie getter throws still gets the
        // layer, on the fallback list version, rather than losing the install
        // to the read that was only ever an improvement on it.
        let prior = '';
        try {
            prior = readCookie('eupubconsent-v2');
        } catch ( ex ) {
        }
        const tcString = installTcf(accept, prior);
        if ( typeof tcString === 'string' && tcString !== '' ) {
            writeCookie('eupubconsent-v2', tcString);
        }
    }
    if ( typeof installGpp === 'function' ) {
        installGpp(accept);
    }

    // Where their real stub ran first it has pushed the pair already, and
    // says so in otStubData.gtmUpdated; the pair onReady pushes is their
    // banner SDK's. Pushing here too would make three where theirs makes two.
    // Where it ran and did not push - a tenant with Consent Mode, whose stub
    // leaves the data layer alone - their banner SDK pushes the pair once,
    // so this pushes it here and not again from onReady. The stub's object
    // always carries the gtmUpdated key; an element with that id does not.
    let stubPushed = false;
    let stubRan = false;
    try {
        stubRan = Object.prototype.hasOwnProperty.call(w.otStubData, 'gtmUpdated');
        stubPushed = w.otStubData.gtmUpdated === true;
    } catch(ex) {
    }
    if ( stubPushed === false ) { pushDataLayer(active); }

    try {
        new MutationObserver(scanDeferred).observe(doc.documentElement || doc, {
            childList: true,
            subtree: true,
        });
    } catch(ex) {
    }

    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', onReady, { once: true });
    } else {
        w.setTimeout(onReady, 0);
    }

    // Last word, after anything the page does while loading.
    if ( doc.readyState !== 'complete' ) {
        w.addEventListener('load', writeSiteChoice, { once: true });
    }

    // Said once, at the end, so it reports what actually went in. A page is
    // free to have removed the console.
    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' groups=' + active +
            (reviveAll && accept === false
                ? ' stored=,' + consentedIds().join(',') + ','
                : '') +
            (typeof installTcf === 'function'
                ? ' tcf=' + (accept ? 'granted' : 'refused')
                : '') +
            (typeof installGpp === 'function'
                ? ' gpp=' + (accept ? 'granted' : 'refused')
                : '')
        );
    }
}
