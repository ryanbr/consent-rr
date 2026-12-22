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

    Implementation for fundingchoices-reject.js.

    Google Funding Choices, from fundingchoicesmessages.google.com - the CMP
    and ad-block messaging that AdSense and Ad Manager publishers get from
    inside the Google console rather than as a tag of their own.

    BLOCKING THE REQUEST IS ALREADY SAFE, and that is the starting point: this
    exists to end the waits blocking leaves behind, and to make sure a
    returning visitor's banked consent does not outlive it.

    MIRRORS GOOGLE'S OWN INACTIVE PATH. Their /f/<token> script is what the
    loader serves when Funding Choices has decided it has nothing to show, and
    everything below was measured by booting it rather than read from a doc:

      two hidden iframes appended to the top document, named googlefcInactive
      and googlefcLoaded - the signal consumers wait for, and the counterpart
      of the googlefcPresent iframe the publisher's own inline snippet makes;

      window.googlefc.__fci replaced with a live queue that answers instead of
      collecting, over exactly two command names, "loaded" and "prov";

      window.__fcInternalApiManager, whose setError() puts it in the state
      where every command answers the same thing;

      window.__fcInternalApiPostMessageReady, with a message listener that
      answers an {__fciCall: {command, callId}} with
      {__fciReturn: "[<callId>,[4]]"} to the sender's origin.

    The answers are theirs, measured: a command in the error state serialises
    to [null,[4]] and an unknown command to [null,[2]], which is a JSPB array
    with the status enum in field 2. A command that is not one of the two, or
    a call with no numeric callId, is answered with silence - also theirs.

    THE REFUSAL IS THE ABSENCE OF THEIR COOKIE, PLUS CLEARING IT. Both of
    Google's own readers - gpt.js and adsbygoogle.js, one reference each and
    nothing else about Funding Choices in either - read the FCCDCF cookie,
    URI-decode it if it starts with %, parse it as JSPB and take field 4,
    whose field 1 is the TC string:

        this.tcString = (a = Em(document)) && dc(z(a, 1)) != null
            ? J(a, 1) : null;

    No cookie means no TC string, which is the refusal, and writing one here
    would be minting a consent string of this repo's own making. But a visitor
    who consented before installing this still has theirs, and it is set for
    about thirteen months, so a refusal has to clear it - on the host and on
    the registrable domain, because the one they wrote is not necessarily the
    one this page can see.

    THE IAB LAYER IS IN lib/fundingchoices-tcf.js, and it is a refusal. Their
    messaging script is the TCF CMP, and it is the one thing this inactive path
    does not put up, so a page or a vendor waiting on __tcfapi waits forever
    once the request is blocked. The API answers; nothing is stored, because
    the only place their own string lives is the cookie being refused.

    NOT DONE HERE, deliberately:

      callbackQueue       Not here: lib/fundingchoices-page.js runs it, and
                          says why. The note that stood here - their inactive
                          path leaves the queue alone, so this did too - was
                          measured off the small script their loader serves
                          when there is nothing to show, which never releases
                          a key. A site that gates content on the queue is one
                          where Funding Choices is active, and there the
                          callbacks run.

      the loader's markers
                          Their script stamps two window properties, named
                          btoa(id + "loader_js") and btoa(id + "cached_js")
                          and each set to btoa(Date.now()). The id is the
                          empty string on this path - the last line of the
                          script calls its own entry point with '', and the
                          random-looking token there is that function's name
                          rather than the id - so the names are knowable, and
                          they are bG9hZGVyX2pz and Y2FjaGVkX2pz. They stay
                          unset for the other reason instead: the only thing
                          that reads them is their own loader, which is served
                          from the host this resource stands in for and so
                          never runs either.

*/

// Both lib/fundingchoices-tcf.js and lib/fundingchoices-usp.js use it, and
// an include is taken once per resource, so it comes in here.
// @include ../../shared/lib/relay.js

function consentRRFundingChoices(installTcf, installUsp, installPage) {
    const w = window;
    const doc = w.document;
    // Substituted from package.json by tools/build.mjs.
    const VERSION = '@@VERSION@@';
    const NAME = 'fundingchoices-reject';

    const COOKIE = 'FCCDCF';
    // Their two command names, from the object their own validator checks
    // against: {LOADED: 'loaded', F: 'prov'}.
    const COMMANDS = [ 'loaded', 'prov' ];
    // Their two iframe names. googlefcPresent is the publisher's own snippet's
    // and is left alone.
    const FRAMES = [ 'googlefcInactive', 'googlefcLoaded' ];
    // Measured off their script in the state its inactive path puts it in.
    const ANSWER = '[null,[4]]';
    const UNKNOWN = '[null,[2]]';

    const noopfn = function() {
    }.bind();

    // Their own guard, which is why a second evaluation changes nothing: the
    // queue is only replaced where one of theirs is not already standing.
    // A page's ids are named properties of the window. One element with the
    // id is what theirs adopts too; two are a collection, and an API hung on
    // that throws on the first name an element there already holds.
    const collection = v => v instanceof w.HTMLCollection;
    const googlefc = typeof w.googlefc === 'object' && w.googlefc !== null &&
        collection(w.googlefc) === false
        ? w.googlefc
        : {};
    w.googlefc = googlefc;
    if ( googlefc.consentRR !== undefined ) { return; }

    /**************************************************************************/

    // Every domain a cookie their script set one level up could carry, from
    // the full host down to two labels. Which of them is the registrable one
    // takes a public suffix list, which a page does not have, so all of them
    // are tried and the browser refuses the ones above it.
    const domains = ( ) => {
        const host = String(w.location.hostname || '');
        if ( /^[0-9.]+$/.test(host) || host.indexOf('.') === -1 ) { return []; }
        const labels = host.split('.');
        const out = [];
        for ( let at = 0; at < labels.length - 1; at += 1 ) {
            out.push(labels.slice(at).join('.'));
        }
        return out;
    };

    // The path chain, for the same reason as the domain chain above: the path
    // a cookie was set with is not readable either, and a browser hands this
    // document every cookie whose path is a prefix directory of its own. Only
    // "/" and the full pathname were swept before, so on /a/b/page.html a
    // record set on /a, /a/, /a/b or /a/b/ was read, counted as a banked
    // consent and left exactly where it was - four of the six paths a browser
    // would have matched.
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

    // Clearing a cookie takes the path and the domain it was set with, and
    // neither is readable, so every plausible pair is expired. A name that was
    // never there costs an assignment.
    let cleared = 0;
    let stuck = 0;
    const clearCookie = name => {
        // By the name a record carries, not by a substring of the jar: an
        // unrelated cookie whose own name ends with this one's would
        // otherwise be counted as a consent that had been banked.
        const present = ( ) => String(doc.cookie || '').split(';').some(
            part => part.trim().indexOf(name + '=') === 0
        );
        const had = present();
        // Nothing to clear, and nothing clearable: a cookie this document
        // cannot read is one set on a path it cannot write either, so the
        // sweep below would be an assignment per path per domain for nothing
        // - fourteen on a page one directory down, and more the deeper the
        // path, since the walk grew to the whole chain. No record at all is
        // the overwhelmingly common case.
        if ( had === false ) { return; }
        const gone = '=; expires=Thu, 01 Jan 1970 00:00:01 GMT';
        for ( const path of paths() ) {
            try {
                doc.cookie = name + gone + '; path=' + path;
            } catch ( ex ) {
            }
            for ( const domain of domains() ) {
                try {
                    doc.cookie = name + gone + '; path=' + path +
                        '; domain=' + domain;
                    doc.cookie = name + gone + '; path=' + path +
                        '; domain=.' + domain;
                } catch ( ex ) {
                }
            }
        }
        // Counted on the jar, not on having tried: a record this could not
        // reach is a visitor still carrying the consent Google's own readers
        // take a TC string out of, and saying cleared=1 for one of those is
        // the report being wrong about the only thing it is for.
        if ( present() ) { stuck += 1; } else { cleared += 1; }
    };

    /**************************************************************************/

    // Their internal API manager, by the names their own prototype carries.
    // setError is the call their inactive path makes before anything asks, so
    // the error state is where this one starts and where it stays - and in
    // that state every command serialises to the same answer, with the name
    // never consulted. So it is not consulted here either: the command list
    // decides something in the two places that can reach it, their
    // invalid-command method and the queue below. Nothing clears the error,
    // and a page that clears it itself gets the unknown answer rather than
    // one measured off a path this resource never takes.
    const manager = {
        error: true,
        setError: function() {
            this.error = true;
        },
        setCmpModeObject: noopfn,
        setExperimentsObject: noopfn,
        getSerializedReturnMessageForCommand: function() {
            return this.error ? ANSWER : UNKNOWN;
        },
        getSerializedReturnMessageForInvalidCommand: ( ) => UNKNOWN,
    };
    if ( typeof w.__fcInternalApiManager === 'undefined' ) {
        w.__fcInternalApiManager = manager;
    }

    // Their queue, which answers rather than collects. A caller hands in a
    // function or an object with a cb, and gets the serialized message back -
    // an unknown command included, which is answered rather than dropped.
    let answered = 0;
    const answer = (command, entry) => {
        const callback = entry !== null && typeof entry === 'object' &&
            typeof entry.cb === 'function'
            ? entry.cb
            : entry;
        if ( typeof callback !== 'function' ) { return; }
        try {
            callback(COMMANDS.includes(command) ? ANSWER : UNKNOWN);
            answered += 1;
        } catch ( ex ) {
        }
    };

    // Whatever was queued before this arrived, in their pairs-of-two layout:
    // a command name then a callback, repeatedly, and left alone unless the
    // length is even, as theirs is.
    const standing = Array.isArray(googlefc.__fci) ? googlefc.__fci : [];
    // Not an array: theirs replaces the pending array with an instance of
    // their own queue class, and their own loader tells one from the other by
    // exactly that - "if (!Array.isArray(c)) return c;" is how it knows a
    // live queue is already standing. The two commands beside push are their
    // prototype's, and in the state this installs they have nothing left to
    // do: every push is answered as it arrives, so no command is ever waiting
    // to be made executable and no callback is ever held to be drained. They
    // answer with the count, which is what theirs returns.
    const queue = {};
    queue.push = (command, entry) => {
        answer(command, entry);
        return answered;
    };
    queue.executeCommandType = ( ) => answered;
    queue.executeAllRemainingCommands = ( ) => answered;
    if ( standing.length % 2 === 0 ) {
        for ( let at = 0; at < standing.length - 1; at += 2 ) {
            if ( typeof standing[at] !== 'string' ) { continue; }
            answer(standing[at], standing[at + 1]);
        }
    }
    googlefc.__fci = queue;

    /**************************************************************************/

    // Their postMessage side, which is how their own iframes call in. A
    // command outside the two, a call with no numeric callId, or an spsp that
    // is there but is not a string, is answered with silence - measured off
    // their own gate, which is all three:
    //
    //   if (c && ua(c.command) && typeof c.callId === "number" &&
    //       (typeof c.spsp === "undefined" || typeof c.spsp === "string"))
    //
    // The reply is the same message with the callId in field 1.
    let replied = 0;
    if ( w.__fcInternalApiPostMessageReady !== true ) {
        w.addEventListener('message', event => {
            try {
                const data = event.data;
                if ( data === null || typeof data !== 'object' ) { return; }
                const call = data.__fciCall;
                if ( call === null || typeof call !== 'object' ) { return; }
                if ( COMMANDS.includes(call.command) === false ) { return; }
                if ( typeof call.callId !== 'number' ) { return; }
                if ( call.spsp !== undefined &&
                     typeof call.spsp !== 'string' ) { return; }
                const source = event.source;
                if ( source === null || source === undefined ) { return; }
                if ( typeof source.postMessage !== 'function' ) { return; }
                source.postMessage({
                    __fciReturn: '[' + call.callId + ',[4]]',
                }, event.origin);
                replied += 1;
            } catch ( ex ) {
            }
        });
        w.__fcInternalApiPostMessageReady = true;
    }

    /**************************************************************************/

    // Their iframes. Theirs go in the TOP document, reached as
    // v.top.document || v.document || document - which throws rather than
    // falling through on a cross-origin parent, so this catches and keeps
    // its own. Theirs waits on a 5ms timer for a body, and will not add a
    // name that is already there.
    const target = ( ) => {
        try {
            if ( w.top.document ) { return w.top.document; }
        } catch ( ex ) {
        }
        return doc;
    };

    const where = target();

    // One wait for a body, however many appends are waiting on it: theirs
    // retries on a 5ms timer, and a chain per append is that many wakeups for
    // the same question. One per document, because the iframes go in the top
    // one and the locator frame goes in this one, which are the same document
    // in a top-level page and not in a frame.
    const bodyWaiter = which => {
        const pending = [];
        const again = ( ) => {
            if ( which.body === null ) {
                w.setTimeout(again, 5);
                return;
            }
            for ( const fn of pending.splice(0) ) {
                try {
                    fn();
                } catch ( ex ) {
                }
            }
        };
        return fn => {
            if ( which.body !== null ) {
                fn();
                return;
            }
            if ( pending.length === 0 ) { w.setTimeout(again, 5); }
            pending.push(fn);
        };
    };

    const waitForFrames = bodyWaiter(where);
    const waitHere = where === doc ? waitForFrames : bodyWaiter(doc);

    let framed = 0;
    const addFrame = name => {
        for ( const node of where.getElementsByTagName('IFRAME') ) {
            if ( node.name === name ) { return; }
        }
        // Their element, attribute for attribute.
        const frame = where.contentType === 'application/xhtml+xml'
            ? where.createElement('iframe')
            : where.createElement('IFRAME');
        frame.name = name;
        frame.src = 'about:blank';
        frame.style.display = 'none';
        frame.style.width = '0px';
        frame.style.height = '0px';
        frame.style.border = 'none';
        frame.style.zIndex = '-1000';
        frame.style.left = '-1000px';
        frame.style.top = '-1000px';
        waitForFrames(( ) => { where.body.appendChild(frame); });
        framed += 1;
    };

    for ( const name of FRAMES ) {
        try {
            addFrame(name);
        } catch ( ex ) {
        }
    }

    /**************************************************************************/

    clearCookie(COOKIE);

    // The IAB layer, handed in rather than reached for, so a build without it
    // is a resource without it. It goes in after the cookie is cleared: a
    // vendor that answers an addEventListener by reading the record should not
    // find the one this refusal has just deleted.
    let tcf = 'absent';
    if ( typeof installTcf === 'function' ) {
        try {
            tcf = installTcf(waitHere).install() ? 'refused' : 'theirs';
        } catch ( ex ) {
            tcf = 'failed';
        }
    }

    // The US privacy side, on the same terms: handed in, and installed after
    // the cookie is gone. Its string is the report, because 1--- and 1-Y- are
    // different answers and which one went up is the thing worth seeing.
    let usp = 'absent';
    if ( typeof installUsp === 'function' ) {
        try {
            const api = installUsp(waitHere);
            usp = api.install() ? api.uspString : 'theirs';
        } catch ( ex ) {
            usp = 'failed';
        }
    }

    // The page-facing side, last: a callback released under CONSENT_API_READY
    // should find the APIs above it already standing. It is handed the same
    // googlefc this file adopted, because a page's own properties on it are
    // left alone rather than replaced.
    let queued = 'absent';
    if ( typeof installPage === 'function' ) {
        try {
            queued = installPage(waitHere).install(googlefc);
        } catch ( ex ) {
            queued = 'failed';
        }
    }

    googlefc.consentRR = { name: NAME, version: VERSION };

    // Said once, at the end, so it reports what actually went in. cleared=1
    // is a visitor who had consented before this was installed, cleared=0 one
    // who had not, and cleared=failed one whose record was there and would not
    // go - which is a visitor still consented, and the one case worth seeing.
    if ( typeof console === 'object' && typeof console.info === 'function' ) {
        console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' frames=' + framed +
            ' answered=' + answered +
            ' replied=' + replied +
            ' cleared=' + (stuck !== 0 ? 'failed' : cleared) +
            ' tcf=' + tcf +
            ' usp=' + usp +
            ' queued=' + queued
        );
    }
}
