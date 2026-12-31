/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    WebToffee's GDPR Cookie Consent for WordPress, the one that does block
    scripts - plugin slug webtoffee-gdpr-cookie-consent, and the same file
    name under the older cookie-law-info slug:

        /public/js/cookie-law-info-public.js?ver=2.5.3

    The legacy single-file version of this plugin has its own resource here,
    cookielawinfo-reject.js; that one has no blocking, no categories and no
    api. This one has all three. Theirs ships unminified, so everything below
    was read rather than inferred.

    THEIR OWN REFUSAL, which is what this writes, verbatim from their file:

        reject_close: function() {
            this.hidePopupOverlay();
            for ( var k in Cli_Data.nn_cookie_ids ) {
                CLI_Cookie.erase(Cli_Data.nn_cookie_ids[k]);
            }
            CLI_Cookie.set(CLI_ACCEPT_COOKIE_NAME, 'no',
                CLI_ACCEPT_COOKIE_EXPIRE);
            ...
            this.generate_user_preference_cookie();
            CLI.generateConsent();
        }

    so a refusal ERASES rather than setting to no - the cookies nn_cookie_ids
    names, which on a live payload is the site's cookie table, less any the
    site filed under a necessary category (see below) - and then writes three
    records of its own:

      viewed_cookie_policy      'no', their CLI_ACCEPT_COOKIE_NAME
      cli_user_preference       <lang>-cli-no-<id>-no-<id>-no..., their own
                                join of the checkbox states
      CookieLawInfoConsent      base64 of JSON, their CLI_PREFERNCE_COOKIE:
                                {"ver":<consentVersion>,"<cat>":"false",...}
                                with the keys taken from their checkboxes'
                                data-id minus the "checkbox-" prefix, and the
                                values as the STRINGS true and false

    THEIR COOKIE WRITER, attribute for attribute:

        secure = Boolean(Cli_Data.secure_cookies) ? ";secure" : "";
        domain = Cli_Data.cookieDomain !== '' ? ";domain=" + ... : '';
        document.cookie = name+"="+value+secure+expires+domain+";path=/";

    and their erase is set(name, "", -10), which their own eraseCookie turns
    into an expiry across their host scopes.

    EVERYTHING COMES FROM THE PAGE. Their script reads a Cli_Data object and
    four consts the page prints above it:

        CLI_ACCEPT_COOKIE_NAME      'viewed_cookie_policy'
        CLI_PREFERNCE_COOKIE        'CookieLawInfoConsent'
        CLI_ACCEPT_COOKIE_EXPIRE    365
        CLI_COOKIEBAR_AS_POPUP      false

    each read as typeof X !== 'undefined' ? X : <default>, so the defaults
    above are theirs as well.

    THEIR BANNER IS SERVER-RENDERED. There is no cli_show_cookiebar here and
    no prepend anywhere in the file: the markup is printed into the page by
    PHP and this script only wires it. So the markup has to be taken out, the
    way the legacy resource does it - the bar, the show-again tab, their
    settings popup and its overlay.

    THEIR BLOCKING, by their own contract:

        script[data-cli-class="cli-blocker-script"]
        data-cli-src, data-cli-script-type, data-cli-label,
        data-cli-placeholder, data-cli-element-position, data-cli-block,
        data-cli-block-if-ccpa-optout

    with non-script elements carrying the same data-cli-class and released by
    their renderSrcElement. A refusal leaves it parked, which is the point
    of it - all but what their own refusal runs, a script of a strictly
    necessary category marked data-cli-block="false" - and
    webtoffee-reject-unblock.js releases all of it the way their own
    insertScript does, one at a time, chained on load.

    NOTHING IS LOGGED. Their saveLog posts the whole cookie jar to
    Cli_Data.ajax_url when their logging_on is set. Nothing here posts
    anywhere.

*/

// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/present.js
// @include ../../shared/lib/scheme.js

// Their Cli_Data is printed inline just above their script, so a $redirect=
// install finds it there; a +js() one runs at document_start, ahead of it,
// and waits for the page to assign it - a refusal decided without it erases
// nothing, records only necessary, and stands a later, informed copy down.
function consentRRWebToffee(mode) {
    'use strict';
    consentRRWhenPresent(window, { globals: [ 'Cli_Data' ] }, ( ) => {
        consentRRWebToffeeInstall(mode);
    });
}

function consentRRWebToffeeInstall(mode) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = 'webtoffee-' + mode;
    const VERSION = '@@VERSION@@';
    const unblockAll = mode === 'reject-unblock';

    // Once per page. A second copy - their tag printed twice, or a redirect
    // and a +js() both - would tell cli_consent_update again and put up a
    // second watcher beside the first, which already watches for the life of
    // the page. Marked on their own CLI, as the API this puts there; a page
    // element with id="CLI" carries no mark, so it does not count.
    let there = null;
    try {
        there = w.CLI;
    } catch ( ex ) {
    }
    if ( there !== null && typeof there === 'object' &&
        there.consentRR !== undefined ) {
        try {
            w.console.info('[consent-rr] ' + NAME + ' ' + VERSION +
                ' kept=' + String(there.consentRR));
        } catch ( ex ) {
        }
        return;
    }

    // Their own defaults for the four consts a page prints above their script.
    const named = (name, fallback) => {
        try {
            const given = w[name];
            return given === undefined ? fallback : given;
        } catch ( ex ) {
        }
        return fallback;
    };
    const ACCEPT_COOKIE = String(
        named('CLI_ACCEPT_COOKIE_NAME', 'viewed_cookie_policy')
    );
    const PREFERENCE_COOKIE = String(
        named('CLI_PREFERNCE_COOKIE', 'CookieLawInfoConsent')
    );
    const EXPIRE_DAYS = Number(named('CLI_ACCEPT_COOKIE_EXPIRE', 365)) || 365;
    // Theirs assigns all four as globals at the top of its file, and their
    // own cookie-law-info-ccpa.js reads CLI_PREFERNCE_COOKIE and
    // CLI_ACCEPT_COOKIE_EXPIRE by name: without them it throws before its
    // opt-out link is wired. A value the page printed is kept, as theirs
    // keeps it.
    for ( const [ name, value ] of [
        [ 'CLI_ACCEPT_COOKIE_NAME', ACCEPT_COOKIE ],
        [ 'CLI_PREFERNCE_COOKIE', PREFERENCE_COOKIE ],
        [ 'CLI_ACCEPT_COOKIE_EXPIRE', named('CLI_ACCEPT_COOKIE_EXPIRE', 365) ],
        [ 'CLI_COOKIEBAR_AS_POPUP', named('CLI_COOKIEBAR_AS_POPUP', false) ],
    ] ) {
        try {
            if ( w[name] === undefined ) { w[name] = value; }
        } catch ( ex ) {
        }
    }

    const data = ( ) => {
        const given = w.Cli_Data;
        return given !== null && typeof given === 'object' ? given : {};
    };
    const field = (name, fallback) => {
        const value = data()[name];
        return value === undefined ? fallback : value;
    };

    // Their own UI, every piece of it. The class selectors are their
    // overlays, which the sweep leaves to their CCPA confirmation.
    const UI = [
        '#cookie-law-info-bar',
        '#cookie-law-info-again',
        '#cliSettingsPopup',
        '.cli-modal-backdrop',
        '.cli-settings-overlay',
    ];

    let erased = 0;
    let written = 0;
    let removed = 0;
    let freed = 0;
    let parked = 0;

    /**************************************************************************/

    // Their CLI_Cookie.set, attribute for attribute.
    const setCookie = (name, value, days) => {
        const secure = Boolean(field('secure_cookies', false)) ? ';secure' : '';
        const domain = String(field('cookieDomain', '')) !== ''
            ? ';domain=' + field('cookieDomain', '')
            : '';
        const date = new Date();
        date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000);
        const expires = ';expires=' + date.toGMTString();
        try {
            doc.cookie = name + '=' + value + secure + expires + domain +
                ';path=/';
            return true;
        } catch ( ex ) {
        }
        return false;
    };

    const readCookie = name => {
        try {
            const nameEQ = name + '=';
            for ( let item of String(doc.cookie || '').split(';') ) {
                while ( item.charAt(0) === ' ' ) { item = item.slice(1); }
                if ( item.indexOf(nameEQ) === 0 ) {
                    return item.slice(nameEQ.length);
                }
            }
        } catch ( ex ) {
        }
        return null;
    };

    const cookieExists = name => readCookie(name) !== null;

    // Their erase is set(name, "", -10), and their own eraseCookie then walks
    // their host scopes - the page's host, their cookieDomain, and the
    // registrable part. All three are written here, because a category cookie
    // set on one of them cannot be removed from another.
    const eraseCookie = name => {
        if ( cookieExists(name) === false ) { return false; }
        const expired = '; expires=Thu, 01 Jan 1970 00:00:01 GMT';
        const scopes = [ '' ];
        try {
            const host = String(w.location.hostname);
            const cut = host.lastIndexOf('.', host.lastIndexOf('.') - 1);
            if ( cut > -1 ) { scopes.push(host.substring(cut)); }
            scopes.push(host);
        } catch ( ex ) {
        }
        const own = String(field('cookieDomain', ''));
        if ( own !== '' ) { scopes.push(own); }
        for ( const scope of scopes ) {
            try {
                doc.cookie = name + '=' + expired + '; path=/' +
                    (scope !== '' ? '; domain=' + scope : '');
            } catch ( ex ) {
            }
        }
        if ( cookieExists(name) === false ) { erased += 1; }
        return true;
    };

    /**************************************************************************/

    // Their category ids. Their own generateConsent takes them off the
    // checkboxes their banner carries - data-id, with the "checkbox-" prefix
    // stripped. Those are read first, but this runs at document_start, ahead
    // of their banner, so on a real page they are not there yet and the ids
    // come from Cli_Data instead: the keys of their non_necessary_cookies,
    // which are the category slugs, and any cookielawinfo-checkbox-<slug>
    // in nn_cookie_ids. Every other name there is a cookie, not a category -
    // live payloads carry _ga, PHPSESSID, XSRF-TOKEN - and is never read as
    // one.
    const nonNecessary = ( ) => {
        const given = field('nn_cookie_ids', []);
        const out = [];
        if ( Array.isArray(given) ) {
            for ( const name of given ) { out.push(String(name)); }
        } else if ( given !== null && typeof given === 'object' ) {
            for ( const key of Object.keys(given) ) {
                out.push(String(given[key]));
            }
        }
        return out;
    };

    // Their non_necessary_cookies: category slug to the cookie names filed
    // under it, necessary included.
    const cookiesByCategory = ( ) => {
        const given = field('non_necessary_cookies', {});
        const out = {};
        if ( given === null || typeof given !== 'object' ) { return out; }
        for ( const slug of Object.keys(given) ) {
            const names = given[slug];
            out[slug] = Array.isArray(names) ? names.map(String) : [];
        }
        return out;
    };

    const categories = ( ) => {
        const out = [];
        const add = (id, necessary) => {
            const slug = String(id).replace('checkbox-', '');
            if ( slug === '' ) { return; }
            if ( out.some(entry => entry.slug === slug) ) { return; }
            out.push({
                slug: slug,
                cookie: 'cookielawinfo-checkbox-' + slug,
                // Their data-id, which is "checkbox-" and the slug: what
                // cli_user_preference carries, with or without a box to
                // read it off.
                dataId: 'checkbox-' + slug,
                necessary: necessary,
            });
        };
        let boxes = [];
        try {
            boxes = Array.from(
                doc.querySelectorAll('.cli-user-preference-checkbox')
            );
        } catch ( ex ) {
        }
        // Which of their categories is the necessary one is their
        // Cli_Data.strictlyEnabled, not the checkbox's disabled attribute:
        // their own disableAllCookies unticks every box whose slug is not in
        // that list, and their enableAllCookies leaves checkbox-necessary
        // alone by name. The list is what a translated site uses - the live
        // payload measured for this carries [ 'necessary', 'obligatoire' ] -
        // so a disabled box is only the last resort where the page ships no
        // list at all - and the checkbox's own disabled attribute is not a
        // substitute, because it is only how their CSS stops a click: their
        // reject erases every cookie in nn_cookie_ids whether the box next to
        // it was clickable or not.
        const strict = [];
        const declared = field('strictlyEnabled', []);
        if ( Array.isArray(declared) ) {
            for ( const slug of declared ) { strict.push(String(slug)); }
        }
        const refused = nonNecessary();
        const strictly = slug => {
            if ( refused.indexOf('cookielawinfo-checkbox-' + slug) !== -1 ) {
                return false;
            }
            if ( refused.indexOf(slug) !== -1 ) { return false; }
            if ( strict.indexOf(slug) !== -1 ) { return true; }
            return slug === 'necessary';
        };
        for ( const box of boxes ) {
            const id = box.getAttribute('data-id');
            if ( id === null ) { continue; }
            add(id, strictly(String(id).replace('checkbox-', '')));
        }
        for ( const name of nonNecessary() ) {
            if ( name.startsWith('cookielawinfo-checkbox-') === false ) {
                continue;
            }
            add(name.slice('cookielawinfo-checkbox-'.length), false);
        }
        if ( boxes.length === 0 ) {
            for ( const slug of Object.keys(cookiesByCategory()) ) {
                add(slug, strictly(slug));
            }
        }
        // A site that files no cookie under its necessary category leaves
        // it out of non_necessary_cookies - unicaen.fr lists only its two
        // optional ones - so it is put back, under their default name.
        if ( out.some(entry => entry.necessary) === false ) {
            add('necessary', true);
        }
        return out;
    };

    const known = categories();
    const knownSlugs = new Set(known.map(entry => entry.slug));

    // Their CCPA settings, read as theirs reads them. ccpaEnabled is printed
    // as "1" or "", hence Boolean. ccpaType "ccpa" is their US-only mode,
    // "ccpa_gdpr" both. They have no Global Privacy Control handling at all;
    // the opt-out below is written whether or not the browser sends it.
    const ccpaOn = Boolean(field('ccpaEnabled', false));
    const ccpaOnly = field('ccpaType', '') === 'ccpa';
    // Their US-only mode lifts their blocker only with CCPA on and their
    // CCPA bar off (free 2.x checkPluginStatus); with the bar on, an
    // opted-out visitor keeps every tag parked.
    const ccpaOpen = ccpaOn && ccpaOnly &&
        Boolean(field('ccpaBarEnabled', false)) === false;

    /**************************************************************************/

    // Their refusal, in their own order - with one difference. Their reject
    // button erases every name in nn_cookie_ids once, and that list is the
    // site's whole cookie table: a live one carries XSRF-TOKEN, csrftoken,
    // laravel_session and __stripe_mid, filed by the site itself under
    // necessary. Theirs then only erases, on each load, the cookies their
    // removeCookieByCategory finds under a refused category. This runs on
    // every load, so it does what both do between them and nothing more: a
    // cookie the site filed under a category kept as necessary is left
    // alone, every time.
    const keptCookies = new Set();
    const byCategory = cookiesByCategory();
    for ( const entry of known ) {
        if ( entry.necessary === false ) { continue; }
        for ( const name of byCategory[entry.slug] || [] ) {
            keptCookies.add(name);
        }
    }
    const toErase = new Set(nonNecessary());
    for ( const entry of known ) {
        if ( entry.necessary ) { continue; }
        for ( const name of byCategory[entry.slug] || [] ) {
            toErase.add(name);
        }
    }
    // Their reject button runs disableAllCookies first - every
    // non-necessary category's checkbox cookie set to no - and only then
    // erases nn_cookie_ids. So a category cookie a visitor's earlier accept
    // left at yes ends at no, unless the site lists it to be erased.
    const refuseCategory = entry => {
        if ( entry.necessary ) {
            if ( cookieExists(entry.cookie) ) { return; }
            if ( setCookie(entry.cookie, 'yes', EXPIRE_DAYS) ) { written += 1; }
            return;
        }
        if ( toErase.has(entry.cookie) && keptCookies.has(entry.cookie) === false ) {
            return;
        }
        if ( setCookie(entry.cookie, 'no', EXPIRE_DAYS) ) { written += 1; }
    };
    for ( const entry of known ) {
        if ( entry.necessary === false ) { refuseCategory(entry); }
    }
    for ( const name of toErase ) {
        if ( keptCookies.has(name) ) { continue; }
        eraseCookie(name);
    }
    // Their bar shows where this reads false - if(!CLI_Cookie.read(
    // CLI_ACCEPT_COOKIE_NAME)) - so an empty value is no decision either.
    // Read before it is written over.
    const decidedBefore = Boolean(readCookie(ACCEPT_COOKIE));
    if ( setCookie(ACCEPT_COOKIE, 'no', EXPIRE_DAYS) ) { written += 1; }

    // Their own toggleUserPreferenceCheckBox, which runs on load and writes a
    // per-category cookie for every category that has none yet, from the
    // checkbox's own default state:
    //
    //   var categoryCookie = 'cookielawinfo-'+jQuery(this).attr('data-id');
    //   if( categoryCookieValue == null ) {
    //       if(jQuery(this).is(':checked'))
    //           CLI_Cookie.set(categoryCookie,'yes',CLI_ACCEPT_COOKIE_EXPIRE);
    //       else CLI_Cookie.set(categoryCookie,'no',...);
    //   }
    //
    // so their necessary category ends a refusal as yes rather than absent -
    // measured against their own file, where that cookie is what is left
    // after their reject button erases the others.
    for ( const entry of known ) {
        if ( entry.necessary ) { refuseCategory(entry); }
    }

    // Their generate_user_preference_cookie: the accept cookie's own value
    // first, as cli-<value>, then every checkbox as <data-id>-<yes|no>, all
    // joined with dashes behind their current language.
    const preference = ( ) => {
        const parts = [];
        const accepted = readCookie(ACCEPT_COOKIE);
        if ( accepted !== null ) { parts.push('cli-' + accepted); }
        for ( const entry of known ) {
            parts.push(entry.dataId + '-' + (entry.necessary ? 'yes' : 'no'));
        }
        if ( parts.length === 0 ) { return ''; }
        return String(field('current_lang', 'en')) + '-' + parts.join('-');
    };
    let preferenceValue = '';
    const writePreference = ( ) => {
        preferenceValue = preference();
        if ( preferenceValue === '' ) { return; }
        if ( setCookie('cli_user_preference', preferenceValue, EXPIRE_DAYS) ) {
            written += 1;
        }
    };
    writePreference();

    // Their generateConsent: base64 of JSON, carrying their consentVersion
    // and every category as the string true or false. An existing record is
    // read first, exactly as theirs does - base64 or url-encoded - so a
    // field of theirs this does not know about is kept.
    const consentRecord = ( ) => {
        let held = {};
        const raw = readCookie(PREFERENCE_COOKIE);
        if ( raw !== null ) {
            try {
                let text = raw;
                try {
                    const decoded = w.atob(raw);
                    if ( w.btoa(decoded) === raw ) { text = decoded; }
                } catch ( ex ) {
                    text = decodeURIComponent(raw);
                }
                const parsed = JSON.parse(text);
                if ( parsed !== null && typeof parsed === 'object' ) {
                    held = parsed;
                }
            } catch ( ex ) {
                held = {};
            }
        }
        held.ver = field('consentVersion', 1);
        // Their CCPA opt-out, where the site has CCPA on: their own
        // cookie-law-info-ccpa.js writes it into this same record as the
        // boolean ccpaOptout, and their blocker reads it back to keep every
        // data-cli-block-if-ccpa-optout tag parked. A refusal is that opt-out.
        if ( ccpaOn ) { held.ccpaOptout = true; }
        for ( const entry of known ) {
            held[entry.slug] = entry.necessary ? 'true' : 'false';
        }
        return held;
    };
    let record = {};
    const writeRecord = ( ) => {
        record = consentRecord();
        let value = '';
        try {
            value = w.btoa(JSON.stringify(record));
        } catch ( ex ) {
            // A field carried from a url-encoded record of theirs that
            // btoa cannot take: the refusal goes in without what was kept,
            // or the old record - an acceptance, maybe - stays.
            const fresh = { ver: record.ver };
            if ( ccpaOn ) { fresh.ccpaOptout = true; }
            for ( const entry of known ) { fresh[entry.slug] = record[entry.slug]; }
            record = fresh;
            try {
                value = w.btoa(JSON.stringify(record));
            } catch ( ex2 ) {
                return;
            }
        }
        if ( setCookie(PREFERENCE_COOKIE, value, EXPIRE_DAYS) ) {
            written += 1;
        }
    };
    writeRecord();

    // Their generateConsent reads the categories off their checkboxes, and a
    // category with no cookie filed under it is in no list Cli_Data carries -
    // its checkbox is the only place it is named, and that arrives with
    // their banner, below this. So the refusal is taken again for any
    // category a checkbox names that was not known: its cookie at no, and
    // the preference and the record written again with it.
    const catchUp = added => {
        let boxes = [];
        try {
            boxes = consentRRDeferredFind(doc, added, '.cli-user-preference-checkbox');
        } catch ( ex ) {
            return;
        }
        if ( boxes.length === 0 ) { return; }
        let gained = false;
        for ( const entry of categories() ) {
            if ( knownSlugs.has(entry.slug) ) { continue; }
            knownSlugs.add(entry.slug);
            known.push(entry);
            refuseCategory(entry);
            gained = true;
        }
        if ( gained === false ) { return; }
        writePreference();
        writeRecord();
        if ( api !== null ) {
            api.allowedCategories = allowed();
            api.consent = consentFlags();
        }
    };

    /**************************************************************************/

    // Their AfterConsent, which is the only thing of theirs a page can
    // listen for:
    //
    //   const consentUpdate = new CustomEvent('cli_consent_update', {
    //       detail: { status: status, categories: consentCategories } });
    //   document.dispatchEvent(consentUpdate);
    //
    // at the document rather than the window, and carrying the categories
    // split into accepted and rejected.
    const allowed = ( ) => known
        .filter(entry => entry.necessary || unblockAll)
        .map(entry => entry.slug);
    // Their CLI.consent: an object of category to boolean, off their
    // checkboxes - not a function.
    const consentFlags = ( ) => {
        const out = {};
        for ( const entry of known ) { out[entry.slug] = entry.necessary || unblockAll; }
        return out;
    };
    // Filled in below; the deferred passes start before it exists.
    let api = null;

    // Their cookieLawInfoRunCallBacks, from their init on every load: the
    // page's CookieLawInfo_Accept_Callback where the visitor accepted. Under
    // reject-unblock the page is told everything is on, and this is the hook
    // of theirs it runs that on; a refusal never calls it.
    const acceptCallback = ( ) => {
        if ( unblockAll === false ) { return; }
        try {
            const callback = w.CookieLawInfo_Accept_Callback;
            if ( typeof callback === 'function' ) { callback(); }
        } catch ( ex ) {
        }
    };

    let told = 0;
    const afterConsent = status => {
        const accepted = [];
        const rejected = [];
        for ( const entry of known ) {
            if ( entry.necessary || unblockAll ) {
                accepted.push(entry.slug);
            } else {
                rejected.push(entry.slug);
            }
        }
        try {
            doc.dispatchEvent(new w.CustomEvent('cli_consent_update', {
                detail: {
                    status: status,
                    categories: { accepted: accepted, rejected: rejected },
                },
            }));
            told += 1;
        } catch ( ex ) {
        }
    };

    /**************************************************************************/

    // Their banner is printed into the page, so it is taken out rather than
    // left for a script that is no longer there to hide.
    // Not their overlays while their CCPA confirmation is open: their
    // cookie-law-info-ccpa.js appends a backdrop of those classes beside
    // #cLiCcpaOptoutPrompt and removes both itself, and throws if it is gone.
    const sweep = added => {
        const prompt = doc.getElementById('cLiCcpaOptoutPrompt') !== null;
        for ( const selector of UI ) {
            if ( prompt && selector.charAt(0) === '.' ) { continue; }
            let nodes = [];
            try {
                nodes = consentRRDeferredFind(doc, added, selector);
            } catch ( ex ) {
                continue;
            }
            for ( const node of nodes ) {
                if ( node.parentNode === null ) { continue; }
                node.parentNode.removeChild(node);
                removed += 1;
            }
        }
        // Their own class for a page pushed down by the bar.
        try {
            doc.documentElement.classList.remove('wt-cli-hide-bar');
            if ( doc.body !== null ) {
                // Their scroll lock is this class; nothing of theirs sets an
                // inline overflow, so the page's own is left alone.
                doc.body.classList.remove('cli-barmodal-open');
            }
        } catch ( ex ) {
        }
        return 0;
    };

    /**************************************************************************/

    // Their blocker, released the way their own insertScript does it: a fresh
    // script carrying the tag's own attributes, typed text/javascript, run
    // from its src, and the next one started on load so their order holds.
    const ALLOWED = [
        'data-cli-class', 'data-cli-label', 'data-cli-placeholder',
        'data-cli-script-type', 'data-cli-src',
    ];
    const seen = new WeakSet();
    const counted = new WeakSet();

    // What they parked, counted in both modes: the refusing mode leaves them
    // where they are, and the line should say how many that was.
    const countParked = added => {
        let nodes = [];
        try {
            nodes = consentRRDeferredFind(doc, added,
                '[data-cli-class="cli-blocker-script"]'
            );
        } catch ( ex ) {
            return;
        }
        for ( const node of nodes ) {
            if ( counted.has(node) ) { continue; }
            counted.add(node);
            parked += 1;
        }
    };

    // What a refusal still runs in theirs. Their insertScript, on every load,
    // lets a script through whatever was decided when its category is one of
    // Cli_Data.strictlyEnabled and the tag says data-cli-block="false":
    //
    //   (Cli_Data.strictlyEnabled.indexOf(scriptType) !== -1 &&
    //       isBlock === 'false')
    //
    // Scripts only - their renderSrcElement has no such clause, so an iframe
    // or an image stays parked. Without the list theirs throws there and runs
    // nothing, so nothing runs here either.
    const strictlyEnabled = ( ) => {
        const declared = field('strictlyEnabled', null);
        return Array.isArray(declared) ? declared.map(String) : [];
    };
    //
    // Their CCPA rules come first. A tag marked
    // data-cli-block-if-ccpa-optout="true" stays parked for a visitor who
    // opted out, whatever else holds - and this one has, under
    // reject-unblock too: those are the sale and sharing tags, and the
    // record says opted out. In their US-only mode with their blocker
    // lifted (ccpaOpen) everything else runs, tag or element, whatever the
    // accept cookie says. Premium lets a tag through on ccpaType alone;
    // free 2.x keeps its blocker with the bar on or CCPA off, and the
    // stricter of the two is taken.
    const mayRelease = node => {
        if ( (ccpaOn || ccpaOnly) &&
            node.getAttribute('data-cli-block-if-ccpa-optout') === 'true' )
        {
            return false;
        }
        if ( unblockAll || ccpaOpen ) { return true; }
        if ( String(node.tagName || '').toUpperCase() !== 'SCRIPT' ) {
            return false;
        }
        if ( node.getAttribute('data-cli-block') !== 'false' ) { return false; }
        const type = node.getAttribute('data-cli-script-type');
        return type !== null && strictlyEnabled().indexOf(type) !== -1;
    };

    // A url safe to put on a script that is about to run: a web address, or
    // one relative to the page. Their blocker parks third-party network tags,
    // so a data: or blob: src is never the real one - and on a script it is
    // code this origin executes. releaseElement below keeps the looser test:
    // data: on an image is a real inline image.
    const web = value => {
        const plain = String(value).replace(/[\t\n\r]/g, '')
            .replace(/^[\u0000-\u0020]+/, '');
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(plain);
        if ( scheme !== null && /^https?$/i.test(scheme[1]) === false ) {
            return false;
        }
        // And it has to parse: "http://[" is refused where "http://a/" is
        // taken. Only the scheme is read off the string - resolving the
        // protocol against doc.baseURI instead reads a relative "/t.js" on a
        // file: page as file: and refuses it.
        try {
            new URL(plain, doc.baseURI);
        } catch ( ex ) {
            return false;
        }
        return true;
    };

    // Their renderSrcElement: an iframe or an image goes back to its own src
    // in place, at once - theirs never queues them behind a script.
    const releaseElement = node => {
        const src = node.getAttribute('data-cli-src');
        if ( src !== null && consentRRFreeable(src, node) ) {
            node.setAttribute('src', src);
        }
        for ( const name of ALLOWED ) { node.removeAttribute(name); }
        freed += 1;
    };

    // Their insertScript: a fresh script carrying the tag's own attributes -
    // its data-cli-id as its id, ahead of an id of its own - typed
    // text/javascript, put where the tag was. Answers the copy where it has
    // a src to wait on, null where it ran inline or could not go in.
    const releaseScript = node => {
        const parent = node.parentNode;
        if ( parent === null ) { return null; }
        // Theirs runs a parked script from its own src, and only an iframe
        // or an image from data-cli-src; either is taken here.
        const own = node.getAttribute('src');
        const src = own !== null && own !== '' ? own : node.getAttribute('data-cli-src');
        // As releaseElement above refuses one: a src that runs as code is not
        // copied onto a live script. That guard was on the element path and
        // not on this one, so the same markup was left parked on an iframe
        // and freed onto a script. Nothing is released and nothing counted -
        // the tag keeps their type and stays inert, and pump() has already
        // put it in seen, so it is not tried again.
        if ( src !== null && src !== '' && web(src) === false ) {
            return null;
        }
        const copy = doc.createElement('script');
        const cliId = node.getAttribute('data-cli-id');
        if ( cliId !== null && cliId !== '' ) { copy.id = cliId; }
        for ( const attribute of Array.from(node.attributes) ) {
            const name = attribute.name;
            if ( name === 'type' || name === 'src' ) { continue; }
            if ( name === 'id' && copy.id !== '' ) { continue; }
            if ( name.startsWith('data-cli-') ) { continue; }
            copy.setAttribute(name, attribute.value);
        }
        // data-cli-script-type is their category - "analytics",
        // "necessary" - not a MIME type: theirs checks it against
        // CLI.allowedCategories and then sets the copy's type to
        // text/javascript. A copy typed "analytics" never runs.
        copy.type = 'text/javascript';
        // Off the element: the browser empties the attribute once parsed,
        // and a CSP that asks for one refuses the copy.
        const nonce = node.nonce || node.getAttribute('nonce') || '';
        if ( nonce !== '' ) { copy.setAttribute('nonce', nonce); }
        if ( node.async ) { copy.async = node.async; }
        if ( node.defer ) { copy.defer = node.defer; }
        const chained = src !== null && src !== '';
        if ( chained ) { copy.src = src; } else { copy.textContent = node.textContent; }
        parent.insertBefore(copy, node);
        parent.removeChild(node);
        freed += 1;
        return chained ? copy : null;
    };

    // Their renderScripts and seq(): every parked script in document order,
    // each one waiting for the one before it to load or fail, so a library
    // runs before the inline script that uses it. One queue for the life of
    // the page: a tag a later pass finds joins it behind the rest, and none
    // goes ahead of a script still loading - which, never loading, holds the
    // ones behind it as theirs does. Iframes and images do not wait.
    const queue = [];
    const queued = new WeakSet();
    let holding = null;
    // Their scriptsDone, at the end of the sequence their ready handler
    // started, wherever it found a parked script at all: with
    // Cli_Data.triggerDomRefresh set, a DOMContentLoaded again, for the
    // scripts they parked that start on it.
    let refreshDue = false;
    const settled = ( ) => {
        if ( refreshDue === false ) { return; }
        refreshDue = false;
        if ( Boolean(field('triggerDomRefresh', false)) !== true ) { return; }
        try {
            const event = doc.createEvent('Event');
            event.initEvent('DOMContentLoaded', true, true);
            doc.dispatchEvent(event);
        } catch ( ex ) {
        }
    };
    const pump = ( ) => {
        while ( holding === null && queue.length !== 0 ) {
            const node = queue.shift();
            queued.delete(node);
            if ( seen.has(node) || mayRelease(node) === false ) { continue; }
            // Out of the document - the page took its container away - a
            // copy put beside it is never fetched and never says it loaded,
            // and would hold every tag behind it for the life of the page.
            // Left unseen, so a pass finds it again if it comes back.
            if ( node.isConnected === false ) { continue; }
            seen.add(node);
            let copy = null;
            try {
                copy = releaseScript(node);
            } catch ( ex ) {
            }
            if ( copy === null || copy.isConnected === false ) { continue; }
            holding = copy;
            // Listened for, not assigned: the copy carries any onload or
            // onerror the page wrote, and each property is that slot. Theirs
            // assigns its callback first and copies the attributes after,
            // so the page's handler wins and their chain stops at that tag;
            // this runs the page's handler and goes on.
            const next = ( ) => {
                if ( holding !== copy ) { return; }
                holding = null;
                pump();
            };
            copy.addEventListener('load', next);
            copy.addEventListener('error', next);
        }
        if ( holding === null ) { settled(); }
    };

    // Their own release runs from their jQuery ready handler, after every
    // script of the page's own has run - not while the parser is still on
    // the way to a library a parked script needs. The pass at
    // DOMContentLoaded is over the whole page.
    //
    // Their ready is after DOMContentLoaded - not when readyState turns
    // interactive, which comes before defer scripts run - and after the
    // page's own DOMContentLoaded listeners, which were added after this
    // one: so on the turn after it. A copy that came after it waits for load.
    let domReady = doc.readyState === 'complete';
    let readyDone = false;
    if ( domReady === false ) {
        const ready = ( ) => {
            if ( domReady ) { return; }
            domReady = true;
            release(undefined);
        };
        try {
            doc.addEventListener('DOMContentLoaded', ( ) => {
                setTimeout(ready, 0);
            }, { once: true });
            w.addEventListener('load', ready, { once: true });
        } catch ( ex ) {
            domReady = true;
        }
    }
    const release = added => {
        if ( domReady === false ) { return 0; }
        let nodes = [];
        try {
            nodes = consentRRDeferredFind(doc, added,
                '[data-cli-class="cli-blocker-script"]'
            );
        } catch ( ex ) {
            return 0;
        }
        const before = freed;
        let scripts = 0;
        for ( const node of nodes ) {
            if ( seen.has(node) ) { continue; }
            if ( String(node.tagName || '').toUpperCase() !== 'SCRIPT' ) {
                if ( mayRelease(node) === false ) { continue; }
                seen.add(node);
                try {
                    releaseElement(node);
                } catch ( ex ) {
                }
                continue;
            }
            scripts += 1;
            if ( queued.has(node) ) { continue; }
            queued.add(node);
            queue.push(node);
        }
        if ( readyDone === false ) {
            readyDone = true;
            refreshDue = scripts !== 0;
            acceptCallback();
        }
        pump();
        return freed - before;
    };

    // A pass after load looks only at what was added - except where their
    // list of categories that are always on changed under a tag already on
    // the page that it turned down.
    let enabledBefore;
    const pass = added => {
        catchUp(added);
        sweep(added);
        countParked(added);
        let enabled = enabledBefore;
        try {
            enabled = strictlyEnabled().join(',');
        } catch ( ex ) {
        }
        const changed = enabledBefore !== undefined && enabled !== enabledBefore;
        enabledBefore = enabled;
        return release(changed ? undefined : added);
    };

    // Their markup and their parked tags are below this script, so the pass
    // runs again as the document arrives - and the later passes are the ones
    // that free anything at all on a real page, so they say so.
    consentRRDeferred(w, doc, pass, unblockAll ? NAME + ' ' + VERSION : '');

    // Their own ConsentAction fires this after the record is written and the
    // bar is closed, which is where this is. Theirs calls AfterConsent from
    // their buttons and ConsentAction only - a choice, never a load - so it
    // goes out where this refusal is the first decision, and a returning
    // visitor's page, which theirs tells nothing, is told nothing here.
    //
    // A choice comes after the page's own listeners exist, and this runs at
    // document_start, before any of them: so it goes out on the turn after
    // DOMContentLoaded, behind every listener a body script or a ready
    // handler adds.
    const tells = decidedBefore === false ? 1 : 0;
    if ( tells !== 0 ) {
        const tell = ( ) => {
            // Their ConsentAction says which choice it was, and reject-unblock
            // tells the page every category is on - an acceptance's word.
            setTimeout(( ) => { afterConsent(unblockAll ? 'accept' : 'reject'); }, 0);
        };
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', tell, { once: true });
        } else {
            tell();
        }
    }

    /**************************************************************************/

    // Their api, by their own method names. The reads answer the refusal; the
    // writes are their banner's own buttons, and there is no banner.

    const cookieApi = {
        set: setCookie,
        read: readCookie,
        erase: eraseCookie,
        eraseCookie: name => eraseCookie(name),
        exists: cookieExists,
        cookieExist: cookieExists,
        getallcookies: ( ) => {
            const out = {};
            try {
                for ( const item of String(doc.cookie || '').split(';') ) {
                    const pos = item.indexOf('=');
                    if ( pos === -1 ) { continue; }
                    out[item.slice(0, pos).trim()] = item.slice(pos + 1);
                }
            } catch ( ex ) {
            }
            return out;
        },
    };

    api = {
        // What a second copy looks for, to stand down.
        consentRR: NAME + ' ' + VERSION,
        // Their own settings object, which a page reads off CLI.
        settings: {},
        allowedCategories: allowed(),
        consent: consentFlags(),
        // Their buttons. Nothing moves: there is no banner to answer, and a
        // page cannot argue a refusal up.
        accept_close: ( ) => false,
        reject_close: ( ) => false,
        enableAllCookies: ( ) => {},
        disableAllCookies: ( ) => {},
        toggleUserPreferenceCheckBox: ( ) => {},
        generateConsent: ( ) => Object.assign({}, record),
        generate_user_preference_cookie: ( ) => preferenceValue,
        // Their logging posts the whole cookie jar to their ajax_url.
        saveLog: ( ) => false,
        // Their UI, which does not exist here.
        displayHeader: ( ) => {},
        hideHeader: ( ) => {},
        toggleBar: ( ) => {},
        close_header: ( ) => false,
        showPopupOverlay: ( ) => {},
        hidePopupOverlay: ( ) => {},
        settingsPopUp: ( ) => {},
        settingsPopUpClose: ( ) => {},
        settingsTabbedAccordion: ( ) => {},
        configBar: ( ) => {},
        configButtons: ( ) => {},
        configShowAgain: ( ) => {},
        attachEvents: ( ) => {},
        attachDelete: ( ) => {},
        hideBarInReadMoreLink: ( ) => {},
        reviewConsent: ( ) => {},
        cliRenewConsent: ( ) => {},
        removeAllPreferenceCookies: ( ) => {
            for ( const entry of known ) { eraseCookie(entry.cookie); }
        },
        removeCookieByCategory: ( ) => {},
        checkCategories: ( ) => allowed(),
        success: ( ) => {},
        AfterConsent: status => { afterConsent(status); },
        ConsentAction: ( ) => {},
        // Their set(args): args.settings, parsed where it is a string.
        set: args => {
            if ( args === null || typeof args !== 'object' ) { return; }
            try {
                api.settings = typeof args.settings !== 'object'
                    ? JSON.parse(args.settings)
                    : args.settings;
            } catch ( ex ) {
            }
        },
        // Their own hash helper, verbatim, as in the legacy file.
        l1hs: function l1hs(str) {
            const text = String(str);
            if ( text.charAt(0) === '#' ) { return l1hs(text.slice(1)); }
            return '#' + text;
        },
    };

    try {
        w.CLI = api;
        w.CLI_Cookie = cookieApi;
        w.cli_show_cookiebar = ( ) => {};
    } catch ( ex ) {
    }

    /**************************************************************************/

    try {
        Object.defineProperty(w, 'webToffeeRR', {
            value: {
                name: NAME,
                version: VERSION,
                mode: mode,
                state: function() {
                    return {
                        accept: ACCEPT_COOKIE,
                        preference: PREFERENCE_COOKIE,
                        categories: known.map(entry => entry.slug),
                        allowed: allowed(),
                        written: written,
                        erased: erased,
                        removed: removed,
                        parked: parked,
                        freed: freed,
                        told: told,
                    };
                },
            },
            configurable: true,
            enumerable: false,
            writable: true,
        });
    } catch ( ex ) {
    }

    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' cookie=' + ACCEPT_COOKIE + '=no' +
            ' written=' + written +
            ' erased=' + erased +
            ' categories=' + (known.length !== 0
                ? known.map(entry => entry.slug).join(',')
                : 'none') +
            ' surface=' + (unblockAll ? 'all' : 'necessary') +
            ' removed=' + removed +
            ' parked=' + parked +
            ' freed=' + freed +
            ' told=' + tells +
            (ccpaOn ? ' ccpa=opted-out' : '') +
            ' banner=none logged=none'
        );
    }
}
