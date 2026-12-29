/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Checks every vendor list version named in src/ against the published IAB
    list, and reports what has drifted.

    Why it exists: a TCF family writes a vendor list version into the TC
    string and answers it from ping, and the published list bumps about every
    fortnight. Nothing in the suite can catch a stale one - a number that was
    right when it was read still encodes and still round-trips, so the tests
    stay green while the string claims a list that is months old. The number
    is only checkable against the outside world, which is why this is a tool
    and not a test.

    It is NOT part of npm test, on purpose. The published list moves on its
    own schedule, so wiring it into CI would turn every IAB publication into a
    red build on a repo that had not changed. Run it, or put it on a schedule
    that opens an issue.

    Three kinds of number live in src/, and they are not all drift:

      VENDOR_LIST_VERSION           a literal - what this family claims.
                                    Compared against the published list.
      VENDOR_LIST_VERSION_FALLBACK  what a family that reads the page's own
                                    version falls back to when the page
                                    carries none. Compared the same way: it
                                    is what a visitor gets when the read
                                    fails, so a stale one is just a quieter
                                    stale one.
      pinned to theirs              a vendor's own constant, which tracks
                                    their release and not the IAB's. Reported
                                    and never compared - see PINNED_TO_THEIRS.

    A number AHEAD of the published list is reported too, and is the worse
    case: the list it names does not exist yet, so nothing read it off a real
    list or a real tenant.

    Run: node tools/gvl-check.mjs

*/

import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const LIST_URL = 'https://vendor-list.consensu.org/v3/vendor-list.json';

// A vendor's own constant rather than the published list's, with where it
// was read. Anything not named here is compared, so a new family drifts
// loudly rather than being skipped in silence.
const PINNED_TO_THEIRS = new Map([
    [ 'osano', 'their fallbackGvlVersion, which tracks their release' ],
    // Not the IAB's list at all: Complianz Premium ships its own
    // vendor-list.json and their build fetches that, so a string naming
    // anything else would not be one of theirs. Reported as behind on
    // every run until now, which is how a check earns being ignored.
    [ 'complianz', 'the vendor list their own plugin ships and their build fetches' ],
    // Their v6 - the CMP a page gets by default - bundles 189, while
    // their v5 bundles the published list. Re-read 29 December 2026.
    [ 'rcs', 'the list bundled in their v6, the CMP a page gets by default' ],
]);

const NUMBERS = [
    [ 'VENDOR_LIST_VERSION', 'claims' ],
    [ 'VENDOR_LIST_VERSION_FALLBACK', 'falls back to' ],
];

const readFamilies = async ( ) => {
    const out = new Map();
    const src = path.join(root, 'src');
    for ( const entry of await fs.readdir(src, { withFileTypes: true }) ) {
        if ( entry.isDirectory() === false ) { continue; }
        if ( entry.name === 'shared' ) { continue; }
        const found = { policy: null, spec: null, lastUpdated: null,
            vendorMax: null };
        for ( const [ name ] of NUMBERS ) { found[name] = null; }
        const dirs = [ path.join(src, entry.name), path.join(src, entry.name, 'lib') ];
        for ( const dir of dirs ) {
            let files = [];
            try { files = await fs.readdir(dir); } catch ( ex ) { continue; }
            for ( const file of files ) {
                if ( file.endsWith('.js') === false ) { continue; }
                const text = await fs.readFile(path.join(dir, file), 'utf8');
                for ( const [ name ] of NUMBERS ) {
                    const m = text.match(
                        new RegExp('const ' + name + ' = (\\d+);'));
                    if ( m !== null ) { found[name] = Number(m[1]); }
                }
                const policy = text.match(/const POLICY_VERSION = (\d+);/);
                if ( policy !== null ) { found.policy = Number(policy[1]); }
                const spec = text.match(/const GVL_SPEC_VERSION = (\d+);/);
                if ( spec !== null ) { found.spec = Number(spec[1]); }
                const updated = text.match(/const GVL_LAST_UPDATED = '([^']+)';/);
                if ( updated !== null ) { found.lastUpdated = updated[1]; }
                const ceiling = text.match(/const VENDOR_MAX = (\d+);/);
                if ( ceiling !== null ) { found.vendorMax = Number(ceiling[1]); }
            }
        }
        const named = NUMBERS.some(([ name ]) => found[name] !== null) ||
            found.policy !== null;
        if ( named ) { out.set(entry.name, found); }
    }
    return out;
};

const published = async ( ) => {
    const res = await fetch(LIST_URL, {
        headers: { 'user-agent': 'consent-rr-gvl-check' },
        signal: AbortSignal.timeout(60000),
    });
    if ( res.ok === false ) {
        throw new Error('the list answered HTTP ' + res.status);
    }
    const list = await res.json();
    return {
        version: list.vendorListVersion,
        policy: list.tcfPolicyVersion,
        spec: list.gvlSpecificationVersion,
        lastUpdated: list.lastUpdated,
        vendors: Object.keys(list.vendors || {}).length,
        // The highest id, not the count. A grant that runs to the count
        // stops short, because ids left behind by departed vendors put the
        // top well above it - iubenda's range was the count until 1.0.8 and
        // left every vendor above it unconsented.
        highest: Object.keys(list.vendors || {})
            .reduce((top, id) => Math.max(top, Number(id)), 0),
    };
};

const main = async ( ) => {
    const families = await readFamilies();
    let list;
    try {
        list = await published();
    } catch ( ex ) {
        // Not a drift report: say so and stop, rather than call every family
        // stale because the network was down.
        console.log('could not read the published list: ' + ex.message);
        console.log('nothing checked, nothing claimed.');
        return 0;
    }
    console.log('published list ' + list.version + ', policy ' + list.policy +
        ', spec ' + list.spec + ', updated ' + list.lastUpdated +
        ', ' + list.vendors + ' vendors');
    console.log('');

    const behind = [];
    const ahead = [];
    const pinned = [];
    const current = [];
    for ( const [ family, found ] of [ ...families ].sort() ) {
        for ( const [ name, verb ] of NUMBERS ) {
            const value = found[name];
            if ( value === null ) { continue; }
            const where = PINNED_TO_THEIRS.get(family);
            const line = { family, verb, value, where, want: list.version };
            if ( where !== undefined ) { pinned.push(line); continue; }
            if ( value < list.version ) { behind.push(line); continue; }
            if ( value > list.version ) { ahead.push(line); continue; }
            current.push(line);
        }
        if ( found.policy !== null && found.policy !== list.policy ) {
            behind.push({ family, verb: 'names policy version',
                value: found.policy, want: list.policy });
        }
        if ( found.spec !== null && found.spec !== list.spec ) {
            behind.push({ family, verb: 'names spec version',
                value: found.spec, want: list.spec });
        }
        if ( found.lastUpdated !== null &&
            found.lastUpdated !== list.lastUpdated )
        {
            behind.push({ family, verb: 'names lastUpdated',
                value: found.lastUpdated, want: list.lastUpdated });
        }
    }

    const say = (title, rows, suffix) => {
        if ( rows.length === 0 ) { return; }
        console.log(title);
        for ( const row of rows ) {
            console.log('  ' + row.family.padEnd(16) + row.verb + ' ' +
                row.value + (suffix ? suffix(row) : ''));
        }
        console.log('');
    };

    // A range that grants every vendor has to reach the list's highest
    // id. The deliberate over-grants (2000, 4000) sit above it and say
    // nothing; a family that pinned the exact top of an older list shows
    // up here the week the list grows past it.
    const short = [];
    for ( const [ family, found ] of [ ...families ].sort() ) {
        if ( found.vendorMax === null ) { continue; }
        if ( found.vendorMax >= list.highest ) { continue; }
        short.push({ family, verb: 'grants vendor ids only to',
            value: found.vendorMax, want: list.highest });
    }
    
    const against = row => ', published is ' + row.want;
    say('AHEAD of the published list - names a list that does not exist:',
        ahead, against);
    say('BEHIND the published list:', behind, against);
    say("A GRANT RANGE SHORT OF THE LIST'S HIGHEST ID - the vendors above it " +
        'get nothing:', short,
        row => ', the list now runs to ' + row.want);
    say('pinned to the vendor\'s own, not compared:', pinned,
        row => ' - ' + row.where);
    console.log('at the published list: ' + current.length + ' - ' +
        current.map(row => row.family).join(', '));
    console.log('');
    console.log(families.size + ' families carry a version, ' +
        (behind.length + ahead.length + short.length) + ' to look at');
    return behind.length + ahead.length + short.length === 0 ? 0 : 1;
};

process.exitCode = await main();
