/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { loadResources, runDom, settle, until, versions } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.laleggepertutti.it/';
const SID = '201911';
const LOADER = 'https://clickiocmp.com/t/consent_' + SID + '.js';

// Their tag, as laleggepertutti.it writes it.
const PAGE = '<!doctype html><html lang="it"><head>' +
    '<script src="' + LOADER + '"></script>' +
    '</head><body><p id="content">x</p></body></html>';

let reject;
let accept;

before(async ( ) => {
    const built = await loadResources();
    reject = built.get('clickio-reject.js');
    accept = built.get('clickio-accept.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

// What uBO leaves behind on a $redirect= install: the page's own tag, whose
// request was answered with this resource. Their bundle reads the site id out
// of this file's own name, so the name has to be there to read.
const servedAsLoader = (w, src = LOADER) => {
    let served = null;
    for ( const script of w.document.getElementsByTagName('script') ) {
        if ( script.src === src ) { served = script; break; }
    }
    if ( served === null ) {
        served = w.document.createElement('script');
        served.src = src;
    }
    Object.defineProperty(w.document, 'currentScript', {
        get: ( ) => served,
        configurable: true,
    });
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const boot = (options = {}) => {
    const resource = options.resource || reject;
    let said;
    const dom = runDom(resource, options.url || URL, options.html || PAGE, w => {
        said = lines(w);
        if ( typeof options.before === 'function' ) { options.before(w); }
        if ( options.served !== false ) { servedAsLoader(w, options.src); }
    });
    dom.window.said = said;
    return dom;
};

const call = (w, command, version = 2, parameter) => {
    let out;
    w.__tcfapi(command, version, (value, success) => {
        out = { value, success };
    }, parameter);
    return out;
};

describe('clickio', ( ) => {
    it('ships as two resources, at the version the package names', ( ) => {
        for ( const built of [ reject, accept ] ) {
            assert.ok(built.includes(versions.clickio));
        }
        assert.ok(reject.includes("consentRRClickio('reject'"), 'reject mode');
        assert.ok(accept.includes("consentRRClickio('accept'"), 'accept mode');
    });

    it('answers ping with their cmp id and version, read off their config', ( ) => {
        const { window: w } = boot();
        const ping = plain(call(w, 'ping').value);
        assert.deepEqual(ping, {
            gdprApplies: true,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: 'hidden',
            apiVersion: '2',
            cmpVersion: 5,
            cmpId: 63,
            gvlVersion: 190,
            tcfPolicyVersion: 5,
        });
    });

    it('answers getTCData with a string the IAB library agrees is a refusal', ( ) => {
        const { window: w } = boot();
        const { value: data, success } = call(w, 'getTCData');
        assert.equal(success, true);
        assertDisclosure(data);
        const model = TCString.decode(data.tcString);
        assert.equal(model.cmpId, 63);
        assert.equal(model.cmpVersion, 5);
        assert.equal(model.vendorListVersion, 190);
        assert.equal(model.policyVersion, 5);
        assert.equal(model.isServiceSpecific, true);
        assert.equal(model.consentLanguage, 'IT');
        assert.equal(model.purposeConsents.size, 0);
        assert.equal(model.purposeLegitimateInterests.size, 0);
        assert.equal(model.vendorConsents.size, 0);
        assert.equal(model.vendorLegitimateInterests.size, 0);
        assert.equal(model.specialFeatureOptins.size, 0);
        // Their addtlConsent is empty in their own config object.
        assert.equal(data.addtlConsent, '');
    });

    it('answers getTCData with consent where the accept build is installed', ( ) => {
        const { window: w } = boot({ resource: accept });
        const { value: data } = call(w, 'getTCData');
        const model = TCString.decode(data.tcString);
        assert.equal(model.cmpId, 63);
        assert.equal(model.purposeConsents.size, 11);
        assert.equal(model.specialFeatureOptins.size, 2);
        assert.ok(model.vendorConsents.has(755), 'google consented');
    });

    // The values are their documentation's, and they agree with the
    // out-of-scope stub in their own bundle.
    it('answers their simplified API with a decided refusal', ( ) => {
        const { window: w } = boot();
        const api = w.__lxG__consent__;
        assert.equal(api.getState(), 1, 'a refusal is a decision');
        assert.equal(api.getGoogleConsentMode(), 0, 'declined');
        assert.equal(api.getPurposeOneAllowed(), 0);
        assert.equal(api.ver, 'V4');
        // Not a grant: there is nothing here that can consent.
        assert.equal(api.consentToAll(), null);
        assert.equal(api.showConsent(), null);
    });

    it('answers their simplified API with consent on the accept build', ( ) => {
        const { window: w } = boot({ resource: accept });
        const api = w.__lxG__consent__;
        assert.equal(api.getState(), 1);
        assert.equal(api.getGoogleConsentMode(), 2, 'personalized');
        assert.equal(api.getPurposeOneAllowed(), 1);
    });

    it('reads the site id out of the name of the file it replaces', ( ) => {
        const { window: w } = boot();
        assert.equal(w.__lxG__consent__.sid, SID);
        assert.ok(w.said.some(line => line.includes('sid=' + SID)), w.said.join('|'));
    });

    it('reads the site id off a script the page wrote, with no currentScript', ( ) => {
        // Injected as a scriptlet rather than served in place of their file,
        // so the gate opens on a global of theirs - their ad stack's - rather
        // than on document.currentScript.
        const { window: w } = boot({
            served: false,
            before: ww => { ww.__lxG__ = { geo: 'IT', ray: '0', isGdpr: 1 }; },
        });
        assert.equal(w.__lxG__consent__.sid, SID);
    });

    it('does nothing at all on a page that has never heard of Clickio', ( ) => {
        const html = '<!doctype html><html lang="it"><head></head>' +
            '<body><p id="content">x</p></body></html>';
        const { window: w } = boot({ html, served: false });
        assert.equal(w.__tcfapi, undefined, 'no API');
        assert.equal(w.__lxG__, undefined, 'no namespace');
        assert.deepEqual(w.said, [], 'said nothing');
    });

    it('says the framework applies, which is what a refusal rests on', ( ) => {
        const { window: w } = boot();
        assert.equal(w.__lxG__.isGdpr, 1);
    });

    // Their bundle: za = document.documentElement, then za.dispatchEvent, and
    // "bubbles" appears in it nowhere - their CustomEvent path leaves it
    // false. A listener where theirs fires has to hear it; one on the document
    // in the bubble phase has to not, because theirs does not reach there
    // either. Dispatched at the window instead, the first of these would hear
    // nothing.
    it('fires their event where their own bundle fires it', async ( ) => {
        const heard = [];
        boot({
            before: ww => {
                ww.document.documentElement.addEventListener(
                    'clickioConsentEvent', ev => { heard.push([ 'html', ev.detail ]); }
                );
                ww.document.addEventListener(
                    'clickioConsentEvent', ev => { heard.push([ 'document', ev.detail ]); }
                );
                ww.addEventListener(
                    'clickioConsentEvent', ev => { heard.push([ 'window', ev.detail ]); }
                );
            },
        });
        await until(( ) => heard.length !== 0);
        assert.deepEqual(plain(heard), [ [ 'html', { state: 1, google: 0 } ] ]);
    });

    // Their loader runs in the head and theirs does not settle a state until it
    // has fetched its configuration, by which time the page has its listeners
    // up. Announced at document_start instead, this reaches nobody.
    it('waits for the document before announcing anything', async ( ) => {
        const heard = [];
        const { window: w } = boot({
            before: ww => {
                ww.document.documentElement.addEventListener(
                    'clickioConsentEvent', ( ) => { heard.push('html'); }
                );
            },
        });
        assert.equal(w.document.readyState, 'loading', 'ran at document_start');
        assert.deepEqual(heard, [], 'nothing announced yet');
        await until(( ) => heard.length !== 0);
        assert.deepEqual(heard, [ 'html' ]);
    });

    it('runs what their queue is already holding, and what arrives after', ( ) => {
        const ran = [];
        const { window: w } = boot({
            before: ww => {
                ww.__lxG__ = { consentQueue: [ ( ) => { ran.push('early'); } ] };
            },
        });
        assert.deepEqual(ran, [ 'early' ]);
        // Their documentation: the queue stays usable once the logic is up.
        w.__lxG__.consentQueue.push(( ) => { ran.push('late'); });
        assert.deepEqual(ran, [ 'early', 'late' ]);
        assert.ok(Array.isArray(w.__lxG__.consentQueue), 'still an array');
        // Their Ka() hands each one e(N().state(), N().I()).
        let args = null;
        w.__lxG__.consentQueue.push((...given) => { args = given; });
        assert.deepEqual(args, [ 1, 0 ], 'state and Google mode');
        // And the queue is on __lxG__ alone: function Q(){return c.__lxG__}.
        assert.equal(w.__lxG__consent__.consentQueue, undefined, 'not invented here');
    });

    it('calls the callback their bundle calls, with the state it passes', async ( ) => {
        const seen = [];
        boot({
            before: ww => {
                ww.__lxG__consent__ = { consentCallback: state => { seen.push(state); } };
            },
        });
        await until(( ) => seen.length !== 0);
        assert.deepEqual(seen, [ 1 ]);
    });

    // The page's own script runs after this one, so the assignment usually
    // arrives late. Theirs calls it "once the user consent state is
    // determined", and here it is determined from the start.
    it('calls a callback the page assigns after it has run', ( ) => {
        const seen = [];
        const { window: w } = boot();
        w.__lxG__consent__.consentCallback = state => { seen.push(state); };
        assert.deepEqual(seen, [ 1 ], 'called on assignment');
        // And reads back as what the page wrote, not as an accessor.
        assert.equal(typeof w.__lxG__consent__.consentCallback, 'function');
        const descriptor = Object.getOwnPropertyDescriptor(
            w.__lxG__consent__, 'consentCallback');
        assert.equal(descriptor.get, undefined, 'handed back as a plain property');
    });

    // The setter calls it as it lands, and the DOMContentLoaded announcement
    // would call it again. Theirs calls it once.
    it('calls a callback assigned before the document is in exactly once', async ( ) => {
        const seen = [];
        const { window: w } = boot();
        assert.equal(w.document.readyState, 'loading', 'still parsing');
        w.__lxG__consent__.consentCallback = state => { seen.push(state); };
        assert.deepEqual(seen, [ 1 ], 'called as it lands');
        await until(( ) => w.document.readyState !== 'loading');
        await settle();
        assert.deepEqual(seen, [ 1 ], 'and not again once the document is in');
    });

    // Read off a live page: their __lxG__ carries these three and their
    // __lxG__consent__ does not. A first cut had all three on the wrong object.
    it('hangs getConsentType and the rest off __lxG__, where theirs are', ( ) => {
        const { window: w } = boot();
        const base = w.__lxG__;
        assert.equal(typeof base.onConsentStateUpdate, 'function');
        assert.equal(base.getConsentType(), 'tcf');
        assert.equal(base.getConsentApplicable(), true);
        // and not on the simplified API object, which theirs keeps clear of them
        assert.equal(w.__lxG__consent__.onConsentStateUpdate, undefined);
        assert.equal(w.__lxG__consent__.getConsentType, undefined);
        assert.equal(w.__lxG__consent__.getConsentApplicable, undefined);
    });

    // Theirs is O.H = function(a){ a.apply(null, [null, !0]) }, so the callback
    // is handed (null, true). The in-scope object is built in the CMP core this
    // stops being fetched, and inventing a schema for it would be worse.
    it('hands onConsentStateUpdate the arguments their own accessor hands it', async ( ) => {
        const { window: w } = boot();
        const seen = [];
        w.__lxG__.onConsentStateUpdate((...args) => { seen.push(args); });
        // Not at document_start: theirs goes through the queue and arrives once
        // a state is settled, by which time the page is there.
        assert.equal(seen.length, 0, 'called before the document arrived');
        await settle();
        assert.deepEqual(plain(seen), [ [ null, true ] ]);
    });

    it('calls a watcher registered after the state was announced', async ( ) => {
        const { window: w } = boot();
        await settle();
        const seen = [];
        w.__lxG__.onConsentStateUpdate((...args) => { seen.push(args); });
        assert.deepEqual(plain(seen), [ [ null, true ] ], 'a late watcher heard nothing');
    });

    // Theirs stays Array.prototype.push underneath, so the array keeps what it
    // is given and the call answers the new length.
    it('answers a late push with the length, and keeps what it was given', async ( ) => {
        const { window: w } = boot();
        await settle();
        const seen = [];
        const queue = w.__lxG__.consentQueue;
        const length = queue.push(( ) => { seen.push('ran'); });
        assert.deepEqual(plain(seen), [ 'ran' ], 'a late push never ran');
        assert.equal(length, 1, 'push answered the wrong length');
        assert.equal(queue.length, 1, 'the array did not keep it');
        const second = queue.push(( ) => { seen.push('again'); });
        assert.equal(second, 2, 'the length did not grow');
        assert.deepEqual(plain(seen), [ 'ran', 'again' ]);
        // Theirs defines it non-enumerable, so a page walking the queue with
        // for..in is handed its indices and not the patched method.
        const walked = [];
        for ( const key in queue ) { walked.push(key); }
        assert.deepEqual(walked, [ '0', '1' ], 'for..in saw the patched push');
    });

    // Their loader writes nothing - no cookie, no storage key - and neither
    // should this. The CMP that would have stored a consent record is the one
    // being stood in for, so a record here would be this resource's own and
    // would outlive the page that never asked for it.
    it('writes no cookie and no storage key, in either mode', async ( ) => {
        for ( const resource of [ reject, accept ] ) {
            const { window: w } = boot({ resource });
            await settle();
            assert.equal(w.document.cookie, '', 'wrote a cookie');
            assert.deepEqual(plain(Object.keys(w.localStorage)), [],
                'wrote a localStorage key');
            assert.deepEqual(plain(Object.keys(w.sessionStorage)), [],
                'wrote a sessionStorage key');
        }
    });

    // medicitalia.it, verbatim in shape: its own markup queues a function that
    // reaches for __lxG__.onConsentStateUpdate. With the method on the wrong
    // object that call throws and the page's AdSense and googletag targeting
    // never run, which is the breakage this whole test exists for.
    it('serves the pattern a real tenant queues', async ( ) => {
        const ran = [];
        const { window: w } = boot({
            before: ww => {
                ww.__lxG__ = ww.__lxG__ || {};
                ww.__lxG__.consentQueue = ww.__lxG__.consentQueue || [];
                ww.__lxG__.consentQueue.push(function( ) {
                    ww.__lxG__.onConsentStateUpdate(function(consentData) {
                        ran.push(consentData === null ? 'null' : typeof consentData);
                    });
                });
            },
        });
        await settle();
        assert.deepEqual(plain(ran), [ 'null' ], 'the queued function never got through');
    });

    it('tells Google Consent Mode and the tag manager, as theirs does', async ( ) => {
        const calls = [];
        const { window: w } = boot({
            before: ww => {
                ww.dataLayer = [];
                ww.gtag = (...args) => { calls.push(args); };
            },
        });
        await settle();
        assert.deepEqual(plain(calls), [ [ 'consent', 'update', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            functionality_storage: 'denied',
            personalization_storage: 'denied',
            security_storage: 'denied',
        } ] ]);
        const pushed = w.dataLayer.map(entry => plain(entry));
        assert.deepEqual(pushed, [
            { consent_scope_applies: true },
            { event: 'clickio_consent_update' },
        ]);
    });

    it('grants those same signals on the accept build', async ( ) => {
        const calls = [];
        boot({
            resource: accept,
            before: ww => {
                ww.dataLayer = [];
                ww.gtag = (...args) => { calls.push(args); };
            },
        });
        await settle();
        assert.equal(calls.length, 1);
        for ( const value of Object.values(calls[0][2]) ) {
            assert.equal(value, 'granted');
        }
    });

    // Theirs creates both before pushing, so the refusal still lands where the
    // tag manager has not loaded yet. This is the signal carrying the denials,
    // and requiring gtag to exist first dropped it.
    it('records the refusal even where no tag manager has loaded yet', async ( ) => {
        const { window: w } = boot({
            before: ww => {
                delete ww.gtag;
                delete ww.dataLayer;
            },
        });
        await settle();
        assert.ok(Array.isArray(w.dataLayer), 'queue made');
        assert.equal(typeof w.gtag, 'function', 'shim made');
        const rows = w.dataLayer.map(entry => Array.from(entry.length !== undefined
            ? entry
            : [ entry ]));
        const update = rows.find(row => row[0] === 'consent' && row[1] === 'update');
        assert.ok(update !== undefined, JSON.stringify(rows));
        assert.deepEqual(plain(update[2]), {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            functionality_storage: 'denied',
            personalization_storage: 'denied',
            security_storage: 'denied',
        });
    });

    // Theirs tells Microsoft UET too, but creates the queue off a tenant flag
    // that arrives with the configuration this never fetches.
    it('tells a Microsoft UET queue the page already has', async ( ) => {
        const { window: w } = boot({ before: ww => { ww.uetq = []; } });
        await settle();
        assert.equal(w.uetq.length, 3, JSON.stringify(plain(w.uetq)));
        assert.equal(w.uetq[0], 'consent');
        assert.equal(w.uetq[1], 'update');
        assert.deepEqual(plain(w.uetq[2]), { ad_storage: 'denied' });
    });

    it('does not invent a UET queue on a page with no Bing tag', async ( ) => {
        const { window: w } = boot();
        await settle();
        assert.equal(w.uetq, undefined);
    });

    it('settles the flag their loader settles', ( ) => {
        const { window: w } = boot();
        assert.equal(w.disableGoogleLoadControl, false);
    });

    // Neither string is in their bundle once, so an unsupported command falls
    // through the way the IAB's own cmpapi lets one.
    it('refuses the commands their bundle does not carry', ( ) => {
        const { window: w } = boot();
        for ( const command of [ 'showUi', 'openPage', 'nonsense' ] ) {
            const out = call(w, command);
            assert.deepEqual(out, { value: null, success: false }, command);
        }
    });

    // A page's element ids are named properties of the window, so an element
    // with this id would otherwise be adopted and the API hung off a DOM node.
    it('does not hang their API off an element that shares its name', ( ) => {
        const html = '<!doctype html><html lang="it"><head>' +
            '<script src="' + LOADER + '"></script>' +
            '</head><body><div id="__lxG__consent__"></div></body></html>';
        const { window: w } = boot({ html });
        assert.equal(typeof w.__lxG__consent__.getState, 'function');
        assert.equal(w.__lxG__consent__.getState(), 1);
        assert.equal(w.__lxG__consent__.nodeType, undefined, 'not a node');
    });

    it('does nothing the second time it is injected', ( ) => {
        const { window: w } = boot();
        const first = w.__lxG__consent__;
        const said = lines(w);
        w.eval(reject);
        assert.equal(w.__lxG__consent__, first, 'the same object');
        assert.deepEqual(said, [], 'said nothing the second time');
    });
});

// Their loader sweeps script[type="text/clickiocmp"] and releases the tags
// whose conditions the visitor meets. The out-of-scope build cannot show which
// conditions gate what - the loop that checks them runs over an empty list
// there, because nothing applies - so these follow the condition names and the
// u/F/H split in that sweep. meteoweb.eu parks seventeen tags this way.
describe('the tags their loader parks under its own MIME type', ( ) => {
    const parkedPage = tag => '<!doctype html><html lang="it"><head>' +
        '<title>t</title></head><body>' + tag +
        '<p id="content">x</p></body></html>';

    const sweep = (tag, options = {}) => {
        const { window: w } = boot(Object.assign({ html: parkedPage(tag) }, options));
        const doc = w.document;
        return {
            stillParked: doc.querySelectorAll('script[type="text/clickiocmp"]').length,
            freed: doc.querySelectorAll('script[type="text/javascript"]').length,
            doc,
            w,
        };
    };

    const CASES = [
        {
            what: 'a tag asking only that the visitor is not subscribed',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            // A visitor whose CMP never loaded is not subscribed, so this is met.
            freed: 1,
        },
        {
            what: 'a tag wanting a subscriber',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-paywall-subscribed="1"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag resting on purposes, where consent was refused',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-purpose-consent="1,3,4"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag resting on a vendor, where consent was refused',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-vendor-consent="755"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag for a US regulation this does not answer',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-usnat="1"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag wanting a visitor the framework does not cover',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-gdpr="0"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            // Their test is the number's truthiness, not a check against zero,
            // so an unparseable value wants a visitor out of scope.
            what: 'a tag whose gdpr value does not parse',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-gdpr="yes"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag wanting a visitor the framework does cover',
            tag: '<script async type="text/clickiocmp"' +
                ' data-clickio-cmp-gdpr="1"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            freed: 1,
        },
        {
            // Their sweep takes a src tag only where it also carries async.
            // meteoweb.eu parks cdn.unblockia.com/h.js exactly this way.
            what: 'a deferred tag with a src, which their own sweep passes over',
            tag: '<script defer type="text/clickiocmp"' +
                ' data-clickio-cmp-paywall-subscribed="0"' +
                ' src="https://a.example/a.js"></script>',
            freed: 0,
        },
        {
            what: 'a tag with no condition at all',
            tag: '<script async type="text/clickiocmp"' +
                ' src="https://a.example/a.js"></script>',
            freed: 1,
        },
    ];

    for ( const entry of CASES ) {
        it(entry.what + ' is ' + (entry.freed ? 'freed' : 'left alone'), async ( ) => {
            const out = sweep(entry.tag);
            await settle();
            const freed = out.doc.querySelectorAll(
                'script[src="https://a.example/a.js"][type="text/javascript"]').length;
            assert.equal(freed, entry.freed, 'freed');
            assert.equal(
                out.doc.querySelectorAll('script[type="text/clickiocmp"]').length,
                entry.freed ? 0 : 1,
                'parked node left behind');
        });
    }

    // Granting consent is the one thing that changes a purpose-gated answer.
    it('frees a purpose-gated tag on the accept build', async ( ) => {
        const out = sweep('<script async type="text/clickiocmp"' +
            ' data-clickio-cmp-purpose-consent="1,3,4"' +
            ' src="https://a.example/a.js"></script>', { resource: accept });
        await settle();
        assert.equal(out.doc.querySelectorAll(
            'script[src="https://a.example/a.js"][type="text/javascript"]').length, 1);
    });

    // Their xa() carries the src and the className over and nothing else, so a
    // copy must not keep async, defer or the data attributes.
    it('copies a freed tag the way theirs does, and no more', async ( ) => {
        const out = sweep('<script async class="keep me" type="text/clickiocmp"' +
            ' data-clickio-cmp-paywall-subscribed="0"' +
            ' src="https://a.example/a.js"></script>');
        await settle();
        const copy = out.doc.querySelector('script[src="https://a.example/a.js"]');
        assert.equal(copy.getAttribute('type'), 'text/javascript');
        assert.equal(copy.className, 'keep me');
        assert.equal(copy.getAttribute('async'), null, 'async carried over');
        assert.equal(copy.dataset.clickioCmpPaywallSubscribed, undefined, 'data kept');
    });

    // The harness runs the page's own scripts outside-only, so this reads the
    // copy rather than its effect; document-start.test.mjs runs one for real.
    it('carries an inline tag text across', async ( ) => {
        const out = sweep('<script type="text/clickiocmp"' +
            ' data-clickio-cmp-paywall-subscribed="0">window.ran = 1;</script>');
        await settle();
        const copy = out.doc.querySelector('script[type="text/javascript"]');
        assert.ok(copy !== null, 'no copy made');
        assert.equal(copy.textContent, 'window.ran = 1;');
        assert.equal(copy.getAttribute('src'), null, 'a src invented');
    });

    it('leaves a page with nothing parked alone', async ( ) => {
        const out = sweep('<script id="ordinary" src="https://b.example/b.js"></script>');
        await settle();
        assert.equal(out.doc.querySelectorAll('script[type="text/javascript"]').length, 0);
        assert.ok(out.doc.querySelector('#ordinary') !== null);
    });

    it('counts what it swept in the line it logs', async ( ) => {
        const out = sweep('<script async type="text/clickiocmp"' +
            ' data-clickio-cmp-paywall-subscribed="0"' +
            ' src="https://a.example/a.js"></script>');
        await settle();
        assert.match(out.w.said.join(' '), /tags=1\/1/);
    });
});
