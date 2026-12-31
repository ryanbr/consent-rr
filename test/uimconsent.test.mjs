/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { filtersText, loadResources, runDom, versions } from './helpers.mjs';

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
        assert.match(filtersText, /^web\.de,gmx\.net,gmx\.at,gmx\.ch,mail\.com,gmx\.com,gmx\.es,gmx\.fr,gmx\.co\.uk##\+js\(uimconsent-reject\)$/m);
        assert.equal(versions.uimconsent, '1.0.1');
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

    // gmx.at and gmx.ch keep the record on www.gmx.net, and post there.
    it('keeps gmx.at off the wall it shares with gmx.net', ( ) => {
        const { w } = open('https://www.gmx.at/', wall('https://www.gmx.net/consent-management/', 'origin'));
        assert.deepEqual([ ...w.SENT ], []);
        assert.equal(w.document.querySelectorAll('html > body').length, 1);
    });

    it('keeps mail.com off its /consentpage', ( ) => {
        const { w } = open('https://www.mail.com/', wall('https://www.mail.com/consentpage', 'redirectUrl'));
        assert.deepEqual([ ...w.SENT ], []);
    });

    // The host is the filter's to choose, not this.
    it('refuses the wall on any host', ( ) => {
        const { w } = open(HOME, '', '<form id="c" method="post" action="https://example.test/consentpage"></form>');
        w.document.getElementById('c').submit();
        assert.deepEqual([ ...w.SENT ], []);
    });

    // A control named action would stand in for form.action.
    it('reads the action through the prototype, past a control named action', ( ) => {
        const { w } = open(HOME, wall('https://web.de/consent-management/', 'action', true));
        assert.deepEqual([ ...w.SENT ], []);
    });

    it('lets every other form go', ( ) => {
        const { w, logs } = open(HOME, '', '<form id="a" method="post" action="/suche/"></form>' +
            '<form id="b" method="get" action="/consent-management/"></form>' +
            '<form id="d" method="post" action="/consent-management/x"></form>' +
            '<form id="f" method="post" action="/consentpages"></form>');
        for ( const id of [ 'a', 'b', 'd', 'f' ] ) { w.document.getElementById(id).submit(); }
        assert.deepEqual([ ...w.SENT ], [
            'post https://web.de/suche/',
            'get https://web.de/consent-management/',
            'post https://web.de/consent-management/x',
            'post https://web.de/consentpages',
        ]);
        assert.deepEqual(logs, []);
    });

    it('wraps submit once when run twice', ( ) => {
        const { w } = open(HOME, '');
        const first = w.HTMLFormElement.prototype.submit;
        w.eval(reject);
        assert.equal(w.HTMLFormElement.prototype.submit, first);
    });

    // As the redirect for their permission client: the script that is
    // running is the page's own tag for it.
    const asClient = (src, page = '') => {
        const logs = [];
        const dom = runDom(reject, 'https://www.united-internet-media.de/de/x/',
            '<html><head><script src="' + src + '"></' + 'script></head><body><p>x</p></body></html>',
            w => {
                const tag = w.document.querySelector('script');
                Object.defineProperty(w.document, 'currentScript', { configurable: true, get: ( ) => tag });
                w.console.info = line => { logs.push(line); };
            });
        if ( page !== '' ) { dom.window.eval(page); }
        return { w: dom.window, logs };
    };

    it('is in the filter list as the permission client\'s redirect', ( ) => {
        assert.match(filtersText, /\/ppp\/js\/permission-client\.js\$script,redirect=uimconsent-reject\.js$/m);
    });

    it('stands in for their permission client: init answers and no layer follows', async ( ) => {
        const { w, logs } = asClient('https://dl.united-internet-media.de/permission/live/v1/ppp/js/permission-client.js',
            'window.INIT = window.PermissionClient.init({ portal: "uim", category: "permission" });');
        assert.equal(typeof w.INIT.then, 'function');
        assert.equal(await w.INIT, undefined);
        assert.equal(w.PermissionClient.consentRR.mode, 'reject');
        assert.equal(w.document.querySelector('iframe'), null);
        assert.match(logs.join('\n'), /layer=none/);
    });

    // Their footer reopens it with forcePermissionLayer; nothing opens.
    it('answers a second init, the footer\'s, the same way', async ( ) => {
        const { w } = asClient('https://dl.united-internet-media.de/permission/live/v1/ppp/js/permission-client.js',
            'PermissionClient.init({ portal: "uim" }); window.AGAIN = PermissionClient.init({ forcePermissionLayer: "onetrust" });');
        assert.equal(await w.AGAIN, undefined);
        assert.equal(w.document.querySelector('iframe'), null);
    });

    // An element's id is a window property, and their client is not there.
    it('stands in past an element named PermissionClient', ( ) => {
        const { w } = asClient('https://dl.united-internet-media.de/permission/live/v1/ppp/js/permission-client.js');
        assert.equal(w.PermissionClient.consentRR.mode, 'reject');
        const named = runDom(reject, 'https://www.united-internet-media.de/de/x/',
            '<html><head><script src="https://dl.united-internet-media.de/permission/live/v1/ppp/js/permission-client.js"></' +
            'script></head><body><div id="PermissionClient"></div></body></html>',
            win => {
                const tag = win.document.querySelector('script');
                Object.defineProperty(win.document, 'currentScript', { configurable: true, get: ( ) => tag });
            }).window;
        assert.equal(named.PermissionClient.consentRR.mode, 'reject');
        assert.equal(typeof named.PermissionClient.init, 'function');
    });

    it('defines no client as a scriptlet, or for another script', ( ) => {
        const { w } = open(HOME, '');
        assert.equal(w.PermissionClient, undefined);
        const other = asClient('https://dl.united-internet-media.de/permission/live/v1/ppp/js/permission-client-compat.js');
        assert.equal(other.w.PermissionClient, undefined);
    });
});
