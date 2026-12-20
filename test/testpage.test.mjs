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

// A rule's options, after the $ - or after the closing slash of a regex
// rule, whose pattern may carry a $ of its own.
const optionsOf = rule => {
    const at = rule.startsWith('/') && rule.lastIndexOf('/$') > 0
        ? rule.lastIndexOf('/$') + 1
        : rule.lastIndexOf('$');
    return rule.slice(at + 1).split(',');
};

const TYPES = new Set([ 'script', 'xhr', 'stylesheet', 'subdocument', 'image',
    'media', 'font', 'other', 'ping', 'websocket' ]);

// What uBO ranks a redirect by: important first, then the :N priority.
const rankOf = rule => {
    const o = optionsOf(rule);
    const value = o.find(x => /^redirect(?:-rule)?=/.test(x)).split('=')[1];
    const priority = value.includes(':') ? Number(value.split(':')[1]) : 0;
    return { important: o.includes('important'), priority };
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
            setTimeout(async ( ) => {
                const result = harness.verdict(w);
                // What the page does for a replaced row, before the frame goes.
                if ( result.status === 'replaced' ) {
                    result.stubs = await harness.stubs(w);
                }
                w.close();
                resolve(result);
            }, ready ? 1300 : 0);
        }
    }, 20);
});

const script = body => ( ) => new Response(body, {
    headers: { 'Content-Type': 'application/javascript' },
});

// Rules that ship in filters/ but are kept off the page by choice. Each
// one has to still be in its list, or the entry goes.
const OFF_PAGE = new Set([
    // The hashed-build regex: kept in the list, taken off the page.
    'tarteaucitron\t/\\/tarteaucitron\\.[0-9a-f]{6,}\\.(min\\.)?js/$script,redirect=tarteaucitron-reject.js',
    // OneTrust's stub: kept in the list, and checked one step later on the
    // page instead - at otBannerSdk.js, the rule EasyList Cookie and Brave's
    // list rely on, where a setup without our stub rule still shows replaced.
    'onetrust\t/otSDKStub.js$script,redirect=onetrust-reject.js',
]);

describe('testpage, its cases', ( ) => {
    it('has a row for every consent-rr redirect in filters/', async ( ) => {
        const wanted = await listRules();
        const have = new Set(cases.map(c => c.family + '\t' + c.rule));
        const missing = wanted.filter(r =>
            have.has(r.family + '\t' + r.rule) === false &&
            OFF_PAGE.has(r.family + '\t' + r.rule) === false);
        assert.deepEqual(missing, [], 'rules with no row on the test page');
    });

    it('keeps off the page only rules still in their list', async ( ) => {
        const wanted = new Set((await listRules()).map(r => r.family + '\t' + r.rule));
        const stale = [ ...OFF_PAGE ].filter(key => wanted.has(key) === false);
        assert.deepEqual(stale, []);
        const shown = cases.filter(c => OFF_PAGE.has(c.family + '\t' + c.rule));
        assert.deepEqual(shown.map(c => c.rule), [], 'kept off the page, but on it');
    });

    it('names only rules that are in their list', async ( ) => {
        const wanted = new Set((await listRules()).map(r => r.family + '\t' + r.rule));
        const stale = cases.filter(c => c.external === undefined &&
            wanted.has(c.family + '\t' + c.rule) === false);
        assert.deepEqual(stale.map(c => c.rule), []);
    });

    // A row for a rule another list carries - EasyList Cookie blocks
    // otBannerSdk.js, Brave's list redirects it - says so, and is never one
    // of ours: a rule that moves into filters/ loses the mark.
    it('marks a rule from another list, and only one not in filters/', async ( ) => {
        const external = cases.filter(c => c.external !== undefined);
        assert.ok(external.length >= 1, 'found the external rows at all');
        const dir = path.join(root, 'filters');
        const lines = (await Promise.all((await fs.readdir(dir))
            .filter(n => n.endsWith('.txt'))
            .map(n => fs.readFile(path.join(dir, n), 'utf8'))))
            .join('\n').split('\n').map(l => l.trim());
        for ( const c of external ) {
            assert.equal(typeof c.external, 'string', c.rule);
            assert.ok(c.external.length > 0, c.rule);
            assert.equal(lines.includes(c.rule), false, c.rule + ' is in filters/');
        }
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

    it('wins against every other redirect its url matches', async ( ) => {
        // uBO picks between two matching redirects by important, then by the
        // :N priority, and a tie by the order its filter buckets come back
        // in (compareRedirectRequests returns 0) - which is no order this
        // repo controls. A noopjs wildcard beside the real rule therefore has
        // to lose on purpose. Per-site rules are left out: an override at :10
        // is meant to win on its own domain.
        const generic = [];
        const dir = path.join(root, 'filters');
        for ( const name of (await fs.readdir(dir)).filter(n => n.endsWith('.txt')) ) {
            const text = await fs.readFile(path.join(dir, name), 'utf8');
            for ( const raw of text.split('\n') ) {
                const line = raw.trim();
                if ( line === '' || line.startsWith('!') || line.includes('#') ) {
                    continue;
                }
                if ( /redirect(?:-rule)?=/.test(line) === false ) { continue; }
                const o = optionsOf(line);
                if ( o.some(x => x.startsWith('domain=')) ) { continue; }
                const types = o.filter(x => TYPES.has(x.replace(/^~/, '')));
                if ( types.length !== 0 && types.includes('script') === false ) {
                    continue;
                }
                generic.push(line);
            }
        }
        const losing = [];
        // An external row's rule is ranked by the list that carries it, not ours.
        for ( const c of cases.filter(c => c.external === undefined) ) {
            const url = new URL(c.url, PAGE).href;
            const ours = rankOf(c.rule);
            for ( const other of generic ) {
                if ( other === c.rule || patternOf(other).test(url) === false ) {
                    continue;
                }
                const theirs = rankOf(other);
                const wins = ours.important !== theirs.important
                    ? ours.important
                    : ours.priority > theirs.priority;
                if ( wins === false ) { losing.push(c.rule + '  vs  ' + other); }
            }
        }
        assert.deepEqual(losing, []);
    });

    it('lets every per-site override beat the generic rule it overrides', async ( ) => {
        // The other side of the same ordering: a per-site redirect - live,
        // like ketch's realtruck.com, or one of the commented templates a
        // reader copies - has to outrank the generic rule for the same file,
        // or on that site it ties and the override may never apply. With the
        // generic rules at :5 where a noopjs sits beside them, a template at
        // :5 would be exactly that.
        const overrides = [];
        const dir = path.join(root, 'filters');
        for ( const name of (await fs.readdir(dir)).filter(n => n.endsWith('.txt')) ) {
            const text = await fs.readFile(path.join(dir, name), 'utf8');
            for ( const raw of text.split('\n') ) {
                const line = raw.replace(/^!\s*/, '').trim();
                if ( line.includes('#') || /domain=/.test(line) === false ) { continue; }
                if ( /redirect(?:-rule)?=[a-z]+-[a-z-]+\.js/.test(line) === false ) {
                    continue;
                }
                overrides.push(line);
            }
        }
        assert.ok(overrides.length >= 5, 'found the overrides at all');
        const losing = [];
        for ( const c of cases ) {
            const url = new URL(c.url, PAGE).href;
            const generic = rankOf(c.rule);
            for ( const rule of overrides ) {
                if ( patternOf(rule).test(url) === false ) { continue; }
                const site = rankOf(rule);
                const wins = site.important !== generic.important
                    ? site.important
                    : site.priority > generic.priority;
                if ( wins === false ) { losing.push(rule + '  vs  ' + c.rule); }
            }
        }
        assert.deepEqual(losing, []);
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

    // The Stubs column, for every resource: who answered, at the version this
    // build is, what it installed, and every standard API among it answering
    // as its spec says - which is what a page's ad stack asks.
    it('shows every resource\'s stubs answering as their specs say', async ( ) => {
        const manifest = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
        // A resource's family is the src/ directory it is built from.
        const familyOf = new Map();
        for ( const dir of await fs.readdir(path.join(root, 'src')) ) {
            if ( manifest.resourceVersions[dir] === undefined ) { continue; }
            for ( const file of await fs.readdir(path.join(root, 'src', dir)) ) {
                if ( file.endsWith('.js') ) { familyOf.set(file, dir); }
            }
        }
        const results = await Promise.all([ ...byResource ].map(
            async ([ name, c ]) => [ name, await frame(c, script(resources.get(name))) ]
        ));
        const wrong = [];
        let asked = 0;
        for ( const [ name, r ] of results ) {
            const s = r.stubs;
            if ( s === undefined ) { wrong.push(name + ': no stubs'); continue; }
            const want = manifest.resourceVersions[familyOf.get(name)];
            if ( s.version !== want ) { wrong.push(name + ': version ' + s.version + ', not ' + want); }
            // transcend-reject stands in for their ui.js, and waits for the
            // airgap object their other file makes - which a bare page has
            // not got. It says its line, and installs nothing. So does
            // trustcommander-reject, which works through the TagCommander
            // container that loads the banner, and a bare page has none.
            if ( s.globals.length === 0 && name !== 'transcend-reject.js' &&
                name !== 'trustcommander-reject.js' ) {
                wrong.push(name + ': installed nothing');
            }
            for ( const check of s.checks ) {
                asked += 1;
                if ( check.ok !== true ) { wrong.push(name + ': ' + check.api + ' - ' + check.detail); }
            }
        }
        assert.deepEqual(wrong, []);
        // Not vacuous: the IAB families were asked.
        assert.ok(asked >= 20, 'asked ' + asked);
    });

    it('names what a resource installed, and asks each API it has', async ( ) => {
        const c = cases.find(c => c.family === 'onetrust');
        const r = await frame(c, script(resources.get('onetrust-reject.js')));
        assert.equal(r.stubs.mode, 'reject');
        assert.ok(r.stubs.globals.includes('OneTrust'), r.stubs.globals.join(','));
        assert.ok(r.stubs.globals.includes('__tcfapi'));
        // Its locator frames are window[0] and on: indexes, not names it defined.
        assert.equal(r.stubs.globals.some(name => /^\d+$/.test(name)), false);
        const apis = r.stubs.checks.map(check => check.api);
        assert.deepEqual(apis, [ 'TCF ping', 'TCF data', 'GPP ping', 'USP data' ]
            .filter(api => r.stubs.globals.includes({
                'TCF ping': '__tcfapi', 'TCF data': '__tcfapi', 'GPP ping': '__gpp', 'USP data': '__uspapi',
            }[api])));
        assert.ok(apis.includes('TCF ping'));
    });

    // A stub that answers wrong, or not at all, is shown failing - with why.
    // Each condition on its own, so no check passes on another's account.
    const checksOf = async body => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, script('window.Cookiebot = { consentRR: { version: "9.9.9" } };' + body));
        assert.equal(r.status, 'replaced');
        return Object.fromEntries(r.stubs.checks.map(check => [ check.api, check ]));
    };

    it('shows an API that answers wrong as failing, and says why', async ( ) => {
        const by = await checksOf(
            'window.__tcfapi = function(cmd, v, cb) {' +
            ' if (cmd === "ping") { cb({ cmpLoaded: false, cmpStatus: "stub" }); }' +
            ' if (cmd === "getTCData") { cb({ tcString: "CQ", eventStatus: "tcloaded" }, false); } };' +
            'window.__gpp = function(cmd, cb) { cb({ cmpStatus: "loaded" }, true); };' +
            'window.__uspapi = function(cmd, v, cb) { cb({ uspString: "banana" }, true); };');
        assert.equal(by['TCF ping'].ok, false);
        assert.match(by['TCF ping'].detail, /cmpLoaded false, cmpStatus stub/);
        // A string, but not a success.
        assert.equal(by['TCF data'].ok, false);
        assert.match(by['TCF data'].detail, /^success false$/);
        // Loaded, but no version.
        assert.equal(by['GPP ping'].ok, false);
        assert.equal(by['USP data'].ok, false);
        assert.match(by['USP data'].detail, /uspString banana/);
    });

    it('shows an API that is silent, empty or throws as failing', async ( ) => {
        const by = await checksOf(
            'window.__tcfapi = function(cmd, v, cb) {' +
            ' if (cmd === "ping") { cb({ cmpLoaded: true, cmpStatus: "loaded", cmpId: 7, tcfPolicyVersion: 5 }); }' +
            ' if (cmd === "getTCData") { cb({ tcString: "" }, true); } };' +
            'window.__gpp = function() {};' +
            'window.__uspapi = function() { throw new Error("nope"); };');
        assert.equal(by['TCF ping'].ok, true);
        assert.equal(by['TCF ping'].detail, 'cmpId 7, policy 5');
        // A success, but no string.
        assert.equal(by['TCF data'].ok, false);
        assert.match(by['TCF data'].detail, /success true, no tcString/);
        assert.equal(by['GPP ping'].ok, false);
        assert.match(by['GPP ping'].detail, /no answer in 1000ms/);
        assert.equal(by['USP data'].ok, false);
        assert.match(by['USP data'].detail, /threw: nope/);
    });

    // A marker with no version, on a global ahead of the real one, is passed over.
    // The stub a CMP's embed stands up before its tag is the page's API too:
    // a resource that takes it over is checked, and so is one that leaves it.
    it('checks an API the setup stood up, taken over or left alone', async ( ) => {
        const c = cases.find(c => c.family === 'sourcepoint' && /__uspapi/.test(c.setup || ''));
        const r = await frame(c, script(resources.get('sourcepoint-reject.js')));
        assert.ok(r.stubs.globals.includes('__uspapi'), r.stubs.globals.join(','));
        assert.deepEqual(r.stubs.kept, []);
        const usp = r.stubs.checks.find(check => check.api === 'USP data');
        assert.equal(usp && usp.ok, true);
        const left = await frame(c, script('window.Cookiebot = { consentRR: { version: "1.0.0" } };'));
        assert.deepEqual(left.stubs.kept, [ '__uspapi' ]);
        assert.equal(left.stubs.globals.includes('__uspapi'), false);
        // Their queueing stub holds the call until their file loads, which
        // here it never does.
        const held = left.stubs.checks.find(check => check.api === 'USP data');
        assert.equal(held && held.ok, false);
    });

    it('reads the version off the marker that has one', async ( ) => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, script('window.AAA = { consentRR: { mode: "x" } };' +
            'window.Cookiebot = { consentRR: { version: "4.5.6", mode: "reject" } };'));
        assert.equal(r.stubs.version, '4.5.6');
        assert.equal(r.stubs.mode, 'reject');
    });

    it('reads a version off a family\'s own marker global, where it has no CMP global', async ( ) => {
        const c = cases.find(c => c.family === 'cookiebot');
        const r = await frame(c, script('window.someConsentRR = { version: "1.2.3", mode: "reject" };'));
        assert.equal(r.stubs.version, '1.2.3');
        assert.equal(r.stubs.mode, 'reject');
        assert.deepEqual(r.stubs.checks, []);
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
        // No row is idle today, so the test makes one: the same row, saying
        // what its file does on a bare page.
        const busy = cases.find(c => c.family === 'cookiebot');
        const idle = { ...busy, idle: 'it waits for an engine only the page loads' };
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
