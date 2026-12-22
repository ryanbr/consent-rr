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

    Stands in for Transcend's ui.js - the banner - and records the refusal
    through airgap's own API.

    Transcend splits in two, and which half to replace matters:

      airgap.js   the engine, and the tenant's whole configuration with it: the
                  purposes, the cookie-to-purpose table, the allowed hosts. It
                  blocks requests and cookies itself, by consent, and it owns
                  the tcm cookie. Leave it alone - with a refusal recorded it is
                  the thing enforcing it, and replacing it would mean dropping
                  its blocking and reimplementing the API it exposes.
      ui.js       the banner, 390kB of Preact, which airgap loads on every
                  page unless a site turns that off - not only when it is
                  about to prompt. What is expected back from it is the
                  self.transcend API, which pages and airgap itself call; the
                  stand-in below installs that, renders nothing, and shows
                  nothing.

    Read off airgap.js and off a site's own UI built on it rather than from
    documentation:
      self.airgap           installed as { readyQueue, ready(cb), ... }, and
                            airgap.js spreads an existing one over its own, so a
                            callback queued before it loads survives and runs
      getConsent()          { purposes: { <name>: boolean|"Auto" }, timestamp,
                            confirmed, prompted, updated }
      setConsent(auth, purposes, options)   options { confirmed, prompted,
                            timestamp }, and auth may be null where the tenant
                            does not require a trusted event - which is how a
                            site's own consent manager records a choice made
                            without a click
      the purpose names     come from getConsent(), so none has to be known
                            here: whatever the tenant calls them, they are all
                            set to false

    Which auth their setConsent will take is their requireAuth option, and it is
    on unless a tenant turns it off - four tenants sampled all left it on. So
    the auth is their own load branch:

        isTrusted(e) && e.type === "load" && e.timeStamp <= <init time>

    a trusted load event, which every page fires - their path for a decision
    nobody clicked. That is waited for rather than guessed at, and it records
    the refusal on this page. Where the page has already loaded by the time
    this runs, that event has gone, and the refusal is written to their tcm
    cookie instead - which is read on the next page rather than this one. The
    console line says which way it went: setConsent, load or cookie.

*/

// @include ../../shared/lib/present.js

function consentRRTranscend() {
    const w = self;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'transcend-reject';
    // Their own cookie name, from Ar = Mt ? ed + "-" + Mt : ed, with
    // ed = "tcm" and Mt their loadOptions.partition. A partitioned tenant
    // reads tcm-<partition> and would never look at a plain tcm.
    const BASE_COOKIE = 'tcm';

    // A copy already ran - the scriptlet, on a site whose filters carry both
    // installs - and the refusal is its. Only the banner API is left to do,
    // which installBanner() does only for a copy served in place of their
    // banner; every other copy ends there (at the bottom).
    let earlier;
    try {
        const existing = w.airgap;
        if ( existing !== null && typeof existing === 'object' ) {
            earlier = existing.consentRR;
        }
    } catch(ex) {
    }

    // Whether this was served in place of a file rather than injected as a
    // scriptlet. Read here and only here: document.currentScript is the tag
    // whose request was answered with this body, and it is null again once
    // the page has moved on - so watch(), which runs a second after load,
    // cannot ask. A script with a src carries one; a scriptlet is inline and
    // carries the empty string. Two things read it: withoutTheirs(), to
    // tell their file being replaced from their engine still being on its
    // way, and refuse(), because only the install that stood in for their
    // banner may say a prompt was shown.
    let SERVED_AS_FILE = false;
    try {
        const current = doc.currentScript;
        if ( current !== null && current !== undefined ) {
            SERVED_AS_FILE = String(current.src || '') !== '';
        }
    } catch(ex) {
    }

    const readCookie = name => {
        const pairs = String(doc.cookie).split(';');
        for ( const pair of pairs ) {
            const pos = pair.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( pair.slice(0, pos).trim() !== name ) { continue; }
            return pair.slice(pos + 1).trim();
        }
        return undefined;
    };

    // Their loadOptions, installed by the same prelude that carries the
    // purposes, so these are readable without the engine having run.
    //
    // One read per option, each in its own try, because the object is
    // theirs: by the time the engine has booted, airgap is their own API
    // object behind their realm protection, and a read of a key it does not
    // hold can throw. An unguarded read used to take the whole refusal with
    // it - this function is called from inside their ready callback, which
    // is wrapped in a catch of its own, so setConsent was never reached and
    // nothing said so. Measured against an object that throws on an unknown
    // key: setConsent went from called to never called.
    const option = name => {
        try {
            const held = w.airgap.loadOptions;
            if ( held === null || typeof held !== 'object' ) { return undefined; }
            return held[name];
        } catch(ex) {
        }
        return undefined;
    };

    let cookieDomain;

    const findCookieDomain = ( ) => {
        const host = String(w.location.hostname);
        if ( host === '' ) { return ''; }
        // An address rather than a name: bracketed IPv6, or digits and dots
        // all the way. "starts with a digit" is not the test - 3m.com and
        // 1password.com are names, and would lose their domain cookie.
        if ( host.charAt(0) === '[' ) { return ''; }
        if ( /^[\d.]+$/.test(host) ) { return ''; }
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

    // Last resort, for a tenant whose airgap will not take a decision without
    // a trusted event. Their own cookie carries this record as plain JSON.
    // Five genuine ones, off five tenants - the first from Indiegogo:
    //
    //   {"purposes":{"SaleOfInfo":false,"Analytics":false,"Functional":false,
    //     "Advertising":false},"timestamp":"2026-10-02T01:33:15.268Z",
    //     "confirmed":true,"prompted":true,"updated":true}
    //   {"purposes":{"GcmAdvanced":"Auto",...},"updated":true}
    //   {"purposes":{...,"EnrichmentConsent":false,...},"updated":false}
    //   {"purposes":{"AlwaysBlock":"Auto",...},"updated":true}
    //   {"purposes":{"Functional":"Auto","BrowserCookies":false,
    //     "AdvertisingSaleOfInfo":false,...},"updated":true}
    //
    // confirmed and prompted are true in all five, and confirmed is the one
    // their engine gates the prompt on: its boot takes the stored record as
    // the answer where that is set and the record has not expired. updated
    // is not a gate and is not constant - four say true, one false - so it
    // stays false here, which is what it means for a record that replaced no
    // earlier decision. Their parser coerces it with !! and recomputes it.
    //
    // Those records also say which purposes theirs carries, and that is not
    // the same question as which this sets. Three of the five kept a purpose
    // at their tri-state Auto through a confirmed refusal - GcmAdvanced on
    // one, AlwaysBlock on another, and Functional on a third, which is a
    // purpose other tenants declare configurable, so it is the tenant's
    // choice rather than a class of purpose - and another carries
    // EnrichmentConsent, which that tenant declares not configurable, at
    // false. Their own
    // writer applies a value only where the purpose is configurable -
    //
    //   w(Be(d), $ => { (B = Te(Fn, $)) != null && B.configurable
    //       && (Yo[$] = d[$]) })
    //
    // - so a purpose of that kind sits in their record at whatever its
    // default resolved to, rather than because anything decided it. Asking
    // for every purpose to be off is theirs to filter and it filters it, so
    // a stored Auto after this has run is their engine declining to move
    // something, not the refusal failing. The record written here names only
    // the ones it is theirs to move, because their own boot merges the names
    // it finds and defaults the rest.
    //
    // prompted is theirs to mean "this user has been shown a prompt", and it
    // is only ours to claim where this resource stood in for the one that
    // would have shown it. Their banner sets it itself, on render:
    //
    //   !hs(t) && !e.getConsent().prompted && e.setPrompted(!0)
    //
    // and passes { confirmed: true, prompted: true } with a decision - the
    // object ui.js carries as Xe, which is what options() mirrors. So a
    // refusal taken at the moment their banner would have rendered says
    // true, and one written with no engine and no banner anywhere leaves it
    // out: nothing prompted anybody, and their schema has it optional -
    // r.partial({ updated, prompted, metadata, metadataTimestamp }) against
    // r.type({ confirmed, timestamp }). Asserting it there told their sync
    // endpoint a prompt had been answered that was never shown. It gates
    // nothing either way: airgap loads it into qn, defaults a later
    // setConsent from it, and reports it upstream, while the prompt itself
    // turns on confirmed.
    const record = (purposes, prompted) => {
        const held = {
            purposes,
            timestamp: new Date().toISOString(),
            confirmed: true,
        };
        if ( prompted === true ) { held.prompted = true; }
        held.updated = false;
        return JSON.stringify(held);
    };

    const cookieName = ( ) => {
        const partition = String(option('partition') || '');
        return partition !== ''
            ? BASE_COOKIE + '-' + partition
            : BASE_COOKIE;
    };

    // Their waf option, for a site whose firewall refuses raw JSON in a
    // Cookie header: "esc" writes it URI-encoded and "b64" as base64, and
    // their reader takes either back.
    const wafEncode = raw => {
        const waf = option('waf');
        if ( waf === 'esc' ) { return encodeURIComponent(raw); }
        if ( waf === 'b64' ) { return btoa(unescape(encodeURIComponent(raw))); }
        return raw;
    };

    const writeCookie = raw => {
        const COOKIE = cookieName();
        const value = wafEncode(raw);
        if ( cookieDomain === undefined ) {
            try {
                cookieDomain = findCookieDomain();
            } catch(ex) {
                cookieDomain = '';
            }
        }
        const secure = w.location.protocol === 'https:' ? '; secure' : '';
        const attributes = '; path=/; max-age=31536000; samesite=lax' + secure;
        try {
            if ( cookieDomain !== '' ) {
                doc.cookie = COOKIE + '=; path=/; max-age=0';
                doc.cookie = COOKIE + '=' + value + attributes +
                    '; domain=' + cookieDomain;
                if ( readCookie(COOKIE) === value ) { return true; }
            }
            doc.cookie = COOKIE + '=' + value + attributes;
            return readCookie(COOKIE) === value;
        } catch(ex) {
        }
        return false;
    };

    let spoke = false;

    // On their object, and with how it went, so one expression answers "did
    // this run, which version, and did it take". One object, kept here: their
    // engine replaces self.airgap with an object of its own when it boots, so
    // refuse() carries this over to that one - see there.
    const marker = earlier !== null && typeof earlier === 'object'
        ? earlier
        : { mode: 'reject', version: VERSION, banner: 'off' };

    // WHERE THEIR RECORD ACTUALLY LIVES. Their persister writes two places,
    // and the cookie is the conditional one:
    //
    //   Hn = "tcm" + (Mt ? "MP" : "") + "Consent"      localStorage key
    //   Ar = Mt ? ed + "-" + Mt : ed                     cookie name, ed=tcm
    //   qa = Lv || RR && <the sites entry matching this host>
    //   Ai = xR !== "private-only"; Wv = Ai && xR !== "private"
    //   Zr = C && qa && Wv
    //   ...
    //   mt[Hn] = Mt && o || r;                           always
    //   if ( Zr ) { ... mu(i) }                           the cookie
    //
    // off their loadOptions { site: Lv, sites: RR, localSync: xR,
    // partition: Mt }. So a tenant that configures neither site nor a sites
    // entry matching the host it is on, or sets localSync to private, never
    // writes a tcm cookie at all and keeps the record in
    // localStorage.tcmConsent - which is also the only store their reader
    // looks at where localSync is private-only, because the cookie read is
    // behind that same Ai. Their own log line says which it used:
    //
    //   Consent read from cookie (tcm) | localStorage[tcmConsent]
    //
    // A refusal written to one store and not the other is therefore a
    // refusal a tenant may never read, so this writes both.
    const storageRecord = value => {
        const partition = String(option('partition') || '');
        const key = 'tcm' + (partition !== '' ? 'MP' : '') + 'Consent';
        let payload = value;
        if ( partition !== '' ) {
            // Theirs merges into whatever is there, by partition.
            let held = {};
            try {
                const raw = w.localStorage.getItem(key);
                if ( typeof raw === 'string' && raw !== '' ) {
                    const parsed = JSON.parse(raw);
                    if ( parsed !== null && typeof parsed === 'object' ) {
                        held = parsed;
                    }
                }
            } catch(ex) {
                held = {};
            }
            try {
                held[partition] = JSON.parse(value);
                payload = JSON.stringify(held);
            } catch(ex) {
                return false;
            }
        }
        try {
            w.localStorage.setItem(key, payload);
            return w.localStorage.getItem(key) === payload;
        } catch(ex) {
        }
        return false;
    };

    // Both stores, and the line says which took. Their cookie is skipped
    // where their own reader would not look at it.
    // Nothing in here may throw: it is called from inside their ready
    // callback and from an event handler, both of which swallow one, so a
    // throw would leave the refusal unrecorded and nothing said. Every piece
    // is guarded at its own source instead of wrapping the lot - option(),
    // storageRecord() and writeCookie() each catch their own - and the
    // purposes handed in are this resource's own object, so the stringify
    // cannot throw either. Keep it that way when adding to it.
    const store = (purposes, prompted) => {
        const value = record(purposes, prompted);
        const inStorage = storageRecord(value);
        const inCookie = String(option('localSync') || '') !== 'private-only'
            ? writeCookie(value)
            : false;
        if ( inCookie && inStorage ) { return 'cookie+storage'; }
        if ( inCookie ) { return 'cookie'; }
        if ( inStorage ) { return 'storage'; }
        return '';
    };

    const announce = (names, how) => {
        spoke = true;
        marker.via = how;
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' refused=' + (names.length !== 0 ? names.join(',') : '(none)') +
            ' via=' + how
        );
    };

    let readied = false;

    const refuse = airgap => {
        readied = true;
        // Their engine boots into a new object - var Z = new dS, installed
        // over self.airgap - and hands it to the queue it drains, so the
        // marker put on their prelude's object is not on this one. Carried
        // over here, while they drain and before they ask for their banner:
        // otherwise a scriptlet that queued this, and the redirect that then
        // answers that request for ui.js, both run - two refusals, two lines.
        // Also before a tamper-resistant tenant freezes it, which comes later.
        try {
            if ( airgap.consentRR === undefined ) { airgap.consentRR = marker; }
        } catch(ex) {
        }
        let purposes = {};
        try {
            const consent = airgap.getConsent();
            if ( consent !== null && typeof consent === 'object' ) {
                if ( consent.purposes !== null && typeof consent.purposes === 'object' ) {
                    purposes = consent.purposes;
                }
            }
        } catch(ex) {
        }
        // Whatever this tenant calls its purposes, every one of them is off.
        // Essential is not among them: airgap keeps that outside consent.
        const refused = {};
        for ( const name of Object.keys(purposes) ) { refused[name] = false; }
        const names = Object.keys(refused);
        if ( names.length === 0 ) {
            announce(names, 'nothing to refuse');
            return;
        }
        // prompted is theirs to mean a prompt was shown, and this is the
        // install that can claim it: served in place of their banner, the
        // moment their loader asked for this is the moment it would have
        // rendered. Injected as a scriptlet the refusal lands before their
        // engine decides whether to prompt at all, so their banner is never
        // asked for and nothing showed anybody anything - which is the same
        // reason watch() leaves it out.
        const options = ( ) => {
            const held = {
                confirmed: true,
                timestamp: new Date().toISOString(),
            };
            if ( SERVED_AS_FILE ) { held.prompted = true; }
            return held;
        };
        const record = auth => {
            try {
                return airgap.setConsent(auth, refused, options()) !== false;
            } catch(ex) {
            }
            return false;
        };

        // Their requireAuth option decides whether a decision needs proof of a
        // real interaction. Where it is off, null is proof enough - which is
        // what a site's own manager passes for a choice nobody clicked - and
        // asking first keeps their own "Authorization proof is untrusted" out
        // of the console on every other tenant.
        const authOff = option('requireAuth') === 'off';
        if ( authOff && record(null) ) {
            announce(names, 'setConsent');
            return;
        }

        // Otherwise their check wants a trusted event, and their own load
        // branch takes one: isTrusted, of type load, which is what every page
        // fires. That is the path for a decision not made by clicking, and it
        // lands on this page rather than the next.
        if ( doc.readyState !== 'complete' ) {
            w.addEventListener('load', ev => {
                if ( record(ev) ) {
                    announce(names, 'load');
                    return;
                }
                announce(names,
                    store(refused, SERVED_AS_FILE) || 'no store');
            }, { once: true });
            return;
        }
        // Loaded already, so that event has been and gone: their own stores
        // are what is left, and they are read on the next page rather than
        // this one.
        announce(names, store(refused, SERVED_AS_FILE) || 'no store');
    };

    // Their loader defines self.airgap before anything of theirs can be
    // used - its own prelude, ahead of the engine it carries:
    //
    //   self.airgap = Object.assign({ readyQueue: [], ready(c) {
    //       this.readyQueue.push(c) }, purposes: {...} }, self.airgap);
    //
    // so that assignment is the signal, and waiting for it rather than
    // putting a stub of our own there is what lets one global scriptlet
    // line stand in for a $redirect= rule on Chromium, where a redirect to
    // a user resource cannot work at all. On a page that never defines it
    // nothing here runs: no global with a value, no cookie, no line.
    //
    // Where it is already there - which is the $redirect= case, since their
    // loader only asks for the banner once the engine is up - this runs at
    // once, as it always did.
    // THEIR BANNER'S API, self.transcend, which their banner file installs
    // and this one stands in for. airgap.js leaves a placeholder that only
    // queues -
    //
    //   self.transcend = Object.assign({ readyQueue: [], ready(c) {
    //       this.readyQueue.push(c) }, showConsentManager() {...} },
    //       self.transcend);
    //
    // - so without this, a page's transcend.ready(cb) never runs, and the
    // promise from airgap.showConsentManager(), doNotSell() and the rest
    // never settles, since airgap waits on transcend.ready to answer them.
    // Under a rule that takes airgap.js as well, there is not even the
    // placeholder, and a footer link's transcend.showConsentManager()
    // throws. The parts of their API a page or airgap calls, by its names in
    // ui.js (Rl) and uiV2.js: everything that would show something resolves
    // and shows nothing, every setter resolves, and every getter answers
    // empty. ready() calls back at once,
    // as uiV2's does, and the queue is drained in order, each callback
    // awaited, as uiV2's is. Only where this was served in place of a file:
    // as a scriptlet their real banner may still arrive, and then it is
    // theirs to install.
    // How it went, on the marker rather than the console line:
    // airgap.consentRR.banner - off, or ready+<callbacks their placeholder had
    // queued>. Queued, not drained: the count is known before the drain and
    // the drain is awaited one callback at a time, so a page whose own
    // callback never settles leaves the rest of them unrun behind it - theirs
    // awaits each too, so that is their behaviour rather than a fault here,
    // but the number says what was taken on, not what finished.
    const installBanner = ( ) => {
        if ( SERVED_AS_FILE === false ) { return; }
        let previous;
        try {
            previous = w.transcend;
        } catch(ex) {
        }
        // A page element with id="transcend" is a named property of the
        // window and an object too; merged below, nothing of it is copied.
        const plain = previous !== null && typeof previous === 'object';
        // A second copy, where a rule answers more than one of their files.
        if ( plain && previous.consentRR !== undefined ) { return; }
        let queued = [];
        try {
            if ( plain && Array.isArray(previous.readyQueue) ) {
                queued = previous.readyQueue.slice();
            }
        } catch(ex) {
        }
        const resolved = ( ) => Promise.resolve();
        const nothing = ( ) => undefined;
        const api = {
            consentRR: marker,
            readyQueue: [],
            getActiveLocale: ( ) => 'en',
            getPolicies: ( ) => Promise.resolve([]),
            getUiVariables: ( ) => ({}),
            getViewState: ( ) => 'Hidden',
            viewStates: new Set([ 'Hidden' ]),
            dispatchEvent: ( ) => true,
        };
        for ( const name of [
            'showConsentManager', 'hideConsentManager', 'toggleConsentManager',
            'autoShowConsentManager', 'doNotSell', 'optOutNotice',
            'setActiveLocale', 'setPrivacyPolicy', 'setSecondaryPolicy',
            'setUiVariables',
        ] ) {
            api[name] = resolved;
        }
        // Nothing here ever fires one of their events, so a listener is
        // taken and never called.
        for ( const name of [
            'setAuth', 'setConfig', 'getVariant',
            'addEventListener', 'removeEventListener',
        ] ) {
            api[name] = nothing;
        }
        // What their prelude put there - country, countryRegion, xdi - stays.
        // Merging reads every property of the page's object, and a getter
        // there can throw - which start() catches, so it costs the API and
        // never the refusal.
        const out = plain ? Object.assign({}, previous, api) : api;
        out.ready = callback => {
            if ( typeof callback !== 'function' ) { return; }
            try {
                callback(out);
            } catch(ex) {
            }
        };
        try {
            w.transcend = out;
        } catch(ex) {
            return;
        }
        marker.banner = 'ready+' + queued.length;
        (async ( ) => {
            for ( const callback of queued ) {
                if ( typeof callback !== 'function' ) { continue; }
                try {
                    await callback(out);
                } catch(ex) {
                }
            }
        })();
    };

    const start = ( ) => {
        // Guarded here as well: nothing in it may cost the refusal below.
        try {
            installBanner();
        } catch(ex) {
        }
        try {
            w.airgap.consentRR = marker;
        } catch(ex) {
        }
        try {
            w.airgap.ready(refuse);
        } catch(ex) {
        }
        arm();
    };


    // Their engine is what takes the decision and what enforces it, and this
    // queues on it: nothing above runs until airgap.js arrives and drains the
    // queue it finds. Where it never arrives there is nothing to record a
    // refusal with - and nothing blocking anything either - so this says so,
    // because a resource that goes silent is the one outcome nobody can
    // debug. Two ways that happens, both reported from the field:
    //
    //   - a rule broad enough to catch every script on their CDN, which
    //     replaces airgap.js along with the banner.
    //   - airgap.js blocked outright by another list.
    //
    // A tenant that loads it late through a tag manager gets this line and
    // then the real one when it arrives, in that order.
    // What their prelude knows. The hand-written head of airgap.js runs
    // before the engine it carries, and it puts the tenant's purposes on the
    // object it merges:
    //
    //   self.airgap = Object.assign({ readyQueue: [], ready(c) {...},
    //     purposes: { useDefault: false, types: {
    //       Functional: { name, essential: false, configurable: true, ... },
    //       ... } } }, self.airgap);
    //
    // so where their engine is in the page but never becomes ready, the
    // names are still knowable from their own object and the refusal can go
    // in their cookie for the next page to read. Measured on a live tenant:
    // seven types, none essential, one of them not configurable.
    //
    // Which of them to turn off is read off their own boot rather than
    // judged. This is the set their isOptedOut reports on:
    //
    //   let M = T.configurable && !T.essential && (!nC || Ie(oo, d));
    //   ...
    //   M && (y(Wh, d), Z(Ou, d));
    //
    // configurable and not essential, which is also the pair their writer
    // enforces on the way in.
    const preludeRefusal = ( ) => {
        const out = {};
        let types;
        try {
            const held = w.airgap.purposes;
            if ( held === null || typeof held !== 'object' ) { return out; }
            types = held.types;
        } catch(ex) {
            return out;
        }
        if ( types === null || typeof types !== 'object' ) { return out; }
        for ( const name of Object.keys(types) ) {
            const entry = types[name];
            if ( entry === null || typeof entry !== 'object' ) { continue; }
            if ( entry.essential === true ) { continue; }
            if ( entry.configurable === false ) { continue; }
            out[name] = false;
        }
        return out;
    };

    // Where their file never arrives there is no airgap to read a purpose
    // list off, so preludeRefusal() has nothing to work with and a refusal
    // would go unwritten. These are the names seen set to false in real tcm
    // records, plus the ones live purpose tables declare refusable, which is
    // the set that can be refused without their object. A tenant purpose
    // absent from here keeps their own default, and a name here that a tenant
    // does not have is ignored by their reader, so the list erring long is
    // the safe direction.
    //
    // THIS IS THE ONLY PURPOSE SOURCE UNDER A HOST-WIDE RULE. A list that
    // avoids domain-specific rules reaches this family with
    //
    //   ||transcend-cdn.com^$script,redirect=transcend-reject.js
    //
    // which answers the engine's own request as well as the banner's, so
    // their object is never in the page and preludeRefusal() never has a
    // table to read. The list below is then what every tenant gets, not a
    // fallback for a broken rule - which is why it is kept against their
    // live tables rather than against records alone.
    //
    // Read off three tenants' loadOptions.purposes.types, every entry
    // essential:false and configurable:true unless said otherwise:
    //
    //   1c1f8e90  grammarly, superhuman, coda
    //             Analytics Advertising Functional SaleOfInfo
    //   31e97cbf  vimeo
    //             SaleOfInfo Advertising Functional Analytics,
    //             and AlwaysBlock at configurable:false
    //   619e6e3b  airtable, transcend.io, skilljar
    //             Functional SaleOfInfo Advertising Marketing Sales
    //             Analytics, and EnrichmentConsent at configurable:false
    //
    // Marketing and Sales come from the third and were missing: on those
    // sites the record written without their object left two refusable
    // purposes at whatever their default resolved to.
    //
    // Essential and AlwaysBlock are left out because their own writer only
    // takes configurable and non-essential purposes, and AlwaysBlock is
    // declared that way above. EnrichmentConsent is declared that way too
    // and stays, because a genuine record carries it at false - their reader
    // merges the names it finds either way. GcmAdvanced is left out because
    // every sampled record carrying it had it at "Auto" - it has never been
    // observed refused.
    const WITHOUT_THEIRS = [
        'Advertising',
        'Analytics',
        'BrowserCookies',
        'EnrichmentConsent',
        'Functional',
        'Marketing',
        'SaleOfInfo',
        'Sales',
    ];

    // What separates "replaced their file" and "their file was blocked" from
    // "their engine is here and recorded nothing". The first two have nothing
    // to read, the third does - but their object being there is NOT the test,
    // because a page can build one itself. Routledge does, in two inline
    // scripts above their tag:
    //
    //   self.airgap?.ready || (self.airgap = { readyQueue: [],
    //       ready(e) { this.readyQueue.push(e) }, ...self.airgap });
    //   self.airgap = { overrides: [], cookieOverrides: [], ...self.airgap };
    //   self.airgap.overrides.push({ override: allowGcmAdvanced });
    //
    // which is their documented "Advanced Consent Override" shape, so it is a
    // tenant pattern rather than one site's quirk. That object survives their
    // file never arriving and carries neither purposes nor their engine's
    // API, so the old "typeof w.airgap !== object" test came back false and
    // the refusal below was skipped: the resource reported "no engine" and
    // concluded theirs was present in the same breath, and wrote nothing.
    // Reported from routledge.com, on a rule that took airgap.js.
    //
    // The object alone cannot tell the two apart - their own prelude dying
    // mid-boot leaves the same shape - so the cause is read off the install
    // instead. Served in place of a file, their loader asked for that url and
    // got this, so their file is gone; injected as a scriptlet, their engine
    // may still be on its way and inventing a purpose list would be guessing.
    // Their markers are what proves theirs is really there: their prelude
    // puts purposes on the object it merges, their engine adds
    // getConsent/setConsent once it boots, and a page's own prelude has none
    // of the three.
    const theirMarkers = ( ) => {
        try {
            const held = w.airgap;
            if ( held === null || typeof held !== 'object' ) { return false; }
            if ( typeof held.getConsent === 'function' ) { return true; }
            if ( typeof held.setConsent === 'function' ) { return true; }
            const purposes = held.purposes;
            return purposes !== null && typeof purposes === 'object';
        } catch(ex) {
        }
        return false;
    };
    const withoutTheirs = ( ) => {
        if ( theirMarkers() ) { return false; }
        if ( SERVED_AS_FILE ) { return true; }
        try {
            return w.airgap === null || typeof w.airgap !== 'object';
        } catch(ex) {
        }
        return true;
    };

    const GRACE = 1000;
    const watch = ( ) => {
        if ( spoke ) { return; }
        // Their engine arriving and nothing being recorded is a different
        // fault from their engine never arriving, and saying the second
        // where the first happened sends the reader to the wrong place.
        const why = readied ? 'no record' : 'no engine';
        const refused = preludeRefusal();
        let names = Object.keys(refused);
        if ( names.length === 0 && withoutTheirs() ) {
            for ( const name of WITHOUT_THEIRS ) {
                refused[name] = false;
            }
            names = Object.keys(refused);
        }
        if ( names.length === 0 ) {
            announce(names, why);
            return;
        }
        const where = store(refused, false);
        announce(names, where !== '' ? where + ', ' + why : why);
    };
    // Armed only once their airgap is in the page: on a page that has none,
    // there is nothing to report and nobody to report it to.
    const arm = ( ) => {
        try {
            if ( doc.readyState === 'complete' ) {
                w.setTimeout(watch, GRACE);
            } else {
                w.addEventListener('load', ( ) => {
                    w.setTimeout(watch, GRACE);
                }, { once: true });
            }
        } catch(ex) {
        }
    };

    // Last, because start() runs at once where their airgap is already
    // there and everything above has to exist by then.
    if ( earlier !== undefined ) {
        try {
            installBanner();
        } catch(ex) {
        }
        return;
    }
    consentRRWhenPresent(w, { globals: [ 'airgap' ] }, start);
}
