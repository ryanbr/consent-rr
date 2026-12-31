/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    ONE ENGINE, TWO PLUGINS. CookieYes's WordPress plugin (cookie-law-info
    3.x, lite/frontend/js/script.min.js) and WebToffee Cookie Consent 3.x
    (webtoffee-cookie-consent, the same path) run the same script with the
    identifiers renamed - _ckyAcceptCookies and _wccAcceptReject, the same
    reject loop, the same comma-separated record, the same runtime blocker.
    Measured against CookieYes 3.0.0, 3.2.0, 3.4.0 and 3.6.0 from the
    wordpress.org repository, and WebToffee 3.5.6 as served by a live site.

    UNLIKE THEIR HOSTED SCRIPT, THE CONFIGURATION IS THE PAGE'S. WordPress
    prints it with wp_localize_script, as an inline script just ahead of the
    file being replaced -

        var _ckyConfig = {"_categories":[...],"_bannerConfig":{...},...};

    - so the site's own categories, its own law, its expiry and the cookies
    it files under each category are all readable here. Nothing is assumed
    where the page says it.

    WHERE THE TWO DIFFER, and every one of them is written as theirs writes it:

                     CookieYes                  WebToffee
      record         cookieyes-consent, at /    wt_consent, at the site's
                                                own path, with a cookie_path
                                                pair their reader checks: a
                                                record from another path is
                                                read as no record at all
      keys           consentid consent action   consent action <slugs>
                     <slugs>                    cookie_path consentid
                                                consent_time
      law            _bannerConfig.settings.    _bannerConfig keyed GDPR and
                     applicableLaw              CCPA; theirs asks a geo
                                                endpoint when there are two
      consent under  yes - the opt-out box is   no - the same box writes
      a CCPA opt-out checked                    the opposite token
      expiry         _expiry                    _bannerConfig[law].settings
                                                .consentExpiry
      secure         never                      when _ssl is set
      event          cookieyes_consent_update   wcc_consent_update, with
                     {accepted, rejected}       {status, categories,
                                                currentLaw}, and a dataLayer
                                                push of
                                                wcc_cookie_consent_update

    THE REFUSAL is their own GDPR reject on every category: isNecessary yes,
    everything else no, action yes. Under CCPA WebToffee's own reject writes
    the categories so too, but consent yes unless the opt-out box is ticked -
    a token nothing of theirs reads under CCPA, so it is no here, the stricter
    value. CookieYes's CCPA banner has no reject, and its opt-out leaves a
    category that sells nothing at yes - here it is no, the stricter of the
    two, and it reads as refused under either law.

    THEIR CATEGORY COOKIES ARE ERASED, as their init does on every load for
    each category not at yes: each cookieID in a refused category, at the
    domain the site filed it under and host-only. WebToffee's cookieID may
    carry a *, which theirs turns into .* - so does this. Theirs expires it
    at their cookie path alone, which on a WebToffee site in a folder is
    that folder, where no tag's cookie is; / is done as well.

    GOOGLE CONSENT MODE IS THEIR SEPARATE gcm.min.js, and it stays: it reads
    the record. CookieYes prints it only for a site connected to their web
    app; a lite site has none. WebToffee's also listens for _wccBannerVisible, which theirs
    fires on every load - and a bannerVisibility of FALSE there means the
    visitor was outside the banner's regions, so it grants every category.
    It is fired here with true, so it reads the record and denies; without
    it, a region whose default the site set to granted would never be told
    otherwise.

    THE EVENTS CARRY THE RECORD in both modes. reject-unblock tells the
    page's own scripts every category is on, through the getter - their
    video-player and Maps modules release themselves through it - but
    WebToffee's GCM module turns a wcc_consent_update into a Google consent
    update, so the event saying yes would be a consent signal sent on.

    THEIR BLOCKER IS RUNTIME ONLY, and it is in the replaced file: an
    observer and a patched document.createElement that park a script whose
    src is on the site's provider list. Nothing of it runs here, and uBlock
    Origin is what blocks. Neither plugin parks a script in the markup,
    except CookieYes's own video-player and WP Go Maps modules, which hold
    their scripts as type="text/plain" and free them on getCkyConsent - so
    reject leaves them held and reject-unblock lets theirs free them.

    CookieYes 3.6 skips itself where window.cookieyes._ckyStore is already
    set, so where their file runs anyway - the scriptlet without the
    redirect - it stands down rather than raising a second banner.

    NOT DONE HERE: no banner (theirs is an inert template in the page, built
    only by the replaced file), no consent log (theirs posts to the site's
    own REST route after a choice), no geo lookup (WebToffee's asks the
    site's REST route which law applies), no consentid minted - one already
    stored is kept.

*/

// @include present.js
// @include wpconsent.js
// @include wpgmza.js

function consentRRWpLite(product, mode) {
    const w = window;
    const doc = w.document;
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    const cky = product === 'cookieyes';
    const P = cky ? {
        family: 'cookieyes-wp',
        config: '_ckyConfig',
        ns: 'cookieyes',
        prefix: '_cky',
        cookie: 'cookieyes-consent',
        style: 'cky-style-inline',
        update: 'cookieyes_consent_update',
        getter: 'getCkyConsent',
        revisit: 'revisitCkyConsent',
        lawKey: 'activeLaw',
        // Their six, the categories a fresh install creates.
        defaults: [
            'necessary', 'functional', 'analytics', 'performance',
            'advertisement', 'other',
        ],
    } : {
        family: 'webtoffee-wcc',
        config: '_wccConfig',
        ns: 'webtoffee',
        prefix: '_wcc',
        cookie: 'wt_consent',
        style: 'wcc-style-inline',
        update: 'wcc_consent_update',
        getter: 'getWccConsent',
        revisit: 'revisitWccConsent',
        lawKey: 'currentLaw',
        // The six their gcm.min.js names.
        defaults: [
            'necessary', 'functional', 'analytics', 'performance',
            'advertisement', 'others',
        ],
    };
    const NAME = P.family + '-' + mode;
    // reject-unblock stores and sends the same refusal, and tells the page's
    // own scripts every category is on.
    const reviveAll = mode === 'reject-unblock';

    const isObj = v => typeof v === 'object' && v !== null;
    const noopfn = function() {
    }.bind();

    const readCookie = name => {
        const prefix = name + '=';
        for ( const pair of String(doc.cookie || '').split(';') ) {
            let text = pair;
            while ( text.charAt(0) === ' ' ) { text = text.substring(1); }
            if ( text.indexOf(prefix) === 0 ) {
                try {
                    return decodeURIComponent(text.substring(prefix.length));
                } catch ( ex ) {
                    return text.substring(prefix.length);
                }
            }
        }
        return '';
    };

    const cookieNames = ( ) => {
        const out = [];
        for ( const pair of String(doc.cookie || '').split(';') ) {
            const at = pair.indexOf('=');
            const name = (at === -1 ? pair : pair.slice(0, at)).trim();
            if ( name !== '' && out.includes(name) === false ) { out.push(name); }
        }
        return out;
    };

    // Their pairs: comma separated, key and value either side of a colon.
    const parse = text => {
        const out = {};
        for ( const pair of String(text || '').split(',') ) {
            const at = pair.indexOf(':');
            if ( at === -1 ) { continue; }
            out[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
        }
        return out;
    };

    const start = (found, value) => {
        const standing = isObj(w[P.ns]) ? w[P.ns] : null;
        if ( standing !== null && standing.consentRR !== undefined ) { return; }
        // Their wca.js passes getCkyConsent to the WP Consent API, where an
        // unblock's every-category-on would be stored and sent as consent.
        if ( cky && reviveAll ) {
            try {
                consentRRWpConsentGuard(w);
            } catch ( ex ) {
            }
        }

        let cfg = isObj(value) ? value : null;
        if ( cfg === null ) {
            try {
                if ( isObj(w[P.config]) ) { cfg = w[P.config]; }
            } catch ( ex ) {
            }
        }
        const conf = cfg !== null ? cfg : {};
        const banner = isObj(conf._bannerConfig) ? conf._bannerConfig : {};

        /**********************************************************************/

        // The site's own categories, in the site's own order.
        const cats = [];
        if ( Array.isArray(conf._categories) ) {
            for ( const entry of conf._categories ) {
                if ( isObj(entry) === false ) { continue; }
                if ( typeof entry.slug !== 'string' || entry.slug === '' ) {
                    continue;
                }
                if ( cats.some(c => c.slug === entry.slug) ) { continue; }
                cats.push({
                    slug: entry.slug,
                    necessary: entry.isNecessary === true,
                    cookies: Array.isArray(entry.cookies) ? entry.cookies : [],
                });
            }
        }
        const fromPage = cats.length !== 0;
        if ( fromPage === false ) {
            for ( const slug of P.defaults ) {
                cats.push({
                    slug: slug, necessary: slug === 'necessary', cookies: [],
                });
            }
        }

        // The law. CookieYes keeps one; WebToffee keys its banners by law
        // and asks a geo endpoint when it has two, which is not done here:
        // GDPR where the site has it, its refusal being the plain one.
        let lawKey = 'GDPR';
        let law = 'gdpr';
        let settings = {};
        if ( cky ) {
            settings = isObj(banner.settings) ? banner.settings : {};
            law = String(settings.applicableLaw || '').toLowerCase() === 'ccpa'
                ? 'ccpa'
                : 'gdpr';
        } else {
            const keys = Object.keys(banner).filter(k => isObj(banner[k]));
            const selected = Array.isArray(conf._lawSelected)
                ? String(conf._lawSelected[0] || '')
                : '';
            if ( keys.includes('GDPR') ) {
                lawKey = 'GDPR';
            } else if ( keys.includes(selected) ) {
                lawKey = selected;
            } else if ( keys.length !== 0 ) {
                lawKey = keys[0];
            }
            const forLaw = isObj(banner[lawKey]) ? banner[lawKey] : {};
            settings = isObj(forLaw.settings) ? forLaw.settings : {};
            law = String(settings.applicableLaw || lawKey).toLowerCase();
        }

        // Under CCPA CookieYes writes consent yes for an opt-out, WebToffee
        // no. Under GDPR both write no.
        const consentToken = cky && law === 'ccpa' ? 'yes' : 'no';

        let days = Number(cky ? conf._expiry : settings.consentExpiry);
        if ( Number.isFinite(days) === false || days <= 0 ) { days = 365; }

        // WebToffee's path: / where consent is shared, otherwise the site's
        // own folder when the page is under it - their _cookiePath. Read for
        // truth, as theirs is: WordPress prints a top-level true as "1".
        // Their _cookiePath is the folder whether consent is shared or not;
        // shared, they write at / instead, and the folder is where a record
        // from before sharing was turned on still sits.
        let folder = '/';
        if ( cky === false ) {
            try {
                if ( conf._publicURL ) {
                    const pub = new URL(String(conf._publicURL), w.location.href)
                        .pathname.replace(/\/+$/, '');
                    if (
                        pub !== '' && pub !== '/' &&
                        String(w.location.pathname).indexOf(pub) === 0
                    ) {
                        folder = pub + '/';
                    }
                }
            } catch ( ex ) {
            }
        }
        const path = cky === false && !conf._enableConsentSharing ? folder : '/';

        const https = String(w.location.protocol) === 'https:';
        const secure = cky === false && Boolean(conf._ssl) && https;

        /**********************************************************************/

        const stored = parse(readCookie(P.cookie));
        // WebToffee only reads a record kept for this site's own path -
        // their isCorrectPath: any record where consent is shared, else one
        // whose cookie_path is theirs, else a pathless one where theirs is /.
        // A multisite visitor who decided on the main site has a record at /
        // that a subsite at /blog/ treats as no decision, and fires for.
        let pathRight = true;
        if ( cky === false && !conf._enableConsentSharing ) {
            const kept = stored.cookie_path;
            pathRight = typeof kept === 'string' && kept !== ''
                ? kept === path
                : path === '/';
        }
        // Theirs mints one on a first choice. One made here would be an id
        // of this repo's making in a site's consent log, so one already
        // stored is kept and nothing new is made - from a record theirs
        // would read, not another site's on the same domain. And only one
        // that leaves the record whole: it goes back into the cookie as
        // read, decoded, so a ; there ended the value before the refusal, a
        // , added pairs ahead of it, and a control character had the
        // browser drop the write.
        const consentId = pathRight && typeof stored.consentid === 'string' &&
            /[;,\u0000-\u001f\u007f]/.test(stored.consentid) === false
            ? stored.consentid
            : '';
        // CookieYes's plugin fires its update at load only from
        // _ckySetInitialState, which runs where no action is stored - a first
        // visit. Any stored value counts, as their test is truthiness.
        // WebToffee's is the same, from _wccSetInitialState, with one more
        // case of theirs: a site that renewed consent after the stored
        // consent_time shows the banner and fires it again -
        //   if (!action || preview || renew_date && renew_date > consent_time)
        // where their consent_time is null for a record without one.
        let decidedBefore = pathRight &&
            typeof stored.action === 'string' && stored.action !== '';
        if ( cky === false && decidedBefore ) {
            const renew = conf._renewConsent;
            const time = Number(stored.consent_time);
            const storedTime = typeof stored.consent_time === 'string' &&
                Number.isNaN(time) === false ? time : null;
            if ( renew && renew > storedTime ) { decidedBefore = false; }
        }

        // The record, as a Map in their key order.
        const record = new Map();
        if ( cky ) {
            record.set('consentid', consentId);
            record.set('consent', consentToken);
            record.set('action', 'yes');
            for ( const c of cats ) {
                record.set(c.slug, c.necessary ? 'yes' : 'no');
            }
        } else {
            record.set('consent', consentToken);
            record.set('action', 'yes');
            for ( const c of cats ) {
                record.set(c.slug, c.necessary ? 'yes' : 'no');
            }
            record.set('cookie_path', path);
            record.set('consentid', consentId);
            record.set('consent_time', String(Date.now()));
        }
        const compose = ( ) => Array.from(record,
            entry => entry[0] + ':' + entry[1]).join(',');

        // Every domain a stored yes could be sitting under, and host-only:
        // their _rootDomain is the site's setting, but a record from before
        // it changed, or from the other reader's side of a duplicate, could
        // shadow a refusal written to one scope alone.
        const scopes = ( ) => {
            const out = [ '' ];
            const host = String(w.location.hostname || '');
            if ( /^[0-9.]+$/.test(host) || host.indexOf('.') === -1 ) {
                return out;
            }
            const labels = host.split('.');
            for ( let at = 0; at < labels.length - 1; at += 1 ) {
                out.push(labels.slice(at).join('.'));
            }
            return out;
        };

        const text = compose();
        const expires = new Date(Date.now() + days * 86400000).toUTCString();
        for ( const domain of scopes() ) {
            try {
                doc.cookie = P.cookie + '=' + text +
                    '; expires=' + expires +
                    '; path=' + path +
                    (domain !== '' ? '; domain=' + domain : '') +
                    '; SameSite=Strict' +
                    (secure ? '; secure' : '');
            } catch ( ex ) {
            }
        }
        // Shared, the refusal is at /, and an older record at the folder -
        // an accept from before sharing was turned on - comes first in
        // document.cookie there and is the one their GCM reads. It goes.
        if ( path !== folder ) {
            for ( const domain of scopes() ) {
                try {
                    doc.cookie = P.cookie + '=; expires=Thu, 01 Jan 1970 00:00:01 GMT' +
                        '; path=' + folder +
                        (domain !== '' ? '; domain=' + domain : '');
                } catch ( ex ) {
                }
            }
        }
        // What the browser kept, not what was attempted.
        const stuck = readCookie(P.cookie) === text;

        /**********************************************************************/

        // Their _ckyRemoveDeadCookies: each listed cookie of a category not
        // at yes, at the domain it is filed under and host-only, expired.
        // Theirs expires it at their cookie path alone, which under
        // WebToffee is the site's folder - and a tag sets its cookie at /,
        // so on a site in a folder theirs erases nothing. / is done too.
        const paths = path === '/' ? [ '/' ] : [ path, '/' ];
        let erased = 0;
        const erase = ( ) => {
            const present = cookieNames();
            for ( const c of cats ) {
                if ( record.get(c.slug) === 'yes' ) { continue; }
                for ( const listed of c.cookies ) {
                    if ( isObj(listed) === false ) { continue; }
                    const id = String(listed.cookieID || '');
                    if ( id === '' ) { continue; }
                    let match = name => name === id;
                    if ( cky === false && id.includes('*') ) {
                        try {
                            const re = new RegExp(
                                '^' + id.replace('*', '.*') + '$'
                            );
                            match = name => name === id || re.test(name);
                        } catch ( ex ) {
                        }
                    }
                    for ( const name of present ) {
                        if ( name === P.cookie || match(name) === false ) {
                            continue;
                        }
                        const domains = [ String(listed.domain || ''), '' ];
                        for ( const at of paths ) {
                            for ( const domain of domains ) {
                                try {
                                    doc.cookie = name + '=' +
                                        '; expires=Thu, 01 Jan 1970 00:00:00 GMT' +
                                        '; path=' + at +
                                        (domain !== '' ? '; domain=' + domain : '');
                                } catch ( ex ) {
                                }
                            }
                        }
                        if ( cookieNames().includes(name) === false ) {
                            erased += 1;
                        }
                    }
                }
            }
        };

        /**********************************************************************/

        const accepted = cats.filter(c => record.get(c.slug) === 'yes')
            .map(c => c.slug);
        const rejected = cats.filter(c => record.get(c.slug) !== 'yes')
            .map(c => c.slug);

        // What the getter answers: the record, or every category on for
        // reject-unblock.
        const reported = slug => reviveAll || record.get(slug) === 'yes';

        let gpc = false;
        try {
            gpc = w.navigator.globalPrivacyControl === true;
        } catch ( ex ) {
        }

        const consentState = ( ) => {
            const categories = {};
            for ( const c of cats ) { categories[c.slug] = reported(c.slug); }
            const out = {};
            out[P.lawKey] = law;
            out.categories = categories;
            out.isUserActionCompleted = true;
            out.consentID = consentId;
            out.languageCode = typeof conf._language === 'string'
                ? conf._language
                : '';
            return out;
        };

        // Their object, and the store their own modules read - the page's
        // configuration, as theirs keeps it.
        const out = standing !== null ? standing : {};
        out.consentRR = { name: NAME, version: VERSION, mode: mode };
        out[P.prefix + 'Store'] = cfg !== null ? cfg : {
            _categories: cats.map(c => ({
                slug: c.slug, isNecessary: c.necessary, cookies: [],
            })),
            _providersToBlock: [],
            _bannerConfig: {},
        };
        out[P.prefix + 'ConsentStore'] = record;
        out[P.prefix + 'GetFromStore'] = key => {
            const v = record.get(String(key));
            return typeof v === 'string' ? v : '';
        };
        out[P.prefix + 'SetInStore'] = (key, v) => {
            // The decision is this resource's: a page cannot argue a refused
            // category into a yes, nor the answer back to unanswered.
            const name = String(key);
            if ( cats.some(c => c.slug === name) ) { return; }
            if ( name === 'consent' || name === 'action' ) { return; }
            record.set(name, String(v));
        };
        out[P.prefix + 'GetCookie'] = name => {
            const v = readCookie(String(name));
            return v !== '' ? v : null;
        };
        out[P.prefix + 'GetCookieMap'] = ( ) => {
            const map = {};
            for ( const name of cookieNames() ) { map[name] = readCookie(name); }
            return map;
        };
        out[P.prefix + 'SetCookie'] = noopfn;
        if ( cky === false ) {
            out._wccIsConsentGrantedForCategory = slug =>
                Boolean(slug) && reported(String(slug));
        }
        try {
            w[P.ns] = out;
            w[P.getter] = consentState;
            w[P.revisit] = noopfn;
        } catch ( ex ) {
        }

        /**********************************************************************/

        let events = 0;
        const fire = (target, name, detail, init) => {
            try {
                const options = isObj(init) ? init : {};
                options.detail = detail;
                target.dispatchEvent(new w.CustomEvent(name, options));
                events += 1;
            } catch ( ex ) {
            }
        };
        const push = entry => {
            try {
                if ( isObj(w.dataLayer) && typeof w.dataLayer.push === 'function' ) {
                    w.dataLayer.push(entry);
                }
            } catch ( ex ) {
            }
        };

        // At their time: their init runs on DOMContentLoaded, or at once
        // where the document is past loading.
        const ready = ( ) => {
            erase();
            // Their PHP prints [data-cky-tag]{visibility:hidden} for the
            // moment before their script runs, and their render takes it out
            // on every load. Left, their video-player and Maps placeholders -
            // which say what is held and offer the choice again - stay blank.
            try {
                const style = doc.getElementById(P.style);
                if ( style !== null && style.nodeName === 'STYLE' ) { style.remove(); }
            } catch ( ex ) {
            }
            const split = { accepted: accepted.slice(), rejected: rejected.slice() };
            if ( cky ) {
                if ( decidedBefore === false ) {
                    const update = ( ) => { fire(doc, P.update, split); };
                    // Their WP Go Maps module clears its cookie on this
                    // event, after setting it off the getter's yes: kept
                    // under unblock.
                    if ( reviveAll ) { consentRRWpgmzaKept(w, update); } else { update(); }
                }
            } else {
                // Theirs fires these from a choice or its initial state, never
                // for a decision already stored.
                if ( decidedBefore === false ) {
                    if ( conf._customEvents ) {
                        push({ event: 'cookie_consent_updated' });
                    }
                    fire(doc, P.update, {
                        status: 'reject',
                        categories: split,
                        currentLaw: lawKey,
                    });
                    push({
                        event: 'wcc_cookie_consent_update',
                        cookie_consent_status: 'reject',
                        cookie_consent_categories: {
                            accepted: accepted.slice(),
                            rejected: rejected.slice(),
                        },
                    });
                }
                // Theirs, on every render: at the body, bubbling, a turn later. Visible, so
                // their GCM reads the record rather than granting all.
                setTimeout(( ) => {
                    const at = doc.body || doc.documentElement;
                    fire(at, '_wccBannerVisible', {
                        bannerVisibility: true,
                        currentLaw: lawKey,
                    }, { bubbles: true, cancelable: true, composed: false });
                    say();
                }, 0);
            }
            if ( cky ) { say(); }
        };

        // Said once, after the last event, so the count is complete.
        const say = ( ) => {
            if ( typeof console === 'object' && typeof console.info === 'function' ) {
                console.info(
                    '[consent-rr] ' + NAME + ' ' + VERSION +
                    ' law=' + law +
                    ' categories=' + cats.filter(c => reported(c.slug))
                        .map(c => c.slug).join('+') +
                    ' config=' + (fromPage ? 'page' : 'absent') +
                    ' cookie=' + (stuck ? 'written' : 'refused') +
                    ' path=' + path +
                    ' consentid=' + (consentId !== '' ? 'kept' : 'none') +
                    ' erased=' + erased +
                    ' events=' + events +
                    ' gpc=' + (gpc ? 'set' : 'unset') +
                    ' banner=none log=none'
                );
            }
        };

        // Now as well, for a cookie already in the jar.
        erase();
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', ready, { once: true });
        } else {
            ready();
        }
    };

    consentRRWhenPresent(w, { globals: [ P.config ] }, start);
}
