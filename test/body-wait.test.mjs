/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    A LOCATOR FRAME WAITS FOR A BODY ONLY WHILE THE DOCUMENT IS ARRIVING.

    The IAB locator frames go in document.body, so a resource that runs
    before there is one retries on a short timer. A document that has
    finished loading without a body never grows one, and these retried every
    5ms for as long as the page stayed open. The families that watched
    readyState already stopped; these four did not.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadResources, settle } from './helpers.mjs';

let resources;

before(async ( ) => {
    resources = await loadResources();
});

// A finished document with its body taken away, and a count of the 5ms
// timers the resource sets over the next 200ms.
const shortTimers = async name => {
    const dom = new JSDOM(
        '<!doctype html><html><head></head><body></body></html>',
        {
            url: 'https://www.example.com/', runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        }
    );
    const w = dom.window;
    await settle(20);
    assert.equal(w.document.readyState, 'complete');
    w.document.documentElement.removeChild(w.document.body);
    let count = 0;
    const original = w.setTimeout.bind(w);
    w.setTimeout = (fn, ms, ...rest) => {
        if ( ms === 5 ) { count += 1; }
        return original(fn, ms, ...rest);
    };
    const tag = w.document.createElement('script');
    tag.textContent = resources.get(name);
    w.document.head.append(tag);
    await settle(200);
    w.close();
    return count;
};

describe('locator frames on a finished document with no body', ( ) => {
    for ( const name of [
        'rcs-reject.js', 'trustarc-reject.js', 'fundingchoices-reject.js',
    ] ) {
        it(name + ' stops waiting for a body', async ( ) => {
            // Before this, each set about 39 in the 200ms.
            assert.ok(await shortTimers(name) <= 2);
        });
    }
});
