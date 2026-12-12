/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    extra/liveramp-launchpad.js is not a cookie-consent resource and is not
    built into dist/, so it is read from extra/ - but still through
    parseResources, so the uBO line rules that drop the header are exercised
    the way they ship.

    Every expectation was read off launchpad.privacymanager.io/latest/
    launchpad.bundle.js (2.0.3, 200888 bytes, not minified) and three tenant
    wrappers. See extra/liveramp-launchpad.md.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { parseResources, settle } from './helpers.mjs';

const HERE = path.join(import.meta.dirname, '..', 'extra', 'liveramp-launchpad.js');
let code = '';
let header = '';

before(async ( ) => {
    header = await fs.readFile(HERE, 'utf8');
    code = parseResources(header).get('liveramp-launchpad.js');
    assert.ok(typeof code === 'string' && code.length !== 0);
});

// Their wrapper's stub, reduced: a queue, start, ping answered loaded:false,
// and the postMessage relay to whatever __launchpad is by then. It stands
// aside where a __launchpad function is already up, as theirs does.
const STUB = `(function() {
    if ( typeof window.__launchpad === 'function' ) { return; }
    var queue = [];
    window.__launchpad = function(c, v, cb, p) {
        if ( c === 'ping' ) { if ( typeof cb === 'function' ) { cb({ loaded: false, apiVersion: '1.0' }, true); } return; }
        queue.push([ c, v, cb, p ]);
    };
    window.__launchpad.commandQueue = queue;
    window.__launchpad.start = function() {};
    window.addEventListener('message', function(ev) {
        var call = ev.data && ev.data.__launchpadCall;
        if ( !call ) { return; }
        window.__launchpad(call.command, call.version, function(value, ok) {
            ev.source.postMessage({ __launchpadReturn: { returnValue: value, success: ok, callId: call.callId, command: call.command } }, '*');
        }, call.parameter);
    });
})();`;

// What a page does with it: listeners for their events, in a log.
const LISTEN = `window.heard = [];
['isLoaded', 'isReady', 'atsWrapperNotLoaded', 'atsWrapperLoaded'].forEach(function(name) {
    window.__launchpad('addEventListener', 1, function(e, ok) { window.heard.push(e.event + ':' + ok); }, name);
});
window.__launchpad('ecst', 1, function() { window.ecstAnswered = true; }, {});`;

const page = (head, body = '') => new JSDOM(
    '<!doctype html><html><head>' + head + '</head><body>' + body + '</body></html>',
    { url: 'https://www.example.com/', runScripts: 'dangerously',
      virtualConsole: new VirtualConsole() }).window;
const tag = text => '<script>' + text + '</script>';

describe('extra/liveramp-launchpad.js', ( ) => {
    // As a redirect: their wrapper's stub is up and has queued the page's
    // calls; this arrives in its place, and their onload calls start.
    it('takes over their stub\'s queue, and answers in their order', async ( ) => {
        const w = page(tag(STUB) + tag(LISTEN));
        const scripts = w.document.scripts.length;
        w.eval(code);
        w.__launchpad.start({ id: 'x', atsRules: [] });
        await settle(30);
        assert.deepEqual(Array.from(w.heard),
            [ 'isLoaded:true', 'isReady:true', 'atsWrapperNotLoaded:true' ]);
        let pong = null;
        w.__launchpad('ping', 1, (value, ok) => { pong = [ value, ok ]; });
        assert.deepEqual(JSON.parse(JSON.stringify(pong)), [ {
            loaded: true, status: 'loaded', apiVersion: '1.0',
            libraryVersion: 2, atsLoaded: false,
        }, true ]);
        // ATS never comes, so neither does an answer to ecst - as theirs.
        assert.equal(w.ecstAnswered, undefined);
        // Nothing loaded, nothing stored.
        assert.equal(w.document.scripts.length, scripts);
        assert.equal(w.document.cookie, '');
        assert.equal(w.localStorage.length, 0);
    });

    // As a scriptlet: up before their wrapper, whose stub stands aside, and
    // ready only once the page below has added its listeners.
    it('is ready after the page\'s own listeners, at document_start', async ( ) => {
        const w = page(tag(code) + tag(STUB), tag(LISTEN));
        await settle(30);
        assert.equal(w.__launchpad.consentRR, true, 'their stub stood aside');
        assert.deepEqual(Array.from(w.heard),
            [ 'isLoaded:true', 'isReady:true', 'atsWrapperNotLoaded:true' ]);
    });

    // A frame asks through their stub's relay, which calls whatever
    // __launchpad is now.
    it('answers a frame through their stub\'s relay', async ( ) => {
        const w = page(tag(STUB));
        w.eval(code);
        const replies = [];
        w.addEventListener('message', ev => {
            if ( ev.data && ev.data.__launchpadReturn ) { replies.push(ev.data.__launchpadReturn); }
        });
        // jsdom's postMessage leaves source null; a frame's message has one.
        w.dispatchEvent(new w.MessageEvent('message', {
            data: { __launchpadCall: { command: 'ping', version: 1, callId: 'c1' } },
            source: w,
        }));
        await settle(30);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].callId, 'c1');
        assert.equal(replies[0].returnValue.loaded, true);
    });

    it('answers their other commands as theirs does', async ( ) => {
        const w = page('');
        w.eval(code);
        await settle(30);
        const out = [];
        const record = (value, ok) => { out.push(JSON.stringify([ value, ok ])); };
        w.__launchpad('ping', 2, record);
        w.__launchpad('addEventListener', 1, record);
        w.__launchpad('removeEventListener', 1, record, 'isReady');
        w.__launchpad('removeEventListener', 1, record);
        w.__launchpad('removeEventListener', 1, record, 7);
        w.__launchpad('nonsense', 1, record);
        assert.deepEqual(out, [
            '[null,false]',
            '[{"error":"Event not provided"},false]',
            '[true,null]',
            '[true,null]',
            '[false,null]',
        ]);
    });

    // Before ready theirs runs only ping, ecst and addEventListener; the
    // rest it queues behind ATS loading, which never comes. So a removal
    // made that early never runs, and its listener still hears isReady.
    it('never runs what theirs holds behind ATS', async ( ) => {
        const w = page(tag(STUB) + tag(LISTEN));
        w.__launchpad('removeEventListener', 1, value => { w.removed = value; }, 'isReady');
        w.eval(code);
        await settle(30);
        assert.equal(w.removed, undefined);
        assert.deepEqual(Array.from(w.heard),
            [ 'isLoaded:true', 'isReady:true', 'atsWrapperNotLoaded:true' ]);
        // Once ready, it runs.
        w.__launchpad('removeEventListener', 1, value => { w.removed = value; }, 'isReady');
        assert.equal(w.removed, true);
    });

    // Their bundle's last lines put their start on whatever __launchpad
    // is, and their init stops if that carries VERSION (2.0.3, lines
    // 2150-2158 and 6226-6229). So with the scriptlet up and their bundle
    // loading anyway, theirs never takes over.
    it('keeps theirs out if their bundle loads anyway', async ( ) => {
        const THEIRS = `(function() {
            var lp = window.__launchpad || {};
            lp.start = function() {
                var VERSION = (window.__launchpad || {}).VERSION;
                if ( VERSION ) { window.theirsStopped = true; return; }
                window.__launchpad = function theirs() {};
            };
        })();
        window.__launchpad.start({ atsRules: [] });`;
        const w = page(tag(code) + tag(STUB) + tag(THEIRS), tag(LISTEN));
        await settle(30);
        assert.equal(w.theirsStopped, true);
        assert.equal(w.__launchpad.consentRR, true);
    });

    it('stands aside for theirs, and for itself', ( ) => {
        const w = page('');
        const theirs = function() {};
        theirs.receiveMessage = function() {};
        w.__launchpad = theirs;
        w.eval(code);
        assert.equal(w.__launchpad, theirs);
        const fresh = page('');
        fresh.eval(code);
        const first = fresh.__launchpad;
        fresh.eval(code);
        assert.equal(fresh.__launchpad, first);
    });
});

describe('filters, liveramp-launchpad', ( ) => {
    it('carries the redirect on their bundle, and the Chromium form', ( ) => {
        const rules = header.split('\n')
            .map(line => line.replace(/^\/\/\s*/, '').trim());
        const redirect = '||launchpad.privacymanager.io/*/launchpad.bundle.js' +
            '$script,redirect=liveramp-launchpad.js';
        assert.ok(rules.includes(redirect));
        assert.ok(rules.includes('example.com##+js(liveramp-launchpad)'));
        // The url all three wrappers load, matched the way uBO reads the
        // rule: || a host boundary, * anything.
        const url = 'https://launchpad.privacymanager.io/latest/launchpad.bundle.js';
        const body = redirect.slice(2, redirect.indexOf('$'));
        const pattern = new RegExp('^[a-z]+://(?:[^/]*\\.)?' +
            body.split('*').map(part => part.replace(/[.?+^${}()|[\]\\/]/g, '\\$&')).join('.*'));
        assert.ok(pattern.test(url), body);
    });
});
