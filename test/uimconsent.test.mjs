/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { filtersText, loadResources, versions } from './helpers.mjs';

// The browser's own submit, which jsdom does not implement: recorded instead.
const NATIVE =
    'window.SENT = [];' +
    'HTMLFormElement.prototype.submit = function() { SENT.push(this.method + " " + this.action); };';

// Their redirect, as web.de's pages carry it first in <head>: a POST form to
// the wall, a body made to hold it, and submit().
const wall = (action, field, shadow = false) =>
    '(function() {' +
    '  const form = document.createElement("form");' +
    '  form.method = "post";' +
    '  form.action = "' + action + '";' +
    '  const input = document.createElement("input");' +
    '  input.type = "hidden"; input.name = "' + field + '"; input.value = location.href;' +
    '  form.appendChild(input);' +
    // A browser lets a control named action stand in for form.action, and
    // jsdom does not: modelled as that override.
    (shadow ? '  Object.defineProperty(form, "action", { value: input });' : '') +
    '  document.body = document.createElement("body");' +
    '  document.body.appendChild(form).submit();' +
    '})();';

const HOME = 'https://web.de/';
const ARTICLE = 'https://web.de/magazine/sport/x-43102756';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('uimconsent-reject.js');
});

const script = code => '<script>' + code + '</' + 'script>';

// The resource inline in <head>, before their script, as a scriptlet runs.
const open = (url, headScript, extra = '') => {
    const logs = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('info', line => logs.push(line));
    const dom = new JSDOM('<!DOCTYPE html><html><head>' +
        script(NATIVE) + script(reject) + script(headScript) +
        '</head><body class="page"><main id="content">Artikel</main>' + extra + '</body></html>',
        { url, runScripts: 'dangerously', virtualConsole });
    return { w: dom.window, logs };
};

describe('uimconsent-reject', ( ) => {
    it('is in the filter list and has a version', ( ) => {
        assert.match(filtersText, /^web\.de##\+js\(uimconsent-reject\)$/m);
        assert.equal(versions.uimconsent, '1.0.0');
    });

    it('keeps the homepage off the wall, with the page its own body', ( ) => {
        const { w, logs } = open(HOME, wall('https://web.de/consent-management/', 'origin'));
        assert.deepEqual([ ...w.SENT ], []);
        const bodies = w.document.querySelectorAll('html > body');
        assert.equal(bodies.length, 1);
        assert.equal(bodies[0].className, 'page');
        assert.equal(w.document.getElementById('content').textContent, 'Artikel');
        assert.equal(w.document.querySelector('form'), null);
        assert.match(logs.join('\n'), /uimconsent-reject .* wall=refused/);
    });

    it('keeps the magazine off its own wall', ( ) => {
        const { w } = open(ARTICLE, wall('https://web.de/magazine/consent-management/', 'redirectUrl'));
        assert.deepEqual([ ...w.SENT ], []);
        assert.equal(w.document.querySelectorAll('html > body').length, 1);
    });

    // A control named action would stand in for form.action.
    it('reads the action through the prototype, past a control named action', ( ) => {
        const { w } = open(HOME, wall('https://web.de/consent-management/', 'action', true));
        assert.deepEqual([ ...w.SENT ], []);
    });

    it('lets every other form go', ( ) => {
        const { w, logs } = open(HOME, '', '<form id="a" method="post" action="/suche/"></form>' +
            '<form id="b" method="get" action="/consent-management/"></form>' +
            '<form id="c" method="post" action="https://example.test/consent-management/"></form>' +
            '<form id="d" method="post" action="/consent-management/x"></form>');
        for ( const id of [ 'a', 'b', 'c', 'd' ] ) { w.document.getElementById(id).submit(); }
        assert.deepEqual([ ...w.SENT ], [
            'post https://web.de/suche/',
            'get https://web.de/consent-management/',
            'post https://example.test/consent-management/',
            'post https://web.de/consent-management/x',
        ]);
        assert.deepEqual(logs, []);
    });

    it('wraps submit once when run twice', ( ) => {
        const { w } = open(HOME, '');
        const first = w.HTMLFormElement.prototype.submit;
        w.eval(reject);
        assert.equal(w.HTMLFormElement.prototype.submit, first);
    });
});
