/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    testpage/ - the page that shows, in a real browser under a real uBO, which
    rules replaced, which were blocked and which let the vendor through. Two
    things keep it honest: every generic redirect to a consent-rr resource in
    filters/ has a row, each row's url is one its rule matches, and the
    classification it shows is checked here against each resource served at
    that url the way uBO serves a redirect - so a row reads "replaced" because
    the resource ran, not because something else happened to look like it.

*/

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import { loadResources } from './helpers.mjs';

const root = path.join(import.meta.dirname, '..');
const pageDir = path.join(root, 'testpage');
const PAGE = 'https://testpage.example/testpage/';

const { cases } = JSON.parse(
    await fs.readFile(path.join(pageDir, 'cases.json'), 'utf8'));
// harness.js is a plain browser script; imported, it puts itself on the
// global the way it does on the page's window.
await import(path.join(pageDir, 'harness.js'));
const harness = globalThis.ConsentRRTest;
const resources = await loadResources();

// Every generic rule - no domain= - that redirects to a consent-rr resource,
// per list. noopjs and friends are uBO's own and are not what the page is for.
const listRules = async ( ) => {
    const out = [];
    const dir = path.join(root, 'filters');
    for ( const name of (await fs.readdir(dir)).filter(n => n.endsWith('.txt')) ) {
        const family = name.replace(/\.txt$/, '');
        const text = await fs.readFile(path.join(dir, name), 'utf8');
        for ( const line of text.split('\n') ) {
            if ( line.startsWith('!') || /domain=/.test(line) ) { continue; }
            if ( /redirect=[a-z]+-[a-z-]+\.js/.test(line) === false ) { continue; }
            out.push({ family, rule: line.trim() });
        }
    }
    return out;
};

// Enough of uBO's network filter syntax for the rules in filters/: a regex
// between slashes, || for a host or any subdomain of it, * for anything, ^
// for a separator, otherwise a plain substring.
const patternOf = rule => {
    if ( rule.startsWith('/') ) {
        const end = rule.lastIndexOf('/$');
        if ( end > 0 ) { return new RegExp(rule.slice(1, end)); }
    }
    let body = rule.slice(0, rule.lastIndexOf('$'));
    let prefix = '';
    if ( body.startsWith('||') ) {
        prefix = '^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?';
        body = body.slice(2);
    }
    const source = body
        .replace(/[.+?${}()|[\]\\/]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\^/g, '(?:[^\\w.%-]|$)');
    return new RegExp(prefix + source);
};

const resourceOf = rule => {
    const m = /redirect=([a-z]+-[a-z-]+\.js)/.exec(rule);
    return m[1];
};

// A frame of the test page, standing alone: the same html the page builds,
// with the tag's url answered by `respond`.
const frame = (testCase, respond) => new Promise(resolve => {
    const url = new URL(testCase.url, PAGE).href;
    const dom = new JSDOM(harness.frameHtml(testCase, url), {
        url: PAGE,
        runScripts: 'dangerously',
        virtualConsole: new VirtualConsole(),
        resources: {
            interceptors: [
                requestInterceptor(request => request.url === url
                    ? respond()
                    : new Response('', { status: 404 })),
            ],
        },
    });
    const w = dom.window;
    // What the page does: wait for load or error, then a settle long enough
    // for the slowest line - transcend's watchdog, at a second.
    const started = Date.now();
    const tick = setInterval(( ) => {
        const t = w.__crr;
        const ready = t !== undefined && t.loaded !== null;
        if ( ready || Date.now() - started > 8000 ) {
            clearInterval(tick);
            setTimeout(( ) => {
                const result = harness.verdict(w);
                w.close();
                resolve(result);
            }, ready ? 1300 : 0);
        }
    }, 20);
});

const script = body => ( ) => new Response(body, {
    headers: { 'Content-Type': 'application/javascript' },
});

describe('testpage, its cases', ( ) => {
    it('has a row for every consent-rr redirect in filters/', async ( ) => {
        const wanted = await listRules();
        const have = new Set(cases.map(c => c.family + '\t' + c.rule));
        const missing = wanted.filter(r => have.has(r.family + '\t' + r.rule) === false);
        assert.deepEqual(missing, [], 'rules with no row on the test page');
    });

    it('names only rules that are in their list', async ( ) => {
        const wanted = new Set((await listRules()).map(r => r.family + '\t' + r.rule));
        const stale = cases.filter(c => wanted.has(c.family + '\t' + c.rule) === false);
        assert.deepEqual(stale.map(c => c.rule), []);
    });

    it('tests a url its own rule matches', ( ) => {
        for ( const c of cases ) {
            const url = new URL(c.url, PAGE).href;
            assert.ok(patternOf(c.rule).test(url), c.rule + ' does not match ' + url);
        }
    });

    it('points every rule at a resource that ships', ( ) => {
        for ( const c of cases ) {
            assert.ok(resources.has(resourceOf(c.rule)), resourceOf(c.rule));
        }
    });

    it('has the stand-in file for every self-hosted path', async ( ) => {
        for ( const c of cases.filter(c => c.local) ) {
            const body = await fs.readFile(path.join(pageDir, c.url), 'utf8');
            assert.match(body, /consentRRTestPlaceholder/, c.url);
        }
    });

    it('matches a rule the way uBO does, and no wider', ( ) => {
        // The matcher is what the url check above trusts, so it gets checked
        // too: a host anchor is not a substring, and a path is not a host.
        assert.ok(patternOf('||consent.cookiebot.com/uc.js$script').test(
            'https://consent.cookiebot.com/uc.js'));
        assert.ok(patternOf('||cmp.usercentrics.eu/ui/loader.js$script').test(
            'https://web.cmp.usercentrics.eu/ui/loader.js'));
        assert.equal(patternOf('||consent.cookiebot.com/uc.js$script').test(
            'https://notconsent.cookiebot.com.evil.example/uc.js'), false);
        assert.equal(patternOf('||cookiebot.com/uc.js$script').test(
            'https://xcookiebot.com/uc.js'), false);
        assert.ok(patternOf('||fundingchoicesmessages.google.com^$script').test(
            'https://fundingchoicesmessages.google.com/i/pub-1?ers=1'));
        assert.equal(patternOf('/tarteaucitron.js$script').test(
            'https://x.example/tarteaucitron.json'), true, 'unanchored, as uBO');
    });
});

describe('testpage, what a row says', ( ) => {
    // The case each resource is served for: one per resource name, so every
    // resource the page can show is run once.
    const byResource = new Map();
    for ( const c of cases ) {
        if ( byResource.has(resourceOf(c.rule)) === false ) {
            byResource.set(resourceOf(c.rule), c);
        }
    }

    it('says replaced for every resource, served at its url', async ( ) => {
        const results = await Promise.all([ ...byResource ].map(
            async ([ name, c ]) => [ name, await frame(c, script(resources.get(name))) ]
        ));
        const wrong = results
            .filter(([ , r ]) => r.status !== 'replaced')
            .map(([ name, r ]) => name + ': ' + r.status + ' (' + r.detail + ')');
        assert.deepEqual(wrong, []);
    });

    it('says which resource answered, where it said a line', async ( ) => {
        const c = cases.find(c => c.family === 'onetrust');
        const r = await frame(c, script(resources.get('onetrust-reject.js')));
        assert.match(r.detail, /^\[consent-rr\] onetrust-reject /);
    });

    it('says neutered for an empty answer, which is what noopjs is', async ( ) => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, script('(function() { \'use strict\'; })();'));
        assert.equal(r.status, 'neutered');
    });

    it('says blocked when the request fails', async ( ) => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, ( ) => new Response('', { status: 404 }));
        assert.equal(r.status, 'blocked');
    });

    it('says unblocked when the vendor file runs and leaves a global', async ( ) => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, script('window.Cookiebot = { consent: {} };'));
        assert.equal(r.status, 'unblocked');
        assert.match(r.detail, /Cookiebot/);
    });

    it('says unblocked when the vendor file runs and throws', async ( ) => {
        // A real file booted off its own site may stop at its first check -
        // CookieYes throws on a domain it was not issued for - and leave
        // nothing behind but the error.
        const c = cases.find(c => c.family === 'cookieyes');
        const r = await frame(c, script('throw new Error("Looks like your website URL has changed");'));
        assert.equal(r.status, 'unblocked');
        assert.match(r.detail, /threw/);
    });

    it('says unblocked when the error reaches the page masked', async ( ) => {
        // A browser hands a cross-origin script's error to the page as
        // "Script error." with no file, so the url never matches. jsdom does
        // not mask, so the masked event is what the served file sends.
        const c = cases.find(c => c.family === 'cookieyes');
        const r = await frame(c, script('window.dispatchEvent(new ErrorEvent("error",' +
            ' { message: "Script error.", filename: "" }));'));
        assert.equal(r.status, 'unblocked');
        assert.match(r.detail, /threw/);
    });

    it('says unblocked when the vendor file only speaks', async ( ) => {
        // tarteaucitron's load.js with no tenant uuid does one thing.
        const c = cases.find(c => /load\.js/.test(c.url) && c.family === 'tarteaucitron');
        const r = await frame(c, script(
            'console.error("Invalid tarteaucitron.io tag installation");'));
        assert.equal(r.status, 'unblocked');
        assert.match(r.detail, /console/);
    });

    it('says unblocked when the vendor file only adds a tag', async ( ) => {
        // consentmanager's cmp.php defines nothing; it writes the next script.
        const c = cases.find(c => /cmp\.php/.test(c.url));
        // In a function: a top-level var would be a global, and the global
        // check would answer for the element count this test is about.
        const r = await frame(c, script('(function() {' +
            ' var s = document.createElement("script");' +
            ' s.src = "https://delivery.consentmanager.net/x.js";' +
            ' document.head.appendChild(s); })();'));
        assert.equal(r.status, 'unblocked');
        assert.match(r.detail, /added 1 element/);
    });

    it('does not count the setup the case runs as the vendor', async ( ) => {
        // Sourcepoint's case sets window._sp_, as their embed does; served an
        // empty answer, that global must not read as their file having run.
        const c = cases.find(c => c.family === 'sourcepoint');
        assert.ok(c.setup);
        const r = await frame(c, script(';'));
        assert.equal(r.status, 'neutered');
    });

    it('says unblocked for a self-hosted stand-in that ran', async ( ) => {
        const c = cases.find(c => c.local);
        const body = await fs.readFile(path.join(pageDir, c.url), 'utf8');
        const r = await frame(c, script(body));
        assert.equal(r.status, 'unblocked');
    });

    it('calls a failure inconclusive only where there is no live copy', ( ) => {
        const dead = cases.find(c => c.live === false);
        const live = cases.find(c => c.live === undefined && c.local === undefined);
        const failed = { status: 'blocked', detail: 'the request failed' };
        assert.equal(harness.settle(dead, failed).status, 'inconclusive');
        assert.equal(harness.settle(live, failed).status, 'blocked');
    });

    it('calls an empty load inconclusive only where the file is idle anyway', ( ) => {
        const idle = cases.find(c => typeof c.idle === 'string');
        const busy = cases.find(c => c.family === 'cookiebot');
        const empty = { status: 'neutered', detail: '' };
        assert.equal(harness.settle(idle, empty).status, 'inconclusive');
        assert.equal(harness.settle(busy, empty).status, 'neutered');
    });

    it('never softens what was seen: replaced and unblocked stand', ( ) => {
        for ( const c of cases.filter(c => c.live === false || c.idle) ) {
            for ( const status of [ 'replaced', 'unblocked' ] ) {
                assert.equal(harness.settle(c, { status, detail: '' }).status,
                    status, c.url);
            }
        }
    });

    it('does not take an element with a marker-like id for the resource', async ( ) => {
        // A CMP global that is really a DOM node - an element some page
        // script stored under the CMP's name, the CLAUDE.md trap - with
        // something written onto it is not a resource having run. Assigned
        // as an own property: jsdom keeps id-named ones on a prototype, where
        // the scan would never look and the test could not fail.
        const w = new JSDOM('<div></div>', { runScripts: 'outside-only' }).window;
        w.Osano = w.document.querySelector('div');
        w.Osano.consentRR = { name: 'not ours' };
        assert.deepEqual(harness.markers(w), []);
        w.close();
    });
});
