/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Re-running a pass over the document as the document arrives.

    A resource replacement runs where the CMP's own script tag is, which is in
    <head>, and uBlock Origin runs it at document_start. Everything the page
    parks for a CMP to free - a script with type="text/plain", a div a widget
    would have filled - is below that point and does not exist yet. A single
    synchronous querySelectorAll at boot therefore matches nothing and frees
    nothing, on every page that puts its tags where pages put them.

    Measured in jsdom with the resource inline in <head> and one parked tag in
    the body: six of the seven resources that free parked tags freed nothing.
    The seventh was onetrust, which carries this pass-again mechanism of its
    own - which is where the shape below comes from.

    So: run the scan now, again on every batch of added nodes, again at
    DOMContentLoaded, and a last time at load. The scan is debounced because a
    loading page delivers nodes continuously, and the observer is kept after
    load because a tag manager injects parked tags long after it. Every caller's
    scan replaces the node it frees, so running it again is a no-op.

    Not every caller frees tags, though. Three of them - sourcepoint, iubenda
    and cookiez - wait here for a configuration the page prints above the CMP's
    script tag, install once it arrives, and cannot act a second time. For
    those the watch is waste the moment it succeeds, so a scan may return false
    to say it is finished, and the observer and its timer come down with it. A
    scan that returns a count says the opposite, which is why the ones that
    free parked tags keep their watch.

*/

//  WHAT A PASS AFTER LOAD IS HANDED. The observer is kept for the life of
//  the page, and a caller's scan is a selector over the whole document - on a
//  page that keeps changing, that is the whole document searched on every
//  batch, for ever. So once the document is parsed, a pass the observer
//  starts hands its scan the elements added since the last one, and a scan
//  that looks through consentRRDeferredFind(doc, added, selector) searches
//  those and what is inside them instead. A scan that ignores the argument
//  searches everything, as before. Every pass while the document is still
//  loading, the decisive ones at DOMContentLoaded and load, and any batch too
//  large to be worth narrowing are handed nothing: the whole document.
//
//  That is only the same answer for a scan whose verdict on an element rests
//  on the element and what is inside it - not on its ancestors, and not on
//  anything elsewhere in the page that could change without an element
//  being added. Each caller that opts in is one of those.

const consentRRDeferredFind = (doc, added, selector) => {
    if ( Array.isArray(added) === false ) {
        return Array.from(doc.querySelectorAll(selector));
    }
    const found = new Set();
    for ( const root of added ) {
        if ( root.isConnected === false ) { continue; }
        if ( root.matches(selector) ) { found.add(root); }
        for ( const node of root.querySelectorAll(selector) ) {
            found.add(node);
        }
    }
    // In document order, as the whole-document search returns them: a scan
    // that releases scripts one after another must not run a later one
    // first because it was inserted first.
    return Array.from(found).sort((a, b) =>
        a.compareDocumentPosition(b) & 4 ? -1 : 1);
};

function consentRRDeferred(w, doc, scan, label) {
    'use strict';

    // The most added elements a pass is narrowed to; past this the whole
    // document is searched once, which is cheaper than this many searches.
    const MOST = 64;

    let observer;
    let timer;
    let stopped = false;
    let added = [];
    let whole = false;

    // A scan that is finished takes the watch down with it, rather than being
    // called for the rest of the page's life to return at once. A throwing
    // scan is not finished: freed stays 0 and the passes go on.
    const stop = ( ) => {
        stopped = true;
        try {
            if ( observer !== undefined ) { observer.disconnect(); }
        } catch ( ex ) {
        }
        if ( timer === undefined ) { return; }
        try {
            w.clearTimeout(timer);
        } catch ( ex ) {
        }
        timer = undefined;
    };

    // The boot console line reports what the first pass freed, which on a real
    // page is nothing, because nothing is there yet. So a pass after the first
    // that frees something says so, and a pass that frees nothing stays quiet.
    let passes = 0;
    // narrowed is the list of added elements, or undefined for the whole
    // document; either way what was collected for the next pass is spent.
    const run = narrowed => {
        if ( stopped ) { return; }
        added = [];
        whole = false;
        let freed = 0;
        try {
            freed = Array.isArray(narrowed) ? scan(narrowed) : scan();
        } catch ( ex ) {
        }
        if ( freed === false ) {
            stop();
            return;
        }
        passes += 1;
        if ( passes === 1 || typeof freed !== 'number' || freed === 0 ) { return; }
        if ( typeof label !== 'string' || label === '' ) { return; }
        if ( typeof console !== 'object' ) { return; }
        if ( typeof console.info !== 'function' ) { return; }
        console.info('[consent-rr] ' + label + ' freed=' + freed + ' deferred');
    };

    const flush = ( ) => {
        timer = undefined;
        run(whole ? undefined : added);
    };

    const defer = records => {
        // While the parser is still delivering the document, every pass
        // searches all of it, as before; the narrowing is for after.
        try {
            if ( doc.readyState === 'loading' || Array.isArray(records) === false ) {
                whole = true;
            } else if ( whole === false ) {
                for ( const record of records ) {
                    for ( const node of record.addedNodes ) {
                        if ( node.nodeType !== 1 ) { continue; }
                        if ( added.length >= MOST ) { whole = true; break; }
                        added.push(node);
                    }
                    if ( whole ) { break; }
                }
            }
        } catch ( ex ) {
            whole = true;
        }
        if ( whole ) { added = []; }
        if ( timer !== undefined ) { return; }
        try {
            timer = w.setTimeout(flush, 100);
        } catch ( ex ) {
            run();
        }
    };

    run();

    // Nothing is watched where the first pass was also the last one. No
    // caller here can stop on that pass - each is wired up only while what it
    // waits for is still absent - but the contract has to hold for one that
    // could, or its observer would outlive the stop that came before it.
    if ( stopped ) { return; }

    try {
        observer = new w.MutationObserver(defer);
        observer.observe(doc.documentElement || doc, {
            childList: true,
            subtree: true,
        });
    } catch ( ex ) {
    }

    // The decisive pass: at DOMContentLoaded the whole document is there, so
    // this one is not debounced - a page is not left waiting on a timer for
    // something it parked before the parser finished.
    try {
        if ( doc.readyState === 'loading' ) {
            doc.addEventListener('DOMContentLoaded', ( ) => { run(); },
                { once: true });
        }
        if ( doc.readyState !== 'complete' ) {
            w.addEventListener('load', ( ) => { run(); }, { once: true });
        }
    } catch ( ex ) {
    }
}
