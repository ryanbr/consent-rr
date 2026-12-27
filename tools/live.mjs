/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Does the banner actually go away?

    Every other check in this repo reads text: the suite boots a resource in
    jsdom, lint parses lines, the scan hashes files. None of them loads a real
    tenant in a real browser and looks. This does. It loads the page twice -
    once untouched, once with the family's own $redirect= rules serving
    dist/<resource>.js in place of the CMP - and compares what is on screen.

    Two things make the result worth reading:

    The rules are the repo's. filters/<family>.txt is parsed with the same
    matcher tools/scan.mjs uses, so a rule that does not match anything here
    does not match anything in uBO either. A hand-written pattern would have
    proved only that the resource works when it is reached.

    A control that shows no banner is NOT a pass. If the untouched load has no
    consent overlay - wrong geo, a cached consent, the tenant dropped the CMP -
    then the redirected load having none proves nothing, and the case is
    reported inconclusive. A check that cannot fail is how nine families came
    back clean without being checked at all.

    WHAT THIS DOES NOT PROVE. The browser here is Chromium, driven by request
    interception, which stands in for the redirect but is not it. A real uBO
    $redirect= to a *user* resource cannot work on Chromium at all: toURL()
    hands it a data: URI and Chromium refuses with ERR_UNSAFE_REDIRECT
    (AGENTS.md). So a pass here says the rule matches and the resource does its
    job - the two halves this repo owns - and says nothing about Chromium
    delivery. Firefox is where the whole chain holds.

    Needs puppeteer, which is deliberately NOT a dependency of this package:
    it drags a ~150MB browser into every npm ci, including the one that
    publishes. Install it when you want to run this:

        npm install --no-save puppeteer
        npx puppeteer browsers install chrome

    Usage:
        node tools/live.mjs                 every case in tools/live.json
        node tools/live.mjs rcs             only that family's cases
        node tools/live.mjs --keep          leave screenshots in tools/live/
        node tools/live.mjs --url <url> --family <name>     one ad-hoc page

*/

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redirectRules, matchRedirect } from './lib/rules.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);

const TIMEOUT = 90000;
// The wall is built by the CMP after it loads, and on a slow tenant that is not
// instant. Asserting on the frame that networkidle2 returns is how a banner
// that does appear gets reported as absent.
const SETTLE = 6000;

/******************************************************************************/

// Consent words in the languages filters/ actually covers. A match is only
// consulted for an element already shaped like an overlay, so a cookie-policy
// link in a footer cannot reach it.
const WORDS = new RegExp([
    'accetta', 'acconsent', 'rifiuta', 'informativa', 'consenso',
    'accept', 'reject', 'consent', 'privacy', 'cookie',
    'zustimmen', 'ablehnen', 'einwillig', 'datenschutz',
    'accepter', 'refuser', 'consentement', 'confidentialit',
    'aceptar', 'rechazar', 'consentimiento',
    'godkänn', 'acceptere', 'zgoda', 'souhlas',
].join('|'), 'i');

// Runs in the page. An overlay is a visible, positioned box big enough to be in
// the way, stacked above the content, whose text reads like a consent notice.
const findOverlays = (words) => {
    const re = new RegExp(words, 'i');
    const out = [];
    for ( const el of document.querySelectorAll('body *') ) {
        const s = getComputedStyle(el);
        if ( s.position !== 'fixed' && s.position !== 'absolute' ) { continue; }
        if ( s.display === 'none' || s.visibility === 'hidden' ) { continue; }
        if ( parseFloat(s.opacity) === 0 ) { continue; }
        const r = el.getBoundingClientRect();
        if ( r.width * r.height < 40000 ) { continue; }
        if ( r.bottom < 0 || r.top > innerHeight ) { continue; }
        const z = parseInt(s.zIndex, 10) || 0;
        if ( z < 100 ) { continue; }
        const text = (el.innerText || '').trim();
        if ( re.test(text) === false ) { continue; }
        out.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            cls: (el.className || '').toString().trim().slice(0, 48),
            z,
            w: Math.round(r.width),
            h: Math.round(r.height),
            text: text.replace(/\s+/g, ' ').slice(0, 100),
        });
    }
    return out.sort((a, b) => b.w * b.h - a.w * a.h);
};

/******************************************************************************/

const load = async (browser, url, rules, resources, keep, tag) => {
    // A FRESH CONTEXT PER LOAD, OR THE SECOND LOAD IS NOT COMPARABLE. Sharing
    // one browser between the control and the redirected load was the first
    // bug this tool had: corriere came back "not one request matched a rule"
    // while the rule matched that exact url perfectly in isolation. The
    // control had already run, and its cookies and cached scripts meant the
    // CMP was never fetched again on the second pass - nothing to intercept,
    // and a clean miss reported as a coverage gap. Each load now gets its own
    // cookie jar, and the cache is off.
    const context = browser.createBrowserContext !== undefined
        ? await browser.createBrowserContext()
        : await browser.createIncognitoBrowserContext();
    const page = await context.newPage();
    await page.setCacheEnabled(false);
    await page.setViewport({ width: 1280, height: 900 });
    const origin = new URL(url).hostname;
    const swapped = [];
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).split('\n')[0]));
    await page.setRequestInterception(true);
    page.on('request', req => {
        if ( rules !== null ) {
            const rule = matchRedirect(
                rules, req.url(), req.resourceType(), origin);
            if ( rule !== null ) {
                const body = resources.get(rule.token);
                if ( body !== undefined ) {
                    swapped.push({ url: req.url(), rule: rule.raw });
                    return req.respond({
                        status: 200,
                        contentType: 'application/javascript; charset=utf-8',
                        body,
                    }).catch(() => {});
                }
            }
        }
        req.continue().catch(() => {});
    });

    let navError = '';
    try {
        await page.goto(url, { waitUntil: 'networkidle2', timeout: TIMEOUT });
    } catch ( ex ) {
        navError = String(ex).split('\n')[0];
    }
    await new Promise(r => setTimeout(r, SETTLE));

    let overlays = [];
    try {
        overlays = await page.evaluate(findOverlays, WORDS.source);
    } catch ( ex ) {
        navError = navError || String(ex).split('\n')[0];
    }
    if ( keep ) {
        const dir = path.join(root, 'tools', 'live');
        await fs.mkdir(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, tag + '.png') })
            .catch(() => {});
    }
    await page.close().catch(() => {});
    await context.close().catch(() => {});
    return { overlays, swapped, errors, navError };
};

/******************************************************************************/

const main = async () => {
    let puppeteer;
    try {
        puppeteer = (await import('puppeteer')).default;
    } catch ( ex ) {
        console.log('puppeteer is not installed, and is not a dependency of ' +
            'this package on purpose - it drags a ~150MB browser into every ' +
            'npm ci. To run this check:');
        console.log('');
        console.log('    npm install --no-save puppeteer');
        console.log('    npx puppeteer browsers install chrome');
        return 1;
    }

    const keep = argv.includes('--keep');
    const flags = new Set([ '--keep' ]);
    const valued = new Set([ '--url', '--family' ]);
    const opt = name => {
        const at = argv.indexOf(name);
        return at === -1 ? '' : (argv[at + 1] || '');
    };
    const wanted = argv.filter((a, i) =>
        a.startsWith('--') === false && flags.has(a) === false &&
        valued.has(argv[i - 1]) === false);

    let cases = [];
    if ( opt('--url') !== '' ) {
        cases = [ { family: opt('--family'), url: opt('--url') } ];
        if ( cases[0].family === '' ) {
            console.log('--url needs --family, to say whose rules to apply');
            return 1;
        }
    } else {
        const text = await fs.readFile(
            path.join(root, 'tools', 'live.json'), 'utf8');
        cases = JSON.parse(text).cases
            .filter(c => wanted.length === 0 || wanted.includes(c.family));
    }
    if ( cases.length === 0 ) {
        console.log('no case to run');
        return 1;
    }

    // One browser for every case: launching is the slow part.
    const browser = await puppeteer.launch({
        headless: 'new',
        args: [ '--no-sandbox', '--disable-dev-shm-usage' ],
    });

    const rulesFor = new Map();
    const resources = new Map();
    let passed = 0, failed = 0, inconclusive = 0, known = 0;

    for ( const item of cases ) {
        const { family, url } = item;
        if ( rulesFor.has(family) === false ) {
            rulesFor.set(family, await redirectRules(family));
        }
        const rules = rulesFor.get(family);
        for ( const rule of rules ) {
            if ( resources.has(rule.token) ) { continue; }
            try {
                resources.set(rule.token, await fs.readFile(
                    path.join(root, 'dist', rule.token), 'utf8'));
            } catch ( ex ) {
                // A rule naming a resource that is not in dist/ is exactly the
                // extra/ situation, and uBO would block the request outright
                // rather than inject anything. Say so instead of pretending.
                resources.set(rule.token, undefined);
            }
        }
        const tag = family + '-' + new URL(url).hostname;
        console.log('# ' + family + ' - ' + url + ' (' + rules.length +
            ' redirect rules)');

        const before = await load(browser, url, null, resources, keep,
            tag + '-control');
        const after = await load(browser, url, rules, resources, keep,
            tag + '-redirect');

        const say = (what, r) => {
            const first = r.overlays[0];
            console.log('    ' + what.padEnd(9) + ': ' +
                (first === undefined
                    ? 'no consent overlay'
                    : r.overlays.length + ' overlay' +
                        (r.overlays.length === 1 ? '' : 's') + ', biggest ' +
                        (first.id !== '' ? '#' + first.id : first.tag) + ' ' +
                        first.w + 'x' + first.h + ' z' + first.z + ' "' +
                        first.text.slice(0, 48) + '"') +
                (r.navError !== '' ? '  [' + r.navError + ']' : ''));
        };
        say('control', before);
        say('redirect', after);
        for ( const s of after.swapped ) {
            console.log('    swapped : ' + s.url);
            console.log('              by ' + s.rule);
        }
        // Errors the redirected load has and the control does not are ours.
        const ours = after.errors.filter(e => before.errors.includes(e) === false);
        for ( const e of ours.slice(0, 3) ) {
            console.log('    new error: ' + e);
        }

        // A case that can never pass makes the whole run red, and a check
        // nobody can act on gets ignored exactly like one that cannot fail.
        // `known` is for a wall this repo does not claim to remove - ansa.it
        // builds its own, first-party, behind iubenda's - so the finding stays
        // on screen without costing the exit code. It only ever downgrades a
        // FAIL, so a case that starts passing still passes.
        const excuse = typeof item.known === 'string' && item.known !== ''
            ? item.known
            : '';
        if ( before.overlays.length === 0 ) {
            inconclusive += 1;
            console.log('    => INCONCLUSIVE: the untouched load showed no ' +
                'consent overlay, so this page cannot say whether the rules ' +
                'removed one. Wrong geo, a stored consent, or the tenant ' +
                'dropped the CMP.');
        } else if ( after.swapped.length === 0 && excuse === '' ) {
            failed += 1;
            console.log('    => FAIL: the control showed a banner and not one ' +
                'request matched a rule. The rules do not reach this page.');
        } else if ( after.overlays.length !== 0 && excuse === '' ) {
            failed += 1;
            console.log('    => FAIL: the banner is still there with the ' +
                'rules applied.');
        } else if ( after.overlays.length !== 0 || after.swapped.length === 0 ) {
            known += 1;
            console.log('    => KNOWN: ' + excuse);
        } else {
            passed += 1;
            console.log('    => PASS: banner in the control, none with the ' +
                'rules applied.');
        }
        console.log('');
    }

    await browser.close();
    console.log(cases.length + ' checked, ' + passed + ' pass, ' + failed +
        ' fail, ' + known + ' known, ' + inconclusive + ' inconclusive' +
        (keep ? '; screenshots in tools/live/' : ''));
    return failed === 0 ? 0 : 1;
};

process.exitCode = await main();
