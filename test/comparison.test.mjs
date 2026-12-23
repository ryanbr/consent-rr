/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

*/

// COMPARISON.md says it sets every resource side by side, but its tool works
// from a hand-kept list - and four resources went unlisted for months, because
// nothing checked. npm test writes the file from that list before the tests
// run, so a resource missing from the list is missing here.

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('COMPARISON.md', ( ) => {
    it('has a row for every built resource', async ( ) => {
        const text = await fs.readFile(path.join(root, 'COMPARISON.md'), 'utf8');
        const side = text.slice(text.indexOf('# Every resource, side by side'));
        const names = (await fs.readdir(path.join(root, 'dist')))
            .filter(name => name.endsWith('.js'));
        assert.ok(names.length > 0);
        const missing = names.filter(name =>
            side.includes('| `' + name.replace(/\.js$/, '') + '` |') === false
        );
        assert.deepEqual(missing, []);
    });

    // The no-gtag column is a third boot, and the thing it measures is the
    // absence of a flag: drop the flag and every row reads "same", which looks
    // like good news. So check it still tells rows apart. One row legitimately
    // reads **nothing** whatever else is fixed - cookiez, whose own plugin
    // prints a gtag on every page it runs on, so the page this boot models is
    // one it never sees.
    it('has a no-gtag answer for every resource, and tells them apart',
        async ( ) => {
            const text = await fs.readFile(
                path.join(root, 'COMPARISON.md'), 'utf8'
            );
            const start = text.indexOf('## What each one stores and sends');
            assert.notEqual(start, -1);
            // That table only: later ones carry rows of the same shape with
            // fewer columns, and reading column 6 of those gives undefined.
            const body = text.slice(start + 1);
            const rows = body.slice(0, body.indexOf('\n## ')).split('\n')
                .filter(line => /^\| `[a-z0-9-]+` \|/.test(line));
            assert.ok(rows.length > 60, String(rows.length));
            const seen = new Set();
            for ( const row of rows ) {
                const cell = row.split('|')[5].trim();
                assert.ok(
                    [ '-', 'same', '**nothing**', 'differs' ].includes(cell),
                    row
                );
                seen.add(cell);
            }
            assert.ok(seen.size > 1, [ ...seen ].join(','));
            assert.ok(seen.has('**nothing**'), [ ...seen ].join(','));
        });
});
