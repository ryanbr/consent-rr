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
        assert.equal(api.getConsentType(), 'tcf');
        assert.equal(api.getConsentApplicable(), true);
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

    it('hands their onConsentStateUpdate the data their accessor returns', ( ) => {
        const { window: w } = boot();
        const seen = [];
        w.__lxG__consent__.onConsentStateUpdate(data => { seen.push(data); });
        assert.equal(seen.length, 1);
        assert.equal(seen[0].cmpId, 63);
        // Their bundle carries the IAB's own cmpapi, which names every purpose
        // and answers each one rather than leaving the map empty.
        assert.deepEqual(plain(seen[0].purpose.consents), {
            1: false, 2: false, 3: false, 4: false, 5: false, 6: false,
            7: false, 8: false, 9: false, 10: false, 11: false,
        });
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
