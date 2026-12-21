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

    Stands in for Cookie Information's uc.js, approving the necessary category
    and nothing else.

    Read off that file rather than from documentation:
      window.cicc            the consent map, category to boolean
      window.cicl            the categories a page actually uses
      getConsentGivenFor(c)  returns window.cicc[c], and nothing more
      [data-category-consent] a parked tag, its real url in data-consent-src
    A tag is parked by having no src at all, not by a text/plain type - the
    string "text/plain" appears nowhere in uc.js. Their loader copies the
    attributes onto a fresh element, sets src from data-consent-src, inserts it
    after the original and removes it; a tag it will not free, it hides.

*/

// @include ../../shared/lib/scheme.js

function consentRRCookieInformation(mode = 'reject') {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'cookieinformation-' + mode;
    const UNBLOCK = mode === 'reject-unblock';

    const preset = typeof w.CookieInformation === 'object' && w.CookieInformation !== null
        ? w.CookieInformation
        : null;
    if ( preset !== null && preset.consentRR !== undefined ) { return; }

    const noopfn = function() {
    }.bind();

    const NECESSARY = 'cookie_cat_necessary';
    const categories = new Set([
        NECESSARY,
        'cookie_cat_functional',
        'cookie_cat_statistic',
        'cookie_cat_marketing',
        'cookie_cat_unclassified',
    ]);

    const selector = '[data-category-consent]';

    const collectCategories = nodes => {
        for ( const node of nodes ) {
            const id = node.getAttribute('data-category-consent');
            if ( typeof id === 'string' && id !== '' ) { categories.add(id); }
        }
    };

    // What is stored and sent - the cookie, consent mode - under either
    // resource.
    const approved = ( ) => [ NECESSARY ];

    // What the page is told - cicc, their API, their events, the data layer's
    // category events, Tealium and Matomo. The unblock resource adds the
    // functional category: the one that by their own definition tracks
    // nothing, where sites put maps, players and chat. Marketing, statistic
    // and unclassified stay off, and so do the tags behind them.
    const FUNCTIONAL = 'cookie_cat_functional';
    const toldPage = ( ) => UNBLOCK ? [ NECESSARY, FUNCTIONAL ] : approved();

    const denied = ( ) => {
        const yes = new Set(approved());
        return Array.from(categories).filter(id => yes.has(id) === false);
    };

    /**************************************************************************/

    const readCookie = name => {
        for ( const cookie of String(doc.cookie).split(';') ) {
            const pos = cookie.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( cookie.slice(0, pos).trim() !== name ) { continue; }
            return decodeURIComponent(cookie.slice(pos + 1).trim());
        }
        return '';
    };

    // Scoped to the broadest domain the browser accepts, so one refusal covers
    // every subdomain. Theirs (library 1.2.0) writes it host-only and clears
    // copies on the parent; narrowing ours would cover less, so it stays. There
    // is no public suffix list in a page, hence the probe.
    let cookieDomain;

    const findCookieDomain = ( ) => {
        const host = String(w.location.hostname);
        if ( host === '' || /^[[\d.]/.test(host) ) { return ''; }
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
        // Theirs: a refusal kept 14 days (their declineFrequency, where a
        // full accept gets 365), SameSite=Lax, and secure on https.
        const attributes = '; path=/; max-age=' + 14 * 86400 + '; samesite=lax' +
            (w.location.protocol === 'https:' ? '; secure' : '');
        try {
            if ( cookieDomain !== '' ) {
                doc.cookie = name + '=; path=/; max-age=0';
                doc.cookie = name + '=' + value + attributes +
                    '; domain=' + cookieDomain;
                return;
            }
            doc.cookie = name + '=' + value + attributes;
        } catch(ex) {
        }
    };

    const uuid = ( ) => {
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

    // Their encoder: encodeURIComponent, and the brackets a user agent has
    // escaped as well.
    const encode = value => encodeURIComponent(value)
        .replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16));

    // Field for field what a real refusal writes. website_uuid and
    // consent_website belong to the tenant, so they are carried over from an
    // existing cookie when there is one and left empty otherwise rather than
    // invented. user_agent is in their format, and stays in the browser.
    const writeConsentCookie = ( ) => {
        let previous = {};
        try {
            previous = JSON.parse(readCookie('CookieInformationConsent')) || {};
        } catch(ex) {
        }
        const record = {
            website_uuid: typeof previous.website_uuid === 'string'
                ? previous.website_uuid
                : '',
            timestamp: (new Date()).toISOString(),
            consent_url: String(w.location.href),
            consent_website: typeof previous.consent_website === 'string'
                ? previous.consent_website
                : '',
            consent_domain: String(w.location.hostname),
            user_uid: typeof previous.user_uid === 'string' && previous.user_uid !== ''
                ? previous.user_uid
                : uuid(),
            consents_approved: approved(),
            consents_denied: denied(),
            user_agent: String(w.navigator.userAgent),
        };
        writeCookie(
            'CookieInformationConsent',
            encode(JSON.stringify(record))
        );
        return readCookie('CookieInformationConsent') !== '';
    };

    /**************************************************************************/

    const setGlobals = ( ) => {
        const told = new Set(toldPage());
        const map = {};
        for ( const id of categories ) { map[id] = told.has(id); }
        w.cicc = map;
        w.cicl = Array.from(categories);
        w.isCookieInformationAPIReady = true;
        return map;
    };

    // Their tag, found the way theirs finds it: by src, or by the id their
    // snippet gives it. Its attributes switch their integrations on and off.
    const findTag = ( ) => {
        for ( const node of doc.getElementsByTagName('script') ) {
            const src = node.getAttribute('src');
            if ( src === null || src === '' ) { continue; }
            const lower = src.toLowerCase();
            if ( lower.includes('/uc.js') && lower.includes('cookieinformation') ) {
                return node;
            }
            if ( node.getAttribute('id') === 'CookieConsent' ) { return node; }
        }
        return null;
    };

    // Their query-string reader, which their tag's src can carry flags in.
    const param = (src, name) => {
        const rest = src.split(name + '=').pop();
        return src === '' || rest === src ? null : rest.split('&').shift();
    };

    // Their consent-mode update, for what is approved here: the ad keys follow
    // marketing, analytics statistic, functionality and personalization
    // functional, and security necessary. On unless the tag turns it off; the
    // shape follows data-gcm-version, and a TCF tenant on 2.0 leaves the ad
    // keys to the TCF string.
    const updateConsentMode = tag => {
        const attr = name => tag === null ? null : tag.getAttribute(name);
        const byLibrary = param(attr('src') || '', 'gcmEnabledByConsentLibrary');
        if ( attr('data-gcm-enabled') === 'false' || byLibrary === 'false' ) {
            return;
        }
        const version = attr('data-gcm-version') || '1.0';
        const tcf = attr('data-tcf-v2-enabled') === 'true' && version === '2.0';
        const told = new Set(approved());
        const state = id => told.has(id) ? 'granted' : 'denied';
        const ad = state('cookie_cat_marketing');
        const update = {};
        if ( tcf === false ) {
            update.ad_storage = ad;
            if ( version === '2.0' ) {
                update.ad_user_data = ad;
                update.ad_personalization = ad;
            }
        }
        update.analytics_storage = state('cookie_cat_statistic');
        update.functionality_storage = state('cookie_cat_functional');
        update.personalization_storage = state('cookie_cat_functional');
        update.security_storage = state(NECESSARY);
        if ( tcf === false && version !== '2.0' ) { update.wait_for_update = 500; }
        w.gtag('consent', 'update', update);
        if ( tcf || ad === 'denied' ) { w.gtag('set', 'ads_data_redaction', true); }
        w.gtag('set', 'developer_id.dNmIyNz', true);
    };

    // What theirs does with a stored answer before announcing it: the data
    // layer (consent mode, the template event their GTM template listens for,
    // one push per approved category), Tealium's utag_data, and Matomo's
    // _mtm. A data layer the page made something other than an array is left
    // alone, as theirs leaves it.
    const announceIntegrations = ( ) => {
        const told = toldPage();
        const tag = findTag();
        try {
            w.dataLayer = w.dataLayer || [];
            if ( Array.isArray(w.dataLayer) ) {
                if ( typeof w.gtag !== 'function' ) {
                    w.gtag = function() { w.dataLayer.push(arguments); };
                }
                try {
                    updateConsentMode(tag);
                } catch(ex) {
                }
                // Their GTM template sets consent mode from this one, so it
                // carries what is sent, as consent mode itself does.
                const granted = {};
                for ( const id of approved() ) { granted[id] = true; }
                dispatchOn('CookieInformationConsentForGCMTemplate', granted);
                for ( const id of told ) { w.dataLayer.push({ event: id }); }
            }
        } catch(ex) {
        }
        try {
            const tealium = tag === null ? null : tag.getAttribute('data-tealium-enabled');
            if ( tag !== null && (tealium === null || tealium === 'true') ) {
                w.utag_data = w.utag_data || {};
                w.utag_data.cookie_information_categories = told.slice();
            }
        } catch(ex) {
        }
        try {
            w._mtm = w._mtm || [];
            for ( const id of told ) { w._mtm.push({ event: id }); }
        } catch(ex) {
        }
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

    /**************************************************************************/

    const matching = root => {
        const out = [];
        if ( typeof root.matches === 'function' && root.matches(selector) ) {
            out.push(root);
        }
        for ( const node of root.querySelectorAll(selector) ) { out.push(node); }
        return out;
    };

    // The unblock resource also lets every parked iframe go, whatever its
    // category: that is the video, the map, the embed a site withholds. What
    // loads in it is the network's to block, as anything else is. A parked
    // script or image behind a category not told is a tag, and stays.
    // The embeds a site most often withholds this way, and the reason to run
    // the unblock resource: YouTube, Vimeo and Google Maps - in any category
    // and in any form a page parks them in: the iframe, the player or maps
    // script a page builds one with, the thumbnail or static map it shows
    // first. Matched on the url their loader would load, by host.
    const EMBED_HOST = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|vimeo\.com|vimeocdn\.com)$/;
    const MAPS_HOST = /^maps\.(?:googleapis\.com|gstatic\.com|google\.[a-z]{2,3}(?:\.[a-z]{2})?)$/;
    const GOOGLE_HOST = /^(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/;
    const parseUrl = value => {
        if ( typeof value !== 'string' || value === '' ) { return null; }
        try {
            const url = new URL(value, doc.baseURI);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
        } catch(ex) {
        }
        return null;
    };
    const isEmbed = value => {
        const url = parseUrl(value);
        if ( url === null ) { return false; }
        const host = url.hostname.toLowerCase();
        if ( EMBED_HOST.test(host) || MAPS_HOST.test(host) ) { return true; }
        return GOOGLE_HOST.test(host) && url.pathname.startsWith('/maps');
    };

    // Under the unblock resource, a parked iframe goes in any category but
    // statistic - an iframe a site files under analytics is a measuring one
    // far more often than content - and one of the embeds above goes in any.
    const STATISTIC = 'cookie_cat_statistic';
    const mayRevive = node => {
        const id = node.getAttribute('data-category-consent');
        if ( toldPage().indexOf(id) !== -1 ) { return true; }
        if ( UNBLOCK === false ) { return false; }
        if ( isEmbed(node.getAttribute('data-consent-src')) ) { return true; }
        return node.tagName === 'IFRAME' && id !== STATISTIC;
    };

    // Their loader hides every [data-category-consent] it will not free, so a
    // page that marks the box around an embed rather than the embed loses the
    // box. Under the unblock resource a box holding an iframe that goes is
    // left showing - or shown again, where an earlier pass hid it before the
    // iframe had arrived.
    const hid = new WeakMap();
    const hide = node => {
        if ( hid.has(node) === false ) { hid.set(node, node.style.display); }
        node.style.display = 'none';
    };
    // An unmarked iframe passes mayRevive as well: it is the page's own, and
    // already loaded.
    const holdsEmbed = node => {
        for ( const frame of node.getElementsByTagName('iframe') ) {
            if ( mayRevive(frame) ) { return true; }
        }
        return false;
    };
    const unhide = node => {
        if ( hid.has(node) === false ) { return; }
        node.style.display = hid.get(node);
        hid.delete(node);
    };

    // Vimeo's own switch for a player that tracks nothing: dnt=1. YouTube has
    // no such switch short of youtube-nocookie.com, which a page whose CSP
    // frame-src names YouTube alone would refuse, so it is left as it is.
    const privately = value => {
        const url = parseUrl(value);
        if ( url === null || url.hostname.toLowerCase() !== 'player.vimeo.com' ) { return value; }
        if ( url.searchParams.has('dnt') ) { return value; }
        url.searchParams.set('dnt', '1');
        return url.href;
    };

    // A style that hides it, which their image and iframe copies leave behind
    // - their test, character for character.
    const hidingStyle = attr => attr.name === 'style' &&
        (attr.value.indexOf('display: none') !== -1 ||
            attr.value.indexOf('display:none') !== -1);

    // Their loader, step for step: a fresh element of the same kind, the
    // attributes copied over, src taken from data-consent-src, inserted after
    // the original, the original removed. What it will not free, it hides,
    // whatever src it carries - a placeholder's included.
    const activateTags = nodes => {
        for ( const node of nodes ) {
            const src = node.getAttribute('data-consent-src');
            if ( mayRevive(node) === false ) {
                try {
                    if ( UNBLOCK && holdsEmbed(node) ) {
                        unhide(node);
                    } else {
                        hide(node);
                    }
                } catch(ex) {
                }
                continue;
            }
            if ( src === null || src === '' ) { continue; }
            if ( consentRRFreeable(src, node) === false ) { continue; }
            // A freed copy keeps the attributes and has its src from
            // data-consent-src, theirs as well as ours, so without this the
            // observer would see that work and free it again, and again. Any
            // other src - none, about:blank, a placeholder image - is parked.
            if ( node.getAttribute('src') === src ) { continue; }
            const parent = node.parentNode;
            if ( parent === null ) { continue; }
            const media = node.tagName === 'IMG' || node.tagName === 'IFRAME';
            const clone = doc.createElement(node.tagName);
            for ( const attr of node.attributes ) {
                if ( media && hidingStyle(attr) ) { continue; }
                try {
                    clone.setAttribute(attr.name, attr.value);
                } catch(ex) {
                }
            }
            // Off the element: the browser empties the attribute once
            // parsed, and a CSP that asks for one refuses the copy.
            if ( node.tagName === 'SCRIPT' && node.nonce ) {
                clone.setAttribute('nonce', node.nonce);
            }
            const target = UNBLOCK && node.tagName === 'IFRAME' ? privately(src) : src;
            // Kept in step, so the copy still reads as freed.
            if ( target !== src ) { clone.setAttribute('data-consent-src', target); }
            clone.setAttribute('src', target);
            parent.insertBefore(clone, node.nextSibling);
            parent.removeChild(node);
        }
    };

    let scanTimer;
    let pendingRoots;

    // Every root of a batch, then the globals once for all of them.
    const safeScan = (roots = [ doc ]) => {
        for ( const root of roots ) {
            try {
                const nodes = matching(root);
                // An iframe arriving inside a box an earlier pass hid: the
                // box is looked at again, and every marked box around it.
                if ( UNBLOCK && root !== doc ) {
                    let box = root.parentElement;
                    while ( box !== null ) {
                        box = box.closest(selector);
                        if ( box === null ) { break; }
                        nodes.unshift(box);
                        box = box.parentElement;
                    }
                }
                collectCategories(nodes);
                activateTags(nodes);
            } catch(ex) {
            }
        }
        setGlobals();
    };

    const flushScan = ( ) => {
        scanTimer = undefined;
        const roots = pendingRoots;
        pendingRoots = undefined;
        safeScan(roots);
    };

    const scanDeferred = records => {
        if ( Array.isArray(records) ) {
            for ( const record of records ) {
                for ( const node of record.addedNodes ) {
                    if ( node.nodeType !== 1 ) { continue; }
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

    const statusOfUsedConsentTypes = ( ) => {
        const told = new Set(toldPage());
        const out = {};
        for ( const id of categories ) { out[id] = told.has(id); }
        return out;
    };

    const api = {
        consentRR: { mode, version: VERSION },
        getConsentGivenFor: id => w.cicc[id],
        getStatusOfUsedConsentTypes: statusOfUsedConsentTypes,
        // The decision is fixed by which resource was injected.
        submitAllCategories: noopfn,
        declineAllCategories: noopfn,
        submitConsent: noopfn,
        sendConsent: noopfn,
        changeCategoryConsentDecision: noopfn,
        injectCategoriesConsent: noopfn,
        // There is no banner to have shown, and the choice is already made.
        wasBannerShown: ( ) => false,
        wasBannerConfirmed: ( ) => true,
        cmp: {},
        gppCmp: {},
        enableYoutubeNotVisibleDescription: false,
        youtubeBlockedCSSClassName: '',
        youtubeCategorySdk: 'cookie_cat_marketing',
        youtubeNotVisibleDescription: '',
    };

    w.CookieInformation = Object.assign({}, preset, api);
    // Theirs makes these one object, its accept and decline buttons on it.
    const dialog = Object.assign({}, w.CookieConsentDialog, {
        submitConsent: noopfn,
        submitDecline: noopfn,
    });
    w.CookieConsent = Object.assign({}, w.CookieConsent, {
        show: noopfn,
        renew: noopfn,
        dialog,
    });
    w.CookieConsentDialog = dialog;

    /**************************************************************************/

    safeScan();
    let stored = false;
    try {
        stored = writeConsentCookie();
    } catch(ex) {
    }
    // On the marker as well as the console, so one expression answers "did this
    // run, which version, and did the cookie stick".
    w.CookieInformation.consentRR.cookie = stored ? 'written' : 'refused';
    w.CookieInformation.consentRR.domain = cookieDomain === ''
        ? 'host-only'
        : cookieDomain;

    try {
        new MutationObserver(scanDeferred).observe(doc.documentElement || doc, {
            childList: true,
            subtree: true,
        });
    } catch(ex) {
    }

    // Their load with an answer stored, in their order: API ready, the
    // integrations, consent given. Submitted is theirs for a fresh choice; it
    // is kept here because pages wait on it and every load is, to the page, the
    // one where this choice was made.
    const onReady = ( ) => {
        safeScan();
        dispatchOn('CookieInformationAPIReady', null);
        announceIntegrations();
        dispatchOn('CookieInformationConsentGiven', {
            consents: statusOfUsedConsentTypes(),
        });
        dispatchOn('CookieInformationConsentSubmitted', {
            consents: statusOfUsedConsentTypes(),
        });
    };

    // Theirs announces once its fetches return, so after the page below its
    // tag has run, its own ready handlers included. This runs where the tag
    // was: wait for the page, then one task more, so a listener a page adds in
    // its own DOMContentLoaded handler is there to hear it.
    const later = ( ) => { w.setTimeout(onReady, 0); };
    if ( doc.readyState === 'loading' ) {
        doc.addEventListener('DOMContentLoaded', later, { once: true });
    } else {
        later();
    }

    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' approved=' + approved().join(',') +
            ' denied=' + denied().join(',') +
            (UNBLOCK ? ' told=' + toldPage().join(',') : '') +
            ' cookie=' + (stored ? 'written' : 'refused')
        );
    }
}
