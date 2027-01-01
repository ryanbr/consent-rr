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

    Writes out/<family>/<file>.diff per script, and prints a line per script
    with its counts and the opening of its diff, for the run's summary. The
    scripts themselves are never committed: they are the vendors' code.

*******************************************************************************/

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const EXCERPT = 40;

// How scan.mjs names a saved script; keep the two in step.
const fileOf = key => key.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 180);

const split = text => text.replace(/([;,{}])/g, '$1\n');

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
            const lines = run.stdout.split('\n');
            const added = lines.filter(l => l.startsWith('+') && l.startsWith('+++') === false).length;
            const removed = lines.filter(l => l.startsWith('-') && l.startsWith('---') === false).length;
            const out = path.join(outDir, family, name + '.diff');
            await fs.mkdir(path.dirname(out), { recursive: true });
            await fs.writeFile(out, run.stdout);
            console.log(family + ' ' + key + ': +' + added + ' -' + removed);
            for ( const l of lines.slice(2, 2 + EXCERPT) ) {
                console.log('    ' + l.slice(0, 200));
            }
            if ( lines.length > 2 + EXCERPT ) { console.log('    ...'); }
        }
    } finally {
        await fs.rm(scratch, { recursive: true, force: true });
    }
    return 0;
};

process.exit(await main());
