/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Reading filters/*.txt the way uBO would. Extracted from tools/scan.mjs so
    that tools/live.mjs decides "would this request be redirected" with the SAME
    code the scan uses, rather than a second parser written to agree with it.
    A second parser is how a check passes while the rule it stands for does not
    match anything, and this repo has already paid for that once: an example
    rule in a comment compiled to a regex nobody had read.

*/

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/******************************************************************************/

export const SEPARATOR = '(?:[/?&=:;]|$)';

export const toRegExp = pattern => {
    // A pattern between slashes is a regex to uBO, and was escaped here as
    // text - tarteaucitron's hashed-build rule could match nothing, so a
    // tenant loading one would read as an uncovered endpoint. Its options
    // start after the closing slash: a $ inside the regex is the regex's.
    const regex = /^\/(.+)\/(?:\$.*)?$/.exec(pattern);
    if ( regex !== null ) { return new RegExp(regex[1], 'i'); }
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

/******************************************************************************/

// uBO's option names for a request type, against the names a browser's devtools
// protocol uses. Only the four that filters/ actually spends are here; an
// option this does not know makes the rule type-less, which matches any type,
// and that is uBO's own reading of a rule with no type option.
const TYPES = {
    script: [ 'script' ],
    xhr: [ 'xhr', 'fetch' ],
    subdocument: [ 'document', 'iframe' ],
    stylesheet: [ 'stylesheet' ],
};

// Options that say nothing about whether a request matches. `important` only
// settles a rule against a competing exception, and `redirect`/`redirect-rule`
// is read separately for the resource name.
const IGNORED = new Set([ 'important', 'redirect', 'redirect-rule', '' ]);

/**
 * Every $redirect= rule of one family, parsed.
 *
 * Each rule carries the regex its pattern compiles to, the resource it names,
 * the request types it is scoped to (empty means any), and the domains a
 * domain= option confines it to (empty means any). The scan's rule matcher
 * still ignores domain=, which is a known gap recorded in AGENTS.md; honouring
 * it here is cheap and keeps a scoped rule from looking like it fires
 * everywhere.
 */
export const redirectRules = async family => {
    let text = '';
    try {
        text = await fs.readFile(
            path.join(root, 'filters', family + '.txt'), 'utf8');
    } catch ( ex ) {
        return [];
    }
    const rules = [];
    for ( const line of text.split('\n') ) {
        const raw = line.trim();
        if ( raw === '' || raw.startsWith('!') || raw.startsWith('[') ) {
            continue;
        }
        const dollar = raw.indexOf('$');
        if ( dollar === -1 ) { continue; }
        const types = new Set();
        const domains = [];
        let token = '';
        for ( const option of raw.slice(dollar + 1).split(',') ) {
            const [ name, value = '' ] = option.split(/=(.*)/);
            if ( name === 'redirect' || name === 'redirect-rule' ) {
                // A priority rides on the token as redirect=name:10, and only
                // settles competing redirects - the resource is the name.
                token = value.split(':')[0];
                continue;
            }
            if ( name === 'domain' ) {
                domains.push(...value.split('|').filter(Boolean));
                continue;
            }
            if ( IGNORED.has(name) ) { continue; }
            if ( TYPES[name] !== undefined ) {
                for ( const t of TYPES[name] ) { types.add(t); }
            }
        }
        if ( token === '' ) { continue; }
        rules.push({
            raw,
            family,
            token,
            types,
            domains,
            matcher: toRegExp(raw),
        });
    }
    return rules;
};

/**
 * Would this request be redirected, and to what?
 *
 * `type` is the browser's own name for the request type. `origin` is the
 * hostname of the page making it, which only a domain= rule reads.
 */
export const matchRedirect = (rules, url, type, origin) => {
    for ( const rule of rules ) {
        if ( rule.types.size !== 0 && rule.types.has(type) === false ) {
            continue;
        }
        if ( rule.domains.length !== 0 ) {
            const ok = rule.domains.some(d =>
                origin === d || origin.endsWith('.' + d));
            if ( ok === false ) { continue; }
        }
        if ( rule.matcher.test(url) === false ) { continue; }
        return rule;
    }
    return null;
};
