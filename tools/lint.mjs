/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Checks every file under src/ on its own, which the build cannot: the build
    concatenates an entry with its includes and compiles the result, so a
    syntax error anywhere in a family is reported against the built resource
    rather than the file it is in.

    It also finds what the build has no reason to look for: a lib under a
    family's lib/ that no entry includes. An orphan is either a resource
    somebody forgot to wire up or a file left behind after one was removed,
    and it ships in neither case.

    extra/ is checked too, by the rules that apply to it rather than the ones
    that apply to src/. Those files are not built: they ship as they are, so
    what matters is what uBO's own parser does to them. A blank line ends a
    resource there and takes the rest of the file with it, and a user
    resource is base64'd with btoa(), which throws on anything outside
    ASCII. Neither is checked for src/, where the build normalises both.
    What is NOT checked there: a backtick, which only matters to the bundler
    these files do not go through, and line length, which is style. None of
    them carries a backtick today; optimizely.js carries the long lines and
    ships fine.

    NOTHING IS LISTED BY NAME IN HERE, which is the point. The script this
    replaced named three files by hand, two of which had moved; it had been
    failing for several families' worth of commits because nothing ran it.
    Discover the tree, and CI runs it now.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const srcDir = path.join(root, 'src');
const extraDir = path.join(root, 'extra');
const reInclude = /^\s*\/\/\s*@include\s+(\S+)\s*$/;

const named = file => path.relative(root, file);

const walk = async dir => {
    const out = [];
    for ( const dirent of await fs.readdir(dir, { withFileTypes: true }) ) {
        const full = path.join(dir, dirent.name);
        if ( dirent.isDirectory() ) {
            out.push(...await walk(full));
            continue;
        }
        if ( dirent.name.endsWith('.js') ) { out.push(full); }
    }
    return out.sort();
};

const problems = [];
const complain = (file, line, what) => {
    problems.push(named(file) + (line !== 0 ? ':' + line : '') + ': ' + what);
};

/******************************************************************************/

const files = await walk(srcDir);
assert.ok(files.length !== 0, 'no sources found under src/');

// An entry is a .js directly inside a family directory; anything under lib/ is
// included by one.
const entries = files.filter(file => path.basename(path.dirname(file)) !== 'lib');
const libs = files.filter(file => entries.includes(file) === false);
const included = new Set();

for ( const file of files ) {
    const text = await fs.readFile(file, 'utf8');
    const lines = text.split('\n');

    // The one that breaks a resource with no error anywhere: the bundler drops
    // the line, so a backtick takes the code around it with it.
    lines.forEach((line, at) => {
        if ( line.includes('`') ) {
            complain(file, at + 1,
                'a template literal - the bundler strips the line');
        }
    });

    // What a lib declares cannot be checked in isolation against its callers,
    // but a syntax error in one can, and this names the file it is in.
    try {
        new vm.Script(text, { filename: named(file) });
    } catch ( ex ) {
        complain(file, 0, ex.message);
    }

    for ( const line of lines ) {
        const match = reInclude.exec(line);
        if ( match === null ) { continue; }
        const target = path.resolve(path.dirname(file), match[1]);
        included.add(target);
        try {
            await fs.access(target);
        } catch ( ex ) {
            complain(file, 0, 'includes a file that is not there: ' + match[1]);
        }
    }
}

for ( const lib of libs ) {
    if ( included.has(lib) ) { continue; }
    complain(lib, 0, 'no entry includes this file');
}

/******************************************************************************/

// Hand-maintained resources, shipped as they are, so uBO's parser is the
// thing to satisfy.
const extras = await walk(extraDir);
assert.ok(extras.length !== 0, 'no resources found under extra/');

for ( const file of extras ) {
    const text = await fs.readFile(file, 'utf8');
    const lines = text.split('\n');

    try {
        new vm.Script(text, { filename: named(file) });
    } catch ( ex ) {
        complain(file, 0, ex.message);
    }

    // The one that takes the rest of the file with it, with no error
    // anywhere: uBO ends a resource at a blank line.
    lines.forEach((line, at) => {
        if ( at === lines.length - 1 ) { return; }
        if ( line.trim() !== '' ) { return; }
        complain(file, at + 1, 'a blank line - uBO ends the resource here');
    });

    // btoa() throws on anything outside ASCII, and uBO base64's a user
    // resource to hand it over.
    lines.forEach((line, at) => {
        const found = /[^\x20-\x7e\t]/.exec(line);
        if ( found === null ) { return; }
        complain(file, at + 1,
            'a byte outside ASCII (' +
            JSON.stringify(found[0]) + ') - btoa() throws on it');
    });

    // The header uBO reads to name the resource, which has to be the file.
    const want = '/// ' + path.basename(file);
    if ( lines[0] !== want ) {
        complain(file, 1, 'the first line is not ' + JSON.stringify(want));
    }
}

/******************************************************************************/

// A RESOURCE IS NOT A FILTER LIST, BUT SOMEBODY WILL SUBSCRIBE TO ONE AS IF IT
// WERE, and uBO then reads every line in it as a filter. Reported from the
// field: a blank kegsteakhouse.cashstar.com, with the uBO logger naming
// extra/datadome.js as the list, and the reader's own rules making no
// difference because the rule was never theirs. The line was
//
//   //   ||dd.g2.com/js/$xhr
//
// whose pattern - everything before the $ - starts and ends with a slash, so
// uBO compiles it as a REGEX, and `||` in a regex is alternation with an EMPTY
// branch, which matches every url there is. With $xhr that is every XHR on
// every site. The giveaway in the report was that dd.g2.com has nothing to do
// with cashstar: a host-anchored rule could not have fired there, but a regex
// does not care what host it names.
//
// Two shapes do this, so the test is not "does it look like a rule" but "can
// this line match a request": a regex, as above, and a plain pattern whose `*`
// wildcards reduce it to nothing - `/****...` is the banner this very file
// opens with, and as a filter it means "any url containing a slash".
//
// Scope is dist/ and extra/, which are what a raw URL serves. src/ is the
// build input, and every file in it matches on its banner - 147 of them - but
// nothing subscribes to src/. dist/ is compacted and carries no comments at
// all, which is why only extra/ has ever been exposed.
const asFilterHits = (raw, urls) => {
    const line = raw.trim();
    if ( line === '' || line.startsWith('!') || line.startsWith('[') ) { return []; }
    if ( /#[@?$%]?#/.test(line) ) { return []; }
    let body = line;
    const at = line.lastIndexOf('$');
    if ( at !== -1 ) { body = line.slice(0, at); }
    if ( body.startsWith('@@') ) { body = body.slice(2); }
    if ( body.length < 3 ) { return []; }
    let re;
    if ( body.startsWith('/') && body.endsWith('/') ) {
        try { re = new RegExp(body.slice(1, -1)); } catch ( ex ) { return []; }
    } else {
        // uBO rejects a plain pattern holding whitespace, which is the only
        // reason the 44 commented rules in extra/ are inert: they are indented.
        if ( /\s/.test(body) ) { return []; }
        let anchored = false;
        if ( body.startsWith('||') ) { anchored = true; body = body.slice(2); }
        const src = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
            .replace(/\*/g, '.*')
            .replace(/\\\^/g, '[/?:&=]');
        try {
            re = new RegExp((anchored ? '^https?://([a-z0-9-]+\\.)*' : '') + src);
        } catch ( ex ) { return []; }
    }
    return urls.filter(url => re.test(url));
};

const served = [ ...extras ];
try { served.push(...await walk(path.join(root, 'dist'))); } catch ( ex ) { }
const probeUrls = [
    'https://kegsteakhouse.cashstar.com/store-v2/product?locale=en-us',
    'https://dd.g2.com/tags.js',
    'https://js.datadome.co/tags.js',
    'https://cdn.cookielaw.org/scripttemplates/otSDKStub.js',
    'https://example.com/anything.json',
    'https://a.b/c',
];
for ( const file of served ) {
    const lines = (await fs.readFile(file, 'utf8')).split('\n');
    lines.forEach((raw, i) => {
        const hits = asFilterHits(raw, probeUrls);
        if ( hits.length === 0 ) { return; }
        complain(file, i + 1, 'read as a filter list line, this matches ' +
            JSON.stringify(hits[0]) + ' - a reader who subscribes to this ' +
            'resource as a list gets it applied to real requests. Keep the ' +
            'rule indented, and do not let the pattern end in a slash');
    });
}

// A built resource that changed since the last release has to carry a new
// version. Nothing else catches it: zdconsent bundles the onetrust core, and
// a vendor list change there moved zdconsent's bytes while its version stayed
// the one the release had shipped. Compared with the last tag reachable from
// here, so it needs the tags - CI checks out with them. Without git or a tag,
// it says so rather than pass in silence.
const git = (...args) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', stdio: [ 'ignore', 'pipe', 'ignore' ],
});
let versionNote = '';
let lastTag = '';
try {
    lastTag = git('describe', '--tags', '--abbrev=0', '--match', 'v*').trim();
} catch ( ex ) {
}
if ( lastTag === '' ) {
    versionNote = ', versions not checked (no release tag here)';
} else {
    const versionOf = text => {
        const match = /\bVERSION = '([^']+)'/.exec(text);
        return match !== null ? match[1] : null;
    };
    for ( const file of served ) {
        if ( path.dirname(file) !== path.join(root, 'dist') ) { continue; }
        let before;
        try {
            // A path in git's own spelling: on Windows, named() has backslashes.
            before = git('show', lastTag + ':' + named(file).split(path.sep).join('/'));
        } catch ( ex ) {
            continue; // new since the tag
        }
        // Git for Windows checks out with CRLF; what git stores is LF.
        const now = (await fs.readFile(file, 'utf8')).replace(/\r\n/g, '\n');
        if ( now === before ) { continue; }
        const version = versionOf(now);
        if ( version !== null && version === versionOf(before) ) {
            complain(file, 0, 'changed since ' + lastTag + ' but still says ' +
                version + ', the version ' + lastTag + ' shipped - bump its ' +
                'family with npm pkg set resourceVersions.<family>=...');
        }
    }
    versionNote = ', versions checked against ' + lastTag;
}

// Every family in src/ has tenants in tools/sites.json. The watch scans only
// the families named there, so one that is not is never read at all - its
// sites, its vendor file and what they change - and nothing says so:
// pdprivacy went unwatched from the day it was added until it was noticed by
// hand.
const sitesFile = path.join(root, 'tools', 'sites.json');
const sites = JSON.parse(await fs.readFile(sitesFile, 'utf8'));
for ( const dirent of await fs.readdir(srcDir, { withFileTypes: true }) ) {
    if ( dirent.isDirectory() === false || dirent.name === 'shared' ) { continue; }
    if ( Array.isArray(sites[dirent.name]) && sites[dirent.name].length !== 0 ) { continue; }
    complain(sitesFile, 0, dirent.name + ' has no tenants here, so the ' +
        'watch never scans it - add the sites its docs were written from');
}

/******************************************************************************/

if ( problems.length !== 0 ) {
    for ( const problem of problems ) { console.error('  ' + problem); }
    console.error('\n  ' + problems.length + ' problem' +
        (problems.length === 1 ? '' : 's') + ' in ' + files.length + ' files');
    process.exit(1);
}
console.log('  ' + files.length + ' files, ' + entries.length + ' resources, ' +
    libs.length + ' libs, ' + extras.length + ' in extra/' + versionNote +
    ', nothing to say');
