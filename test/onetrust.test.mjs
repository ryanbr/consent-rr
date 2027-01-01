/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

*/

import { strict as assert } from 'node:assert';
import { TCString } from '@iabtcf/core';
import { GppModel } from '@iabgpp/cmpapi';
import { before, describe, it } from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import {
    consentParams, cookies, cookiesInJar, filtersText, fixture, loadResources,
    run, runDom, settle, versions, withVendorListVersion,
} from './helpers.mjs';
import { freesListener } from './helpers.mjs';
import { assertDisclosure } from './helpers.mjs';

let accept;
let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    accept = resources.get('onetrust-accept.js');
    reject = resources.get('onetrust-reject.js');
    unblock = resources.get('onetrust-reject-unblock.js');
});

/******************************************************************************/

describe('resources file', ( ) => {
    it('holds exactly the named resources', async ( ) => {
        const resources = await loadResources();
        assert.deepEqual(
            Array.from(resources.keys()).sort(),
            [
                'ampconsent-reject-unblock.js',
                'ampconsent-reject.js',
                'appconsent-accept.js',
                'appconsent-reject.js',
                'chcookieconsent-reject-unblock.js',
                'chcookieconsent-reject.js',
                'civic-reject-unblock.js',
                'civic-reject.js',
                'clickio-accept.js',
                'clickio-reject.js',
                'complianz-accept.js',
                'complianz-reject-unblock.js',
                'complianz-reject.js',
                'consently-reject-unblock.js',
                'consently-reject.js',
                'consentmanager-reject-unblock.js',
                'consentmanager-reject.js',
                'cookiebot-reject-unblock.js',
                'cookiebot-reject.js',
                'cookieconsent-accept.js',
                'cookieconsent-reject-unblock.js',
                'cookieconsent-reject.js',
                'cookiefirst-reject-unblock.js',
                'cookiefirst-reject.js',
                'cookieinformation-reject-unblock.js',
                'cookieinformation-reject.js',
                'cookielawinfo-reject.js',
                'cookiescript-reject-unblock.js',
                'cookiescript-reject.js',
                'cookietractor-reject.js',
                'cookieyes-reject-unblock.js',
                'cookieyes-reject.js',
                'cookieyes-wp-reject-unblock.js',
                'cookieyes-wp-reject.js',
                'cookiez-reject-unblock.js',
                'cookiez-reject.js',
                'didomi-accept.js',
                'didomi-reject.js',
                'fundingchoices-reject.js',
                'inmobi-accept.js',
                'inmobi-reject.js',
                'iubenda-accept.js',
                'iubenda-reject-unblock.js',
                'iubenda-reject.js',
                'ketch-reject-unblock.js',
                'ketch-reject.js',
                'lmdconsent-reject-unblock.js',
                'lmdconsent-reject.js',
                'onetrust-accept.js',
                'onetrust-reject-unblock.js',
                'onetrust-reject.js',
                'opencmp-reject.js',
                'osano-reject.js',
                'pdprivacy-reject.js',
                'pubtech-reject.js',
                'rcs-reject.js',
                'securiti-reject.js',
                'sirdata-reject-unblock.js',
                'sirdata-reject.js',
                'sourcepoint-accept.js',
                'sourcepoint-reject.js',
                'tarteaucitron-reject-unblock.js',
                'tarteaucitron-reject.js',
                'termly-reject.js',
                'transcend-reject.js',
                'trustarc-reject.js',
                'trustcommander-reject.js',
                'uimconsent-reject.js',
                'usercentrics-accept.js',
                'usercentrics-reject-unblock.js',
                'usercentrics-reject.js',
                'webtoffee-reject-unblock.js',
                'webtoffee-reject.js',
                'webtoffee-wcc-reject-unblock.js',
                'webtoffee-wcc-reject.js',
                'zdconsent-accept.js',
                'zdconsent-reject.js',
            ]
        );
    });

    it('lints by walking the tree, not by naming files', async ( ) => {
        // The script this pins replaced one that named three files by hand,
        // two of which had moved, so it had been failing unnoticed. A path
        // under src/ in here is the same mistake starting again.
        const manifest = JSON.parse(
            await readFile(new URL('../package.json', import.meta.url), 'utf8')
        );
        assert.equal(manifest.scripts.lint, 'node tools/lint.mjs');
        const workflow = await readFile(
            new URL('../.github/workflows/build.yml', import.meta.url), 'utf8');
        assert.match(workflow, /run: npm run lint/);
    });

    it('carries no blank line inside a resource, which would truncate it', ( ) => {
        for ( const code of [ accept, reject, unblock ] ) {
            assert.equal(/^[ \t]*$/m.test(code), false);
        }
    });

    it('stays inside ASCII, since uBO base64-encodes it with btoa()', ( ) => {
        for ( const code of [ accept, reject, unblock ] ) {
            assert.equal(/[^\x20-\x7e\t\n]/.test(code), false);
        }
    });

    // One line apart, all three of them: anything that lands in one and not the
    // others is a bug rather than a mode.
    it('differs only in the mode it selects', ( ) => {
        for ( const mode of [ 'accept', 'reject', 'reject-unblock' ] ) {
            const code = { accept, reject, 'reject-unblock': unblock }[mode];
            assert.ok(code.includes(
                "consentRROneTrust('" + mode + "', consentRRTcf, consentRRGpp)"),
                mode);
            assert.ok(code.includes('__tcfapi'));
            assert.ok(code.includes('__gpp'));
        }
        const strip = code =>
            code.replace(/consentRROneTrust\('[a-z-]+'/, 'consentRROneTrust(');
        assert.equal(strip(accept), strip(reject));
        assert.equal(strip(reject), strip(unblock));
    });
});

/******************************************************************************/

describe('reject', ( ) => {
    it('reports C0001 only', ( ) => {
        const win = run(reject);
        assert.equal(win.OnetrustActiveGroups, ',C0001,');
        assert.equal(win.OptanonActiveGroups, ',C0001,');
    });

    it('stores a rejected decision the site will not re-prompt on', ( ) => {
        const win = run(reject);
        const params = consentParams(win);
        assert.ok(cookies(win).has('OptanonAlertBoxClosed'));
        assert.equal(params.get('interactionCount'), '1');
        assert.equal(params.get('isAnonUser'), '1');
        assert.equal(params.get('prevHadToken'), '0');
        assert.equal(params.get('AwaitingReconsent'), 'false');
        // The SDK's LAST_CONSENT_RECEIPT, last in the cookie as it writes it.
        const crTime = Number(params.get('crTime'));
        assert.ok(Math.abs(Date.now() - crTime) < 60000, String(crTime));
        const raw = cookies(win).get('OptanonConsent') || '';
        assert.ok(/&crTime=\d+$/.test(raw), raw.slice(-40));
        // 2 is the SDK's own "Banner - Reject All".
        assert.equal(params.get('intType'), '2');
        const groups = (params.get('groups') || '').split(',');
        assert.ok(groups.includes('C0001:1'));
        assert.ok(groups.includes('C0004:0'));
        assert.ok(groups.includes('BG123:0'));
        // The IAB stack group, which sites read by name.
        assert.ok(groups.includes('V2STACK42:0'));
    });

    // The SDK scopes its cookies to the registered domain, so a host-only copy
    // would shadow rather than replace one - two cookies of the same name, and
    // a site taking the first match reads whichever is older.
    it('scopes its cookies the way the SDK does', ( ) => {
        for ( const [ url, domain ] of [
            [ 'https://www.rugby365.com/', 'rugby365.com' ],
            // Not co.uk: a cookie on a public suffix is refused.
            [ 'https://shop.example.co.uk/', 'example.co.uk' ],
            // A name that starts with a digit is not an address.
            [ 'https://9example.com/', '9example.com' ],
        ] ) {
            const dom = runDom(reject, url, fixture, w => {
                w.document.cookie = 'OptanonConsent=stale; path=/';
            });
            const found = cookiesInJar(dom, url, 'OptanonConsent');
            assert.equal(found.length, 1, url);
            assert.equal(found[0].domain, domain);
            assert.equal(Boolean(found[0].hostOnly), false);
            assert.ok(found[0].value.includes('groups='));
            // The probe used to find that domain does not linger.
            assert.equal(/consentRRProbe/.test(dom.window.document.cookie), false);
        }
    });

    // Version, then the consented ids, then the disclosed ones. Both lists are
    // empty: a real refusal consents to no AC vendor either, and the ids a real
    // string carries are Google's global list rather than anything derivable.
    it('writes an AC string that consents to nothing, either way', ( ) => {
        for ( const code of [ reject, accept ] ) {
            const win = run(code);
            assert.equal(cookies(win).get('OTAdditionalConsentString'), '2~~dv');
            let data;
            win.__tcfapi('getTCData', 2, d => { data = d; });
            // The cookie and the TCF answer say the same thing.
            assert.equal(data.addtlConsent, '2~~dv');
        }
    });

    it('leaves the parentheses in the datestamp alone, as the SDK does', ( ) => {
        // The raw cookie, not the decoded value: %28 and ( are the same once
        // URLSearchParams has been through it.
        const raw = cookies(run(reject)).get('OptanonConsent') || '';
        assert.equal(raw.includes('%28'), false);
        assert.ok(/datestamp=[^&]*\(/.test(raw), raw.slice(0, 120));
    });

    it('removes banner markup that was server-rendered', ( ) => {
        const doc = run(reject).document;
        assert.equal(doc.querySelector('#onetrust-consent-sdk'), null);
        assert.equal(doc.querySelector('#onetrust-banner-sdk'), null);
        assert.equal(doc.querySelector('.onetrust-pc-dark-filter'), null);
        assert.equal(doc.querySelector('#content').textContent, 'hello');
    });

    it('leaves gated tags parked', ( ) => {
        const doc = run(reject).document;
        assert.equal(doc.getElementById('gated-src').type, 'text/plain');
        assert.equal(doc.getElementById('gated-inline').type, 'text/plain');
        assert.equal(doc.getElementById('gated-frame').hasAttribute('src'), false);
        assert.ok(doc.getElementById('gated-frame').hasAttribute('data-src'));
        assert.equal(doc.getElementById('gated-img').hasAttribute('src'), false);
    });

    it('revives a tag gated on nothing but C0001', ( ) => {
        const doc = run(reject, '<html><head>' +
            '<script id="necessary" type="text/plain" class="optanon-category-C0001">window.ok = 1;</script>' +
            '<script id="targeting" type="text/plain" class="optanon-category-C0004" src="https://t.example/t.js"></script>' +
            '<script id="mixed" type="text/plain" class="optanon-category-C0001-C0004" src="https://m.example/m.js"></script>' +
            '</head><body><iframe id="player" class="optanon-category-C0001" data-src="https://player.example/e"></iframe>' +
            '</body></html>').document;
        // Consented, so the SDK would bring these back even on a reject-all.
        assert.equal(doc.getElementById('necessary').getAttribute('type'), 'text/javascript');
        assert.equal(doc.getElementById('player').getAttribute('src'), 'https://player.example/e');
        // Not consented: parked, and a tag naming both stays parked.
        assert.equal(doc.getElementById('targeting').getAttribute('type'), 'text/plain');
        assert.equal(doc.getElementById('mixed').getAttribute('type'), 'text/plain');
    });

    it('lets the rest go where one parked tag refuses to', ( ) => {
        const html = '<!doctype html><html><head></head><body>' +
            '<script id="bad" type="text/plain" class="optanon-category-C0001">1</script>' +
            '<script id="good" type="text/plain" class="optanon-category-C0001">2</script>' +
            '</body></html>';
        const win = run(reject, html, w => {
            // As a script's text is refused under Trusted Types.
            Object.defineProperty(w.document.getElementById('bad'), 'textContent', {
                get( ) { throw new w.TypeError('TrustedScript'); },
            });
        });
        assert.equal(win.document.getElementById('good').getAttribute('type'),
            'text/javascript');
        assert.equal(win.document.getElementById('bad').getAttribute('type'),
            'text/plain');
    });

    // Their stub tells consent.onetrust and OneTrustGroupsUpdated together;
    // OptanonWrapper comes later, with their banner SDK.
    it('tells the groups updated before it runs the wrapper', async ( ) => {
        for ( const which of [ reject, accept, unblock ] ) {
            const seen = [];
            run(which, undefined, w => {
                w.addEventListener('OneTrustGroupsUpdated', ( ) => seen.push('event'));
                w.OptanonWrapper = ( ) => {
                    seen.push('wrapper');
                    const last = w.dataLayer[w.dataLayer.length - 1];
                    seen.push('dl:' + last.event);
                };
            });
            await settle();
            // Their stub's entry, then their banner SDK's Init pushes the two
            // load events again, all before the wrapper.
            assert.deepEqual(seen, [ 'event', 'wrapper', 'dl:OptanonLoaded' ]);
        }
    });

    it('answers the questions a page asks before showing its own notice', ( ) => {
        const win = run(reject);
        assert.equal(win.OneTrust.IsAlertBoxClosed(), true);
        assert.equal(win.OneTrust.IsAlertBoxClosedAndValid(), true);
        assert.equal(win.OneTrust.IsVendorServiceEnabled(), false);
        assert.equal(win.Optanon, win.OneTrust);
    });

    it('still inserts a script the page asks for under C0001', ( ) => {
        const win = run(reject);
        const insert = (url, group, options) => win.OneTrust.InsertScript(
            url, 'body', undefined, options, group
        );
        insert('https://cdn.example/necessary.js', 'C0001');
        insert('https://cdn.example/tracker.js', 'C0004');
        insert('https://cdn.example/both.js', 'C0001,C0004');
        insert('https://cdn.example/forced.js', 'C0004', { ignoreGroupCheck: true });
        assert.deepEqual(
            Array.from(win.document.querySelectorAll('body script'), el => el.src),
            [ 'https://cdn.example/necessary.js', 'https://cdn.example/forced.js' ]
        );
    });

    it('inserts the markup it is handed, not an element named by it', ( ) => {
        const win = run(reject);
        let called = 0;
        win.OneTrust.InsertHtml(
            '<b id="inserted">notice</b>',
            '#content',
            ( ) => { called += 1; },
            { deleteSelectorContent: true },
            'C0001'
        );
        const target = win.document.querySelector('#content');
        assert.equal(target.textContent, 'notice');
        assert.ok(target.querySelector('#inserted'));
        assert.equal(called, 1);
    });

    // Tealium's OneTrust integration (onetrust-2.2.0), reduced to what it
    // reads: the groups in the last OneTrust data-layer event, matched
    // against GetDomainData().Groups by OptanonGroupId.
    it('answers Tealium\'s OneTrust integration', ( ) => {
        const groups = code => {
            const win = run(code);
            const layer = win.dataLayer;
            let active = '';
            for ( let i = layer.length - 1; i >= 0; i-- ) {
                if ( [ 'OneTrustGroupsUpdated', 'OneTrustLoaded' ].includes(layer[i].event) ) {
                    active = layer[i].OnetrustActiveGroups;
                    break;
                }
            }
            const ids = active.split(',').filter(id => id !== '');
            return Array.from(win.OneTrust.GetDomainData().Groups)
                .filter(group => ids.includes(group.OptanonGroupId))
                .map(group => group.OptanonGroupId);
        };
        assert.deepEqual(groups(reject), [ 'C0001' ]);
        const all = groups(accept);
        for ( const id of [ 'C0001', 'C0002', 'C0004', 'V2STACK42' ] ) {
            assert.ok(all.includes(id), id);
        }
        // reject-unblock tells the page every group, GTM included.
        assert.deepEqual(groups(unblock), all);
    });

    it('describes the categories as inactive in GetDomainData()', ( ) => {
        const data = run(reject).OneTrust.GetDomainData();
        assert.equal(data.ShowAlertNotice, false);
        const byId = new Map(data.Groups.map(g => [ g.CustomGroupId, g.Status ]));
        assert.equal(byId.get('C0001'), 'always active');
        assert.equal(byId.get('C0004'), 'inactive');
    });
});

/******************************************************************************/

describe('accept', ( ) => {
    it('reports every category it found, discovered ones included', ( ) => {
        const win = run(accept);
        const groups = String(win.OnetrustActiveGroups).split(',');
        for ( const id of [ 'C0001', 'C0002', 'C0003', 'C0004', 'C0005', 'BG123', 'V2' ] ) {
            assert.ok(groups.includes(id), `missing ${id}`);
        }
    });

    it('stores an accepted decision', ( ) => {
        const params = consentParams(run(accept));
        // 1 is the SDK's own "Banner - Allow All".
        assert.equal(params.get('intType'), '1');
        for ( const pair of (params.get('groups') || '').split(',') ) {
            assert.equal(pair.endsWith(':1'), true, `${pair} not granted`);
        }
    });

    it('revives a parked script in place of the original node', ( ) => {
        const doc = run(accept).document;
        assert.equal(doc.querySelectorAll('script[type="text/plain"]').length, 0);
        const revived = doc.getElementById('gated-src');
        assert.equal(revived.getAttribute('type'), 'text/javascript');
        assert.equal(revived.src, 'https://tracker.example/t.js');
        // The SDK appends each copy to the parent, so the parked tags end up
        // last, in the order they were parked in.
        assert.deepEqual(
            Array.from(doc.head.children).map(el => el.id),
            [ 'gated-inline', 'gated-src' ]
        );
        assert.equal(
            doc.getElementById('gated-inline').textContent,
            'window.inlineRan = true;'
        );
    });

    it('gives data-src tags their src back', ( ) => {
        const doc = run(accept).document;
        const frame = doc.getElementById('gated-frame');
        assert.equal(frame.getAttribute('src'), 'https://player.example/embed');
        assert.equal(frame.hasAttribute('data-src'), false);
        const img = doc.getElementById('gated-img');
        assert.equal(img.getAttribute('src'), 'https://pixel.example/p.gif');
        assert.equal(img.hasAttribute('data-src'), false);
    });

    // The observer scans what was added rather than the whole document, so a
    // gated tag nested inside an added wrapper has to be found through it, and
    // an added node that is itself the match has to be found too.
    it('revives a tag nested inside something added later', async ( ) => {
        const win = run(accept);
        // Let the document-ready pass finish, so what follows can only have
        // been done by the observer.
        await settle(60);
        const wrapper = win.document.createElement('div');
        wrapper.innerHTML =
            '<section><script id="deep" type="text/plain" ' +
            'class="optanon-category-C0004" src="https://d.example/d.js">' +
            '</' + 'script></section>';
        win.document.body.append(wrapper);
        await settle(200);
        assert.equal(
            win.document.getElementById('deep').getAttribute('type'),
            'text/javascript'
        );
    });

    it('removes a banner that is itself the added node', async ( ) => {
        const win = run(reject);
        await settle(60);
        const banner = win.document.createElement('div');
        banner.id = 'onetrust-banner-sdk';
        win.document.body.append(banner);
        await settle(200);
        assert.equal(win.document.querySelector('#onetrust-banner-sdk'), null);
    });

    it('revives tags added after it ran', async ( ) => {
        const win = run(accept);
        await settle(60);
        const script = win.document.createElement('script');
        script.type = 'text/plain';
        script.className = 'optanon-category-C0004';
        script.src = 'https://late.example/late.js';
        script.id = 'late';
        win.document.body.append(script);
        await settle(200);
        assert.equal(
            win.document.getElementById('late').getAttribute('type'),
            'text/javascript'
        );
    });
});

/******************************************************************************/

describe('page integration', ( ) => {
    it('calls an OptanonWrapper declared before the SDK tag', async ( ) => {
        const win = run(reject, fixture, w => {
            w.wrapperSaw = null;
            w.OptanonWrapper = function() {
                w.wrapperSaw = w.OnetrustActiveGroups;
            };
        });
        await settle();
        assert.equal(win.wrapperSaw, ',C0001,');
    });

    it('waits for an OptanonWrapper declared later', async ( ) => {
        const win = run(reject);
        win.calls = 0;
        await settle(80);
        win.OptanonWrapper = function() { win.calls += 1; };
        await settle(500);
        assert.equal(win.calls, 1);
    });

    it('calls OptanonWrapper once only', async ( ) => {
        const win = run(reject, fixture, w => {
            w.calls = 0;
            w.OptanonWrapper = function() { w.calls += 1; };
        });
        await settle(700);
        assert.equal(win.calls, 1);
    });

    it('dispatches OneTrustGroupsUpdated on window', async ( ) => {
        const win = run(accept);
        let detail;
        win.addEventListener('OneTrustGroupsUpdated', ev => { detail = ev.detail; });
        await settle();
        assert.ok(Array.isArray(detail));
        assert.ok(detail.includes('C0004'));
    });

    it('seeds a missing data layer with the SDK load events', ( ) => {
        const win = run(reject);
        // Structural compare: the array lives in the page's realm.
        assert.deepEqual(JSON.parse(JSON.stringify(win.dataLayer)), [
            { event: 'OneTrustLoaded', OnetrustActiveGroups: ',C0001,' },
            { event: 'OptanonLoaded', OptanonActiveGroups: ',C0001,' },
        ]);
    });

    it('pushes onto a data layer the page already made', ( ) => {
        const win = run(reject, fixture, w => {
            w.dataLayer = [ { event: 'gtm.js' } ];
        });
        assert.equal(win.dataLayer.length, 3);
        assert.equal(win.dataLayer[1].event, 'OneTrustLoaded');
    });

    it('adds the banner SDK\'s data layer entry once consent is announced', async ( ) => {
        const win = run(reject);
        await settle();
        assert.deepEqual(
            JSON.parse(JSON.stringify(win.dataLayer)).map(e => e.event),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated',
                'OneTrustLoaded', 'OptanonLoaded' ]
        );
        assert.equal(win.dataLayer[2].OnetrustActiveGroups, ',C0001,');
    });

    // Their stub pushes the pair itself where the tenant has no Consent Mode,
    // and says so; the second pair is their banner SDK's.
    it('leaves the first pair to their stub where it pushed one', async ( ) => {
        const win = run(reject, fixture, w => {
            w.dataLayer = [ { event: 'OneTrustLoaded' }, { event: 'OptanonLoaded' } ];
            w.otStubData = { gtmUpdated: true };
        });
        await settle();
        assert.deepEqual(
            JSON.parse(JSON.stringify(win.dataLayer)).map(e => e.event),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated',
                'OneTrustLoaded', 'OptanonLoaded' ]
        );
    });

    // A tenant with Consent Mode: their stub pushes nothing, and their banner
    // SDK pushes the pair once.
    it('pushes the pair once where their stub ran without pushing', async ( ) => {
        const events = async stubData => {
            const win = run(reject, fixture, w => {
                if ( stubData !== undefined ) { w.otStubData = stubData; }
            });
            await settle();
            return JSON.parse(JSON.stringify(win.dataLayer)).map(e => e.event);
        };
        assert.deepEqual(await events({ gtmUpdated: undefined }),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated' ]);
        assert.deepEqual(await events({ gtmUpdated: false }),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated' ]);
        // No stub of theirs: this is the stub, and their SDK's pair follows.
        assert.deepEqual(await events(undefined),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated',
                'OneTrustLoaded', 'OptanonLoaded' ]);
        // An element with that id is window.otStubData too, and is not theirs.
        const win = run(reject, '<!DOCTYPE html><html><head></head><body>' +
            '<div id="otStubData"></div></body></html>');
        await settle();
        assert.equal(win.otStubData.tagName, 'DIV');
        assert.equal(JSON.parse(JSON.stringify(win.dataLayer))
            .filter(e => e.event === 'OneTrustLoaded').length, 2);
    });

    // A return visit through their real stub: it announced the stored groups,
    // and their banner SDK does not again.
    it('leaves the announcement to their stub where it made one', async ( ) => {
        const tally = async (code, cookie) => {
            const win = run(code, fixture, w => {
                if ( cookie ) {
                    w.document.cookie = 'OptanonConsent=groups=' + cookie + '&intType=2; path=/';
                }
                w.dataLayer = [ { event: 'OneTrustLoaded' }, { event: 'OptanonLoaded' } ];
                w.otStubData = { gtmUpdated: true };
                w.heard = [];
                w.addEventListener('consent.onetrust', ( ) => w.heard.push('consent'));
                w.addEventListener('OneTrustGroupsUpdated', ( ) => w.heard.push('groups'));
            });
            await settle();
            return [
                JSON.parse(JSON.stringify(win.dataLayer))
                    .filter(e => e.event === 'OneTrustGroupsUpdated').length,
                Array.from(win.heard).join(','),
            ];
        };
        // Stored groups: the stub said it, so this does not.
        assert.deepEqual(await tally(reject, 'C0001%3A1%2CC0002%3A0'), [ 0, '' ]);
        assert.deepEqual(await tally(accept, 'C0001%3A1%2CC0002%3A1'), [ 0, '' ]);
        // reject-unblock reports more than the stub read, so it still does.
        assert.deepEqual(await tally(unblock, 'C0001%3A1%2CC0002%3A0'), [ 1, 'groups,consent' ]);
        // Nothing stored: the stub said nothing, so this does.
        assert.deepEqual(await tally(reject, ''), [ 1, 'consent,groups' ]);
    });

    // dataLayer = [...] after the tag, as GTM's own snippet can.
    it('pushes the load events again for a page that replaced its data layer', async ( ) => {
        const win = run(reject);
        win.dataLayer = [ { event: 'article' } ];
        await settle();
        assert.deepEqual(
            JSON.parse(JSON.stringify(win.dataLayer)).map(e => e.event),
            [ 'article', 'OneTrustGroupsUpdated', 'OneTrustLoaded', 'OptanonLoaded' ]
        );
    });

    it('records that a choice was made where the site keeps its own key', ( ) => {
        for ( const code of [ reject, accept ] ) {
            const win = run(code);
            assert.equal(win.localStorage.getItem('cookieChoiceMade'), 'true');
        }
    });

    it('installs anyway when storage is blocked', ( ) => {
        const win = run(reject, fixture, w => {
            Object.defineProperty(w, 'localStorage', {
                configurable: true,
                get( ) { throw new Error('blocked'); },
            });
        });
        // Everything that does not depend on storage still has to be in place.
        assert.equal(win.OnetrustActiveGroups, ',C0001,');
        assert.equal(win.OneTrust.IsAlertBoxClosed(), true);
        assert.ok(cookies(win).has('OptanonAlertBoxClosed'));
    });

    it('puts the key back when the page clears it while booting', async ( ) => {
        const win = run(reject);
        assert.equal(win.localStorage.getItem('cookieChoiceMade'), 'true');
        // A site that wipes storage on boot, or writes its own value over ours.
        win.localStorage.removeItem('cookieChoiceMade');
        win.localStorage.setItem('cookieChoiceMade', 'false');
        await settle(60);
        assert.equal(win.localStorage.getItem('cookieChoiceMade'), 'true');
    });

    it('records the choice even when cookies throw', ( ) => {
        const win = run(reject, fixture, w => {
            Object.defineProperty(w.document, 'cookie', {
                configurable: true,
                get( ) { throw new Error('no'); },
                set( ) { throw new Error('no'); },
            });
        });
        // The writes do not depend on each other.
        assert.equal(win.localStorage.getItem('cookieChoiceMade'), 'true');
        assert.equal(win.OnetrustActiveGroups, ',C0001,');
        assert.equal(typeof win.__tcfapi, 'function');
        // Nor does what the page asks of it afterwards.
        assert.equal(win.OneTrust.getGeolocationData().country, '');
    });

    it('reports AllowAll and RejectAll as native code, like the rest', ( ) => {
        const win = run(reject);
        for ( const name of [ 'AllowAll', 'RejectAll', 'Close' ] ) {
            assert.match(String(win.OneTrust[name]), /\[native code\]/, name);
        }
    });

    it('records the choice even when the document fights back', ( ) => {
        const win = run(reject, fixture, w => {
            w.document.querySelectorAll = ( ) => {
                throw new Error('no');
            };
        });
        // The state a page reads does not depend on the DOM work succeeding.
        assert.equal(win.localStorage.getItem('cookieChoiceMade'), 'true');
        assert.equal(win.OnetrustActiveGroups, ',C0001,');
        assert.ok(cookies(win).has('OptanonAlertBoxClosed'));
        assert.equal(consentParams(win).get('intType'), '2');
        assert.equal(typeof win.__tcfapi, 'function');
    });

    it('keeps properties the page preset on window.OneTrust', ( ) => {
        const win = run(reject, fixture, w => {
            w.OneTrust = { geolocationResponse: { countryCode: 'GB' } };
        });
        assert.equal(win.OneTrust.geolocationResponse.countryCode, 'GB');
        assert.equal(typeof win.OneTrust.IsAlertBoxClosed, 'function');
    });

    // Their stub settles the location once, in this order - the site's
    // geolocationResponse, else the geolocation field kept in OptanonConsent,
    // else a lookup - and getGeolocationData returns what it settled on.
    // Nothing here looks anything up.
    it('answers getGeolocationData from the site\'s own location, in their order', ( ) => {
        const plain = (win) => JSON.parse(JSON.stringify(win.OneTrust.getGeolocationData()));
        assert.deepEqual(plain(run(reject)), { country: '', state: '', stateName: '' });
        const preset = run(reject, fixture, w => {
            w.OneTrust = { geolocationResponse: {
                countryCode: 'US', stateCode: 'GA', stateName: 'Georgia' } };
        });
        assert.deepEqual(plain(preset), { country: 'US', state: 'GA', stateName: 'Georgia' });
        const stored = run(reject, fixture, w => {
            w.document.cookie = 'OptanonConsent=groups=C0001%3A1&geolocation=CA%3BQC; path=/';
        });
        assert.deepEqual(plain(stored), { country: 'CA', state: 'QC', stateName: '' });
        // Where their real stub ran first, what it settled on wins.
        const settled = run(reject, fixture, w => {
            w.OneTrust = { geolocationResponse: { countryCode: 'US' } };
            w.otStubData = { userLocation: { country: 'DE', state: '', stateName: '' } };
        });
        assert.deepEqual(plain(settled), { country: 'DE', state: '', stateName: '' });
        // And setGeoLocation over all of it, as theirs.
        settled.OneTrust.setGeoLocation('FR');
        assert.deepEqual(plain(settled), { country: 'FR', state: '', stateName: '' });
    });

    it('keeps the geolocation field their SDK stored in OptanonConsent', ( ) => {
        const win = run(reject, fixture, w => {
            w.document.cookie = 'OptanonConsent=groups=C0001%3A1&geolocation=CA%3BQC; path=/';
        });
        assert.equal(consentParams(win).get('geolocation'), 'CA;QC');
        assert.equal(consentParams(win).get('intType'), '2');
        assert.equal(consentParams(run(reject)).has('geolocation'), false);
    });

    // Their AllowAll and RejectAll fire OTConsentApplied at window when the
    // decision changes, so once a page. Volksfreund's consent wall calls
    // AllowAll and listens only after an await.
    it('announces OTConsentApplied for the call matching its decision, once, a turn later', async ( ) => {
        const heard = async (src, call) => {
            const win = run(src);
            const got = [];
            win.document.addEventListener('OTConsentApplied', ( ) => got.push('document'));
            win.OneTrust[call]();
            await Promise.resolve();
            win.addEventListener('OTConsentApplied', ev => got.push(ev.detail));
            win.OneTrust[call]();
            await new Promise(r => setTimeout(r, 20));
            return got;
        };
        assert.deepEqual(await heard(accept, 'AllowAll'), [ null ]);
        assert.deepEqual(await heard(accept, 'RejectAll'), []);
        assert.deepEqual(await heard(reject, 'RejectAll'), [ null ]);
        assert.deepEqual(await heard(reject, 'AllowAll'), []);
        assert.deepEqual(await heard(unblock, 'RejectAll'), [ null ]);
        assert.deepEqual(await heard(unblock, 'AllowAll'), []);
    });

    it('stays silent where the stored decision is already its own, as theirs', async ( ) => {
        const heard = async (src, intType, call) => {
            const win = run(src, fixture, w => {
                w.document.cookie = 'OptanonConsent=groups=C0001%3A1&intType=' + intType + '; path=/';
            });
            const got = [];
            win.addEventListener('OTConsentApplied', ( ) => got.push(call));
            win.OneTrust[call]();
            await new Promise(r => setTimeout(r, 20));
            return got;
        };
        assert.deepEqual(await heard(reject, '2', 'RejectAll'), []);
        assert.deepEqual(await heard(accept, '1', 'AllowAll'), []);
        assert.deepEqual(await heard(reject, '1', 'RejectAll'), [ 'RejectAll' ]);
        assert.deepEqual(await heard(accept, '2', 'AllowAll'), [ 'AllowAll' ]);
    });

    it('does nothing the second time it is injected', ( ) => {
        const win = run(reject);
        win.eval(reject);
        assert.equal(win.dataLayer.length, 2);
        assert.equal(win.OneTrust.consentRR.mode, 'reject');
    });

    it('registers OnConsentChanged without firing it, as a return visit does', async ( ) => {
        const win = run(reject);
        let fired = 0;
        win.OneTrust.OnConsentChanged(( ) => { fired += 1; });
        await settle(100);
        assert.equal(fired, 0);
        win.dispatchEvent(new win.CustomEvent('consent.onetrust', { detail: [] }));
        assert.equal(fired, 1);
    });
});

/******************************************************************************/

// Their SDK writes every group the tenant has; this learns a site's own ids
// as the page shows them, so the record is written again as the list grows.
// The resource inline in <head>, as a redirect lands, and the gated tags in
// the body after it.
describe('the record keeps up with the groups the page shows', ( ) => {
    const URL = 'https://www.example.com/';
    const page = resource => '<!doctype html><html><head><script>' + resource +
        '</script></head><body>' +
        '<script type="text/plain" class="optanon-category-C0007">window.__ran7 = 1;</script>' +
        '<div class="optanon-category-C0009"></div></body></html>';
    const open = async (resource, extraBody) => {
        const dom = new JSDOM(page(resource), { url: URL, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        await settle(150);
        return dom.window;
    };
    const groupsOf = w => (consentParams(w).get('groups') || '').split(',');

    it('names a group found later, refused, under reject', async ( ) => {
        const w = await open(reject);
        assert.ok(groupsOf(w).includes('C0007:0'), groupsOf(w).join());
        assert.ok(groupsOf(w).includes('C0009:0'), groupsOf(w).join());
        assert.equal(w.__ran7, undefined);
        w.close();
    });

    it('names it consented under accept, as the page is told', async ( ) => {
        const w = await open(accept);
        assert.ok(groupsOf(w).includes('C0007:1'), groupsOf(w).join());
        assert.ok(groupsOf(w).includes('C0009:1'), groupsOf(w).join());
        assert.ok(String(w.OptanonActiveGroups).includes(',C0007,'));
        w.close();
    });

    it('keeps the visitor and when the banner closed', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head><script>window.__seen = [];' +
            ' var d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");' +
            ' Object.defineProperty(document, "cookie", { configurable: true,' +
            '  get: function() { return d.get.call(document); },' +
            '  set: function(v) { __seen.push(v); d.set.call(document, v); } });' +
            '</script><script>' + reject + '</script></head><body>' +
            '<div class="optanon-category-C0007"></div></body></html>',
            { url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        await settle(150);
        const seen = Array.from(dom.window.__seen).filter(v => / domain=/.test(v));
        const consents = seen.filter(v => v.startsWith('OptanonConsent='));
        const closed = seen.filter(v => v.startsWith('OptanonAlertBoxClosed='));
        assert.equal(consents.length, 2, consents.join('\n'));
        assert.equal(closed.length, 1);
        const id = v => new URLSearchParams(decodeURIComponent(v.split(';')[0].slice(15))).get('consentId');
        assert.equal(id(consents[0]), id(consents[1]));
        dom.window.close();
    });

    it('writes it once where the page shows no group it did not know', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head><script>window.__n = 0;' +
            ' var d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");' +
            ' Object.defineProperty(document, "cookie", { configurable: true,' +
            '  get: function() { return d.get.call(document); },' +
            '  set: function(v) { if (/^OptanonConsent=[^;]/.test(v)) { __n++; }' +
            '  d.set.call(document, v); } });' +
            '</script><script>' + reject + '</script></head><body>' +
            '<div class="optanon-category-C0004"></div></body></html>',
            { url: URL, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        await new Promise(resolve => dom.window.addEventListener('load', resolve));
        await settle(150);
        assert.equal(dom.window.__n, 1);
        dom.window.close();
    });

    it('catches a group an app adds after load', async ( ) => {
        const w = await open(reject);
        const div = w.document.createElement('div');
        div.className = 'optanon-category-C0011';
        w.document.body.appendChild(div);
        await settle(200);
        assert.ok(groupsOf(w).includes('C0011:0'), groupsOf(w).join());
        w.close();
    });

    it('stamps a first record with their current SDK version', async ( ) => {
        const w = await open(reject);
        assert.equal(consentParams(w).get('version'), '202612.1.0');
        w.close();
    });
});

describe('filters', ( ) => {
    const shipped = async ( ) => new Set(
        Array.from((await loadResources()).keys())
    );

    // Comment lines included the wrong form on purpose, to warn about it.
    const active = filtersText.split('\n')
        .filter(line => line.startsWith('!') === false)
        .join('\n');

    // Every consent manager in the repo, so a list added for a new one is held
    // to the same rule rather than skipped by it. uBO's own tokens - noopjs and
    // the rest - are not ours to check.
    const ours = token => Object.keys(versions)
        .some(family => token.startsWith(`${family}-`));

    // uBO appends .js itself when resolving a scriptlet token, so a token
    // carrying it resolves to <name>.js.js, matches nothing, and is silently
    // dropped - no error, no injection.
    it('writes scriptlet tokens without .js, and names real resources',
        async ( ) => {
            const names = await shipped();
            const tokens = Array.from(
                active.matchAll(/\+js\(([^,)]+)/g), m => m[1].trim()
            );
            assert.ok(tokens.length !== 0);
            for ( const token of tokens ) {
                assert.equal(token.endsWith('.js'), false,
                    `+js(${token}) must not carry .js`);
                if ( ours(token) === false ) { continue; }
                assert.ok(names.has(`${token}.js`), `no resource named ${token}`);
            }
        }
    );

    // A redirect token is the resource name verbatim, .js and all.
    it('writes redirect names in full, and names real resources', async ( ) => {
        const names = await shipped();
        const tokens = Array.from(
            active.matchAll(/redirect(?:-rule)?=([^,\s]+)/g),
            m => m[1].replace(/:-?\d+$/, '')
        );
        assert.ok(tokens.length !== 0);
        for ( const token of tokens ) {
            if ( ours(token) === false ) { continue; }
            assert.ok(token.endsWith('.js'), `${token} needs its extension`);
            assert.ok(names.has(token), `no resource named ${token}`);
        }
    });
});

/******************************************************************************/

describe('resource version', ( ) => {
    // Its own consent manager's version, not the repo's: adding another
    // consent manager must not restamp these.
    it('stamps its own version into both resources', ( ) => {
        for ( const code of [ accept, reject ] ) {
            assert.ok(code.includes("const VERSION = '" + versions.onetrust + "'"));
            assert.equal(code.includes('@@VERSION@@'), false);
        }
    });

    it('reports it on the marker a console check would reach for', ( ) => {
        // Structural compare: the marker lives in the page's realm.
        const marker = code => JSON.parse(
            JSON.stringify(run(code).OneTrust.consentRR)
        );
        const version = versions.onetrust;
        assert.deepEqual(marker(reject), { mode: 'reject', version });
        assert.deepEqual(marker(accept), { mode: 'accept', version });
    });

    it('announces what went in, once', ( ) => {
        const logs = [];
        run(reject, fixture, w => {
            w.console.info = (...args) => { logs.push(args.join(' ')); };
        });
        assert.deepEqual(logs, [
            '[consent-rr] onetrust-reject ' + versions.onetrust +
            ' groups=,C0001, tcf=refused gpp=refused',
        ]);
    });

    it('says accept and granted from the accept resource', ( ) => {
        const logs = [];
        run(accept, fixture, w => {
            w.console.info = (...args) => { logs.push(args.join(' ')); };
        });
        assert.equal(logs.length, 1);
        assert.ok(logs[0].startsWith(
            '[consent-rr] onetrust-accept ' + versions.onetrust));
        assert.ok(logs[0].endsWith('tcf=granted gpp=granted'));
    });

    it('installs anyway on a page that removed the console', ( ) => {
        const win = run(reject, fixture, w => { w.console = undefined; });
        assert.equal(win.OnetrustActiveGroups, ',C0001,');
        assert.equal(win.OneTrust.consentRR.version, versions.onetrust);
    });
});

/******************************************************************************/

describe('tcf', ( ) => {
    const getTCData = win => {
        let data;
        win.__tcfapi('getTCData', 2, d => { data = d; });
        // TCF 2.3, on whatever branch the test is on.
        assertDisclosure(data);
        return data;
    };

    // IsIabEnabled publishes four more methods, measured in otBannerSdk.js
    // 202609.2.0. The two request helpers answer nothing of their own: each
    // puts the page's __tcfapi call through and hands what came back to the
    // caller's callback, and the two keep a different number of arguments.
    it('answers their four IAB-only methods', async ( ) => {
        const win = run(reject);
        for ( const name of [
            'getPingRequest', 'getVendorConsentsRequestV2',
            'updateConsentFromCookies', 'showVendorsList',
        ] ) {
            assert.equal(typeof win.OneTrust[name], 'function', name);
        }

        // ping: their helper captures the first argument only.
        let seen;
        win.OneTrust.getPingRequest((...args) => { seen = args; });
        assert.equal(seen.length, 1, 'one argument, as theirs keeps');
        assert.equal(seen[0].cmpId, 28);
        assert.equal(seen[0].apiVersion, '2');

        // getInAppTCData: theirs keeps the pair.
        let pair;
        win.OneTrust.getVendorConsentsRequestV2((...args) => { pair = args; });
        assert.equal(pair.length, 2, 'the pair, as theirs keeps');
        assert.equal(pair[1], true);
        assert.equal(
            Object.values(pair[0].purpose.consents).includes(true), false,
            'and it is the same refusal the layer gives anyone else'
        );

        // Theirs is async, so a page can wait on it.
        const waited = win.OneTrust.updateConsentFromCookies();
        assert.equal(typeof waited.then, 'function');
        assert.equal(await waited, undefined);

        // Their preference centre is not in the page.
        assert.equal(win.OneTrust.showVendorsList(), undefined);
    });

    // Theirs throws on a missing callback, having nothing to apply. The TCF
    // surface in this file does not: its own __tcfapi returns early on one,
    // and these two are held to the same rule - and then there is no reason
    // to ask the layer a question whose answer has nowhere to go.
    it('asks the layer nothing when there is no callback to answer', ( ) => {
        const win = run(reject);
        let asked = 0;
        const real = win.__tcfapi;
        win.__tcfapi = function(...args) {
            asked += 1;
            return real.apply(this, args);
        };
        assert.equal(win.OneTrust.getPingRequest(), undefined);
        assert.equal(win.OneTrust.getVendorConsentsRequestV2('nope'),
            undefined);
        assert.equal(asked, 0, 'the layer was never consulted');
        win.OneTrust.getPingRequest(( ) => {});
        assert.equal(asked, 1, 'and is consulted when there is a callback');
    });

    // Their own layer is @iabtcf/core with the live vendor-list.json, so the
    // version a real OneTrust writes is the list's, not a constant - and a
    // returning visitor's own string is the only copy of it a replacement can
    // reach without a network call.
    it('carries a returning visitor own vendor list version', ( ) => {
        const theirs = getTCData(run(reject)).tcString;
        assert.equal(TCString.decode(theirs).vendorListVersion, 191,
            'the list current when this was measured, on a first visit');
        const older = withVendorListVersion(theirs, 150);
        assert.equal(TCString.decode(older).vendorListVersion, 150);
        const win = run(reject, fixture, w => {
            w.document.cookie = 'eupubconsent-v2=' + older + '; path=/';
        });
        assert.equal(
            TCString.decode(getTCData(win).tcString).vendorListVersion, 150
        );
    });

    it('falls back where their cookie carries nothing to read', ( ) => {
        const win = run(reject, fixture, w => {
            w.document.cookie = 'eupubconsent-v2=not-a-tc-string; path=/';
        });
        assert.equal(
            TCString.decode(getTCData(win).tcString).vendorListVersion, 191
        );
    });

    it('encodes a TC string the IAB decoder reads as a refusal', ( ) => {
        const win = run(reject, '<html lang="de"><body><p id="content">x');
        const decoded = TCString.decode(getTCData(win).tcString);
        const on = vector => {
            const ids = [];
            vector.forEach((value, id) => { if ( value ) { ids.push(id); } });
            return ids;
        };
        assert.equal(decoded.version, 2);
        assert.equal(decoded.policyVersion, 5);
        assert.equal(decoded.cmpId, 28);
        assert.equal(decoded.isServiceSpecific, true);
        // Taken off the page rather than assumed.
        assert.equal(decoded.consentLanguage, 'DE');
        // Nothing consented, and nothing kept at the purpose level either:
        // two of three real refusals sampled looked exactly like this.
        assert.deepEqual(on(decoded.purposeConsents), []);
        assert.deepEqual(on(decoded.purposeLegitimateInterests), []);
        assert.deepEqual(on(decoded.specialFeatureOptins), []);
        assert.equal(decoded.vendorConsents.size, 0);
        // Tenant-specific in every sample (DE, DE, US), so nothing is claimed.
        assert.equal(decoded.publisherCountryCode, 'AA');
        // Legitimate interest is left alone: refusing does not object to it.
        assert.equal(decoded.vendorLegitimateInterests.has(755), true);
        // A real string carried vendor ids up to 1650.
        assert.equal(decoded.vendorLegitimateInterests.has(1650), true);
        assert.equal(decoded.vendorLegitimateInterests.has(2001), false);
        assert.deepEqual(decoded.publisherRestrictions.getRestrictions(), []);
        // The disclosed-vendors segment TCF 2.3 requires, then the publisher
        // segment a real string carries beside the core, saying the same
        // thing again for the publisher's own purposes.
        assert.deepEqual(getTCData(win).tcString.split('.').map(part => part[0]).slice(1), [ 'I', 'Y' ]);
        assert.deepEqual(on(decoded.publisherConsents), []);
        assert.deepEqual(on(decoded.publisherLegitimateInterests), []);
    });

    it('reports the same refusal in the tcData object', ( ) => {
        const data = getTCData(run(reject));
        assert.equal(data.gdprApplies, true);
        assert.equal(data.eventStatus, 'tcloaded');
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(Object.values(data.purpose.consents).includes(true), false);
        assert.equal(Object.keys(data.purpose.consents).length, 11);
        assert.equal(Object.keys(data.vendor.consents).length, 0);
        assert.equal(data.vendor.legitimateInterests[755], true);
        assert.equal(data.purpose.legitimateInterests[7], false);
        // Vendors keep theirs, which every real refusal sampled did.
        assert.equal(data.vendor.legitimateInterests[1650], true);
        assert.equal(data.specialFeatureOptins[1], false);
    });

    // Refusing is not objecting to legitimate interest, so vendors keep it - but
    // Global Privacy Control is that objection, and a real refusal on a GPC
    // browser carries none at all.
    it('drops vendor legitimate interest when GPC objects for you', ( ) => {
        const signalGpc = w => {
            Object.defineProperty(w.navigator, 'globalPrivacyControl', {
                configurable: true,
                value: true,
            });
        };
        const refused = getTCData(run(reject, fixture, signalGpc));
        assert.equal(Object.keys(refused.vendor.legitimateInterests).length, 0);
        assert.equal(
            TCString.decode(refused.tcString).vendorLegitimateInterests.size, 0
        );
        // Without the signal they keep it.
        assert.ok(Object.keys(getTCData(run(reject)).vendor.legitimateInterests)
            .length !== 0);
        // And consent overrides the signal rather than being overridden by it.
        const granted = getTCData(run(accept, fixture, signalGpc));
        assert.equal(granted.vendor.legitimateInterests[755], true);
        assert.equal(granted.vendor.consents[755], true);
    });

    it('is stable for the day rather than unique per page load', ( ) => {
        const decoded = TCString.decode(getTCData(run(reject)).tcString);
        // Rounded to midday UTC, as real CMPs write it.
        assert.ok(decoded.created.toISOString().endsWith('T12:00:00.000Z'));
        assert.equal(
            decoded.created.toISOString(),
            decoded.lastUpdated.toISOString()
        );
        assert.equal(
            getTCData(run(reject)).tcString,
            getTCData(run(reject)).tcString
        );
    });

    it('answers ping as a loaded CMP', ( ) => {
        let ping;
        run(reject).__tcfapi('ping', 2, data => { ping = data; });
        assert.equal(ping.cmpLoaded, true);
        assert.equal(ping.cmpStatus, 'loaded');
        assert.equal(ping.displayStatus, 'hidden');
        // Their loaded otTCF.js answers "2"; their stub's "2.0" comes only
        // with cmpStatus "stub".
        assert.equal(ping.apiVersion, '2');
        assert.equal(ping.cmpId, 28);
    });

    it('serves and drops event listeners', ( ) => {
        const win = run(reject);
        const seen = [];
        win.__tcfapi('addEventListener', 2, data => { seen.push(data); });
        assert.equal(seen.length, 1);
        assert.equal(seen[0].eventStatus, 'tcloaded');
        const listenerId = seen[0].listenerId;
        assert.equal(typeof listenerId, 'number');
        let removed;
        let success;
        win.__tcfapi('removeEventListener', 2, (ok, done) => { removed = ok; success = done; }, listenerId);
        assert.equal(removed, true);
        // Theirs: whether an answer exists, which it always does.
        assert.equal(success, true);
        win.__tcfapi('removeEventListener', 2, (ok, done) => { removed = ok; success = done; }, listenerId);
        assert.equal(removed, false);
        assert.equal(success, true);
    });

    // Theirs takes new Set([0, 2, undefined, null]), a string as its number.
    it('takes the versions their otTCF.js takes', ( ) => {
        const win = run(reject);
        const answers = [];
        for ( const version of [ 2, '2', 0, '0', undefined, null, 1, 3, 'x' ] ) {
            win.__tcfapi('ping', version, (data, ok) => { answers.push(ok); });
        }
        assert.deepEqual(answers, [ true, true, true, true, true, true, false, false, false ]);
    });

    // @iabtcf/stub keeps its queue in a closure and hands it back when
    // called with nothing; their otTCF.js drains it with __tcfapi().
    it('answers what a page queued on the IAB stub', ( ) => {
        const win = run(reject, fixture, w => {
            const queue = [];
            w.__tcfapi = function() {
                if ( arguments.length === 0 ) { return queue; }
                queue.push(Array.from(arguments));
            };
            w.answered = [];
            w.__tcfapi('addEventListener', 2, (d, ok) => { w.answered.push(d.eventStatus + ':' + ok); });
            w.__tcfapi('getTCData', 2, (d, ok) => { w.answered.push(d.cmpId + ':' + ok); });
        });
        assert.deepEqual(Array.from(win.answered), [ 'tcloaded:true', '28:true' ]);
    });

    // The answer never changes, so no callback is called twice; keeping one
    // kept a framed caller's window alive with the closure.
    it('does not hold on to a listener it will never call again', async ( ) => {
        const win = run(reject);
        assert.equal(await freesListener(cb => win.__tcfapi('addEventListener', 2, cb)), true);
    });

    it('refuses a command or version it does not implement', ( ) => {
        const win = run(reject);
        const answers = [];
        const collect = (value, success) => { answers.push([ value, success ]); };
        win.__tcfapi('getVendorList', 2, collect);
        win.__tcfapi('ping', 1, collect);
        assert.deepEqual(answers, [ [ null, false ], [ null, false ] ]);
    });

    it('answers calls a stub parked on __tcfapi.a before it loaded', ( ) => {
        let answered;
        run(reject, fixture, w => {
            const stub = function() {};
            stub.a = [ [ 'ping', 2, data => { answered = data; } ] ];
            w.__tcfapi = stub;
        });
        assert.equal(answered.cmpStatus, 'loaded');
    });

    it('answers a framed vendor over postMessage', ( ) => {
        const win = run(reject);
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const post = data => {
            const event = new win.MessageEvent('message', {
                data,
                origin: 'https://vendor.example',
            });
            // jsdom will not take a stand-in window as the event source.
            Object.defineProperty(event, 'source', { value: source });
            win.dispatchEvent(event);
        };
        post({ __tcfapiCall: { command: 'ping', version: 2, callId: 'call-1' } });
        assert.equal(replies.length, 1);
        assert.equal(replies[0].__tcfapiReturn.callId, 'call-1');
        assert.equal(replies[0].__tcfapiReturn.success, true);
        assert.equal(replies[0].__tcfapiReturn.returnValue.cmpStatus, 'loaded');
        // A vendor that sends JSON gets JSON back.
        post(JSON.stringify({
            __tcfapiCall: { command: 'getTCData', version: 2, callId: 2 },
        }));
        assert.equal(typeof replies[1], 'string');
        assert.equal(JSON.parse(replies[1]).__tcfapiReturn.callId, 2);
    });

    // Where their real stub ran first - the resource served at otBannerSdk.js,
    // or the stub excepted - their bridge is still listening. It never calls
    // __tcfapi: it answers a framed ping itself, as a stub, and parks the rest
    // on __tcfapi.a. Their otTCF.js retires it on taking over, by name.
    it('retires their stub\'s postMessage bridge, as their otTCF.js does', ( ) => {
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const win = run(reject, fixture, w => {
            const stub = function() {};
            stub.a = [];
            w.__tcfapi = stub;
            w.receiveOTMessage = ev => {
                const call = ev.data && ev.data.__tcfapiCall;
                if ( !call ) { return; }
                if ( call.command === 'ping' ) {
                    ev.source.postMessage({ __tcfapiReturn: {
                        returnValue: { cmpStatus: 'stub', cmpLoaded: false },
                        success: true, callId: call.callId } }, '*');
                    return;
                }
                w.__tcfapi.a = w.__tcfapi.a || [];
                w.__tcfapi.a.push([ call.command, call.version, ( ) => { }, call.parameter ]);
            };
            w.addEventListener('message', w.receiveOTMessage, false);
        });
        const event = new win.MessageEvent('message', {
            data: { __tcfapiCall: { command: 'ping', version: 2, callId: 'f1' } },
            origin: 'https://vendor.example',
        });
        Object.defineProperty(event, 'source', { value: source });
        win.dispatchEvent(event);
        assert.deepEqual(replies.map(r => r.__tcfapiReturn.returnValue.cmpStatus),
            [ 'loaded' ]);
        assert.equal(win.receiveOTMessage, undefined);
        // Any other framed call is answered once, and nothing is parked.
        const again = new win.MessageEvent('message', {
            data: { __tcfapiCall: { command: 'getTCData', version: 2, callId: 'f2' } },
            origin: 'https://vendor.example',
        });
        Object.defineProperty(again, 'source', { value: source });
        win.dispatchEvent(again);
        assert.deepEqual(replies.map(r => r.__tcfapiReturn.callId), [ 'f1', 'f2' ]);
        assert.equal(win.__tcfapi.a, undefined);
    });

    // Their standalone tcf.stub.js, reduced to its init: it walks up the
    // frames for one named __tcfapiLocator and installs nothing where it
    // finds one. Loaded after the resource - a site's own tag, further down
    // than the redirected stub - it finds the resource's and stands down.
    it('leaves the layer in place when their tcf.stub.js loads after it', ( ) => {
        const win = run(reject);
        const ours = win.__tcfapi;
        // Their check, as theirs makes it: window.frames by name.
        if ( !win.frames.__tcfapiLocator ) {
            win.__tcfapi = function() {};
            win.receiveOTMessage = ( ) => {};
        }
        assert.equal(win.__tcfapi, ours);
        assert.equal(win.receiveOTMessage, undefined);
        assert.equal(getTCData(win).cmpStatus, 'loaded');
    });

    it('puts the TC string in eupubconsent-v2 and a locator frame in the page',
        ( ) => {
            const win = run(reject);
            assert.equal(
                cookies(win).get('eupubconsent-v2'),
                getTCData(win).tcString
            );
            assert.ok(
                win.document.querySelector('iframe[name="__tcfapiLocator"]')
            );
        }
    );

    it('grants from the accept resource, where consent is the decision', ( ) => {
        const win = run(accept);
        assert.equal(typeof win.__tcfapi, 'function');
        const data = getTCData(win);
        assert.equal(data.purpose.consents[4], true);
        assert.equal(data.vendor.consents[755], true);
        const decoded = TCString.decode(data.tcString);
        assert.equal(decoded.vendorConsents.has(1650), true);
        assert.equal(decoded.publisherConsents.has(4), true);
        assert.equal(decoded.publisherLegitimateInterests.has(7), true);
        assert.ok(win.document.querySelector('iframe[name="__tcfapiLocator"]'));
    });
});

/******************************************************************************/

describe('gpp', ( ) => {
    const ping = win => {
        let data;
        win.__gpp('ping', d => { data = d; });
        return data;
    };
    const withGpc = w => {
        Object.defineProperty(w.navigator, 'globalPrivacyControl', {
            configurable: true,
            value: true,
        });
    };

    // The strings in the resource are constants, so prove them rather than
    // trust them: rebuild one from the fields the resource itself reports,
    // using the IAB's own library, and it has to come out identical.
    const SETTABLE = [
        'Version',
        'SharingNotice', 'SaleOptOutNotice', 'SharingOptOutNotice',
        'TargetedAdvertisingOptOutNotice', 'SensitiveDataProcessingOptOutNotice',
        'SensitiveDataLimitUseNotice',
        'SaleOptOut', 'SharingOptOut', 'TargetedAdvertisingOptOut',
        'SensitiveDataProcessing', 'KnownChildSensitiveDataConsents',
        'PersonalDataConsents', 'MspaCoveredTransaction',
        'MspaOptOutOptionMode', 'MspaServiceProviderMode', 'Gpc',
    ];
    const reencode = section => {
        const model = new GppModel();
        for ( const field of SETTABLE ) {
            model.setFieldValue('usnat', field, section[field]);
        }
        return model.encode();
    };

    it('encodes what it reports, in all four combinations', ( ) => {
        for ( const code of [ reject, accept ] ) {
            for ( const before of [ undefined, withGpc ] ) {
                const data = ping(run(code, fixture, before));
                assert.equal(data.gppString, reencode(data.parsedSections.usnat));
            }
        }
    });

    it('asserts the opt-outs on a refusal and declines them on consent', ( ) => {
        const refused = ping(run(reject)).parsedSections.usnat;
        const granted = ping(run(accept)).parsedSections.usnat;
        for ( const field of [ 'SaleOptOut', 'SharingOptOut', 'TargetedAdvertisingOptOut' ] ) {
            assert.equal(refused[field], 1, field);   // 1 is opted out
            assert.equal(granted[field], 2, field);   // 2 is did not opt out
        }
        assert.deepEqual(
            JSON.parse(JSON.stringify(refused.SensitiveDataProcessing)),
            new Array(12).fill(1)
        );
    });

    // Their SDK writes both fields on every load from the browser, whatever
    // the decision; their stub compares browserGpcFlag with the browser.
    it('records the browser GPC signal in their cookie, in every mode', ( ) => {
        for ( const [ name, code ] of [ [ 'reject', reject ], [ 'unblock', unblock ],
            [ 'accept', accept ] ] ) {
            const off = consentParams(run(code));
            assert.equal(off.get('isGpcEnabled'), '0', name);
            assert.equal(off.get('browserGpcFlag'), '0', name);
            const on = consentParams(run(code, fixture, withGpc));
            assert.equal(on.get('isGpcEnabled'), '1', name);
            assert.equal(on.get('browserGpcFlag'), '1', name);
        }
    });

    it('carries the browser GPC signal either way', ( ) => {
        for ( const code of [ reject, accept ] ) {
            assert.equal(ping(run(code)).parsedSections.usnat.Gpc, false);
            const signalled = ping(run(code, fixture, withGpc));
            assert.equal(signalled.parsedSections.usnat.Gpc, true);
            assert.ok(signalled.gppString.endsWith('YA'));
        }
    });

    it('answers ping as a loaded CMP with usnat applicable', ( ) => {
        const data = ping(run(reject));
        assert.equal(data.gppVersion, '1.1');
        assert.equal(data.cmpStatus, 'loaded');
        assert.equal(data.cmpDisplayStatus, 'hidden');
        assert.equal(data.signalStatus, 'ready');
        assert.equal(data.cmpId, 28);
        assert.deepEqual(Array.from(data.supportedAPIs), [ '7:usnat' ]);
        assert.deepEqual(Array.from(data.sectionList), [ 7 ]);
        assert.deepEqual(Array.from(data.applicableSections), [ 7 ]);
    });

    it('serves hasSection, getSection and getField', ( ) => {
        const win = run(reject);
        const answers = [];
        const collect = (value, success) => { answers.push([ value, success ]); };
        win.__gpp('hasSection', collect, 'usnat');
        win.__gpp('hasSection', collect, 'usca');
        win.__gpp('getField', collect, 'usnat.SaleOptOut');
        win.__gpp('getField', collect, 'usnat.NoSuchField');
        win.__gpp('getField', collect, 'usca.SaleOptOut');
        assert.deepEqual(answers, [
            [ true, true ], [ false, true ],
            [ 1, true ], [ null, false ], [ null, false ],
        ]);
        let section;
        win.__gpp('getSection', d => { section = d; }, 'usnat');
        assert.equal(section.MspaCoveredTransaction, 2);
    });

    it('refuses a command it does not implement, getGPPData included', ( ) => {
        const win = run(reject);
        const answers = [];
        const collect = (value, success) => { answers.push([ value, success ]); };
        // Not a command in GPP 1.1; the reference implementation refuses it too.
        win.__gpp('getGPPData', collect);
        win.__gpp('nonsense', collect);
        assert.deepEqual(answers, [ [ null, false ], [ null, false ] ]);
    });

    it('takes a listener off the public list when it is removed', ( ) => {
        const w = run(reject);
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

    it('serves and drops event listeners', ( ) => {
        const win = run(reject);
        const seen = [];
        win.__gpp('addEventListener', d => { seen.push(d); });
        assert.equal(seen.length, 1);
        assert.equal(seen[0].eventName, 'listenerRegistered');
        assert.equal(seen[0].data, true);
        assert.equal(seen[0].pingData.signalStatus, 'ready');
        const listenerId = seen[0].listenerId;
        const removals = [];
        const collect = (value, success) => { removals.push([ value.data, success ]); };
        win.__gpp('removeEventListener', collect, listenerId);
        win.__gpp('removeEventListener', collect, listenerId);
        assert.deepEqual(removals, [ [ true, true ], [ false, false ] ]);
    });

    it('hands back the queue and events arrays the stub keeps', ( ) => {
        const win = run(reject);
        assert.deepEqual(Array.from(win.__gpp()), []);
        assert.deepEqual(Array.from(win.__gpp('queue')), []);
        win.__gpp('addEventListener', ( ) => {});
        assert.equal(win.__gpp('events').length, 1);
    });

    it('answers calls a stub parked before it loaded', ( ) => {
        let answered;
        run(reject, fixture, w => {
            const stub = function() {};
            stub.queue = [ [ 'ping', d => { answered = d; }, undefined ] ];
            stub.events = [];
            w.__gpp = stub;
        });
        assert.equal(answered.cmpStatus, 'loaded');
    });

    it('answers a framed vendor over postMessage', ( ) => {
        const win = run(reject);
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        const post = data => {
            const event = new win.MessageEvent('message', {
                data,
                origin: 'https://vendor.example',
            });
            Object.defineProperty(event, 'source', { value: source });
            win.dispatchEvent(event);
        };
        post({ __gppCall: { command: 'ping', callId: 'c1' } });
        assert.equal(replies[0].__gppReturn.callId, 'c1');
        assert.equal(replies[0].__gppReturn.success, true);
        assert.equal(replies[0].__gppReturn.returnValue.cmpStatus, 'loaded');
        post(JSON.stringify({
            __gppCall: { command: 'getField', callId: 2, parameter: 'usnat.SaleOptOut' },
        }));
        assert.equal(typeof replies[1], 'string');
        assert.equal(JSON.parse(replies[1]).__gppReturn.returnValue, 1);
    });

    it('puts a locator frame in the page', ( ) => {
        for ( const code of [ reject, accept ] ) {
            const win = run(code);
            assert.ok(win.document.querySelector('iframe[name="__gppLocator"]'));
        }
    });

    // Their standalone gpp.stub.js, reduced to what decides these: it
    // installs only where __gpp is not already a function, and its relay is
    // a window message listener that hands each framed call to whatever
    // window.__gpp is by then, and posts the answer back itself.
    const gppStub = w => {
        if ( typeof w.__gpp === 'function' ) { return false; }
        const stub = function(command, callback) {
            if ( command === 'ping' ) {
                callback({ cmpStatus: 'stub', signalStatus: 'not ready' }, true);
                return;
            }
            stub.queue.push([ command, callback, arguments[2] ]);
        };
        stub.queue = [];
        stub.events = [];
        w.__gpp = stub;
        w.addEventListener('message', ev => {
            const call = ev.data && ev.data.__gppCall;
            if ( !call ) { return; }
            w.__gpp(call.command, (returnValue, success) => {
                ev.source.postMessage({ __gppReturn: {
                    returnValue, success, callId: call.callId } }, '*');
            }, call.parameter);
        }, false);
        return true;
    };

    it('leaves the layer in place when their gpp.stub.js loads after it', ( ) => {
        const win = run(reject);
        const ours = win.__gpp;
        assert.equal(gppStub(win), false);
        assert.equal(win.__gpp, ours);
        assert.equal(win.document.querySelectorAll('iframe[name="__gppLocator"]').length, 1);
    });

    // Loaded first, their relay stays listening, and reaches the resource's
    // __gpp through the global. One reply to a framed call, not two - see
    // shared/lib/relay.js - and what was parked on theirs is answered.
    it('answers a framed vendor once where their gpp.stub.js ran first', ( ) => {
        let parked;
        const win = run(reject, fixture, w => {
            gppStub(w);
            w.__gpp('getField', v => { parked = v; }, 'usnat.SaleOptOut');
        });
        assert.equal(parked, 1);
        const replies = [];
        const source = { postMessage(response) { replies.push(response); } };
        for ( const call of [
            { command: 'ping', callId: 'g1' },
            { command: 'getField', callId: 'g2', parameter: 'usnat.SaleOptOut' },
        ] ) {
            const event = new win.MessageEvent('message', {
                data: { __gppCall: call },
                origin: 'https://vendor.example',
            });
            Object.defineProperty(event, 'source', { value: source });
            win.dispatchEvent(event);
        }
        assert.deepEqual(replies.map(r => r.__gppReturn.callId), [ 'g1', 'g2' ]);
        assert.equal(replies[0].__gppReturn.returnValue.cmpStatus, 'loaded');
        assert.equal(replies[1].__gppReturn.returnValue, 1);
    });
});

/******************************************************************************/

// Refuses exactly as reject does, and lets every parked tag go anyway: un-parking
// one claims no consent, and uBO still blocks whatever it asks for.
describe('reject-unblock', ( ) => {
    const gated = '<html><head>' +
        '<script id="nec" type="text/plain" class="optanon-category-C0001">a</' + 'script>' +
        '<script id="tgt" type="text/plain" class="optanon-category-C0004" src="https://t.example/t.js"></' + 'script>' +
        '<script id="vs" type="text/plain" class="ot-vscat-V2">c</' + 'script>' +
        '</head><body>' +
        '<iframe id="emb" class="optanon-category-C0003" data-src="https://e.example/v"></iframe>' +
        '<p id="content">x</p></body></html>';

    // Their banner markup carries a category on some tenants, so one node can
    // match the category selector and the banner selector at once. Both lists
    // are built from a single pass now, and a node in both has to be in both:
    // collected before the globals are published, and still removed.
    it('collects a banner node that carries a category, and still removes it',
        ( ) => {
            const both = '<html lang="en"><body>' +
                '<div id="onetrust-banner-sdk" data-optanon-category="C0042">' +
                'banner</div><p id="content">x</p></body></html>';
            const win = run(unblock, both);
            assert.ok(
                String(win.OnetrustActiveGroups).includes('C0042'),
                'its category was collected: ' + win.OnetrustActiveGroups
            );
            assert.equal(
                win.document.getElementById('onetrust-banner-sdk'), null,
                'and the banner still went'
            );
        }
    );

    // Stored and sent: the refusal, exactly as reject writes it.
    it('stores and sends the same refusal as reject', ( ) => {
        const win = run(unblock);
        assert.equal(consentParams(win).get('intType'), '2');
        const groups = (consentParams(win).get('groups') || '').split(',');
        assert.ok(groups.includes('C0004:0'));
        assert.ok(groups.includes('C0002:0'));
        let tc;
        win.__tcfapi('getTCData', 2, d => { tc = d; });
        assert.equal(Object.values(tc.purpose.consents).includes(true), false);
        let gpp;
        win.__gpp('ping', d => { gpp = d; });
        assert.equal(gpp.parsedSections.usnat.SaleOptOut, 1);
        assert.equal(win.OneTrust.consentRR.mode, 'reject-unblock');
    });

    // Read locally: every category, because that is what a site's own gate asks.
    // This is the check automobiles.honda.com makes before it will play a video.
    it('tells the page what its own gate asks for', ( ) => {
        const gate = win => win.OptanonActiveGroups !== undefined &&
            win.OptanonActiveGroups !== null &&
            win.OptanonActiveGroups.includes('C0004');
        assert.equal(gate(run(unblock)), true);
        assert.equal(gate(run(reject)), false);
        assert.equal(gate(run(accept)), true);
        const win = run(unblock);
        assert.equal(win.OnetrustActiveGroups, win.OptanonActiveGroups);
        assert.ok(win.OnetrustActiveGroups.includes('V2STACK42'));
        assert.equal(win.OneTrust.GetDomainData().Groups
            .find(group => group.CustomGroupId === 'C0004').Status, 'active');
    });

    // A page that drew its placeholder before this ran re-checks from here.
    it('tells listeners to look again, where reject stays silent', async ( ) => {
        const fired = [];
        for ( const code of [ reject, unblock, accept ] ) {
            const win = run(code);
            let seen = 0;
            win.OneTrust.OnConsentChanged(( ) => { seen += 1; });
            await settle(80);
            fired.push(seen);
        }
        assert.deepEqual(fired, [ 0, 1, 0 ]);
    });

    // Their documented pattern, from inside the wrapper. Hearing the
    // look-again event on every load would reload the page forever.
    it('keeps the look-again event from what OptanonWrapper registers', async ( ) => {
        const fired = [];
        for ( const code of [ reject, unblock, accept ] ) {
            const win = run(code, fixture, w => {
                w.reloads = 0;
                w.OptanonWrapper = function() {
                    w.OneTrust.OnConsentChanged(( ) => { w.reloads += 1; });
                };
            });
            await settle(80);
            fired.push(win.reloads);
            // Still a listener, for a real change later.
            win.dispatchEvent(new win.CustomEvent('consent.onetrust', { detail: [] }));
            fired.push(win.reloads);
        }
        assert.deepEqual(fired, [ 0, 1, 0, 1, 0, 1 ]);
    });

    // OneTrust's otCCPAiab.js writes the usprivacy cookie vendors read from
    // OnetrustActiveGroups: opted out unless every ccpa-opt-out-ids group is
    // active. Reporting those would tell vendors 1YNN, not opted out.
    it('keeps the groups their CCPA tag names out of what the page is told', async ( ) => {
        const page = ids => '<!DOCTYPE html><html><head><script ' +
            'src="https://cdn.cookielaw.org/opt-out/otCCPAiab.js" ' +
            `ccpa-opt-out-ids="${ids}" ccpa-opt-out-geo="all"></script>` +
            '</head><body></body></html>';
        const groups = async (code, ids) => {
            const win = run(code, page(ids));
            await settle();
            return [ win.OnetrustActiveGroups, consentParams(win).get('groups') ];
        };
        const [ shown, stored ] = await groups(unblock, 'C0004, USP');
        assert.equal(shown, ',C0001,C0002,C0003,C0005,V2STACK42,');
        assert.match(stored, /C0004:0/);
        assert.match(stored, /USP:0/);
        // Accept learns a custom one and consents to it, as to any group.
        const [ granted, kept ] = await groups(accept, 'USP');
        assert.match(granted, /,USP,$/);
        assert.match(kept, /USP:1/);
        // Reject names it in the record, refused.
        const [ refused, record ] = await groups(reject, 'USP');
        assert.equal(refused, ',C0001,');
        assert.match(record, /USP:0/);
    });

    // blog.it.playstation.com plays a YouTube embed only once
    // OnetrustActiveGroups has SEU21, checked on the click; no tag names it
    // before then. The tenant's list is in their two configuration files.
    it('reports the tenant groups their configuration lists', async ( ) => {
        const id = '0194a27f-57a3-7617-afa7-86ca2a2123a3';
        const page = '<!DOCTYPE html><html><head><script ' +
            'src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js" ' +
            `data-domain-script="${id}"></script></head><body></body></html>`;
        const base = `https://cdn.cookielaw.org/consent/${id}/`;
        const files = {
            [`${base}${id}.json`]: { RuleSet: [
                { Id: 'gdpr', Default: false },
                { Id: 'global', Default: true, LanguageSwitcherPlaceholder: { default: 'it' } },
            ] },
            [`${base}global/it.json`]: { DomainData: { Groups: [
                { OptanonGroupId: 'C0001' }, { OptanonGroupId: 'C0004' },
                { OptanonGroupId: 'SEU21' },
            ] } },
        };
        const load = async code => {
            const asked = [];
            const win = run(code, page, w => {
                w.fetch = async (url, init) => {
                    asked.push([ url, init.credentials, init.referrerPolicy ]);
                    const body = files[url];
                    return { ok: body !== undefined, json: async ( ) => body };
                };
            });
            await settle(5);
            return { win, asked };
        };
        const { win, asked } = await load(unblock);
        assert.deepEqual(asked, [
            [ `${base}${id}.json`, 'omit', 'no-referrer' ],
            [ `${base}global/it.json`, 'omit', 'no-referrer' ],
        ]);
        // The player's own check, as their bundle carries it.
        assert.ok(win.OnetrustActiveGroups.split(',').includes('SEU21'));
        assert.match(win.OptanonActiveGroups, /,SEU21,/);
        // Stored, it is refused like every other group.
        assert.match(consentParams(win).get('groups'), /SEU21:0/);
        // Reject reads nothing.
        const strict = await load(reject);
        assert.deepEqual(strict.asked, []);
        assert.equal(strict.win.OnetrustActiveGroups, ',C0001,');
        // A CookiePro tenant's files are on CookiePro's CDN only, beside the
        // stub, as observatornews.ro's are; cdn.cookielaw.org has none.
        const asked2 = [];
        run(unblock, page.replace('cdn.cookielaw.org', 'cookie-cdn.cookiepro.com'), w => {
            w.fetch = async url => {
                asked2.push(url);
                return { ok: false };
            };
        });
        await settle(5);
        assert.deepEqual(asked2, [
            `https://cookie-cdn.cookiepro.com/consent/${id}/${id}.json`,
        ]);
    });

    // Run as a scriptlet, ahead of their tag: the list is read once the
    // document is parsed, as +js() is the only way Chrome can run it.
    it('reports the tenant groups when it runs ahead of their tag', async ( ) => {
        const id = '0194a27f-57a3-7617-afa7-86ca2a2123a3';
        const base = `https://cdn.cookielaw.org/consent/${id}/`;
        const files = {
            [`${base}${id}.json`]: { RuleSet: [ { Id: 'global', Default: true } ] },
            [`${base}global/en.json`]: { DomainData: { Groups: [
                { OptanonGroupId: 'C0001' }, { OptanonGroupId: 'SEU21' },
            ] } },
        };
        const win = new JSDOM('<!DOCTYPE html><html><head><script>' +
            'window.fetch = async url => { const body = window.__files[url];' +
            ' return { ok: body !== undefined, json: async ( ) => body }; };' +
            '</' + 'script><script>' + unblock.replace(/<\/script/g, '<\\/script') +
            '</' + 'script><script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js" ' +
            `data-domain-script="${id}"></` + 'script></head><body></body></html>', {
            url: 'https://blog.it.playstation.com/', runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
            beforeParse: w => { w.__files = files; },
        }).window;
        await settle(20);
        assert.ok(win.OnetrustActiveGroups.split(',').includes('SEU21'));
    });

    // GTM adds their CCPA tag after the page is ready, and the tag reads
    // OnetrustActiveGroups as soon as it runs - which can be inside the
    // batched scan's 100ms. The observer is told first, so it goes in there.
    it('learns a CCPA tag added late before that tag can run', async ( ) => {
        const win = run(unblock);
        await settle();
        const tag = win.document.createElement('script');
        tag.setAttribute('ccpa-opt-out-ids', 'C0004');
        win.document.head.appendChild(tag);
        assert.match(win.OnetrustActiveGroups, /,C0004,/, 'reported until then');
        await Promise.resolve();
        assert.doesNotMatch(win.OnetrustActiveGroups, /,C0004,/);
        assert.match(win.OnetrustActiveGroups, /,C0003,/);
        assert.equal(win.OptanonActiveGroups, win.OnetrustActiveGroups);
    });

    it('lets every parked tag go, whatever its category', ( ) => {
        const doc = run(unblock, gated).document;
        for ( const id of [ 'nec', 'tgt', 'vs' ] ) {
            assert.equal(doc.getElementById(id).getAttribute('type'),
                'text/javascript', id);
        }
        assert.equal(doc.getElementById('emb').getAttribute('src'),
            'https://e.example/v');
        // Which is the whole difference from reject.
        const rejected = run(reject, gated).document;
        assert.equal(rejected.getElementById('tgt').getAttribute('type'),
            'text/plain');
        assert.equal(rejected.getElementById('emb').hasAttribute('src'), false);
    });

    it('honours an InsertScript call for any category', ( ) => {
        const win = run(unblock);
        win.OneTrust.InsertScript('https://i.example/t.js', 'body', undefined,
            undefined, 'C0004');
        assert.equal(
            Array.from(win.document.querySelectorAll('body script'), s => s.src)
                .join(','),
            'https://i.example/t.js'
        );
    });
});

/******************************************************************************/

// Sites park tags themselves rather than letting OtAutoBlock.js do it, with the
// categories in an attribute and the source in data-src or base64 in
// data-obfuscated-src. automobiles.honda.com is one.
describe('tags a site parked itself', ( ) => {
    const HIDDEN = 'aHR0cHM6Ly9jZG4uZXhhbXBsZS9tb25pdG9yaW5nLmpz';
    const page = '<html><head>' +
        '<script id="many" type="text/plain" class="my-optanon-managed" ' +
        'data-optanon-category="C0002,C0003,C0004" data-src="//dtm.example/l.js"></' + 'script>' +
        '<script id="obf" type="text/plain" class="my-optanon-managed" ' +
        'data-optanon-category="C0002" data-obfuscated-src="' + HIDDEN + '"></' + 'script>' +
        '<script id="nec" type="text/plain" class="my-optanon-managed" ' +
        'data-optanon-category="C0001">x</' + 'script>' +
        '<script id="mixed" type="text/plain" class="my-optanon-managed" ' +
        'data-optanon-category="C0001, C0004" data-src="//mixed.example/m.js"></' + 'script>' +
        '<script id="ot" type="text/plain" class="optanon-category-C0004" ' +
        'data-src="//ot.example/o.js"></' + 'script>' +
        '</head><body><p id="content">x</p></body></html>';
    const state = (win, id) => {
        const el = win.document.getElementById(id);
        if ( el.getAttribute('type') !== 'text/javascript' ) { return 'parked'; }
        return el.getAttribute('src') || 'inline';
    };

    it('frees them, moving the source across as their loader would', ( ) => {
        const win = run(unblock, page);
        assert.equal(state(win, 'many'), '//dtm.example/l.js');
        // base64, decoded the way their own loader decodes it
        assert.equal(state(win, 'obf'),
            'https://cdn.example/monitoring.js');
    });

    it('leaves them parked on a plain refusal, except a necessary one', ( ) => {
        const win = run(reject, page);
        assert.equal(state(win, 'many'), 'parked');
        assert.equal(state(win, 'obf'), 'parked');
        assert.equal(state(win, 'nec'), 'inline');
        // Every category named has to be consented: C0001 alone does not carry
        // a tag that also names C0004, however loose a site's own loader is.
        assert.equal(state(win, 'mixed'), 'parked');
    });

    // A src that runs as code, whichever way the copy gets it, leaves the tag
    // parked - under reject too, through C0001, which is always consented.
    it('leaves one parked whose source is a data: url, however it is carried', ( ) => {
        const code = 'data:text/javascript,window.pwned=1';
        const tag = (id, attrs) => '<script id="' + id + '" type="text/plain" ' +
            'class="my-optanon-managed" data-optanon-category="C0001" ' + attrs +
            '></' + 'script>';
        const html = '<html><head>' +
            tag('own', 'src="' + code + '"') +
            tag('moved', 'data-src="' + code + '"') +
            tag('hidden', 'data-obfuscated-src="' + Buffer.from(code).toString('base64') + '"') +
            tag('web', 'data-src="https://n.example/n.js"') +
            '</head><body></body></html>';
        const win = run(reject, html);
        for ( const id of [ 'own', 'moved', 'hidden' ] ) {
            assert.equal(state(win, id), 'parked', id);
        }
        assert.equal(state(win, 'web'), 'https://n.example/n.js');
    });

    it('reads the categories out of the attribute', ( ) => {
        const groups = (consentParams(run(reject, page)).get('groups') || '')
            .split(',');
        for ( const pair of [ 'C0002:0', 'C0003:0', 'C0004:0', 'C0001:1' ] ) {
            assert.ok(groups.includes(pair), pair);
        }
    });

    it('leaves a OneTrust-parked tag exactly where the SDK leaves it',
        ( ) => {
            const win = run(unblock, page);
            const el = win.document.getElementById('ot');
            assert.equal(el.getAttribute('type'), 'text/javascript');
            assert.equal(el.hasAttribute('src'), false);
            assert.equal(el.getAttribute('data-src'), '//ot.example/o.js');
        }
    );
});

/******************************************************************************/

// OtAutoBlock.js, the tenant script a site loads synchronously in <head> just
// before the stub. Read from a live tenant's copy (GitLab's, 2026-12) rather
// than guessed, and written again here from scratch - none of theirs is in
// this file. Its contract, which is all this stand-in keeps:
//
//   - a list of URLs from the tenant's own scan, each with its categories,
//     custom ids included (GitLab files a doubleclick tag under C0007-C0008);
//   - a tag may load only where EVERY one of its categories is in
//     window.OptanonActiveGroups, read live as each tag turns up - and not at
//     all where that global is not there yet;
//   - a script is parked at type="text/plain", an iframe, img or embed has
//     its src moved to data-src, and either way the categories go on as an
//     optanon-category-<ids> class;
//   - found by a MutationObserver on the document, and by createElement,
//     whose src and type setters and setAttribute it overrides per element;
//   - it never lets anything go itself. That is the SDK's job, so here it is
//     the resource's;
//   - data-ot-ignore exempts an element: its observer skips an added one,
//     and a marked one whose src changes, and its src and type setters let
//     one through. Read off five tenants' copies, 2026-12.
//
// GE Appliances' tenant lists www.google.com/recaptcha/api.js under C0004.
//
// The createElement half matters most: the resource revives a parked script
// by building a copy with createElement, so the copy goes through these same
// setters, and a category the resource has not reported parks it again.
const AUTOBLOCK = `(function() {
    var LIST = [
        [ 'https://ads.example/conversion/', [ 'C0007', 'C0008' ] ],
        [ 'https://t4.example/', [ 'C0004' ] ],
        [ 'https://embed.example/', [ 'C0003' ] ],
        [ 'https://perf.example/', [ 'C0002' ] ],
        [ 'https://www.google.com/recaptcha/api.js', [ 'C0004' ] ],
        [ 'https://challenges.cloudflare.com/', [ 'C0004' ] ],
        [ 'https://js.hcaptcha.com/', [ 'C0004' ] ],
        [ 'https://forms.example/', [ 'C0004' ] ]
    ];
    var categoriesOf = function(url) {
        url = String(url || '');
        for ( var i = 0; i < LIST.length; i++ ) {
            if ( url.indexOf(LIST[i][0]) === 0 ) { return LIST[i][1]; }
        }
        return null;
    };
    var allowed = function(ids) {
        var groups = window.OptanonActiveGroups;
        if ( typeof groups !== 'string' ) { return false; }
        return ids.every(function(id) {
            return groups.indexOf(',' + id + ',') !== -1;
        });
    };
    var marked = function(node) {
        return /optanon-category|ot-vscat/.test(node.getAttribute('class') || '');
    };
    var ignored = function(node) {
        return node.hasAttribute('data-ot-ignore');
    };
    var TAGS = [ 'script', 'iframe', 'img', 'embed' ];
    var park = function(node) {
        var ids = categoriesOf(node.getAttribute('src'));
        if ( ids === null ) { return; }
        if ( marked(node) === false ) {
            node.setAttribute('class', ('optanon-category-' + ids.join('-') +
                ' ' + (node.getAttribute('class') || '')).trim());
        }
        if ( allowed(ids) ) { return; }
        if ( node.tagName.toLowerCase() === 'script' ) {
            node.setAttribute('type', 'text/plain');
            return;
        }
        var src = node.getAttribute('src');
        node.removeAttribute('src');
        node.setAttribute('data-src', src);
    };
    new MutationObserver(function(records) {
        records.forEach(function(record) {
            Array.prototype.forEach.call(record.addedNodes, function(node) {
                if ( node.nodeType !== 1 ) { return; }
                if ( TAGS.indexOf(node.tagName.toLowerCase()) === -1 ) { return; }
                if ( marked(node) || ignored(node) ) { return; }
                park(node);
            });
            if ( record.attributeName !== 'src' ) { return; }
            if ( marked(record.target) && ignored(record.target) ) { return; }
            park(record.target);
        });
    }).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: [ 'src' ]
    });
    var create = document.createElement;
    document.createElement = function(name) {
        var node = create.apply(document, arguments);
        var tag = String(name).toLowerCase();
        if ( TAGS.indexOf(tag) === -1 ) { return node; }
        var set = node.setAttribute.bind(node);
        Object.defineProperties(node, {
            src: {
                get: function() { return node.getAttribute('src') || ''; },
                set: function(value) {
                    var ids = categoriesOf(value);
                    if ( ids === null || marked(node) || allowed(ids) || ignored(node) ) {
                        set('src', value);
                    } else if ( tag === 'script' ) {
                        set('type', 'text/plain');
                        set('src', value);
                    } else {
                        set('data-src', value);
                    }
                }
            },
            type: {
                get: function() { return node.getAttribute('type') || ''; },
                set: function(value) {
                    var ids = categoriesOf(node.getAttribute('src'));
                    set('type', ids === null || marked(node) || allowed(ids) || ignored(node)
                        ? value : 'text/plain');
                }
            }
        });
        node.setAttribute = function(attr, value) {
            if ( attr === 'src' || attr === 'type' ) {
                node[attr] = value;
                return;
            }
            set(attr, value);
        };
        return node;
    };
})();`;

describe('a site that loads OtAutoBlock.js', ( ) => {
    // Its <head> as OneTrust tells a tenant to write it, with the resource
    // where the stub's tag is; the tags in the body, after both. A custom
    // category, the standard ones, an embed, a script built by page code,
    // and one of the site's own the tenant never listed.
    const page = code => '<!doctype html><html><head>' +
        '<script>' + AUTOBLOCK + '</script>' +
        '<script>' + code + '</script>' +
        '</head><body>' +
        '<script id="ads" src="https://ads.example/conversion/1/"></script>' +
        // type first, as plenty of pages write it. The copy that revives it
        // sets type before src, so src meets the stand-in's setter while the
        // copy is still unmarked - and only a category already reported lets
        // it through. Above, type comes after class and resets it either way.
        '<script id="ads2" type="text/javascript"' +
        ' src="https://ads.example/conversion/2/"></script>' +
        '<script id="t4" src="https://t4.example/t.js"></script>' +
        '<iframe id="embed" src="https://embed.example/v/1"></iframe>' +
        '<script>var s = document.createElement("script"); s.id = "dyn";' +
        ' s.src = "https://perf.example/p.js"; document.body.appendChild(s);</script>' +
        '<script id="own" src="https://www.example.com/app.js"></script>' +
        // type first, as with ads2: the copy is marked by the time src
        // goes on only because it carries the exemption.
        '<script id="captcha" type="text/javascript" async' +
        ' src="https://www.google.com/recaptcha/api.js?render=explicit"></script>' +
        '<script id="hcaptcha" src="https://js.hcaptcha.com/1/api.js"></script>' +
        '<script id="mixed" src="https://forms.example/ReCaptcha.js"></script>' +
        // Listed, and captcha only in its query: not a captcha.
        '<script id="query" src="https://t4.example/t.js?from=captcha"></script>' +
        '<iframe id="widget" src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/turnstile/f/x"></iframe>' +
        '</body></html>';

    const load = async code => {
        const dom = new JSDOM(page(code), {
            url: 'https://www.example.com/',
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        await new Promise(resolve => {
            dom.window.addEventListener('load', resolve, { once: true });
        });
        // The resource's observer batches its pass on a 100ms timer.
        await settle(300);
        return dom;
    };

    const states = dom => {
        const doc = dom.window.document;
        const out = {};
        for ( const id of [ 'ads', 'ads2', 't4', 'embed', 'dyn', 'own', 'captcha', 'widget',
            'hcaptcha', 'mixed', 'query' ] ) {
            const node = doc.getElementById(id);
            if ( node === null ) { out[id] = 'gone'; continue; }
            const parked = node.getAttribute('type') === 'text/plain' ||
                (node.hasAttribute('src') === false && node.hasAttribute('data-src'));
            out[id] = parked ? 'parked' : 'live';
        }
        return out;
    };

    it('reject leaves parked everything it parked, as a real Reject does', async ( ) => {
        // Also the proof the stand-in parks at all: without it every tag
        // here is live, and the two tests below would prove nothing.
        const dom = await load(reject);
        try {
            assert.deepEqual(states(dom), {
                ads: 'parked', ads2: 'parked', t4: 'parked', embed: 'parked',
                dyn: 'parked', own: 'live', captcha: 'live', widget: 'live',
                hcaptcha: 'live', mixed: 'live', query: 'parked',
            });
            // Through the exemption, so it stays live: the copy in place
            // is the one with its source and the page's own attributes.
            const captcha = dom.window.document.getElementById('captcha');
            assert.equal(captcha.getAttribute('src'),
                'https://www.google.com/recaptcha/api.js?render=explicit');
            assert.equal(captcha.hasAttribute('async'), true);
            assert.equal(captcha.hasAttribute('data-ot-ignore'), true);
        } finally {
            dom.window.close();
        }
    });

    for ( const [ mode, code ] of [
        [ 'reject-unblock', ( ) => unblock ],
        [ 'accept', ( ) => accept ],
    ] ) {
        it(`${mode} lets every one of them go, a custom category included`, async ( ) => {
            // Closed whatever happens: a copy parked again is revived again,
            // every pass, and a window left open would hang the run.
            const dom = await load(code());
            try {
                assert.deepEqual(states(dom), {
                    ads: 'live', ads2: 'live', t4: 'live', embed: 'live',
                    dyn: 'live', own: 'live', captcha: 'live', widget: 'live',
                    hcaptcha: 'live', mixed: 'live', query: 'live',
                });
                // The copy that replaced the parked script is the one in
                // place, with its source.
                assert.equal(
                    dom.window.document.getElementById('ads').getAttribute('src'),
                    'https://ads.example/conversion/1/');
            } finally {
                dom.window.close();
            }
        });
    }

    // An inline script has no url of its own. Read as one, it would take
    // the page's, and on a page at /captcha/ every inline tag the site
    // parked would go under reject.
    it('reads no captcha off the page\'s own url for a tag without one', async ( ) => {
        const dom = new JSDOM('<!doctype html><html><head>' +
            '<script>' + reject + '</script></head><body>' +
            '<script id="inline" type="text/plain" class="optanon-category-C0004">window.ran = 1;</script>' +
            '</body></html>', {
            url: 'https://www.example.com/captcha/',
            runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        try {
            await new Promise(resolve => {
                dom.window.addEventListener('load', resolve, { once: true });
            });
            await settle(300);
            assert.equal(dom.window.ran, undefined);
            assert.equal(dom.window.document.getElementById('inline').getAttribute('type'), 'text/plain');
        } finally {
            dom.window.close();
        }
    });

    // It used to go to noopjs on every site, which let a reject through the
    // site's own list of trackers to hold back. Only uBO's lists stood in the
    // way, and they miss what is first-party or unlisted.
    it('is not neutered by the list', ( ) => {
        const active = filtersText.split('\n')
            .filter(line => line.startsWith('!') === false);
        assert.deepEqual(active.filter(line => /OtAutoBlock/i.test(line)), []);
    });
});

/******************************************************************************/

// Each of these is read off their own SDK, otSDKStub.js and otBannerSdk.js
// 202612.1.0, rather than off their documentation.
describe('onetrust, as their SDK does it', ( ) => {
    const page = body => `<!DOCTYPE html><html><head></head><body>${body}</body></html>`;

    // InsertHtml and InsertScript look the target up with getElementById.
    it('inserts markup into the element its id names', ( ) => {
        const win = run(accept, page('<div id="player"><i>old</i></div>'));
        let called = 0;
        win.OneTrust.InsertHtml('<iframe id="frame"></iframe>', 'player',
            ( ) => { called += 1; }, { deleteSelectorContent: true }, 'C0004');
        const target = win.document.getElementById('player');
        assert.equal(target.querySelector('i'), null, 'emptied first');
        // Theirs wraps the markup in a div of its own.
        assert.equal(target.children.length, 1);
        assert.equal(target.firstElementChild.tagName, 'DIV');
        assert.ok(target.firstElementChild.querySelector('#frame'));
        assert.equal(called, 1);
    });

    it('still shows, removes and calls back when the id names nothing', ( ) => {
        const win = run(accept, page('<div id="note" style="display:none"></div><p id="gone"></p>'));
        let called = 0;
        win.OneTrust.InsertHtml('<b>x</b>', 'missing', ( ) => { called += 1; }, {
            makeElementsVisible: [ 'note' ],
            deleteElements: [ 'gone' ],
        }, 'C0004');
        assert.equal(called, 1);
        assert.equal(win.document.getElementById('note').style.display, 'block');
        assert.equal(win.document.getElementById('gone'), null);
    });

    it('still refuses an id-named insert the category does not allow', ( ) => {
        const win = run(reject, page('<div id="player"></div>'));
        win.OneTrust.InsertHtml('<b>x</b>', 'player', undefined, undefined, 'C0004');
        assert.equal(win.document.getElementById('player').innerHTML, '');
    });

    it('shows and removes the elements the options name', ( ) => {
        const win = run(accept, page(
            '<div id="box" style="display:none;color:red"></div>' +
            '<div id="note" style="display:none"></div><p id="gone"></p>'));
        win.OneTrust.InsertHtml('<b>x</b>', 'box', undefined, {
            makeSelectorVisible: true,
            makeElementsVisible: [ 'note' ],
            deleteElements: [ 'gone' ],
        }, 'C0004');
        const doc = win.document;
        assert.equal(doc.getElementById('box').style.display, 'block');
        assert.equal(doc.getElementById('box').style.color, 'red');
        assert.equal(doc.getElementById('note').style.display, 'block');
        assert.equal(doc.getElementById('gone'), null);
    });

    it('puts a script into the element its id names, or head', ( ) => {
        const win = run(accept, page(
            '<div id="slot" style="display:none"><i>old</i></div>' +
            // Theirs means the element by "head", whatever has that id.
            '<div id="head"></div>'));
        win.OneTrust.InsertScript('https://s.example/a.js', 'slot', undefined,
            { deleteSelectorContent: true, makeSelectorVisible: true }, 'C0004');
        win.OneTrust.InsertScript('https://s.example/b.js', 'head', undefined,
            undefined, 'C0004');
        const slot = win.document.getElementById('slot');
        assert.equal(slot.querySelector('i'), null);
        assert.equal(slot.querySelector('script').src, 'https://s.example/a.js');
        assert.equal(slot.style.display, 'block');
        assert.equal(win.document.head.querySelector('script').src,
            'https://s.example/b.js');
        assert.equal(win.document.getElementById('head').children.length, 0);
    });

    it('never takes a bare word for a tag name', ( ) => {
        const win = run(accept, page(
            '<main id="m"><i>keep</i></main><header id="h"></header>' +
            '<section id="s" style="display:none"></section>'));
        const doc = win.document;
        win.OneTrust.InsertHtml('<b id="lost">x</b>', 'section', undefined,
            { deleteSelectorContent: true }, 'C0004');
        win.OneTrust.InsertScript('https://s.example/c.js', 'main', undefined, {
            deleteSelectorContent: true,
            // Names, not selectors: theirs finds neither "header" nor "#h".
            deleteElements: [ 'header', '#h' ],
            makeElementsVisible: [ 'section', '#s' ],
        }, 'C0004');
        assert.equal(doc.getElementById('lost'), null, 'no #section, nothing in');
        assert.ok(doc.querySelector('#m i'), '<main> left alone');
        assert.ok(doc.getElementById('h'), '<header> left alone');
        assert.equal(doc.getElementById('s').style.display, 'none');
        // The script still goes in, at the end of body.
        assert.equal(doc.body.lastElementChild.src, 'https://s.example/c.js');
    });

    it('never empties or shows head or body for a script', ( ) => {
        const win = run(accept, page('<p id="keep">x</p>' +
            '<div id="body" style="display:none"><i>x</i></div>'));
        win.document.body.style.display = 'none';
        win.OneTrust.InsertScript('https://s.example/d.js', 'body', undefined,
            { deleteSelectorContent: true, makeSelectorVisible: true }, 'C0004');
        const doc = win.document;
        assert.ok(doc.getElementById('keep'));
        assert.equal(doc.body.style.display, 'none');
        assert.equal(doc.body.lastElementChild.src, 'https://s.example/d.js');
        // What theirs does with an element whose id is "body": empties it,
        // by id, and leaves it hidden, as only a named target is shown.
        assert.equal(doc.getElementById('body').children.length, 0);
        assert.equal(doc.getElementById('body').style.display, 'none');
    });

    // Their stub fires it on a return visit, before OptanonWrapper runs.
    const loadTimeEvents = async code => {
        const seen = [];
        const win = run(code, fixture, w => {
            w.addEventListener('consent.onetrust', ev => {
                seen.push('event:' + ev.detail.join('|'));
            });
            w.OptanonWrapper = ( ) => { seen.push('wrapper'); };
        });
        let viaApi = 0;
        win.OneTrust.OnConsentChanged(( ) => { viaApi += 1; });
        await settle(100);
        return { seen, viaApi };
    };

    it('fires consent.onetrust once on load, before the wrapper', async ( ) => {
        const refused = await loadTimeEvents(reject);
        assert.deepEqual(refused.seen, [ 'event:C0001', 'wrapper' ]);
        const granted = await loadTimeEvents(accept);
        assert.equal(granted.seen.length, 2);
        assert.match(granted.seen[0], /^event:C0001\|C0002\|/);
        assert.equal(granted.seen[1], 'wrapper');
    });

    it('keeps the load-time event from OnConsentChanged listeners', async ( ) => {
        assert.equal((await loadTimeEvents(reject)).viaApi, 0);
        assert.equal((await loadTimeEvents(accept)).viaApi, 0);
        // A later change still reaches them, as theirs would.
        const win = run(reject);
        let heard = 0;
        win.OneTrust.OnConsentChanged(( ) => { heard += 1; });
        await settle(100);
        win.dispatchEvent(new win.CustomEvent('consent.onetrust', { detail: [] }));
        assert.equal(heard, 1);
    });

    it('lets the page remove what it handed OnConsentChanged', async ( ) => {
        const win = run(reject);
        let heard = 0;
        const callback = ( ) => { heard += 1; };
        win.OneTrust.OnConsentChanged(callback);
        await settle(100);
        win.removeEventListener('consent.onetrust', callback);
        // And one handed over after load, which is added straight away. Its
        // source differs, since theirs drops a callback whose text it has seen.
        const later = ( ) => { heard += 10; };
        win.OneTrust.OnConsentChanged(later);
        win.removeEventListener('consent.onetrust', later);
        win.dispatchEvent(new win.CustomEvent('consent.onetrust', { detail: [] }));
        assert.equal(heard, 0);
    });

    it('fires it once in reject-unblock too, after the wrapper', async ( ) => {
        const { seen } = await loadTimeEvents(unblock);
        assert.equal(seen.length, 2);
        assert.equal(seen[0], 'wrapper');
        assert.match(seen[1], /^event:C0001\|C0002\|/);
    });

    const stubTag = attributes =>
        `<!DOCTYPE html><html><head><script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js${attributes}></script></head><body></body></html>`;

    it('pushes into the data layer the stub tag names', async ( ) => {
        const win = run(reject, stubTag('" data-dLayer-name="otLayer"'));
        await settle(100);
        assert.equal(win.dataLayer, undefined);
        assert.deepEqual(Array.from(win.otLayer, e => e.event),
            [ 'OneTrustLoaded', 'OptanonLoaded', 'OneTrustGroupsUpdated',
                'OneTrustLoaded', 'OptanonLoaded' ]);
    });

    it('takes the name from the stub src as well', async ( ) => {
        const win = run(reject, stubTag('?data-dLayer-name=srcLayer"'));
        await settle(100);
        assert.equal(win.dataLayer, undefined);
        assert.equal(win.srcLayer.length, 5);
    });

    it('pushes nothing where the stub tag says to ignore it', async ( ) => {
        for ( const value of [ '', 'true' ] ) {
            const win = run(reject, stubTag(`" data-dLayer-ignore="${value}"`),
                w => { w.dataLayer = []; });
            await settle(100);
            assert.equal(win.dataLayer.length, 0, JSON.stringify(value));
        }
        const kept = run(reject, stubTag('" data-dLayer-ignore="false"'));
        await settle(100);
        assert.equal(kept.dataLayer.length, 5);
    });

    it('tells analytics.js to stay off for a refused group', ( ) => {
        const refused = run(reject);
        refused.OneTrust.BlockGoogleAnalytics('UA-1', 'C0002');
        refused.OneTrust.BlockGoogleAnalytics('UA-2', 'C0001');
        assert.equal(refused['ga-disable-UA-1'], true);
        assert.equal(refused['ga-disable-UA-2'], false);
        const granted = run(accept);
        granted.OneTrust.BlockGoogleAnalytics('UA-1', 'C0002');
        assert.equal(granted['ga-disable-UA-1'], false);
        // A call naming no group is refused, whatever was consented.
        for ( const code of [ accept, unblock ] ) {
            const win = run(code);
            win.OneTrust.BlockGoogleAnalytics('UA-3');
            assert.equal(win['ga-disable-UA-3'], true);
        }
        // reject-unblock answers from what is stored, which is a refusal.
        const unblocked = run(unblock);
        unblocked.OneTrust.BlockGoogleAnalytics('UA-4', 'C0002');
        unblocked.OneTrust.BlockGoogleAnalytics('UA-5', 'C0001');
        assert.equal(unblocked['ga-disable-UA-4'], true);
        assert.equal(unblocked['ga-disable-UA-5'], false);
    });

    it('falls back to the vendor list current when last measured', ( ) => {
        const win = run(reject);
        let data;
        win.__tcfapi('ping', 2, value => { data = value; });
        assert.equal(data.gvlVersion, 191);
    });
});

/******************************************************************************/

// Their banner SDK's updateGCMTags: gtag('consent', 'update', ...) where the
// tenant has Consent Mode on, never a default. The page's own default is the
// sign it does. The resource inline in <head>, as at document_start, the
// page's gtag snippet after it.
describe('onetrust, Google Consent Mode', ( ) => {
    const page = (code, { snippet = true, gtag = true, tag = '', command = 'default' } = {}) => {
        // Their tag, carrying the data-dLayer settings, typed so jsdom does
        // not fetch it; the resource run where it stands.
        const head = '<script type="text/plain"' +
            ' src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js"' +
            ' data-domain-script="x"' + tag + '></script>' +
            '<script>' + code + '</script>';
        const gtm = !snippet ? '' : '<script>window.dataLayer = window.dataLayer || [];' +
            (gtag
                ? ' window.__calls = []; function gtag(){ window.__calls.push(Array.from(arguments)); dataLayer.push(arguments); }'
                : ' (function(){ dataLayer.push(arguments); })') +
            (gtag ? ' gtag("consent", "' + command + '", { ad_storage: "denied", analytics_storage: "granted" });' : '("consent", "' + command + '", { ad_storage: "granted" });') +
            '</script>';
        const dom = new JSDOM('<!doctype html><html><head>' + head + gtm +
            '</head><body><p>x</p></body></html>', {
            runScripts: 'dangerously', url: 'https://www.example.com/',
            virtualConsole: new VirtualConsole(),
        });
        return new Promise(resolve => setTimeout(( ) => resolve(dom.window), 60));
    };
    const updates = w => Array.from(w.dataLayer || [])
        .filter(e => e && e[0] === 'consent' && e[1] === 'update');
    const DENIED = {
        ad_storage: 'denied', analytics_storage: 'denied',
        functionality_storage: 'denied', personalization_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied',
    };

    it('updates the page\'s consent mode with the refusal, through its gtag', async ( ) => {
        for ( const code of [ reject, unblock ] ) {
            const w = await page(code);
            const calls = w.__calls.filter(c => c[1] === 'update');
            assert.equal(calls.length, 1);
            assert.deepEqual(JSON.parse(JSON.stringify(calls[0][2])), DENIED);
            // Left to the tenant's own mapping, which is never refused.
            assert.equal('security_storage' in calls[0][2], false);
        }
    });

    it('updates it granted under accept', async ( ) => {
        const w = await page(accept);
        const calls = w.__calls.filter(c => c[1] === 'update');
        assert.equal(calls.length, 1);
        for ( const key of Object.keys(DENIED) ) {
            assert.equal(calls[0][2][key], 'granted', key);
        }
    });

    it('pushes it as gtag does where the page has no gtag', async ( ) => {
        const w = await page(reject, { gtag: false });
        assert.equal(typeof w.gtag, 'undefined', 'no gtag of its own put on the page');
        const found = updates(w);
        assert.equal(found.length, 1);
        // An arguments object, which is what Google's tag reads - not an array.
        assert.equal(Array.isArray(found[0]), false);
        assert.equal(Object.prototype.toString.call(found[0]), '[object Arguments]');
        assert.equal(found[0][2].ad_storage, 'denied');
    });

    it('sends nothing where the page has no consent default', async ( ) => {
        const w = await page(reject, { snippet: false });
        assert.ok(w.OneTrust, 'the resource ran');
        assert.equal(updates(w).length, 0);
        // A consent command that is not a default is not the sign either:
        // the one update there is the page's own.
        const own = await page(reject, { command: 'update' });
        assert.ok(own.OneTrust, 'the resource ran');
        assert.equal(own.__calls.filter(c => c[1] === 'update').length, 1);
    });

    it('follows their data-dLayer settings', async ( ) => {
        const ignored = await page(reject, { tag: ' data-dLayer-ignore="true"' });
        assert.ok(ignored.OneTrust, 'the resource ran');
        assert.equal(ignored.__calls.filter(c => c[1] === 'update').length, 0);
        // Named elsewhere: the page's default is not in that layer.
        const named = await page(reject, { tag: ' data-dLayer-name="otLayer"' });
        assert.ok(named.otLayer, 'their events went to the named layer');
        assert.equal(named.__calls.filter(c => c[1] === 'update').length, 0);
    });
});

/******************************************************************************/

// Served in place of their standalone tcf.stub.js or gpp.stub.js, which sit
// above otSDKStub.js, the resource is a stub and leaves the install to the
// otSDKStub.js tag - whose rule may be a site's override, and whose tag
// carries the data-dLayer settings. Each tag here is the resource inline in
// <head>, as at document_start, its src put on as it starts: a redirected
// tag keeps the src it was asked for.
describe('onetrust, served for their tcf.stub.js or gpp.stub.js', ( ) => {
    const TCF_STUB = 'https://cdn.cookielaw.org/consent/tcf.stub.js';
    const GPP_STUB = 'https://cdn.cookielaw.org/scripttemplates/gpp.stub.js';
    const SDK_STUB = 'https://cdn.cookielaw.org/scripttemplates/otSDKStub.js';
    const served = (src, code, attrs = '') => '<script' + attrs + '>' +
        'document.currentScript.setAttribute("src", ' + JSON.stringify(src) + ');' +
        code + '</script>';
    const page = (head, body = '') => {
        const said = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', m => { if ( /consent-rr/.test(m) ) { said.push(m); } });
        const dom = new JSDOM('<!doctype html><html><head>' + head +
            '</head><body>' + body + '</body></html>', {
            runScripts: 'dangerously', url: 'https://www.example.com/',
            virtualConsole,
        });
        return { w: dom.window, said };
    };
    const later = ms => new Promise(r => setTimeout(r, ms));
    // A call made between the two tags, parked on whatever __tcfapi or __gpp
    // is there by then.
    const between = '<script>window.__got = {};' +
        '__tcfapi("getTCData", 2, function(d){ __got.tcf = d.cmpStatus; });' +
        '__gpp("getField", function(v){ __got.gpp = v; }, "usnat.SaleOptOut");' +
        '__got.early = typeof window.OneTrust;</script>';

    it('leaves the install, and a site\'s override, to the otSDKStub.js tag', async ( ) => {
        const { w, said } = await (async ( ) => {
            const p = page(served(TCF_STUB, reject) + served(GPP_STUB, reject) +
                between + served(SDK_STUB, unblock));
            await later(50);
            return p;
        })();
        assert.equal(said.length, 1, said.join(' | '));
        assert.match(said[0], /onetrust-reject-unblock /);
        assert.equal(w.OneTrust.consentRR.mode, 'reject-unblock');
        assert.match(w.OnetrustActiveGroups, /C0004/);
        // Held until then, and answered by the layers that went in.
        assert.equal(w.__got.early, 'undefined');
        assert.equal(w.__got.tcf, 'loaded');
        assert.equal(w.__got.gpp, 1);
    });

    it('reads the data-dLayer settings off the otSDKStub.js tag', async ( ) => {
        const { w } = page(served(TCF_STUB, reject) +
            served(SDK_STUB, reject, ' data-dLayer-name="otLayer"'));
        await later(50);
        assert.ok(Array.isArray(w.otLayer));
        assert.ok(w.otLayer.some(e => e.event === 'OneTrustLoaded'));
        assert.equal(w.dataLayer, undefined);
    });

    it('installs itself where no otSDKStub.js tag comes', async ( ) => {
        const { w, said } = page(served(TCF_STUB, reject) + served(GPP_STUB, reject) +
            between, '<p>x</p>');
        await later(50);
        assert.equal(w.__got.early, 'undefined');
        assert.equal(said.length, 1, said.join(' | '));
        assert.match(said[0], /onetrust-reject /);
        assert.equal(w.OneTrust.consentRR.mode, 'reject');
        assert.equal(w.__got.tcf, 'loaded');
        assert.equal(w.__got.gpp, 1);
        assert.match(cookies(w).get('OptanonConsent') || '', /C0004%3A0/);
    });

    // Their otSDKStub.js, reduced to what it does with the two APIs: it
    // keeps a __tcfapi already there, parks what it is asked on that one's
    // .a, and adds its TCF frame and relay; where a __gpp is there already
    // it puts up nothing for GPP at all.
    const THEIRS = 'window.otStubData = { gtmUpdated: false };' +
        'if ( window.__tcfapi === undefined ) { window.__tcfapi = function(){}; }' +
        'window.__tcfapi("getVendorList", 2, function(){});' +
        'if ( typeof window.__gpp !== "function" ) { window.__gpp = function(){}; }';

    // Their otSDKStub.js ran - an exception for the site in another list.
    // Nothing is installed over their OneTrust: what was asked stays parked
    // where their modules take it from, and GPP's frame is there for them.
    it('leaves their real stub to it, where that ran instead', async ( ) => {
        const { w, said } = page(served(TCF_STUB, reject) + served(GPP_STUB, reject) +
            '<script>__tcfapi("getTCData", 2, function(){});</script>' +
            '<script type="text/plain" src="' + SDK_STUB + '"></script>' +
            '<script>' + THEIRS + '</script>');
        await later(50);
        assert.equal(said.length, 0);
        assert.equal(w.OneTrust, undefined);
        // Where their otTCF.js takes it from: __tcfapi() hands the queue back.
        assert.deepEqual(Array.from(w.__tcfapi()).map(c => c[0]),
            [ 'getTCData', 'getVendorList' ]);
        assert.equal(w.document.querySelectorAll('iframe[name="__gppLocator"]').length, 1);
    });

    // An async otSDKStub.js tag, still loading when the page is parsed, is
    // waited for: its rule is the one that counts. Served for real, late,
    // with a slower script holding the page's load back, as a browser's
    // load waits on every one: what the tag's own load or error settles is
    // settled before that.
    const SLOW = 'https://www.example.com/slow.js';
    const asyncPage = code => {
        const said = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', m => { if ( /consent-rr/.test(m) ) { said.push(m); } });
        // Nothing reaches the network: both scripts are answered here, late.
        const late = requestInterceptor(request => new Promise(resolve => {
            const slow = request.url === SLOW;
            setTimeout(( ) => {
                resolve(slow || code !== null && request.url === SDK_STUB
                    ? new Response(slow ? '' : code, {
                        headers: { 'Content-Type': 'application/javascript' },
                    })
                    : new Response('', { status: 404 }));
            }, slow ? 500 : 120);
        }));
        const dom = new JSDOM('<!doctype html><html><head>' +
            served(TCF_STUB, reject) +
            '<script async src="' + SDK_STUB + '"></script>' +
            '<script async src="' + SLOW + '"></script>' +
            '</head><body><p>x</p></body></html>', {
            runScripts: 'dangerously', url: 'https://www.example.com/',
            resources: { interceptors: [ late ] }, virtualConsole,
        });
        return { w: dom.window, said };
    };

    it('waits for an otSDKStub.js tag still loading', async ( ) => {
        const { w, said } = asyncPage(accept);
        await later(60);
        assert.equal(w.document.readyState === 'loading', false, 'parsed');
        assert.equal(said.length, 0);
        assert.equal(w.OneTrust, undefined);
        await later(200);
        assert.equal(said.length, 1, said.join(' | '));
        assert.equal(w.OneTrust.consentRR.mode, 'accept');
        await later(450);
        assert.equal(w.document.readyState, 'complete');
        assert.equal(said.length, 1);
    });

    it('installs once the otSDKStub.js tag fails to load, not at the page\'s load', async ( ) => {
        const { w, said } = asyncPage(null);
        await later(60);
        assert.equal(said.length, 0);
        await later(200);
        assert.notEqual(w.document.readyState, 'complete');
        assert.equal(said.length, 1, said.join(' | '));
        assert.equal(w.OneTrust.consentRR.mode, 'reject');
    });

    // Another list's noopjs, say: it loads, and has put nothing in place.
    it('installs as an otSDKStub.js tag that ran empty loads, not at the page\'s load', async ( ) => {
        const { w, said } = asyncPage('');
        await later(60);
        assert.equal(said.length, 0);
        await later(200);
        assert.notEqual(w.document.readyState, 'complete');
        assert.equal(said.length, 1, said.join(' | '));
        assert.equal(w.OneTrust.consentRR.mode, 'reject');
    });

    it('leaves their real stub to it, where that loads late', async ( ) => {
        const { w, said } = asyncPage(THEIRS);
        await later(260);
        assert.notEqual(w.document.readyState, 'complete');
        await later(450);
        assert.equal(w.document.readyState, 'complete');
        assert.equal(said.length, 0);
        assert.equal(w.OneTrust, undefined);
        assert.deepEqual(Array.from(w.__tcfapi()).map(c => c[0]), [ 'getVendorList' ]);
    });

    // A vendor framed before the install finds the frame, and the relay
    // answers: a ping at once, as a stub, the rest once the install is in.
    // After that, one reply per call.
    it('answers framed GPP calls from the stub, then once from the install', async ( ) => {
        const post = '<script>window.__replies = [];' +
            'window.__post = function(call){' +
            '  var e = new MessageEvent("message", { data: { __gppCall: call }, origin: "https://vendor.example" });' +
            '  Object.defineProperty(e, "source", { value: { postMessage: function(r){ __replies.push(r.__gppReturn); } } });' +
            '  window.dispatchEvent(e); };' +
            '__post({ command: "ping", callId: "p1" });' +
            '__post({ command: "getField", callId: "p2", parameter: "usnat.SaleOptOut" });' +
            '__frames = document.querySelectorAll("iframe[name=__gppLocator]").length;' +
            '</script>';
        const { w } = page(served(GPP_STUB, reject) + post, '<p>x</p>');
        assert.equal(w.__frames, 1);
        assert.equal(w.__replies.length, 1);
        assert.equal(w.__replies[0].returnValue.cmpStatus, 'stub');
        await later(50);
        assert.deepEqual(Array.from(w.__replies, r => r.callId), [ 'p1', 'p2' ]);
        assert.equal(w.__replies[1].returnValue, 1);
        w.__post({ command: 'ping', callId: 'p3' });
        assert.deepEqual(Array.from(w.__replies, r => r.callId), [ 'p1', 'p2', 'p3' ]);
        assert.equal(w.__replies[2].returnValue.cmpStatus, 'loaded');
        assert.equal(w.document.querySelectorAll('iframe[name="__gppLocator"]').length, 1);
    });

    // An otSDKStub.js tag already done before the page was parsed, having
    // installed nothing - another list sent it to noopjs - leaves only the
    // page's load to wait for.
    it('installs at the page\'s load where the otSDKStub.js tag ran empty', async ( ) => {
        const said = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', m => { if ( /consent-rr/.test(m) ) { said.push(m); } });
        const empty = requestInterceptor(( ) => new Response('', {
            headers: { 'Content-Type': 'application/javascript' },
        }));
        const dom = new JSDOM('<!doctype html><html><head>' +
            served(TCF_STUB, reject) + '<script src="' + SDK_STUB + '"></script>' +
            '</head><body><p>x</p></body></html>', {
            runScripts: 'dangerously', url: 'https://www.example.com/',
            resources: { interceptors: [ empty ] }, virtualConsole,
        });
        await later(100);
        assert.equal(dom.window.document.readyState, 'complete');
        assert.equal(said.length, 1, said.join(' | '));
        assert.equal(dom.window.OneTrust.consentRR.mode, 'reject');
    });

    // A stub tag a tag manager adds once the page has loaded, beside an
    // otSDKStub.js tag that never ran: nothing is left to wait for.
    it('installs at once where the page has already loaded', async ( ) => {
        const { w, said } = page('', '<script type="text/plain" src="' + SDK_STUB + '"></script>');
        await later(30);
        assert.equal(w.document.readyState, 'complete');
        const tag = w.document.createElement('script');
        tag.textContent = 'document.currentScript.setAttribute("src", ' +
            JSON.stringify(TCF_STUB) + ');' + reject;
        w.document.head.appendChild(tag);
        assert.equal(said.length, 1, said.join(' | '));
        assert.equal(w.OneTrust.consentRR.mode, 'reject');
    });

    it('stands aside where the otSDKStub.js tag came first', async ( ) => {
        const { w, said } = page(served(SDK_STUB, unblock) + served(TCF_STUB, reject));
        await later(50);
        assert.equal(said.length, 1);
        assert.equal(w.OneTrust.consentRR.mode, 'reject-unblock');
    });

    it('installs at once where it is not a stub\'s - injected, or otSDKStub.js', async ( ) => {
        const { w, said } = page('<script>' + reject + '</script>' + between);
        assert.equal(w.__got.early, 'object');
        assert.equal(said.length, 1);
    });
});

/******************************************************************************/

// A captcha is released whatever its category, by its url - a web address's
// url only: javascript:x//captcha names one in its path, and a visitor's post
// can carry it.
describe('a captcha, by a web address only', ( ) => {
    it('frees a parked captcha frame, and not a javascript: one', async ( ) => {
        const w = run(reject, '<html><body>' +
            '<iframe id="cap" class="optanon-category-C0004"' +
            ' data-src="https://challenges.cloudflare.com/turnstile/x"></iframe>' +
            '<iframe id="js" class="optanon-category-C0004"' +
            ' data-src="javascript:alert(1)//captcha"></iframe>' +
            '<iframe id="http" class="optanon-category-C0004"' +
            ' data-src="http://www.google.com/recaptcha/api2/anchor"></iframe>' +
            '</body></html>');
        await settle(150);
        assert.equal(w.document.getElementById('cap').getAttribute('src'),
            'https://challenges.cloudflare.com/turnstile/x');
        assert.equal(w.document.getElementById('js').hasAttribute('src'), false);
        assert.equal(w.document.getElementById('http').getAttribute('src'),
            'http://www.google.com/recaptcha/api2/anchor', 'http is a web address');
    });
});
