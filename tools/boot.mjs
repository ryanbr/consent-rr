// Records the cookie and storage names each resource actually writes, by
// booting it and watching, instead of guessing them from the text of src/.
//
// WHY THIS EXISTS. A renamed cookie is how a refusal record stops being read
// and a banner comes back, so --drift asks whether a CMP's own script still
// names the cookies we write. That question needs our names, and reading them
// out of src/ never worked well: an identifier assigned a literal is only one
// of the shapes, didomi and transcend compute theirs, and onetrust, usercentrics,
// cookielawinfo and complianz carry theirs as bare strings sitting right beside
// 'OptanonLoaded' and 'AwaitingReconsent', which are event names and not
// cookies. Nothing in the text says which is which, and a name invented here
// becomes a claim that a vendor removed something. Booting the resource settles
// it: what it writes is what it writes.
//
// Both halves of the record are watched, because a resource writes some of it
// to localStorage - usercentrics writes nothing else - and both are names a CMP
// has to keep knowing.
//
// Deletions count. Ten families clear a CMP's cookies by expiring them, and an
// expired cookie is gone from document.cookie by the time this would read it,
// so the setter is wrapped rather than the jar read at the end.

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');

// jsdom by absolute path: ESM ignores NODE_PATH, and this is the same import
// the suite's helpers use.
const { JSDOM, VirtualConsole } = await import(
    path.join(root, 'node_modules/jsdom/lib/api.js'));

// A resource may set a timer and write from it, so the boot is given a moment
// before the names are read.
const SETTLE_MS = 50;

// OUR OWN PROBE IS NOT PART OF THE RECORD. Several families write a throwaway
// cookie to find out whether cookies can be written at all - securiti, civic
// and osano use 'consentRRProbe', ketch and opencmp build
// 'consentrr' + Math.floor(Math.random() * 1e6). A vendor was never going to
// name one of these, so carrying them into the record would manufacture a
// finding that a CMP had dropped a cookie of ours. The random ones would also
// rewrite this manifest on every run, which is the churn the snapshot was just
// taught not to produce.
// Also ours by another spelling: cookiescript's RELOADED marker is
// 'consent-rr-cookiescript', a flag this repo sets to remember it has already
// reloaded, and it read as a cookie CookieScript had stopped naming. Any name
// carrying this project's own is ours and not part of a CMP's record.
const OURS = /^consent-?rr/i;

const nameOf = write => {
    const pos = String(write).indexOf('=');
    return pos === -1 ? String(write).trim() : String(write).slice(0, pos).trim();
};

// A resource that writes only once the page hands it a config gets the call a
// page makes, so its names are derived rather than left out. cookieconsent's
// cc_cookie lives in a config object no source pattern in scan.mjs reads, so
// without this a renamed cc_cookie would never reach the --drift cookie check.
const PAGE_CALLS = {
    cookieconsent: 'CookieConsent.run({ categories: { necessary: { readOnly: true }, analytics: {} } });',
};

export const boot = async (code, family) => {
    const dom = new JSDOM(
        '<!doctype html><html><head></head><body></body></html>', {
            runScripts: 'outside-only',
            url: 'https://example.com/',
            virtualConsole: new VirtualConsole(),
        });
    const w = dom.window;
    const cookies = new Set();
    const storage = new Set();

    // Wrapped rather than read at the end, so a name this expires is seen.
    const proto = Object.getPrototypeOf(w.document);
    const was = Object.getOwnPropertyDescriptor(proto, 'cookie');
    Object.defineProperty(w.document, 'cookie', {
        configurable: true,
        get: ( ) => was.get.call(w.document),
        set: value => {
            const name = nameOf(value);
            if ( name !== '' && OURS.test(name) === false ) {
                cookies.add(name);
            }
            was.set.call(w.document, value);
        },
    });
    // On the prototype, not the instance. Wrapping w.localStorage.setItem
    // directly looked right and silently caught nothing: usercentrics' four
    // keys and termly's cache went missing against a cruder probe that just
    // read the keys at the end, because the instance method is not where the
    // call lands.
    for ( const method of [ 'setItem', 'removeItem' ] ) {
        const original = w.Storage.prototype[method];
        w.Storage.prototype[method] = function (key, ...rest) {
            if ( OURS.test(String(key)) === false ) { storage.add(String(key)); }
            return original.call(this, key, ...rest);
        };
    }

    let threw = '';
    try {
        w.eval(code);
        if ( PAGE_CALLS[family] !== undefined ) { w.eval(PAGE_CALLS[family]); }
    } catch ( ex ) {
        threw = String(ex && ex.message || ex).slice(0, 120);
    }
    await new Promise(resolve => setTimeout(resolve, SETTLE_MS));

    // The watch is the half that catches a deletion; the state at the end is
    // the half that catches a write that went around it - a key assigned as a
    // property rather than through setItem. Neither alone is the whole record,
    // so both are read.
    for ( const pair of String(was.get.call(w.document)).split(';') ) {
        const name = nameOf(pair);
        if ( name !== '' && OURS.test(name) === false ) { cookies.add(name); }
    }
    for ( const store of [ 'localStorage', 'sessionStorage' ] ) {
        try {
            for ( const key of Object.keys(w[store]) ) {
                if ( OURS.test(key) === false ) { storage.add(key); }
            }
        } catch ( ex ) { }
    }
    try { w.close(); } catch ( ex ) { }
    return { cookies, storage, threw };
};

const main = async ( ) => {
    const only = process.argv.slice(2).filter(a => a.startsWith('-') === false);
    const cases = JSON.parse(await fs.readFile(
        path.join(root, 'testpage/cases.json'), 'utf8')).cases;

    // One reading per resource file, not per rule: several rules redirect to
    // the same resource and booting it again says the same thing.
    const want = new Map();
    for ( const item of cases ) {
        const m = /redirect=([a-z0-9-]+\.js)/.exec(item.rule);
        if ( m === null ) { continue; }
        if ( only.length !== 0 && only.includes(item.family) === false ) {
            continue;
        }
        want.set(item.family + ' ' + m[1], { family: item.family, file: m[1] });
    }

    const out = {};
    const quiet = [];
    for ( const { family, file } of [ ...want.values() ]
        .sort((a, b) => (a.family + a.file).localeCompare(b.family + b.file)) )
    {
        let code = '';
        try {
            code = await fs.readFile(path.join(root, 'dist', file), 'utf8');
        } catch ( ex ) {
            console.log('  ' + family + ' ' + file + ': no dist, run npm run build');
            continue;
        }
        const seen = await boot(code, family);
        const entry = out[family] || (out[family] = {
            cookies: [], storage: [], from: [],
        });
        entry.cookies = [ ...new Set([ ...entry.cookies, ...seen.cookies ]) ].sort();
        entry.storage = [ ...new Set([ ...entry.storage, ...seen.storage ]) ].sort();
        entry.from = [ ...new Set([ ...entry.from, file ]) ].sort();
        const total = seen.cookies.size + seen.storage.size;
        console.log('  ' + family.padEnd(18) + file.padEnd(28) +
            (total === 0
                ? 'nothing on a bare boot'
                : seen.cookies.size + ' cookies, ' + seen.storage.size +
                    ' storage') +
            (seen.threw !== '' ? '  threw: ' + seen.threw : ''));
        if ( total === 0 ) { quiet.push(family + ' ' + file); }
    }

    // NOTHING WRITTEN IS NOT NO NAMES. A resource that waits for a tenant's
    // config writes nothing against a bare page, and recording that as an
    // empty list would be the same blind spot in a smarter-looking place: the
    // cookie check would read "no names" and pass. These are named so the gap
    // is a gap and not a silence.
    if ( quiet.length !== 0 ) {
        console.log('');
        console.log('wrote nothing against a bare page - they want a tenant\'s' +
            ' config or markup, so their names are still underived:');
        for ( const name of quiet ) { console.log('  ' + name); }
    }

    const wrote = Object.keys(out)
        .filter(f => out[f].cookies.length + out[f].storage.length !== 0);
    console.log('');
    console.log(want.size + ' resources booted, ' + wrote.length + ' of ' +
        Object.keys(out).length + ' families named something');

    if ( only.length !== 0 ) {
        console.log('a family was named, so tools/cookies.json is left alone');
        return 0;
    }
    const manifest = {
        _note: 'Written by tools/boot.mjs: the cookie and storage names each ' +
            'resource writes when booted, watched at the setter so a name it ' +
            'expires counts too. Observed, not guessed - scan.mjs reads this ' +
            'for the --drift cookie check. Rebuild with npm run cookies after ' +
            'changing what a resource stores.',
    };
    for ( const family of Object.keys(out).sort() ) {
        if ( out[family].cookies.length + out[family].storage.length === 0 ) {
            continue;
        }
        manifest[family] = out[family];
    }
    await fs.writeFile(path.join(root, 'tools/cookies.json'),
        JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log('tools/cookies.json written - commit it');
    return 0;
};

// Imported by test/cookies.test.mjs, which boots the same resources and checks
// the manifest still says what they do, so run only when run.
if ( process.argv[1] && process.argv[1].endsWith('boot.mjs') ) {
    process.exit(await main());
}
