/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

*/

// One reply per framed call, whatever the page brought with it.
//
// A publisher who pastes the IAB stub into the page gets its relay too - a
// message listener that hands a framed vendor's call to window.__tcfapi,
// which by then is the resource's, and posts the answer back. The resource's
// own relay answered the same message again: two replies to one callId. And
// a stub that keeps only a queue, with no relay, must still get its framed
// vendors one answer - which is why a resource cannot just stay quiet
// wherever a stub was there first. See src/shared/lib/relay.js.
//
// The page here is the shape that showed it: the stub inline in <head>, the
// resource after it where the CMP's tag was, a child frame for the vendor.
// jsdom's postMessage does not fill in the source a relay answers, so the
// vendor's message is dispatched as a browser would deliver it - a
// MessageEvent from the child frame - and the replies are what reaches the
// child.

import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadResources, settle } from './helpers.mjs';

// The IAB stub's shape, written for this test: a queue, and a relay that
// listens on the window without capturing, passes the call to whatever
// window.<api> is when it arrives, and posts the answer back to the frame.
const stub = (api, { relay = true, marker = '', flagged = false } = {}) => '(function() {' +
    ' var queue = [];' +
    (marker !== '' ? ' window.' + api + 'Manager = "' + marker + '";' : '') +
    ' window.' + api + ' = function() {' +
    '  var args = [].slice.call(arguments);' +
    '  if ( args.length === 0 ) { return queue; }' +
    '  queue.push(args);' +
    ' };' +
    // Didomi's snippet marks its stub, and theirs is what that layer answers.
    (flagged ? ' window.' + api + '.stub = true;' : '') +
    (relay
        ? ' window.addEventListener("message", function(e) {' +
          '  var data = e.data, json = typeof data === "string";' +
          '  if ( json ) { try { data = JSON.parse(data); } catch (x) { return; } }' +
          '  var call = data && data.' + api + 'Call;' +
          '  if ( !call ) { return; }' +
          '  var answer = function(value, ok) {' +
          '   var reply = { ' + api + 'Return: { returnValue: value,' +
          '    success: ok, callId: call.callId } };' +
          '   e.source.postMessage(json ? JSON.stringify(reply) : reply, "*");' +
          '  };' +
          // GPP's stub passes the callback second, and a version last.
          (api === '__gpp'
              ? '  window.__gpp(call.command, answer, call.parameter, call.version);'
              : '  window.' + api + '(call.command, call.version, answer, call.parameter);') +
          ' }, false);'
        : '') +
    '})();';

const CASES = [
    { resource: 'pubtech-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    // OpenCMP answers once their stub has put up window.__cmpConfig.
    { resource: 'opencmp-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        before: 'window.__cmpConfig = {};' },
    { resource: 'rcs-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    // Sirdata answers once their stub has put up __sdcmpapi.
    { resource: 'sirdata-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        before: 'window.__sdcmpapi = function() {};' },
    { resource: 'sirdata-reject.js', api: '__sdcmpapi', command: 'ping', version: 2,
        before: 'window.__sdcmpapi = function() {};' },
    { resource: 'appconsent-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'fundingchoices-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    // Funding Choices leaves a __uspapi it finds alone, as their own re-entry
    // test does, unless it carries the marker Google's own stand-in sets - so
    // that stand-in is the one stub that can be answered twice.
    { resource: 'fundingchoices-reject.js', api: '__uspapi', command: 'getUSPData', version: 1,
        marker: 'fc' },
    { resource: 'cookieyes-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'consentmanager-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'inmobi-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'inmobi-reject.js', api: '__gpp', command: 'ping', version: '1.1' },
    { resource: 'onetrust-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'onetrust-reject.js', api: '__gpp', command: 'ping', version: '1.1' },
    { resource: 'zdconsent-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'osano-reject.js', api: '__tcfapi', command: 'ping', version: 2 },
    { resource: 'osano-reject.js', api: '__gpp', command: 'ping', version: '1.1' },
    { resource: 'osano-reject.js', api: '__uspapi', command: 'getUSPData', version: 1 },
    // iubenda puts TCF in only where the site's configuration turns it on.
    { resource: 'iubenda-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        before: 'window._iub = { csConfiguration: { siteId: 1, cookiePolicyId: 2,' +
            ' enableTcf: true, gdprApplies: true } };' },
    { resource: 'civic-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        after: 'CookieControl.load({ iabCMP: true, optionalCookies: [] });' },
    // Usercentrics puts GPP in only on evidence the page has it - a stub
    // or a locator frame - and carries the TCF string in it, so it wants a
    // TCF stub beside. With no GPP stub there is nothing of theirs to answer.
    { resource: 'usercentrics-reject.js', api: '__gpp', command: 'ping', version: '1.1',
        before: 'window.__tcfapi = function() {};', needsStub: true },
    // Usercentrics puts TCF in only on evidence of a TCF tenant: a stub,
    // or a uc_tcf record from an earlier visit, which is the one case with
    // no stub of theirs to relay for it.
    { resource: 'usercentrics-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        before: 'localStorage.setItem("uc_tcf", "{}");' },
    // Ketch answers TCF and GPP only beside their own stubs,
    // plugins/v1/tcf/stub.js and plugins/v1/gpp/stub.js.
    { resource: 'ketch-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        needsStub: true },
    { resource: 'ketch-reject.js', api: '__gpp', command: 'ping', version: '1.1',
        needsStub: true },
    // Didomi answers TCF only in place of their own stub, which says so.
    { resource: 'didomi-reject.js', api: '__tcfapi', command: 'ping', version: 2,
        flagged: true, needsStub: true },
];

let resources;

before(async ( ) => {
    resources = await loadResources();
});

// The page, and one framed call to it; resolves with what the frame got.
const ask = async (testCase, head, { asString = false, callId = 7 } = {}) => {
    const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
        (testCase.before !== undefined ? '<script>' + testCase.before + '</script>' : '') +
        head +
        '<script>' + resources.get(testCase.resource) + '</script>' +
        (testCase.after !== undefined ? '<script>' + testCase.after + '</script>' : '') +
        '</head><body><iframe></iframe></body></html>', {
        url: 'https://news.example.co.uk/article',
        runScripts: 'dangerously',
        virtualConsole: new VirtualConsole(),
    });
    const w = dom.window;
    try {
        const child = w.frames[0];
        const replies = [];
        child.addEventListener('message', ev => {
            let data = ev.data;
            if ( typeof data === 'string' ) { data = JSON.parse(data); }
            const answer = data[testCase.api + 'Return'];
            if ( answer !== undefined ) { replies.push(answer.callId); }
        });
        const call = { [testCase.api + 'Call']: {
            command: testCase.command, version: testCase.version, callId,
        } };
        w.dispatchEvent(new w.MessageEvent('message', {
            data: asString ? JSON.stringify(call) : call,
            origin: 'https://news.example.co.uk',
            source: child,
        }));
        await settle(50);
        return replies;
    } finally {
        w.close();
    }
};

for ( const testCase of CASES ) {
    describe(testCase.resource + ', ' + testCase.api + ' to a framed vendor', ( ) => {
        it('answers once where the page has the IAB stub and its relay', async ( ) => {
            assert.deepEqual(await ask(testCase, '<script>' +
                stub(testCase.api, { marker: testCase.marker, flagged: testCase.flagged }) + '</script>'), [ 7 ]);
        });

        it('answers once for a call sent as a string, as most are', async ( ) => {
            assert.deepEqual(await ask(testCase, '<script>' +
                stub(testCase.api, { marker: testCase.marker, flagged: testCase.flagged }) + '</script>',
                { asString: true }), [ 7 ]);
        });

        it('still answers where the stub keeps a queue and no relay', async ( ) => {
            assert.deepEqual(await ask(testCase, '<script>' +
                stub(testCase.api, { relay: false, marker: testCase.marker, flagged: testCase.flagged }) +
                '</script>'), [ 7 ]);
        });

        it('answers where the page has no stub at all', {
            skip: testCase.needsStub === true && 'installs only beside a stub',
        }, async ( ) => {
            assert.deepEqual(await ask(testCase, ''), [ 7 ]);
        });

        it('answers where page code calls the API on every message, for itself', {
            skip: testCase.needsStub === true && 'installs only beside a stub',
        }, async ( ) => {
                // Not a relay: it asks something else, and answers nobody.
                // Only the same command and version, passed through while
                // this message is delivered, mean a relay has answered.
                assert.deepEqual(await ask(testCase, '<script>' +
                    'window.addEventListener("message", function() {' +
                    ' if ( typeof window.' + testCase.api + ' === "function" ) {' +
                    (testCase.api === '__gpp'
                        ? '  window.__gpp("somethingElse", function() {}); } });'
                        : '  window.' + testCase.api + '("somethingElse", ' +
                          JSON.stringify(testCase.version) + ', function() {}); } });') +
                    '</script>'), [ 7 ]);
            });
    });
}

describe('consentRRRelayWatch, on its own', ( ) => {
    const source = readFileSync(
        new URL('../src/shared/lib/relay.js', import.meta.url), 'utf8');
    const watch = ( ) => {
        const dom = new JSDOM('<!doctype html><body></body>', {
            runScripts: 'outside-only',
        });
        const w = dom.window;
        w.eval(source + '\nwindow.watch = consentRRRelayWatch(window);');
        return { w, relay: w.watch };
    };

    it('notes a call the page makes while a message is being delivered', ( ) => {
        const { w, relay } = watch();
        let during;
        w.addEventListener('message', ( ) => {
            relay.seen('ping', 2);
            during = relay.answered('ping', 2);
        });
        w.dispatchEvent(new w.MessageEvent('message', { data: {} }));
        assert.equal(during, true);
        w.close();
    });

    it('notes nothing the page calls once the message has gone by', ( ) => {
        const { w, relay } = watch();
        w.dispatchEvent(new w.MessageEvent('message', { data: {} }));
        // A page polling the API between messages: none of it is this
        // message's, and none of it may pile up until the next one.
        for ( let i = 0; i < 1000; i++ ) { relay.seen('ping', 2); }
        assert.equal(relay.answered('ping', 2), false);
        w.close();
    });

    it('notes nothing before the first message either', ( ) => {
        const { w, relay } = watch();
        relay.seen('ping', 2);
        assert.equal(relay.answered('ping', 2), false);
        w.close();
    });
});
