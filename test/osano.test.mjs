/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { TCString } from '@iabtcf/core';
import { GppModel } from '@iabgpp/cmpapi';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.lucid.co/pricing';
const PAGE = '<html lang="en"><head></head><body><p id="content">x</p></body></html>';

// The bootstrap a page may carry before the script lands, which is the one
// osano.js installs for itself: a function that parks its arguments.
const STUB = 'window.Osano = window.Osano || function() {' +
    ' window.Osano.data.push(arguments); };' +
    'window.Osano.data = window.Osano.data || [];';

const KEY = 'osano_consentmanager';
const REFUSED = {
    ESSENTIAL: 'ACCEPT',
    STORAGE: 'DENY',
    MARKETING: 'DENY',
    PERSONALIZATION: 'DENY',
    ANALYTICS: 'DENY',
    OPT_OUT: 'DENY',
};

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('osano-reject.js');
});

const boot = (options = {}) => runDom(
    reject,
    options.url || URL,
    options.html || PAGE,
    w => {
        if ( options.stub !== false ) { w.eval(STUB); }
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

// jsdom objects come from another realm, where deepStrictEqual refuses to
// compare them. A round trip through JSON lands them in this one.
const plain = value => JSON.parse(JSON.stringify(value));

const stored = (w, name = KEY) => w.localStorage.getItem(name);

const tcData = w => {
    let data;
    w.__tcfapi('getTCData', 2, value => { data = value; });
    // TCF 2.3, on whatever branch the test is on.
    assertDisclosure(data);
    return data;
};

const idsOn = model => {
    const out = [];
    model.forEach((value, id) => {
        if ( value ) { out.push(id); }
    });
    return out;
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

/******************************************************************************/

describe('osano-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('osano-'));
        // One resource: a refusal, and their own default state is already one.
        assert.deepEqual(names, [ 'osano-reject.js' ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.osano + "'"));
    });

    it('answers as their own default state does: essential only', ( ) => {
        const w = boot().window;
        assert.equal(typeof w.Osano, 'function');
        assert.deepEqual(plain(w.Osano.cm.getConsent()), REFUSED);
        assert.equal(w.Osano.cm.analytics, false);
        assert.equal(w.Osano.cm.marketing, false);
        assert.equal(w.Osano.cm.personalization, false);
        assert.equal(w.Osano.cm.optOut, false);
        // The deprecated accessor their code still carries.
        assert.deepEqual(plain(w.Osano.cm.storage.getConsent()), REFUSED);
    });

    it('asserts the opt-out under Global Privacy Control, as theirs does', ( ) => {
        const w = boot({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true,
                    configurable: true,
                });
            },
        }).window;
        assert.equal(w.Osano.cm.getConsent().OPT_OUT, 'ACCEPT');
        assert.equal(w.Osano.cm.optOut, true);
        // Everything else is refused either way.
        assert.equal(w.Osano.cm.marketing, false);
        let usp;
        w.__uspapi('getUSPData', 1, value => { usp = value; });
        assert.equal(usp.uspString, '1-Y-');
        // The signal is an objection to legitimate interest, which a plain
        // refusal is not - their own IAB default keeps it either way.
        // Their TCData names the disclosed set vendorsDisclosed, beside
        // consents and legitimateInterests, not the IAB's disclosedVendors.
        assert.deepEqual(Object.keys(tcData(w).vendor).sort(),
            [ 'consents', 'legitimateInterests', 'vendorsDisclosed' ]);
        const decoded = TCString.decode(tcData(w).tcString);
        assert.deepEqual(idsOn(decoded.purposeLegitimateInterests), []);
        // And it reaches the GPP section too, where the opt-out is the third
        // character of the string rather than the second.
        let pinged;
        w.__gpp('ping', value => { pinged = value; });
        assert.ok(pinged.gppString.endsWith('~1-Y-'));
        const model = new GppModel();
        model.decode(pinged.gppString);
        let mine;
        w.__gpp('getSection', value => { mine = value; }, 'uspv1');
        assert.deepEqual(
            plain(mine),
            JSON.parse(JSON.stringify(model.getSection('uspv1')))
        );
        assert.equal(plain(mine).OptOutSale, 'Y');
    });

    it('answers what the page parked before it arrived', async ( ) => {
        const w = boot({
            before: w_ => {
                w_.saw = [];
                w_.eval(
                    'Osano("onInitialized", function(c) {' +
                    ' window.saw.push(["init", JSON.stringify(c)]); });' +
                    'Osano("onConsentSaved", function(c) {' +
                    ' window.saw.push(["saved", JSON.stringify(c)]); });' +
                    'Osano("locale", "fr");'
                );
            },
        }).window;
        // A property set rather than a listener, and their own mapping of
        // "onInitialized" to the osano-cm-initialized event.
        assert.equal(w.Osano.cm.locale, 'fr');
        assert.deepEqual(plain(w.saw)[0], [ 'init', JSON.stringify(REFUSED) ]);
        // Theirs answers a consent-saved listener a frame later, not inline.
        assert.equal(w.saw.length, 1);
        await settle(30);
        assert.deepEqual(plain(w.saw)[1], [ 'saved', JSON.stringify(REFUSED) ]);
    });

    it('keeps answering calls made after it ran', async ( ) => {
        const w = boot().window;
        w.saw = [];
        w.eval(
            'Osano("onInitialized", function(c) {' +
            ' window.saw.push(["init", JSON.stringify(c)]); });' +
            'Osano("onUiChanged", function() { window.saw.push(["ui"]); });'
        );
        assert.deepEqual(plain(w.saw), [ [ 'init', JSON.stringify(REFUSED) ] ]);
        // Their queue is drained and left empty, not appended to.
        assert.equal(w.Osano.data.length, 0);
        await settle(30);
        // A ui event needs a banner to change, and there is none.
        assert.equal(w.saw.length, 1);
    });

    it('never fires the events a refusal does not earn', async ( ) => {
        const w = boot().window;
        const fired = [];
        for ( const name of [
            'osano-cm-marketing', 'osano-cm-analytics',
            'osano-cm-personalization', 'osano-cm-storage', 'osano-cm-opt-out',
        ] ) {
            w.Osano.cm.addEventListener(name, ( ) => { fired.push(name); });
        }
        await settle(30);
        assert.deepEqual(fired, []);
    });

    it('answers a consent-saved listener once for each registration', async ( ) => {
        const w = boot().window;
        const seen = [];
        const listener = ( ) => { seen.push('saved'); };
        w.Osano.cm.addEventListener('osano-cm-consent-saved', listener);
        w.Osano.cm.removeEventListener('osano-cm-consent-saved', listener);
        assert.equal(seen.length, 0);
        // on and off are their aliases for the same two methods.
        w.Osano.cm.on('osano-cm-consent-saved', listener);
        w.Osano.cm.off('osano-cm-consent-saved', listener);
        // Taking a listener off does not call back the answer already queued
        // for it, in their code either: the frame it waits for is not cancelled.
        await settle(30);
        assert.equal(seen.length, 2);
        // And removing what was never added is not an error.
        w.Osano.cm.removeEventListener('osano-cm-marketing', listener);
        w.Osano.cm.removeEventListener('osano-cm-consent-saved', ( ) => {});
    });

    it('stores their record, verbatim in localStorage', ( ) => {
        const dom = boot();
        const w = dom.window;
        const record = JSON.parse(stored(w));
        assert.deepEqual(record.consent, REFUSED);
        assert.ok(Number.isInteger(record.consentTimestamp));
        assert.ok(record.consentTimestamp > 0);
        assert.ok(/^[0-9a-f-]{36}$/.test(stored(w, KEY + '_uuid')));
    });

    it('clears the expiry key a previous load left, as their save does', ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem(KEY + '_expdate', '1700000000000');
                w_.document.cookie = KEY + '_expdate=1700000000000; path=/';
            },
        }).window;
        assert.equal(stored(w, KEY + '_expdate'), null);
        assert.equal(cookies(w).has(KEY + '_expdate'), false);
    });

    it('mirrors it into a cookie a server can still parse', ( ) => {
        const dom = boot();
        const w = dom.window;
        const value = cookies(w).get(KEY);
        // Percent-encoded, unlike theirs: a quote or comma sent raw in a Cookie
        // header is what a strict server-side parser refuses.
        assert.equal(/[",]/.test(value), false);
        assert.equal(decodeURIComponent(value), stored(w));
        const found = cookiesInJar(dom, URL, KEY);
        assert.equal(found.length, 1);
        // Their own scope: the registered domain, path /, a year.
        assert.equal(found[0].domain, 'lucid.co');
        assert.equal(Boolean(found[0].hostOnly), false);
        assert.equal(found[0].path, '/');
        assert.equal(found[0].maxAge, 31536000);
    });

    it('scopes the cookie to a registered domain that starts with a digit', ( ) => {
        const url = 'https://9example.com/pricing';
        const found = cookiesInJar(boot({ url }), url, KEY);
        assert.equal(found.length, 1);
        assert.equal(found[0].domain, '9example.com');
        assert.equal(Boolean(found[0].hostOnly), false);
    });

    it('keeps the decision a previous load stored', ( ) => {
        const w = boot({
            before: w_ => {
                w_.localStorage.setItem(KEY, JSON.stringify({
                    consent: REFUSED,
                    consentTimestamp: 1700000000000,
                }));
                w_.localStorage.setItem(KEY + '_uuid', 'kept-across-visits');
            },
        }).window;
        const record = JSON.parse(stored(w));
        assert.equal(record.consentTimestamp, 1700000000000);
        assert.equal(stored(w, KEY + '_uuid'), 'kept-across-visits');
        assert.equal(w.Osano.consentRR.uuid, 'kept-across-visits');
    });

    it('replaces a record it cannot read, rather than trusting it', ( ) => {
        const w = boot({
            before: w_ => {
                // What their own writer leaves: the record, encrypted.
                w_.localStorage.setItem(KEY, 'U2FsdGVkX1+not+json+at+all');
            },
        }).window;
        const record = JSON.parse(stored(w));
        assert.deepEqual(record.consent, REFUSED);
        assert.ok(record.consentTimestamp > 1700000000000);
    });

    it('signals Google consent mode the way theirs does', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.gtag = function() {' +
                    ' (window.calls = window.calls || [])' +
                    '.push(Array.prototype.slice.call(arguments)); };');
            },
        }).window;
        assert.deepEqual(plain(w.calls), [ [ 'consent', 'default', {
            security_storage: 'granted',
            functionality_storage: 'granted',
            analytics_storage: 'denied',
            personalization_storage: 'denied',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
        } ] ]);
        // Their own developer id, and only once.
        assert.deepEqual(plain(w.dataLayer), [
            [ 'set', 'developer_id.dMzRlOT', true ],
        ]);
    });

    it('leaves a consent-mode default the page sent alone', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.gtag = function() {' +
                    ' (window.calls = window.calls || [])' +
                    '.push(Array.prototype.slice.call(arguments));' +
                    ' window.dataLayer.push(arguments); };' +
                    'window.dataLayer = window.dataLayer || [];' +
                    // What the page this was read off sends for itself, before
                    // the CMP lands.
                    'gtag("consent", "default", { ad_storage: "denied",' +
                    ' wait_for_update: 500 });');
            },
        }).window;
        // Theirs skips its own default where one is already in the layer, and
        // consent mode takes the first one either way.
        assert.equal(w.calls.length, 1);
        assert.equal(plain(w.calls)[0][2].wait_for_update, 500);
        // The developer id still goes in, as it does in their own order.
        assert.ok(plain(w.dataLayer).some(entry => entry[1] === 'developer_id.dMzRlOT'));
    });

    it('does not repeat a developer id already in the layer', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.dataLayer = [ [ "set",' +
                    ' "developer_id.dMzRlOT", true ] ];');
            },
        }).window;
        const marked = plain(w.dataLayer)
            .filter(entry => entry[1] === 'developer_id.dMzRlOT');
        assert.equal(marked.length, 1);
    });

    it('puts the default in the dataLayer where the page has no gtag, as theirs does',
        ( ) => {
            // A page running Tag Manager alone: a dataLayer and no gtag.
            const w = boot({
                before: w_ => {
                    w_.eval('window.dataLayer = [ { "gtm.start": 1,' +
                        ' event: "gtm.js" } ];');
                },
            }).window;
            assert.equal(typeof w.gtag, 'undefined');
            const kinds = Array.from(w.dataLayer)
                .map(entry => Object.prototype.toString.call(entry));
            const at = kinds.indexOf('[object Arguments]');
            // An arguments object, which is the form consent mode reads - an
            // array in its place is not a command.
            assert.notEqual(at, -1);
            assert.deepEqual(plain(Array.from(w.dataLayer[at])), [
                'consent', 'default', {
                    security_storage: 'granted',
                    functionality_storage: 'granted',
                    analytics_storage: 'denied',
                    personalization_storage: 'denied',
                    ad_storage: 'denied',
                    ad_user_data: 'denied',
                    ad_personalization: 'denied',
                },
            ]);
            // Once, and after the page's own entry.
            assert.equal(kinds.filter(k => k === '[object Arguments]').length, 1);
            assert.equal(plain(w.dataLayer[0]).event, 'gtm.js');
            // The record still went in.
            assert.deepEqual(JSON.parse(stored(w)).consent, REFUSED);
        }
    );

    it('makes the dataLayer for its default where the page has none yet', ( ) => {
        const w = boot().window;
        const commands = Array.from(w.dataLayer)
            .filter(e => Object.prototype.toString.call(e) === '[object Arguments]')
            .map(e => plain(Array.from(e)));
        assert.deepEqual(commands.map(c => c.slice(0, 2)), [ [ 'consent', 'default' ] ]);
        assert.equal(commands[0][2].analytics_storage, 'denied');
    });

    it('adds no default of its own to a layer the page already defaulted', ( ) => {
        const w = boot({
            before: w_ => {
                w_.eval('window.dataLayer = [];' +
                    '(function() { window.dataLayer.push(arguments); })' +
                    '("consent", "default", { ad_storage: "denied",' +
                    ' wait_for_update: 500 });');
            },
        }).window;
        const defaults = Array.from(w.dataLayer)
            .filter(e => e && e[0] === 'consent' && e[1] === 'default');
        assert.equal(defaults.length, 1);
        assert.equal(plain(defaults[0][2]).wait_for_update, 500);
    });

    it('tells Microsoft UET the refusal, as theirs does', ( ) => {
        const w = boot().window;
        assert.deepEqual(plain(Array.from(w.uetq)),
            [ 'consent', 'update', { ad_storage: 'denied' } ]);
    });

    it('tells a UET queue the page already has, after what it holds', ( ) => {
        const w = boot({
            before: w_ => { w_.eval('window.uetq = [ "pageLoad" ];'); },
        }).window;
        assert.deepEqual(plain(Array.from(w.uetq)),
            [ 'pageLoad', 'consent', 'update', { ad_storage: 'denied' } ]);
    });

    it('survives an element with the id uetq, and still stores the refusal', ( ) => {
        const lines = [];
        const w = boot({
            html: '<html><head></head><body><div id="uetq"></div></body></html>',
            before: w_ => {
                w_.console.info = line => { lines.push(String(line)); };
            },
        }).window;
        assert.equal(w.uetq.tagName, 'DIV');
        assert.deepEqual(JSON.parse(stored(w)).consent, REFUSED);
        assert.match(lines.join('\n'), / uet=none /);
    });

    it('says in its console line how consent mode and UET were told', ( ) => {
        const lines = [];
        boot({
            before: w_ => {
                w_.console.info = line => { lines.push(String(line)); };
            },
        });
        assert.match(lines.join('\n'),
            / consentmode=datalayer uet=told cookie=written$/m);
    });

    it('reports the build it was read off as cmpVersion', ( ) => {
        assert.equal(boot().window.Osano.cm.cmpVersion, '2026.12.4');
    });

    it('answers the CCPA API their bundle installs', ( ) => {
        const w = boot().window;
        assert.equal(typeof w.__uspapi, 'function');
        const answers = [];
        w.__uspapi('getUSPData', 1, (value, success) => {
            answers.push([ plain(value), success ]);
        });
        w.__uspapi('getUSPData', 2, (value, success) => {
            answers.push([ value, success ]);
        });
        assert.deepEqual(answers[0], [ { version: 1, uspString: '1---' }, true ]);
        assert.deepEqual(answers[1], [ null, false ]);
        // Two commands beyond the published API, which their bundle carries.
        assert.equal(w.__uspapi('getField', 1, undefined, 'OptOutSale'), '-');
        assert.equal(w.__uspapi('getField', 1, undefined, 'Version'), 1);
        assert.deepEqual(plain(w.__uspapi('getSection', 1)), [
            { version: 1, uspString: '1---' },
        ]);
        assert.equal(
            w.document.querySelectorAll('iframe[name="__uspapiLocator"]').length,
            1
        );
        // A page that already has one - another CMP's, or their own from an
        // earlier load - must not end up with two.
        const already = boot({
            html: '<html><body><iframe name="__uspapiLocator"></iframe>' +
                '<p>x</p></body></html>',
        }).window;
        assert.equal(
            already.document
                .querySelectorAll('iframe[name="__uspapiLocator"]').length,
            1
        );
    });

    it('answers a framed vendor over postMessage', ( ) => {
        const w = boot().window;
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const post = data => {
            const event = new w.MessageEvent('message', {
                data,
                origin: 'https://vendor.example',
            });
            // jsdom will not take a stand-in window as the event source.
            Object.defineProperty(event, 'source', { value: source });
            w.dispatchEvent(event);
        };
        post({ __uspapiCall: { command: 'getUSPData', version: 1, callId: 'a' } });
        assert.equal(replies[0].__uspapiReturn.callId, 'a');
        assert.equal(replies[0].__uspapiReturn.success, true);
        assert.equal(replies[0].__uspapiReturn.returnValue.uspString, '1---');
        post(JSON.stringify({
            __uspapiCall: { command: 'getUSPData', version: 1, callId: 2 },
        }));
        assert.equal(typeof replies[1], 'string');
        assert.equal(JSON.parse(replies[1]).__uspapiReturn.callId, 2);
    });

    it('has no interface to open, and says so', ( ) => {
        const w = boot().window;
        assert.equal(w.Osano.cm.drawerOpen, false);
        assert.equal(w.Osano.cm.dialogOpen, false);
        // A cookie-preferences link calls these. Nothing to show, nothing thrown.
        for ( const name of [
            'showDialog', 'hideDialog', 'showDrawer', 'hideDrawer',
            'showWidget', 'hideWidget', 'showOptOutWidget', 'hideOptOutWidget',
            'showDoNotSell', 'hideDoNotSell', 'render', 'ready',
        ] ) {
            assert.equal(typeof w.Osano.cm[name], 'function', name);
            w.Osano.cm[name]();
        }
        assert.equal(w.Osano.cm.drawerOpen, false);
    });

    it('claims nothing about the tenant it cannot know', ( ) => {
        const w = boot().window;
        // The jurisdiction comes from a location lookup, the rest from the
        // tenant's own configuration.
        assert.equal(w.Osano.cm.jurisdiction, '');
        assert.equal(w.Osano.cm.countryCode, '');
        assert.equal(w.Osano.cm.cmpContentHash, '');
        assert.equal(w.Osano.cm.revision, 0);
        assert.equal(w.Osano.cm.publishTimestamp, 0);
        // The protective answer where it cannot be known.
        assert.equal(w.Osano.cm.gdprApplies, true);
        assert.equal(w.Osano.cm.consentModel, 'explicit');
        assert.equal(w.Osano.cm.mode, 'production');
    });

    it('puts back the IAB APIs an enabled tenant bundle installs', ( ) => {
        const w = boot().window;
        assert.equal(typeof w.__tcfapi, 'function');
        assert.equal(typeof w.__gpp, 'function');
        assert.equal(typeof w.__uspapi, 'function');
        // Their own ping field set, and only those fields.
        let pinged;
        w.__tcfapi('ping', 2, value => { pinged = value; });
        assert.deepEqual(plain(pinged), {
            apiVersion: '2.0',
            cmpId: 279,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            cmpVersion: 3460,
            displayStatus: 'hidden',
            gdprApplies: true,
            gvlVersion: 187,
            tcfPolicyVersion: 5,
        });
        for ( const name of [
            '__tcfapiLocator', '__gppLocator', '__uspapiLocator',
        ] ) {
            assert.equal(
                w.document.querySelectorAll('iframe[name="' + name + '"]').length,
                1,
                name
            );
        }
    });

    it('writes their own default IAB state into the TC string', ( ) => {
        const w = boot().window;
        const decoded = TCString.decode(tcData(w).tcString);
        assert.equal(decoded.cmpId, 279);
        assert.equal(decoded.cmpVersion, 3460);
        assert.equal(decoded.policyVersion, 5);
        assert.equal(decoded.vendorListVersion, 187);
        assert.equal(decoded.isServiceSpecific, true);
        // Their default: no consents, legitimate interest for these six.
        assert.deepEqual(idsOn(decoded.purposeConsents), []);
        assert.deepEqual(idsOn(decoded.specialFeatureOptins), []);
        assert.deepEqual(idsOn(decoded.purposeLegitimateInterests),
            [ 2, 7, 8, 9, 10, 11 ]);
        // And no vendors at all, which is their default state as well - unlike
        // the other resources here, which grant a range.
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        assert.equal(decoded.publisherRestrictions.numRestrictions ?? 0, 0);
        // AA, not the US their lookup falls back to: US names a country.
        assert.equal(decoded.publisherCountryCode, 'AA');
        // Midnight UTC, as their encoder rounds.
        const now = new Date();
        assert.equal(decoded.created.getTime(), Date.UTC(
            now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
        ));
    });

    it('takes the consent language from a locale the page set', ( ) => {
        const w = boot({
            before: w_ => { w_.eval(STUB + 'Osano("locale", "fr");'); },
            stub: false,
        }).window;
        assert.equal(TCString.decode(tcData(w).tcString).consentLanguage, 'FR');
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (boot()).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    // Theirs refuses only o && parseFloat(o) !== parseFloat("2.0"): any
    // version left out or falsy passes, and any that reads as 2.
    it('takes the versions their bundle takes', ( ) => {
        const w = boot().window;
        const answers = [];
        for ( const version of [ 2, '2', '2.0', 0, '', undefined, null, 1, 3, 'x' ] ) {
            w.__tcfapi('ping', version, (data, ok) => { answers.push(ok !== false); });
        }
        assert.deepEqual(answers, [ true, true, true, true, true, true, true, false, false, false ]);
    });

    it('answers the TCF commands theirs answers, and refuses the rest', ( ) => {
        const w = boot().window;
        const answers = {};
        const take = name => (value, success) => {
            answers[name] = { value, success };
        };
        let listenerId;
        w.__tcfapi('addEventListener', 2, data => { listenerId = data.listenerId; });
        assert.equal(listenerId, 1);
        w.__tcfapi('removeEventListener', 2, take('removed'), listenerId);
        w.__tcfapi('setGdprApplies', 2, take('set'), true);
        w.__tcfapi('setGdprApplies', 2, take('badSet'), 'yes');
        // Not in their switch: theirs has no getInAppTCData or getVendorList.
        w.__tcfapi('getVendorList', 2, take('vendorList'));
        w.__tcfapi('getTCData', 1, take('wrongVersion'));
        assert.equal(answers.removed.value, true);
        assert.deepEqual(plain(answers.set), { value: 'set', success: true });
        assert.equal(answers.badSet.success, false);
        assert.equal(answers.vendorList.success, false);
        assert.equal(answers.wrongVersion.success, false);
        const data = tcData(w);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.cmpStatus, 'loaded');
        assert.deepEqual(plain(data.vendor.consents), {});
    });

    it('answers __gpp with both sections, and the reference parse agrees', ( ) => {
        const w = boot().window;
        let pinged;
        w.__gpp('ping', value => { pinged = value; });
        assert.equal(pinged.cmpId, 279);
        assert.equal(pinged.signalStatus, 'ready');
        // Their section map is { tcfeuv2: 2, tcfcav1: 5, uspv1: 6 }; the
        // Canadian one is left out rather than invented.
        assert.deepEqual(plain(pinged.sectionList), [ 2, 6 ]);
        assert.deepEqual(plain(pinged.supportedAPIs), [ '2:tcfeuv2', '6:uspv1' ]);
        assert.ok(pinged.gppString.startsWith('DBACNYA~'));

        const model = new GppModel();
        model.decode(pinged.gppString);
        assert.deepEqual(model.getSectionIds(), [ 2, 6 ]);
        for ( const name of [ 'tcfeuv2', 'uspv1' ] ) {
            const reference = JSON.parse(JSON.stringify(model.getSection(name)));
            let mine;
            w.__gpp('getSection', value => { mine = value; }, name);
            assert.deepEqual(plain(mine), reference, name);
        }
    });

    it('answers the GPP commands, including their section passthrough', ( ) => {
        const w = boot().window;
        const answers = {};
        const take = name => (value, success) => {
            answers[name] = { value, success };
        };
        w.__gpp('hasSection', take('byName'), 'uspv1');
        // Theirs matches on the name alone; a number is answered here too.
        w.__gpp('hasSection', take('byId'), 2);
        w.__gpp('hasSection', take('canadian'), 'tcfcav1');
        w.__gpp('getField', take('field'), 'tcfeuv2.CmpId');
        w.__gpp('getField', take('uspField'), 'uspv1.OptOutSale');
        w.__gpp('getField', take('noField'), 'tcfeuv2.Nonsense');
        w.__gpp('getGPPData', take('gppData'));
        // Their passthrough: <section>.<command> goes to that section's API.
        w.__gpp('uspv1.getUSPData', take('passUsp'));
        w.__gpp('tcfeuv2.ping', take('passTcf'));
        assert.equal(answers.byName.value, true);
        assert.equal(answers.byId.value, true);
        assert.equal(answers.canadian.value, false);
        assert.equal(answers.field.value, 279);
        assert.equal(answers.uspField.value, '-');
        assert.equal(answers.noField.success, false);
        assert.equal(answers.gppData.success, false);
        assert.deepEqual(plain(answers.passUsp.value),
            { version: 1, uspString: '1---' });
        assert.equal(answers.passTcf.value.cmpId, 279);
    });

    it('answers a framed vendor on every bridge', ( ) => {
        const w = boot().window;
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const post = data => {
            const event = new w.MessageEvent('message', {
                data,
                origin: 'https://vendor.example',
            });
            Object.defineProperty(event, 'source', { value: source });
            w.dispatchEvent(event);
        };
        post({ __tcfapiCall: { command: 'ping', version: 2, callId: 'a' } });
        assert.equal(replies[0].__tcfapiReturn.returnValue.cmpId, 279);
        post({ __gppCall: { command: 'ping', callId: 'b' } });
        assert.equal(replies[1].__gppReturn.returnValue.cmpId, 279);
        post({ __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c' } });
        assert.equal(replies[2].__uspapiReturn.returnValue.uspString, '1---');
    });

    it('says on the console what went in', ( ) => {
        let out;
        const w = boot({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(out.length, 1);
        assert.equal(out[0],
            '[consent-rr] osano-reject ' + versions.osano +
            ' consent=ESSENTIAL' +
            ' denied=STORAGE,MARKETING,PERSONALIZATION,ANALYTICS,OPT_OUT' +
            ' tcf=refused li=kept gpp=refused usp=1---' +
            ' consentmode=datalayer uet=told cookie=written'
        );
        assert.equal(w.Osano.consentRR.mode, 'reject');
        assert.equal(w.Osano.consentRR.version, versions.osano);
    });

    it('does nothing the second time it is injected', async ( ) => {
        const dom = boot();
        const w = dom.window;
        const before_ = stored(w);
        const out = lines(w);
        w.eval(reject);
        assert.deepEqual(out, []);
        assert.equal(stored(w), before_);
        assert.equal(
            w.document.querySelectorAll('iframe[name="__uspapiLocator"]').length,
            1
        );
    });

    it('works on a page carrying no bootstrap of its own', ( ) => {
        const w = boot({ stub: false }).window;
        assert.equal(typeof w.Osano, 'function');
        assert.deepEqual(plain(w.Osano.cm.getConsent()), REFUSED);
        // And the function it installs still parks, then handles, a later call.
        w.saw = [];
        w.eval('Osano("onInitialized", function() { window.saw.push(1); });');
        assert.equal(w.saw.length, 1);
    });
});

/******************************************************************************/

describe('osano, GPP listeners', ( ) => {
    it('takes a listener off the public list when it is removed', ( ) => {
        const w = boot().window;
        // Three in, two out: the public list keeps the one still there,
        // where it used to keep all three for ever.
        const before = w.__gpp('events').length;
        const ids = [];
        for ( let i = 0; i < 3; i++ ) {
            w.__gpp('addEventListener', d => { ids.push(d.listenerId); });
        }
        w.__gpp('removeEventListener', ( ) => {}, ids[0]);
        w.__gpp('removeEventListener', ( ) => {}, ids[2]);
        const left = [ ...w.__gpp('events') ].slice(before);
        assert.deepEqual(left.map(entry => entry.id), [ ids[1] ]);
    });
});

describe('filters, osano', ( ) => {
    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    it('replaces the one file the whole CMP ships in', ( ) => {
        const ours = active.split('\n').filter(line => line.includes('osano-reject'));
        assert.ok(ours.length !== 0);
        for ( const line of ours ) {
            assert.ok(/cmp\.osano\.com|\+js\(/.test(line),
                'the redirect belongs on cmp.osano.com: ' + line);
        }
        assert.ok(active.includes('/osano.js$script,redirect=osano-reject.js'));
    });
});
