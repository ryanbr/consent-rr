/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Google Funding Choices. Every expectation in here was measured by booting
    their own /f/<token> script - the one their loader serves when Funding
    Choices has nothing to show - rather than read from a doc, including the
    two things it does NOT do: run a publisher's callbackQueue, and answer a
    malformed internal call.

    The fixture carries the publisher's own inline snippet, because the
    googlefcPresent iframe it makes is the page's and must survive.

*/

import { strict as assert } from 'node:assert';
import { TCString } from '@iabtcf/core';
import { before, describe, it } from 'node:test';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://news.example.co.uk/article';
const SRC = 'https://fundingchoicesmessages.google.com/i/pub-1234567890123456?ers=1';

// Google's own snippet, which publishers paste above their ad code.
const SNIPPET = '(function(){function s(){' +
    "if(!window.frames['googlefcPresent']){" +
    'if(document.body){var i=document.createElement("iframe");' +
    'i.name="googlefcPresent";i.style.display="none";' +
    'document.body.appendChild(i);}else{setTimeout(s,0);}}}s();})();';

const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script async src="' + SRC + '"></script>' +
    '</head><body><p id="content">x</p></body></html>';

let reject;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('fundingchoices-reject.js');
});

const boot = (options = {}) => runDom(
    reject, options.url || URL, options.html || PAGE,
    w => {
        w.eval(SNIPPET);
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

const frameNames = w => [ ...w.document.querySelectorAll('iframe') ]
    .map(node => node.name);

const push = (w, command, entry) => {
    let got = null;
    const callback = answer => { got = answer; };
    w.googlefc.__fci.push(command, entry === undefined ? callback : entry);
    return got;
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('fundingchoices-reject', ( ) => {
    it('appends the two iframes their own script appends', ( ) => {
        const names = frameNames(boot());
        assert.ok(names.includes('googlefcInactive'));
        assert.ok(names.includes('googlefcLoaded'));
    });

    it('leaves the publisher s own googlefcPresent iframe alone', ( ) => {
        const w = boot();
        assert.equal(frameNames(w).filter(n => n === 'googlefcPresent').length, 1);
        assert.equal(typeof w.frames.googlefcPresent, 'object');
    });

    it('makes the iframes reachable by name, which is the signal', ( ) => {
        const w = boot();
        assert.equal(typeof w.frames.googlefcLoaded, 'object');
        assert.equal(typeof w.frames.googlefcInactive, 'object');
    });

    it('hides them the way theirs does', ( ) => {
        const w = boot();
        const frame = [ ...w.document.querySelectorAll('iframe') ]
            .find(node => node.name === 'googlefcLoaded');
        assert.equal(frame.style.display, 'none');
        assert.equal(frame.style.width, '0px');
        assert.equal(frame.style.height, '0px');
        assert.equal(frame.style.left, '-1000px');
        assert.equal(frame.style.zIndex, '-1000');
    });

    it('waits for a body rather than dropping the iframes', async ( ) => {
        // Their own append retries on a 5ms timer. A parser always gives a
        // document a body, so the only way to be waiting for one is to take
        // it away first - otherwise this test passes without the retry.
        let dom;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            dom = ww.document;
            dom.documentElement.removeChild(dom.body);
        }).window;
        assert.equal(w.document.body, null);
        assert.deepEqual(frameNames(w), []);
        dom.documentElement.appendChild(dom.createElement('body'));
        await settle(60);
        const names = frameNames(w);
        assert.ok(names.includes('googlefcLoaded'), names.join(','));
        assert.ok(names.includes('googlefcInactive'), names.join(','));
    });

    it('does not add a name the document already carries', ( ) => {
        // Their own check is by iframe name, and it is the one that stops a
        // second copy going in where their script got part way first.
        const w = boot({
            before: ww => {
                const frame = ww.document.createElement('iframe');
                frame.name = 'googlefcLoaded';
                ww.document.body.appendChild(frame);
            },
        });
        const names = frameNames(w);
        assert.equal(names.filter(n => n === 'googlefcLoaded').length, 1);
        assert.equal(names.filter(n => n === 'googlefcInactive').length, 1);
    });

    it('answers their two command names with the string theirs answers', ( ) => {
        const w = boot();
        assert.equal(push(w, 'loaded'), '[null,[4]]');
        assert.equal(push(w, 'prov'), '[null,[4]]');
    });

    it('answers an unknown command rather than dropping it', ( ) => {
        assert.equal(push(boot(), 'nonsense'), '[null,[2]]');
    });

    it('takes a callback wrapped in their cb object', ( ) => {
        const w = boot();
        let got = null;
        w.googlefc.__fci.push('loaded', { cb: answer => { got = answer; } });
        assert.equal(got, '[null,[4]]');
    });

    it('answers what was queued before it arrived, in their pairs', ( ) => {
        const w = boot({
            before: ww => {
                ww.eval('window.early = [];' +
                    'window.googlefc = { __fci: [] };' +
                    'window.googlefc.__fci.push("loaded",' +
                    ' function(a){ window.early.push(a); });' +
                    'window.googlefc.__fci.push("prov",' +
                    ' function(a){ window.early.push(a); });');
            },
        });
        assert.deepEqual([ ...w.early ], [ '[null,[4]]', '[null,[4]]' ]);
    });

    it('leaves an odd-length queue alone, as theirs does', ( ) => {
        const w = boot({
            before: ww => {
                ww.eval('window.early = 0;' +
                    'window.googlefc = { __fci: ["loaded",' +
                    ' function(){ window.early++; }, "prov"] };');
            },
        });
        assert.equal(w.early, 0);
    });

    it('carries no queue surface theirs does not have', ( ) => {
        // Theirs is a class instance whose only own names are its own state.
        // _push is real on zdconsent and tarteaucitron and was copied here
        // from them; the live script has no such property anywhere in it.
        const queue = boot().googlefc.__fci;
        assert.equal(typeof queue.push, 'function');
        assert.equal(queue._push, undefined);
    });

    it('replaces the pending array with something that is not one', ( ) => {
        // Theirs installs an instance of its own queue class, and its loader
        // tells a live queue from a pending array by Array.isArray. The two
        // commands beside push are their prototype's, and answer with the
        // count once there is nothing left to make executable.
        const queue = boot().googlefc.__fci;
        assert.equal(Array.isArray(queue), false);
        assert.equal(typeof queue.executeCommandType, 'function');
        assert.equal(typeof queue.executeAllRemainingCommands, 'function');
        assert.equal(queue.executeAllRemainingCommands(), 0);
        queue.push('loaded', ( ) => {});
        assert.equal(queue.executeCommandType('loaded'), 1);
        assert.equal(queue.executeAllRemainingCommands(), 1);
    });

    it('answers an __fciCall over postMessage with the call id', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: (message, origin) => {
            replies.push([ message.__fciReturn, origin ]);
        } };
        const send = call => {
            const event = new w.MessageEvent('message',
                { data: { __fciCall: call } });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin',
                { value: 'https://fundingchoicesmessages.google.com' });
            w.dispatchEvent(event);
        };
        send({ command: 'loaded', callId: 7 });
        await settle(20);
        assert.deepEqual(replies, [
            [ '[7,[4]]', 'https://fundingchoicesmessages.google.com' ],
        ]);
    });

    it('answers a bad call with silence, which is also theirs', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: message => { replies.push(message); } };
        const send = call => {
            const event = new w.MessageEvent('message',
                { data: { __fciCall: call } });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin', { value: 'https://x.example' });
            w.dispatchEvent(event);
        };
        // An unknown command, no call id, a string call id, and no call at all.
        send({ command: 'bogus', callId: 9 });
        send({ command: 'loaded' });
        send({ command: 'loaded', callId: '7' });
        w.dispatchEvent(new w.MessageEvent('message', { data: { other: 1 } }));
        w.dispatchEvent(new w.MessageEvent('message', { data: 'a string' }));
        await settle(20);
        assert.deepEqual(replies, []);
    });

    it('takes an spsp only as a string, as their own gate does', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: message => { replies.push(message); } };
        const send = call => {
            const event = new w.MessageEvent('message',
                { data: { __fciCall: call } });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin', { value: 'https://x.example' });
            w.dispatchEvent(event);
        };
        // Theirs reads an spsp alongside the command and refuses the call
        // where it is there but is not a string.
        send({ command: 'prov', callId: 1, spsp: 'a-string' });
        send({ command: 'prov', callId: 2, spsp: 123 });
        send({ command: 'prov', callId: 3, spsp: {} });
        send({ command: 'prov', callId: 4, spsp: undefined });
        await settle(20);
        assert.deepEqual(replies.map(r => r.__fciReturn),
            [ '[1,[4]]', '[4,[4]]' ]);
    });

    it('puts their internal manager up, by their own method names', ( ) => {
        const manager = boot().__fcInternalApiManager;
        for ( const name of [
            'setError', 'setCmpModeObject', 'setExperimentsObject',
            'getSerializedReturnMessageForCommand',
            'getSerializedReturnMessageForInvalidCommand',
        ] ) {
            assert.equal(typeof manager[name], 'function', name);
        }
        assert.equal(manager.getSerializedReturnMessageForCommand('loaded'),
            '[null,[4]]');
        assert.equal(manager.getSerializedReturnMessageForInvalidCommand(),
            '[null,[2]]');
        // Their inactive path sets the error before anything asks, and in that
        // state the command name is not consulted: an unknown one answers the
        // same. Cleared - which nothing here does - there is no measurement of
        // their active path to answer with, so it answers unknown.
        assert.equal(manager.getSerializedReturnMessageForCommand('nope'),
            '[null,[4]]');
        manager.error = false;
        assert.equal(manager.getSerializedReturnMessageForCommand('loaded'),
            '[null,[2]]');
    });

    it('says the postMessage side is ready', ( ) => {
        assert.equal(boot().__fcInternalApiPostMessageReady, true);
    });

    it('writes no consent cookie, because absent is the refusal', ( ) => {
        const w = boot();
        assert.equal(cookies(w).get('FCCDCF'), undefined);
        assert.equal(String(w.document.cookie), '');
    });

    it('writes nothing at all when there is no record to clear', ( ) => {
        // Clearing takes a sweep of every plausible path and domain pair,
        // because neither is readable. A name this document cannot read is
        // one it cannot clear either, so the sweep is skipped - which is the
        // common case, on every page.
        let writes = 0;
        const w = boot({
            before: ww => {
                const own = Object.getOwnPropertyDescriptor(
                    ww.Document.prototype, 'cookie');
                Object.defineProperty(ww.document, 'cookie', {
                    configurable: true,
                    get: ( ) => own.get.call(ww.document),
                    set: value => {
                        writes += 1;
                        own.set.call(ww.document, value);
                    },
                });
            },
        });
        assert.equal(writes, 0);
        assert.equal(String(w.document.cookie), '');
    });

    it('sweeps only when there is something there', ( ) => {
        let writes = 0;
        const w = boot({
            before: ww => {
                const own = Object.getOwnPropertyDescriptor(
                    ww.Document.prototype, 'cookie');
                Object.defineProperty(ww.document, 'cookie', {
                    configurable: true,
                    get: ( ) => own.get.call(ww.document),
                    set: value => {
                        writes += 1;
                        own.set.call(ww.document, value);
                    },
                });
                ww.document.cookie = 'FCCDCF=yes; path=/';
            },
        });
        // The seed write, then the sweep.
        assert.ok(writes > 1, String(writes));
        assert.equal(cookies(w).get('FCCDCF'), undefined);
    });

    it('clears the cookie a visitor consented to earlier', ( ) => {
        // Theirs is set for about thirteen months, so a returning visitor
        // would otherwise keep a record saying yes.
        const w = boot({
            before: ww => {
                ww.document.cookie = 'FCCDCF=%5Bnull%2Cnull%2Cnull%2C%5B%22x%22%5D%5D; path=/';
            },
        });
        assert.equal(cookies(w).get('FCCDCF'), undefined);
    });

    it('clears one set on the registrable domain, not just the host', ( ) => {
        const w = boot({
            url: 'https://www.example.co.uk/a',
            before: ww => {
                ww.document.cookie = 'FCCDCF=yes; path=/; domain=.example.co.uk';
            },
        });
        assert.equal(cookies(w).get('FCCDCF'), undefined);
    });

    it('counts what it cleared, and says so', ( ) => {
        let had;
        let none;
        runDom(reject, URL, PAGE, w => {
            w.eval(SNIPPET);
            had = lines(w);
            w.document.cookie = 'FCCDCF=yes; path=/';
        });
        runDom(reject, URL, PAGE, w => {
            w.eval(SNIPPET);
            none = lines(w);
        });
        assert.equal(had.length, 1);
        assert.ok(had[0].startsWith(
            '[consent-rr] fundingchoices-reject ' + versions.fundingchoices));
        assert.ok(had[0].includes(' cleared=1'), had[0]);
        assert.ok(none[0].includes(' cleared=0'), none[0]);
        assert.ok(none[0].includes(' frames=2 '), none[0]);
        assert.ok(none[0].includes(' tcf=refused'), none[0]);
        assert.ok(none[0].includes(' usp=1--- '), none[0]);
        assert.ok(none[0].endsWith(' queued=0'), none[0]);
    });

    it('clears their record whatever path it was set on', async ( ) => {
        // A browser hands this document every cookie whose path is a prefix
        // directory of its own, and the path one was set with is not readable
        // - so the sweep walks the chain, as it already walks the domain one.
        // Only "/" and the full pathname were swept before, which on a page
        // two directories down left four of the six paths a browser matches:
        // the record was read, counted as a banked consent, and left for
        // gpt.js to take a TC string out of.
        const deep = 'https://news.example.co.uk/a/b/article.html';
        for ( const path of [
            '/', '/a', '/a/', '/a/b', '/a/b/', '/a/b/article.html',
        ] ) {
            let said;
            const w = runDom(reject, deep, PAGE, ww => {
                ww.eval(SNIPPET);
                said = lines(ww);
                ww.document.cookie = 'FCCDCF=%5B%22tc%22%5D; path=' + path;
            }).window;
            assert.equal(cookies(w).get('FCCDCF'), undefined, path);
            assert.ok(said[0].includes(' cleared=1'), path + ': ' + said[0]);
        }
    });

    it('says cleared=failed where the record would not go', ( ) => {
        // Counted on the jar rather than on having tried. A record this
        // cannot reach is a visitor still consented, and reporting cleared=1
        // for one of those is the line being wrong about the only thing this
        // resource is for.
        let said;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            said = lines(ww);
            ww.document.cookie = 'FCCDCF=%5B%22tc%22%5D; path=/';
            // Readable, and every expiry write dropped.
            const own = Object.getOwnPropertyDescriptor(
                ww.Document.prototype, 'cookie');
            Object.defineProperty(ww.document, 'cookie', {
                configurable: true,
                get() { return own.get.call(this); },
                set(value) {
                    if ( String(value).indexOf('01 Jan 1970') !== -1 ) { return; }
                    own.set.call(this, value);
                },
            });
        }).window;
        assert.ok(said[0].includes(' cleared=failed'), said[0]);
        assert.ok(String(w.document.cookie).includes('FCCDCF='), 'still there');
    });

    it('counts by the name a record carries, not by a substring', ( ) => {
        // A cookie whose own name ends with theirs is not theirs, and
        // counting it would report a banked consent that was never there.
        let line;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            line = lines(ww);
            ww.document.cookie = 'myFCCDCF=zzz; path=/';
        }).window;
        assert.ok(line[0].includes(' cleared=0'), line[0]);
        assert.equal(cookies(w).get('myFCCDCF'), 'zzz');
    });

    it('runs a publisher callbackQueue, as their active path does', ( ) => {
        // This pinned the small script their loader serves when there is
        // nothing to show, which never releases a key because there is
        // nothing to release. A site that gates content is one where Funding
        // Choices is active, and there the callbacks run - consentData first,
        // then legacyNoData, which is the order of their own release call.
        const w = boot({
            before: ww => {
                ww.eval('window.ranKeys = [];' +
                    'window.googlefc = { callbackQueue: [] };' +
                    'window.googlefc.callbackQueue.push(' +
                    ' { CONSENT_DATA_READY: function(){' +
                    ' window.ranKeys.push("CONSENT_DATA_READY"); } });' +
                    'window.googlefc.callbackQueue.push(' +
                    ' function(){ window.ranKeys.push("bare"); });');
            },
        });
        assert.deepEqual([ ...w.ranKeys ],
            [ 'CONSENT_DATA_READY', 'bare' ]);
        // Theirs replaces the array with its queue object, which is _.Po.
        assert.equal(Array.isArray(w.googlefc.callbackQueue), false);
        assert.equal(typeof w.googlefc.callbackQueue.push, 'function');
    });

    it('puts up no GPP api', ( ) => {
        // Their script carries one - fourteen references to __gpp and two to
        // __gppLocator - but neither of the readers that matter asks for it:
        // gpt.js and adsbygoogle.js mention __gpp zero times each, so nothing
        // is left waiting on it. The TCF and US privacy sides are answered
        // because both of those scripts do call them.
        const w = boot();
        assert.equal(typeof w.__gpp, 'undefined');
        assert.equal(typeof w.__uspapi, 'function');
    });

    it('keeps whatever else the page put on googlefc', ( ) => {
        const w = boot({
            before: ww => {
                ww.eval('window.googlefc = { controlledMessagingFunction:' +
                    ' function(){}, mine: 42 };');
            },
        });
        assert.equal(w.googlefc.mine, 42);
        assert.equal(typeof w.googlefc.controlledMessagingFunction, 'function');
    });

    it('stands down on a second evaluation, as theirs does', ( ) => {
        const w = boot();
        const queue = w.googlefc.__fci;
        w.eval(reject);
        assert.equal(w.googlefc.__fci, queue);
        assert.deepEqual(
            frameNames(w).filter(n => n === 'googlefcLoaded').length, 1);
    });

    it('installs anyway on a page that removed the console', ( ) => {
        const w = boot({ before: ww => { ww.console = undefined; } });
        assert.ok(frameNames(w).includes('googlefcLoaded'));
    });
});

/******************************************************************************/

describe('fundingchoices-reject, the IAB layer', ( ) => {
    const ask = (w, command, parameter) => {
        let answer = [ 'NOT CALLED', 'NOT CALLED' ];
        w.__tcfapi(command, 2, (value, success) => {
            answer = [ value, success ];
        }, parameter);
        return answer;
    };

    it('answers at all, which their inactive path does not', ( ) => {
        assert.equal(typeof boot().__tcfapi, 'function');
    });

    it('says the regime applies, or a vendor would just proceed', ( ) => {
        const [ data, ok ] = ask(boot(), 'getTCData');
        assert.equal(ok, true);
        assert.equal(data.gdprApplies, true);
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.eventStatus, 'tcloaded');
    });

    it('is Google LLC, cmpId 300, from the IAB s own list', ( ) => {
        const [ data ] = ask(boot(), 'getTCData');
        assert.equal(data.cmpId, 300);
        assert.equal(TCString.decode(data.tcString).cmpId, 300);
    });

    it('builds a string the IAB s own library reads back', ( ) => {
        const [ data ] = ask(boot(), 'getTCData');
        const decoded = TCString.decode(data.tcString);
        assert.equal(assertDisclosure(data), 0);
        assert.equal(decoded.cmpVersion, 1);
        assert.equal(decoded.vendorListVersion, 191);
        assert.equal(decoded.policyVersion, 5);
        assert.equal(decoded.isServiceSpecific, true);
        assert.equal(decoded.publisherCountryCode, 'AA');
    });

    it('grants nothing, in every set a string carries', ( ) => {
        const [ data ] = ask(boot(), 'getTCData');
        const decoded = TCString.decode(data.tcString);
        assert.equal(decoded.purposeConsents.size, 0);
        assert.equal(decoded.purposeLegitimateInterests.size, 0);
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        assert.equal(decoded.specialFeatureOptins.size, 0);
        assert.equal(decoded.publisherConsents.size, 0);
        assert.equal(decoded.publisherLegitimateInterests.size, 0);
    });

    it('says no in the object a page reads without decoding', ( ) => {
        const [ data ] = ask(boot(), 'getTCData');
        assert.equal(Object.values(data.purpose.consents).includes(true), false);
        assert.equal(Object.keys(data.purpose.consents).length, 11);
        assert.equal(
            Object.values(data.purpose.legitimateInterests).includes(true),
            false);
        assert.deepEqual(Object.keys(data.vendor.consents), []);
        assert.equal(
            Object.values(data.specialFeatureOptins).includes(true), false);
        assert.equal(
            Object.values(data.publisher.consents).includes(true), false);
    });

    it('takes the consent language off the document', ( ) => {
        const german = boot({
            html: PAGE.replace('lang="en"', 'lang="de-AT"'),
        });
        assert.equal(
            TCString.decode(ask(german, 'getTCData')[0].tcString)
                .consentLanguage, 'DE');
    });

    it('answers a ping with a loaded cmp', ( ) => {
        const [ data, ok ] = ask(boot(), 'ping');
        assert.equal(ok, true);
        // A vendor that pings and reads this false proceeds without asking,
        // so the ping has to say it applies as plainly as the data does.
        assert.equal(data.gdprApplies, true);
        assert.equal(data.cmpLoaded, true);
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.displayStatus, 'hidden');
        assert.equal(data.apiVersion, '2');
        assert.equal(data.cmpId, 300);
        assert.equal(data.gvlVersion, 191);
        assert.equal(data.tcfPolicyVersion, 5);
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (boot()).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('hands back a listener id and takes it off again', ( ) => {
        const w = boot();
        const [ data, ok ] = ask(w, 'addEventListener');
        assert.equal(ok, true);
        assert.equal(data.listenerId, 1);
        assert.deepEqual(ask(w, 'removeEventListener', data.listenerId),
            [ true, true ]);
        // Gone, so a second removal fails rather than claiming success.
        assert.deepEqual(ask(w, 'removeEventListener', data.listenerId),
            [ false, false ]);
    });

    it('refuses a command it does not implement', ( ) => {
        assert.deepEqual(ask(boot(), 'nonsense'), [ null, false ]);
    });

    it('survives a call with no callback', ( ) => {
        const w = boot();
        assert.doesNotThrow(( ) => { w.__tcfapi('getTCData', 2); });
    });

    it('adds the locator frame a cross-frame caller looks for', ( ) => {
        const w = boot();
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
    });

    it('waits for a body rather than dropping the locator frame', async ( ) => {
        // The test above passes without any wait at all, because the harness
        // evaluates into a document the parser has already finished. At
        // document_start there is no body, and a vendor in a frame has
        // nothing to find without this one - so take the body away first.
        let dom;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            dom = ww.document;
            dom.documentElement.removeChild(dom.body);
        }).window;
        assert.equal(w.document.body, null);
        assert.equal(w.frames.__tcfapiLocator, undefined);
        dom.documentElement.appendChild(dom.createElement('body'));
        await settle(60);
        assert.notEqual(w.frames.__tcfapiLocator, undefined);
    });

    it('answers over postMessage, as an object and as a string', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: message => { replies.push(message); } };
        const send = payload => {
            const event = new w.MessageEvent('message', { data: payload });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin', { value: 'https://v.example' });
            w.dispatchEvent(event);
        };
        send({ __tcfapiCall: { command: 'ping', version: 2, callId: 'a' } });
        send(JSON.stringify(
            { __tcfapiCall: { command: 'getTCData', version: 2, callId: 9 } }));
        await settle(20);
        assert.equal(replies.length, 2);
        assert.equal(typeof replies[0], 'object');
        assert.equal(replies[0].__tcfapiReturn.callId, 'a');
        assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 300);
        // A string in gets a string back, which is what the spec asks for.
        assert.equal(typeof replies[1], 'string');
        const parsed = JSON.parse(replies[1]);
        assert.equal(parsed.__tcfapiReturn.callId, 9);
        assert.equal(parsed.__tcfapiReturn.returnValue.gdprApplies, true);
    });

    it('ignores a message that is not a call', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: message => { replies.push(message); } };
        const send = payload => {
            const event = new w.MessageEvent('message', { data: payload });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin', { value: 'https://v.example' });
            w.dispatchEvent(event);
        };
        send({ __tcfapiCall: { command: 'ping', version: 2 } });   // no callId
        send({ other: 1 });
        send('not json');
        await settle(20);
        assert.deepEqual(replies, []);
    });

    it('answers what a page s own IAB stub had parked', ( ) => {
        const w = boot({
            before: ww => {
                // The standard stub: a queue, and a no-argument call hands it
                // back, which is how a replacement drains it.
                ww.eval('window.tcfEarly = [];' +
                    'window.__tcfapi = function() {' +
                    ' var a = [].slice.call(arguments);' +
                    ' if (a.length === 0) { return window.__tcfapi.q; }' +
                    ' window.__tcfapi.q.push(a); };' +
                    'window.__tcfapi.q = [];' +
                    'window.__tcfapi("getTCData", 2, function(d, ok) {' +
                    ' window.tcfEarly.push(ok && d.cmpId); });');
            },
        });
        assert.deepEqual([ ...w.tcfEarly ], [ 300 ]);
    });

    it('leaves another CMP its __tcfapi, running or still loading', ( ) => {
        // One already up hands back no queue.
        const running = boot({
            before: ww => {
                ww.eval('window.__tcfapi = function(c, v, cb) {' +
                    ' if (typeof cb === "function") { cb({ cmpId: 10 }, true); } };');
            },
        });
        assert.equal(ask(running, 'ping')[0].cmpId, 10);
        // InMobi's stub, its own file still to come for the init it parked.
        const loading = boot({
            before: ww => {
                ww.eval('window.__tcfapi = function() {' +
                    ' var a = [].slice.call(arguments);' +
                    ' if (a.length === 0) { return window.__tcfapi.q; }' +
                    ' window.__tcfapi.q.push(a); };' +
                    'window.__tcfapi.q = [];' +
                    'window.__tcfapi("init", 2, function() {}, { coreConfig: {} });');
            },
        });
        assert.ok(Array.isArray(loading.__tcfapi()));
        assert.equal(loading.__tcfapi().length, 1);
        // One that throws on a call with no command is no stub either.
        const strict = boot({
            before: ww => {
                ww.eval('window.__tcfapi = function(c, v, cb) {' +
                    ' if (c === undefined) { throw new Error("no command"); }' +
                    ' cb({ cmpId: 11 }, true); };');
            },
        });
        assert.equal(ask(strict, 'ping')[0].cmpId, 11);
    });

    it('leaves a CMP that answers a ping as loaded, though it hands back a queue', ( ) => {
        // Sourcepoint's shape, and sourcepoint-reject.js's: [] with no
        // arguments, cmpLoaded at once to a ping. azet.sk loads both.
        const w = boot({
            before: ww => {
                ww.eval('window.__tcfapi = function(c, v, cb) {' +
                    ' if (c === undefined) { return []; }' +
                    ' if (c === "ping") { cb({ cmpLoaded: true, cmpId: 6 }, true); return; }' +
                    ' if (c === "getCustomVendorConsents") { cb({ grants: {} }, true); } };');
            },
        });
        assert.equal(ask(w, 'ping')[0].cmpId, 6);
        assert.equal(JSON.stringify(ask(w, 'getCustomVendorConsents')[0]), '{"grants":{}}');
    });

    it('stores nothing: no cookie, no IABTCF key', ( ) => {
        const w = boot();
        assert.equal(String(w.document.cookie), '');
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
        assert.equal(cookies(w).get('FCCDCF'), undefined);
        const keys = Object.keys(w.localStorage);
        assert.deepEqual(keys.filter(key => key.startsWith('IABTCF_')), []);
    });

    it('says refused in the console line', ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => {
            w.eval(SNIPPET);
            out = lines(w);
        });
        assert.ok(out[0].includes(' tcf=refused'), out[0]);
    });

    it('is the same string across a reload on the same day', ( ) => {
        const first = ask(boot(), 'getTCData')[0].tcString;
        const second = ask(boot(), 'getTCData')[0].tcString;
        assert.equal(first, second);
    });
});

/******************************************************************************/

describe('fundingchoices-reject, the US privacy layer', ( ) => {
    const ask = (w, command, version = 1) => {
        let got = null;
        w.__uspapi(command, version, (data, success) => {
            got = [ data, success ];
        });
        return got;
    };

    it('answers getUSPData with a string that claims nothing', ( ) => {
        const [ data, success ] = ask(boot(), 'getUSPData');
        assert.equal(success, true);
        assert.equal(data.version, 1);
        // Notice and LSPA are dashes: whether CCPA applies at all comes from
        // a lookup a page does not have, so neither is claimed.
        assert.equal(data.uspString, '1---');
    });

    it('opts out where the browser sends Global Privacy Control', ( ) => {
        const w = boot({
            before: ww => {
                Object.defineProperty(ww.navigator, 'globalPrivacyControl', {
                    get: ( ) => true, configurable: true,
                });
            },
        });
        assert.equal(ask(w, 'getUSPData')[0].uspString, '1-Y-');
    });

    it('refuses a version that is not 1', ( ) => {
        assert.deepEqual(ask(boot(), 'getUSPData', 2), [ null, false ]);
        assert.deepEqual(ask(boot(), 'getUSPData', 0), [ null, false ]);
    });

    it('answers a caller that sends no version', ( ) => {
        // gpt.js' own stand-in checks the version not at all, and its bridge
        // forwards whatever a caller sent, so a call with none is a call this
        // refusal should still reach.
        assert.equal(ask(boot(), 'getUSPData', undefined)[0].uspString, '1---');
        assert.equal(ask(boot(), 'getUSPData', null)[0].uspString, '1---');
        assert.equal(ask(boot(), 'getUSPData', '1')[0].uspString, '1---');
    });

    it('replaces the stand-in gpt.js puts up from their cookie', ( ) => {
        // It stamps window.__uspapiManager with "fc" and serves a string read
        // out of the FCCDCF proto - the cookie this resource has just cleared
        // - so that one is ours to replace. Their own loader reads the marker
        // for the same reason.
        let out;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            ww.eval('window.uspGoogle = 0;' +
                'window.__uspapiManager = "fc";' +
                'window.__uspapi = function() { window.uspGoogle += 1; };');
            out = lines(ww);
        }).window;
        assert.equal(ask(w, 'getUSPData')[0].uspString, '1---');
        assert.equal(w.uspGoogle, 0, 'the stand-in is not the one answering');
        assert.ok(out[0].includes(' usp=1--- '), out[0]);
    });

    it('leaves a locator frame alone where no marker claims it', ( ) => {
        // A frame and no API is another CMP mid-install, not a Google
        // stand-in, so the refusal stays out of it.
        let out;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            const frame = ww.document.createElement('iframe');
            frame.name = '__uspapiLocator';
            ww.document.body.appendChild(frame);
            out = lines(ww);
        }).window;
        assert.equal(typeof w.__uspapi, 'undefined');
        assert.ok(out[0].includes(' usp=theirs '), out[0]);
    });

    it('answers a command outside theirs with silence', ( ) => {
        assert.equal(ask(boot(), 'getUSPString'), null);
    });

    it('survives a call with no callback', ( ) => {
        const w = boot();
        assert.doesNotThrow(( ) => { w.__uspapi('getUSPData', 1); });
    });

    it('adds the locator frame, waiting for a body to add it to', async ( ) => {
        let dom;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            dom = ww.document;
            dom.documentElement.removeChild(dom.body);
        }).window;
        assert.equal(w.frames.__uspapiLocator, undefined);
        dom.documentElement.appendChild(dom.createElement('body'));
        await settle(60);
        assert.notEqual(w.frames.__uspapiLocator, undefined);
    });

    it('answers over postMessage, as an object and as a string', async ( ) => {
        const w = boot();
        const replies = [];
        const source = { postMessage: message => { replies.push(message); } };
        const send = payload => {
            const event = new w.MessageEvent('message', { data: payload });
            Object.defineProperty(event, 'source', { value: source });
            Object.defineProperty(event, 'origin', { value: 'https://v.example' });
            w.dispatchEvent(event);
        };
        send({ __uspapiCall: { command: 'getUSPData', version: 1, callId: 'a' } });
        send(JSON.stringify(
            { __uspapiCall: { command: 'getUSPData', version: 1, callId: 7 } }));
        send({ __uspapiCall: { command: 'getUSPData', version: 1 } }); // no id
        send({ other: 1 });
        send('not json');
        await settle(20);
        assert.equal(replies.length, 2);
        assert.equal(typeof replies[0], 'object');
        assert.equal(replies[0].__uspapiReturn.callId, 'a');
        assert.equal(replies[0].__uspapiReturn.returnValue.uspString, '1---');
        assert.equal(replies[0].__uspapiReturn.success, true);
        // A string in gets a string back, which is what the spec asks for.
        assert.equal(typeof replies[1], 'string');
        assert.equal(JSON.parse(replies[1]).__uspapiReturn.callId, 7);
    });

    it('tells gpt.js a bridge is already up', ( ) => {
        // gpt.js adds one of its own where this is unset, and two bridges
        // answer one call twice.
        assert.equal(boot().__uspapiPostMessageReady, true);
    });

    it('leaves a publisher s own US flow alone', ( ) => {
        let out;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            ww.eval('window.uspOwn = 0;' +
                'window.__uspapi = function() { window.uspOwn += 1; };');
            out = lines(ww);
        }).window;
        w.__uspapi('getUSPData', 1, ( ) => {});
        assert.equal(w.uspOwn, 1, 'theirs is the one that answered');
        assert.ok(out[0].includes(' usp=theirs '), out[0]);
    });

    it('says which string went up in the console line', ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => {
            w.eval(SNIPPET);
            Object.defineProperty(w.navigator, 'globalPrivacyControl', {
                get: ( ) => true, configurable: true,
            });
            out = lines(w);
        });
        assert.ok(out[0].includes(' usp=1-Y- '), out[0]);
    });

    it('stores nothing of its own', ( ) => {
        const w = boot();
        assert.equal(String(w.document.cookie), '');
        assert.deepEqual(
            Object.keys(w.localStorage).filter(k => k.startsWith('IABUSP')), []);
        assert.equal(cookies(w).get('usprivacy'), undefined);
    });
});

/******************************************************************************/

describe('fundingchoices-reject, the page api', ( ) => {
    const parked = entries => ww => {
        ww.eval('window.ranKeys = [];' +
            'window.googlefc = window.googlefc || {};' +
            'window.googlefc.callbackQueue =' +
            ' window.googlefc.callbackQueue || [];');
        for ( const entry of entries ) {
            ww.eval('window.googlefc.callbackQueue.push(' + entry + ');');
        }
    };

    const cb = (key, label) => '{ ' + key + ': function() {' +
        ' window.ranKeys.push("' + label + '"); } }';

    it('runs what a publisher parked, over the keys theirs releases', ( ) => {
        const w = boot({
            before: parked([
                cb('CONSENT_DATA_READY', 'consent'),
                cb('AD_BLOCK_DATA_READY', 'adblock'),
                cb('CONSENT_MODE_DATA_READY', 'mode'),
                cb('CONSENT_API_READY', 'api'),
                'function() { window.ranKeys.push("legacy"); }',
            ]),
        });
        // Their release order: consentData and legacyNoData from _.ep, then
        // adBlockData from _.fp, consentModeData from _.Zu, consentApi from
        // lU - so a reorder here is a behaviour change, not a tidy-up.
        assert.deepEqual([ ...w.ranKeys ],
            [ 'consent', 'legacy', 'adblock', 'mode', 'api' ]);
    });

    it('leaves parked the keys whose getters are not here', ( ) => {
        // A callback released into a getter that is not there trades a wait
        // for a TypeError, so these stay exactly as they are today.
        const w = boot({
            before: parked([
                cb('INITIAL_CCPA_DATA_READY', 'ccpa'),
                cb('INITIAL_US_STATES_DATA_READY', 'states'),
                cb('INITIAL_US_STATES_OPT_OUT_DATA_READY', 'optout'),
            ]),
        });
        assert.deepEqual([ ...w.ranKeys ], []);
    });

    it('waits for a body before releasing anything', async ( ) => {
        // A callback released at document_start is one doing DOM work
        // against a document that is not there yet.
        let dom;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            parked([ cb('CONSENT_DATA_READY', 'consent') ])(ww);
            dom = ww.document;
            dom.documentElement.removeChild(dom.body);
        }).window;
        assert.deepEqual([ ...w.ranKeys ], []);
        dom.documentElement.appendChild(dom.createElement('body'));
        await settle(60);
        assert.deepEqual([ ...w.ranKeys ], [ 'consent' ]);
    });

    it('calls one pushed after the release, and counts as theirs does', ( ) => {
        const w = boot();
        let ran = 0;
        const first = w.googlefc.callbackQueue.push({
            CONSENT_DATA_READY: ( ) => { ran += 1; },
        });
        const second = w.googlefc.callbackQueue.push(( ) => { ran += 1; });
        assert.equal(ran, 2, 'a released key calls at once');
        // Theirs answers with the number run once a key is released.
        assert.equal(first, 1);
        assert.equal(second, 2);
        // A key it does not release parks, and theirs answers the length.
        assert.equal(w.googlefc.callbackQueue.push({
            INITIAL_CCPA_DATA_READY: ( ) => {},
        }), 1);
        assert.equal(w.googlefc.callbackQueue.push({
            INITIAL_CCPA_DATA_READY: ( ) => {},
        }), 2);
    });

    it('denies all four consent mode purposes', ( ) => {
        const w = boot({
            before: parked([ cb('CONSENT_MODE_DATA_READY', 'mode') ]),
        });
        // 2 is DENIED in their own mapping, a === 3 ? 2, and the four keys
        // are the ones their getter answers with.
        assert.deepEqual({ ...w.googlefc.getGoogleConsentModeValues() }, {
            adStoragePurposeConsentStatus: 2,
            adUserDataPurposeConsentStatus: 2,
            adPersonalizationPurposeConsentStatus: 2,
            analyticsStoragePurposeConsentStatus: 2,
        });
        const denied = w.googlefc.ConsentModePurposeStatusEnum
            .CONSENT_MODE_PURPOSE_STATUS_DENIED;
        assert.equal(
            w.googlefc.getGoogleConsentModeValues().adStoragePurposeConsentStatus,
            denied, 'by the enum a page compares against');
        // The key its getter comes with is released, so a wrapper waiting on
        // it proceeds.
        assert.deepEqual([ ...w.ranKeys ], [ 'mode' ]);
        // Theirs hands back one object rather than a fresh one per call.
        assert.equal(w.googlefc.getGoogleConsentModeValues(),
            w.googlefc.getGoogleConsentModeValues());
    });

    it('reports a key it does not know, as theirs does', ( ) => {
        const w = boot();
        let ran = 0;
        const said = [];
        w.console.error = (...args) => { said.push(args); };
        w.googlefc.callbackQueue.push({ NOT_A_KEY: ( ) => { ran += 1; } });
        assert.equal(ran, 0);
        assert.equal(said.length, 1);
        assert.match(said[0][0], /Unrecognized data availability type/);
        assert.equal(said[0][1], 'NOT_A_KEY');
    });

    it('carries on when one of their callbacks throws', ( ) => {
        const w = boot({
            before: ww => {
                parked([])(ww);
                ww.eval('window.googlefc.callbackQueue.push(' +
                    '{ CONSENT_DATA_READY: function() {' +
                    ' throw new Error("theirs"); } });');
                ww.eval('window.googlefc.callbackQueue.push(' +
                    '{ CONSENT_DATA_READY: function() {' +
                    ' window.ranKeys.push("second"); } });');
            },
        });
        assert.deepEqual([ ...w.ranKeys ], [ 'second' ]);
    });

    it('answers the getters a released callback calls', ( ) => {
        const fc = boot().googlefc;
        // Their own value before detection: it passes a wall written as "if
        // the status is EXTENSION_LEVEL_AD_BLOCKER, put the wall up" without
        // claiming a browser with no blocker in it.
        assert.equal(fc.getAdBlockerStatus(), 0);
        assert.equal(fc.getWhitelistStatus(), 0);
        assert.equal(fc.getAllowAdsStatus(), 0);
        assert.notEqual(fc.getAdBlockerStatus(),
            fc.AdBlockerStatusEnum.NO_AD_BLOCKER);
        assert.notEqual(fc.getWhitelistStatus(),
            fc.WhitelistStatusEnum.WHITELISTED);
        assert.notEqual(fc.getAllowAdsStatus(),
            fc.AllowAdsStatusEnum.ADS_ALLOWED);
        // A refusal is what happened, where theirs answers UNKNOWN forever.
        assert.equal(fc.getConsentStatus(), fc.ConsentStatusEnum.NO_CONSENT);
        assert.deepEqual([ ...fc.getConsentedProviderIds() ], []);
        assert.doesNotThrow(( ) => { fc.showRevocationMessage(); });
        assert.equal(fc.showRevocationMessage(), undefined);
    });

    it('carries their enums, by their values', ( ) => {
        const fc = boot().googlefc;
        assert.deepEqual({ ...fc.ConsentStatusEnum }, {
            UNKNOWN: 0, CONSENTED_TO_PERSONALIZED_ADS: 1,
            CONSENTED_TO_NON_PERSONALIZED_ADS: 2, CONTRIBUTOR: 3,
            NO_CONSENT: 4, CONSENT_NOT_REQUIRED: 5,
        });
        assert.deepEqual({ ...fc.AdBlockerStatusEnum }, {
            UNKNOWN: 0, EXTENSION_LEVEL_AD_BLOCKER: 1,
            NETWORK_LEVEL_AD_BLOCKER: 2, NO_AD_BLOCKER: 3,
        });
        assert.deepEqual({ ...fc.WhitelistStatusEnum },
            { UNKNOWN: 0, NOT_WHITELISTED: 1, WHITELISTED: 2 });
        assert.deepEqual({ ...fc.AllowAdsStatusEnum },
            { UNKNOWN: 0, ADS_NOT_ALLOWED: 1, ADS_ALLOWED: 2 });
        assert.equal(fc.ConsentModePurposeStatusEnum
            .CONSENT_MODE_PURPOSE_STATUS_DENIED, 2);
    });

    it('leaves what the page owns, replaces what theirs replaces', ( ) => {
        const w = boot({
            before: ww => {
                ww.eval('window.googlefc = {' +
                    ' getConsentStatus: function() { return 99; },' +
                    ' getAdBlockerStatus: function() { return 99; },' +
                    ' getGoogleConsentModeValues: function() { return 99; },' +
                    ' ConsentStatusEnum: { MINE: 1 } };');
            },
        });
        const fc = w.googlefc;
        // Their setter leaves a name the page owns alone.
        assert.equal(fc.getConsentStatus(), 99);
        assert.deepEqual({ ...fc.ConsentStatusEnum }, { MINE: 1 });
        // The ones theirs installs with the overwrite flag set.
        assert.equal(fc.getAdBlockerStatus(), 0);
        assert.equal(fc.getGoogleConsentModeValues()
            .adStoragePurposeConsentStatus, 2);
    });

    it('leaves a queue object already standing alone', ( ) => {
        let out;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            ww.eval('window.ownPushes = 0; window.googlefc = { callbackQueue:' +
                ' { push: function() { window.ownPushes += 1; } } };');
            out = lines(ww);
        }).window;
        w.googlefc.callbackQueue.push({ CONSENT_DATA_READY: ( ) => {} });
        assert.equal(w.ownPushes, 1);
        assert.ok(out[0].endsWith(' queued=theirs'), out[0]);
    });

    it('takes a callbackQueue of null for an absent one', ( ) => {
        // Their own test is truthiness - "if (b && !Array.isArray(b))" - so
        // null is absent to them and gets a queue rather than a shrug.
        const w = boot({
            before: ww => {
                ww.eval('window.ranKeys = [];' +
                    'window.googlefc = { callbackQueue: null };');
            },
        });
        w.googlefc.callbackQueue.push({
            CONSENT_DATA_READY: ( ) => { w.ranKeys.push('consent'); },
        });
        assert.deepEqual([ ...w.ranKeys ], [ 'consent' ]);
    });

    it('survives a callbackQueue the page made read-only', ( ) => {
        // The assignment is the one write here that can throw, so it goes
        // through the same guarded setter as the rest and the install says
        // the queue is theirs rather than failing the whole page side.
        let out;
        const w = runDom(reject, URL, PAGE, ww => {
            ww.eval(SNIPPET);
            ww.eval('window.googlefc = {};' +
                'Object.defineProperty(window.googlefc, "callbackQueue", {' +
                ' get: function() { return []; } });');
            out = lines(ww);
        }).window;
        assert.ok(out[0].endsWith(' queued=theirs'), out[0]);
        // The getters still went in, which is the point of not failing.
        assert.equal(typeof w.googlefc.getAdBlockerStatus, 'function');
        assert.equal(w.googlefc.getConsentStatus(), 4);
    });

    it('says how many it adopted in the console line', ( ) => {
        let out;
        runDom(reject, URL, PAGE, w => {
            w.eval(SNIPPET);
            parked([ cb('CONSENT_DATA_READY', 'a'),
                cb('AD_BLOCK_DATA_READY', 'b') ])(w);
            out = lines(w);
        });
        assert.ok(out[0].endsWith(' queued=2'), out[0]);
    });
});

/******************************************************************************/

describe('filters, fundingchoices', ( ) => {
    it('matches the host, because the path carries a per-page token', ( ) => {
        assert.match(
            filtersText,
            /\|\|fundingchoicesmessages\.google\.com\^\$script,redirect=fundingchoices-reject\.js/
        );
    });

    it('keeps itself to scripts', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.includes('fundingchoicesmessages'))
            .filter(line => line.startsWith('!') === false && line !== '');
        assert.equal(rules.length, 1);
        assert.ok(rules[0].includes('$script,'));
    });

    it('says in the list what the refusal is', ( ) => {
        assert.match(filtersText, /THE REFUSAL IS THEIR COOKIE S ABSENCE|THE REFUSAL IS THEIR COOKIE'S ABSENCE/);
        assert.match(filtersText, /BLOCKING THE REQUEST IS ALREADY SAFE/);
    });
});
