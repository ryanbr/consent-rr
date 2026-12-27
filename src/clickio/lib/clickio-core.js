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

    The shared core for Clickio, read off consent_<sid>.js on three tenants -
    201911 laleggepertutti.it, 202485 navigaweb.net, 247823 fcinter1908.it.
    All three answer 78630 bytes with three different checksums: the config is
    baked in per site at generation time, and the header says when and for
    where, "/* geo: NonEu *\/" on a fetch from outside the EEA.

    CLICKIO PARKS NOTHING, which is why there is no -unblock build here. There
    is no auto-blocker in that bundle: no type="text/plain", no data-src
    rewriting, no setAttribute("type"), no beforescriptexecute. Their pausing
    feature is opt-in and publisher-driven, through data-clickio-cmp-json
    attributes their bundle reads off the publisher's own tags
    (G.dataset["clickio-cmp-json"]), and none of the three tenants read carries
    a single one. What gates a page instead is the TCF string and Google
    Consent Mode, which the vendors read for themselves - so a tag that stops
    on a refusal here stopped itself.

    THE API THIS STANDS IN FOR. Their object is window.__lxG__consent__, with
    sid taken from this file's own name - /__lxG(\d+?)__/im over
    "__lxG<sid>__consent__" - and ver "V4". The values each method answers with
    are their documentation's, and they agree with the out-of-scope stub in the
    bundle (state null, google 2, purposeOne 1 for a visitor nothing applies
    to):

      getState()              null out of scope, -1 shown and undecided,
                              1 decided. A refusal IS a decision, so 1.
      getGoogleConsentMode()  null unknown, 0 declined, 1 non-personalized,
                              2 personalized, 3 Google requests, 4 limited ads
      getPurposeOneAllowed()  null unknown, 0 no, 1 yes
      getConsentType()        "tcf", theirs verbatim
      getConsentApplicable()  their bundle answers false, but that is the
                              out-of-scope path. A refusal only means anything
                              where consent applies, so true.
      onConsentStateUpdate(f) theirs merges two snapshots their TCF accessor
                              returns and hands f the result, so f is handed
                              tcData. The answer never changes here, so it is
                              called once.
      showConsent()           null, as theirs answers where there is no UI
      consentToAll()          null. NOT a grant: on the reject build there is
                              nothing here that can consent, and theirs returns
                              null on the path where it cannot either.

    WHERE THE EVENT GOES, which is the whole of it. Their bundle:

      var E=document, c=window, ya=E.body, za=E.documentElement;
      ...
      za.dispatchEvent(b(e));

    so clickioConsentEvent is dispatched at document.documentElement - not at
    the window, and not at the document. It does not bubble either: "bubbles"
    does not appear in that bundle once, and their modern path builds the
    event as new CustomEvent("clickioConsentEvent", {detail:{state:e}}), where
    bubbles defaults to false. Only their legacy initCustomEvent path passes
    true, and no current browser takes it. Dispatched at the window this would
    reach nobody listening where theirs fires, and dispatched with bubbles it
    would reach page handlers theirs never reaches.

    Their detail is {state} plus whatever their decorators add, and the Google
    one adds .google - P.detail.google = N().I() - so detail is
    {state, google}.

    THEIR LOADER WRITES NO CLIENT STORAGE. No localStorage, no sessionStorage,
    no document.cookie write anywhere in that bundle, and a reading of two
    tenants found no euconsent-v2 and no consent cookie at all: their consent
    record lives behind __tcfapi and their own endpoint. So this writes none
    either, and there is nothing here to clear.

    Clickio as a whole is not storage-free, and the distinction matters. Their
    ad stack - s.clickiocdn.com/t/<sid>/360.js, a different file this does not
    replace - writes localStorage __lxG__storage__, holding __lxGr__ses and
    __lxGr__var_* entries: a session id and ad-slot variant buckets, with no
    consent in them. That is theirs to keep and not a record to clear.

*/

// @include ../../shared/lib/present.js
// @include clickio-tcf.js

function consentRRClickio(mode, tcfLayer) {
    const w = window;
    const doc = w.document;
    const accept = mode === 'accept';
    const NAME = 'clickio-' + mode;
    const VERSION = '@@VERSION@@';

    // Theirs, from their documentation; see above.
    const STATE_DECIDED = 1;
    const GOOGLE_DECLINED = 0;
    const GOOGLE_PERSONALIZED = 2;
    const PURPOSE_ONE_NO = 0;
    const PURPOSE_ONE_YES = 1;

    // The seven their bundle names, all of them.
    const SIGNALS = [
        'ad_storage',
        'ad_user_data',
        'ad_personalization',
        'analytics_storage',
        'functionality_storage',
        'personalization_storage',
        'security_storage',
    ];

    const googleMode = ( ) => accept ? GOOGLE_PERSONALIZED : GOOGLE_DECLINED;
    const purposeOne = ( ) => accept ? PURPOSE_ONE_YES : PURPOSE_ONE_NO;

    // Their bundle takes the id out of this file's own name. A redirected
    // script keeps that name, so it can be read back off the element this
    // replaces; failing that, off a script the page wrote, or off a tenant
    // global - window.__lxG<sid>__ - the page set up first.
    const siteId = ( ) => {
        const fromSrc = src => {
            const match = /consent_(\d+)\.js/.exec(String(src || ''));
            return match !== null ? match[1] : '';
        };
        try {
            const current = doc.currentScript;
            if ( current !== null && current !== undefined ) {
                const found = fromSrc(current.src);
                if ( found !== '' ) { return found; }
            }
        } catch(ex) {
        }
        try {
            const scripts = doc.getElementsByTagName('script');
            for ( let i = 0; i < scripts.length; i++ ) {
                const found = fromSrc(scripts[i].src);
                if ( found !== '' ) { return found; }
            }
        } catch(ex) {
        }
        try {
            for ( const key of Object.keys(w) ) {
                const match = /^__lxG(\d+)__$/.exec(key);
                if ( match !== null ) { return match[1]; }
            }
        } catch(ex) {
        }
        return '';
    };

    // Their own two-letter language, which their string carries. Theirs reads
    // the document's.
    const language = ( ) => {
        try {
            const html = doc.documentElement;
            const declared = html !== null ? html.getAttribute('lang') : '';
            if ( typeof declared === 'string' && declared !== '' ) {
                return declared;
            }
        } catch(ex) {
        }
        try {
            return w.navigator.language || '';
        } catch(ex) {
        }
        return '';
    };

    // A page's element ids are named properties of the window, so an element
    // with one of these ids would otherwise be adopted as "the object already
    // there" and the API hung off a DOM node. Only a plain object is taken.
    const plainObject = value =>
        Object.prototype.toString.call(value) === '[object Object]';

    const adopt = name => {
        let value;
        try {
            value = w[name];
        } catch(ex) {
        }
        return plainObject(value) ? value : {};
    };

    // Theirs runs what the queue holds once its consent logic is up, and their
    // documentation says the queue stays usable afterwards: "The queue may be
    // consistently used even after the logic loading, there is no need to add
    // any additional checks." So push runs the function from here on, and the
    // array stays an array for anything reading its length.
    //
    // On window.__lxG__ and nowhere else: their accessor is
    // function Q(){return c.__lxG__}, so a queue on __lxG__consent__ is not a
    // thing theirs would serve, and putting one there would invent surface.
    const flushQueue = holder => {
        let ran = 0;
        // Theirs hands each one the state and the Google mode:
        // Ka({m: Q().consentQueue, A: function(e){ e(N().state(), N().I()) }}).
        // The documented example takes no argument and ignores them, which is
        // why this is easy to miss.
        const run = fn => {
            if ( typeof fn !== 'function' ) { return; }
            try {
                fn(STATE_DECIDED, googleMode());
                ran += 1;
            } catch(ex) {
            }
        };
        let queue;
        try {
            queue = holder.consentQueue;
        } catch(ex) {
            return 0;
        }
        if ( Array.isArray(queue) === false ) { queue = []; }
        const pending = queue.slice();
        queue.length = 0;
        try {
            queue.push = (...fns) => {
                for ( const fn of fns ) { run(fn); }
                return 0;
            };
            holder.consentQueue = queue;
        } catch(ex) {
        }
        for ( const fn of pending ) { run(fn); }
        return ran;
    };

    // Dispatched where theirs dispatches it, and built the way theirs builds
    // it - see the note above, which is the reason this is not at the window
    // and does not bubble.
    const fireEvent = state => {
        const detail = { state, google: googleMode() };
        let event = null;
        try {
            if ( typeof w.CustomEvent === 'function' ) {
                event = new w.CustomEvent('clickioConsentEvent', { detail });
            } else {
                event = doc.createEvent('CustomEvent');
                event.initCustomEvent('clickioConsentEvent', true, false, detail);
            }
        } catch(ex) {
            return false;
        }
        try {
            const target = doc.documentElement;
            if ( target === null ) { return false; }
            target.dispatchEvent(event);
            return true;
        } catch(ex) {
        }
        return false;
    };

    // Theirs calls gtag("consent", "update", {...}) with those seven, each
    // granted or denied, and pushes its own event to the tag manager beside
    // it: u({consent_scope_applies: ...}) then
    // u({event: "clickio_consent_update"}). A page whose tags wait on that
    // event waits for ever without it.
    const consentMode = ( ) => {
        const decision = accept ? 'granted' : 'denied';
        const signals = {};
        for ( const signal of SIGNALS ) { signals[signal] = decision; }
        const sent = [];

        // Theirs makes sure both exist before it pushes anything:
        //   c.dataLayer = c.dataLayer || [];
        //   c.gtag = c.gtag || function(k){ c.dataLayer.push(arguments) };
        // so the update still lands on a page whose tag manager has not loaded
        // yet - the container reads the queue when it arrives. An earlier cut
        // here required both and silently dropped the refusal where gtag was
        // not up, which is the one signal that carries the denials.
        try {
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
        } catch(ex) {
        }
        try {
            if ( typeof w.gtag !== 'function' ) {
                // Not an arrow: gtag's contract is that it pushes its own
                // arguments object, which is what a container reads back.
                w.gtag = function( ) {
                    w.dataLayer.push(arguments);
                };
            }
        } catch(ex) {
        }

        try {
            if ( typeof w.gtag === 'function' ) {
                w.gtag('consent', 'update', signals);
                sent.push('gcm');
            }
        } catch(ex) {
        }
        try {
            if ( Array.isArray(w.dataLayer) ) {
                w.dataLayer.push({ consent_scope_applies: true });
                w.dataLayer.push({ event: 'clickio_consent_update' });
                sent.push('gtm');
            }
        } catch(ex) {
        }

        // Microsoft UET, which theirs tells too: c.uetq = c.uetq || [];
        // c.uetq.push("consent", "update", {...}). Theirs creates the queue
        // because a tenant flag in the configuration says UET is on, and that
        // flag arrives with the configuration this never fetches - so this
        // tells a queue the page already has and does not invent one on a page
        // with no Bing tag at all.
        try {
            const uetq = w.uetq;
            if ( uetq !== null && uetq !== undefined &&
                typeof uetq.push === 'function' )
            {
                uetq.push('consent', 'update', { ad_storage: decision });
                sent.push('uet');
            }
        } catch(ex) {
        }

        return sent.length !== 0 ? sent.join('+') : 'none';
    };

    const start = ( ) => {
        const api = adopt('__lxG__consent__');
        // Does nothing the second time it is injected.
        if ( api.consentRR !== undefined ) { return; }
        api.consentRR = VERSION;

        const tcf = tcfLayer(accept, language());

        let fired = false;
        const sid = siteId();
        if ( sid !== '' ) { api.sid = sid; }
        api.ver = 'V4';
        api.getState = ( ) => STATE_DECIDED;
        api.getGoogleConsentMode = ( ) => googleMode();
        api.getPurposeOneAllowed = ( ) => purposeOne();
        api.getConsentType = ( ) => 'tcf';
        api.getConsentApplicable = ( ) => true;
        api.onConsentStateUpdate = callback => {
            if ( typeof callback !== 'function' ) { return; }
            try {
                callback(tcf.tcData());
            } catch(ex) {
            }
        };
        api.showConsent = ( ) => null;
        api.consentToAll = ( ) => null;

        try {
            w.__lxG__consent__ = api;
        } catch(ex) {
        }

        // Their three, set at the top of their file before anything else runs.
        // geo is not among them: the country is theirs to know and not ours to
        // invent, and a refusal only means anything where consent applies, so
        // isGdpr says that much and no more.
        const base = adopt('__lxG__');
        if ( base.isGdpr === undefined ) { base.isGdpr = 1; }
        try {
            w.__lxG__ = base;
        } catch(ex) {
        }

        // Their loader settles this before anything of theirs runs:
        // c.disableGoogleLoadControl = c.disableGoogleLoadControl || !1. A page
        // reading it would otherwise find undefined where theirs leaves false.
        try {
            if ( w.disableGoogleLoadControl === undefined ) {
                w.disableGoogleLoadControl = false;
            }
        } catch(ex) {
        }

        const installed = tcf.install();
        const ran = flushQueue(base);

        // Theirs pushes once its settings have come down, the page parsed by
        // then: a tag manager named further down is found, and a page's own
        // window.dataLayer = [...] does not take the pushes with it.
        let gcm = 'later';
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', consentMode, { once: true });
        } else {
            gcm = consentMode();
        }

        // THE EVENT AND THE CALLBACK CANNOT GO OUT AT DOCUMENT_START. This
        // runs in place of their loader, before the page below it exists, and
        // theirs does not reach this point until it has fetched its
        // configuration and settled a state - by which time the page has
        // registered its listeners. Fired here and now, the event reaches
        // nobody: on laleggepertutti.it a first cut of this logged
        // callback=none against a page that was never given the chance to set
        // one. So the announcement waits for the document, exactly as the tag
        // manager push below it does.
        // Once, whichever way it arrives. Theirs calls it once, and a page
        // that assigns it from the body would otherwise be called twice: by
        // the setter below as it lands, and again by this on DOMContentLoaded.
        let told = false;
        const callOnce = fn => {
            if ( told ) { return; }
            told = true;
            try {
                fn(STATE_DECIDED);
            } catch(ex) {
            }
        };
        const announce = ( ) => {
            fired = fireEvent(STATE_DECIDED);
            try {
                if ( typeof api.consentCallback === 'function' ) {
                    callOnce(api.consentCallback);
                }
            } catch(ex) {
            }
        };
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', announce, { once: true });
        } else {
            announce();
        }

        // A page that assigns the callback later still gets it, because the
        // state is settled from the start and theirs calls it "once the user
        // consent state is determined". Handed straight back as a plain
        // property afterwards, so the page reads what it wrote.
        if ( typeof api.consentCallback !== 'function' ) {
            try {
                let stored;
                Object.defineProperty(api, 'consentCallback', {
                    configurable: true,
                    enumerable: true,
                    get: ( ) => stored,
                    set: value => {
                        stored = value;
                        try {
                            Object.defineProperty(api, 'consentCallback', {
                                value,
                                writable: true,
                                enumerable: true,
                                configurable: true,
                            });
                        } catch(ex) {
                        }
                        if ( typeof value !== 'function' ) { return; }
                        callOnce(value);
                    },
                });
            } catch(ex) {
            }
        }

        try {
            w.console.info(
                '[consent-rr] ' + NAME + ' ' + VERSION +
                ' sid=' + (sid !== '' ? sid : 'unknown') +
                ' tcf=' + (installed ? (accept ? 'granted' : 'refused') : 'theirs') +
                ' event=' + (fired ? 'fired' : 'waiting') +
                ' queue=' + ran +
                ' gcm=' + gcm
            );
        } catch(ex) {
        }
    };

    // Served in place of their loader, this runs at once - the $redirect=
    // case, where their own page asked for this url. Injected as a scriptlet
    // on a page that has never heard of Clickio, it does nothing at all:
    // their loader is what defines __lxG__consent__, and their ad stack
    // defines __lxG__, so one of the two being there is what says their CMP
    // is too.
    consentRRWhenPresent(w, { globals: [ '__lxG__consent__', '__lxG__' ] }, start);
}
