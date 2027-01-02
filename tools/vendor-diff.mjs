/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Diffs the vendor scripts that a drift run reported CHANGED against the
    copies an earlier run kept.

        node tools/vendor-diff.mjs <old dir> <new dir> <drift.txt> <out dir>

    The two dirs are SCAN_SAVE_DIR trees, family/file, as the watch workflow's
    vendor-scripts artifact holds them. The snapshot keeps only a sha, which
    says a file moved and not how; this says how.

    A vendor bundle is minified onto a line or a few, so a plain diff is one
    line out and one in. Both copies are broken after every ; , { and } first -
    crude, and it splits inside strings too, but the same way on both sides,
    so what shows is the statements that moved: an event renamed, a cookie, a
    command added to a dispatcher.

    Above the diff goes what a rebuild cannot blur: the quoted strings that
    came and went. Event, cookie and storage names, commands and URLs are all
    string literals, and a minifier renames variables but never those, so a
    set difference of the two copies' strings is the change with the noise
    taken out. Each one that our own resource for the family carries as a
    string too - its built dist/ files, shared cores included, or its extra/
    source - is marked "ours": a name theirs dropped that ours still writes is
    the change that needs a fix.

    Writes out/<family>/<file>.diff per script, with every string that came
    and went at its top, and prints a line per script with its counts, the
    strings ours carries and the first of the rest, and the opening of its
    diff, for the run's summary. The
    scripts themselves are never committed: they are the vendors' code.

*******************************************************************************/

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXCERPT = 20;
const LISTED = 30;

// How scan.mjs names a saved script; keep the two in step.
const fileOf = key => key.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 180);

const split = text => text.replace(/([;,{}])/g, '$1\n');

// A line of theirs printed into the summary's ``` block: one holding ``` of
// its own would close the block, and what follows would render as markdown.
// Broken up as scan.mjs's fence() does.
const inFence = line => line.slice(0, 200).replace(/```/g, '` ` `');

// The string literals of a script, their text between the quotes. Read off
// espree's tokens, eslint's own parser: a pattern cannot tell a regex
// literal from a division, and one regex holding a quote - /[!"#$%&']/ is
// in Usercentrics' bundle - pairs every quote after it wrongly, so half the
// list was code. A file that does not tokenize, a page and not a script,
// falls back to the pattern. A template with no ${} in it is a string, and
// a newer minifier writes every string that way - pubtech's builds do; one
// with ${} is left out, its text split around the gaps. Three characters at least, so the minifier's one- and
// two-letter strings do not crowd the list, and at most 300, past which a
// string is markup or CSS and not a name.
const STRING = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g;
const literals = text => {
    try {
        return espree.tokenize(text, { ecmaVersion: 'latest' })
            .filter(token => token.type === 'String' || (token.type === 'Template' &&
                token.value.length > 1 && token.value.startsWith('`') && token.value.endsWith('`')))
            .map(token => token.value.slice(1, -1));
    } catch ( ex ) {
    }
    return Array.from(text.matchAll(STRING), m => m[1] ?? m[2]);
};
const strings = text => {
    const out = new Set();
    for ( const value of literals(text) ) {
        if ( value.length >= 3 && value.length <= 300 ) { out.add(value); }
    }
    return out;
};

// Our side, read once per family: every dist/ resource named for it, and its
// extra/ source where it is one of those.
const ours = new Map();
const oursFor = async family => {
    if ( ours.has(family) ) { return ours.get(family); }
    const files = [];
    for ( const dir of [ 'dist', 'extra' ] ) {
        const names = await fs.readdir(path.join(ROOT, dir)).catch(( ) => []);
        for ( const name of names ) {
            if ( name === family + '.js' || (dir === 'dist' && name.startsWith(family + '-')) ) {
                files.push(path.join(ROOT, dir, name));
            }
        }
    }
    const found = new Set();
    for ( const file of files ) {
        for ( const value of strings(await fs.readFile(file, 'utf8')) ) { found.add(value); }
    }
    ours.set(family, found);
    return found;
};

const main = async ( ) => {
    const [ oldDir, newDir, report, outDir ] = process.argv.slice(2);
    if ( outDir === undefined ) {
        console.error('usage: vendor-diff.mjs <old dir> <new dir> <drift.txt> <out dir>');
        return 2;
    }
    const changed = [];
    for ( const line of (await fs.readFile(report, 'utf8')).split('\n') ) {
        const match = /^ {2}(\S+) (\S+): CHANGED,/.exec(line);
        if ( match !== null ) { changed.push([ match[1], match[2] ]); }
    }
    if ( changed.length === 0 ) {
        console.log('nothing CHANGED');
        return 0;
    }
    const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'vendor-diff-'));
    try {
        for ( const [ family, key ] of changed ) {
            const name = fileOf(key);
            const read = dir => fs.readFile(path.join(dir, family, name), 'utf8')
                .catch(( ) => null);
            const before = await read(oldDir);
            const after = await read(newDir);
            if ( before === null || after === null ) {
                console.log(family + ' ' + key + ': no ' +
                    (before === null ? 'earlier' : 'current') + ' copy to diff');
                continue;
            }
            const a = path.join(scratch, 'a');
            const b = path.join(scratch, 'b');
            await fs.writeFile(a, split(before));
            await fs.writeFile(b, split(after));
            const run = spawnSync('diff', [ '-u', '-a',
                '--label', 'earlier/' + family + '/' + name,
                '--label', 'current/' + family + '/' + name, a, b,
            ], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
            if ( run.status !== 0 && run.status !== 1 ) {
                console.log(family + ' ' + key + ': diff failed');
                continue;
            }
            const was = strings(before);
            const now = strings(after);
            const mine = await oursFor(family);
            const listed = [];
            for ( const value of now ) {
                if ( was.has(value) === false ) { listed.push('+ ' + JSON.stringify(value) + (mine.has(value) ? '  ours' : '')); }
            }
            for ( const value of was ) {
                if ( now.has(value) === false ) { listed.push('- ' + JSON.stringify(value) + (mine.has(value) ? '  ours' : '')); }
            }
            // Ours first: those are the ones that can need a fix.
            listed.sort((a, b) => b.endsWith('  ours') - a.endsWith('  ours'));
            const lines = run.stdout.split('\n');
            const added = lines.filter(l => l.startsWith('+') && l.startsWith('+++') === false).length;
            const removed = lines.filter(l => l.startsWith('-') && l.startsWith('---') === false).length;
            const out = path.join(outDir, family, name + '.diff');
            await fs.mkdir(path.dirname(out), { recursive: true });
            await fs.writeFile(out, listed.map(l => '# ' + l + '\n').join('') + run.stdout);
            const flagged = listed.filter(l => l.endsWith('  ours')).length;
            console.log(family + ' ' + key + ': +' + added + ' -' + removed +
                ' lines, ' + listed.length + ' strings came or went' +
                (flagged !== 0 ? ', ' + flagged + ' of them ours' : ''));
            const shown = Math.max(LISTED, flagged);
            for ( const l of listed.slice(0, shown) ) {
                console.log('  ' + inFence(l));
            }
            if ( listed.length > shown ) { console.log('  ... ' + (listed.length - shown) + ' more strings in the artifact'); }
            for ( const l of lines.slice(2, 2 + EXCERPT) ) {
                console.log('    ' + inFence(l));
            }
            if ( lines.length > 2 + EXCERPT ) { console.log('    ...'); }
        }
    } finally {
        await fs.rm(scratch, { recursive: true, force: true });
    }
    return 0;
};

process.exit(await main());
