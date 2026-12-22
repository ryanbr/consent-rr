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

    Sirdata's CMP, consentframework.com. A site puts two tags in its page:

      cache.consentframework.com/js/pa/<partner>/c/<config>/stub
      cache.consentframework.com/js/pa/<partner>/c/<config>/cmp   (async)

    The stub queues __tcfapi, __sdcmpapi and __gpp. The second is the
    loader: the tenant's settings and vendor lists inlined, then
    choices.consentframework.com/js/b/gdpr-v3/<hash>/banner.js, or cmp.js
    where that fails. Read off that engine:

      the record      euconsent-v2 (sdconsent-v2 where the tenant turned the
                      TCF off), on the registrable domain, SameSite=Lax,
                      Secure on https, 180 days by default; where a second
                      copy exists, every copy is cleared and it is written
                      again
      consent mode    a gtag consent update, ad_storage, analytics_storage,
                      ad_user_data and ad_personalization
      their window    window.Sddan.cmp.displayUI, which a site's "cookie
                      settings" link calls
      parked tags     any element with data-cmp-src, freed once its
                      conditions pass - see revive below
      YouTube         their cdn.sirdata.eu/youtube-iframe.js, which a site
                      may load beside them, points every YouTube embed at
                      a wall, cdn.sirdata.eu/load_with_tcf.php?url=<embed>,
                      that plays only with purposes 1, 3 and 4 granted -
                      see unwall below

*/

// @include ../../shared/lib/present.js
// @include ../../shared/lib/deferred.js
// @include ../../shared/lib/scheme.js
// @include sirdata-tcf.js

function consentRRSirdata(mode = 'reject') {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'sirdata-' + mode;
    const unblock = mode === 'reject-unblock';
    const COOKIE = 'euconsent-v2';

    const readCookies = name => {
        const out = [];
        for ( const pair of String(doc.cookie).split(';') ) {
            const pos = pair.indexOf('=');
            if ( pos === -1 ) { continue; }
            if ( pair.slice(0, pos).trim() !== name ) { continue; }
            out.push(pair.slice(pos + 1).trim());
        }
        return out;
    };

    // Their list of the host's parents, the registrable one first.
    const parents = ( ) => {
        const labels = String(w.location.hostname).split('.');
        const out = [];
        for ( let i = 2; i <= labels.length; i++ ) {
            out.push(labels.slice(labels.length - i).join('.'));
        }
        return out;
    };

    const paths = ( ) => {
        const here = String(w.location.pathname || '/');
        const out = [ '/' ];
        let at = here.indexOf('/', 1);
        while ( at !== -1 ) {
            out.push(here.slice(0, at));
            out.push(here.slice(0, at + 1));
            at = here.indexOf('/', at + 1);
        }
        if ( out.includes(here) === false ) { out.push(here); }
        return out;
    };

    const writeCookie = value => {
        const attributes = '; path=/; max-age=' + (180 * 86400) +
            '; SameSite=Lax' +
            (w.location.protocol === 'https:' ? '; Secure' : '');
        try {
            // On the host, then on every parent, and on every path a browser
            // matches rather than the root alone. The path a cookie was set
            // with is no more readable than the domain, and a browser hands
            // the DEEPER path first - so a stale euconsent-v2 on /a/b/ was
            // handed to a vendor ahead of the refusal written here rather
            // than merely surviving beside it. The check below cannot see
            // that: readCookies finds this value among the copies and reports
            // a success either way. euconsent-v2 is the IAB's own name, so a
            // CMP the site used before this one may have set it with a path.
            //
            // A browser also keeps a host-only cookie apart from one set with
            // domain= on the same host, so both deletes are needed; jsdom's
            // store does not tell them apart, so no test here can pin the
            // host-only one.
            for ( const path of paths() ) {
                const expired = COOKIE + '=; max-age=0; path=' + path;
                doc.cookie = expired;
                for ( const domain of parents() ) {
                    doc.cookie = expired + '; domain=' + domain;
                }
            }
            for ( const domain of parents() ) {
                doc.cookie = COOKIE + '=' + value + attributes + '; domain=' + domain;
                if ( readCookies(COOKIE).indexOf(value) !== -1 ) { return true; }
            }
            doc.cookie = COOKIE + '=' + value + attributes;
            return readCookies(COOKIE).indexOf(value) !== -1;
        } catch(ex) {
        }
        return false;
    };

    const language = ( ) => {
        try {
            return w.navigator.language || 'en';
        } catch(ex) {
        }
        return 'en';
    };

    const consentMode = ( ) => {
        try {
            if ( w.dataLayer === null || w.dataLayer === undefined ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            if ( typeof layer.push !== 'function' ) { return 'none'; }
            const denied = ( ) => ({
                ad_storage: 'denied',
                analytics_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
            });
            const gtag = function() { layer.push(arguments); };
            let hasDefault = false;
            for ( const entry of Array.from(layer) ) {
                if ( entry instanceof Object && entry.length >= 3 &&
                    entry[0] === 'consent' && entry[1] === 'default' )
                {
                    hasDefault = true;
                    break;
                }
            }
            if ( hasDefault === false ) {
                gtag('consent', 'default', Object.assign(denied(), { wait_for_update: 500 }));
            }
            gtag('consent', 'update', denied());
            return hasDefault ? 'update' : 'default+update';
        } catch(ex) {
        }
        return 'none';
    };

    // Their condition attributes, data-cmp-<name> and data-cmp-fallback-<name>.
    const CONDITIONS = [
        'purposes', 'purposes-li', 'special-features', 'extra-purposes',
        'extra-purposes-li', 'publisher-purposes', 'publisher-purposes-li',
        'publisher-custom-purposes', 'publisher-custom-purposes-li', 'provider',
    ];
    // Under a refusal theirs passes a tag only where it names no purpose,
    // provider or publisher purpose and is not checked: a fallback, or a
    // tag marked data-cmp-disable-check="true". Unchecked, a tag with none
    // needs purpose 1 and one other, which a refusal does not give.
    const passes = (node, prefix, checked) => {
        if ( checked ) { return false; }
        for ( const name of CONDITIONS ) {
            if ( node.getAttribute(prefix + name) ) { return false; }
        }
        return true;
    };
    const EMBEDS = [ 'IMG', 'IFRAME', 'EMBED', 'VIDEO', 'AUDIO', 'SOURCE', 'TRACK' ];

    // The reject-unblock resource takes a frame back from their YouTube
    // wall: the embed the page wrote, from the wall's url=, where it is one
    // their wrapper wraps. Their wrapper gives the frame a src setter and a
    // setAttribute of its own, which would wall it again, so the element's
    // own setAttribute puts it back.
    const WALL = 'https://cdn.sirdata.eu/load_with_tcf.php';
    const YOUTUBE = /^(?:https:)?\/\/(?:www\.youtube-nocookie\.com|www\.youtube\.com|youtu\.be)(?:[/?#]|$)/;
    const unwall = frame => {
        try {
            const src = frame.getAttribute('src');
            if ( src === null || src.indexOf(WALL) !== 0 ) { return false; }
            const embed = new URL(src).searchParams.get('url');
            if ( embed === null || YOUTUBE.test(embed) === false ) { return false; }
            w.Element.prototype.setAttribute.call(frame, 'src', embed);
            return true;
        } catch(ex) {
        }
        return false;
    };

    // Their pass: each data-cmp-src tag marked handled, and once it passes
    // a script is copied into <head> - or the element whose id its
    // data-cmp-parent names - with every attribute but theirs; any other
    // element of theirs gets the url as src. The reject-unblock resource
    // passes every one, which theirs does only on consent.
    const revive = tcString => {
        let freed = 0;
        const pass = added => {
            const before = freed;
            for ( const node of consentRRDeferredFind(doc, added, '[data-cmp-src]') ) {
                try {
                    if ( node.getAttribute('data-cmp-handled') === '1' ) { continue; }
                    node.setAttribute('data-cmp-handled', '1');
                    let src = node.getAttribute('data-cmp-src');
                    if ( unblock === false &&
                        passes(node, 'data-cmp-',
                            node.getAttribute('data-cmp-disable-check') !== 'true') === false )
                    {
                        src = node.getAttribute('data-cmp-fallback-src');
                        if ( !src || passes(node, 'data-cmp-fallback-', false) === false ) {
                            continue;
                        }
                    }
                    src = src.replace('${SDDAN_GDPR_CONSENT}', tcString)
                        .replace('${SDDAN_GDPR_APPLIES}', '1');
                    // Theirs runs a src that reads as a function; this never
                    // runs one as code.
                    if ( consentRRFreeable(src, node) === false ) { continue; }
                    if ( node.nodeName === 'SCRIPT' ) {
                        // Nor a data: url, which would carry the code in the
                        // attribute itself: theirs loads it, this does not.
                        const plain = src.replace(/[\t\n\r]/g, '')
                            .replace(/^[\u0000-\u0020]+/, '');
                        if ( /^data:/i.test(plain) ) { continue; }
                        const copy = doc.createElement('script');
                        copy.src = src;
                        for ( const attr of Array.from(node.attributes) ) {
                            if ( attr.name.indexOf('data-cmp-') === 0 ) { continue; }
                            copy.setAttribute(attr.name, attr.value);
                        }
                        const named = node.getAttribute('data-cmp-parent');
                        const parent = (named && doc.getElementById(named)) ||
                            doc.head || doc.documentElement;
                        parent.appendChild(copy);
                    } else if ( EMBEDS.indexOf(node.nodeName) !== -1 ) {
                        node.setAttribute('src', src);
                    } else {
                        continue;
                    }
                    freed += 1;
                } catch(ex) {
                }
            }
            if ( unblock ) {
                for ( const frame of consentRRDeferredFind(doc, added, 'iframe[src^="' + WALL + '"]') ) {
                    if ( unwall(frame) ) { freed += 1; }
                }
            }
            return freed - before;
        };
        consentRRDeferred(w, doc, pass, NAME);
        // Their wrapper points a frame at the wall by setting its src: when
        // the page is parsed, as a frame goes in, and through the
        // createElement it replaces - before the frame is in the page, so it
        // arrives walled. Either is put back here at once, before the wall
        // has loaded, rather than at the next pass.
        if ( unblock ) {
            try {
                new w.MutationObserver(records => {
                    for ( const record of records ) {
                        if ( record.type === 'attributes' ) {
                            if ( record.target.nodeName === 'IFRAME' ) { unwall(record.target); }
                            continue;
                        }
                        for ( const node of record.addedNodes ) {
                            if ( node.nodeType !== 1 ) { continue; }
                            if ( node.nodeName === 'IFRAME' ) { unwall(node); }
                            // The parser adds an element before its
                            // children: most have none to look through yet.
                            if ( node.firstElementChild === null ) { continue; }
                            for ( const frame of node.getElementsByTagName('iframe') ) {
                                unwall(frame);
                            }
                        }
                    }
                }).observe(doc.documentElement, {
                    attributes: true, attributeFilter: [ 'src' ], childList: true, subtree: true,
                });
            } catch(ex) {
            }
        }
    };

    const start = ( ) => {
        // Their namespace, which a page's ids could also name: only a plain
        // object is adopted.
        let sddan = w.Sddan;
        if ( Object.prototype.toString.call(sddan) !== '[object Object]' ) {
            sddan = {};
        }
        let cmp = sddan.cmp;
        if ( Object.prototype.toString.call(cmp) !== '[object Object]' ) {
            cmp = {};
        }
        // Does nothing the second time it is injected.
        if ( cmp.consentRR !== undefined ) { return; }
        cmp.consentRR = VERSION;
        // Their banner, which a site's settings link opens: there is none.
        cmp.displayUI = ( ) => { };
        sddan.cmp = cmp;
        try {
            w.Sddan = sddan;
        } catch(ex) {
        }

        const tcf = consentRRSirdataTcf(language());
        const written = writeCookie(tcf.tcString);
        const installed = tcf.install();
        let gcm = 'later';
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', consentMode, { once: true });
        } else {
            gcm = consentMode();
        }
        revive(tcf.tcString);

        try {
            w.console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' tcf=' + (installed ? 'refused' : 'theirs') +
                ' cookie=' + (written ? 'written' : 'blocked') +
                ' gcm=' + gcm
            );
        } catch(ex) {
        }
    };

    // Served in place of their stub or loader, this runs at once; injected
    // as a scriptlet, only once their stub has put up __sdcmpapi.
    consentRRWhenPresent(w, { globals: [ '__sdcmpapi' ] }, start);
}
