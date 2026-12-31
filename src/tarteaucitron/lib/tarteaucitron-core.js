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

    Shared implementation for tarteaucitron-reject.js and
    tarteaucitron-reject-unblock.js.

    tarteaucitron, which is both an open-source CMP a site hosts itself and a
    paid service at tarteaucitron.io. It is everywhere on French public-sector
    and media sites.

    TWO DEPLOYMENTS, AND THEY HAND OVER DIFFERENT THINGS. Measured on
    cdntag.tarteaucitron.io/load.js?domain=...&uuid=... (1.35.0) and on a
    self-hosted build, info.gouv.fr/build/tarteaucitron.<hash>.js:

      the hosted loader is one 95KB file with the site's configuration AND its
      service list inlined - tarteaucitron.init({36 keys}) and
      tarteaucitron.job=["twitterembed"] are in the file itself. Replacing it
      takes both with it, so this resource cannot read them and works from
      their own defaults instead.

      the self-hosted build inlines neither: the PAGE calls
      tarteaucitron.init({...}) and pushes its own services afterwards. Both
      arrive after this resource has loaded, so init() merges what it is given
      the way theirs does - page values win over defaults, by hasOwnProperty -
      and job.push is live, which is also what theirs does: their own build
      replaces job.push after init.

    THEIR RECORD is one cookie, named by parameters.cookieName and defaulting
    to tarteaucitron, holding an entry per service:

        tarteaucitron=!twitterembed=false!youtube=false

    with each status one of wait, true or false - measured by driving their own
    Deny All, which leaves exactly that and tarteaucitron.state
    {twitterembed: false}. Their writer rewrites one entry at a time:

        regex = new RegExp("!" + key + "=(wait|true|false)", "g");
        cookie = tarteaucitron.cookie.read().replace(regex, "");
        value = parameters.cookieName + "=" + cookie + "!" + key + "=" + status;

    THE PER-SERVICE EVENTS GO TO THE DOCUMENT: their sendEvent builds a
    plain Event and calls document.dispatchEvent. tac.root_available is the
    exception - their load step dispatches it at the WINDOW, where their own
    glue listens for it, once the page has loaded and their root is built.
    Per service they fire
    <key>_consentModeKo on a refusal and <key>_consentModeOk on a grant, and
    those are not decoration - their own Google, Bing and Clarity glue listens
    for them:

        document.addEventListener("bingads_consentModeKo", function() {
            window.uetq.push("consent", "update", {ad_storage: "denied"});
        }, {once: true});

    so firing the Ko events is how a refusal reaches the consent-mode layer.

    NOT DONE HERE, deliberately:

      no banner          nothing is built, so there is nothing to style and no
                         external CSS to fetch.
      no reload          their respondAll sets tarteaucitron.reloadThePage when
                         a refusal revokes a service that had already launched.
                         Nothing a refusal covers launches here, so there is
                         nothing to undo and the page is left alone.
      no pro() beacon    theirs accumulates a status string and posts it to
                         logs.tarteaucitron.io/collect with the site's uuid and
                         domain, through sendBeacon. It is a report of the
                         visitor's choice to a third party, which is most of
                         the reason to replace the file.
      no accept-all      A grant for an ad or analytics service would be a
                         grant, and this repo's accept resources exist for
                         walls that withhold content. Nothing here withholds
                         anything: the reject-unblock variant below covers the
                         one thing a refusal costs a reader.

    REJECT-UNBLOCK CONSENTS TO VIDEO AND SOCIAL, AND REFUSES THE REST, which
    their own model makes a clean cut rather than a guess: every service in
    their bundle carries a type, and their own respondAll takes a type to act
    on. Measured over the 247 in 1.35.0:

        analytic 67   ads 51   api 29   video 26   support 23
        other 22      social 21   google 6   comment 2

    so video and social are consented and launched, and ads, analytic, google,
    api, support, other and comment are refused. comment is disqus and
    facebookcomment, which are a tracker wearing a comment box; api is maps,
    and their reCAPTCHA - which, with hCaptcha typed other, is the exception
    in both variants: a captcha is consented and launched (CAPTCHA below).

    HOW IT LAUNCHES ONE, which is the part that cannot be faked: a service's
    launcher is tarteaucitron.services[key].js(), and it builds its embed
    through this file's own functions -

        js: function() {
            tarteaucitron.fallback(["youtube_player"], function(x) {
                var video_id = tarteaucitron.getElemAttr(x, "videoID"), ...
            });
        }

    - so fallback, getElemAttr, getStyleSize and addScript are implemented for
    real here rather than stubbed, and their own launchers run against them.

    The registry those launchers live in is their services bundle. Where the
    page loaded it itself, it is adopted. Where it did not - the hosted loader
    fetches it from their CDN, with addInternalScript(pathToServices) - the
    unblock variant fetches that one file, which is the request the replaced
    file would have made anyway, and nothing else. A service whose type is not
    yet known is held at their wait in the meantime, and a bundle that never
    arrives leaves everything refused rather than everything open.

*/

function consentRRTarteaucitron(mode) {
    const w = window;
    const doc = w.document;
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    const NAME = 'tarteaucitron-' + mode;
    // Their own type vocabulary, and the cut this makes in it.
    // Their own DNT read, verbatim from their bundle:
    //
    //   isDNTRequested = (navigator.doNotTrack === "1" ||
    //       navigator.doNotTrack === "yes" || navigator.msDoNotTrack === "1" ||
    //       window.doNotTrack === "1")
    //
    // and what they do with it, on their own parameters.handleBrowserDNTRequest:
    //
    //   } else if ( !isResponded && isDNTRequested &&
    //       tarteaucitron.handleBrowserDNTRequest ) {
    //       tarteaucitron.cookie.create(service.key, 'false');
    //
    // a refusal per service. A refusal here is that already, but the unblock
    // resource consents to video and social - and on a page that asked them to
    // honour DNT, theirs would not. So where the page set that flag and the
    // browser sends the header, nothing but a captcha is consented to.
    const dntRequested = ( ) => {
        try {
            const nav = w.navigator;
            return nav.doNotTrack === '1' || nav.doNotTrack === 'yes' ||
                nav.msDoNotTrack === '1' || w.doNotTrack === '1';
        } catch ( ex ) {
        }
        return false;
    };
    // Read when it is needed rather than once: their own init runs after this,
    // so the flag may not be set yet when this file is evaluated.
    const honourDnt = ( ) =>
        parameters.handleBrowserDNTRequest === true && dntRequested();
    const allowedTypes = ( ) => mode === 'reject-unblock' && honourDnt() === false
        ? [ 'video', 'social' ]
        : [];
    const ALLOWED = mode === 'reject-unblock' ? [ 'video', 'social' ] : [];
    // And the exception to it, which exists because TWO OF THEIR OWN BUNDLES
    // DISAGREE. info.gouv.fr's self-hosted build types acast as "other", and
    // their CDN's tarteaucitron.services.min.js at 1.35.0 types the same key
    // "video" - so a reader's record from that page refuses acast, while the
    // registry this resource falls back to would have allowed it. Replacing a
    // site's build takes its typings with it, so the fallback must not end up
    // more permissive than the deployment it replaced. Acast is podcast
    // advertising and measurement either way. One name, named, with the
    // disagreement written down.
    const REFUSED_ANYWAY = [ 'acast' ];
    // A captcha is never refused, in either mode: their reCAPTCHA is typed
    // api and their hCaptcha other, both refused here, so a form a site
    // guards with one through them could not be sent - there is no Allow
    // button in a placeholder to click, as their banner has. By key or by
    // the name their registry gives, as the usercentrics resource does.
    const CAPTCHA = /captcha|turnstile/i;
    const BUNDLE = 'https://cdn.tarteaucitron.io/tarteaucitron.services.min.js';

    // A page's ids are named properties of the window. One element with the
    // id is what theirs adopts too; two are a collection, and an API hung on
    // that throws on the first name an element there already holds.
    const collection = v => v instanceof w.HTMLCollection;
    const standing = typeof w.tarteaucitron === 'object' && w.tarteaucitron !== null &&
        collection(w.tarteaucitron) === false
        ? w.tarteaucitron
        : null;
    if ( standing !== null && standing.consentRR !== undefined ) { return; }

    const noopfn = function() {
    }.bind();
    const noopstrfn = function() {
        return '';
    }.bind();

    // Their init defaults, from the object their own init merges in where the
    // page has not set a key. The hosted loader carries a site's answers to
    // these inside the file this replaces, so on that deployment these are
    // what is left. cookieName, the one that decides where the record goes,
    // is the default on most sites measured but not all - 7 of 15 name their
    // own - so a record of theirs already in the jar names it; see storedName.
    const DEFAULTS = {
        adblocker: false,
        hashtag: '#tarteaucitron',
        cookieName: 'tarteaucitron',
        highPrivacy: true,
        orientation: 'middle',
        bodyPosition: 'bottom',
        removeCredit: false,
        showAlertSmall: false,
        showDetailsOnClick: true,
        showIcon: true,
        iconPosition: 'BottomRight',
        cookieslist: false,
        handleBrowserDNTRequest: false,
        DenyAllCta: true,
        AcceptAllCta: true,
        moreInfoLink: true,
        privacyUrl: '',
        useExternalCss: false,
        useExternalJs: false,
        mandatory: true,
        mandatoryCta: true,
        closePopup: false,
        groupServices: false,
        serviceDefaultState: 'wait',
    };

    const parameters = standing !== null &&
        typeof standing.parameters === 'object' && standing.parameters !== null
        ? standing.parameters
        : {};
    const pageNamed =
        Object.prototype.hasOwnProperty.call(parameters, 'cookieName');
    for ( const key of Object.keys(DEFAULTS) ) {
        if ( Object.prototype.hasOwnProperty.call(parameters, key) === false ) {
            parameters[key] = DEFAULTS[key];
        }
    }

    const cookieName = ( ) => String(parameters.cookieName || 'tarteaucitron');

    // The hosted loader carries the site's cookieName inside the file this
    // replaces, so a refusal written under the default would land beside their
    // record rather than in it. Sites name it anything - tarteaucitronbnf,
    // nf_cookieconsent, "Site Ircam", cookie - so the name is not the clue;
    // the value is. A record of theirs already in the jar, a value made only
    // of their !key=status entries, says what the name is. Their default
    // record, where there is one, wins; the page's own init wins over both.
    // Their cookieDomain cannot be read back, so where a site set one this
    // writes a host-only copy beside theirs rather than over it.
    const RECORD = /^(![A-Za-z0-9_.-]+=(wait|true|false))+$/;
    const storedName = ( ) => {
        let found = '';
        for ( const pair of String(doc.cookie || '').split(';') ) {
            const at = pair.indexOf('=');
            if ( at === -1 ) { continue; }
            const name = pair.slice(0, at).trim();
            if ( name === '' ) { continue; }
            if ( RECORD.test(pair.slice(at + 1).trim()) === false ) { continue; }
            if ( name === DEFAULTS.cookieName ) { return ''; }
            if ( found === '' ) { found = name; }
        }
        return found;
    };
    if ( pageNamed === false ) {
        try {
            const found = storedName();
            if ( found !== '' ) { parameters.cookieName = found; }
        } catch ( ex ) {
        }
    }

    /**************************************************************************/

    // Their reader, which is a plain prefix match on document.cookie and
    // answers the empty string when nothing is stored.
    const readCookie = ( ) => {
        const prefix = cookieName() + '=';
        for ( const pair of String(doc.cookie || '').split(';') ) {
            let text = pair;
            while ( text.charAt(0) === ' ' ) { text = text.substring(1); }
            if ( text.indexOf(prefix) === 0 ) {
                return text.substring(prefix.length);
            }
        }
        return '';
    };

    // Their writer, entry by entry, including the rewrite of one that is
    // already there. Their expiry is two page-settable globals:
    // tarteaucitronForceExpire counted in days when
    // tarteaucitronExpireInDay is true and in hours when it is false, and
    // only honoured below their own ceilings of 365 days and 8760 hours.
    // The hosted loader sets both inside the file being replaced, so there
    // they are gone, and parameters.expireindays, where a tenant sets one,
    // or the ceiling is what is left.
    const lifetime = ( ) => {
        const DAY = 86400000;
        let inDays = true;
        try {
            if ( typeof w.tarteaucitronExpireInDay === 'boolean' ) {
                inDays = w.tarteaucitronExpireInDay;
            }
        } catch ( ex ) {
        }
        let forced = NaN;
        try {
            forced = Number(w.tarteaucitronForceExpire);
        } catch ( ex ) {
        }
        if ( Number.isFinite(forced) === false || forced <= 0 ) {
            const named = Number(parameters.expireindays);
            if ( Number.isFinite(named) && named > 0 && named < 365 ) {
                return named * DAY;
            }
            return 365 * DAY;
        }
        if ( inDays && forced < 365 ) { return forced * DAY; }
        if ( inDays === false && forced < 8760 ) { return forced * 3600000; }
        return 365 * DAY;
    };

    let wrote = 0;
    // Set at their load step: from then on each write is announced as theirs
    // announces every cookie.create.
    let onWrite = null;
    const writeCookie = (key, status) => {
        // Escaped, because the key goes into a pattern and a tenant defines
        // its own service names: an unescaped dot in "ad.player" matches any
        // character, so rewriting that entry would also wipe "adxplayer".
        // Theirs builds the same pattern unescaped; this is the one place
        // where following them would be following a bug.
        const regex = new RegExp(
            '!' + key.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') +
            '=(wait|true|false)', 'g');
        const kept = readCookie().replace(regex, '');
        const value = cookieName() + '=' + kept + '!' + key + '=' + status;
        const domain = typeof parameters.cookieDomain === 'string' &&
            parameters.cookieDomain !== ''
            ? '; domain=' + parameters.cookieDomain
            : '';
        // Their attributes too: Secure on https, and SameSite=Lax.
        let secure = '';
        try {
            secure = w.location.protocol === 'https:' ? '; Secure' : '';
        } catch ( ex ) {
        }
        try {
            doc.cookie = value + '; expires=' +
                new Date(Date.now() + lifetime()).toUTCString() +
                '; path=/' + domain + secure + '; samesite=lax';
            wrote += 1;
        } catch ( ex ) {
            return;
        }
        if ( onWrite !== null ) { onWrite(); }
    };

    /**************************************************************************/

    // Their dispatcher: a plain Event at the DOCUMENT. Their own consent-mode
    // glue listens there, so a refusal that skipped this would not reach it.
    let events = 0;
    const sendEvent = name => {
        if ( name === undefined ) { return; }
        try {
            let item;
            if ( typeof w.Event === 'function' ) {
                item = new w.Event(String(name));
            } else {
                item = doc.createEvent('Event');
                item.initEvent(String(name), true, true);
            }
            doc.dispatchEvent(item);
            events += 1;
        } catch ( ex ) {
        }
    };

    // Their consent-mode defaults, as the hosted loader pushes them: denied,
    // with their own wait_for_update. Theirs then moves on the per-service
    // events, which are fired below.
    const DENIED = {
        ad_storage: 'denied',
        analytics_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
    };
    // Each of their switches is its own, and each defaults on: a site can turn
    // Google's off and keep Bing's, as francesoir.fr does the other way round.
    const gtagOf = ( ) => function() {
        w.dataLayer = w.dataLayer || [];
        w.dataLayer.push(arguments);
    };
    const consentMode = ( ) => {
        piano();
        bing();
        if ( parameters.googleConsentMode === false ) { return; }
        try {
            w.dataLayer = w.dataLayer || [];
            // The shape matters and was measured: theirs pushes an ARGUMENTS
            // object, not an array - Object.keys "0","1","2" - which is what
            // gtag('consent', ...) leaves behind and what Tag Manager reads a
            // consent command out of. An array looks the same under indexing
            // and is not the same thing, so a denial pushed as one can be
            // passed over. Their own code defines no window.gtag, so neither
            // does this.
            const gtag = function() {
                w.dataLayer.push(arguments);
            };
            const first = {};
            for ( const key of Object.keys(DENIED) ) { first[key] = DENIED[key]; }
            first.wait_for_update = 800;
            gtag('consent', 'default', first);
            gtag('consent', 'update', DENIED);
        } catch ( ex ) {
        }
    };
    const bing = ( ) => {
        if ( parameters.bingConsentMode === false ) { return; }
        try {
            w.uetq = w.uetq || [];
            w.uetq.push('consent', 'default', { ad_storage: 'denied' });
            w.uetq.push('consent', 'update', { ad_storage: 'denied' });
        } catch ( ex ) {
        }
    };

    // Piano Analytics, which their pianoConsentMode - on unless a site turns
    // it off - tells before its SDK loads, through window.pdl. Their opt-out
    // preset, which is also what their refusal event sets; a site's essential
    // preset is the softer of the two and is not chosen here.
    const piano = ( ) => {
        if ( parameters.pianoConsentMode === false ) { return; }
        try {
            w.pdl = w.pdl && collection(w.pdl) === false ? w.pdl : {};
            w.pdl.requireConsent = 'v2';
            w.pdl.consent = {
                products: [ 'PA' ],
                defaultPreset: { PA: 'opt-out' },
            };
        } catch ( ex ) {
        }
    };

    // Their consent-mode services, whose refusal is their fallback(): each
    // pushes a denied update for its own signals. Nothing else runs a
    // fallback here - for an embed theirs builds a click-to-allow box - so
    // these are taken from their bundle by name.
    const GCM = {
        gcmanalyticsstorage: [ 'analytics_storage' ],
        gcmadstorage: [ 'ad_storage' ],
        gcmadsuserdata: [ 'ad_user_data', 'ad_personalization' ],
        gcmpersonalization: [ 'personalization_storage' ],
        gcmfunctionality: [ 'functionality_storage' ],
        gcmsecurity: [ 'security_storage' ],
    };
    const tellGcm = key => {
        if ( Object.prototype.hasOwnProperty.call(GCM, key) === false ) { return; }
        if ( parameters.googleConsentMode === false ) { return; }
        const update = {};
        for ( const name of GCM[key] ) { update[name] = 'denied'; }
        try {
            gtagOf()('consent', 'update', update);
        } catch ( ex ) {
        }
    };

    /**************************************************************************/

    // Their language, from their own list only: a forced one, then the
    // page's lang, then the browser's, then en. Their launchers paste it
    // into markup - an Amazon iframe's src - so nothing else may come back.
    // Theirs checks with indexOf on the joined list; a match on the list
    // itself is the same answer for every code in it.
    const LANGUAGES = ('ar,bg,ca,cn,cs,da,de,et,el,en,es,fi,fr,hr,hu,it,ja,' +
        'ko,lb,lt,lv,nl,no,oc,pl,pt,ro,ru,se,sk,sq,sv,tr,uk,vi,zh').split(',');
    const browserLanguage = ( ) => String(w.navigator.language || '').slice(0, 2);
    const getLanguage = ( ) => {
        const forced = w.tarteaucitronForceLanguage;
        if ( LANGUAGES.indexOf(forced) !== -1 ) { return forced; }
        const named = String(doc.documentElement.getAttribute('lang') || '').slice(0, 2);
        if ( LANGUAGES.indexOf(named) !== -1 ) { return named; }
        const browser = browserLanguage();
        return LANGUAGES.indexOf(browser) !== -1 ? browser : 'en';
    };

    // Their locale: eight they name, en_US for the rest. Their Facebook
    // launchers load connect.facebook.net/<locale>/sdk.js with it.
    const LOCALES = {
        fr: 'fr_FR', en: 'en_US', de: 'de_DE', es: 'es_ES',
        it: 'it_IT', pt: 'pt_PT', nl: 'nl_NL', el: 'el_EL',
    };
    const getLocale = ( ) => LOCALES[browserLanguage()] || 'en_US';

    // Their own HTML escape, all five characters. Their launchers paste what
    // getElemAttr returns into markup - '<iframe title="' + title + '"' -
    // and hand it to fallback, which assigns it to innerHTML, so a value
    // returned unescaped is markup the page's author never wrote: a
    // data-title of x" onload="... is an event handler.
    const fixSelfXSS = html => String(html)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    // Their own element reader, which a launcher uses for every attribute it
    // builds an embed from, and as theirs: data-<name> first, then <name>, an
    // empty one passed over; a url that is not a url refused; srcdoc read
    // only from the plain attribute, never data-srcdoc; and every value
    // escaped on the way out.
    const getElemAttr = (elem, attr) => {
        try {
            const name = String(attr);
            let value = elem.getAttribute('data-' + name) ||
                elem.getAttribute(name) ||
                elem.getAttribute(name.indexOf('data-') === 0 ? name.slice(5) : name);
            if ( name === 'url' || name === 'data-url' || name === 'data-src' ) {
                if ( /^https?:\/\/[^\s]+$/.test(value) === false ) { return ''; }
            }
            if ( name === 'srcdoc' || name === 'data-srcdoc' ) {
                value = elem.getAttribute('srcdoc');
            }
            if ( typeof value === 'string' ) { return fixSelfXSS(value); }
        } catch ( ex ) {
        }
        return '';
    };

    // Their size reader: a bare number becomes pixels, a unit is kept, and
    // nothing becomes auto.
    const UNITS = /^[0-9]+(\.[0-9]+)?(px|%|em|rem|vh|vw|vmin|vmax|ch|ex|pt|pc|cm|mm|in|q)$/i;
    const getStyleSize = value => {
        if ( value === null || value === undefined ) { return 'auto'; }
        const text = String(value).trim();
        if ( text === '' ) { return 'auto'; }
        if ( UNITS.test(text) ) { return text; }
        if ( /^[0-9]+(\.[0-9]+)?$/.test(text) ) { return text + 'px'; }
        return 'auto';
    };

    // Their own fallback, which is how every launcher reaches its elements.
    // Implemented rather than stubbed, because a stub here means an embed that
    // is consented to and still does not appear.
    const fallback = (matchClass, content, noInner) => {
        if ( Array.isArray(matchClass) === false ) { return; }
        const selector = matchClass.map(name => '.' + name).join(', ');
        let elems = [];
        try {
            elems = doc.querySelectorAll(selector);
        } catch ( ex ) {
            return;
        }
        for ( const elem of elems ) {
            const width = getElemAttr(elem, 'width');
            const height = getElemAttr(elem, 'height');
            if ( width !== '' ) { elem.style.width = getStyleSize(width); }
            if ( height !== '' ) { elem.style.height = getStyleSize(height); }
            if ( typeof content === 'function' ) {
                if ( noInner === true ) {
                    content(elem);
                } else {
                    elem.innerHTML = content(elem);
                }
            } else {
                elem.innerHTML = content;
            }
        }
    };

    // Their script loader. A launcher that pulls a platform's own widget code
    // goes through this, and uBlock Origin decides what it is allowed to
    // fetch - as it would have either way.
    const addScript = (url, id, callback, execute, attrName, attrVal) => {
        // Theirs reads execute === false as "do not load it, but call the
        // callback anyway", and a launcher uses that to run its own work
        // without a fetch. Dropping the callback there would leave an embed
        // that was consented to unbuilt.
        if ( execute === false ) {
            if ( typeof callback === 'function' ) {
                try {
                    callback();
                } catch ( ex ) {
                }
            }
            return;
        }
        if ( typeof url !== 'string' || url === '' ) { return; }
        try {
            const node = doc.createElement('script');
            node.async = true;
            node.src = url;
            if ( typeof id === 'string' && id !== '' ) { node.id = id; }
            if ( typeof attrName === 'string' && attrName !== '' ) {
                node.setAttribute(attrName, String(attrVal));
            }
            if ( typeof callback === 'function' ) {
                node.onload = callback;
            }
            const head = doc.getElementsByTagName('head')[0] ||
                doc.documentElement;
            if ( head !== null ) { head.appendChild(node); }
        } catch ( ex ) {
        }
    };

    const state = standing !== null && typeof standing.state === 'object' &&
        standing.state !== null
        ? standing.state
        : {};
    const launch = {};
    const services = standing !== null && typeof standing.services === 'object' &&
        standing.services !== null
        ? standing.services
        : {};

    // A service a page declares that their services bundle would have defined.
    // Theirs is read for .key, .type and .name by code that walks the job list,
    // so an answer goes up rather than a hole - and never a .js() that would
    // launch anything.
    const describe = key => {
        if ( typeof services[key] === 'object' && services[key] !== null ) {
            return services[key];
        }
        services[key] = {
            key: key,
            // NOT a type. Inventing one here - 'other' was the first attempt -
            // makes this record indistinguishable from a real definition, so
            // a registry arriving later could never move the decision unless
            // it happened to assign over the top. Empty means not known, and
            // not known stays refused.
            type: '',
            name: key,
            needConsent: true,
            cookies: [],
            js: noopfn,
            fallback: noopfn,
        };
        return services[key];
    };

    const named = name => {
        const key = typeof name === 'string'
            ? name
            : (name !== null && typeof name === 'object' &&
                typeof name.key === 'string' ? name.key : '');
        if ( key === '' || /^[A-Za-z0-9_.-]+$/.test(key) === false ) { return ''; }
        return key;
    };

    // One service refused: the record, their state, and the event their own
    // consent-mode glue is listening for.
    let refused = 0;
    const refuse = name => {
        const key = named(name);
        if ( key === '' ) { return; }
        describe(key);
        if ( state[key] === false ) { return; }
        state[key] = false;
        launch[key] = false;
        writeCookie(key, 'false');
        sendEvent(key + '_consentModeKo');
        tellGcm(key);
        refused += 1;
    };

    // One service consented to and started, through its own launcher.
    //
    // Started once the page has loaded, and not before - theirs does the same:
    // their init hangs everything off the window's load event, and only there
    // walks the job list and replaces job.push. A launcher reaches its
    // placeholders through fallback, one querySelectorAll, so one run from
    // <head> - a job pushed there, or the registry arriving mid-parse - found
    // no player div and the video never appeared. The decision itself, the
    // cookie and the event go in at once, as before.
    let allowed = 0;
    let launched = 0;
    let booted = false;
    const start = key => {
        const service = services[key];
        if ( service === undefined || typeof service.js !== 'function' ) {
            return false;
        }
        try {
            service.js();
            launched += 1;
            return true;
        } catch ( ex ) {
        }
        return false;
    };
    const waiting = [];
    const startWaiting = ( ) => {
        let late = 0;
        for ( const key of waiting.splice(0) ) {
            if ( start(key) ) { late += 1; }
        }
        // The boot line went out before these ran, so it says launched=0.
        if ( late === 0 || booted === false ) { return; }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info('[consent-rr] ' + NAME + ' ' + VERSION +
            ' launched=' + late + ' deferred');
    };
    const loaded = ( ) => {
        try {
            return doc.readyState === 'complete';
        } catch ( ex ) {
        }
        return true;
    };
    const allow = key => {
        if ( state[key] === true ) { return; }
        state[key] = true;
        launch[key] = true;
        writeCookie(key, 'true');
        sendEvent(key + '_consentModeOk');
        allowed += 1;
        if ( loaded() ) {
            start(key);
            return;
        }
        if ( waiting.length === 0 ) {
            try {
                w.addEventListener('load', startWaiting, { once: true });
            } catch ( ex ) {
                start(key);
                return;
            }
        }
        waiting.push(key);
    };

    // A service whose type is not known yet, because their registry has not
    // arrived. Held at their own undecided status, wait, with no event, until
    // it answers or fails - then decided once. Refusing it in the meantime
    // told a page youtube_consentModeKo and then youtube_consentModeOk a
    // moment later - for every service a hosted page pushes itself, since
    // there the registry is never in place first. A registry that fails leaves everything held refused. One
    // still unknown after it answered - a site's own service - stays listed,
    // refused, and is reconsidered if the site defines it later.
    const pending = [];
    const held = [];
    let answered = false;
    const hold = key => {
        describe(key);
        if ( held.indexOf(key) !== -1 ) { return; }
        held.push(key);
        writeCookie(key, 'wait');
    };
    const unhold = key => {
        const at = held.indexOf(key);
        if ( at !== -1 ) { held.splice(at, 1); }
    };

    // Their <key>_added, fired at the document for every service their load
    // step processes - their own glue waits on googleads_added. Held until
    // that step, since nothing can be listening at document_start, and fired
    // at once for a service that arrives after it.
    const added = [];
    let landed = false;
    const noteAdded = key => {
        if ( added.indexOf(key) !== -1 ) { return; }
        added.push(key);
        if ( landed ) { sendEvent(key + '_added'); }
    };

    const typeOf = key => {
        const service = services[key];
        return service !== undefined && typeof service.type === 'string'
            ? service.type
            : '';
    };

    // Whether a service of a known type is allowed. One predicate for both
    // paths, because the reconsider path once checked the type alone - and a
    // service pushed before the registry arrived, which is the usual order
    // with the site's own build replaced, then got past REFUSED_ANYWAY.
    const isCaptcha = key => {
        if ( CAPTCHA.test(key) ) { return true; }
        const service = services[key];
        return service !== undefined && typeof service.name === 'string' &&
            CAPTCHA.test(service.name);
    };
    const grants = (key, type) =>
        (isCaptcha(key) || allowedTypes().indexOf(type) !== -1) &&
        REFUSED_ANYWAY.indexOf(key) === -1;

    // A page's own setConsent(key, false), which no refusal after it reverses:
    // their respondAll, which a site's own Refuse all link calls, comes back
    // through decide. A yes from the page - setConsent(key, true) or
    // respondAll(true) - takes it off, and is then answered by type.
    const final = [];
    const unfinal = key => {
        const at = final.indexOf(key);
        if ( at !== -1 ) { final.splice(at, 1); }
    };
    const decide = name => {
        const key = named(name);
        if ( key === '' ) { return; }
        noteAdded(key);
        if ( final.indexOf(key) !== -1 ) {
            refuse(key);
            return;
        }
        const allowed = allowedTypes();
        if ( allowed.length === 0 && isCaptcha(key) === false ) {
            refuse(key);
            return;
        }
        const type = typeOf(key);
        if ( type === '' ) {
            if ( pending.indexOf(key) === -1 ) { pending.push(key); }
            // Refused by name whatever their registry says, so nothing to
            // wait for.
            const known = REFUSED_ANYWAY.indexOf(key) !== -1 ||
                Object.prototype.hasOwnProperty.call(GCM, key);
            if ( answered || known ) {
                refuse(key);
                return;
            }
            hold(key);
            return;
        }
        if ( grants(key, type) ) {
            allow(key);
            return;
        }
        refuse(key);
    };

    // Their registry, from the same url their own loader builds - cdn, the
    // file, minified. Asked for once, and only where something is waiting on
    // it. Everything stays refused until it answers.
    let asked = false;
    const reconsider = ( ) => {
        for ( const key of pending.slice() ) {
            const type = typeOf(key);
            if ( type === '' ) { continue; }
            pending.splice(pending.indexOf(key), 1);
            unhold(key);
            if ( grants(key, type) ) {
                allow(key);
            } else {
                refuse(key);
            }
        }
        if ( answered === false ) { return; }
        for ( const key of held.slice() ) {
            unhold(key);
            refuse(key);
        }
    };
    const answer = ( ) => {
        answered = true;
        reconsider();
    };
    const fetchRegistry = ( ) => {
        // pending is only filled where a type was allowed to matter - under
        // reject, only by a captcha pushed before the registry it launches
        // from. One condition, in one place.
        if ( asked || pending.length === 0 ) { return; }
        asked = true;
        // Not through addScript, which is theirs and wires onload alone: a
        // registry that fails has to settle what it held. And sent without
        // the page's address - a static file needs no referrer, and this
        // request is this resource's, not one a launcher makes.
        try {
            const node = doc.createElement('script');
            node.async = true;
            node.id = 'tarteaucitronServices';
            node.setAttribute('referrerpolicy', 'no-referrer');
            node.onload = answer;
            node.onerror = answer;
            node.src = BUNDLE;
            const head = doc.getElementsByTagName('head')[0] ||
                doc.documentElement;
            head.appendChild(node);
        } catch ( ex ) {
            answer();
        }
    };

    // Their job list, which is a live pushable in their own build too: theirs
    // replaces job.push after init so a service declared later is handled as
    // it arrives. Whatever is already in it stays listed, as in theirs, and
    // is decided when init settles. A name already listed is skipped, as
    // their own push skips it:
    //
    //   if (tarteaucitron.job.indexOf(id) === -1) {
    //       Array.prototype.push.call(this, id); ...
    const job = Array.isArray(standing !== null ? standing.job : null)
        ? standing.job
        : [];
    const queued = job.slice();
    // Theirs hangs nothing extra off the array - it is a plain
    //   tarteaucitron.job.push = function (id) { ...
    //       Array.prototype.push.call(this, id); ... }
    // with no _push beside it - so the native push is held in a closure here
    // rather than as a property the page would see on its own array.
    const nativePush = Array.prototype.push;
    job.push = function() {
        for ( const name of arguments ) {
            if ( job.indexOf(name) !== -1 ) { continue; }
            nativePush.call(job, name);
            decide(name);
        }
        fetchRegistry();
        return job.length;
    };

    /**************************************************************************/

    // Their text. No banner is built, so nothing here is shown - but their own
    // code reads lang.reload and the rest while labelling what it builds, and a
    // page can read any of about a hundred keys. An empty string for anything
    // asked for is an answer; a missing object is a throw.
    const lang = ( ) => {
        const strings = { close: '', reload: '', middleBarHead: '' };
        if ( typeof w.Proxy !== 'function' ) { return strings; }
        return new w.Proxy(strings, {
            get: (target, key) => {
                if ( typeof key !== 'string' ) { return target[key]; }
                // Reflect.has, not hasOwnProperty: answering '' for
                // toString or hasOwnProperty would hand a caller a string
                // where it called a function.
                if ( Reflect.has(target, key) ) { return target[key]; }
                return '';
            },
        });
    };

    const userInterface = {
        // Their own respondAll, which is what their buttons call, and which
        // takes a type to act on only - so a page asking for one gets that
        // one. What a type is answered with is this resource's decision, not
        // the caller's: a page cannot argue an ad service into a yes.
        respondAll: (status, type) => {
            for ( const name of job.slice() ) {
                const service = describe(name);
                if ( type !== undefined && type !== '' &&
                    service.type !== type ) {
                    continue;
                }
                if ( status === true ) { unfinal(named(name)); }
                decide(name);
            }
        },
        respond: noopfn,
        openPanel: noopfn,
        closePanel: noopfn,
        openAlert: noopfn,
        closeAlert: noopfn,
        toggle: noopfn,
        toggleCookiesList: noopfn,
        addClass: noopfn,
        removeClass: noopfn,
        color: noopfn,
        css: noopfn,
        order: noopfn,
        focusTrap: noopfn,
        jsSizing: noopfn,
        cleanUrl: noopstrfn,
        taclayoutPending: noopfn,
    };

    // Their own surface, by the names their 1.35.0 build carries. The ones a
    // page or their own glue calls answer; the rest are inert rather than
    // absent, because an absent one throws at the caller's own call site.
    const api = {
        version: VERSION,
        parameters: parameters,
        state: state,
        launch: launch,
        services: services,
        job: job,
        // The page's own service configuration - a launcher reads its ids and
        // handles out of here, so whatever is there stays.
        user: standing !== null && typeof standing.user === 'object' &&
            standing.user !== null ? standing.user : {},
        lang: lang(),
        // Theirs starts as two no-ops a page fills in; calling one of them
        // must not throw.
        events: standing !== null && typeof standing.events === 'object' &&
            standing.events !== null
            ? standing.events
            : { init: noopfn, load: noopfn },
        cookie: {
            read: readCookie,
            create: (key, status) => { writeCookie(key, String(status)); },
            purge: noopfn,
            owner: {},
            checkCount: noopfn,
            crossIndexOf: noopfn,
            number: ( ) => 0,
            beautify: noopfn,
        },
        userInterface: userInterface,
        sendEvent: sendEvent,
        // A no from the page stands until the page says yes: off the waiting
        // list too, or their registry landing afterwards would answer it with
        // a yes.
        setConsent: (id, status) => {
            if ( status !== false ) {
                if ( status === true ) { unfinal(named(id)); }
                decide(id);
                return;
            }
            const key = named(id);
            if ( key !== '' && final.indexOf(key) === -1 ) { final.push(key); }
            unhold(key);
            const at = pending.indexOf(key);
            if ( at !== -1 ) { pending.splice(at, 1); }
            refuse(id);
        },
        // Reporting. Theirs posts the visitor's choice to
        // logs.tarteaucitron.io/collect; these keep the shape and send nothing.
        pro: noopfn,
        proPing: noopfn,
        proTemp: '',
        proTimer: 0,
        uuid: '',
        domain: '',
        cdn: '',
        // Theirs sets this where a refusal revokes something already launched.
        // Nothing launches here, so nothing has to be undone.
        reloadThePage: false,
        init: given => {
            if ( given !== null && typeof given === 'object' ) {
                for ( const key of Object.keys(given) ) {
                    parameters[key] = given[key];
                }
                for ( const key of Object.keys(DEFAULTS) ) {
                    if ( Object.prototype.hasOwnProperty.call(
                        parameters, key) === false ) {
                        parameters[key] = DEFAULTS[key];
                    }
                }
                // Theirs copies these onto the object inside init, which is
                // the only place a page can see them change.
                out.handleBrowserDNTRequest =
                    parameters.handleBrowserDNTRequest === true;
                out.highPrivacy = parameters.highPrivacy !== false;
                out.hashtag = String(parameters.hashtag || '');
                out.orientation = String(parameters.orientation || 'middle');
            }
            settle();
            // Theirs ends every init() with events.init(). The boot pass has
            // called it once already, before a self-hosted page - which sets
            // the hook and then calls init - could have set anything.
            hook('init');
        },
        load: noopfn,
        launchGlobal: noopfn,
        // A site's own service, which on a self-hosted deployment is defined
        // by the site's own file - and that can land after this one. So a
        // definition arriving here is reconsidered: a custom video service
        // should not stay refused just because it was late.
        addService: (key, definition) => {
            if ( typeof key !== 'string' ) { return; }
            if ( definition !== null && typeof definition === 'object' ) {
                services[key] = definition;
            }
            describe(key);
            reconsider();
        },
        AddOrUpdate: noopfn,
        addScript: addScript,
        addInternalScript: (url, id, callback, execute, attrName, attrVal) => {
            addScript(url, id, callback, execute, attrName, attrVal);
        },
        makeAsync: { init: noopfn, open: noopfn, write: noopfn, close: noopfn },
        // Their engage builds the "click to allow" box over an embed. No UI
        // is built here: a refused embed is left as the page wrote it.
        engage: noopstrfn,
        fallback: fallback,
        extend: (a, b) => {
            const out = {};
            for ( const key of Object.keys(a || {}) ) { out[key] = a[key]; }
            for ( const key of Object.keys(b || {}) ) { out[key] = b[key]; }
            return out;
        },
        dynamicJobPush: names => {
            if ( Array.isArray(names) === false ) { return; }
            for ( const name of names ) { job.push(name); }
        },
        addServicesBundle: fetchRegistry,
        triggerJobsAfterAjaxCall: noopfn,
        initEvents: { loadEvent: noopfn, clickEvent: noopfn },
        isAjax: false,
        idprocessed: [],
        added: {},
        highPrivacy: true,
        orientation: 'middle',
        hashtag: '',
        customCloserId: '',
        // Theirs is a boolean taken from their parameters -
        // tarteaucitron.handleBrowserDNTRequest =
        //     tarteaucitron.parameters.handleBrowserDNTRequest - so a page
        // reading it must not find a function here, which is always truthy.
        handleBrowserDNTRequest: parameters.handleBrowserDNTRequest === true,
        checkIfExist: id => doc.getElementById(String(id)) !== null,
        cleanArray: array => (Array.isArray(array) ? array.slice() : []),
        addClickEventToId: noopfn,
        addClickEventToElement: noopfn,
        getElemAttr: getElemAttr,
        // Theirs: the attribute a page sized the embed with, else its box.
        // A rendered size is 0 for the empty placeholder a launcher fills.
        getElemWidth: elem => getElemAttr(elem, 'width') || elem.clientWidth,
        getElemHeight: elem => getElemAttr(elem, 'height') || elem.clientHeight,
        getStyleSize: getStyleSize,
        getLanguage: getLanguage,
        getLocale: getLocale,
        fixSelfXSS: fixSelfXSS,
        reloadThePageFn: noopfn,
        consentRR: { name: NAME, version: VERSION },
    };

    // Everything the page already put there stays: a site's own init() may
    // have landed first, and their events object is the page's own hooks.
    const out = standing !== null ? standing : {};
    for ( const key of Object.keys(api) ) { out[key] = api[key]; }
    // A page that ASSIGNS a job list rather than pushing to one would replace
    // the live list with a plain array, and nothing would be decided at all -
    // silently. Their own build is exposed to the same thing, since it also
    // replaces job.push after init. An assignment is fed through instead.
    //
    // Their own README's line for every service assigns the list TO ITSELF:
    //
    //   (tarteaucitron.job = tarteaucitron.job || []).push('youtube');
    //
    // and feeding the live list through its own push walked a list that grew
    // as it was walked - 1.3GB and a RangeError on a page's second service,
    // and every push after it throwing. job.push now skips a name already
    // listed, as theirs does, so walking the list through it adds nothing
    // and ends.
    try {
        Object.defineProperty(out, 'job', {
            configurable: true,
            get: ( ) => job,
            set: value => {
                if ( Array.isArray(value) === false ) { return; }
                for ( const name of value ) { job.push(name); }
            },
        });
    } catch ( ex ) {
    }
    w.tarteaucitron = out;

    /**************************************************************************/

    // Their own root element, empty and hidden, put up at their load step
    // where the body exists. No banner is built here, but
    // tac.root_available means "the markup is there to reach" and pages hook
    // it to put their own button inside the root - so firing it with nothing
    // under #tarteaucitronRoot throws inside the page's own handler. One
    // empty container is not a banner, and it keeps the event honest.
    const addRoot = ( ) => {
        try {
            if ( doc.getElementById('tarteaucitronRoot') !== null ) { return; }
            if ( doc.body === null ) { return; }
            const root = doc.createElement('div');
            root.id = 'tarteaucitronRoot';
            root.style.display = 'none';
            doc.body.appendChild(root);
        } catch ( ex ) {
        }
    };

    const hook = name => {
        const fn = out.events !== null && typeof out.events === 'object'
            ? out.events[name]
            : null;
        if ( typeof fn !== 'function' ) { return; }
        try {
            fn();
        } catch ( ex ) {
        }
    };

    // Their load step, at the window's load event or at once where the page
    // has already loaded: the root goes in, tac.root_available goes to the
    // WINDOW, then each service's _added. Their dataLayer option reports what
    // was authorised a little after, and only where something was.
    const report = ( ) => {
        if ( parameters.dataLayer !== true ) { return; }
        const authorised = job.filter(key => state[key] === true);
        if ( authorised.length === 0 ) { return; }
        try {
            w.dataLayer = w.dataLayer || [];
            w.dataLayer.push({
                event: 'tac_consent_update',
                tacAuthorizedVendors: authorised,
            });
        } catch ( ex ) {
        }
    };
    // Their tac.consent_updated, which their dataLayer option also reports on.
    // The writes made at document_start are announced once, here, where a
    // page can hear it; each one after is announced as it happens.
    const updated = ( ) => {
        sendEvent('tac.consent_updated');
        report();
    };
    const atLoad = ( ) => {
        if ( landed ) { return; }
        landed = true;
        addRoot();
        try {
            w.dispatchEvent(new w.Event('tac.root_available'));
            events += 1;
        } catch ( ex ) {
        }
        for ( const key of added ) { sendEvent(key + '_added'); }
        if ( wrote !== 0 ) { sendEvent('tac.consent_updated'); }
        onWrite = updated;
        try {
            w.setTimeout(report, 200);
        } catch ( ex ) {
        }
        hook('load');
    };

    // The signals first, so a consent-mode update for a refused service
    // lands after the default rather than before it.
    let signalled = false;
    let settled = false;
    const settle = ( ) => {
        if ( signalled === false ) {
            signalled = true;
            consentMode();
        }
        for ( const name of queued ) { decide(name); }
        queued.length = 0;
        fetchRegistry();
        if ( settled ) { return; }
        settled = true;
        hook('init');
        if ( loaded() ) {
            atLoad();
            return;
        }
        try {
            w.addEventListener('load', atLoad, { once: true });
        } catch ( ex ) {
            atLoad();
        }
    };

    settle();

    // Said once, at the end, so it reports what actually went in.
    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' refused=' + refused +
            ' allowed=' + allowed +
            ' launched=' + launched +
            // The mode's types, not the ones their do-not-track switch may
            // take away: this line is said at boot and their own init runs
            // after it, so the switch is not knowable here.
            (ALLOWED.length !== 0 ? ' types=' + ALLOWED.join('+') : '') +
            (pending.length !== 0 ? ' pending=' + pending.length : '') +
            ' cookie=' + (wrote !== 0 ? cookieName() : 'none') +
            ' entries=' + wrote +
            ' events=' + events +
            ' banner=none reload=no beacon=none'
        );
    }
    booted = true;
}
