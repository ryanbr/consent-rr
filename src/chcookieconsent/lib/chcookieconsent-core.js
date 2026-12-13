/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    ConnectHolland's CookieConsentBundle for Symfony, served by the site
    itself:

        /bundles/chcookieconsent/js/cookie_consent.js

    A different shape from every other family here: THE CONSENT IS WRITTEN BY
    THEIR SERVER. Their script posts the banner's form over XHR and the
    Set-Cookie headers on that response are the record; nothing in their
    JavaScript writes a cookie, and nothing in it blocks a tag. Their Twig
    helper decides server-side, at render time, whether a tracker goes into
    the page at all:

        {% if cookie_consent_is_category_allowed('analytics') %}

    so the refusal has to be in their cookies before the next render, and
    there is nothing parked in this page to free.

    THEIR RECORD, from their own Cookie/CookieHandler.php and
    Enum/CookieNameEnum.php:

        Cookie_Consent              date('r'), an RFC 2822 date
        Cookie_Consent_Key          the existing key, else uniqid()
        Cookie_Category_<category>  the string true or false

    each one a year out, on path /, SameSite=Lax, and no Secure flag - their
    Symfony Cookie is built with a null secure flag, which Symfony resolves to
    the request as the app sees it, and measured on a live https page that is
    not secure; see write() below. Their categories are a config list;
    Enum/CategoryEnum.php names analytics, tracking, marketing and
    social_media, their default config names the last three, and the live page
    measured for this names analytics, tracking and marketing. So the form in
    the page is read first and those four are the fallback.

    Their own gate is an exact string compare:

        public function isCategoryAllowedByUser(string $category): bool
        {
            return $this->requestStack->getCurrentRequest()->cookies
                ->get(CookieNameEnum::getCookieCategoryName($category))
                === 'true';
        }

    and their banner shows on Cookie_Consent being absent, not on its value,
    so writing it is what makes the banner stop coming back.

    THEIR BANNER IS SERVER-RENDERED, and their own template puts the script
    tag inside it, immediately above the markup:

        {% block script %}
            <script src="{{ asset('bundles/chcookieconsent/js/cookie_consent.js') }}"></script>
        {% endblock %}
        <div class="ch-cookie-consent ...">

    so this stands in for a script whose own banner is parsed just after it,
    and the pass runs again as the document arrives.

    IT CANNOT BE BLOCKED INSTEAD, and this one is worse than most. Their own
    form theme renders the buttons through Symfony's button_widget -

        {% block submit_row %}
            <div class="ch-cookie-consent__btn-wrapper">
                {{ block('button_widget') }}
            </div>
        {% endblock %}

    - which is type="button", not type="submit". Measured on the live page:
    both buttons are type="button". Their click handler is the only thing that
    submits anything, so blocking the file leaves a banner that cannot be
    dismissed at all. Their stylesheet gives .ch-cookie-consent a z-index of
    99999 and no position, no display:none: it is their script that lifts it
    out of the page flow, so blocking also leaves it sitting in the middle of
    the document.

    WHAT IS NOT REPRODUCED, because it would be a request:

      - Their POST to the form's action, unless the visitor clicks a button on
        a banner of theirs this leaves standing - see wire() below. Their
        CookieLogger writes one cookie_consent_log row per category, with the
        visitor's IP cut to its last dot, every time that form is submitted.
        Nothing is posted by this on its own, so nothing is logged.
      - Their CustomEvent polyfill, which is for browsers that uBlock Origin
        does not run in.

*/

// @include ../../shared/lib/deferred.js

function consentRRChCookieConsent(allowEmbeds) {
    'use strict';

    const w = window;
    const doc = w.document;
    const NAME = allowEmbeds === true
        ? 'chcookieconsent-reject-unblock'
        : 'chcookieconsent-reject';
    const VERSION = '@@VERSION@@';

    // Once only. A site that names categories to allow needs two lines - the
    // scriptlet carries the names, the redirect keeps their real file from
    // loading - and both of them are this resource. The scriptlet runs at
    // document_start, the redirect's copy runs where their script tag is, so
    // the first one through wins and the second leaves its work alone.
    try {
        if ( w.chCookieConsentRR !== undefined ) { return; }
    } catch ( ex ) {
    }

    // Categories to allow anyway, named by the filter that injected this.
    // uBlock Origin substitutes a scriptlet's arguments for these textually;
    // served as a redirect, which takes no arguments at all, they stay as
    // they are and match no category name, so everything is refused.
    //
    // Their categories are the site's own naming - measured: youtube,
    // open_street_map, podigee, matomo, kulturkurier on one site - and their
    // gating is server-side, so a site that puts its videos or its maps
    // behind one of them renders nothing in their place until that category
    // is true. There is no guessing from the names here: matomo is an
    // analytics tool and reads like none of the words that would give it
    // away, so a list of tracking-sounding words would have allowed it.
    const named = [ '{{1}}', '{{2}}', '{{3}}' ];

    //
    // Served as the unblock resource, which a redirect cannot hand names to,
    // a category is also allowed where its whole name is one of these: the
    // names sites give the category they put an embedded player or map
    // behind - measured on zoo-frankfurt.de, youtube, podigee and
    // open_street_map. It is a list of what to let through, not of what to
    // keep out, for the reason above: a name it does not know - matomo,
    // kulturkurier, anything a site makes up - stays refused. Whole names
    // only, so media is not social_media and maps is not heatmaps.
    const EMBEDS = [
        'youtube', 'youtube_nocookie', 'vimeo', 'dailymotion',
        'video', 'videos', 'podigee', 'podcast', 'podcasts', 'spotify',
        'soundcloud', 'audio', 'open_street_map', 'openstreetmap',
        'google_maps', 'googlemaps', 'maps', 'map', 'media', 'external_media',
    ];

    const allows = slug => {
        const plain = String(slug).toLowerCase();
        for ( const entry of named ) {
            const wanted = entry.trim().toLowerCase();
            if ( wanted === '*' ) { return true; }
            if ( wanted === plain ) { return true; }
        }
        return allowEmbeds === true && EMBEDS.indexOf(plain) !== -1;
    };

    // Their own names.
    const CONSENT_COOKIE = 'Cookie_Consent';
    const KEY_COOKIE = 'Cookie_Consent_Key';
    const CATEGORY_PREFIX = 'Cookie_Category_';
    // Enum/CategoryEnum.php, all four. Used where their form is not in the
    // page to be read.
    const KNOWN = [ 'analytics', 'tracking', 'marketing', 'social_media' ];
    // Their own values for a category, which their gate compares exactly.
    const REFUSED = 'false';
    const ALLOWED = 'true';
    // Their own names for the buttons, which are not categories.
    const BUTTONS = [ 'save', 'use_all_cookies', 'use_only_functional_cookies' ];
    // Names a site gives a category it will not let anyone refuse. Only used
    // where their form is not in the page to say so itself - see below.
    const NECESSARY = /^(functional|necessary|essential|required|technical)$/i;

    /**************************************************************************/

    const read = name => {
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

    // Their CookieHandler::saveCookie, attribute for attribute, measured
    // against what their server actually sets on a live https page:
    //
    //   Cookie_Category_analytics  false   / www.trapicheos.net  HttpOnly
    //   Cookie_Consent  Tue, 06 Oct 2026 08:00:20 +0000          HttpOnly
    //   Cookie_Consent_Key  6ac4aa94b9c7f                        HttpOnly
    //
    // path /, host-only, SameSite=Lax - and NO Secure flag, on an https page.
    // Their Symfony Cookie is built with a null secure flag, which resolves to
    // Response::prepare's secure default, and that is the request as the app
    // sees it: behind a proxy without trusted_proxies set, that is not secure.
    // So no Secure here either, which is also what a refusal wants - a
    // cookie without it is sent on both schemes, so their server reads it
    // either way.
    //
    // HttpOnly is theirs and cannot be set from a page. It is also why their
    // own cookie's lifetime cannot be matched exactly: a browser may cap what
    // a page writes harder than what a server writes - Brave caps a cookie
    // set from JavaScript at 7 days and one set by a header at 6 months, and
    // the live screenshot shows their own year cut to the latter. The year
    // their CookieHandler asks for is asked for here; the browser decides.
    let written = 0;
    let blocked = 0;
    const write = (name, value) => {
        const expires = new Date();
        expires.setFullYear(expires.getFullYear() + 1);
        const line = name + '=' + value +
            '; expires=' + expires.toUTCString() +
            '; path=/; samesite=lax';
        try {
            doc.cookie = line;
        } catch ( ex ) {
            return false;
        }
        // A cookie this wrote is readable, because a page cannot set HttpOnly.
        // So a name that reads back as something else is a cookie their own
        // server set with HttpOnly on - their default - and a page is not
        // allowed to replace one of those. That is the one case this cannot
        // answer, and it says so rather than reporting a refusal it did not
        // manage to store.
        if ( read(name) !== value ) {
            blocked += 1;
            return false;
        }
        written += 1;
        return true;
    };

    /**************************************************************************/

    // date('r'), which is what their CookieHandler stores in Cookie_Consent.
    // Theirs is their SERVER's clock, so the offset is the server's and
    // differs from deployment to deployment - measured:
    //
    //   Tue, 06 Oct 2026 08:00:20 +0000     trapicheos.net
    //   Tue, 06 Oct 2026 10:12:38 +0200     zoo-frankfurt.de
    //
    // which is not knowable from a page. So this is UTC: their server only
    // checks that the cookie is there, and the visitor's own zone is the one
    // offset worth not writing, because it would hand their server a
    // timezone it is not otherwise given.
    const DAY_NAMES = [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ];
    const MONTH_NAMES = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const pad = given => (given < 10 ? '0' : '') + given;
    const rfc2822 = date => DAY_NAMES[date.getUTCDay()] + ', ' +
        pad(date.getUTCDate()) + ' ' + MONTH_NAMES[date.getUTCMonth()] + ' ' +
        date.getUTCFullYear() + ' ' + pad(date.getUTCHours()) + ':' +
        pad(date.getUTCMinutes()) + ':' + pad(date.getUTCSeconds()) +
        ' +0000';

    // uniqid(), which is their key where the visitor has none: thirteen
    // lowercase hex characters, eight of seconds and five of microseconds.
    const uniqid = ( ) => {
        const now = Date.now();
        let head = Math.floor(now / 1000).toString(16);
        while ( head.length < 8 ) { head = '0' + head; }
        let tail = ((now % 1000) * 1000).toString(16);
        while ( tail.length < 5 ) { tail = '0' + tail; }
        return head.slice(-8) + tail.slice(-5);
    };

    /**************************************************************************/

    // Their categories. The page's own form is the authority, because their
    // config list is free-form - a tenant can name a category this does not
    // know - and the form carries one radio pair per category:
    //
    //   <input type="radio" name="cookie_consent[analytics]" value="true">
    //   <input type="radio" name="cookie_consent[analytics]" value="false">
    //
    // beside their buttons and their CSRF token, which are in the same
    // namespace and are not categories.
    //
    // A category their form will not let anyone refuse - its false radio
    // disabled, measured on lookandfin.com for one named functional - is
    // posted true by their own refusal, because their serializeForm sends
    // the checked radio. So it is written true here too: refusing it would
    // switch off whatever the site renders behind it. Both halves are read:
    // their serializeForm sends a disabled radio as readily as any other, so
    // a category locked off - false checked, both disabled - posts false, and
    // only one whose false is disabled and whose true is checked posts true.
    const required = [];
    const lockedOn = [];
    const lockedOff = [];
    // Their form by its class or its name, off the document's own list of
    // forms - a handful of elements, where a selector walks the whole page.
    // Read through Element's own getAttribute: a form's fields are named
    // properties of it, so a field called name, classList or getAttribute in
    // any form on the page would answer for the form's own. And each form on
    // its own, so one odd form does not end the search.
    const attributeOf = w.Element.prototype.getAttribute;
    const hasForm = ( ) => {
        let list = [];
        try {
            list = Array.from(doc.forms);
        } catch ( ex ) {
        }
        for ( const form of list ) {
            try {
                if ( attributeOf.call(form, 'name') === 'cookie_consent' ) {
                    return true;
                }
                const classes = String(attributeOf.call(form, 'class') || '')
                    .split(/\s+/);
                if ( classes.indexOf('ch-cookie-consent__form') !== -1 ) {
                    return true;
                }
            } catch ( ex ) {
            }
        }
        return false;
    };
    const fromForm = ( ) => {
        const out = [];
        let nodes = [];
        try {
            nodes = Array.from(
                doc.querySelectorAll('[name^="cookie_consent["]')
            );
        } catch ( ex ) {
            return out;
        }
        for ( const node of nodes ) {
            const name = String(node.getAttribute('name') || '');
            if ( name.slice(-1) !== ']' ) { continue; }
            const slug = name.slice('cookie_consent['.length, -1);
            if ( slug === '' || slug.charAt(0) === '_' ) { continue; }
            if ( BUTTONS.indexOf(slug) !== -1 ) { continue; }
            if ( node.value === REFUSED && node.disabled === true ) {
                if ( lockedOff.indexOf(slug) === -1 ) { lockedOff.push(slug); }
            } else if ( node.value === ALLOWED && node.checked === true ) {
                if ( lockedOn.indexOf(slug) === -1 ) { lockedOn.push(slug); }
            }
            if ( out.indexOf(slug) !== -1 ) { continue; }
            out.push(slug);
        }
        for ( const slug of lockedOff ) {
            if ( lockedOn.indexOf(slug) === -1 ) { continue; }
            if ( required.indexOf(slug) !== -1 ) { continue; }
            required.push(slug);
        }
        return out;
    };

    // Measured against their own file: their refusal button posts
    //
    //   cookie_consent[analytics]=false&cookie_consent[tracking]=false
    //   &cookie_consent[marketing]=false&cookie_consent[_token]=...
    //   &cookie_consent[use_only_functional_cookies]=
    //
    // and their server turns each of those into one Cookie_Category cookie.
    // So the form is the list, and the four names are only for a page that
    // turns out not to carry one - which is why the fallback waits for the
    // document to be done. At the point this script runs their banner is one
    // line further down the page and has not been parsed yet: falling back
    // there would write a refusal for a category the site does not have.
    //
    // Their template renders the banner only until Cookie_Consent exists, so
    // from a visitor's second page on there is no form at all. The record is
    // the list then: the Cookie_Category_ cookies a page can read - every one
    // this wrote, and theirs where their http_only flag is off - name the
    // site's own categories, so a category a filter names later (youtube, on
    // a site that refused it on the first page) is still found and allowed.
    const fromCookies = ( ) => {
        const out = [];
        for ( let item of String(doc.cookie || '').split(';') ) {
            item = item.trim();
            if ( item.indexOf(CATEGORY_PREFIX) !== 0 ) { continue; }
            const pos = item.indexOf('=');
            if ( pos === -1 ) { continue; }
            const slug = item.slice(CATEGORY_PREFIX.length, pos);
            if ( slug === '' || out.indexOf(slug) !== -1 ) { continue; }
            out.push(slug);
        }
        return out;
    };
    //
    // Their four names are the fallback only for a first visit to a page
    // with no form at all. Their form in the page, even one with no category
    // in it - measured on teigundzeug.de, which renders only the two buttons
    // - says the site has none of them; and a visitor who already had
    // Cookie_Consent but no category cookie a page can read is on a site
    // with no categories, or behind their http_only flag where nothing can
    // be written anyway.
    const hadRecord = read(CONSENT_COOKIE) !== null;
    const refused = [];
    const allowed = [];
    let sawForm = false;
    const recordCategories = ( ) => {
        let found = fromForm();
        let fromRecord = false;
        if ( found.length !== 0 || (sawForm === false && hasForm()) ) {
            sawForm = true;
        }
        // And once their form has been read, it stays read: the pass runs
        // again after the banner has been taken out, and the fallback would
        // then add a category the site never had.
        if ( found.length === 0 && sawForm === false ) {
            found = fromCookies();
            fromRecord = found.length !== 0;
        }
        if (
            found.length === 0 &&
            (sawForm || hadRecord || doc.readyState === 'loading')
        ) {
            return;
        }
        for ( const slug of found.length !== 0 ? found : KNOWN ) {
            // Their form says this one cannot be refused - and says it after
            // an earlier pass may have refused it off the record.
            if ( required.indexOf(slug) !== -1 ) {
                if ( allowed.indexOf(slug) !== -1 ) { continue; }
                const at = refused.indexOf(slug);
                if ( at !== -1 ) { refused.splice(at, 1); }
                allowed.push(slug);
                write(CATEGORY_PREFIX + slug, ALLOWED);
                continue;
            }
            if ( refused.indexOf(slug) !== -1 ) { continue; }
            if ( allowed.indexOf(slug) !== -1 ) { continue; }
            // Off the record there is no form to say a category is required,
            // so one named as such is left as their server set it.
            if ( fromRecord && NECESSARY.test(slug) ) { continue; }
            if ( allows(slug) ) {
                allowed.push(slug);
                write(CATEGORY_PREFIX + slug, ALLOWED);
                continue;
            }
            refused.push(slug);
            write(CATEGORY_PREFIX + slug, REFUSED);
        }
    };

    // Their key is kept where the visitor has one, as their own
    // getCookieConsentKey does. Their Cookie_Consent goes in straight away,
    // because its presence is what their banner tests.
    const held = read(KEY_COOKIE);
    const key = held !== null ? held : uniqid();
    const stamp = rfc2822(new Date());
    write(CONSENT_COOKIE, stamp);
    write(KEY_COOKIE, key);
    recordCategories();

    /**************************************************************************/

    // An element nobody can see, because it or something above it is hidden
    // in the page's own markup. Measured on zoo-frankfurt.de: once a record
    // exists, their banner is served again inside the site's own
    //
    //   <div class="cookie-consent-div" style="position: fixed; display: none;">
    //
    // which is their form kept back as a settings panel to re-open, not a
    // banner in anyone's way. Taking that out would take away the only place
    // the visitor can change an answer.
    const outOfSight = node => {
        let walk = node;
        for ( let depth = 0; depth < 20 && walk !== null; depth += 1 ) {
            try {
                if ( walk.style && walk.style.display === 'none' ) {
                    return true;
                }
            } catch ( ex ) {
            }
            walk = walk.parentElement;
        }
        return false;
    };

    // Their banner, which their own script is what positions - so leaving a
    // visible one is leaving it in the middle of the page, with buttons that
    // cannot work. Two things are left alone, both measured:
    //
    //   - a banner nobody can see, per above.
    //   - all of it, where not one of their cookies could be written. Their
    //     http_only default means a stored answer cannot be replaced from a
    //     page, and in that state their own form is the visitor's only route
    //     to change it. Removing the form while being unable to change the
    //     record would strand them with the answer they already have.
    //
    // A banner left standing is wired the way their own file wires it, since
    // this replaces that file: positioned, its details toggle working, and its
    // buttons posting their form. Without that it is a form that cannot be
    // used - the visitor stuck with an old answer behind their http_only flag
    // could not change it, and a site re-opening its hidden settings panel
    // would open a dead one. Their form posts only on the visitor's own
    // click, as theirs does, and is what their server writes the record from.
    //
    // Wired once the document is parsed, which is when their own file wires
    // it - at DOMContentLoaded - so the buttons below the banner's first tag
    // exist by then, and none is missed for having arrived in a later chunk.
    const wired = new WeakSet();
    const wire = banner => {
        if ( doc.readyState === 'loading' ) { return; }
        if ( wired.has(banner) ) { return; }
        wired.add(banner);
        try {
            const body = doc.body;
            if ( banner.parentNode === body && body !== null ) {
                if ( banner.classList.contains('ch-cookie-consent--top') ) {
                    body.style.marginTop = banner.offsetHeight + 'px';
                    banner.style.position = 'absolute';
                    banner.style.top = '0';
                    banner.style.left = '0';
                } else {
                    body.style.marginBottom = banner.offsetHeight + 'px';
                    banner.style.position = 'fixed';
                    banner.style.bottom = '0';
                    banner.style.left = '0';
                }
            }
        } catch ( ex ) {
        }
        const form = banner.querySelector('.ch-cookie-consent__form');
        if ( form !== null ) {
            for ( const btn of banner.querySelectorAll('.ch-cookie-consent__btn') ) {
                btn.addEventListener('click', event => {
                    event.preventDefault();
                    const clicked = event.currentTarget;
                    try {
                        const xhr = new w.XMLHttpRequest();
                        xhr.onload = ( ) => {
                            if ( xhr.status < 200 || xhr.status >= 300 ) { return; }
                            banner.style.display = 'none';
                            doc.dispatchEvent(new w.CustomEvent(
                                'cookie-consent-form-submit-successful',
                                { detail: clicked }
                            ));
                        };
                        xhr.open('POST', form.action ? form.action : w.location.href);
                        xhr.setRequestHeader('Content-Type',
                            'application/x-www-form-urlencoded');
                        xhr.send(serialize(form, clicked));
                        posted += 1;
                    } catch ( ex ) {
                    }
                    try {
                        doc.body.style.marginBottom = null;
                        doc.body.style.marginTop = null;
                    } catch ( ex ) {
                    }
                }, false);
            }
        }
        const details = banner.querySelector('.ch-cookie-consent__category-group');
        const toggle = banner.querySelector('.ch-cookie-consent__toggle-details');
        if ( details !== null && toggle !== null ) {
            toggle.addEventListener('click', ( ) => {
                const hidden = details.style.display !== 'block';
                details.style.display = hidden ? 'block' : 'none';
                const hide = toggle.querySelector('.ch-cookie-consent__toggle-details-hide');
                const show = toggle.querySelector('.ch-cookie-consent__toggle-details-show');
                if ( hide !== null ) { hide.style.display = hidden ? 'block' : 'none'; }
                if ( show !== null ) { show.style.display = hidden ? 'none' : 'block'; }
            });
        }
    };

    // And a banner once left stays left. The pass keeps running after load,
    // so without this a settings panel the site opens - its display:none
    // lifted - would be taken out by the next pass after any change to the
    // page, out from under the visitor who opened it.
    const kept = new WeakSet();
    //
    // And a banner that first turns up after the document is parsed is left
    // exactly as it came: not taken out, not wired, nothing said. Their
    // banner is rendered by their server into the page as it is first sent,
    // so the first pass once parsing is done - at the latest the one run
    // straight off DOMContentLoaded - has seen every one of those. One that
    // arrives later was put there by the page's own script: their show route
    // fetched behind a "cookie settings" link, the only place left to change
    // an answer. Their own file wires once, at DOMContentLoaded, and never
    // touches one that comes later, so the site that adds it wires it - and
    // wiring it here as well would post its form twice. Nor is it answered:
    // their event says a visitor clicked, and here a visitor only opened it.
    const seen = new WeakSet();
    const untouched = new WeakSet();
    let parsedOnce = false;
    let removed = 0;
    let left = 0;
    let posted = 0;
    const sweep = ( ) => {
        // Off the document's own live list where there is one, which a
        // browser keeps up as the page changes: the same banners in the same
        // order, without walking the page on every pass to find none.
        let nodes = [];
        try {
            nodes = Array.from(banners !== null
                ? banners
                : doc.querySelectorAll('.ch-cookie-consent'));
        } catch ( ex ) {
            return 0;
        }
        // Counted fresh each pass rather than added up, because the pass
        // runs again: left is how many of theirs are standing now, not how
        // many times one was looked at.
        let took = 0;
        let standing = 0;
        for ( const node of nodes ) {
            if ( node.parentNode === null ) { continue; }
            if ( parsedOnce && seen.has(node) === false ) { untouched.add(node); }
            seen.add(node);
            if ( untouched.has(node) ) {
                standing += 1;
                continue;
            }
            if ( kept.has(node) || written === 0 || outOfSight(node) ) {
                kept.add(node);
                standing += 1;
                wire(node);
                continue;
            }
            // Their event stands in for their click, so it goes out only
            // where a banner is answered - before it goes, so the button a
            // listener is handed is still in the document.
            tell();
            // Their event runs the page's own listeners right here, and one
            // of those may have taken the banner out itself - which still
            // answers it, so it is counted and the margins still cleared.
            if ( node.parentNode !== null ) {
                node.parentNode.removeChild(node);
            }
            removed += 1;
            took += 1;
        }
        // Their own submit clears both of these, because their positioning
        // sets one of them to the banner's height - so they are cleared where
        // their banner has gone, and left where it has not.
        left = standing;
        if ( took === 0 ) { return 0; }
        try {
            if ( doc.body !== null ) {
                doc.body.style.marginTop = null;
                doc.body.style.marginBottom = null;
            }
        } catch ( ex ) {
        }
        return 0;
    };

    // Their own event, from the end of their XHR handler:
    //
    //   var buttonEvent = new CustomEvent(
    //       'cookie-consent-form-submit-successful', { detail: event.target });
    //   document.dispatchEvent(buttonEvent);
    //
    // at the document, not bubbling, carrying the button that was clicked.
    // Theirs fires after a click, so it fires here only on the pass that
    // takes a banner of theirs out - never on a page with no banner to
    // answer, nor beside one left standing. Their README hands this event to
    // sites for "your custom functionality", and a site that reloads on it
    // would otherwise reload on every page this writes on, which is every
    // page.
    // Said once, from the pass that settles the answer rather than from the
    // top of the script: their banner is parsed one line below their script
    // tag, so at the point this is injected there is no form to read the
    // categories off and no banner to count. A line said here would report
    // refused=none on every page that loads the way a page actually loads.
    let said = 0;
    const report = ( ) => {
        if ( said !== 0 ) { return; }
        said += 1;
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' cookie=' + CONSENT_COOKIE +
            ' written=' + written +
            ' blocked=' + blocked +
            ' refused=' + (refused.length !== 0 ? refused.join(',') : 'none') +
            ' allowed=' + (allowed.length !== 0 ? allowed.join(',') : 'none') +
            ' removed=' + removed +
            ' told=' + told +
            ' banner=' + (left !== 0 ? 'left' : 'none') +
            ' parked=none posted=' + (left !== 0 ? 'onclick' : 'none') +
            ' logged=none'
        );
    };

    let told = 0;
    const tell = ( ) => {
        if ( told !== 0 ) { return; }
        // Theirs fires on a stored answer. Where not one write took, there
        // is no answer to announce, and a page that acts on this event would
        // be acting on a refusal that is not in their cookies.
        if ( written === 0 ) { return; }
        // By name first, then by the class their own form theme puts on every
        // one of their buttons. The last two overlap on every deployment
        // measured, so a test cannot tell them apart - the name is kept for a
        // theme that renders their button without their class.
        // Their save button is the one that posts a mixed answer, so it is
        // the one a filter naming categories would have pressed; their
        // functional-only button is the one that posts a flat refusal. A
        // simplified banner of theirs has no save at all, and then the
        // functional one is the closest thing there is.
        let button = null;
        try {
            if ( allowed.length !== 0 ) {
                button = doc.querySelector('[name="cookie_consent[save]"]');
            }
        } catch ( ex ) {
        }
        try {
            button = button || doc.querySelector(
                '[name="cookie_consent[use_only_functional_cookies]"]'
            ) || doc.querySelector('[name="cookie_consent[save]"]') ||
                doc.querySelector('.ch-cookie-consent__btn');
        } catch ( ex ) {
            // Whatever the first query found stands; this one only adds.
        }
        try {
            doc.dispatchEvent(new w.CustomEvent(
                'cookie-consent-form-submit-successful',
                { detail: button }
            ));
            told += 1;
        } catch ( ex ) {
        }
    };

    // The pass runs for as long as the page is open, on every batch of
    // changes, and their categories are read with an attribute selector that
    // walks every element in it - nearly all of what a pass costs. Once the
    // document is parsed and read, they are read again only where a form or a
    // banner of theirs has come or gone since: a panel loaded in later is a
    // new form, and nothing else brings them a new category. Counted off the
    // document's own live lists, which cost nothing to ask.
    let forms = null;
    let banners = null;
    try {
        forms = doc.forms;
        banners = doc.getElementsByClassName('ch-cookie-consent');
    } catch ( ex ) {
    }
    let seenForms = -1;
    let seenBanners = -1;
    let passes = 0;
    const pass = ( ) => {
        passes += 1;
        const parsed = doc.readyState !== 'loading';
        if (
            parsed === false || forms === null || banners === null ||
            forms.length !== seenForms || banners.length !== seenBanners
        ) {
            recordCategories();
        }
        let standing = 0;
        try {
            standing = banners !== null
                ? banners.length
                : doc.querySelectorAll('.ch-cookie-consent').length;
        } catch ( ex ) {
        }
        // Their banner is here, or the document is far enough along that it
        // is never coming: either way the answer is settled.
        const settled = standing !== 0 || doc.readyState !== 'loading';
        sweep();
        if ( settled ) { report(); }
        if ( parsed && forms !== null && banners !== null ) {
            seenForms = forms.length;
            seenBanners = banners.length;
        }
        if ( parsed ) { parsedOnce = true; }
        return 0;
    };

    pass();

    // Their banner is parsed just below their script tag, so the pass runs
    // again as the document arrives.
    consentRRDeferred(w, doc, pass, '');

    /**************************************************************************/

    // Their one other global, verbatim - a top-level function declaration in
    // their file, so a page can reach it. It touches no network.
    const serialize = function serializeForm(form, clickedButton) {
        const serialized = [];
        for ( let i = 0; i < form.elements.length; i++ ) {
            const field = form.elements[i];
            if (
                (field.type !== 'checkbox' && field.type !== 'radio' &&
                    field.type !== 'button') || field.checked
            ) {
                serialized.push(
                    encodeURIComponent(field.name) + '=' +
                    encodeURIComponent(field.value)
                );
            }
        }
        serialized.push(
            encodeURIComponent(clickedButton.getAttribute('name')) + '='
        );
        return serialized.join('&');
    };

    try {
        w.serializeForm = serialize;
    } catch ( ex ) {
    }

    /**************************************************************************/

    try {
        Object.defineProperty(w, 'chCookieConsentRR', {
            value: {
                name: NAME,
                version: VERSION,
                mode: allowEmbeds === true ? 'reject-unblock' : 'reject',
                state: function() {
                    return {
                        consent: CONSENT_COOKIE,
                        stamp: stamp,
                        key: key,
                        refused: refused.slice(),
                        allowed: allowed.slice(),
                        written: written,
                        blocked: blocked,
                        removed: removed,
                        left: left,
                        told: told,
                        posted: posted,
                        passes: passes,
                    };
                },
            },
            configurable: true,
            enumerable: false,
            writable: true,
        });
    } catch ( ex ) {
    }

}
