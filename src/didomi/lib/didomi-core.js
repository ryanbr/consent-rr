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

    Shared implementation for didomi-accept.js / didomi-reject.js.

    Didomi's per-tenant loader is the whole CMP: it sets the IAB vendor list,
    carries the tenant's configuration, and fetches the SDK and the UI bundle.
    Replacing the loader means nothing asks for the other two.

    Everything below was read off their own SDK rather than their docs. The
    record they write, from the function that builds a fresh one:

      { user_id, created, updated,
        vendors:     { enabled: [], disabled: [] },
        purposes:    { enabled: [], disabled: [] },
        vendors_li:  { enabled: [], disabled: [] },
        purposes_li: { enabled: [], disabled: [] },
        version: null }

    base64 in a didomi_token cookie, and in localStorage under the same name -
    their setTokenToStorages writes both, which is why this does too.

    An empty 'enabled' IS the refusal: nothing is consented, and their own
    reject path produces exactly that with the tenant's ids listed under
    'disabled'.

    Their decision path does not end at storage, which is the mistake this
    repo has made before and now checks for. After writing the token their
    code emits, in order:

      internal.consent.updated
      internal.consent.changed
      consent.changed   { consentToken, fromEUConsent, action }

    and then setBrowserCookieState(purposes.enabled). A resource that writes
    the record and stops leaves a page that is still waiting. Those three
    come from sendEvents(), which runs on a decision and on nothing else: a
    page loaded with one already made hears only that the SDK is ready. So
    this emits them where the decision is new to the visitor - no token, or
    one recording the other answer - and not on every load, where a page
    that reloads on consent.changed would reload for ever.

    IAB TCF comes from didomi-tcf.js, wherever the page put up their stub or
    has no __tcfapi at all - a stub is not the only way a tenant loads IAB
    vendors. There the TC string is stored as theirs stores it - under
    euconsent-v2, or the config's cookies.iabCookieName, in the cookie and in
    localStorage - and getUserStatus(), didomiState and getTCFVersion()
    report it. Where another CMP's __tcfapi is up there is none, and
    consent_string stays empty. No addtl_consent either
    way: theirs writes one only for a tenant with Google's list switched on,
    which is in the loader this replaces.

    THEIR PUBLIC SURFACE was measured by booting their SDK (55153825, the
    loader's default, December 2026) with marmiton.org's own configuration
    and driving their own refusal and acceptance. getCurrentUserStatus is
    keyed by id, the documented methods this lacked answer as theirs do,
    and no DOM event is fired, because theirs fires none.

*/

function consentRRDidomi(mode, tcfLayer) {
    const w = window;
    const doc = w.document;

    const accept = mode === 'accept';
    const NAME = 'didomi-' + mode;
    const VERSION = '@@VERSION@@';

    // Their token's name: the config's cookies.didomiTokenCookieName where a
    // tenant set one, didomi_token otherwise. Their didomi_token_<name> form
    // is for a regulation other than GDPR and CCPA, which this does not claim.
    const tokenName = ( ) => {
        try {
            const config = w.didomiConfig;
            const name = config && config.cookies &&
                config.cookies.didomiTokenCookieName;
            if ( typeof name === 'string' && name !== '' ) { return name; }
        } catch(ex) {
        }
        return 'didomi_token';
    };
    const COOKIE = tokenName();

    // Their IAB string's name, by the same rule: cookies.iabCookieName where
    // set, euconsent-v2 otherwise.
    const iabName = ( ) => {
        try {
            const config = w.didomiConfig;
            const name = config && config.cookies &&
                config.cookies.iabCookieName;
            if ( typeof name === 'string' && name !== '' ) { return name; }
        } catch(ex) {
        }
        return 'euconsent-v2';
    };
    const IAB_COOKIE = iabName();
    // The TC string, where the TCF layer answers; empty where it does not.
    let tcString = '';
    // 13 months, which is the retention their own configuration defaults to.
    const DAYS = 396;

    // Their purpose ids are a fixed vocabulary rather than per-tenant strings,
    // which is what makes an accept resource possible here at all: OneTrust's
    // category ids have to be harvested from the page's parked nodes, and
    // these do not. Taken from the tenant configuration their loader carries.
    const PURPOSES = [
        'cookies',
        'select_basic_ads',
        'create_ads_profile',
        'select_personalized_ads',
        'create_content_profile',
        'select_personalized_content',
        'measure_ad_performance',
        'measure_content_performance',
        'market_research',
        'improve_products',
        'geolocation_data',
        'device_characteristics',
        // TCF 2.2's purpose 11, in their own list beside the ten above.
        'use_limited_data_to_select_content',
    ];

    const say = what => {
        try {
            w.console.info('[consent-rr] ' + NAME + ' ' + VERSION + ' ' + what);
        } catch(ex) {
        }
    };

    /**************************************************************************/

    // A page may have set its own configuration before the loader would have
    // run - didomiConfig is theirs and documented - and a tenant can name
    // purposes of its own in it. Those are ids this cannot know otherwise, so
    // they are read rather than guessed.
    const configured = ( ) => {
        const out = [];
        try {
            const config = w.didomiConfig;
            if ( config === null || typeof config !== 'object' ) { return out; }
            const custom = config.app && config.app.customPurposes;
            if ( Array.isArray(custom) === false ) { return out; }
            for ( const purpose of custom ) {
                if ( purpose === null || typeof purpose !== 'object' ) { continue; }
                const id = purpose.id;
                if ( typeof id !== 'string' || id === '' ) { continue; }
                out.push(id);
            }
        } catch(ex) {
        }
        return out;
    };

    const purposeIds = ( ) => {
        const seen = [];
        for ( const id of PURPOSES.concat(configured()) ) {
            if ( seen.includes(id) === false ) { seen.push(id); }
        }
        return seen;
    };

    const enabledIds = ( ) => accept ? purposeIds() : [];
    const disabledIds = ( ) => accept ? [] : purposeIds();

    /**************************************************************************/

    // Their own id is a uuid. One is generated here rather than left out,
    // because their record carries one and code that reads it expects the
    // shape - but it is made fresh per page load and never transmitted, so it
    // identifies nothing across a visit. No part of this resource sends it
    // anywhere.
    const newId = ( ) => {
        try {
            if ( w.crypto && typeof w.crypto.randomUUID === 'function' ) {
                return w.crypto.randomUUID();
            }
        } catch(ex) {
        }
        let out = '';
        const hex = '0123456789abcdef';
        for ( let i = 0; i < 36; i += 1 ) {
            if ( i === 8 || i === 13 || i === 18 || i === 23 ) { out += '-'; continue; }
            if ( i === 14 ) { out += '4'; continue; }
            let n = 0;
            try {
                n = Math.floor(Math.random() * 16);
            } catch(ex) {
            }
            out += hex.charAt(i === 19 ? (n & 0x3) | 0x8 : n);
        }
        return out;
    };

    const token = ( ) => {
        const now = (new Date()).toISOString();
        return {
            user_id: newId(),
            created: now,
            updated: now,
            vendors: { enabled: [], disabled: [] },
            purposes: { enabled: enabledIds(), disabled: disabledIds() },
            vendors_li: { enabled: [], disabled: [] },
            purposes_li: { enabled: enabledIds(), disabled: disabledIds() },
            // Theirs writes its TCF version here, 2; null where no TC string
            // is written beside it, which is set once the layer has answered.
            version: null,
        };
    };

    let record = token();

    const readCookie = name => {
        try {
            for ( const pair of String(doc.cookie).split(';') ) {
                const at = pair.indexOf('=');
                if ( at === -1 ) { continue; }
                if ( pair.slice(0, at).trim() !== name ) { continue; }
                return pair.slice(at + 1).trim();
            }
        } catch(ex) {
        }
        return undefined;
    };

    // Whether the visitor already carries this answer, read before anything
    // is written: their cookie first, then their localStorage copy.
    const hadAnswer = ( ) => {
        const raws = [ readCookie(COOKIE) ];
        try {
            raws.push(w.localStorage.getItem(COOKIE));
        } catch(ex) {
        }
        for ( const raw of raws ) {
            if ( typeof raw !== 'string' || raw === '' ) { continue; }
            try {
                let text = raw;
                try { text = decodeURIComponent(raw); } catch(ex) {}
                const old = JSON.parse(w.atob(text));
                const enabled = old && old.purposes && old.purposes.enabled;
                if ( Array.isArray(enabled) === false ) { continue; }
                return accept ? enabled.length !== 0 : enabled.length === 0;
            } catch(ex) {
            }
        }
        return false;
    };

    const encoded = ( ) => {
        try {
            return w.btoa(JSON.stringify(record));
        } catch(ex) {
        }
        return '';
    };

    /**************************************************************************/

    // Their storage service writes the token to both, so both are written
    // here. A cookie on a public suffix is refused by the browser without a
    // word, so the shortest registrable name that the browser accepts is the
    // one to use - the same walk the other resources here make.
    const writeRecord = ( ) => store(COOKIE, encoded());

    const store = (name, value) => {
        if ( value === '' ) { return false; }
        try {
            w.localStorage.setItem(name, value);
        } catch(ex) {
        }
        const when = new Date();
        when.setTime(when.getTime() + DAYS * 86400000);
        const tail = '; expires=' + when.toUTCString() +
            '; path=/; samesite=lax';
        let host = '';
        try {
            host = String(w.location.hostname || '');
        } catch(ex) {
        }
        // Landed only where what reads back is this value: a token the
        // visitor already had answers the name either way, and on a
        // two-part suffix the first domain tried is one the browser refuses.
        const parts = host.split('.');
        for ( let i = parts.length - 2; i >= 0; i -= 1 ) {
            const domain = parts.slice(i).join('.');
            try {
                doc.cookie = name + '=' + value + tail + '; domain=.' + domain;
                if ( readCookie(name) === value ) { return true; }
            } catch(ex) {
            }
        }
        try {
            doc.cookie = name + '=' + value + tail;
        } catch(ex) {
        }
        return readCookie(name) === value;
    };

    /**************************************************************************/

    // What their SDK publishes for a page and for a tag manager to read. The
    // field names and the comma-joined shape are theirs; sites gate their own
    // players on these exactly as they do on OptanonActiveGroups.
    const joined = list => list.join(',');

    const stateFor = ( ) => {
        const on = enabledIds();
        const off = disabledIds();
        return {
            didomiRegulationName: 'gdpr',
            didomiGDPRApplies: 1,
            // Empty until didomi-tcf.js: there is no TC string here, and
            // inventing one would tell every vendor on the page it may
            // proceed.
            didomiIABConsent: tcString,
            didomiVendorsConsent: '',
            didomiVendorsConsentUnknown: '',
            didomiVendorsConsentDenied: '',
            didomiPurposesConsent: joined(on),
            didomiPurposesConsentUnknown: '',
            didomiPurposesConsentDenied: joined(off),
            didomiVendorsRawConsent: '',
            didomiVendorsRawConsentUnknown: '',
            didomiVendorsRawConsentDenied: '',
            didomiExperimentId: '',
            didomiExperimentUserGroup: '',
            didomiVendorsEnabled: '',
            didomiVendorsDisabled: '',
            didomiVendorsUnknown: '',
            didomiPurposesEnabled: joined(on),
            didomiPurposesDisabled: joined(off),
            didomiPurposesUnknown: '',
        };
    };

    // Their GTM integration's update(): the state goes in under the event
    // didomi-consent, then again under the type - didomi-ready as the SDK
    // comes up, didomi-consent-changed after a decision. A container's
    // triggers wait on those names; the state alone fires none of them.
    // Theirs pushes only into a data layer already there, where this makes
    // one, so a container that comes up later still finds these.
    const publishState = type => {
        const state = stateFor();
        try {
            w.didomiState = state;
        } catch(ex) {
        }
        try {
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
            w.dataLayer.push(Object.assign({ event: 'didomi-consent' }, state));
            w.dataLayer.push(Object.assign({ event: type }, state));
        } catch(ex) {
        }
        return state;
    };

    /**************************************************************************/

    // Under accept any purpose is given, a tenant's own among them, as in
    // getCurrentUserStatus() below and as their accept-all does.
    const consented = id => {
        if ( accept || typeof id !== 'string' || id === '' ) { return accept; }
        return enabledIds().includes(id);
    };

    const userStatus = ( ) => {
        const on = enabledIds();
        const off = disabledIds();
        const both = { enabled: on, disabled: off };
        return {
            purposes: {
                consent: { enabled: on, disabled: off },
                legitimate_interest: { enabled: on, disabled: off },
                global: both,
                essential: [],
            },
            vendors: {
                consent: { enabled: [], disabled: [] },
                legitimate_interest: { enabled: [], disabled: [] },
                global: { enabled: [], disabled: [] },
                global_consent: [],
                global_li: [],
            },
            user_id: record.user_id,
            created: record.created,
            updated: record.updated,
            consent_string: tcString,
            addtl_consent: '',
        };
    };

    // Their getCurrentUserStatus is not getUserStatus under another name:
    // purposes and vendors keyed by id, each {id, enabled}, and the
    // regulation beside them - measured on their SDK with a tenant's own
    // configuration, after their own refusal and acceptance:
    //
    //   {user_id, created, updated, vendors: {<id>: {id, enabled}},
    //    purposes: {cookies: {id: "cookies", enabled: false}, ...},
    //    regulation: "gdpr", consent_string, addtl_consent}
    //
    // A page reading .purposes.cookies.enabled - their documented way - got
    // undefined.cookies and a TypeError when this returned the other shape.
    const currentStatus = ( ) => {
        const purposes = {};
        for ( const id of purposeIds() ) {
            purposes[id] = { id, enabled: accept };
        }
        // Under accept, a purpose asked for by id is given even where it is
        // the tenant's own and was named only in the loader this replaces:
        // Atresmedia's sites (lasexta.com among them) fetch the purposes they
        // require - two of them their own, compartir-9cQLGLrC and
        // usarfuent-NFVWb27r - and read each off this; one missing keeps
        // their wall's backdrop up and the page unscrollable. Their own
        // accept-all gives every purpose the tenant has. Listing them is
        // still only what is known; a refusal answers nothing it was not told.
        const granting = known => new Proxy(known, {
            get: (target, key, receiver) => {
                if ( typeof key !== 'string' || key in target || key === 'then' || key === 'toJSON' ) {
                    return Reflect.get(target, key, receiver);
                }
                return { id: key, enabled: true };
            },
        });
        return {
            user_id: record.user_id,
            created: record.created,
            updated: record.updated,
            vendors: {},
            purposes: accept ? granting(purposes) : purposes,
            regulation: 'gdpr',
            consent_string: tcString,
            addtl_consent: '',
        };
    };

    /**************************************************************************/

    // Their listener registry: an array of { event, listener } the page fills
    // before the SDK arrives, and a didomiOnReady array of plain functions.
    // Both are drained, and both keep working afterwards - a page that pushes
    // later is a page still waiting.
    const listeners = [];

    const callListener = (entry, payload) => {
        if ( entry === null || typeof entry !== 'object' ) { return; }
        const fn = entry.listener;
        if ( typeof fn !== 'function' ) { return; }
        try {
            fn(payload);
        } catch(ex) {
        }
    };

    const emit = (name, payload) => {
        for ( const entry of listeners.slice() ) {
            if ( entry.event !== name ) { continue; }
            callListener(entry, payload);
        }
    };

    const api = { };

    const consentPayload = ( ) => ({
        consentToken: record,
        fromEUConsent: false,
        action: accept ? 'agreeToAll' : 'disagreeToAll',
    });

    // Whether this page load is where the decision was made, and whether it
    // has been announced yet. Only a listener that arrives after that hears
    // it again: one that arrived before heard the announcement itself, and on
    // a later load theirs has nothing to tell it.
    let decidedHere = false;
    let announced = false;

    // The three their sendEvents() emits on a decision, and the only ones
    // a late listener is answered for, however it was added. Their other
    // consent.* names carry other payloads and come from their UI or their
    // signature feature, neither of which is here: consent.pendingchanged
    // is {pendingConsents} while switches are toggled.
    const DECISION_EVENTS = [
        'internal.consent.updated',
        'internal.consent.changed',
        'consent.changed',
    ];
    const lateDecision = (name, listener) => {
        if ( decidedHere === false || announced === false ) { return; }
        if ( DECISION_EVENTS.includes(name) === false ) { return; }
        callListener({ event: name, listener }, consentPayload());
    };

    // Their order, from sendEvents(): the two internal names first, then the
    // public one. Their GTM integration listens for internal.consent.changed,
    // so its push lands between that and the public event.
    const announce = ( ) => {
        emit('internal.consent.updated', consentPayload());
        emit('internal.consent.changed', consentPayload());
        publishState('didomi-consent-changed');
        emit('consent.changed', consentPayload());
        announced = true;
    };

    /**************************************************************************/

    const noop = ( ) => undefined;
    const noopTrue = ( ) => true;
    const noopFalse = ( ) => false;
    const noopList = ( ) => [];

    api.on = (name, listener) => {
        listeners.push({ event: name, listener });
        // Already settled by the time a page asks, so a late listener for the
        // ready or consent events is answered rather than parked for ever.
        if ( name === 'ready' ) {
            callListener({ event: name, listener }, api);
        } else {
            lateDecision(name, listener);
        }
        return api;
    };
    api.addEventListener = api.on;
    api.once = api.on;
    api.off = (name, listener) => {
        for ( let i = listeners.length - 1; i >= 0; i -= 1 ) {
            if ( listeners[i].event !== name ) { continue; }
            if ( listener !== undefined && listeners[i].listener !== listener ) {
                continue;
            }
            listeners.splice(i, 1);
        }
        return api;
    };
    api.removeEventListener = api.off;

    api.getUserStatus = userStatus;
    api.getCurrentUserStatus = currentStatus;
    // Their older status call, which pages still make: redaccionmedica.com's
    // bundle reads .purposes.enabled and .vendors.enabled from it in the
    // didomiOnReady callbacks that set up its paywall, and without it each
    // threw there.
    api.getUserConsentStatusForAll = ( ) => ({
        purposes: { enabled: enabledIds(), disabled: disabledIds() },
        vendors: { enabled: [], disabled: [] },
    });
    api.getUserConsentToken = ( ) => record;
    api.getUserConsentStatus = consented;
    api.getUserConsentStatusForPurpose = consented;
    api.getUserConsentStatusForVendor = ( ) => accept;
    api.getUserStatusForVendor = ( ) => accept;
    api.getUserLegitimateInterestStatusForPurpose = consented;
    api.getLegitimateInterestStatusForPurpose = consented;
    api.getLegitimateInterestStatusForVendor = ( ) => accept;
    api.getRequiredPurposes = ( ) => purposeIds().map(id => ({ id }));
    // The rest of their documented API - developers.didomi.io's reference,
    // December 2026 - each answered as their SDK answers it for this
    // decision. A missing one is a TypeError in the page's own code.
    api.getExperiment = ( ) => null;
    // Theirs answers -1 for a vendor it does not know, which is every vendor
    // here: the tenant's list was in the loader this replaces.
    api.addVendorStatusListener = ( ) => -1;
    api.setUser = noop;
    api.clearUser = ( ) => Promise.resolve();
    api.getRequiredPurposeIds = purposeIds;
    api.getRequiredVendors = noopList;
    api.getRequiredVendorIds = noopList;
    // Theirs answers the tenant's whole configuration, preferences.categories
    // among it - the purpose tree their panel draws - and that tree was in
    // the loader this replaces. sudouest.fr's consent-or-pay wall reads
    // advertising consent off it and counts a missing tree as no consent, so
    // the wall stayed up under an accept. An empty tree is what their SDK's
    // own accept-all amounts to, every purpose in it on - including a
    // tenant's own, which this cannot name when the page does not declare
    // them; under a refusal it would say yes, so there none is given.
    // A copy, so the page's own didomiConfig is not changed.
    api.getConfig = ( ) => {
        try {
            const config = w.didomiConfig || {};
            if ( accept === false ) { return config; }
            const preferences = Object.assign({}, config.preferences);
            if ( Array.isArray(preferences.categories) === false ) { preferences.categories = []; }
            return Object.assign({}, config, { preferences });
        } catch(ex) {
        }
        return {};
    };
    api.getTranslatedText = text => text;
    // Theirs answers 2.2, the version their encoder writes; null where no
    // string was written, so a page does not go looking for one.
    api.getTCFVersion = ( ) => tcString !== '' ? 2.2 : null;
    // Theirs calls the subscriber on the page with the status, then on each
    // change: kleber.pl's video waits for that first call. This answer never
    // changes, so once is all. Their docs name three operators, which chain;
    // a filter that rejects the answer leaves nothing to call.
    const observable = emits => {
        const self = {
            subscribe: fn => {
                if ( emits ) { fn(accept); }
            },
            unsubscribe: noop,
            filter: fn => observable(emits && fn(accept) ? true : false),
            first: ( ) => self,
            distinctUntilChanged: ( ) => self,
        };
        return self;
    };
    api.getObservableOnUserConsentStatusForVendor = ( ) => observable(true);

    // The questions a page asks before deciding to show anything of its own.
    // A visitor who has already answered is the whole point of this resource,
    // so nothing is to be collected - but consent is still required, which is
    // theirs wherever a regulation applies: a page reading false here loads
    // every vendor it has.
    api.isConsentRequired = noopTrue;
    api.shouldConsentBeCollected = noopFalse;
    api.isUserConsentStatusPartial = noopFalse;
    api.isUserLegitimateInterestStatusPartial = noopFalse;
    api.isUserStatusPartial = noopFalse;
    api.shouldUserStatusBeCollected = noopFalse;
    api.willNoticeBeShown = noopFalse;
    api.willAutoShowNotice = noopFalse;
    api.isNoticeVisible = noopFalse;
    api.isPreferencesVisible = noopFalse;
    // Theirs compares the name it is given with the regulation in force.
    api.isRegulationApplied = name => name === 'gdpr';
    api.isPurposeRestrictedForVendor = noopFalse;

    // Their UI, which is not here. hide() answering is what matters: a page
    // that closes the banner itself must not throw.
    api.notice = {
        configure: noop,
        show: noop,
        hide: noop,
        isVisible: noopFalse,
        willNoticeBeShown: noopFalse,
    };
    api.preferences = {
        show: noop,
        hide: noop,
        isVisible: noopFalse,
    };
    api.openCurrentIABVendor = noopFalse;
    // netzwelt.de, through contentpass, calls configure() from didomiOnReady
    // to bring the notice back when contentpass fails. Theirs takes the new
    // config and redraws; there is no notice here to bring back, and a
    // TypeError stopped the rest of the page's callback.
    api.configure = noop;

    // A page may drive the decision itself. The call that matches this
    // resource's answer is the status the visitor already has, and theirs
    // records and announces only a status that changed - if(y || Y.value ||
    // !equal(old, new)), y and Y being a caller's own timestamps and a
    // visitor with no decision yet - so it changes nothing here and tells no
    // one; the token is only put back, in case the page cleared it. A page
    // that calls it on every load and reloads on consent.changed would loop
    // otherwise. The other call is refused: a reject resource does not record
    // an agreement, nor an accept resource a refusal.
    const setAll = agreed => {
        if ( agreed === accept ) {
            writeRecord();
            return true;
        }
        return false;
    };
    // Their transaction, which a page opens to change single purposes and
    // vendors and then commits: redaccionmedica.com's Utiq integration does,
    // where Utiq's answer and this one differ. Nothing is changed - like a
    // setUserDisagreeToAll under accept, each call is taken and commit()
    // says no update was made.
    api.openCurrentUserStatusTransaction = ( ) => {
        const transaction = { commit: noopFalse };
        for ( const name of [
            'enablePurpose', 'enablePurposes', 'disablePurpose', 'disablePurposes',
            'enableVendor', 'enableVendors', 'disableVendor', 'disableVendors',
        ] ) {
            transaction[name] = ( ) => transaction;
        }
        return transaction;
    };
    api.setUserAgreeToAll = ( ) => setAll(true);
    api.setUserDisagreeToAll = ( ) => setAll(false);
    api.setUserStatus = noopTrue;
    api.setCurrentUserStatus = noopTrue;
    api.setUserStatusGlobally = noopTrue;
    api.reset = noop;
    api.updateSelectedUIVendor = noop;
    api.setUserAuthToken = noop;
    api.getUserAuthToken = ( ) => null;
    api.setStorageItem = noop;
    api.getStorageItem = ( ) => null;
    api.initWidgets = noop;
    api.sendPageview = noop;
    api.loadExternalConsent = noopTrue;
    api.getVersion = ( ) => '';
    api.consentRRDidomi = VERSION;

    /**************************************************************************/

    const drainReady = ( ) => {
        let queued = [];
        try {
            if ( Array.isArray(w.didomiOnReady) ) { queued = w.didomiOnReady; }
        } catch(ex) {
        }
        const ready = [];
        // Installed rather than assigned, so this behaves like the array it
        // replaces: a page writes didomiOnReady = didomiOnReady || [], whose
        // own push is not enumerable, and an assignment here would make a
        // for..in over it report "push" where it reported indices alone.
        Object.defineProperty(ready, 'push', {
            configurable: true, enumerable: false, writable: true,
            // Every argument, not just the first: push takes as many as a
            // caller cares to hand it, and their own SDK does pass several.
            value: function() {
                for ( const fn of arguments ) {
                    if ( typeof fn !== 'function' ) { continue; }
                    try {
                        fn(api);
                    } catch(ex) {
                    }
                }
                // What an array's own push returns: the length it would
                // have, every argument appended.
                return ready.length + arguments.length;
            },
        });
        try {
            w.didomiOnReady = ready;
        } catch(ex) {
        }
        for ( const fn of queued.slice() ) {
            if ( typeof fn !== 'function' ) { continue; }
            try {
                fn(api);
            } catch(ex) {
            }
        }
        return queued.length;
    };

    const drainListeners = ( ) => {
        let queued = [];
        try {
            if ( Array.isArray(w.didomiEventListeners) ) {
                queued = w.didomiEventListeners;
            }
        } catch(ex) {
        }
        for ( const entry of queued.slice() ) {
            if ( entry === null || typeof entry !== 'object' ) { continue; }
            listeners.push(entry);
        }
        const kept = listeners;
        const live = [];
        // Same reasoning as didomiOnReady above.
        Object.defineProperty(live, 'push', {
            configurable: true, enumerable: false, writable: true,
            // Every argument again, and here it is not hypothetical: their
            // own SDK registers two listeners in one call -
            //   window.didomiEventListeners.push(
            //       { event: "preferences.shownpurposes", listener: ... },
            //       { event: "preferences.shownvendors",  listener: ... })
            // - so taking only the first silently drops the rest.
            value: function() {
                for ( const entry of arguments ) {
                    if ( entry === null || typeof entry !== 'object' ) { continue; }
                    kept.push(entry);
                    if ( entry.event === 'ready' ) { callListener(entry, api); }
                    else { lateDecision(entry.event, entry.listener); }
                }
                return live.length + arguments.length;
            },
        });
        try {
            w.didomiEventListeners = live;
        } catch(ex) {
        }
        return queued.length;
    };

    /**************************************************************************/

    let there = null;
    try {
        there = w.Didomi;
        // A page element with id="Didomi" is a named property of the
        // window, not their SDK.
        if ( typeof w.Node === 'function' && there instanceof w.Node ) { there = null; }
    } catch(ex) {
    }
    if ( there !== null && there !== undefined ) {
        // Their SDK arrived first, or this did already: the first one keeps
        // the page either way, and the line says which it was.
        say('kept=' + (there.consentRRDidomi !== undefined
            ? 'consent-rr'
            : 'theirs'));
        return;
    }

    try {
        w.Didomi = api;
    } catch(ex) {
        say('refused=window');
        return;
    }

    // Up before anything is published, so didomiState carries the string
    // and a didomiOnReady callback that calls __tcfapi is answered.
    let tcf = 'off';
    if ( typeof tcfLayer === 'function' ) {
        try {
            let prior = readCookie(IAB_COOKIE);
            if ( prior === undefined ) {
                prior = w.localStorage.getItem(IAB_COOKIE);
            }
            const layer = tcfLayer(accept, prior);
            tcf = layer.install();
            if ( tcf === 'on' ) {
                tcString = layer.tcString;
                record.version = 2;
                store(IAB_COOKIE, tcString);
            }
        } catch(ex) {
        }
    }

    decidedHere = hadAnswer() === false;
    const wrote = writeRecord();
    publishState('didomi-ready');
    const listenerCount = drainListeners();
    const readyCount = drainReady();
    if ( decidedHere ) { announce(); }

    // No DOM event. Earlier versions dispatched didomi-ready at the window
    // as theirs; their SDK and loader dispatch none - didomi-ready is only
    // a type their tag-manager integrations pass, published above in the
    // data layer.

    say('purposes=' + (accept ? 'all' : 'none') +
        ' token=' + (wrote ? 'written' : 'refused') +
        ' ready=' + readyCount +
        ' listeners=' + listenerCount +
        ' decision=' + (decidedHere ? 'new' : 'had') +
        ' tcf=' + tcf);
}
