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

    Stands in for Cookiebot's uc.js (read again at 2.153.0, December 2026),
    which is the engine: it defines the API, blocks the tags, writes the
    cookie and fires the events. cc.js beside it is the dialog and the site's
    own configuration, and is never asked for here.

    Read off uc.js rather than from documentation:
      window.CookieConsent    the object, and window.Cookiebot is the same one
      its default state       necessary true, preferences, statistics and
                              marketing false - their refusal is their default
      CookieConsent cookie    {stamp:%27..%27%2Cnecessary:true%2C...} - an
                              object literal with the quotes and commas already
                              percent-escaped, which their own reader unescapes
      hasResponse             true is what stops the banner being built
      declined                set when none of the three optional ones is on
      parked tags             script[type="text/plain"][data-cookieconsent] for
                              scripts, and data-src or data-cookieblock-src on
                              iframe, img, embed, video, audio, picture, source
      the script element      carries the site's configuration as data-cbid,
                              data-framework, data-culture and the rest
    Only preferences, statistics and marketing are checked against a tag's
    categories, so a tag marked necessary runs under a refusal - as it does
    with their own script under data-blockingmode="auto", though not under
    manual, where a stored refusal sends theirs down the declining branch of
    setOnload and runScripts() is never called at all; see the note in
    docs/cookiebot.md - and everything else stays parked.

    The consent-mode signals are theirs too, values and order: Google's seven
    keys, their developer id, Microsoft's uetq and Clarity.

    One thing uc.js does that this does not: where a site sets data-framework to
    one of the IAB values, theirs installs the IAB stub and then loads a
    separate module that implements __tcfapi. That module is not in either file
    here, so its identity cannot be read off anything, and a TC string is not
    something to invent. Such a site is named on the console line instead -
    "iab=IAB" rather than "iab=off" - so it is visible rather than silent.
    Only where the tag is there to read: internations.org adds its own with
    next/script afterInteractive, and the line prints iab=off on a TCFv2.2
    tenant because nothing is in the document yet when it runs.

    Reading only the tag is right, not a shortcut. A tenant can also ship a
    <script id="CookiebotConfiguration" type="application/json"> holding
    Frameworks.IABTCF2 with its allowed vendors, purposes and features, and
    internations.org does. It does not turn the framework on: their
    loadInlineConfiguration drops that whole section unless the tag has
    already enabled one -

        inlineConfiguration.Frameworks && (hasEnabledFramework &&
          Frameworks.IABTCF2 !== undefined || (Frameworks = undefined))

    - where hasEnabledFramework reads the framework off the tag. So the json
    configures a framework, it never declares one, and data-framework stays
    the only thing worth reading. Their TagConfiguration and
    WidgetConfiguration sections come through the same tag.

    Nor their auto-blocking, for the same kind of reason. With
    data-blockingmode="auto" a site leaves its tags unmarked and uc.js blocks
    them as they are added - a MutationObserver, and the src setters wrapped -
    against the tracking domains of the site's own configuration, which their
    server sends and this never asks for. Their built-in fallback is seventeen
    of the largest trackers and embed hosts: the trackers the filter lists
    block already, and the embeds - YouTube, Dailymotion - load. So on such a
    site Cookiebot blocks nothing, and it says "blocking=auto" on the console
    line.

    Less rides on that than it sounds, because the refusal still reaches
    whatever reads it. Measured on cointracking.info, an auto tenant that parks
    nothing by hand: this puts consent mode denied for every storage, and
    ads_data_redaction, into the data layer before the page's own GTM snippet
    runs, so a Consent-Mode-aware tag inside GTM sees the refusal; and the
    site's own gate, window.Cookiebot.consent.marketing, holds its pixel back
    and clears its cookies. What goes unblocked on such a site is a tag that
    consults neither.

*/

// @include ../../shared/lib/relay.js
// @include ../../shared/lib/scheme.js

function consentRRCookiebot(mode = 'reject') {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'cookiebot-' + mode;
    // reject-unblock: the page reads the three categories as on, so its own
    // checks and their tag rules let parked content go. The cookie, the
    // consent-mode signal and the decline events stay the refusal.
    const unblock = mode === 'reject-unblock';

    const existing = w.CookieConsent;
    if ( existing !== null && typeof existing === 'object' ) {
        if ( existing.consentRR !== undefined ) { return; }
    }

    const COOKIE = 'CookieConsent';
    // Their own optOutLifetime, in months.
    const LIFETIME_MONTHS = 12;
    const CATEGORIES = [ 'preferences', 'statistics', 'marketing' ];
    const SRC_TAGS = [
        'iframe', 'img', 'embed', 'video', 'audio', 'picture', 'source',
    ];

    // The tag that loaded this, which carries the site's configuration.
    //
    // Looked for each time until it turns up, rather than once: as a redirect
    // it is document.currentScript and it is there immediately, but injected as
    // a scriptlet this runs at document_start, before the parser has reached
    // the tag - and a lookup then finds nothing at all. Everything read off it
    // is therefore answered when it is asked for, and what goes in the cookie
    // is settled again once the document has been parsed.
    let found = null;

    const script = ( ) => {
        if ( found !== null ) { return found; }
        try {
            const current = doc.currentScript;
            if ( current !== null && current !== undefined ) {
                if ( current.hasAttribute('data-cbid') ) {
                    found = current;
                    return found;
                }
            }
            // id="Cookiebot" is what their own installs usually use, not a
            // corner case: cointracking.info, iv.lt and fractal-design.com
            // all set it, which makes window.Cookiebot that script element
            // before anything here runs. internations.org spells it
            // CookiebotScript, so the data-cbid fallback below carries it.
            // Nothing is adopted from it - the globals below are assigned
            // over whatever is there, as their own
            // window.Cookiebot = this does, and theirs tests
            // window.CookieConsent.nodeType for the same reason.
            const byId = doc.getElementById('Cookiebot');
            found = byId !== null ? byId : doc.querySelector('script[data-cbid]');
        } catch(ex) {
        }
        return found;
    };

    const attribute = name => {
        const element = script();
        if ( element === null ) { return ''; }
        try {
            const value = element.getAttribute(name);
            return typeof value === 'string' ? value : '';
        } catch(ex) {
        }
        return '';
    };

    // Their own settings come from the tag's attributes or from its src, which
    // is still the original url on a redirected script - uBO swaps what is
    // served, not what the element says.
    const urlParam = name => {
        const element = script();
        if ( element === null ) { return ''; }
        try {
            const src = String(
                element.src || element.getAttribute('src') || ''
            );
            const at = src.indexOf('?');
            if ( at === -1 ) { return ''; }
            const value = new URLSearchParams(src.slice(at + 1)).get(name);
            return typeof value === 'string' ? value : '';
        } catch(ex) {
        }
        return '';
    };

    const setting = (attr, param) => {
        const value = attribute(attr);
        return value !== '' ? value : urlParam(param);
    };

    // Their framework check, name for name.
    const framework = ( ) => setting('data-framework', 'framework');

    const hasFramework = ( ) => [
        'iab', 'iab1', 'iabv2', 'tcfv2.2', 'tcfv2.3', 'tcf',
    ].indexOf(framework().toLowerCase()) !== -1;

    // The tag's country, else the one their own record stored: theirs takes
    // the record's region where the tag names none -
    //   ""===this.userCountry&&(this.userCountry=consentObject.region)
    // - which is how a return visit knows where it is.
    // A country in their own shape only - de, gb, us-06 - because it goes
    // back into their cookie as written: anything else, a semicolon that
    // their record's unescape turned up included, is no country at all.
    const reCountry = /^[a-z]{2}(-[a-z0-9]{1,3})?$/;
    let storedRegion = '';
    // A country the page assigned, which theirs takes over any other: their
    // userCountry is a plain property, set by their own code from the tag,
    // the record and their server, and by anything else on the page.
    let assigned = null;
    const userCountry = ( ) => {
        if ( assigned !== null ) {
            return reCountry.test(assigned) ? assigned : '';
        }
        const named = setting('data-user-country', 'user_country').toLowerCase();
        if ( reCountry.test(named) ) { return named; }
        return reCountry.test(storedRegion) ? storedRegion : '';
    };

    // Their blocking mode, off the tag or its url, either one saying auto.
    const blockingMode = ( ) =>
        attribute('data-blockingmode').toLowerCase() === 'auto' ||
        urlParam('blockingmode').toLowerCase() === 'auto' ? 'auto' : 'manual';

    const readCookie = name => {
        const pairs = String(doc.cookie).split(';');
        for ( const pair of pairs ) {
            const pos = pair.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( pair.slice(0, pos).trim() !== name ) { continue; }
            return pair.slice(pos + 1);
        }
        return undefined;
    };

    // Their own parser: unescape, then quote the bare keys and turn the single
    // quotes into double ones, then JSON.parse.
    const readRecord = ( ) => {
        const raw = readCookie(COOKIE);
        if ( typeof raw !== 'string' || raw === '' ) { return null; }
        let text;
        try {
            text = unescape(raw);
        } catch(ex) {
            return null;
        }
        if ( text.indexOf('{') !== 0 ) { return null; }
        try {
            return JSON.parse(
                text.replace(/%2c/g, ',')
                    .replace(/'/g, '"')
                    .replace(/([{\[,])\s*([a-zA-Z0-9_]+?):/g, '$1"$2":')
            );
        } catch(ex) {
        }
        return null;
    };

    const previous = readRecord();
    if ( previous !== null && typeof previous.region === 'string' ) {
        storedRegion = previous.region.toLowerCase();
    }
    // Their own initial stamp. The real one is a hash their server issues, and
    // nothing here can compute it, so a stamp already stored is kept and their
    // placeholder stands in otherwise. In their own form only - a base64
    // hash, or their -1 - because it goes back into the cookie as written,
    // and a semicolon their record's unescape turned up would cut it short.
    let stamp = '0';
    if ( previous !== null ) {
        if ( typeof previous.stamp === 'string' &&
            /^[A-Za-z0-9+/=_-]+$/.test(previous.stamp) )
        {
            stamp = previous.stamp;
        }
    }

    const consent = {
        stamp,
        necessary: true,
        preferences: unblock,
        statistics: unblock,
        marketing: unblock,
        method: 'explicit',
    };

    const utc = Date.now();

    const writeCookie = ( ) => {
        const expires = new Date(utc);
        expires.setMonth(expires.getMonth() + LIFETIME_MONTHS);
        const country = userCountry();
        const region = country !== ''
            ? '%2Cregion:%27' + country + '%27'
            : '';
        // Built the way theirs is: the escapes are in the value as written.
        const value = '{stamp:%27' + stamp + '%27' +
            '%2Cnecessary:true' +
            '%2Cpreferences:false' +
            '%2Cstatistics:false' +
            '%2Cmarketing:false' +
            '%2Cmethod:%27explicit%27' +
            '%2Cver:1' +
            '%2Cutc:' + utc +
            region +
            '}';
        const secure = w.location.protocol === 'https:' ? ';secure' : '';
        try {
            // Path and expiry as their own writer passes them, and no domain,
            // which is what their setCookie is called with.
            doc.cookie = COOKIE + '=' + value +
                ';expires=' + expires.toUTCString() + ';path=/' + secure;
            return readCookie(COOKIE) === value;
        } catch(ex) {
        }
        return false;
    };

    let stored = writeCookie();

    // Their dataLayerName: the tag's data-layer-name, else the data layer of a
    // GTM container already on the page, else "dataLayer" -
    //   containerName ? google_tag_manager[containerName].dataLayer.name
    //                 : "dataLayer"
    // - settled once, as theirs is at init.
    const layerName = (( ) => {
        const named = attribute('data-layer-name');
        if ( named !== '' ) { return named; }
        try {
            const gtm = w.google_tag_manager;
            if ( gtm !== null && typeof gtm === 'object' ) {
                for ( const key of Object.keys(gtm) ) {
                    const entry = gtm[key];
                    if ( !entry || !entry.dataLayer ) { continue; }
                    const name = entry.dataLayer.name;
                    if ( typeof name === 'string' && name !== '' ) { return name; }
                    break;
                }
            }
        } catch(ex) {
        }
        return 'dataLayer';
    })();

    // Their getGTMDataLayer: made where there is none, and a value that is
    // not an array is left alone rather than replaced - pushed to a throwaway
    // instead, as theirs does.
    const dataLayer = ( ) => {
        try {
            if ( w[layerName] === null || w[layerName] === undefined ) {
                w[layerName] = [];
            }
            return Array.isArray(w[layerName]) ? w[layerName] : [];
        } catch(ex) {
        }
        return null;
    };

    const pushGoogleConsent = function() {
        const layer = dataLayer();
        if ( layer === null ) { return; }
        layer.push(arguments);
    };

    // Their signalGoogleConsentAPI, key for key, with everything optional
    // denied and security_storage granted as theirs always is.
    const signalConsentModes = ( ) => {
        try {
            pushGoogleConsent('set', 'developer_id.dMWZhNz', true);
            pushGoogleConsent('consent', 'update', {
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
                analytics_storage: 'denied',
                functionality_storage: 'denied',
                personalization_storage: 'denied',
                security_storage: 'granted',
            });
            // Their dynamic redaction mode, which is the default.
            pushGoogleConsent('set', 'ads_data_redaction', true);
            const layer = dataLayer();
            if ( layer !== null ) { layer.push({ event: 'cookie_consent_update' }); }
        } catch(ex) {
        }
        // Their getMsDataLayer: window.uetq = window.uetq || [] - so UET's
        // own queue object, once its tag has loaded, is pushed to rather
        // than replaced.
        try {
            w.uetq = w.uetq || [];
            w.uetq.push('consent', 'update', { ad_storage: 'denied' });
        } catch(ex) {
        }
        try {
            if ( typeof w.clarity === 'function' ) {
                w.clarity('consentv2', {
                    source: 152,
                    ad_Storage: 'denied',
                    analytics_Storage: 'denied',
                });
            }
        } catch(ex) {
        }
    };

    const addClass = (node, name) => {
        try {
            node.classList.add(name);
        } catch(ex) {
        }
    };

    // Their own check: only these three are tested, so a tag naming none of
    // them - necessary, say - runs.
    const mayRun = node => {
        let allowed = true;
        const raw = node.getAttribute('data-cookieconsent');
        for ( const entry of String(raw).toLowerCase().split(',') ) {
            const category = entry.trim();
            if ( CATEGORIES.indexOf(category) === -1 ) { continue; }
            addClass(node, 'cookieconsent-optin-' + category);
            if ( consent[category] !== true ) { allowed = false; }
        }
        return allowed;
    };

    const cloneScriptTag = node => {
        const clone = doc.createElement('script');
        for ( const attr of Array.prototype.slice.call(node.attributes) ) {
            if ( attr.name === 'type' ) { continue; }
            try {
                clone.setAttribute(attr.name, attr.value);
            } catch(ex) {
            }
        }
        // A nonce does not survive that copy. Once the document is parsed
        // the browser blanks the nonce content attribute and keeps the value
        // on the property alone, so the setAttribute above carries "" and a
        // page whose script-src names a nonce and no unsafe-inline refuses
        // the inline script this just freed. Set both, as their applyNonce
        // does - nonce && (element.nonce = nonce, setAttribute('nonce')) -
        // off sanitizeNonce(tag.nonce), the property and not the attribute
        // for the same reason.
        if ( node.nonce ) {
            try {
                clone.nonce = node.nonce;
                clone.setAttribute('nonce', node.nonce);
            } catch(ex) {
            }
        }
        clone.type = 'text/javascript';
        clone.text = node.text;
        return clone;
    };

    const runScriptTags = ( ) => {
        const parked = [];
        for ( const node of doc.getElementsByTagName('script') ) {
            if ( node.hasAttribute('data-cookieconsent') === false ) { continue; }
            if ( node.hasAttribute('type') === false ) { continue; }
            if ( node.getAttribute('type').toLowerCase() !== 'text/plain' ) {
                continue;
            }
            const raw = node.getAttribute('data-cookieconsent').toLowerCase();
            if ( raw === 'ignore' ) { continue; }
            if ( node.cookiesProcessed !== undefined ) { continue; }
            node.cookiesProcessed = 1;
            parked.push(node);
        }
        for ( const node of parked ) {
            if ( mayRun(node) === false ) { continue; }
            // A data: or javascript: src stays parked, through the shared
            // check the src tags below are freed with: a blocker parks
            // network tags, so neither is ever the real url of one.
            if ( node.hasAttribute('src') &&
                consentRRFreeable(node.getAttribute('src'), node) === false )
            {
                continue;
            }
            queue.push(node);
        }
        drain();
    };

    // Their runScriptTags takes one tag at a time, in document order, and an
    // external one - not nomodule, which a browser with modules neither
    // fetches nor answers - holds the rest until it loads or fails, so a
    // library runs before the inline tag that uses it. The copy loses async,
    // as theirs does. One queue for the page: a later runScripts() joins it.
    // Listened for rather than assigned, so an onload the page wrote on its
    // tag still runs; theirs assigns over it.
    const queue = [];
    let waiting = false;
    const drain = ( ) => {
        while ( waiting === false && queue.length !== 0 ) {
            const node = queue.shift();
            let clone;
            // Taken out before its turn, it has no parent to go into: that
            // throws, and the next one goes ahead rather than wait for ever.
            try {
                clone = cloneScriptTag(node);
                clone.removeAttribute('async');
                const parent = node.parentNode;
                parent.insertBefore(clone, node.nextElementSibling);
                // In its place, as theirs: the copy carries its id, and a
                // parked twin left behind is what getElementById finds.
                parent.removeChild(node);
            } catch(ex) {
                continue;
            }
            if ( clone.hasAttribute('src') && clone.hasAttribute('nomodule') === false ) {
                waiting = true;
                const next = ( ) => {
                    waiting = false;
                    drain();
                };
                clone.addEventListener('load', next);
                clone.addEventListener('error', next);
            }
        }
    };

    const runSrcTags = ( ) => {
        for ( const name of SRC_TAGS ) {
            for ( const node of doc.getElementsByTagName(name) ) {
                if ( node.hasAttribute('data-cookieconsent') === false ) {
                    continue;
                }
                const blocked = node.hasAttribute('data-cookieblock-src');
                if ( blocked === false && node.hasAttribute('data-src') === false ) {
                    continue;
                }
                if ( node.getAttribute('data-cookieconsent').toLowerCase() === 'ignore' ) {
                    continue;
                }
                if ( mayRun(node) === false ) { continue; }
                try {
                    const src = node.getAttribute(blocked ? 'data-cookieblock-src' : 'data-src');
                    if ( consentRRFreeable(src, node) === false ) { continue; }
                    if ( blocked ) {
                        node.src = src;
                        node.removeAttribute('data-cookieblock-src');
                        continue;
                    }
                    node.src = src;
                } catch(ex) {
                }
            }
        }
    };

    const fire = name => {
        try {
            const event = doc.createEvent('Event');
            event.initEvent(name, true, true);
            w.dispatchEvent(event);
        } catch(ex) {
        }
    };

    const callback = name => {
        for ( const prefix of [ 'CookiebotCallback_', 'CookieConsentCallback_' ] ) {
            const fn = w[prefix + name];
            if ( typeof fn !== 'function' ) { continue; }
            try {
                fn();
            } catch(ex) {
            }
            return;
        }
    };

    const noopfn = function() {
    }.bind();

    // Their setDNTState, which is the browser's signal or cookies being off -
    // and not a consent state: everything is refused with or without it. A
    // page reading CookieConsent.doNotTrack gets the same answer theirs gives.
    const doNotTrack = ( ) => {
        try {
            const nav = w.navigator;
            if ( nav.doNotTrack === 'yes' || nav.doNotTrack === '1' ) { return true; }
            if ( nav.msDoNotTrack === '1' ) { return true; }
            if ( nav.cookieEnabled === false ) { return true; }
        } catch(ex) {
        }
        return false;
    };

    const cookieConsent = {
        name: COOKIE,
        consent,
        consented: false,
        declined: true,
        changed: false,
        hasResponse: true,
        consentID: stamp,
        consentUTC: new Date(utc),
        version: 1,
        // Their own responseMode for a record with nothing consented to.
        responseMode: 'leveloptin',
        method: 'explicit',
        doNotTrack: doNotTrack(),
        isOutsideEU: false,
        isOutOfRegion: false,
        consentLevel: 'strict',
        scriptId: 'Cookiebot',
        frameworkLoaded: false,
        IABConsentString: '',
        GACMConsentString: '',
        // Their defaults until a country is known, all three applying; see
        // updateRegulations below.
        regulations: {
            gdprApplies: true,
            ccpaApplies: true,
            lgpdApplies: true,
        },
        onload: noopfn,
        onaccept: noopfn,
        ondecline: noopfn,
        ontagsexecuted: noopfn,
        // Their getCookie, which hands the value back unescaped - the last
        // match, or for their own cookie set more than once the longest, or
        // "0" - where readCookie keeps it as written for this to parse.
        getCookie: function(name) {
            const all = String(doc.cookie);
            const twice = name === COOKIE && all.split(name).length - 1 > 1;
            let longest = '';
            let cookie;
            for ( const pair of all.split(';') ) {
                const pos = pair.indexOf('=');
                if ( pos === -1 ) { continue; }
                if ( pair.slice(0, pos).trim() !== name ) { continue; }
                const value = pair.slice(pos + 1);
                if ( twice ) {
                    if ( value.length > longest.length || value === '0' ) {
                        longest = value;
                    }
                    continue;
                }
                try {
                    cookie = unescape(value);
                } catch(ex) {
                }
            }
            if ( longest !== '' ) {
                try {
                    cookie = unescape(longest);
                } catch(ex) {
                }
            }
            return cookie;
        },
        setCookie: function(value, expiredate, path, domain, secure) {
            const isSecure = secure || w.location.protocol === 'https:';
            try {
                doc.cookie = COOKIE + '=' + value +
                    (expiredate ? ';expires=' + expiredate.toUTCString() : '') +
                    (path ? ';path=' + path : '') +
                    (domain ? ';domain=' + domain : '') +
                    (isSecure ? ';secure' : '');
            } catch(ex) {
            }
        },
        deleteConsentCookie: noopfn,
        resetCookies: noopfn,
        // There is no dialog to show, renew or withdraw from: the decision is
        // recorded and nothing was rendered.
        show: noopfn,
        hide: noopfn,
        renew: noopfn,
        withdraw: noopfn,
        submitCustomConsent: noopfn,
        // Theirs loads a script and calls back. Nothing third-party is
        // fetched here, but a caller waiting on that callback is not left
        // waiting for it.
        getScript: function(url, async, callback) {
            if ( typeof callback !== 'function' ) { return; }
            w.setTimeout(( ) => {
                try {
                    callback();
                } catch(ex) {
                }
            }, 0);
        },
        runScripts: function() {
            runScriptTags();
            runSrcTags();
            if ( w.CB_OnTagsExecuted_Processed !== undefined ) { return; }
            w.CB_OnTagsExecuted_Processed = 1;
            try {
                cookieConsent.ontagsexecuted();
            } catch(ex) {
            }
            callback('OnTagsExecuted');
            fire('CookiebotOnTagsExecuted');
            fire('CookieConsentOnTagsExecuted');
        },
        // Theirs is false until triggerOnloadEvents, which sets it before
        // calling onload; a page that finds it false waits for OnLoad.
        loaded: false,
        consentRR: {
            mode,
            version: VERSION,
        },
    };

    // Read when asked for, because the tag they come from may not have been
    // parsed yet when this runs.
    for ( const [ name, get, set ] of [
        [ 'serial', ( ) => attribute('data-cbid') ],
        [ 'scriptElement', script ],
        [ 'framework', framework ],
        [ 'hasFramework', hasFramework ],
        [ 'userCountry', userCountry, value => {
            assigned = String(value).toLowerCase();
        } ],
    ] ) {
        try {
            Object.defineProperty(cookieConsent, name, {
                get,
                set,
                enumerable: true,
            });
        } catch(ex) {
        }
    }

    // Their updateRegulations, against their own regulationRegions: each one
    // applies where the country is on its list, and with no country at all,
    // none does. Theirs calls it only once a country is known - off the tag,
    // or off their stored record - and so does this, here and again once the
    // tag has certainly been parsed.
    const GDPR_REGIONS = [
        'at', 'be', 'bg', 'cy', 'cz', 'de', 'dk', 'es', 'ee', 'fi', 'fr', 'gb',
        'gr', 'hr', 'hu', 'ie', 'it', 'lt', 'lu', 'lv', 'mt', 'nl', 'pl', 'pt',
        'ro', 'sk', 'si', 'se', 'li', 'no', 'is',
    ];
    cookieConsent.updateRegulations = function() {
        const country = userCountry();
        const regulations = cookieConsent.regulations;
        regulations.gdprApplies = country !== '' && GDPR_REGIONS.indexOf(country) !== -1;
        regulations.ccpaApplies = country === 'us-06';
        regulations.lgpdApplies = country === 'br';
    };
    const settleRegulations = ( ) => {
        if ( userCountry() === '' ) { return; }
        try {
            cookieConsent.updateRegulations();
        } catch(ex) {
        }
    };
    settleRegulations();

    w.CookieConsent = cookieConsent;
    w.Cookiebot = cookieConsent;

    // Their uc.js installs the IAB's US Privacy API on every page, whatever
    // the tenant configured, and answers it from the record: marketing
    // refused is an opt-out of sale, 1YYY. Left out, a US ad stack finds no
    // CMP and goes ahead without one. Theirs answers 1--- only where the
    // country is known and not on regulationRegions.ccpa, ["us-06"]; with no
    // country it answers as applying, and so does this.
    // A relay the page brought with it, so a framed vendor is answered once -
    // see shared/lib/relay.js.
    const relay = consentRRRelayWatch(w);
    const uspApi = (command, version, callback) => {
        relay.seen(command, version);
        let data = null;
        let success = true;
        if ( version === 1 && command === 'getUSPData' ) {
            const country = userCountry();
            data = {
                version: 1,
                uspString: country === '' || country === 'us-06' ? '1YYY' : '1---',
            };
        } else {
            success = false;
        }
        if ( typeof callback !== 'function' ) { return; }
        try {
            callback(data, success);
        } catch(ex) {
        }
    };
    w.__uspapi = uspApi;

    // Theirs answers a framed vendor only from an https origin, and replies
    // to that origin.
    try {
        w.addEventListener('message', event => {
            const origin = event.origin;
            if ( typeof origin !== 'string' || origin.startsWith('https') === false ) {
                return;
            }
            const data = event.data && event.data.__uspapiCall;
            if ( !data || typeof w.__uspapi !== 'function' ) { return; }
            if ( relay.answered(data.command, data.version) ) { return; }
            w.__uspapi(data.command, data.version, (returnValue, success) => {
                const source = event.source;
                if ( source === null || source === undefined ) { return; }
                try {
                    source.postMessage({
                        __uspapiReturn: { returnValue, success, callId: data.callId },
                    }, origin);
                } catch(ex) {
                }
            });
        });
    } catch(ex) {
    }

    const addUspLocator = ( ) => {
        try {
            if ( w.frames.__uspapiLocator ) { return; }
            // Theirs polls for a body every 5ms for as long as it takes; a
            // document that has finished loading without one never gets one.
            if ( doc.body === null ) {
                if ( doc.readyState === 'complete' ) { return; }
                w.setTimeout(addUspLocator, 5);
                return;
            }
            const frame = doc.createElement('iframe');
            frame.name = '__uspapiLocator';
            frame.tabIndex = -1;
            frame.setAttribute('role', 'presentation');
            frame.setAttribute('aria-hidden', 'true');
            frame.setAttribute('title', 'Blank');
            frame.style.display = 'none';
            doc.body.appendChild(frame);
        } catch(ex) {
        }
    };
    addUspLocator();

    signalConsentModes();

    // Their own order, once the state is in place: onload, then the decline
    // half, then the tags, then consent-ready a tick later.
    const announce = ( ) => {
        cookieConsent.loaded = true;
        try {
            cookieConsent.onload();
        } catch(ex) {
        }
        callback('OnLoad');
        fire('CookiebotOnLoad');
        fire('CookieConsentOnLoad');
        try {
            cookieConsent.ondecline();
        } catch(ex) {
        }
        callback('OnDecline');
        fire('CookiebotOnDecline');
        fire('CookieConsentOnDecline');
        // Theirs runs these from the accepted half and from its blocking-mode
        // queue; a tag naming only necessary is freed either way, and one
        // naming a refused category stays parked.
        cookieConsent.runScripts();
        w.setTimeout(( ) => {
            fire('CookiebotOnConsentReady');
            fire('CookieConsentOnConsentReady');
        }, 1);
        announced();
    };

    // Said at the end, once the tag has certainly been parsed, so it reports
    // what went in rather than what was known at document_start.
    const announced = ( ) => {
        // The region comes off that tag, so the cookie is settled again here.
        if ( userCountry() !== '' ) { stored = writeCookie(); }
        settleRegulations();
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' necessary=true' +
            ' denied=' + CATEGORIES.join(',') +
            ' iab=' + (hasFramework() ? framework() : 'off') +
            ' blocking=' + blockingMode() +
            ' cookie=' + (stored ? 'written' : 'refused')
        );
    };

    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', announce, { once: true });
    } else {
        w.setTimeout(announce, 0);
    }

}
