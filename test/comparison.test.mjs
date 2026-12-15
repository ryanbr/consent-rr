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
});
