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

    CLICKIO PARKS TAGS, under a MIME type of its own. An earlier cut of this
    file said they park nothing, having counted the bundle for type="text/plain",
    data-src rewriting, setAttribute("type") and beforescriptexecute and found
    none of them. Their marker is type="text/clickiocmp", which no such grep
    finds. Of thirteen tenants read, two use it: meteoweb.eu parks seventeen
    tags and dday.it one. The sweep is below, at CONSENT_CONDITIONS; what gates
    a page otherwise is the TCF string and Google Consent Mode, which the
    vendors read for themselves.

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
    and THREE MORE HANG OFF __lxG__ RATHER THAN THIS OBJECT:
      getConsentType()        "tcf", theirs verbatim
      getConsentApplicable()  their bundle answers false, but that is the
                              out-of-scope path. A refusal only means anything
                              where consent applies, so true.
      onConsentStateUpdate(f) f is handed (null, true). Their merge is dead code
                              behind if (O && O !== O), so what runs is O.H(e),
                              and the only readable O.H is
                              H: function(a){ a.apply(null, [null, !0]) }.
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
// @include ../../shared/lib/deferred.js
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

    // THEY DO PARK TAGS, under a MIME type of their own:
    //
    //   <script type="text/clickiocmp" data-clickio-cmp-paywall-subscribed="0"
    //           src="..."></script>
    //
    // and their loader sweeps document.querySelectorAll(
    // 'script[type="text/clickiocmp"]'), reads the conditions off each one and
    // releases the ones the visitor meets. Searching that bundle for
    // text/plain, data-src and beforescriptexecute finds none of this, which
    // is how a first cut of this family came to claim they park nothing. Of
    // thirteen tenants read, two use it: meteoweb.eu parks seventeen and
    // dday.it one.
    //
    // Their own condition names, from that sweep verbatim.
    const CONSENT_CONDITIONS = [
        'purpose-consent',
        'vendor-consent',
        'purpose-li',
        'vendor-li',
        'other-vendor-li',
        'special-feature-consent',
        'nontcf-purpose-consent',
        'custom-purpose-consent',
        'other-vendor-consent',
    ];
    // The two their sweep keeps in u, which is what makes a zero meaningful
    // rather than dropped - see readCondition.
    const PAYWALL_CONDITIONS = [ 'paywall-logged-in', 'paywall-subscribed' ];

    const datasetKey = name => ('clickio-cmp-' + name)
        .replace(/-(.)/g, (all, letter) => letter.toUpperCase());

    const readRaw = (element, name) => {
        try {
            const value = element.dataset[datasetKey(name)];
            return value === undefined ? null : value;
        } catch(ex) {
        }
        return null;
    };

    // Theirs: (h(B,G) || "").split(",").map(K => "" !== K ? ha(K) : null)
    //   .filter(K => ~u.indexOf(G) || null === K ? null !== K : 0 < K)
    // so a paywall condition keeps every number it is given, a zero included,
    // and every other condition keeps only the positive ids.
    const readCondition = (element, name) => {
        const raw = readRaw(element, name);
        if ( raw === null ) { return []; }
        const paywall = PAYWALL_CONDITIONS.indexOf(name) !== -1;
        const out = [];
        for ( const part of String(raw).split(',') ) {
            if ( part === '' ) { continue; }
            const value = Number(part);
            if ( isNaN(value) ) { continue; }
            if ( paywall || value > 0 ) { out.push(value); }
        }
        return out;
    };

    // Their sweep takes a tag with a src only where it also carries async, and
    // every tag without one. A deferred script with a src is left where it is -
    // meteoweb.eu parks cdn.unblockia.com/h.js exactly that way, and freeing it
    // would be doing something theirs does not.
    const theirsWouldSweep = element => {
        try {
            const src = element.getAttribute('src');
            if ( src !== null && src !== '' ) {
                return element.getAttribute('async') !== null;
            }
        } catch(ex) {
            return false;
        }
        return true;
    };

    // What a refusing visitor meets. Their out-of-scope build cannot answer
    // this - the loop that would check the conditions it has just parsed runs
    // over an empty list there, because nothing applies to that visitor - so
    // the reading is the condition names and their own u/F/H split.
    const conditionsMet = element => {
        // A tag for the US regulation, which this does not answer.
        if ( readRaw(element, 'usnat') !== null ) { return false; }
        // gdpr="1" wants a visitor the framework applies to, which this is;
        // gdpr="0" wants one it does not, which this is not. Theirs is
        //   B = ha(ra) && null !== N().state() || !ha(ra) && null === N().state()
        // so the test is the number's truthiness, not whether it equals zero.
        // An unparseable value is NaN, which is falsy there and so wants a
        // visitor out of scope, which this is not; checking === 0 instead
        // would hand that tag to a visitor the framework covers. An empty
        // value parses to 0 and is refused either way.
        const gdpr = readRaw(element, 'gdpr');
        if ( gdpr !== null && Boolean(Number(gdpr)) === false ) { return false; }
        // Anything resting on consent is met only where consent was given.
        if ( accept === false ) {
            for ( const name of CONSENT_CONDITIONS ) {
                if ( readCondition(element, name).length !== 0 ) { return false; }
            }
        }
        // A visitor whose CMP never loaded is neither logged in nor
        // subscribed, so a condition asking for 0 is met and one asking for
        // anything else is not.
        for ( const name of PAYWALL_CONDITIONS ) {
            const values = readCondition(element, name);
            if ( values.length === 0 ) { continue; }
            if ( values.indexOf(0) === -1 ) { return false; }
        }
        return true;
    };

    // Their xa(): a new script carrying the src and className, or the
    // className and the original's text, inserted after the original and the
    // original removed. async, defer and the data attributes are NOT carried
    // over, because theirs does not carry them either.
    const freeTag = element => {
        try {
            const copy = doc.createElement('script');
            copy.type = 'text/javascript';
            const src = element.getAttribute('src');
            copy.className = element.className;
            if ( src !== null && src !== '' ) {
                copy.src = src;
            } else {
                const text = element.text || element.textContent ||
                    element.innerHTML || '';
                copy.appendChild(doc.createTextNode(text));
            }
            const parent = element.parentNode;
            if ( parent === null || parent === undefined ) { return false; }
            parent.insertBefore(copy, element.nextSibling);
            if ( element.parentNode !== null ) {
                element.parentNode.removeChild(element);
            }
            return true;
        } catch(ex) {
        }
        return false;
    };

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
        try {
            // Theirs keeps every pushed function in the array and answers with
            // the new length, because it is still Array.prototype.push
            // underneath - it tracks how far it has got with an index rather
            // than by emptying what it has run:
            //   value: function(){ var r = arguments;
            //     r = Array.prototype.push.apply(this, r); d(f); return r }
            // An earlier cut here emptied the array and answered 0, so a page
            // reading consentQueue.length saw nothing waiting and one writing
            // if (queue.push(fn) > 1) read a length that was never true.
            // Not an assignment: theirs defines it non-enumerable, and that
            // is deliberate on an array - a plain queue.push = ... leaves an
            // own enumerable property, so a page walking the queue with
            // for (var i in consentQueue) is handed "push" along with its
            // indices. Theirs spells it out:
            //   Object.defineProperty(g[f].j, "push", {configurable:!0,
            //     enumerable:!1, writable:!0, value: function(){...}})
            Object.defineProperty(queue, 'push', {
                configurable: true,
                enumerable: false,
                writable: true,
                value: (...fns) => {
                    let length = queue.length;
                    try {
                        length = Array.prototype.push.apply(queue, fns);
                    } catch(ex) {
                    }
                    for ( const fn of fns ) { run(fn); }
                    return length;
                },
            });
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
        //
        // What onConsentStateUpdate hands its callback is theirs, not a guess:
        // the only implementation that can be read is
        //   O = { ..., H: function(a){ a.apply(null, [null, !0]) }, ... }
        // so the callback is called with (null, true). The in-scope object is
        // built in the CMP core under /t/cmp/v3/, which this stops being
        // fetched, and the one key name visible anywhere in their loader is
        // otherVendors - not enough to invent a schema from, and inventing one
        // is worse than their own out-of-scope shape. medicitalia.it binds the
        // argument and never reads it.
        const watchers = [];
        let watchersTold = false;
        const tellWatcher = fn => {
            try {
                fn(null, true);
            } catch(ex) {
            }
        };
        const tellWatchers = ( ) => {
            watchersTold = true;
            while ( watchers.length !== 0 ) {
                tellWatcher(watchers.shift());
            }
        };
        const base = adopt('__lxG__');
        if ( base.isGdpr === undefined ) { base.isGdpr = 1; }

        // THESE THREE HANG OFF __lxG__, NOT OFF __lxG__consent__, and a first
        // cut of this put all three on the wrong object. Read off a live page:
        // their __lxG__ carries consentQueue, geo, ray, isGdpr, getConsentType,
        // getConsentApplicable and onConsentStateUpdate, while their
        // __lxG__consent__ carries only sid, ver, getState,
        // getPurposeOneAllowed, getGoogleConsentMode, showConsent and
        // consentToAll. Their own source agrees:
        //   z(Q().getConsentType) || (Q().getConsentType = ..., Q().
        //   getConsentApplicable = ..., Q().onConsentStateUpdate = ...)
        // where Q() is c.__lxG__. medicitalia.it is why it matters: its own
        // markup queues a function that calls __lxG__.onConsentStateUpdate,
        // so with the method on the wrong object that call throws and the
        // page's AdSense load and googletag targeting never run.
        base.getConsentType = ( ) => 'tcf';
        base.getConsentApplicable = ( ) => true;
        base.onConsentStateUpdate = callback => {
            if ( typeof callback !== 'function' ) { return; }
            if ( watchersTold ) { return tellWatcher(callback); }
            watchers.push(callback);
        };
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

        // A resource runs at document_start, so none of these tags exists yet:
        // the sweep has to run again as the document arrives, which is what
        // their own MutationObserver over the documentElement does.
        let parked = 0;
        let freed = 0;
        consentRRDeferred(w, doc, added => {
            const nodes = consentRRDeferredFind(doc, added,
                'script[type="text/clickiocmp"]');
            for ( const element of Array.from(nodes) ) {
                if ( theirsWouldSweep(element) === false ) { continue; }
                parked += 1;
                if ( conditionsMet(element) === false ) { continue; }
                if ( freeTag(element) ) { freed += 1; }
            }
        });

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
            tellWatchers();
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
                ' tags=' + freed + '/' + parked +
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
