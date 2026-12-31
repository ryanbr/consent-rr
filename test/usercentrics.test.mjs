/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import { GppModel } from '@iabgpp/cmpapi';
import { TCString } from '@iabtcf/core';
import { filtersText, loadResources, runDom, settle, versions } from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
// jsdom's own wrapper table, for the one click a test must make trusted.
import idl from '../node_modules/jsdom/lib/generated/idl/utils.js';

const URL = 'https://example.de/';

// Their own script tag, which is also where the configuration lives.
const TAG = '<script id="usercentrics-cmp" data-settings-id="sROYKApBP"' +
    ' data-language="de"' +
    ' src="https://web.eu1.cmp.usercentrics.eu/ui/loader.js"></script>';

// Their v2 entry: another host, another record, and UC_UI as the whole API.
const TAG_V2 = '<script id="usercentrics-cmp" data-settings-id="sROYKApBP"' +
    ' data-language="de"' +
    ' src="https://app.usercentrics.eu/browser-ui/latest/loader.js"></script>';

const page = (head = TAG) => '<!doctype html><html lang="en"><head>' + head +
    '</head><body><p id="content">x</p></body></html>';

// uc-block.bundle.js, reduced to the parts a refusal has to satisfy, each one
// read off the bundle:
//   disabledProviders is every provider NOT in whitelisted
//   whitelisted is built at construction from the record already in storage -
//     ucData.consent.services for a v3 page, uc_settings for a v2 one
//   Storage.prototype.setItem is patched, and a write of ucData or uc_settings
//     marks the CMP loaded and calls setStatus for each id IN THAT VALUE
//   setStatus returns early when the id is already in that state, which is
//     what makes their own re-read on UC_UI_INITIALIZED a no-op
//   UC_UI_INITIALIZED marks the CMP loaded too, and re-reads for v3
// Every record carries reCAPTCHA, on, so their blocker never blocks a form's
// captcha - see the captcha tests. The tests about everything else read the
// rest without it.
const CAPTCHA_ID = 'Hko_qNsui-Q';
const sansCaptcha = value => {
    if ( Array.isArray(value) ) {
        return value.filter(item => item !== CAPTCHA_ID && item !== 'reCAPTCHA' &&
            !(Array.isArray(item) && item[0] === CAPTCHA_ID) &&
            !(item !== null && typeof item === 'object' && item.id === CAPTCHA_ID))
            .map(sansCaptcha);
    }
    if ( value !== null && typeof value === 'object' ) {
        const out = {};
        for ( const key of Object.keys(value) ) {
            if ( key === CAPTCHA_ID || key === 'reCAPTCHA' ) { continue; }
            out[key] = sansCaptcha(value[key]);
        }
        return out;
    }
    return value;
};

const BLOCKER = `(function() {
    var w = window;
    var providers = [ 'HkocEodjb7', 'XYQZBUojc', 'SkPc5EjOsWm', 'BJz7qNsdj-7' ];
    var uc = {
        isCMPLoaded: false,
        whitelisted: new Set(),
        statusCalls: [],
        isCMPv3: function() {
            return w.document.querySelectorAll(
                'script[src$=".cmp.usercentrics.eu/ui/loader.js"]').length > 0;
        },
        v3Services: function() {
            try {
                var data = JSON.parse(w.localStorage.getItem('ucData'));
                return (data && data.consent && data.consent.services) || {};
            } catch (ex) { return {}; }
        },
        v2Services: function() {
            try {
                var data = JSON.parse(w.localStorage.getItem('uc_settings'));
                return (data && data.services) || [];
            } catch (ex) { return []; }
        },
        setStatus: function(id, status) {
            if ( uc.whitelisted.has(id) === Boolean(status) ) { return; }
            uc.statusCalls.push([ id, status ]);
            if ( providers.indexOf(id) === -1 ) { return; }
            if ( status ) { uc.whitelisted.add(id); }
            else { uc.whitelisted.delete(id); }
        },
        disabled: function() {
            return providers.filter(function(id) {
                return uc.whitelisted.has(id) === false;
            });
        }
    };
    if ( uc.isCMPv3() ) {
        var services = uc.v3Services();
        Object.keys(services).forEach(function(id) {
            if ( services[id] && services[id].consent ) { uc.whitelisted.add(id); }
        });
    } else {
        uc.v2Services().forEach(function(service) {
            if ( service && service.status ) { uc.whitelisted.add(service.id); }
        });
    }
    var setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
        if ( key === 'ucData' || key === 'uc_settings' ) {
            if ( w.localStorage.getItem(key) === value ) {
                return setItem.call(this, key, value);
            }
            uc.isCMPLoaded = true;
            try {
                var parsed = JSON.parse(value);
                if ( key === 'ucData' ) {
                    var map = (parsed.consent && parsed.consent.services) || {};
                    Object.keys(map).forEach(function(id) {
                        uc.setStatus(id, map[id] && map[id].consent);
                    });
                } else {
                    (parsed.services || []).forEach(function(service) {
                        uc.setStatus(service.id, service.status);
                    });
                }
            } catch (ex) {}
        }
        return setItem.call(this, key, value);
    };
    w.addEventListener('UC_UI_INITIALIZED', function() {
        uc.isCMPLoaded = true;
        if ( uc.isCMPv3() === false ) { return; }
        var services = uc.v3Services();
        Object.keys(services).forEach(function(id) {
            uc.setStatus(id, services[id] && services[id].consent);
        });
    });
    w.uc = uc;
})();`;

let accept;
let reject;
let unblock;

before(async ( ) => {
    const loaded = await loadResources();
    reject = loaded.get('usercentrics-reject.js');
    accept = loaded.get('usercentrics-accept.js');
    unblock = loaded.get('usercentrics-reject-unblock.js');
});

// As the loader.js replacement: their blocker is already there, because the
// page loads it first.
const asLoader = (options = {}) => runDom(
    reject, options.url || URL, page(options.head),
    w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
        w.eval(BLOCKER);
    }
);

// As a scriptlet at document_start: this runs first, the blocker after.
const asScriptlet = (options = {}) => {
    const dom = runDom(reject, options.url || URL, page(options.head),
        w => {
            if ( typeof options.before === 'function' ) { options.before(w); }
        }
    );
    dom.window.eval(BLOCKER);
    return dom;
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

const data = w => JSON.parse(w.localStorage.getItem('ucData'));

// jsdom objects come from the page's realm, so deepEqual on them compares
// prototypes too.
const plain = value => JSON.parse(JSON.stringify(value));

// A record their CMP wrote for a deny-all: what is still consented in it is
// the tenant's essential set, by their own classification.
const deniedByThem = (services) => w => {
    w.localStorage.setItem('ucData', JSON.stringify({
        consent: { services },
        gcmStatus: {
            consentStatus: {
                type: 'EXPLICIT',
                updatedBy: 'onDenyAllServices',
                services: {},
            },
            gcmUpdate: {
                adsDataRedaction: true,
                adStorage: 'denied',
                adPersonalization: 'denied',
                adUserData: 'denied',
                analyticsStorage: 'denied',
            },
            dataLayerNames: [ 'dataLayer' ],
        },
        ui: { language: 'en' },
    }));
};

// A record of theirs that names the tenant's own categories, which is the only
// place those names exist for a resource that never fetches the configuration.
const withCategories = (categories, updatedBy) => w => {
    w.localStorage.setItem('ucData', JSON.stringify({
        consent: { services: {
            HkocEodjb7: { name: 'Google Analytics', consent: true },
        } },
        gcmStatus: {
            consentStatus: {
                type: 'EXPLICIT',
                updatedBy: updatedBy || 'onAcceptAllServices',
                services: {},
                categories,
            },
            gcmUpdate: {
                adsDataRedaction: false,
                adStorage: 'granted',
                adPersonalization: 'granted',
                adUserData: 'granted',
                analyticsStorage: 'granted',
            },
            dataLayerNames: [ 'dataLayer' ],
        },
        ui: { language: 'en' },
    }));
};

const accepted = (services) => w => {
    w.localStorage.setItem('ucData', JSON.stringify({
        consent: { services },
        gcmStatus: {
            consentStatus: {
                type: 'EXPLICIT',
                updatedBy: 'onAcceptAllServices',
                services: {},
            },
            gcmUpdate: {
                adsDataRedaction: false,
                adStorage: 'granted',
                adPersonalization: 'granted',
                adUserData: 'granted',
                analyticsStorage: 'granted',
            },
            dataLayerNames: [ 'dataLayer' ],
        },
        ui: { language: 'de' },
    }));
};

/******************************************************************************/

describe('usercentrics-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('usercentrics-'));
        assert.deepEqual(names, [
            'usercentrics-accept.js', 'usercentrics-reject-unblock.js', 'usercentrics-reject.js',
        ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(
            reject.includes("const VERSION = '" + versions.usercentrics + "'")
        );
    });

    it('records a refusal the blocker reads, without naming a service', ( ) => {
        const w = asLoader().window;
        const record = data(w);
        // Their own full refusal: no service consented. A first visit cannot
        // name the tenant's ids, and does not have to - the blocker blocks
        // every provider it was not told to whitelist.
        assert.deepEqual(sansCaptcha(plain(record.consent.services)), {});
        assert.equal(w.uc.whitelisted.size, 0);
        assert.deepEqual(plain(w.uc.disabled()),
            [ 'HkocEodjb7', 'XYQZBUojc', 'SkPc5EjOsWm', 'BJz7qNsdj-7' ]);
    });

    it('revokes what a returning visitor had accepted', ( ) => {
        // The case an empty map cannot carry: the blocker has already read the
        // old record and whitelisted those two, and its setItem hook only
        // visits the ids in the value written over it.
        const w = asLoader({
            before: accepted({
                HkocEodjb7: { name: 'Google Analytics', consent: true },
                XYQZBUojc: { name: 'Facebook Social Plugins', consent: true },
            }),
        }).window;
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {
            HkocEodjb7: { name: 'Google Analytics', consent: false },
            XYQZBUojc: { name: 'Facebook Social Plugins', consent: false },
        });
        // Named, so their hook turned each one off.
        assert.deepEqual(sansCaptcha(plain(w.uc.statusCalls)),
            [ [ 'HkocEodjb7', false ], [ 'XYQZBUojc', false ] ]);
        assert.equal(w.uc.whitelisted.size, 0);
        assert.equal(w.uc.disabled().length, 4);
    });

    it('keeps an essential service in their v2 record too', ( ) => {
        const w = asScriptlet({
            head: '',
            before: w_ => {
                w_.localStorage.setItem('uc_settings', JSON.stringify({
                    controllerId: 'abc',
                    services: [
                        { id: 'HkIVcNiuoZX', name: 'Cloudflare', status: true },
                        { id: 'HkocEodjb7', name: 'Google Analytics', status: true },
                    ],
                }));
            },
        }).window;
        const legacy = JSON.parse(w.localStorage.getItem('uc_settings'));
        assert.deepEqual(sansCaptcha(plain(legacy.services.map(s => [ s.id, s.status ]))), [
            [ 'HkIVcNiuoZX', true ],
            [ 'HkocEodjb7', false ],
        ]);
        // And the v3 record this also writes agrees with it.
        const w3 = JSON.parse(w.localStorage.getItem('ucData'));
        assert.equal(w3.consent.services.HkIVcNiuoZX.consent, true);
        assert.equal(w3.consent.services.HkocEodjb7.consent, false);
    });

    it('answers with the controller id they already recorded', async ( ) => {
        const w = asScriptlet({
            head: '',
            before: w_ => {
                w_.localStorage.setItem('uc_settings', JSON.stringify({
                    controllerId: 'abc',
                    services: [
                        { id: 'HkocEodjb7', name: 'Google Analytics', status: true },
                    ],
                }));
            },
        }).window;
        assert.equal(await w.__ucCmp.getControllerId(), 'abc');
    });

    it('calls their own CMP essential whatever the tenant named it', ( ) => {
        const w = asLoader({ before: accepted({
            H1Vl5NidjWX: { name: 'Usercentrics', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: true },
        }) }).window;
        assert.equal(data(w).consent.services.H1Vl5NidjWX.consent, true);
        assert.equal(data(w).consent.services.HkocEodjb7.consent, false);
    });

    it('answers the controller id the same way through both APIs', async ( ) => {
        const w = asScriptlet({
            head: '',
            before: w_ => {
                w_.localStorage.setItem('uc_settings', JSON.stringify({
                    controllerId: 'abc',
                    services: [
                        { id: 'HkocEodjb7', name: 'Google Analytics', status: true },
                    ],
                }));
            },
        }).window;
        await settle(20);
        assert.equal(w.UC_UI.getControllerId(), 'abc');
        assert.equal(await w.__ucCmp.getControllerId(), 'abc');
    });

    it('revokes through their v2 record as well', ( ) => {
        // No loader tag, so the blocker takes its v2 branch and builds the
        // whitelist out of uc_settings instead.
        const w = asScriptlet({
            head: '',
            before: w_ => {
                w_.localStorage.setItem('uc_settings', JSON.stringify({
                    controllerId: 'abc',
                    services: [
                        { id: 'HkocEodjb7', name: 'Google Analytics', status: true },
                        { id: 'XYQZBUojc', name: 'Facebook', status: true },
                    ],
                }));
            },
        }).window;
        const legacy = JSON.parse(w.localStorage.getItem('uc_settings'));
        assert.deepEqual(sansCaptcha(plain(legacy.services.map(s => [ s.id, s.status ]))), [
            [ 'HkocEodjb7', false ],
            [ 'XYQZBUojc', false ],
        ]);
        // Their other fields are kept, not rewritten.
        assert.equal(legacy.controllerId, 'abc');
        assert.deepEqual(Array.from(w.uc.whitelisted), [ CAPTCHA_ID ]);
        // And the ids reached the v3 record too, which is what a v3 page reads.
        assert.deepEqual(sansCaptcha(plain(Object.keys(data(w).consent.services))),
            [ 'HkocEodjb7', 'XYQZBUojc' ]);
    });

    it('invents no v2 record on a page that is plainly v3', ( ) => {
        // There the blocker reads ucData, so a v2 record would be noise.
        const w = asLoader().window;
        assert.equal(w.localStorage.getItem('uc_settings'), null);
    });

    it('writes their v2 record where that is the one being read', ( ) => {
        let out;
        const w = asLoader({
            head: TAG_V2,
            before: w_ => { out = lines(w_); },
        }).window;
        // Their own mapSettings shape, with nothing consented.
        assert.deepEqual(
            sansCaptcha(plain(JSON.parse(w.localStorage.getItem('uc_settings')))),
            {
                controllerId: '',
                id: 'sROYKApBP',
                language: 'de',
                services: [],
            }
        );
        assert.ok(out[0].includes(' cmp=v2 '), out[0]);
        assert.ok(out[0].includes(' v2=written'), out[0]);
        // v2 has no __ucCmp: UC_UI is the whole API there, so a page feature
        // detecting one is not told it has the other.
        assert.equal(w.__ucCmp, undefined);
        assert.equal(w.UC_UI, undefined, 'not up until their event, as theirs is not');
        // And the blocker, which cannot see a v3 tag, reads the v2 record.
        assert.equal(w.uc.whitelisted.size, 0);
        assert.equal(w.uc.disabled().length, 4);
    });

    it('announces no v3 API on a v2 page', async ( ) => {
        const seen = [];
        asLoader({
            head: TAG_V2,
            before: w_ => {
                for ( const name of [ 'UC_CMP_API_READY', 'UC_UI_INITIALIZED' ] ) {
                    w_.addEventListener(name, ( ) => { seen.push(name); });
                }
            },
        });
        await settle(20);
        // Their v2 fires UC_UI_INITIALIZED and has no UC_CMP_API_READY at all.
        assert.deepEqual(plain(seen), [ 'UC_UI_INITIALIZED' ]);
    });

    it('writes both records where the generation cannot be told', ( ) => {
        let out;
        const w = asScriptlet({
            head: '',
            before: w_ => { out = lines(w_); },
        }).window;
        // Injected, so there is no tag of either kind to read - and the
        // blocker takes its v2 branch precisely then.
        assert.ok(out[0].includes(' cmp=unknown '), out[0]);
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        assert.deepEqual(
            sansCaptcha(plain(JSON.parse(w.localStorage.getItem('uc_settings')).services)), []
        );
        assert.deepEqual(Array.from(w.uc.whitelisted), [ CAPTCHA_ID ]);
    });

    it('records that the question was answered, their way', ( ) => {
        // Their setUserActionPerformed(true). An SDK this did not replace -
        // their browser-sdk is a library a site calls, not a loader - reads
        // this and leaves the visitor alone instead of prompting again.
        const w = asLoader().window;
        assert.equal(w.localStorage.getItem('uc_user_interaction'), 'true');
        assert.equal(w.localStorage.getItem('uc_interaction_type'), 'user');
        // Answered, not accepted: the record beside it consents to nothing.
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
    });

    it('marks the CMP loaded by writing, as their own CMP does', ( ) => {
        const w = asLoader().window;
        // Their setItem hook, which is how the blocker learns a CMP is there.
        assert.equal(w.uc.isCMPLoaded, true);
    });

    it('denies every Google consent-mode key', ( ) => {
        const w = asLoader().window;
        assert.deepEqual(plain(data(w).gcmStatus.gcmUpdate), {
            adsDataRedaction: true,
            adStorage: 'denied',
            adPersonalization: 'denied',
            adUserData: 'denied',
            analyticsStorage: 'denied',
        });
    });

    it('writes their consentStatus shape, naming their own deny-all', ( ) => {
        const w = asLoader({ before: accepted({
            HkIVcNiuoZX: { name: 'Cloudflare', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: true },
        }) }).window;
        const status = plain(data(w).gcmStatus.consentStatus);
        // Their field, and the value their own deny-all button writes, which
        // is what a page checking how the answer was given looks at.
        assert.equal(status.updatedBy, 'onDenyAllServices');
        assert.equal(status.type, 'EXPLICIT');
        // Keyed by name here, where consent.services is keyed by id.
        assert.deepEqual(sansCaptcha(status.services), {
            Cloudflare: true,
            'Google Analytics': false,
        });
        assert.deepEqual(plain(data(w).gcmStatus.dataLayerNames), [ 'dataLayer' ]);
        // Their three, and nothing of ours left beside them.
        assert.deepEqual(Object.keys(plain(data(w))).sort(), [
            'consent', 'gcmStatus', 'ui',
        ]);
        // Not invented: per-visitor, or out of a configuration never fetched.
        assert.equal(status.consentHash, undefined);
        assert.equal(status.categories, undefined);
    });

    it('keeps what their own deny-all keeps, and denies the rest', ( ) => {
        // Their essential services survive their own Deny: refusing those
        // refuses more than the visitor did, and takes delivery with it.
        const w = asLoader({ before: accepted({
            HkIVcNiuoZX: { name: 'Cloudflare', consent: true },
            '6xMkafpaT1K_LK': { name: 'Adyen CDN for Checkout', consent: true },
            HkPBYFofN: { name: 'Google Fonts', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: true },
            '2wopwegpKV4eJV': { name: 'reCAPTCHA', consent: true },
        }) }).window;
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {
            HkIVcNiuoZX: { name: 'Cloudflare', consent: true },
            '6xMkafpaT1K_LK': { name: 'Adyen CDN for Checkout', consent: true },
            HkPBYFofN: { name: 'Google Fonts', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: false },
            // Their tenant marks it non-essential, but a captcha is never
            // refused: a form cannot be sent without it.
            '2wopwegpKV4eJV': { name: 'reCAPTCHA', consent: true },
        });
    });

    it('reads their essential set out of a deny they already recorded', ( ) => {
        // No name here is in the fallback list: the record itself says which
        // services survived a refusal, which is their own classification.
        const w = asLoader({ before: deniedByThem({
            lr2r9zHdS37Tn7: { name: 'Cognigy', consent: true },
            spio8gI5aId4xB: { name: 'Dash0', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: false },
            'S1kgcNo_j-m': { name: 'Hotjar', consent: true },
        }) }).window;
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {
            lr2r9zHdS37Tn7: { name: 'Cognigy', consent: true },
            spio8gI5aId4xB: { name: 'Dash0', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: false },
            // Consented through their deny, so essential by their reckoning,
            // whatever the name suggests.
            'S1kgcNo_j-m': { name: 'Hotjar', consent: true },
        });
    });

    it('carries their category names over, refusing all but the essential', ( ) => {
        const w = asLoader({ before: withCategories({
            marketing: true,
            functional: true,
            essential: true,
        }) }).window;
        assert.deepEqual(plain(data(w).gcmStatus.consentStatus.categories), {
            marketing: false,
            functional: false,
            // Theirs keeps this one through their own deny, so this does too.
            essential: true,
        });
    });

    it('answers getConsentDetails in the shape their own API answers', async ( ) => {
        const w = asLoader({ before: withCategories({
            marketing: true,
            essential: true,
        }) }).window;
        const details = plain(await w.__ucCmp.getConsentDetails());
        assert.deepEqual(Object.keys(details).sort(),
            [ 'categories', 'consent', 'services' ]);
        // A page indexing into this used to find an empty object here, and
        // .consent.given threw rather than answering no.
        assert.deepEqual(details.services.HkocEodjb7, {
            name: 'Google Analytics',
            consent: { given: false, type: 'EXPLICIT' },
            essential: false,
            subservices: {},
        });
        assert.deepEqual(details.categories, {
            marketing: { dps: {}, state: 'ALL_DENIED' },
            essential: { dps: {}, state: 'ALL_ACCEPTED', essential: true },
        });
        // Their consent record, which is what their ucString carries.
        assert.equal(details.consent.status, 'ALL_DENIED');
        assert.equal(details.consent.updatedBy, 'onDenyAllServices');
        assert.deepEqual(sansCaptcha(details.consent.serviceIds), []);
        assert.equal(details.consent.fromUserAction, true);
        // Not invented: theirs to issue, out of a configuration never fetched.
        assert.equal(details.consent.hash, undefined);
        assert.equal(details.services.HkocEodjb7.version, undefined);
    });

    // PD Privacy Service's wall takes the visit as all accepted when every
    // service in UC_CONSENT's detail is given - which a first visit with no
    // settings read, listing only the captcha, was.
    it('lists a refused service where every one listed is given', async ( ) => {
        const w = asLoader().window;
        await settle(20);
        const services = plain(await w.__ucCmp.getConsentDetails()).services;
        assert.equal(Object.keys(services).every(id => services[id].consent.given), false);
        assert.deepEqual(services['consent-rr'], {
            consent: { given: false, type: 'EXPLICIT' },
            essential: false,
            subservices: {},
        });
        // Nameless, so the data layer's consent_status leaves it out.
        for ( const entry of plain(w.dataLayer || []) ) {
            assert.equal(JSON.stringify(entry).includes('consent-rr'), false);
        }
    });

    it('adds none where a listed service is already refused', async ( ) => {
        const w = asLoader({ before: withCategories({ marketing: true, essential: true }) }).window;
        const services = plain(await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services['consent-rr'], undefined);
        assert.equal(services.HkocEodjb7.consent.given, false);
    });

    it('lists the services the record names, not an empty list', async ( ) => {
        const w = asLoader({ before: accepted({
            HkIVcNiuoZX: { name: 'Cloudflare', consent: true },
            HkocEodjb7: { name: 'Google Analytics', consent: true },
        }) }).window;
        await settle(20);
        const base = w.UC_UI.getServicesBaseInfo();
        // Still synchronous and still an array, which is what their blocker
        // checks for.
        assert.equal(Array.isArray(base), true);
        assert.deepEqual(sansCaptcha(plain(base).map(e => [ e.id, e.consent.status, e.isEssential ])), [
            [ 'HkIVcNiuoZX', true, true ],
            [ 'HkocEodjb7', false, false ],
        ]);
    });

    it('pushes their consent mode the way gtag pushes', ( ) => {
        const w = asLoader().window;
        // Then their consent_status, a plain object: see below.
        assert.equal(w.dataLayer.length, 3);
        // The arguments object, not an array of it: consent mode reads the
        // first kind. Their GcmModel.push does this.
        assert.equal(Array.isArray(w.dataLayer[0]), false);
        assert.equal(typeof w.dataLayer[0].length, 'number');
        assert.deepEqual(
            plain(Array.from(w.dataLayer).slice(0, 2).map(entry => Array.from(entry))),
            [
                [ 'consent', 'update', {
                    ad_storage: 'denied',
                    ad_personalization: 'denied',
                    ad_user_data: 'denied',
                    analytics_storage: 'denied',
                } ],
                [ 'set', 'ads_data_redaction', true ],
            ]
        );
    });

    it('keeps a data layer the page already has', ( ) => {
        const w = asLoader({
            before: w_ => { w_.eval('window.dataLayer = [ "theirs" ];'); },
        }).window;
        assert.equal(w.dataLayer[0], 'theirs');
        assert.equal(w.dataLayer.length, 4);
    });

    it('answers the API their loader defines, with promises as theirs are',
        async ( ) => {
            const w = asLoader().window;
            assert.equal(typeof w.__ucCmp, 'object');
            // Their own facade resolves rather than returning: a page that
            // awaits it is not left hanging.
            assert.equal(await w.__ucCmp.isInitialized(), true);
            assert.deepEqual(sansCaptcha(plain(await w.__ucCmp.getServicesBaseInfo())), []);
            assert.equal(await w.__ucCmp.isConsentRequired(), false);
            assert.equal(await w.__ucCmp.areAllConsentsAccepted(), false);
            assert.equal(await w.__ucCmp.areAllRequiredConsentsAccepted(), true);
            assert.deepEqual(plain(await w.__ucCmp.getSettingsCore()),
                { id: 'sROYKApBP' });
            // The ones that would show a layer or save a decision do neither.
            assert.equal(await w.__ucCmp.showSecondLayer(), undefined);
            assert.equal(await w.__ucCmp.acceptAllConsents(), undefined);
            assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        }
    );

    // Their v2 getSettingsCore answers the settings core, and code written
    // for v2 reads it at once: the Usercentrics Unity SDK's WebGL bridge does
    // getSettingsCore()["id"], ["isTcfEnabled"] and ["isCcpaEnabled"], and a
    // throw there stalled a game's load at 16% (play.junesjourney.com).
    it('answers v2\'s settings core on a v2 page and where it cannot tell', async ( ) => {
        const pages = [
            [ 'v2 page', asLoader({ head: TAG_V2 }).window ],
            [ 'scriptlet, nothing to see yet', asScriptlet({ head: '' }).window ],
        ];
        const v2Page = asLoader({ head: TAG_V2 }).window;
        const tcfPage = asLoader({ head: TAG_V2, before: w => {
            w.__tcfapi = function() { return []; };
        } }).window;
        const page = asLoader({ head: TAG_V2 }).window;
        await settle(20);
        for ( const [ label, w ] of pages ) {
            const core = w.UC_UI.getSettingsCore();
            assert.equal(typeof core, 'object', label);
            assert.equal(core.isTcfEnabled, false, label);
            assert.equal(core.isCcpaEnabled, false, label);
            assert.equal(typeof core.id, 'string', label);
        }
        const v2 = v2Page.UC_UI.getSettingsCore();
        assert.equal(v2.id, 'sROYKApBP');
        assert.equal(v2.language.selected, 'de');
        // A TCF tenant - the stub a TCF publisher puts there - says so.
        const tcf = tcfPage.UC_UI.getSettingsCore();
        assert.equal(tcf.isTcfEnabled, true);
        // Their core class's lists, which v2 code walks, and one object.
        assert.ok(Array.isArray(v2.dataExchangeSettings));
        assert.ok(Array.isArray(v2.supportedRegions));
        assert.ok(Array.isArray(v2.showFirstLayerOnVersionChange));
        assert.equal(page.UC_UI.getSettingsCore(), page.UC_UI.getSettingsCore());
    });

    // Tealium's Usercentrics v2 consent integration (usercentrics-1.1.0, as
    // their docs publish it), reduced to what it reads: its lookup key threw
    // on getSettingsCore() before 1.9.12. Reject: the key, and no group.
    // Accept: a record's named services as groups, and none on a first visit.
    it('answers Tealium\'s Usercentrics v2 integration', async ( ) => {
        const TEALIUM = '(function() { var t = window.tealiumCmpIntegration = {};' +
            ' t.key = function() { return window.UC_UI && typeof window.UC_UI.getSettingsCore' +
            ' === "function" && window.UC_UI.getSettingsCore().id; };' +
            ' t.decision = function() { return window.UC_UI.getServicesBaseInfo(); };' +
            ' t.wellFormed = function(d) { return Array.isArray(d) && !!d[0] &&' +
            ' typeof d[0].name === "string" && d[0].name.length > 0; };' +
            ' t.groups = function(d) { var out = []; d.forEach(function(s) {' +
            ' if (s.consent && s.consent.status === true) out.push(s.name); }); return out; }; })();';
        const RECORD = { controllerId: 'c1', id: 'sROYKApBP', language: 'de', version: '1',
            services: [ { id: 'HkocEodjb7', name: 'Google Analytics', status: false, version: '1' } ] };
        const ask = async (which, stored) => {
            const w = runDom(which, URL, page(TAG_V2), ww => {
                if ( stored ) { ww.localStorage.setItem('uc_settings', JSON.stringify(stored)); }
            }).window;
            // Tealium asks once their CMP is up, as theirs makes it.
            await settle(20);
            w.eval(TEALIUM);
            const t = w.tealiumCmpIntegration;
            const d = t.decision();
            return { key: t.key(), wellFormed: t.wellFormed(d), groups: Array.from(t.groups(d)) };
        };
        assert.deepEqual(sansCaptcha(await ask(reject, RECORD)),
            { key: 'sROYKApBP', wellFormed: true, groups: [] });
        assert.deepEqual(sansCaptcha(await ask(accept, RECORD)),
            { key: 'sROYKApBP', wellFormed: true, groups: [ 'Google Analytics' ] });
        // A first visit names only reCAPTCHA, which reads as a decision
        // there; before, it named nothing and did not read at all.
        assert.deepEqual(await ask(accept, null),
            { key: 'sROYKApBP', wellFormed: true, groups: [ 'reCAPTCHA' ] }, 'the gap: a first visit');
    });

    // A scriptlet runs before the loader tag is parsed; a v3 page is told
    // undefined once its tag is there, as their v3 compat layer answers.
    it('tells a v3 page undefined once its loader tag arrives', async ( ) => {
        const w = asScriptlet({ head: '' }).window;
        await settle(20);
        w.document.head.insertAdjacentHTML('beforeend', TAG);
        assert.equal(w.UC_UI.getSettingsCore(), undefined);
    });

    it('answers UC_UI, which is what a site and their blocker call', async ( ) => {
        const w = asLoader().window;
        // Not there until UC_UI_INITIALIZED goes, as theirs is not.
        assert.equal(w.UC_UI, undefined);
        await settle(20);
        assert.equal(typeof w.UC_UI, 'object');
        assert.equal(w.UC_UI.isInitialized(), true);
        assert.deepEqual(sansCaptcha(plain(w.UC_UI.getServicesBaseInfo())), []);
        assert.equal(w.UC_UI.areAllConsentsAccepted(), false);
        // Their required consents are the essential services, which survive a
        // deny - so answering no here re-prompts a visitor who has answered.
        assert.equal(w.UC_UI.areAllRequiredConsentsAccepted(), true);
        // Theirs answer undefined on a v3 page, so these do too.
        assert.equal(w.UC_UI.getSettingsCore(), undefined);
        assert.deepEqual(plain(w.UC_UI.getSettingsLabels()), {});
        // Synchronous, as v2's are: a page calling .toUpperCase() on the
        // answer would break on a promise.
        assert.equal(w.UC_UI.getActiveLanguage(), 'de');
        assert.equal(w.UC_UI.getControllerId(), '');
        assert.equal(w.UC_UI.isConsentRequired(), false);
        assert.equal(w.UC_UI.getThirdPartyCount(), 0);
    });

    it('fires their events, in their order', async ( ) => {
        const seen = [];
        const w = asLoader({
            before: w_ => {
                for ( const name of [
                    'UC_CMP_API_READY', 'UC_SETTINGS_ID_RESOLVED',
                    'UC_GCM_UPDATE', 'UC_UI_INITIALIZED',
                ] ) {
                    w_.addEventListener(name, ev => {
                        seen.push([ name, ev.detail ]);
                    });
                }
            },
        }).window;
        await settle(20);
        assert.deepEqual(seen.map(entry => entry[0]), [
            // Their loader defines __ucCmp and announces it first, and the UI
            // event comes last - the blocker takes that one as "CMP is up".
            'UC_CMP_API_READY',
            'UC_SETTINGS_ID_RESOLVED',
            'UC_GCM_UPDATE',
            'UC_UI_INITIALIZED',
        ]);
        assert.deepEqual(plain(seen[1][1]),
            { settingsId: 'sROYKApBP', sandbox: false });
        assert.equal(seen[2][1].adStorage, 'denied');
        assert.equal(w.uc.isCMPLoaded, true);
    });

    it('writes the record before announcing the CMP is up', async ( ) => {
        // Their blocker takes UC_UI_INITIALIZED as "a CMP is here" and, on a
        // v3 page, re-reads the record right then. Announcing first would have
        // it read whatever the old one was.
        let atAnnounce;
        asLoader({
            before: w_ => {
                w_.addEventListener('UC_UI_INITIALIZED', ( ) => {
                    atAnnounce = w_.localStorage.getItem('ucData');
                });
            },
        });
        await settle(20);
        assert.ok(atAnnounce !== null && atAnnounce !== undefined);
        assert.deepEqual(
            sansCaptcha(plain(JSON.parse(atAnnounce).consent.services)), {}
        );
    });

    it('says nothing about a settings id it cannot read', ( ) => {
        const seen = [];
        let out;
        const w = asLoader({
            head: '',
            before: w_ => {
                out = lines(w_);
                w_.addEventListener('UC_SETTINGS_ID_RESOLVED',
                    ev => { seen.push(ev.detail); });
            },
        }).window;
        // No tag, so no id, and the event that carries one is not invented.
        assert.deepEqual(plain(seen), []);
        assert.ok(out[0].includes(' settings=unknown'), out[0]);
        // The refusal still goes in.
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
    });

    it('takes the language from their tag, then the document', ( ) => {
        assert.equal(data(asLoader().window).ui.language, 'de');
        // Only the blocker reads this, to pick the translation for a
        // placeholder it leaves in place.
        const w = asLoader({
            head: '<script id="usercentrics-cmp"></script>',
        }).window;
        assert.equal(data(w).ui.language, 'en');
        const regional = asLoader({
            head: '<script id="usercentrics-cmp" data-language="pt-BR"></script>',
        }).window;
        assert.equal(data(regional).ui.language, 'pt');
    });

    it('works injected before their blocker, which is the scriptlet order',
        ( ) => {
            const w = asScriptlet().window;
            assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
            // It read the refusal out of storage at construction rather than
            // being told about it, so nothing is whitelisted.
            assert.deepEqual(Array.from(w.uc.whitelisted), [ CAPTCHA_ID ]);
            assert.equal(w.uc.disabled().length, 4);
        }
    );

    it('leaves a tag the site parked for a service', ( ) => {
        // Their SDK's own parking, which only it unblocks:
        // script[data-usercentrics][type="text/plain"].
        const w = asLoader({
            before: w_ => {
                const parked = w_.document.createElement('script');
                parked.type = 'text/plain';
                parked.setAttribute('data-usercentrics', 'Google Analytics');
                parked.setAttribute('src', 'https://x.test/a.js');
                w_.document.body.appendChild(parked);
            },
        }).window;
        const parked = w.document.querySelector('script[data-usercentrics]');
        assert.equal(parked.type, 'text/plain');
    });

    it('writes through a storage hook that throws the first time', ( ) => {
        // Their blocker patches Storage.prototype.setItem and its hook runs
        // before the real write. One of October 2026 threw there every time
        // on a page carrying the legacy v1 tag while v1's main.js was gone, so
        // window.usercentrics never existed and the hook's first act was to
        // ask it for the service list. It sets its own loaded flag before that, so
        // a second attempt gets through - and the record would otherwise be
        // silently missing.
        let thrown = 0;
        const w = asLoader({
            before: w_ => {
                w_.eval('(function() {' +
                    'var real = Storage.prototype.setItem;' +
                    'var tripped = false;' +
                    'window.__thrown = 0;' +
                    'Storage.prototype.setItem = function(key, value) {' +
                    ' if ( tripped === false && key.indexOf("uc") === 0 ) {' +
                    '  tripped = true; window.__thrown += 1;' +
                    '  throw new TypeError("t.includes is not a function");' +
                    ' }' +
                    ' return real.call(this, key, value);' +
                    '};' +
                    '})();');
            },
        }).window;
        thrown = w.__thrown;
        assert.equal(thrown, 1);
        // The record landed anyway.
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        assert.equal(w.localStorage.getItem('uc_user_interaction'), 'true');
    });

    it('does nothing the second time it is injected', ( ) => {
        const dom = asLoader();
        const w = dom.window;
        const before = w.localStorage.getItem('ucData');
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.localStorage.getItem('ucData'), before);
        assert.equal(w.dataLayer.length, pushes);
    });

    it('says on the console what it did', ( ) => {
        let out;
        asLoader({ before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.equal(
            out[0],
            '[consent-rr] usercentrics-reject ' + versions.usercentrics +
            ' settings=sROYKApBP lang=de revoked=none gcm=denied status=pushed gpc=off' +
            ' cmp=v3 answered=true iab=off gpp=off usp=off data=written clarity=denied'
        );
    });

    it('leaves the GPC signal to them, and refuses either way', ( ) => {
        let out;
        const w = asLoader({
            before: w_ => {
                out = lines(w_);
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true,
                    configurable: true,
                });
            },
        }).window;
        // Their own record carries a gpcSignal field and their SDK reads the
        // signal; there is nothing here for it to change, because everything
        // is refused without it. The console says whether it was sent.
        assert.ok(out[0].includes(' gpc=on'), out[0]);
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        assert.equal(data(w).gcmStatus.gcmUpdate.adStorage, 'denied');
    });
});

/******************************************************************************/

// Their core segment's first fields are fixed width, so a string can be
// rewritten to carry another tenant's identity without an encoder - which is
// what a returning visitor's record holds, and what this has to read back.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const bitsOf = core => {
    let bits = '';
    for ( const character of core ) {
        bits += B64.indexOf(character).toString(2).padStart(6, '0');
    }
    return bits;
};

const fromBits = bits => {
    let padded = bits;
    while ( padded.length % 6 !== 0 ) { padded += '0'; }
    let out = '';
    for ( let i = 0; i < padded.length; i += 6 ) {
        out += B64.charAt(parseInt(padded.slice(i, i + 6), 2));
    }
    return out;
};

const patch = (tcString, fields) => {
    const parts = tcString.split('.');
    let bits = bitsOf(parts[0]);
    const put = (offset, width, value) => {
        bits = bits.slice(0, offset) +
            value.toString(2).padStart(width, '0').slice(-width) +
            bits.slice(offset + width);
    };
    const putLetters = (offset, letters) => {
        for ( let i = 0; i < 2; i += 1 ) {
            put(offset + i * 6, 6, letters.charCodeAt(i) - 65);
        }
    };
    if ( fields.cmpId !== undefined ) { put(78, 12, fields.cmpId); }
    if ( fields.cmpVersion !== undefined ) { put(90, 12, fields.cmpVersion); }
    if ( fields.vendorListVersion !== undefined ) {
        put(120, 12, fields.vendorListVersion);
    }
    if ( fields.publisherCC !== undefined ) {
        putLetters(201, fields.publisherCC);
    }
    parts[0] = fromBits(bits);
    return parts.join('.');
};

describe('usercentrics-reject, the IAB layer', ( ) => {
    const withStub = (options = {}) => asLoader(Object.assign({}, options, {
        before: w_ => {
            if ( typeof options.before === 'function' ) { options.before(w_); }
            // The stub a TCF publisher puts on the page before its CMP loads.
            w_.eval('window.__tcfapiStubCalls = [];' +
                'window.__tcfapi = function() {' +
                ' var a = arguments;' +
                ' if ( a.length === 0 ) { return window.__tcfapiStubCalls; }' +
                ' window.__tcfapiStubCalls.push(a);' +
                '};');
        },
    }));

    const tcData = w => {
        let data;
        w.__tcfapi('getTCData', 2, d => { data = d; });
        // TCF 2.3, on whatever branch the test is on.
        assertDisclosure(data);
        return data;
    };

    it('adds nothing where the page shows no sign of TCF', ( ) => {
        // Whether a tenant is TCF comes back from their settings API, which a
        // replaced CMP never fetches - so a page with no stub, no locator and
        // no record gets no layer it would not otherwise have had.
        let out;
        const w = asLoader({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(w.__tcfapi, undefined);
        assert.equal(w.localStorage.getItem('uc_tcf'), null);
        assert.ok(out[0].includes(' iab=off'), out[0]);
        assert.equal(out[0].includes(' tcf='), false, out[0]);
    });

    it('answers a page carrying their stub, refusing everything', ( ) => {
        let out;
        const w = withStub({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(typeof w.__tcfapi, 'function');
        assert.ok(out[0].includes(' iab=refused/default tcf=stub'), out[0]);
        // The one field that is not a refusal but a claim about the law: a
        // vendor told GDPR does not apply may process without consent at all,
        // so this says it does.
        const data = tcData(w);
        assert.equal(data.gdprApplies, true);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.purpose.consents[1], false);
        assert.equal(data.purpose.legitimateInterests[2], false);
        assert.deepEqual(plain(data.vendor.consents), {});
        // Decoded by the IAB's own library, not by this test's reading of it.
        const decoded = TCString.decode(data.tcString);
        assert.equal(assertDisclosure(data), 0);
        assert.equal(decoded.cmpId, 5);          // their own fallback
        assert.equal(decoded.cmpVersion, 3);
        assert.equal(decoded.policyVersion, 5);  // hard-coded in their model
        assert.equal(decoded.isServiceSpecific, true);
        assert.equal(decoded.consentLanguage, 'DE');
        // Their deny-all unsets all four of these, so all four are empty.
        assert.equal(decoded.purposeConsents.size, 0);
        assert.equal(decoded.purposeLegitimateInterests.size, 0);
        assert.equal(decoded.vendorConsents.size, 0);
        assert.equal(decoded.vendorLegitimateInterests.size, 0);
        assert.equal(decoded.specialFeatureOptins.size, 0);
        assert.equal(decoded.publisherConsents.size, 0);
        assert.equal(decoded.publisherLegitimateInterests.size, 0);
    });

    it('keeps their record, with no additional-consent string invented', ( ) => {
        const w = withStub().window;
        const record = JSON.parse(w.localStorage.getItem('uc_tcf'));
        assert.deepEqual(Object.keys(record).sort(),
            [ 'acString', 'tcString', 'timestamp', 'vendors' ]);
        // Their shape. The AC string lists Google's additional-consent
        // vendors, and a refusal consents to none - theirs reads an empty one
        // as nothing to compare, which is what stops it resurfacing the UI.
        assert.equal(record.acString, '');
        assert.deepEqual(plain(record.vendors), []);
        assert.equal(record.tcString, tcData(w).tcString);
        assert.equal(typeof record.timestamp, 'number');
    });

    it('reuses the identity a returning visitor already carries', ( ) => {
        // A tenant's own cmpId is in their settings - 318 with cmpVersion 1 on
        // the TCF tenant sampled - so it cannot be known here. Where the
        // visitor has a string already, it is read back out of that.
        const first = withStub().window;
        const prior = patch(tcData(first).tcString, {
            cmpId: 318,
            cmpVersion: 1,
            vendorListVersion: 42,
            publisherCC: 'DE',
        });
        let out;
        const w = asLoader({
            before: w_ => {
                out = lines(w_);
                w_.localStorage.setItem('uc_tcf', JSON.stringify({
                    acString: '', tcString: prior, timestamp: 1, vendors: [],
                }));
            },
        }).window;
        // The record alone is evidence enough; no stub needed.
        assert.ok(out[0].includes(' iab=refused tcf=record'), out[0]);
        const decoded = TCString.decode(tcData(w).tcString);
        assert.equal(decoded.cmpId, 318);
        assert.equal(decoded.cmpVersion, 1);
        assert.equal(decoded.vendorListVersion, 42);
        assert.equal(decoded.publisherCountryCode, 'DE');
        // And it is still a refusal, whoever it is attributed to.
        assert.equal(decoded.purposeConsents.size, 0);
        assert.equal(decoded.vendorConsents.size, 0);
    });

    it('installs on a locator frame as well', ( ) => {
        let out;
        const w = asLoader({
            before: w_ => {
                out = lines(w_);
                const frame = w_.document.createElement('iframe');
                frame.name = '__tcfapiLocator';
                w_.document.body.appendChild(frame);
            },
        }).window;
        assert.ok(out[0].includes(' tcf=locator'), out[0]);
        assert.equal(typeof w.__tcfapi, 'function');
    });

    it('answers what the page asked before it arrived', ( ) => {
        const seen = [];
        const w = withStub({
            before: w_ => {
                w_.__consentRRSeen = seen;
            },
        }).window;
        // Queue a call the way a publisher's stub does, then re-run: the
        // resource drains it rather than leaving it unanswered.
        w.eval('window.__tcfapiStubCalls = [];' +
            'window.__tcfapi = function() {' +
            ' var a = arguments;' +
            ' if ( a.length === 0 ) { return window.__tcfapiStubCalls; }' +
            ' window.__tcfapiStubCalls.push(a);' +
            '};');
        w.eval('window.__answers = [];' +
            'window.__tcfapi("getTCData", 2, function(d, ok) {' +
            ' window.__answers.push([ d && d.tcString !== "", ok ]); });');
        assert.equal(w.__answers.length, 0);
        w.eval('window.__ucCmp = undefined; window.UC_UI = undefined;' +
            ' delete window[Symbol.for("consentRR.usercentrics")];');
        w.eval(reject);
        assert.deepEqual(plain(w.__answers), [ [ true, true ] ]);
    });

    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (withStub()).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('answers ping, and takes a listener off again', ( ) => {
        const w = withStub().window;
        let ping;
        w.__tcfapi('ping', 2, data => { ping = data; });
        assert.equal(ping.cmpLoaded, true);
        assert.equal(ping.cmpStatus, 'loaded');
        assert.equal(ping.gdprApplies, true);
        assert.equal(ping.tcfPolicyVersion, 5);
        let added;
        w.__tcfapi('addEventListener', 2, data => { added = data; });
        assert.equal(added.eventStatus, 'tcloaded');
        assert.equal(typeof added.listenerId, 'number');
        let removed;
        w.__tcfapi('removeEventListener', 2, ok => { removed = ok; },
            added.listenerId);
        assert.equal(removed, true);
    });

    it('adds no GPP where the page shows no sign of it', ( ) => {
        // GPP is a setting of its own on their side, so it does not follow
        // TCF: a page with the TCF stub alone gets the TCF layer only.
        let out;
        const w = withStub({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(w.__gpp, undefined);
        assert.ok(out[0].includes(' gpp=off'), out[0]);
    });

    const withGpp = (options = {}) => withStub(Object.assign({}, options, {
        before: w_ => {
            if ( typeof options.before === 'function' ) { options.before(w_); }
            w_.eval('window.__gppStubCalls = [];' +
                'window.__gpp = function(cmd, cb, p) {' +
                ' if ( cmd === "queue" ) { return window.__gppStubCalls; }' +
                ' window.__gppStubCalls.push([ cmd, cb, p ]);' +
                '};');
        },
    }));

    const gppPing = w => {
        let data;
        w.__gpp('ping', value => { data = value; });
        return data;
    };

    it('takes a GPP listener off the public list when it is removed', ( ) => {
        const w = withGpp().window;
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

    // v2's API was built with its own list, which a v2 page keeps.
    it('lists the APIs each generation lists', ( ) => {
        const v2 = gppPing(withGpp({ head: TAG_V2 }).window);
        assert.deepEqual(plain(v2.supportedAPIs), [ '2:tcfeuv2', '5:tcfcav1', '6:uspv1' ]);
        const v3 = gppPing(withGpp().window);
        assert.deepEqual(plain(v3.supportedAPIs), [ '7:usnat', '13:usfl' ]);
    });

    it('answers __gpp with the section the reference parse agrees with', ( ) => {
        let out;
        const w = withGpp({ before: w_ => { out = lines(w_); } }).window;
        assert.ok(out[0].includes(' gpp=refused gppvia=stub'), out[0]);
        const data = gppPing(w);
        assert.equal(data.gppVersion, '1.1');
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.signalStatus, 'ready');
        assert.deepEqual(plain(data.sectionList), [ 2 ]);
        assert.deepEqual(plain(data.applicableSections), [ 2 ]);
        // Theirs, verbatim, even though neither is what is carried: v3's own
        // GPP model lists these two for every tenant, TCF ones included.
        assert.deepEqual(plain(data.supportedAPIs), [ '7:usnat', '13:usfl' ]);
        assert.ok(data.gppString.startsWith('DBABMA~'));

        // The IAB's own library, parsing what this built: every field of the
        // section it reports has to match the one handed to callers.
        const model = new GppModel();
        model.decode(data.gppString);
        assert.deepEqual(model.getSectionIds(), [ 2 ]);
        const reference = JSON.parse(
            JSON.stringify(model.getSection('tcfeuv2'))
        );
        let mine;
        w.__gpp('getSection', value => { mine = value; }, 'tcfeuv2');
        assert.deepEqual(JSON.parse(JSON.stringify(mine)), reference);
        assert.equal(reference.CmpId, 5);
        assert.deepEqual(reference.PurposeConsents, new Array(24).fill(false));
        assert.deepEqual(
            reference.PurposeLegitimateInterests, new Array(24).fill(false)
        );
        assert.deepEqual(reference.VendorConsents, []);
        assert.deepEqual(reference.VendorLegitimateInterests, []);
    });

    it('carries the identity the TCF layer resolved into GPP as well', ( ) => {
        const first = withStub().window;
        const prior = patch(tcData(first).tcString, {
            cmpId: 318, cmpVersion: 1, vendorListVersion: 42, publisherCC: 'DE',
        });
        const w = withGpp({
            before: w_ => {
                w_.localStorage.setItem('uc_tcf', JSON.stringify({
                    acString: '', tcString: prior, timestamp: 1, vendors: [],
                }));
            },
        }).window;
        const data = gppPing(w);
        // Their own API is built with the TCF identity, so this reports it.
        assert.equal(data.cmpId, 318);
        assert.equal(data.cmpVersion, 1);
        const model = new GppModel();
        model.decode(data.gppString);
        assert.equal(model.getSection('tcfeuv2').CmpId, 318);
    });

    it('answers the GPP commands, and refuses the one that is not one', ( ) => {
        const w = withGpp().window;
        const answers = {};
        const take = name => (value, success) => {
            answers[name] = { value, success };
        };
        w.__gpp('hasSection', take('has'), 'tcfeuv2');
        w.__gpp('hasSection', take('hasNot'), 'usnat');
        w.__gpp('getField', take('field'), 'tcfeuv2.PublisherCountryCode');
        w.__gpp('getField', take('noField'), 'tcfeuv2.Nonsense');
        w.__gpp('getGPPData', take('gppData'));
        assert.equal(answers.has.value, true);
        assert.equal(answers.hasNot.value, false);
        assert.equal(answers.field.value, 'AA');
        assert.equal(answers.field.success, true);
        assert.equal(answers.noField.success, false);
        // Not a command in GPP 1.1, and the reference implementation refuses
        // it, so this does too.
        assert.equal(answers.gppData.success, false);
    });

    it('answers what the GPP stub had already been asked', ( ) => {
        // A publisher's stub parks calls until a CMP arrives, and their own
        // CmpApi drains them. One queued before this ran is answered, not
        // left sitting in an array nothing will read again.
        const w = withGpp({
            before: w_ => {
                w_.eval('window.__gppAnswers = [];');
            },
        }).window;
        // Re-stub, queue a ping, then re-run: the same path a real page takes.
        w.eval('window.__gppStubCalls = [];' +
            'window.__gpp = function(cmd, cb, p) {' +
            ' if ( cmd === "queue" ) { return window.__gppStubCalls; }' +
            ' window.__gppStubCalls.push([ cmd, cb, p ]);' +
            '};');
        w.eval('window.__gpp("ping", function(data, ok) {' +
            ' window.__gppAnswers.push([ data && data.cmpStatus, ok ]); });');
        assert.deepEqual(plain(w.__gppAnswers), []);
        w.eval('window.__ucCmp = undefined; window.UC_UI = undefined;' +
            ' delete window[Symbol.for("consentRR.usercentrics")];');
        w.eval(reject);
        assert.deepEqual(plain(w.__gppAnswers), [ [ 'loaded', true ] ]);
    });

    it('registers and removes a GPP listener', ( ) => {
        const w = withGpp().window;
        let registered;
        w.__gpp('addEventListener', value => { registered = value; });
        assert.equal(registered.eventName, 'listenerRegistered');
        assert.equal(registered.data, true);
        assert.deepEqual(plain(registered.pingData.sectionList), [ 2 ]);
        let removed;
        w.__gpp('removeEventListener', value => { removed = value; },
            registered.listenerId);
        assert.equal(removed.eventName, 'listenerRemoved');
        assert.equal(removed.data, true);
    });

    it('installs GPP off a locator frame, and adds one where there is none',
        ( ) => {
            let out;
            const w = withStub({
                before: w_ => {
                    out = lines(w_);
                    const frame = w_.document.createElement('iframe');
                    frame.name = '__gppLocator';
                    w_.document.body.appendChild(frame);
                },
            }).window;
            assert.ok(out[0].includes(' gppvia=locator'), out[0]);
            assert.equal(typeof w.__gpp, 'function');
            // And where the evidence was the stub instead, the frame their own
            // API creates is created here too, for a cross-frame caller.
            const other = withGpp().window;
            assert.notEqual(other.frames.__gppLocator, undefined);
        }
    );

    it('says GPP has no section to carry without a TCF string', ( ) => {
        // GPP evidence alone: section 2's payload is the TC string, and the US
        // and Canadian sections need a jurisdiction this never learns.
        let out;
        const w = asLoader({
            before: w_ => {
                out = lines(w_);
                w_.eval('window.__gpp = function() {};');
            },
        }).window;
        assert.ok(out[0].includes(' iab=off'), out[0]);
        assert.ok(out[0].includes(' gpp=nosection'), out[0]);
        assert.equal(typeof w.__gpp, 'function');
        let answered = 'untouched';
        w.__gpp('ping', value => { answered = value; });
        // Their stub is left exactly as it was, rather than replaced by one
        // that would answer with an empty string.
        assert.equal(answered, 'untouched');
    });

    it('says no to a command it does not implement', ( ) => {
        const w = withStub().window;
        let answered;
        w.__tcfapi('getInAppTCData', 2, (data, ok) => {
            answered = [ data, ok ];
        });
        assert.deepEqual(plain(answered), [ null, false ]);
    });
});

/******************************************************************************/

// Their TCF stub, web.cmp.usercentrics.eu/tcf/stub.js, verbatim: with no
// __tcfapiLocator frame up it takes __tcfapi over and relays framed calls to
// it; with one up it does nothing at all.
const THEIR_TCF_STUB = `(function() {
    const makeStub = ()=>{
        const TCF_LOCATOR_NAME = '__tcfapiLocator';
        const queue = [];
        const currentWindow = window;
        let frameLocator = currentWindow;
        let cmpFrame;
        let gdprApplies;
        function addFrame() {
            const doc = currentWindow.document;
            const otherCMP = !!currentWindow.frames[TCF_LOCATOR_NAME];
            if (!otherCMP) {
                if (doc.body) {
                    const iframe = doc.createElement('iframe');
                    iframe.style.cssText = 'display:none';
                    iframe.name = TCF_LOCATOR_NAME;
                    doc.body.appendChild(iframe);
                } else setTimeout(addFrame, 5);
            }
            return !otherCMP;
        }
        function tcfAPIHandler(...args) {
            if (!args.length) /**
         * shortcut to get the queue when the full CMP
         * implementation loads; it can call tcfapiHandler()
         * with no arguments to get the queued arguments
         */ return queue;
            else if (args[0] === 'setGdprApplies') /**
         * shortcut to set gdprApplies if the publisher
         * knows that they apply GDPR rules to all
         * traffic (see the section on "What does the
         * gdprApplies value mean" for more
         */ {
                if (args.length > 3 && parseInt(args[1], 10) === 2 && typeof args[3] === 'boolean') {
                    gdprApplies = args[3];
                    if (typeof args[2] === 'function') args[2]('set', true);
                }
            } else if (args[0] === 'ping') /**
         * Only supported method; give PingReturn
         * object as response
         */ {
                if (typeof args[2] === 'function') args[2]({
                    gdprApplies: gdprApplies,
                    cmpLoaded: false,
                    cmpStatus: 'stub'
                });
            } else /**
         * some other method, just queue it for the
         * full CMP implementation to deal with
         */ queue.push(args);
        }
        function postMessageEventHandler(event) {
            const msgIsString = typeof event.data === 'string';
            let json = {};
            if (msgIsString) try {
                /**
           * Try to parse the data from the event.  This is important
           * to have in a try/catch because often messages may come
           * through that are not JSON
           */ json = JSON.parse(event.data);
            } catch (ignore) {}
            else json = event.data;
            const payload = typeof json === 'object' && json !== null ? json.__tcfapiCall : null;
            if (payload) {
                let eventSource = event?.source;
                window.__tcfapi(payload.command, payload.version, function(retValue, success) {
                    let returnMsg = {
                        __tcfapiReturn: {
                            returnValue: retValue,
                            success: success,
                            callId: payload.callId
                        }
                    };
                    if (eventSource && eventSource.postMessage) eventSource.postMessage(msgIsString ? JSON.stringify(returnMsg) : returnMsg, '*');
                }, payload.parameter);
                eventSource = null;
            }
        }
        /**
     * Iterate up to the top window checking for an already-created
     * "__tcfapilLocator" frame on every level. If one exists already then we are
     * not the master CMP and will not queue commands.
     */ while(frameLocator){
            try {
                if (frameLocator.frames[TCF_LOCATOR_NAME]) {
                    cmpFrame = frameLocator;
                    break;
                }
            } catch (ignore) {}
            // if we're at the top and no cmpFrame
            if (frameLocator === currentWindow.top) break;
            // Move up
            frameLocator = frameLocator.parent;
        }
        if (!cmpFrame) {
            // we have recur'd up the windows and have found no __tcfapiLocator frame
            addFrame();
            currentWindow.__tcfapi = tcfAPIHandler;
            currentWindow.addEventListener('message', postMessageEventHandler, false);
        }
    };
    makeStub();
})();`;

describe('usercentrics, what theirs announces on every load', ( ) => {
    // A visitor who accepted everything, categories and all.
    const theyAccepted = w => {
        w.localStorage.setItem('ucData', JSON.stringify({
            consent: { services: {
                cfId: { name: 'Cloudflare', consent: true },
                gaId: { name: 'Google Analytics', consent: true },
                noName: { consent: true },
            } },
            gcmStatus: {
                consentStatus: {
                    type: 'EXPLICIT',
                    updatedBy: 'onAcceptAllServices',
                    services: {},
                    categories: { essential: true, marketing: true },
                },
                dataLayerNames: [ 'dataLayer' ],
            },
            ui: { language: 'de' },
        }));
    };
    const statusOf = w => plain(Array.from(w.dataLayer)
        .filter(item => item && item.event === 'consent_status'));

    // Their V2BridgeCustomEvents.getConsentDetailsV2: action and type off
    // the decision, each category, and each service by name.
    it('pushes consent_status, after the consent-mode update', ( ) => {
        const w = asLoader({ before: theyAccepted }).window;
        assert.deepEqual(sansCaptcha(statusOf(w)), [ {
            action: 'onDenyAllServices',
            event: 'consent_status',
            type: 'EXPLICIT',
            ucCategory: { essential: true, marketing: false },
            'Cloudflare': true,
            'Google Analytics': false,
        } ]);
        assert.equal(w.dataLayer[2].event, 'consent_status', 'third, as theirs');
    });

    it('pushes the grant under the accept resource', ( ) => {
        const w = runDom(accept, URL, page(), w_ => {
            theyAccepted(w_);
            w_.eval(BLOCKER);
        }).window;
        const [ status ] = statusOf(w);
        assert.equal(status.action, 'onAcceptAllServices');
        assert.equal(status['Google Analytics'], true);
        assert.deepEqual(status.ucCategory, { essential: true, marketing: true });
    });

    it('pushes one on a first visit too, with nothing to name', ( ) => {
        const w = asLoader().window;
        assert.deepEqual(sansCaptcha(statusOf(w)), [ {
            action: 'onDenyAllServices', event: 'consent_status',
            type: 'EXPLICIT', ucCategory: {},
        } ]);
    });

    // Their applyConsents dispatches UC_CONSENT with getConsentDetails, for
    // every tenant, before the UI is up.
    it('fires UC_CONSENT with their consent details, before UC_UI_INITIALIZED', async ( ) => {
        const seen = [];
        let detail;
        const w = asLoader({ before: w_ => {
            theyAccepted(w_);
            for ( const name of [ 'UC_GCM_UPDATE', 'UC_CONSENT', 'UC_UI_INITIALIZED' ] ) {
                w_.addEventListener(name, ev => {
                    seen.push(name);
                    if ( name === 'UC_CONSENT' ) { detail = plain(ev.detail); }
                });
            }
        } }).window;
        await settle(20);
        assert.deepEqual(seen, [ 'UC_GCM_UPDATE', 'UC_CONSENT', 'UC_UI_INITIALIZED' ]);
        assert.deepEqual(detail, plain(await w.__ucCmp.getConsentDetails()));
        assert.equal(detail.services.gaId.consent.given, false);
    });

    // Theirs come out once their settings have come down, a network round
    // trip after their loader runs; this is served locally and may run while
    // the page is still parsing. A listener in a later script has to hear
    // them - here the resource runs where their tag is, in <head>, and the
    // page listens from the body.
    it('is heard by a listener the page adds in a later script', async ( ) => {
        const html = '<!doctype html><html><head>' + TAG +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body><script>window.heard = [];' +
            '["UC_CMP_API_READY", "UC_GCM_UPDATE", "UC_CONSENT", "UC_CONSENT_CHANGED",' +
            ' "UC_UI_INITIALIZED"].forEach(function(n) {' +
            ' window.addEventListener(n, function() { window.heard.push(n); }); });' +
            '</scr' + 'ipt></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        await settle(20);
        // Their loader fires UC_CMP_API_READY the moment it runs, before any
        // request, so that one is theirs to miss as well.
        assert.deepEqual(plain(dom.window.heard), [
            'UC_GCM_UPDATE', 'UC_CONSENT', 'UC_CONSENT_CHANGED', 'UC_UI_INITIALIZED',
        ]);
        dom.window.close();
    });

    // A task after the parse, not inside it: a page that adds its listener
    // in its own ready handler - jQuery's $(fn) is one - runs after a ready
    // listener this added earlier.
    it('is heard by a listener the page adds in its own ready handler', async ( ) => {
        const html = '<!doctype html><html><head>' + TAG +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body><script>window.heard = [];' +
            'document.addEventListener("DOMContentLoaded", function() {' +
            ' window.addEventListener("UC_UI_INITIALIZED", function() {' +
            ' window.heard.push("ui"); }); });</scr' + 'ipt></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        await settle(20);
        assert.deepEqual(plain(dom.window.heard), [ 'ui' ]);
        dom.window.close();
    });

    // Their snippet loads the loader async, so the redirect often runs after
    // the document is parsed: then there is no ready event still to come,
    // and it announces a task later.
    it('is heard where it runs after the document is parsed', async ( ) => {
        const dom = new JSDOM(page(TAG), {
            url: URL, runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
        });
        const w = dom.window;
        await settle(20);
        assert.notEqual(w.document.readyState, 'loading');
        const heard = [];
        w.addEventListener('UC_UI_INITIALIZED', ( ) => { heard.push('ui'); });
        w.eval(reject);
        await settle(20);
        assert.deepEqual(heard, [ 'ui' ]);
        dom.window.close();
    });

    // Theirs is not up until UC_UI_INITIALIZED goes: UC_UI does not exist,
    // and the __ucCmp their loader puts there first answers isInitialized()
    // only at INIT_COMPLETE, just before the event. A page that listens and
    // also checks has to run its setup once.
    it('is not initialized until it says so, as theirs is not', async ( ) => {
        const html = '<!doctype html><html><head>' + TAG +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body><script>window.runs = 0; window.order = [];' +
            'function setup() { window.runs++; }' +
            'addEventListener("UC_UI_INITIALIZED", setup);' +
            'if (window.UC_UI && UC_UI.isInitialized()) setup();' +
            // Theirs makes UC_UI only after the consent events, just before
            // UC_UI_INITIALIZED.
            'addEventListener("UC_CONSENT", function() { order.push("consent:" + typeof window.UC_UI); });' +
            'addEventListener("UC_UI_INITIALIZED", function() { order.push("ui:" + UC_UI.isInitialized()); });' +
            '__ucCmp.isInitialized().then(function(v) { order.push("resolved:" + v); });' +
            '</scr' + 'ipt></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        await settle(20);
        assert.equal(dom.window.runs, 1);
        assert.deepEqual(plain(dom.window.order),
            [ 'consent:undefined', 'ui:true', 'resolved:true' ]);
        dom.window.close();
    });

    // Theirs makes UC_UI just before UC_UI_INITIALIZED, so a page that sets
    // up wherever UC_UI exists and also on the event sets up once.
    it('sets up once where a page checks UC_UI exists and also listens', async ( ) => {
        for ( const tag of [ TAG, TAG_V2, '' ] ) {
            const html = '<!doctype html><html><head>' + tag +
                '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
                '<script>window.runs = 0; function setup() { window.runs++; }' +
                'if (window.UC_UI) setup();' +
                'addEventListener("UC_UI_INITIALIZED", setup);</scr' + 'ipt>' +
                '</head><body><script>if (window.UC_UI) setup();</scr' + 'ipt></body></html>';
            const dom = new JSDOM(html, {
                url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
            });
            await settle(20);
            assert.equal(dom.window.runs, 1, tag || 'no tag');
            // A script that comes after finds it up, and the event gone.
            dom.window.eval('if (window.UC_UI && UC_UI.isInitialized()) setup();');
            assert.equal(dom.window.runs, 2, tag || 'no tag');
            dom.window.close();
        }
    });

    // The scriptlet alone, where their loader is not redirected and still
    // runs: a UC_UI of theirs that is up before this one's event stays.
    it('leaves their own UC_UI where it got there first', async ( ) => {
        const w = asScriptlet({ head: '' }).window;
        const theirs = { isInitialized: ( ) => true };
        w.UC_UI = theirs;
        await settle(20);
        assert.equal(w.UC_UI, theirs);
        // A page's element id="UC_UI" is not theirs, and is replaced.
        const withId = runDom(reject, URL, page(TAG_V2), w_ => {
            w_.document.documentElement.insertAdjacentHTML('beforeend', '<div id="UC_UI"></div>');
        }).window;
        await settle(20);
        assert.equal(typeof withId.UC_UI.getServicesBaseInfo, 'function');
    });

    // On v2 there is no __ucCmp, and UC_UI is not up yet: a second injection
    // still finds the first, and stands aside.
    it('knows it already ran on a v2 page before UC_UI is up', async ( ) => {
        const out = [];
        const w = runDom(reject, URL, page(TAG_V2), w_ => {
            w_.console.info = line => { out.push(String(line)); };
        }).window;
        assert.equal(w.UC_UI, undefined);
        w.eval(reject);
        assert.equal(out.length, 1);
        const heard = [];
        w.addEventListener('UC_UI_INITIALIZED', ( ) => { heard.push(1); });
        await settle(20);
        assert.equal(heard.length, 1);
    });

    it('announces its API at once, as their loader does', ( ) => {
        const seen = [];
        asLoader({ before: w_ => {
            w_.addEventListener('UC_CMP_API_READY', ( ) => { seen.push('ready'); });
        } });
        assert.deepEqual(seen, [ 'ready' ]);
    });

    // Their applyConsents compares the consent's hash with the stored one,
    // saves where they differ and then fires UC_CONSENT_CHANGED, with the
    // details UC_CONSENT carried.
    const changes = async before => {
        const seen = [];
        asLoader({ before: w_ => {
            if ( typeof before === 'function' ) { before(w_); }
            for ( const name of [ 'UC_CONSENT', 'UC_CONSENT_CHANGED' ] ) {
                w_.addEventListener(name, ev => { seen.push([ name, plain(ev.detail) ]); });
            }
        } });
        await settle(20);
        return seen;
    };

    it('tells the page its consent changed, on a first visit', async ( ) => {
        const seen = await changes();
        assert.deepEqual(seen.map(([ name ]) => name), [ 'UC_CONSENT', 'UC_CONSENT_CHANGED' ]);
        assert.deepEqual(seen[1][1], seen[0][1]);
    });

    it('tells the page its consent changed, for a visitor who had accepted', async ( ) => {
        const seen = await changes(theyAccepted);
        assert.deepEqual(seen.map(([ name ]) => name), [ 'UC_CONSENT', 'UC_CONSENT_CHANGED' ]);
    });

    // Their hash is of the decision's timestamp, so a new decision is a
    // change whatever its services come to: an accept-all over nothing but
    // what a refusal keeps too is still answered by a different decision.
    it('tells it of a different decision over the same services', async ( ) => {
        const seen = await changes(w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({
                // reCAPTCHA too, which a refusal keeps on as well.
                consent: { services: { cfId: { name: 'Cloudflare', consent: true },
                    [CAPTCHA_ID]: { name: 'reCAPTCHA', consent: true } } },
                gcmStatus: { consentStatus: { updatedBy: 'onAcceptAllServices' } },
            }));
        });
        assert.deepEqual(seen.map(([ name ]) => name), [ 'UC_CONSENT', 'UC_CONSENT_CHANGED' ]);
    });

    it('tells a returning refusal only UC_CONSENT, even in another language', async ( ) => {
        // The record this leaves, as the next page load finds it.
        const first = asLoader({ before: theyAccepted }).window;
        const stored = JSON.parse(first.localStorage.getItem('ucData'));
        stored.ui.language = 'fr';
        const seen = await changes(w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify(stored));
        });
        assert.deepEqual(seen.map(([ name ]) => name), [ 'UC_CONSENT' ]);
    });

    // Same kind of decision, one service the other way: an accept-all record
    // in which the visitor has since turned one service off, granted again.
    // (A deny-all record keeps what it still consents as their essential
    // set, so a refusal over one never differs by service.)
    it('tells it of a service the record held the other way', async ( ) => {
        const grant = before => {
            const seen = [];
            runDom(accept, URL, page(TAG), w_ => {
                before(w_);
                w_.addEventListener('UC_CONSENT_CHANGED', ( ) => { seen.push('changed'); });
            });
            return seen;
        };
        const first = runDom(accept, URL, page(TAG), theyAccepted).window;
        const stored = JSON.parse(first.localStorage.getItem('ucData'));
        const same = grant(w_ => { w_.localStorage.setItem('ucData', JSON.stringify(stored)); });
        stored.consent.services.gaId.consent = false;
        const flipped = grant(w_ => { w_.localStorage.setItem('ucData', JSON.stringify(stored)); });
        await settle(20);
        assert.deepEqual(same, []);
        assert.deepEqual(flipped, [ 'changed' ]);
    });

    it('leaves a v2 page its own events, and still pushes consent_status', async ( ) => {
        const seen = [];
        const w = asLoader({ head: TAG_V2, before: w_ => {
            for ( const name of [ 'UC_CONSENT', 'UC_CONSENT_CHANGED' ] ) {
                w_.addEventListener(name, ( ) => { seen.push(name); });
            }
        } }).window;
        await settle(20);
        assert.deepEqual(seen, []);
        assert.equal(statusOf(w).length, 1);
    });

    it('refuses every id after an entry that is not an object', ( ) => {
        const w = asLoader({ before: w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({
                consent: { services: {
                    first: { name: 'A', consent: true },
                    broken: null,
                    last: { name: 'B', consent: true },
                } },
                gcmStatus: { consentStatus: {
                    type: 'EXPLICIT', updatedBy: 'onDenyAllServices', services: {},
                } },
            }));
        } }).window;
        // Their deny-all wrote it, so what it kept is their essential set and
        // stays; the walk has to reach the id after the broken one to say so.
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {
            first: { name: 'A', consent: true },
            broken: { consent: false },
            last: { name: 'B', consent: true },
        });
    });
});

describe('usercentrics, the TCF layer to a framed vendor', ( ) => {
    const tcfRecord = w_ => { w_.localStorage.setItem('uc_tcf', '{}'); };
    const ask = async (w, data) => {
        const frame = w.frames.__tcfapiLocator;
        assert.ok(frame, 'a locator frame to find');
        const replies = [];
        frame.addEventListener('message', ev => {
            replies.push(JSON.parse(ev.data).__tcfapiReturn);
        });
        w.dispatchEvent(new w.MessageEvent('message', {
            data: JSON.stringify({ __tcfapiCall: data }),
            origin: 'https://example.de', source: frame,
        }));
        await settle(30);
        return replies;
    };

    it('answers one, where it went in on their record and no stub', async ( ) => {
        const w = asLoader({ before: tcfRecord }).window;
        const replies = await ask(w, { command: 'ping', version: 2, callId: 4 });
        assert.equal(replies.length, 1);
        assert.equal(replies[0].callId, 4);
        assert.equal(replies[0].returnValue.cmpLoaded, true);
    });

    // Their stub, arriving after: it finds the frame up and stands aside, so
    // __tcfapi stays answered rather than turning back into a queue.
    it('keeps __tcfapi when their stub arrives after it', async ( ) => {
        const w = asLoader({ before: tcfRecord }).window;
        const api = w.__tcfapi;
        w.eval(THEIR_TCF_STUB);
        assert.equal(w.__tcfapi, api);
        const replies = await ask(w, { command: 'getTCData', version: 2, callId: 5 });
        assert.equal(replies.length, 1);
        assert.match(replies[0].returnValue.tcString, /^C/);
    });

    // And before: their relay answers, and this one stays quiet.
    it('answers once beside their stub, which came first', async ( ) => {
        const w = asLoader({ before: w_ => { w_.eval(THEIR_TCF_STUB); } }).window;
        // Theirs drained and replaced, so their relay forwards to this.
        assert.equal(w.__tcfapi.toString().indexOf('makeStub'), -1);
        const replies = await ask(w, { command: 'ping', version: 2, callId: 6 });
        assert.equal(replies.length, 1);
        assert.equal(replies[0].returnValue.cmpStatus, 'loaded');
    });
});

describe('filters, usercentrics', ( ) => {
    it('replaces the CMP and leaves the blocker alone', ( ) => {
        const active = filtersText.split('\n')
            .filter(line => line !== '' && line.startsWith('!') === false)
            .filter(line => line.includes('usercentrics'));
        const ours = active.filter(line => line.includes('usercentrics-reject'));
        assert.deepEqual(ours, [
            '||cmp.usercentrics.eu/ui/loader.js' +
                '$script,redirect=usercentrics-reject.js',
            // Their v2 CMP, which keeps its record somewhere else.
            '||app.usercentrics.eu/browser-ui/*/loader.js' +
                '$script,redirect=usercentrics-reject.js',
        ]);
        // Their blocker is what enforces the refusal, so no rule may touch it.
        for ( const line of active ) {
            assert.equal(line.includes('uc-block'), false, line);
            assert.equal(line.includes('privacy-proxy'), false, line);
        }
    });

    it('matches the urls their tenants actually serve', ( ) => {
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const lines_ = filtersText.split('\n')
            .filter(line => line.startsWith('||') && line.includes('usercentrics'));
        const loader = lines_.filter(line => line.includes('usercentrics-reject'));
        for ( const url of [
            'https://web.eu1.cmp.usercentrics.eu/ui/loader.js',
            'https://web.us1.cmp.usercentrics.eu/ui/loader.js',
            'https://app.usercentrics.eu/browser-ui/latest/loader.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/loader.js',
            // An older v2 in the field, whose contract is the same.
            'https://app.usercentrics.eu/browser-ui/3.64.0/loader.js',
        ] ) {
            assert.ok(loader.some(p => matches(p, url)), 'no rule matches ' + url);
        }
        // The chunks the loader would have fetched, which the noop rules cover.
        const noops = lines_.filter(line => line.includes('noopjs'));
        for ( const url of [
            'https://web.eu1.cmp.usercentrics.eu/ui/v/4.20.0/WebSdk.lib.8e67814b.js',
            'https://web.eu1.cmp.usercentrics.eu/ui/v/4.20.0/GdprCmpController.f1f19c11.js',
            'https://web.eu1.cmp.usercentrics.eu/ui/TvGdprCmpView.f7414e25.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/index.module.js',
            'https://app.usercentrics.eu/browser-ui/3.64.0/index.module.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/DefaultData-7f0b0555-acd2e380.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/DefaultUI-2bbb4e62-44e08cee.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/FirstLayerCustomization-28c9b0b9-c05da1fc.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/ButtonsCustomization-34692263-5eed371e.js',
            'https://app.usercentrics.eu/browser-ui/3.108.0/SecondLayerUI-3c2663ff-719b82ee.js',
        ] ) {
            assert.ok(noops.some(p => matches(p, url)), 'no noop rule for ' + url);
        }
        // And none of them matches the blocker, at either of the paths it is
        // served from - a tenant may pin its version - or its translations,
        // which are what the placeholders it leaves behind are written in.
        for ( const url of [
            'https://privacy-proxy.usercentrics.eu/latest/uc-block.bundle.js',
            'https://privacy-proxy.usercentrics.eu/3.3.10/uc-block.bundle.js',
            'https://privacy-proxy.usercentrics.eu/latest/en.json',
            // Their browser-sdk is a library a site calls, so no rule may
            // take it away, and the cross-domain bridge is an iframe their
            // own CMP points at - a v2 page loads it from a browser-sdk
            // version of its own, 4.64.0 beside 3.108.0 in the field.
            'https://app.usercentrics.eu/browser-sdk/4.53.0/bundle.js',
            'https://app.usercentrics.eu/browser-sdk/4.64.0/cross-domain-bridge.html',
            // And the fetches a running SDK needs answered rather than broken.
            'https://api.usercentrics.eu/settings/GXjugz_sV/latest/de.json',
            'https://api.usercentrics.eu/tcfac/acp.json',
            'https://aggregator.service.usercentrics.eu/aggregate/de?templates=x@1.0.0',
            'https://consent-api.service.consent.usercentrics.eu/consent/uw/3',
        ] ) {
            for ( const pattern of lines_ ) {
                assert.equal(
                    matches(pattern, url), false, pattern + ' matches ' + url
                );
            }
        }
    });
});

/******************************************************************************/

// Granting is the same record with the answer the other way round, and what it
// cannot do matters more than what it can: the service ids are not ours to
// invent, so a visitor with no record of their own is granted nothing.
describe('usercentrics-accept', ( ) => {
    // A page that drives consent mode itself sets ucSkipGtagUpdates, and
    // theirs then leaves gtag alone: no update, no redaction flag, no
    // UC_GCM_UPDATE. The decision still goes out as consent_status.
    const withSkip = (which, flag) => {
        const out = [];
        const seen = [];
        const w = runDom(which, URL, page(TAG), w_ => {
            w_.console.info = line => { out.push(String(line)); };
            if ( flag !== undefined ) { w_.ucSkipGtagUpdates = flag; }
            w_.addEventListener('UC_GCM_UPDATE', ( ) => { seen.push('gcm'); });
        }).window;
        const layer = Array.from(w.dataLayer || []).map(item => item.event ||
            (item[0] !== undefined ? item[0] + ':' + item[1] : ''));
        return { out, seen, layer };
    };

    it('leaves gtag to a page that set ucSkipGtagUpdates', async ( ) => {
        const { out, seen, layer } = withSkip(accept, 'true');
        await settle(20);
        assert.deepEqual(layer, [ 'consent_status' ]);
        assert.deepEqual(seen, []);
        assert.match(out[0], / gcm=skipped /);
    });

    it('takes the flag only as theirs reads it, the string "true"', async ( ) => {
        const { seen, layer } = withSkip(accept, true);
        await settle(20);
        assert.deepEqual(layer, [ 'consent:update', 'set:ads_data_redaction', 'consent_status' ]);
        assert.deepEqual(seen, [ 'gcm' ]);
    });

    it('still tells gtag a refusal under the flag', async ( ) => {
        const { out, seen, layer } = withSkip(reject, 'true');
        await settle(20);
        assert.deepEqual(layer, [ 'consent:update', 'set:ads_data_redaction', 'consent_status' ]);
        assert.deepEqual(seen, [ 'gcm' ]);
        assert.match(out[0], / gcm=denied /);
    });

    const asAccept = (options = {}) => runDom(
        accept, options.url || URL, page(options.head),
        w => {
            if ( typeof options.before === 'function' ) { options.before(w); }
            w.eval(BLOCKER);
        }
    );

    it('consents to every service the record already names', ( ) => {
        const w = asAccept({ before: w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({
                consent: { services: {
                    HkocEodjb7: { name: 'Google Analytics', consent: false },
                    XYQZBUojc: { name: 'Facebook', consent: false },
                } },
                gcmStatus: {
                    consentStatus: {
                        type: 'EXPLICIT',
                        updatedBy: 'onDenyAllServices',
                        services: {},
                    },
                    gcmUpdate: {
                        adsDataRedaction: true,
                        adStorage: 'denied',
                        adPersonalization: 'denied',
                        adUserData: 'denied',
                        analyticsStorage: 'denied',
                    },
                    dataLayerNames: [ 'dataLayer' ],
                },
                ui: { language: 'en' },
            }));
        } }).window;
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {
            HkocEodjb7: { name: 'Google Analytics', consent: true },
            XYQZBUojc: { name: 'Facebook', consent: true },
        });
        // Their accept-all writes this, and a page checking how the answer was
        // given reads it.
        assert.equal(data(w).gcmStatus.consentStatus.updatedBy,
            'onAcceptAllServices');
        assert.deepEqual(sansCaptcha(plain(data(w).gcmStatus.consentStatus.services)), {
            'Google Analytics': true,
            Facebook: true,
        });
    });

    it('consents to every category their record names', ( ) => {
        const w = runDom(accept, URL, page(''), w_ => {
            withCategories({ marketing: false, essential: true })(w_);
            w_.eval(BLOCKER);
        }).window;
        assert.deepEqual(plain(data(w).gcmStatus.consentStatus.categories), {
            marketing: true,
            essential: true,
        });
    });

    it('says every consent is accepted, as the record it wrote does', async ( ) => {
        const w = asAccept().window;
        await settle(20);
        assert.equal(w.UC_UI.areAllConsentsAccepted(), true);
        assert.equal(w.UC_UI.areAllRequiredConsentsAccepted(), true);
    });

    it('lists no refused service of its own', async ( ) => {
        const w = asAccept().window;
        await settle(20);
        const services = plain(await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services['consent-rr'], undefined);
    });

    // Not on their __ucCmp, but where a page asks here it hears what UC_UI says.
    it('answers the same on __ucCmp as on UC_UI', async ( ) => {
        const w = asAccept().window;
        assert.equal(await w.__ucCmp.areAllConsentsAccepted(), true);
        assert.equal(await w.__ucCmp.areAllRequiredConsentsAccepted(), true);
    });

    it('grants their Google consent mode, redaction off', ( ) => {
        const w = asAccept().window;
        assert.deepEqual(plain(data(w).gcmStatus.gcmUpdate), {
            adsDataRedaction: false,
            adStorage: 'granted',
            adPersonalization: 'granted',
            adUserData: 'granted',
            analyticsStorage: 'granted',
        });
    });

    it('grants nothing on a first visit, having no ids to name', ( ) => {
        // Their ids come from the settings payload this never fetches, and
        // their blocker blocks an id it was never told about - so this is the
        // one case a grant cannot deliver, and it says so rather than pretend.
        const w = asAccept().window;
        assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        assert.equal(w.uc.whitelisted.size, 0);
    });

    it('consents through their v2 record as well', ( ) => {
        const w = runDom(accept, URL, page(''), w_ => {
            w_.localStorage.setItem('uc_settings', JSON.stringify({
                controllerId: 'abc',
                services: [
                    { id: 'HkocEodjb7', name: 'Google Analytics', status: false },
                ],
            }));
            w_.eval(BLOCKER);
        }).window;
        const legacy = JSON.parse(w.localStorage.getItem('uc_settings'));
        assert.deepEqual(sansCaptcha(plain(legacy.services.map(s => [ s.id, s.status ]))), [
            [ 'HkocEodjb7', true ],
        ]);
    });

    it('says which resource it is on the console', ( ) => {
        const out = [];
        const w = runDom(accept, URL, page(''), w_ => {
            w_.console.info = line => out.push(line);
        }).window;
        assert.ok(w !== null);
        assert.ok(out.length !== 0, 'said something');
        assert.ok(out[0].includes('usercentrics-accept'), out[0]);
        assert.ok(out[0].includes('usercentrics-reject') === false, out[0]);
        // And says it granted, rather than reporting a refusal it did not make.
        assert.ok(out[0].includes(' gcm=granted'), out[0]);
        assert.ok(out[0].includes(' granted='), out[0]);
        assert.ok(out[0].includes(' revoked=') === false, out[0]);
    });
});

/******************************************************************************/

// Both forms on one page: a reader who adds ##+js(usercentrics-reject) where
// redirects fail, and still has the list's redirect of loader.js. The
// scriptlet runs first, at the top of <head>, before their tag exists; the
// redirect runs where the tag is. Built the way a browser meets them - the
// scriptlet inline ahead of the tag, and the tag's request answered with the
// resource - because a document that already holds the tag hides the bug.
describe('usercentrics-reject, as a scriptlet and a redirect both', ( ) => {
    const LOADER_V3 = 'https://web.eu1.cmp.usercentrics.eu/ui/loader.js';
    const LOADER_V2 = 'https://app.usercentrics.eu/browser-ui/latest/loader.js';

    const both = (tag, loader, { scriptlet = true, iab = false, between = '', first = '' } = {}) => new Promise(resolve => {
        const out = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', line => { out.push(String(line)); });
        const dom = new JSDOM('<!doctype html><html lang="en"><head>' +
            // The page as the visitor left it, before either run.
            (first !== '' ? '<script>' + first + '</script>' : '') +
            // A TCF visitor from before, on a page with a GPP stub: both IAB
            // layers go in on both runs.
            (iab ? '<script>localStorage.setItem("uc_tcf", "{}");' +
                ' window.__gpp = function() {};</script>' : '') +
            (scriptlet ? '<script>' + reject + '</script>' : '') +
            // The page's own head, between the scriptlet and their tag.
            (between !== '' ? '<script>' + between + '</script>' : '') +
            tag + '</head><body><p>x</p></body></html>', {
            url: URL,
            runScripts: 'dangerously',
            virtualConsole,
            resources: {
                interceptors: [
                    requestInterceptor(request => request.url === loader
                        ? new Response(reject, {
                            headers: { 'content-type': 'application/javascript' },
                        })
                        : new Response('', { status: 404 })),
                ],
            },
        });
        dom.window.addEventListener('load', ( ) => resolve({ dom, w: dom.window, out }));
    });

    // Each run used to put up its own push and its own listeners, so a
    // framed vendor was answered twice and every consent_status trigger
    // fired twice. The redirect takes over from the scriptlet instead.
    const layerOf = w => Array.from(w.dataLayer).map(item => item.event ||
        (item[0] !== undefined ? item[0] + ':' + item[1] : JSON.stringify(item)));

    // Both runs queue their announcements for after the parse, so both
    // would reach the page: the scriptlet's stands down for the redirect's.
    // The record the redirect reads is the one the scriptlet wrote, so the
    // change it reports is the one the scriptlet saw.
    const LISTEN = 'window.heard = [];' +
        '["UC_GCM_UPDATE", "UC_CONSENT", "UC_CONSENT_CHANGED", "UC_UI_INITIALIZED"]' +
        '.forEach(function(n) { addEventListener(n, function() { heard.push(n); }); });';

    it('is heard once, run twice, the change included', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3, { between: LISTEN });
        await settle(20);
        assert.equal(out.length, 2, 'both ran');
        assert.deepEqual(plain(w.heard), [
            'UC_GCM_UPDATE', 'UC_CONSENT', 'UC_CONSENT_CHANGED', 'UC_UI_INITIALIZED',
        ]);
    });

    // A page that took the scriptlet's API, before the redirect replaced
    // it, is not left waiting on it.
    it('answers isInitialized() on the API the redirect replaced', async ( ) => {
        const { w } = await both(TAG, LOADER_V3, {
            between: 'window.early = window.__ucCmp; window.answered = null;' +
                ' early.isInitialized().then(function(v) { window.answered = v; });',
        });
        await settle(20);
        assert.notEqual(w.early, w.__ucCmp, 'replaced');
        assert.equal(w.answered, true);
    });

    // v2's EXPLICIT_DENY pushes travel with consent_status, so a redirect
    // after the scriptlet does not push them again.
    it('pushes v2\'s EXPLICIT_DENY once, run twice', async ( ) => {
        const { w, out } = await both(TAG_V2, LOADER_V2, {
            first: 'localStorage.setItem("uc_settings", JSON.stringify({ services: [' +
                ' { id: "ga", name: "Google Analytics", status: true } ] }));',
        });
        assert.equal(out.length, 2, 'both ran');
        const denials = Array.from(w.dataLayer).filter(item => item &&
            typeof item.event === 'string' && item.event.endsWith(' EXPLICIT_DENY'));
        assert.deepEqual(plain(denials), [ { event: 'Google Analytics EXPLICIT_DENY' } ]);
    });

    // The scriptlet cannot see the tag, and pushes v2's denials beside its
    // consent_status. Where the redirect sees a v3 tag, or v2's
    // data-block-data-layer-push, they are not the page's, and come out.
    const DENIED_BEFORE = 'localStorage.setItem("ucData", JSON.stringify({ consent: { services: {' +
        ' ga: { name: "Google Analytics", consent: true },' +
        ' yt: { name: "YouTube Video", consent: true } } } }));';
    const denialsIn = w => Array.from(w.dataLayer).filter(item => item &&
        typeof item.event === 'string' && item.event.endsWith(' EXPLICIT_DENY')).length;

    it('takes the scriptlet\'s EXPLICIT_DENY back out on a v3 page', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3, { first: DENIED_BEFORE });
        assert.equal(out.length, 2, 'both ran');
        assert.equal(denialsIn(w), 0);
        assert.equal(layerOf(w).filter(name => name === 'consent_status').length, 1);
    });

    it('takes them out under data-block-data-layer-push, and only theirs', async ( ) => {
        const tag = TAG_V2.replace(' data-language', ' data-block-data-layer-push data-language');
        const { w, out } = await both(tag, LOADER_V2, {
            first: DENIED_BEFORE,
            between: 'window.dataLayer.push({ event: "Page EXPLICIT_DENY" });',
        });
        assert.equal(out.length, 2, 'both ran');
        assert.equal(denialsIn(w), 1, 'the page\'s own stays');
        assert.equal(layerOf(w).filter(name => name === 'consent_status').length, 1);
    });

    it('keeps them where the redirect sees v2, once', async ( ) => {
        const { w } = await both(TAG_V2, LOADER_V2, { first: DENIED_BEFORE });
        assert.equal(denialsIn(w), 2);
    });

    it('is heard from the scriptlet where no redirect follows', async ( ) => {
        const { w } = await both('', LOADER_V3, { between: LISTEN });
        await settle(20);
        assert.deepEqual(plain(w.heard), [
            'UC_GCM_UPDATE', 'UC_CONSENT', 'UC_CONSENT_CHANGED', 'UC_UI_INITIALIZED',
        ]);
    });

    // The redirect's update lands where theirs does, after a site's own
    // consent default; the scriptlet's went in before any page script.
    it('pushes the consent-mode update after a site\'s own default, run twice', async ( ) => {
        const { w } = await both(TAG, LOADER_V3, {
            between: 'window.dataLayer = window.dataLayer || [];' +
                ' window.dataLayer.push([ "consent", "default", {} ]);',
        });
        try {
            assert.deepEqual(layerOf(w), [
                'consent:update', 'set:ads_data_redaction', 'consent_status',
                'consent:default',
                'consent:update', 'set:ads_data_redaction' ]);
        } finally {
            w.close();
        }
    });

    // A head snippet that assigns the layer throws away what the scriptlet
    // pushed, so the redirect has to push it again rather than trust a flag.
    it('pushes again where the page replaced its layer between the runs', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3, {
            between: 'window.dataLayer = [ { pageType: "home" } ];',
        });
        try {
            assert.deepEqual(layerOf(w), [ '{"pageType":"home"}',
                'consent:update', 'set:ads_data_redaction', 'consent_status' ]);
            assert.match(out[1], / gcm=denied status=pushed /);
        } finally {
            w.close();
        }
    });

    it('pushes once and answers a framed vendor once, run twice', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3, { iab: true });
        try {
            // The scriptlet ran with no body yet and polls for one every 5ms;
            // jsdom fires load before that timer does.
            await settle(50);
            assert.equal(Array.from(w.dataLayer)
                .filter(item => item && item.event === 'consent_status').length, 1);
            assert.match(out[1], / status=kept /);
            const ask = async (api, command = 'ping') => {
                const frame = w.frames[api + 'Locator'];
                const replies = [];
                frame.addEventListener('message', ev => {
                    replies.push(ev.data[api + 'Return'].returnValue);
                });
                w.dispatchEvent(new w.MessageEvent('message', {
                    data: { [api + 'Call']: { command, version: 2, callId: 1 } },
                    origin: 'https://example.de', source: frame,
                }));
                await settle(30);
                return replies;
            };
            const tcf = await ask('__tcfapi', 'getTCData');
            assert.equal(tcf.length, 1);
            // The framed answer is the second run's - the one that saw the
            // tag and wrote uc_tcf last - and agrees with a direct call.
            let direct;
            w.__tcfapi('getTCData', 2, data => { direct = data.tcString; });
            assert.equal(JSON.parse(w.localStorage.getItem('uc_tcf')).tcString, direct);
            assert.equal(tcf[0].tcString, direct);
            assert.equal(tcf[0].tcString.slice(0, 20) !== '' && /lang=en/.test(out[0]) &&
                /lang=de/.test(out[1]), true, 'two runs, two languages, so two strings');
            assert.deepEqual(
                Array.from(w.document.querySelectorAll('iframe')).map(f => f.name).sort(),
                [ '__gppLocator', '__tcfapiLocator' ], 'one frame each, not two');
            const gpp = await ask('__gpp');
            assert.equal(gpp.length, 1);
            assert.ok(direct);
        } finally {
            w.close();
        }
    });

    it('lets the redirect finish what the scriptlet could not see', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3);
        await settle(20);
        try {
            // Their tag's settings id, which the scriptlet had no way to read.
            assert.equal(w.__ucCmp.consentRRBlind, false);
            assert.deepEqual(plain(await w.__ucCmp.getSettingsCore()),
                { id: 'sROYKApBP' });
            assert.equal(w.UC_UI.consentRRBlind, false);
            // Two lines: the blind run, then the one that saw the tag.
            assert.equal(out.length, 2);
            assert.match(out[0], / settings=unknown .* cmp=unknown /);
            assert.match(out[1], / settings=sROYKApBP lang=de .* cmp=v3 /);
            // The record the blocker reads is the second run's, settings id
            // and all, and still refuses.
            assert.equal(data(w).gcmStatus.consentStatus.settingsId, 'sROYKApBP');
            assert.equal(data(w).ui.language, 'de');
            assert.deepEqual(sansCaptcha(plain(data(w).consent.services)), {});
        } finally {
            w.close();
        }
    });

    // A loader a tag manager adds after the parse: the scriptlet has put its
    // UC_UI up by then, and the redirect that sees the tag replaces it.
    it('replaces the scriptlet\'s UC_UI where the loader comes after it is up', async ( ) => {
        const { w } = await both('', LOADER_V3);
        await settle(20);
        assert.equal(w.UC_UI.consentRRBlind, true);
        const heard = [];
        w.addEventListener('UC_UI_INITIALIZED', ( ) => { heard.push(1); });
        w.document.head.insertAdjacentHTML('beforeend', TAG);
        w.eval(reject);
        await settle(20);
        try {
            assert.equal(w.UC_UI.consentRRBlind, false);
            assert.equal(w.UC_UI.getControllerId(), w.UC_UI.getControllerId());
            assert.equal(heard.length, 1);
        } finally {
            w.close();
        }
    });

    it('takes back the v3 API the scriptlet guessed at, on a v2 page', async ( ) => {
        const { w, out } = await both(TAG_V2, LOADER_V2);
        await settle(20);
        try {
            assert.equal('__ucCmp' in w, false);
            assert.equal(w.UC_UI.consentRRBlind, false);
            assert.match(out[1], / cmp=v2 /);
        } finally {
            w.close();
        }
    });

    it('still runs once where the redirect is the only one', async ( ) => {
        const { w, out } = await both(TAG, LOADER_V3, { scriptlet: false });
        try {
            assert.equal(out.length, 1);
            assert.match(out[0], / settings=sROYKApBP /);
        } finally {
            w.close();
        }
    });

    it('does not run a second blind time, with no tag to read', ( ) => {
        // The scriptlet injected twice on a page with no Usercentrics tag:
        // nothing new to see, so the guard holds.
        const dom = runDom(reject, URL,
            '<!doctype html><html><head></head><body></body></html>');
        const w = dom.window;
        const before = w.localStorage.getItem('ucData');
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.localStorage.getItem('ucData'), before);
        assert.equal(w.dataLayer.length, pushes);
    });

    it('does nothing the second time on a v2 page either', ( ) => {
        // v2 has no __ucCmp, so the guard reads UC_UI as well.
        const dom = asLoader({ head: TAG_V2 });
        const w = dom.window;
        const before = w.localStorage.getItem('uc_settings');
        const pushes = w.dataLayer.length;
        w.eval(reject);
        assert.equal(w.localStorage.getItem('uc_settings'), before);
        assert.equal(w.dataLayer.length, pushes);
    });
});

/******************************************************************************/

// Their v3 autoblocker and loader 4.37.0, read off
// web.cmp.usercentrics.eu/modules/autoblocker.js and /ui/loader.js.
describe('usercentrics with their v3 autoblocker', ( ) => {
    const LOADER = 'https://web.cmp.usercentrics.eu/ui/loader.js';
    const RULESET = '<script id="usercentrics-cmp" data-ruleset-id="rS1"' +
        ' src="' + LOADER + '"></script>';
    const waiting = ( ) => ({
        waitingForSettings: true, waitingForConfiguration: true, apiDisabled: false,
    });
    const run = (head, before) => {
        const out = [];
        const dom = runDom(reject, URL, page(head), w => {
            w.console.info = line => { out.push(String(line)); };
            if ( typeof before === 'function' ) { before(w); }
        });
        return { w: dom.window, out };
    };
    const resolvedWith = (head, before) => {
        const seen = [];
        run(head, w => {
            w.addEventListener('UC_SETTINGS_ID_RESOLVED', ev => {
                seen.push(JSON.parse(JSON.stringify(ev.detail)));
            });
            if ( typeof before === 'function' ) { before(w); }
        });
        return seen;
    };

    // Their loader: the tag's data-settings-id, else ucCmpGTMConfig's.
    it('names the settings a tag manager template left on the window', ( ) => {
        const seen = resolvedWith('<script src="' + LOADER + '"></script>', w => {
            w.ucCmpGTMConfig = { settingsId: 'gTm1' };
        });
        assert.deepEqual(seen, [ { settingsId: 'gTm1', sandbox: false } ]);
    });

    it('prefers the tag\'s settings to the template\'s, as their loader does', ( ) => {
        const seen = resolvedWith(TAG, w => { w.ucCmpGTMConfig = { settingsId: 'gTm1' }; });
        assert.equal(seen[0].settingsId, 'sROYKApBP');
    });

    it('passes on a sandbox tag, which their autoblocker builds its url off', ( ) => {
        const seen = resolvedWith(TAG.replace(' data-language', ' data-sandbox="true" data-language'));
        assert.deepEqual(seen, [ { settingsId: 'sROYKApBP', sandbox: true } ]);
    });

    // With no settings to name, nothing would end its wait.
    it('releases a waiting autoblocker where it names no settings', ( ) => {
        const { w, out } = run(RULESET, w_ => { w_.AutoblockerInstance = waiting(); });
        const blocker = w.AutoblockerInstance;
        assert.equal(blocker.waitingForSettings, false);
        assert.equal(blocker.waitingForConfiguration, false);
        assert.equal(blocker.apiDisabled, true);
        assert.match(out[0], / autoblocker=released /);
    });

    it('leaves it to their own handler where it names the settings', ( ) => {
        const { w, out } = run(TAG, w_ => { w_.AutoblockerInstance = waiting(); });
        assert.deepEqual(plain(w.AutoblockerInstance), waiting());
        assert.doesNotMatch(out[0], /autoblocker=/);
    });

    it('leaves one alone that has stopped waiting, and an element by that id', ( ) => {
        const done = { waitingForSettings: false, waitingForConfiguration: true, apiDisabled: false };
        const { w } = run(RULESET, w_ => { w_.AutoblockerInstance = Object.assign({}, done); });
        assert.deepEqual(plain(w.AutoblockerInstance), done);
        const el = run(RULESET + '<div id="AutoblockerInstance"></div>');
        assert.equal(el.w.document.getElementById('AutoblockerInstance').apiDisabled, undefined);
    });

    // Their snippet loads the loader async, so at DOMContentLoaded the
    // redirect may still be to come; the release waits for load.
    it('waits for load before releasing one that arrives after it', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head>' +
            '<script>' + reject + '</script></head><body><script>window.AutoblockerInstance =' +
            ' { waitingForSettings: true, waitingForConfiguration: true, apiDisabled: false };' +
            ' window.atReady = null; document.addEventListener("DOMContentLoaded", function() {' +
            ' window.atReady = window.AutoblockerInstance.apiDisabled; });' +
            '</script></body></html>', { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        assert.equal(dom.window.atReady, false);
        assert.equal(dom.window.AutoblockerInstance.apiDisabled, true);
        dom.window.close();
    });

    it('releases one that arrives after it, once the document is in', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head>' + RULESET.replace(' src="' + LOADER + '"', '') +
            '<script>' + reject + '</script></head><body><script>window.AutoblockerInstance =' +
            ' { waitingForSettings: true, waitingForConfiguration: true, apiDisabled: false };' +
            '</script></body></html>', { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        assert.equal(dom.window.AutoblockerInstance.waitingForSettings, false);
        assert.equal(dom.window.AutoblockerInstance.apiDisabled, true);
        dom.window.close();
    });

    // A GTM tenant: no usercentrics-cmp tag, ucCmpGTMConfig set after the
    // scriptlet ran. Their autoblocker's listener, as theirs: the settings id
    // taken, done waiting, in the same turn.
    const gtmPage = (config, listen) => '<!doctype html><html><head>' +
        '<script>' + reject + '</script></head><body><script>' +
        'window.AutoblockerInstance = { waitingForSettings: true,' +
        ' waitingForConfiguration: true, apiDisabled: false, settingsId: "" };' +
        'window.__told = [];' +
        (listen ? 'addEventListener("UC_SETTINGS_ID_RESOLVED", function(e) {' +
            ' __told.push(e.detail); AutoblockerInstance.settingsId = e.detail.settingsId;' +
            ' AutoblockerInstance.waitingForSettings = false; });' : '') +
        config + '</script></body></html>';
    const loaded = async html => {
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        return dom;
    };

    it('tells a waiting autoblocker the settings GTM set by load', async ( ) => {
        const dom = await loaded(gtmPage('window.ucCmpGTMConfig = { settingsId: "gTmS3ttngs" };', true));
        const ab = dom.window.AutoblockerInstance;
        assert.deepEqual(JSON.parse(JSON.stringify(dom.window.__told)),
            [ { settingsId: 'gTmS3ttngs', sandbox: false } ]);
        assert.equal(ab.settingsId, 'gTmS3ttngs');
        assert.equal(ab.apiDisabled, false);
        assert.equal(ab.waitingForConfiguration, true);
        dom.window.close();
    });

    it('releases it still, where GTM set no settings by load', async ( ) => {
        for ( const config of [ '', 'window.ucCmpGTMConfig = { rulesetId: "r" };' ] ) {
            const dom = await loaded(gtmPage(config, true));
            assert.deepEqual(dom.window.__told.length, 0);
            assert.equal(dom.window.AutoblockerInstance.apiDisabled, true);
            dom.window.close();
        }
    });

    it('lets it go where it did not take the settings', async ( ) => {
        const dom = await loaded(gtmPage('window.ucCmpGTMConfig = { settingsId: "gTmS3ttngs" };', false));
        assert.equal(dom.window.AutoblockerInstance.apiDisabled, true);
        dom.window.close();
    });

    it('tells it nothing where something told it already', async ( ) => {
        const dom = await loaded(gtmPage('window.ucCmpGTMConfig = { settingsId: "gTmS3ttngs" };' +
            ' AutoblockerInstance.waitingForSettings = false;', true));
        assert.equal(dom.window.__told.length, 0);
        assert.equal(dom.window.AutoblockerInstance.apiDisabled, false);
        dom.window.close();
    });

    // Their overlay's Accept: updateServicesConsents, saveConsents, then it
    // waits on UC_CONSENT.
    const accepted = ( ) => w_ => {
        w_.localStorage.setItem('ucData', JSON.stringify({ consent: { services: {
            yt: { name: 'YouTube Video', consent: true },
            ga: { name: 'Google Analytics', consent: true },
        } } }));
    };
    const click = (w, active) => {
        Object.defineProperty(w.navigator, 'userActivation', {
            value: { isActive: active }, configurable: true,
        });
    };
    const overlayAccept = async (w, list) => {
        // The load's own announcements first, so what is heard is the save.
        await settle(20);
        const seen = [];
        w.addEventListener('UC_CONSENT', ev => { seen.push(ev.detail); });
        await w.__ucCmp.updateServicesConsents(list);
        await w.__ucCmp.saveConsents();
        return seen;
    };

    it('lets the one service a visitor clicked for go', async ( ) => {
        const { w } = run(TAG, accepted());
        click(w, true);
        const seen = await overlayAccept(w, [ { id: 'yt', consent: true } ]);
        assert.equal(seen.length, 1);
        assert.equal(seen[0].services.yt.consent.given, true);
        assert.equal(seen[0].services.ga.consent.given, false);
        assert.equal(data(w).consent.services.yt.consent, true);
        assert.equal(data(w).consent.services.ga.consent, false);
        assert.equal(data(w).gcmStatus.consentStatus.services['YouTube Video'], true);
        const yt = (await w.__ucCmp.getServicesBaseInfo()).find(s => s.id === 'yt');
        assert.equal(yt.isEssential, false);
    });

    it('takes nothing from a page calling it without a click', async ( ) => {
        const { w } = run(TAG, accepted());
        click(w, false);
        const seen = await overlayAccept(w, [ { id: 'yt', consent: true } ]);
        assert.deepEqual(seen, []);
        assert.equal(data(w).consent.services.yt.consent, false);
        const absent = run(TAG, accepted());
        assert.deepEqual(await overlayAccept(absent.w, [ { id: 'yt', consent: true } ]), []);
    });

    // Accept grants only what the record names - nothing, on a first visit.
    it('lets a clicked service go under accept too, named or not', async ( ) => {
        const dom = runDom(accept, URL, page(TAG), ( ) => {});
        const w = dom.window;
        click(w, true);
        const seen = await overlayAccept(w, [ { id: 'yt', consent: true } ]);
        assert.equal(seen.length, 1);
        assert.equal(seen[0].services.yt.consent.given, true);
        assert.equal(data(w).consent.services.yt.consent, true);
    });

    it('only ever turns a service on', async ( ) => {
        const { w } = run(TAG, accepted());
        click(w, true);
        const seen = await overlayAccept(w, [ { id: 'yt', consent: false }, null, { consent: true } ]);
        assert.deepEqual(seen, []);
        assert.equal(data(w).consent.services.yt.consent, false);
    });
});

/******************************************************************************/

// v2's Microsoft signals, read off browser-ui 3.116.0: UET by their six
// template ids, Clarity by its own, both ahead of the consent-mode update.
describe('usercentrics v2, Microsoft UET and Clarity', ( ) => {
    const UET = 'BkeKqEjuoZQ';
    const CLARITY = 'jzMEq56vW';
    const settings = ids => w => {
        w.localStorage.setItem('uc_settings', JSON.stringify({
            controllerId: 'c1', id: 'sROYKApBP', language: 'de', version: '1',
            services: ids.map(id => ({ id, name: 'Service ' + id, status: true, history: [] })),
        }));
    };
    // Their events go out a task after the document is parsed, so a run is
    // over once that has been.
    const run = async (which, head, before) => {
        const out = [];
        const events = [];
        const dom = runDom(which, URL, page(head), w => {
            w.console.info = line => { out.push(String(line)); };
            for ( const name of [ 'UC_UET_UPDATE', 'UC_CLARITY_UPDATE' ] ) {
                w.addEventListener(name, ev => {
                    events.push([ name, JSON.parse(JSON.stringify(ev.detail)) ]);
                });
            }
            before(w);
        });
        await settle(20);
        return { w: dom.window, out, events };
    };

    it('tells UET and Clarity a refusal, where the record names them', async ( ) => {
        const { w, out, events } = await run(reject, TAG_V2, settings([ UET, CLARITY, 'other' ]));
        assert.deepEqual(plain(Array.from(w.uetq)),
            [ 'consent', 'update', { ad_storage: 'denied' } ]);
        assert.deepEqual(plain(w.clarity.q), [ [ 'consentv2',
            { source: 151, ad_Storage: 'denied', analytics_Storage: 'denied' } ] ]);
        assert.deepEqual(events, [
            [ 'UC_UET_UPDATE', { adStorage: 'denied' } ],
            [ 'UC_CLARITY_UPDATE', { adStorage: 'denied', analyticsStorage: 'denied' } ],
        ]);
        assert.match(out[0], / uet=denied clarity=denied$/);
    });

    // Theirs grants UET only where every one of its services is consented.
    // A refusal keeps a service it reads as essential - a CDN by name - so
    // the two can disagree.
    it('denies UET where any one of its services is refused', async ( ) => {
        const { w } = await run(reject, TAG_V2, w_ => {
            w_.localStorage.setItem('uc_settings', JSON.stringify({ services: [
                { id: UET, name: 'Bing CDN', status: true },
                { id: 'dUzxiHb6Q', name: 'Microsoft Advertising', status: true },
            ] }));
        });
        assert.equal(w.uetq[2].ad_storage, 'denied');
    });

    it('goes ahead of the consent-mode update, as theirs does', async ( ) => {
        const order = [];
        await run(reject, TAG_V2, w => {
            settings([ UET, CLARITY ])(w);
            w.dataLayer = [];
            w.dataLayer.push = function(x) { order.push('gcm'); return Array.prototype.push.call(this, x); };
            w.uetq = [];
            w.uetq.push = function() { order.push('uet'); };
            w.clarity = function() { order.push('clarity'); };
        });
        assert.deepEqual(order.slice(0, 3), [ 'uet', 'clarity', 'gcm' ]);
    });

    it('grants UET under accept, and tells Clarity nothing it may not have', async ( ) => {
        const { w, out } = await run(accept, TAG_V2, settings([ UET, CLARITY ]));
        assert.deepEqual(plain(Array.from(w.uetq)),
            [ 'consent', 'update', { ad_storage: 'granted' } ]);
        assert.equal(w.clarity, undefined);
        assert.match(out[0], / uet=granted$/);
    });

    it('hands Clarity to the page\'s own queue where it has one', async ( ) => {
        const calls = [];
        await run(reject, TAG_V2, w => {
            settings([ CLARITY ])(w);
            w.clarity = function() { calls.push(Array.from(arguments)[0]); };
        });
        assert.deepEqual(calls, [ 'consentv2' ]);
    });

    it('leaves UET alone where the tag turned it off', async ( ) => {
        const head = TAG_V2.replace(' data-language', ' data-disable-uet="true" data-language');
        const { w, out } = await run(reject, head, settings([ UET, CLARITY ]));
        assert.equal(w.uetq, undefined);
        assert.match(out[0], / clarity=denied$/);
    });

    // v2 reads it by presence, "disableUet" in the dataset, whatever the value.
    it('leaves UET off on the attribute alone, whatever its value', async ( ) => {
        for ( const attr of [ 'data-disable-uet', 'data-disable-uet=""', 'data-disable-uet="false"' ] ) {
            const head = TAG_V2.replace(' data-language', ' ' + attr + ' data-language');
            for ( const which of [ reject, accept ] ) {
                const { w, out, events } = await run(which, head, settings([ UET ]));
                assert.equal(w.uetq, undefined, attr);
                assert.equal(/ uet=/.test(out[0]), false, attr);
                assert.equal(events.some(([ name ]) => name === 'UC_UET_UPDATE'), false, attr);
            }
        }
    });

    it('says nothing without their ids, or on a v3 page', async ( ) => {
        const none = await run(reject, TAG_V2, settings([ 'other' ]));
        assert.equal(none.w.uetq, undefined);
        assert.equal(none.w.clarity, undefined);
        assert.deepEqual(none.events, []);
        const v3 = await run(reject, TAG, settings([ UET, CLARITY ]));
        assert.equal(v3.w.uetq, undefined);
        assert.equal(v3.w.clarity, undefined);
        assert.deepEqual(v3.events.map(([ name ]) => name), [ 'UC_CLARITY_UPDATE' ]);
    });

    // v3's own, from GdprCmpController 4.37.0: after the consent-mode update,
    // denied whether or not the tenant has their Clarity service, and
    // window.clarity only where the page loaded it.
    it('tells Clarity a refusal on v3, after the consent-mode update', async ( ) => {
        const order = [];
        const { out, events } = await run(reject, TAG, w => {
            w.dataLayer = [];
            w.dataLayer.push = function(x) { order.push('gcm'); return Array.prototype.push.call(this, x); };
            w.clarity = function(name, detail) { order.push('clarity'); order.push(JSON.stringify(detail)); };
        });
        assert.deepEqual(order.slice(0, 3), [ 'gcm', 'gcm', 'clarity' ]);
        assert.equal(order[3], JSON.stringify({ source: 151, ad_Storage: 'denied', analytics_Storage: 'denied' }));
        assert.deepEqual(events, [ [ 'UC_CLARITY_UPDATE', { adStorage: 'denied', analyticsStorage: 'denied' } ] ]);
        assert.match(out[0], / clarity=denied$/);
    });

    it('leaves v3 Clarity to the page that turned it off, and under accept', async ( ) => {
        const off = await run(reject, TAG, w => { w.ucCmpConfig = { clarityConfig: { disabled: true } }; });
        assert.deepEqual(off.events, []);
        assert.doesNotMatch(off.out[0], /clarity=/);
        const granted = await run(accept, TAG, ( ) => {});
        assert.deepEqual(granted.events, []);
    });

    it('leaves v3 Clarity alone where the visitor consented to it', async ( ) => {
        const { events } = await run(reject, TAG, w => {
            w.localStorage.setItem('ucData', JSON.stringify({
                consent: { services: { [CLARITY]: { name: 'Clarity', consent: true } } },
                gcmStatus: { consentStatus: { updatedBy: 'onDenyAllServices' } },
            }));
        });
        assert.deepEqual(events, []);
    });

    it('does not tell Clarity twice, run as scriptlet and redirect', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head><script>' + reject +
            '</script><script>window.__heard = 0; addEventListener("UC_CLARITY_UPDATE",' +
            ' function() { __heard++; });</script></head><body></body></html>',
            { url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        dom.window.document.head.insertAdjacentHTML('beforeend', TAG);
        dom.window.eval(reject);
        await settle(20);
        assert.equal(dom.window.__heard, 1);
        dom.window.close();
    });
});

// v2, browser-ui 3.116.0: what its loader and its data-layer pass do that
// v3 does not.
describe('usercentrics v2, its loader and its data-layer pass', ( ) => {
    const V2_RECORD = w => {
        w.localStorage.setItem('uc_settings', JSON.stringify({
            controllerId: 'c1', id: 'sROYKApBP', language: 'de', version: '1',
            services: [
                { id: 'ga', name: 'Google Analytics', status: true, history: [] },
                { id: 'cf', name: 'Cloudflare', status: true, history: [] },
                { id: 'nn', status: true, history: [] },
            ],
        }));
    };
    const withTag = (which, head, before) => {
        const out = [];
        const events = [];
        const w = runDom(which, URL, page(head), w_ => {
            w_.console.info = line => { out.push(String(line)); };
            for ( const name of [ 'UC_SDK_EVENT', 'UC_CONSENT' ] ) {
                w_.addEventListener(name, ev => { events.push([ name, plain(ev.detail) ]); });
            }
            if ( typeof before === 'function' ) { before(w_); }
        }).window;
        return { w, out, events };
    };
    const layerOf = w => plain(Array.from(w.dataLayer || []).filter(item =>
        item && typeof item.event === 'string'));

    // Their loader puts the IAB stubs up itself where the tag asks, so a
    // publisher has none of its own: the tag is the evidence.
    it('answers TCF where the tag turns it on, as their loader does', ( ) => {
        const head = TAG_V2.replace(' data-language', ' data-tcf-enabled data-language');
        const { w, out } = withTag(reject, head);
        assert.equal(typeof w.__tcfapi, 'function');
        let ping;
        w.__tcfapi('ping', 2, data => { ping = data; });
        assert.equal(ping.cmpStatus, 'loaded');
        assert.match(out[0], / iab=refused\/default tcf=tag /);
        assert.notEqual(w.localStorage.getItem('uc_tcf'), null);
    });

    it('answers GPP where the tag turns both on, with v2\'s list', ( ) => {
        const head = TAG_V2.replace(' data-language',
            ' data-tcf-enabled data-gpp-enabled data-language');
        const { w, out } = withTag(reject, head);
        let ping;
        w.__gpp('ping', data => { ping = data; });
        assert.deepEqual(plain(ping.supportedAPIs), [ '2:tcfeuv2', '5:tcfcav1', '6:uspv1' ]);
        assert.match(out[0], / gpp=refused gppvia=tag/);
    });

    it('adds no IAB layer where the tag asks for none', ( ) => {
        const { w, out } = withTag(reject, TAG_V2);
        assert.equal(w.__tcfapi, undefined);
        assert.equal(w.__gpp, undefined);
        assert.match(out[0], / iab=off gpp=off/);
    });

    // v2 always dispatches UC_SDK_EVENT with the consent_status object.
    it('dispatches UC_SDK_EVENT with consent_status, on v2', async ( ) => {
        const { w, events } = withTag(reject, TAG_V2, V2_RECORD);
        await settle(20);
        assert.deepEqual(events.map(([ name ]) => name), [ 'UC_SDK_EVENT' ]);
        const status = layerOf(w).find(item => item.event === 'consent_status');
        assert.deepEqual(events[0][1], status);
        assert.equal(events[0][1]['Google Analytics'], false);
    });

    it('dispatches it where the generation cannot be told, and not on v3', async ( ) => {
        const blind = withTag(reject, '');
        const v3 = withTag(reject, TAG);
        await settle(20);
        assert.ok(blind.events.some(([ name ]) => name === 'UC_SDK_EVENT'));
        assert.deepEqual(v3.events.map(([ name ]) => name), [ 'UC_CONSENT' ]);
    });

    // Theirs comes once their settings are down; a listener in a later script
    // has to hear it.
    it('is heard by a listener the page adds in a later script', async ( ) => {
        const html = '<!doctype html><html><head>' + TAG_V2 +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body><script>window.heard = 0;' +
            'addEventListener("UC_SDK_EVENT", function() { window.heard++; });' +
            '</scr' + 'ipt></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        });
        await settle(20);
        assert.equal(dom.window.heard, 1);
        dom.window.close();
    });

    // And one EXPLICIT_DENY for each service refused, after consent_status -
    // unless the tag says data-block-data-layer-push.
    it('pushes EXPLICIT_DENY for each named service refused, on v2', ( ) => {
        const { w } = withTag(reject, TAG_V2, V2_RECORD);
        assert.deepEqual(layerOf(w).map(item => item.event), [
            'consent_status', 'Google Analytics EXPLICIT_DENY',
        ]);
    });

    it('pushes none under data-block-data-layer-push, on v3, or granting', ( ) => {
        const blocked = withTag(reject,
            TAG_V2.replace(' data-language', ' data-block-data-layer-push data-language'),
            V2_RECORD);
        assert.deepEqual(layerOf(blocked.w).map(item => item.event), [ 'consent_status' ]);
        const v3 = withTag(reject, TAG, w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({ consent: { services: {
                ga: { name: 'Google Analytics', consent: true },
            } } }));
        });
        assert.deepEqual(layerOf(v3.w).map(item => item.event), [ 'consent_status' ]);
        const granted = withTag(accept, TAG_V2, V2_RECORD);
        assert.deepEqual(layerOf(granted.w).map(item => item.event), [ 'consent_status' ]);
    });

    it('pushes none on a first visit, which names no service', ( ) => {
        const { w } = withTag(reject, TAG_V2);
        assert.deepEqual(layerOf(w).map(item => item.event), [ 'consent_status' ]);
    });

    // ucSkipGtagUpdates is v3's: v2 grants whatever the page set.
    it('grants consent mode on v2 even under ucSkipGtagUpdates', ( ) => {
        const { w, out } = withTag(accept, TAG_V2, w_ => { w_.ucSkipGtagUpdates = 'true'; });
        const updates = Array.from(w.dataLayer).filter(item => item && item[0] === 'consent');
        assert.equal(updates.length, 1);
        assert.equal(updates[0][2].ad_storage, 'granted');
        assert.match(out[0], / gcm=granted /);
    });
});

// US Privacy, which v2 puts up for a CCPA tenant and v3's US controller for
// one still on CCPA - on the evidence the page carries.
describe('usercentrics US Privacy', ( ) => {
    const IAB_STUB = 'window.__uspapi = function() { var a = arguments;' +
        ' __uspapi.a = __uspapi.a || []; if (a.length) { __uspapi.a.push([].slice.apply(a)); } };';
    const run = (which, head, before) => {
        const out = [];
        const w = runDom(which, URL, page(head), w_ => {
            w_.console.info = line => { out.push(String(line)); };
            if ( typeof before === 'function' ) { before(w_); }
        }).window;
        return { w, out };
    };
    const ask = w => {
        let got;
        w.__uspapi('getUSPData', 1, (data, ok) => { got = [ plain(data), ok ]; });
        return got;
    };

    it('adds none where the page says nothing of CCPA', async ( ) => {
        const { w, out } = run(reject, TAG_V2);
        await settle(20);
        assert.equal(w.__uspapi, undefined);
        assert.equal(w.localStorage.getItem('uc_usprivacy'), null);
        assert.match(out[0], / usp=off /);
        assert.equal(w.UC_UI.getSettingsCore().isCcpaEnabled, false);
    });

    it('opts out on a stored string, keeping its notice and LSPA', async ( ) => {
        const { w, out } = run(reject, TAG_V2, w_ => {
            w_.localStorage.setItem('uc_usprivacy', '1NNY');
        });
        await settle(20);
        assert.deepEqual(ask(w), [ { version: 1, uspString: '1NYY' }, true ]);
        assert.equal(w.localStorage.getItem('uc_usprivacy'), '1NYY');
        const data = JSON.parse(w.localStorage.getItem('uc_ccpa'));
        assert.equal(data.ccpaString, '1NYY');
        assert.equal(data.isOptedOut, true);
        assert.match(out[0], / usp=refused uspvia=record /);
        assert.equal(w.UC_UI.getSettingsCore().isCcpaEnabled, true);
    });

    it('takes no evidence from a string not in their form', ( ) => {
        const { w } = run(reject, TAG_V2, w_ => {
            w_.localStorage.setItem('uc_usprivacy', 'nonsense');
        });
        assert.equal(w.__uspapi, undefined);
    });

    it('does not opt out under accept', ( ) => {
        const { w, out } = run(accept, TAG, w_ => {
            w_.localStorage.setItem('uc_usprivacy', '1YYN');
        });
        assert.deepEqual(ask(w), [ { version: 1, uspString: '1YNN' }, true ]);
        assert.equal(JSON.parse(w.localStorage.getItem('uc_ccpa')).isOptedOut, undefined);
        assert.match(out[0], / usp=granted uspvia=record /);
    });

    it('answers what the page\'s own stub had queued, and refuses other commands', ( ) => {
        const got = [];
        const { w, out } = run(reject, TAG, w_ => {
            w_.eval(IAB_STUB);
            w_.__uspapi('getUSPData', 1, (data, ok) => { got.push([ plain(data), ok ]); });
        });
        assert.deepEqual(got, [ [ { version: 1, uspString: '1-Y-' }, true ] ]);
        let other;
        w.__uspapi('ping', 1, (data, ok) => { other = [ data, ok ]; });
        assert.deepEqual(other, [ null, false ]);
        assert.match(out[0], / usp=refused uspvia=stub /);
    });

    // The IAB stub's relay hands a framed call to __uspapi itself - which is
    // ours by then - so ours stays quiet rather than answering twice.
    it('answers once where the page\'s stub brings a relay', ( ) => {
        const replies = [];
        const { w } = run(reject, TAG, w_ => {
            w_.eval(IAB_STUB + 'addEventListener("message", function(ev) {' +
                ' var c = ev.data && ev.data.__uspapiCall; if (!c) return;' +
                ' __uspapi(c.command, c.version, function(r, s) {' +
                ' ev.source.postMessage({ __uspapiReturn: { callId: c.callId, returnValue: r, success: s } }, "*"); }); });');
        });
        const ev = new w.MessageEvent('message', {
            data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c4' } },
        });
        Object.defineProperty(ev, 'source', { value: { postMessage: m => { replies.push(plain(m)); } } });
        w.dispatchEvent(ev);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__uspapiReturn.returnValue.uspString, '1-Y-');
    });

    it('goes in on a locator frame alone, and adds none of its own', ( ) => {
        const { w, out } = run(reject, TAG, w_ => {
            const frame = w_.document.createElement('iframe');
            frame.name = '__uspapiLocator';
            w_.document.documentElement.appendChild(frame);
        });
        assert.equal(typeof w.__uspapi, 'function');
        assert.equal(w.document.querySelectorAll('iframe[name="__uspapiLocator"]').length, 1);
        assert.match(out[0], / uspvia=locator /);
    });

    it('puts the locator up once the body arrives', async ( ) => {
        const html = '<!doctype html><html><head>' + TAG +
            '<script>localStorage.setItem("uc_usprivacy", "1YNN");</scr' + 'ipt>' +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body><p>x</p></body></html>';
        const dom = new JSDOM(html, { url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        await settle(40);
        assert.equal(dom.window.document.querySelectorAll('iframe[name="__uspapiLocator"]').length, 1);
        dom.window.close();
    });

    it('answers a framed vendor, once, and not a message with no source', async ( ) => {
        const { w } = run(reject, TAG, w_ => {
            w_.localStorage.setItem('uc_usprivacy', '1YNN');
        });
        // Injected again, as a scriptlet and a redirect both: no second relay.
        w.eval(reject);
        const replies = [];
        const source = { postMessage: message => { replies.push(plain(message)); } };
        w.dispatchEvent(new w.MessageEvent('message', {
            data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c1' } },
            source: null,
        }));
        const ev = new w.MessageEvent('message', {
            data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c2' } },
        });
        Object.defineProperty(ev, 'source', { value: source });
        w.dispatchEvent(ev);
        await settle(5);
        assert.deepEqual(replies, [ { __uspapiReturn: {
            callId: 'c2', returnValue: { version: 1, uspString: '1YYN' }, success: true,
        } } ]);
    });

    it('hands over from a blind run to one that sees the tag, with one listener', ( ) => {
        const html = '<!doctype html><html><head>' +
            '<script>localStorage.setItem("uc_usprivacy", "1YNN");</scr' + 'ipt>' +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' + TAG +
            '<script>' + reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            '</head><body></body></html>';
        const dom = new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
            beforeParse: w_ => {
                const add = w_.addEventListener;
                w_.relays = 0;
                w_.addEventListener = function(type, fn, options) {
                    if ( type === 'message' && !options ) { w_.relays += 1; }
                    return add.call(this, type, fn, options);
                };
            },
        });
        const w = dom.window;
        // The second run hands over rather than adding a relay of its own.
        assert.equal(w.relays, 1);
        const replies = [];
        const ev = new w.MessageEvent('message', {
            data: { __uspapiCall: { command: 'getUSPData', version: 1, callId: 'c3' } },
        });
        Object.defineProperty(ev, 'source', { value: { postMessage: m => { replies.push(m); } } });
        w.dispatchEvent(ev);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__uspapiReturn.returnValue.uspString, '1YYN');
        dom.window.close();
    });
});

// v2's deny-all keeps the tenant's essential services on, and its record says
// which: still on, with that deny the newest entry in their history.
describe('usercentrics v2, what their own deny-all kept', ( ) => {
    const entry = (action, status) => ({ action, status, timestamp: 2, type: 'explicit' });
    const seed = services => w_ => {
        w_.localStorage.setItem('uc_settings', JSON.stringify({
            controllerId: 'c', id: 'sROYKApBP', language: 'de', version: '1', services,
        }));
    };
    const statuses = w => Object.fromEntries(JSON.parse(w.localStorage.getItem('uc_settings'))
        .services.map(service => [ service.id, service.status ]));
    const RECORD = [
        // Kept on by their deny: essential to this tenant.
        { id: 'pay', status: true, history: [ entry('onInitialPageLoad', true), entry('onDenyAllServices', true) ] },
        // Refused by it.
        { id: 'yt', status: false, history: [ entry('onDenyAllServices', false) ] },
        // On, but by an accept: says nothing of what is essential.
        { id: 'ga', status: true, history: [ entry('onDenyAllServices', false), entry('onAcceptAllServices', true) ] },
        // On, with no history to read.
        { id: 'bare', status: true },
        // Kept by a deny, and accepted since: still one their deny kept.
        { id: 'cdnx', status: true, history: [ entry('onDenyAllServices', true), entry('onAcceptAllServices', true) ] },
        // Kept by a deny once, and off now: the tenant changed it.
        { id: 'gone', status: false, history: [ entry('onDenyAllServices', true), entry('onUpdateServices', false) ] },
    ];

    it('leaves on what their deny kept, and refuses the rest', async ( ) => {
        const w = runDom(reject, URL, page(TAG_V2), seed(RECORD)).window;
        await settle(20);
        assert.deepEqual(sansCaptcha(statuses(w)), { pay: true, yt: false, ga: false, bare: false, cdnx: true, gone: false });
        const info = Object.fromEntries(w.UC_UI.getServicesBaseInfo()
            .map(service => [ service.id, service.consent.status ]));
        assert.deepEqual(sansCaptcha(info), { pay: true, yt: false, ga: false, bare: false, cdnx: true, gone: false });
    });

    it('reads the same on the next visit, off its own record', ( ) => {
        const first = runDom(reject, URL, page(TAG_V2), seed(RECORD)).window;
        const kept = first.localStorage.getItem('uc_settings');
        const w = runDom(reject, URL, page(TAG_V2), w_ => {
            w_.localStorage.setItem('uc_settings', kept);
        }).window;
        assert.deepEqual(sansCaptcha(statuses(w)), { pay: true, yt: false, ga: false, bare: false, cdnx: true, gone: false });
    });

    it('takes a deny entry that was off as no reason to keep it', ( ) => {
        const w = runDom(reject, URL, page(TAG_V2), seed([
            { id: 'odd', status: true, history: [ entry('onDenyAllServices', false) ] },
        ])).window;
        assert.deepEqual(sansCaptcha(statuses(w)), { odd: false });
    });

    it('keeps it where the page is blind, on the v3 record as well', ( ) => {
        const w = runDom(reject, URL, page(''), seed(RECORD)).window;
        assert.deepEqual(sansCaptcha(statuses(w)), { pay: true, yt: false, ga: false, bare: false, cdnx: true, gone: false });
        const data = JSON.parse(w.localStorage.getItem('ucData'));
        assert.equal(data.consent.services.pay.consent, true);
        assert.equal(data.consent.services.ga.consent, false);
    });
});

// Their privacy-proxy blocker's placeholder: Accept calls
// UC_UI.acceptService(id) - then, on v3, __ucCmp.saveConsents() - and the
// embed goes once the record says so. Honoured on a live click only.
describe('usercentrics, the blocker placeholder\'s Accept', ( ) => {
    const GA = 'HkocEodjb7';
    const YT = 'BJz7qNsdj-7';
    const RECORD_V3 = w_ => {
        w_.localStorage.setItem('ucData', JSON.stringify({ consent: { services: {
            [GA]: { name: 'Google Analytics', consent: true },
            [YT]: { name: 'YouTube Video', consent: true },
        } } }));
    };
    const RECORD_V2 = w_ => {
        w_.localStorage.setItem('uc_settings', JSON.stringify({ controllerId: 'c',
            id: 'sROYKApBP', language: 'de', version: '1', services: [
                { id: GA, name: 'Google Analytics', status: true, history: [] },
                { id: YT, name: 'YouTube Video', status: true, history: [] },
            ] }));
    };
    const click = (w, active) => {
        Object.defineProperty(w.navigator, 'userActivation', {
            value: { isActive: active }, configurable: true,
        });
    };
    const hear = w => {
        const heard = [];
        for ( const name of [ 'UC_CONSENT', 'UC_SDK_EVENT' ] ) {
            w.addEventListener(name, ev => { heard.push([ name, plain(ev.detail) ]); });
        }
        return heard;
    };
    const v2Status = w => Object.fromEntries(JSON.parse(w.localStorage.getItem('uc_settings'))
        .services.map(service => [ service.id, service.status ]));

    it('lets the one clicked go on v3, through the record their blocker reads', async ( ) => {
        const w = asLoader({ before: RECORD_V3 }).window;
        await settle(20);
        assert.equal(w.uc.whitelisted.has(YT), false);
        click(w, true);
        const heard = hear(w);
        await w.UC_UI.acceptService(YT);
        await w.__ucCmp.saveConsents();
        assert.equal(w.uc.whitelisted.has(YT), true);
        assert.equal(w.uc.whitelisted.has(GA), false);
        assert.equal(data(w).consent.services[YT].consent, true);
        assert.deepEqual(heard.map(([ name ]) => name), [ 'UC_CONSENT' ]);
        assert.equal(heard[0][1].services[YT].consent.given, true);
    });

    it('lets it go on v2 with acceptService alone, and tells v2\'s event', async ( ) => {
        const w = asLoader({ head: TAG_V2, before: RECORD_V2 }).window;
        await settle(20);
        assert.equal(w.uc.whitelisted.has(YT), false);
        click(w, true);
        const heard = hear(w);
        await w.UC_UI.acceptService(YT);
        assert.equal(w.uc.whitelisted.has(YT), true);
        assert.deepEqual(sansCaptcha(v2Status(w)), { [GA]: false, [YT]: true });
        assert.deepEqual(heard.map(([ name ]) => name), [ 'UC_SDK_EVENT' ]);
        assert.equal(heard[0][1]['YouTube Video'], true);
        assert.equal(heard[0][1]['Google Analytics'], false);
    });

    it('takes a list through acceptServices, and only strings', async ( ) => {
        const w = asLoader({ head: TAG_V2, before: RECORD_V2 }).window;
        await settle(20);
        click(w, true);
        await w.UC_UI.acceptServices([ YT, null, 7, '' ]);
        assert.deepEqual(sansCaptcha(v2Status(w)), { [GA]: false, [YT]: true });
    });

    it('tells the data layer, then the window, as their save does', async ( ) => {
        const w = asLoader({ head: TAG_V2, before: RECORD_V2 }).window;
        await settle(20);
        click(w, true);
        const order = [];
        const push = w.dataLayer.push.bind(w.dataLayer);
        w.dataLayer.push = item => { order.push(item.event); return push(item); };
        w.addEventListener('UC_SDK_EVENT', ( ) => { order.push('UC_SDK_EVENT'); });
        await w.UC_UI.acceptService(YT);
        assert.deepEqual(order, [
            'consent_status', 'Google Analytics EXPLICIT_DENY', 'UC_SDK_EVENT',
        ]);
        const status = plain(w.dataLayer[w.dataLayer.length - 2]);
        assert.equal(status['YouTube Video'], true);
        assert.equal(status['Google Analytics'], false);
    });

    it('lets one go on a first visit, with no record to name it', async ( ) => {
        const w = asLoader({ head: TAG_V2 }).window;
        await settle(20);
        assert.equal(w.uc.whitelisted.has(YT), false);
        click(w, true);
        await w.UC_UI.acceptService(YT);
        assert.equal(w.uc.whitelisted.has(YT), true);
        assert.equal(data(w).consent.services[YT].consent, true);
    });

    it('does nothing with no click', async ( ) => {
        const w = asLoader({ head: TAG_V2, before: RECORD_V2 }).window;
        await settle(20);
        click(w, false);
        const before = [ w.localStorage.getItem('uc_settings'), w.localStorage.getItem('ucData') ];
        const heard = hear(w);
        const layer = w.dataLayer.length;
        await w.UC_UI.acceptService(YT);
        await w.UC_UI.acceptServices([ YT ]);
        assert.deepEqual([ w.localStorage.getItem('uc_settings'), w.localStorage.getItem('ucData') ], before);
        assert.equal(w.uc.whitelisted.has(YT), false);
        assert.equal(heard.length, 0);
        assert.equal(w.dataLayer.length, layer);
    });

    it('keeps it on the next visit, in both records', async ( ) => {
        const first = asLoader({ head: TAG_V2, before: RECORD_V2 }).window;
        await settle(20);
        click(first, true);
        await first.UC_UI.acceptService(YT);
        const kept = [ first.localStorage.getItem('uc_settings'), first.localStorage.getItem('ucData') ];
        const w = asLoader({ head: TAG_V2, before: w_ => {
            w_.localStorage.setItem('uc_settings', kept[0]);
            w_.localStorage.setItem('ucData', kept[1]);
        } }).window;
        assert.deepEqual(sansCaptcha(v2Status(w)), { [GA]: false, [YT]: true });
        assert.equal(data(w).consent.services[YT].consent, true);
        assert.equal(w.uc.whitelisted.has(YT), true);
    });
});

// Their direct implementation: <script type="text/plain" data-usercentrics=
// "Service Name">, which their CMP swaps for a live copy once that service is
// consented - v3 after DOMContentLoaded, v2 also on every save.
describe('usercentrics, the tags a page parks for it', ( ) => {
    const parked = (label, mark, extra = '') =>
        '<script type="text/plain" data-usercentrics="' + label + '"' + extra +
        '>window.ran.push("' + mark + '");</scr' + 'ipt>';
    // The resource in the head, the parked tags in the body: it runs at
    // document_start, before any of them exist.
    const open = (code, body, { first = '', tag = TAG } = {}) => {
        const html = '<!doctype html><html><head>' +
            '<script>window.ran = [];' + first + '</scr' + 'ipt>' +
            '<script>' + code.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            tag + '</head><body>' + body + '</body></html>';
        return new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        }).window;
    };
    const ran = w => Array.from(w.ran).sort();
    // Their v3 deny-all, which leaves the tenant's essential services on.
    const DENIED = 'localStorage.setItem("ucData", JSON.stringify({' +
        ' consent: { services: {' +
        ' rc: { name: "reCAPTCHA", consent: true },' +
        ' ga: { name: "Google Analytics", consent: false },' +
        ' cf: { name: "Cloudflare", consent: false } } },' +
        ' gcmStatus: { consentStatus: { updatedBy: "onDenyAllServices" } } }));';
    const BODY = parked('Google Analytics', 'ga') + parked('reCAPTCHA', 'rc') +
        parked('Cloudflare', 'cf') + parked('Google Fonts', 'fonts') +
        parked('rc~|UC|~ga', 'rc+ga') + parked('rc~|UC|~', 'rc-only');

    it('frees every one under accept, once the page is parsed', async ( ) => {
        const w = open(accept, BODY);
        assert.deepEqual(ran(w), [], 'not while the page is parsing');
        await settle(20);
        assert.deepEqual(ran(w), [ 'cf', 'fonts', 'ga', 'rc', 'rc+ga', 'rc-only' ]);
        assert.equal(w.document.querySelectorAll('script[data-usercentrics]').length, 0);
    });

    it('frees under reject only what the record keeps on', async ( ) => {
        const w = open(reject, BODY, { first: DENIED });
        await settle(20);
        // reCAPTCHA survived their deny; Cloudflare is a name taken for
        // essential, but this record says it was refused, and that stands.
        // Google Fonts it does not name at all.
        assert.deepEqual(ran(w), [ 'rc', 'rc-only' ]);
        const left = Array.from(w.document.querySelectorAll('script[data-usercentrics]'))
            .map(tag => tag.getAttribute('data-usercentrics')).sort();
        assert.deepEqual(left, [ 'Cloudflare', 'Google Analytics', 'Google Fonts', 'rc~|UC|~ga' ]);
    });

    // A first visit names nothing, so nothing is on - as their blocker,
    // reading the same record, keeps those blocked - but a captcha, which a
    // form cannot be sent without.
    it('frees only a captcha on a first visit under reject', async ( ) => {
        const w = open(reject, BODY);
        await settle(20);
        assert.deepEqual(ran(w), [ 'rc' ]);
    });

    it('leaves a tag parked whose src is a data: url, and frees a web one', async ( ) => {
        const tagWith = src => '<script type="text/plain" data-usercentrics="reCAPTCHA"' +
            ' src="' + src + '"></scr' + 'ipt>';
        const w = open(reject, tagWith('data:text/javascript,window.pwned=1') +
            tagWith('https://www.google.com/recaptcha/api.js'));
        await settle(20);
        const left = Array.from(w.document.querySelectorAll('script[data-usercentrics]'))
            .map(tag => tag.getAttribute('src'));
        assert.deepEqual(left, [ 'data:text/javascript,window.pwned=1' ]);
        assert.equal(w.document.querySelectorAll(
            'script[src="https://www.google.com/recaptcha/api.js"]:not([data-usercentrics])').length, 1);
    });

    it('frees every captcha a form is parked behind, under reject', async ( ) => {
        const w = open(reject, parked('Google reCAPTCHA', 'g') + parked('hCaptcha', 'h') +
            parked('Cloudflare Turnstile', 't') + parked('Friendly Captcha', 'f') +
            parked('Hko_qNsui-Q~|UC|~', 'rc-id') + parked('Hko_qNsui-Q~|UC|~ga', 'rc-id+ga') +
            parked('Google Analytics', 'ga') + parked('Cloudflare', 'cf'));
        await settle(20);
        assert.deepEqual(ran(w), [ 'f', 'g', 'h', 'rc-id', 't' ]);
        // reCAPTCHA is on in the record too, so their blocker lets it go.
        assert.deepEqual(plain(w.UC_UI.getServicesBaseInfo())
            .map(entry => [ entry.id, entry.name, entry.consent.status ]),
        [ [ CAPTCHA_ID, 'reCAPTCHA', true ] ]);
    });

    // Their deny refused it on this tenant, but the form still needs it.
    it('frees a captcha their own deny refused', async ( ) => {
        const w = open(reject, parked('reCAPTCHA', 'rc'), { first:
            'localStorage.setItem("ucData", JSON.stringify({ consent: { services: {' +
            ' rc: { name: "reCAPTCHA", consent: false } } },' +
            ' gcmStatus: { consentStatus: { updatedBy: "onDenyAllServices" } } }));' });
        await settle(20);
        assert.deepEqual(ran(w), [ 'rc' ]);
        // On in the record: their deny refused it, but the form needs it.
        assert.equal(data(w).consent.services.rc.consent, true);
    });

    // A record from an accept names everything on: under reject only the
    // names taken for essential stay on, and theirs are freed.
    it('frees under reject the essential names an accepted record carries', async ( ) => {
        const w = open(reject, BODY, { first: 'localStorage.setItem("ucData", JSON.stringify({' +
            ' consent: { services: {' +
            ' gf: { name: "Google Fonts", consent: true },' +
            ' ga: { name: "Google Analytics", consent: true } } } }));' });
        await settle(20);
        assert.deepEqual(ran(w), [ 'fonts', 'rc' ]);
    });

    it('keeps what the tag carried, and a src', async ( ) => {
        const w = open(accept, '<script type="text/plain" data-usercentrics="Maps"' +
            ' data-foo="bar" async src="https://example.de/maps.js"></scr' + 'ipt>');
        await settle(20);
        const live = w.document.querySelector('script[data-foo]');
        assert.equal(live.type, 'text/javascript');
        assert.equal(live.hasAttribute('data-usercentrics'), false);
        assert.equal(live.hasAttribute('async'), true);
        assert.equal(live.getAttribute('src'), 'https://example.de/maps.js');
        assert.equal(live.text, '');
    });

    // Under a nonce CSP the copy runs only with the page's nonce: theirs
    // takes it off their loader tag, then ucCmpConfig, and checks its form.
    it('gives the copy the page\'s nonce, where theirs finds it', async ( ) => {
        const nonceOf = async (tag, first, extra = '') => {
            const w = open(accept, '<script type="text/plain" data-usercentrics="Maps"' +
                extra + '>window.ran.push("m");</scr' + 'ipt>', { tag, first });
            await settle(20);
            const live = w.document.querySelector('script:not([type="text/plain"])[data-foo], script[data-mark]');
            return live === null ? null : live.getAttribute('nonce');
        };
        const mark = ' data-mark="1"';
        assert.equal(await nonceOf(TAG.replace('<script ', '<script nonce="abc123" '), '', mark), 'abc123');
        assert.equal(await nonceOf(TAG, 'window.ucCmpConfig = { nonce: "cfg-1" };', mark), 'cfg-1');
        // Theirs takes the loader's over the parked tag's own.
        assert.equal(await nonceOf(TAG.replace('<script ', '<script nonce="abc123" '), '',
            mark + ' nonce="own"'), 'abc123');
        assert.equal(await nonceOf(TAG, '', mark + ' nonce="own"'), 'own');
        // Not in their form, so not used.
        assert.equal(await nonceOf(TAG, 'window.ucCmpConfig = { nonce: "a b" };', mark), null);
    });

    it('leaves a tag that is not parked as text/plain alone', async ( ) => {
        const w = open(accept, '<script type="text/x-template" data-usercentrics="Maps">' +
            'window.ran.push("tpl");</scr' + 'ipt>');
        await settle(20);
        assert.deepEqual(ran(w), []);
    });

    it('frees once where the scriptlet and the redirect both run', async ( ) => {
        const html = '<!doctype html><html><head>' +
            '<script>window.ran = []; localStorage.setItem("ucData", JSON.stringify({' +
            ' consent: { services: { gf: { name: "Google Fonts", consent: true } } } }));</scr' + 'ipt>' +
            '<script>' + reject + '</scr' + 'ipt>' + TAG +
            '</head><body>' + parked('Google Fonts', 'fonts') + '</body></html>';
        const w = await new Promise(resolve => {
            const dom = new JSDOM(html, {
                url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
                resources: { interceptors: [ requestInterceptor(request =>
                    request.url === 'https://web.eu1.cmp.usercentrics.eu/ui/loader.js'
                        ? new Response(reject, { headers: { 'content-type': 'application/javascript' } })
                        : new Response('', { status: 404 })) ] },
            });
            dom.window.addEventListener('load', ( ) => resolve(dom.window));
        });
        await settle(20);
        assert.deepEqual(ran(w), [ 'fonts' ]);
    });

    it('frees the one a visitor clicked on, on the save', async ( ) => {
        const w = open(reject, BODY, { first: DENIED });
        await settle(20);
        Object.defineProperty(w.navigator, 'userActivation', {
            value: { isActive: true }, configurable: true,
        });
        await w.__ucCmp.updateServicesConsents([ { id: 'ga', consent: true } ]);
        await w.__ucCmp.saveConsents();
        assert.deepEqual(ran(w), [ 'ga', 'rc', 'rc+ga', 'rc-only' ]);
    });

    it('frees what came after, when the page asks', async ( ) => {
        const w = open(accept, '');
        await settle(20);
        w.document.body.insertAdjacentHTML('beforeend',
            '<script type="text/plain" data-usercentrics="Maps">window.ran.push("late");</scr' + 'ipt>');
        assert.deepEqual(ran(w), []);
        await w.UC_UI.enableScriptsForServicesWithConsent();
        assert.deepEqual(ran(w), [ 'late' ]);
    });
});

// Their blocker blocks reCAPTCHA by its template id unless the record says it
// is consented, and until then stops every click on a .g-recaptcha
// [data-sitekey] button - an invisible reCAPTCHA's submit. So every record
// carries it on, under both resources, and no form is left unsendable.
describe('usercentrics, a captcha under either resource', ( ) => {
    const legacyOf = w => JSON.parse(w.localStorage.getItem('uc_settings'));
    for ( const [ label, code ] of [ [ 'reject', ( ) => reject ], [ 'accept', ( ) => accept ] ] ) {
        it(label + ': writes reCAPTCHA on in both records, and their blocker lets it go', ( ) => {
            for ( const head of [ TAG, TAG_V2, '' ] ) {
                const dom = runDom(code(), URL, page(head));
                const w = dom.window;
                w.eval(BLOCKER);
                assert.deepEqual(plain(data(w).consent.services[CAPTCHA_ID]),
                    { name: 'reCAPTCHA', consent: true }, head);
                assert.equal(data(w).gcmStatus.consentStatus.services.reCAPTCHA, true, head);
                if ( head !== TAG ) {
                    // A history too: v2 maps every stored entry's, unguarded.
                    assert.deepEqual(plain(legacyOf(w).services.filter(s => s.id === CAPTCHA_ID)),
                        [ { id: CAPTCHA_ID, name: 'reCAPTCHA', status: true, history: [] } ], head);
                }
                assert.equal(w.uc.whitelisted.has(CAPTCHA_ID), true, head);
            }
        });
    }

    it('turns on whatever the tenant calls its captcha, over their own deny', ( ) => {
        const w = runDom(reject, URL, page(TAG_V2), w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({
                consent: { services: {
                    hc: { name: 'hCaptcha', consent: false },
                    ts: { name: 'Cloudflare Turnstile', consent: false },
                    ga: { name: 'Google Analytics', consent: false },
                } },
                gcmStatus: { consentStatus: { updatedBy: 'onDenyAllServices' } },
            }));
            w_.localStorage.setItem('uc_settings', JSON.stringify({ services: [
                { id: 'rcv2', name: 'Google reCAPTCHA', status: false,
                    history: [ { action: 'onDenyAllServices', status: false } ] },
                { id: CAPTCHA_ID, name: 'reCAPTCHA', status: false },
            ] }));
        }).window;
        const services = data(w).consent.services;
        assert.equal(services.hc.consent, true);
        assert.equal(services.ts.consent, true);
        assert.equal(services.ga.consent, false);
        assert.equal(services.rcv2.consent, true);
        assert.equal(services[CAPTCHA_ID].consent, true);
        const legacy = Object.fromEntries(legacyOf(w).services.map(s => [ s.id, s.status ]));
        assert.deepEqual(legacy, { rcv2: true, [CAPTCHA_ID]: true });
    });

    // Their blocker goes by the template id, whatever the entry is called.
    it('turns reCAPTCHA on by its id, named or not', ( ) => {
        const w = runDom(reject, URL, page(TAG), w_ => {
            w_.localStorage.setItem('ucData', JSON.stringify({
                consent: { services: { [CAPTCHA_ID]: { name: 'Bot check', consent: false } } },
                gcmStatus: { consentStatus: { updatedBy: 'onDenyAllServices' } },
            }));
        }).window;
        assert.deepEqual(plain(data(w).consent.services[CAPTCHA_ID]),
            { name: 'Bot check', consent: true });
    });

    it('says on the console that reCAPTCHA is not revoked', ( ) => {
        const out = [];
        runDom(reject, URL, page(TAG), w_ => {
            w_.console.info = line => { out.push(String(line)); };
        });
        assert.match(out[0], / revoked=none /);
    });
});

// v3's own autoblocker, modules/autoblocker.js: what its configuration lists
// waits until every one of the node's serviceIds is consented - the tenant's
// ids, fetched once the settings are named. Its blocking needs a browser
// (proved against the real one in Chrome); here it is the object it leaves at
// window.AutoblockerInstance, and the scripts it parks in its own form:
// type text/plain, data-usercentrics = the ids, each followed by ~|UC|~.
describe('usercentrics, a captcha under v3\'s own autoblocker', ( ) => {
    const RC = 'https://www.google.com/recaptcha/api.js';
    const held = (ids, mark) => '<script type="text/plain" data-usercentrics="' +
        ids.map(id => id + '~|UC|~').join('') + '">window.ran.push("' + mark +
        '" + ":" + (window.AutoblockerInstance.consent && window.AutoblockerInstance.consent["' +
        ids[0] + '"] ? window.AutoblockerInstance.consent["' + ids[0] + '"].consent : "none"));</scr' + 'ipt>';
    const open = (code, nodes, body, { after = 60, blocker = {} } = {}) => {
        const html = '<!doctype html><html><head>' +
            '<script>window.ran = []; window.heard = [];' +
            ' addEventListener("UC_CONSENT", function(e) { heard.push(Object.keys(e.detail.services)); });' +
            ' window.AutoblockerInstance = Object.assign({ waitingForSettings: false,' +
            ' waitingForConfiguration: true, apiDisabled: false, consent: null,' +
            ' configuration: { nodes: [] } }, ' + JSON.stringify(blocker) + ');' +
            ' setTimeout(function() { AutoblockerInstance.configuration = { nodes: ' +
            JSON.stringify(nodes) + ' }; AutoblockerInstance.waitingForConfiguration = false; }, ' +
            after + ');</scr' + 'ipt>' +
            '<script>' + code.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' +
            TAG + '</head><body>' + body + '</body></html>';
        return new JSDOM(html, {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        }).window;
    };
    const NODES = [
        { src: RC, serviceIds: [ 'rcTenant' ] },
        { hash: 'h1', serviceIds: [ 'rcTenant' ] },
        { src: 'https://js.hcaptcha.com/1/api.js', serviceIds: [ 'hc', 'shared' ] },
        { src: 'https://example.com/pixel.js', serviceIds: [ 'shared' ] },
        { src: 'https://www.googletagmanager.com/gtag/js', serviceIds: [ 'HkocEodjb7' ] },
        // An inline tracker, known by its hash alone, that no script shares.
        { hash: 'h2', serviceIds: [ 'inlineTracker' ] },
    ];
    const BODY = held([ 'rcTenant' ], 'rc') + held([ 'hc', 'shared' ], 'hc') +
        held([ 'shared' ], 'pixel') + held([ 'HkocEodjb7' ], 'ga') +
        held([ 'inlineTracker' ], 'inline');

    it('lets a captcha go by the tenant\'s own id, once its configuration is in', async ( ) => {
        const w = open(reject, NODES, BODY);
        await settle(20);
        assert.deepEqual(Array.from(w.ran), [], 'not before the configuration');
        await settle(200);
        // Told before its scripts went back in, so it would not hold them again.
        assert.deepEqual(Array.from(w.ran), [ 'rc:true' ]);
        assert.equal(data(w).consent.services.rcTenant.consent, true);
        // And told by the event their own handler reads, for an iframe.
        assert.deepEqual(plain(w.heard.at(-1)).includes('rcTenant'), true);
    });

    it('turns on no id a tracker\'s script shares', async ( ) => {
        const w = open(reject, NODES, BODY);
        await settle(250);
        assert.equal(data(w).consent.services.hc, undefined);
        assert.equal(data(w).consent.services.shared, undefined);
        assert.equal(data(w).consent.services.HkocEodjb7, undefined);
        assert.equal(data(w).consent.services.inlineTracker, undefined);
        const left = Array.from(w.document.querySelectorAll('script[data-usercentrics]'))
            .map(node => node.getAttribute('data-usercentrics'));
        assert.deepEqual(left, [ 'hc~|UC|~shared~|UC|~', 'shared~|UC|~', 'HkocEodjb7~|UC|~',
            'inlineTracker~|UC|~' ]);
    });

    it('asks nothing of one that stood down, or of none', async ( ) => {
        const off = open(reject, NODES, BODY, { blocker: { apiDisabled: true } });
        const none = new JSDOM('<!doctype html><html><head><script>' +
            reject.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' + TAG +
            '</head><body></body></html>', {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        }).window;
        await settle(250);
        assert.deepEqual(Array.from(off.ran), []);
        assert.equal(data(off).consent.services.rcTenant, undefined);
        assert.equal(data(none).consent.services.rcTenant, undefined);
    });

    it('puts back the type it took off, as their release does', async ( ) => {
        // Their autoblocker keeps a held tag's own type on the node, as
        // origScriptType, and parks it as text/plain.
        const body = '<script id="mod" type="text/plain" data-usercentrics="rcTenant~|UC|~">' +
            'window.ran.push("mod")</scr' + 'ipt>' +
            '<script>document.getElementById("mod").origScriptType = "module";</scr' + 'ipt>' +
            '<script id="classic" type="text/plain" data-usercentrics="rcTenant~|UC|~">' +
            'window.ran.push("classic")</scr' + 'ipt>';
        const w = open(reject, NODES, body);
        await settle(250);
        assert.equal(w.document.getElementById('mod').getAttribute('type'), 'module');
        assert.equal(w.document.getElementById('classic').getAttribute('type'), 'text/javascript');
        assert.equal(w.document.getElementById('mod').hasAttribute('data-usercentrics'), false);
    });

    it('waits for a configuration that is slow to come', async ( ) => {
        const w = open(reject, NODES, BODY, { after: 600 });
        await settle(800);
        assert.deepEqual(Array.from(w.ran), [ 'rc:true' ]);
    });
});

describe('usercentrics, __ucCmp.refreshScripts', ( ) => {
    // v3's unblockScriptsWithConsent: a page that parks tags after load asks
    // for them here, as it asks UC_UI's enableScriptsForServicesWithConsent.
    it('frees what came after, when the page asks', async ( ) => {
        const w = new JSDOM('<!doctype html><html><head><script>window.ran = [];</scr' + 'ipt>' +
            '<script>' + accept.replace(/<\/script/g, '<\\/script') + '</scr' + 'ipt>' + TAG +
            '</head><body></body></html>', {
            url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
        }).window;
        await settle(20);
        w.document.body.insertAdjacentHTML('beforeend',
            '<script type="text/plain" data-usercentrics="Maps">window.ran.push("late");</scr' + 'ipt>');
        assert.deepEqual(Array.from(w.ran), []);
        await w.__ucCmp.refreshScripts();
        assert.deepEqual(Array.from(w.ran), [ 'late' ]);
    });
});

/******************************************************************************/

// Their essential services, from the settings file their CMP fetches before it
// is up. gls-pakete.de's store finder draws nothing until HERE, essential in
// its settings, is consented - which their own deny leaves it.
describe('usercentrics-reject, the tenant\'s essential services', ( ) => {
    const HERE = '0V-E5N_GQ';
    const MAPS = 'S1pcEj_jZX';
    const SETTINGS = {
        categories: [
            { categorySlug: 'essential', isEssential: true },
            { categorySlug: 'functional', isEssential: false },
        ],
        consentTemplates: [
            { templateId: HERE, categorySlug: 'essential', _meta: { name: 'Here' } },
            { templateId: MAPS, categorySlug: 'functional', _meta: { name: 'Google Maps' } },
            { templateId: 'offX', categorySlug: 'essential', isDeactivated: true },
            { templateId: 'not an id', categorySlug: 'essential' },
            { templateId: 'hCap_1', categorySlug: 'functional', _meta: { name: 'hCaptcha' } },
        ],
        labels: { btnSave: 'Speichern', btnClose: 'Schliessen' },
        dataExchangeOnPage: [
            { type: 1, names: [ 'dataLayer' ] },
            { type: 4, names: [ 'ucEvent', 'bad name!' ] },
        ],
    };
    // A fetch that answers when told to, and keeps the urls asked for.
    const fetcher = (answer = ( ) => SETTINGS) => {
        const asked = [];
        const options = [];
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const fetch = (url, init) => {
            asked.push(url);
            options.push(init);
            return gate.then(( ) => {
                const body = answer(url);
                if ( body instanceof Error ) { throw body; }
                // null is a file the tenant does not have.
                if ( body === null ) { return { ok: false }; }
                return { ok: true, json: ( ) => Promise.resolve(body) };
            });
        };
        return { asked, options, release, fetch };
    };
    const boot = (fake, code = reject) => {
        const heard = [];
        const dom = runDom(code, URL, page(TAG), w_ => {
            w_.fetch = fake.fetch;
            for ( const name of [ 'UC_CONSENT', 'ucEvent', 'UC_UI_INITIALIZED', 'dataLayer', 'bad name!' ] ) {
                w_.addEventListener(name, ev => {
                    heard.push([ name, ev.detail === null ? null : plain(ev.detail) ]);
                });
            }
        });
        return { w: dom.window, heard };
    };

    it('reads their settings file and consents what they call essential', async ( ) => {
        const fake = fetcher();
        fake.release();
        const { w, heard } = boot(fake);
        await settle(30);
        assert.deepEqual(fake.asked,
            [ 'https://api.usercentrics.eu/settings/sROYKApBP/latest/de.json' ]);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.deepEqual(plain(services[HERE]), {
            consent: { given: true, type: 'EXPLICIT' },
            essential: true, subservices: {}, name: 'Here',
        });
        // The rest of theirs refused, by name, as their deny's record has them.
        assert.equal(services[MAPS].consent.given, false, 'a functional one is not');
        assert.equal(services[MAPS].name, 'Google Maps');
        // A captcha the tenant files as functional stays on, as refuse() keeps one.
        assert.equal(services.hCap_1.consent.given, true, 'a captcha is never refused');
        assert.equal(services.offX, undefined, 'a switched-off one is not');
        assert.equal(services['not an id'], undefined, 'nor anything not an id');
        const stored = JSON.parse(w.localStorage.getItem('ucData'));
        assert.equal(stored.consent.services[HERE].consent, true);
        // And what the page is told carries it too.
        const told = heard.find(([ name ]) => name === 'UC_CONSENT')[1];
        assert.equal(told.services[HERE].consent.given, true);
    });

    // gls-pakete.de's store finder waits on its ucEvent, and shows its own
    // consent prompt for AWS Location, the map, once told it is refused.
    it('fires the tenant\'s own window events, as theirs, with each service by name', async ( ) => {
        const fake = fetcher();
        fake.release();
        const { w, heard } = boot(fake);
        await settle(30);
        const events = heard.filter(([ name ]) => name === 'ucEvent');
        assert.equal(events.length, 1, 'only the window ones, and only valid names');
        assert.equal(events[0][1].event, 'consent_status');
        assert.equal(events[0][1].Here, true);
        assert.equal(events[0][1]['Google Maps'], false);
        // And again when the visitor turns one on by a click, so a page that
        // asked for it hears the answer.
        Object.defineProperty(w.navigator, 'userActivation', {
            value: { isActive: true }, configurable: true,
        });
        await w.UC_UI.acceptService(MAPS);
        const again = heard.filter(([ name ]) => name === 'ucEvent');
        assert.equal(again.length, 2);
        assert.equal(again[1][1]['Google Maps'], true);
    });

    // A second load, carrying the first one's record.
    const again = (fake, stored) => {
        const writes = [];
        const dom = runDom(reject, URL, page(TAG), w_ => {
            w_.localStorage.setItem('ucData', stored);
            // On the prototype: set on the Storage itself, it is an item.
            const real = w_.Storage.prototype.setItem;
            w_.Storage.prototype.setItem = function(key, value_) {
                writes.push(key);
                return real.call(this, key, value_);
            };
            w_.fetch = fake.fetch;
        });
        return { w: dom.window, writes };
    };

    it('keeps a service turned on before its name was known, and names it', async ( ) => {
        const failing = fetcher(( ) => new Error('blocked'));
        failing.release();
        const first = boot(failing).w;
        await settle(30);
        Object.defineProperty(first.navigator, 'userActivation', {
            value: { isActive: true }, configurable: true,
        });
        await first.UC_UI.acceptService(MAPS);
        const fake = fetcher();
        fake.release();
        const { w } = again(fake, first.localStorage.getItem('ucData'));
        await settle(30);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, true);
        assert.equal(services[MAPS].name, 'Google Maps');
    });

    it('does not write the record again where the settings change nothing', async ( ) => {
        const fake = fetcher();
        fake.release();
        const first = boot(fake).w;
        await settle(30);
        const { writes } = again(fake, first.localStorage.getItem('ucData'));
        await settle(30);
        assert.deepEqual(writes.filter(key => key === 'ucData'), []);
    });

    it('asks with no cookies and no referrer', async ( ) => {
        const fake = fetcher();
        fake.release();
        boot(fake);
        await settle(30);
        assert.deepEqual({ ...fake.options[0] }, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    });

    // An id of __proto__ would set the services map's prototype rather than
    // add an entry, and every id read after it would see what it set.
    it('takes no __proto__ id from their settings', async ( ) => {
        const fake = fetcher(( ) => Object.assign({}, SETTINGS, {
            consentTemplates: [
                JSON.parse('{"templateId":"__proto__","categorySlug":"essential","_meta":{"name":"P"}}'),
                { templateId: 'name', categorySlug: 'functional', _meta: { name: 'Named' } },
            ],
        }));
        fake.release();
        const { w } = boot(fake);
        await settle(30);
        const stored = JSON.parse(w.localStorage.getItem('ucData')).consent.services;
        assert.deepEqual(stored.name, { name: 'Named', consent: false });
    });

    it('takes no __proto__ id from a stored record', async ( ) => {
        const fake = fetcher(( ) => Object.assign({}, SETTINGS, {
            consentTemplates: [
                { templateId: 'name', categorySlug: 'functional', _meta: { name: 'Named' } },
            ],
        }));
        fake.release();
        const stored = '{"consent":{"services":{"__proto__":{"name":"P","consent":true}},' +
            '"type":"EXPLICIT"}}';
        const dom = runDom(reject, URL, page(TAG), w_ => {
            w_.localStorage.setItem('ucData', stored);
            w_.fetch = fake.fetch;
        });
        await settle(30);
        const services = JSON.parse(dom.window.localStorage.getItem('ucData')).consent.services;
        assert.deepEqual(services.name, { name: 'Named', consent: false });
    });

    it('takes a language the tenant has where the page\'s has no file', async ( ) => {
        const fake = fetcher(url => {
            if ( url.endsWith('/de.json') ) { return null; }
            if ( url.endsWith('/languages.json') ) {
                return { languagesAvailable: [ 'de', 'en' ] };
            }
            return SETTINGS;
        });
        fake.release();
        const { w } = boot(fake);
        await settle(30);
        assert.deepEqual(fake.asked.map(url => url.split('/').pop()),
            [ 'de.json', 'languages.json', 'en.json' ]);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[HERE].consent.given, true);
    });

    it('is not up until their settings are in, as theirs is not', async ( ) => {
        const fake = fetcher();
        const { w, heard } = boot(fake);
        await settle(30);
        assert.deepEqual(heard, []);
        assert.equal(w.UC_UI, undefined);
        fake.release();
        await settle(30);
        assert.deepEqual(heard.map(([ name ]) => name),
            [ 'UC_CONSENT', 'ucEvent', 'UC_UI_INITIALIZED' ]);
    });

    it('leaves the refusal as it was where the read fails', async ( ) => {
        const fake = fetcher(( ) => new Error('blocked'));
        fake.release();
        const { w, heard } = boot(fake);
        await settle(30);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[HERE], undefined);
        assert.equal(heard.at(-1)[0], 'UC_UI_INITIALIZED');
    });

    it('does not hold the page past its cap on a read that never ends', async ( ) => {
        const { heard } = boot(fetcher());
        await settle(200);
        assert.deepEqual(heard, []);
        await settle(3000);
        assert.equal(heard.at(-1)[0], 'UC_UI_INITIALIZED');
    });

    it('reads them under accept, and names every service on', async ( ) => {
        const fake = fetcher();
        fake.release();
        const { w, heard } = boot(fake, accept);
        await settle(30);
        assert.equal(fake.asked.length, 1);
        const events = heard.filter(([ name ]) => name === 'ucEvent');
        assert.equal(events.length, 1);
        assert.equal(events[0][1].Here, true);
        // Every service of theirs on, by name, as their accept-all records.
        assert.equal(events[0][1]['Google Maps'], true);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, true);
    });

    // The settings dialog a clicked showSecondLayer opens.
    const withUi = (fake, code = reject) => {
        const roots = [];
        const heard = [];
        const dom = runDom(code, URL, page(TAG), w_ => {
            w_.fetch = fake.fetch;
            const real = w_.Element.prototype.attachShadow;
            w_.Element.prototype.attachShadow = function(options) {
                const root = real.call(this, options);
                roots.push(root);
                return root;
            };
            w_.addEventListener('ucEvent', ev => { heard.push(plain(ev.detail)); });
        });
        return { w: dom.window, roots, heard };
    };
    const active = (w, on) => {
        Object.defineProperty(w.navigator, 'userActivation', {
            value: { isActive: on }, configurable: true,
        });
    };
    // A click as the browser makes one: dispatchEvent always clears
    // isTrusted, so it goes in the way jsdom's own input does.
    const trustedClick = (w, node) => {
        const ev = new w.MouseEvent('click', { bubbles: true, composed: true });
        idl.implForWrapper(ev).isTrusted = true;
        idl.implForWrapper(node)._dispatch(idl.implForWrapper(ev));
    };
    const rows = root => Array.from(root.querySelectorAll('label')).map(row => [
        row.textContent, row.querySelector('input').checked, row.querySelector('input').disabled,
    ]);
    const opened = async (fake, code) => {
        fake.release();
        const ui = withUi(fake, code);
        await settle(30);
        active(ui.w, true);
        await ui.w.UC_UI.showSecondLayer();
        return ui;
    };

    it('opens on a click with nothing ticked the visitor did not, in a root the page cannot reach', async ( ) => {
        const fake = fetcher();
        fake.release();
        const { w, roots } = withUi(fake);
        await settle(30);
        active(w, false);
        await w.UC_UI.showSecondLayer();
        assert.equal(roots.length, 0, 'not without a click');
        active(w, true);
        await w.__ucCmp.showSecondLayer();
        assert.equal(roots.length, 1);
        assert.deepEqual(rows(roots[0]), [
            [ 'Here', true, true ],
            [ 'Google Maps', false, false ],
            [ 'hCaptcha', true, true ],
        ]);
        assert.equal(roots[0].host.shadowRoot, null, 'closed');
        // A constructed sheet, which a page's style-src does not govern.
        assert.equal(roots[0].adoptedStyleSheets.length, 1);
        const rules = Array.from(roots[0].adoptedStyleSheets[0].cssRules, rule => rule.cssText);
        assert.ok(rules.some(rule => rule.includes('position: fixed')), rules.join(' '));
        assert.equal(roots[0].querySelector('style'), null);
        const buttons = Array.from(roots[0].querySelectorAll('button')).map(b => b.textContent);
        assert.deepEqual(buttons, [ 'Schliessen', 'Speichern' ], 'their labels, and no accept-all');
        await w.UC_UI.showSecondLayer();
        assert.equal(roots.length, 1, 'one at a time');
    });

    it('saves what the visitor ticked, on a real click only, and tells the page', async ( ) => {
        const { w, roots, heard } = await opened(fetcher());
        const root = roots[0];
        root.querySelectorAll('input')[1].checked = true;
        const save = root.querySelectorAll('button')[1];
        save.click();
        let services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, false, 'a script click grants nothing');
        trustedClick(w, save);
        await settle(10);
        services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, true);
        assert.equal(JSON.parse(w.localStorage.getItem('ucData')).consent.services[MAPS].consent, true);
        assert.equal(heard.at(-1)['Google Maps'], true);
        assert.equal(root.host.isConnected, false, 'and closes');
    });

    it('turns off again what the visitor turned on', async ( ) => {
        const fake = fetcher();
        fake.release();
        const { w, roots } = withUi(fake);
        await settle(30);
        active(w, true);
        await w.UC_UI.acceptService(MAPS);
        await w.UC_UI.showSecondLayer();
        const root = roots[0];
        const box = Array.from(root.querySelectorAll('label'))
            .find(row => row.textContent === 'Google Maps').querySelector('input');
        assert.equal(box.checked, true, 'shown as on');
        box.checked = false;
        trustedClick(w, root.querySelectorAll('button')[1]);
        await settle(10);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, false);
        assert.equal(JSON.parse(w.localStorage.getItem('ucData')).consent.services[MAPS].consent, false);
    });

    it('opens again after the page dropped it', async ( ) => {
        const { w, roots } = await opened(fetcher());
        roots[0].host.remove();
        await w.UC_UI.showSecondLayer();
        assert.equal(roots.length, 2);
        assert.equal(roots[1].host.isConnected, true);
    });

    it('counts no category without a slug as essential', async ( ) => {
        const fake = fetcher(( ) => Object.assign({}, SETTINGS, {
            categories: [ { isEssential: true }, { categorySlug: '', isEssential: true } ],
            consentTemplates: [
                { templateId: 'fbp_1', _meta: { name: 'Facebook Pixel' } },
                { templateId: 'fbp_2', categorySlug: '', _meta: { name: 'Facebook Pixel 2' } },
            ],
        }));
        fake.release();
        const { w } = boot(fake);
        await settle(30);
        const stored = JSON.parse(w.localStorage.getItem('ucData')).consent.services;
        assert.equal(stored.fbp_1.consent, false);
        assert.equal(stored.fbp_2.consent, false);
    });

    it('closes without a change', async ( ) => {
        const { w, roots } = await opened(fetcher());
        roots[0].querySelectorAll('input')[1].checked = true;
        roots[0].querySelectorAll('button')[0].click();
        assert.equal(roots[0].host.isConnected, false);
        // And on Escape, as a dialog does.
        await w.UC_UI.showSecondLayer();
        roots[1].querySelector('[role=dialog]').dispatchEvent(
            new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(roots[1].host.isConnected, false);
        const services = (await w.__ucCmp.getConsentDetails()).services;
        assert.equal(services[MAPS].consent.given, false);
    });

    it('falls back to a style element where there are no constructed sheets', async ( ) => {
        const fake = fetcher();
        fake.release();
        const roots = [];
        const dom = runDom(reject, URL, page(TAG), w_ => {
            w_.fetch = fake.fetch;
            delete w_.CSSStyleSheet;
            const real = w_.Element.prototype.attachShadow;
            w_.Element.prototype.attachShadow = function(options) {
                const root = real.call(this, options);
                roots.push(root);
                return root;
            };
        });
        const w = dom.window;
        await settle(30);
        active(w, true);
        await w.UC_UI.showSecondLayer();
        assert.equal(roots.length, 1);
        assert.match(roots[0].querySelector('style').textContent, /position:fixed/);
    });

    it('opens nothing under accept, or where the settings were not read', async ( ) => {
        assert.equal((await opened(fetcher(), accept)).roots.length, 0);
        assert.equal((await opened(fetcher(( ) => new Error('blocked')))).roots.length, 0);
    });

    // reject-unblock: the same refusal, with the tenant's maps and videos on.
    const AWS = 'J39GyuWQq';
    const EMBEDS = Object.assign({}, SETTINGS, {
        consentTemplates: SETTINGS.consentTemplates.concat([
            { templateId: AWS, categorySlug: 'functional', _meta: { name: 'Amazon Web Services' } },
            { templateId: 'gtm_1', categorySlug: 'functional', _meta: { name: 'Google Tag Manager' } },
            { templateId: 'hj_1', categorySlug: 'marketing', _meta: { name: 'Hotjar' } },
            { templateId: 'yt_1', categorySlug: 'marketing', _meta: { name: 'YouTube Video' } },
        ]),
    });

    it('reject-unblock turns on the maps and videos, by name, and nothing beside them', async ( ) => {
        const fake = fetcher(( ) => EMBEDS);
        fake.release();
        const { w, heard } = boot(fake, unblock);
        await settle(30);
        const said = heard.find(([ name ]) => name === 'ucEvent')[1];
        assert.equal(said['Amazon Web Services'], true);
        assert.equal(said['Google Maps'], true);
        assert.equal(said['YouTube Video'], true, 'in any category');
        assert.equal(said['Google Tag Manager'], false, 'not what is filed beside them');
        assert.equal(said.Hotjar, false);
        const stored = JSON.parse(w.localStorage.getItem('ucData')).consent.services;
        assert.equal(stored[AWS].consent, true);
        // The refusal itself is reject's: consent mode still denied.
        const update = Array.from(w.dataLayer).find(entry =>
            entry[0] === 'consent' && entry[1] === 'update');
        assert.equal(update[2].ad_storage, 'denied');
    });

    it('reject leaves them off, and reject-unblock turns on one reject stored off', async ( ) => {
        const fake = fetcher(( ) => EMBEDS);
        fake.release();
        const first = boot(fake).w;
        await settle(30);
        const stored = first.localStorage.getItem('ucData');
        assert.equal(JSON.parse(stored).consent.services[AWS].consent, false);
        const dom = runDom(unblock, URL, page(TAG), w_ => {
            w_.localStorage.setItem('ucData', stored);
            w_.fetch = fake.fetch;
        });
        await settle(30);
        const services = (await dom.window.__ucCmp.getConsentDetails()).services;
        assert.equal(services[AWS].consent.given, true);
    });

    it('reject-unblock shows them on, and locked, in the settings list', async ( ) => {
        const { roots } = await opened(fetcher(( ) => EMBEDS), unblock);
        const row = rows(roots[0]).find(([ name ]) => name === 'Amazon Web Services');
        assert.deepEqual(row, [ 'Amazon Web Services', true, true ]);
        const gtm = rows(roots[0]).find(([ name ]) => name === 'Google Tag Manager');
        assert.deepEqual(gtm, [ 'Google Tag Manager', false, false ]);
    });
});
