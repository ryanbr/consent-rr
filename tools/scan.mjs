/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Scans the tenants in tools/sites.json and reports where a page has moved
    past the resource that stands in for its CMP. With --issue it files what
    it finds on GitHub, one issue per finding, deduplicated by a fingerprint
    carried in the issue body.

    Three checks, each derived from this repo rather than from a list kept by
    hand - so none of them can drift from the code they describe:

      uncovered endpoint  a url on the page under the CMP's own domain that
                          no rule in filters/<family>.txt matches. This is
                          how a vendor's new path gets found: the rules and
                          the domains both come out of that file.
      unknown marker      a data- attribute on a parked script tag that the
                          family's src/ never mentions. mactechnews.de's
                          data-cmp-google-consent-mode was found this way by
                          hand; the marker set is grepped out of src/.
      unanswered command  a command the page calls on the CMP's api that the
                          family's src/ has no case for. getVendorList was
                          found this way; the answered set is grepped out of
                          src/ too, so adding a case retires the finding.

    What it will NOT call a gap, because each of these cost time once:

      - a fetch that failed. 403 to an automated fetch is common
        (independent.com.mt, foraum.de, forbes) and a 503 can be a path that
        is permanently gone. Those are reported as unreachable and nothing
        is filed for them.
      - a page that no longer loads its CMP at all. A redesign and a blocked
        fetch look alike from here, so it is reported for a human and the
        site is left in sites.json.
      - a tag in an SPA chunk rather than the html. This reads the html only,
        so a family whose tag lives in a bundle - internations.org's
        _next/static chunks, cookietractor's common-*.js - is under-read
        here, not clean. Absence of a finding is not evidence.

    Run: node tools/scan.mjs [family ...]           report only
         node tools/scan.mjs --preview [family ...] what it would file
         node tools/scan.mjs --issue [family ...]   report and file
         node tools/scan.mjs --drift [family ...]   read the CMPs' own
                                                    scripts and diff them
                                                    against tools/snapshot.json

*/

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

const root = path.join(import.meta.dirname, '..');
const run = async (cmd, args) => {
    const { stdout } = await promisify(execFile)(cmd, args, {
        maxBuffer: 32 * 1024 * 1024,
        timeout: TIMEOUT + 15000,
    });
    return stdout;
};
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TIMEOUT = 45000;
const PARALLEL = 4;

/******************************************************************************/

// uBO rule to a regexp: || host anchor, ^ separator, * wildcard, and a
// path-only pattern matched anywhere in the url. Options after $ are not
// evaluated - this answers "would a rule here cover this url", and $script
// against a script url is the only case that comes up.
// Words that turn up in a === test without being a command.
const NOT_COMMANDS = new Set([
    'string', 'number', 'boolean', 'object', 'function', 'undefined', 'symbol',
    'type', 'name', 'value', 'id', 'true', 'false', 'null',
]);

const SEPARATOR = '(?:[/?&=:;]|$)';

const toRegExp = pattern => {
    const dollar = pattern.indexOf('$');
    let body = dollar === -1 ? pattern : pattern.slice(0, dollar);
    let anchored = false;
    if ( body.startsWith('||') ) { anchored = true; body = body.slice(2); }
    let out = '';
    for ( const part of body.split(/([*^])/) ) {
        if ( part === '*' ) { out += '[\\s\\S]*'; }
        else if ( part === '^' ) { out += SEPARATOR; }
        else { out += part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }
    }
    return new RegExp(anchored ? '^https?://(?:[^/]*\\.)?' + out : out, 'i');
};

// The CMP's own domains, taken off the || rules: the last two labels, so a
// rule on consent.truste.com claims truste.com and a url on any host under it
// is the vendor's to answer for.
const domainOf = pattern => {
    if ( pattern.startsWith('||') === false ) { return null; }
    const host = pattern.slice(2).split(/[/^$*]/)[0];
    const labels = host.split('.').filter(Boolean);
    if ( labels.length < 2 ) { return null; }
    return labels.slice(-2).join('.');
};

/******************************************************************************/

const familyFacts = async family => {
    const rules = [];
    try {
        const text = await fs.readFile(
            path.join(root, 'filters', family + '.txt'), 'utf8');
        for ( const line of text.split('\n') ) {
            const rule = line.trim();
            if ( rule === '' || rule.startsWith('!') ) { continue; }
            rules.push(rule);
        }
    } catch ( ex ) {
    }
    const markers = new Set();
    const commands = new Set();
    const cookies = new Set();
    const read = async dir => {
        let files = [];
        try { files = await fs.readdir(dir); } catch ( ex ) { return; }
        for ( const file of files ) {
            if ( file.endsWith('.js') === false ) { continue; }
            const text = await fs.readFile(path.join(dir, file), 'utf8');
            for ( const m of text.matchAll(/data-[a-z0-9-]+/g) ) {
                markers.add(m[0]);
            }
            // Every dispatch style in this repo, because reading only one
            // of them is how nine families came back clean without being
            // checked at all: switch/case, an if-chain on command or name,
            // and a COMMANDS array.
            for ( const m of text.matchAll(/case '([a-zA-Z._]+)'/g) ) {
                commands.add(m[1]);
            }
            for ( const m of text.matchAll(
                /(?:command|name|cmd)\s*===\s*'([a-zA-Z._]+)'/g) )
            {
                // name === 'string' and name === 'type' are a typeof test and
                // a property name, not commands. Counted as answered they
                // pad the set, and a padded set is how a real gap reads as
                // clean.
                if ( NOT_COMMANDS.has(m[1]) ) { continue; }
                commands.add(m[1]);
            }
            for ( const m of text.matchAll(
                /const COMMANDS = \[([\s\S]*?)\];/g) )
            {
                for ( const q of m[1].matchAll(/'([a-zA-Z._]+)'/g) ) {
                    commands.add(q[1]);
                }
            }
            for ( const m of text.matchAll(
                /const (?:COOKIES|RECORD) = \[([\s\S]*?)\];/g) )
            {
                for ( const q of m[1].matchAll(/'([a-zA-Z0-9_.-]{3,40})'/g) ) {
                    cookies.add(q[1]);
                }
            }
        }
    };
    await read(path.join(root, 'src', family));
    await read(path.join(root, 'src', family, 'lib'));
    // The docs count as naming a marker too: a family that deliberately
    // ignores one records it there rather than in code, and adding the line
    // is what retires the finding.
    try {
        const text = await fs.readFile(
            path.join(root, 'docs', family + '.md'), 'utf8');
        for ( const m of text.matchAll(/data-[a-z0-9-]+/g) ) {
            markers.add(m[0]);
        }
    } catch ( ex ) {
    }
    return {
        rules,
        matchers: rules.map(toRegExp),
        domains: new Set(rules.map(domainOf).filter(Boolean)),
        markers,
        // A marker is only this family's business if it shares a prefix with
        // one the family already names - data-cmp-, data-ta-, data-consent-.
        // Without this every attribute a site invents for itself is a
        // finding, and serienjunkies.de's data-idbraze-conf was one.
        prefixes: new Set([ ...markers ].map(name => {
            const parts = name.split('-');
            return parts.length > 2
                ? parts.slice(0, 2).join('-') + '-'
                : name;
        })),
        commands,
        cookies,
    };
};

/******************************************************************************/

// What a CMP's own script is asked about. Their bundle names the markers it
// reads and the commands it answers, so diffing these against ours says what
// a silent change means for this repo - rather than that 195 KB of minified
// javascript is now different, which it always is.
// A command counts as named only where their script QUOTES it, which is how
// a dispatcher names one - e.GET_VENDOR_LIST="getVendorList". Matching the
// bare substring said their script answers addEventListener and ping, which
// are a DOM method and an English word: every bundle contains both, so the
// check fired on cookiebot, cookietractor and trustarc alike and said
// nothing.
const quoted = (text, token) =>
    text.includes("'" + token + "'") || text.includes('"' + token + '"');

const IAB_COMMANDS = [
    'ping', 'getTCData', 'getInAppTCData', 'getVendorList',
    'addEventListener', 'removeEventListener', 'setGdprApplies',
    'getUSPData', 'getUspData',
    'hasSection', 'getSection', 'getField', 'getGPPData',
];

// Findings already weighed and settled, so they stop being reported. The
// reason is the point: without it this is a list of things someone once
// decided to ignore, which is worse than no list at all.
const DECIDED = new Map([
    [ 'opencmp setGdprApplies', 'their stub answers it and their core has no ' +
        'reference to it at all; this stands in for the loaded core, so ' +
        'refusing it matches the page\'s end state' ],
]);

const drift = async (vendorUrls, factsFor, snapshotPath) => {
    let before = {};
    try {
        before = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
    } catch ( ex ) {
    }
    let extra = {};
    try {
        extra = JSON.parse(await fs.readFile(
            path.join(root, 'tools', 'scripts.json'), 'utf8'));
    } catch ( ex ) {
    }

    // One representative per host+path: a tenant id in the query makes every
    // tenant's url distinct while the file behind them is the same one.
    const byFamily = new Map();
    const add = (family, url) => {
        let parsed;
        try { parsed = new URL(url); } catch ( ex ) { return; }
        if ( byFamily.has(family) === false ) { byFamily.set(family, new Map()); }
        const key = parsed.hostname + parsed.pathname;
        if ( byFamily.get(family).has(key) === false ) {
            byFamily.get(family).set(key, url);
        }
    };
    for ( const { family, url } of vendorUrls ) { add(family, url); }
    for ( const family of factsFor.keys() ) {
        for ( const url of extra[family] || [] ) { add(family, url); }
    }

    const after = { _comment: 'Written by tools/scan.mjs --drift. The diff of ' +
        'this file is the alert: a changed sha256 means the CMP shipped ' +
        'something, and the lists beside it say whether it touches this repo.' };
    let changedCount = 0;
    let readCount = 0;

    for ( const [ family, urls ] of [ ...byFamily ].sort() ) {
        const facts = factsFor.get(family);
        const was = (before[family] || {});
        const wasScripts = was.scripts || {};
        const scripts = {};
        // Their whole surface, for the questions that are about the family
        // and not about one file. Asking them per script said every command
        // and all four cookies of opencmp's were gone, because they live in
        // their core and the stub is what a tenant's html names.
        let whole = '';
        for ( const [ key, url ] of [ ...urls ].sort() ) {
            const page = await fetchPage(url);
            readCount += 1;
            if ( page.unreachable !== undefined ) {
                console.log('  ' + family + ' ' + key + ': unreachable (' +
                    page.unreachable + '), keeping what was recorded');
                if ( wasScripts[key] !== undefined ) {
                    scripts[key] = wasScripts[key];
                }
                continue;
            }
            whole += '\n' + page.html;
            const markers = new Set();
            for ( const m of page.html.matchAll(/data-[a-z0-9-]+/g) ) {
                markers.add(m[0]);
            }
            scripts[key] = {
                url,
                bytes: page.html.length,
                sha256: createHash('sha256').update(page.html)
                    .digest('hex').slice(0, 16),
                // Only where a command set could be derived at all: with
                // none, every command theirs names looks unanswered, and
                // cookiebot's four were all answered - by methods rather
                // than by a switch this can read.
                commandsUnanswered: facts.commands.size === 0 ? [] :
                    IAB_COMMANDS
                        .filter(c => quoted(page.html, c))
                        .filter(c => facts.commands.has(c) === false)
                        .filter(c => DECIDED.has(family + ' ' + c) === false),
                markersUnknown: [ ...markers ]
                    .filter(name => facts.markers.has(name) === false)
                    .filter(name => [ ...facts.prefixes ]
                        .some(prefix => name.startsWith(prefix)))
                    .filter(name => DECIDED.has(family + ' ' + name) === false),
            };
            const old = wasScripts[key];
            if ( old === undefined ) {
                console.log('  ' + family + ' ' + key + ': first reading, ' +
                    scripts[key].bytes + ' bytes');
            } else if ( old.sha256 === scripts[key].sha256 ) {
                console.log('  ' + family + ' ' + key + ': unchanged');
            } else {
                changedCount += 1;
                console.log('  ' + family + ' ' + key + ': CHANGED, ' +
                    old.bytes + ' -> ' + scripts[key].bytes + ' bytes');
            }
        }

        // Absent from the scripts read is not the same as taken away: this
        // reads the files it can reach, and a CMP keeps more. trustarc's
        // notice does not name getUSPData because their uspapi.js does, and
        // calling that a removal would be a confident lie. So it is recorded
        // for the diff and reported as what it is.
        const stale = {
            commands: [ ...facts.commands ]
                .filter(c => quoted(whole, c) === false)
                .filter(c => DECIDED.has(family + ' ' + c) === false),
            cookies: [ ...facts.cookies ]
                .filter(c => quoted(whole, c) === false)
                .filter(c => DECIDED.has(family + ' ' + c) === false),
        };
        after[family] = { scripts, stale };

        // The report: only what bears on this repo.
        const lines = [];
        for ( const [ key, now ] of Object.entries(scripts) ) {
            const old = wasScripts[key] || {};
            const delta = (field, label) => {
                const added = (now[field] || [])
                    .filter(x => (old[field] || []).includes(x) === false);
                if ( added.length !== 0 ) {
                    lines.push('    ' + key + ': ' + label + ' ' +
                        added.join(', '));
                }
            };
            delta('commandsUnanswered', 'answers, and this does not:');
            delta('markersUnknown', 'names a marker this does not know:');
        }
        const staleDelta = (field, label) => {
            const added = stale[field]
                .filter(x => ((was.stale || {})[field] || []).includes(x) === false);
            if ( added.length !== 0 ) {
                lines.push('    not in the scripts read: ' + label + ' ' +
                    added.join(', ') + ', which this still ' +
                    (field === 'cookies' ? 'writes' : 'answers') +
                    ' - check their other assets before calling it a removal');
            }
        };
        if ( whole !== '' ) {
            staleDelta('commands', 'command');
            staleDelta('cookies', 'cookie');
        }
        if ( lines.length !== 0 ) {
            console.log('  what of it is ours:');
            for ( const line of lines ) { console.log(line); }
        }
    }

    await fs.writeFile(snapshotPath,
        JSON.stringify(after, null, 2) + '\n', 'utf8');
    console.log('');
    console.log(readCount + ' scripts read, ' + changedCount +
        ' changed; snapshot written - commit it, the diff is the record');
    return changedCount;
};

/******************************************************************************/

// curl, and not node's own fetch. Three of the seven opencmp tenants -
// mactechnews.de, shooter-bubble.com, brutto-netto-rechner.info - answer curl
// with a 200 every time and undici with ETIMEDOUT every time, so a scan built
// on fetch reports a third of a healthy family as unreachable and teaches
// whoever reads it to ignore the report. curl also brings redirects,
// compression and an address-family fallback for free.
//
// Twice, because one timeout is not a dead site.
const fetchPage = async url => {
    let last = 'unknown';
    for ( let attempt = 0; attempt < 2; attempt += 1 ) {
        if ( attempt !== 0 ) {
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
        try {
            const out = await run('curl', [
                '-sS', '-L', '--compressed',
                '--max-time', String(Math.round(TIMEOUT / 1000)),
                '-A', UA,
                '-H', 'accept-language: en',
                '-w', '\n%{http_code}',
                url,
            ]);
            const cut = out.lastIndexOf('\n');
            const status = Number(out.slice(cut + 1).trim());
            if ( status < 200 || status > 299 ) {
                // A status is the server talking: no point asking twice.
                return { unreachable: 'HTTP ' + status };
            }
            return { html: out.slice(0, cut) };
        } catch ( ex ) {
            last = String(ex.message || ex).trim().split('\n').pop();
        }
    }
    return { unreachable: last };
};

// Script tags a CMP has parked: a type the browser will not run, or a tag
// already carrying one of the family's own markers.
const parkedTags = (html, markers) => {
    const out = [];
    for ( const m of html.matchAll(/<script\b[^>]*>/gi) ) {
        const tag = m[0];
        const type = tag.match(/\btype\s*=\s*["']([^"']+)["']/i);
        const inert = type !== null &&
            /^(text\/plain|javascript\/blocked|text\/x-)/i.test(type[1]);
        const marked = [ ...markers ].some(name => tag.includes(name));
        if ( inert || marked ) { out.push(tag); }
    }
    return out;
};

const scanSite = async (family, url, facts) => {
    const page = await fetchPage(url);
    if ( page.unreachable !== undefined ) {
        return { findings: [ { kind: 'unreachable', family, url,
            detail: page.unreachable } ], urls: [] };
    }
    const html = page.html;
    const found = [];

    // 1. urls under the CMP's domains that no rule covers.
    //
    //    Taking every url on the page was the first cut, and it reported
    //    three trustarc findings that were all wrong: a <link rel=preconnect>
    //    to a bare host, a "do not sell" link, and xerox.it's
    //    preferences-mgr link, which arrived with its &amp; undecoded too.
    //    A $script rule has nothing to say about a link.
    //
    //    Requiring a literal <script src> instead was worse, and wrong in the
    //    dangerous direction: TrustArc's script url is /notice?domain=... with
    //    no .js on it, and nandos.co.uk and bolero.be both inject that tag
    //    from js, so both came back as no longer loading their CMP. A check
    //    that reports a healthy tenant as gone is how a report gets ignored.
    //
    //    So: every url under the family's domains, less the ones sitting in a
    //    link or a <link>, and less a bare host with no path of its own.
    const decode = text => text
        .replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"');
    const linked = new Set();
    for ( const m of html.matchAll(/<(?:a|link)\b[^>]*>/gi) ) {
        for ( const attr of m[0].matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi) ) {
            linked.add(decode(attr[1]));
        }
    }
    // A url is excluded for sitting in a link only if it is nowhere else: a
    // page that preloads its CMP script carries the same url in a <link> and
    // in the <script>, and excluding by url rather than by occurrence took
    // the script with the preload - three cookiebot tenants came back as no
    // longer loading it with their tag plainly in the html.
    const scripted = new Set();
    for ( const m of html.matchAll(/<(?:script|iframe)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi) ) {
        scripted.add(decode(m[1]));
    }
    const seen = new Set();
    let mentioned = 0;
    for ( const m of html.matchAll(/https?:\/\/[^\s"'<>()\\]+|\/\/[a-z0-9.-]+\/[^\s"'<>()\\]*/gi) ) {
        const raw0 = decode(m[0]);
        const raw = raw0.startsWith('//') ? 'https:' + raw0 : raw0;
        let parsed;
        try { parsed = new URL(raw); } catch ( ex ) { continue; }
        const host = parsed.hostname;
        const mine = [ ...facts.domains ].some(d =>
            host === d || host.endsWith('.' + d));
        if ( mine === false ) { continue; }
        // The CMP is on the page from here on, whatever happens to this url
        // below. The two questions are not the same one: a tenant whose only
        // url is a preconnect, with the tag built in js, is a tenant this
        // cannot check - not a tenant that dropped its CMP. Counting the
        // checkable urls for both called three live cookiebot tenants gone.
        mentioned += 1;
        // A preconnect or a bare mention of the host: nothing to redirect.
        if ( parsed.pathname === '' || parsed.pathname === '/' ) {
            if ( parsed.search === '' ) { continue; }
        }
        const clean = raw.replace(/[),;'"]+$/, '');
        const onlyLinked = (linked.has(clean) || linked.has(raw0)) &&
            scripted.has(clean) === false && scripted.has(raw0) === false;
        if ( onlyLinked ) { continue; }
        if ( seen.has(clean) ) { continue; }
        seen.add(clean);
        if ( facts.matchers.some(re => re.test(clean)) ) { continue; }
        found.push({ kind: 'uncovered endpoint', family, url, detail: clean });
    }
    if ( facts.domains.size === 0 ) {
        // Self-hosted: there is no vendor domain to find, so silence here
        // means nothing. Reported once per family in main, not per tenant.
    } else if ( mentioned === 0 ) {
        found.push({ kind: 'no longer loads it', family, url,
            detail: 'nothing under ' + [ ...facts.domains ].join(', ') });
    } else if ( seen.size === 0 ) {
        found.push({ kind: 'not checkable here', family, url,
            detail: 'only a preconnect or a link under ' +
                [ ...facts.domains ].join(', ') + ', tag built in js' });
    }

    // 2. data- attributes on parked tags that src/ never mentions.
    for ( const tag of parkedTags(html, facts.markers) ) {
        for ( const m of tag.matchAll(/\b(data-[a-z0-9-]+)/g) ) {
            if ( facts.markers.has(m[1]) ) { continue; }
            const mine = [ ...facts.prefixes ].some(p => m[1].startsWith(p));
            if ( mine === false ) { continue; }
            found.push({ kind: 'unknown marker', family, url, detail: m[1] });
        }
    }

    // 3. commands the page calls that src/ has no case for. Skipped where the
    //    family dispatches by method rather than by command, so that there is
    //    nothing to compare against and no false clean either.
    if ( facts.commands.size !== 0 ) {
        const calls = /(?:__tcfapi|__gpp|__uspapi|callApi)\s*\(\s*["']([a-zA-Z._]+)["']/g;
        for ( const m of html.matchAll(calls) ) {
            if ( facts.commands.has(m[1]) ) { continue; }
            found.push({ kind: 'unanswered command', family, url,
                detail: m[1] });
        }
    }

    // One line per distinct finding, not per occurrence.
    const unique = new Map();
    for ( const row of found ) {
        unique.set(row.kind + '\u0000' + row.detail, row);
    }
    // The urls go back too, covered ones included: those are the CMP's own
    // files, and --drift fetches them. Harvesting them here rather than
    // keeping a list of script urls by hand means a vendor that moves a path
    // is followed on the next run, with no edit.
    return { findings: [ ...unique.values() ], urls: [ ...seen ] };
};

/******************************************************************************/

const fingerprint = row => 'scan-' + createHash('sha256')
    .update([ row.family, row.kind, row.detail ].join('\u0000'))
    .digest('hex').slice(0, 16);

const openIssues = ( ) => {
    try {
        const out = execFileSync('gh',
            [ 'issue', 'list', '--state', 'open', '--limit', '200',
                '--json', 'number,title,body' ],
            { encoding: 'utf8', timeout: 60000 });
        return JSON.parse(out);
    } catch ( ex ) {
        console.log('could not list issues: ' + ex.message);
        return null;
    }
};

const issueText = (row, sites) => {
    const id = fingerprint(row);
    const title = '[' + row.family + '] ' + row.kind + ': ' + row.detail;
    const body = [
        'Found by `node tools/scan.mjs`, which reads the html of the tenants',
        'in `tools/sites.json`.',
        '',
        '| | |',
        '| --- | --- |',
        '| family | `' + row.family + '` |',
        '| finding | ' + row.kind + ' |',
        '| detail | `' + row.detail + '` |',
        '| seen on | ' + sites.map(s => '`' + s + '`').join(', ') + ' |',
        '',
        'What it means, and what it does not:',
        '',
        kindNote(row.kind),
        '',
        'Nothing here is verified against the vendor\'s own script - that is',
        'the next step, not this report. Confirm it before changing a',
        'resource, and remember a resource that does *less* than the script it',
        'replaces needs field evidence first.',
        '',
        '<!-- ' + id + ' -->',
    ].join('\n');
    return { title, body };
};

const fileIssue = (row, sites) => {
    const { title, body } = issueText(row, sites);
    execFileSync('gh', [ 'issue', 'create', '--title', title, '--body', body ],
        { encoding: 'utf8', timeout: 60000,
            stdio: [ 'ignore', 'inherit', 'inherit' ] });
};

const kindNote = kind => {
    if ( kind === 'uncovered endpoint' ) {
        return 'A url under the CMP\'s own domain that no rule in this\n' +
            'family\'s filter file matches. Either the vendor added a path, or\n' +
            'the url is one this family deliberately leaves to the block\n' +
            'lists - check the filter file\'s own notes before adding a rule.';
    }
    if ( kind === 'unknown marker' ) {
        return 'A `data-` attribute on a parked script tag that this family\'s\n' +
            '`src/` never mentions. It may be a marker the CMP frees a tag on,\n' +
            'which would mean the resource is parking something theirs would\n' +
            'free, or it may be the site\'s own attribute and nothing to do.';
    }
    if ( kind === 'unanswered command' ) {
        return 'The page calls this command on the CMP\'s api and this\n' +
            'family\'s `src/` has no `case` for it, so it is refused. Check\n' +
            'what the vendor\'s own script answers before adding it: matching\n' +
            'their refusal is right where they refuse it too.';
    }
    return 'See the scan output.';
};

/******************************************************************************/

const main = async ( ) => {
    const argv = process.argv.slice(2);
    const post = argv.includes('--issue');
    const preview = argv.includes('--preview');
    const wanted = argv.filter(a => a.startsWith('--') === false);
    const sites = JSON.parse(await fs.readFile(
        path.join(root, 'tools', 'sites.json'), 'utf8'));

    const families = Object.keys(sites)
        .filter(name => name.startsWith('_') === false)
        .filter(name => wanted.length === 0 || wanted.includes(name));
    if ( families.length === 0 ) {
        console.log('no family to scan; sites.json names: ' +
            Object.keys(sites).filter(n => !n.startsWith('_')).join(', '));
        return 1;
    }

    const findings = [];
    const vendorUrls = [];
    const factsFor = new Map();
    const blind = [];
    let scanned = 0;
    for ( const family of families ) {
        const facts = await familyFacts(family);
        factsFor.set(family, facts);
        const urls = sites[family];
        console.log('# ' + family + ' - ' + urls.length + ' tenants, ' +
            facts.rules.length + ' rules, ' + facts.markers.size +
            ' markers, ' + facts.commands.size + ' commands, ' +
            facts.cookies.size + ' cookies');
        // Say what cannot be checked. A check that silently does nothing
        // reads as a clean family, and nine of them did: the command set is
        // grepped out of src/, so a family whose api is methods rather than
        // commands has nothing to compare and must say so here.
        if ( facts.commands.size === 0 ) {
            blind.push(family + ': no command set derived, command check ' +
                'skipped');
        }
        if ( facts.domains.size === 0 ) {
            blind.push(family + ': no vendor domain in filters/' + family +
                '.txt - a self-hosted CMP, so endpoint coverage and the ' +
                '"no longer loads it" check are both skipped');
        }
        if ( facts.cookies.size === 0 ) {
            blind.push(family + ': no cookie names derived, so a renamed ' +
                'cookie would not show under --drift');
        }
        for ( let i = 0; i < urls.length; i += PARALLEL ) {
            const batch = urls.slice(i, i + PARALLEL);
            const results = await Promise.all(
                batch.map(url => scanSite(family, url, facts)));
            for ( const result of results ) {
                findings.push(...result.findings);
                for ( const found of result.urls ) {
                    vendorUrls.push({ family, url: found });
                }
            }
            scanned += batch.length;
        }
    }

    // Group identical findings across tenants: one line, the sites listed.
    const grouped = new Map();
    for ( const row of findings ) {
        const key = [ row.family, row.kind, row.detail ].join('\u0000');
        if ( grouped.has(key) === false ) {
            grouped.set(key, { ...row, sites: [] });
        }
        grouped.get(key).sites.push(row.url);
    }

    const order = [ 'unknown marker', 'unanswered command',
        'uncovered endpoint', 'no longer loads it', 'not checkable here',
        'unreachable' ];
    const rows = [ ...grouped.values() ].sort((a, b) =>
        order.indexOf(a.kind) - order.indexOf(b.kind) ||
        a.family.localeCompare(b.family));

    console.log('');
    for ( const kind of order ) {
        const mine = rows.filter(row => row.kind === kind);
        if ( mine.length === 0 ) { continue; }
        console.log(kind + ':');
        for ( const row of mine ) {
            console.log('  ' + row.family.padEnd(14) + row.detail +
                '  (' + row.sites.length + ' site' +
                (row.sites.length === 1 ? '' : 's') + ')');
        }
        console.log('');
    }
    if ( blind.length !== 0 ) {
        console.log('not checked at all:');
        for ( const line of blind ) { console.log('  ' + line); }
        console.log('');
    }

    const quiet = new Set([
        'unreachable', 'no longer loads it', 'not checkable here' ]);
    const actionable = rows.filter(row => quiet.has(row.kind) === false);
    const unreachable = new Set();
    for ( const row of rows.filter(r => r.kind === 'unreachable') ) {
        for ( const site of row.sites ) { unreachable.add(site); }
    }
    console.log(scanned + ' tenants scanned, ' + actionable.length +
        ' to look at, ' + unreachable.size + ' unreachable' +
        (unreachable.size === 0 ? '' : ' (' + [ ...unreachable ].join(', ') + ')'));

    if ( argv.includes('--drift') ) {
        console.log('');
        console.log('# their own scripts, against tools/snapshot.json');
        await drift(vendorUrls, factsFor,
            path.join(root, 'tools', 'snapshot.json'));
        return 0;
    }

    // What --issue would put on GitHub, without putting it there. Filing is
    // the one thing here that cannot be taken back, so it can be read first.
    if ( preview ) {
        for ( const row of actionable ) {
            const { title, body } = issueText(row, row.sites);
            console.log('--- would file ' + '-'.repeat(52));
            console.log(title);
            console.log('');
            console.log(body);
            console.log('');
        }
        return 0;
    }

    if ( post === false ) {
        if ( actionable.length !== 0 ) {
            console.log('');
            console.log('run again with --preview to read what would be ' +
                'filed, or --issue to file it');
        }
        return 0;
    }

    // Only the actionable kinds are ever filed. An unreachable site and a
    // page that stopped loading its CMP are for a human to read, not for an
    // issue that will be reopened every run.
    const existing = openIssues();
    if ( existing === null ) { return 1; }
    console.log('');
    for ( const row of actionable ) {
        const id = fingerprint(row);
        const already = existing.find(issue =>
            (issue.body || '').includes(id));
        if ( already !== undefined ) {
            console.log('already open as #' + already.number + ': ' +
                row.kind + ' ' + row.detail);
            continue;
        }
        fileIssue(row, row.sites);
    }
    return 0;
};

process.exitCode = await main();
