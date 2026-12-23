/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    src/shared/lib/scheme.js, the one rule thirteen resources ask before they
    free a url onto a live attribute. It had no test of its own: every pin on
    it was a family's behaviour, which is why the script half of the data: rule
    could sit unimplemented here while iubenda, cookiescript and cookiefirst
    each wrote it for themselves, and while two families pinned the opposite.

*/

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';

const LIB = readFileSync(
    new URL('../src/shared/lib/scheme.js', import.meta.url), 'utf8'
);

const w = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'dangerously',
}).window;
w.eval(LIB + '\nwindow.consentRRFreeable = consentRRFreeable;');
const node = tag => w.document.createElement(tag);
const freeable = (url, tag) => w.consentRRFreeable(url, node(tag));

/******************************************************************************/

describe('scheme.js, a url that runs as code', ( ) => {
    // Read as a browser reads a scheme, which is the whole point of the
    // normalising above it: any case, leading control characters and spaces
    // dropped, a tab or newline inside it ignored.
    const SPELLINGS = [
        'javascript:alert(1)',
        'JaVaScRiPt:alert(1)',
        ' javascript:alert(1)',
        '\u0000javascript:alert(1)',
        'java\tscript:alert(1)',
        'java\nscript:alert(1)',
        'java\rscript:alert(1)',
        'javascript:alert(1)//captcha',
    ];

    it('is refused on every element, however it is spelled', ( ) => {
        for ( const tag of [ 'SCRIPT', 'IFRAME', 'EMBED', 'OBJECT', 'IMG', 'A', 'LINK' ] ) {
            for ( const url of SPELLINGS ) {
                assert.equal(freeable(url, tag), false, tag + ' ' + JSON.stringify(url));
            }
        }
    });

    it('does not refuse a url that merely contains the word', ( ) => {
        for ( const url of [
            'https://a.example/javascript:alert(1)',
            'https://a.example/x.js?u=javascript:alert(1)',
            '/javascript/a.js',
        ] ) {
            assert.equal(freeable(url, 'SCRIPT'), true, url);
        }
    });
});

describe('scheme.js, a url that carries its own content', ( ) => {
    // On a script a data: url is code this origin runs, and on anything that
    // renders a document it is a visitor's markup painted in the page. An
    // image is the opposite case: a data:image is a real inline image and
    // these CMPs free them.
    const REFUSES = [ 'SCRIPT', 'IFRAME', 'FRAME', 'EMBED', 'OBJECT' ];
    const ALLOWS = [ 'IMG', 'SOURCE', 'LINK', 'A', 'VIDEO', 'AUDIO' ];

    it('is refused where the element runs or renders it', ( ) => {
        for ( const tag of REFUSES ) {
            for ( const url of [
                'data:text/javascript,alert(1)',
                'DATA:text/javascript,alert(1)',
                ' data:text/html,<svg onload=alert(1)>',
                'da\tta:text/html,x',
            ] ) {
                assert.equal(freeable(url, tag), false, tag + ' ' + url);
            }
        }
    });

    it('is allowed where it is a real inline asset', ( ) => {
        for ( const tag of ALLOWS ) {
            assert.equal(
                freeable('data:image/gif;base64,R0lGODlhAQABAAAAACw=', tag), true, tag
            );
        }
    });

    it('leaves every other scheme alone, on every element', ( ) => {
        for ( const tag of REFUSES.concat(ALLOWS) ) {
            for ( const url of [
                'https://a.example/x.js', 'http://a.example/x.js',
                '//a.example/x.js', '/x.js', 'x.js', '',
                'blob:https://a.example/deadbeef', 'vbscript:msgbox(1)',
            ] ) {
                assert.equal(freeable(url, tag), true, tag + ' ' + url);
            }
        }
    });
});

describe('scheme.js, what it is asked with', ( ) => {
    it('answers for a url that is not a string', ( ) => {
        for ( const url of [ null, undefined, 0, {}, [] ] ) {
            assert.equal(typeof freeable(url, 'SCRIPT'), 'boolean', String(url));
        }
    });

    it('answers for a node it cannot read', ( ) => {
        for ( const bad of [ null, undefined, {}, 'SCRIPT' ] ) {
            assert.equal(w.consentRRFreeable('javascript:alert(1)', bad), false);
            assert.equal(w.consentRRFreeable('https://a.example/x.js', bad), true);
        }
    });
});
