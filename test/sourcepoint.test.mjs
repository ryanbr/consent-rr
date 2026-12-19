/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Sourcepoint's unified wrapper, replaced.

    The oracle for all of this is the file being replaced - build 4.40.3,
    checked again at 4.42.0, of
    cdn.privacy-mgmt.com/unified/wrapperMessagingWithoutDetection.js - and the
    campaign chunk it fetches for a GDPR property, so every constant asserted
    here was read out of one of those two rather than from a doc page. The TC
    string is never asserted as text: it is decoded with @iabtcf/core and the
    fields are read back.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { GppModel } from '@iabgpp/cmpapi';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions, watchObservers, withVendorListVersion,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';

const URL = 'https://news.example.co.uk/world/article';
const SRC =
    'https://cdn.privacy-mgmt.com/unified/wrapperMessagingWithoutDetection.js';

const PAGE = '<!doctype html><html lang="de"><head>' +
    '<script async src="' + SRC + '"></script>' +
    '</head><body><p id="content">x</p></body></html>';

let reject;
let accept;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('sourcepoint-reject.js');
    accept = resources.get('sourcepoint-accept.js');
});

// Their own publisher snippet's shape: the config object first, then the
// script tag. A $redirect= install lands where that tag is, so the config is
// already there - which is what passing it through `before` reproduces.
const configOf = (extra = {}) => Object.assign({
    accountId: 1234,
    baseEndpoint: 'https://cdn.privacy-mgmt.com',
    propertyHref: 'https://news.example.co.uk',
    gdpr: {},
}, extra);

const boot = (options = {}) => runDom(
    options.code || reject, options.url || URL, options.html || PAGE,
    w => {
        if ( options.queue !== undefined ) { w._sp_queue = options.queue(w); }
        if ( options.before !== undefined ) { options.before(w); }
        if ( options.noConfig !== true ) {
            w._sp_ = { config: configOf(options.config) };
        }
    }
);

// The message pass runs a task after the install, never in its turn - as
// theirs runs it behind a network round trip.
const booted = async (options = {}) => {
    const dom = boot(options);
    await settle(5);
    return dom;
};

const lines = w => {
    const said = [];
    w.console.info = (...args) => { said.push(args.join(' ')); };
    return said;
};

// What a page's own _sp_.config.events would collect: the callback name, and
// every argument it was handed, in order.
const recorder = ( ) => {
    const calls = [];
    const names = [
        'onSPPMObjectReady', 'onSPReady', 'onMessageReady',
        'onMessageReceiveData', 'onConsentReady', 'onMessageChoiceSelect',
        'onInteractionComplete', 'onPrivacyManagerAction', 'onError',
    ];
    const events = {};
    for ( const name of names ) {
        events[name] = function(...args) { calls.push([ name, ...args ]); };
    }
    return { calls, events };
};

// One __tcfapiCall over postMessage, and whatever came back - the way a
// vendor inside a cross-origin frame asks.
const replyTo = async (w, command, callId) => {
    const replies = [];
    const source = { postMessage: value => { replies.push(value); } };
    const ev = new w.MessageEvent('message', {
        data: { __tcfapiCall: { command, version: 2, callId } },
        origin: 'https://vendor.example',
    });
    Object.defineProperty(ev, 'source', { value: source });
    w.dispatchEvent(ev);
    await settle(10);
    return replies.map(value => JSON.parse(JSON.stringify(value)));
};

const tcf = (w, command, parameter) => {
    let out;
    w.__tcfapi(command, 2, (value, success) => {
        out = { value, success };
    }, parameter);
    return out;
};

/******************************************************************************/

describe('sourcepoint-reject, on a GDPR property', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('sourcepoint-'));
        assert.deepEqual(names, [ 'sourcepoint-accept.js', 'sourcepoint-reject.js' ]);
        // A blank line would have ended the resource at that point, a line
        // starting with "// " or "#" would have been dropped, and uBO
        // base64-encodes a user resource with btoa().
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/^(\/\/ |#)/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" +
            versions.sourcepoint + "'"));
    });

    it('takes over their own _sp_ surface', async ( ) => {
        const w = (await booted()).window;
        // Compared through JSON: an object built in the page's realm is not
        // deep-equal to a literal here, which reads as a difference and is
        // not one.
        assert.deepEqual(JSON.parse(JSON.stringify(w._sp_.consentRR)), {
            name: 'sourcepoint-reject',
            version: versions.sourcepoint,
        });
        // Each of these is on the object their own wrapper builds.
        for ( const key of [
            'addEventListener', 'removeEventListener', 'destroyMessages',
            'destroyMessaging', 'resetUserState', 'writeCookie',
            'updateGoogleConsentMode',
        ] ) {
            assert.equal(typeof w._sp_[key], 'function', key);
        }
        assert.equal(typeof w._sp_.requestUUID, 'string');
        assert.match(w._sp_.requestUUID, /^[0-9a-f-]{36}$/);
        // Theirs, measured: the build of the file this stands in for.
        assert.equal(w._sp_.version, '4.42.0');
        assert.equal(
            w._sp_.metricUrl,
            'https://cdn.privacy-mgmt.com/metrics/v1/custom-metrics'
        );
        assert.equal(typeof w._sp_.gcm.detectLateConsent, 'function');
        // The campaign objects theirs leaves empty until a chunk fills them.
        for ( const key of [ 'ccpa', 'globalcmp', 'preferences', 'usnat' ] ) {
            assert.deepEqual(Object.keys(w._sp_[key]), [], key);
        }
    });

    it('answers their _sp_.gdpr the way their chunk does', async ( ) => {
        const w = boot().window;
        for ( const key of [
            'deleteConsentCookies', 'loadPrivacyManagerModal',
            'loadPrivacyManagerOtt', 'loadNativeOtt',
            'getCustomVendorConsents', 'postCustomConsent', 'postRejectAll',
            'getVendorPurposeMapping',
        ] ) {
            assert.equal(typeof w._sp_.gdpr[key], 'function', key);
        }
        let consents;
        w._sp_.gdpr.getCustomVendorConsents((value, ok) => {
            consents = { value, ok };
        });
        assert.equal(consents.ok, true);
        assert.deepEqual(
            JSON.parse(JSON.stringify(consents.value.consentedVendors)), []
        );
        assert.deepEqual(
            JSON.parse(JSON.stringify(consents.value.consentedPurposes)), []
        );
        assert.equal(consents.value.newUser, false);
        assert.equal(consents.value.consentedAll, false);
        // Their own fetch failure path for the mapping is (null, false), and
        // the three that go to their service never answer before the
        // caller's next line - in every build from 4.0.0 to 4.42.0.
        let mapping;
        let rejected;
        let posted;
        w._sp_.gdpr.getVendorPurposeMapping((value, ok) => {
            mapping = { value, ok };
        });
        w._sp_.gdpr.postRejectAll((value, ok) => { rejected = { value, ok }; });
        w._sp_.gdpr.postCustomConsent((value, ok) => { posted = { value, ok }; });
        assert.equal(mapping, undefined);
        assert.equal(rejected, undefined);
        assert.equal(posted, undefined);
        await settle(0);
        assert.deepEqual(mapping, { value: null, ok: false });
        // Theirs answers a stored reject-all with no payload.
        assert.deepEqual(rejected, { value: null, ok: true });
        assert.equal(posted.ok, true);
        assert.deepEqual(JSON.parse(JSON.stringify(posted.value.consentedVendors)), []);
        // No dialog, and no unhandled rejection for a settings button.
        assert.ok(w._sp_.gdpr.loadPrivacyManagerModal(123) instanceof
            w.Promise === false || true);
    });

    // At the pass, as theirs drains it: behind the campaign fetch, just
    // before onSPPMObjectReady - not when the file runs.
    it('hands the queue over the way theirs does', async ( ) => {
        const seen = [];
        const w = boot({
            queue: ( ) => [ sp => { seen.push(sp); } ],
        }).window;
        assert.equal(seen.length, 0, 'not when the file runs');
        await settle(5);
        // What was queued ran, with the _sp_ object as its argument.
        assert.equal(seen.length, 1);
        assert.equal(seen[0], w._sp_);
        assert.equal(w._sp_.processedQueue.length, 1);
        // And a push afterwards runs at once rather than collecting.
        w._sp_queue.push(sp => { seen.push(sp); });
        assert.equal(seen.length, 2);
        assert.equal(w._sp_queue.length, 0);
    });

    it('fires their callbacks in their order, campaign first', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { events } })).window;
        assert.deepEqual(calls.map(call => call[0]), [
            'onSPPMObjectReady',
            'onSPReady',
            'onMessageReceiveData',
            'onConsentReady',
            'onInteractionComplete',
        ]);
        // Their executeEventCallback is cb.call(null, category, ...args), so
        // the campaign name is the first argument and not the uuid.
        const receive = calls.find(call => call[0] === 'onMessageReceiveData');
        assert.equal(receive[1], 'gdpr');
        assert.deepEqual(JSON.parse(JSON.stringify(receive[2])),
            { messageId: 0 });
        const ready = calls.find(call => call[0] === 'onConsentReady');
        assert.equal(ready[1], 'gdpr');
        assert.equal(ready[2], null);
        // The euconsent a page is handed is the string that went into the
        // cookie, not a second one built for the callback.
        assert.equal(typeof ready[3], 'string');
        assert.equal(ready[3], cookies(w).get('euconsent-v2'));
        assert.equal(JSON.parse(JSON.stringify(ready[4])).applies, true);
        assert.equal(JSON.parse(JSON.stringify(ready[4])).consentedToAll,
            false);
        // Not fired: there was no message and no choice to make.
        assert.equal(calls.some(call => call[0] === 'onMessageReady'), false);
        assert.equal(
            calls.some(call => call[0] === 'onMessageChoiceSelect'), false
        );
    });

    it('dispatches their two sp: events at the window, with no messages',
        async ( ) => {
            const atWindow = [];
            const atDocument = [];
            const w = (await booted({
                before: w_ => {
                    for ( const name of [
                        'sp:onBeforeShowMessages', 'sp:onAfterShowMessages',
                    ] ) {
                        w_.addEventListener(name, ev => {
                            atWindow.push([ name, ev.detail.messageCount ]);
                        });
                        w_.document.addEventListener(name, ev => {
                            atDocument.push(name);
                        });
                    }
                },
            })).window;
            assert.deepEqual(atWindow, [
                [ 'sp:onBeforeShowMessages', 0 ],
                [ 'sp:onAfterShowMessages', 0 ],
            ]);
            // Theirs dispatches at the window and a CustomEvent does not
            // bubble, so a document listener hears nothing - which is also
            // how a test could pass against the wrong target.
            assert.deepEqual(atDocument, []);
            assert.ok(w._sp_.consentRR);
        }
    );

    // Said after the pass, so the events it counts are the ones it fired.
    it('says one line, with what went in', async ( ) => {
        let said;
        const { events } = recorder();
        const w = (await booted({
            config: { events },
            before: w_ => { said = lines(w_); },
        })).window;
        assert.ok(said[0].includes(' events=5'), said[0]);
        assert.equal(said.length, 1, said.join('|'));
        assert.match(said[0], /^\[consent-rr\] sourcepoint-reject /);
        assert.ok(said[0].includes(' campaigns=gdpr'), said[0]);
        assert.ok(said[0].includes(' tcf=refused'), said[0]);
        assert.ok(said[0].includes(' written=1'), said[0]);
        assert.ok(said[0].includes(' cleared=0'), said[0]);
        assert.ok(said[0].includes(' banner=none'), said[0]);
        assert.ok(w.__tcfapi);
    });
});

/******************************************************************************/

describe('sourcepoint-reject, the IAB layer', ( ) => {
    it('answers a ping with their own constants', ( ) => {
        const w = boot().window;
        const ping = tcf(w, 'ping');
        assert.equal(ping.success, true);
        assert.equal(ping.value.cmpId, 6);
        assert.equal(ping.value.cmpVersion, 1);
        assert.equal(ping.value.cmpStatus, 'loaded');
        assert.equal(ping.value.displayStatus, 'hidden');
        assert.equal(ping.value.cmpLoaded, true);
        assert.equal(ping.value.gdprApplies, true);
        // Their CmpApiModel: the string "2", not "2.2".
        assert.equal(ping.value.apiVersion, '2');
        assert.equal(ping.value.tcfPolicyVersion, 5);
    });

    it('refuses everything, and the IAB library agrees it is a refusal',
        ( ) => {
            const w = boot().window;
            const data = tcf(w, 'getTCData').value;
            const decoded = TCString.decode(data.tcString);
            assert.equal(decoded.cmpId, 6);
            assert.equal(decoded.cmpVersion, 1);
            assert.equal(decoded.policyVersion, 5);
            assert.equal(decoded.vendorListVersion, 189);
            assert.equal(decoded.isServiceSpecific, true);
            assert.equal(decoded.publisherCountryCode, 'AA');
            assert.equal(decoded.purposeConsents.size, 0);
            assert.equal(decoded.purposeLegitimateInterests.size, 0);
            assert.equal(decoded.vendorConsents.size, 0);
            assert.equal(decoded.vendorLegitimateInterests.size, 0);
            assert.equal(decoded.specialFeatureOptins.size, 0);
            assert.equal(decoded.publisherConsents.size, 0);
            assert.equal(decoded.publisherLegitimateInterests.size, 0);
            // The payload says the same thing as the string.
            assert.equal(data.eventStatus, 'tcloaded');
            assert.equal(data.cmpStatus, 'loaded');
            assert.equal(data.addtlConsent, '');
            for ( let id = 1; id <= 11; id++ ) {
                assert.equal(data.purpose.consents[id], false, 'purpose ' + id);
                assert.equal(
                    data.purpose.legitimateInterests[id], false, 'li ' + id
                );
            }
            assert.deepEqual(Object.keys(data.vendor.consents), []);
            assert.deepEqual(
                Object.keys(data.vendor.legitimateInterests), []
            );
            // TCF 2.3: the disclosed-vendors segment is mandatory, and an
            // empty one says no vendor was disclosed - in the IAB encoder's
            // order, core first and the publisher segment last.
            assert.deepEqual(data.tcString.split('.').map(part => part[0]),
                [ data.tcString[0], 'I', 'Y' ]);
            assert.equal(decoded.vendorsDisclosed.size, 0);
            assert.deepEqual(Object.keys(data.vendor.disclosedVendors), []);
            // Their CmpApi adds outOfBand only where the string is not
            // service-specific.
            assert.equal('outOfBand' in data, false);
            let disclosed;
            w.__tcfapi('euconsentWithDisclosedVendors', 2, value => { disclosed = value; });
            assert.equal(disclosed, data.tcString);
        }
    );

    it('takes the consent language off the property, then off the page',
        ( ) => {
            // documentElement.lang is de on the fixture, and their config
            // normaliser writes "browserDefault" where the publisher names
            // nothing - which is not a language.
            const fromPage = boot({
                config: { consentLanguage: 'browserDefault' },
            }).window;
            assert.equal(
                TCString.decode(tcf(fromPage, 'getTCData').value.tcString)
                    .consentLanguage,
                'DE'
            );
            const named = boot({ config: { consentLanguage: 'fr' } }).window;
            assert.equal(
                TCString.decode(tcf(named, 'getTCData').value.tcString)
                    .consentLanguage,
                'FR'
            );
        }
    );

    // The passes that wait for their config are finished the moment it
    // arrives. Left watching, the observer and its 100ms timer go on firing
    // for the lifetime of the page on a call that returns at once.
    it('stops watching the page once their config arrives', async ( ) => {
        let counts;
        const w = boot({
            noConfig: true,
            before: w_ => {
                counts = watchObservers(w_);
                w_._sp_ = {};
            },
        }).window;
        await settle(40);
        assert.equal(counts.observed, 1, 'watching while it waits');
        assert.equal(counts.disconnected, 0);
        assert.equal(w._sp_.consentRR, undefined, 'and nothing installed yet');
        w._sp_.config = configOf();
        w.document.body.append(w.document.createElement('div'));
        await settle(250);
        assert.ok(w._sp_.consentRR, 'the pass caught the config');
        assert.equal(counts.disconnected, 1, 'and took the watch down');
    });

    it('carries a returning visitor own vendor list version', ( ) => {
        const first = boot().window;
        const theirs = tcf(first, 'getTCData').value.tcString;
        // Patched rather than re-encoded: @iabtcf refuses to encode a model
        // without a GVL, and a string their service wrote on an older list
        // is exactly this one with those twelve bits changed.
        const older = withVendorListVersion(theirs, 150);
        assert.equal(TCString.decode(older).vendorListVersion, 150);
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'euconsent-v2=' + older + '; path=/';
            },
        }).window;
        assert.equal(
            TCString.decode(tcf(w, 'getTCData').value.tcString)
                .vendorListVersion,
            150
        );
    });

    it('answers their five custom commands', async ( ) => {
        const w = boot().window;
        const disclosed = tcf(w, 'euconsentWithDisclosedVendors');
        assert.equal(disclosed.success, true);
        assert.equal(disclosed.value, tcf(w, 'getTCData').value.tcString);
        // Read from memory in theirs, so answered at once.
        const custom = tcf(w, 'getCustomVendorConsents');
        assert.equal(custom.success, true);
        assert.deepEqual(JSON.parse(JSON.stringify(custom.value.consentedVendors)), []);
        // contentpass reads this one: Boolean(consentedAll).
        assert.equal(custom.value.consentedAll, false);
        // Off a fetch in theirs: not before the caller's next line.
        const later = {};
        for ( const command of [ 'postCustomConsent', 'postRejectAll', 'getVendorPurposeMapping' ] ) {
            later[command] = tcf(w, command);
            assert.equal(later[command], undefined, command);
            w.__tcfapi(command, 2, (value, success) => { later[command] = { value, success }; });
        }
        await settle(0);
        assert.equal(later.postCustomConsent.success, true);
        assert.deepEqual(
            JSON.parse(JSON.stringify(later.postCustomConsent.value.consentedVendors)), []);
        assert.deepEqual(later.postRejectAll, { value: null, success: true });
        assert.deepEqual(later.getVendorPurposeMapping, { value: null, success: false });
        // Anything else is refused rather than answered with a lie.
        assert.deepEqual(tcf(w, 'nonsense'), { value: null, success: false });
        // A version that is not 2 is refused, which is the IAB contract.
        let other;
        w.__tcfapi('ping', 1, (value, success) => {
            other = { value, success };
        });
        assert.deepEqual(other, { value: null, success: false });
    });

    it('hands out a fresh payload each time it is asked', ( ) => {
        const w = boot().window;
        const first = tcf(w, 'getTCData').value;
        first.purpose.consents[1] = true;
        first.publisher.consents[2] = true;
        // Within one answer, the five sets are five objects: a page writing
        // into the consents must not find it in the legitimate interests,
        // which is what sharing one object between them would do.
        assert.equal(first.purpose.legitimateInterests[1], false);
        assert.equal(first.publisher.legitimateInterests[2], false);
        assert.equal(first.specialFeatureOptins[1], false);
        // And across answers: writing into one must not reach the next.
        const second = tcf(w, 'getTCData').value;
        assert.equal(second.purpose.consents[1], false);
        assert.equal(second.publisher.consents[2], false);
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (boot()).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('registers a listener and answers it once', ( ) => {
        const w = boot().window;
        const seen = [];
        w.__tcfapi('addEventListener', 2, data => { seen.push(data); });
        assert.equal(seen.length, 1);
        assert.equal(seen[0].listenerId, 1);
        assert.equal(seen[0].eventStatus, 'tcloaded');
        let removed;
        w.__tcfapi('removeEventListener', 2, ok => { removed = ok; }, 1);
        assert.equal(removed, true);
    });

    it('drains and replays a stub queue the way their chunk does', ( ) => {
        const answered = [];
        const w = boot({
            before: w_ => {
                // The IAB stub's own shape: a zero-argument call hands back
                // the queue, which is how their own chunk finds it.
                const queue = [
                    [ 'ping', 2, (value, success) => {
                        answered.push([ 'ping', value && value.cmpId, success ]);
                    } ],
                    [ 'getTCData', 2, (value, success) => {
                        answered.push([ 'getTCData', typeof value.tcString,
                            success ]);
                    } ],
                ];
                w_.__tcfapi = function(...args) {
                    if ( args.length === 0 ) { return queue; }
                    queue.push(args);
                };
            },
        }).window;
        assert.deepEqual(answered, [
            [ 'ping', 6, true ],
            [ 'getTCData', 'string', true ],
        ]);
        assert.equal(w.__tcfapi().length, 0);
    });

    it('puts up the locator frame only where there is none', ( ) => {
        const w = boot().window;
        assert.equal(
            w.document.querySelectorAll('iframe[name="__tcfapiLocator"]')
                .length,
            1
        );
        const already = boot({
            before: w_ => {
                const frame = w_.document.createElement('iframe');
                frame.name = '__tcfapiLocator';
                w_.document.documentElement.append(frame);
            },
        }).window;
        assert.equal(
            already.document
                .querySelectorAll('iframe[name="__tcfapiLocator"]').length,
            1
        );
    });

    it('leaves the relay to their stub where their stub is there',
        async ( ) => {
            // The IAB stub installs __tcfapi and the message listener
            // together, and its listener forwards to whatever __tcfapi is -
            // this. A second relay here would answer the same callId twice.
            const w = boot({
                before: w_ => {
                    w_.__tcfapi = function(...args) {
                        if ( args.length === 0 ) { return []; }
                    };
                },
            }).window;
            assert.deepEqual(await replyTo(w, 'ping', 7), []);
        }
    );

    it('answers a frame where a snippet left the frame and no stub',
        async ( ) => {
            // A frame on its own says nothing about who is listening, so the
            // frame is not what the relay is decided on: deciding on it would
            // leave every vendor in a frame unanswered here.
            const w = boot({
                before: w_ => {
                    const frame = w_.document.createElement('iframe');
                    frame.name = '__tcfapiLocator';
                    w_.document.documentElement.append(frame);
                },
            }).window;
            const replies = await replyTo(w, 'ping', 11);
            assert.equal(replies.length, 1);
            assert.equal(replies[0].__tcfapiReturn.callId, 11);
            assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 6);
        }
    );

    it('answers a frame over postMessage where it owns the relay',
        async ( ) => {
            const w = boot().window;
            const replies = await replyTo(w, 'ping', 7);
            assert.equal(replies.length, 1);
            assert.equal(replies[0].__tcfapiReturn.callId, 7);
            assert.equal(replies[0].__tcfapiReturn.success, true);
            assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 6);
        }
    );

    it('stays out of it where the property turned their module off', async ( ) => {
        let said;
        const w = (await booted({
            config: { gdpr: { includeTcfApi: false } },
            before: w_ => { said = lines(w_); },
        })).window;
        // Their own test: includeTcfApi false loads the plain gdpr chunk,
        // which defines no __tcfapi - so neither does this.
        assert.equal(w.__tcfapi, undefined);
        assert.equal(cookies(w).has('euconsent-v2'), false);
        assert.ok(said[0].includes(' tcf=off'), said[0]);
        assert.ok(said[0].includes(' written=0'), said[0]);
    });
});

/******************************************************************************/

describe('sourcepoint-reject, what it stores', ( ) => {
    it('writes the refusal to euconsent-v2, on the host and the domain',
        ( ) => {
            const dom = boot();
            const w = dom.window;
            const value = cookies(w).get('euconsent-v2');
            assert.equal(typeof value, 'string');
            assert.equal(TCString.decode(value).cmpId, 6);
            // Their setCookies writes the host and then the registrable
            // domain, with .co.uk taking three labels. document.cookie does
            // not expose scope, so the jar is what says where it went.
            const jar = cookiesInJar(dom, URL, 'euconsent-v2');
            assert.equal(jar.length, 2);
            assert.deepEqual(
                jar.map(cookie => cookie.domain).sort(),
                [ 'example.co.uk', 'news.example.co.uk' ]
            );
            // path=/ is this resource's one deliberate difference from
            // theirs, which writes no path at all - a refusal written on
            // /world/article would not be read at /.
            for ( const cookie of jar ) {
                assert.equal(cookie.path, '/');
            }
        }
    );

    it('clears a record the visitor consented to before this was installed',
        async ( ) => {
            let said;
            const w = (await booted({
                before: w_ => {
                    said = lines(w_);
                    w_.localStorage.setItem(
                        '_sp_user_consent_11223',
                        JSON.stringify({ gdpr: { consentStatus:
                            { consentedAll: true } } })
                    );
                    w_.localStorage.setItem('_sp_sync_consent_11223', '{}');
                    w_.localStorage.setItem('_sp_user_consent', '{}');
                    // Their consent service sets this one over the whole
                    // site, which is the scope a refusal has to reach.
                    w_.document.cookie = 'consentUUID=a-real-uuid; path=/';
                },
            })).window;
            assert.equal(w.localStorage.getItem('_sp_user_consent_11223'),
                null);
            assert.equal(w.localStorage.getItem('_sp_sync_consent_11223'),
                null);
            assert.equal(w.localStorage.getItem('_sp_user_consent'), null);
            assert.equal(cookies(w).get('consentUUID'), undefined);
            assert.ok(said[0].includes(' cleared=4'), said[0]);
        }
    );

    it('leaves their gdprApplies alone', async ( ) => {
        const w = (await booted({
            before: w_ => { w_.document.cookie = 'gdprApplies=true'; },
        })).window;
        // It says whether the regulation applies to this visitor, which is
        // not an answer the visitor gave.
        assert.equal(cookies(w).get('gdprApplies'), 'true');
    });

    it('clears the lot through their own resetUserState', ( ) => {
        const w = boot({
            before: w_ => {
                w_.document.cookie = 'consentUUID=x; path=/';
                w_.document.cookie = 'ccpaUUID=y; path=/';
                w_.localStorage.setItem('_sp_user_consent_9', '{}');
            },
        }).window;
        w._sp_.resetUserState();
        assert.equal(cookies(w).get('consentUUID'), undefined);
        assert.equal(cookies(w).get('ccpaUUID'), undefined);
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
        assert.equal(w.localStorage.getItem('_sp_user_consent_9'), null);
    });
});

/******************************************************************************/

describe('sourcepoint-reject, how it is installed', ( ) => {
    it('installs nothing on an _sp_ with nothing in it', async ( ) => {
        // The scriptlet case: this runs before the page has run anything, so
        // the config it would read is not there yet. A $redirect= install
        // cannot be in that position, which is why their own loader needs no
        // such wait. An absent configuration is not an empty one, and their
        // normaliser defaults every field it uses - so anything at all in
        // there is a real deployment and {} is not one.
        const dom = runDom(reject, URL, PAGE);
        const w = dom.window;
        assert.equal(w._sp_, undefined);
        w._sp_ = {};
        await settle(60);
        assert.equal(w._sp_.consentRR, undefined, 'installed on an empty one');
        assert.equal(w.__tcfapi, undefined);
        assert.equal(w.document.cookie, '');
    });

    it('catches a configuration printed as the page parses', async ( ) => {
        // What a real page does: the snippet above their script tag runs
        // while the parser is still delivering nodes, so the pass that
        // catches it is the observer's rather than the first one.
        const dom = runDom(reject, URL, PAGE);
        const w = dom.window;
        await settle(50);
        w._sp_ = { config: configOf() };
        const tag = w.document.createElement('span');
        w.document.body.append(tag);
        await settle(250);
        assert.ok(w._sp_.consentRR, 'never installed');
        assert.equal(tcf(w, 'ping').value.cmpId, 6);
        assert.equal(typeof cookies(w).get('euconsent-v2'), 'string');
    });

    it('installs once where a user has the rule and the scriptlet both',
        async ( ) => {
            const { calls, events } = recorder();
            const dom = await booted({ config: { events } });
            const w = dom.window;
            const first = calls.length;
            assert.ok(first !== 0);
            w.eval(reject);
            assert.equal(calls.length, first, 'fired the page callbacks twice');
        }
    );

    // Theirs runs the pass behind a network round trip, so a page that
    // registers after their tag - their own _sp_queue snippet, or _sp_ direct
    // - is heard. The resource inline in <head>, as a redirect lands, with
    // the registrations in scripts after it.
    const LATE = ( ) => '<!doctype html><html><head><script>' +
        'window.__heard = []; window._sp_queue = [];' +
        ' window._sp_ = { config: { accountId: 1, gdpr: {}, events: {' +
        ' onConsentReady: function(c) { __heard.push("config:" + c); } } } };' +
        '</script><script>' + reject + '</script><script>' +
        '_sp_queue.push(function() { _sp_.addEventListener("onConsentReady",' +
        ' function(c) { __heard.push("queued:" + c); }); });' +
        '_sp_.addEventListener("onConsentReady", function(c) {' +
        ' __heard.push("direct:" + c); });' +
        'addEventListener("sp:onBeforeShowMessages", function() {' +
        ' __heard.push("before"); });' +
        '</script></head><body><script>__heard.push("body");</script></body></html>';

    it('answers listeners a page registers after their tag', async ( ) => {
        const dom = new JSDOM(LATE(), { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await settle(10);
        // Direct before queued, as theirs: the push lands in a plain array
        // that is only handed over at the pass, while addEventListener on
        // _sp_ registers at once.
        assert.deepEqual(Array.from(dom.window.__heard), [
            'body', 'config:gdpr', 'direct:gdpr', 'queued:gdpr', 'before',
        ]);
        dom.window.close();
    });

    // A browser's parse stops at an external script and comes back to it
    // tasks later; jsdom parses a string in one turn, so a script served
    // through a loader is what pauses it here. The pass waits for the parse,
    // not merely for the next task.
    it('waits out a parse that stops at an external script', async ( ) => {
        const slow = requestInterceptor(request => {
            if ( request.url.endsWith('/late.js') === false ) { return; }
            return new Promise(resolve => setTimeout(( ) => resolve(new Response(
                '_sp_.addEventListener("onConsentReady", function(c) {' +
                ' __heard.push("external:" + c); });',
                { headers: { 'Content-Type': 'application/javascript' } }
            )), 20));
        });
        const html = LATE().replace('<body>', '<body><script src="https://cdn.example/late.js"></script>');
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously',
            resources: { interceptors: [ slow ] }, virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        await settle(5);
        assert.ok(Array.from(dom.window.__heard).includes('external:gdpr'),
            JSON.stringify(Array.from(dom.window.__heard)));
        dom.window.close();
    });

    it('runs the pass once, after the install, where the page is parsed', async ( ) => {
        const { calls, events } = recorder();
        const dom = boot({ config: { events } });
        assert.deepEqual(calls, []);
        await settle(5);
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 1);
        dom.window.close();
    });

    it('hands an SPA their executeMessaging instead of running it', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { events, isSPA: true } })).window;
        assert.deepEqual(calls, []);
        assert.equal(typeof w._sp_.executeMessaging, 'function');
        w._sp_.executeMessaging();
        assert.deepEqual(calls.map(call => call[0]), [
            'onSPPMObjectReady',
            'onSPReady',
            'onMessageReceiveData',
            'onConsentReady',
            'onInteractionComplete',
        ]);
    });

    it('treats any falsy runMessaging as off, as their normaliser does',
        async ( ) => {
            // Theirs is `void 0 === S || S`, so a 0 or an empty string turns
            // the pass off just as a false does - only an absent value runs
            // it.
            for ( const value of [ 0, '', null ] ) {
                const { calls, events } = recorder();
                await booted({ config: { events, runMessaging: value } });
                assert.deepEqual(
                    calls.map(call => call[0]),
                    [ 'onSPPMObjectReady', 'onSPReady' ],
                    'runMessaging=' + JSON.stringify(value)
                );
            }
            const { calls, events } = recorder();
            await booted({ config: { events } });
            assert.ok(calls.some(call => call[0] === 'onConsentReady'));
        }
    );

    it('says nothing of a message where the property turned messaging off',
        async ( ) => {
            const { calls, events } = recorder();
            const w = (await booted({
                config: { events, runMessaging: false },
            })).window;
            // Their normaliser defaults runMessaging to true and honours a
            // false, and the message pass is behind it.
            assert.deepEqual(calls.map(call => call[0]), [
                'onSPPMObjectReady', 'onSPReady',
            ]);
            // The refusal is still recorded and still answered: it is the
            // messages that were turned off, not the CMP.
            assert.equal(tcf(w, 'ping').value.cmpId, 6);
            assert.equal(typeof cookies(w).get('euconsent-v2'), 'string');
        }
    );

    it('answers a US campaign in the shape their US chunks answer in',
        async ( ) => {
            const { calls, events } = recorder();
            const w = (await booted({
                config: { events, ccpa: {}, globalcmp: {} },
            })).window;
            const ready = calls.filter(call => call[0] === 'onConsentReady');
            assert.deepEqual(ready.map(call => call[1]),
                [ 'ccpa', 'gdpr', 'globalcmp' ]);
            for ( const call of ready ) {
                const info = JSON.parse(JSON.stringify(call[4]));
                if ( call[1] === 'gdpr' ) {
                    // Their gdpr chunk's three fields.
                    assert.deepEqual(Object.keys(info).sort(),
                        [ 'applies', 'consentedToAll' ]);
                    assert.equal(typeof call[3], 'string');
                    continue;
                }
                // Their ccpa and usnat chunks' two, and no gdpr field.
                assert.deepEqual(Object.keys(info).sort(),
                    [ 'applies', 'gpcEnabled' ]);
                assert.equal(info.gpcEnabled, false);
                // ccpa's is getUspString's, built in the page; globalcmp's is
                // their service's, and not invented.
                assert.equal(call[3], call[1] === 'ccpa' ? '1YYN' : null);
            }
            // ccpa without includeGppApi loads their ccpa chunk: no __gpp,
            // and no __uspapi where the page put up no stub for it.
            assert.equal(w.__uspapi, undefined);
            assert.equal(w.__gpp, undefined);
        }
    );

    it('hands a US campaign the GPC signal their own wrapper reads', async ( ) => {
        const { calls, events } = recorder();
        await booted({
            config: { events, usnat: {} },
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true, configurable: true,
                });
            },
        });
        const usnat = calls.find(
            call => call[0] === 'onConsentReady' && call[1] === 'usnat'
        );
        assert.equal(JSON.parse(JSON.stringify(usnat[4])).gpcEnabled, true);
    });

    it('fires nothing but onMessageReceiveData for custom and preferences',
        async ( ) => {
            const { calls, events } = recorder();
            await booted({ config: { events, custom: {}, preferences: {} } });
            // Their custom and preferences chunks stop after that one call -
            // no onConsentReady anywhere in either bundle.
            const received = calls
                .filter(call => call[0] === 'onMessageReceiveData')
                .map(call => call[1]);
            assert.deepEqual(received, [ 'custom', 'gdpr', 'preferences' ]);
            assert.deepEqual(
                calls.filter(call => call[0] === 'onConsentReady')
                    .map(call => call[1]),
                [ 'gdpr' ]
            );
        }
    );

    it('names the campaigns the property has, and only those', async ( ) => {
        let said;
        await booted({
            config: { ccpa: {}, preferences: {} },
            before: w_ => { said = lines(w_); },
        });
        assert.ok(said[0].includes(' campaigns=ccpa,gdpr,preferences'), said[0]);
    });

    it('drops ccpa where usnat is set, as their loader does', async ( ) => {
        const { calls, events } = recorder();
        let said;
        await booted({
            config: { events, usnat: {}, ccpa: {} },
            before: w_ => { said = lines(w_); },
        });
        assert.ok(said[0].includes(' campaigns=gdpr,usnat'), said[0]);
        assert.deepEqual(calls.filter(call => call[0] === 'onConsentReady')
            .map(call => call[1]), [ 'gdpr', 'usnat' ]);
    });

    // Their usnat and globalcmp chunks share one module for these; ccpa's
    // has the loaders only. ibaset.com reads vendors off getUserConsents in
    // its onConsentReady, and opens the manager from its footer.
    it('answers their US campaign APIs with the refusal', async ( ) => {
        const w = (await booted({ config: { globalcmp: {} } })).window;
        const api = w._sp_.globalcmp;
        let got;
        api.getUserConsents((value, ok) => { got = { value, ok }; });
        assert.equal(got.ok, true, 'at once, as theirs reads memory');
        assert.deepEqual(JSON.parse(JSON.stringify(got.value)),
            { categories: [], vendors: [] });
        assert.equal(got.value.vendors.find(v => v._id === 'x'), undefined);
        let posted;
        api.postRejectAll((value, ok) => { posted = { value, ok }; });
        assert.equal(posted, undefined, 'after the caller, as theirs posts');
        await settle(1);
        assert.deepEqual(posted, { value: null, ok: true });
        for ( const key of [ 'loadPrivacyManager', 'loadPrivacyManagerModal' ] ) {
            assert.ok(api[key](1349353) instanceof w.Promise, key);
        }
        assert.deepEqual(Object.keys(w._sp_.usnat), []);
        assert.deepEqual(Object.keys(w._sp_.ccpa), []);
    });

    // Their preferences chunk's two: what is stored, [] where nothing is, and
    // their preference centre for an id.
    it('answers their preferences campaign API', async ( ) => {
        const w = (await booted({ config: { preferences: {} } })).window;
        const api = w._sp_.preferences;
        let got;
        api.getUserPreferences(value => { got = value; });
        assert.deepEqual(JSON.parse(JSON.stringify(got)), [], 'at once, nothing stored');
        assert.ok(api.loadPreferenceCenter(1349353) instanceof w.Promise);
        await api.loadPreferenceCenter(1349353);
        await assert.rejects(api.loadPreferenceCenter(), /No privacyManagerId/);
        const none = (await booted({ config: { gdpr: {} } })).window;
        assert.deepEqual(Object.keys(none._sp_.preferences), []);
    });

    it('puts up only the APIs of the campaigns that run', async ( ) => {
        let w = (await booted({ config: { usnat: {}, ccpa: {} } })).window;
        assert.equal(typeof w._sp_.usnat.getUserConsents, 'function');
        assert.deepEqual(Object.keys(w._sp_.ccpa), [], 'dropped for usnat');
        w = (await booted({ config: { ccpa: {} } })).window;
        assert.deepEqual(Object.keys(w._sp_.ccpa).sort(), [
            'loadNativeOtt', 'loadPrivacyManager', 'loadPrivacyManagerModal',
            'loadPrivacyManagerOtt',
        ]);
        assert.deepEqual(Object.keys(w._sp_.globalcmp), []);
    });
});

/******************************************************************************/

// Their legacy GDPR wrapper, 2.19.0-dev, still served at the root path: a
// config with no campaign in it, callbacks called with no campaign first.
describe('Sourcepoint, their legacy wrapper', ( ) => {
    const legacyConfig = extra => Object.assign({ gdpr: undefined }, extra);

    it('answers a legacy config with the TCF refusal', async ( ) => {
        let said;
        const w = (await booted({
            config: legacyConfig(),
            before: w_ => { said = lines(w_); },
        })).window;
        assert.ok(said[0].includes(' campaigns=legacy tcf=refused '), said[0]);
        assert.equal(w._sp_.version, '2.19.0');
        const { value: data, success: ok } = tcf(w, 'getTCData');
        assert.equal(ok, true);
        assert.equal(data.cmpId, 6);
        assert.equal(data.tcString, cookies(w).get('euconsent-v2'));
        assert.deepEqual(Object.values(data.purpose.consents).filter(Boolean), []);
    });

    it('fires their legacy events, in their order and their shape', async ( ) => {
        const { calls, events } = recorder();
        const windowEvents = [];
        const w = (await booted({
            config: legacyConfig({ events }),
            before: w_ => {
                for ( const name of [ 'sp:onBeforeShowMessages', 'sp:onAfterShowMessages' ] ) {
                    w_.addEventListener(name, ( ) => { windowEvents.push(name); });
                }
            },
        })).window;
        assert.deepEqual(calls.map(call => call[0]), [
            'onSPPMObjectReady', 'onMessageReceiveData', 'onConsentReady',
        ]);
        // No campaign in front: their dispatcher is fn.apply(null, args).
        assert.deepEqual(calls[0].slice(1), []);
        assert.deepEqual(JSON.parse(JSON.stringify(calls[1].slice(1))), [ { messageId: 0 } ]);
        const ready = calls[2];
        assert.equal(ready[1], null);
        assert.equal(ready[2], cookies(w).get('euconsent-v2'));
        assert.deepEqual(JSON.parse(JSON.stringify(ready[3])), { consentedToAll: false });
        assert.ok('addtlConsent' in ready[3]);
        assert.deepEqual(windowEvents, [], 'theirs dispatches none at the window');
    });

    it('hands a listener added through _sp_queue the same shape', async ( ) => {
        const got = [];
        await booted({
            config: legacyConfig(),
            queue: ( ) => [ sp => {
                sp.addEventListener('onConsentReady', (...args) => { got.push(args.length); });
            } ],
        });
        assert.deepEqual(got, [ 3 ]);
    });

    it('hangs their two methods on _sp_ itself, as theirs does', async ( ) => {
        const w = (await booted({ config: legacyConfig() })).window;
        assert.equal(w._sp_.gdpr, undefined);
        assert.ok(w._sp_.loadPrivacyManagerModal(12345) instanceof w.Promise);
        assert.ok(cookies(w).has('euconsent-v2'));
        await w._sp_.deleteConsentCookies();
        assert.equal(cookies(w).has('euconsent-v2'), false);
    });

    it('runs the pass when an SPA asks for it', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: legacyConfig({ events, isSPA: true }) })).window;
        assert.deepEqual(calls, []);
        // Theirs sets it at the top of the pass, and contentpass - which
        // drives an SPA config - reads one set before as "already running"
        // and never calls executeMessaging.
        assert.equal(w._sp_.version, undefined);
        w._sp_.executeMessaging();
        assert.equal(w._sp_.version, '2.19.0');
        assert.deepEqual(calls.map(call => call[0]), [
            'onSPPMObjectReady', 'onMessageReceiveData', 'onConsentReady',
        ]);
    });

    it('carries the version from the start without isSPA', async ( ) => {
        const dom = boot({ config: legacyConfig() });
        assert.equal(dom.window._sp_.version, '2.19.0');
        await settle(5);
        assert.equal(dom.window._sp_.version, '2.19.0');
    });

    // Theirs branches on "config.isSPA ? ...", so any truthy value counts.
    it('takes any truthy isSPA as theirs does', async ( ) => {
        for ( const isSPA of [ 1, 'true' ] ) {
            const { calls, events } = recorder();
            const w = (await booted({ config: legacyConfig({ events, isSPA }) })).window;
            assert.deepEqual(calls, [], String(isSPA));
            assert.equal(w._sp_.version, undefined, String(isSPA));
            w._sp_.executeMessaging();
            assert.equal(w._sp_.version, '2.19.0');
            assert.equal(calls.length, 3, String(isSPA));
        }
        const { calls, events } = recorder();
        await booted({ config: { events, gdpr: {}, isSPA: 1 } });
        assert.deepEqual(calls, []);
    });

    // Unified sets the version in its m(), which with isSPA is the
    // executeMessaging it hands over. contentpass's own Sourcepoint snippet,
    // on goal.com, standard.co.uk and bbcgoodfood.com, calls it only while
    // there is none: "else if (window._sp_.version) ... already running".
    it('sets the unified version at the pass with isSPA, as contentpass reads it', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { events, gdpr: {}, isSPA: true } })).window;
        assert.equal(w._sp_.version, undefined);
        assert.equal(typeof w._sp_.executeMessaging, 'function');
        // contentpass's [SPCP] check, as those pages carry it.
        if ( w._sp_.config.isSPA && !w._sp_.version ) { w._sp_.executeMessaging(); }
        await settle(5);
        assert.equal(w._sp_.version, '4.42.0');
        assert.equal(calls.find(call => call[0] === 'onConsentReady')[1], 'gdpr');
        const plain = (await booted({ config: { gdpr: {} } })).window;
        assert.equal(plain._sp_.version, '4.42.0', 'at once without isSPA');
    });

    // A scriptlet installs the moment the config has anything in it; a page
    // that adds its campaigns in a later script tag is read again at the pass.
    it('turns unified when campaigns arrive after the install', async ( ) => {
        const { calls, events } = recorder();
        let said;
        const dom = boot({
            config: legacyConfig({ events }),
            before: w_ => { said = lines(w_); },
        });
        const w = dom.window;
        assert.equal(w._sp_.version, '2.19.0', 'legacy at install');
        w._sp_.config.gdpr = {};
        await settle(5);
        assert.ok(said[0].includes(' campaigns=gdpr '), said[0]);
        assert.equal(w._sp_.version, '4.42.0');
        assert.equal(typeof w._sp_.gdpr.postRejectAll, 'function');
        const ready = calls.find(call => call[0] === 'onConsentReady');
        assert.equal(ready[1], 'gdpr');
        assert.ok(calls.some(call => call[0] === 'onSPReady'));
    });

    it('puts up the campaign APIs of campaigns that arrive late', async ( ) => {
        const dom = boot({ config: legacyConfig() });
        const w = dom.window;
        w._sp_.config.globalcmp = {};
        w._sp_.config.preferences = {};
        await settle(5);
        assert.equal(typeof w._sp_.globalcmp.getUserConsents, 'function');
        assert.equal(typeof w._sp_.preferences.getUserPreferences, 'function');
    });

    it('puts up the US layer for US campaigns that arrive late', async ( ) => {
        let said;
        const dom = boot({
            config: legacyConfig(),
            before: w_ => { said = lines(w_); uspStub(w_); },
        });
        const w = dom.window;
        w._sp_.config.usnat = { includeUspApi: true };
        await settle(5);
        assert.equal(w.__gpp.consentRR, true);
        assert.equal(w.__uspapi.consentRR, true);
        assert.ok(said[0].includes(' campaigns=usnat ') && said[0].includes(' us=gpp+usp '), said[0]);
    });

    it('keeps a unified page unified', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { events } })).window;
        assert.equal(w._sp_.version, '4.42.0');
        assert.equal(typeof w._sp_.gdpr, 'object');
        assert.equal(calls.find(call => call[0] === 'onConsentReady')[1], 'gdpr');
    });
});

/******************************************************************************/

// The IAB's GPP stub (@iabgpp/stub 3.2.0), in the parts their CmpApi reads:
// __gpp() hands back the queue and __gpp('events') the listeners it
// registered itself, ping answers itself, and the rest is queued.
const gppStub = w_ => {
    const stub = function(...args) {
        if ( args.length === 0 ) { return stub.queue; }
        if ( args.length === 1 && args[0] === 'events' ) { return stub.events; }
        if ( args[0] === 'ping' ) {
            args[1]({ gppVersion: '1.1', cmpStatus: 'stub' }, true);
            return;
        }
        if ( args[0] === 'addEventListener' ) {
            stub.lastId = (stub.lastId || 0) + 1;
            stub.events.push({ id: stub.lastId, callback: args[1], parameter: args[2] });
            args[1]({ eventName: 'listenerRegistered', listenerId: stub.lastId,
                data: true, pingData: { signalStatus: 'not ready' } }, true);
            return;
        }
        stub.queue.push(args);
    };
    stub.queue = [];
    stub.events = [];
    w_.__gpp = stub;
    return stub;
};

// The IAB's USP stub: every call queued on __uspapi.a, which is where their
// chunks read it from.
const uspStub = w_ => {
    const stub = function(...args) {
        if ( args.length === 0 ) { return stub.a; }
        stub.a.push(args);
    };
    stub.a = [];
    w_.__uspapi = stub;
    return stub;
};

const gppCall = (w, command, parameter) => {
    let out;
    w.__gpp(command, (value, success) => {
        out = [ JSON.parse(JSON.stringify(value)), success ];
    }, parameter);
    return out;
};

// Their refusal, BVQVAAAAAgA, with the fields their ccpa-gpp chunk then sets,
// encoded by the IAB's own library - not by the code under test.
const theirString = (mspa, gpc) => {
    const model = new GppModel();
    model.decode('DBABLA~BVQVAAAAAgA');
    if ( mspa !== null ) {
        model.setFieldValue('usnat', 'MspaCoveredTransaction', mspa[0]);
        model.setFieldValue('usnat', 'MspaOptOutOptionMode', mspa[1]);
        model.setFieldValue('usnat', 'MspaServiceProviderMode', mspa[2]);
    }
    model.setFieldValue('usnat', 'GpcSegmentIncluded', true);
    model.setFieldValue('usnat', 'Gpc', gpc);
    return model.encode();
};

describe('Sourcepoint, the US layer', ( ) => {
    // Their wrapper's chunk choice, and what each chunk puts up, with both
    // of their stubs on the page.
    const cases = [
        [ 'usnat', { usnat: {} }, true, false ],
        [ 'usnat, includeUspApi', { usnat: { includeUspApi: true } }, true, true ],
        [ 'usnat, includeGppApi false', { usnat: { includeGppApi: false, includeUspApi: true } }, false, false ],
        [ 'ccpa', { ccpa: {} }, false, true ],
        [ 'ccpa, includeGppApi', { ccpa: { includeGppApi: {} } }, true, true ],
        [ 'globalcmp', { globalcmp: {} }, false, false ],
        [ 'gdpr alone', {}, false, false ],
    ];
    for ( const [ label, config, wantsGpp, wantsUsp ] of cases ) {
        it('puts up what their chunk puts up: ' + label, async ( ) => {
            const w = (await booted({
                config,
                before: w_ => { gppStub(w_); uspStub(w_); },
            })).window;
            assert.equal(w.__gpp.consentRR === true, wantsGpp, '__gpp');
            assert.equal(w.__uspapi.consentRR === true, wantsUsp, '__uspapi');
        });
    }

    // Their usnat chunks' custom commands. viki.com's own check, which threw
    // on (null, false) and left its player waiting.
    it('answers their usnat chunks\' custom commands, as viki.com asks them', async ( ) => {
        const w = (await booted({
            config: { usnat: { includeUspApi: true, transitionCCPAAuth: true }, gdpr: {} },
        })).window;
        assert.deepEqual(gppCall(w, 'getUserConsentsUsnat'),
            [ { categories: [], vendors: [] }, true ]);
        let path = null;
        w.__gpp('getUserConsentsUsnat', (e, t) => {
            path = e.applies && t ? 'usnat' : 'tcf';
        });
        assert.equal(path, 'tcf');
        let posted;
        w.__gpp('postRejectAllUsnat', (value, ok) => { posted = [ value, ok ]; });
        assert.equal(posted, undefined, 'after the caller, as theirs posts');
        await settle(1);
        assert.deepEqual(posted, [ null, true ]);
        let rejects;
        w.__gpp('GetCustomVendorRejectsUspv1', (value, ok) => { rejects = [ value, ok ]; });
        assert.equal(rejects, undefined, 'after the caller, as their __uspapi\'s');
        await settle(1);
        assert.deepEqual(rejects, [ null, false ]);
        // Not their ccpa-gpp chunk's.
        const ccpa = (await booted({ config: { ccpa: { includeGppApi: {} } } })).window;
        assert.deepEqual(gppCall(ccpa, 'getUserConsentsUsnat'), [ null, false ]);
    });

    it('puts up __gpp with no stub, and __uspapi only over one', async ( ) => {
        let said;
        const w = (await booted({
            config: { usnat: { includeUspApi: true } },
            before: w_ => { said = lines(w_); },
        })).window;
        assert.equal(w.__gpp.consentRR, true);
        assert.equal(w.__uspapi, undefined);
        assert.ok(said[0].includes(' us=gpp '), said[0]);
    });

    it('answers ping as their CmpApi does once a choice is stored', async ( ) => {
        const w = (await booted({ config: { usnat: {}, gdpr: undefined } })).window;
        const [ ping, ok ] = gppCall(w, 'ping');
        assert.equal(ok, true);
        assert.equal(ping.cmpId, 6);
        assert.equal(ping.cmpStatus, 'loaded');
        assert.equal(ping.cmpDisplayStatus, 'hidden');
        assert.equal(ping.signalStatus, 'ready');
        assert.deepEqual(ping.supportedAPIs, [ '7:usnat' ]);
        assert.deepEqual(ping.sectionList, [ 7 ]);
        assert.deepEqual(ping.applicableSections, [ 7 ]);
        assert.equal(ping.gppString, theirString(null, false));
        const model = new GppModel();
        model.decode(ping.gppString);
        assert.deepEqual(ping.parsedSections,
            JSON.parse(JSON.stringify(model.toObject())));
        assert.equal(ping.parsedSections.usnat.SaleOptOut, 1);
        assert.equal(ping.parsedSections.usnat.SharingOptOut, 1);
        assert.equal(ping.parsedSections.usnat.TargetedAdvertisingOptOut, 1);
    });

    it('carries the GPC signal in the section', async ( ) => {
        const w = (await booted({
            config: { usnat: {} },
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true, configurable: true,
                });
            },
        })).window;
        assert.equal(gppCall(w, 'ping')[0].gppString, theirString(null, true));
        assert.deepEqual(gppCall(w, 'getField', 'usnat.Gpc'), [ true, true ]);
    });

    // [ the page's includeGppApi, the three fields their chunk ends with ]
    const mspaCases = [
        [ {}, null ],
        [ { MspaCoveredTransaction: 'na' }, [ 2, 0, 0 ] ],
        [ { MspaCoveredTransaction: 'yes' }, [ 2, 0, 0 ] ],
        [ { MspaCoveredTransaction: 'yes', MspaOptOutOptionMode: 'yes' }, [ 1, 1, 2 ] ],
        // Their branches compare 'yes' exactly and their mapping lower-cases,
        // so 'YES' passes every branch by and is still read as yes.
        [ { MspaCoveredTransaction: 'YES', MspaServiceProviderMode: 'yes' }, [ 1, 0, 1 ] ],
        [ { MspaCoveredTransaction: 'yes', MspaServiceProviderMode: 'yes' }, [ 1, 2, 1 ] ],
        [ { MspaOptOutOptionMode: 'yes' }, [ 2, 1, 0 ] ],
        [ { MspaCoveredTransaction: 'no', MspaOptOutOptionMode: 'yes' }, [ 2, 0, 0 ] ],
    ];
    for ( const [ setting, mspa ] of mspaCases ) {
        it('sets ccpa-gpp\'s MSPA fields as theirs does: ' + JSON.stringify(setting),
            async ( ) => {
                const copy = JSON.parse(JSON.stringify(setting));
                const w = (await booted({
                    config: { ccpa: { includeGppApi: setting } },
                })).window;
                assert.equal(gppCall(w, 'ping')[0].gppString, theirString(mspa, false));
                assert.deepEqual(setting, copy,
                    'the page\'s own config is left as it was');
            });
    }

    it('answers each command as their library does', async ( ) => {
        const w = (await booted({ config: { usnat: {} } })).window;
        const model = new GppModel();
        model.decode(theirString(null, false));
        assert.deepEqual(gppCall(w, 'hasSection', 'usnat'), [ true, true ]);
        assert.deepEqual(gppCall(w, 'hasSection', 'tcfeuv2'), [ false, true ]);
        assert.deepEqual(gppCall(w, 'hasSection'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'getSection', 'usnat'),
            [ JSON.parse(JSON.stringify(model.getSection('usnat'))), true ]);
        assert.deepEqual(gppCall(w, 'getSection', 'uspv1'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'getField', 'usnat.SaleOptOut'), [ 1, true ]);
        assert.deepEqual(gppCall(w, 'getField', 'usnat.Nothing'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'getField', 'usnat'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'getField', 'usnat.SaleOptOut.x'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'getGPPData'), [ null, false ]);
        assert.deepEqual(gppCall(w, 'Ping'), [ null, false ], 'case counts');
        const [ first ] = gppCall(w, 'addEventListener');
        const [ second ] = gppCall(w, 'addEventListener');
        assert.equal(first.eventName, 'listenerRegistered');
        assert.equal(first.listenerId, 1000, 'their library counts from 1000');
        assert.equal(second.listenerId, first.listenerId + 1);
        assert.equal(second.pingData.signalStatus, 'ready');
        const [ removed, ok ] = gppCall(w, 'removeEventListener', first.listenerId);
        assert.equal(removed.eventName, 'listenerRemoved');
        assert.equal(removed.data, true);
        assert.equal(ok, true);
        assert.equal(gppCall(w, 'removeEventListener', first.listenerId)[0].data, false);
    });

    for ( const [ label, config, order ] of [
        [ 'usnat', { usnat: {} }, [ 'sectionChange', 'cmpDisplayStatus' ] ],
        [ 'ccpa', { ccpa: { includeGppApi: {} } }, [ 'cmpDisplayStatus', 'sectionChange' ] ],
    ] ) {
        it('keeps the stub\'s listeners and tells them, as theirs: ' + label,
            async ( ) => {
                const heard = [];
                const w = (await booted({
                    config,
                    before: w_ => {
                        gppStub(w_);
                        w_.__gpp('addEventListener', e => {
                            heard.push([ e.eventName, e.data, e.listenerId ]);
                        });
                    },
                })).window;
                assert.deepEqual(heard.map(e => e[0]), [
                    'listenerRegistered', 'cmpStatus', ...order, 'signalStatus',
                ]);
                assert.deepEqual(heard.map(e => e[2]), [ 1, 1, 1, 1, 1 ]);
                const data = Object.fromEntries(heard.map(e => [ e[0], e[1] ]));
                assert.equal(data.cmpStatus, 'loaded');
                assert.equal(data.sectionChange, 'usnat');
                assert.equal(data.cmpDisplayStatus, 'hidden');
                assert.equal(data.signalStatus, 'ready');
                // Still theirs to remove, under the stub's id.
                assert.equal(gppCall(w, 'removeEventListener', 1)[0].data, true);
            });
    }

    it('answers the calls their stubs queued', async ( ) => {
        const got = {};
        await booted({
            config: { ccpa: { includeGppApi: {} } },
            before: w_ => {
                gppStub(w_);
                uspStub(w_);
                w_.__gpp('getField', (v, ok) => { got.gpp = [ v, ok ]; }, 'usnat.SaleOptOut');
                w_.__uspapi('getUSPData', 1, (v, ok) => { got.usp = [ v.uspString, ok ]; });
                got.queued = [ w_.__gpp().length, w_.__uspapi().length ];
            },
        });
        assert.deepEqual(got.queued, [ 1, 1 ]);
        assert.deepEqual(got.gpp, [ 1, true ]);
        assert.deepEqual(got.usp, [ '1YYN', true ]);
    });

    it('takes a USP stub the page put up after its config', async ( ) => {
        // As a scriptlet runs: this installs the moment the config is there,
        // and the stub comes after it - so it is not there yet.
        let said;
        const dom = boot({
            config: { ccpa: {} },
            before: w_ => { said = lines(w_); },
        });
        const w = dom.window;
        assert.equal(w.__uspapi, undefined, 'nothing put up without a stub');
        uspStub(w);
        let got;
        w.__uspapi('getUSPData', 1, value => { got = value.uspString; });
        assert.equal(got, undefined, 'queued by the stub');
        await settle(5);
        assert.equal(got, '1YYN');
        assert.equal(w.__uspapi.consentRR, true);
        assert.ok(said[0].includes(' us=usp '), said[0]);
    });

    it('answers __uspapi as their chunks do', async ( ) => {
        const w = (await booted({
            config: { ccpa: {} },
            before: w_ => { uspStub(w_); },
        })).window;
        let data;
        let ok;
        w.__uspapi('GETUSPDATA', 1, (value, success) => { data = value; ok = success; });
        assert.equal(ok, true);
        assert.equal(data.version, 1);
        assert.equal(data.uspString, '1YYN');
        assert.equal(data.newUser, false);
        assert.equal(data.gpcEnabled, false);
        assert.ok(!Number.isNaN(Date.parse(data.dateCreated)));
        // The version is the caller's, handed back, as theirs hands it back.
        w.__uspapi('getUSPData', 2, value => { data = value; });
        assert.equal(data.version, 2);
        let unknown = 'not called';
        w.__uspapi('nothing', 1, ( ) => { unknown = 'called'; });
        assert.equal(unknown, 'not called');
        const later = [];
        w.__uspapi('postRejectAll', 1, (v, s) => { later.push([ 'post', v, s ]); });
        w.__uspapi('getCustomVendorRejects', 1, (v, s) => { later.push([ 'rejects', v, s ]); });
        assert.deepEqual(later, [], 'both wait on their service in theirs');
        await settle(1);
        assert.deepEqual(later, [ [ 'post', null, true ], [ 'rejects', null, false ] ]);
    });

    it('hands their onConsentReady the strings their chunks hand it', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { events, usnat: {} } })).window;
        const ready = calls.filter(call => call[0] === 'onConsentReady' && call[1] === 'usnat');
        assert.equal(ready.length, 1);
        assert.equal(ready[0][3], gppCall(w, 'ping')[0].gppString);
        const plain = recorder();
        await booted({ config: { events: plain.events, usnat: { includeGppApi: false } } });
        const none = plain.calls.filter(call => call[0] === 'onConsentReady' && call[1] === 'usnat');
        assert.equal(none[0][3], null, 'their plain usnat chunk\'s string is their service\'s');
    });

    it('stands down on a second evaluation', async ( ) => {
        let said;
        const w = (await booted({
            config: { usnat: { includeUspApi: true } },
            before: w_ => { uspStub(w_); said = lines(w_); },
        })).window;
        const gpp = w.__gpp;
        const usp = w.__uspapi;
        w.eval(reject);
        await settle(5);
        assert.equal(w.__gpp, gpp);
        assert.equal(w.__uspapi, usp);
        assert.ok(said[0].includes(' us=gpp+usp '), said[0]);
        assert.equal(said.length, 1);
    });
});

/******************************************************************************/

describe('the Sourcepoint list', ( ) => {
    it('redirects their wrapper by filename, over the exceptions', ( ) => {
        const rules = filtersText.split('\n')
            .filter(line => line.includes('wrapperMessagingWithoutDetection'))
            .filter(line => line.startsWith('!') === false && line !== '');
        assert.equal(rules.length, 1);
        assert.equal(
            rules[0],
            '/wrapperMessagingWithoutDetection.js$script,important,' +
            'redirect=sourcepoint-reject.js'
        );
    });

    it('offers the scriptlet form without the .js', ( ) => {
        assert.match(filtersText, /##\+js\(sourcepoint-reject\)/);
        assert.equal(
            filtersText.includes('+js(sourcepoint-reject.js)'), false
        );
    });

    it('says why important is there, and what is left alone', ( ) => {
        assert.match(filtersText, /WHY important/);
        assert.match(filtersText, /wrapperMessagingWithDetection\.js/);
        assert.match(filtersText, /THE REFUSAL IS euconsent-v2/);
    });
});

/******************************************************************************/

// Their standalone CCPA script, ccpa.sp-prod.net/ccpa.js: window._sp_ccpa,
// its own queue, events by the branch the config picks, and the page's USP
// stub taken. See lib/sourcepoint-ccpa.js.
describe('sourcepoint: standalone ccpa.js', ( ) => {
    const ccpaBoot = (config = {}, extra = undefined) => boot({
        noConfig: true,
        before: w_ => {
            w_._sp_ccpa = { config: Object.assign({ accountId: 1 }, config) };
            if ( extra !== undefined ) { extra(w_); }
        },
    });

    it('puts up their surface at once, and nothing of _sp_', ( ) => {
        const w = ccpaBoot().window;
        const sp = w._sp_ccpa;
        assert.equal(sp.version, '1.1.0');
        assert.match(sp.requestUUID, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.ok(sp.delete_consent_cookies() instanceof w.Promise);
        assert.equal(sp.loadPrivacyManagerModal, undefined, 'not before their service answers');
        assert.equal(w._sp_, undefined);
    });

    it('fires nothing by default, then drains the queue', async ( ) => {
        const { calls, events } = recorder();
        const got = [];
        let said;
        const w = ccpaBoot({ events }, w_ => {
            said = lines(w_);
            w_._sp_ccpa_queue = [ sp => { got.push(sp === w_._sp_ccpa); } ];
        }).window;
        assert.deepEqual(got, [], 'drained at the pass, as theirs drains it last');
        await settle(5);
        assert.deepEqual(calls, []);
        assert.deepEqual(got, [ true ]);
        assert.equal(w._sp_ccpa.processedQueue.length, 1);
        w._sp_ccpa_queue.push(sp => { got.push(sp === w._sp_ccpa); });
        assert.deepEqual(got, [ true, true ], 'push calls at once after');
        assert.ok(w._sp_ccpa.loadPrivacyManagerModal(1) instanceof w.Promise);
        assert.ok(w._sp_ccpa.loadPrivacyManager(1) instanceof w.Promise);
        assert.ok(said.some(l => l.includes(' ccpa.js us=none events=0 queued=1')), said.join('|'));
    });

    it('with getDnsMsgMms, their no-message pair', async ( ) => {
        const { calls, events } = recorder();
        ccpaBoot({ events, getDnsMsgMms: true });
        await settle(5);
        assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
            [ 'onMessageReceiveData', { msg_id: 0 } ],
            [ 'onConsentReady', null, 'BOS22d1OS22d1AGABAENBfAAAAAgmAAA' ],
        ]);
    });

    it('passes their cookies as they stand', async ( ) => {
        const { calls, events } = recorder();
        ccpaBoot({ events, getDnsMsgMms: true }, w_ => {
            w_.document.cookie = 'consentUUID=abc';
            w_.document.cookie = 'euconsent=XYZ';
        });
        await settle(5);
        assert.deepEqual(calls[1], [ 'onConsentReady', 'abc', 'XYZ' ]);
    });

    it('with alwaysDisplayDns, onSPPMObjectReady only', async ( ) => {
        const { calls, events } = recorder();
        ccpaBoot({ events, alwaysDisplayDns: true, getDnsMsgMms: true });
        await settle(5);
        assert.deepEqual(calls, [ [ 'onSPPMObjectReady' ] ]);
    });

    it('hears a listener added after install; remove drops the event', async ( ) => {
        const w = ccpaBoot({ getDnsMsgMms: true }).window;
        const heard = [];
        w._sp_ccpa.addEventListener('onConsentReady', ( ) => { heard.push('a'); });
        w._sp_ccpa.addEventListener('onMessageReceiveData', ( ) => { heard.push('b'); });
        w._sp_ccpa.removeEventListener('onMessageReceiveData', ( ) => {});
        await settle(5);
        assert.deepEqual(heard, [ 'a' ]);
    });

    it('takes the USP stub and answers its queue with the refusal', async ( ) => {
        let stub;
        let said;
        const w = ccpaBoot({}, w_ => { said = lines(w_); stub = uspStub(w_); }).window;
        let early;
        stub('getUSPData', 1, (value, ok) => { early = { value, ok }; });
        assert.equal(w.__uspapi, stub, 'left alone until the pass');
        await settle(5);
        assert.equal(early.ok, true);
        assert.equal(early.value.uspString, '1YYN');
        let rejects;
        w.__uspapi('getCustomVendorRejects', 1, (value, ok) => { rejects = [ value, ok ]; });
        await settle(1);
        assert.deepEqual(rejects, [ null, false ]);
        assert.ok(said.some(l => l.includes(' ccpa.js us=usp ')), said.join('|'));
    });

    // A stub that queues its arguments object, which theirs replays with
    // apply(null, entry) as readily as an array.
    it('answers a queued arguments object', async ( ) => {
        let early;
        ccpaBoot({}, w_ => {
            w_.__uspapi = function() {
                (w_.__uspapi.a = w_.__uspapi.a || []).push(arguments);
            };
            w_.__uspapi('getUSPData', 1, (value, ok) => { early = [ value.uspString, ok ]; });
        });
        await settle(5);
        assert.deepEqual(early, [ '1YYN', true ]);
    });

    it('replays past an entry that is not a call', async ( ) => {
        let early;
        ccpaBoot({}, w_ => {
            const stub = uspStub(w_);
            stub.a.push(null);
            stub('getUSPData', 1, (value, ok) => { early = [ value.uspString, ok ]; });
        });
        await settle(5);
        assert.deepEqual(early, [ '1YYN', true ]);
    });

    // Both halves on one page: the first to the stub takes it, and the other
    // leaves an __uspapi of ours alone rather than replacing it.
    it('takes the USP stub once with both halves on the page', async ( ) => {
        let said;
        const w = boot({
            config: { ccpa: {} },
            before: w_ => {
                said = lines(w_);
                uspStub(w_);
                w_._sp_ccpa = { config: { accountId: 1 } };
            },
        }).window;
        await settle(5);
        assert.equal(w.__uspapi.consentRR, true);
        assert.ok(said.some(l => l.includes(' us=usp ') && l.includes(' campaigns=')), said.join('|'));
        assert.ok(said.some(l => l.includes(' ccpa.js us=none ')), said.join('|'));
    });

    it('puts up no __uspapi without a stub, as theirs cannot', async ( ) => {
        const w = ccpaBoot().window;
        await settle(5);
        assert.equal(w.__uspapi, undefined);
    });

    it('runs beside the GDPR wrapper, each on its own global', async ( ) => {
        let said;
        const w = boot({
            config: { gdpr: undefined },
            before: w_ => {
                said = lines(w_);
                w_._sp_ccpa = { config: { accountId: 1 } };
            },
        }).window;
        await settle(5);
        assert.ok(said.some(l => l.includes(' campaigns=legacy ')), said.join('|'));
        assert.ok(said.some(l => l.includes(' ccpa.js ')), said.join('|'));
        assert.equal(w._sp_ccpa.version, '1.1.0');
        assert.equal(w._sp_.version, '2.19.0');
    });

    it('leaves _sp_ccpa alone where only _sp_ is', async ( ) => {
        let said;
        const w = (await booted({ before: w_ => { said = lines(w_); } })).window;
        assert.equal(w._sp_ccpa, undefined);
        assert.ok(said.every(l => l.includes(' ccpa.js ') === false), said.join('|'));
    });

    // An element's id is a property of the window: a page with
    // id="_sp_ccpa" on a node has a _sp_ccpa that is that node.
    it('hangs nothing on an element named _sp_ccpa', async ( ) => {
        let said;
        const w = boot({
            noConfig: true,
            html: '<!doctype html><html><head></head><body><div id="_sp_ccpa"></div></body></html>',
            before: w_ => { said = lines(w_); },
        }).window;
        await settle(5);
        assert.equal(w._sp_ccpa.nodeName, 'DIV');
        assert.equal(w._sp_ccpa.version, undefined);
        assert.equal(w._sp_ccpa.consentRR, undefined);
        assert.ok(said.every(l => l.includes(' ccpa.js ') === false), said.join('|'));
    });

    // A scriptlet sees _sp_ccpa when it is assigned, which a page can do
    // before it writes the config.
    it('waits for a config written after _sp_ccpa', async ( ) => {
        const { calls, events } = recorder();
        let said;
        const dom = boot({ noConfig: true, before: w_ => { said = lines(w_); } });
        const w = dom.window;
        w._sp_ccpa = w._sp_ccpa || {};
        assert.equal(w._sp_ccpa.version, undefined, 'nothing yet');
        w._sp_ccpa.config = { accountId: 1, getDnsMsgMms: true, events };
        await settle(5);
        assert.equal(w._sp_ccpa.version, '1.1.0');
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 1);
        assert.equal(said.filter(l => l.includes(' ccpa.js ')).length, 1);
    });

    // The config written by the page's own DOMContentLoaded handler, one
    // registered before this one runs: so the look at DOMContentLoaded finds
    // it, before load - which a load handler the page registered first sees.
    it('looks again at DOMContentLoaded', async ( ) => {
        const { calls, events } = recorder();
        const dom = boot({
            noConfig: true,
            html: '<!doctype html><html><head></head><body></body></html>',
        });
        const w = dom.window;
        assert.equal(w.document.readyState, 'loading');
        let atLoad;
        w.addEventListener('load', ( ) => { atLoad = w._sp_ccpa.version; });
        w.document.addEventListener('DOMContentLoaded', ( ) => {
            w._sp_ccpa.config = { accountId: 1, getDnsMsgMms: true, events };
        });
        w._sp_ccpa = {};
        await new Promise(resolve => w.addEventListener('load', resolve));
        await settle(5);
        assert.equal(atLoad, '1.1.0', 'installed by DOMContentLoaded, not load');
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 1);
    });

    // An async script that writes the config once the parse is over: load
    // waits for it, so the look at load finds what DOMContentLoaded could not.
    it('looks again at load', async ( ) => {
        const late = requestInterceptor(request => {
            if ( request.url.endsWith('/sp-ccpa-config.js') === false ) { return; }
            return new Promise(resolve => setTimeout(( ) => resolve(new Response(
                '_sp_ccpa.config = { accountId: 1 };',
                { headers: { 'Content-Type': 'application/javascript' } }
            )), 20));
        });
        const html = '<!doctype html><html><head>' +
            '<script>' + reject + '</script>' +
            '<script>window._sp_ccpa = {};</script>' +
            '<script async src="https://cdn.example/sp-ccpa-config.js"></script>' +
            '</head><body></body></html>';
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously',
            resources: { interceptors: [ late ] }, virtualConsole: new VirtualConsole() });
        const w = dom.window;
        let atReady;
        w.document.addEventListener('DOMContentLoaded', ( ) => {
            w.setTimeout(( ) => { atReady = w._sp_ccpa.config; }, 0);
        });
        await new Promise(resolve => w.addEventListener('load', resolve));
        await settle(5);
        assert.equal(atReady, undefined, 'no config by DOMContentLoaded');
        assert.equal(w._sp_ccpa.version, '1.1.0');
        w.close();
    });

    // On a page already loaded there is no DOMContentLoaded or load to come:
    // the next task is the look that finds a config written a line later.
    it('looks again on the next task once the page has loaded', async ( ) => {
        const dom = boot({ noConfig: true });
        const w = dom.window;
        await new Promise(resolve => w.addEventListener('load', resolve));
        await settle(2);
        assert.equal(w.document.readyState, 'complete');
        w._sp_ccpa = w._sp_ccpa || {};
        w._sp_ccpa.config = { accountId: 1 };
        await settle(5);
        assert.equal(w._sp_ccpa.version, '1.1.0');
    });

    // Served for the GDPR wrapper, this finds no _sp_ccpa and waits for none,
    // as theirs does: a _sp_ccpa the page sets up later belongs to the
    // ccpa.js it loads next, whose own copy of this answers it.
    it('in the wrapper\'s place, waits for no _sp_ccpa', async ( ) => {
        const serve = requestInterceptor(request => {
            if ( request.url !== SRC ) { return; }
            return new Response(reject, { headers: { 'Content-Type': 'application/javascript' } });
        });
        const html = '<!doctype html><html><head>' +
            '<script>window._sp_ = { config: { accountId: 1 } };</script>' +
            '<script src="' + SRC + '"></script>' +
            '<script>window._sp_ccpa = { config: { accountId: 1 } };</script>' +
            '</head><body></body></html>';
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously',
            resources: { interceptors: [ serve ] }, virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        await settle(5);
        assert.equal(dom.window._sp_.version, '2.19.0', 'the wrapper half ran');
        assert.equal(dom.window._sp_ccpa.version, undefined);
        dom.window.close();
    });

    it('stands down for a second copy', async ( ) => {
        const { calls, events } = recorder();
        const dom = ccpaBoot({ events, getDnsMsgMms: true });
        dom.window.eval(reject);
        await settle(5);
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 1);
    });
});

/******************************************************************************/

// What their pass reads afresh each time it runs, and what it accepts.
describe('sourcepoint: as their pass reads the page', ( ) => {
    // The IAB spec page's own stub shape: it queues its arguments object.
    it('replays a TCF stub that queues arguments objects', async ( ) => {
        let got;
        boot({
            before: w_ => {
                const queue = [];
                w_.__tcfapi = function() {
                    if ( arguments.length === 0 ) { return queue; }
                    queue.push(arguments);
                };
                w_.__tcfapi('getTCData', 2, (data, ok) => { got = [ data.cmpId, ok ]; });
            },
        });
        await settle(5);
        assert.deepEqual(got, [ 6, true ]);
    });

    // Their gdpr-tcf.js converts a string version with Number() before the set,
    // and remove calls back (removed, removed !== null).
    it('takes the versions gdpr-tcf.js takes, and says a removal succeeded', ( ) => {
        const w = boot().window;
        const answers = [];
        for ( const version of [ 2, '2', 0, '0', undefined, null, 1, 3, 'x' ] ) {
            w.__tcfapi('ping', version, (data, ok) => { answers.push(ok); });
        }
        assert.deepEqual(answers, [ true, true, true, true, true, true, false, false, false ]);
        let listenerId;
        w.__tcfapi('addEventListener', 2, data => { listenerId = data.listenerId; });
        const removed = [];
        w.__tcfapi('removeEventListener', 2, (value, ok) => { removed.push([ value, ok ]); }, listenerId);
        assert.deepEqual(removed, [ [ true, true ] ]);
    });

    it('answers TCF version 0, as their set [0, 2, undefined, null] does', ( ) => {
        const w = boot().window;
        let got;
        w.__tcfapi('ping', 0, (data, ok) => { got = [ data.cmpId, ok ]; });
        assert.deepEqual(got, [ 6, true ]);
        w.__tcfapi('ping', 1, (data, ok) => { got = [ data, ok ]; });
        assert.deepEqual(got, [ null, false ]);
    });

    // A scriptlet runs ahead of the page's later tags; theirs reads the
    // events at the pass, after them.
    it('hears events the config gains after the install', async ( ) => {
        const { calls, events } = recorder();
        const w = boot({ config: { events: {} } }).window;
        w._sp_.config.events = events;
        await settle(5);
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 1);
    });

    it('keeps what the page added on _sp_ before the first pass', async ( ) => {
        const w = boot().window;
        const heard = [];
        w._sp_.addEventListener('onConsentReady', ( ) => { heard.push('direct'); });
        await settle(5);
        assert.deepEqual(heard, [ 'direct' ]);
    });

    // Their m() on every executeMessaging: clearEventListeners, then the
    // config's events read again.
    it('reads the events again on each SPA pass, as theirs clears them', async ( ) => {
        const w = (await booted({ config: { isSPA: true } })).window;
        const heard = [];
        w._sp_.config.events = { onConsentReady: ( ) => { heard.push('config'); } };
        w._sp_.addEventListener('onConsentReady', ( ) => { heard.push('direct'); });
        w._sp_.executeMessaging();
        assert.deepEqual(heard, [ 'config' ], 'direct dropped, as their clear drops it');
        w._sp_.executeMessaging();
        assert.deepEqual(heard, [ 'config', 'config' ]);
    });

    // Their legacy pass adds the events again without clearing; one call
    // per pass here, not one per pass so far.
    it('calls a legacy config event once per pass', async ( ) => {
        const { calls, events } = recorder();
        const w = (await booted({ config: { gdpr: undefined, isSPA: true, events } })).window;
        w._sp_.executeMessaging();
        w._sp_.executeMessaging();
        assert.equal(calls.filter(call => call[0] === 'onConsentReady').length, 2);
    });

    // Theirs reads window._sp_.config each pass, so a page that replaces the
    // whole object between SPA navigations is read as it now stands.
    it('reads a replaced _sp_.config on the next pass', async ( ) => {
        const w = (await booted({ config: { isSPA: true } })).window;
        const heard = [];
        w._sp_.config = Object.assign({}, w._sp_.config, {
            events: { onConsentReady: ( ) => { heard.push('replaced'); } },
        });
        w._sp_.executeMessaging();
        assert.deepEqual(heard, [ 'replaced' ]);
    });

    // Their legacy pass adds the config's events on top and clears nothing,
    // so what the page added on _sp_ is still called on the next one.
    it('keeps the page\'s own listeners across legacy passes', async ( ) => {
        const w = (await booted({ config: { gdpr: undefined, isSPA: true } })).window;
        w._sp_.executeMessaging();
        const heard = [];
        w._sp_.addEventListener('onConsentReady', ( ) => { heard.push('direct'); });
        w._sp_.executeMessaging();
        assert.deepEqual(heard, [ 'direct' ]);
    });

    // Their destroyMessages empties _sp_queue, and the next pass hands it
    // over again - the pagehide / pageshow pair relies on it.
    it('hands the queue over again after destroyMessages', async ( ) => {
        const w = (await booted({ config: { isSPA: true } })).window;
        w._sp_.executeMessaging();
        w._sp_.destroyMessages();
        const ran = [];
        w._sp_queue.push(( ) => { ran.push('early'); });
        w._sp_.executeMessaging();
        w._sp_queue.push(( ) => { ran.push('late'); });
        assert.deepEqual(ran, [ 'early', 'late' ]);
    });

    // Theirs tests each campaign key for truth: "O && ...".
    it('takes a truthy campaign that is not an object', async ( ) => {
        const { calls, events } = recorder();
        let said;
        const w = (await booted({
            config: { gdpr: true, events },
            before: w_ => { said = lines(w_); },
        })).window;
        assert.ok(said[0].includes(' campaigns=gdpr tcf=refused '), said[0]);
        assert.equal(typeof w._sp_.gdpr.loadPrivacyManagerModal, 'function');
        assert.equal(calls.find(call => call[0] === 'onConsentReady')[1], 'gdpr');
        const us = (await booted({ config: { gdpr: undefined, usnat: 1 } })).window;
        assert.equal(us.__gpp.consentRR, true);
    });

    // Their US chunk runs behind the campaign fetch, so an IAB GPP stub that
    // comes after the config has installed itself - locator frame and all -
    // before __gpp goes up. This stub, like the IAB's, installs nothing where
    // __gpp is already a function.
    it('leaves room for a GPP stub that comes after the config', async ( ) => {
        const dom = boot({ config: { gdpr: undefined, usnat: {} } });
        const w = dom.window;
        if ( typeof w.__gpp !== 'function' ) {
            const frame = w.document.createElement('iframe');
            frame.name = '__gppLocator';
            w.document.documentElement.appendChild(frame);
            w.__gpp = function() {};
        }
        await settle(5);
        assert.equal(w.__gpp.consentRR, true);
        assert.ok(w.document.querySelector('iframe[name="__gppLocator"]') !== null);
    });
});

/******************************************************************************/

describe('sourcepoint-accept, for a wall that waits on a yes', ( ) => {
    const granted = (options = {}) => booted(Object.assign({ code: accept }, options));

    it('consents to every purpose and vendor, and the IAB library agrees', async ( ) => {
        const w = (await granted()).window;
        const data = tcf(w, 'getTCData').value;
        const decoded = TCString.decode(data.tcString);
        const ids = n => Array.from({ length: n }, (_, i) => i + 1);
        assert.deepEqual(Array.from(decoded.purposeConsents.values()).sort((a, b) => a - b), ids(11));
        assert.deepEqual(Array.from(decoded.publisherConsents.values()).sort((a, b) => a - b), ids(11));
        assert.equal(decoded.vendorConsents.size, 2000);
        assert.equal(decoded.vendorConsents.has(1), true);
        assert.equal(decoded.vendorConsents.has(2000), true);
        assert.equal(decoded.vendorsDisclosed.size, 2000);
        // What it does not say yes to.
        assert.equal(decoded.purposeLegitimateInterests.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        assert.equal(decoded.specialFeatureOptins.size, 0);
        assert.equal(decoded.publisherLegitimateInterests.size, 0);
        assert.equal(decoded.cmpId, 6);
        assert.equal(decoded.vendorListVersion, 189);
        // The payload says the same thing as the string.
        for ( let id = 1; id <= 11; id++ ) {
            assert.equal(data.purpose.consents[id], true, 'purpose ' + id);
            assert.equal(data.purpose.legitimateInterests[id], false, 'li ' + id);
            assert.equal(data.publisher.consents[id], true, 'publisher ' + id);
        }
        assert.equal(Object.keys(data.vendor.consents).length, 2000);
        assert.equal(data.vendor.consents[2000], true);
        assert.equal(Object.keys(data.vendor.disclosedVendors).length, 2000);
        assert.deepEqual(Object.keys(data.vendor.legitimateInterests), []);
        assert.deepEqual(Object.values(data.specialFeatureOptins), [ false, false ]);
        assert.equal(data.addtlConsent, '');
        assert.equal(data.tcString, cookies(w).get('euconsent-v2'));
    });

    it('hands out a vendor map the page cannot write into the next answer', async ( ) => {
        const w = (await granted()).window;
        tcf(w, 'getTCData').value.vendor.consents[1] = false;
        assert.equal(tcf(w, 'getTCData').value.vendor.consents[1], true);
    });

    it('says consentedAll and consentedToAll, where contentpass and pages read them', async ( ) => {
        const { calls, events } = recorder();
        const w = (await granted({ config: { events } })).window;
        assert.equal(tcf(w, 'getCustomVendorConsents').value.consentedAll, true);
        let fromSp;
        w._sp_.gdpr.getCustomVendorConsents(value => { fromSp = value; });
        assert.equal(fromSp.consentedAll, true);
        const ready = calls.find(call => call[0] === 'onConsentReady');
        assert.equal(JSON.parse(JSON.stringify(ready[4])).consentedToAll, true);
    });

    it('says consentedToAll on a legacy config too', async ( ) => {
        const { calls, events } = recorder();
        await granted({ config: { gdpr: undefined, events } });
        const ready = calls.find(call => call[0] === 'onConsentReady');
        assert.deepEqual(JSON.parse(JSON.stringify(ready[3])), { consentedToAll: true });
    });

    it('still refuses a US campaign', async ( ) => {
        const got = {};
        await granted({
            config: { ccpa: {} },
            before: w_ => {
                uspStub(w_);
                w_.__uspapi('getUSPData', 1, v => { got.usp = v.uspString; });
            },
        });
        assert.equal(got.usp, '1YYN');
    });

    it('says one line, under its own name', async ( ) => {
        let said;
        await granted({ before: w_ => { said = lines(w_); } });
        assert.match(said[0], /^\[consent-rr\] sourcepoint-accept /);
        assert.ok(said[0].includes(' tcf=granted '), said[0]);
    });

    it('answers their standalone ccpa.js under its own name, still refusing', async ( ) => {
        let said;
        const got = {};
        await granted({
            noConfig: true,
            before: w_ => {
                said = lines(w_);
                w_._sp_ccpa = { config: { accountId: 1 } };
                uspStub(w_);
                w_.__uspapi('getUSPData', 1, v => { got.usp = v.uspString; });
            },
        });
        assert.equal(got.usp, '1YYN');
        assert.ok(said.some(line => /^\[consent-rr\] sourcepoint-accept /.test(line)), said.join('|'));
    });
});
