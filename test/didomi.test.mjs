/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Didomi. Everything asserted here is their own shape, read off their SDK:
    the record their token-building function returns, the three events their
    sendEvents() emits in order, and the twenty field names their state
    object carries.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import {
    cookies, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

const URL = 'https://www.20minutos.es/noticia/';
const LOADER = 'https://sdk.privacy-center.org/' +
    '6e7011c3-735d-4a5c-b4d8-c8b97a71fd01/loader.js?target=www.20minutos.es';
const PAGE = '<!doctype html><html lang="es"><head>' +
    '<script src="' + LOADER + '"></script>' +
    '</head><body><p id="content">x</p></body></html>';

let reject;
let accept;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('didomi-reject.js');
    accept = resources.get('didomi-accept.js');
});

// runDom returns the jsdom instance, not its window.
const boot = (which, options = {}) => runDom(
    which, options.url || URL, options.html || PAGE,
    w => {
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
).window;

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

const token = w => {
    const raw = cookies(w).get('didomi_token');
    assert.ok(raw !== undefined, 'no didomi_token cookie');
    return JSON.parse(w.atob(raw));
};

/******************************************************************************/

describe('didomi-reject', ( ) => {
    // Their own SDK registers two listeners in a single push, so a stub that
    // reads arguments[0] alone loses the second without a sound.
    it('takes every entry handed to one push, not just the first', ( ) => {
        const w = boot(reject);
        const seen = [];
        // ready is the event theirs answers straight away, so all three
        // listeners being run is the proof every entry was taken.
        w.didomiEventListeners.push(
            { event: 'ready', listener: ( ) => { seen.push('first'); } },
            { event: 'ready', listener: ( ) => { seen.push('second'); } },
            { event: 'ready', listener: ( ) => { seen.push('third'); } },
        );
        assert.deepEqual(seen, [ 'first', 'second', 'third' ],
            'entries past the first were dropped: ' + seen.join(','));
    });

    it('runs every function handed to one didomiOnReady push', ( ) => {
        const w = boot(reject);
        const ran = [];
        w.didomiOnReady.push(
            ( ) => { ran.push('a'); },
            ( ) => { ran.push('b'); },
        );
        assert.deepEqual(ran, [ 'a', 'b' ],
            'functions past the first were dropped: ' + ran.join(','));
    });

    // An array's own push returns the length it has after appending, and
    // [].push(a, b) is 2: both queues answer the same, not a constant 1.
    it('returns from both queue pushes what an array\'s own push would', ( ) => {
        const w = boot(reject);
        assert.equal(w.didomiOnReady.push(( ) => { }, ( ) => { }),
            [].push(0, 0));
        assert.equal(w.didomiEventListeners.push(
            { event: 'x', listener: ( ) => { } },
            { event: 'y', listener: ( ) => { } },
            { event: 'z', listener: ( ) => { } }), [].push(0, 0, 0));
    });

    // A page writes didomiOnReady = didomiOnReady || [], and an array's own
    // push is not enumerable. Both queues we stand in its place have to agree.
    it('installs both queue pushes without making them enumerable', ( ) => {
        const w = boot(reject);
        for ( const name of [ 'didomiOnReady', 'didomiEventListeners' ] ) {
            const queue = w[name];
            assert.ok(Array.isArray(queue), name + ' is not an array');
            const own = Object.getOwnPropertyDescriptor(queue, 'push');
            assert.ok(own, name + ' has no own push');
            assert.equal(own.enumerable, false, name + ' push is enumerable');
            const seen = [];
            for ( const key in queue ) { seen.push(key); }
            assert.equal(seen.includes('push'), false,
                name + ' for..in yields push');
        }
    });

    it('writes their record, in their own shape', ( ) => {
        const w = boot(reject);
        const record = token(w);
        assert.deepEqual(
            Object.keys(record).sort(),
            [
                'created', 'purposes', 'purposes_li', 'updated',
                'user_id', 'vendors', 'vendors_li', 'version',
            ]
        );
        for ( const key of [ 'vendors', 'purposes', 'vendors_li', 'purposes_li' ] ) {
            assert.deepEqual(
                Object.keys(record[key]).sort(), [ 'disabled', 'enabled' ], key
            );
        }
        assert.equal(record.version, 2, 'the TCF it answers with');
    });

    it('consents to nothing, which is what their refusal is', ( ) => {
        const w = boot(reject);
        const record = token(w);
        assert.deepEqual(record.purposes.enabled, []);
        assert.deepEqual(record.purposes_li.enabled, []);
        assert.ok(record.purposes.disabled.length > 8, 'and lists what it refused');
        assert.ok(record.purposes.disabled.includes('select_personalized_ads'));
        assert.equal(w.Didomi.getUserConsentStatusForPurpose('cookies'), false);
        assert.equal(w.Didomi.getUserConsentStatusForVendor('google'), false);
    });

    it('writes it to localStorage as well, as their storage service does', ( ) => {
        const w = boot(reject);
        const stored = w.localStorage.getItem('didomi_token');
        assert.ok(stored !== null);
        assert.deepEqual(
            JSON.parse(w.atob(stored)).purposes.enabled, []
        );
    });

    it('publishes the state a site gates its own content on', ( ) => {
        const w = boot(reject);
        const state = w.didomiState;
        assert.equal(state.didomiGDPRApplies, 1);
        assert.equal(state.didomiRegulationName, 'gdpr');
        assert.equal(state.didomiPurposesConsent, '', 'nothing consented');
        assert.ok(
            state.didomiPurposesConsentDenied.includes('measure_ad_performance')
        );
        assert.match(state.didomiIABConsent, /^C[\w-]+\./, 'the refusal, as a TC string');
    });

    it('pushes that state into the data layer, as theirs does', ( ) => {
        const w = boot(reject);
        assert.ok(Array.isArray(w.dataLayer));
        assert.ok(
            w.dataLayer.some(item => item && item.didomiGDPRApplies === 1),
            JSON.stringify(w.dataLayer).slice(0, 200)
        );
    });

    it('emits their three events, in their order', ( ) => {
        const seen = [];
        const w = boot(reject, {
            before: w_ => {
                w_.didomiEventListeners = [
                    { event: 'consent.changed', listener: ( ) => seen.push('public') },
                    { event: 'internal.consent.changed', listener: ( ) => seen.push('changed') },
                    { event: 'internal.consent.updated', listener: ( ) => seen.push('updated') },
                ];
            },
        });
        assert.deepEqual(seen, [ 'updated', 'changed', 'public' ]);
        assert.equal(typeof w.Didomi, 'object');
    });

    it('hands their listener the payload their sendEvents does', ( ) => {
        let got = null;
        boot(reject, {
            before: w_ => {
                w_.didomiEventListeners = [
                    { event: 'consent.changed', listener: p => { got = p; } },
                ];
            },
        });
        assert.equal(got.fromEUConsent, false);
        assert.equal(got.action, 'disagreeToAll');
        // Their live object, from the page's realm, so deepEqual against a
        // node-side [] compares prototypes and fails.
        assert.equal(got.consentToken.purposes.enabled.length, 0);
        assert.ok(got.consentToken.purposes.disabled.length > 8);
    });

    it('drains didomiOnReady, and keeps it working afterwards', ( ) => {
        const seen = [];
        const w = boot(reject, {
            before: w_ => {
                w_.didomiOnReady = [ api => seen.push(typeof api.getUserStatus) ];
            },
        });
        assert.deepEqual(seen, [ 'function' ], 'the queued one ran');
        w.didomiOnReady.push(api => seen.push(api === w.Didomi));
        assert.deepEqual(seen, [ 'function', true ], 'and a late one runs too');
    });

    it('answers a listener registered after it settled', ( ) => {
        const w = boot(reject);
        let hits = 0;
        w.Didomi.on('consent.changed', ( ) => { hits += 1; });
        assert.equal(hits, 1, 'a late listener is answered, not parked');
        w.didomiEventListeners.push({
            event: 'ready', listener: api => { hits += (api === w.Didomi ? 1 : 0); },
        });
        assert.equal(hits, 2);
    });

    // Only the three names their sendEvents() emits are answered late, by
    // either way of adding a listener. Their other consent.* names carry
    // other payloads - consent.pendingchanged is {pendingConsents}, from
    // their UI - so before 1.0.7 a pushed listener for one got the wrong one.
    it('answers a late listener only for the events a decision fires', ( ) => {
        const w = boot(reject);
        const heard = [];
        const names = [
            'internal.consent.updated', 'internal.consent.changed',
            'consent.changed', 'consent.pendingchanged',
            'consent.changedwithsignature', 'consent.asked',
        ];
        for ( const name of names ) {
            w.Didomi.on(name, ( ) => { heard.push('on ' + name); });
            w.didomiEventListeners.push({
                event: name, listener: ( ) => { heard.push('push ' + name); },
            });
        }
        assert.deepEqual(heard, [
            'on internal.consent.updated', 'push internal.consent.updated',
            'on internal.consent.changed', 'push internal.consent.changed',
            'on consent.changed', 'push consent.changed',
        ]);
    });

    // Theirs: isConsentRequired is whether a regulation applies, which GDPR
    // does here - a page that reads false loads every vendor. Whether to
    // collect is the other question, and the answer to that is no.
    it('says consent is required, and not to collect it', ( ) => {
        const w = boot(reject);
        const d = w.Didomi;
        assert.equal(d.isConsentRequired(), true);
        assert.equal(d.isRegulationApplied('gdpr'), true);
        assert.equal(d.isRegulationApplied('ccpa'), false);
        assert.equal(d.shouldConsentBeCollected(), false);
        assert.equal(d.willNoticeBeShown(), false);
        assert.equal(d.isUserConsentStatusPartial(), false);
        assert.equal(d.notice.isVisible(), false);
        assert.doesNotThrow(( ) => d.notice.hide());
        assert.doesNotThrow(( ) => d.preferences.show());
    });

    it('reports no TCF where another CMP has one up', ( ) => {
        const other = function() {};
        const w = boot(reject, { before: w_ => { w_.__tcfapi = other; } });
        const status = w.Didomi.getUserStatus();
        assert.equal(status.consent_string, '');
        assert.equal(status.addtl_consent, '');
        assert.equal(w.Didomi.getTCFVersion(), null);
        assert.equal(w.__tcfapi, other, 'theirs is left up');
    });

    // Their SDK and loader dispatch no DOM event; didomi-ready is a type
    // their tag-manager integrations pass, and goes to the data layer.
    it('fires no DOM event, as theirs fires none', async ( ) => {
        let heard = 0;
        boot(reject, {
            before: w_ => {
                for ( const target of [ w_, w_.document ] ) {
                    target.addEventListener('didomi-ready', ( ) => { heard += 1; });
                }
            },
        });
        await settle();
        assert.equal(heard, 0);
    });

    it('stands aside where their SDK already answered', ( ) => {
        const w = boot(reject, {
            before: w_ => {
                w_.Didomi = { theirs: true };
            },
        });
        const out = lines(w);
        assert.equal(w.Didomi.theirs, true);
        assert.equal(cookies(w).get('didomi_token'), undefined,
            'and writes no record over theirs');
        assert.ok(out.length === 0 || out.join(' ').includes('kept=theirs'));
    });

    it('takes a page element with id Didomi for nothing of theirs', ( ) => {
        const w = boot(reject, {
            html: '<html><head></head><body><div id="Didomi"></div></body></html>',
        });
        assert.equal(typeof w.Didomi.getUserStatus, 'function');
        assert.equal(token(w).purposes.enabled.length, 0);
    });

    it('says what it did', ( ) => {
        let out;
        boot(reject, { before: w_ => { out = lines(w_); } });
        assert.equal(out.length, 1);
        assert.ok(out[0].includes('didomi-reject ' + versions.didomi), out[0]);
        assert.ok(out[0].includes('purposes=none'), out[0]);
        assert.ok(out[0].includes('token=written'), out[0]);
        assert.ok(out[0].includes('tcf=on'), out[0]);
    });
});

/******************************************************************************/

describe('didomi-accept', ( ) => {
    it('answers an empty purpose tree where the tenant gave none, and leaves theirs alone', ( ) => {
        // sudouest.fr's consent-or-pay wall counts a missing
        // preferences.categories as no advertising consent.
        const w = boot(accept, { before: w_ => { w_.didomiConfig = { notice: { enable: false } }; } });
        const config = w.Didomi.getConfig();
        assert.equal(Array.isArray(config.preferences.categories), true);
        assert.equal(config.preferences.categories.length, 0);
        assert.equal(config.notice.enable, false);
        assert.equal(w.didomiConfig.preferences, undefined);
        const tree = [ { id: 'UHh2tF', children: [ { purposeId: 'advertising' } ] } ];
        const w2 = boot(accept, { before: w_ => { w_.didomiConfig = { preferences: { categories: tree } }; } });
        assert.equal(w2.Didomi.getConfig().preferences.categories[0].id, 'UHh2tF');
        const w3 = boot(reject, { before: w_ => { w_.didomiConfig = { notice: { enable: false } }; } });
        assert.equal(w3.Didomi.getConfig().preferences, undefined);
    });

    it('consents to every purpose they define', ( ) => {
        const w = boot(accept);
        const record = token(w);
        assert.deepEqual(record.purposes.disabled, []);
        assert.ok(record.purposes.enabled.includes('cookies'));
        assert.ok(record.purposes.enabled.includes('select_personalized_ads'));
        assert.equal(w.Didomi.getUserConsentStatusForPurpose('cookies'), true);
        assert.equal(w.Didomi.getUserConsentStatusForVendor('google'), true);
    });

    it('reports them where a site reads its own gate', ( ) => {
        const w = boot(accept);
        assert.ok(w.didomiState.didomiPurposesConsent.includes('cookies'));
        assert.equal(w.didomiState.didomiPurposesConsentDenied, '');
    });

    it('takes a purpose the tenant named itself', ( ) => {
        // Their ids are a fixed vocabulary, but a tenant may add its own and
        // declare them in didomiConfig - which is the only place this can
        // learn them.
        const w = boot(accept, {
            before: w_ => {
                w_.didomiConfig = {
                    app: { customPurposes: [ { id: 'house-ads' }, { id: 'abtest' } ] },
                };
            },
        });
        const enabled = token(w).purposes.enabled;
        assert.ok(enabled.includes('house-ads'), enabled.join(','));
        assert.ok(enabled.includes('abtest'));
        assert.equal(w.Didomi.getUserConsentStatusForPurpose('house-ads'), true);
    });

    it('invents no TC string where another CMP has one up', ( ) => {
        const w = boot(accept, { before: w_ => { w_.__tcfapi = function() {}; } });
        assert.equal(w.didomiState.didomiIABConsent, '');
        assert.equal(w.Didomi.getUserStatus().consent_string, '');
    });

    it('answers a page that drives the decision itself', ( ) => {
        const w = boot(accept);
        assert.equal(w.Didomi.setUserAgreeToAll(), true);
        assert.equal(w.Didomi.setUserDisagreeToAll(), false,
            'an accept resource does not re-record as refused');
        assert.deepEqual(token(w).purposes.disabled, []);
    });

    it('says what it did', ( ) => {
        let out;
        boot(accept, { before: w_ => { out = lines(w_); } });
        assert.ok(out[0].includes('didomi-accept'), out[0]);
        assert.ok(out[0].includes('purposes=all'), out[0]);
    });
});

/******************************************************************************/

// Measured on their SDK, booted with a tenant's own configuration and driven
// through their own refusal and acceptance.
describe('didomi, their public surface', ( ) => {
    const plain = value => JSON.parse(JSON.stringify(value));

    // kleber.pl shows its YouTube player only once this calls back.
    it('calls a vendor status subscriber with the answer', ( ) => {
        for ( const [ which, given ] of [ [ reject, false ], [ accept, true ] ] ) {
            const w = boot(which);
            const seen = [];
            w.Didomi.getObservableOnUserConsentStatusForVendor('c:youtube')
                .subscribe(status => { seen.push(status); });
            assert.deepEqual(seen, [ given ]);
        }
    });

    // Their documented chain: filter, first, distinctUntilChanged.
    it('chains the operators their docs name', ( ) => {
        const w = boot(accept);
        const seen = [];
        const observe = ( ) =>
            w.Didomi.getObservableOnUserConsentStatusForVendor('c:youtube');
        observe().filter(status => status !== undefined).first()
            .distinctUntilChanged().subscribe(status => { seen.push(status); });
        observe().filter(status => status === false)
            .subscribe(status => { seen.push(status); });
        assert.deepEqual(seen, [ true ]);
    });

    it('keys getCurrentUserStatus by id, as theirs does', ( ) => {
        for ( const [ which, enabled ] of [ [ reject, false ], [ accept, true ] ] ) {
            const w = boot(which);
            const status = w.Didomi.getCurrentUserStatus();
            assert.deepEqual(Object.keys(status), [
                'user_id', 'created', 'updated', 'vendors', 'purposes',
                'regulation', 'consent_string', 'addtl_consent',
            ]);
            assert.deepEqual(plain(status.purposes.cookies),
                { id: 'cookies', enabled });
            assert.equal(status.regulation, 'gdpr');
            assert.deepEqual(plain(status.vendors), {});
            assert.equal(status.user_id, w.Didomi.getUserStatus().user_id);
        }
    });

    // Atresmedia's check, as their bundle has it: every purpose, special
    // feature and custom purpose their config requires must be enabled in
    // getCurrentUserStatus(), or their wall's backdrop stays up.
    it('gives a tenant purpose asked for by id under accept, as Atresmedia reads it', ( ) => {
        const required = [
            'cookies', 'select_basic_ads', 'geolocation_data',
            'compartir-9cQLGLrC', 'usarfuent-NFVWb27r',
        ];
        for ( const [ which, expected ] of [ [ reject, false ], [ accept, true ] ] ) {
            const w = boot(which);
            const r = w.Didomi.getCurrentUserStatus().purposes;
            const all = required.every(m => { const v = r[m]; return v != null && v.enabled; });
            assert.equal(all, expected);
            assert.equal(r['compartir-9cQLGLrC'] === undefined, which === reject);
            assert.equal(Object.keys(r).includes('compartir-9cQLGLrC'), false);
            assert.equal(JSON.stringify(r).includes('compartir'), false);
            assert.equal(r.then, undefined);
            assert.equal(typeof r.hasOwnProperty, 'function');
            assert.equal(w.Didomi.getUserConsentStatusForPurpose('usarfuent-NFVWb27r'), expected);
            assert.equal(w.Didomi.getUserLegitimateInterestStatusForPurpose('usarfuent-NFVWb27r'), expected);
        }
    });

    it('answers getUserConsentStatusForAll in their older shape', ( ) => {
        for ( const [ which, on ] of [ [ reject, false ], [ accept, true ] ] ) {
            const status = boot(which).Didomi.getUserConsentStatusForAll();
            assert.equal(status.purposes.enabled.includes('cookies'), on);
            assert.equal(status.purposes.disabled.includes('cookies'), !on);
            assert.deepEqual(plain(status.vendors), { enabled: [], disabled: [] });
        }
    });

    it('takes a transaction and changes nothing with it', ( ) => {
        const w = boot(reject);
        const t = w.Didomi.openCurrentUserStatusTransaction();
        t.enablePurpose('cookies');
        t.enableVendor('c:utiq');
        assert.equal(t.commit(), false);
        assert.equal(w.Didomi.getUserConsentStatusForPurpose('cookies'), false);
    });

    it('answers the rest of their documented API, rather than throwing', ( ) => {
        const D = boot(reject).Didomi;
        assert.equal(D.shouldUserStatusBeCollected(), false);
        assert.equal(D.isUserStatusPartial(), false);
        assert.equal(D.getExperiment(), null);
        assert.equal(D.addVendorStatusListener('google', ( ) => {}), -1);
        assert.equal(D.setUser({ organizationUserId: 'x' }), undefined);
        assert.equal(typeof D.clearUser().then, 'function');
        assert.equal(D.getUserConsentStatusForPurpose('cookies'), false);
    });

    // netzwelt.de's contentpass fallback, as it runs: from didomiOnReady,
    // with the rest of its callback after the call.
    it('takes configure() from a page, as netzwelt.de calls it', ( ) => {
        const w = boot(reject);
        let after = false;
        w.didomiOnReady.push(D => {
            const config = D.getConfig() || {};
            D.configure({ ...config, notice: { ...config.notice, enable: true } });
            after = true;
        });
        assert.equal(after, true);
        assert.equal(w.Didomi.notice.configure({}), undefined);
        assert.equal(w.Didomi.notice.isVisible(), false);
    });
});

describe('didomi, a visit that is not the first', ( ) => {
    const tokenOf = purposes => encodeURIComponent(Buffer.from(JSON.stringify({
        user_id: 'u', created: 'c', updated: 'c', version: null,
        purposes, purposes_li: purposes,
        vendors: { enabled: [], disabled: [] },
        vendors_li: { enabled: [], disabled: [] },
    })).toString('base64'));
    const REFUSED = tokenOf({ enabled: [], disabled: [ 'cookies' ] });
    // Their own writer leaves the base64 as it is, '=' padding and all; a
    // server that set it may have percent-encoded it. Either is read.
    const padded = purposes => {
        for ( let pad = ''; ; pad += 'x' ) {
            const raw = Buffer.from(JSON.stringify({
                user_id: 'u' + pad, purposes,
            })).toString('base64');
            if ( raw.endsWith('=') ) { return raw; }
        }
    };
    const AGREED = tokenOf({ enabled: [ 'cookies', 'select_basic_ads' ], disabled: [] });

    const visit = (which, cookie, extra) => {
        const seen = [];
        const w = boot(which, {
            before: w_ => {
                if ( cookie !== undefined ) {
                    w_.document.cookie = 'didomi_token=' + cookie + '; path=/';
                }
                w_.didomiEventListeners = [
                    { event: 'consent.changed', listener: ( ) => seen.push('changed') },
                ];
                if ( typeof extra === 'function' ) { extra(w_); }
            },
        });
        return { w, seen };
    };
    // Out of the page's realm, for deepEqual.
    const events = w => JSON.parse(JSON.stringify(
        w.dataLayer.filter(item => item && item.event).map(item => item.event)
    ));

    // Theirs emits consent.changed from sendEvents(), which runs on a
    // decision; a page load with one already made emits nothing. A page that
    // reloads on it would otherwise reload on every load.
    it('tells no one consent changed when the refusal was already made', ( ) => {
        const { w, seen } = visit(reject, REFUSED);
        assert.deepEqual(seen, []);
        let late = 0;
        w.Didomi.on('consent.changed', ( ) => { late += 1; });
        w.didomiEventListeners.push({
            event: 'consent.changed', listener: ( ) => { late += 1; },
        });
        assert.equal(late, 0);
        assert.deepEqual(events(w), [ 'didomi-consent', 'didomi-ready' ]);
    });

    it('reads the answer however their token was kept', ( ) => {
        const raw = padded({ enabled: [], disabled: [ 'cookies' ] });
        for ( const cookie of [ raw, encodeURIComponent(raw) ] ) {
            assert.deepEqual(visit(reject, cookie).seen, [], cookie);
        }
        // Only in their localStorage copy, the cookie gone.
        const { seen } = visit(reject, undefined, w_ => {
            w_.localStorage.setItem('didomi_token', raw);
        });
        assert.deepEqual(seen, []);
    });

    // Theirs records and announces only a status that changed, and the page
    // can only ask for the one this already holds.
    it('tells no one when the page asks again for the answer it has', ( ) => {
        const { w, seen } = visit(reject, REFUSED);
        const before = w.dataLayer.length;
        assert.equal(w.Didomi.setUserDisagreeToAll(), true);
        assert.deepEqual(seen, []);
        assert.equal(w.dataLayer.length, before);
        // And on the visit that decided, not a second time.
        const first = visit(reject);
        first.w.Didomi.setUserDisagreeToAll();
        assert.deepEqual(first.seen, [ 'changed' ]);
    });

    it('puts the token back if the page cleared it', ( ) => {
        const { w } = visit(reject, REFUSED);
        w.document.cookie = 'didomi_token=; path=/; domain=.20minutos.es; max-age=0';
        w.document.cookie = 'didomi_token=; path=/; max-age=0';
        assert.equal(cookies(w).get('didomi_token'), undefined, 'cleared first');
        w.Didomi.setUserDisagreeToAll();
        assert.equal(token(w).purposes.enabled.length, 0);
    });

    it('does, where the visitor had agreed before', ( ) => {
        const { seen } = visit(reject, AGREED);
        assert.deepEqual(seen, [ 'changed' ]);
    });

    it('tells a listener added from didomiOnReady once, not twice', ( ) => {
        let heard = 0;
        visit(reject, undefined, w_ => {
            w_.didomiOnReady = [ D => { D.on('consent.changed', ( ) => { heard += 1; }); } ];
        });
        assert.equal(heard, 1);
    });

    // Their GTM integration, from update(): the state goes in under
    // didomi-consent and then under the type - didomi-ready on load,
    // didomi-consent-changed after a decision. A trigger waits on those names.
    it('pushes their tag-manager events, ready and then changed', ( ) => {
        const { w } = visit(reject);
        assert.deepEqual(events(w), [
            'didomi-consent', 'didomi-ready', 'didomi-consent', 'didomi-consent-changed',
        ]);
        for ( const item of w.dataLayer ) {
            assert.equal(item.didomiGDPRApplies, 1, JSON.stringify(item).slice(0, 80));
        }
    });

    it('writes the refusal under a two-part suffix, over a token already there', ( ) => {
        const w = boot(reject, {
            url: 'https://www.example.co.uk/',
            before: w_ => {
                w_.document.cookie = 'didomi_token=' + AGREED +
                    '; domain=example.co.uk; path=/';
            },
        });
        assert.equal(token(w).purposes.enabled.length, 0);
    });

    // Their token name, where the tenant set one: theirs reads
    // cookies.didomiTokenCookieName off the config.
    it('writes under the cookie name the page configured', ( ) => {
        const w = boot(reject, {
            before: w_ => {
                w_.didomiConfig = { cookies: { didomiTokenCookieName: 'site_consent' } };
            },
        });
        assert.equal(cookies(w).get('didomi_token'), undefined);
        const raw = cookies(w).get('site_consent');
        assert.ok(raw !== undefined, w.document.cookie);
        assert.equal(JSON.parse(w.atob(decodeURIComponent(raw))).purposes.enabled.length, 0);
        assert.ok(w.localStorage.getItem('site_consent'));
    });

    it('refuses and grants TCF 2.2\'s eleventh purpose with the rest', ( ) => {
        assert.ok(boot(reject).didomiState.didomiPurposesConsentDenied
            .includes('use_limited_data_to_select_content'));
        assert.ok(boot(accept).didomiState.didomiPurposesConsent
            .includes('use_limited_data_to_select_content'));
    });

    it('says so when a second copy of itself finds the first', ( ) => {
        const out = [];
        const w = boot(reject, { before: w_ => {
            w_.console.info = line => { out.push(String(line)); };
        } });
        w.eval(reject);
        assert.match(out[1], / kept=consent-rr$/);
    });
});

// Their snippet's stub, as a tenant with IAB vendors serves it - from
// marmiton.org's page, the loader's own insertion left off. The labels its
// buffer uses are by position: see didomi-tcf.js.
const THEIR_STUB = '(function(){function a(e){if(!window.frames[e]){if(document.body&&document.body.firstChild){var t=document.body;var n=document.createElement("iframe");n.style.display="none";n.name=e;n.title=e;t.insertBefore(n,t.firstChild)}' +
    'else{setTimeout(function(){a(e)},5)}}}function e(n,r,o,c,s){function e(e,t,n,a){if(typeof n!=="function"){return}if(!window[r]){window[r]=[]}var i=false;if(s){i=s(e,t,n)}if(!i){window[r].push({command:e,parameter:t,callback:n,version:a})}}e.stub=true;function t(a){if(!window[n]||window[n].stub!==true){return}if(!a.data){return}' +
    'var i=typeof a.data==="string";var e;try{e=i?JSON.parse(a.data):a.data}catch(t){return}if(e[o]){var r=e[o];window[n](r.command,r.parameter,function(e,t){var n={};n[c]={returnValue:e,success:t,callId:r.callId};a.source.postMessage(i?JSON.stringify(n):n,"*")},r.version)}}' +
    'if(typeof window[n]!=="function"){window[n]=e;if(window.addEventListener){window.addEventListener("message",t,false)}else{window.attachEvent("onmessage",t)}}}e("__tcfapi","__tcfapiBuffer","__tcfapiCall","__tcfapiReturn");a("__tcfapiLocator");})();';

// The core segment's fields, by the IAB layout.
const decode = text => {
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let bits = '';
    for ( const c of text.split('.')[0] ) {
        bits += B64.indexOf(c).toString(2).padStart(6, '0');
    }
    const n = (at, width) => parseInt(bits.substr(at, width), 2);
    return {
        version: n(0, 6), cmpId: n(78, 12), cmpVersion: n(90, 12),
        consentScreen: n(102, 6), listVersion: n(120, 12), policy: n(132, 6),
        specialFeatures: bits.substr(140, 12), purposes: bits.substr(152, 24),
        purposesLi: bits.substr(176, 24), maxVendor: n(213, 16),
        // Right after an empty vendor consent section: 16 bits and a 0.
        maxVendorLi: n(230, 16),
    };
};

describe('didomi, the TCF API where the page put up their stub', ( ) => {
    const withStub = (which, extra) => boot(which, {
        before: w_ => {
            w_.eval(THEIR_STUB);
            if ( typeof extra === 'function' ) { extra(w_); }
        },
    });

    // A stub is not the only way a tenant loads IAB vendors: opodo.co.uk's
    // bundle injects the loader of a tenant listing 28 of them with no stub,
    // and their SDK puts __tcfapi up itself.
    it('answers where the page has no __tcfapi at all', async ( ) => {
        let out;
        const w = boot(reject, { before: w_ => { out = lines(w_); } });
        let data;
        w.__tcfapi('getTCData', 2, (d, ok) => { data = [ d, ok ]; });
        assert.equal(data[1], true);
        assert.equal(data[0].purpose.consents[1], false);
        assert.equal(cookies(w).get('euconsent-v2'), data[0].tcString);
        assert.equal(w.Didomi.getTCFVersion(), 2.2);
        assert.ok(out[0].endsWith(' tcf=on'), out[0]);
        await settle(5);
        assert.equal(w.document.querySelectorAll('iframe[name="__tcfapiLocator"]').length, 1);
        const nulled = boot(reject, { before: w_ => { w_.__tcfapi = null; } });
        assert.equal(typeof nulled.__tcfapi, 'function', 'a null one too');
    });

    it('leaves a __tcfapi that is not their stub alone', ( ) => {
        let out;
        const other = function() {};
        const w = boot(reject, { before: w_ => {
            out = lines(w_);
            w_.__tcfapi = other;
        } });
        assert.equal(w.__tcfapi, other);
        assert.equal(w.didomiState.didomiIABConsent, '');
        assert.ok(out[0].endsWith(' tcf=theirs'), out[0]);
    });

    it('answers what their stub parked, as their SDK would', ( ) => {
        const got = [];
        let out;
        const w = withStub(reject, w_ => {
            out = lines(w_);
            w_.__tcfapi('getTCData', 2, (data, ok) => got.push([ data, ok ]));
            w_.__tcfapi('ping', 2, (data, ok) => got.push([ data, ok ]));
        });
        assert.equal(got.length, 2);
        const [ [ data, ok ], [ ping ] ] = got;
        assert.equal(ok, true);
        assert.equal(data.gdprApplies, true);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.cmpId, 7);
        assert.equal(ping.cmpLoaded, true);
        assert.equal(ping.cmpId, 7);
        assert.equal(w.__tcfapiBuffer.length, 0, 'drained');
        assert.notEqual(w.__tcfapi.stub, true, 'theirs replaced');
        assert.ok(out[0].endsWith(' tcf=on'), out[0]);
    });

    // A direct call parks its version under parameter and its parameter
    // under version; a call their own listener forwarded parks them as
    // named. Either way the listener id has to reach removeEventListener.
    // The answer never changes, so a listener is never called again;
    // keeping it kept a framed caller's window alive with the closure.
    it('does not hold on to a TCF listener it will never call again', async ( ) => {
        const w = (withStub(reject)).window;
        assert.equal(await freesListener(cb => w.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('reads a parked call\'s parameter from where their stub put it', async ( ) => {
        const removed = [];
        let w;
        // Listeners 1, 2 and 3; then 3 is removed twice, which only the right
        // reading answers true and then false. Read the wrong way round, the
        // version 2 removes listener 2 instead.
        w = withStub(reject, w_ => {
            w_.__tcfapi('addEventListener', 2, ( ) => {});
            w_.__tcfapi('addEventListener', 2, ( ) => {});
            w_.__tcfapi('addEventListener', 2, ( ) => {});
            w_.__tcfapi('removeEventListener', 2, ok => removed.push(ok), 3);
            // Framed, through their listener, while the stub is still up.
            const frame = w_.frames.__tcfapiLocator;
            frame.addEventListener('message', ev => {
                const data = JSON.parse(ev.data).__tcfapiReturn;
                removed.push([ data.callId, data.returnValue ]);
            });
            w_.dispatchEvent(new w_.MessageEvent('message', {
                data: JSON.stringify({ __tcfapiCall: {
                    command: 'removeEventListener', version: 2,
                    parameter: 3, callId: 'x',
                } }),
                source: frame,
            }));
        });
        await settle(30);
        assert.deepEqual(removed, [ true, [ 'x', false ] ]);
        w.__tcfapi('removeEventListener', 2, ok => removed.push(ok), 2);
        assert.equal(removed[2], true, 'listener 2 untouched');
    });

    it('answers a framed vendor once, after their stub is gone', async ( ) => {
        const w = withStub(reject);
        const frame = w.frames.__tcfapiLocator;
        const replies = [];
        frame.addEventListener('message', ev => {
            replies.push(JSON.parse(ev.data).__tcfapiReturn);
        });
        w.dispatchEvent(new w.MessageEvent('message', {
            data: JSON.stringify({ __tcfapiCall: {
                command: 'getTCData', version: 2, callId: 9,
            } }),
            origin: 'https://www.20minutos.es',
            source: frame,
        }));
        await settle(30);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].callId, 9);
        assert.equal(replies[0].returnValue.tcString, w.Didomi.getUserStatus().consent_string);
    });

    it('refuses in the string, consent and legitimate interest both', ( ) => {
        const w = withStub(reject);
        const tc = decode(w.didomiState.didomiIABConsent);
        assert.equal(tc.version, 2);
        assert.equal(tc.cmpId, 7);
        assert.equal(tc.cmpVersion, 1);
        assert.equal(tc.consentScreen, 1);
        assert.equal(tc.listVersion, 191);
        assert.equal(tc.policy, 5);
        assert.equal(tc.purposes, '0'.repeat(24));
        assert.equal(tc.purposesLi, '0'.repeat(24));
        assert.equal(tc.specialFeatures, '0'.repeat(12));
        assert.equal(tc.maxVendor, 0);
        assert.equal(tc.maxVendorLi, 0);
        let data;
        w.__tcfapi('getTCData', 2, d => { data = d; });
        assert.equal(Object.keys(data.vendor.legitimateInterests).length, 0);
        assert.equal(assertDisclosure(data), 0, 'nothing granted, nothing disclosed');
    });

    it('grants in the string under the accept resource', ( ) => {
        const w = withStub(accept);
        const tc = decode(w.didomiState.didomiIABConsent);
        assert.equal(tc.purposes, '1'.repeat(11) + '0'.repeat(13));
        assert.equal(tc.purposesLi, '01000011111' + '0'.repeat(13));
        assert.equal(tc.specialFeatures, '11' + '0'.repeat(10));
        assert.equal(tc.maxVendor, 2000);
        let data;
        w.__tcfapi('getTCData', 2, d => { data = d; });
        assert.equal(data.vendor.consents[755], true);
        assert.equal(assertDisclosure(data), 2000, 'every vendor granted is disclosed');
        assert.equal(data.purpose.consents[1], true);
    });

    it('stores the string where theirs does, and reports it', ( ) => {
        const w = withStub(reject);
        const tc = w.didomiState.didomiIABConsent;
        // Core, disclosed vendors, publisher: the IAB encoder's order.
        assert.match(tc, /^C[\w-]+\.I[\w-]+\.Y[\w-]+$/);
        assert.equal(cookies(w).get('euconsent-v2'), tc);
        assert.equal(w.localStorage.getItem('euconsent-v2'), tc);
        assert.equal(w.Didomi.getUserStatus().consent_string, tc);
        assert.equal(w.Didomi.getTCFVersion(), 2.2);
        assert.equal(token(w).version, 2, 'their token says which TCF');
        assert.equal(token(boot(reject, { before: w_ => { w_.__tcfapi = function() {}; } })).version, null,
            'and none where another CMP answers');
        assert.ok(w.dataLayer.every(item => item.didomiIABConsent === tc));
    });

    // Theirs: vendors.iab.cmpId off the config's website and app blocks,
    // their default 7 only where neither has one.
    it('writes the tenant\'s own CMP id where the page configured one', ( ) => {
        const id = config => {
            const w = withStub(reject, w_ => { w_.didomiConfig = config; });
            let ping;
            w.__tcfapi('ping', 2, p => { ping = p; });
            assert.equal(ping.cmpId, decode(w.didomiState.didomiIABConsent).cmpId);
            return ping.cmpId;
        };
        assert.equal(id({ app: { vendors: { iab: { cmpId: 300 } } } }), 300);
        assert.equal(id({ website: { vendors: { iab: { cmpId: 301 } } } }), 301);
        assert.equal(id({ website: { vendors: { iab: { cmpId: 301 } } },
            app: { vendors: { iab: { cmpId: 300 } } } }), 300);
        assert.equal(id({ app: { vendors: { iab: { cmpId: '300' } } } }), 7);
        assert.equal(id({ app: { vendors: { iab: { cmpId: 5000 } } } }), 7);
    });

    it('stores it under the name the page configured', ( ) => {
        const w = withStub(reject, w_ => {
            w_.didomiConfig = { cookies: { iabCookieName: 'site_tcf' } };
        });
        assert.equal(cookies(w).get('euconsent-v2'), undefined);
        assert.equal(cookies(w).get('site_tcf'), w.didomiState.didomiIABConsent);
    });

    it('keeps the list version the visitor\'s own string carries', ( ) => {
        const first = withStub(reject).didomiState.didomiIABConsent;
        // The same string with version 201 at bit 120: 6 bits per character,
        // so characters 20 to 22.
        const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        let bits = '';
        for ( const c of first.split('.')[0] ) {
            bits += B64.indexOf(c).toString(2).padStart(6, '0');
        }
        bits = bits.slice(0, 120) + (201).toString(2).padStart(12, '0') + bits.slice(132);
        let prior = '';
        for ( let i = 0; i < bits.length; i += 6 ) {
            prior += B64.charAt(parseInt(bits.substr(i, 6), 2));
        }
        const w = withStub(reject, w_ => {
            w_.document.cookie = 'euconsent-v2=' + prior + '; path=/';
        });
        assert.equal(decode(w.didomiState.didomiIABConsent).listVersion, 201);
    });

    it('is up for a didomiOnReady callback that asks for it', ( ) => {
        let tc;
        withStub(reject, w_ => {
            w_.didomiOnReady = [ ( ) => {
                w_.__tcfapi('getTCData', 2, data => { tc = data.tcString; });
            } ];
        });
        assert.match(String(tc), /^C/);
    });
});

describe('filters, didomi', ( ) => {
    it('redirects their loader to the reject resource', ( ) => {
        assert.match(
            filtersText,
            /\|\|sdk\.privacy-center\.org\/\*\/loader\.js\$script,redirect=didomi-reject\.js/
        );
    });

    it('noops the two bundles only the loader asks for', ( ) => {
        assert.match(filtersText, /modern\/sdk\.\*\.js\$script,redirect=noopjs/);
        assert.match(filtersText, /modern\/ui-web-\*\.js\$script,redirect=noopjs/);
    });

    it('says in the list where TCF is answered', ( ) => {
        assert.match(filtersText, /IAB TCF: WHEREVER NO OTHER CMP HAS IT UP/);
        assert.doesNotMatch(filtersText, /WHAT THIS DOES NOT ANSWER YET: IAB TCF/);
    });
});
