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

    United Internet's portals - web.de - put a consent wall in front of a
    visit that carries none of their consent cookies: an inline script, first
    in the page's head, builds a POST form to /consent-management/ (the
    magazine's own under /magazine/consent-management/), gives the document a
    body to hold it, and calls form.submit(). The article's copy skips that
    when their euconsent-bypass cookie is set; the homepage's has no such
    check, and the server writes it whenever no consent cookie came - so a
    cookie alone does not keep the homepage off the wall.

    The page underneath is served whole either way, in their PRIVACY_BY_DEFAULT
    mode: their TCF API (dl.web.de/tcf/live/v1/js/tcf-api.js) finds no
    euconsent-v2 and answers no consent. So this refuses that one submit - a
    POST, to this origin, to a path ending in /consent-management/ - and takes
    away the form and the empty body made for it, so the parser builds the
    page's own. A submit from a button the visitor presses does not go through
    form.submit() and is left alone, as is every other form.

    Nothing else is touched: on a page with no such form this changes nothing
    and says nothing.

*/

function consentRRUimConsent() {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    const NAME = 'uimconsent-reject';

    const proto = w.HTMLFormElement && w.HTMLFormElement.prototype;
    if ( !proto || typeof proto.submit !== 'function' ) { return; }
    if ( proto.submit.consentRR !== undefined ) { return; }
    const submit = proto.submit;
    // Read through the prototype: a control named action or method would
    // stand in for the property on the form itself.
    const getter = name => {
        const desc = Object.getOwnPropertyDescriptor(proto, name);
        return desc && typeof desc.get === 'function' ? desc.get : null;
    };
    const actionOf = getter('action');
    const methodOf = getter('method');
    const WALL = /\/consent-management\/?$/;

    const isWall = form => {
        try {
            if ( String(methodOf.call(form)).toLowerCase() !== 'post' ) { return false; }
            const url = new URL(actionOf.call(form), doc.baseURI);
            return url.origin === w.location.origin && WALL.test(url.pathname);
        } catch(ex) {
        }
        return false;
    };

    const wrapped = function() {
        if ( isWall(this) === false ) {
            return submit.apply(this, arguments);
        }
        try {
            const holder = this.parentNode;
            this.remove();
            // Their script gave the document a body before the parser got
            // there; empty, it would sit in front of the page's own.
            if ( holder !== null && holder.nodeName === 'BODY' &&
                holder.childNodes.length === 0 && doc.readyState === 'loading' )
            {
                holder.remove();
            }
        } catch(ex) {
        }
        if ( typeof console === 'object' && typeof console.info === 'function' ) {
            console.info('[consent-rr] ' + NAME + ' ' + VERSION + ' wall=refused consent=none');
        }
    };
    wrapped.consentRR = VERSION;
    try {
        proto.submit = wrapped;
    } catch(ex) {
    }
}
