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

    Shared implementation for complianz-accept.js / complianz-reject.js.

    Complianz is a WordPress plugin, so unlike every other CMP here it is
    served first-party from the site's own wp-content path - and under more
    than one name: complianz-gdpr, complianz-gdpr-premium, and a theme that
    vendors it under its own (fhoke-support/dist/js). The filter matches the
    file, not a host.

    Read off their own cookiebanner script rather than their docs.

    NOTHING ABOUT THEIR RECORD CAN BE HARDCODED. Every cookie name is
    complianz.prefix + name, and the prefix, the expiry, the policy id, the
    consent type and the region all come from a 'complianz' object the page
    declares before this script would have run. So this reads that object and
    follows it, with their own defaults where a field is missing.

    Their categories, in their order:

      functional   always consented, their cmplz_has_consent returns true for
                   it before reading anything
      preferences
      statistics
      marketing

    Three things here are theirs and would be easy to get wrong:

    1. AN EMPTY COOKIE CAN MEAN YES. Their cmplz_has_consent is

         cmplz_do_not_track()
             ? cmplz_get_cookie(c) === 'allow'
             : (complianz.consenttype === 'optout' ||
                complianz.consenttype === 'other') &&
               cmplz_get_cookie(c) === '' || cmplz_get_cookie(c) === 'allow'

       so on an opt-out or "other" configuration an *absent* record reads as
       consent. A refusal therefore has to write 'deny' explicitly; writing
       nothing would consent on exactly the sites that assume consent.

    2. THE POLICY ID IS PART OF THE RECORD. Their
       cmplz_check_cookie_policy_id compares the stored id against
       complianz.current_policy_id and, on a mismatch, calls
       cmplz_deny_all(), re-shows the banner and clears every cmplz cookie.
       A record written without the current id is wiped on the next page and
       the banner comes back.

    3. A DECISION AND A LOAD ARE TOLD DIFFERENTLY. cmplz_set_consent, which
       runs when a choice is made, ends in one cmplz_status_change for that
       category, { category, value, region, categories }, and a call into the
       WordPress Consent API. A page load says none of that - their
       conditionally_show_banner, on every load, says
         wp_consent_type_defined, cmplz_before_cookiebanner,
         cmplz_before_categories_consent, then per consented category its
         tag-manager event and cmplz_before_category (and for any but
         functional cmplz_enable_category and, once, cmplz_run_after_all_scripts),
         cmplz_cookie_banner_data, the body classes, cmplz_fire_categories
         with source 'init', cmplz_banner_status, cmplz_cookie_warning_loaded.
       Telling a load as a decision told a page "consent just changed" on every
       page - which, on a site that reloads when marketing turns to allow, is a
       reload on every page under accept.
       Their script does this the moment it runs, without waiting for the
       document, and the redirect runs where their script would have, so the
       moment is theirs too.

    Their do-not-track handling is left alone. cmplz_do_not_track() reads
    navigator.globalPrivacyControl and navigator.doNotTrack, and a visitor who
    has set either has already said something this resource should not talk
    over.

*/

// @include ../../shared/lib/deferred.js

function consentRRComplianz(mode) {
    const w = window;
    const doc = w.document;

    const accept = mode === 'accept';
    // Refuse every category as the reject mode does, and free the embeds a
    // site most often withholds anyway. Their own button takes this path on a
    // clean_cookies tenant - complianz.js 7.5.10, their click handler for
    // .cmplz-accept-category: cmplz_set_service_consent(service, true) and
    // cmplz_enable_category('', service), with no category flipped. So the
    // grant here is per service, and cmplz_has_consent still answers no for
    // marketing: a tag that is not one of these embeds stays parked.
    const asked = mode === 'reject-unblock';
    const NAME = 'complianz-' + mode;
    const VERSION = '@@VERSION@@';

    // Theirs, in their order. functional is first and always consented.
    const CATEGORIES = [ 'functional', 'preferences', 'statistics', 'marketing' ];

    const say = what => {
        try {
            w.console.info('[consent-rr] ' + NAME + ' ' + VERSION + ' ' + what);
        } catch(ex) {
        }
    };

    /**************************************************************************/

    // The page's own configuration, with their defaults where a field is
    // absent. Reading it is not optional: the cookie prefix alone makes a
    // hardcoded name wrong.
    const config = ( ) => {
        let given = null;
        try {
            given = w.complianz;
        } catch(ex) {
        }
        if ( given === null || typeof given !== 'object' ) { given = {}; }
        const take = (key, fallback) => {
            try {
                const value = given[key];
                if ( value === undefined || value === null ) { return fallback; }
                return value;
            } catch(ex) {
            }
            return fallback;
        };
        return {
            prefix: String(take('prefix', 'cmplz_')),
            expiry: Number(take('cookie_expiry', 365)) || 365,
            policyId: take('current_policy_id', ''),
            consentType: String(take('consenttype', 'optin')),
            region: take('region', ''),
            // Their cmplz_get_cookie_domain: the domain only where the site
            // asked for root cookies, and never a short or localhost one -
            //   Number(set_cookies_on_root) === 1 &&
            //   cookie_domain.length > 3 && !cookie_domain.includes('localhost')
            // - and host-only otherwise. Their PHP prints cookie_domain
            // whatever the switch says, so reading it alone would scope the
            // record wider than theirs and leave their own host-only allow
            // standing beside it, first in what their server reads.
            domain: (( ) => {
                const domain = String(take('cookie_domain', ''));
                if ( Number(take('set_cookies_on_root', 0)) !== 1 ) { return ''; }
                if ( domain.length <= 3 || domain.includes('localhost') ) {
                    return '';
                }
                return domain;
            })(),
            path: String(take('cookie_path', '/')) || '/',
            cleanCookies: Number(take('clean_cookies', 0)) === 1,
            tmCategories: Number(take('tm_categories', 0)) === 1,
            tcf: Number(take('tcf_active', 0)) === 1,
            // Their do_not_track_enabled: the site's own switch for whether a
            // browser signal changes anything. Only the unblock reads it, and
            // only because the unblock is the mode that consents.
            doNotTrack: Boolean(take('do_not_track_enabled', 0)),
        };
    };

    const cfg = config();

    // Their cmplz_do_not_track(), expression for expression:
    //   !!( complianz.do_not_track_enabled && ( gpc || dnt ) )
    // With it true their own script shows no banner at all and their
    // cmplz_has_consent stops applying the consenttype default, reading the
    // stored value alone - so on such a visitor their CMP consents to nothing
    // it was not explicitly told to. A refusal is already as strong as that
    // signal, which is why -reject does not read it; the unblock CONSENTS, so
    // it has to. tarteaucitron's is the same case: with their own switch on it
    // now consents to nothing.
    //
    // The consequence, said plainly because it is large: Brave sends GPC by
    // default, so on a tenant that ticked this box every Brave visitor gets
    // the refusal and no embed. That is what their own CMP does for that
    // visitor, and being more permissive than the script being replaced is the
    // one thing a stub here must never be.
    const standDown = asked && (( ) => {
        if ( cfg.doNotTrack === false ) { return false; }
        try {
            const nav = w.navigator;
            if ( 'globalPrivacyControl' in nav && nav.globalPrivacyControl ) {
                return true;
            }
            if ( 'doNotTrack' in nav && nav.doNotTrack === '1' ) { return true; }
        } catch(ex) {
        }
        return false;
    })();

    // One gate, not one per path: with this false every branch below behaves
    // exactly as the plain refusal does.
    const unblock = asked && standDown === false;

    /**************************************************************************/

    const readCookie = name => {
        const want = cfg.prefix + name + '=';
        try {
            for ( const part of String(doc.cookie).split(';') ) {
                const one = part.trim();
                if ( one.startsWith(want) === false ) { continue; }
                return one.slice(want.length);
            }
        } catch(ex) {
        }
        return '';
    };

    // Their writer, including the prefix switch their own cmplz_set_cookie
    // takes as its third argument: a page can ask for an unprefixed name.
    const writeCookie = (name, value, prefixed) => {
        const key = (prefixed === false ? '' : cfg.prefix) + name;
        const when = new Date();
        when.setTime(when.getTime() + cfg.expiry * 86400000);
        let out = key + '=' + value +
            ';SameSite=Lax' +
            (String(w.location.protocol) === 'https:' ? ';secure' : '') +
            ';expires=' + when.toUTCString();
        if ( cfg.domain !== '' ) { out += ';domain=' + cfg.domain; }
        out += ';path=' + cfg.path;
        try {
            doc.cookie = out;
            return true;
        } catch(ex) {
        }
        return false;
    };

    /**************************************************************************/

    const consentedFor = category => {
        if ( category === 'functional' ) { return true; }
        return accept;
    };

    const acceptedCategories = ( ) =>
        CATEGORIES.filter(category => consentedFor(category));

    const highest = ( ) => {
        for ( const category of [ 'marketing', 'statistics', 'preferences' ] ) {
            if ( consentedFor(category) ) { return category; }
        }
        return 'functional';
    };

    // Theirs hands its whole configuration object to cmplz_cookie_banner_data.
    const configObject = ( ) => {
        try {
            const given = w.complianz;
            if ( given !== null && typeof given === 'object' ) { return given; }
        } catch(ex) {
        }
        return {};
    };

    // Their auto-blocker parks a tag with the category and, optionally, the
    // service on the element. Both are read rather than assumed, because a
    // service is a tenant's own name.
    // The embeds a site most often withholds, matched by host on the url the
    // tag would load, as cookiescript's unblock matches them. What loads is
    // still the network's to block, as anything else is.
    const EMBED_HOST =
        /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|vimeo\.com|vimeocdn\.com)$/;
    const MAPS_HOST =
        /^maps\.(?:googleapis\.com|gstatic\.com|google\.[a-z]{2,3}(?:\.[a-z]{2})?)$/;

    const isEmbed = value => {
        if ( typeof value !== 'string' || value === '' ) { return false; }
        try {
            const url = new URL(value, doc.baseURI);
            if ( url.protocol !== 'https:' && url.protocol !== 'http:' ) {
                return false;
            }
            const host = url.hostname.toLowerCase();
            return EMBED_HOST.test(host) || MAPS_HOST.test(host);
        } catch(ex) {
        }
        return false;
    };

    // Where their blocker put the real url, in the order their own release
    // reads them.
    const parkedUrl = node => {
        for ( const name of [
            'data-src-cmplz', 'data-src', 'data-cmplz-src', 'data-href',
        ] ) {
            try {
                const value = node.getAttribute(name);
                if ( value !== null && value !== '' ) { return value; }
            } catch(ex) {
            }
        }
        return '';
    };

    // The services freed here, which is what the record says yes to and what
    // their own readers are told. It grows as the document arrives, so the
    // services half of the record is written again whenever it does.
    const unblocked = new Set();

    const parked = added => {
        const out = [];
        try {
            const nodes = consentRRDeferredFind(doc, added,
                '[data-category], [data-service]');
            for ( const node of Array.from(nodes) ) {
                out.push(node);
            }
        } catch(ex) {
        }
        return out;
    };

    const services = ( ) => {
        const out = [];
        for ( const node of parked() ) {
            let name = '';
            try {
                name = String(node.getAttribute('data-service') || '');
            } catch(ex) {
            }
            if ( name === '' || name === 'general' ) { continue; }
            if ( out.includes(name) === false ) { out.push(name); }
        }
        return out;
    };

    const servicesConsented = named => {
        const map = {};
        for ( const service of named || services() ) { map[service] = accept; }
        return map;
    };

    /**************************************************************************/

    // Their record, in the five cookies their own decision writes.
    const writeRecord = ( ) => {
        let wrote = 0;
        for ( const category of CATEGORIES ) {
            const value = consentedFor(category) ? 'allow' : 'deny';
            if ( writeCookie(category, value) ) { wrote += 1; }
        }
        // Without this their cmplz_check_cookie_policy_id denies everything,
        // clears every cmplz cookie and shows the banner again on the next
        // page.
        if ( cfg.policyId !== '' ) {
            writeCookie('policy_id', String(cfg.policyId));
        }
        writeCookie('banner-status', 'dismissed');
        const taken = acceptedCategories();
        try {
            writeCookie('saved_categories', JSON.stringify(taken));
        } catch(ex) {
        }
        const named = services();
        const map = consentedMap(named);
        for ( const service of unblocked ) {
            if ( named.includes(service) === false ) { named.push(service); }
        }
        try {
            writeCookie('consented_services', JSON.stringify(map));
            writeCookie('saved_services', JSON.stringify(map));
        } catch(ex) {
        }
        return { wrote, services: named.length, named };
    };

    /**************************************************************************/

    const fire = (name, detail) => {
        try {
            let event = null;
            try {
                event = new w.CustomEvent(name, { detail });
            } catch(ex) {
                event = doc.createEvent('CustomEvent');
                event.initCustomEvent(name, false, false, detail || null);
            }
            doc.dispatchEvent(event);
            return true;
        } catch(ex) {
        }
        return false;
    };

    // The WordPress Consent API, told what theirs tells it from
    // cmplz_set_consent. Safe on every load where cmplz_status_change is not:
    // their wp_set_consent writes its own cookie and says nothing at all
    // where the value has not changed, so the first load records the answer
    // and the rest are quiet. Without it a plugin gated on wp_has_consent
    // never hears the accept resource's yes.
    const tellWp = categories => {
        if ( typeof w.wp_set_consent !== 'function' ) { return false; }
        for ( const category of categories ) {
            try {
                w.wp_set_consent(category, consentedFor(category) ? 'allow' : 'deny');
                if ( category === 'statistics' ) {
                    w.wp_set_consent('statistics-anonymous', 'allow');
                }
            } catch(ex) {
            }
        }
        return true;
    };

    // The tail of their cmplz_set_consent, for the one category a page set:
    // the WordPress Consent API told, then cmplz_status_change.
    const tellChoice = category => {
        const value = consentedFor(category) ? 'allow' : 'deny';
        tellWp([ category ]);
        fire('cmplz_status_change', {
            category,
            value,
            region: cfg.region,
            categories: acceptedCategories(),
        });
    };

    // Their body classes: cmplz- and each consented category and service,
    // the region and the consent type, after clearing their own.
    const bodyClasses = known => {
        const body = doc.body;
        if ( body === null || body === undefined ) { return false; }
        const list = body.classList;
        for ( let i = list.length - 1; i >= 0; i-- ) {
            if ( list[i].startsWith('cmplz-') && list[i] !== 'cmplz-document' ) {
                list.remove(list[i]);
            }
        }
        for ( const category of acceptedCategories() ) {
            list.add('cmplz-' + category);
        }
        for ( const service of unblocked ) {
            try {
                list.add('cmplz-' + service);
            } catch(ex) {
            }
        }
        if ( accept ) {
            const named = Array.isArray(known) ? known : services();
            for ( const service of named ) {
                // A service is the page's own text, and a class token holds
                // no space: one with a space would throw and stop the rest.
                if ( /\s/.test(service) ) { continue; }
                list.add('cmplz-' + service);
            }
        }
        if ( String(cfg.region) !== '' ) { list.add('cmplz-' + cfg.region); }
        list.add('cmplz-' + cfg.consentType);
        fire('cmplz_set_category_as_bodyclass');
        return true;
    };

    // Their tag-manager event, once per category, where the site has their
    // tag-manager categories on: the dataLayer event a GTM trigger waits for.
    const tagManager = category => {
        if ( cfg.tmCategories === false ) { return; }
        try {
            w.dataLayer = w.dataLayer || [];
            w.dataLayer.push({ event: 'cmplz_event_' + category });
        } catch(ex) {
        }
        fire('cmplz_tag_manager_event', category);
    };

    // Their conditionally_show_banner, in their order, as every page load
    // tells it. Nothing in here says a choice was made.
    const load = named => {
        let told = 0;
        try {
            w.wp_consent_type = cfg.consentType;
        } catch(ex) {
        }
        const say_ = (name, detail) => { if ( fire(name, detail) ) { told += 1; } };
        say_('wp_consent_type_defined');
        say_('cmplz_before_cookiebanner');
        const consented = acceptedCategories();
        say_('cmplz_before_categories_consent', {
            categories: consented,
            region: cfg.region,
        });
        // One look at the page for its services, not one per category.
        const serviceMap = accept ? servicesConsented(named) : {};
        let afterAll = false;
        for ( const category of consented ) {
            tagManager(category);
            say_('cmplz_before_category', {
                category,
                categories: consented,
                region: cfg.region,
            });
            if ( category === 'functional' ) { continue; }
            say_('cmplz_enable_category', {
                category,
                service: 'do_not_match',
                categories: consented,
                services: serviceMap,
                region: cfg.region,
            });
            if ( afterAll ) { continue; }
            afterAll = true;
            say_('cmplz_run_after_all_scripts', category);
        }
        say_('cmplz_cookie_banner_data', configObject());
        if ( bodyClasses(Object.keys(serviceMap)) === false ) {
            try {
                doc.addEventListener('DOMContentLoaded', bodyClasses, { once: true });
            } catch(ex) {
            }
        }
        say_('cmplz_fire_categories', {
            category: highest(),
            categories: consented,
            region: cfg.region,
            source: 'init',
        });
        say_('cmplz_banner_status', 'dismissed');
        say_('cmplz_cookie_warning_loaded', cfg.region);
        return told;
    };

    /**************************************************************************/

    // Their cmplz_is_web_url: no scheme, or http or https, once the control
    // characters and spaces a browser ignores are out. A parked javascript:
    // or data: url is left parked, as theirs leaves it.
    const isWebUrl = src => {
        if ( typeof src !== 'string' ) { return false; }
        const scheme = src.replace(/[\u0000-\u0020]+/g, '')
            .match(/^([a-z][a-z0-9+.-]*):/i);
        return scheme === null || /^https?$/i.test(scheme[1]);
    };

    // A parked script cannot be un-parked in place: the browser has already
    // skipped it. A copy is what runs, in its place, carrying its attributes
    // as their cmplzCopyAttributes does - the nonce a CSP asks for, the id,
    // the integrity - all but the parked type and async.
    const releaseScript = node => {
        const attr = name => node.getAttribute(name);
        const src = attr('data-cmplz-src') || attr('data-src');
        if ( src !== null && isWebUrl(src) === false ) { return; }
        const copy = doc.createElement('script');
        for ( const attribute of Array.from(node.attributes) ) {
            const name = attribute.name;
            if ( name === 'type' || name === 'async' || name === 'src' ) { continue; }
            copy.setAttribute(name, attribute.value);
        }
        // Off the element: the browser empties the attribute once parsed.
        const nonce = node.nonce || attr('nonce') || '';
        if ( nonce !== '' ) { copy.setAttribute('nonce', nonce); }
        const type = attr('data-script-type');
        copy.type = type !== null && type !== 'text/plain'
            ? type
            : 'text/javascript';
        if ( src !== null ) {
            copy.src = src;
            copy.async = false;
        } else {
            copy.textContent = String(node.textContent || '');
        }
        copy.classList.add('cmplz-activated');
        node.parentNode.insertBefore(copy, node.nextSibling);
        node.parentNode.removeChild(node);
        if ( src === null ) { return; }
        loading.add(copy);
        const done = ( ) => {
            loading.delete(copy);
            recheck();
        };
        copy.addEventListener('load', done);
        copy.addEventListener('error', done);
    };

    // Their data-waitfor: a parked script carrying it runs only once a
    // script whose src - or, inline, whose code - contains that text has
    // loaded. Theirs waits on a match that never comes, on an error, and
    // keeps one waiting tag per key; here a tag waits only while a script
    // this is itself freeing still matches - parked, or freed and loading -
    // goes on after an error too, and every waiting tag runs.
    const loading = new Set();
    const held = [];
    const awaited = key => {
        for ( const copy of loading ) {
            if ( String(copy.getAttribute('src')).includes(key) ) { return true; }
        }
        for ( const node of parked() ) {
            if ( node.tagName !== 'SCRIPT' ) { continue; }
            // A waiting tag itself is marked so before it is held, and its
            // own code may well call what it waits for.
            if ( node.classList.contains('cmplz-activated') ) { continue; }
            if ( node.getAttribute('data-category') === 'functional' ) { continue; }
            const src = node.getAttribute('data-cmplz-src') ||
                node.getAttribute('data-src') || '';
            if ( src.includes(key) ) { return true; }
            if ( String(node.textContent || '').includes(key) ) { return true; }
        }
        return false;
    };
    // In document order, each once nothing it waits on is left. Freeing one
    // only adds to what is loading, so one pass over the list is enough.
    const recheck = ( ) => {
        for ( const entry of held.slice() ) {
            try {
                if ( awaited(entry.key) ) { continue; }
            } catch(ex) {
            }
            held.splice(held.indexOf(entry), 1);
            try {
                releaseScript(entry.node);
            } catch(ex) {
            }
        }
    };

    // Reviving a parked tag the way theirs does, which is only reached in
    // accept mode. A refusal leaves every one of them exactly where it is -
    // that is the whole point of their blocker, and this does not undo it.
    // Their own removal, for one service: the notice carrying that service,
    // or a notice holding an element that carries it, as their
    // cmplz_enable_category does with its '[data-service="x"]' selector.
    // The service is read back off each notice rather than written into a
    // selector: it is the page's own text - their own guard beside this one
    // says so - and a crafted one closes the attribute and matches wider.
    // Measured with data-service='a"], .cmplz-blocked-content-notice
    // [data-category="marketing': a visitor's post carrying that and an
    // embed-host url took away the notice for a service nobody consented to.
    const noticeFor = (notice, service) => {
        try {
            if ( notice.getAttribute('data-service') === service ) { return true; }
            for ( const inner of notice.querySelectorAll('[data-service]') ) {
                if ( inner.getAttribute('data-service') === service ) { return true; }
            }
        } catch(ex) {
        }
        return false;
    };

    const dropNotices = names => {
        if ( names.length === 0 ) { return; }
        let notices = [];
        try {
            notices = Array.from(
                doc.querySelectorAll('.cmplz-blocked-content-notice')
            );
        } catch(ex) {
            return;
        }
        for ( const notice of notices ) {
            if ( names.some(name => noticeFor(notice, name)) === false ) {
                continue;
            }
            try {
                notice.parentNode.removeChild(notice);
            } catch(ex) {
            }
        }
    };

    // Only a name a cookie can carry: this map goes into one as raw JSON,
    // and a ; in a page's data-service ends the value there, leaving a
    // record their reader - and listed() below - cannot parse, so every
    // service read as never denied. JSON escapes the control characters.
    const cookieSafe = service => service.indexOf(';') === -1;

    // What their cmplz_get_all_service_consents answers: every service the
    // page parked, against whether this resource consented to it. A service
    // freed by the unblock says yes while the categories still say no - their
    // own clean_cookies path writes exactly that pair, and without it the page
    // shows a playing video while cmplz_has_service_consent tells the site
    // there is no consent for it.
    const consentedMap = known => {
        const map = {};
        for ( const service of (Array.isArray(known) ? known : services()) ) {
            if ( cookieSafe(service) ) { map[service] = accept; }
        }
        for ( const service of unblocked ) {
            if ( cookieSafe(service) ) { map[service] = true; }
        }
        return map;
    };

    // What this pass released, so the notices come off in one sweep rather
    // than one document-wide query per embed. Still after the release, which
    // is the whole point of noting it here instead of at the gate.
    let released = [];

    const noted = service => {
        if ( unblock === false ) { return; }
        if ( service === '' || service === 'general' ) { return; }
        unblocked.add(service);
        if ( released.includes(service) === false ) { released.push(service); }
    };

    const revive = added => {
        if ( accept === false && unblock === false ) { return 0; }
        released = [];
        let count = 0;
        // Their placeholder notices go first, so the page is not left with a
        // "click to accept" box over content that has been released. Under
        // unblock only the freed service's own notice goes, below: the rest
        // are still a decision the visitor has not been asked for.
        try {
            const notices = accept ? consentRRDeferredFind(doc, added,
                '.cmplz-blocked-content-notice') : [];
            for ( const notice of Array.from(notices) ) {
                try {
                    notice.parentNode.removeChild(notice);
                } catch(ex) {
                }
            }
        } catch(ex) {
        }
        for ( const node of parked(added) ) {
            let category = '';
            try {
                category = String(node.getAttribute('data-category') || '');
            } catch(ex) {
            }
            if ( category === 'functional' ) { continue; }
            try {
                if ( node.classList.contains('cmplz-activated') ) { continue; }
            } catch(ex) {
            }
            // Under unblock, only the embeds - by the host the tag would
            // load, not by the category a site filed it under.
            let service = '';
            try {
                service = String(node.getAttribute('data-service') || '');
            } catch(ex) {
            }
            if ( unblock && isEmbed(parkedUrl(node)) === false ) { continue; }
            let tag = '';
            try {
                tag = String(node.tagName || '').toUpperCase();
            } catch(ex) {
            }
            const attr = name => {
                try {
                    return node.getAttribute(name);
                } catch(ex) {
                }
                return null;
            };
            try {
                node.classList.add('cmplz-activated');
            } catch(ex) {
            }
            // Their own attribute names, which differ per element: a link
            // carries data-href, an image or a frame data-src-cmplz, and a
            // script data-cmplz-src - their blocker's str_replace of src= -
            // with its real type parked alongside it. data-src is read after
            // it, for a parked script that carries that instead.
            try {
                if ( tag === 'LINK' ) {
                    const href = attr('data-href');
                    if ( href !== null && isWebUrl(href) ) { node.setAttribute('href', href); }
                    noted(service);
                    count += 1;
                    continue;
                }
                if ( tag === 'IMG' || tag === 'IFRAME' ) {
                    let src = attr('data-src-cmplz') || attr('data-src');
                    if ( src !== null && isWebUrl(src) ) {
                        // Theirs puts a frame's url in the attribute its
                        // data-cmplz-target names - a lazy loader's - with
                        // the autoplay=1 that attribute held, and makes
                        // either lazy under data-deferlazy. Only src or a
                        // data- name: never a handler.
                        let target = 'src';
                        if ( tag === 'IFRAME' ) {
                            const named = attr('data-cmplz-target');
                            if ( named && /^(src|data-[a-z0-9_-]+)$/i.test(named) ) {
                                target = named;
                            }
                            if ( /[?&]autoplay=1(?:[&#]|$)/.test(attr(target) || '') ) {
                                src += '&autoplay=1';
                            }
                        }
                        if ( attr('data-deferlazy') ) {
                            node.setAttribute('loading', 'lazy');
                        }
                        node.setAttribute(target, src);
                    }
                    noted(service);
                    count += 1;
                    continue;
                }
                if ( tag === 'SCRIPT' ) {
                    const key = attr('data-waitfor');
                    if ( typeof key === 'string' && key !== '' && awaited(key) ) {
                        held.push({ key, node });
                    } else {
                        releaseScript(node);
                    }
                    noted(service);
                    count += 1;
                    continue;
                }
            } catch(ex) {
            }
        }
        recheck();
        dropNotices(released);
        return count;
    };

    /**************************************************************************/

    // Their TCF mode: the refusal answered in place of their build, which the
    // list keeps out. Only where the page turned it on, and only in a build
    // that carries the TCF layer - which the accept resource does not, because
    // this layer is a refusal and answering an accept with one would be worse
    // than answering nothing.
    //
    // SO ON A tcf_active SITE THE ACCEPT BUILD ANSWERS NOTHING, and the line
    // here used to say that was "left to their build", which is not true twice
    // over: the list redirects pro/tcf/build/index.js to noopjs, and even
    // unblocked their build cannot answer, because it calls CmpApi.update()
    // only from their banner script's own decision path and that script is
    // what the resource replaced. Reproduced against the built resources on a
    // page carrying the IAB stub: complianz-reject replaces __tcfapi and
    // answers getTCData; complianz-accept leaves it theirs and the calls sit in
    // the stub's queue for good. tcf_active is on for two of the seven tenants
    // read in December 2026 - disclose.tv and mundo.com - and the shipped list
    // points at the refusal, so this is the opt-in accept user on a Premium TCF
    // site. Closing it means a grant mode in complianz-tcf.js, the way
    // didomi-tcf.js carries both.
    const answerTcf = ( ) => {
        if ( cfg.tcf === false ) { return 'off'; }
        if ( typeof consentRRComplianzTcf !== 'function' ) { return 'left'; }
        let settings = null;
        try {
            settings = w.cmplz_tcf;
        } catch(ex) {
        }
        const layer = consentRRComplianzTcf(settings);
        if ( layer.install() === false ) { return 'failed'; }
        // Their stored string, rewritten where there is one, and their
        // additional-consent string dropped, as their own save does when no
        // vendor is consented.
        try {
            const store = w.localStorage;
            if ( store.getItem('cmplz_tcf_consent') !== null ) {
                store.setItem('cmplz_tcf_consent', layer.tcString);
            }
            store.removeItem('cmplz_ac_string');
        } catch(ex) {
        }
        return 'refused';
    };

    /**************************************************************************/

    // Whether their consented_services record names a service, as theirs
    // parses it.
    const listed = service => {
        try {
            const map = JSON.parse(readCookie('consented_services'));
            return map !== null && typeof map === 'object' &&
                Object.prototype.hasOwnProperty.call(map, service);
        } catch(ex) {
        }
        return false;
    };

    // Their public surface, which other scripts on the page call. Every name
    // here is one theirs puts on the window.
    const install = ( ) => {
        const api = {
            cmplz_get_cookie: name => readCookie(String(name)),
            cmplz_set_cookie: (name, value, prefixed) =>
                writeCookie(String(name), String(value), prefixed),
            cmplz_has_consent: category => {
                // Their own shortcut, and their bot allowance, in their order.
                const want = String(category);
                if ( want === 'functional' ) { return true; }
                return consentedFor(want);
            },
            cmplz_in_array: (value, list) => {
                try {
                    return list.includes(value);
                } catch(ex) {
                }
                return false;
            },
            cmplz_get_banner_status: ( ) => readCookie('banner-status'),
            cmplz_set_banner_status: status => {
                writeCookie('banner-status', String(status));
                fire('cmplz_banner_status', String(status));
            },
            // Theirs falls back to functional, not to nothing.
            cmplz_highest_accepted_category: highest,
            // Theirs, off the services record: a service it does not name is
            // not denied, and answers for its category. One it names answers
            // the mode, which is what this wrote there - a page that writes a
            // yes into that record is arguing with the filter, as below.
            cmplz_is_service_denied: service => {
                if ( unblocked.has(String(service)) ) { return false; }
                if ( listed(service) === false ) { return false; }
                return accept === false;
            },
            cmplz_has_service_consent: (service, category) => {
                if ( unblocked.has(String(service)) ) { return true; }
                if ( listed(service) === false ) {
                    return api.cmplz_has_consent(category);
                }
                return accept;
            },
            cmplz_set_consent: (category, value) => {
                // A page may drive the decision. Honour it only where it
                // agrees with the mode: a refusal asked to allow marketing is
                // a page arguing with the filter, and the filter wins.
                const name = String(category);
                const want = String(value) === 'allow';
                if ( want !== accept && name !== 'functional' ) {
                    return false;
                }
                // Theirs does nothing at all where the value is already the
                // stored one: no cookie, no WordPress call, no event.
                const stored = consentedFor(name) ? 'allow' : 'deny';
                if ( readCookie(name) === stored ) { return true; }
                writeRecord();
                tellChoice(String(category));
                return true;
            },
            cmplz_accept_all: ( ) => accept,
            cmplz_deny_all: ( ) => accept === false,
            cmplzScriptLoaded: true,
            // Three of their page-level functions their own integrations call
            // from inline scripts: Beaver Builder PowerPack's every two
            // seconds, Elementor's on every popup. Nothing here builds their
            // placeholder containers, so the first has nothing to do.
            cmplz_set_blocked_content_container: ( ) => {},
            cmplz_remove_placeholder: obj => {
                try {
                    const box = obj.closest('.cmplz-blocked-content-container');
                    if ( box ) {
                        box.classList.remove('cmplz-blocked-content-container',
                            'cmplz-placeholder-' +
                            box.getAttribute('data-placeholder_class_index'));
                    }
                    obj.classList.remove('cmplz-iframe-styles', 'cmplz-iframe',
                        'video-wrap');
                } catch(ex) {
                }
            },
            cmplz_get_services_on_page: ( ) => {
                const out = [];
                try {
                    for ( const node of doc.querySelectorAll('[data-service]') ) {
                        out.push({
                            category: node.getAttribute('data-category'),
                            service: node.getAttribute('data-service'),
                        });
                    }
                } catch(ex) {
                }
                return out;
            },
        };
        // What a second copy looks for, to say it was this and not theirs.
        api.cmplz_set_consent.consentRR = VERSION;
        for ( const name of Object.keys(api) ) {
            try {
                w[name] = api[name];
            } catch(ex) {
            }
        }
        try {
            w.cmplz_categories = CATEGORIES.slice();
            w.cmplz_accepted_categories = ( ) => acceptedCategories();
        } catch(ex) {
        }
    };

    /**************************************************************************/

    let there = null;
    try {
        there = w.cmplz_set_consent;
    } catch(ex) {
    }
    if ( typeof there === 'function' ) {
        say('kept=' + (there.consentRR !== undefined ? 'consent-rr' : 'theirs'));
        return;
    }

    install();
    const record = writeRecord();
    const tcf = answerTcf();
    let revived = 0;
    // Only where there is something to free: a mode that frees nothing by
    // design does not want an observer watching the page for it.
    if ( accept || unblock ) {
        consentRRDeferred(w, doc, added => {
            // A resource runs at document_start, so the first record was
            // written before any of these tags existed. Whatever a later pass
            // frees has to reach the record too, or their own reader answers
            // no for a service whose video is already playing.
            const before = new Set(unblocked);
            const freed = revive(added);
            revived += freed;
            if ( unblocked.size !== before.size ) {
                // writeRecord hands back the service list it just read off
                // the page, so the map below does not read it again.
                let named = null;
                try {
                    named = writeRecord().named;
                } catch(ex) {
                }
                // Their cmplz_enable_category('', service) dispatches the
                // event with that service in its detail, after the consent is
                // stored - and their own cmplzLoadConsentAreaContent listens
                // for it, as do nine of their plugin integrations (divi,
                // elementor, hubspot, wp-rocket, lazy-loader, yotu). Freeing
                // the embed without it leaves every one of those unaware that
                // the service it waits on is live. category is do_not_match
                // because theirs substitutes that for the empty one it is
                // called with.
                // One map and one category list for the whole pass: each
                // read the document, so building them per service made the
                // cost of a page's embeds quadratic in its size.
                let consented = [];
                let map = {};
                try {
                    consented = acceptedCategories();
                    map = consentedMap(named);
                } catch(ex) {
                }
                for ( const service of unblocked ) {
                    if ( before.has(service) ) { continue; }
                    try {
                        fire('cmplz_enable_category', {
                            category: 'do_not_match',
                            service,
                            categories: consented,
                            services: map,
                            region: cfg.region,
                        });
                    } catch(ex) {
                    }
                }
            }
            return freed;
        }, NAME + ' ' + VERSION);
    }
    const told = load(record.named);

    // Their API's script can come after this one; then it is told once the
    // document is in.
    if ( tellWp(CATEGORIES) === false ) {
        try {
            if ( doc.readyState === 'loading' ) {
                doc.addEventListener('DOMContentLoaded', ( ) => {
                    tellWp(CATEGORIES);
                }, { once: true });
            }
        } catch(ex) {
        }
    }

    say('categories=' + (accept ? 'all' : 'functional') +
        (asked ? ' embeds=' + (standDown ? 'dnt' : (unblocked.size !== 0
            ? Array.from(unblocked).join(',')
            : 'none-yet')) : '') +
        ' cookies=' + record.wrote +
        ' services=' + record.services +
        ' revived=' + revived +
        ' told=' + told +
        ' prefix=' + cfg.prefix +
        ' policy=' + (cfg.policyId !== '' ? 'kept' : 'absent') +
        ' consenttype=' + cfg.consentType +
        ' tcf=' + tcf);
}
