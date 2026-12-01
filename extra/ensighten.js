/// ensighten.js
// Resource replacement for the Ensighten / CHEQ Bootstrap.js, the file a
// tenant's whole deployment ships in: nexus.ensighten.com/<client>/<env>/
// Bootstrap.js. It is two things in one file - their Bootstrapper tag
// manager, and the CHEQ privacy gateway that decides which tags may run -
// and on top of both sit the tenant's own compiled tags, inline.
// Not a cookie-consent resource in the src/ sense: it lives outside src/
// and is not built into dist/ by tools/build.mjs. Hand-maintained, ship
// as-is.
// THE NOTES ARE IN extra/ensighten.md - the thirteen builds that were read,
// every member of both surfaces and where it came from, and what each
// decision traded. What follows is only what is needed to change this
// file safely.
// --
// THE RULES
//   ||nexus.ensighten.com/*/Bootstrap.js$script,redirect=ensighten.js
//   ||nexus-test.ensighten.com/*/Bootstrap.js$script,redirect=ensighten.js
// Their staging host serves a real build of the same tenant - checked, 350306
// bytes for clickcease - so it needs the line as much as production does.
// A tenant may serve the same path from its own host instead: the file's own
// options carry nexus:"" and a relative serverComponentLocation, and their
// getDynamicDomain then reads the host off the script element. That cannot be
// reached by a generic rule, so a first-party deployment is one more line,
// written against a url somebody has seen, the way extra/tealium.js does it.
// Do not widen either rule to the host or to /*/Bootstrap.js: that path shape
// is not Ensighten's alone.
// Replace this file, not what it fetches. serverComponent.php is asked for
// the page's extra files, and the two whose server component was fetched
// answer in two different protocols - v14 fetches JSON, v9 inserts the
// answer as a script and lets it call back into the core. Both are in the
// .md.
// With the bootstrap replaced neither is asked for at all.
// --
// WHAT A PAGE KEEPS, and it is two surfaces, not one
//   window.Bootstrapper - their tag manager: the bind* and bindDependency*
//     family, the rule engine behind it, the execution states, the data
//     definitions, the variables, and the error and alert paths with the
//     requests taken out.
//   Bootstrapper.gateway - the privacy gateway's fifty-five members, the
//     union of the three generations whose published list was read.
//     NOT EVERY TENANT HAS ONE: five of the thirteen builds read are tag
//     manager only, with no gateway, no ensClientConfig and no
//     ensBrowserSupported, and nothing on the page says which kind of
//     tenant it is. This publishes it on all of them, so a page that
//     feature-detects it on one of those five takes the privacy path
//     where theirs would not have. The .md has the reasoning.
//     getConsentStatus, getUserPreferences, setConsentStatus, the modal and
//     banner openers, the tag allow and block calls, the reporting calls.
//   Bootstrapper.privacy - the hooks object a page may hang onBeforeInit,
//     onAfterInit and the banner and modal callbacks off. It is created
//     here because theirs is, and the hooks are called in their order.
// Their other globals: ensBootstraps (their registry), ensClientConfig and
// ensBrowserSupported, both of which they create by assigning with no
// declaration at all. The fourth of those is window.gateway - theirs is
// the INTERNAL gateway object, 53 members of which 21 are not on the
// published copy - and it is deliberately not created here: nothing in
// either build reads it, standing in for it would be mostly invention, and
// the name is generic enough to collide on a page that is not a tenant's.
// A test asserts its absence so the decision stays visible.
// What it loses is the whole deployment: every tag, every rule, the banner,
// the consent modal, the DSAR modals, the reporting beacons - and their
// filtering, which is the one loss worth arguing about (see below).
// --
// THE DECISIONS, every one load-bearing. Reversing one needs the .md and
// field evidence, not a tidy-up.
//   No request is made, ever: no serverComponent, no page files, no error
//     gif, no alert gif, no TagAuditBeacon, no privacy beacon. insertScript
//     loads nothing and loadScriptCallback still calls back, because a page
//     waiting on a callback is the breakage this exists for.
//   Nothing is stored, ever. Their consent record is
//     <CLIENT>_ENSIGHTEN_PRIVACY_<Category>, written by their own
//     setDefaultConsent at every page load; none is written here, and an
//     older one is left exactly as found, because with this file replaced
//     nothing reads it. The CLIENT there is their config's info.name and
//     not the segment in the url - cq_powtoon's path says cq_powtoon and
//     its own configuration says cq-powtoon - so the one thing that reads
//     the jar keys on the prefix instead.
//   The consent answers are a refusal, uniformly, and they do not read the
//     jar. A tenant's own default is per environment, and four of the eight
//     environments read default at least one category to granted - so this
//     is stronger than theirs on half of them, which is the point. A stale
//     yes from before this resource was installed is not an answer to give
//     when no tag can load either way.
//   There is NO list of their categories, because there is none to have:
//     eight tenants name seventeen between them and no two lists agree.
//     The calls that take a name answer for any name; the calls that list
//     categories list what a visitor's record names and what the page has
//     asked about, and nothing else. A six-name union shipped first: it
//     covered three of the eight and named nothing at all on three.
//   Google consent mode IS pushed, denied, and it is not decoration: the
//     field page this was read on loads its own GTM and Segment below the
//     Ensighten tag, and a gtag consent default is their gateway's first
//     act on six of the eight tenants that have one. Pushing nothing there leaves a Google tag at
//     its own implicit grant. Gated on the Ensighten tag being identified,
//     so the file stays quiet on a page that is not a tenant's.
//   Their filtering is gone and nothing here replaces it. The gateway
//     patches fetch, Request, Image and window.open to hold a tag's
//     requests until its category is consented; this file patches nothing.
//     On a tenant running it in enforce mode that is a real loss for the
//     page's OWN third-party scripts - uBO's lists do that job instead -
//     and it is the honest trade, not a thing to paper over.
//   No interval. Theirs runs testAll every 100ms for the life of the tab;
//     here every state change and every rule completion drives it, plus a
//     bounded three-pass poll when a rule is left waiting on a predicate
//     this file cannot see change.
//   Every execution state ends up true, in their order, and the mechanism
//     is theirs: the last thing done is the body their own serverComponent
//     returns for a tenant with nothing to add.
//   The console line stays.
// --
// A comment indented into the body ships to every user - uBO strips only
// the ones at column zero, and only when followed by a space - so keep
// those to one line and put the rest in the .md.
(function() {
    'use strict';
    const w = window;
    const doc = w.document;
    const NAME = 'ensighten';
    const VERSION = '1.0.0';
    // Their Bootstrapper core version, and it is the same string in all
    // thirteen builds read - whose bootstrapVersions run v5_20200514,
    // v8_20220915, v9_20230706, v11, v13 and v14, six years apart.
    const CORE = '1.26.0';
    // The newest of the seven privacy gateways read: 2.3.611, 2.3.810,
    // 2.3.812, 2.3.821, 2.3.824, 2.3.827 and 2.3.832.
    const GATEWAY = '2.3.832';
    // Their own default retention, 365 days in milliseconds.
    const RETENTION = 31536000000;
    const noopfn = ( ) => { };
    // A page element with id="Bootstrapper" is window.Bootstrapper until
    // something assigns over it - and their own guard is if(!window[ns]),
    // so their file stands the whole deployment down on such a page.
    const isBag = value => {
        if ( value === null || typeof value !== 'object' ) { return false; }
        try { if ( typeof value.nodeType === 'number' ) { return false; } }
        catch ( ex ) { return false; }
        return true;
    };
    const standing = isBag(w.Bootstrapper) ? w.Bootstrapper : undefined;
    if ( standing !== undefined &&
        typeof standing.bindImmediate === 'function' ) {
        return;
    }
    const later = fn => {
        try { w.setTimeout(fn, 0); } catch ( ex ) { }
    };
    const say = (level, text) => {
        try {
            if ( typeof console !== 'object' ) { return; }
            if ( typeof console[level] !== 'function' ) { return; }
            console[level](text);
        } catch ( ex ) {
        }
    };
    const warn = text => { say('warn', text); };
    // The redirected element keeps its original src, so the tenant comes off
    // the url: /<client>/<publishPath>/Bootstrap.js, the two-segment
    // /<client>/Bootstrap.js their getDynamicDomain also matches, and the
    // /<client>/<publishPath>/sha<hash>/ form of their integrity path, whose
    // sha segment carries nothing this file needs - theirs reads it to
    // rewrite the serverComponent url, and no url is asked for here.
    let client = '';
    let publishPath = '';
    let nexus = '';
    const fromSrc = text => {
        if ( typeof text !== 'string' || text === '' ) { return false; }
        let url = null;
        try {
            url = new URL(text, doc.baseURI || w.location.href);
        } catch ( ex ) {
            return false;
        }
        const parts = url.pathname.split('/').filter(part => part !== '');
        if ( parts.length < 2 ) { return false; }
        if ( parts[parts.length - 1] !== 'Bootstrap.js' ) { return false; }
        const rest = parts.slice(0, -1);
        client = rest[0];
        publishPath = rest.length > 1 ? rest[1] : 'prod';
        nexus = url.hostname;
        return true;
    };
    const identify = ( ) => {
        try {
            const mine = doc.currentScript;
            if ( mine !== null && mine !== undefined ) {
                if ( fromSrc(mine.src) ) { return 'element'; }
            }
        } catch ( ex ) {
        }
        try {
            const tags = doc.querySelectorAll('script[src*="Bootstrap.js"]');
            for ( const tag of tags ) {
                if ( fromSrc(tag.src) ) { return 'scan'; }
            }
        } catch ( ex ) {
        }
        return 'none';
    };
    const from = identify();
    const known = from !== 'none';
    // Everything in here that a page can be asked for is read off that url.
    // clientId, bootstrapVersion and generatedOn are not: they live only in
    // the file being replaced, and a fabricated id would be read as real.
    // The rest held the same value in all thirteen builds read, so they
    // are theirs - except isPublic, which is 1 on every prod path and 0 on
    // every named one, twelve for twelve where it is present, so it is
    // derived rather than pinned.
    const base = known ? nexus + '/' + client + '/' + publishPath + '/' : '';
    const ensightenOptions = {
        client: client,
        clientId: -1,
        publishPath: publishPath,
        bootstrapVersion: '',
        isPublic: publishPath === 'prod' ? 1 : 0,
        serverComponentLocation: known ? base + 'serverComponent.php' : '',
        staticJavascriptPath: known ? base + 'code/' : '',
        ns: 'Bootstrapper',
        nexus: nexus,
        scUseCacheBuster: 'true',
        enableTagAuditBeacon: 'false',
        enablePagePerfBeacon: 'false',
        registryNs: 'ensBootstraps',
        generatedOn: '',
        beaconSamplingSeedValue: 11,
        dataLayerName: 'ensDataLayer',
    };
    // THE CATEGORIES, and there is no list of them to publish. Theirs are
    // per-tenant free text, and the eight tenants that have a gateway name
    // seventeen different ones between them with no two lists agreeing -
    // from Analytics / Advertising / Performance through "Analytics and
    // Customization", "Advertising and Targeting", Necessary / Preference,
    // and "Targeting and Advertising Cookies". An earlier version of this
    // file published a six-name union as a superset: it covered three of
    // the eight and named nothing at all on three of them.
    // So nothing is invented. What is known is what a visitor's own record
    // names and what the page itself asks about - and every answer that
    // takes a name answers for any name, which is what makes the list not
    // needing to be known.
    // Theirs: <CLIENT>_ENSIGHTEN_PRIVACY_<type>, spaces to underscores,
    // where CLIENT is their config's info.name and NOT the segment in the
    // url - cq_powtoon's path says cq_powtoon and its own configuration
    // says cq-powtoon - so the jar is read by the prefix alone.
    const PREFIX = '_ENSIGHTEN_PRIVACY_';
    // Their own bookkeeping, kept under that same prefix, plus the name of
    // their always-allowed bucket. These are the names that are NOT a
    // category: none of them is in any of the thirteen cookieTypes lists,
    // and theirs answers a name with no cookie as absent.
    const BOOKKEEPING = [
        'LOCALE', 'BANNER_VIEWED', 'BANNER_LOADED',
        'MODAL_VIEWED', 'MODAL_LOADED', 'GPC', 'GPCC',
        'GPC_NOTIFICATION_VIEWED', 'GPC_NOTIFICATION_LOADED',
        // Their defaultCategory, which is a bucket in getList and not
        // something a visitor consents to.
        'default',
    ];
    const cookieTypes = [];
    const optVals = {};
    const isCategory = type => {
        // A non-string is not a category name. Theirs throws on one -
        // _parseCookieSuffix does type.replace(/ /g, "_") - and an earlier
        // version of this answered '0' for getCookie() with no argument at
        // all and then LISTED "undefined" as one of the tenant's
        // categories, which is the one thing the list is for.
        if ( typeof type !== 'string' || type === '' ) { return false; }
        return BOOKKEEPING.includes(type) === false;
    };
    // A category is known once a record names it or the page asks about it,
    // and the answers that list categories list those.
    const learn = type => {
        if ( isCategory(type) === false ) { return false; }
        if ( cookieTypes.includes(type) === false ) {
            cookieTypes.push(type);
            optVals[type] = 0;
        }
        return true;
    };
    let jar = '';
    try { jar = doc.cookie || ''; } catch ( ex ) { }
    for ( const part of jar.split(';') ) {
        const at = part.indexOf('=');
        const name = (at === -1 ? part : part.slice(0, at)).trim();
        const found = name.indexOf(PREFIX);
        if ( found <= 0 ) { continue; }
        const suffix = name.slice(found + PREFIX.length);
        if ( BOOKKEEPING.includes(suffix) ) { continue; }
        learn(suffix.replace(/_/g, ' '));
    }
    // Four of the answers are a map over what is known, differing only in
    // what each entry is worth.
    const perCategory = make => {
        const out = {};
        for ( const type of cookieTypes ) { out[type] = make(); }
        return out;
    };
    // And the map forms answer for a category nobody has named yet, which
    // is the same policy the calls that TAKE a name already have. Without
    // it, getConsentStatus().Analytics.categoryEnabled throws on a first
    // visit - and it did, which is a regression the superset used to hide
    // on the three of eight tenants whose categories were in it. The key
    // list stays honest: Object.keys answers what is known and nothing
    // more, so a page rendering a preference UI off it still renders
    // nothing rather than something invented.
    const tolerant = (base, make) => {
        if ( typeof Proxy !== 'function' ) { return base; }
        try {
            return new Proxy(base, {
                get: (target, key) => {
                    if ( key in target ) { return target[key]; }
                    if ( isCategory(key) === false ) { return undefined; }
                    return make();
                },
            });
        } catch ( ex ) {
        }
        return base;
    };
    // THE RULE ENGINE, theirs. A rule is registered with a list of
    // predicates and runs when every one of them answers true; testAll
    // walks the list again after anything that could change an answer.
    const core = {};
    const ruleList = [];
    const allDeploymentIds = [];
    const runDeploymentIds = [];
    const runRuleIds = [];
    const exceptionList = [];
    const andGroups = {};
    const variables = {};
    // Private in their build as well: both are on the object they do not
    // return, and theirs reads the second once, at load.
    let initialized = false;
    let currSec = 0;
    try { currSec = (new Date()).getSeconds(); } catch ( ex ) { }
    let appIdWhitelist = [];
    let appIdBlacklist = [];
    // Theirs reads both off the first entry of the page's own data layer.
    try {
        const layer = w[ensightenOptions.dataLayerName];
        if ( Array.isArray(layer) && isBag(layer[0]) ) {
            const allow = layer[0]['ens.whitelist'];
            const block = layer[0]['ens.blacklist'];
            if ( Array.isArray(allow) ) { appIdWhitelist = allow; }
            if ( Array.isArray(block) ) { appIdBlacklist = block; }
        }
    } catch ( ex ) {
    }
    const canRun = rule => {
        if ( isBag(rule) === false ) { return false; }
        if ( !rule.appId || rule.appId === -1 ) { return true; }
        const allowed = appIdWhitelist.length !== 0;
        const blocked = appIdBlacklist.length !== 0;
        if ( allowed === false && blocked === false ) { return true; }
        if ( blocked && appIdBlacklist.indexOf(rule.appId) !== -1 ) {
            return false;
        }
        if ( allowed === false ) { return true; }
        return appIdWhitelist.indexOf(rule.appId) !== -1;
    };
    const report = ex => {
        const entry = isBag(ex) ? ex : { name: 'Error', message: String(ex) };
        try { entry.timestamp = (new Date()).getTime(); } catch ( e ) { }
        exceptionList.push(entry);
        // Theirs builds an error-gif url here and sends it with imageRequest,
        // then keeps the Image it got back. The Image is still made, so a
        // caller reading the answer finds the shape; no url goes on it.
        const sent = core.imageRequest('');
        try { sent.timestamp = (new Date()).getTime(); } catch ( e ) { }
        core.reportedErrors.push(sent);
        core.currentRuleId = -1;
        core.currentDeploymentId = -1;
    };
    const getRule = id => {
        for ( let i = 0; i < ruleList.length; i++ ) {
            if ( ruleList[i].id === id ) { return ruleList[i]; }
        }
        return false;
    };
    const setHasRun = (rule, rid, did) => {
        if ( rule.executionData.hasRun ) { return; }
        rule.executionData.hasRun = true;
        rule.executionData.runTime = [ new Date() ];
        runDeploymentIds.push(did);
        runRuleIds.push(rid);
    };
    // Their 100ms interval runs for the life of the tab; this covers the one
    // case it is needed for - a predicate that turns true with nothing here
    // to notice - and then stops. ONE chain of three is outstanding at a
    // time, and a new one is only armed after something actually changed:
    // re-arming from inside a pass is how a bounded poll becomes their
    // interval by another name, measured as a test run that never ended.
    let polling = false;
    const polls = [ 100, 500, 2000 ];
    const changed = ( ) => { polling = false; };
    const pollLater = ( ) => {
        if ( polling ) { return; }
        polling = true;
        for ( const delay of polls ) {
            try {
                w.setTimeout(( ) => { core.testAll(); }, delay);
            } catch ( ex ) {
            }
        }
    };
    const test = rule => {
        if ( canRun(rule) === false ) { return; }
        const data = rule.executionData;
        if ( isBag(data) === false ) { return; }
        if ( data.hasRun ) { return; }
        if ( Array.isArray(data.runTime) && data.runTime.length !== 0 ) {
            return;
        }
        const deps = Array.isArray(rule.dependencies) ? rule.dependencies : [];
        for ( let i = 0; i < deps.length; i++ ) {
            let answer = false;
            // Theirs does not guard this. A predicate that throws there
            // takes the rest of the pass with it.
            try { answer = deps[i]() !== false; } catch ( ex ) { answer = false; }
            if ( answer === false ) { pollLater(); return; }
        }
        rule.execute();
    };
    const Rule = function(spec) {
        const asked = isBag(spec) ? spec : {};
        this.execute = function() {
            this.executionData.runTime.push(new Date());
            core.currentRuleId = this.id;
            core.currentDeploymentId = this.deploymentId;
            try {
                if ( typeof this.code === 'function' ) { this.code(); }
            } catch ( ex ) {
                report(ex);
            } finally {
                this.executionData.hasRun = true;
                if ( this.deploymentId !== -1 ) {
                    runDeploymentIds.push(this.deploymentId);
                    runRuleIds.push(this.id);
                }
                changed();
                core.testAll();
            }
        };
        this.id = asked.id;
        this.deploymentId = asked.deploymentId;
        this.dependencies = asked.dependencies || [];
        this.code = asked.code;
        this.appId = asked.appId;
        this.executionData = { hasRun: false, runTime: [] };
    };
    const registerRule = rule => {
        if ( getRule(rule.id) && rule.id !== -1 ) { return false; }
        ruleList.push(rule);
        if ( rule.deploymentId !== -1 ) {
            allDeploymentIds.push(rule.deploymentId);
        }
        core.testAll();
        return true;
    };
    const stateOf = name => core.executionState[name] === true;
    const bind = (code, rid, did, appId, state, event) => {
        let rule = code;
        if ( typeof code === 'function' ) {
            rule = new Rule({
                id: rid || -1,
                deploymentId: did || -1,
                appId: appId || -1,
                dependencies: state === 'immediate'
                    ? []
                    : [ ( ) => stateOf(state) ],
                code: code,
            });
            if ( event !== null && event !== undefined ) {
                rule.eventTriggerObj = event;
            }
        } else if ( isBag(code) === false ) {
            return false;
        }
        return registerRule(rule);
    };
    const checkForInvalidDependencies = (rid, did, states, names) => {
        const list = Array.isArray(states) ? states : [];
        for ( let i = 0; i < list.length; i++ ) {
            if ( list[i] !== 'DEPENDENCYNEVERAVAILABLE' ) { continue; }
            core.currentRuleId = rid;
            core.currentDeploymentId = did;
            const missing = Array.isArray(names) ? names[i] : undefined;
            report(new DependencyNotAvailableException(missing));
            if ( did && did !== -1 ) { allDeploymentIds.push(did); }
            return true;
        }
        return false;
    };
    const bindDependency =
        (code, rid, rids, did, dids, appId, state, event) => {
        if ( checkForInvalidDependencies(rid, did, rids, dids) ) { return; }
        const deps = [];
        // Theirs writes "immediate"==!m, which is never true, so the state
        // predicate is not added by this path at all - only the has-run one.
        deps.push(( ) => core.checkHasRun(rids));
        let rule = code;
        if ( typeof code === 'function' ) {
            rule = new Rule({
                id: rid || -1,
                deploymentId: did || -1,
                appId: appId || -1,
                dependencies: deps,
                code: code,
            });
            if ( event !== null && event !== undefined ) {
                rule.eventTriggerObj = event;
            }
        } else if ( isBag(code) === false ) {
            return;
        }
        registerRule(rule);
    };
    // THE AND-GROUPS, the v14 build's addition: a rule that waits for
    // several named events, or for a data definition, before its callback
    // runs. Both of the things it reaches for - Bootstrapper.ensEvent and
    // Bootstrapper.data - are modules neither build carries, so they are
    // not invented here: a group with event names registers and waits.
    const generateGroupId = (rid, did, names, dd) => 'and_' + rid + '_' +
        did + '_' + (names ? names.join('_') : '') + '_' +
        (dd && Array.isArray(dd.requiredData) ? dd.requiredData.join('_') : '');
    const boxed = [
        '[object Number]', '[object String]',
        '[object Boolean]', '[object Symbol]',
    ];
    const isObjectEntry = entry => {
        const value = entry.data;
        if ( value === null || typeof value !== 'object' ) { return false; }
        return boxed.includes(Object.prototype.toString.call(value)) === false;
    };
    const executeGroup = group => {
        if ( !group.eventNames ) {
            if ( group.hasRun ) { return; }
            if ( group.rule.executionData.hasRun ) { return; }
        }
        const fired = group.eventNames
            ? group.eventNames.every(name =>
                group.triggeredEvents[name].length > 0)
            : true;
        const ran = group.dependencyRids
            ? core.checkHasRun(group.dependencyRids)
            : true;
        if ( fired === false || ran === false ) { return; }
        const seen = group.eventNames
            ? Array.from(group.triggeredOrder).map(name => {
                const last = group.triggeredEvents[name]
                    .splice(0, group.triggeredEvents[name].length).pop();
                return Object.assign({ name: name }, last);
            })
            : [];
        group.triggeredOrder.clear();
        const merge = seen.filter(isObjectEntry).length === seen.length;
        let data = null;
        if ( seen.length !== 0 ) {
            data = seen.length !== 1 && merge
                ? seen.reduce((out, one) => Object.assign(out, one.data), {})
                : seen[seen.length - 1].data;
        }
        try {
            group.callback.call(data, seen);
            group.hasRun = true;
            setHasRun(group.rule, group.rid, group.did);
        } catch ( ex ) {
            report(ex);
        }
    };
    const testDataDefsAndExecute = group => {
        if ( stateOf('dataDefinitionComplete') === false ) { return; }
        if ( group.resolving ) { return; }
        // Their data module is not on either build, so there is nothing to
        // resolve against. The group is left registered rather than run
        // with values nobody produced.
        const data = core.data;
        if ( isBag(data) === false ) { return; }
        if ( typeof data.resolve !== 'function' ) { return; }
        group.resolving = true;
        try {
            data.resolve(group.ddConditions.requiredData, function() {
                group.resolving = false;
                group.ddConditions.values =
                    Array.prototype.slice.call(arguments, 0);
                if ( typeof data.checkConditions !== 'function' ) { return; }
                if ( data.checkConditions(group.ddConditions) ) {
                    executeGroup(group);
                }
            }, true);
        } catch ( ex ) {
            group.resolving = false;
            report(ex);
        }
    };
    const testAndGroups = ( ) => {
        for ( const id of Object.keys(andGroups) ) {
            const group = andGroups[id];
            if ( group.eventNames ) {
                const fired = group.eventNames.every(name =>
                    group.triggeredEvents[name].length > 0);
                if ( fired === false ) { continue; }
            } else if ( group.hasRun || group.rule.executionData.hasRun ) {
                continue;
            }
            if ( group.ddConditions ) {
                testDataDefsAndExecute(group);
                continue;
            }
            executeGroup(group);
        }
    };
    const storeTriggeredEvent = (id, name, data) => {
        const group = andGroups[id];
        if ( isBag(group) === false ) { return; }
        group.triggeredOrder.add(name);
        group.triggeredEvents[name].push({
            data: data, timestamp: (new Date()).getTime(),
        });
    };
    const registerAndGroup = (rid, did, appId, names, callback, dd, rids, dids) => {
        const eventNames = names === null || names === undefined ||
            names.length === 0 ? null : names;
        const id = generateGroupId(rid, did, eventNames, dd);
        if ( andGroups[id] ) { return; }
        if ( rids && checkForInvalidDependencies(rid, did, rids, dids) ) {
            return;
        }
        let rule = getRule(rid);
        if ( !eventNames && rule && rule.executionData.hasRun ) { return; }
        if ( !rule ) {
            rule = new Rule({
                id: rid, deploymentId: did, appId: appId,
                code: noopfn, dependencies: [ ( ) => false ],
            });
            registerRule(rule);
        }
        andGroups[id] = {
            eventNames: eventNames,
            triggeredOrder: new Set(),
            triggeredEvents: {},
            callback: callback,
            ddConditions: dd,
            rid: rid,
            did: did,
            dependencyRids: rids,
            dependencyDids: dids,
            rule: rule,
            hasRun: false,
        };
        if ( eventNames === null ) { return; }
        const group = andGroups[id];
        for ( const name of eventNames ) {
            group.triggeredEvents[name] = [];
            try {
                core.ensEvent.add(name, function() {
                    storeTriggeredEvent(id, name,
                        this !== w ? this : null);
                });
            } catch ( ex ) {
            }
        }
    };
    // THE DATA DEFINITIONS. Theirs are registered by the page files their
    // server component names; none is fetched, so the only ones here are a
    // page's own. The check is theirs: every id named has to have finished
    // registering before the state flips.
    const allDefinitionsDone = ( ) => {
        for ( let i = 0; i < core.dataDefinitionIds.length; i++ ) {
            const one = core.dataDefinitions[core.dataDefinitionIds[i]];
            // Theirs tests endRegistration, the method, which is never
            // absent on an instance - so this asks what theirs asks: has
            // every id that was named been registered at all.
            if ( !one || one.endRegistration === undefined ) { return false; }
        }
        return true;
    };
    const definitionsSettled = ( ) => {
        if ( allDefinitionsDone() === false ) { return; }
        core.callOnDataDefintionComplete();
    };
    const DataDefinition = function(id, fn) {
        this.id = id;
        this.registrationFn = fn;
        this.endRegistrationTime = null;
        this.startRegistrationTime = null;
        this.startRegistration = function() {
            this.startRegistrationTime = new Date();
        };
        this.endRegistration = function() {
            this.endRegistrationTime = new Date();
        };
    };
    const Alert = function(spec) {
        const asked = isBag(spec) ? spec : {};
        const now = new Date();
        const two = value =>
            (String(value).length === 2 ? '' : '0') + value;
        const stamp = now.getFullYear() + '-' + two(now.getMonth()) + '-' +
            two(now.getDate()) + ' ' + two(now.getHours()) + ':' +
            two(now.getMinutes()) + ':' + two(now.getSeconds());
        this.severity = encodeURIComponent(asked.severity || 1);
        this.subject = encodeURIComponent(asked.subject || '');
        this.type = encodeURIComponent(asked.type || 1);
        this.ruleId = asked.ruleId || -1;
        this.date = encodeURIComponent(stamp);
    };
    // Private in their builds too - it is on the object they do not return,
    // so a page cannot reach it. Their other one, BeaconException, is only
    // ever thrown by the tag-audit beacon, which is not sent from here.
    const DependencyNotAvailableException = function(id) {
        this.name = 'DependencyNotAvailableException';
        this.message = 'Dependency with id ' + id + ' is missing';
    };
    const newArray = ( ) => {
        let queue = [];
        let hasRun = false;
        let running = false;
        return {
            add: fn => {
                if ( hasRun && running === false ) { fn(); return; }
                if ( typeof fn !== 'function' ) { return; }
                queue[queue.length] = fn;
            },
            exec: ( ) => {
                running = true;
                do {
                    const batch = queue;
                    queue = [];
                    hasRun = true;
                    for ( let i = 0; i < batch.length; i++ ) {
                        try { batch[i].call(w); } catch ( ex ) { report(ex); }
                    }
                } while ( queue.length > 0 );
                running = false;
            },
            haveRun: ( ) => hasRun,
        };
    };
    Object.assign(core, {
        ensightenOptions: ensightenOptions,
        scDataObj: {},
        AF: [],
        reportedErrors: [],
        reportedAlerts: [],
        currentRuleId: -1,
        currentDeploymentId: -1,
        // v9 only, and empty there until a server component answers.
        _serverTime: '',
        _clientIP: '',
        executionState: {
            DOMParsed: false,
            DOMLoaded: false,
            dataDefinitionComplete: false,
            conditionalRules: false,
            readyForServerComponent: false,
        },
        dataDefinitionIds: [],
        // Theirs spells this one without the second i in the v9 build and
        // leaves the correctly spelled array to the generated line their
        // wrapper puts one below the core. Both names are arrays here.
        dataDefintionIds: [],
        dataDefinitions: [],
        pageSpecificDataDefinitionsSet: false,
        Rule: Rule,
        DataDefinition: DataDefinition,
        Alert: Alert,
        new_fArray: newArray,
        registerRule: registerRule,
        getRule: getRule,
        getRuleList: ( ) => ruleList,
        clearRuleList: ( ) => {
            ruleList.length = 0;
            for ( const id of Object.keys(andGroups) ) {
                delete andGroups[id];
            }
        },
        getAllDeploymentIds: ( ) => allDeploymentIds,
        getRunRuleIds: ( ) => runRuleIds,
        getRunDeploymentIds: ( ) => runDeploymentIds,
        getAndGroups: ( ) => andGroups,
        checkHasRun: rids => {
            const list = Array.isArray(rids) ? rids : [];
            if ( list.length === 0 ) { return true; }
            return list.every(rid => runRuleIds.includes(rid));
        },
        hasRuleRun: rid => core.checkHasRun([ rid ]),
        testAll: ( ) => {
            for ( let i = 0; i < ruleList.length; i++ ) { test(ruleList[i]); }
            testAndGroups();
        },
        triggerEvent: (rid, did) => {
            const rule = getRule(rid);
            if ( rule && rule.executionData.hasRun ) { return; }
            if ( rule ) { setHasRun(rule, rid, did); return; }
            for ( let i = 0; i < ruleList.length; i++ ) {
                const one = ruleList[i];
                if ( isBag(one.eventTriggerObj) === false ) { continue; }
                if ( one.eventTriggerObj.rid !== rid ) { continue; }
                one.id = rid;
                one.deploymentId = did;
                one.executionData.hasRun = true;
                one.executionData.runTime = [ new Date() ];
                allDeploymentIds.push(did);
                runDeploymentIds.push(did);
                runRuleIds.push(rid);
                return;
            }
            report({
                rid: rid, did: did, name: 'triggerEvent error',
                message: 'rid not found in rule.eventTriggerObj in ' +
                    'registered rule list. Dependent Tag can not run due ' +
                    'to missing event object.',
            });
        },
        setVariable: (name, value) => { variables[name] = value; },
        getVariable: name => name in variables ? variables[name] : null,
        setCurrentRuleId: rid => { core.currentRuleId = rid; },
        setCurrentDeploymentId: did => { core.currentDeploymentId = did; },
        anonymous: (fn, rid) => ( ) => {
            try {
                core.currentRuleId = rid ? rid : 'anonymous';
                fn();
            } catch ( ex ) {
                report(ex);
            }
        },
        unobtrusiveAddEvent: (target, name, fn) => {
            try {
                const had = target[name] ? target[name] : noopfn;
                target[name] = function() {
                    fn.apply(this, arguments);
                    return had.apply(this, arguments);
                };
            } catch ( ex ) {
                report(ex);
            }
        },
        reportException: report,
        generateAlert: alert => {
            // Theirs sends the alert gif here. Nothing is sent; the entry is
            // still kept, with the timestamp their own code puts on it.
            const sent = core.imageRequest('');
            try { sent.timestamp = (new Date()).getTime(); } catch ( ex ) { }
            core.reportedAlerts.push(sent);
        },
        imageRequest: url => {
            void url;
            try { return new w.Image(0, 0); } catch ( ex ) { }
            return {};
        },
        sampleBeacon: ( ) => {
            // Their sampling formula, kept because it answers honestly -
            // there is simply nothing to sample. The second is read once at
            // load, as their currSec is, so two calls on a page agree.
            try {
                const slot = currSec % 20;
                const seed = ensightenOptions.beaconSamplingSeedValue;
                if ( seed === -1 ) { return true; }
                return slot !== 0 && seed % slot === 0;
            } catch ( ex ) {
            }
            return false;
        },
    });
    Object.assign(core, {
        bindImmediate: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'immediate');
        },
        bindDOMParsed: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'DOMParsed');
        },
        bindDOMLoaded: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'DOMLoaded');
        },
        bindPageSpecificCompletion: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'conditionalRules');
        },
        bindOnGetServerComponent: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'readyForServerComponent');
        },
        bindDataDefinitionComplete: (code, rid, did, appId) => {
            bind(code, rid, did, appId, 'dataDefinitionComplete');
        },
        bindDependencyImmediate: (code, rid, rids, did, dids, appId) => {
            bindDependency(code, rid, rids, did, dids, appId, 'immediate');
        },
        bindDependencyDOMParsed: (code, rid, rids, did, dids, appId) => {
            bindDependency(code, rid, rids, did, dids, appId, 'DOMParsed');
        },
        bindDependencyDOMLoaded: (code, rid, rids, did, dids, appId) => {
            bindDependency(code, rid, rids, did, dids, appId, 'DOMLoaded');
        },
        bindDependencyPageSpecificCompletion:
            (code, rid, rids, did, dids, appId) => {
            bindDependency(
                code, rid, rids, did, dids, appId, 'conditionalRules');
        },
        bindDependencyOnGetServerComponent:
            (code, rid, rids, did, dids, appId) => {
            bindDependency(
                code, rid, rids, did, dids, appId, 'readyForServerComponent');
        },
        bindDependencyDataDefinitionComplete:
            (code, rid, rids, did, dids, appId) => {
            bindDependency(
                code, rid, rids, did, dids, appId, 'dataDefinitionComplete');
        },
        bindAndGroup: (callback, state, rid, did, appId, names, dd, rids, dids) => {
            bind(( ) => {
                registerAndGroup(rid, did, appId, names, callback, dd, rids, dids);
            }, -1, -1, appId, state);
        },
        registerDataDefinition: (fn, id) => {
            let one = core.dataDefinitions[id];
            if ( !one ) {
                one = new DataDefinition(id, fn);
                core.dataDefinitions[id] = one;
            }
            if ( one.startRegistrationTime === null ) {
                one.startRegistration();
                try { one.registrationFn(); } catch ( ex ) { report(ex); }
                one.endRegistration();
            }
            if ( core.pageSpecificDataDefinitionsSet ) { definitionsSettled(); }
        },
        setPageSpecificDataDefinitionIds: ids => {
            const list = Array.isArray(ids) ? ids : [];
            for ( const id of list ) {
                if ( core.dataDefinitionIds.includes(id) ) { continue; }
                core.dataDefinitionIds.push(id);
            }
            core.pageSpecificDataDefinitionsSet = true;
            definitionsSettled();
        },
        callOnDataDefintionComplete: ( ) => {
            core.executionState.dataDefinitionComplete = true;
            changed();
            core.testAll();
        },
        callOnDOMParsed: ( ) => {
            core.executionState.DOMParsed = true;
            changed();
            core.testAll();
        },
        callOnDOMLoaded: ( ) => {
            core.executionState.DOMParsed = true;
            core.executionState.DOMLoaded = true;
            changed();
            core.testAll();
        },
        callOnPageSpecificCompletion: ( ) => {
            // Theirs waits here for any code/ file still loading. None was
            // asked for, so there is nothing to wait on - the one-tick
            // delay is theirs too.
            later(( ) => {
                core.executionState.conditionalRules = true;
                changed();
                core.testAll();
            });
        },
        callOnGetServerComponent: ( ) => {
            core.executionState.readyForServerComponent = true;
            changed();
            core.testAll();
        },
        hasDOMParsed: ( ) => core.executionState.DOMParsed,
        hasDOMLoaded: ( ) => core.executionState.DOMLoaded,
        hasPageSpecificCompletion: ( ) => core.executionState.conditionalRules,
        // The one request their whole file is built around. The states it
        // drives are flipped; the fetch is not made.
        getServerComponent: params => {
            void params;
            core.callOnGetServerComponent();
        },
        // Theirs inserts a script element. Nothing is loaded here - that is
        // the point of replacing the file - and nothing throws.
        insertScript: (url, checkDuplicate, data, decorate) => {
            void url; void checkDuplicate; void data; void decorate;
        },
        // The same, except that a caller is waiting on the callback: it runs
        // on a tick, the way a load event would have arrived.
        loadScriptCallback: (url, callback, checkDuplicate, attrs, head) => {
            void url; void checkDuplicate; void attrs; void head;
            if ( typeof callback !== 'function' ) { return; }
            later(( ) => {
                try { callback(); } catch ( ex ) { report(ex); }
            });
        },
        insertPageFiles: files => {
            void files;
            core.callOnPageSpecificCompletion();
        },
        extend: given => {
            void given;
            if ( initialized === false ) { return; }
            report({
                name: 'CoreExtendException',
                message: 'Core extend was called after initialization',
            });
        },
        initialize: ( ) => {
            if ( initialized ) { return; }
            core.extend(core);
            initialized = true;
        },
    });
    // THE PRIVACY GATEWAY. Everything below stands in for CHEQ's
    // privacy-gateway bundle, which ships inside this same file and copies
    // these members onto Bootstrapper.gateway once it has initialized.
    // Three generations were read: 38 members at gateway 2.3.611, 53 at
    // 2.3.810 and 2.3.812, and 54 from 2.3.821 on, in one order throughout.
    // The oldest is not a subset - it alone publishes getFilteredList - so
    // the union is 55 and that is what goes back. A page on an older tenant
    // loses nothing by a newer member being there, and a page on a newer
    // one would stall without it.
    const lang = ( ) => {
        try {
            const root = doc.documentElement;
            const said = root !== null ? root.getAttribute('lang') : '';
            if ( typeof said === 'string' && said !== '' ) { return said; }
        } catch ( ex ) {
        }
        return 'en';
    };
    // The tenant's real environment carries its categories, its copy, its
    // whitelist of several hundred hosts and thirty feature flags. None of
    // that is on the page, so this one carries the fields a page can read
    // back without being told something untrue: no consent, no UI, no IAB
    // layer. The locale is the page's own lang attribute, which is the
    // shape theirs uses ("en", "en-US").
    const environment = {
        name: '',
        languageCode: lang(),
        // Theirs is the jsVar or url rule that selects the environment, and
        // every configuration read carries one. There is one environment
        // here, so nothing selects it.
        condition: null,
        optVals: tolerant(optVals, ( ) => 0),
        whitelist: { default: [] },
        translation: {},
        enablePrivacyNotice: false,
        enableConsentModal: false,
        enableTCF: false,
        enableDoNotSellModal: false,
        enableRequestDataModal: false,
        enableDeleteDataModal: false,
        allowPerTagOptOut: false,
        honorGlobalPrivacyControl: false,
    };
    // Their template enum, in their order, which is what getTemplate is
    // indexed by.
    const TEMPLATES = [
        'BANNER_CSS', 'BANNER_HTML',
        'CONSENT_MODAL_CSS', 'CONSENT_MODAL_HTML',
        'NO_TOGGLES_MODAL_HTML',
        'CONSENT_WIDGET_CSS', 'CONSENT_WIDGET_HTML',
        'CONTACT_INFO_CSS', 'CONTACT_INFO_HTML',
        'COOKIE_MODAL_CSS', 'COOKIE_MODAL_HTML',
        'REQUEST_CONFIRMATION_MODAL_HTML', 'REQUEST_CONFIRMATION_MODAL_CSS',
    ];
    let cookieDomainPath = '/';
    let retention = RETENTION;
    const consentCallbacks = [];
    const environmentCallbacks = [];
    let openBannerFn = null;
    let openModalFn = null;
    // Their own detectCookieDomain probes by WRITING a cookie at each level
    // and deleting it again. Nothing is written here, so the registrable
    // domain is taken off the host - an approximation, and the only use
    // for it is answering getCookieDomain.
    const domainOf = ( ) => {
        let host = '';
        try { host = String(w.location.hostname || ''); } catch ( ex ) { }
        const parts = host.split('.');
        return parts.slice(-2).join('.');
    };
    let cookieDomain = domainOf();
    const statusOf = ( ) => ({ categoryEnabled: false, tags: [] });
    const gateway = {
        // Their modal and banner markup comes from here, and a tenant may
        // override it on Bootstrapper.privacy.templates - so that is where
        // this reads, and there is no built-in copy to fall back to.
        templateManager: {
            // Their getTemplate takes the NUMBER their enum declares, not
            // the name - their own callers pass ha.COOKIE_MODAL_CSS - and
            // the constructor copies privacy.templates in under the name.
            // Both forms are accepted here because a page reaching for this
            // at all is likelier to have the name.
            getTemplate: key => {
                const name = typeof key === 'number'
                    ? TEMPLATES[key]
                    : key;
                try {
                    const held = core.privacy.templates;
                    if ( isBag(held) && typeof held[name] === 'string' ) {
                        return held[name];
                    }
                } catch ( ex ) {
                }
                // Theirs throws getModalBannerError() here, on every
                // tenant read, because featureToggles.useLocalTemplates is
                // in none of their configurations. An empty string is kinder
                // answer, and the member that only throws is published
                // below for anything that wants theirs.
                return '';
            },
            getModalBannerError: ( ) => {
                throw new Error(
                    'Ensighten API error: Your modal template is not ' +
                    'implemented.');
            },
            useLocalTemplates: false,
        },
        environment: undefined,
        environmentExists: locale => locale === environment.languageCode,
        getActiveEnvironment: ( ) => environment,
        getActiveLocale: ( ) => environment.languageCode,
        getAvailableLocales: ( ) => [ environment.languageCode ],
        // Their getCookie reads the jar. This answers the refusal for a
        // category and undefined for anything else, which is what theirs
        // answers for a name with no cookie - and it does not hand back a
        // yes a visitor recorded before this file was in the way.
        getCookie: type => learn(type) ? '0' : undefined,
        getCookieTypes: ( ) => cookieTypes.slice(),
        getCookieDomain: ( ) => cookieDomain,
        getCookieDomainPath: ( ) => cookieDomainPath,
        getVersion: ( ) => GATEWAY,
        // The UI is gone on purpose, and every one of these answers quietly.
        // Theirs THROWS when no environment initialized - "Ensighten API
        // Error: No gateway environment found" - and an Error out of a click
        // handler takes the page's own code with it.
        openBanner: ( ) => {
            if ( typeof openBannerFn === 'function' ) {
                try { openBannerFn(); } catch ( ex ) { report(ex); }
            }
        },
        closeBanner: noopfn,
        openModal: ( ) => {
            if ( typeof openModalFn === 'function' ) {
                try { openModalFn(); } catch ( ex ) { report(ex); }
            }
        },
        closeModal: noopfn,
        openGpcNotification: noopfn,
        closeGpcNotification: noopfn,
        openDoNotSellModal: noopfn,
        openRequestDataModal: noopfn,
        openDeleteDataModal: noopfn,
        sendCCPAEvent: noopfn,
        registerEnvironmentChangeCallback: fn => {
            if ( typeof fn === 'function' ) { environmentCallbacks.push(fn); }
        },
        // Theirs replays the consent changes its own init recorded when the
        // caller asks for them. None is recorded here: nothing changed.
        registerConsentChangeCallback: (fn, options) => {
            void options;
            if ( typeof fn === 'function' ) { consentCallbacks.push(fn); }
        },
        // The one a page can stall on. Their init is over by the time this
        // file has run, so a callback goes on a tick, as theirs does once
        // initIsDone.
        registerOnAfterInitCallback: fn => {
            if ( typeof fn !== 'function' ) { return; }
            later(( ) => {
                try { fn(); } catch ( ex ) { report(ex); }
            });
        },
        // The one member the OLDER gateway generation published and the
        // newer ones dropped - theirs filtered its list down to what the
        // active consent allows, and nothing is allowed here either way.
        // Its slot is theirs: the older literal has it immediately before
        // getList.
        getFilteredList: ( ) => gateway.getList(),
        getList: ( ) => {
            // Their defaultCategory is the always-allowed bucket, and on a
            // whitelist tenant their own code seeds it with the page's host
            // and their two reporting hosts. It is a key here and nothing
            // more: seeding it would claim a filtering decision that is
            // not being made.
            const out = Object.assign(
                { 'default': [] },
                perCategory(( ) => [])
            );
            out.CUSTOM_ALLOW = [];
            out.CUSTOM_BLOCK = [];
            return tolerant(out, ( ) => []);
        },
        isWhitelist: ( ) => true,
        resetEnvironment: ( ) => Promise.resolve(),
        saveTcf: ( ) => Promise.resolve(),
        // Every setter drops. A page can ask for consent and nothing is
        // granted, nothing is stored, and no change callback fires -
        // because nothing changed.
        setConsentStatus: ( ) => Promise.resolve(),
        setConsentStatuses: ( ) => Promise.resolve(),
        setCookie: ( ) => {
            warn('The setCookie api is deprecated - use the ' +
                'setConsentStatus APIs instead');
            return Promise.resolve();
        },
        setCookies: ( ) => {
            warn('The setCookies api is deprecated - use the ' +
                'setConsentStatuses APIs instead');
            return Promise.resolve();
        },
        setCookieDomain: value => { cookieDomain = value; },
        setCookieDomainPath: value => { cookieDomainPath = value; },
        setCookieRetentionPeriod: value => {
            const asked = parseInt(value, 10);
            retention = isNaN(asked) ? retention : asked;
        },
        setEnvironment: ( ) => Promise.resolve(),
        setOpenModal: fn => { openModalFn = fn; },
        setOpenBanner: fn => { openBannerFn = fn; },
        flushReports: ( ) => [],
        getInteractedTags: ( ) => [],
        getConsentStatus: (type, tagName) => {
            if ( !type ) { return tolerant(perCategory(statusOf), statusOf); }
            if ( tagName ) { return undefined; }
            learn(type);
            return statusOf();
        },
        getUserPreferences: ( ) =>
            tolerant(perCategory(( ) => '0'), ( ) => '0'),
        getUserPreference: type => {
            warn('The getUserPreference api is deprecated - use the ' +
                'getConsentStatus APIs instead');
            return learn(type) ? '0' : undefined;
        },
        updatePreferences: noopfn,
        // Theirs persists these two to localStorage and re-runs its lists.
        // There is no filtering to persist for, so they answer and store
        // nothing, and getList keeps both custom lists empty.
        allowTag: tag => tag,
        blockTag: tag => tag,
        blockAllCategories: noopfn,
        clearTags: noopfn,
        getCookieRetentionPeriod: ( ) => retention,
        getHistory: ( ) => ({ before: {}, complete: {} }),
        enableBotAndFraudProtectionReason: undefined,
        addCustomReportingEvent: noopfn,
        googleConsentManager: undefined,
        singleton: true,
    };
    // Theirs are both accessors, and enableBotAndFraudProtectionReason is
    // undefined on every tenant read - the config field it comes from,
    // enableBotAndFraudProtection, is in none of their configurations.
    Object.defineProperty(gateway, 'environment', {
        enumerable: true,
        get: ( ) => environment,
    });
    Object.defineProperty(gateway, 'enableBotAndFraudProtectionReason', {
        enumerable: true,
        get: ( ) => undefined,
    });
    // GOOGLE CONSENT MODE. Their seven types, in the order their own enum
    // declares them. The split is theirs as well: their gcm_options carry
    // functionality_storage and security_storage as literal "granted" and
    // map the other five onto a tenant category, every one of which is
    // refused here.
    const GCM_TYPES = [
        'ad_storage', 'ad_user_data', 'ad_personalization',
        'analytics_storage', 'functionality_storage',
        'personalization_storage', 'security_storage',
    ];
    const GCM_STATE = {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
        functionality_storage: 'granted',
        personalization_storage: 'denied',
        security_storage: 'granted',
    };
    const gcmState = ( ) => Object.assign({}, GCM_STATE);
    // Their own gtag: push the arguments object onto the named data layer,
    // which is what gtag.js does and what GTM reads back.
    const layerName = 'dataLayer';
    const gtag = function() {
        try {
            const layer = w[layerName];
            if ( Array.isArray(layer) === false ) { return; }
            layer.push(arguments);
        } catch ( ex ) {
        }
    };
    let gcm = 'off';
    const pushConsentMode = ( ) => {
        if ( known === false ) { return; }
        let layer = null;
        try {
            const held = w[layerName];
            // Theirs is window[name] = window[name] || [], so a page value
            // that is not an array is kept and their push then throws into
            // a console.error. Nothing is pushed either way, and leaving a
            // page's own object where it is beats replacing it.
            if ( held === undefined || held === null ) { w[layerName] = []; }
            if ( Array.isArray(w[layerName]) === false ) { return; }
            layer = w[layerName];
        } catch ( ex ) {
            return;
        }
        // Consent mode takes the first default, so a page that has already
        // sent one keeps it - the same guard their own checkCMP warns about.
        const defaulted = Array.prototype.some.call(layer, entry =>
            entry && entry[0] === 'consent' && entry[1] === 'default');
        if ( defaulted ) { gcm = 'kept'; return; }
        // Their marker, paired with their default on all four tenants whose
        // build carries it. A Google tag's consent debugging reads the
        // pair.
        const marker = 'developer_id.dNjQwYj';
        const seen = Array.prototype.some.call(layer, entry =>
            entry && entry[1] === marker);
        if ( seen === false ) { gtag('set', marker, true); }
        gtag('consent', 'default', gcmState());
        gcm = 'denied';
    };
    // All sixteen members of their class, because a page reaching into this
    // at all will reach for a name rather than for the seven that matter.
    const googleConsentManager = {
        isGcmEnabled: false,
        consentTypes: GCM_TYPES.slice(),
        // Their mapping of type to tenant category lives in the file being
        // replaced; there is nothing honest to put here.
        gcm_options: null,
        gcmPreviousState: gcmState(),
        // Their current and default consent maps, in the shape their
        // setDefaultGcmOptions reads: category to a consent status. Nothing
        // is consented, so the current one is empty - theirs skips its
        // update call on exactly that test - and the default one is the
        // refusal every category answers.
        consent: {},
        defaultConsent: {},
        dataLayer: layerName,
        gtag: gtag,
        setGTag: ( ) => gtag,
        getGCMState: gcmState,
        retrievePartialGcm: (from, wanted) => {
            const out = {};
            if ( isBag(from) === false ) { return out; }
            if ( typeof wanted !== 'function' ) { return out; }
            for ( const name of Object.keys(from) ) {
                if ( wanted(name) ) { out[name] = from[name]; }
            }
            return out;
        },
        // The push has happened by the time a page can call any of these,
        // and their own manager is a singleton that inits once. Running it
        // again would put a second default in the data layer, which consent
        // mode ignores and a reader would have to explain.
        init: noopfn,
        initGoogleConsent: noopfn,
        setDefaultGcmOptions: noopfn,
        // Theirs only warns, about a Google tag that read consent state
        // before the defaults were set.
        checkCMP: noopfn,
        // Nothing updates: the refusal is the only state there is.
        updateGoogleConsent: noopfn,
    };
    gateway.googleConsentManager = googleConsentManager;
    googleConsentManager.defaultConsent = gateway.getConsentStatus();
    // THE HOOKS. Theirs is created by the tenant's own code inside this
    // file - x.privacy = x.privacy || {} - and the gateway then calls
    // whatever it finds on it. It is created here for the same reason: a
    // page assigning Bootstrapper.privacy.onAfterInit throws on undefined.
    // gdpr, country, subdivision, isStaff and appNav are NOT set: on both
    // tenants read they come from a geolocation request their own tag makes
    // and from that site's own routing, and no request is made here.
    // And whatever the page had already hung on the global comes with it.
    // Theirs stands its WHOLE deployment down on a page that pre-set
    // window.Bootstrapper - if(!window[ns]) is the only guard it has - so
    // keeping the page's hooks is better than either copying that or
    // throwing them away. privacy and getExtraParams are the two their own
    // code reads back off the global.
    if ( standing !== undefined ) {
        for ( const name of Object.keys(standing) ) {
            if ( name in core ) { continue; }
            try { core[name] = standing[name]; } catch ( ex ) { }
        }
    }
    if ( isBag(core.privacy) === false ) { core.privacy = {}; }
    core.gateway = gateway;
    // Their registry, and the global their own guard reads. A real
    // Bootstrap.js arriving afterwards finds window.Bootstrapper set and
    // does nothing at all - no gateway, no tags, no requests.
    try {
        if ( isBag(w[ensightenOptions.registryNs]) === false ) {
            w[ensightenOptions.registryNs] = {};
        }
        w[ensightenOptions.registryNs][ensightenOptions.ns] = core;
    } catch ( ex ) {
    }
    try { w[ensightenOptions.ns] = core; } catch ( ex ) { }
    // An implicit global in every build that carries the gateway, set by
    // its bootstrap - so a tag-manager-only tenant has none of this either.
    try {
        if ( w.ensBrowserSupported === undefined ) {
            w.ensBrowserSupported = true;
        }
    } catch ( ex ) {
    }
    pushConsentMode();
    googleConsentManager.isGcmEnabled = gcm === 'denied';
    // The hook order is theirs: onBeforeInit, then the gateway published,
    // then onAfterInitInternal and onAfterInit, each at most once. At
    // document_start the page below has not run, so a hook an inline script
    // is about to define cannot be seen yet - the second pass at
    // DOMContentLoaded is for the scriptlet delivery, which arrives before
    // the page instead of in its place.
    // What the hooks are handed, declared before the function that reads it.
    // Theirs is the whole tenant configuration - ids, categories, several
    // hundred whitelist entries, the banner copy - and a fabricated one
    // would be read as real, so this carries only what the page itself can
    // be asked for. It is published under their own global name because
    // their gateway reads it off window.
    // info.reporting is theirs and is derivable: their wrapper sets it to
    // data.privacy.ensighten.com when the file came from one of their two
    // hosts and to the serving host otherwise. Nothing is sent to it.
    const reporting = nexus === 'nexus.ensighten.com' ||
        nexus === 'nexus-test.ensighten.com'
            ? 'data.privacy.ensighten.com'
            : nexus;
    // The ten keys every configuration read carries, in their order. The
    // values are the honest neutral ones: no tag is allow-listed because no
    // tag loads, no category is GPC-gated because none is consented, and
    // nothing is monitored or enforced here. libraryPackage held the same
    // value on all of them; defaultEnv was "" on four of five and a name on
    // one, and sslEnforcementMode was Block on four and Rewrite on one, so
    // that one is a key with no mode in it rather than a mode this file
    // made up.
    const config = {
        info: {
            name: client,
            publishPath: publishPath,
            nexus: nexus,
            reporting: reporting,
        },
        cookieTypes: cookieTypes.slice(),
        whitelist: {},
        defaultEnv: '',
        globalPrivacyControlCategories: [],
        featureToggles: {},
        sslConfig: {},
        libraryPackage: 'enterprise',
        dataMonitoring: {},
        environmentConfigs: [ environment ],
    };
    // Their gateway stashes the unpatched createElement here before it
    // wraps the real one, and reads it back off window. Nothing is wrapped
    // here, so this IS the unpatched one.
    try { config.ensCreateElement = doc.createElement; } catch ( ex ) { }
    const called = [];
    const hook = name => {
        if ( called.includes(name) ) { return; }
        let fn = null;
        try {
            const held = core.privacy;
            fn = isBag(held) ? held[name] : null;
        } catch ( ex ) {
            return;
        }
        if ( typeof fn !== 'function' ) { return; }
        called.push(name);
        try { fn(config); } catch ( ex ) { report(ex); }
    };
    try {
        if ( w.ensClientConfig === undefined ) { w.ensClientConfig = config; }
    } catch ( ex ) {
    }
    const initHooks = ( ) => {
        hook('onBeforeInit');
        hook('onAfterInitInternal');
        hook('onAfterInit');
    };
    initHooks();
    // The DOM states follow the real document, because a DOMLoaded callback
    // that runs before the body exists finds nothing. Theirs polls
    // readyState on AppleWebKit and listens everywhere else; the listeners
    // are the same two events.
    let ready = '';
    try { ready = String(doc.readyState || ''); } catch ( ex ) { }
    if ( ready === 'complete' ) {
        core.executionState.DOMParsed = true;
        core.executionState.DOMLoaded = true;
    } else if ( ready === 'interactive' ) {
        core.executionState.DOMParsed = true;
    }
    const once = { parsed: false, loaded: false };
    try {
        doc.addEventListener('DOMContentLoaded', ( ) => {
            if ( once.parsed ) { return; }
            once.parsed = true;
            initHooks();
            core.callOnDOMParsed();
        }, false);
        w.addEventListener('load', ( ) => {
            if ( once.loaded ) { return; }
            once.loaded = true;
            core.callOnDOMLoaded();
        }, false);
    } catch ( ex ) {
    }
    // And the last thing their file does, with the one request taken out:
    // getServerComponent. The three states its answer drives are flipped by
    // replaying the body their own server returns for a tenant with nothing
    // to add - measured, not assumed:
    //   Bootstrapper._serverTime = ''; Bootstrapper._clientIP = '';
    //   Bootstrapper.callOnPageSpecificCompletion();
    //   Bootstrapper.setPageSpecificDataDefinitionIds([]);
    core.getServerComponent(core.getExtraParams
        ? core.getExtraParams()
        : undefined);
    later(( ) => {
        core.callOnPageSpecificCompletion();
        core.setPageSpecificDataDefinitionIds([]);
    });
    let where = '';
    try { where = String(w.location.href || ''); } catch ( ex ) { }
    say('info',
        '[consent-rr] ' + NAME + ' ' + VERSION +
        ' core=' + CORE + ' gateway=' + GATEWAY +
        ' from=' + from +
        ' client=' + (known ? client + '/' + publishPath : 'unknown') +
        ' gcm=' + gcm +
        ' categories=' + cookieTypes.length +
        (where !== '' ? ' on ' + where : '')
    );
})();
