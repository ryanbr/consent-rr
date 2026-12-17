/*******************************************************************************
    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later
*/

// What a visitor's post can carry past a sanitiser - DOMPurify's defaults
// keep <a>, class and data-* - under every resource at once. Each CMP's
// marker for a tag released on a refusal, on tags no CMP releases, with
// every url attribute any resource reads set to javascript:. A resource
// that turns any of it into a live url, a handler or a script has the bug
// found one resource at a time in tarteaucitron and termly, by report, and
// in iubenda and cookiescript. Not covered here: what a CMP releases only
// once the site's own config call is made (tarteaucitron, civic).

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';

import { loadResources, runDom, settle } from './helpers.mjs';

const MARKERS = [
    'data-categories="essential"',                                  // termly
    'data-cookiescript="accepted" data-cookiecategory="strict"',    // cookiescript
    'class="_iub_cs_activate"',                                     // iubenda
    'data-cookieconsent="necessary"',                               // cookiebot
    'data-cookiefirst-category="necessary"',                        // cookiefirst
    'data-category-consent="cookie_cat_necessary"',                 // cookieinformation
    'data-consent-category="necessary"',                            // cookietractor
    'class="optanon-category-C0001"',                               // onetrust
    'data-cc-category="necessary"',                                 // civic
    'data-category="marketing" data-service="x"',                   // complianz
    'class="cmplazyload"',                                          // consentmanager
    'data-cli-class="cli-blocker-script" data-cli-script-type="necessary"' +
        ' data-cli-block="false"',                                  // webtoffee
    'data-ta-blocked="1"',                                          // trustarc
];

// iubenda builds its names, so they are not in its text to be found.
const BUILT = [ 'data-suppressedsrc', 'data-suppressedhref' ];

// The attributes a url in them runs from, on the tags it runs from: a src
// on an <a> or a <div> does nothing.
const LIVE = {
    A: 'href', AREA: 'href', IFRAME: 'src', FRAME: 'src', EMBED: 'src',
    SCRIPT: 'src', OBJECT: 'data', FORM: 'action', BUTTON: 'formaction',
    INPUT: 'formaction',
};
const BAD = /^(?:javascript|vbscript|data):/i;

let resources;
let page;

before(async ( ) => {
    resources = await loadResources();
    const names = new Set(BUILT);
    for ( const code of resources.values() ) {
        for ( const name of code.match(/data-[a-z0-9-]*(?:src|href|url)[a-z0-9-]*/g) || [] ) {
            names.add(name);
        }
    }
    const tags = [];
    for ( const value of [ 'javascript:alert(1)', 'https://evil.test/x.js' ] ) {
        const urls = Array.from(names, name => name + '="' + value + '"').join(' ');
        for ( const marker of MARKERS ) {
            for ( const tag of [ 'a', 'div' ] ) {
                tags.push('<' + tag + ' ' + marker + ' ' + urls + '>x</' + tag + '>');
            }
        }
    }
    page = '<!doctype html><html lang="it"><head></head><body><p>' +
        tags.join('') + '</p></body></html>';
});

// Browsers drop tabs and newlines in a scheme, and leading control
// characters and spaces, before they read it.
const scheme = value => String(value).replace(/[\t\n\r]/g, '').replace(/^[\0- ]+/, '');

const live = w => {
    const out = [];
    for ( const node of w.document.querySelectorAll('*') ) {
        for ( const { name, value } of Array.from(node.attributes) ) {
            if ( /^on/i.test(name) || name === 'srcdoc' ||
                LIVE[node.tagName] === name && BAD.test(scheme(value)) )
            {
                out.push(node.tagName + ' ' + name + '=' + value);
            }
        }
        if ( node.tagName === 'SCRIPT' && /evil\.test/.test(node.getAttribute('src') || '') ) {
            out.push('SCRIPT src=' + node.getAttribute('src'));
        }
    }
    return out;
};

describe('attacker markup, under every resource', ( ) => {
    it('finds every resource, and markup to run them over', ( ) => {
        assert.ok(resources.size > 60, String(resources.size));
        assert.ok(page.includes('data-suppressedhref="javascript:'));
        assert.ok(page.includes('data-cmplz-src="javascript:'));
    });

    it('turns none of it into a live url, a handler or a script', async ( ) => {
        const found = [];
        for ( const [ name, code ] of resources ) {
            const dom = runDom(code, 'https://www.example.com/', page, w => {
                // iubenda frees nothing without its page's configuration.
                w._iub = { csConfiguration: { siteId: 1, cookiePolicyId: 1,
                    lang: 'it', perPurposeConsent: true } };
            });
            await settle(60);
            for ( const entry of live(dom.window) ) {
                found.push(name + ': ' + entry);
            }
            dom.window.close();
        }
        assert.deepEqual(found, []);
    });
});
