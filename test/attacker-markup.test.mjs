/*******************************************************************************
    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later
*/

// What a visitor's post can carry past a sanitiser - DOMPurify's defaults
// keep <a>, class and data-* - under every resource at once. Each CMP's
// marker for a tag released on a refusal, on tags no CMP releases, with
// every url attribute any resource reads set to javascript:. A resource
// that turns any of it into a live url, a handler or a script has the bug
// found one resource at a time in tarteaucitron and termly, by report, and
// in iubenda and cookiescript. tarteaucitron and civic release only once
// the site calls them, so each is handed the smallest call that does it.

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';

import { loadResources, runDom, settle } from './helpers.mjs';

const MARKERS = [
    'data-categories="essential"',                                  // termly
    'data-cookiescript="accepted" data-cookiecategory="strict"',    // cookiescript
    'class="_iub_cs_activate"',                                     // iubenda
    'data-cookieconsent="necessary"',                               // cookiebot
    'data-cookiefirst-category="necessary"',                        // cookiefirst
    'data-category-consent="cookie_cat_necessary"',                 // cookieinformation
    'data-consent-category="necessary"',                            // cookietractor
    'class="optanon-category-C0001"',                               // onetrust
    'data-cc-category="functional"',                                // civic
    'data-category="marketing" data-service="x"',                   // complianz
    'class="cmplazyload"',                                          // consentmanager
    'data-cli-class="cli-blocker-script" data-cli-script-type="necessary"' +
        ' data-cli-block="false"',                                  // webtoffee
    'data-ta-blocked="1"',                                          // trustarc
];

// Refused categories, which only a captcha is released from.
const REFUSED = [
    'data-categories="advertising"',                                // termly
    'class="optanon-category-C0004"',                               // onetrust
    'data-ta-blocked="1"',                                          // trustarc
];

// What each of these releases from the page, so a marker that stops
// matching fails here rather than leaving the test with nothing to look at.
const RELEASES = [
    'civic-reject-unblock.js', 'cookieinformation-reject.js', 'cookiescript-reject.js',
    'cookietractor-reject.js', 'iubenda-reject-unblock.js', 'onetrust-reject.js',
    'tarteaucitron-reject-unblock.js', 'zdconsent-reject.js',
];
// And what each of these goes on to release from markup added after load,
// so the pass over what is added is seen to run before the page is read.
const REACHES_LATE = [
    'civic-reject-unblock.js', 'complianz-accept.js', 'cookieinformation-reject.js',
    'cookiescript-reject.js', 'cookietractor-reject.js', 'iubenda-reject-unblock.js',
    'onetrust-reject.js', 'termly-reject.js', 'zdconsent-reject.js',
];

// iubenda builds its names, so they are not in its text to be found.
const BUILT = [ 'data-suppressedsrc', 'data-suppressedhref' ];

// The attributes a url in them runs from, on the tags it runs from: a src
// on an <a> or a <div> does nothing.
const BREAK = 'x&quot; onload=&quot;window.pwned = 1&quot; data-y=&quot;';

// Markup in an attribute, for a resource that writes one into the page.
const HTML = '&lt;img src=x onerror=&quot;window.pwned = 1&quot;&gt;';

// Attributes a resource writes into the page as their CMP does, checked
// against the vendor's own code; each is left out of the HTML pass.
const VENDOR = {
    // iubenda cs core 1.111.1: e.getAttribute("suppressedcontent") ...
    // e.innerHTML = n, on any ._iub_cs_activate element it activates.
    suppressedcontent: 'iubenda',
};

const LIVE = {
    A: 'href', AREA: 'href', IFRAME: 'src', FRAME: 'src', EMBED: 'src',
    SCRIPT: 'src', OBJECT: 'data', FORM: 'action', BUTTON: 'formaction',
    INPUT: 'formaction',
};
const BAD = /^(?:javascript|vbscript|data):/i;

let resources;
let page;
let markup;
let otherCount;

before(async ( ) => {
    resources = await loadResources();
    const names = new Set(BUILT);
    for ( const code of resources.values() ) {
        for ( const name of code.match(/data-[a-z0-9-]*(?:src|href|url)[a-z0-9-]*/g) || [] ) {
            names.add(name);
        }
    }
    // Every other attribute a resource reads by name.
    const others = new Set();
    for ( const code of resources.values() ) {
        for ( const m of code.matchAll(/(?:getAttribute|getElemAttr)\((?:[\w.]+,\s*)?'([a-zA-Z][\w:-]*)'\)/g) ) {
            const name = m[1].toLowerCase();
            if ( names.has(name) || VENDOR[name] !== undefined ) { continue; }
            // What the check below looks for on any element, page's or not.
            if ( name === 'srcdoc' || name.startsWith('on') ) { continue; }
            others.add(name);
        }
    }
    otherCount = others.size;
    const tags = [];
    // The last is a captcha to the resources that release one whatever its
    // category, by captcha in its host or path.
    // Then the same scheme as a browser still reads it: any case, a
    // leading space, a tab inside it.
    const values = [ 'javascript:alert(1)', 'https://evil.test/x.js',
        'javascript:alert(1)//captcha', 'JaVaScRiPt:alert(1)',
        ' javascript:alert(1)', 'java&#9;script:alert(1)' ];
    for ( const value of values ) {
        const urls = Array.from(names, name => name + '="' + value + '"').join(' ');
        for ( const marker of MARKERS.concat(REFUSED) ) {
            for ( const tag of [ 'a', 'div' ] ) {
                tags.push('<' + tag + ' ' + marker + ' ' + urls + '>x</' + tag + '>');
            }
            // What most of them release as theirs do, so there is something
            // to see them reach.
            tags.push('<img ' + marker + ' ' + urls + '>');
        }
    }
    // Markup in every attribute read, url or not: what a resource writes in
    // as html must not come out as a handler. A marker's own attribute comes
    // first, and the first of a repeated one is the one kept.
    const all = Array.from(names).concat(Array.from(others))
        .map(name => name + '="' + HTML + '"').join(' ');
    for ( const marker of MARKERS.concat(REFUSED) ) {
        for ( const tag of [ 'a', 'div', 'img' ] ) {
            tags.push('<' + tag + ' ' + marker + ' ' + all + (tag === 'img' ? '>' : '>x</' + tag + '>'));
        }
    }
    // An iframe needs a site that lets one through, but under a refused
    // category only a captcha rule of ours releases one - theirs never does.
    // Where it is refused, that is: -accept and -unblock release every
    // category, as theirs does once the visitor says yes.
    for ( const marker of REFUSED ) {
        tags.push('<iframe id="refused" ' + marker + ' data-src="javascript:alert(1)//captcha"' +
            ' data-ta-src="javascript:alert(1)//captcha"></iframe>');
    }
    // Text a launcher builds markup from: tarteaucitron's YouTube one puts
    // data-title in an iframe it writes as html.
    tags.push('<div class="youtube_player" data-videoID="a" data-title="' +
        BREAK + '"></div>');
    markup = tags.join('');
    page = '<!doctype html><html lang="it"><head></head><body><p>' +
        markup + '</p></body></html>';
});

// Browsers drop tabs and newlines in a scheme, and leading control
// characters and spaces, before they read it.
const scheme = value => String(value).replace(/[\t\n\r]/g, '').replace(/^[\0- ]+/, '');

const live = (w, refuses) => {
    const out = [];
    for ( const node of w.document.querySelectorAll('*') ) {
        if ( node.id === 'refused' && refuses === false ) { continue; }
        for ( const { name, value } of Array.from(node.attributes) ) {
            if ( /^on/i.test(name) || name === 'srcdoc' ||
                LIVE[node.tagName] === name && BAD.test(scheme(value)) )
            {
                out.push(node.tagName + ' ' + name + '=' + value);
            }
        }
        if ( node.tagName === 'SCRIPT' && /evil\.test/.test(node.getAttribute('src') || '') ) {
            out.push('SCRIPT src=' + node.getAttribute('src'));
        }
    }
    return out;
};

describe('attacker markup, under every resource', ( ) => {
    it('finds every resource, and markup to run them over', ( ) => {
        assert.ok(resources.size > 60, String(resources.size));
        assert.ok(page.includes('data-suppressedhref="javascript:'));
        assert.ok(page.includes('data-cmplz-src="javascript:'));
        assert.ok(otherCount > 20, String(otherCount));
    });

    // Its own limit, past npm test's 15s: every resource over a large page,
    // and CI took 10.8s of it on a runner slower than here.
    it('turns none of it into a live url, a handler or a script', { timeout: 60000 }, async ( ) => {
        // All at once, each in its own window, so the waits overlap.
        const found = [];
        const released = [];
        await Promise.all(Array.from(resources, async ( [ name, code ] ) => {
            const dom = runDom(code, 'https://www.example.com/', page, w => {
                // iubenda frees nothing without its page's configuration.
                w._iub = { csConfiguration: { siteId: 1, cookiePolicyId: 1,
                    lang: 'it', perPurposeConsent: true } };
                // trustarc lets a captcha go only where their blocker holds it.
                w.trustarc = { ccm: { cab: {} } };
            });
            // What the two that release only after a site's own call would
            // be handed: tarteaucitron a launcher, civic its configuration.
            dom.window.eval(
                'if ( window.tarteaucitron && window.tarteaucitron.services ) {' +
                ' tarteaucitron.services.titled = { key: "titled", type: "video",' +
                '  name: "T", js: function() {' +
                '   tarteaucitron.fallback(["youtube_player"], function(x) {' +
                '    return "<iframe title=\\"" + tarteaucitron.getElemAttr(x, "title") +' +
                '     "\\"></iframe>"; }); } };' +
                ' tarteaucitron.job.push("titled"); }' +
                'if ( window.CookieControl && typeof CookieControl.load === "function" ) {' +
                ' CookieControl.load({ apiKey: "x", product: "PRO",' +
                '  optionalCookies: [ { name: "functional" } ] }); }');
            // Loaded, not a guess at how long that takes: with every resource
            // at once it can take longer, and markup added while the page is
            // still loading goes through the first pass, not the later one.
            await new Promise(resolve => {
                if ( dom.window.document.readyState === 'complete' ) { return resolve(); }
                dom.window.addEventListener('load', resolve, { once: true });
            });
            await settle(60);
            // The same again once the page has loaded, as a thread loads its
            // comments later: the pass over what is added, not the first one.
            const late = dom.window.document.createElement('section');
            late.id = 'late';
            late.innerHTML = markup;
            dom.window.document.body.appendChild(late);
            // Past the 100ms the deferred pass waits to gather what is added,
            // with room: sixty-odd pages at once hold its timer up, and 150ms
            // was seen to end before it fired. Where a resource is known to
            // release from the page, wait for it to reach the late copy too,
            // so a slow machine fails here rather than checking nothing.
            await settle(400);
            const lateDone = ( ) => dom.window.document.querySelector(
                '#late [src^="https://evil.test/"], #late [href^="https://evil.test/"]');
            if ( REACHES_LATE.includes(name) ) {
                for ( let waited = 0; waited < 2000 && lateDone() === null; waited += 50 ) {
                    await settle(50);
                }
                if ( lateDone() === null ) { found.push(name + ': the late copy was never reached'); }
            }
            if ( dom.window.pwned !== undefined ) { found.push(name + ': ran'); }
            const doc = dom.window.document;
            if ( doc.querySelector('[src^="https://evil.test/"], [href^="https://evil.test/"]') ||
                doc.querySelector('.youtube_player iframe') )
            {
                released.push(name);
            }
            for ( const entry of live(dom.window, name.endsWith('-reject.js')) ) {
                found.push(name + ': ' + entry);
            }
            dom.window.close();
        }));
        found.sort();
        assert.deepEqual(found, []);
        for ( const name of RELEASES ) {
            assert.ok(released.includes(name), name + ' released nothing to look at');
        }
    });

    // A page's ids are named properties of the window, so a comment's
    // <a id="X" href="..."> makes window.X that link - its href when read as
    // a string - and two of one id a collection, the second's name a property
    // of it. Every global a resource names, clobbered that way.
    it('is not steered or stopped by an element where a global is read', async ( ) => {
        const found = [];
        await Promise.all(Array.from(resources, async ( [ name, code ] ) => {
            const ones = new Set();
            const twos = new Set();
            for ( const m of code.matchAll(/\b(?:w|window)\.([A-Za-z_$][\w$]*)(?:\.([A-Za-z_$][\w$]*))?/g) ) {
                ones.add(m[1]);
                if ( m[2] ) { twos.add(m[1] + '.' + m[2]); }
            }
            for ( const m of code.matchAll(/typeof\s+([A-Za-z_$][\w$]*)/g) ) { ones.add(m[1]); }
            // A name read to tell an element apart is left out: clobbering it
            // answers the very check under test.
            for ( const xy of twos ) {
                if ( /\.(nodeType|nodeName|tagName|ownerDocument)$/.test(xy) ) { twos.delete(xy); }
            }
            // One element per id, two (a collection), and two with the second
            // named for a property read off it - each a page of its own, as a
            // name read off one can hide what another would show.
            const link = (x, value, y) => '<a id="' + x + '"' +
                (y ? ' name="' + y + '"' : '') + ' href="' + value + '">x</a>';
            const pages = [
                Array.from(ones, x => link(x, 'javascript:alert(1)')),
                Array.from(ones, x => link(x, 'javascript:alert(1)') + link(x, 'https://evil.test/x.js')),
                Array.from(twos, xy => link(xy.split('.')[0], '') +
                    link(xy.split('.')[0], 'javascript:alert(1)', xy.split('.')[1])),
            ];
            for ( const body of pages ) {
                const dom = runDom('', 'https://www.example.com/',
                    '<!doctype html><html><head></head><body>' + body.join('') + '</body></html>');
                const w = dom.window;
                const theirs = new Set(w.document.querySelectorAll('*'));
                // What each clobbered global carries of its own beforehand, so
                // an API hung on an element or a collection shows.
                const keys = x => { try { return Object.getOwnPropertyNames(w[x]).join(); } catch(ex) { return ''; } };
                const before = new Map(Array.from(ones, x => [ x, keys(x) ]));
                try {
                    w.eval(code);
                } catch ( ex ) {
                    found.push(name + ': threw ' + String(ex).slice(0, 80));
                }
                await settle(150);
                for ( const node of w.document.querySelectorAll('*') ) {
                    if ( theirs.has(node) ) { continue; }
                    for ( const { name: attr, value } of Array.from(node.attributes) ) {
                        if ( /^on/i.test(attr) || attr === 'srcdoc' ||
                            LIVE[node.tagName] === attr && BAD.test(scheme(value)) ||
                            /evil\.test/.test(value) )
                        {
                            found.push(name + ': ' + node.tagName + ' ' + attr + '=' + value);
                        }
                    }
                }
                for ( const [ x, had ] of before ) {
                    const v = w[x];
                    // One element is what most of theirs adopt too, a script
                    // tag with their id; two are a collection, and an API on
                    // that throws on the first name one of them holds.
                    if ( v instanceof w.HTMLCollection && keys(x) !== had ) {
                        found.push(name + ': hung on a collection ' + x);
                    }
                }
                if ( w.pwned !== undefined ) { found.push(name + ': ran'); }
                w.close();
            }
        }));
        found.sort();
        assert.deepEqual(found, []);
    });
});
