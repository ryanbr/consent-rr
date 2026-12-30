// Does tools/cookies.json still say what the resources do?
//
// The manifest is the names each resource was seen to write, and --drift asks
// whether a CMP's script still names them. A stale manifest therefore asks
// about a cookie we no longer write, quietly, and the answer looks like a
// finding against the vendor. Renaming a cookie in src/ and forgetting
// `npm run cookies` is the whole of what it takes.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as url from 'node:url';
import { boot } from '../tools/boot.mjs';

const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..');

const manifest = JSON.parse(await fs.readFile(
    path.join(root, 'tools/cookies.json'), 'utf8'));

test('tools/cookies.json matches what the resources write', async t => {
    for ( const family of Object.keys(manifest) ) {
        if ( family.startsWith('_') ) { continue; }
        const entry = manifest[family];
        await t.test(family, async ( ) => {
            const cookies = new Set();
            const storage = new Set();
            for ( const file of entry.from ) {
                const code = await fs.readFile(
                    path.join(root, 'dist', file), 'utf8');
                const seen = await boot(code, family);
                for ( const name of seen.cookies ) { cookies.add(name); }
                for ( const name of seen.storage ) { storage.add(name); }
            }
            assert.deepEqual([ ...cookies ].sort(), entry.cookies,
                family + ' writes different cookies than the manifest ' +
                'records - run npm run cookies');
            assert.deepEqual([ ...storage ].sort(), entry.storage,
                family + ' writes different storage keys than the manifest ' +
                'records - run npm run cookies');
        });
    }
});

// The manifest is only worth checking if something reads it, and the thing
// that reads it is the cookie half of --drift.
test('every recorded name is a name, not an empty string', ( ) => {
    for ( const family of Object.keys(manifest) ) {
        if ( family.startsWith('_') ) { continue; }
        const entry = manifest[family];
        assert.ok(entry.cookies.length + entry.storage.length > 0,
            family + ' is in the manifest with nothing recorded');
        for ( const name of [ ...entry.cookies, ...entry.storage ] ) {
            assert.ok(name.trim() !== '', family + ' records an empty name');
            assert.ok(/^consent-?rr/i.test(name) === false,
                family + ' records ' + name + ', which is ours and not a CMP ' +
                'record - tools/boot.mjs is meant to drop it');
        }
    }
});
