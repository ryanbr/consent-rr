/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    extra/constructorio.js is not a cookie-consent resource and is not built
    into dist/, so it is read from extra/ - but still through parseResources,
    so the uBO line rules that drop the header are exercised the way they
    ship.

    Every expectation about their beacon was read off a real build:
    cnstrc.com/js/cust/sephora_L16704.js, 279551 bytes, version string
    "Constructor.io Beacon, version 2.1502.3", sha1 859f93bbbba73988e04ee73,
    and checked against two more tenant builds at that version -
    dummies_ZcRTZy.js and gamestop_kgR6-w.js, which carry the same 92-member
    prototype and, unlike sephora's, a bundled autocomplete widget.
    See extra/constructorio.md.

*/

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { parseResources, settle } from './helpers.mjs';

const HERE = path.join(
    import.meta.dirname, '..', 'extra', 'constructorio.js'
);
let code = '';

before(async ( ) => {
    code = parseResources(await fs.readFile(HERE, 'utf8'))
        .get('constructorio.js');
    assert.ok(typeof code === 'string' && code.length !== 0);
});

// Their q.prototype, all 92 of it, read off the builds named above - the
// same list in each. The stub answers every one, so this is the contract.
const MEMBERS = [
    'initialize', 'addDefaultAnalyticsTags', 'trackSessionStart',
    'scheduleClientEnvironment', 'trackClientEnvironment', 'trackInputFocus',
    'trackAutocompleteSelect', 'trackSearchSubmit', 'trackSearchResultClick',
    'trackRecommendationClick', 'trackMediaImpressionView',
    'trackMediaImpressionClick', 'trackResultsImpressionView',
    'trackConversion', 'trackPurchase', 'sendTrackItemDetailLoad',
    'browsePageLoaded', 'itemDetailLoaded', 'purchasePageLoaded',
    'quizResultsLoaded', 'trackAssistantResultLoadStarted',
    'trackAssistantSubmit', 'trackAssistantSubmitFromListener',
    'openAssistantSubmitGate', 'addAssistantSubmitGateReset',
    'addTrackAssistantSubmitOnEnter', 'addTrackAssistantSubmitButton',
    'addTrackAssistantSuggestedQuestionClick',
    'sendTrackAssistantResultsLoaded', 'trackAssistantResultLoadFinished',
    'addTrackAssistantClickThrough', 'assistantResultsLoaded',
    'addTrackProductInsightsAgentAnswerFeedbackClick',
    'observeProductInsightsAgentAnswer',
    'addTrackProductInsightsAgentSubmitButton',
    'addTrackProductInsightsAgentSubmitOnEnter',
    'addTrackProductInsightsAgentInputFocus',
    'getProductInsightsAgentViewStatusAndQuestions',
    'addTrackProductInsightsAgentViewAggregate',
    'addTrackProductInsightsAgentView',
    'addTrackProductInsightsAgentQuestionClick',
    'addTrackProductInsightsAgentClickThrough',
    'productInsightsAgentResultsLoaded', 'parsePageContentForTracking',
    'sendTrackSearchResults', 'sendTrackBrowseResults',
    'sendTrackQuizResultLoad', 'sendTrackQuizResultClick',
    'sendTrackQuizConversion', 'addTrackSearchClickThrough',
    'addTrackInputFocus', 'addTrackSearchSubmitOnEnter',
    'addTrackSearchSubmit', 'addTrackSearchSubmitButton',
    'addTrackAutocompleteSelect', 'addTrackAutocompleteSelectOnEnter',
    'addTrackBrowseClickThrough', 'addTrackGenericResultClick',
    'sendBrowseRedirect', 'addTrackConversion', 'addTrackItemDetail',
    'addTrackQuizResultClick', 'addTrackQuizConversion',
    'clearClickThroughListeners', 'updateTrackingParams',
    'getSearchModule', 'setClientOptions', 'getTermFromUrls',
    'setSearchTerm', 'getSearchTerm', 'getSearchTermCrossTab',
    'getConversionTerm', 'hydrateSearchTerm', 'clearSearchTerm',
    'getLastSelectedItem', 'getRecentSearches', 'getRecentActions',
    'getLastAction', 'getClientID', 'getSessionID', 'storeRecentSearch',
    'storeRecentAction', 'isRecentSearch', 'sendTrackingEventCallback',
    'cleanTerm', 'onHasUserEvents', 'urlStack',
    'checkDisableTrackingCookie', 'startDisableTrackingCookieInterval',
    'addTrackBrowseUsingEmittedCioEvents',
    'addTrackSearchUsingEmittedCioEvents',
    'addTrackRecommendationsUsingEmittedCioEvents',
];

// Their client's event dispatcher, reduced to the part a replacement meets:
// it starts inactive, holds its events, and drains on either a beacon
// global being there already or cio.beacon.loaded arriving. Their install
// is a deferred script, so a page can get here first.
const CLIENT = `<script>
window.__drained = [];
(function() {
    var queue = [ 'search.getSearchResults.completed' ];
    var active = !!(window.ConstructorioAutocomplete ||
        window.ConstructorioBeacon || window.ConstructorioTracker);
    var drain = function() {
        while ( queue.length ) { window.__drained.push(queue.shift()); }
    };
    if ( active ) { drain(); return; }
    window.addEventListener('cio.beacon.loaded', drain);
}());
</script>`;

// Their jQuery autocomplete widget, reduced to every point at which it
// touches the tracker: it adopts window.ConstructorioTracker when one is
// there and calls updateTrackingParams() while initialising, writes
// canTrackAutocompleteSearch on a keystroke, and calls four more on use.
// dummies' and gamestop's beacons bundle this widget in the same file, so
// a page can also carry it alone while the beacon is redirected.
const WIDGET = `<script>
window.__widget = { tracker: null, calls: [], error: null };
(function() {
    var w = window.__widget;
    try {
        var params = { key: 'k', i: 'c', s: 1 };
        if ( window.ConstructorFerret ) {
            w.tracker = window.ConstructorFerret;
            w.tracker.updateTrackingParams(params);
        } else if ( window.ConstructorioTracker ) {
            w.tracker = window.ConstructorioTracker;
            w.tracker.updateTrackingParams(params);
        }
        w.calls.push('init');
        w.tracker.canTrackAutocompleteSearch = true;
        w.tracker.trackInputFocus();
        w.tracker.trackSearchSubmit('lip', {}, {}, {});
        w.tracker.trackAutocompleteSelect('lip', {}, {});
        w.tracker.parsePageContentForTracking('search');
        w.calls.push('used');
    } catch ( ex ) {
        w.error = String(ex);
    }
}());
</script>`;

const boot = (options = {}) => {
    const head = (options.before || '') +
        `<script>${code}</script>` + (options.after || '');
    const dom = new JSDOM(
        `<!DOCTYPE html><html><head>${head}</head>` +
        `<body>${options.body || '<p id="content">x</p>'}</body></html>`,
        {
            runScripts: 'dangerously',
            url: options.url || 'https://www.example.com/search?keyword=lip',
            virtualConsole: options.virtualConsole || new VirtualConsole(),
        }
    );
    return dom.window;
};

describe('extra/constructorio.js', ( ) => {

    it('answers every member of their prototype', async ( ) => {
        const win = boot();
        await settle();
        assert.equal(MEMBERS.length, 92);
        for ( const name of MEMBERS ) {
            assert.equal(
                typeof win.ConstructorioTracker[name], 'function', name
            );
        }
    });

    it('answers trackUsage, which their own tenant config calls', async ( ) => {
        const win = boot();
        await settle();
        assert.equal(typeof win.ConstructorioTracker.trackUsage, 'function');
    });

    it('answers the statics a page holds off the constructor', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        for ( const name of [
            'onCapture', 'offCapture', 'clearManagedListeners',
            'createUserEventPromise',
        ] ) {
            assert.equal(typeof t[name], 'function', name);
        }
        assert.equal(typeof t.hasUserEvents.then, 'function');
        assert.equal(await t.hasUserEvents, true);
        assert.equal(Object.keys(t.eventKeys).length, 0);
        assert.equal(Object.keys(t.parsedPageForContent).length, 0);
    });

    it('answers the shapes a page reads back', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        assert.equal(t.getSearchTerm(), '');
        assert.equal(t.getSearchTermCrossTab(), null);
        assert.equal(t.getTermFromUrls(), null);
        assert.equal(t.getLastAction(), null);
        assert.equal(t.getLastSelectedItem(), null);
        assert.ok(Array.isArray(t.getRecentSearches()));
        assert.equal(t.getRecentSearches().length, 0);
        assert.ok(Array.isArray(t.getRecentActions()));
        assert.equal(t.getRecentActions().length, 0);
        assert.equal(t.isRecentSearch('lip'), -1);
        assert.equal(t.cleanTerm('<b>lip</b>'), '<b>lip</b>');
        assert.equal(t.cleanTerm(null), '');
        const agent = t.getProductInsightsAgentViewStatusAndQuestions();
        assert.equal(agent.questions.length, 0);
        assert.equal(agent.inView, false);
    });

    it('answers their two tracking gates, and resets them', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        assert.equal(t.canTrackAutocompleteSearch, true);
        assert.equal(t.canTrackAssistantSubmit, true);
        t.canTrackAutocompleteSearch = false;
        t.canTrackAssistantSubmit = false;
        assert.equal(t.initialize(), undefined);
        assert.equal(t.canTrackAutocompleteSearch, true);
        assert.equal(t.canTrackAssistantSubmit, true);
    });

    it('leaves their autocomplete widget able to start', async ( ) => {
        const win = boot({ after: WIDGET });
        await settle();
        assert.equal(win.__widget.error, null);
        assert.equal(win.__widget.calls.join(','), 'init,used');
        assert.equal(win.__widget.tracker, win.ConstructorioTracker);
        assert.equal(
            win.ConstructorioTracker.canTrackAutocompleteSearch, true
        );
    });

    it('answers their own TERM_UNKNOWN fallback', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        assert.equal(t.getConversionTerm('lip gloss'), 'lip gloss');
        assert.equal(t.getConversionTerm(), 'TERM_UNKNOWN');
        assert.equal(t.getConversionTerm(''), 'TERM_UNKNOWN');
    });

    it('invents no identifier', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        assert.equal(t.getClientID(), '');
        assert.equal(t.getSessionID(), 1);
        assert.equal(t.session.client_id, '');
        assert.equal(t.session.session_id, 1);
        assert.equal(t.options.sendTrackingEvents, false);
        // Their static createUserEventPromise reads this path off the
        // window, so the stub has to carry it.
        assert.equal(t.options.humanityCheckLocation, 'session');
        assert.equal(t.storageKeyPrefix, '');
    });

    it('leaves nothing waiting on a user event', async ( ) => {
        const win = boot();
        await settle();
        const t = win.ConstructorioTracker;
        assert.equal(await t.onHasUserEvents(), true);
        assert.equal(await t.createUserEventPromise(), true);
    });

    it('answers the url stack its two readers take apart', async ( ) => {
        const win = boot();
        await settle();
        const stack = win.ConstructorioTracker.urlStack();
        const info = stack.getSearchInfo('q');
        assert.equal(info.isNewSearch, false);
        assert.equal(info.term, null);
        assert.equal(stack.get().length, 0);
        assert.equal(stack.push({ url: 'x' }).length, 0);
        assert.equal(stack.pop(), undefined);
        assert.equal(typeof stack.restore, 'function');
        assert.equal(typeof stack.save, 'function');
    });

    it('carries the constants a tenant config reads', async ( ) => {
        const win = boot();
        await settle();
        const c = win.ConstructorioTracker.CONSTANTS;
        assert.equal(c.SEARCH_SUBMIT, 'SEARCH_SUBMIT');
        assert.equal(
            c.DISABLE_BEACON_TRACKING_COOKIE,
            'ConstructorioDisableBeaconTracking'
        );
        assert.equal(c.SEARCH_TERM_STORAGE_KEY.scope, 'session');
        assert.equal(
            c.SEARCH_TERM_STORAGE_KEY.key, '_constructorio_search_term'
        );
        assert.equal(c.RECENT_SEARCHES_STORAGE_KEY.scope, 'local');
        assert.equal(
            c.RECENT_SEARCHES_STORAGE_KEY.key,
            '_constructorio_recent_searches'
        );
        assert.equal(c.RECENT_SEARCHES_STORAGE_COUNT, 100);
        assert.equal(c.CLICKTHROUGH_EVENT_TYPES.join(','), 'click');
    });

    it('sets their own kill switch', async ( ) => {
        const win = boot();
        await settle();
        assert.match(
            win.document.cookie, /ConstructorioDisableBeaconTracking=true/
        );
        assert.equal(win.ConstructorioTracker.checkDisableTrackingCookie(),
            true);
    });

    it('gags a beacon of theirs already running, rather than replacing it',
        async ( ) => {
            const theirs = `<script>
window.__set = [];
window.ConstructorioTracker = {
    jsClientTracker: { options: { sendTrackingEvents: true } },
    trackSearchSubmit: function() { },
    setClientOptions: function(o) { window.__set.push(o); },
};
</script>`;
            const win = boot({ before: theirs });
            await settle();
            assert.equal(win.__set.length, 1);
            assert.equal(Object.keys(win.__set[0]).join(','),
                'sendTrackingEvents');
            assert.equal(win.__set[0].sendTrackingEvents, false);
            // Still theirs: the listeners are already attached to it.
            assert.notEqual(
                win.ConstructorioTracker.jsClientTracker, undefined
            );
        });

    it('replaces an element the page parked at that name', async ( ) => {
        // A page's ids are named properties of the window, so an object
        // sits there that is neither theirs nor ours. See CLAUDE.md.
        const win = boot({
            before: '<div id="ConstructorioTracker">x</div>',
        });
        await settle();
        assert.equal(
            typeof win.ConstructorioTracker.trackSearchSubmit, 'function'
        );
        assert.equal(win.ConstructorioTracker.tagName, undefined);
    });

    it('leaves its own object alone on a second delivery', async ( ) => {
        const win = boot({ after: `<script>${code}</script>` });
        await settle();
        assert.equal(
            typeof win.ConstructorioTracker.trackSearchSubmit, 'function'
        );
        assert.equal(win.ConstructorioTracker.getSessionID(), 1);
    });

    it('does not publish the client that fetches results', async ( ) => {
        const win = boot();
        await settle();
        assert.equal(win.ConstructorioClient, undefined);
        assert.equal(win.ConstructorioTracker.ConstructorioClient, undefined);
        assert.equal(win.ConstructorioTracker.getSearchModule(), undefined);
    });

    it('writes nothing to the page side of their contract', async ( ) => {
        const win = boot({
            before: '<script>window.cnstrc = { indexKey: "key_abc" };</script>',
        });
        await settle();
        assert.equal(Object.keys(win.cnstrc).join(','), 'indexKey');
        assert.equal(win.cnstrc.indexKey, 'key_abc');
    });

    it('takes their last line only where the page has nothing', async ( ) => {
        const fresh = boot();
        await settle();
        assert.equal(typeof fresh.ConstructorioAutocomplete, 'object');
        assert.equal(Object.keys(fresh.ConstructorioAutocomplete).length, 0);
        const held = boot({
            before: '<script>window.ConstructorioAutocomplete =' +
                ' { open: function() { return 1; } };</script>',
        });
        await settle();
        assert.equal(held.ConstructorioAutocomplete.open(), 1);
    });

    it('fires the event their client queue is waiting on', async ( ) => {
        // The client is built BEFORE this runs, which is what a deferred
        // beacon means, so the global cannot be what drains it.
        const win = boot({ before: CLIENT });
        await settle();
        assert.equal(
            win.__drained.join(','), 'search.getSearchResults.completed'
        );
    });

    it('fires it after the global is published, not before', async ( ) => {
        const win = boot({
            after: `<script>
window.__sawGlobal = null;
window.addEventListener('cio.beacon.loaded', function() {
    window.__sawGlobal = typeof window.ConstructorioTracker.trackPurchase;
});
</script>`,
        });
        await settle();
        assert.equal(win.__sawGlobal, 'function');
    });

    it('forgets their storage, prefixed keys included', async ( ) => {
        const win = boot({
            before: `<script>
localStorage.setItem('_constructorio_search_client_id', 'c-1');
localStorage.setItem('_constructorio_recent_searches', '[]');
localStorage.setItem('_constructorio_requests', '["url"]');
localStorage.setItem('key_abc_constructorio_search_term_local', 'lip');
localStorage.setItem('keep_me', 'yes');
sessionStorage.setItem('_constructorio_is_human', 'true');
sessionStorage.setItem('_constructorio_url_stack', '[]');
sessionStorage.setItem('keep_me_too', 'yes');
</script>`,
        });
        await settle();
        assert.equal(win.localStorage.length, 1);
        assert.equal(win.localStorage.getItem('keep_me'), 'yes');
        assert.equal(win.sessionStorage.length, 1);
        assert.equal(win.sessionStorage.getItem('keep_me_too'), 'yes');
    });

    it('forgets their cookies and keeps the switch', async ( ) => {
        const win = boot({
            before: `<script>
document.cookie = 'ConstructorioID_client_id=c-1; path=/';
document.cookie = 'ConstructorioID_session_id=3; path=/';
document.cookie = 'ConstructorioID_session=%7B%7D; path=/';
document.cookie = 'keep_me=yes; path=/';
</script>`,
        });
        await settle();
        const held = win.document.cookie;
        assert.doesNotMatch(held, /ConstructorioID_/);
        assert.match(held, /keep_me=yes/);
        assert.match(held, /ConstructorioDisableBeaconTracking=true/);
    });

    it('forgets one their config parked on the parent domain', async ( ) => {
        const win = boot({
            before: `<script>
document.cookie =
    'ConstructorioID_client_id=c-1; path=/; domain=example.com';
</script>`,
        });
        await settle();
        assert.doesNotMatch(win.document.cookie, /ConstructorioID_/);
    });

    it('says what it did on the console', async ( ) => {
        const lines = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', (...args) => lines.push(args.join(' ')));
        boot({
            virtualConsole,
            before: `<script>
localStorage.setItem('_constructorio_requests', '["url"]');
document.cookie = 'ConstructorioID_client_id=c-1; path=/';
</script>`,
        });
        await settle();
        assert.equal(lines.length, 1);
        assert.match(lines[0], /^\[consent-rr\] constructorio 1\.0\.0/);
        assert.match(lines[0], /beacon=2\.1502\.3/);
        assert.match(lines[0], /from=fresh/);
        assert.match(lines[0], /gagged=1/);
        assert.match(lines[0], /cleared=1/);
        assert.match(lines[0], /storage=1/);
        assert.match(lines[0], /on https:\/\/www\.example\.com\/search/);
    });

    it('says when it found theirs instead', async ( ) => {
        const lines = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', (...args) => lines.push(args.join(' ')));
        boot({
            virtualConsole,
            before: `<script>
window.ConstructorioTracker = {
    jsClientTracker: {}, trackSearchSubmit: function() { },
    setClientOptions: function() { },
};
</script>`,
        });
        await settle();
        assert.equal(lines.length, 1);
        assert.match(lines[0], /from=theirs/);
    });

    it('says when it is the second delivery', async ( ) => {
        const lines = [];
        const virtualConsole = new VirtualConsole();
        virtualConsole.on('info', (...args) => lines.push(args.join(' ')));
        boot({ virtualConsole, after: `<script>${code}</script>` });
        await settle();
        assert.equal(lines.length, 2);
        assert.match(lines[0], /from=fresh/);
        assert.match(lines[1], /from=again/);
    });

});
