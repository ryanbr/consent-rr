/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    The shared pass, src/shared/lib/deferred.js: what a pass is handed, and
    what consentRRDeferredFind finds with it. The families that opt in are
    tested in their own files - their late-tag tests go through the narrowed
    path, and fail with it broken - so these pin the helper itself, and that
    the narrowing actually happens.

*/

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadResources, settle } from './helpers.mjs';

const HELPER = readFileSync(
    new URL('../src/shared/lib/deferred.js', import.meta.url), 'utf8'
) + ';window.__find = consentRRDeferredFind;' +
    'window.__deferred = consentRRDeferred;';

// Copied out of the page's realm, so a deep comparison sees the values.
const plain = value => JSON.parse(JSON.stringify(value));

const page = (body = '<p id="content">x</p>') => {
    const w = new JSDOM('<!doctype html><html><head></head><body>' + body +
        '</body></html>', {
        url: 'https://a.example/', runScripts: 'outside-only',
        virtualConsole: new VirtualConsole(),
    }).window;
    w.eval(HELPER);
    return w;
};

// A scan that records what each pass was handed: undefined for the whole
// document, or the list of added elements.
const watch = w => {
    const handed = [];
    w.__deferred(w, w.document, added => {
        handed.push(Array.isArray(added) ? added.map(n => n.id || n.tagName) : 'whole');
        return 0;
    }, '');
    return handed;
};

describe('deferred, what a pass is handed', ( ) => {
    it('hands the first pass the whole document', async ( ) => {
        const w = page();
        await settle(50);
        assert.deepEqual(plain(watch(w)), [ 'whole' ]);
    });

    it('hands a pass after load the elements added since the last', async ( ) => {
        const w = page();
        await settle(50);
        const handed = watch(w);
        const one = w.document.createElement('div');
        one.id = 'one';
        one.innerHTML = '<span id="inner"></span>';
        w.document.body.appendChild(one);
        w.document.body.appendChild(w.document.createTextNode('text'));
        const two = w.document.createElement('p');
        two.id = 'two';
        w.document.body.appendChild(two);
        await settle(200);
        assert.deepEqual(plain(handed), [ 'whole', [ 'one', 'two' ] ],
            'elements only, each once, not their contents and not text');
    });

    it('hands the whole document to a batch too large to narrow', async ( ) => {
        const w = page();
        await settle(50);
        const handed = watch(w);
        for ( let i = 0; i < 65; i += 1 ) {
            w.document.body.appendChild(w.document.createElement('i'));
        }
        await settle(200);
        assert.deepEqual(handed, [ 'whole', 'whole' ]);
    });

    it('hands the whole document to every pass while the page loads', async ( ) => {
        let state = 'loading';
        const w = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
            url: 'https://a.example/', runScripts: 'outside-only',
            virtualConsole: new VirtualConsole(),
            beforeParse: ww => {
                Object.defineProperty(ww.document, 'readyState',
                    { get: ( ) => state, configurable: true });
                // jsdom's own ready events come at once; held back while
                // the test says the page is still loading.
                for ( const type of [ 'DOMContentLoaded', 'load' ] ) {
                    ww.addEventListener(type, event => {
                        if ( state === 'loading' ) {
                            event.stopImmediatePropagation();
                        }
                    }, true);
                }
            },
        }).window;
        w.eval(HELPER);
        const handed = watch(w);
        w.document.body.appendChild(w.document.createElement('b'));
        await settle(200);
        assert.deepEqual(plain(handed), [ 'whole', 'whole' ]);
        state = 'complete';
    });
});

describe('deferred, consentRRDeferredFind', ( ) => {
    it('searches the whole document without a list', ( ) => {
        const w = page('<i class="x" id="a"></i><b><i class="x" id="b"></i></b>');
        assert.deepEqual(plain(w.__find(w.document, undefined, '.x').map(n => n.id)),
            [ 'a', 'b' ]);
    });

    it('finds the added element itself and what is inside it', ( ) => {
        const w = page('<i class="x" id="a"></i>' +
            '<div id="d"><i class="x" id="b"></i></div>');
        const added = [ w.document.getElementById('d') ];
        assert.deepEqual(plain(w.__find(w.document, added, '.x').map(n => n.id)), [ 'b' ]);
        const self = [ w.document.getElementById('a') ];
        assert.deepEqual(plain(w.__find(w.document, self, '.x').map(n => n.id)), [ 'a' ]);
    });

    it('returns them in document order, not in the order they came', ( ) => {
        const w = page('<i class="x" id="first"></i><i class="x" id="second"></i>');
        const d = w.document;
        const added = [ d.getElementById('second'), d.getElementById('first') ];
        assert.deepEqual(plain(w.__find(d, added, '.x').map(n => n.id)),
            [ 'first', 'second' ]);
    });

    it('skips an element taken out again, and counts one twice once', ( ) => {
        const w = page('<div id="d"><i class="x" id="a"></i></div>');
        const d = w.document;
        const gone = d.createElement('i');
        gone.className = 'x';
        const added = [ d.getElementById('d'), d.getElementById('a'), gone ];
        assert.deepEqual(plain(w.__find(d, added, '.x').map(n => n.id)), [ 'a' ]);
    });
});

// The point of it: after load, a change that brings no parked tag sends no
// family's scan over the whole document. Each is booted with the settings its
// own tests use, which is what makes it start watching at all; the build
// before this change searched the page here for every one of them.
const FAMILIES = [
    { name: 'termly-reject.js' },
    { name: 'cookieyes-reject-unblock.js' },
    { name: 'consentmanager-reject-unblock.js' },
    { name: 'complianz-accept.js' },
    { name: 'webtoffee-reject.js' },
    {
        name: 'webtoffee-reject-unblock.js',
        before: 'window.Cli_Data = { strictlyEnabled: [ "necessary" ] };',
    },
    {
        name: 'cookiez-reject-unblock.js',
        before: 'window.cookiezBannerSettings = { cookiesHash: "h",' +
            ' settings: { consentExpiration: 180 } };',
    },
    {
        name: 'iubenda-reject-unblock.js',
        before: 'window._iub = window._iub || {};' +
            ' _iub.csConfiguration = { siteId: 1234567, cookiePolicyId: 7654321,' +
            ' lang: "it", perPurposeConsent: true, purposes: "1,2,3,4,5" };',
    },
    {
        name: 'civic-reject-unblock.js',
        after: 'CookieControl.load({ optionalCookies: [' +
            ' { name: "embedded", label: "Embedded content" } ] });',
    },
];

describe('deferred, narrowing in each family', ( ) => {
    let resources;
    before(async ( ) => {
        resources = await loadResources();
    });

    for ( const family of FAMILIES ) {
        it(family.name + ' does not search the page for an unrelated change',
            async ( ) => {
            const script = code => code ? '<script>' + code + '</script>' : '';
            const w = new JSDOM('<!doctype html><html><head>' +
                script(family.before) +
                script(resources.get(family.name)) +
                script(family.after) +
                '</head><body><p>x</p></body></html>', {
                url: 'https://a.example/', runScripts: 'dangerously',
                virtualConsole: new VirtualConsole(),
            }).window;
            await settle(150);
            const whole = [];
            const qsa = w.document.querySelectorAll;
            w.document.querySelectorAll = function(selector) {
                whole.push(String(selector));
                return qsa.call(this, selector);
            };
            w.document.body.appendChild(w.document.createElement('span'));
            await settle(200);
            assert.deepEqual(plain(whole), []);
        });
    }
});
