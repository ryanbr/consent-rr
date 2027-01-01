/*******************************************************************************
    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later
*/

// What a visitor's post can carry past a sanitiser - DOMPurify's defaults
// keep <a>, class and data-* - under every resource. Each CMP's
// marker for a tag released on a refusal, on tags no CMP releases, with
// every url attribute any resource reads set to javascript:. A resource
// that turns any of it into a live url, a handler or a script has the bug
// found one resource at a time in tarteaucitron and termly, by report, and
// in iubenda and cookiescript. tarteaucitron and civic release only once
// the site calls them, so each is handed the smallest call that does it.

import { strict as assert } from 'node:assert';
import { globSync } from 'node:fs';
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
    'data-cmp-vendor="s26"',                                        // sirdata
];
// STILL UNREACHED, and named here rather than covered badly: consently,
// cookieyes and cookiez free parked tags and have no row above. A marker alone
// does not reach them - measured, each released nothing - because they want
// their page's own configuration first, the way iubenda wants
// _iub.csConfiguration, and guessing at three config shapes writes three
// markers that match nothing. A marker that releases nothing is worse than no
// marker: it costs a pass over every resource and reads as coverage. Their
// park paths are covered by their own files' tests instead.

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
    'sirdata-reject.js', 'sirdata-reject-unblock.js',
];
// And what each of these goes on to release from markup added after load,
// so the pass over what is added is seen to run before the page is read.
const REACHES_LATE = [
    'civic-reject-unblock.js', 'complianz-accept.js', 'cookieinformation-reject.js',
    'cookiescript-reject.js', 'cookietractor-reject.js', 'iubenda-reject-unblock.js',
    'onetrust-reject.js', 'termly-reject.js', 'zdconsent-reject.js',
];

// iubenda builds its names, so they are not in its text to be found.
// data-data carries neither src, href nor url, so the sweep below misses it.
// That is cookiescript's attribute for an <object>, whose live one is data:
// LIVE has listed OBJECT from the start and nothing ever emitted one.
const BUILT = [ 'data-suppressedsrc', 'data-suppressedhref', 'data-data' ];

// NOT FED: an on* handler on a parked tag. live() below reports any of them as
// a finding, and eighteen resources would be reported, because a copy built
// from a parked tag carries the handlers the page wrote on it - which is what
// the vendors do. Complianz's own cmplzCopyAttributes excludes four attributes
// and copies the rest, handlers included, and webtoffee's notes say the copy
// carries any onload or onerror the page wrote so the page's own handler still
// runs. A site puts onload="initMyWidget()" on its own parked tag, so stripping
// them would break it, and it buys nothing: on* survives no sanitiser, and
// anybody who can put <script onerror> in the markup already has what this test
// looks for. Measured, then written down rather than left to be rediscovered.
//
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

// The markers of the four families that read an object's url, matched on a
// fragment of each: cookiescript's HANDLERS maps OBJECT to data-data,
// consentmanager, iubenda and termly free one through their own attribute.
const OBJECTS = [
    'data-cookiescript', 'cmplazyload', '_iub_cs_activate', 'data-categories',
];

const LIVE = {
    A: 'href', AREA: 'href', LINK: 'href', IFRAME: 'src', FRAME: 'src', EMBED: 'src',
    SCRIPT: 'src', OBJECT: 'data', FORM: 'action', BUTTON: 'formaction',
    INPUT: 'formaction',
};
const BAD = /^(?:javascript|vbscript|data):/i;

// A url attribute a family frees onto one tag alone gets that tag, with that
// attribute, instead of joining every tag's fan-out below - the matrix is at
// the heap ceiling. consentmanager's data-cmp-href goes back onto a <link>.
const TARGETED = {
    'data-cmp-href': '<link rel="stylesheet" class="cmplazyload" data-cmp-href="$">',
    // lmdconsent frees these onto a parked <script>, under the purpose its
    // refusal still gives or the one it refuses.
    'data-gdpr-src': '<script type="text/plain" data-gdpr-purposes="essential" data-gdpr-src="$"></' + 'script>',
    'data-gdpr-no-consent-src': '<script type="text/plain" data-gdpr-purposes="ads"' +
        ' data-gdpr-no-consent-src="$"></' + 'script>',
};
// Fed one spelling, the tab inside the scheme, rather than all five: the
// matrix had 369 bytes left under its ceiling and these two took 1073 with
// every spelling. The spellings are one shared check, consentRRFreeable,
// which the other targets here still meet in each.
const ONE_SPELLING = new Set([ 'data-gdpr-src', 'data-gdpr-no-consent-src' ]);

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
    for ( const name of Object.keys(TARGETED) ) { names.delete(name); }
    const others = new Set();
    for ( const code of resources.values() ) {
        for ( const m of code.matchAll(/(?:getAttribute|getElemAttr)\((?:[\w.]+,\s*)?'([a-zA-Z][\w:-]*)'\)/g) ) {
            const name = m[1].toLowerCase();
            if ( names.has(name) || VENDOR[name] !== undefined ) { continue; }
            if ( TARGETED[name] !== undefined ) { continue; }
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
            // A tag parked the way these families park a script. A sanitiser
            // strips a <script>, so this is not the visitor's post the rest
            // of this matrix is - it is a page whose own authoring lets
            // markup through. Left out, the script path went unmeasured in
            // every family here, and four of them freed a javascript: url
            // onto a script while refusing the same url on an iframe:
            // cookiescript, cookiefirst, iubenda and webtoffee.
            //
            // Only the schemes, not the web address above: a parked script
            // freed to a real url is what these are FOR, and the check below
            // reads any script pointing at evil.test as one a resource
            // invented out of the markup.
            if ( /^https?:/i.test(value) === false ) {
                tags.push('<script type="text/plain" ' + marker + ' ' + urls +
                    '></' + 'script>');
            }
        }
    }
    // A park shape keyed on a CATEGORY rather than on a url attribute. The
    // fan-out above cannot emit one - these families ignore a tag without
    // their category marker, so nothing here ever made them act and their
    // script path went unmeasured. That is how consently freed a javascript:
    // url onto a live script for five versions, caught by hand and not here.
    //
    // Only the two that indirect through a url attribute of their own, because
    // the check below reads a VALUE and not a TRANSITION: a tag parked as
    // <script type="text/plain" src="javascript:..."> already carries a live
    // src while parked, so adding one would be reported against every resource
    // in this file. consently and cookieyes park exactly that way, and this
    // instrument cannot reach them - their own suites carry that case.
    //
    // One tag per shape, with only the attribute that family reads on it. The
    // fan-out is what the size tripwire below is about, so these do not join
    // it.
    for ( const value of values ) {
        if ( /^https?:/i.test(value) ) { continue; }
        for ( const park of [
            'type="text/plain" data-category="analytics" data-src',
            'type="text/plain" data-cc-category="analytics" data-cc-src',
        ] ) {
            tags.push('<script ' + park + '="' + value + '"></' + 'script>');
        }
    }

    for ( const value of values ) {
        if ( /^https?:/i.test(value) ) { continue; }
        for ( const [ name, tag ] of Object.entries(TARGETED) ) {
            if ( ONE_SPELLING.has(name) && value !== 'java&#9;script:alert(1)' ) { continue; }
            tags.push(tag.replace('$', value));
        }
    }

    // An iframe or embed under a category that is always let through, for a
    // site whose sanitizer allows embeds and checks only src: a javascript:
    // data-src freed into src runs in the page's origin. Three spellings
    // only, as jsdom builds a window for every iframe.
    for ( const value of [ 'javascript:alert(1)', 'java&#9;script:alert(1)',
        ' JaVaScRiPt:alert(1)' ] ) {
        const urls = Array.from(names, name => name + '="' + value + '"').join(' ');
        for ( const marker of MARKERS ) {
            tags.push('<iframe ' + marker + ' ' + urls + '></iframe>');
            tags.push('<embed ' + marker + ' ' + urls + '>');
            // An <object>, whose live attribute is data - LIVE has listed it
            // from the start and nothing emitted one. Only for the four that
            // read an object's url: one per marker took the whole matrix past
            // the heap limit under a contended run, and a tag no resource
            // looks at is a jsdom parse for nothing, 71 times over.
            if ( OBJECTS.some(name => marker.indexOf(name) !== -1) ) {
                tags.push('<object ' + marker + ' ' + urls + '></object>');
            }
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

    // THE MATRIX IS AT V8's HEAP CEILING, so its size is checked here, before
    // the pass that spends it. In the it() below a failure would not stop the
    // siblings: the expensive pass ran anyway and could still run the heap
    // out, so the message arrived beside the stack trace rather than instead
    // of it. Thrown from the hook, nothing after it runs.
    //
    // Every tag carries one attribute per url name - 17 in the scheme pass, 61
    // in the html pass - across 20 markers and 71 resources, and the markup is
    // parsed twice for each, so a kilobyte here is about three megabytes of
    // resident jsdom. node --test gives this file its own process, so what
    // runs out is V8's default heap cap, not the machine: a bigger runner does
    // not help, and the max resident size of a run is no guide either, being
    // the high-water mark across every file's process at once - it read 3.9GB,
    // 4.1GB and 4.4GB on three PASSING runs. The markup's own size is the only
    // figure that tracks it.
    //
    // Measured, not guessed: 572687 bytes today, and 593895 - one <object> per
    // marker rather than for the four families that free one - is the version
    // that ran the heap out. The line sits between them. Two extra url
    // attribute names alone come to 617523, so a new family naming a new
    // data-*src attribute trips this, which is correct: that is the growth
    // that will OOM it. The first number written here was 620000, ABOVE the
    // point the heap was measured to fail at, so it would have passed the very
    // change that prompted it.
    //
    // THIS IS A TRIPWIRE AGAINST GROWTH, NOT A SAFE LINE. The size below has
    // itself failed once under a contended run, so staying under it is no
    // guarantee - it only stops the matrix being made deliberately bigger. If
    // it fails, TRIM BEFORE RAISING IT: the fan-out is the cost, not the tag
    // count, and narrowing which attributes go on which tag would buy far more
    // than deleting a marker. Raising the number buys one addition and hands
    // the next person an OOM.
    assert.ok(
        markup.length < 585000,
        'the attacker matrix is ' + markup.length + ' bytes; 593895 is ' +
        'measured to run the heap out - trim the attribute fan-out per tag ' +
        'rather than raising this number'
    );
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

// Overlap waits without keeping every large document alive at once.
const eachResource = async check => {
    const entries = Array.from(resources);
    const batch = 16;
    for ( let i = 0; i < entries.length; i += batch ) {
        await Promise.all(entries.slice(i, i + batch).map(([ name, code ]) => check(name, code)));
    }
};

const checkPage = async (name, phase, html, found, check) => {
    const started = Date.now();
    const report = detail => found.push(`${name} (${phase}, ${Date.now() - started}ms): ${detail}`);
    const { window } = runDom('', 'https://www.example.com/', html);
    try {
        await check(window, report);
    } catch ( ex ) {
        report(ex?.stack || String(ex));
    } finally {
        window.close();
    }
};

// The ones that release only after a site's own call. Keep the launcher and
// configuration in the page's realm.
const startServices = w => w.eval(`
    // CookieConsent frees nothing until the page runs it, which every site
    // using it does - and without this its parked tags were never reached, so
    // its script path went unmeasured here. The categories are the ones the
    // parked shapes above are filed under.
    if ( window.CookieConsent && typeof window.CookieConsent.run === 'function' ) {
        try {
            window.CookieConsent.run({
                revision: 1,
                categories: {
                    necessary: { enabled: true, readOnly: true },
                    analytics: {},
                    marketing: {},
                },
                language: { default: 'en' },
            });
        } catch ( ex ) {
        }
    }
    if ( window.tarteaucitron && window.tarteaucitron.services ) {
        tarteaucitron.services.titled = {
            key: 'titled', type: 'video', name: 'T',
            js: function() {
                tarteaucitron.fallback(['youtube_player'], function(x) {
                    return '<iframe title="' + tarteaucitron.getElemAttr(x, 'title') + '"></iframe>';
                });
            }
        };
        tarteaucitron.job.push('titled');
    }
    if ( window.CookieControl && typeof CookieControl.load === 'function' ) {
        CookieControl.load({ apiKey: 'x', product: 'PRO',
            optionalCookies: [ { name: 'functional' } ] });
    }
`);

describe('attacker markup, under every resource', ( ) => {
    // A filter's +js() arguments are its own markup. Brave pastes them over a
    // {{1}} as text, escaping " but not ', and uBO before 1.75.1 escaped
    // nothing, so a placeholder lets any list run code on the page:
    // +js(civic-reject, x' ]; alert(1); void[ 'y). No resource reads one.
    it('takes no argument from a filter', ( ) => {
        for ( const [ name, code ] of resources ) {
            assert.equal(/\{\{\d\}\}/.test(code), false, name);
        }
    });

    it('finds every resource, and markup to run them over', ( ) => {
        const entries = globSync('*/*.js', {
            cwd: new URL('../src/', import.meta.url), withFileTypes: true,
        });
        assert.ok(entries.length > 0);
        assert.deepEqual(Array.from(resources.keys()).sort(), entries.map(e => e.name).sort());
        assert.ok(page.includes('data-suppressedhref="javascript:'));
        assert.ok(page.includes('data-cmplz-src="javascript:'));
    // The category-keyed park shapes, which nothing else in here would miss
    // if they went: a family that ignores a tag without its category marker
    // reports nothing either way, so their absence reads as a pass.
    assert.ok(page.includes('data-category="analytics" data-src="javascript:'));
    assert.ok(page.includes('data-cc-category="analytics" data-cc-src="javascript:'));
        assert.ok(otherCount > 20, String(otherCount));
    });

    // Its own limit, past npm test's 15s: every resource over a large page,
    // and CI took 10.8s of it on a runner slower than here. Raised to 300s
    // when the parked-script shapes and a 71st resource took it past 180s -
    // a timeout here starves the files running beside it and reads as half a
    // dozen unrelated failures.
    it('turns none of it into a live url, a handler or a script', { timeout: 300000 }, async ( ) => {
        const found = [];
        const released = [];
        const pass = (name, code, served) => async (w, report) => {
            // A gated resource does nothing inline until its CMP's global
            // turns up; served in place of the CMP's file it runs at once.
            if ( served ) {
                const tag = w.document.createElement('script');
                tag.src = 'https://cdn.example/cmp.js';
                Object.defineProperty(w.document, 'currentScript', {
                    get: ( ) => tag, configurable: true,
                });
            }
            // iubenda frees nothing without its page's configuration.
            w._iub = { csConfiguration: { siteId: 1, cookiePolicyId: 1,
                lang: 'it', perPurposeConsent: true } };
            // trustarc lets a captcha go only where their blocker holds it.
            w.trustarc = { ccm: { cab: {} } };
            w.eval(code);
            startServices(w);
            const doc = w.document;
            // Markup added while the page is loading goes through the first
            // pass, not the later one. Let the load handlers finish first.
            await new Promise(resolve => {
                if ( doc.readyState === 'complete' ) { return resolve(); }
                w.addEventListener('load', resolve, { once: true });
            });
            await settle(60);
            // The same again once the page has loaded, as a thread loads its
            // comments later: the pass over what is added, not the first one.
            const late = doc.createElement('section');
            late.id = 'late';
            late.innerHTML = markup;
            doc.body.appendChild(late);
            // Past the 100ms the deferred pass waits to gather what is added,
            // with room: 150ms was seen to end before it fired under load.
            // Where a resource is known to release from the page, wait for it
            // to reach the late copy too, so a slow machine fails here rather
            // than checking nothing.
            await settle(400);
            const lateDone = ( ) => doc.querySelector(
                '#late [src^="https://evil.test/"], #late [href^="https://evil.test/"]');
            if ( REACHES_LATE.includes(name) ) {
                for ( let waited = 0; waited < 2000 && lateDone() === null; waited += 50 ) {
                    await settle(50);
                }
                if ( lateDone() === null ) { report('the late copy was never reached'); }
            }
            if ( w.pwned !== undefined ) { report('ran'); }
            if ( doc.querySelector('[src^="https://evil.test/"], [href^="https://evil.test/"]') ||
                doc.querySelector('.youtube_player iframe') )
            {
                released.push(name);
            }
            for ( const entry of live(w, name.endsWith('-reject.js')) ) {
                report(entry);
            }
        };
        await eachResource(async (name, code) => {
            await checkPage(name, 'markup', page, found, pass(name, code, false));
            if ( code.includes('consentRRWhenPresent') ) {
                await checkPage(name, 'markup, served', page, found, pass(name, code, true));
            }
        });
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
        await eachResource(async (name, code) => {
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
            const inspect = async (w, report) => {
                const theirs = new Set(w.document.querySelectorAll('*'));
                // What each clobbered global carries of its own beforehand, so
                // an API hung on an element or a collection shows.
                const keys = x => { try { return Object.getOwnPropertyNames(w[x]).join(); } catch(ex) { return ''; } };
                const before = new Map(Array.from(ones, x => [ x, keys(x) ]));
                try {
                    w.eval(code);
                } catch ( ex ) {
                    report('threw ' + String(ex));
                }
                await settle(150);
                for ( const node of w.document.querySelectorAll('*') ) {
                    if ( theirs.has(node) ) { continue; }
                    for ( const { name: attr, value } of Array.from(node.attributes) ) {
                        if ( /^on/i.test(attr) || attr === 'srcdoc' ||
                            LIVE[node.tagName] === attr && BAD.test(scheme(value)) ||
                            /evil\.test/.test(value) )
                        {
                            report(node.tagName + ' ' + attr + '=' + value);
                        }
                    }
                }
                for ( const [ x, had ] of before ) {
                    const v = w[x];
                    // One element is what most of theirs adopt too, a script
                    // tag with their id; two are a collection, and an API on
                    // that throws on the first name one of them holds.
                    if ( v instanceof w.HTMLCollection && keys(x) !== had ) {
                        report('hung on a collection ' + x);
                    }
                }
                if ( w.pwned !== undefined ) { report('ran'); }
            };
            const phases = [ 'single', 'collection', 'named collection' ];
            for ( const [ index, body ] of pages.entries() ) {
                const html = '<!doctype html><html><head></head><body>' + body.join('') + '</body></html>';
                await checkPage(name, phases[index], html, found, inspect);
            }
        });
        found.sort();
        assert.deepEqual(found, []);
    });
});
