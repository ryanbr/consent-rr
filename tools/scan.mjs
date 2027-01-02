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
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { toRegExp } from './lib/rules.mjs';

const root = path.join(import.meta.dirname, '..');

// Recorded by tools/boot.mjs. Absent is survivable - the text derivation still
// runs and the blind list says so - because this is an addition to the facts
// and not the whole of them.
let observed = {};
try {
    observed = JSON.parse(await fs.readFile(
        path.join(root, 'tools/cookies.json'), 'utf8'));
} catch ( ex ) {
}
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
// Domains a CMP shares with the publisher's own assets, so "every url here
// should be matched by a rule" is false of them. rcs is served off
// corriereobjects.it, which also carries corriere.it's scripts, components and
// its thumbor image urls - which have no extension to recognise them by, so no
// url-shape rule can tell them from a script. 118 of 137 findings over 96
// tenants were that one family's front-page images. Endpoint coverage is
// skipped for these; markers, commands and --drift still run.
const SHARED_ASSET_DOMAINS = new Map([
    [ 'corriereobjects.it', 'RCS serves the CMP and corriere.it\'s own assets' ],
    [ 'gazzettaobjects.it', 'the same, for gazzetta.it' ],
    // The group's CDN: their images, ad tracking and anti-adblock script, as
    // well as the CMP under /rcs_iabtfc2/. Issues #7 to #14 were all this.
    [ 'rcsobjects.it', 'the same, for the group\'s other titles' ],
    // AMP's whole runtime: every component a page uses comes off it, and
    // amp-consent is one of them. Two tenants gave sixteen findings.
    [ 'cdn.ampproject.org', 'the AMP runtime and all its components, of ' +
        'which amp-consent is one' ],
]);

// A tag manager that adds the CMP's file from its own code. edf.fr, mgen.fr
// and amundi-ee.com name only cdn.tagcommander.com/<id>/tc_*.js, which then
// tC.script.add()s the privacy_v2_N.js banner - so drift reads the container,
// from a <script src> only, and the asset follow takes the banner urls out of
// it. No banner a tenant page names carries __tcfapi's ping; edf's container
// and the banners it adds do. One counts as the CMP being on the page, so a
// container that names no banner is said by --drift: TagCommander is a tag
// manager of its own, kept by a site that drops the banner. The endpoint
// checks stay on the CMP's own domains.
const CONTAINER_HOSTS = new Map([
    [ 'trustcommander', [ 'cdn.tagcommander.com' ] ],
]);
// Tenant pages whose only sign of the CMP was a container, by page.
const containerOnly = new Map();

const NOT_COMMANDS = new Set([
    'string', 'number', 'boolean', 'object', 'function', 'undefined', 'symbol',
    'type', 'name', 'value', 'id', 'true', 'false', 'null', 'src', 'href',
]);

// toRegExp and SEPARATOR now live in tools/lib/rules.mjs, shared with
// tools/live.mjs - which has to decide "would this request be redirected"
// exactly as the scan does. Two parsers meant to agree is a drift waiting to
// happen, and this repo has already paid once for a rule nobody had parsed.

// Somebody else's domain, which the CMP only has a name under. Reducing one
// of these to its last two labels would hand the family the whole of it:
// fundingchoices is served from fundingchoicesmessages.google.com, and
// google.com would make every google url on any page the family's vendor url -
// an uncovered endpoint each, and a page mentioning none of them "no longer
// loads it". ampproject.org is the same shape, its cdn serving every AMP page
// there is rather than a consent tool. Both keep their full host instead.
// Nothing else in filters/ reduces to a domain the vendor does not own:
// truste.com, sp-prod.net, privacy-mgmt.com, privacy-center.org and
// ziffstatic.com are all theirs, and corriereobjects.it is a shared asset
// domain handled on its own further down. united-internet-media.de is the
// vendor's own, but also a site of theirs that uimconsent is used on: reduced,
// every link on its own pages read as a CMP url, so its dl. host is kept.
// The Le Monde group's CMP is the same shape six times over, each title's own
// cmp. host, so those keep theirs too.
const SHARED_REGISTRABLE = new Set([ 'google.com', 'ampproject.org',
    'united-internet-media.de', 'lemonde.fr', 'telerama.fr',
    'courrierinternational.com', 'lavie.fr', 'nouvelobs.com',
    'huffingtonpost.fr' ]);

// The CMP's own domains, taken off the || rules: the last two labels, so a
// rule on consent.truste.com claims truste.com and a url on any host under it
// is the vendor's to answer for.
const domainOf = pattern => {
    if ( pattern.startsWith('||') === false ) { return null; }
    const host = pattern.slice(2).split(/[/^$*]/)[0];
    const labels = host.split('.').filter(Boolean);
    if ( labels.length < 2 ) { return null; }
    const reduced = labels.slice(-2).join('.');
    return SHARED_REGISTRABLE.has(reduced) ? host : reduced;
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
    if ( rules.length === 0 ) {
        // No filters/<family>.txt, which is every family in extra/. Their rules
        // are written in the resource's own comments, and each family's suite
        // already parses them back out the same way, so this is not a second
        // source of truth - it is the only one those families have.
        try {
            const text = await fs.readFile(
                path.join(root, 'extra', family + '.js'), 'utf8');
            for ( const line of text.split('\n') ) {
                const rule = line.replace(/^\/\/\s*/, '').trim();
                if ( rule.startsWith('||') === false ) { continue; }
                rules.push(rule.replace(/^"|"$/g, ''));
            }
        } catch ( ex ) {
        }
    }
    const markers = new Set();
    const stems = new Set();
    const commands = new Set();
    const cookies = new Set();
    // Every quoted name in src/: a marker built from a stem and a suffix -
    // clickio's 'clickio-cmp-' + 'purpose-consent', read through dataset -
    // never appears whole, and #5 was one.
    const quoted = new Set();
    const documented = new Set();
    const read = async (dir, only) => {
        let files = [];
        try { files = await fs.readdir(dir); } catch ( ex ) { return; }
        for ( const file of files ) {
            if ( file.endsWith('.js') === false ) { continue; }
            // extra/ is one file per family in a shared directory, so reading
            // the whole directory would hand every family every other family's
            // markers.
            if ( only !== undefined && file !== only ) { continue; }
            const text = await fs.readFile(path.join(dir, file), 'utf8');
            for ( const m of text.matchAll(/'([a-z0-9]+(?:-[a-z0-9]+)+)'/g) ) {
                quoted.add(m[1]);
            }
            // Lowercased: an attribute name is case-blind in HTML, and
            // onetrust's data-dLayer-name read as a bare data-d, a prefix
            // that made every data-d* of theirs (data-dnt, ...) a marker
            // this did not know. Theirs are lowercased the same way.
            for ( const m of text.toLowerCase().matchAll(/data-[a-z0-9-]*/g) ) {
                // A bare "data-" is prose - docs say "its data- attributes" -
                // and a name ending in a hyphen is a stem, like trustarc's
                // data-ta-. Neither is an attribute, and taking them for one
                // makes "data-" a prefix that matches every attribute on the
                // page and makes any tag containing the word look parked.
                if ( m[0] === 'data-' ) { continue; }
                if ( m[0].endsWith('-') ) { stems.add(m[0]); continue; }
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
            // A SINGLE NAME IS THE COMMON SHAPE, and reading only the arrays
            // above left 30 of the 37 families with no cookie names at all -
            // so a renamed cookie, which is how a refusal record stops being
            // read and a banner comes back, was invisible in nearly all of
            // them. cookiebot writes doc.cookie = COOKIE + '=' with
            // const COOKIE = 'CookieConsent'; ketch and osano use KEY,
            // sourcepoint LEGACY_RECORD and RECORD_KEY, civic CC_COOKIE and
            // TC_COOKIE. The identifier has to carry COOKIE, KEY or RECORD:
            // matching NAME as well took SECTION_NAME = 'tcfeuv2' and 'usnat',
            // which are GPP section names and not stored anywhere.
            // The leading run of capitals is optional on purpose: requiring one
            // meant a bare `const COOKIE = 'CookieConsent'` never matched,
            // which is cookiebot, ketch and osano - the very shape this was
            // written for. Caught by deleting tools/cookies.json and finding
            // cookiebot back at no cookie names.
            for ( const m of text.matchAll(
                /const [A-Z_]*(?:COOKIE|KEY|RECORD)[A-Z_]*\s*=\s*'([a-zA-Z0-9_.-]{2,60})'/g) )
            {
                cookies.add(m[1]);
            }
        }
    };
    await read(path.join(root, 'src', family));
    await read(path.join(root, 'src', family, 'lib'));
    await read(path.join(root, 'extra'), family + '.js');
    // And what it is built from in another family's lib/: zdconsent carries
    // onetrust's core, gpp and tcf, and read without them it answered three
    // commands, so the drift listed ping, hasSection, getField and the rest
    // as theirs alone - standing on the list, a real change to any of them
    // could not show. shared/ is left out: it answers no command.
    const own = path.join(root, 'src', family);
    const borrowed = new Set();
    for ( const dir of [ own, path.join(own, 'lib') ] ) {
        let files = [];
        try { files = await fs.readdir(dir); } catch ( ex ) { continue; }
        for ( const file of files.filter(name => name.endsWith('.js')) ) {
            const text = await fs.readFile(path.join(dir, file), 'utf8');
            for ( const m of text.matchAll(/@include\s+(\S+)/g) ) {
                const target = path.resolve(dir, m[1]);
                const other = path.relative(path.join(root, 'src'), target).split(path.sep);
                if ( other.length !== 3 || other[1] !== 'lib' ) { continue; }
                if ( other[0] === family || other[0] === 'shared' ) { continue; }
                borrowed.add(target);
            }
        }
    }
    for ( const target of borrowed ) {
        await read(path.dirname(target), path.basename(target));
    }
    // The docs count as naming a marker too: a family that deliberately
    // ignores one records it there rather than in code, and adding the line
    // is what retires the finding.
    try {
        const text = await fs.readFile(
            path.join(root, 'docs', family + '.md'), 'utf8');
        for ( const m of text.toLowerCase().matchAll(/data-[a-z0-9-]*/g) ) {
            if ( m[0] === 'data-' ) { continue; }
            if ( m[0].endsWith('-') ) { stems.add(m[0]); continue; }
            markers.add(m[0]);
        }
        // And a command: one the docs name in backticks has been looked at,
        // and declining it is recorded there - clickio's displayConsentUi,
        // #6, which theirs does not answer either.
        for ( const m of text.matchAll(/`([a-zA-Z][a-zA-Z._]+)`/g) ) {
            if ( NOT_COMMANDS.has(m[1]) ) { continue; }
            documented.add(m[1]);
        }
    } catch ( ex ) {
    }
    // The path part of each rule, for spotting the same file served
    // FIRST-PARTY. fcn.de and nn.de load consentmanager from /delivery/cmp.php
    // on their own domain, which ||consentmanager.net/delivery/cmp.php cannot
    // match, so our resource never loads there at all - a real gap that read
    // as "no longer loads it" until this existed.
    const paths = new Set();
    for ( const rule of rules ) {
        const dollar = rule.indexOf('$');
        let body = dollar === -1 ? rule : rule.slice(0, dollar);
        if ( body.startsWith('||') ) {
            const slash = body.indexOf('/', 2);
            body = slash === -1 ? '' : body.slice(slash);
        }
        if ( body.startsWith('/') === false ) { continue; }
        // A path worth matching by itself: a file with an extension.
        if ( /\/[a-z0-9_.-]+\.[a-z0-9]{2,5}$/i.test(body) === false ) { continue; }
        paths.add(body);
    }
    // WHAT THE RESOURCE ACTUALLY WROTE beats what its text looks like it
    // writes. tools/cookies.json is recorded by tools/boot.mjs, which boots
    // each resource and watches the cookie and storage setters, so these names
    // are observed. Reading them out of src/ reached 15 families; this reaches
    // 22, onetrust, usercentrics, complianz and cookielawinfo among them -
    // exactly the ones whose names sit in the text beside event names that no
    // pattern can tell apart. The two are unioned rather than swapped: a
    // family that writes nothing against a bare page still has whatever its
    // constants name.
    const booted = observed[family];
    if ( booted !== undefined ) {
        for ( const name of booted.cookies ) { cookies.add(name); }
        for ( const name of booted.storage ) { cookies.add(name); }
    }
    return {
        rules,
        paths,
        matchers: rules.map(toRegExp),
        domains: new Set(rules.map(domainOf).filter(Boolean)),
        markers,
        // A marker is only this family's business if it shares a prefix with
        // one the family already names - data-cmp-, data-ta-, data-consent-.
        // Without this every attribute a site invents for itself is a
        // finding, and serienjunkies.de's data-idbraze-conf was one.
        prefixes: new Set([ ...stems, ...[ ...markers ].map(name => {
            const parts = name.split('-');
            return parts.length > 2
                ? parts.slice(0, 2).join('-') + '-'
                : name;
        }) ].filter(prefix => prefix !== 'data-')),
        commands,
        documented,
        quoted,
        stems,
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
// Backticks too: a newer minifier writes plain strings as template literals,
// and pubtech's builds went over to `getTCData` - read as a command theirs no
// longer named, which a filing run would have put in an issue.
const quoted = (text, token) =>
    text.includes("'" + token + "'") || text.includes('"' + token + '"') ||
    text.includes('`' + token + '`');

// Builds kept per script. Twelve is a quarter of weekly runs, long enough for
// a set of edges to show itself as a set and short enough that the snapshot
// stays a file a person can read.
const HISTORY_KEPT = 12;

// Assets followed out of one family's scripts. WHY THIS EXISTS: what a tenant's
// html names is often only a loader, and the code that decides consent is a
// fetch deeper - cookiefirst's named file is 6370 bytes and holds the url of
// the banner bundle that does the work, ketch's is a 22017-byte boot config,
// trustarc's answered 50. Hashing the loader says a CMP has not changed when
// its whole implementation has. Six is enough for the shapes seen: cookiefirst
// names four, most families name none because their script IS the bundle -
// osano ships 342427 bytes of it.
const FOLLOW_PER_FAMILY = 6;
// Except where a tenant's container names a banner per site: edf's lists 16,
// and the seven containers read in December named 30 between them - six were
// spent on one customer's near-identical banners before edf's were reached.
const FOLLOW_FOR = new Map([ [ 'trustcommander', 40 ] ]);

// Only within the family's own vendor domains. Following every .js a CMP
// mentions walks straight into googletagmanager, jsdelivr and the tenant's own
// bundle, none of which is this CMP changing.
// Not a .js that is only the start of a source map's name: termly's bundle
// ends with a sourceMappingURL of resource-blocker/support/embed.min.js.map,
// and the embed.min.js inside it, a file nobody serves, was read every run as
// a 404.
const assetsIn = (text, domains) => {
    const out = new Set();
    const pattern =
        /(?:https?:)?\/\/[a-z0-9.-]+\/[a-zA-Z0-9._\/?=&%~+-]*?\.js\b(?!\.map)/gi;
    for ( const m of text.matchAll(pattern) ) {
        const href = m[0].startsWith('//') ? 'https:' + m[0] : m[0];
        let host = '';
        try { host = new URL(href).hostname; } catch ( ex ) { continue; }
        const mine = [ ...domains ].some(
            d => host === d || host.endsWith('.' + d));
        if ( mine === false ) { continue; }
        out.add(href);
    }
    return out;
};

// A path rule can carry a wildcard, and a literal endsWith can never match one.
// complianz's two rules are /wp-content/plugins/*/complianz.min.js and
// /wp-content/plugins/*/pro/tcf/build/index.js, and the file every tenant
// actually loads is /wp-content/plugins/complianz-gdpr/cookiebanner/js/
// complianz.min.js - covered by the rule, since * spans slashes, and invisible
// to the check that was meant to recognise it. That is why the three
// self-hosted families reached --drift with nothing: not one of their urls was
// ever recognised as theirs.
const pathEndsWith = (pathname, pattern) => {
    if ( pattern.includes('*') === false ) {
        return pathname.endsWith(pattern);
    }
    const parts = pattern.split('*')
        .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(parts.join('[^?#]*') + '$').test(pathname);
};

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
    // Their bundle's IAB library answers these two, and its only caller of
    // either is their WebView connector, for a CMP inside a mobile app, which
    // this replaces; their dev tools and gcm debugger ask only getTCData and
    // the listener calls, and no page of the eleven tenants calls either.
    [ 'pubtech getInAppTCData', 'answered by their library, called only by ' +
        'their own in-app connector; no page calls it' ],
    [ 'pubtech getVendorList', 'answered by their library, called by nothing ' +
        'on a page; answering means the whole vendor list' ],
    [ 'pubtech setGdprApplies', 'their stub answers it and their loaded core ' +
        'calls back (null, false) for it, as this does' ],
    [ 'opencmp setGdprApplies', 'their stub answers it and their core has no ' +
        'reference to it at all; this stands in for the loaded core, so ' +
        'refusing it matches the page\'s end state' ],
    // A BANNER BUNDLE IS FULL OF SELECTORS FOR ITS OWN BANNER, which is what
    // following a loader down to the bundle brings into view. These are hooks
    // into markup the CMP renders itself, not attributes it parks a tenant's
    // scripts with, and a stub that shows no banner never meets them. The
    // parking attribute is the one to care about and we already answer it:
    // cookieyes parks with data-cky-src, cookiefirst with
    // data-cookiefirst-categories.
    [ 'cookieyes data-cky-tag', 'their banner\'s own dom hooks - it queries ' +
        '[data-cky-tag="audit-table"] and [data-cky-tag=x] p:last-child to ' +
        'build the notice it renders. data-cky-src is the parking attribute ' +
        'and src/cookieyes answers it' ],
    ...[ 'widget', 'bg-color', 'accent-color', 'accent-bg-color',
        'outline-accent-color', 'button' ].map(name => [
        'cookiefirst data-cookiefirst-' + name,
        'styling and structure on their own widget, read by the banner bundle ' +
            'this follows down to; nothing parks a tenant script with it',
    ]),
    // ON TENANT PAGES TOO, from 2026-12-30: a marker by family and name, an
    // endpoint by family and url prefix. These were in the baseline from the
    // day it was seeded and so were never filed or read, until they were.
    ...[ 'cdid', 'host', 'cdn', 'codesrc', 'preview' ].map(name => [
        'consentmanager data-cmp-' + name,
        'a setting on their loader tag, which semiautomatic.min.js reads ' +
            'through cmp_setParam into cmp_host, cmp_cdn and the rest; the ' +
            'loader is what this replaces, so there is nothing left to set',
    ]),
    [ 'consentmanager data-cmp-vendor', 'their core\'s per-vendor gate on a ' +
        'parked tag; reject frees nothing and unblock frees by data-cmp-done ' +
        'alone, as their bundle does, so neither needs the id' ],
    ...[ 'vendor', 'custom-vendor' ].map(name => [
        'opencmp data-cmp-' + name,
        'their core frees a parked tag when this vendor is consented; on a ' +
            'refusal theirs keeps it parked and so does this - docs/opencmp.md, ' +
            'Parked tags stay parked',
    ]),
    [ 'zdconsent https://cdn.ziffstatic.com/pg/', 'Ziff\'s Pogo ad config, ' +
        'one per site: a client of zdconsent - it reads optins, gdprApplies ' +
        'and the rest, all of which this answers - not a file of the CMP' ],
    [ 'sourcepoint https://wrapper-api.sp-prod.net/tcfv2', 'the wrapper\'s own ' +
        'api; the wrapper is what the redirect replaces, so nothing calls it' ],
    ...[ 'huffingtonpost.fr', 'lavie.fr', 'lemonde.fr', 'telerama.fr' ].map(host => [
        'lmdconsent https://cmp.' + host + '/js/tcfv2-stub.min.js',
        'the standard IAB stub, queueing __tcfapi calls until their CMP ' +
            'loads; this stands in for the CMP and answers what it queued',
    ]),
    [ 'transcend https://transcend-cdn.com/cm/*/airgap.js', 'airgap.js, their engine: ' +
        'this stands in for ui.js and records the refusal through airgap\'s ' +
        'own api, leaving the engine to enforce it - docs/transcend.md' ],
    [ 'usercentrics https://privacy-proxy.usercentrics.eu/*/uc-block.bundle.js', 'uc-block, ' +
        'their blocker: it reads the choice from ucData in storage, which this ' +
        'writes, and blocks every provider not consented - ' +
        'docs/usercentrics.md' ],
    [ 'appconsent https://cdn.appconsent.io/loader', 'loader.js and ' +
        'loader-clear.js only append a core bundle, which the redirect ' +
        'replaces - docs/appconsent.md' ],
    [ 'consentmanager https://cdn.consentmanager.net/delivery/autoblocking/',
        'their blocker and loader in one per-site file; it inserts ' +
        'delivery/cmp.php, which the redirect replaces - ' +
        'docs/consentmanager.md' ],
    [ 'inmobi https://cmp.inmobi.com/choice/', 'choice.js, their per-site ' +
        'loader, left alone on purpose: it hands the tenant\'s config to ' +
        'cmp2.js, which is what the redirect replaces - docs/inmobi.md' ],
    [ 'iubenda https://cdn.iubenda.com/cookie_solution/empty.html', 'the ' +
        'blank page their blocker puts in a parked iframe until consent' ],
    [ 'iubenda https://cs.iubenda.com/sync/', 'settled in #3: the same ' +
        'bytes for every tenant, it makes no request and writes consent mode ' +
        'from the stored record, which this refuses - left alone, as the ' +
        'docs say' ],
    [ 'iubenda https://cdn.iubenda.com/cons/', 'their consent database for ' +
        'forms: it logs a submitted form, and never reads the banner\'s state' ],
    [ 'ketch https://cdn.ketchjs.com/plugins/v1/', 'their tcf and gpp stubs, ' +
        'left to run on purpose: this answers through their caches and tells ' +
        'the listeners they register - docs/ketch.md' ],
    [ 'ketch https://global.ketchcdn.com/web/v3/config/', 'the prefix of the ' +
        'boot.js url a page builds round its org, which ketchcdn.com/web/*/config/' +
        '*/boot.js redirects' ],
    [ 'onetrust https://cdn.cookielaw.org/opt-out/otCCPAiab.js', 'their CCPA ' +
        'tag, left to run: it reads OnetrustActiveGroups, which this sets, and ' +
        'writes the opt-out - docs/onetrust.md' ],
    [ 'onetrust data-document-language', 'on their stub tag, it only picks the ' +
        'banner\'s language from the page\'s, and no banner is shown' ],
    [ 'webtoffee data-cli-category', 'on a tag their blocker parked as ' +
        'text/plain: their insertScript decides by data-cli-script-type, as ' +
        'this does, and never reads it' ],
]);

// An endpoint settled by url prefix, under its family; a * stands for one
// path segment, for a tenant id in the middle of a path.
// Vendor urls a tenant's page names that are not files, kept out of drift:
// the tenant scan hands it every vendor url it sees, and these answer 404 to
// a plain GET every run. Host and path, as drift keys them. Sourcepoint's is
// the wrapper's api origin, set in the page's _sp_ config; DECIDED above says
// why it is no finding.
const NOT_FILES = new Set([ 'wrapper-api.sp-prod.net/tcfv2' ]);

// A RESOURCE OF OURS THAT NO WATCHED FILE STANDS BEHIND. Each redirect=
// resource stands in for a vendor file; if none of the rules naming it
// matches a url this watches or pins, that file can change and nothing here
// would say - pdprivacy went unread that way. Per resource and not per rule:
// most rules are another build of a file that is watched (amp's .mjs, a
// cookiebot.eu mirror, inmobi's polyfilled copy), and forty such lines a week
// would be read by nobody. Said, not filed: most need a path found first.
// Rules to noop* are left out - an empty stand-in has nothing to keep in
// step. jsDelivr's wp/plugins mirror carries a trunk/ or tags/<v>/ step the
// plugin's own path has not, and a versioned pin's from page is read too.
// A versioned pin names its version through one source, from and pick, or
// through sources, tried in order.
const sourcesOf = entry => Array.isArray(entry.sources) ? entry.sources
    : [ { from: entry.from, pick: entry.pick } ];

// Dotted numbers, highest first: 202701.1.0 before 202612.1.1. Only for a
// pin that asks for newest, whose sources number their versions alike.
const newerFirst = (a, b) => {
    const x = a.split('.').map(Number);
    const y = b.split('.').map(Number);
    for ( let i = 0; i < Math.max(x.length, y.length); i++ ) {
        const d = (y[i] || 0) - (x[i] || 0);
        if ( d !== 0 ) { return d; }
    }
    return 0;
};

const unwatched = async factsFor => {
    const urls = [];
    try {
        const snap = JSON.parse(await fs.readFile(
            path.join(root, 'tools', 'snapshot.json'), 'utf8'));
        for ( const [ family, entry ] of Object.entries(snap) ) {
            if ( family.startsWith('_') ) { continue; }
            for ( const script of Object.values(entry.scripts || {}) ) { urls.push(script.url); }
        }
        const pins = JSON.parse(await fs.readFile(
            path.join(root, 'tools', 'scripts.json'), 'utf8'));
        for ( const list of Object.values(pins) ) {
            if ( Array.isArray(list) === false ) { continue; }
            for ( const pin of list ) {
                if ( typeof pin === 'string' ) { urls.push(pin); continue; }
                for ( const source of sourcesOf(pin) ) { urls.push(source.from); }
            }
        }
    } catch ( ex ) {
        return;
    }
    const seen = urls.map(u => u.replace(
        /^(https:\/\/cdn\.jsdelivr\.net\/wp\/plugins\/[^/]+)\/(?:trunk|tags\/[^/]+)\//, '$1/'));
    const resources = new Map();
    for ( const family of [ ...factsFor.keys() ].sort() ) {
        let text = '';
        try {
            text = await fs.readFile(path.join(root, 'filters', family + '.txt'), 'utf8');
        } catch ( ex ) {
            continue;
        }
        for ( const line of text.split('\n') ) {
            const rule = line.trim();
            if ( rule === '' || rule.startsWith('!') || rule.startsWith('@@') ) { continue; }
            const redirect = /[$,]redirect(?:-rule)?=([\w.-]+)/.exec(rule);
            if ( redirect === null || redirect[1].startsWith('noop') ) { continue; }
            const pattern = rule.slice(0, rule.indexOf('$'));
            let re;
            try { re = toRegExp(pattern); } catch ( ex ) { continue; }
            const name = redirect[1];
            if ( resources.has(name) === false ) { resources.set(name, { family, read: false, rules: [] }); }
            const entry = resources.get(name);
            entry.rules.push(pattern);
            if ( seen.some(u => re.test(u)) ) { entry.read = true; }
        }
    }
    const out = [ ...resources ].filter(([ , entry ]) => entry.read === false);
    if ( out.length === 0 ) { return; }
    console.log('');
    console.log('resources no watched file stands behind - pin one in ' +
        'tools/scripts.json, or name a tenant that loads it:');
    for ( const [ name, entry ] of out ) {
        console.log('  ' + entry.family + ' ' + name + ': ' + entry.rules.length +
            ' rule' + (entry.rules.length === 1 ? '' : 's') + ', none read - ' +
            entry.rules.slice(0, 2).join(', ') + (entry.rules.length > 2 ? ', ...' : ''));
    }
};

const decidedUrl = (family, u) => [ ...DECIDED.keys() ].some(key => {
    if ( key.startsWith(family + ' http') === false ) { return false; }
    const prefix = key.slice(family.length + 1);
    return new RegExp('^' + prefix.split('*').map(part =>
        part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/?#]+')).test(u);
});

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
    const add = (family, url, named) => {
        let parsed;
        try { parsed = new URL(named || url); } catch ( ex ) { return; }
        const key = parsed.hostname + parsed.pathname;
        if ( NOT_FILES.has(key) ) { return; }
        if ( byFamily.has(family) === false ) { byFamily.set(family, new Map()); }
        if ( byFamily.get(family).has(key) === false ) {
            byFamily.get(family).set(key, url);
        }
    };
    for ( const { family, url } of vendorUrls ) { add(family, url); }
    const lostVersions = [];
    for ( const family of factsFor.keys() ) {
        for ( const entry of extra[family] || [] ) {
            if ( typeof entry === 'string' ) { add(family, entry); continue; }
            // A VERSIONED FILE IS READ THROUGH WHAT NAMES ITS VERSION. A
            // release goes to a new path and the old one stays served, so a
            // pinned url is read every week and never moves again. OneTrust's
            // stub takes the path from a site's config ("Version"), Didomi's
            // loader from a hash it carries; neither writes the url out
            // whole, which is why the asset follow below cannot find them.
            // Said when the pick stops matching, or the watch would end
            // without a word.
            // Sources in order, the first that names a version wins: a
            // second one keeps a release followed while the first is broken.
            // With newest, every source is read and the highest version
            // taken - onetrust's changelog can trail the config of a
            // customer already on a release - and a version is taken only
            // once its first file is served, newest first, since a version
            // can be named before its files exist. Falling back is said, not
            // filed; all failing is as one failing was.
            let version = null;
            const failed = [];
            const found = [];
            for ( const source of sourcesOf(entry) ) {
                let m = null;
                const page = await fetchPage(source.from);
                let why = page.unreachable;
                if ( page.html !== undefined ) {
                    // A bad pattern is this entry's problem, not every family's.
                    try { m = new RegExp(source.pick).exec(page.html); }
                    catch ( ex ) { why = 'bad pick: ' + ex.message; }
                    // No group, no version: the url would carry "undefined".
                    if ( m !== null && m[1] === undefined ) { m = null; why = 'bad pick: no group'; }
                    if ( m === null && why === undefined ) { why = 'no match for ' + source.pick; }
                }
                if ( m !== null ) {
                    found.push(m[1]);
                    if ( entry.newest !== true ) { break; }
                    continue;
                }
                failed.push({ source, why });
            }
            if ( entry.newest !== true ) {
                version = found.length !== 0 ? found[0] : null;
            } else {
                for ( const candidate of [ ...new Set(found) ].sort(newerFirst) ) {
                    const probe = entry.to[0].replaceAll('$1', candidate);
                    const page = await fetchPage(probe);
                    if ( page.unreachable === undefined ) { version = candidate; break; }
                    failed.push({ source: { from: probe, pick: entry.to[0] }, why: page.unreachable });
                }
            }
            if ( version !== null && failed.length !== 0 ) {
                for ( const { source, why } of failed ) {
                    console.log('  ' + family + ' ' + source.from + ': ' + why +
                        ' - reading ' + version + ' instead');
                }
            }
            if ( version === null ) {
                // Read last week's version instead: old releases stay served,
                // so the record carries on unchanged. Dropped, the files would
                // come back as a first reading and the release between missed.
                const was = (before[family] || {}).scripts || {};
                let kept = 0;
                for ( const to of entry.to ) {
                    const named = to.replaceAll('$1', '*');
                    const key = named.replace(/^https?:\/\//, '').split(/[?#]/)[0];
                    if ( was[key] !== undefined ) { add(family, was[key].url, named); kept += 1; }
                }
                for ( const { source, why } of failed ) {
                    console.log('  ' + family + ' ' + source.from + ': ' + why +
                        ' - ' + (kept !== 0 ? 'reading the last version found instead'
                            : 'the versioned files it names are not read this run'));
                }
                // Filed only when a source answered and no longer says, or
                // is gone: a timeout or a 403 is a bad week, not a lost watch.
                const lost = failed.find(({ why }) =>
                    /^(HTTP 4(04|10)$|no match|bad pick)/.test(why));
                if ( lost !== undefined ) {
                    lostVersions.push({ family, what: 'version no longer found',
                        name: lost.source.pick,
                        key: lost.source.from.replace(/^https?:\/\//, '').split('?')[0],
                        context: lost.why });
                }
                continue;
            }
            // Kept under the template, the version a *, so a new release is
            // this file changing - under its own path it would be a first
            // reading, which is never filed.
            for ( const to of entry.to ) {
                add(family, to.replaceAll('$1', version), to.replaceAll('$1', '*'));
            }
        }
    }

    const after = { _comment: 'Written by tools/scan.mjs --drift. The diff of ' +
        'this file is the alert: a changed sha256 means the CMP shipped ' +
        'something, and the lists beside it say whether it touches this repo.' };
    // The tenant baseline is the plain scan's half of this file and is none of
    // drift's business - but drift rewrites the whole file, so carrying it over
    // is what stops a --drift run retiring every finding the scan has seen.
    if ( before._findings !== undefined ) { after._findings = before._findings; }
    let changedCount = 0;
    // Changed in a way nothing here reads - a rebuild, or another edge.
    let rebuiltCount = 0;
    const sameList = (x, y) =>
        JSON.stringify(x || []) === JSON.stringify(y || []);
    let readCount = 0;
    const changes = [];

    // Each family's worklist is read in order, because a loader's assets are
    // appended as they are found; families are read PARALLEL at a time, as
    // the tenant scan is. Each one's lines, snapshot entry and changes are
    // kept and applied in sorted order afterwards, so the report reads and
    // the snapshot's key order comes out as they did when this was serial.
    const readFamily = async (family, urls, result) => {
        const log = line => { result.lines.push(line); };
        const facts = factsFor.get(family);
        const was = (before[family] || {});
        const wasScripts = was.scripts || {};
        const scripts = {};
        // For an issue: each file's text, to quote what moved, and which
        // files were a real change rather than a first reading or an edge.
        const texts = new Map();
        const changedKeys = new Set();
        // Their whole surface, for the questions that are about the family
        // and not about one file. Asking them per script said every command
        // and all four cookies of opencmp's were gone, because they live in
        // their core and the stub is what a tenant's html names.
        let whole = '';
        // A worklist rather than a loop over what the tenants named, so a
        // loader's own assets can be appended as they are found. Only what a
        // tenant named is followed - depth stays at one, because the bundle a
        // bundle mentions is a chunk of itself and the fetch count stops being
        // bounded.
        const queue = [ ...urls ].sort()
            .map(([ key, url ]) => ({ key, url, from: '' }));
        const queued = new Set(queue.map(item => item.url));
        let followed = 0;
        // Containers read, and those naming a file under the CMP's domains,
        // by host and path as add() keys them.
        const naming = new Set();
        const readOk = new Set();
        for ( let at = 0; at < queue.length; at += 1 ) {
            const { key, url, from } = queue[at];
            const page = await fetchPage(url);
            readCount += 1;
            if ( page.unreachable !== undefined ) {
                // A url a tenant names that has never once answered is not a
                // file this watches - an api path, a placeholder - so it is
                // said as that rather than as a fetch that failed. It is still
                // asked each run, so one that starts serving is read.
                // Only a 404 or 410 says that: a timeout, a 403 or a wall on
                // a first reading is a fetch that failed, not a missing file.
                const never = wasScripts[key] === undefined &&
                    /^HTTP 4(04|10)$/.test(page.unreachable);
                log('  ' + family + ' ' + key + (never
                    ? ': never served (' + page.unreachable + '), nothing to watch'
                    : ': unreachable (' + page.unreachable + '), keeping what was recorded'));
                if ( wasScripts[key] !== undefined ) {
                    scripts[key] = wasScripts[key];
                }
                continue;
            }
            whole += '\n' + page.html;
            if ( [ ...facts.domains ].some(d => page.html.includes(d)) ) {
                naming.add(key);
            }
            readOk.add(key);
            if ( from === '' ) {
                for ( const href of assetsIn(page.html, facts.domains) ) {
                    if ( followed >= (FOLLOW_FOR.get(family) || FOLLOW_PER_FAMILY) ) { break; }
                    if ( queued.has(href) ) { continue; }
                    let parsed;
                    try { parsed = new URL(href); } catch ( ex ) { continue; }
                    queued.add(href);
                    followed += 1;
                    queue.push({
                        key: parsed.hostname + parsed.pathname,
                        url: href,
                        from: key,
                    });
                }
            }
            const markers = new Set();
            for ( const m of page.html.toLowerCase().matchAll(/data-[a-z0-9-]*/g) ) {
                // Same as for ours: a stem is not an attribute. Their bundle
                // builds names from one, so consentmanager's script yielded
                // a bare data-cmp- as a finding.
                if ( m[0] === 'data-' || m[0].endsWith('-') ) { continue; }
                markers.add(m[0]);
            }
            // WHAT THIS FILE HAS SERVED BEFORE, newest last and capped, so a
            // hash can be told from a hash that keeps coming back. One
            // generation could only answer "different from last time", which
            // is the question that produced 17 changed of 65 between two runs
            // nine minutes apart. Each distinct build is kept once, with the
            // day it was last read: a file that cycles among a few edges
            // settles into a short list and stops being news, while a file
            // that moves to a hash never seen is the thing worth a look.
            // Kept for the workflow's artifact, so a CHANGED can be diffed
            // against last week's copy: the sha alone says only that it moved.
            if ( process.env.SCAN_SAVE_DIR ) {
                try {
                    const file = path.join(process.env.SCAN_SAVE_DIR, family,
                        key.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 180));
                    await fs.mkdir(path.dirname(file), { recursive: true });
                    await fs.writeFile(file, page.html);
                } catch ( ex ) {
                }
            }
            texts.set(key, page.html);
            const priorHistory = (wasScripts[key] || {}).history || [];
            const sha = createHash('sha256').update(page.html)
                .digest('hex').slice(0, 16);
            const history = priorHistory
                .filter(seen => seen.sha256 !== sha)
                .concat([ { sha256: sha, bytes: page.html.length,
                    seen: new Date().toISOString().slice(0, 10) } ])
                .slice(-HISTORY_KEPT);
            scripts[key] = {
                url,
                bytes: page.html.length,
                sha256: sha,
                history,
                // Where it came from, so a reader can tell a file a tenant
                // names from one this followed out of it - and so a path that
                // moves can be traced back to the loader that named it.
                ...(from !== '' ? { followedFrom: from } : {}),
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
            // Whether this family reads anything the lists below could
            // speak for. See the reads === false branch.
            const reads = facts.commands.size !== 0 ||
                facts.markers.size !== 0 || facts.prefixes.size !== 0;
            const old = wasScripts[key];
            if ( old === undefined ) {
                log('  ' + family + ' ' + key + ': first reading, ' +
                    scripts[key].bytes + ' bytes');
            } else if ( old.sha256 === scripts[key].sha256 ) {
                log('  ' + family + ' ' + key + ': unchanged');
            } else if ( (old.history || []).some(
                seen => seen.sha256 === scripts[key].sha256) )
            {
                // A BUILD THIS FILE HAS SERVED BEFORE, so the CMP did not ship
                // anything - a runner landed on an edge another run already
                // read. Measured before this was written: three reads of
                // termly, pubtech and osano from one place gave one hash each,
                // while two CI runs nine minutes apart disagreed on 16 files,
                // which puts the variation at the edge and not the request.
                // This is the direct form of the test the lists below only
                // approximate: a hash that comes back is not a release, and a
                // hash that arrives and stays is.
                const ago = (old.history || [])
                    .filter(seen => seen.sha256 === scripts[key].sha256)
                    .map(seen => seen.seen).join(', ');
                rebuiltCount += 1;
                log('  ' + family + ' ' + key + ': a build this file ' +
                    'already served (' + ago + '), not a release');
            } else if ( old.url !== scripts[key].url && key.includes('*') === false ) {
                // A versioned file's key holds a * and its url the version,
                // so there a new url is the release this exists to compare.
                // Not comparable: a different tenant answered for this
                // host+path than last time, so the two shas are two builds for
                // two tenants. shots.net being unreachable moved trustarc's
                // representative from extremereach.com to bolero.be and the
                // sha with it.
                rebuiltCount += 1;
                log('  ' + family + ' ' + key + ': a different tenant ' +
                    'answered, not compared');
            } else if ( reads === false ) {
                // "NOTHING THIS READS MOVED" ONLY MEANS SOMETHING IF SOMETHING
                // IS READ. The extra/ families derive no commands and no
                // markers - their resources answer options and boolean flags
                // rather than a command switch or a data- attribute - so both
                // lists are empty on every run and sameList() is trivially
                // true. Left to the branch below, every release of theirs would
                // be filed as a rebuild and kept out of the headline, which is
                // precisely the failure this wiring exists to fix: DataDome went
                // 5.12.0 to 5.13.3 unnoticed for 24 days. Where there are no
                // facts to speak, the sha is the alert.
                changedCount += 1;
                changedKeys.add(key);
                log('  ' + family + ' ' + key + ': CHANGED, ' +
                    old.bytes + ' -> ' + scripts[key].bytes + ' bytes' +
                    ' (nothing derivable here, so the sha is the alert)');
            } else if (
                sameList(old.commandsUnanswered, scripts[key].commandsUnanswered) &&
                sameList(old.markersUnknown, scripts[key].markersUnknown) )
            {
                // A SHA IS NOT AN ALERT ON ITS OWN. Two runs nine minutes
                // apart reported 17 of 65 scripts changed, and all 16 of the
                // comparable ones carried identical command and marker lists -
                // the same files from a different edge, byte counts often
                // identical to the byte. Every one of those would have been
                // "the CMPs moved" every week, which is how an alert stops
                // being read. The sha is still recorded, so the history is
                // there to look at; it is the headline it no longer reaches.
                rebuiltCount += 1;
                log('  ' + family + ' ' + key + ': rebuilt, nothing ' +
                    'this reads moved (' + old.bytes + ' -> ' +
                    scripts[key].bytes + ' bytes)');
            } else {
                changedCount += 1;
                changedKeys.add(key);
                log('  ' + family + ' ' + key + ': CHANGED, ' +
                    old.bytes + ' -> ' + scripts[key].bytes + ' bytes');
            }
        }
        // A site with only a container to show for the CMP, none of whose
        // containers names a file of theirs: said, as the tenant check cannot
        // see past the container. Not when one went unread.
        for ( const [ site, seenOn ] of containerOnly ) {
            if ( seenOn.family !== family ) { continue; }
            if ( seenOn.keys.every(k => readOk.has(k)) === false ) { continue; }
            if ( seenOn.keys.some(k => naming.has(k)) ) { continue; }
            log('  ' + family + ' ' + site + ': its containers name ' +
                'nothing under ' + [ ...facts.domains ].join(', ') +
                ' - it may have dropped the CMP and kept the tag manager');
        }

        // Absent from the scripts read is not the same as taken away, for
        // two reasons, and this is the weakest of the four signals here.
        // One: a CMP keeps more files than this reaches - trustarc's notice
        // has no getUSPData because their uspapi.js does. Two: an endpoint
        // that takes a tenant in its query serves that tenant's build, and
        // one representative is not representative - their notice for
        // extremereach.com carries no cmapi_gtm_bl at all while the one for
        // nandos.co.uk does, that tenant having gtm=1 and the other not. The
        // url read is recorded beside the reading so this is checkable.
        const stale = {
            commands: [ ...facts.commands ]
                .filter(c => quoted(whole, c) === false)
                .filter(c => DECIDED.has(family + ' ' + c) === false),
            cookies: [ ...facts.cookies ]
                .filter(c => quoted(whole, c) === false)
                .filter(c => DECIDED.has(family + ' ' + c) === false),
        };
        result.after = { scripts, stale };

        // The report: only what bears on this repo.
        const lines = [];
        const moved = [];
        for ( const [ key, now ] of Object.entries(scripts) ) {
            const old = wasScripts[key] || {};
            const delta = (field, label) => {
                const added = (now[field] || [])
                    .filter(x => (old[field] || []).includes(x) === false);
                if ( added.length !== 0 ) {
                    lines.push('    ' + key + ': ' + label + ' ' +
                        added.join(', '));
                }
                if ( changedKeys.has(key) === false ) { return; }
                const text = texts.get(key) || '';
                for ( const name of added ) {
                    const at = text.indexOf(name);
                    moved.push({ key, what: field === 'commandsUnanswered'
                        ? 'now answered by theirs' : 'now read by theirs',
                    name, context: at === -1 ? '' : around(text, at, name.length) });
                }
            };
            delta('commandsUnanswered', 'answers, and this does not:');
            delta('markersUnknown', 'names a marker this does not know:');
        }
        const staleDelta = (field, label) => {
            const added = stale[field]
                .filter(x => ((was.stale || {})[field] || []).includes(x) === false);
            if ( added.length !== 0 && changedKeys.size !== 0 ) {
                for ( const name of added ) {
                    moved.push({ key: '', what: 'no longer named by theirs (' +
                        label + ' ours ' + (field === 'cookies' ? 'writes' : 'answers') + ')',
                    name, context: '' });
                }
            }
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
            log('  what of it is ours:');
            for ( const line of lines ) { log(line); }
        }
        if ( moved.length !== 0 ) {
            result.changes.push({ family, moved,
                scripts: [ ...changedKeys ].map(key => ({ key,
                    from: scripts[key].followedFrom || '',
                    was: wasScripts[key], now: scripts[key] })) });
        }
    };
    const families = [ ...byFamily ].sort();
    const results = [];
    let nextFamily = 0;
    const worker = async ( ) => {
        while ( nextFamily < families.length ) {
            const at = nextFamily;
            nextFamily += 1;
            const [ family, urls ] = families[at];
            const result = { lines: [], after: undefined, changes: [] };
            results[at] = result;
            await readFamily(family, urls, result);
        }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    for ( const [ at, [ family ] ] of families.entries() ) {
        const result = results[at];
        for ( const line of result.lines ) { console.log(line); }
        if ( result.after !== undefined ) { after[family] = result.after; }
        changes.push(...result.changes);
    }

    // A FILTERED RUN MUST NOT TAKE THE OTHER FAMILIES WITH IT. `after` is built
    // only from the families this run read, so `--drift datadome` used to write
    // a snapshot holding datadome alone - 28 families to 1, and the baseline
    // every other family is compared against gone with them. Found by running
    // exactly that while testing the extra/ wiring. Carrying the untouched
    // families over costs nothing and a filtered run is the normal way to check
    // one family.
    let carried = 0;
    for ( const family of Object.keys(before) ) {
        if ( family.startsWith('_') ) { continue; }
        if ( after[family] !== undefined ) { continue; }
        after[family] = before[family];
        carried += 1;
    }

    await fs.writeFile(snapshotPath,
        JSON.stringify(after, null, 2) + '\n', 'utf8');
    if ( carried !== 0 ) {
        console.log('  ' + carried + ' famil' + (carried === 1 ? 'y' : 'ies') +
            ' not read this run, carried over from the snapshot');
    }
    console.log('');
    console.log(readCount + ' scripts read, ' + changedCount +
        ' changed in what this reads, ' + rebuiltCount +
        ' rebuilt with nothing this reads moved; snapshot written - commit it, ' +
        'the diff is the record');
    for ( const lost of lostVersions ) {
        changes.push({ family: lost.family, moved: [ lost ], scripts: [] });
    }
    return changes;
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
// Small, so a real page that merely mentions one is not taken for it, and a
// document, because drift fetches scripts through here too and a vendor's
// own loader names its captcha host.
const challengeOf = html => {
    if ( html.length > 60000 ) { return null; }
    if ( /<html|<!doctype/i.test(html.slice(0, 2000)) === false ) { return null; }
    if ( /<title>\s*(?:just a moment|attention required)/i.test(html) ||
        /\/cdn-cgi\/challenge-platform\//.test(html) ) { return 'cloudflare'; }
    if ( /captcha-delivery\.com|geo\.captcha-delivery/i.test(html) ) { return 'datadome'; }
    if ( /px-captcha|_pxCaptcha/i.test(html) ) { return 'perimeterx'; }
    if ( /<title>\s*access denied/i.test(html) ) { return 'access denied'; }
    return null;
};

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
                '-w', '\n%{url_effective}\n%{http_code}',
                url,
            ]);
            const cut = out.lastIndexOf('\n');
            const status = Number(out.slice(cut + 1).trim());
            const cut2 = out.lastIndexOf('\n', cut - 1);
            const landed = out.slice(cut2 + 1, cut).trim();
            if ( status < 200 || status > 299 ) {
                // A status is the server talking: no point asking twice.
                return { unreachable: 'HTTP ' + status };
            }
            const html = out.slice(0, cut2);
            // A bot wall answers 200 with a page of its own, and read as the
            // tenant's it says the CMP is gone or cannot be checked. Said for
            // what it is instead, which is never a finding.
            const wall = challengeOf(html);
            if ( wall !== null ) { return { unreachable: 'challenge (' + wall + ')' }; }
            return { html, landed };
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
        const lower = tag.toLowerCase();
        const marked = [ ...markers ].some(name => lower.includes(name));
        if ( inert || marked ) { out.push(tag); }
    }
    return out;
};

// Where a finding came from, as the page has it: enough of the text around
// the match to see whether it is a script tag, an image or a string in
// someone's code, which is the first thing a reader of an issue asks.
const around = (text, at, length) => text
    .slice(Math.max(0, at - 100), at + length + 100)
    .replace(/\s+/g, ' ').trim();

// A redirect worth saying: not the www. or trailing slash every other site
// adds, but another host or another page.
const movedTo = (from, to) => {
    if ( !to || to === from ) { return false; }
    const bare = u => {
        try {
            const p = new URL(u);
            return p.hostname.replace(/^www\./, '') + p.pathname.replace(/\/+$/, '');
        } catch ( ex ) {
            return u;
        }
    };
    return bare(from) !== bare(to);
};

// THE WALL A SCRIPTLET REFUSES. uimconsent keeps a page off a consent page its
// own inline script sends it to - a POST form built in the head and
// submit()ted - so there is no vendor url to watch, and the checks above,
// which are all about one, read those portals as a CMP that has gone. What is
// watched instead is the redirect: still in the html, and still aimed at a
// path the resource refuses. The pattern is the resource's own WALL, read out
// of its src/, so the two cannot drift. Tenants are under _walls in
// sites.json, apart from the families.
const wallOf = async family => {
    let text = '';
    try {
        text = await fs.readFile(path.join(root, 'src', family, 'lib',
            family + '-core.js'), 'utf8');
    } catch ( ex ) {
        return null;
    }
    const m = text.match(/const WALL = \/(.+)\/([a-z]*);/);
    return m === null ? null : new RegExp(m[1], m[2]);
};

const scanWall = async (family, url, wall) => {
    const page = await fetchPage(url);
    if ( page.unreachable !== undefined ) {
        return [ { kind: 'unreachable', family, url, detail: page.unreachable } ];
    }
    const html = page.html;
    const redirect = /\.submit\(\)/.test(html) &&
        /document\.body\s*=\s*document\.createElement/.test(html);
    if ( redirect === false ) {
        return [ { kind: 'no wall seen', family, url,
            detail: 'no inline redirect to a consent page in the html' } ];
    }
    const aimed = [ ...html.matchAll(/["']((?:https?:)?\/\/[^"'\s]+|\/[^"'\s]*)["']/g) ]
        .some(m => {
            try {
                return wall.test(new URL(m[1], url).pathname);
            } catch ( ex ) {
            }
            return false;
        });
    if ( aimed ) { return []; }
    return [ { kind: 'wall moved', family, url,
        detail: 'an inline redirect, aimed at no path ' + family +
            '\'s WALL refuses' } ];
};

const scanSite = async (family, url, facts) => {
    const page = await fetchPage(url);
    if ( page.unreachable !== undefined ) {
        return { findings: [ { kind: 'unreachable', family, url,
            detail: page.unreachable } ], urls: [] };
    }
    const html = page.html;
    const found = [];
    // What came back, for a reader asking whether this was the page at all:
    // curl follows redirects without a word.
    const titled = (html.match(/<title[^>]*>([^<]{0,120})/i) || [])[1];
    const pageSays = [
        movedTo(url, page.landed) ? 'redirected to `' + page.landed + '`' : '',
        // The site wrote it, so it goes in a code span, where an @name
        // notifies nobody; a | would still end the table cell, so it is
        // escaped, and a backtick would end the span.
        titled ? 'titled `' + titled.replace(/\s+/g, ' ').trim()
            .replace(/&amp;/g, '&').replace(/&#0*39;|&apos;/g, '\'')
            .replace(/&quot;/g, '"').replace(/`/g, '\'')
            .replace(/\|/g, '\\|') + '`' : '',
        html.length + ' bytes',
    ].filter(s => s !== '').join(', ');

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
    // Numeric ones as well: oggi.it writes = as &#x3D;, and its # then
    // read as the start of a fragment, which cut a .jpg off its path (#9).
    // One past the last code point throws, and a throw here takes the whole
    // run down with it, so an entity out of range is left as it was.
    const point = (all, n) => n <= 0x10ffff ? String.fromCodePoint(n) : all;
    const decode = text => text
        .replace(/&#x([0-9a-f]{1,6});/gi, (all, hex) => point(all, parseInt(hex, 16)))
        .replace(/&#([0-9]{1,7});/g, (all, dec) => point(all, parseInt(dec, 10)))
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"');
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
    // Slashes come back escaped out of embedded json, which is how a modern
    // site carries its config: rp-online.de names its CMP as
    // "https:\\/\\/rp.my.onetrust.eu\\/...\\/otSDKStub.js". The url pattern below
    // excludes backslashes, so such a url was never matched at all, and four
    // onetrust tenants, two consentmanager and one sourcepoint were reported
    // as having dropped a CMP whose path-only rule covers them.
    const flat = html.replace(/\\\//g, '/');
    const seen = new Set();
    // Their domain as a bare host, not as a url. consentmanager inlines its
    // loader and builds the url at run time from a cmp_host it carries as a
    // plain string - "d.delivery.consentmanager.net" - so bauhaus.se, fcn.de
    // and nn.de name the vendor without a single url under it, and counting
    // urls alone called all three dead. Deliberately loose: a domain named
    // anywhere is enough, because the only thing this decides is whether to
    // claim a CMP has GONE, and that claim is the worst this can get wrong.
    // Where it is named but no url can be checked, the quiet "not checkable
    // here" below says so instead.
    const named = [ ...facts.domains ].some(d => flat.includes(d));
    let mentioned = 0;
    // Whether any rule of this family matches anything on the page, whatever
    // the host. It is the only sound test of "is the CMP here", because a CMP
    // is often served FIRST-PARTY off the site's own domain and never appears
    // under the vendor's at all: sourcepoint proxies
    // /wrapperMessagingWithoutDetection.js, onetrust otSDKStub.js, and
    // consentmanager cmp.php. Going by the vendor domain alone reported
    // focus.de, rp-online.de and fcn.de - and 12 others - as having dropped a
    // CMP that was plainly in the html, which is the worst thing this can say.
    let ruleHit = false;
    // Their file found on someone else's host. The CMP is here either way, so
    // it is no more absent than one a rule matched - it is uncovered, which
    // is said once, above, and not absent, which would be said twice.
    let firstParty = false;
    for ( const m of flat.matchAll(/https?:\/\/[^\s"'<>()\\]+|\/\/[a-z0-9.-]+\/[^\s"'<>()\\]*/gi) ) {
        const raw0 = decode(m[0]);
        const raw = raw0.startsWith('//') ? 'https:' + raw0 : raw0;
        let parsed;
        try { parsed = new URL(raw); } catch ( ex ) { continue; }
        const host = parsed.hostname;
        if ( facts.matchers.some(re => re.test(raw)) ) { ruleHit = true; }
        const mine = [ ...facts.domains ].some(d =>
            host === d || host.endsWith('.' + d));
        if ( mine === false ) { continue; }
        // The CMP is on the page from here on, whatever happens to this url
        // below. The two questions are not the same one: a tenant whose only
        // url is a preconnect, with the tag built in js, is a tenant this
        // cannot check - not a tenant that dropped its CMP. Counting the
        // checkable urls for both called three live cookiebot tenants gone.
        mentioned += 1;
        // An asset no $script rule can act on. rcs is why: corriereobjects.it
        // carries corriere.it's images as well as the CMP, so every jpeg on
        // the front page came back as an uncovered endpoint - 800-odd of the
        // 886 findings on the first run over 96 tenants.
        if ( /\.(jpe?g|png|gif|webp|avif|svg|ico|css|woff2?|ttf|eot|mp4|webm|mp3|pdf|zip)$/i
            .test(parsed.pathname) )
        {
            continue;
        }
        // A preconnect or a bare mention of the host: nothing to redirect.
        if ( parsed.pathname === '' || parsed.pathname === '/' ) {
            if ( parsed.search === '' ) { continue; }
        }
        const clean = raw.replace(/[),;'"]+$/, '');
        // On a host shared with the site's own assets, only the CMP's own
        // files count: one a rule covers is still recorded, for --drift and
        // for "is this checkable", and anything else is the site's.
        const shared = [ ...SHARED_ASSET_DOMAINS.keys() ].find(d =>
            host === d || host.endsWith('.' + d));
        if ( shared !== undefined ) {
            if ( facts.matchers.some(re => re.test(clean)) ) { seen.add(clean); }
            continue;
        }
        const onlyLinked = (linked.has(clean) || linked.has(raw0)) &&
            scripted.has(clean) === false && scripted.has(raw0) === false;
        if ( onlyLinked ) { continue; }
        if ( seen.has(clean) ) { continue; }
        seen.add(clean);
        if ( facts.matchers.some(re => re.test(clean)) ) { continue; }
        if ( decidedUrl(family, clean) ) { continue; }
        found.push({ kind: 'uncovered endpoint', family, url, detail: clean,
            where: scripted.has(clean) || scripted.has(raw0) ? 'a script or iframe src' :
                'the page text, not a tag of its own',
            context: around(flat, m.index, m[0].length) });
    }
    // The CMP's own file, served off a host no rule names - the site's own,
    // or a proxy of it. The file is theirs; only the host has moved.
    //
    // A PAGE-RELATIVE PATH IS ONLY BELIEVED FROM AN ATTRIBUTE. This matched a
    // quote followed by a path, which is src="/delivery/cmp.php" and equally
    // the inside of a string their own loader concatenates:
    //
    //   q.src = j + "//" + p.cmp_host + "/delivery/cmp.php?..."
    //
    // Resolving that fragment against the page gave https://bauhaus.se/delivery
    // /cmp.php, a url nothing ever requests - cmp_host is a variable, and on
    // all four of those tenants it holds a consentmanager.net host that
    // ||consentmanager.net/delivery/cmp.php already matches. It cost a filed
    // issue, #2, which said the resource never loads there when it always did.
    // An absolute or protocol-relative url needs no such guess and is still
    // taken from anywhere; a relative one now has to come from src= or href=.
    for ( const m of flat.matchAll(/(?:https?:)?\/\/[^\s"'<>()\\]+|(?:src|href)\s*=\s*["'](\/[a-z0-9_./-]+\.[a-z0-9]{2,5})\b/gi) ) {
        const raw = (m[1] || m[0]).replace(/^["'(]/, '');
        const asUrl = raw.startsWith('//') ? 'https:' + raw :
            raw.startsWith('/') ? 'https://' + new URL(url).hostname + raw : raw;
        let parsed;
        try { parsed = new URL(asUrl); } catch ( ex ) { continue; }
        const hit = [ ...facts.paths ].find(one =>
            pathEndsWith(parsed.pathname, one));
        if ( hit === undefined ) { continue; }
        // RECORDED BEFORE THE RULE CHECK, the way the vendor-domain branch
        // above does it, because `seen` is also what --drift hashes. The two
        // branches disagreed: a covered vendor url is added and the rule check
        // then only decides whether to report it, while a covered first-party
        // url was dropped on the spot. So the three self-hosted families had
        // every url dropped - our own rules cover them - and --drift read 0
        // scripts for complianz, cookielawinfo and cookiez while hashing 95 for
        // everyone else. Covered by a rule is not a reason to stop watching a
        // file; it is the reason to watch it, being the file we stand in for.
        const already = seen.has(asUrl);
        seen.add(asUrl);
        firstParty = true;
        if ( facts.matchers.some(re => re.test(asUrl)) ) {
            ruleHit = true;
            continue;
        }
        if ( already === false ) {
            found.push({ kind: 'uncovered endpoint', family, url,
                context: around(flat, m.index, m[0].length),
                detail: asUrl + '  (their ' + hit + ', served off a host no ' +
                    'rule names)' });
        }
    }

    // A container in a <script src> is the CMP here too: it adds the banner
    // itself, so nothing under the vendor's domain is no sign of its going.
    const containers = [];
    const keys = [];
    for ( const src of scripted ) {
        const asUrl = src.startsWith('//') ? 'https:' + src : src;
        let host = '';
        try { host = new URL(asUrl).hostname; } catch ( ex ) { continue; }
        if ( (CONTAINER_HOSTS.get(family) || []).includes(host) ) {
            containers.push(asUrl);
            keys.push(host + new URL(asUrl).pathname);
        }
    }
    if ( containers.length !== 0 && mentioned === 0 && named === false &&
        ruleHit === false && firstParty === false ) {
        containerOnly.set(url, { family, keys });
    }
    if ( facts.domains.size === 0 || ruleHit || firstParty ||
        containers.length !== 0 ) {
        // Self-hosted, or a rule matched: either way the CMP is accounted for
        // and silence under the vendor's domain says nothing. Families with
        // no vendor domain at all are reported once in main, not per tenant.
        // A container carries it as well.
    } else if ( mentioned === 0 && named === false ) {
        found.push({ kind: 'no longer loads it', family, url,
            detail: 'nothing under ' + [ ...facts.domains ].join(', ') });
    } else if ( seen.size === 0 ) {
        found.push({ kind: 'not checkable here', family, url,
            detail: 'only a preconnect or a link under ' +
                [ ...facts.domains ].join(', ') + ', tag built in js' });
    }

    // 2. data- attributes on parked tags that src/ never mentions.
    for ( const tag of parkedTags(html, facts.markers) ) {
        for ( const m of tag.toLowerCase().matchAll(/\b(data-[a-z0-9-]+)/g) ) {
            if ( facts.markers.has(m[1]) ) { continue; }
            const built = [ ...facts.stems ].some(p => m[1].startsWith(p) &&
                facts.quoted.has(m[1].slice(p.length)));
            if ( built ) { continue; }
            const mine = [ ...facts.prefixes ].some(p => m[1].startsWith(p));
            if ( mine === false ) { continue; }
            if ( DECIDED.has(family + ' ' + m[1]) ) { continue; }
            found.push({ kind: 'unknown marker', family, url, detail: m[1],
                where: 'a parked script tag', context: tag.slice(0, 300) });
        }
    }

    // 3. commands the page calls that src/ has no case for. Skipped where the
    //    family dispatches by method rather than by command, so that there is
    //    nothing to compare against and no false clean either.
    if ( facts.commands.size !== 0 ) {
        // Backticks too, as a newer minifier writes a plain string.
        const calls = /(?:__tcfapi|__gpp|__uspapi|callApi)\s*\(\s*["'`]([a-zA-Z._]+)["'`]/g;
        for ( const m of html.matchAll(calls) ) {
            if ( facts.commands.has(m[1]) ) { continue; }
            if ( facts.documented.has(m[1]) ) { continue; }
            found.push({ kind: 'unanswered command', family, url,
                detail: m[1], context: around(html, m.index, m[0].length) });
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
    for ( const row of unique.values() ) { row.page = pageSays; }
    return { findings: [ ...unique.values() ], urls: [ ...seen, ...containers ] };
};

/******************************************************************************/

const fingerprint = row => 'scan-' + createHash('sha256')
    .update([ row.family, row.kind, row.detail ].join('\u0000'))
    .digest('hex').slice(0, 16);

// ONE ISSUE PER HOST, NOT PER URL. An uncovered endpoint is filed once for
// its family and host, with the other urls on it listed: rcs's image CDN
// filed eight issues at once, one per photo, and took eight of the run's ten.
// Not by first path segment as well - that CDN's first segment is each
// photo's own hash, so it grouped nothing. Only the filing is grouped - the baseline keeps one
// row per url, so nothing in it reads as new because of this.
const groupOf = row => {
    if ( row.kind !== 'uncovered endpoint' ) { return null; }
    try {
        const u = new URL(row.detail.split(' ')[0]);
        return u.hostname;
    } catch ( ex ) {
    }
    return null;
};
const issueId = row => row.group === undefined ? fingerprint(row) :
    fingerprint({ family: row.family, kind: row.kind, detail: row.group });
const forFiling = rows => {
    const out = [];
    const leads = new Map();
    for ( const row of rows ) {
        const group = groupOf(row);
        if ( group === null ) { out.push(row); continue; }
        const key = row.family + '\u0000' + group;
        const lead = leads.get(key);
        if ( lead !== undefined ) {
            lead.also.push(row.detail);
            for ( const site of row.sites ) {
                if ( lead.sites.includes(site) === false ) { lead.sites.push(site); }
            }
            continue;
        }
        const first = { ...row, group, also: [], sites: [ ...row.sites ] };
        leads.set(key, first);
        out.push(first);
    }
    return out;
};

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

// What a reader needs to go from an issue to the code, without a grep. The
// commit the run is on, not the last to touch this file: CI clones one
// commit deep, and there that question answers with whatever HEAD is.
const SCANNER_AT = (() => {
    try {
        return execFileSync('git', [ 'log', '-1', '--format=%h %cs' ],
            { cwd: root, encoding: 'utf8' }).trim();
    } catch ( ex ) {
        return '';
    }
})();
const oursFor = family => [ 'src/' + family + '/', 'extra/' + family + '.js',
    'docs/' + family + '.md', 'filters/' + family + '.txt' ]
    .filter(p => existsSync(path.join(root, p)))
    .map(p => '`' + p + '`').join(', ');
const runLink = () => process.env.GITHUB_RUN_ID === undefined ? [] : [
    '',
    'Filed by [this run](' + process.env.GITHUB_SERVER_URL + '/' +
        process.env.GITHUB_REPOSITORY + '/actions/runs/' +
        process.env.GITHUB_RUN_ID + '), whose summary has the whole ' +
        'report and whose artifacts have the vendor scripts it read and, ' +
        'for a script that changed, the diff against the last run\'s copy.',
];
const fence = text => [ '```js', text.replace(/```/g, '` ` `'), '```' ];

// A vendor's script changed something a resource of ours answers, reads or
// relies on. One issue per family per change, named by what moved, so the
// same change is not filed twice and a different one is.
const driftIssueText = change => {
    const names = [ ...new Set(change.moved.map(m => m.name)) ].sort();
    const id = 'scan-' + createHash('sha256')
        .update([ change.family, 'consent change', ...names ].join('\u0000'))
        .digest('hex').slice(0, 16);
    const lostOnly = change.moved.every(m => m.what === 'version no longer found');
    let title = '[' + change.family + '] ' +
        (lostOnly
            ? 'the version drift follows is no longer found: '
            : 'their script changed what is ours: ') + names.join(', ');
    if ( title.length > 250 ) { title = title.slice(0, 247) + '...'; }
    const short = s => s === undefined ? '?' : s.slice(0, 8);
    // A name moved in two copies of one plugin is one change: listed once,
    // with every script it moved in and the first quote found.
    const byName = new Map();
    for ( const m of change.moved ) {
        const k = m.what + '\u0000' + m.name;
        if ( byName.has(k) === false ) { byName.set(k, { ...m, keys: [] }); }
        const one = byName.get(k);
        if ( m.key !== '' ) { one.keys.push(m.key); }
        if ( one.context === '' ) { one.context = m.context; }
    }
    const once = [ ...byName.values() ];
    const body = [
        'Found by `node tools/scan.mjs --drift`, which reads the vendor\'s own',
        'scripts and compares them with `tools/snapshot.json`.',
        '',
        '| | |',
        '| --- | --- |',
        '| family | `' + change.family + '` |',
        ...change.scripts.map(s => '| script | `' + s.key + '`' +
            (s.from !== '' ? ' (followed from `' + s.from + '`)' : '') + '<br>' +
            (s.was ? s.was.bytes : '?') + ' -> ' + s.now.bytes + ' bytes, sha ' +
            short(s.was && s.was.sha256) + ' -> ' + short(s.now.sha256) +
            (s.was && s.was.history && s.was.history.length
                ? ', last build seen ' + s.was.history[s.was.history.length - 1].seen +
                    ', ' + s.was.history.length + ' on record' : '') +
            // A versioned file's key has a * where the version is: the urls say which.
            (s.was && s.was.url !== s.now.url
                ? '<br>`' + s.was.url + '` -> `' + s.now.url + '`' : '') + ' |'),
        ...(change.tenants.length === 0 ? [] : [ '| tenants | ' +
            change.tenants.map(t => '`' + t + '`').join(', ') + ' |' ]),
        '| ours | ' + (oursFor(change.family) || '-') + ' |',
        ...(SCANNER_AT === '' ? [] : [ '| repo at | ' + SCANNER_AT + ' |' ]),
        '',
        '## What moved',
        '',
        ...once.slice(0, 30).flatMap(m => [
            '- **' + m.what + '**: `' + m.name + '`' + (m.keys.length !== 0
                ? ' in ' + m.keys.map(k => '`' + k + '`').join(', ')
                : ' - absent from every script read'),
            ...(m.context === '' ? [] : [ '', ...fence(m.context), '' ]),
        ]),
        ...(once.length > 30 ? [ '- and ' + (once.length - 30) + ' more' ] : []),
        '',
        ...(lostOnly ? [
            'Next: open the file named above and fix the entry\'s from or pick in',
            '`tools/scripts.json`. Until then drift reads the last version found,',
            'so a release after it is not seen. The docs do not retire this one.',
        ] : [
            'Next: read their code around it, then answer it in the resource or',
            'record the decision in the family\'s docs, which retires it. A name',
            'that vanished may live in an asset this did not read - check before',
            'calling it a removal. The artifact of this run and an earlier one',
            'hold both builds, for a diff.',
        ]),
        ...runLink(),
        '',
        '<!-- ' + id + ' -->',
    ].join('\n');
    return { title, body, id };
};

// A detail is often a url as the page wrote it, and a page can write a
// backtick into one: that ends the code span it sits in, and an @name after
// it notifies whoever it names, from this repo. A | ends the table cell.
// Percent-encoded, which leaves a url a url; the title is kept as found, and
// the fingerprint is taken before this. Cut at 500: the url pattern runs to
// the first space or quote, and a body over GitHub's 65536 is refused - now
// every week, since a refused finding is filed again.
const inCode = text => {
    const full = String(text);
    const cut = full.length > 500 ? full.slice(0, 500) + '...' : full;
    return '`' + cut.replace(/`/g, '%60').replace(/\|/g, '%7C') + '`';
};

const issueText = (row, sites) => {
    const id = issueId(row);
    const more = row.also === undefined || row.also.length === 0 ? '' :
        ' (and ' + row.also.length + ' more under ' + row.group + ')';
    // GitHub refuses a title past 256 characters, and a cache-busted url
    // gets there; the other urls are in the body, so the title says only
    // how many.
    let title = '[' + row.family + '] ' + row.kind + ': ' + row.detail;
    if ( title.length + more.length > 250 ) {
        title = title.slice(0, 250 - more.length - 3) + '...';
    }
    title += more;
    // And a body past 65,536: the first thirty urls, and a count.
    const LISTED = 30;
    const listed = more === '' ? [] : row.also.slice(0, LISTED);
    const body = [
        'Found by `node tools/scan.mjs`, which reads the html of the tenants',
        'in `tools/sites.json`.',
        '',
        '| | |',
        '| --- | --- |',
        '| family | `' + row.family + '` |',
        '| finding | ' + row.kind + ' |',
        '| detail | ' + inCode(row.detail) + ' |',
        '| seen on | ' + sites.map(s => '`' + s + '`').join(', ') + ' |',
        ...(row.where === undefined ? [] : [ '| found in | ' + row.where + ' |' ]),
        ...(row.page === undefined ? [] : [ '| page | ' + row.page + ' |' ]),
        '| ours | ' + (oursFor(row.family) || '-') + ' |',
        ...(SCANNER_AT === '' ? [] : [ '| repo at | ' + SCANNER_AT + ' |' ]),
        ...(row.context === undefined ? [] : [
            '',
            'Around it, on `' + sites[0] + '`:',
            '',
            '```html',
            row.context.replace(/```/g, '` ` `'),
            '```',
        ]),
        ...(more === '' ? [] : [
            '',
            'The other urls under `' + row.group + '`:',
            '',
            ...listed.map(detail => '- ' + inCode(detail)),
            ...(row.also.length > LISTED
                ? [ '- and ' + (row.also.length - LISTED) + ' more' ] : []),
        ]),
        '',
        'What it means, and what it does not:',
        '',
        kindNote(row.kind),
        '',
        'Nothing here is verified against the vendor\'s own script - that is',
        'the next step, not this report. Confirm it before changing a',
        'resource, and remember a resource that does *less* than the script it',
        'replaces needs field evidence first.',
        ...runLink(),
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
    if ( kind === 'wall moved' ) {
        return 'The page still sends a visitor to a consent page from an\n' +
            'inline script, but at a path the resource\'s WALL pattern does\n' +
            'not match, so the scriptlet lets it through.';
    }
    if ( kind === 'no wall seen' ) {
        return 'No inline redirect to a consent page in the html. The portal\n' +
            'may have dropped it, or served this fetch without it.';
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
    // The extra/ families, which have no tenants in sites.json and so cannot
    // come out of it. Resolved here rather than at the drift call because
    // --drift datadome would otherwise bail on "no family to scan" before it
    // ever reached drift, and that is how anyone would test this.
    let extraScripts = {};
    try {
        extraScripts = JSON.parse(await fs.readFile(
            path.join(root, 'tools', 'scripts.json'), 'utf8'));
    } catch ( ex ) {
    }
    const extraFamilies = [];
    for ( const name of Object.keys(extraScripts) ) {
        if ( name.startsWith('_') ) { continue; }
        if ( sites[name] !== undefined ) { continue; }
        if ( wanted.length !== 0 && wanted.includes(name) === false ) { continue; }
        try { await fs.access(path.join(root, 'extra', name + '.js')); }
        catch ( ex ) { continue; }
        extraFamilies.push(name);
    }

    if ( families.length === 0 && extraFamilies.length === 0 ) {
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
            blind.push(family + ': no cookie names, from its text or from ' +
                'booting it - it writes nothing against a bare page, so a ' +
                'renamed cookie would not show under --drift. npm run cookies');
        }
        for ( let i = 0; i < urls.length; i += PARALLEL ) {
            const batch = urls.slice(i, i + PARALLEL);
            // One tenant's page throwing must not take every family's report
            // with it: it is reported as unreachable, which is never filed,
            // with the error so it can be found.
            const results = await Promise.all(
                batch.map(url => scanSite(family, url, facts).catch(ex => ({
                    findings: [ { kind: 'unreachable', family, url,
                        detail: 'scan error: ' + String(ex && ex.message || ex) } ],
                    urls: [],
                }))));
            for ( const result of results ) {
                findings.push(...result.findings);
                for ( const found of result.urls ) {
                    vendorUrls.push({ family, url: found });
                }
            }
            scanned += batch.length;
        }
    }

    const walls = sites._walls || {};
    for ( const family of Object.keys(walls) ) {
        if ( family.startsWith('_') ) { continue; }
        if ( wanted.length !== 0 && wanted.includes(family) === false ) { continue; }
        const wall = await wallOf(family);
        if ( wall === null ) {
            blind.push(family + ': no WALL pattern in its src/, wall check skipped');
            continue;
        }
        const urls = walls[family];
        console.log('# ' + family + ' walls - ' + urls.length + ' tenants');
        for ( let i = 0; i < urls.length; i += PARALLEL ) {
            const batch = urls.slice(i, i + PARALLEL);
            for ( const found of await Promise.all(batch.map(url =>
                scanWall(family, url, wall)))
            ) {
                findings.push(...found);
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
        'wall moved', 'no wall seen', 'unreachable' ];
    const rows = [ ...grouped.values() ].sort((a, b) =>
        order.indexOf(a.kind) - order.indexOf(b.kind) ||
        a.family.localeCompare(b.family));

    // WHAT IS NEW, which is the whole point. Reporting state rather than
    // change meant 24 findings every run, 21 of them settled long ago - and a
    // report that says the same thing every week is a report nobody reads.
    // The baseline lives in tools/snapshot.json beside the vendors' scripts,
    // so git holds the history: a finding is new the first time it appears and
    // known ever after, and one that stops appearing is a change too - the CMP
    // took something away.
    const snapshotPath = path.join(root, 'tools', 'snapshot.json');
    let snapshot = {};
    try {
        snapshot = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
    } catch ( ex ) { snapshot = {}; }
    const baseline = snapshot._findings || {};
    const todayStamp = new Date().toISOString().slice(0, 10);
    const current = new Map();
    for ( const row of rows ) { current.set(fingerprint(row), row); }
    const isNew = row => baseline[fingerprint(row)] === undefined;
    // Only the families this run actually looked at: scanning one family must
    // not retire every other family's findings.
    const looked = new Set(rows.map(row => row.family));
    for ( const site of Object.keys(sites) ) {
        if ( site.startsWith('_') ) { continue; }
        if ( wanted.length !== 0 && wanted.includes(site) === false ) { continue; }
        looked.add(site);
    }
    const gone = Object.entries(baseline).filter(([ id, was ]) =>
        looked.has(was.family) && current.has(id) === false);

    console.log('');
    for ( const kind of order ) {
        const mine = rows.filter(row => row.kind === kind);
        if ( mine.length === 0 ) { continue; }
        console.log(kind + ':');
        for ( const row of mine ) {
            console.log('  ' + (isNew(row) ? 'NEW ' : '    ') +
                row.family.padEnd(18) + row.detail +
                '  (' + row.sites.length + ' site' +
                (row.sites.length === 1 ? '' : 's') + ')');
            if ( isNew(row) && row.context !== undefined ) {
                console.log('        ' + row.context.slice(0, 200));
            }
            if ( isNew(row) && row.page !== undefined &&
                (row.kind === 'no longer loads it' || row.kind === 'not checkable here') ) {
                console.log('        page: ' + row.page.replace(/`/g, ''));
            }
        }
        console.log('');
    }
    if ( gone.length !== 0 ) {
        console.log('GONE since the snapshot - they stopped doing it:');
        for ( const [ , was ] of gone ) {
            console.log('  ' + was.family.padEnd(18) + was.kind + ': ' +
                was.detail + '  (first seen ' + was.firstSeen + ')');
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
    const fresh = actionable.filter(isNew);
    console.log(scanned + ' tenants scanned, ' + actionable.length +
        ' to look at, ' + fresh.length + ' new, ' + gone.length + ' gone, ' +
        unreachable.size + ' unreachable' +
        (unreachable.size === 0 ? '' : ' (' + [ ...unreachable ].join(', ') + ')'));

    if ( argv.includes('--drift') ) {
        // THE extra/ FAMILIES JOIN HERE AND NOWHERE ELSE. They have no tenants
        // in sites.json - these are not consent managers and this repo does not
        // track who deploys them - so the tenant scan above has nothing to do
        // for them. What it does have is the vendor's own file, which is the
        // half that matters: DataDome went 5.12.0 to 5.13.3 and sat unnoticed
        // for 24 days because nothing here was watching that file. Their urls
        // are named in tools/scripts.json, because an extra/ rule is often a
        // path prefix or a wildcard and a rule is not a url.
        for ( const family of extraFamilies ) {
            if ( factsFor.has(family) ) { continue; }
            const facts = await familyFacts(family);
            factsFor.set(family, facts);
            console.log('# ' + family + ' - extra/, ' + facts.rules.length +
                ' rules, ' + facts.markers.size + ' markers, ' +
                facts.commands.size + ' commands, ' + facts.cookies.size +
                ' cookies');
        }
        console.log('');
        console.log('# their own scripts, against tools/snapshot.json');
        // Asked before drift writes the snapshot: that write is what makes a
        // change seen, so a listing that fails after it loses the change for
        // good. Failing first writes nothing, and next week asks again.
        const existing = post && preview === false ? openIssues() : [];
        if ( existing === null ) { return 1; }
        const changes = await drift(vendorUrls, factsFor,
            path.join(root, 'tools', 'snapshot.json'));
        await unwatched(factsFor);
        if ( changes.length === 0 ) { return 0; }
        for ( const change of changes ) {
            change.tenants = Array.isArray(sites[change.family])
                ? sites[change.family].slice(0, 10) : [];
        }
        if ( preview ) {
            for ( const change of changes ) {
                const { title, body } = driftIssueText(change);
                console.log('--- would file ' + '-'.repeat(52));
                console.log(title);
                console.log('');
                console.log(body);
                console.log('');
            }
            return 0;
        }
        if ( post === false ) { return 0; }
        // The snapshot is already written, so this is the only time these
        // are seen: a refusal is logged, and the rest still go.
        const DRIFT_CEILING = 5;
        for ( const change of changes.slice(0, DRIFT_CEILING) ) {
            const { title, body, id } = driftIssueText(change);
            const already = existing.find(issue => (issue.body || '').includes(id));
            if ( already !== undefined ) {
                console.log('already open as #' + already.number + ': ' + title);
                continue;
            }
            try {
                execFileSync('gh', [ 'issue', 'create', '--title', title, '--body', body ],
                    { encoding: 'utf8', timeout: 60000,
                        stdio: [ 'ignore', 'inherit', 'inherit' ] });
            } catch ( ex ) {
                console.log('could not file: ' + title + ' - ' +
                    String(ex && ex.message || ex).split('\n')[0]);
            }
        }
        for ( const change of changes.slice(DRIFT_CEILING) ) {
            console.log('not filed, over ' + DRIFT_CEILING + ': ' + change.family);
        }
        return 0;
    }

    // What --issue would put on GitHub, without putting it there. Filing is
    // the one thing here that cannot be taken back, so it can be read first.
    if ( preview ) {
        for ( const row of forFiling(fresh) ) {
            const { title, body } = issueText(row, row.sites);
            console.log('--- would file ' + '-'.repeat(52));
            console.log(title);
            console.log('');
            console.log(body);
            console.log('');
        }
        return 0;
    }

    // ONLY A FILING RUN WRITES THE BASELINE, or --baseline to seed one. A
    // report must not move the record it is reporting against, because the two
    // readers are in different places: this was first written on every run,
    // and the first CI run then disagreed with the local baseline by 11
    // findings - 6 it alone saw, 5 only seen here - on nothing but which
    // region answered. Both writing means each run calls the other's view a
    // change, for ever. The record advances when a finding is acknowledged,
    // which is what filing is, and the scheduled job is the only thing that
    // files; everyone else reads it. A finding held back by the ceiling is
    // absorbed with the rest, so it is queued rather than re-raised weekly.
    if ( post === false && argv.includes('--baseline') === false ) {
        if ( fresh.length !== 0 ) {
            console.log('');
            console.log('run again with --preview to read what would be ' +
                'filed, or --issue to file it');
        }
        return 0;
    }
    // Asked before the baseline is written, for the same reason as drift's:
    // written first, a failed listing absorbs every new finding unfiled.
    const existing = post && fresh.length !== 0 ? openIssues() : [];
    if ( existing === null ) { return 1; }
    const kept = Object.fromEntries(Object.entries(baseline)
        .filter(([ , was ]) => looked.has(was.family) === false));
    for ( const [ id, row ] of current ) {
        kept[id] = {
            family: row.family, kind: row.kind, detail: row.detail,
            firstSeen: baseline[id] ? baseline[id].firstSeen : todayStamp,
        };
    }
    snapshot._findings = Object.fromEntries(Object.entries(kept)
        .sort((a, b) => a[0].localeCompare(b[0])));
    if ( snapshot._comment === undefined ) {
        snapshot._comment = 'Written by tools/scan.mjs. _findings is the ' +
            'tenant baseline: a finding is new the first time it appears here ' +
            'and known ever after, so a run reports change rather than state.';
    }
    await fs.writeFile(snapshotPath,
        JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    if ( post === false ) {
        console.log('');
        console.log('baseline written for ' + current.size + ' findings - ' +
            'commit it, the diff is the record');
        return 0;
    }

    // Only the actionable kinds are ever filed. An unreachable site and a
    // page that stopped loading its CMP are for a human to read, not for an
    // issue that will be reopened every run.
    if ( fresh.length === 0 ) {
        console.log('');
        console.log('nothing new to file - every finding above was already in ' +
            'tools/snapshot.json, so the CMPs have not changed since it');
        return 0;
    }
    const toFile = forFiling(fresh);
    console.log('');
    // A CEILING, because this runs unattended on a schedule. A vendor shipping
    // one build can add several markers at once, and a maintainer adding a
    // family's tenants adds every finding they carry in one go - the run that
    // follows would file the lot. Ten is enough to describe a real change and
    // few enough to read; the rest stay in the report and in the baseline, so
    // they are not lost and are not new again next week either. Raising it is
    // a decision about how much unattended filing is wanted, not a constant to
    // tune by feel.
    const CEILING = 10;
    if ( toFile.length > CEILING ) {
        console.log('holding back ' + (toFile.length - CEILING) + ' of ' +
            toFile.length + ' new findings - filing the first ' + CEILING +
            ', the rest are in the report above and in the baseline:');
        for ( const row of toFile.slice(CEILING) ) {
            console.log('  not filed: ' + row.family + ' ' + row.kind + ': ' +
                row.detail);
        }
        console.log('');
    }
    const unfiled = [];
    for ( const row of toFile.slice(0, CEILING) ) {
        const id = issueId(row);
        const already = existing.find(issue =>
            (issue.body || '').includes(id));
        if ( already !== undefined ) {
            console.log('already open as #' + already.number + ': ' +
                row.kind + ' ' + row.detail);
            continue;
        }
        // One refusal must not stop the rest: the baseline is already
        // written, so a finding not filed here is never filed at all.
        try {
            fileIssue(row, row.sites);
        } catch ( ex ) {
            console.log('could not file: ' + row.family + ' ' + row.kind +
                ': ' + row.detail + ' - ' + String(ex && ex.message || ex)
                .split('\n')[0] + ' - left out of the baseline, so the next ' +
                'run files it');
            // Each finding under it, as the baseline keys them one by one.
            for ( const detail of [ row.detail, ...(row.also || []) ] ) {
                unfiled.push(fingerprint({ ...row, detail }));
            }
        }
    }
    // The baseline was written before filing, and a finding in it is known
    // for ever after: one GitHub refused - a rate limit, an outage - would
    // never be filed. Taken back out, it is new again next run.
    if ( unfiled.length !== 0 ) {
        for ( const key of unfiled ) { delete snapshot._findings[key]; }
        await fs.writeFile(snapshotPath,
            JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    }
    return 0;
};

process.exitCode = await main();
