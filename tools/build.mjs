/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Bundles each src/<cmp>/*.js into a standalone dist/<name>.js in the resources
    file format that uBlock Origin's hidden setting "userResourcesLocation"
    fetches. One directory per consent manager, its shared code in that
    directory's lib/, and dist/ stays flat because uBO addresses a resource by
    name alone. One file per resource, so either can be pointed at on its own;
    the setting takes several whitespace-separated URLs.

    The "/// <name>" header uBO needs is also a JavaScript comment, so each
    output file is at once a one-entry resources file and a readable script.

    That format is line-based and unforgiving (see uBO's
    RedirectEngine.resourcesFromString):
      - a blank line ENDS the current resource, so the code cannot contain one
      - a line starting with "// " or "#" is DROPPED, comments included
      - a line starting with "/// " is a directive, never code
    So every resource is stripped of blank lines and whole-line comments here,
    and the result is checked before it ships.

    User-supplied resources have no web-accessible URL, so uBO serves them as
    data:text/javascript;base64,... built with btoa() - which throws on any
    character above U+00FF. Non-ASCII is rejected for that reason.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vm from 'node:vm';

const root = path.join(import.meta.dirname, '..');
const manifest = JSON.parse(
    await fs.readFile(path.join(root, 'package.json'), 'utf8')
);
// Each consent manager carries its own version, so adding one does not restamp
// another's resources - a version means "this stub changed", not "the repo did".
const versions = manifest.resourceVersions;
assert.ok(
    versions instanceof Object,
    'package.json needs a resourceVersions map'
);
const version = manifest.version;

// Install URLs in the docs are pinned to a release, so they have to name the
// version being built - otherwise a release ships telling people to install the
// one before it.
for ( const name of [ 'README.md', 'AGENTS.md', 'CLAUDE.md' ] ) {
    const text = await fs.readFile(path.join(root, name), 'utf8');
    const pinned = [
        // https://raw.githubusercontent.com/ryanbr/consent-rr/v1.2.3/dist/...
        /consent-rr\/v(\d+\.\d+\.\d+)\//g,
        // https://cdn.jsdelivr.net/npm/consent-rr@1.2.3/dist/...
        /consent-rr@(\d+\.\d+\.\d+)\//g,
    ].flatMap(re => Array.from(text.matchAll(re)));
    for ( const match of pinned ) {
        assert.equal(
            match[1], version,
            `${name} pins v${match[1]} but this is ${version}`
        );
    }
}
const srcDir = path.join(root, 'src');
const outDir = path.join(root, 'dist');

const reInclude = /^\s*\/\/\s*@include\s+(\S+)\s*$/;

/******************************************************************************/

// Drops blank lines, whole-line "//" comments and whole-line block comments.
// Line-based, so a source file may not carry a template literal: a stripped
// line inside one would change the string. Guarded against below.
//
// Being line-based, it drops a whole line to drop the comment on it - so a
// line carrying both is a line whose code goes as well. "/* note */ var b = 2;"
// opens a block the endsWith below never sees close, and every line after it is
// dropped to the end of the file; " */ var b = 2;" does the same from inside
// one; "/* a */ keep(); /* b */" ends with a close, so the line is simply
// dropped. All of them leave valid JavaScript behind, so the vm.Script check
// cannot see it either, and the resource ships truncated - the blank-line
// failure in uBO's own parser, in the bundler that exists to prevent it.

// A line read as a comment reader reads it: what code is left once the
// comments are off, and whether it leaves a block open. Both are needed,
// because "it ends with */" answers neither - "/* a */ keep(); /* b */" ends
// with a close and carries code in the middle, and "/* a */ // b" is all
// comment and does not end with one.

const commentState = (inBlock, trimmed) => {
    let rest = trimmed;
    let open = inBlock;
    if ( open ) {
        const closed = rest.indexOf('*/');
        if ( closed === -1 ) { return { code: '', open: true }; }
        rest = rest.slice(closed + 2);
        open = false;
    }
    rest = rest.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const opens = rest.indexOf('/*');
    if ( opens !== -1 ) {
        rest = rest.slice(0, opens);
        open = true;
    }
    const says = rest.indexOf('//');
    if ( says !== -1 ) { rest = rest.slice(0, says); }
    return { code: rest.trim(), open };
};

const compact = (text, name) => {
    const out = [];
    let inBlock = false;
    for ( const line of text.split('\n') ) {
        const trimmed = line.trim();
        if ( inBlock || trimmed.startsWith('/*') ) {
            const state = commentState(inBlock, trimmed);
            assert.ok(
                state.code === '',
                `${name}: this line is dropped as a comment and the code on ` +
                `it goes too, with every line after it: ` +
                `${JSON.stringify(trimmed)}`
            );
            // The block state below is decided on endsWith alone. Where that
            // disagrees with what the line does, every line after it is
            // dropped as comment - so the line is refused rather than read
            // two ways. Give the comment a line of its own.
            assert.ok(
                state.open === (trimmed.endsWith('*/') === false),
                `${name}: a comment this leaves ` +
                `${state.open ? 'open' : 'closed'} reads as ` +
                `${state.open ? 'closed' : 'open'} to the line rules, which ` +
                `drops every line after it: ${JSON.stringify(trimmed)}`
            );
        }
        if ( inBlock ) {
            if ( trimmed.endsWith('*/') ) { inBlock = false; }
            continue;
        }
        if ( trimmed === '' ) { continue; }
        if ( trimmed.startsWith('//') ) { continue; }
        if ( trimmed.startsWith('/*') ) {
            if ( trimmed.endsWith('*/') === false ) { inBlock = true; }
            continue;
        }
        out.push(line);
    }
    return out;
};

const resolveIncludes = async (file, seen = new Set()) => {
    assert.ok(seen.has(file) === false, `include cycle at ${file}`);
    seen.add(file);
    const text = await fs.readFile(file, 'utf8');
    assert.ok(
        text.includes('`') === false,
        `${path.relative(root, file)}: template literals are not supported, ` +
        `the bundler strips lines`
    );
    const lines = [];
    for ( const line of text.split('\n') ) {
        const match = reInclude.exec(line);
        if ( match === null ) {
            lines.push(line);
            continue;
        }
        const included = path.resolve(path.dirname(file), match[1]);
        lines.push(...await resolveIncludes(included, seen));
    }
    return lines;
};

/******************************************************************************/

const build = async ( ) => {
    const entries = [];
    for ( const dirent of await fs.readdir(srcDir, { withFileTypes: true }) ) {
        if ( dirent.isDirectory() === false ) { continue; }
        const family = path.join(srcDir, dirent.name);
        for ( const name of await fs.readdir(family) ) {
            if ( name.endsWith('.js') === false ) { continue; }
            entries.push({
                name,
                family: dirent.name,
                path: path.join(family, name),
            });
        }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    assert.ok(entries.length !== 0, 'no resources found under src/');
    // dist/ is flat because uBO addresses a resource by name alone, so two
    // families naming a resource the same way would write over each other and
    // the one that sorted later would be the one that shipped - silently, with
    // the build still reporting both.
    const seen = new Map();
    for ( const { name, family } of entries ) {
        const already = seen.get(name);
        assert.ok(
            already === undefined,
            `two families build ${name}: ${already} and ${family}`
        );
        seen.set(name, family);
    }
    await fs.mkdir(outDir, { recursive: true });

    for ( const { name, family, path: entry } of entries ) {
        const resourceVersion = versions[family];
        assert.ok(
            typeof resourceVersion === 'string',
            `no resourceVersions entry for ${family}`
        );
        const lines = compact((await resolveIncludes(entry)).join('\n'), name);
        const code = lines.join('\n')
            .replaceAll('@@VERSION@@', resourceVersion);
        assert.ok(
            code.includes('@@VERSION@@') === false,
            `${name}: version placeholder survived substitution`
        );

        // Everything uBO's parser would choke on, before it ships.
        for ( const line of lines ) {
            assert.ok(
                line.startsWith('/// ') === false,
                `${name}: a code line may not start with "/// "`
            );
            assert.ok(
                line.startsWith('#') === false,
                `${name}: a code line may not start with "#"`
            );
        }
        const nonAscii = /[^\x20-\x7e\t\n]/.exec(code);
        assert.ok(
            nonAscii === null,
            `${name}: non-ASCII character ${JSON.stringify(nonAscii && nonAscii[0])} ` +
            `would break uBO's btoa() encoding`
        );
        new vm.Script(code, { filename: name });

        // Both as a script and as a resources file with one entry in it.
        const header = [
            `/// ${name}`,
            `// consent-rr ${family} ${resourceVersion} - cookie-consent resource for uBlock Origin`,
            '// https://github.com/ryanbr/consent-rr',
            '// Generated by tools/build.mjs - edit src/, not this file.',
            '// The "///" line above is the resource header uBO reads, and a',
            '// comment to JavaScript. uBO drops these "//" lines when it parses.',
        ].join('\n');
        const file = `${header}\n${code}\n`;
        new vm.Script(file, { filename: name });

        await fs.writeFile(path.join(outDir, name), file, 'utf8');
        console.log(
            `  dist/${name}: ${family} ${resourceVersion},` +
            ` ${lines.length} lines, ${file.length} bytes`
        );
    }
};

await build();
