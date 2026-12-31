/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    WebToffee's GDPR Cookie Consent for WordPress - the version with
    categories, an api and real script blocking. The legacy single-file version
    is a separate family here.

    Their script ships unminified, so this family had the same oracle the
    CookieConsent one did: their own public/js/cookie-law-info-public.js 2.5.3
    was loaded into the same page as the resource, given the same Cli_Data and
    cli_cookiebar_settings, and their reject button pressed. For a fresh
    visitor all three of their records came out byte for byte identical to
    what this writes; the values pinned below are those bytes.

*/

import { strict as assert } from 'node:assert';
import { before, describe, it } from 'node:test';
import {
    cookies, cookiesInJar, filtersText, loadResources, runDom, settle,
    versions,
} from './helpers.mjs';

const URL_PAGE = 'https://www.cbu.edu/page';
const SRC = 'https://www.cbu.edu/wp-content/plugins/' +
    'webtoffee-gdpr-cookie-consent/public/js/cookie-law-info-public.js?ver=2.5.3';

// Their own markup, as a page carries it: printed by PHP, not built by the
// script.
const BAR = '<div id="cookie-law-info-bar" data-nosnippet="true">' +
    '<div class="cli-bar-container"><span>We use cookies.</span>' +
    '<a id="wt-cli-accept-all-btn" class="wt-cli-accept-all-btn">Accept All</a>' +
    '<a class="cookie_action_close_header_reject">Reject</a></div></div>' +
    '<div id="cookie-law-info-again"><span>Manage consent</span></div>' +
    '<div id="cliSettingsPopup" class="cli-modal">' +
    '<input type="checkbox" class="cli-user-preference-checkbox"' +
    ' data-id="checkbox-necessary" checked disabled>' +
    '<input type="checkbox" class="cli-user-preference-checkbox"' +
    ' data-id="checkbox-analytics">' +
    '<input type="checkbox" class="cli-user-preference-checkbox"' +
    ' data-id="checkbox-advertisement">' +
    '</div><div class="cli-modal-backdrop cli-fade"></div>';

const PARKED = '<script id="ga" data-cli-class="cli-blocker-script"' +
    ' type="text/plain" data-cli-script-type="analytics"' +
    ' data-cli-src="https://a.example/ga.js" data-keep="yes"></script>' +
    '<iframe id="yt" data-cli-class="cli-blocker-script"' +
    ' data-cli-src="https://www.youtube.com/embed/x"></iframe>';

const PAGE = '<!doctype html><html lang="en"><head>' +
    '<script src="' + SRC + '"></script>' +
    '</head><body>' + BAR + PARKED + '<p id="content">x</p></body></html>';

// Their own Cli_Data, off a live page.
const CLI_DATA = {
    nn_cookie_ids: [
        'cookielawinfo-checkbox-analytics',
        'cookielawinfo-checkbox-advertisement',
    ],
    cookielist: [], non_necessary_cookies: {},
    ccpaEnabled: '', ccpaRegionBased: '', ccpaBarEnabled: '', ccpaType: 'gdpr',
    strictlyEnabled: [ 'necessary', 'obligatoire' ],
    ajax_url: 'https://www.cbu.edu/wp-admin/admin-ajax.php',
    current_lang: 'en', consentVersion: '1', cookieDomain: '',
    secure_cookies: '', triggerDomRefresh: '', geoIP: 'disabled',
    eu_countries: [], privacy_length: '250',
};

let reject;
let unblock;

before(async ( ) => {
    const resources = await loadResources();
    reject = resources.get('webtoffee-reject.js');
    unblock = resources.get('webtoffee-reject-unblock.js');
});

const boot = (which, options = {}) => runDom(
    which, options.url || URL_PAGE, options.html || PAGE,
    w => {
        w.__events = [];
        w.document.addEventListener('cli_consent_update', event => {
            w.__events.push(event.detail);
        });
        // Listening at the window too, so a dispatch at the wrong target
        // cannot pass unnoticed.
        w.__atWindow = [];
        w.addEventListener('cli_consent_update', ( ) => {
            w.__atWindow.push(1);
        });
        w.eval('window.Cli_Data = ' + JSON.stringify(
            Object.assign({}, CLI_DATA, options.data || {})
        ) + ';');
        if ( options.consts !== undefined ) { w.eval(options.consts); }
        if ( typeof options.before === 'function' ) { options.before(w); }
    }
);

const win = (which, options = {}) => boot(which, options).window;

const decode = w => {
    const raw = cookies(w).get('CookieLawInfoConsent');
    if ( raw === undefined ) { return null; }
    return JSON.parse(w.atob(raw));
};

// jsdom here fetches nothing, so a released copy never loads or fails; a
// browser always says one or the other, and their sequence - and this one -
// goes on to the next script only then. This says it, for every copy out.
const loadReleased = async w => {
    for ( let round = 0; round < 10; round++ ) {
        const copies = Array.from(w.document.querySelectorAll(
            'script[type="text/javascript"][src]'));
        const fresh = copies.filter(el => el.__loaded !== true);
        if ( fresh.length === 0 ) { return; }
        for ( const el of fresh ) {
            el.__loaded = true;
            el.dispatchEvent(new w.Event('load'));
        }
        await settle(5);
    }
};

const lines = w => {
    const out = [];
    w.console.info = line => { out.push(String(line)); };
    return out;
};

/******************************************************************************/

describe('webtoffee-reject', ( ) => {
    // The bytes their own reject button leaves behind for a fresh visitor.
    it('writes the three records their reject writes', ( ) => {
        const w = win(reject);
        const held = cookies(w);
        assert.equal(held.get('viewed_cookie_policy'), 'no');
        assert.equal(
            held.get('cli_user_preference'),
            'en-cli-no-checkbox-necessary-yes-checkbox-analytics-no' +
            '-checkbox-advertisement-no'
        );
        assert.deepEqual(decode(w), {
            ver: '1',
            necessary: 'true',
            analytics: 'false',
            advertisement: 'false',
        });
    });

    // Their reject erases the non-necessary category cookies rather than
    // setting them to no, and their load leaves the necessary one as yes.
    it('erases their non-necessary category cookies', ( ) => {
        const w = win(reject, {
            before: ww => {
                for ( const name of [
                    'cookielawinfo-checkbox-necessary',
                    'cookielawinfo-checkbox-analytics',
                    'cookielawinfo-checkbox-advertisement',
                ] ) {
                    ww.document.cookie = name + '=yes; path=/';
                }
            },
        });
        const held = cookies(w);
        assert.equal(held.get('cookielawinfo-checkbox-necessary'), 'yes');
        assert.equal(held.get('cookielawinfo-checkbox-analytics'), undefined);
        assert.equal(
            held.get('cookielawinfo-checkbox-advertisement'), undefined
        );
        assert.equal(w.webToffeeRR.state().erased, 2);
    });

    it('writes the necessary one where the page had none', ( ) => {
        const w = win(reject);
        assert.equal(
            cookies(w).get('cookielawinfo-checkbox-necessary'), 'yes'
        );
    });

    it('writes them with their own attributes', ( ) => {
        const dom = boot(reject);
        const [ cookie ] = cookiesInJar(dom, URL_PAGE, 'viewed_cookie_policy');
        assert.equal(cookie.path, '/');
        assert.equal(cookie.secure, false, 'their secure_cookies is off here');
        const days = (cookie.expires.getTime() - Date.now()) / 864e5;
        assert.ok(days > 363 && days < 366, 'their 365, got ' + days);
    });

    it('takes their secure and their domain from Cli_Data', ( ) => {
        const dom = boot(reject, {
            url: 'https://www.cbu.edu/page',
            data: { secure_cookies: true, cookieDomain: '.cbu.edu' },
        });
        const [ cookie ] = cookiesInJar(
            dom, 'https://www.cbu.edu/page', 'viewed_cookie_policy'
        );
        assert.equal(cookie.secure, true);
        assert.equal(cookie.domain, 'cbu.edu');
    });

    // Their four consts are the page's to set.
    it('honours the cookie names their page declares', ( ) => {
        const w = win(reject, {
            consts: 'window.CLI_ACCEPT_COOKIE_NAME = "my_policy";' +
                ' window.CLI_PREFERNCE_COOKIE = "MyConsent";' +
                ' window.CLI_ACCEPT_COOKIE_EXPIRE = 30;',
        });
        const held = cookies(w);
        assert.equal(held.get('my_policy'), 'no');
        assert.ok(held.get('MyConsent'));
        assert.equal(held.get('viewed_cookie_policy'), undefined);
    });

    it('takes their categories from the checkboxes', ( ) => {
        const w = win(reject);
        assert.deepEqual(
            Array.from(w.webToffeeRR.state().categories),
            [ 'necessary', 'analytics', 'advertisement' ]
        );
    });

    // Their own disableAllCookies unticks every box whose slug is not in
    // Cli_Data.strictlyEnabled, so that list - not the disabled attribute -
    // is which category is theirs to keep. A translated site names it in its
    // own language.
    it('reads their strictlyEnabled, not the disabled attribute', ( ) => {
        const html = PAGE
            .replace(
                '<input type="checkbox" class="cli-user-preference-checkbox"' +
                ' data-id="checkbox-necessary" checked disabled>',
                '<input type="checkbox" class="cli-user-preference-checkbox"' +
                ' data-id="checkbox-obligatoire" checked>'
            );
        const w = win(reject, { html });
        const held = cookies(w);
        assert.equal(held.get('cookielawinfo-checkbox-obligatoire'), 'yes');
        assert.equal(decode(w).obligatoire, 'true');
        assert.match(
            held.get('cli_user_preference'), /checkbox-obligatoire-yes/
        );
        assert.deepEqual(
            Array.from(w.CLI.allowedCategories), [ 'obligatoire' ]
        );
    });

    it('still refuses a category their list does not name', ( ) => {
        const html = PAGE.replace(
            ' data-id="checkbox-analytics">',
            ' data-id="checkbox-analytics" checked disabled>'
        );
        const w = win(reject, { html, data: { strictlyEnabled: [] } });
        assert.equal(decode(w).necessary, 'true', 'their own hardcoded name');
        assert.equal(
            decode(w).analytics, 'false',
            'a disabled box is their CSS, not their category list'
        );
        assert.equal(
            cookies(w).get('cookielawinfo-checkbox-analytics'), undefined
        );
    });

    // Where their banner is not in the page - which on a real page is always,
    // since this runs ahead of it - the ids come from Cli_Data, with their
    // necessary category put back: theirs only ever records with its banner,
    // and so with the necessary box, there.
    it('falls back to their nn_cookie_ids', ( ) => {
        const html = '<!doctype html><html lang="en"><head>' +
            '<script src="' + SRC + '"></script>' +
            '</head><body><p id="content">x</p></body></html>';
        const w = win(reject, { html });
        assert.deepEqual(
            Array.from(w.webToffeeRR.state().categories),
            [ 'analytics', 'advertisement', 'necessary' ]
        );
        assert.equal(decode(w).necessary, 'true');
        assert.equal(decode(w).analytics, 'false');
        assert.equal(decode(w).advertisement, 'false');
    });

    // Their generateConsent reads the record it finds and writes the
    // categories back over it, so a field of theirs this does not know about
    // survives and a stale acceptance does not.
    it('writes the refusal over a record it finds', ( ) => {
        const held = {
            ver: '1', necessary: 'true', analytics: 'true', wt_future: 'keep',
        };
        const w = win(reject, {
            before: ww => {
                ww.document.cookie = 'CookieLawInfoConsent=' +
                    ww.btoa(JSON.stringify(held)) + '; path=/';
            },
        });
        const record = decode(w);
        assert.equal(record.analytics, 'false');
        assert.equal(record.advertisement, 'false');
        assert.equal(record.wt_future, 'keep', 'a field of theirs is kept');
    });

    // Their own reader takes either, because older copies of their plugin
    // wrote the record url-encoded.
    it('reads a record of theirs that is url-encoded', ( ) => {
        const w = win(reject, {
            before: ww => {
                ww.document.cookie = 'CookieLawInfoConsent=' +
                    ww.encodeURIComponent(JSON.stringify({
                        ver: '1', analytics: 'true', wt_future: 'keep',
                    })) + '; path=/';
            },
        });
        const record = decode(w);
        assert.equal(record.analytics, 'false');
        assert.equal(record.wt_future, 'keep');
    });

    it('writes the refusal over one carrying what btoa cannot take', ( ) => {
        // Their older url-encoded record, carried over field by field: a
        // character btoa refused stopped the write, and its yes stayed.
        const w = win(reject, {
            before: ww => {
                ww.document.cookie = 'CookieLawInfoConsent=' +
                    ww.encodeURIComponent(JSON.stringify({
                        ver: '1', analytics: 'true', wt_future: '\u4e2d',
                    })) + '; path=/';
            },
        });
        const record = decode(w);
        assert.equal(record.analytics, 'false');
        assert.equal(record.wt_future, undefined);
    });

    it('takes their whole banner out', ( ) => {
        const w = win(reject);
        for ( const id of [
            'cookie-law-info-bar', 'cookie-law-info-again', 'cliSettingsPopup',
        ] ) {
            assert.equal(w.document.getElementById(id), null, id);
        }
        assert.equal(
            w.document.querySelectorAll('.cli-modal-backdrop').length, 0
        );
        assert.equal(w.document.getElementById('content') !== null, true);
    });

    // Their AfterConsent dispatches at the document, not the window.
    it('fires their consent event where theirs fires it', async ( ) => {
        const w = win(reject);
        await settle(40);
        assert.equal(w.__events.length, 1);
        assert.equal(w.__atWindow.length, 0, 'not at the window');
        const detail = w.__events[0];
        assert.equal(detail.status, 'reject');
        assert.deepEqual(Array.from(detail.categories.accepted), [ 'necessary' ]);
        assert.deepEqual(
            Array.from(detail.categories.rejected),
            [ 'analytics', 'advertisement' ]
        );
    });

    // Theirs calls AfterConsent from its buttons and ConsentAction only, so a
    // stored decision - which theirs reads by truthiness - is told nothing.
    it('tells a returning visitor nothing, as theirs does', async ( ) => {
        for ( const value of [ 'yes', 'no' ] ) {
            const w = win(reject, { before: w_ => {
                w_.document.cookie = 'viewed_cookie_policy=' + value + '; path=/';
            } });
            await settle(40);
            assert.equal(w.__events.length, 0, value);
            assert.equal(cookies(w).get('viewed_cookie_policy'), 'no', value);
        }
    });

    it('takes an empty value as no decision, as their truthiness does', async ( ) => {
        const w = win(reject, { before: w_ => {
            w_.document.cookie = 'viewed_cookie_policy=; path=/';
        } });
        await settle(40);
        assert.equal(w.__events.length, 1);
    });

    it('tells a page that reloads on it once, not on every load', async ( ) => {
        let jar;
        let heard = 0;
        for ( let load = 0; load < 3; load += 1 ) {
            const w = win(reject, { before: w_ => {
                if ( jar !== undefined ) {
                    w_.document.cookie = 'viewed_cookie_policy=' + jar + '; path=/';
                }
            } });
            await settle(40);
            heard += w.__events.length;
            jar = cookies(w).get('viewed_cookie_policy');
        }
        assert.equal(heard, 1);
    });

    it('still fires it for their AfterConsent on a returning visit', async ( ) => {
        const w = win(reject, { before: w_ => {
            w_.document.cookie = 'viewed_cookie_policy=no; path=/';
        } });
        await settle(40);
        w.CLI.AfterConsent('reject');
        assert.equal(w.__events.length, 1);
    });

    it('answers their api', ( ) => {
        const w = win(reject);
        for ( const name of [
            'accept_close', 'reject_close', 'enableAllCookies',
            'disableAllCookies', 'generateConsent',
            'generate_user_preference_cookie', 'saveLog', 'displayHeader',
            'hideHeader', 'settingsPopUp', 'settingsPopUpClose', 'l1hs',
            'set', 'AfterConsent',
        ] ) {
            assert.equal(typeof w.CLI[name], 'function', name);
        }
        for ( const name of [
            'set', 'read', 'erase', 'eraseCookie', 'exists', 'getallcookies',
        ] ) {
            assert.equal(typeof w.CLI_Cookie[name], 'function', name);
        }
        assert.deepEqual(Array.from(w.CLI.allowedCategories), [ 'necessary' ]);
    });

    it('cannot be argued up by their own buttons', ( ) => {
        const w = win(reject);
        w.CLI.accept_close();
        w.CLI.enableAllCookies();
        assert.equal(decode(w).analytics, 'false');
        assert.equal(cookies(w).get('viewed_cookie_policy'), 'no');
    });

    it('says how many it left parked', ( ) => {
        let out;
        const w = win(reject, { before: ww => { out = lines(ww); } });
        assert.equal(w.webToffeeRR.state().parked, 2);
        assert.equal(w.webToffeeRR.state().freed, 0);
        assert.ok(out.find(line => / parked=2 freed=0 /.test(line)));
    });

    it('leaves their parked scripts parked', async ( ) => {
        const w = win(reject);
        await settle(60);
        assert.equal(
            w.document.querySelectorAll(
                '[data-cli-class="cli-blocker-script"]'
            ).length, 2
        );
        assert.equal(w.document.getElementById('ga').type, 'text/plain');
        assert.equal(w.document.getElementById('yt').getAttribute('src'), null);
    });

    it('posts nothing to their logging endpoint', async ( ) => {
        const asked = [];
        const w = win(reject, {
            before: ww => {
                ww.fetch = url => { asked.push(String(url)); return Promise.reject(); };
                ww.XMLHttpRequest = class {
                    open(method, url) { asked.push(String(url)); }
                    send( ) {}
                    setRequestHeader( ) {}
                };
                ww.navigator.sendBeacon = url => { asked.push(String(url)); return true; };
            },
        });
        w.CLI.saveLog('reject');
        await settle(60);
        assert.deepEqual(asked, []);
    });

    // Their own reject reads the checkbox states to build those two records
    // and does not untick them first, so a visitor who had accepted gets
    // "true" recorded for a category it has just erased. This writes the
    // refusal in all three.
    it('writes the refusal even where their own would not', ( ) => {
        const html = PAGE.replace(
            ' data-id="checkbox-analytics">',
            ' data-id="checkbox-analytics" checked>'
        );
        const w = win(reject, { html });
        assert.equal(decode(w).analytics, 'false');
        assert.match(
            cookies(w).get('cli_user_preference'), /checkbox-analytics-no/
        );
    });
});

/******************************************************************************/

describe('webtoffee-reject-unblock', ( ) => {
    it('releases their parked script by their own contract', async ( ) => {
        const w = win(unblock);
        await settle(80);
        const freed = w.document.querySelector(
            'script[src="https://a.example/ga.js"]'
        );
        assert.ok(freed, 'the copy carries their data-cli-src');
        // Their data-cli-script-type is the category, not a MIME type.
        assert.equal(freed.type, 'text/javascript');
        assert.equal(freed.getAttribute('data-keep'), 'yes', 'and the rest');
        assert.equal(freed.getAttribute('data-cli-src'), null, 'markers go');
        assert.equal(freed.getAttribute('data-cli-class'), null);
    });

    it('releases a parked script only to a url that is not code', async ( ) => {
        // releaseElement refuses one and releaseScript did not, so the same
        // markup was left parked on an iframe and freed onto a script.
        const w = win(unblock, { html: '<!doctype html><html lang="en"><head>' +
            '</head><body>' +
            '<script id="js" type="text/plain" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="necessary" data-cli-block="false"' +
            ' data-cli-src="javascript:window.pwned = 1"></scr' + 'ipt>' +
            // The src a tag parked by its type already carries, which their
            // release takes ahead of data-cli-src.
            '<script id="onsrc" type="text/plain" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="necessary" data-cli-block="false"' +
            ' src="javascript:window.pwned = 1"></scr' + 'ipt>' +
            // On a script a data: src is code this origin runs, so it has to
            // be a web address outright (1.1.18). releaseElement still takes
            // a data: one for an image.
            '<script id="data" type="text/plain" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="necessary" data-cli-block="false"' +
            ' data-cli-src="data:text/javascript,window.pwned = 1"></scr' + 'ipt>' +
            '<script id="ok" type="text/plain" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="necessary" data-cli-block="false"' +
            ' data-cli-src="https://a.example/ga.js"></scr' + 'ipt>' +
            '</body></html>' });
        for ( let i = 0; i < 100; i++ ) {
            if ( w.document.querySelector('script[src="https://a.example/ga.js"]') ) {
                break;
            }
            await settle(20);
        }
        // The one that is not code is released, so the pass is seen to run.
        assert.ok(w.document.querySelector('script[src="https://a.example/ga.js"]'));
        // The rest keep their type, which is what parked means here, and
        // nothing of theirs ran.
        for ( const id of [ 'js', 'onsrc', 'data' ] ) {
            const el = w.document.getElementById(id);
            assert.ok(el !== null, id);
            assert.equal(el.getAttribute('type'), 'text/plain', id);
        }
        assert.equal(w.pwned, undefined);
    });

    it('puts their parked iframe back in place', async ( ) => {
        const w = win(unblock);
        await settle(80);
        const frame = w.document.getElementById('yt');
        assert.ok(frame, 'theirs is restored in place, not replaced');
        assert.equal(
            frame.getAttribute('src'), 'https://www.youtube.com/embed/x'
        );
        assert.equal(frame.getAttribute('data-cli-src'), null);
    });

    it('stores the same refusal', ( ) => {
        const w = win(unblock);
        assert.equal(cookies(w).get('viewed_cookie_policy'), 'no');
        assert.deepEqual(decode(w), {
            ver: '1',
            necessary: 'true',
            analytics: 'false',
            advertisement: 'false',
        });
    });

    it('and tells the page every category is allowed', async ( ) => {
        const w = win(unblock);
        await settle(40);
        assert.deepEqual(
            Array.from(w.CLI.allowedCategories).sort(),
            [ 'advertisement', 'analytics', 'necessary' ]
        );
        assert.deepEqual(
            Array.from(w.__events[0].categories.rejected), [],
            'their event says so too'
        );
    });

    // What stops this running away is that the copy carries none of their
    // data-cli-* markers, so the next pass does not match it: mutating the
    // marker strip hangs this test whether the WeakSet is there or not, and
    // the WeakSet alone does not save it, because the WeakSet holds the
    // original node and the copy is a new one.
    it('does not free its own work over and over', async ( ) => {
        const w = win(unblock);
        await settle(200);
        const settled = w.document.querySelectorAll('script').length;
        await settle(250);
        assert.equal(w.document.querySelectorAll('script').length, settled);
    });

    it('counts what it freed', async ( ) => {
        let out;
        const w = win(unblock, { before: ww => { out = lines(ww); } });
        await settle(80);
        assert.equal(w.webToffeeRR.state().parked, 2);
        assert.equal(w.webToffeeRR.state().freed, 2);
        assert.ok(
            out.find(line => / parked=2 freed=/.test(line)),
            out.join('\n')
        );
    });

    it('frees a tag the parser delivers after it ran', async ( ) => {
        const w = win(unblock);
        await settle(60);
        await loadReleased(w);
        const late = w.document.createElement('script');
        late.id = 'late';
        late.setAttribute('data-cli-class', 'cli-blocker-script');
        late.type = 'text/plain';
        late.setAttribute('data-cli-src', 'https://l.example/l.js');
        w.document.body.append(late);
        await settle(250);
        assert.ok(
            w.document.querySelector('script[src="https://l.example/l.js"]')
        );
    });

    it('carries the nonce a browser hides off the attribute', async ( ) => {
        const w = win(unblock);
        await settle(60);
        await loadReleased(w);
        const late = w.document.createElement('script');
        late.setAttribute('data-cli-class', 'cli-blocker-script');
        late.type = 'text/plain';
        late.setAttribute('data-cli-src', 'https://n.example/n.js');
        late.setAttribute('nonce', '');
        Object.defineProperty(late, 'nonce', { value: 'n0nce' });
        w.document.body.append(late);
        await settle(250);
        const freed = w.document.querySelector('script[src="https://n.example/n.js"]');
        assert.ok(freed);
        assert.equal(freed.getAttribute('nonce'), 'n0nce');
    });
});

/******************************************************************************/

describe('webtoffee, the console line and the lists', ( ) => {
    it('says what it did', ( ) => {
        let out;
        win(reject, { before: ww => { out = lines(ww); } });
        const line = out.find(text => text.includes('webtoffee-reject'));
        assert.ok(line, out.join('\n'));
        assert.match(line, /cookie=viewed_cookie_policy=no written=4/);
        assert.match(line, /erased=0 /);
        assert.match(line, /removed=4 parked=2 freed=0 told=1/);
        assert.match(line, /categories=necessary,analytics,advertisement/);
        assert.match(line, /surface=necessary/);
        assert.match(line, /banner=none logged=none/);
    });

    it('is pinned at the version the package names', ( ) => {
        assert.equal(versions.webtoffee, '1.1.22');
    });

    // One rule by path: the file name is the same under both plugin slugs,
    // and one of the live sites serves it out of /lib/ rather than
    // /wp-content/plugins/.
    it('names the file by path, not by host or slug', ( ) => {
        assert.ok(filtersText.includes(
            '/public/js/cookie-law-info-public.js$script,redirect=webtoffee-reject.js'
        ));
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            if ( line.includes('cookie-law-info-public.js') === false ) {
                continue;
            }
            assert.equal(/wp-content/.test(line), false, line);
        }
    });

    // Their cookie-audit table is page content, not consent UI.
    it('leaves all three of their stylesheets alone', ( ) => {
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            assert.equal(/cookie-law-info-public\.css/.test(line), false, line);
            assert.equal(/cookie-law-info-gdpr\.css/.test(line), false, line);
            assert.equal(/cookie-law-info-table\.css/.test(line), false, line);
        }
        assert.match(filtersText, /THEIR STYLESHEETS ARE LEFT ALONE/);
        assert.match(filtersText, /the cookie-audit TABLE/);
    });

    it('leaves their admin-ajax endpoint alone', ( ) => {
        for ( const line of filtersText.split('\n') ) {
            if ( line.startsWith('!') ) { continue; }
            assert.equal(/admin-ajax/.test(line), false, line);
        }
    });

    it('says in the list what their reject does', ( ) => {
        assert.match(filtersText, /THEIR REFUSAL/);
        assert.match(filtersText, /ONE DELIBERATE DIFFERENCE/);
        assert.match(filtersText, /THEIR EVENT GOES TO THE DOCUMENT/);
    });

    it('the two built files differ by one line', ( ) => {
        const a = reject.split('\n');
        const b = unblock.split('\n');
        assert.equal(a.length, b.length);
        assert.deepEqual(
            a.filter((line, i) => line !== b[i]),
            [ "    consentRRWebToffee('reject');" ]
        );
    });
});

/******************************************************************************/

// Read off their 2.6.6 file, whose insertScript runs on every load.
describe('webtoffee, their blocker after a refusal', ( ) => {
    const parked = (id, category, block, extra = '') =>
        `<script id="${id}" data-cli-class="cli-blocker-script" type="text/plain"` +
        ` data-cli-script-type="${category}" data-cli-block="${block}"` +
        ` src="https://n.example/${id}.js"${extra}></script>`;
    const page = body => '<!doctype html><html lang="en"><head>' +
        '<script src="' + SRC + '"></script></head><body>' + BAR + body +
        '</body></html>';

    it('runs a strictly necessary script marked not to block', async ( ) => {
        const w = win(reject, { html: page(
            parked('nec', 'necessary', 'false') +
            parked('obl', 'obligatoire', 'false') +
            parked('held', 'necessary', 'true') +
            parked('ana', 'analytics', 'false') +
            '<iframe id="fr" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="necessary" data-cli-block="false"' +
            ' data-cli-src="https://n.example/f"></iframe>'
        ) });
        await settle(80);
        await loadReleased(w);
        const doc = w.document;
        const live = Array.from(
            doc.querySelectorAll('script[type="text/javascript"]'),
            el => el.getAttribute('src')
        ).filter(src => src && src.startsWith('https://n.example/'));
        assert.deepEqual(live,
            [ 'https://n.example/nec.js', 'https://n.example/obl.js' ]);
        assert.equal(doc.getElementById('held').type, 'text/plain');
        assert.equal(doc.getElementById('ana').type, 'text/plain');
        assert.equal(doc.getElementById('fr').getAttribute('src'), null,
            'an iframe stays parked, as theirs does');
    });

    it('runs nothing where the page declares no strictlyEnabled', async ( ) => {
        const w = win(reject, {
            html: page(parked('nec', 'necessary', 'false')),
            data: { strictlyEnabled: undefined },
        });
        await settle(80);
        assert.equal(w.document.getElementById('nec').type, 'text/plain');
    });

    // A pass after load looks only at what was added. A tag already on the
    // page that their list turned down is looked at again where the list
    // changes - on the next change to the page, whatever it adds.
    it('runs a tag already parked once their list takes it in', async ( ) => {
        const w = win(reject, { html: page(parked('ana', 'analytics', 'false')) });
        await settle(150);
        const doc = w.document;
        const live = ( ) => doc.querySelectorAll(
            'script[type="text/javascript"][src="https://n.example/ana.js"]').length;
        doc.body.appendChild(doc.createElement('span'));
        await settle(200);
        assert.equal(live(), 0, 'not before the list says so');
        w.Cli_Data.strictlyEnabled = [ 'necessary', 'analytics' ];
        doc.body.appendChild(doc.createElement('span'));
        await settle(200);
        assert.equal(live(), 1);
    });

    // A parked script with a src holds the tags after it until it loads,
    // which here it never does; a pass over the page has always gone on to
    // them without waiting, and a pass after load must still do so.
    it('does not leave tags waiting behind a script that has not loaded', async ( ) => {
        // Added after load, so no pass over the whole page is due: the one
        // that frees them is narrowed to what was added.
        const w = win(unblock, { html: page('') });
        await settle(150);
        w.document.body.insertAdjacentHTML('beforeend',
            parked('slow', 'analytics', 'true') +
            '<iframe id="fr" data-cli-class="cli-blocker-script"' +
            ' data-cli-script-type="analytics" data-cli-src="https://n.example/f"></iframe>');
        await settle(200);
        w.document.body.appendChild(w.document.createElement('span'));
        await settle(200);
        assert.equal(w.document.getElementById('fr').getAttribute('src'),
            'https://n.example/f');
        // Once it loads nothing is waiting, and passes are narrowed again.
        const doc = w.document;
        doc.querySelector('script[src="https://n.example/slow.js"]')
            .dispatchEvent(new w.Event('load'));
        const whole = [];
        const qsa = doc.querySelectorAll;
        doc.querySelectorAll = function(selector) {
            whole.push(String(selector));
            return qsa.call(this, selector);
        };
        doc.body.appendChild(doc.createElement('span'));
        await settle(200);
        assert.deepEqual(JSON.parse(JSON.stringify(whole)), []);
    });

    // Theirs assigns its chain callback and then copies the tag's
    // attributes, so an onload="..." the page wrote replaces it: the page's
    // handler runs and nothing after that tag is freed. Here both happen.
    it('keeps an onload or onerror the page wrote, and goes on after it', async ( ) => {
        const { JSDOM, VirtualConsole } = await import('jsdom');
        // Scripts run, so the attribute handler can; nothing is fetched,
        // so lib.js loads only when the test says it has.
        const w = new JSDOM('<!doctype html><html lang="en"><head><script>' +
            'window.Cli_Data = ' + JSON.stringify(CLI_DATA) + ';' +
            '</script><script>' + unblock + '</script></head><body>' +
            parked('lib', 'analytics', 'true', ' onload="window.hits = (window.hits || 0) + 1"') +
            parked('after', 'analytics', 'true', ' onerror="window.fails = (window.fails || 0) + 1"') +
            parked('last', 'analytics', 'true') + '</body></html>', {
            url: URL_PAGE, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        }).window;
        await settle(150);
        const doc = w.document;
        const live = name => doc.querySelectorAll(
            'script[type="text/javascript"][src="https://n.example/' + name + '.js"]').length;
        assert.equal(live('lib'), 1);
        assert.equal(live('after'), 0, 'held behind lib.js');
        doc.querySelector('script[src="https://n.example/lib.js"]')
            .dispatchEvent(new w.Event('load'));
        await settle(50);
        assert.equal(w.hits, 1);
        assert.equal(live('after'), 1);
        // A load dispatched at lib.js again - page code can - does not
        // count for after.js, which has not loaded.
        doc.querySelector('script[src="https://n.example/lib.js"]')
            .dispatchEvent(new w.Event('load'));
        await settle(50);
        assert.equal(live('last'), 0, 'held behind after.js');
        // after.js fails: its own onerror runs, and the queue goes on.
        doc.querySelector('script[src="https://n.example/after.js"]')
            .dispatchEvent(new w.Event('error'));
        await settle(50);
        assert.equal(w.fails, 1);
        assert.equal(live('last'), 1);
    });

    it('takes a parked script from its own src', async ( ) => {
        const w = win(unblock, { html: page(parked('own', 'analytics', 'true')) });
        await settle(80);
        const copy = w.document.querySelector(
            'script[src="https://n.example/own.js"]');
        assert.ok(copy);
        assert.equal(copy.type, 'text/javascript');
    });

    // jsdom running scripts for real: a copy that is released but typed
    // wrong is still never run, and only this can tell.
    it('releases a script that actually runs', async ( ) => {
        const { JSDOM, VirtualConsole } = await import('jsdom');
        for ( const [ code, category, block ] of [
            [ reject, 'necessary', 'false' ],
            [ unblock, 'analytics', 'true' ],
        ] ) {
            const html = '<!doctype html><html lang="en"><head><script>' +
                'window.Cli_Data = ' + JSON.stringify(CLI_DATA) + ';' +
                '</script><script>' + code + '</script></head><body>' +
                '<script data-cli-class="cli-blocker-script" type="text/plain"' +
                ` data-cli-script-type="${category}" data-cli-block="${block}">` +
                'window.ranHere = (window.ranHere || 0) + 1;</script></body></html>';
            const dom = new JSDOM(html, {
                url: URL_PAGE, runScripts: 'dangerously',
                virtualConsole: new VirtualConsole(),
            });
            await settle(80);
            assert.equal(dom.window.ranHere, 1, category);
        }
    });
});

/******************************************************************************/

// Read off their 2.6.6 blocker and their cookie-law-info-ccpa.js.
describe('webtoffee, CCPA', ( ) => {
    const tag = (id, extra) =>
        `<script id="${id}" data-cli-class="cli-blocker-script" type="text/plain"` +
        ` data-cli-script-type="advertisement" data-cli-block="true"` +
        ` src="https://c.example/${id}.js"${extra}></script>`;
    const page = body => '<!doctype html><html lang="en"><head>' +
        '<script src="' + SRC + '"></script></head><body>' + BAR + body +
        '</body></html>';
    // The sale tag first: a released script holds the queue until it loads,
    // which nothing here does, so a tag behind it would prove nothing.
    const body = tag('sale', ' data-cli-block-if-ccpa-optout="true"') +
        tag('ad', '') +
        '<iframe id="emb" data-cli-class="cli-blocker-script"' +
        ' data-cli-script-type="advertisement" data-cli-block="true"' +
        ' data-cli-src="https://c.example/e"></iframe>';
    const live = w => Array.from(
        w.document.querySelectorAll('script[type="text/javascript"]'),
        el => el.getAttribute('src')
    ).filter(src => src && src.startsWith('https://c.example/'));

    it('records the opt-out where theirs keeps it, when CCPA is on', ( ) => {
        for ( const code of [ reject, unblock ] ) {
            const w = win(code, { data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
            // Their parseCookie: atob, then JSON.parse - a boolean, not a string.
            assert.equal(decode(w).ccpaOptout, true);
        }
        assert.equal('ccpaOptout' in decode(win(reject)), false,
            'and nothing where the site has CCPA off');
    });

    it('in their US-only mode, runs all but the do-not-sell tags', async ( ) => {
        const w = win(reject, { html: page(body),
            data: { ccpaEnabled: '1', ccpaType: 'ccpa' } });
        await settle(80);
        assert.deepEqual(live(w), [ 'https://c.example/ad.js' ]);
        assert.equal(w.document.getElementById('sale').type, 'text/plain');
        assert.equal(w.document.getElementById('emb').getAttribute('src'),
            'https://c.example/e');
        // The refusal itself is unchanged.
        assert.equal(cookies(w).get('viewed_cookie_policy'), 'no');
    });

    // Free 2.x lifts its blocker in US-only mode only with CCPA on and the
    // bar off; otherwise an opted-out visitor keeps every tag parked.
    it('in US-only mode with their bar on, or CCPA off, keeps the refusal', async ( ) => {
        for ( const data of [
            { ccpaEnabled: '1', ccpaType: 'ccpa', ccpaBarEnabled: '1' },
            { ccpaType: 'ccpa' },
        ] ) {
            const w = win(reject, { html: page(body), data });
            await settle(80);
            assert.deepEqual(live(w), [], JSON.stringify(data));
            assert.equal(w.document.getElementById('emb').getAttribute('src'), null);
        }
    });

    it('keeps do-not-sell tags parked under reject-unblock too', async ( ) => {
        const on = win(unblock, { html: page(body),
            data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
        const off = win(unblock, { html: page(body) });
        await settle(80);
        assert.deepEqual(live(on), [ 'https://c.example/ad.js' ]);
        assert.equal(on.document.getElementById('sale').type, 'text/plain');
        assert.deepEqual(live(off), [ 'https://c.example/sale.js' ],
            'without CCPA the attribute means nothing to theirs');
    });

    // Their cookie-law-info-ccpa.js, at a click on the opt-out link: the
    // prompt, then a backdrop of their overlay classes, both on body.
    it('leaves their CCPA confirmation its backdrop', async ( ) => {
        const w = win(reject, { data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
        await settle(40);
        const d = w.document;
        const open = ( ) => {
            const prompt = d.createElement('div');
            prompt.id = 'cLiCcpaOptoutPrompt';
            const x = d.createElement('div');
            x.className = 'cli-modal-backdrop cli-fade cli-settings-overlay cli-show';
            d.body.appendChild(prompt);
            d.body.appendChild(x);
            return [ prompt, x ];
        };
        const [ prompt, x ] = open();
        await settle(150);
        assert.equal(x.isConnected, true);
        // Their confirm: removeChild throws where the backdrop is gone.
        d.body.removeChild(prompt);
        d.body.removeChild(x);
        // A backdrop of their banner's, with no prompt open, still goes.
        const stray = d.createElement('div');
        stray.className = 'cli-modal-backdrop';
        d.body.appendChild(stray);
        await settle(150);
        assert.equal(stray.isConnected, false);
    });

    // Under unblock, where the refusal parks nothing else: their premium
    // reads the attribute on ccpaType alone.
    it('keeps do-not-sell tags parked even off the CCPA switch', async ( ) => {
        const w = win(unblock, { html: page(body), data: { ccpaType: 'ccpa' } });
        await settle(80);
        assert.equal(w.document.getElementById('sale').type, 'text/plain');
        assert.deepEqual(live(w), [ 'https://c.example/ad.js' ]);
    });

    it('in their combined mode, keeps the GDPR refusal', async ( ) => {
        const w = win(reject, { html: page(body),
            data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
        await settle(80);
        assert.deepEqual(live(w), []);
        assert.equal(w.document.getElementById('emb').getAttribute('src'), null);
    });

    it('lets the opt-out beat a strictly necessary script', async ( ) => {
        const necessary = '<script id="nec" data-cli-class="cli-blocker-script"' +
            ' type="text/plain" data-cli-script-type="necessary"' +
            ' data-cli-block="false" data-cli-block-if-ccpa-optout="true"' +
            ' src="https://c.example/nec.js"></script>';
        const on = win(reject, { html: page(necessary),
            data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
        const off = win(reject, { html: page(necessary) });
        await settle(80);
        assert.equal(on.document.getElementById('nec').type, 'text/plain');
        assert.deepEqual(live(off), [ 'https://c.example/nec.js' ],
            'without CCPA the attribute means nothing to theirs');
    });

    it('says so on the console line', ( ) => {
        const out = [];
        win(reject, {
            data: { ccpaEnabled: '1', ccpaType: 'ccpa' },
            before: w => { w.console.info = line => { out.push(String(line)); }; },
        });
        assert.ok(out.some(line => / ccpa=opted-out /.test(line)), out.join('\n'));
    });
});

/******************************************************************************/

// The shape live payloads carry: nn_cookie_ids is the site's cookie table,
// and non_necessary_cookies files those cookies by category - the necessary
// one included. Trimmed from paykickstart.com's, 2.3.8, and unicaen.fr's.
describe('webtoffee, a cookie table in nn_cookie_ids', ( ) => {
    const TABLE = {
        // The long one is theirs too, and long enough that a cookie name
        // cut as if it were a category cookie leaves a slug behind.
        nn_cookie_ids: [ 'XSRF-TOKEN', 'csrftoken', '__stripe_mid', '_ga',
            '_fbp', 'zapsession', 'offerit_adtool_unique_285_88_1' ],
        non_necessary_cookies: {
            necessary: [ 'XSRF-TOKEN', 'csrftoken', '__stripe_mid' ],
            analytics: [ '_ga', '_gid' ],
            advertisement: [ '_fbp' ],
        },
    };
    const bare = '<!doctype html><html lang="en"><head>' +
        '<script src="' + SRC + '"></script></head><body></body></html>';
    const seeded = names => w => {
        for ( const name of names ) { w.document.cookie = name + '=1; path=/'; }
    };
    const held = w => new Set(cookies(w).keys());

    it('leaves what the site filed as necessary, every load', ( ) => {
        const names = [ 'XSRF-TOKEN', 'csrftoken', '__stripe_mid', '_ga', '_gid',
            '_fbp', 'zapsession' ];
        for ( const code of [ reject, unblock ] ) {
            const w = win(code, { html: bare, data: TABLE, before: seeded(names) });
            const left = held(w);
            for ( const name of [ 'XSRF-TOKEN', 'csrftoken', '__stripe_mid' ] ) {
                assert.ok(left.has(name), name + ' kept');
            }
            // A refused category's cookies, and what nn_cookie_ids alone names.
            for ( const name of [ '_ga', '_gid', '_fbp', 'zapsession' ] ) {
                assert.equal(left.has(name), false, name + ' erased');
            }
        }
    });

    it('takes its categories from their table, not its cookie names', ( ) => {
        const w = win(reject, { html: bare, data: TABLE });
        assert.deepEqual(Array.from(w.webToffeeRR.state().categories),
            [ 'necessary', 'analytics', 'advertisement' ]);
        assert.deepEqual(decode(w), { ver: '1', necessary: 'true',
            analytics: 'false', advertisement: 'false' });
        assert.equal(cookies(w).get('cli_user_preference'),
            'en-cli-no-checkbox-necessary-yes-checkbox-analytics-no' +
            '-checkbox-advertisement-no');
    });

    it('keeps a translated site its necessary category', ( ) => {
        const w = win(reject, { html: bare, data: {
            nn_cookie_ids: [],
            non_necessary_cookies: { fonctionnel: [], publicite: [ '_fbp' ] },
            strictlyEnabled: [ 'necessary', 'obligatoire', 'necessaire' ],
        } });
        assert.deepEqual(Array.from(w.webToffeeRR.state().categories),
            [ 'fonctionnel', 'publicite', 'necessary' ]);
    });

    // Their cookie-law-info-ccpa.js reads both by name, as globals their
    // main file defines.
    it('defines the globals their CCPA script reads', ( ) => {
        const w = win(reject, { data: { ccpaEnabled: '1', ccpaType: 'ccpa_gdpr' } });
        assert.equal(w.CLI_ACCEPT_COOKIE_NAME, 'viewed_cookie_policy');
        assert.equal(w.CLI_ACCEPT_COOKIE_EXPIRE, 365);
        assert.equal(w.CLI_COOKIEBAR_AS_POPUP, false);
        // Their setCheckboxState's own read, which threw without them.
        const raw = w.eval('CLI_Cookie.read(CLI_PREFERNCE_COOKIE)');
        assert.equal(JSON.parse(w.atob(raw)).ccpaOptout, true);
        // A value the page printed is its own.
        const own = win(reject, { consts: 'var CLI_ACCEPT_COOKIE_EXPIRE = 30;' });
        assert.equal(own.CLI_ACCEPT_COOKIE_EXPIRE, 30);
    });
});

/******************************************************************************/

// Their tag printed twice, or a redirect and a +js() both: the first copy
// keeps the page, and the second says so and does nothing else.
describe('webtoffee, a second copy', ( ) => {
    const observers = w => {
        const Real = w.MutationObserver;
        w.__observers = 0;
        w.MutationObserver = function(callback) {
            w.__observers += 1;
            return new Real(callback);
        };
    };

    for ( const [ label, which ] of [ [ 'reject', ( ) => reject ],
        [ 'reject-unblock', ( ) => unblock ] ] ) {
        it('stands down under ' + label + ', telling nothing twice', async ( ) => {
            const w = win(which(), { before: observers });
            await settle(40);
            const events = w.__events.length;
            const watching = w.__observers;
            assert.ok(events >= 1);
            const out = lines(w);
            w.eval(which());
            await settle(40);
            assert.equal(w.__events.length, events);
            assert.equal(w.__observers, watching, 'no second watcher');
            assert.equal(out.length, 1);
            assert.match(out[0], / kept=webtoffee-reject/);
        });
    }

    it('runs where window.CLI is a page element, not this', async ( ) => {
        const w = win(reject, {
            html: PAGE.replace('</body>', '<div id="CLI"></div></body>'),
        });
        await settle(40);
        assert.equal(w.__events.length, 1);
        assert.equal(typeof w.CLI.consentRR, 'string');
    });

    it('runs where window.CLI is an object of theirs', async ( ) => {
        const w = win(reject, { before: ww => { ww.CLI = { settings: {} }; } });
        await settle(40);
        assert.equal(w.__events.length, 1);
    });
});

/******************************************************************************/

// The resource inline in <head>, the page below it, as on a real page: what a
// fixture that already has the nodes cannot tell.
describe('webtoffee, as the page arrives', ( ) => {
    const box = slug => '<input type="checkbox" class="cli-user-preference-checkbox"' +
        ` data-id="checkbox-${slug}"${slug === 'necessary' ? ' checked disabled' : ''}>`;
    const live = async ({ head = '', data = CLI_DATA, body = '', scriptlet = false, settleMs = 150 } = {}) => {
        const { JSDOM, VirtualConsole } = await import('jsdom');
        const config = '<script>window.Cli_Data = ' + JSON.stringify(data) + ';</script>';
        const ours = '<script>' + reject + '</script>';
        const html = '<!doctype html><html lang="en"><head>' + head +
            (scriptlet ? ours + config : config + ours) +
            '</head><body>' + body + '</body></html>';
        const dom = new JSDOM(html, {
            url: URL_PAGE, runScripts: 'dangerously',
            virtualConsole: new VirtualConsole(),
        });
        await settle(settleMs);
        return dom.window;
    };

    // Nothing of theirs sets an inline overflow; a page's own modal does.
    it('leaves the page its own scroll lock', async ( ) => {
        const w = await live({
            body: '<script>document.body.style.overflow = "hidden";' +
                'document.body.appendChild(document.createElement("div"));</script>',
        });
        assert.equal(w.document.body.style.overflow, 'hidden');
    });

    // Their reject runs disableAllCookies before it erases nn_cookie_ids; and
    // a category named only by its checkbox is refused once that arrives.
    it('takes an earlier accept back to no, every category included', async ( ) => {
        const w = await live({
            head: '<script>document.cookie = "cookielawinfo-checkbox-analytics=yes; path=/";' +
                'document.cookie = "cookielawinfo-checkbox-advertisement=yes; path=/";</script>',
            data: Object.assign({}, CLI_DATA, {
                nn_cookie_ids: [ '_ga' ],
                non_necessary_cookies: { analytics: [ '_ga' ] },
            }),
            body: '<div id="cookie-law-info-bar">' + box('necessary') +
                box('analytics') + box('advertisement') + '</div>',
        });
        const held = cookies(w);
        assert.equal(held.get('cookielawinfo-checkbox-analytics'), 'no');
        assert.equal(held.get('cookielawinfo-checkbox-advertisement'), 'no');
        assert.equal(held.get('cookielawinfo-checkbox-necessary'), 'yes');
        assert.deepEqual(decode(w), {
            ver: '1', analytics: 'false', necessary: 'true', advertisement: 'false',
        });
        assert.match(held.get('cli_user_preference'), /checkbox-advertisement-no/);
        assert.deepEqual(Object.assign({}, w.CLI.consent),
            { analytics: false, necessary: true, advertisement: false });
    });

    // Theirs fires it from a click, after the page's listeners exist.
    it('tells the listeners the page adds below it', async ( ) => {
        const w = await live({
            body: '<script>window.heard = [];' +
                'document.addEventListener("cli_consent_update", function(e) { heard.push(e.detail.status); });' +
                'document.addEventListener("DOMContentLoaded", function() {' +
                ' document.addEventListener("cli_consent_update", function(e) { heard.push("ready:" + e.detail.status); }); });' +
                '</script>',
        });
        assert.deepEqual(Array.from(w.heard), [ 'reject', 'ready:reject' ]);
    });

    // A +js() install runs before the Cli_Data the page prints, and waits.
    it('waits for their Cli_Data as a scriptlet', async ( ) => {
        const w = await live({
            scriptlet: true,
            head: '<script>document.cookie = "_ga=GA1.1; path=/";</script>',
            data: Object.assign({}, CLI_DATA, {
                consentVersion: '3',
                nn_cookie_ids: [ '_ga' ],
                non_necessary_cookies: { analytics: [ '_ga' ], advertisement: [] },
            }),
        });
        const held = cookies(w);
        assert.equal(held.has('_ga'), false, 'erased');
        assert.deepEqual(decode(w), {
            ver: '3', analytics: 'false', advertisement: 'false', necessary: 'true',
        });
    });

    // Their CLI.set(args): args.settings, parsed where it is a string.
    it('takes settings as their CLI.set does', async ( ) => {
        const w = await live();
        // Their CLI.consent is an object of category to boolean, not a
        // function - with no checkbox on the page as well.
        assert.equal(typeof w.CLI.consent, 'object');
        assert.equal(w.CLI.consent.necessary, true);
        assert.equal(w.CLI.consent.analytics, false);
        w.CLI.set({ settings: '{"notify_div_id":"#cookie-law-info-bar"}' });
        assert.equal(w.CLI.settings.notify_div_id, '#cookie-law-info-bar');
        w.CLI.set({ settings: { showagain_tab: false } });
        assert.deepEqual(Object.assign({}, w.CLI.settings), { showagain_tab: false });
    });
});

/******************************************************************************/

// What their ready handler and seq() do, with scripts served for real and
// slowly - the resource inline in <head>, the page below it.
describe('webtoffee-reject-unblock, as their release runs', ( ) => {
    const served = async ({ data = CLI_DATA, head = '', body = '', which = unblock, wait = 500 } = {}) => {
        const { JSDOM, VirtualConsole, requestInterceptor } = await import('jsdom');
        const html = '<!doctype html><html lang="en"><head>' + head +
            '<script>window.Cli_Data = ' + JSON.stringify(data) + ';</script>' +
            '<script>' + which + '</script></head><body>' + body + '</body></html>';
        const dom = new JSDOM(html, {
            url: URL_PAGE, runScripts: 'dangerously', resources: {
                interceptors: [ requestInterceptor(async request => {
                    const name = new URL(request.url).pathname.slice(1);
                    await new Promise(resolve => setTimeout(resolve, 150));
                    if ( name === 'missing.js' ) { return new Response('', { status: 404 }); }
                    return new Response(
                        'window.order.push("' + name + '"); window["lib_" + "' +
                        name.replace(/\W/g, '_') + '"] = 1;',
                        { headers: { 'Content-Type': 'application/javascript' } });
                }) ],
            },
            virtualConsole: new VirtualConsole(),
            beforeParse: w => { w.order = []; },
        });
        await settle(wait);
        return dom.window;
    };
    const parkedTag = (attrs, text = '') => '<script type="text/plain" data-cli-class="cli-blocker-script"' +
        ' data-cli-script-type="analytics" data-cli-block="true" ' + attrs + '>' + text + '</script>';

    // Their seq(): the inline one after a library waits for it to load.
    it('runs a parked script only after the one above it has loaded', async ( ) => {
        const w = await served({
            body: parkedTag('src="https://s.example/a.js"') +
                parkedTag('', 'window.order.push("B sees " + typeof window.lib_a_js);'),
        });
        assert.deepEqual(Array.from(w.order), [ 'a.js', 'B sees number' ]);
    });

    // Their seq() goes on from a script that failed, as from one that loaded.
    it('goes on past a parked script that fails to load', async ( ) => {
        const w = await served({
            body: parkedTag('src="https://s.example/missing.js"') +
                parkedTag('', 'window.order.push("after");'),
        });
        assert.deepEqual(Array.from(w.order), [ 'after' ]);
    });

    // A tag whose container the page took away never loads; the ones
    // behind it are not held for the life of the page.
    it('goes on past a tag the page took out of the document', async ( ) => {
        const w = await served({
            body: parkedTag('src="https://s.example/a.js"') +
                '<div id="wrap">' + parkedTag('src="https://s.example/b.js"') + '</div>' +
                parkedTag('', 'window.order.push("C");') +
                '<script>document.addEventListener("DOMContentLoaded", function() {' +
                ' setTimeout(function() { document.getElementById("wrap").remove(); }, 20); });</script>',
            wait: 700,
        });
        assert.deepEqual(Array.from(w.order), [ 'a.js', 'C' ]);
    });

    // Iframes and images go at once, as their renderSrcElement does - not
    // behind a script still loading.
    it('does not hold an iframe behind a script still loading', async ( ) => {
        const w = await served({
            body: parkedTag('src="https://s.example/a.js"') +
                '<script>document.addEventListener("DOMContentLoaded", function() {' +
                ' setTimeout(function() { document.body.insertAdjacentHTML("beforeend",' +
                ' \'<iframe id="fr" data-cli-class="cli-blocker-script" data-cli-script-type="analytics"' +
                ' data-cli-block="true" data-cli-src="https://s.example/f"></iframe>\'); }, 10); });</script>',
            wait: 130,
        });
        assert.deepEqual(Array.from(w.order), [], 'a.js still loading');
        assert.equal(w.document.getElementById('fr').getAttribute('src'), 'https://s.example/f');
    });

    // Their ready runs after the page's own DOMContentLoaded listeners.
    it('runs a parked script after the page\'s own DOMContentLoaded listeners', async ( ) => {
        const w = await served({
            body: '<script>document.addEventListener("DOMContentLoaded", function() {' +
                ' window.order.push("page DCL"); });</script>' +
                parkedTag('', 'window.order.push("parked");') +
                '<script async src="https://s.example/slow.js"></script>',
            wait: 400,
        });
        // At their ready - not held until load, which slow.js holds back.
        assert.deepEqual(Array.from(w.order), [ 'page DCL', 'parked', 'slow.js' ]);
    });

    // Their release is at ready, after every script of the page's own.
    it('waits for the page to be parsed before it runs one', async ( ) => {
        const w = await served({
            body: parkedTag('', 'window.order.push("parked sees " + typeof window.lib_footer_js);') +
                '<script src="https://s.example/footer.js"></script>',
        });
        assert.deepEqual(Array.from(w.order), [ 'footer.js', 'parked sees number' ]);
    });

    // Their scriptsDone, where the site set triggerDomRefresh.
    it('says DOMContentLoaded again after the release, where the site asks', async ( ) => {
        const page = '<script>window.ready = 0; document.addEventListener("DOMContentLoaded",' +
            ' function() { window.ready += 1; });</script>' + parkedTag('src="https://s.example/a.js"');
        const asked = await served({ data: Object.assign({}, CLI_DATA, { triggerDomRefresh: '1' }), body: page });
        const not = await served({ body: page });
        assert.equal(asked.ready, 2);
        assert.equal(not.ready, 1);
        // Their scriptsDone runs only where a parked script was found.
        const none = await served({ data: Object.assign({}, CLI_DATA, { triggerDomRefresh: '1' }),
            body: '<script>window.ready = 0; document.addEventListener("DOMContentLoaded",' +
                ' function() { window.ready += 1; });</script>' });
        assert.equal(none.ready, 1, 'no parked script, no second one');
    });

    // Their insertScript: the copy takes the tag's data-cli-id as its id.
    it('gives the copy the id their markup names', async ( ) => {
        const w = await served({
            body: parkedTag('id="cli-1" data-cli-id="hs-script-loader" src="https://s.example/hs.js"'),
        });
        const copy = w.document.querySelector('script[src="https://s.example/hs.js"]');
        assert.equal(copy.id, 'hs-script-loader');
    });

    // Their cookieLawInfoRunCallBacks and ConsentAction, for an acceptance -
    // which is what reject-unblock tells the page; a refusal does neither.
    it('tells the page an acceptance, and calls its accept callback', async ( ) => {
        const page = '<script>window.called = 0; window.statuses = [];' +
            'window.CookieLawInfo_Accept_Callback = function() { window.called += 1; };' +
            'document.addEventListener("cli_consent_update", function(e) { statuses.push(e.detail.status); });</script>';
        const open = await served({ body: page, wait: 200 });
        const refused = await served({ body: page, which: reject, wait: 200 });
        assert.equal(open.called, 1);
        assert.deepEqual(Array.from(open.statuses), [ 'accept' ]);
        assert.equal(refused.called, 0);
        assert.deepEqual(Array.from(refused.statuses), [ 'reject' ]);
    });
});
