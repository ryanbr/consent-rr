/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    extra/ensighten.js is not built into dist/, so it is read from extra/ -
    but still through parseResources, so the uBO line rules that drop the
    header are exercised the way they ship.

    Every expectation was read off two tenant builds of their Bootstrap.js:
    nexus.ensighten.com/clickcease/prod (358460 bytes, bootstrapVersion v14,
    privacy gateway 2.3.832) and .../cq_powtoon/prod (350291 bytes,
    v9_20230706, gateway 2.3.824). See extra/ensighten.md.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { parseResources, settle } from './helpers.mjs';

const HERE = path.join(import.meta.dirname, '..', 'extra', 'ensighten.js');
let code = '';

before(async ( ) => {
    code = parseResources(await fs.readFile(HERE, 'utf8')).get('ensighten.js');
    assert.ok(typeof code === 'string' && code.length !== 0);
});

const SRC = 'https://nexus.ensighten.com/clickcease/prod/Bootstrap.js';

// The redirect delivery: the element keeps the src uBO redirected, and the
// body is this resource. currentScript is shadowed because jsdom gives an
// injected function none.
const boot = (options = {}) => {
    const lines = [];
    const vc = new VirtualConsole();
    vc.on('info', (...parts) => { lines.push([ 'info', parts.join(' ') ]); });
    vc.on('warn', (...parts) => { lines.push([ 'warn', parts.join(' ') ]); });
    vc.on('error', (...parts) => { lines.push([ 'error', parts.join(' ') ]); });
    const src = options.src !== undefined ? options.src : SRC;
    const tag = src === null ? '' : '<script src="' + src + '"></script>';
    const dom = new JSDOM(
        '<!DOCTYPE html><html lang="en-GB"><head>' +
        (options.before || '') + tag + '</head><body>' +
        (options.body || '<p id="content">x</p>') + '</body></html>',
        {
            runScripts: 'dangerously',
            url: options.url || 'https://app.clickcease.com/login',
            virtualConsole: vc,
            cookieJar: options.jar,
        }
    );
    const w = dom.window;
    if ( options.setup ) { options.setup(w); }
    const el = options.scriptlet === true
        ? null
        : w.document.querySelector('script[src]');
    new w.Function('el', [
        el !== null
            ? "Object.defineProperty(document, 'currentScript', " +
                '{ value: el, configurable: true });'
            : '',
        code,
    ].join(''))(el);
    return { dom: dom, w: w, lines: lines, B: w.Bootstrapper };
};

// The scriptlet delivery: the resource runs before the document is parsed,
// so the page below it has not run and a hook an inline script is about to
// define cannot be seen yet. jsdom gives an injected function no
// currentScript, and in this one there is no element to point at anyway.
const bootEarly = (options = {}) => {
    const lines = [];
    const vc = new VirtualConsole();
    vc.on('info', (...parts) => { lines.push([ 'info', parts.join(' ') ]); });
    vc.on('warn', (...parts) => { lines.push([ 'warn', parts.join(' ') ]); });
    const held = { w: null };
    const dom = new JSDOM(
        '<!DOCTYPE html><html lang="en-GB"><head></head><body>' +
        (options.body || '') + '</body></html>',
        {
            runScripts: 'dangerously',
            url: options.url || 'https://app.clickcease.com/login',
            virtualConsole: vc,
            beforeParse: win => {
                held.w = win;
                if ( options.setup ) { options.setup(win); }
                new win.Function('el', [
                    "Object.defineProperty(document, 'currentScript', " +
                        '{ value: el, configurable: true });',
                    code,
                ].join(''))(options.src === null ? null : { src: SRC });
            },
        }
    );
    void dom;
    return { w: held.w, lines: lines, B: held.w.Bootstrapper };
};

// Their own union, read off the two builds: sixty-nine names, of which
// seven are in the v14 build alone and three in the v9 build alone.
const THEIRS = `AF Alert DataDefinition Rule _clientIP _serverTime anonymous
bindAndGroup bindDOMLoaded bindDOMParsed bindDataDefinitionComplete
bindDependencyDOMLoaded bindDependencyDOMParsed
bindDependencyDataDefinitionComplete bindDependencyImmediate
bindDependencyOnGetServerComponent bindDependencyPageSpecificCompletion
bindImmediate bindOnGetServerComponent bindPageSpecificCompletion
callOnDOMLoaded callOnDOMParsed callOnDataDefintionComplete
callOnGetServerComponent callOnPageSpecificCompletion checkHasRun
clearRuleList currentDeploymentId currentRuleId dataDefinitionIds
dataDefintionIds dataDefinitions ensightenOptions executionState extend
generateAlert getAllDeploymentIds getAndGroups getRule getRuleList
getRunDeploymentIds getRunRuleIds getServerComponent getVariable
hasDOMLoaded hasDOMParsed hasPageSpecificCompletion hasRuleRun imageRequest
initialize insertPageFiles insertScript loadScriptCallback new_fArray
pageSpecificDataDefinitionsSet registerDataDefinition registerRule
reportException reportedAlerts reportedErrors sampleBeacon scDataObj
setCurrentDeploymentId setCurrentRuleId setPageSpecificDataDefinitionIds
setVariable testAll triggerEvent unobtrusiveAddEvent`.split(/\s+/);

// What their gateway copies onto Bootstrapper.gateway, in the order the
// object literal that does it declares them - plus getFilteredList, which
// only the oldest generation published, in the slot that one gives it.
// Three generations across the thirteen builds read: 38 members on a build
// generated in March 2023, 53 at gateway 2.3.810 and 2.3.812, and 54 from
// 2.3.821 on. getFilteredList is the one member the older one has and the
// newer ones do not, so the union is 55.
const GATEWAY = `templateManager environment environmentExists
getActiveEnvironment getActiveLocale getAvailableLocales getCookie
getCookieTypes getCookieDomain getCookieDomainPath getVersion openBanner
closeBanner openModal closeModal openGpcNotification closeGpcNotification
openDoNotSellModal openRequestDataModal openDeleteDataModal sendCCPAEvent
registerEnvironmentChangeCallback registerConsentChangeCallback
registerOnAfterInitCallback getFilteredList getList isWhitelist
resetEnvironment saveTcf
setConsentStatus setConsentStatuses setCookie setCookies setCookieDomain
setCookieDomainPath setCookieRetentionPeriod setEnvironment setOpenModal
setOpenBanner flushReports getInteractedTags getConsentStatus
getUserPreferences getUserPreference updatePreferences allowTag blockTag
blockAllCategories clearTags getCookieRetentionPeriod getHistory
enableBotAndFraudProtectionReason addCustomReportingEvent
googleConsentManager singleton`.split(/\s+/);

/******************************************************************************/

describe('ensighten, the two surfaces it publishes', ( ) => {

    it('carries every member of their core, and nothing else', ( ) => {
        const { B } = boot();
        const mine = Object.keys(B).sort();
        // context is theirs and is not here: it is assigned only from a
        // server-component response, and no response is ever asked for.
        const want = THEIRS
            .filter(name => name !== 'context')
            .concat([ 'gateway', 'privacy' ]).sort();
        assert.deepEqual(mine, want);
    });

    it('leaves their private members private', ( ) => {
        // Each of these is on the object their factory does NOT return, so
        // a page cannot reach one. Publishing it would be inventing API.
        const { B } = boot();
        for ( const name of [
            'version', 'nexus', 'options', 'ruleList', 'test', 'bind',
            'bindDependency', 'canRuleRunByAppId', 'constructScUrl',
            'process', 'initialized', 'andGroups', 'exceptionList',
            'DependencyNotAvailableException', 'BeaconException',
            'registerAndGroup', 'resolvePageFileSrc', 'toTwoChar',
        ] ) {
            assert.equal(B[name], undefined, name);
        }
    });

    it('carries every gateway member of three generations', ( ) => {
        const { B } = boot();
        assert.deepEqual(Object.keys(B.gateway), GATEWAY);
        assert.equal(GATEWAY.length, 55);
        // The older generation's one, which the newer ones dropped.
        assert.equal(typeof B.gateway.getFilteredList, 'function');
        assert.deepEqual(
            JSON.parse(JSON.stringify(B.gateway.getFilteredList())),
            JSON.parse(JSON.stringify(B.gateway.getList()))
        );
    });

    it('reads the tenant off the url uBO redirected', ( ) => {
        const { B } = boot();
        const o = B.ensightenOptions;
        assert.equal(o.client, 'clickcease');
        assert.equal(o.publishPath, 'prod');
        assert.equal(o.nexus, 'nexus.ensighten.com');
        assert.equal(
            o.serverComponentLocation,
            'nexus.ensighten.com/clickcease/prod/serverComponent.php');
        assert.equal(
            o.staticJavascriptPath,
            'nexus.ensighten.com/clickcease/prod/code/');
    });

    it('answers the options that held in both builds, and no id', ( ) => {
        const { B } = boot();
        const o = B.ensightenOptions;
        assert.equal(o.ns, 'Bootstrapper');
        assert.equal(o.registryNs, 'ensBootstraps');
        assert.equal(o.dataLayerName, 'ensDataLayer');
        assert.equal(o.scUseCacheBuster, 'true');
        assert.equal(o.enableTagAuditBeacon, 'false');
        assert.equal(o.enablePagePerfBeacon, 'false');
        assert.equal(o.beaconSamplingSeedValue, 11);
        // 1 on the three prod paths of the five builds read and 0 on the
        // two named ones, so it is read off the url rather than pinned.
        assert.equal(o.isPublic, 1);
        // Not derivable from a page, and a fabricated one would be read as
        // real: the five builds carry client ids 2531 to 2983 and four
        // different bootstrap versions.
        assert.equal(o.clientId, -1);
        assert.equal(o.bootstrapVersion, '');
        assert.equal(o.generatedOn, '');
    });

    it('registers itself where their own guard looks', ( ) => {
        const { w, B } = boot();
        assert.equal(w.Bootstrapper, B);
        assert.equal(w.ensBootstraps.Bootstrapper, B);
        assert.equal(w.ensBrowserSupported, true);
    });

    it('publishes a client config in their shape, with their keys', ( ) => {
        const { w } = boot();
        const config = w.ensClientConfig;
        // The ten keys all five of their configurations carry, in order.
        assert.deepEqual(Object.keys(config), [
            'info', 'cookieTypes', 'whitelist', 'defaultEnv',
            'globalPrivacyControlCategories', 'featureToggles', 'sslConfig',
            'libraryPackage', 'dataMonitoring', 'environmentConfigs',
            // Their gateway puts this one on at runtime and reads it back
            // off window; nothing is wrapped here, so it is the real one.
            'ensCreateElement',
        ]);
        assert.equal(config.info.name, 'clickcease');
        assert.equal(config.info.publishPath, 'prod');
        assert.equal(config.info.nexus, 'nexus.ensighten.com');
        // Theirs derives this from the serving host, so this one can be
        // right rather than left out.
        assert.equal(config.info.reporting, 'data.privacy.ensighten.com');
        assert.equal(config.libraryPackage, 'enterprise');
        assert.equal(config.ensCreateElement, w.document.createElement);
        // No clientId, no whitelist of several hundred hosts, no banner
        // copy, no enforcement mode: all of it is in the file being
        // replaced, and a made-up one would be read as real.
        assert.equal(config.info.clientId, undefined);
        assert.deepEqual(JSON.parse(JSON.stringify(config.whitelist)), {});
        assert.deepEqual(JSON.parse(JSON.stringify(config.sslConfig)), {});
        assert.deepEqual(JSON.parse(JSON.stringify(config.dataMonitoring)), {});
        assert.deepEqual(JSON.parse(JSON.stringify(config.featureToggles)), {});
        assert.equal(config.defaultEnv, '');
    });

    it('names the host theirs would have reported to, when it is not theirs',
        ( ) => {
        // A tenant serving the file first-party reports to that host
        // instead, which is their own rule and is derivable.
        const { w } = boot({
            src: 'https://www.example.com/RSA/prod/Bootstrap.js',
            url: 'https://www.example.com/',
        });
        assert.equal(w.ensClientConfig.info.reporting, 'www.example.com');
    });

    it('says one line and says what it stood in for', ( ) => {
        const { lines } = boot();
        const said = lines.filter(one => one[0] === 'info');
        assert.equal(said.length, 1);
        assert.match(said[0][1], /^\[consent-rr\] ensighten \d+\.\d+\.\d+ /);
        assert.match(said[0][1], / core=1\.26\.0 gateway=2\.3\.832 /);
        assert.match(said[0][1], / from=element client=clickcease\/prod /);
        assert.match(said[0][1], / gcm=denied categories=0 /);
    });

});

/******************************************************************************/

describe('ensighten, standing down and being stood down', ( ) => {

    it('stands down where a real Bootstrapper is already up', ( ) => {
        const { w } = boot({
            setup: win => {
                win.eval('window.Bootstrapper = { bindImmediate: ' +
                    'function() {}, mine: true };');
            },
        });
        assert.equal(w.Bootstrapper.mine, true);
        assert.equal(w.Bootstrapper.gateway, undefined);
    });

    it('is not fooled by an element with their id', ( ) => {
        // A page element with id="Bootstrapper" IS window.Bootstrapper, and
        // their own guard - if(!window[ns]) - stands their whole deployment
        // down on such a page.
        let held = null;
        const { w, B } = boot({
            setup: win => {
                held = win.document.createElement('div');
                held.id = 'Bootstrapper';
                // Whatever is hung on that node - by the page, by a
                // library, by a script that thought it was configuring the
                // CMP - is not configuration, and none of it is adopted.
                held.privacy = { onAfterInit: ( ) => { throw new Error('x'); } };
                held.mine = 'junk';
                win.document.documentElement.appendChild(held);
                assert.equal(win.Bootstrapper, held);
            },
        });
        assert.equal(typeof B.bindImmediate, 'function');
        assert.equal(w.Bootstrapper, B);
        assert.notEqual(w.Bootstrapper, held);
        assert.equal(B.mine, undefined);
        assert.equal(B.privacy.onAfterInit, undefined);
        assert.equal(B.reportedErrors.length, 0);
    });

    it('makes a real Bootstrap.js arriving afterwards do nothing', ( ) => {
        // A reduction of their own boot: the options literal, the registry,
        // and the guard that wraps everything else in the file.
        const { w, B } = boot();
        const reached = w.eval([
            'var reached = false;',
            'var ensightenOptions = { ns: "Bootstrapper",',
            '    registryNs: "ensBootstraps", client: "clickcease" };',
            'if ( !window[ensightenOptions.ns] ) {',
            '    window[ensightenOptions.registryNs] =',
            '        window[ensightenOptions.registryNs] || {};',
            '    window[ensightenOptions.registryNs][ensightenOptions.ns] =',
            '        window[ensightenOptions.ns] = { theirs: true };',
            '    reached = true;',
            '}',
            'reached;',
        ].join('\n'));
        assert.equal(reached, false);
        assert.equal(w.Bootstrapper, B);
        assert.equal(w.Bootstrapper.theirs, undefined);
    });

});

/******************************************************************************/

describe('ensighten, their rule engine', ( ) => {

    it('runs an immediate rule at registration', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindImmediate(( ) => { ran.push('now'); }, 11, 12, -1);
        assert.deepEqual(ran, [ 'now' ]);
        // Their arrays come out of the page's realm, so they are compared
        // as copies made in this one.
        assert.deepEqual(Array.from(B.getRunRuleIds()), [ 11 ]);
        assert.deepEqual(Array.from(B.getRunDeploymentIds()), [ 12 ]);
        assert.deepEqual(Array.from(B.getAllDeploymentIds()), [ 12 ]);
        assert.equal(B.hasRuleRun(11), true);
        assert.equal(B.hasRuleRun(99), false);
    });

    it('holds a DOM rule until the document is there', async ( ) => {
        // The one that cannot be short-cut: a DOMLoaded callback that runs
        // at document_start finds no body to work on.
        const { B, w } = boot();
        const ran = [];
        B.bindDOMParsed(( ) => {
            ran.push('parsed:' + (w.document.getElementById('content') !== null));
        }, 21, 22, -1);
        B.bindDOMLoaded(( ) => { ran.push('loaded'); }, 23, 24, -1);
        assert.deepEqual(ran, []);
        assert.equal(B.hasDOMParsed(), false);
        assert.equal(B.hasDOMLoaded(), false);
        await settle(60);
        assert.deepEqual(ran, [ 'parsed:true', 'loaded' ]);
        assert.equal(B.hasDOMParsed(), true);
        assert.equal(B.hasDOMLoaded(), true);
    });

    it('reaches every one of their five execution states', async ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindOnGetServerComponent(( ) => { ran.push('sc'); }, 31, 32, -1);
        B.bindPageSpecificCompletion(( ) => { ran.push('psc'); }, 33, 34, -1);
        B.bindDataDefinitionComplete(( ) => { ran.push('ddc'); }, 35, 36, -1);
        // readyForServerComponent is flipped by their getServerComponent,
        // which is synchronous at the end of their file.
        assert.deepEqual(ran, [ 'sc' ]);
        assert.equal(B.hasPageSpecificCompletion(), false);
        await settle(60);
        assert.deepEqual(ran, [ 'sc', 'ddc', 'psc' ]);
        assert.equal(B.hasPageSpecificCompletion(), true);
        assert.deepEqual(
            JSON.parse(JSON.stringify(B.executionState)),
            {
                DOMParsed: true, DOMLoaded: true,
                dataDefinitionComplete: true, conditionalRules: true,
                readyForServerComponent: true,
            }
        );
    });

    it('holds a dependent rule until the rule it names has run', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindDependencyImmediate(
            ( ) => { ran.push('after'); }, 42, [ 41 ], 43, [ 44 ], -1);
        assert.deepEqual(ran, []);
        B.bindImmediate(( ) => { ran.push('first'); }, 41, 40, -1);
        assert.deepEqual(ran, [ 'first', 'after' ]);
    });

    it('reports a dependency their compiler marked unavailable', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindDependencyImmediate(( ) => { ran.push('no'); }, 51,
            [ 'DEPENDENCYNEVERAVAILABLE' ], 52, [ 'thing' ], -1);
        assert.deepEqual(ran, []);
        assert.equal(B.getRuleList().length, 0);
        // Their own path: the deployment is counted as seen and the
        // exception is recorded, with no request sent for it.
        assert.deepEqual(Array.from(B.getAllDeploymentIds()), [ 52 ]);
        assert.equal(B.reportedErrors.length, 1);
    });

    it('refuses a second rule with the same id, and allows -1', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindImmediate(( ) => { ran.push('a'); }, 61, 62, -1);
        B.bindImmediate(( ) => { ran.push('b'); }, 61, 62, -1);
        B.bindImmediate(( ) => { ran.push('c'); }, -1, -1, -1);
        B.bindImmediate(( ) => { ran.push('d'); }, -1, -1, -1);
        assert.deepEqual(ran, [ 'a', 'c', 'd' ]);
        // A -1 deployment is not counted, as theirs does not count it.
        assert.deepEqual(Array.from(B.getRunDeploymentIds()), [ 62 ]);
    });

    it('keeps a throwing rule from taking the pass with it', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindImmediate(( ) => { throw new Error('tenant bug'); }, 71, 72, -1);
        B.bindImmediate(( ) => { ran.push('later'); }, 73, 74, -1);
        assert.deepEqual(ran, [ 'later' ]);
        assert.equal(B.hasRuleRun(71), true);
        const said = B.reportedErrors.length;
        assert.equal(said, 1);
    });

    it('picks up a predicate that turns true on its own', async ( ) => {
        // Theirs re-tests every 100ms for the life of the tab; this is the
        // bounded poll that stands in for it.
        const { B } = boot();
        const ran = [];
        let open = false;
        B.registerRule(new B.Rule({
            id: 81, deploymentId: 82, appId: -1,
            dependencies: [ ( ) => open ],
            code: ( ) => { ran.push('opened'); },
        }));
        assert.deepEqual(ran, []);
        open = true;
        await settle(200);
        assert.deepEqual(ran, [ 'opened' ]);
    });

    it('arms a fresh poll once something has actually changed', async ( ) => {
        // The chain is three passes and then it stops, so a rule that is
        // still waiting after the last one needs a change to arm another.
        // Without that, the only way to cover this case is their interval,
        // which never stops - and a resource that leaves one of those on
        // every page is what this file is avoiding.
        const { B } = boot();
        const ran = [];
        let open = false;
        B.registerRule(new B.Rule({
            id: 83, deploymentId: 84, appId: -1,
            dependencies: [ ( ) => open ],
            code: ( ) => { ran.push('opened'); },
        }));
        await settle(2200);
        assert.deepEqual(ran, []);
        B.bindImmediate(( ) => { ran.push('other'); }, 87, 88, -1);
        open = true;
        await settle(200);
        assert.deepEqual(ran, [ 'other', 'opened' ]);
    });

    it('starts from the state a document already in is in', ( ) => {
        // The redirect delivery can land on a document that is already
        // parsed, and then there is no event left to listen for.
        const { B } = boot({
            setup: win => {
                Object.defineProperty(win.document, 'readyState', {
                    value: 'complete', configurable: true,
                });
            },
        });
        const ran = [];
        B.bindDOMParsed(( ) => { ran.push('parsed'); }, 201, 202, -1);
        B.bindDOMLoaded(( ) => { ran.push('loaded'); }, 203, 204, -1);
        assert.deepEqual(ran, [ 'parsed', 'loaded' ]);
    });

    it('takes interactive as parsed but not as loaded', ( ) => {
        const { B } = boot({
            setup: win => {
                Object.defineProperty(win.document, 'readyState', {
                    value: 'interactive', configurable: true,
                });
            },
        });
        const ran = [];
        B.bindDOMParsed(( ) => { ran.push('parsed'); }, 205, 206, -1);
        B.bindDOMLoaded(( ) => { ran.push('loaded'); }, 207, 208, -1);
        assert.deepEqual(ran, [ 'parsed' ]);
    });

    it('treats a predicate that throws as not yet true', async ( ) => {
        const { B } = boot();
        const ran = [];
        B.registerRule(new B.Rule({
            id: 85, deploymentId: 86, appId: -1,
            dependencies: [ ( ) => { throw new Error('nope'); } ],
            code: ( ) => { ran.push('ran'); },
        }));
        await settle(200);
        assert.deepEqual(ran, []);
        assert.equal(B.hasRuleRun(85), false);
    });

    it('honours the app id lists off the page data layer', ( ) => {
        const { B } = boot({
            before: '<script>window.ensDataLayer = [ { ' +
                '"ens.whitelist": [ 7 ], "ens.blacklist": [ 8 ] } ];</script>',
        });
        const ran = [];
        B.bindImmediate(( ) => { ran.push('allowed'); }, 91, 92, 7);
        B.bindImmediate(( ) => { ran.push('blocked'); }, 93, 94, 8);
        B.bindImmediate(( ) => { ran.push('other'); }, 95, 96, 9);
        B.bindImmediate(( ) => { ran.push('none'); }, 97, 98, -1);
        assert.deepEqual(ran, [ 'allowed', 'none' ]);
    });

    it('blocks a blacklisted app id with no whitelist beside it', ( ) => {
        // With both lists their test is "in the whitelist AND not in the
        // blacklist", so the blacklist on its own is the only shape that
        // asks the blacklist anything.
        const { B } = boot({
            before: '<script>window.ensDataLayer = [ { ' +
                '"ens.blacklist": [ 8 ] } ];</script>',
        });
        const ran = [];
        B.bindImmediate(( ) => { ran.push('blocked'); }, 191, 192, 8);
        B.bindImmediate(( ) => { ran.push('other'); }, 193, 194, 9);
        assert.deepEqual(ran, [ 'other' ]);
    });

    it('marks a rule run through triggerEvent, and reports an unknown', ( ) => {
        const { B } = boot();
        const ran = [];
        B.registerRule(new B.Rule({
            id: 101, deploymentId: 102, appId: -1,
            dependencies: [ ( ) => false ],
            code: ( ) => { ran.push('never'); },
        }));
        B.triggerEvent(101, 102);
        assert.deepEqual(ran, []);
        assert.equal(B.hasRuleRun(101), true);
        B.triggerEvent(999, 998);
        assert.equal(B.reportedErrors.length, 1);
    });

    it('registers a data definition and settles on it', async ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindDataDefinitionComplete(( ) => { ran.push('done'); }, 111, 112, -1);
        B.setPageSpecificDataDefinitionIds([ 'a', 'b' ]);
        assert.equal(B.pageSpecificDataDefinitionsSet, true);
        assert.deepEqual(Array.from(B.dataDefinitionIds), [ 'a', 'b' ]);
        // Named but not registered: their check is that every id named has
        // been registered at all.
        B.executionState.dataDefinitionComplete = false;
        B.registerDataDefinition(( ) => { ran.push('reg-a'); }, 'a');
        assert.equal(B.executionState.dataDefinitionComplete, false);
        B.registerDataDefinition(( ) => { ran.push('reg-b'); }, 'b');
        assert.equal(B.executionState.dataDefinitionComplete, true);
        // The callback runs when the last named id finishes registering,
        // which is after both registration functions have.
        assert.deepEqual(ran, [ 'reg-a', 'reg-b', 'done' ]);
        // A second registration of the same id does not run again.
        B.registerDataDefinition(( ) => { ran.push('again'); }, 'a');
        assert.equal(ran.includes('again'), false);
    });

    it('runs an and-group once the rule it depends on has run', ( ) => {
        const { B } = boot();
        const ran = [];
        B.bindAndGroup(function() { ran.push('group'); },
            'immediate', 121, 122, -1, null, undefined, [ 120 ], [ 119 ]);
        assert.deepEqual(ran, []);
        assert.equal(Object.keys(B.getAndGroups()).length, 1);
        B.bindImmediate(( ) => { ran.push('dep'); }, 120, 119, -1);
        assert.deepEqual(ran, [ 'dep', 'group' ]);
        assert.equal(B.hasRuleRun(121), true);
    });

    it('registers an event group and waits, with no ensEvent to hook', ( ) => {
        // Bootstrapper.ensEvent is a module neither build carries, so a
        // group with event names has nothing to listen on - and nothing
        // here invents it.
        const { B } = boot();
        const ran = [];
        assert.equal(B.ensEvent, undefined);
        B.bindAndGroup(function() { ran.push('never'); },
            'immediate', 131, 132, -1, [ 'click' ]);
        assert.deepEqual(ran, []);
        assert.equal(Object.keys(B.getAndGroups()).length, 1);
    });

    it('clears the rule list and the groups together', ( ) => {
        const { B } = boot();
        B.bindAndGroup(function() { }, 'immediate', 141, 142, -1, [ 'x' ]);
        assert.notEqual(B.getRuleList().length, 0);
        assert.notEqual(Object.keys(B.getAndGroups()).length, 0);
        B.clearRuleList();
        assert.equal(B.getRuleList().length, 0);
        assert.equal(Object.keys(B.getAndGroups()).length, 0);
    });

    it('keeps their variables, queue and event helpers working', ( ) => {
        const { B, w } = boot();
        assert.equal(B.getVariable('nothing'), null);
        B.setVariable('one', 1);
        assert.equal(B.getVariable('one'), 1);
        const queue = B.new_fArray();
        const ran = [];
        assert.equal(queue.haveRun(), false);
        queue.add(( ) => { ran.push('first'); });
        assert.deepEqual(ran, []);
        queue.exec();
        assert.equal(queue.haveRun(), true);
        queue.add(( ) => { ran.push('after'); });
        assert.deepEqual(ran, [ 'first', 'after' ]);
        const target = { handler: ( ) => { ran.push('theirs'); return 'kept'; } };
        B.unobtrusiveAddEvent(target, 'handler', ( ) => { ran.push('ours'); });
        assert.equal(target.handler(), 'kept');
        assert.deepEqual(ran.slice(-2), [ 'ours', 'theirs' ]);
        B.anonymous(( ) => { throw new Error('x'); }, 7)();
        assert.equal(B.reportedErrors.length, 1);
        assert.equal(B.currentRuleId, -1);
        B.setCurrentRuleId(5);
        B.setCurrentDeploymentId(6);
        assert.equal(B.currentRuleId, 5);
        assert.equal(B.currentDeploymentId, 6);
        assert.equal(typeof B.sampleBeacon(), 'boolean');
        assert.equal(typeof new B.Alert({ subject: 'x' }).date, 'string');
        void w;
    });

});

/******************************************************************************/

describe('ensighten, what it does not do', ( ) => {

    const watched = options => {
        const seen = { scripts: [], cookies: [], stored: [] };
        return Object.assign({}, options, {
            setup: win => {
                win.__seen = seen;
                win.eval([
                    'window.__kept = {',
                    '    open: window.open, Image: window.Image,',
                    '    fetch: window.fetch,',
                    '    createElement: document.createElement,',
                    '    appendChild: Node.prototype.appendChild,',
                    '    insertBefore: Node.prototype.insertBefore,',
                    '    setItem: Storage.prototype.setItem,',
                    '};',
                    'var jar = Object.getOwnPropertyDescriptor(',
                    '    Document.prototype, "cookie");',
                    'Object.defineProperty(document, "cookie", {',
                    '    configurable: true,',
                    '    get: function() { return jar.get.call(document); },',
                    '    set: function(value) {',
                    '        window.__seen.cookies.push(value);',
                    '        jar.set.call(document, value);',
                    '    },',
                    '});',
                    'Storage.prototype.setItem = function(name, value) {',
                    '    window.__seen.stored.push(name);',
                    '    return window.__kept.setItem.call(this, name, value);',
                    '};',
                    'Node.prototype.appendChild = function(node) {',
                    '    if ( node && node.tagName === "SCRIPT" ) {',
                    '        window.__seen.scripts.push(node.src || "inline");',
                    '    }',
                    '    return window.__kept.appendChild.call(this, node);',
                    '};',
                    'Node.prototype.insertBefore = function(node, before) {',
                    '    if ( node && node.tagName === "SCRIPT" ) {',
                    '        window.__seen.scripts.push(node.src || "inline");',
                    '    }',
                    '    return window.__kept.insertBefore.call(',
                    '        this, node, before);',
                    '};',
                ].join('\n'));
                if ( options && options.setup ) { options.setup(win); }
            },
        });
    };

    it('writes no cookie, at boot or afterwards', async ( ) => {
        const { w, B } = boot(watched({}));
        await settle(60);
        B.gateway.setConsentStatus('Analytics', true);
        B.gateway.setConsentStatuses({ Analytics: true, Marketing: true });
        B.gateway.setCookie('Analytics', '1');
        B.gateway.setCookies({ Analytics: '1' });
        B.gateway.saveTcf('TCF', 'x');
        B.gateway.setEnvironment('en-GB');
        B.gateway.resetEnvironment();
        await settle(30);
        assert.deepEqual(Array.from(w.__seen.cookies), []);
        assert.equal(w.document.cookie, '');
    });

    it('touches neither storage', async ( ) => {
        const { w, B } = boot(watched({}));
        await settle(60);
        B.gateway.allowTag('example.com');
        B.gateway.blockTag('other.example');
        B.gateway.clearTags();
        assert.deepEqual(Array.from(w.__seen.stored), []);
        assert.equal(w.localStorage.length, 0);
        assert.equal(w.sessionStorage.length, 0);
    });

    it('inserts no script, and still calls a waiting caller back', async ( ) => {
        const { w, B } = boot(watched({}));
        await settle(60);
        const ran = [];
        B.insertScript('https://nexus.ensighten.com/x/prod/code/t.js', false,
            { PageID: 'x' }, true);
        B.loadScriptCallback('https://nexus.ensighten.com/x/prod/code/t.js',
            ( ) => { ran.push('back'); });
        B.insertPageFiles([ '/x/prod/code/a.js', { src: '/b.js' } ]);
        B.getServerComponent({ one: 1 });
        await settle(60);
        assert.deepEqual(Array.from(w.__seen.scripts), []);
        assert.deepEqual(ran, [ 'back' ]);
    });

    it('sends no beacon for an error or an alert', ( ) => {
        const { B } = boot();
        B.reportException({ name: 'PageError', message: 'x' });
        B.generateAlert(new B.Alert({ subject: 'x', severity: 2 }));
        assert.equal(B.reportedErrors.length, 1);
        assert.equal(B.reportedAlerts.length, 1);
        // Their imageRequest puts the url on an Image and lets it fly. The
        // shape is kept; no url goes on it.
        const sent = B.imageRequest('https://nexus.ensighten.com/error/e.gif');
        assert.equal(sent.getAttribute('src'), null);
        assert.equal(B.reportedErrors[0].getAttribute('src'), null);
        assert.equal(B.reportedAlerts[0].getAttribute('src'), null);
    });

    it('patches nothing of the page, which their gateway does', async ( ) => {
        // Their enforcement wraps fetch, Request, Image and window.open to
        // hold a tag's requests until its category is consented. None of it
        // is replaced here - uBO's lists do that job - and a test says so
        // rather than leaving it to be discovered.
        const { w } = boot({
            setup: win => {
                win.eval('window.__kept = { open: window.open,' +
                    ' Image: window.Image, fetch: window.fetch,' +
                    ' Request: window.Request,' +
                    ' createElement: document.createElement,' +
                    ' appendChild: Node.prototype.appendChild };');
            },
        });
        await settle(60);
        const kept = w.__kept;
        assert.equal(w.open, kept.open);
        assert.equal(w.Image, kept.Image);
        assert.equal(w.fetch, kept.fetch);
        assert.equal(w.Request, kept.Request);
        assert.equal(w.document.createElement, kept.createElement);
        assert.equal(w.Node.prototype.appendChild, kept.appendChild);
    });

    it('dispatches no event of its own', async ( ) => {
        // Their gateway dispatches exactly one event in 350kB, a resize
        // after it re-enables a stylesheet, and no consent event at all:
        // a page hears about consent through registerConsentChangeCallback.
        const seen = [];
        const { w, B } = boot({
            setup: win => {
                const kept = win.EventTarget.prototype.dispatchEvent;
                win.EventTarget.prototype.dispatchEvent = function(ev) {
                    seen.push(ev.type);
                    return kept.call(this, ev);
                };
            },
        });
        await settle(60);
        B.gateway.setConsentStatus('Analytics', true);
        B.gateway.updatePreferences();
        await settle(30);
        const mine = seen.filter(name =>
            name !== 'load' && name !== 'DOMContentLoaded' &&
            name !== 'readystatechange');
        assert.deepEqual(mine, []);
        void w;
    });

});

/******************************************************************************/

describe('ensighten, the consent answers', ( ) => {

    it('answers a refusal for any category, in their shape', ( ) => {
        const { B } = boot();
        // Their shape: { categoryEnabled, tags }, and it answers for any
        // name, because a tenant's categories are its own free text -
        // "Strictly Necessary Cookies" and "Analytics and Customization"
        // are both real ones.
        for ( const name of [
            'Marketing', 'Targeting Cookies', 'Analytics and Customization',
            'Something No Tenant Has Ever Used',
        ] ) {
            const one = B.gateway.getConsentStatus(name);
            assert.equal(one.categoryEnabled, false, name);
            assert.equal(Array.from(one.tags).length, 0, name);
        }
        // With a tag name theirs answers that tag's entry, and there is no
        // tag in any category here.
        assert.equal(B.gateway.getConsentStatus('Marketing', 'a.example'),
            undefined);
    });

    it('lists the categories it has been told about, and no others', ( ) => {
        // Nothing is known on a first visit, because a tenant's list lives
        // only in the file being replaced. An earlier version published a
        // six-name union as a superset and named nothing a tenant has on
        // two of the five builds read.
        const { B } = boot();
        assert.deepEqual(Array.from(B.gateway.getCookieTypes()), []);
        assert.deepEqual(JSON.parse(JSON.stringify(
            B.gateway.getConsentStatus())), {});
        assert.deepEqual(JSON.parse(JSON.stringify(
            B.gateway.getUserPreferences())), {});
        for ( const name of [ 'Analytics', 'Marketing', 'Social Media' ] ) {
            assert.equal(Array.from(B.gateway.getCookieTypes())
                .includes(name), false, name);
        }
        // Asking about one is being told its name.
        B.gateway.getCookie('Targeting Cookies');
        B.gateway.getConsentStatus('Performance Cookies');
        assert.deepEqual(Array.from(B.gateway.getCookieTypes()),
            [ 'Targeting Cookies', 'Performance Cookies' ]);
        const prefs = B.gateway.getUserPreferences();
        assert.deepEqual(JSON.parse(JSON.stringify(prefs)), {
            'Targeting Cookies': '0', 'Performance Cookies': '0',
        });
        // And the environment's defaults keep up with it, as theirs are
        // one list per environment.
        assert.deepEqual(
            JSON.parse(JSON.stringify(
                B.gateway.getActiveEnvironment().optVals)),
            { 'Targeting Cookies': 0, 'Performance Cookies': 0 }
        );
    });

    it('answers "0" for a category and absent for their bookkeeping', ( ) => {
        // Their own LOCALE, BANNER_VIEWED and the rest live under the same
        // prefix as a category and are not one, so they are the names
        // answered as having no record - everything else is a category.
        const { B } = boot();
        assert.equal(B.gateway.getCookie('Analytics'), '0');
        assert.equal(B.gateway.getCookie('Strictly Necessary Cookies'), '0');
        for ( const name of [
            'LOCALE', 'BANNER_VIEWED', 'BANNER_LOADED', 'MODAL_VIEWED',
            'MODAL_LOADED', 'GPC', 'GPCC', 'GPC_NOTIFICATION_VIEWED',
            'GPC_NOTIFICATION_LOADED',
        ] ) {
            assert.equal(B.gateway.getCookie(name), undefined, name);
        }
        assert.equal(B.gateway.getUserPreference('Analytics'), '0');
        assert.equal(B.gateway.getUserPreference('MODAL_VIEWED'), undefined);
        // And a bookkeeping name is not learned as a category by asking.
        assert.equal(Array.from(B.gateway.getCookieTypes())
            .includes('LOCALE'), false);
        // Nor is junk. Theirs throws on a non-string, because
        // _parseCookieSuffix calls replace on it; this answers absent and
        // learns nothing, where an earlier version answered '0' and listed
        // "undefined" as one of the tenant's categories.
        for ( const junk of [ undefined, null, 7, '', {} ] ) {
            assert.equal(B.gateway.getCookie(junk), undefined,
                String(junk));
        }
        // The two real names asked for above are there and nothing else is.
        assert.deepEqual(Array.from(B.gateway.getCookieTypes()),
            [ 'Analytics', 'Strictly Necessary Cookies' ]);
    });

    // Their record is <CLIENT>_ENSIGHTEN_PRIVACY_<type>, spaces to
    // underscores, written by their own setDefaultConsent at every page
    // load - so a visitor who accepted before this file was in the way
    // still has one, and nothing reads it any more.
    it('reads a tenant category out of a record it finds', ( ) => {
        // The client in their cookie is their configuration's info.name and
        // not the segment in the url: cq_powtoon's path says cq_powtoon and
        // its own config says cq-powtoon. So the record is found by their
        // prefix, which is why the hyphen form below is the one tested.
        const { B, w } = boot({
            src: 'https://nexus.ensighten.com/cq_powtoon/prod/Bootstrap.js',
            setup: win => {
                win.document.cookie =
                    'CQ-POWTOON_ENSIGHTEN_PRIVACY_Analytics=1';
                win.document.cookie =
                    'CQ-POWTOON_ENSIGHTEN_PRIVACY_Paid_Media=1';
            },
        });
        // The category the tenant named is added to the answers - and
        // answered no, not the yes in the jar.
        const types = Array.from(B.gateway.getCookieTypes());
        assert.equal(types.includes('Paid Media'), true);
        assert.equal(B.gateway.getCookie('Paid Media'), '0');
        assert.equal(B.gateway.getConsentStatus('Analytics').categoryEnabled,
            false);
        assert.equal(B.gateway.getUserPreferences().Analytics, '0');
        // And the record is left exactly where it was.
        assert.match(w.document.cookie,
            /CQ-POWTOON_ENSIGHTEN_PRIVACY_Analytics=1/);
        // Their consent manager's default is the refusal over what was
        // known when the gateway went up, which is what a record names.
        const gcm = B.gateway.googleConsentManager;
        assert.equal(gcm.defaultConsent.Analytics.categoryEnabled, false);
        assert.equal(gcm.defaultConsent['Paid Media'].categoryEnabled, false);
    });

    it('grants nothing, and fires no change callback', async ( ) => {
        const { B } = boot();
        const seen = [];
        B.gateway.registerConsentChangeCallback(diff => { seen.push(diff); });
        B.gateway.registerConsentChangeCallback(diff => { seen.push(diff); },
            { replayInitEvents: true });
        await B.gateway.setConsentStatus('Analytics', true);
        await B.gateway.setConsentStatuses({ Analytics: true });
        B.gateway.blockAllCategories();
        B.gateway.updatePreferences();
        await settle(40);
        assert.deepEqual(seen, []);
        assert.equal(B.gateway.getConsentStatus('Analytics').categoryEnabled,
            false);
        assert.equal(B.gateway.getUserPreferences().Analytics, '0');
    });

    it('answers the rest of their gateway without throwing', ( ) => {
        const { B } = boot();
        const g = B.gateway;
        assert.equal(g.getVersion(), '2.3.832');
        assert.equal(g.singleton, true);
        assert.equal(g.isWhitelist(), true);
        assert.equal(g.getCookieRetentionPeriod(), 31536000000);
        g.setCookieRetentionPeriod('86400000');
        assert.equal(g.getCookieRetentionPeriod(), 86400000);
        g.setCookieRetentionPeriod('not a number');
        assert.equal(g.getCookieRetentionPeriod(), 86400000);
        assert.equal(g.getCookieDomain(), 'clickcease.com');
        assert.equal(g.getCookieDomainPath(), '/');
        g.setCookieDomain('.example.com');
        g.setCookieDomainPath('/app');
        assert.equal(g.getCookieDomain(), '.example.com');
        assert.equal(g.getCookieDomainPath(), '/app');
        assert.equal(Array.from(g.getInteractedTags()).length, 0);
        assert.equal(Array.from(g.flushReports()).length, 0);
        const history = g.getHistory();
        assert.deepEqual(Object.keys(history).sort(), [ 'before', 'complete' ]);
        const list = g.getList();
        assert.deepEqual(Array.from(list.CUSTOM_ALLOW), []);
        assert.deepEqual(Array.from(list.CUSTOM_BLOCK), []);
        // A category nobody has named is not a KEY of the list, which is
        // what keeps the list honest - and it still answers, which is what
        // keeps a page that indexes it working.
        assert.equal(Object.keys(list).includes('Analytics'), false);
        assert.deepEqual(Array.from(list.Analytics), []);
        B.gateway.getCookie('Analytics');
        assert.equal(Object.keys(B.gateway.getList()).includes('Analytics'),
            true);
        assert.equal(g.allowTag('a.example'), 'a.example');
        assert.equal(g.blockTag('b.example'), 'b.example');
        assert.deepEqual(Array.from(g.getList().CUSTOM_ALLOW), []);
        assert.equal(g.addCustomReportingEvent({ name: 'x' }), undefined);
        assert.equal(g.enableBotAndFraudProtectionReason, undefined);
    });

    it('answers a category nobody has named, by any of the map calls', ( ) => {
        // The access their own docs read like -
        // getConsentStatus().<category>.categoryEnabled - threw on a first
        // visit once the invented six-name list went, which the superset had
        // been hiding on the three of eight tenants whose categories were in
        // it. The map forms answer for any category now, for every tenant,
        // while their key lists stay honest.
        const { B } = boot();
        const g = B.gateway;
        for ( const name of [
            'Analytics', 'Targeting Cookies', 'Analytics and Customization',
            'Advertising and Targeting', 'Preference',
        ] ) {
            assert.equal(g.getConsentStatus()[name].categoryEnabled, false,
                name);
            assert.equal(g.getUserPreferences()[name], '0', name);
            assert.deepEqual(Array.from(g.getList()[name]), [], name);
            assert.equal(g.getActiveEnvironment().optVals[name], 0, name);
        }
        // Their bookkeeping is still not a category, by any of them.
        assert.equal(g.getConsentStatus().LOCALE, undefined);
        assert.equal(g.getUserPreferences().MODAL_VIEWED, undefined);
        // Nothing was learned by being asked through a map, so the lists
        // are still empty and Object.keys still tells the truth.
        assert.deepEqual(Array.from(g.getCookieTypes()), []);
        assert.deepEqual(Object.keys(g.getUserPreferences()), []);
        // And the object still behaves like an object. The asymmetry is
        // deliberate and is the whole design: indexing is tolerant, so a
        // page that reads a category works on any tenant, while everything
        // that ENUMERATES stays honest, so a page that iterates renders
        // nothing rather than something invented.
        const prefs = g.getUserPreferences();
        assert.equal(typeof prefs.hasOwnProperty, 'function');
        assert.equal(prefs.Analytics, '0');
        assert.equal('Analytics' in prefs, false);
        assert.equal(Object.prototype.hasOwnProperty.call(prefs, 'Analytics'),
            false);
        assert.deepEqual(JSON.parse(JSON.stringify(prefs)), {});
        assert.deepEqual(JSON.parse(JSON.stringify({ ...prefs })), {});
        assert.deepEqual(Object.keys(prefs), []);
        const walked = [];
        for ( const key in prefs ) { walked.push(key); }
        assert.deepEqual(walked, []);
        assert.equal(prefs[Symbol.iterator], undefined);
        // A page writing through it writes through to the object, and what
        // it wrote is then a key like any other.
        const env = g.getActiveEnvironment();
        env.optVals['Written By Page'] = 1;
        assert.equal(env.optVals['Written By Page'], 1);
        assert.deepEqual(Object.keys(env.optVals), [ 'Written By Page' ]);
        assert.deepEqual(
            JSON.parse(JSON.stringify(g.getConsentStatus())), {});
    });

    it('answers an environment a page can read back', ( ) => {
        const { B } = boot();
        const g = B.gateway;
        const env = g.getActiveEnvironment();
        // The locale is the page's own lang attribute, which is the shape
        // theirs uses - "en" and "en-US" on the two tenants.
        assert.equal(g.getActiveLocale(), 'en-GB');
        assert.equal(env.languageCode, 'en-GB');
        assert.deepEqual(Array.from(g.getAvailableLocales()), [ 'en-GB' ]);
        assert.equal(g.environmentExists('en-GB'), true);
        assert.equal(g.environmentExists('de'), false);
        assert.equal(g.environment, env);
        // Their optVals is the per-category default, and every one is a
        // refusal here.
        for ( const name of Object.keys(env.optVals) ) {
            assert.equal(env.optVals[name], 0, name);
        }
        // Theirs is the jsVar or url rule that picks the environment, and
        // all five builds carry one. There is one here, so nothing picks it.
        assert.equal(Object.keys(env).includes('condition'), true);
        assert.equal(env.condition, null);
        assert.equal(env.enablePrivacyNotice, false);
        assert.equal(env.enableConsentModal, false);
        assert.equal(env.enableTCF, false);
    });

    it('opens no UI, and does not throw where theirs does', ( ) => {
        // Theirs throws "Ensighten API Error: No gateway environment found"
        // out of every one of these when it has no environment, and an
        // Error out of a click handler takes the page's own code with it.
        const { B, w } = boot();
        const g = B.gateway;
        for ( const name of [
            'openBanner', 'closeBanner', 'openModal', 'closeModal',
            'openGpcNotification', 'closeGpcNotification',
            'openDoNotSellModal', 'openRequestDataModal',
            'openDeleteDataModal', 'sendCCPAEvent', 'clearTags',
        ] ) {
            assert.doesNotThrow(( ) => { g[name](); }, name);
        }
        assert.equal(w.document.getElementById('ensNotifyBanner'), null);
        assert.equal(w.document.getElementById('ensModalWrapper'), null);
    });

    it('uses a banner or modal the page supplies for itself', ( ) => {
        // Their setOpenBanner replaces their opener with the page's. A page
        // that has its own UI gets it opened.
        const { B } = boot();
        const ran = [];
        B.gateway.setOpenBanner(( ) => { ran.push('banner'); });
        B.gateway.setOpenModal(( ) => { ran.push('modal'); });
        B.gateway.openBanner();
        B.gateway.openModal();
        assert.deepEqual(ran, [ 'banner', 'modal' ]);
    });

    it('takes its templates off the hooks object, as theirs does', ( ) => {
        const { B } = boot();
        assert.equal(B.gateway.templateManager.getTemplate('BANNER_HTML'), '');
        B.privacy.templates = { BANNER_HTML: '<div id="ensNotifyBanner">' };
        assert.equal(B.gateway.templateManager.getTemplate('BANNER_HTML'),
            '<div id="ensNotifyBanner">');
    });

    it('carries their always-allowed bucket as a key of the list', ( ) => {
        // Their defaultCategory is "default", and their own code pushes the
        // page host and their two reporting hosts into it on a whitelist
        // tenant. The key is here; the entries are not, because no
        // filtering decision is being made.
        const { B } = boot();
        const list = B.gateway.getList();
        // The KEY is the assertion: the map answers for any category name,
        // so a value test here would pass with the bucket missing.
        assert.equal(Object.keys(list).includes('default'), true);
        assert.deepEqual(Array.from(list['default']), []);
        // And it is not a category: it is in none of the thirteen
        // cookieTypes lists, so asking about it does not learn it and the
        // consent map does not carry it.
        assert.equal(B.gateway.getCookie('default'), undefined);
        assert.equal(B.gateway.getConsentStatus()['default'], undefined);
        assert.equal(Array.from(B.gateway.getCookieTypes())
            .includes('default'), false);
    });

    it('takes a template by their enum number as well as by name', ( ) => {
        // Their getTemplate is indexed by the number their enum declares -
        // their own callers pass ha.COOKIE_MODAL_CSS - while the templates
        // a page supplies are keyed by name.
        const { B } = boot();
        B.privacy.templates = {
            BANNER_CSS: '.ensNotifyBanner{}',
            COOKIE_MODAL_HTML: '<div class="ensModal">',
        };
        assert.equal(B.gateway.templateManager.getTemplate(0),
            '.ensNotifyBanner{}');
        assert.equal(B.gateway.templateManager.getTemplate(10),
            '<div class="ensModal">');
        assert.equal(B.gateway.templateManager.getTemplate('BANNER_CSS'),
            '.ensNotifyBanner{}');
        assert.equal(B.gateway.templateManager.getTemplate(4), '');
        assert.equal(B.gateway.templateManager.useLocalTemplates, false);
        // The member whose only job is to throw theirs.
        assert.throws(
            ( ) => { B.gateway.templateManager.getModalBannerError(); },
            /Your modal template is not implemented/
        );
    });

    it('does not create their undeclared gateway global', ( ) => {
        // Their own `gateway = new Gateway(...)` has no var, so window.gateway
        // is a 53-member internal object on every page they run on - 21 of
        // them not on the published copy, and the published copy's own
        // members reached through sub-objects there instead. Nothing in
        // either build reads it, the name is generic enough to collide, and
        // standing in for it would be mostly invention.
        const { w } = boot();
        assert.equal(w.gateway, undefined);
    });

    it('says their deprecation warnings, and only on those calls', ( ) => {
        const { B, lines } = boot();
        assert.deepEqual(lines.filter(one => one[0] === 'warn'), []);
        B.gateway.setCookie('Analytics', '1');
        B.gateway.setCookies({ Analytics: '1' });
        B.gateway.getUserPreference('Analytics');
        const said = lines.filter(one => one[0] === 'warn').map(one => one[1]);
        assert.equal(said.length, 3);
        assert.match(said[0], /^The setCookie api is deprecated/);
        assert.match(said[1], /^The setCookies api is deprecated/);
        assert.match(said[2], /^The getUserPreference api is deprecated/);
    });

});

/******************************************************************************/

describe('ensighten, the hooks a page can hang on it', ( ) => {

    it('creates the hooks object, because their tenant code does', ( ) => {
        const { B } = boot();
        assert.equal(typeof B.privacy, 'object');
        // Their tenant tag sets these three from a geolocation request -
        // t.nc0.co/pc/<client>/privacy - and no request is made here, so
        // they are absent rather than guessed.
        assert.equal(B.privacy.gdpr, undefined);
        assert.equal(B.privacy.country, undefined);
        assert.equal(B.privacy.isStaff, undefined);
    });

    it('calls the three init hooks in their order, once each', async ( ) => {
        const seen = [];
        const { w } = boot({
            setup: win => {
                win.eval([
                    'window.Bootstrapper = { privacy: {',
                    '    onBeforeInit: function(c) {',
                    '        window.__seen.push("before:" + c.info.name); },',
                    '    onAfterInitInternal: function() {',
                    '        window.__seen.push("internal"); },',
                    '    onAfterInit: function() {',
                    '        window.__seen.push("after"); },',
                    '} };',
                ].join('\n'));
                win.__seen = seen;
            },
        });
        assert.deepEqual(seen,
            [ 'before:clickcease', 'internal', 'after' ]);
        assert.equal(typeof w.Bootstrapper.bindImmediate, 'function');
        // And not again when the second pass comes round at
        // DOMContentLoaded, which is there for hooks defined below the tag.
        await settle(60);
        assert.deepEqual(seen,
            [ 'before:clickcease', 'internal', 'after' ]);
    });

    it('answers a hook the page defines below the tag, once', async ( ) => {
        // At document_start the page below has not run, so a hook an inline
        // script is about to define cannot be seen - the second pass is for
        // the scriptlet delivery, which arrives before the page instead of
        // in its place.
        const seen = [];
        const { w } = bootEarly({
            body: '<script>window.Bootstrapper.privacy.onAfterInit =' +
                ' function() { window.__seen.push("late"); };</script>',
            setup: win => { win.__seen = seen; },
        });
        await settle(60);
        assert.deepEqual(seen, [ 'late' ]);
        // At most once, which is the whole reason the pass is guarded.
        w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
        await settle(30);
        assert.deepEqual(seen, [ 'late' ]);
    });

    it('flushes an after-init callback on a tick, as theirs does', async ( ) => {
        const { B } = boot();
        const seen = [];
        B.gateway.registerOnAfterInitCallback(( ) => { seen.push('one'); });
        B.gateway.registerOnAfterInitCallback(( ) => { seen.push('two'); });
        B.gateway.registerOnAfterInitCallback('not a function');
        assert.deepEqual(seen, []);
        await settle(40);
        assert.deepEqual(seen, [ 'one', 'two' ]);
    });

    it('keeps a throwing hook out of the rest of the boot', ( ) => {
        const { w } = boot({
            setup: win => {
                win.eval('window.Bootstrapper = { privacy: {' +
                    ' onAfterInit: function() { throw new Error("x"); }' +
                    '} };');
            },
        });
        assert.equal(typeof w.Bootstrapper.gateway.getVersion, 'function');
        assert.equal(w.Bootstrapper.reportedErrors.length, 1);
    });

});

/******************************************************************************/

describe('ensighten, google consent mode', ( ) => {

    it('pushes their marker and a denied default', ( ) => {
        // The page this was read on - app.clickcease.com/login - loads its
        // own GTM and Segment BELOW the Ensighten tag, and their gateway's
        // first act is a gtag consent default. Pushing nothing would leave
        // a Google tag at its own implicit grant.
        const { w } = boot();
        const layer = Array.from(w.dataLayer).map(one => Array.from(one));
        assert.equal(layer.length, 2);
        assert.deepEqual(layer[0], [ 'set', 'developer_id.dNjQwYj', true ]);
        assert.equal(layer[1][0], 'consent');
        assert.equal(layer[1][1], 'default');
        assert.deepEqual(JSON.parse(JSON.stringify(layer[1][2])), {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            functionality_storage: 'granted',
            personalization_storage: 'denied',
            security_storage: 'granted',
        });
    });

    it('keeps a default the page sent first, as consent mode does', ( ) => {
        const { w, lines } = boot({
            before: '<script>window.dataLayer = [ [ "consent", "default", ' +
                '{ ad_storage: "granted" } ] ];</script>',
        });
        const layer = Array.from(w.dataLayer).map(one => Array.from(one));
        assert.equal(layer.length, 1);
        assert.equal(layer[0][2].ad_storage, 'granted');
        assert.match(lines[0][1], / gcm=kept /);
    });

    it('keeps a page data layer that is already there', ( ) => {
        const { w } = boot({
            before: '<script>window.dataLayer = [ { event: "gtm.js" } ];' +
                '</script>',
        });
        const layer = Array.from(w.dataLayer);
        assert.equal(layer.length, 3);
        assert.equal(layer[0].event, 'gtm.js');
    });

    it('leaves a page data layer that is not an array alone', ( ) => {
        // Theirs is window[name] = window[name] || [], so a page value that
        // is not an array is kept and their own push throws into a
        // console.error. Nothing is pushed either way; replacing the page's
        // object would be the louder mistake.
        const { w, lines } = boot({
            before: '<script>window.dataLayer = { mine: true };</script>',
        });
        assert.equal(Array.isArray(w.dataLayer), false);
        assert.equal(w.dataLayer.mine, true);
        assert.match(lines[0][1], / gcm=off /);
    });

    it('does not touch the data layer on a page that is not theirs', ( ) => {
        // The scriptlet delivery puts this on every page a list names, so a
        // page with no Ensighten tag has to be left alone.
        const { w, lines } = boot({ src: null, scriptlet: true });
        assert.equal(w.dataLayer, undefined);
        assert.match(lines[0][1], / from=none client=unknown gcm=off /);
        // And the surface is still there, because a page that calls into it
        // is why this exists.
        assert.equal(typeof w.Bootstrapper.bindImmediate, 'function');
        assert.equal(w.Bootstrapper.ensightenOptions.client, '');
    });

    it('publishes all sixteen of their consent manager members', ( ) => {
        const { B } = boot();
        const gcm = B.gateway.googleConsentManager;
        assert.deepEqual(Object.keys(gcm).sort(), [
            'checkCMP', 'consent', 'consentTypes', 'dataLayer',
            'defaultConsent', 'gcmPreviousState', 'gcm_options',
            'getGCMState', 'gtag', 'init', 'initGoogleConsent',
            'isGcmEnabled', 'retrievePartialGcm', 'setDefaultGcmOptions',
            'setGTag', 'updateGoogleConsent',
        ]);
        assert.equal(gcm.dataLayer, 'dataLayer');
        assert.equal(gcm.setGTag(), gcm.gtag);
        // Theirs skips its update call on an empty current consent, which
        // is what there is.
        assert.deepEqual(JSON.parse(JSON.stringify(gcm.consent)), {});
        // And the default is the refusal map, which names what was known
        // when the gateway went up - nothing, on a first visit.
        assert.deepEqual(JSON.parse(JSON.stringify(gcm.defaultConsent)), {});
        const partial = gcm.retrievePartialGcm(
            { ad_storage_category: 'Marketing', ad_storage: '' },
            name => name.includes('_category')
        );
        assert.deepEqual(JSON.parse(JSON.stringify(partial)),
            { ad_storage_category: 'Marketing' });
    });

    it('publishes their consent manager, with its seven types', ( ) => {
        const { B } = boot();
        const gcm = B.gateway.googleConsentManager;
        assert.equal(gcm.isGcmEnabled, true);
        assert.deepEqual(Array.from(gcm.consentTypes), [
            'ad_storage', 'ad_user_data', 'ad_personalization',
            'analytics_storage', 'functionality_storage',
            'personalization_storage', 'security_storage',
        ]);
        // Their mapping of type to tenant category is in the file being
        // replaced; there is nothing honest to put in its place.
        assert.equal(gcm.gcm_options, null);
        assert.equal(gcm.getGCMState().ad_storage, 'denied');
        assert.equal(typeof gcm.gtag, 'function');
    });

});

/******************************************************************************/

describe('ensighten, finding the tenant', ( ) => {

    const clientOf = options => boot(options).B.ensightenOptions;

    it('reads the publish path a tenant is not in production on', ( ) => {
        const o = clientOf({
            src: 'https://nexus.ensighten.com/cq_powtoon/staging/Bootstrap.js',
        });
        assert.equal(o.client, 'cq_powtoon');
        assert.equal(o.publishPath, 'staging');
    });

    it('takes prod for the two-segment form their own code matches', ( ) => {
        const o = clientOf({
            src: 'https://nexus.ensighten.com/clickcease/Bootstrap.js',
        });
        assert.equal(o.client, 'clickcease');
        assert.equal(o.publishPath, 'prod');
    });

    it('answers isPublic off the publish path, as their builds do', ( ) => {
        // 1 on clickcease/prod, cq_powtoon/prod and RSA/prod; 0 on
        // rws/privacy_b2c_stage and uw-nihonhotel/tokyostationhotel.
        assert.equal(clientOf({}).isPublic, 1);
        assert.equal(clientOf({
            src: 'https://nexus.ensighten.com/rws/privacy_b2c_stage/' +
                'Bootstrap.js',
        }).isPublic, 0);
        assert.equal(clientOf({
            src: 'https://nexus.ensighten.com/uw-nihonhotel/' +
                'tokyostationhotel/Bootstrap.js',
        }).isPublic, 0);
    });

    it('reads their staging host as readily as production', ( ) => {
        const o = clientOf({
            src: 'https://nexus-test.ensighten.com/clickcease/prod/' +
                'Bootstrap.js',
        });
        assert.equal(o.nexus, 'nexus-test.ensighten.com');
        assert.equal(o.client, 'clickcease');
    });

    it('reads a tenant serving it first-party', ( ) => {
        // Their options carry nexus:"" and a relative serverComponent on one
        // of the two tenants read, and their getDynamicDomain then takes the
        // host off this same element.
        const o = clientOf({
            src: 'https://www.example.com/cq_powtoon/prod/Bootstrap.js',
            url: 'https://www.example.com/pricing',
        });
        assert.equal(o.nexus, 'www.example.com');
        assert.equal(o.client, 'cq_powtoon');
    });

    it('skips the sha segment their subresource integrity path adds', ( ) => {
        const o = clientOf({
            src: 'https://nexus.ensighten.com/clickcease/prod/' +
                'sha256abc/Bootstrap.js',
        });
        assert.equal(o.client, 'clickcease');
        assert.equal(o.publishPath, 'prod');
    });

    it('finds the tag by scanning, with no currentScript', ( ) => {
        const { B, lines } = boot({ scriptlet: true });
        assert.equal(B.ensightenOptions.client, 'clickcease');
        assert.match(lines[0][1], / from=scan /);
    });

});

/******************************************************************************/

describe('ensighten, what it leaves running', ( ) => {

    // A user with the network rule AND the scriptlet gets this twice, so
    // the measurements below are taken over a whole lifecycle and the
    // second copy is asserted to be inert.
    const measure = w => {
        const seen = {
            timeouts: 0, intervals: 0, frames: 0,
            window: [], document: [], observers: 0, images: 0, cookies: [],
        };
        const kept = {
            st: w.setTimeout, si: w.setInterval,
            raf: w.requestAnimationFrame,
            wal: w.addEventListener, dal: w.document.addEventListener,
            mo: w.MutationObserver, img: w.Image,
        };
        w.setTimeout = function(...args) {
            seen.timeouts += 1;
            return kept.st.apply(this, args);
        };
        w.setInterval = function(...args) {
            seen.intervals += 1;
            return kept.si.apply(this, args);
        };
        w.requestAnimationFrame = function(...args) {
            seen.frames += 1;
            return kept.raf ? kept.raf.apply(this, args) : 0;
        };
        w.addEventListener = function(type, ...args) {
            seen.window.push(type);
            return kept.wal.call(this, type, ...args);
        };
        w.document.addEventListener = function(type, ...args) {
            seen.document.push(type);
            return kept.dal.call(this, type, ...args);
        };
        w.MutationObserver = function(fn) {
            seen.observers += 1;
            return new kept.mo(fn);
        };
        w.Image = function(...args) {
            seen.images += 1;
            return new kept.img(...args);
        };
        const jar = Object.getOwnPropertyDescriptor(
            w.Document.prototype, 'cookie');
        Object.defineProperty(w.document, 'cookie', {
            configurable: true,
            get: ( ) => jar.get.call(w.document),
            set: value => {
                seen.cookies.push(value);
                jar.set.call(w.document, value);
            },
        });
        return seen;
    };

    it('installs no interval, no observer and two one-shot listeners',
        async ( ) => {
        // Theirs ends on window.setInterval(testAll, 100), which runs for
        // the life of the tab. Nothing here does, and the bounded poll that
        // stands in for it is three one-shot timers per change.
        let seen = null;
        const { B } = boot({ setup: win => { seen = measure(win); } });
        for ( let round = 0; round < 3; round += 1 ) {
            const n = round * 100;
            B.bindImmediate(( ) => { }, n + 1, n + 2, -1);
            B.bindDOMLoaded(( ) => { }, n + 3, n + 4, -1);
            B.bindDependencyImmediate(
                ( ) => { }, n + 5, [ n + 1 ], n + 6, [ n + 2 ], -1);
            B.bindAndGroup(function() { }, 'immediate',
                n + 7, n + 8, -1, null, undefined, [ n + 1 ], [ n + 2 ]);
            B.registerDataDefinition(( ) => { }, 'dd' + round);
            B.setPageSpecificDataDefinitionIds([ 'dd' + round ]);
            await B.gateway.setConsentStatus('Analytics', true);
            B.gateway.getConsentStatus();
            B.gateway.openBanner();
            B.gateway.registerOnAfterInitCallback(( ) => { });
            B.testAll();
            await settle(20);
        }
        // Past the last pass of the bounded poll, which is 2s.
        await settle(2300);
        assert.equal(seen.intervals, 0);
        assert.equal(seen.frames, 0);
        assert.equal(seen.observers, 0);
        assert.deepEqual(seen.window, [ 'load' ]);
        assert.deepEqual(seen.document, [ 'DOMContentLoaded' ]);
        // Their error and alert paths make an Image each. Neither fires
        // unless something throws, and nothing did.
        assert.equal(seen.images, 0);
        assert.deepEqual(seen.cookies, []);
        // Every timer is one-shot, and they are bounded by what the page
        // did rather than by time.
        assert.ok(seen.timeouts > 0 && seen.timeouts < 120, seen.timeouts);
    });

    it('grows only with what the page asked for', async ( ) => {
        const { B } = boot();
        for ( let round = 0; round < 4; round += 1 ) {
            const n = round * 100;
            B.bindImmediate(( ) => { }, n + 1, n + 2, -1);
            B.gateway.getConsentStatus();
            B.gateway.getUserPreferences();
            B.gateway.getCookie('Analytics');
            B.gateway.updatePreferences();
            B.gateway.flushReports();
            B.testAll();
        }
        await settle(40);
        // One rule per registration, one id per run, and one category for
        // the one name that was asked about four times.
        assert.equal(B.getRuleList().length, 4);
        assert.equal(Array.from(B.getRunRuleIds()).length, 4);
        assert.equal(Array.from(B.gateway.getCookieTypes()).length, 1);
        assert.equal(B.reportedErrors.length, 0);
        assert.equal(B.reportedAlerts.length, 0);
        // And nothing accumulates in the data layer either: the consent
        // default goes in once.
        assert.equal(Array.from(B.dataDefinitionIds).length, 0);
    });

    it('is inert when a user has the rule and the scriptlet both',
        async ( ) => {
        const { w, lines, B } = boot();
        const again = ( ) => {
            const el = w.document.querySelector('script[src]');
            new w.Function('el', [
                "Object.defineProperty(document, 'currentScript', " +
                    '{ value: el, configurable: true });',
                code,
            ].join(''))(el);
        };
        again();
        again();
        assert.equal(w.Bootstrapper, B);
        // One line, so one install - and no second consent default, which
        // consent mode would ignore and a reader would have to explain.
        assert.equal(lines.filter(one => one[0] === 'info').length, 1);
        assert.equal(Array.from(w.dataLayer).length, 2);
        await settle(40);
        assert.equal(Array.from(w.dataLayer).length, 2);
    });

    it('does not re-enter itself when a rule drives the engine', ( ) => {
        // Their execute() calls testAll in a finally, so a rule that calls
        // it too is the ordinary case. hasRun is not set until after the
        // code returns, which is why the runTime check is what stops the
        // recursion.
        const { B } = boot();
        const ran = [];
        B.bindImmediate(function() {
            ran.push('outer');
            B.testAll();
            B.bindImmediate(( ) => { ran.push('inner'); }, 601, 602, -1);
            B.testAll();
            B.testAll();
        }, 600, 603, -1);
        assert.deepEqual(ran, [ 'outer', 'inner' ]);
        assert.equal(Array.from(B.getRunRuleIds()).length, 2);
    });

});
