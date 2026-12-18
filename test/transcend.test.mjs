/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle, versions,
} from './helpers.mjs';

const URL = 'https://www.costco.ca/shop';

// The purposes a real tenant carries, in the state their own cookie showed:
// two off, two on, and two of their tri-state "Auto". A later record off
// that tenant shows AlwaysBlock still reading "Auto" after a confirmed
// refusal, which is their engine declining to move a purpose it does not
// hold configurable - see writeCookie's note.
const PURPOSES = {
    AlwaysBlock: false,
    SaleOfInfo: false,
    DiRinProgress: 'Auto',
    Advertising: 'Auto',
    Analytics: true,
    Functional: true,
};

// Indiegogo's, which its airgap declares in this order and its own cookie
// carries in the same one: four purposes, none of them the tri-state, and
// none of the names the set above adds.
const IGG_PURPOSES = {
    SaleOfInfo: false,
    Analytics: false,
    Functional: false,
    Advertising: false,
};

// airgap as their own file installs it, with getConsent and setConsent
// behaving as theirs do.
// requireAuth off, so null is proof enough - the shape a tenant has when its
// own consent manager records a choice nobody clicked.
const AIRGAP = airgap('off');

// Their check, as airgap makes it: null passes only where requireAuth is off,
// and otherwise the auth must be a trusted event of type load.
function airgap(requireAuth, purposes = PURPOSES) {
    return 'window.__calls = [];' +
        'window.__purposes = ' + JSON.stringify(purposes) + ';' +
        'window.airgap = Object.assign({ readyQueue: [],' +
        ' ready(c) { this.readyQueue.push(c); } }, window.airgap);' +
        'window.airgap.loadOptions = ' +
        JSON.stringify({ requireAuth }) + ';' +
        'window.airgap.getConsent = function() {' +
        ' return { purposes: Object.assign({}, window.__purposes),' +
        ' confirmed: false, prompted: false, updated: false }; };' +
        'window.airgap.setConsent = function(auth, purposes, options) {' +
        ' window.__calls.push([ auth, purposes, options ]);' +
        ' if ( window.__setConsentResult === false ) { return false; }' +
        ' var ok = ' + (requireAuth === 'off'
            ? 'true'
            : '!!(auth && auth.type === "load" && auth.isTrusted)') + ';' +
        ' if ( ok ) { window.__purposes = purposes; }' +
        ' return ok; };' +
        // Their own signal set, built from the browser's.
        'window.airgap.getPrivacySignals = function() {' +
        ' return new Set(navigator.globalPrivacyControl ? [ "GPC" ] : []); };';
}

// Their ready() once airgap is loaded: the callback runs at once.
const READY_NOW = 'window.airgap.ready = function(c) { c(window.airgap); };';

let reject;

before(async ( ) => {
    reject = (await loadResources()).get('transcend-reject.js');
});

const plain = value => JSON.parse(JSON.stringify(value));

// As the ui.js replacement: airgap is there and ready before this runs.
// What uBO leaves behind on a $redirect= install: the page's own tag, whose
// request for their banner was answered with this resource. document
// .currentScript is how the resource tells that install from a scriptlet,
// which is injected inline and carries no src - and the two differ, because
// only one of them stood in for the thing that would have prompted.
const servedAsUi = w => {
    const served = w.document.createElement('script');
    served.src = 'https://transcend-cdn.com/cm/x/ui.js';
    Object.defineProperty(w.document, 'currentScript', {
        get: ( ) => served,
        configurable: true,
    });
};

const asUi = (options = {}) => runDom(
    reject, options.url || URL, '<html><body><p id="content">x</p></body></html>',
    w => {
        servedAsUi(w);
        if ( typeof options.before === 'function' ) { options.before(w); }
        w.eval(AIRGAP + READY_NOW);
    }
);

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(line); };
    return out;
};

/******************************************************************************/

describe('transcend-reject', ( ) => {
    it('ships as one resource, in the format uBO parses', async ( ) => {
        const names = Array.from((await loadResources()).keys())
            .filter(name => name.startsWith('transcend-'));
        assert.deepEqual(names, [ 'transcend-reject.js' ]);
        assert.equal(/^[ \t]*$/m.test(reject), false);
        assert.equal(/[^\x20-\x7e\t\n]/.test(reject), false);
        assert.ok(reject.includes("const VERSION = '" + versions.transcend + "'"));
    });

    it('refuses every purpose the tenant has, whatever they are called', ( ) => {
        const w = asUi().window;
        assert.equal(w.__calls.length, 1);
        const [ auth, purposes, options ] = w.__calls[0];
        // The names come from their own getConsent, so none has to be known
        // here - and their tri-state "Auto" becomes an explicit no.
        assert.deepEqual(plain(purposes), {
            AlwaysBlock: false,
            SaleOfInfo: false,
            DiRinProgress: false,
            Advertising: false,
            Analytics: false,
            Functional: false,
        });
        // The auth a site's own manager passes when nobody clicked anything.
        assert.equal(auth, null);
        assert.equal(options.confirmed, true);
        assert.equal(options.prompted, true);
        assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(options.timestamp));
    });

    it('claims prompted only where it stood in for their banner', ( ) => {
        // Served in place of ui.js, the moment their loader asked for this
        // is the moment their banner would have rendered, so it is theirs to
        // claim. Injected as a scriptlet the refusal lands before their
        // engine decides whether to prompt, their banner is never asked for,
        // and claiming it would tell their sync endpoint a prompt had been
        // answered that nobody was ever shown.
        const served = asUi().window;
        assert.equal(served.__calls[0][2].prompted, true);

        const scriptlet = runDom(reject, URL,
            '<html><body><p>x</p></body></html>',
            w_ => { w_.eval(AIRGAP + READY_NOW); }
        ).window;
        const options = scriptlet.__calls[0][2];
        assert.equal(options.confirmed, true);
        assert.equal('prompted' in options, false, JSON.stringify(options));
    });

    it('says so where neither of their stores would take it', ( ) => {
        // via named where the record went, or the fault where it did not -
        // and nothing written is a fault, not a refusal taken.
        let out;
        const w = asUi({
            before: w_ => {
                out = lines(w_);
                w_.eval('window.__setConsentResult = false;');
                Object.defineProperty(w_.document, 'readyState', {
                    value: 'complete',
                    configurable: true,
                });
                // On the prototype, because jsdom's Storage is a proxy and
                // an own setItem does not take. getItem stays real, so the
                // check below is on their store rather than on a stub.
                w_.Storage.prototype.setItem = ( ) => {
                    throw new Error('denied');
                };
                Object.defineProperty(w_.document, 'cookie', {
                    configurable: true,
                    get: ( ) => '',
                    set: ( ) => { throw new Error('denied'); },
                });
            },
        }).window;
        assert.ok(out[0].endsWith(' via=no store'), out[0]);
        assert.equal(w.localStorage.getItem('tcmConsent'), null);
    });

    it('keeps the domain cookie on a host whose name starts with a digit',
        ( ) => {
            // 3m.com is a name, not an address. Treating it as one dropped
            // the domain cookie down to a host-only one, which their reader
            // on another subdomain would never see.
            const dom = asUi({
                url: 'https://3m.com/',
                before: w_ => {
                    w_.eval('window.__setConsentResult = false;');
                    Object.defineProperty(w_.document, 'readyState', {
                        value: 'complete',
                        configurable: true,
                    });
                },
            });
            const held = cookiesInJar(dom, 'https://3m.com/', 'tcm');
            assert.equal(held.length, 1);
            // hostOnly is the difference: a jar records the host as the
            // domain either way, and only the flag says whether a Domain
            // attribute was ever sent - so their reader on another subdomain
            // sees it or does not.
            assert.equal(held[0].hostOnly, false);
            assert.equal(held[0].domain, '3m.com');
        }
    );

    it('refuses a tenant that shares none of those names', ( ) => {
        // Nothing here knows those names; they arrive from their own
        // getConsent, and this set shares only half of them with the other.
        const w = runDom(reject, 'https://www.indiegogo.com/',
            '<html><body><p>x</p></body></html>',
            w_ => { w_.eval(airgap('off', IGG_PURPOSES) + READY_NOW); }
        ).window;
        assert.equal(w.__calls.length, 1);
        assert.deepEqual(plain(w.__calls[0][1]), {
            SaleOfInfo: false,
            Analytics: false,
            Functional: false,
            Advertising: false,
        });
    });

    it('writes the record their own banner writes for a refusal', ( ) => {
        // A genuine cookie from Indiegogo running their banner, with this
        // resource nowhere near it: their UI's own record of a full refusal.
        const theirs = {
            purposes: {
                SaleOfInfo: false,
                Analytics: false,
                Functional: false,
                Advertising: false,
            },
            timestamp: '2026-10-02T01:33:15.268Z',
            confirmed: true,
            prompted: true,
            updated: true,
        };
        const w = runDom(reject, 'https://www.indiegogo.com/',
            '<html><body><p>x</p></body></html>',
            w_ => {
                servedAsUi(w_);
                w_.eval(airgap(undefined, IGG_PURPOSES) + READY_NOW);
                // Their airgap refusing the decision, so the cookie is the
                // only way left to record it.
                w_.eval('window.__setConsentResult = false;');
                Object.defineProperty(w_.document, 'readyState', {
                    value: 'complete',
                    configurable: true,
                });
            }
        ).window;
        const ours = JSON.parse(cookies(w).get('tcm'));
        assert.deepEqual(Object.keys(ours).sort(), Object.keys(theirs).sort());
        assert.deepEqual(ours.purposes, theirs.purposes);
        assert.equal(ours.confirmed, theirs.confirmed);
        assert.equal(ours.prompted, theirs.prompted);
        assert.ok(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(ours.timestamp));
        // The one field that differs, and the only one that may: theirs says
        // the decision replaced an earlier one, this one is the first
        // record. It is not constant in theirs either - of three genuine
        // records off three tenants, two say true and one says false:
        //
        //   ..."prompted":true,"updated":false}   2026-10-09T07:28:36.346Z
        //
        // airgap takes it either way - its parser coerces with !!, and their
        // own schema has confirmed and timestamp required with updated
        // optional - and it is reported upstream rather than enforced.
        assert.equal(ours.updated, false);
    });

    it('builds no banner, and leaves airgap to do the blocking', ( ) => {
        const w = asUi().window;
        // Nothing rendered: their ui.js is 390kB of Preact and this is what
        // replaces it.
        assert.equal(w.document.body.children.length, 1);
        assert.equal(w.document.body.firstElementChild.id, 'content');
        // And the engine is untouched, which is the half that enforces this.
        assert.equal(typeof w.airgap.getConsent, 'function');
        assert.equal(typeof w.airgap.setConsent, 'function');
    });

    // Injected as a scriptlet this runs at document_start, when there is no
    // airgap at all - and it puts nothing there. Their own loader defines it
    // before anything of theirs can be used, so that assignment is the
    // signal, and the callback goes into the queue their prelude made.
    it('waits for their loader, then queues itself in their own queue', ( ) => {
        const w = runDom(reject, URL, '<html><body><p>x</p></body></html>').window;
        assert.equal(w.airgap, undefined, 'nothing of ours is there');
        w.eval(AIRGAP);
        assert.equal(Array.isArray(w.airgap.readyQueue), true, 'theirs');
        assert.equal(w.airgap.readyQueue.length, 1, 'with this in it');
        assert.equal(
            w.Object.getOwnPropertyDescriptor(w, 'airgap').value !== undefined,
            true,
            'and handed back as a plain property, not an accessor'
        );
        w.eval('window.airgap.readyQueue.forEach(function(c) { c(window.airgap); });');
        assert.equal(w.__calls.length, 1);
        assert.deepEqual(plain(w.__calls[0][1]).Analytics, false);
    });

    // The property that lets one global scriptlet line stand in for a
    // $redirect= rule on Chromium, where a redirect to a user resource
    // cannot work: on a page that has no airgap, this does nothing at all.
    it('does nothing at all on a page that is not theirs', async ( ) => {
        let out;
        const dom = runDom(reject, 'https://unrelated.example/page',
            '<html><body><p id="content">an ordinary page</p></body></html>',
            w => { out = lines(w); }
        );
        const w = dom.window;
        await settle(1300);
        assert.deepEqual(out, [], 'not a word');
        assert.equal(w.airgap, undefined);
        assert.equal(w.document.cookie, '');
        assert.equal(w.localStorage.length, 0);
        assert.equal(
            w.document.body.innerHTML,
            '<p id="content">an ordinary page</p>'
        );
    });

    it('records it with the page own load event where auth is required',
        async ( ) => {
            // Four tenants sampled all leave requireAuth on, so this is the
            // ordinary path: their own load branch takes a trusted load event,
            // which every page fires, and the refusal lands on this page.
            let out;
            const dom = runDom(
                reject, URL, '<html><body><p>x</p></body></html>',
                w_ => {
                    out = lines(w_);
                    w_.eval(airgap(undefined) + READY_NOW);
                }
            );
            const w = dom.window;
            // Nothing recorded yet, and nothing said: it is waiting for load.
            assert.equal(w.__calls.length, 0);
            await settle(120);
            assert.equal(w.__calls.length, 1);
            const [ auth, purposes ] = w.__calls[0];
            assert.equal(auth.type, 'load');
            assert.equal(auth.isTrusted, true);
            assert.deepEqual(plain(purposes).Analytics, false);
            assert.ok(out[0].endsWith(' via=load'), out[0]);
            // Their API took it, so their cookie is theirs to write.
            assert.equal(cookies(w).has('tcm'), false);
        }
    );

    it('asks for no proof it does not need, where auth is off', ( ) => {
        let out;
        const w = asUi({ before: w_ => { out = lines(w_); } }).window;
        // One attempt, with null, and no waiting: asking their loadOptions
        // first keeps their own "Authorization proof is untrusted" out of the
        // console everywhere else.
        assert.equal(w.__calls.length, 1);
        assert.equal(w.__calls[0][0], null);
        assert.ok(out[0].endsWith(' via=setConsent'), out[0]);
    });

    it('falls back to their cookie if that event is refused as well', async ( ) => {
        let out;
        const dom = runDom(reject, URL, '<html><body><p>x</p></body></html>',
            w_ => {
                out = lines(w_);
                w_.eval(airgap(undefined) + READY_NOW);
                // A tenant whose airgap will not take it even then.
                w_.eval('window.__setConsentResult = false;');
            }
        );
        const w = dom.window;
        await settle(120);
        // It tried with the load event, was refused, and wrote their cookie.
        assert.equal(w.__calls.length, 1);
        assert.equal(w.__calls[0][0].type, 'load');
        assert.ok(out[0].endsWith(' via=cookie+storage'), out[0]);
        const held = JSON.parse(cookies(w).get('tcm'));
        assert.deepEqual(held.purposes.Analytics, false);
        // Injected as a scriptlet, so no banner was ever asked for.
        assert.equal('prompted' in held, false, JSON.stringify(held));
    });

    it('falls back to their cookie once that event has gone', ( ) => {
        let out;
        // Injected after load, which is the one case where their load branch
        // is out of reach.
        const dom = runDom(reject, URL, '<html><body><p>x</p></body></html>',
            w_ => {
                out = lines(w_);
                w_.eval(airgap(undefined) + READY_NOW);
                Object.defineProperty(w_.document, 'readyState', {
                    value: 'complete',
                    configurable: true,
                });
            }
        );
        const w = dom.window;
        assert.ok(out[0].endsWith(' via=cookie+storage'), out[0]);
        const record = JSON.parse(cookies(w).get('tcm'));
        assert.equal(record.confirmed, true);
        assert.deepEqual(record.purposes.Analytics, false);
        assert.equal('prompted' in record, false, JSON.stringify(record));
    });

    it('writes their cookie where a tenant will not take it programmatically',
        ( ) => {
            let out;
            const w = asUi({
                before: w_ => {
                    out = lines(w_);
                    // What their airgap answers when it will not take this at
                    // all: refused, with a message of its own.
                    w_.eval('window.__setConsentResult = false;');
                    Object.defineProperty(w_.document, 'readyState', {
                        value: 'complete',
                        configurable: true,
                    });
                },
            }).window;
            assert.ok(out[0].endsWith(' via=cookie+storage'), out[0]);
            const record = JSON.parse(cookies(w).get('tcm'));
            assert.deepEqual(record.purposes, {
                AlwaysBlock: false,
                SaleOfInfo: false,
                DiRinProgress: false,
                Advertising: false,
                Analytics: false,
                Functional: false,
            });
            assert.equal(record.confirmed, true);
            assert.equal(record.prompted, true);
            assert.equal(record.updated, false);
            assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(record.timestamp));
        }
    );

    it('writes no cookie when their API took the refusal', ( ) => {
        const w = asUi().window;
        // Their airgap owns that cookie; where it accepted the decision there
        // is nothing here to write.
        assert.equal(cookies(w).has('tcm'), false);
    });

    it('says nothing to refuse where a tenant has no purposes', ( ) => {
        let out;
        // Its own airgap, rather than the fixture's: this one has no purposes
        // at all, which is what a notice-only tenant looks like.
        const w = runDom(
            reject, URL, '<html><body><p>x</p></body></html>',
            w_ => {
                out = lines(w_);
                w_.eval('window.airgap = { getConsent() { return { purposes: {} }; },' +
                    ' setConsent() { window.__called = true; return true; },' +
                    ' ready(c) { c(this); } };');
            }
        ).window;
        assert.ok(out[0].endsWith(' refused=(none) via=nothing to refuse'), out[0]);
        assert.equal(w.__called, undefined);
        assert.equal(cookies(w).has('tcm'), false);
    });

    it('leaves the privacy signals to airgap, which is whose they are', ( ) => {
        // airgap builds its own signal set from navigator.globalPrivacyControl
        // and doNotTrack, and applies it per purpose from the tenant's config -
        // a purpose whose defaultConsent is "Auto" follows the signal. Setting
        // every purpose to an explicit false is at or below whatever that would
        // reach, so there is nothing here for the signal to change.
        const withSignal = asUi({
            before: w_ => {
                Object.defineProperty(w_.navigator, 'globalPrivacyControl', {
                    value: true,
                    configurable: true,
                });
            },
        }).window;
        const without = asUi().window;
        const sent = w => {
            const [ , purposes, options ] = w.__calls[0];
            const copy = plain(options);
            delete copy.timestamp;
            return JSON.stringify([ plain(purposes), copy ]);
        };
        assert.equal(sent(withSignal), sent(without));
        assert.deepEqual(plain(withSignal.__calls[0][1]).Advertising, false);
        // And the signal itself is still airgap's to report, untouched: a site
        // reading it still sees GPC, which is how a site's own notice about
        // having honoured it keeps working.
        assert.deepEqual(
            Array.from(withSignal.airgap.getPrivacySignals()),
            [ 'GPC' ]
        );
        assert.deepEqual(Array.from(without.airgap.getPrivacySignals()), []);
    });

    it('says on the console what it did', ( ) => {
        let out;
        const w = asUi({ before: w_ => { out = lines(w_); } }).window;
        assert.equal(out.length, 1);
        assert.equal(out[0],
            '[consent-rr] transcend-reject ' + versions.transcend +
            ' refused=AlwaysBlock,SaleOfInfo,DiRinProgress,Advertising,' +
            'Analytics,Functional via=setConsent'
        );
        assert.equal(w.airgap.consentRR.mode, 'reject');
        assert.equal(w.airgap.consentRR.version, versions.transcend);
    });

    // Their engine boots into an object of its own - var Z = new dS - and
    // installs it over the prelude's, so a marker left on the prelude is gone
    // by the time it asks for ui.js. On a site with both installs that was a
    // second run: the scriptlet's, and the redirect's.
    it('stands aside for a scriptlet once their engine swaps its object in',
        async ( ) => {
            let out;
            const w = runDom(reject, URL, '<html><body><p>x</p></body></html>',
                w_ => { out = lines(w_); }).window;
            w.eval(airgap(undefined) +
                'var q = window.airgap;' +
                'var Z = { loadOptions: q.loadOptions, getConsent: q.getConsent,' +
                ' setConsent: q.setConsent, ready: function(c) { c(Z); } };' +
                'window.airgap = Z;' +
                'q.readyQueue.forEach(function(c) { c(Z); });');
            // Then it asks for its banner, and the redirect answers.
            servedAsUi(w);
            w.eval(reject);
            await settle(120);
            assert.equal(w.__calls.length, 1, 'one refusal');
            assert.equal(out.length, 1, 'one line');
            assert.equal(w.airgap.consentRR.mode, 'reject');
            assert.equal(w.airgap.consentRR.via, 'load');
        }
    );

    it('says on their object how it went', ( ) => {
        const w = asUi().window;
        assert.equal(w.airgap.consentRR.via, 'setConsent');
        assert.equal(typeof w.airgap.consentRR.version, 'string');
    });

    it('does nothing the second time it is injected', ( ) => {
        const dom = asUi();
        const w = dom.window;
        const out = lines(w);
        w.eval(reject);
        assert.deepEqual(out, []);
        assert.equal(w.__calls.length, 1);
    });
});

/******************************************************************************/

// Everything above queues on their engine: nothing runs until airgap.js
// arrives and drains the queue it finds. Reported from the field - a rule
// broad enough to catch every script on their CDN, which replaces airgap.js
// along with the banner - and measured here as well, where their real
// airgap.js throws on a browser API jsdom does not have: the prelude merges,
// the engine never readies, and the queue is never drained.
describe('transcend-reject, where their engine never readies', ( ) => {
    // Their prelude - the hand-written head of airgap.js, which runs before
    // the engine it carries. Off a live tenant: seven purposes, one of them
    // not configurable.
    const PRELUDE = 'window.airgap = Object.assign({ readyQueue: [],' +
        ' ready(c) { this.readyQueue.push(c); }, purposes: ' +
        JSON.stringify({
            useDefault: false,
            types: {
                Functional: { name: 'Functional', essential: false,
                    configurable: true, showInConsentManager: true },
                Analytics: { name: 'Analytics', essential: false,
                    configurable: true, showInConsentManager: true },
                Advertising: { name: 'Advertising', essential: false,
                    configurable: true, showInConsentManager: true },
                SaleOfInfo: { name: 'SaleOfInfo', essential: false,
                    configurable: true, showInConsentManager: true },
                Marketing: { name: 'Marketing', essential: false,
                    configurable: true, showInConsentManager: false },
                EnrichmentConsent: { name: 'EnrichmentConsent',
                    essential: false, configurable: false,
                    showInConsentManager: false },
                Essential: { name: 'Essential', essential: true,
                    configurable: false, showInConsentManager: false },
                // Their admin has the two switches apart, so this is the
                // shape that tells the two guards below apart: essential,
                // and still marked configurable.
                SessionReplay: { name: 'SessionReplay', essential: true,
                    configurable: true, showInConsentManager: true },
            },
        }) + ' }, window.airgap);';

    const boot = (options = {}) => {
        const dom = runDom(
            reject, options.url || URL,
            '<html><body><p id="content">x</p></body></html>',
            w => {
                if ( typeof options.before === 'function' ) {
                    options.before(w);
                }
            }
        );
        return dom;
    };

    // The grace period the resource waits past load before saying so.
    const GRACE = 1300;

    // Their prelude in the page and the engine it carries never draining
    // the queue - which is what their real airgap.js does beside this in
    // jsdom, throwing on a browser API it does not have.
    const BARE = 'window.airgap = Object.assign({ readyQueue: [],' +
        ' ready(c) { this.readyQueue.push(c); } }, window.airgap);';

    // A rule broad enough to catch every script on their CDN replaces
    // airgap.js as well as the banner, so nothing ever defines their global
    // and the gate would wait for it forever. Being served in place of a
    // file says the CMP was there, so the line gets said instead - which is
    // the only thing that tells a filter author what went wrong.
    it('says so where a rule too broad took their engine', async ( ) => {
        let out;
        const w = runDom(reject, URL, '<html><body><p>x</p></body></html>',
            ww => {
                out = lines(ww);
                // What uBO leaves behind on a $redirect= install: the page's
                // own tag, whose request was answered with this resource.
                const served = ww.document.createElement('script');
                served.src = 'https://transcend-cdn.com/cm/x/airgap.js';
                Object.defineProperty(ww.document, 'currentScript', {
                    get: ( ) => served,
                    configurable: true,
                });
            }
        ).window;
        await settle(1300);
        assert.equal(out.length, 1, out.join(' | '));
        // Their object is what a purpose list is read off, and replacing
        // their file leaves none - so the refusal goes in against the names
        // their own records carry rather than going unwritten.
        assert.ok(
            out[0].endsWith(
                ' refused=Advertising,Analytics,BrowserCookies,' +
                'EnrichmentConsent,Functional,Marketing,SaleOfInfo,Sales' +
                ' via=cookie+storage, no engine'
            ),
            out[0]
        );
        assert.equal(w.airgap, undefined, 'and there is none to install');
        const held = JSON.parse(cookies(w).get('tcm'));
        assert.deepEqual(held.purposes, {
            Advertising: false,
            Analytics: false,
            BrowserCookies: false,
            EnrichmentConsent: false,
            Functional: false,
            // Marketing and Sales are the airtable tenant's, read off its
            // own purposes table - refusable there, and missing here until
            // a host-wide rule made this list the only purpose source.
            Marketing: false,
            SaleOfInfo: false,
            Sales: false,
        }, 'every one of them refused, none of them essential');
        assert.deepEqual(
            JSON.parse(w.localStorage.getItem('tcmConsent')).purposes,
            held.purposes,
            'and both stores carry the same record'
        );
    });

    // Their object being in the page is not proof their file arrived: a page
    // can build one itself. Routledge does, in two inline scripts above their
    // tag - the second their documented "Advanced Consent Override" block -
    // and that object outlives their file never coming. Reported from the
    // field as "refused=(none) via=no engine" with nothing written anywhere,
    // because the test for "theirs is gone" used to be the object's absence
    // and the object was right there.
    const PAGE_BUILT = 'self.airgap = Object.assign({ readyQueue: [],' +
        ' ready(c) { this.readyQueue.push(c); } }, self.airgap);' +
        'self.airgap = Object.assign({ overrides: [], cookieOverrides: [] },' +
        ' self.airgap);';

    it('refuses where the page built their object and their file never came',
        async ( ) => {
            let out;
            const w = runDom(reject, URL,
                '<html><body><p>x</p></body></html>',
                ww => {
                    out = lines(ww);
                    ww.eval(PAGE_BUILT);
                    // Served in place of their file, which is what says their
                    // file is gone - the object cannot, since this one is the
                    // page's own.
                    const served = ww.document.createElement('script');
                    served.src = 'https://transcend-cdn.com/cm/x/airgap.js';
                    Object.defineProperty(ww.document, 'currentScript', {
                        get: ( ) => served,
                        configurable: true,
                    });
                }
            ).window;
            await settle(1300);
            assert.equal(out.length, 1, out.join(' | '));
            assert.ok(
                out[0].endsWith(
                    ' refused=Advertising,Analytics,BrowserCookies,' +
                    'EnrichmentConsent,Functional,Marketing,SaleOfInfo,' +
                    'Sales' +
                    ' via=cookie+storage, no engine'
                ),
                out[0]
            );
            const refused = {
                Advertising: false,
                Analytics: false,
                BrowserCookies: false,
                EnrichmentConsent: false,
                Functional: false,
                Marketing: false,
                SaleOfInfo: false,
                Sales: false,
            };
            assert.deepEqual(
                plain(JSON.parse(
                    w.localStorage.getItem('tcmConsent')
                ).purposes),
                refused,
                'the store the reader consults first'
            );
            assert.deepEqual(
                plain(JSON.parse(cookies(w).get('tcm')).purposes),
                refused,
                'and their cookie beside it'
            );
            // The page's own object is left as the page's, bar the marker.
            assert.deepEqual(
                Object.keys(w.airgap).filter(k => k !== 'consentRR').sort(),
                [ 'cookieOverrides', 'overrides', 'readyQueue', 'ready' ].sort()
            );
        });

    // The list is a stand-in for theirs, not a replacement: where their
    // object is present it is read, however little it carries.
    it('prefers their own purposes over the stand-in list', async ( ) => {
        let out;
        const w = boot({
            before: ww => {
                out = lines(ww);
                ww.eval(PRELUDE);
            },
        }).window;
        await settle(GRACE);
        const held = JSON.parse(cookies(w).get('tcm'));
        assert.ok(
            Object.keys(held.purposes).every(
                name => name !== 'BrowserCookies' && name !== 'GcmAdvanced'
            ),
            'no name from the stand-in list that their prelude did not name: ' +
                Object.keys(held.purposes).join(',')
        );
        assert.equal(out.length, 1, out.join(' | '));
    });

    it('says so where their engine never drains the queue', async ( ) => {
        let out;
        const w = boot({
            before: ww => {
                out = lines(ww);
                ww.eval(BARE);
            },
        }).window;
        assert.deepEqual(out, [], 'nothing while it could still arrive');
        await settle(GRACE);
        assert.equal(out.length, 1, out.join(' | '));
        assert.ok(out[0].endsWith(' refused=(none) via=no engine'), out[0]);
        // Nothing to write: their prelude carried no purposes, and a record
        // with none of them is not a refusal of anything.
        assert.equal(cookies(w).get('tcm'), undefined);
        assert.equal(w.localStorage.getItem('tcmConsent'), null);
    });

    // Their prelude is enough to name the purposes, so the refusal can go in
    // their cookie for the next page to read.
    it('writes their cookie from the purposes their prelude carries', async ( ) => {
        let out;
        const w = boot({
            before: ww => {
                out = lines(ww);
                ww.eval(PRELUDE);
            },
        }).window;
        await settle(GRACE);
        assert.equal(out.length, 1, out.join(' | '));
        assert.ok(
            out[0].endsWith(' via=cookie+storage, no engine'), out[0]
        );
        const held = JSON.parse(cookies(w).get('tcm'));
        assert.deepEqual(held.purposes, {
            Functional: false,
            Analytics: false,
            Advertising: false,
            SaleOfInfo: false,
            Marketing: false,
        }, 'every one their own code would flip, and no others');
        // confirmed is the field their engine gates the prompt on.
        assert.equal(held.confirmed, true);
        assert.match(held.timestamp, /^\d{4}-\d\d-\d\dT/);
        // And prompted is left out, because nothing prompted anybody: their
        // engine never readied, so their banner never reached the render
        // that sets it. Their schema has it optional and airgap coerces it
        // with !!, so absent reads as false - which is what happened.
        assert.equal('prompted' in held, false, JSON.stringify(held));
    });

    it('leaves out the ones their own code will not flip', async ( ) => {
        const w = boot({ before: ww => { ww.eval(PRELUDE); } }).window;
        await settle(GRACE);
        const held = JSON.parse(cookies(w).get('tcm'));
        assert.equal(
            'Essential' in held.purposes, false,
            'airgap keeps essential outside consent'
        );
        assert.equal(
            'SessionReplay' in held.purposes, false,
            'even where the tenant marks an essential one configurable'
        );
        assert.equal(
            'EnrichmentConsent' in held.purposes, false,
            'and only ever turns off a configurable purpose'
        );
    });

    // Their airgap is their own API object behind their realm protection by
    // the time the engine has booted, so a read of a key it does not hold can
    // throw - and every read of it here is from inside their ready callback,
    // which is wrapped in a catch of its own. An unguarded one used to take
    // the whole refusal with it, silently.
    it('refuses anyway where reading their options throws', async ( ) => {
        let out;
        const w = runDom(reject, URL, '<html><body><p>x</p></body></html>',
            ww => {
                out = lines(ww);
                ww.eval(AIRGAP + READY_NOW);
                ww.eval('window.airgap.loadOptions = new Proxy({}, {' +
                    ' get(t, k) { throw new TypeError(String(k)); } });');
            }
        ).window;
        // With requireAuth unreadable there is nothing saying null will be
        // taken, so it waits for their trusted load event - the path for a
        // decision nobody clicked - rather than giving up.
        assert.deepEqual(out, []);
        await settle(60);
        assert.equal(w.__calls.length, 1, 'their setConsent still called');
        assert.ok(out[0].endsWith(' via=load'), out[0]);
        assert.deepEqual(plain(w.__calls[0][1]), {
            AlwaysBlock: false,
            SaleOfInfo: false,
            DiRinProgress: false,
            Advertising: false,
            Analytics: false,
            Functional: false,
        });
    });

    // And where something in their own objects does abort it, the line says
    // their engine was here - not that it never arrived, which would send
    // the reader to the wrong place entirely.
    it('says their engine was here when nothing was recorded', async ( ) => {
        let out;
        const w = runDom(reject, URL, '<html><body><p>x</p></body></html>',
            ww => {
                out = lines(ww);
                ww.eval(AIRGAP + READY_NOW);
                // A purposes object their realm protection will not let
                // anything enumerate.
                ww.eval('window.airgap.getConsent = function() {' +
                    ' return { purposes: new Proxy({}, {' +
                    ' ownKeys() { throw new TypeError("denied"); } }) }; };');
            }
        ).window;
        assert.deepEqual(out, [], 'nothing said yet');
        await settle(1300);
        assert.equal(out.length, 1, out.join(' | '));
        assert.ok(out[0].endsWith(' via=no record'), out[0]);
        assert.equal(w.__calls.length, 0);
    });

    it('stays quiet where their engine does arrive', async ( ) => {
        let out;
        asUi({ before: ww => { out = lines(ww); } });
        assert.equal(out.length, 1);
        assert.ok(out[0].endsWith(' via=setConsent'), out[0]);
        await settle(GRACE);
        assert.equal(out.length, 1, 'no second line: ' + out.join(' | '));
    });

    // A tenant that loads airgap.js late through a tag manager gets the line
    // and then the real one, in that order, rather than the line instead of
    // the real one.
    it('does not stop their engine working when it is late', async ( ) => {
        let out;
        const dom = boot({
            before: ww => {
                out = lines(ww);
                ww.eval(PRELUDE);
            },
        });
        const w = dom.window;
        await settle(GRACE);
        assert.equal(out.length, 1);
        w.eval(AIRGAP);
        for ( const callback of w.airgap.readyQueue ) {
            callback(w.airgap);
        }
        assert.equal(out.length, 2, out.join(' | '));
        assert.ok(out[1].endsWith(' via=setConsent'), out[1]);
        assert.equal(w.__calls.length, 1);
    });
});

/******************************************************************************/

// Their persister writes two places and the cookie is the conditional one:
// localStorage[tcmConsent] always, the cookie only where the tenant
// configures site or a sites entry matching the host, and localSync is not
// private. Reported from the field as "not seeing the tcm cookie" on a
// tenant that configures neither.
describe('transcend-reject, both of their stores', ( ) => {
    const refusedByCookie = (options = {}) => {
        let out;
        const dom = runDom(reject, options.url || URL,
            '<html><body><p>x</p></body></html>',
            w => {
                out = lines(w);
                w.eval(airgap(undefined, IGG_PURPOSES) + READY_NOW);
                // Their airgap refusing the decision, so their own stores
                // are the only way left to record it.
                w.eval('window.__setConsentResult = false;');
                if ( options.load !== undefined ) {
                    w.eval('window.airgap.loadOptions = Object.assign(' +
                        'window.airgap.loadOptions || {}, ' +
                        JSON.stringify(options.load) + ');');
                }
                if ( typeof options.before === 'function' ) {
                    options.before(w);
                }
                Object.defineProperty(w.document, 'readyState', {
                    value: 'complete', configurable: true,
                });
            }
        );
        return { w: dom.window, out: ( ) => out };
    };

    it('writes the same record to both of them', ( ) => {
        const { w, out } = refusedByCookie();
        assert.ok(out()[0].endsWith(' via=cookie+storage'), out()[0]);
        const inCookie = cookies(w).get('tcm');
        const inStorage = w.localStorage.getItem('tcmConsent');
        assert.ok(inStorage, 'the store theirs always writes');
        assert.equal(inStorage, inCookie, 'the same bytes in both');
        assert.equal(JSON.parse(inStorage).confirmed, true);
    });

    // Their waf option: a site whose firewall refuses raw JSON in a Cookie
    // header has theirs encode the cookie, and their reader takes it back.
    it('encodes the cookie the way their waf option asks', ( ) => {
        const raw = w => String(w.document.cookie).split('; ')
            .find(pair => pair.startsWith('tcm='))
            .slice(4);
        const esc = refusedByCookie({ load: { waf: 'esc' } }).w;
        const stored = esc.localStorage.getItem('tcmConsent');
        assert.equal(raw(esc), encodeURIComponent(stored));
        const b64 = refusedByCookie({ load: { waf: 'b64' } }).w;
        assert.equal(atob(raw(b64)), b64.localStorage.getItem('tcmConsent'));
        const plain = refusedByCookie().w;
        assert.equal(raw(plain), plain.localStorage.getItem('tcmConsent'));
    });

    // Their reader only looks at the cookie where localSync is not
    // private-only - the read is behind the same flag - so there is nothing
    // to gain by writing one there.
    it('skips their cookie where their reader would not read it', ( ) => {
        const { w, out } = refusedByCookie({
            load: { localSync: 'private-only' },
        });
        assert.ok(out()[0].endsWith(' via=storage'), out()[0]);
        assert.equal(cookies(w).get('tcm'), undefined);
        assert.ok(w.localStorage.getItem('tcmConsent'));
    });

    it('still writes their cookie where localSync is only private', ( ) => {
        const { w, out } = refusedByCookie({ load: { localSync: 'private' } });
        assert.ok(out()[0].endsWith(' via=cookie+storage'), out()[0]);
        assert.ok(cookies(w).get('tcm'));
    });

    // Their partitioned shape: a different key, and the record under the
    // partition rather than at the top, merged into whatever is there.
    it('writes their partitioned key the way theirs does', ( ) => {
        const { w, out } = refusedByCookie({
            load: { partition: 'eu' },
            before: ww => {
                ww.localStorage.setItem('tcmMPConsent', JSON.stringify({
                    us: { purposes: { Analytics: true }, confirmed: true },
                }));
            },
        });
        assert.ok(out()[0].endsWith(' via=cookie+storage'), out()[0]);
        assert.equal(w.localStorage.getItem('tcmConsent'), null);
        const held = JSON.parse(w.localStorage.getItem('tcmMPConsent'));
        assert.deepEqual(Object.keys(held).sort(), [ 'eu', 'us' ]);
        assert.equal(held.eu.confirmed, true);
        assert.deepEqual(held.eu.purposes, {
            SaleOfInfo: false,
            Analytics: false,
            Functional: false,
            Advertising: false,
        });
        assert.equal(
            held.us.purposes.Analytics, true,
            'another partition of theirs is left alone'
        );
        // Their cookie carries the partition in its name too, by the same
        // formula - a partitioned tenant would never look at a plain tcm.
        assert.ok(cookies(w).get('tcm-eu'), 'their Ar name');
        assert.equal(cookies(w).get('tcm'), undefined);
        assert.equal(
            cookies(w).get('tcm-eu'),
            JSON.stringify(JSON.parse(w.localStorage.getItem('tcmMPConsent')).eu),
            'and the same record as the partition holds'
        );
    });

    it('reports the cookie alone where storage will not take it', ( ) => {
        const { w, out } = refusedByCookie({
            before: ww => {
                Object.defineProperty(ww, 'localStorage', {
                    get( ) { throw new Error('denied'); },
                    configurable: true,
                });
            },
        });
        assert.ok(out()[0].endsWith(' via=cookie'), out()[0]);
        assert.ok(cookies(w).get('tcm'));
    });

    it('writes neither where their API took the refusal', ( ) => {
        const w = asUi().window;
        assert.equal(cookies(w).get('tcm'), undefined);
        assert.equal(w.localStorage.getItem('tcmConsent'), null);
    });
});

/******************************************************************************/

describe('filters, transcend', ( ) => {
    // The one install note a Chromium user needs, because a redirect= rule
    // naming a user resource fails there with ERR_UNSAFE_REDIRECT - uBO can
    // only serve one of yours as a data: URI.
    it('says the scriptlet is the Chromium form', ( ) => {
        assert.match(filtersText, /ERR_UNSAFE_REDIRECT/);
        assert.match(filtersText, /ON CHROMIUM, USE THE SCRIPTLET/);
        assert.ok(filtersText.includes('##+js(transcend-reject)'));
    });

    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    it('replaces the banner and leaves the engine alone', ( ) => {
        const ours = active.split('\n')
            .filter(line => line.includes('transcend-reject'));
        // Both of the names their builds give the banner, and a path that
        // covers /cm/ and the /cm-test/ Airtable is served from.
        assert.deepEqual(ours, [
            '||transcend-cdn.com/cm*/*/ui.js$script,redirect=transcend-reject.js',
            '||transcend-cdn.com/cm*/*/uiV2.js$script,redirect=transcend-reject.js',
            // And the form Chromium needs, where a redirect to a user
            // resource cannot work at all: named sites rather than every
            // page, because their record is persistent and this only has to
            // run once on each of them.
            'airtable.com,classy.org,costco.ca,costco.com,gofundme.com,' +
                'indiegogo.com,mayoclinic.org,skilljar.com,' +
                'transcend.io##+js(transcend-reject)',
        ]);
        // airgap.js is the engine, and the thing that enforces the refusal.
        assert.equal(active.includes('airgap.js'), false);
    });

    it('matches the urls both kinds of build actually serve', ( ) => {
        // uBO's own pattern rules: || is a host anchor and * spans anything,
        // including a path separator.
        const matches = (pattern, url) => {
            const body = pattern.slice(2, pattern.indexOf('$'));
            const re = new RegExp(
                '^https?://([^/]*\\.)?' +
                body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
            );
            return re.test(url);
        };
        const patterns = active.split('\n')
            .filter(line => line.includes('transcend-reject'));
        const urls = [
            'https://transcend-cdn.com/cm/27549f25-ae97-4ab1-93cc-40599429e806/ui.js',
            'https://transcend-cdn.com/cm-test/619e6e3b-1a5c-4516-be11-6d77bdcbd717/uiV2.js',
            // ef49a3f1 names its ui relatively, "ui.js", which resolves here.
            'https://transcend-cdn.com/cm/ef49a3f1-d8c1-47d6-88fc-50e41130631f/ui.js',
            // The TCF banner, which a tenant with the IAB layer on serves
            // beside the other. * spans the path separator, so the rules
            // reach it - deliberately, and docs/transcend.md says what that trades:
            // no TCF modal, and no __tcfapi or tcmTcf either, that file being
            // the one that owns them.
            'https://transcend-cdn.com/cm/ef49a3f1-d8c1-47d6-88fc-50e41130631f/tcf/ui.js',
        ];
        for ( const url of urls ) {
            assert.ok(
                patterns.some(pattern => matches(pattern, url)),
                'no rule matches ' + url
            );
        }
        // And the engine is matched by none of them.
        for ( const pattern of patterns ) {
            assert.equal(
                matches(pattern, 'https://transcend-cdn.com/cm/x/airgap.js'),
                false,
                pattern + ' matches airgap.js'
            );
        }
    });
});

/******************************************************************************/

describe('transcend-reject, their banner API', ( ) => {
    // airgap.js's own placeholder, which only queues, with their prelude's
    // geo beside it - and a page that has queued two callbacks on it, the
    // first async, so the drain has to await it before the second runs.
    const PLACEHOLDER =
        'self.transcend = Object.assign({ country: "NZ" }, self.transcend);' +
        'self.transcend = Object.assign({ readyQueue: [], ready(c) {' +
        ' this.readyQueue.push(c) }, showConsentManager() {' +
        ' this.ready((t) => { t.showConsentManager() }) } }, self.transcend);' +
        'window.__order = [];' +
        'transcend.ready(async function(t) {' +
        ' await new Promise(r => setTimeout(r, 20));' +
        ' window.__order.push("first:" + t.getViewState()); });' +
        'transcend.ready(function(t) { window.__order.push("second"); });';

    it('stands in for theirs where served as their file, and drains their queue', async ( ) => {
        const w = asUi({ before: ww => { ww.eval(PLACEHOLDER); } }).window;
        await settle(80);
        const t = w.transcend;
        assert.deepEqual([ ...w.__order ], [ 'first:Hidden', 'second' ]);
        assert.equal(t.country, 'NZ', 'their prelude stays');
        assert.deepEqual([ ...t.readyQueue ], []);
        assert.equal(w.airgap.consentRR.banner, 'ready+2');
        assert.equal(t.consentRR, w.airgap.consentRR);
        let got;
        t.ready(api => { got = api; });
        assert.equal(got, t, 'ready calls back at once, with the API');
        for ( const name of [ 'showConsentManager', 'hideConsentManager',
            'toggleConsentManager', 'autoShowConsentManager', 'doNotSell',
            'optOutNotice', 'setActiveLocale', 'setUiVariables' ] ) {
            assert.equal(await t[name](), undefined, name);
        }
        assert.deepEqual(plain(await t.getPolicies()), []);
        assert.equal(t.viewStates.has('Hidden'), true);
        // Taken, and never fired: nothing here has an event to fire.
        t.addEventListener('view-state-change', ( ) => {});
        t.removeEventListener('view-state-change', ( ) => {});
        // The refusal is what it was.
        assert.equal(Object.values(w.__purposes).every(v => v === false), true);
    });

    it('leaves their placeholder alone as a scriptlet, for their banner to take', async ( ) => {
        const w = runDom(reject, URL, '<html><body></body></html>', ww => {
            ww.eval(PLACEHOLDER);
            ww.eval(AIRGAP + READY_NOW);
        }).window;
        await settle(80);
        assert.equal(w.transcend.readyQueue.length, 2);
        assert.deepEqual([ ...w.__order ], []);
        assert.equal(w.airgap.consentRR.banner, 'off');
    });

    it('answers a page calling it where a rule took their engine too', async ( ) => {
        const w = runDom(reject, URL,
            '<html><body><a id="transcend" href="#">x</a></body></html>', ww => {
                const served = ww.document.createElement('script');
                served.src = 'https://transcend-cdn.com/cm/x/airgap.js';
                Object.defineProperty(ww.document, 'currentScript', {
                    get: ( ) => served,
                    configurable: true,
                });
            }).window;
        // Their API, not the page's element of that id.
        assert.equal(typeof w.transcend.showConsentManager, 'function');
        assert.equal(w.transcend.id, undefined);
        assert.equal(await w.transcend.showConsentManager(), undefined);
        assert.equal(w.transcend.getActiveLocale(), 'en');
        await settle(1300);
    });

    // A site whose filters carry both installs gets the scriptlet first, and
    // it marks their engine's object - so the copy served for their banner
    // stopped at the top, and the API never went in. That copy now puts up
    // the API and nothing else: the refusal stays the scriptlet's.
    it('puts up the API where the scriptlet ran first, and refuses once', async ( ) => {
        let out;
        const w = runDom(reject, URL, '<html><body></body></html>', ww => {
            out = lines(ww);
            ww.eval(PLACEHOLDER);
            ww.eval(AIRGAP + READY_NOW);
        }).window;
        // A second scriptlet copy leaves their placeholder alone.
        w.eval(reject);
        assert.equal(w.transcend.readyQueue.length, 2);
        servedAsUi(w);
        w.eval(reject);
        await settle(80);
        assert.deepEqual([ ...w.__order ], [ 'first:Hidden', 'second' ]);
        assert.equal(w.airgap.consentRR.banner, 'ready+2');
        assert.equal(w.__calls.length, 1, 'one refusal');
        assert.equal(out.length, 1, out.join(' | '));
    });

    // Merging reads every property of the page's object, and a getter there
    // threw out of the whole resource - before the refusal was queued.
    it('still refuses where the page object throws', async ( ) => {
        const w = asUi({ before: ww => {
            ww.eval('self.transcend = {}; Object.defineProperty(self.transcend,' +
                ' "boom", { enumerable: true, get() { throw new Error("x"); } });');
        } }).window;
        await settle(20);
        assert.equal(w.__calls.length, 1, 'the refusal went in');
    });

    // A rule that takes every script on their CDN answers more than one
    // request with this, and with no airgap there is no marker to stop the
    // second copy early: it has to keep the API the first one put up.
    it('keeps the API a first copy put up, where a second is served', async ( ) => {
        const dom = runDom(reject, URL, '<html><body></body></html>', ww => {
            const served = ww.document.createElement('script');
            served.src = 'https://transcend-cdn.com/cm/x/airgap.js';
            Object.defineProperty(ww.document, 'currentScript', {
                get: ( ) => served,
                configurable: true,
            });
        });
        const w = dom.window;
        const first = w.transcend;
        w.eval(reject);
        assert.equal(w.transcend, first);
        await settle(1300);
    });
});
