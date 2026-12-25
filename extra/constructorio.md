# extra/constructorio.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/constructorio.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

Notes for the Constructor.io Beacon replacement. Everything here was read
off real builds fetched 2026-12-06, or measured against the live host -
never from memory:

```
cnstrc.com/js/cust/sephora_L16704.js   279551 bytes
                                       sha1 859f93bbbba73988e04ee7326496e3acdeb436f1
                                       etag 072a59b69eb18f932288adcf07ee176b
                                       last-modified Fri, 04 Dec 2026 15:38:15 GMT
                                       server AmazonS3 via CloudFront
                                       cache-control public, max-age=1800
```

Two more tenant builds were read afterwards, and they are why this file
has a section on the autocomplete widget:

```
cnstrc.com/js/cust/dummies_ZcRTZy.js   406067 bytes  sha1 bd07facd5d97ee228494fa9e...
cnstrc.com/js/cust/gamestop_kgR6-w.js  401093 bytes  sha1 aa8b6235402cc40d871fa6a3...
cdn.cnstrc.com/ui/autocomplete/1.23.31.js
                                       280996 bytes  sha1 7ea83b8e03bf3649bb5df1a0...
```

All three beacons are version 2.1502.3 and carry the same 92-member
tracker prototype, member for member. The third file is a different
product - their autocomplete UI - and is not what this resource replaces.

Its own banner, the first bytes of the file:

```
Constructor.io Beacon, version 2.1502.3
(c) 2015-2026 Constructor.io
...
Ajax Autocomplete for jQuery (c) 2014 Tomas Kirda
```

The vendor's documentation was read too, and is quoted where it is the
evidence for a decision, but it never stands in for the file.

## Contents

- [What this is, and the rules](#what-this-is-and-the-rules)
- [Their own kill switch](#their-own-kill-switch)
- [The two deliveries, and when each one is wrong](#the-two-deliveries-and-when-each-one-is-wrong)
- [The second payload: their autocomplete widget](#the-second-payload-their-autocomplete-widget)
- [What is NOT faked: the results client](#what-is-not-faked-the-results-client)
- [Why it dispatches cio.beacon.loaded](#why-it-dispatches-ciobeaconloaded)
- [The whole page-facing api](#the-whole-page-facing-api)
- [What they store, and what this forgets](#what-they-store-and-what-this-forgets)
- [What the tenant half of the bundle is](#what-the-tenant-half-of-the-bundle-is)
- [What a page loses](#what-a-page-loses)
- [The mutation sweep](#the-mutation-sweep)
- [What is not done here](#what-is-not-done-here)

## What this is, and the rules

A behavioural-tracking bundle. Their own FAQ calls it "largely made up of
event listeners to track your users' clickstream activity", and the file
agrees: 92 members on the tracker prototype, 30 of them `addTrack*`
helpers whose whole job is to attach a delegated listener and build a
payload from the DOM when it fires.

```
||cnstrc.com/js/cust$script,redirect=constructorio.js
```

The directory, not a filename. Their install snippet, from their own
"Direct site placement" page, is

```
<script defer src="https://cnstrc.com/js/cust/CUSTOM_BUNDLE_NAME.js"></script>
```

where the bundle name is whatever Constructor hands that shop -
`sephora_L16704` here. A rule on the filename covers one shop and nothing
else, and the names are not guessable: a HEAD on
`cnstrc.com/js/cust/sephora.js` answers 403, as does `/js/cust/` itself,
`/js/`, `/js/constructorio.js` and the host root. S3 gives nothing away.

The directory is safe to take whole because there is no second product
*under it*. This is the opposite of `js.monitor.azure.com/scripts/`, where
a rule on the directory would hand the Application Insights stub to the
1DS SDK - see `extra/application-insights.md`. The only thing a
`/js/cust/` rule can catch is a tenant beacon.

The **host** is a different matter, and a rule on the host would be
wrong. `cnstrc.com` and `cdn.cnstrc.com` serve each other's paths, and
both serve a second product:

```
cnstrc.com/js/cust/sephora_L16704.js          200   279551   the beacon
cdn.cnstrc.com/js/cust/sephora_L16704.js      200   279551   the same bytes
cdn.cnstrc.com/ui/autocomplete/1.23.31.js     200   280996   their search ui
cnstrc.com/ui/autocomplete/1.23.31.js         200   280996   the same bytes
cnstrc.com/js/cust/sephora.js                 403            AccessDenied
cnstrc.com/js/cust/                           403            AccessDenied
cnstrc.com/js/                                403            AccessDenied
cdn.cnstrc.com/                               403            AccessDenied
```

`/ui/autocomplete/<version>.js` is the search box itself: a React build of
`@constructor-io/constructorio-ui-autocomplete`, with its own copy of the
results client, which it publishes as `window.ConstructorioClient`, and
its own calls to `ac.cnstrc.com`. Blocking it removes a page's search
suggestions outright. It must not be redirected to this resource either -
it would be answering for a product whose api it does not have. Keep
every rule on `/js/cust/`.

On Chromium, a `redirect=` naming a USER resource neither injects nor
blocks, so pair it with a plain block there:

```
||cnstrc.com/js/cust
```

A bare block is mild for this vendor. It renders nothing and gates no
content; their docs say a CSP needs `cnstrc.com` under `script-src` and
`ac.cnstrc.com` plus `pcs.cnstrc.com` under `connect-src`, which is the
shape of a thing that loads and then posts. What a block loses is every
call that returns something, and the `cio.beacon.loaded` event, which is
what this file is for. No `$important`: a plain block composes with an
allowlist exception for a shop that genuinely needs the bundle.

## Their own kill switch

This is the find that gave the resource its second delivery, and it is
theirs, not ours.

`q.prototype.checkDisableTrackingCookie`, verbatim from the build:

```js
checkDisableTrackingCookie: function() {
    var e = k.getCookie(this.CONSTANTS.DISABLE_BEACON_TRACKING_COOKIE);
    return (null == e ? void 0 : e.toLowerCase()) === "true" &&
        !!this.jsClientTracker.options.sendTrackingEvents &&
        (this.setClientOptions({ sendTrackingEvents: !1 }), !0)
}
```

and from `this.CONSTANTS`:

```js
DISABLE_BEACON_TRACKING_COOKIE: "ConstructorioDisableBeaconTracking"
```

Three things make it worth using rather than noting.

**It is checked synchronously in their constructor, down both branches.**

```js
window.cookieStore && cookieStore.addEventListener
    ? (this.checkDisableTrackingCookie(),
       A(window.cookieStore, "change",
         this.checkDisableTrackingCookie.bind(this), !1))
    : this.startDisableTrackingCookieInterval()
```

and

```js
startDisableTrackingCookieInterval: function() {
    var e = this, t = 0;
    this.checkDisableTrackingCookie();
    var r = setInterval(function() {
        (e.checkDisableTrackingCookie() || ++t > 120) && clearInterval(r)
    }, 500)
}
```

So a cookie that is already there when their file runs is honoured before
their first event. A cookie set afterwards is picked up on the
`cookieStore` change event where that exists, and inside half a second
where it does not - for sixty seconds, which is 120 ticks of 500ms.

**It reaches the transport, not just a flag.** `setClientOptions` writes
`sendTrackingEvents` to four places:

```js
"boolean" == typeof s && (
    this.options.queryParams.sendTrackingEvents = s,
    this.jsClientTracker.options.sendTrackingEvents = s,
    this.jsClientTracker.requests.sendTrackingEvents = s,
    this.jsClientTracker.requests.options.sendTrackingEvents = s)
```

and the request queue is guarded by it at both ends - `queue()` opens with
`if (this.sendTrackingEvents...` and `send()` is
`send() { this.sendTrackingEvents && (...) }`. Nothing is queued and
nothing is sent.

**It leaves the rest of the file alone.** The listeners still attach, the
identifiers are still minted, and `window.ConstructorioClient` is still
published - which is the whole point of having a delivery that does not
replace the file. It gags the beacon; it does not remove it.

The resource writes it as a **session** cookie:

```js
doc.cookie = GAG + '=true; path=/; samesite=lax';
```

No `max-age`, deliberately. It is written again on every page this runs on,
so persistence buys nothing, and a user who drops the rule is not left
carrying a flag they cannot see and did not set. For contrast, the
identifier cookie their own identity module writes is
`cookie_days_to_live: 365`.

One ordering detail that is easy to get wrong on a later edit: `forget()`
runs before `gag()`. On a first delivery the switch is not yet there when
the cookie sweep walks `document.cookie`, so the sweep cannot eat it; on a
second delivery it is there, the sweep leaves it because it matches
`ConstructorioID` and not `ConstructorioDisableBeaconTracking`, and
`gag()` re-writes it immediately afterwards regardless. Both orders
survive, but only because the prefix is the narrow one.

## The two deliveries, and when each one is wrong

```
||cnstrc.com/js/cust$script,redirect=constructorio.js   the replacement
example.com##+js(constructorio)                          the gag
```

The redirect is the default *for a build that only tracks*. There are two
ways a build can break under it, and both have the same answer, the
scriptlet:

1. the page takes its results client off the window instead of bundling
   its own - see [What is NOT faked](#what-is-not-faked-the-results-client);
2. the build carries their autocomplete widget as well as the beacon -
   see [the next section](#the-second-payload-their-autocomplete-widget),
   which is the common case of the two and the visible one.

Running both is harmless and is what a `##+js()` on a site that also has
the redirect produces. The second copy finds its own object, says
`from=again` on the console, and returns without touching anything.
Running the scriptlet where their file is NOT blocked is the interesting
case: the stub publishes first, their file overwrites
`window.ConstructorioTracker` when it loads, and the cookie - already in
place from document_start - gags it in their constructor.

The third shape, the scriptlet meeting a beacon of theirs that is already
running, is handled with their own API rather than by replacing the
object, because by then the listeners are attached to it:

```js
if ( held.jsClientTracker !== undefined &&
    typeof held.setClientOptions === 'function' ) {
    try { held.setClientOptions({ sendTrackingEvents: false }); }
    catch ( ex ) { }
```

`jsClientTracker` is the test because only a real tracker has one; the
stub never does. A page element with `id="ConstructorioTracker"` is also
an object sitting at that name - see CLAUDE.md - and answers neither that
test nor the `typeof held.trackSearchSubmit === 'function'` one below it,
so it is replaced rather than mistaken for a tracker. A test covers that
exact fixture.

## The second payload: their autocomplete widget

The same URL shape serves two different things, and the last statement of
the file says which. sephora's ends:

```js
window.ConstructorioTracker = w, window.ConstructorioAutocomplete = {}
```

An empty object, which is exactly what this resource writes. dummies' and
gamestop's end:

```js
var r = n(50241); window.ConstructorioAutocomplete = r
```

where that module re-exports a 41890-byte copy of their jQuery
autocomplete widget - the class behind `$.fn.constructorAutocomplete`,
the `cio-autocomplete-<hash>` dropdown it builds, its own
`$.ajax({url: serviceUrl + '/autocomplete/' + term})`, and its own
`new p(l.idOptions)` session. Redirecting that build does not quieten a
tracker, it deletes the search box's suggestions. The check before
writing a rule for a shop is one line:

```
curl -s https://cnstrc.com/js/cust/NAME.js | tail -c 120
```

`ConstructorioAutocomplete={}` - redirect. `ConstructorioAutocomplete=r`,
or anything else - scriptlet. The gag leaves the widget whole: their kill
switch only writes `sendTrackingEvents:false`, and the widget's
suggestions never go through the request queue that flag gates.

Where the widget arrives in a file of its own and the beacon is
redirected, it meets this resource's object, and the touch points are
these - every reference to a tracker in those 41890 bytes:

| in their widget | here |
| --- | --- |
| `window.ConstructorioTracker ? (n.tracker = window.ConstructorioTracker, n.tracker.updateTrackingParams(d))` | adopted, `updateTrackingParams` is a no-op |
| `this.tracker.canTrackAutocompleteSearch = !0` on each keystroke | a plain data property, writable |
| `this.tracker.trackInputFocus(...)` | no-op |
| `this.tracker.trackSearchSubmit(...)` | no-op |
| `this.tracker.trackAutocompleteSelect(...)` | no-op |
| `null == (e = this.tracker) \|\| e.parsePageContentForTracking(...)` | no-op |

It also prefers `window.ConstructorFerret` over the tracker if that
legacy global is present. This resource does not publish it, so the
widget falls through to the branch above, which is the one their current
builds take. A test boots the resource with a fixture of that init
sequence and asserts it neither throws nor loses the tracker.

Their React UI at `/ui/autocomplete/` does none of this: it holds a
client of its own and only *reads* the beacon globals, to decide whether
its `cio.client.*` queue can start draining.

## What is NOT faked: the results client

The bundle carries `constructorio-client-javascript` as well, and leaves
it on the window:

```js
b.Tracker = l, h.canUseDOM() && (window.ConstructorioClient = b), t.exports = b
```

That library is how results are **fetched** - search, browse,
autocomplete, recommendations. This file does not publish it, and
`getSearchModule()` - whose real body is `return this.jsClient.search` -
answers undefined.

The reason is the failure mode, not purity. A faked client that resolves
empty turns a broken search into a search with no products: the page looks
like it works, the shopper sees nothing, and nobody can tell which it is.
Left absent, a page that reaches for it throws on the line that needs the
real file, in the console, with a stack. That is diagnosable. It is the
same instinct as `extra/datadome.js` and `extra/perimeterx.js` refusing to
forge a token.

The evidence that this is the right default:

- Their behavioural-tracking page describes the beacon as a file that
  "reads data attributes on your pages and sends the events for you", and
  says the native SDKs "also request results" - the SDKs, not the beacon.
- The documented route for the browser client is the
  `constructorio-client-javascript` repo, i.e. npm, bundled into the
  shop's own JavaScript, where this resource cannot reach it and does not
  need to.
- Their install snippet is `defer`. A page whose search results depend on
  a deferred third-party script cannot render results until the document
  is parsed, which no search-driven shop would choose.

What is **not** settled, and should be said plainly: whether
sephora.com itself takes its client off the window. Their Sephora config
calls `addTrackBrowseUsingEmittedCioEvents`, which listens for

```
cio.client.browse.getBrowseResults.completed
```

and only a client instance emits that. So a client exists on that page -
but nothing in the beacon says whether it is the window copy or the shop's
own. Reading the page would settle it; `curl https://www.sephora.com/`
answers 403 to a plain request, and spoofing a user agent to get past that
is not something this repo does. So the risk is written down rather than
guessed at: if search or browse goes empty under the redirect, that is
this, and the scriptlet is the switch.

## Why it dispatches cio.beacon.loaded

Not decoration. Their client's event dispatcher, in full:

```js
constructor(e) {
    this.events = [];
    this.enabled = !e || !1 !== e.enabled;
    this.waitForBeacon = !e || !1 !== e.waitForBeacon;
    this.active = this.enabled;
    this.waitForBeacon && (this.active = !1,
        r.canUseDOM() && (window.ConstructorioAutocomplete ||
            window.ConstructorioBeacon || window.ConstructorioTracker) &&
            this.enabled && (this.active = !0, this.dispatchEvents()),
        r.addEventListener("cio.beacon.loaded", () => {
            this.enabled && (this.active = !0, this.dispatchEvents())
        }))
}
```

So a client built while one of those three globals already exists drains
at once; a client built before them holds every `cio.client.*` event until
`cio.beacon.loaded` arrives. Their install is a **deferred** script, so
the page bundle gets there first, and a stub that only set the global
would leave that queue growing for the life of the page.

Theirs fires it from a `setTimeout`:

```js
if (window.dispatchEvent && this.options.beaconLoadedEventOptions.dispatch) {
    var S = "cio.beacon.loaded";
    setTimeout(function() { ... window.dispatchEvent(k.createCustomEvent(S)) }, 0)
}
```

and the Sephora config turns it on -
`beaconLoadedEventOptions: { dispatch: !0, waitFor: function(e) { e() } }`.
This file fires it the same way, after the global is published, with the
`document.createEvent` fallback theirs carries. Two tests pin it: one with
a client-shaped queue built *before* the resource, which only the event can
drain, and one asserting the global is already a tracker when the listener
runs.

## The whole page-facing api

`window.ConstructorioTracker` carries all 92 members of their
`q.prototype`. Seventy-five are no-ops, sixteen answer a shape, and
`initialize()` sets two flags. The full prototype list is in the test file
as `MEMBERS`, and a test asserts the count is 92, so a build that grows
one shows up as a failure rather than as a quiet gap.

`initialize()` is theirs, verbatim in behaviour:

```js
initialize: function() {
    this.canTrackAutocompleteSearch = !0, this.canTrackAssistantSubmit = !0
}
```

Both flags are on the object from the start, as they are on theirs after
their constructor runs. Their `trackSearchSubmit` reads the first as a
gate and clears it after a submit; their `parsePageContentForTracking`
sets it again on each page; their autocomplete widget sets it on each
keystroke. Nothing here sends anything either way, but a page or a widget
that reads one gets the value theirs would show.

The sixteen that return something, with where the shape came from:

| member | this answers | theirs |
| --- | --- | --- |
| `getSearchTerm()` | `''` | `storageGetItem(SEARCH_TERM_STORAGE_KEY)` - a string once a search has happened, `null` before. `''` instead of `null` because a page doing `getSearchTerm().trim()` breaks on `null` and theirs is a string on exactly the pages that read it |
| `getSearchTermCrossTab()` | `null` | `null` unless `conversion.localStorageSearchTermTTL` is set, which no config read here sets |
| `getTermFromUrls()` | `null` | `null` when `search.searchUrlPattern` does not match; this has no pattern |
| `getConversionTerm(term)` | `term \|\| 'TERM_UNKNOWN'` | theirs ends `return e \|\| a \|\| c \|\| "TERM_UNKNOWN"` |
| `getRecentSearches()` | `[]` | `storageGetArray(...) \|\| []` - an array, always |
| `getRecentActions()` | `[]` | `storageGetArray(...) \|\| []` |
| `getLastAction()` | `null` | `null` when the list is empty |
| `getLastSelectedItem()` | `null` | `JSON.parse(e)`, and `JSON.parse(null)` is `null` |
| `getClientID()` | `''` | `this.session.client_id`, a uuid. No identifier is invented; `''` is still a string a page can slice |
| `getSessionID()` | `1` | `this.session.session_id`, a number from 1 up. Not `0`, which is falsy and trips `if (sessionId)` |
| `isRecentSearch()` | `-1` | an index, or `-1` for no |
| `cleanTerm(term)` | the term as a string | theirs strips script and img out of a detached document; there is nothing to strip here, and `null` must not throw |
| `onHasUserEvents()` | a resolved promise | theirs resolves on the first user event. Resolving at once means nothing waits for ever; nothing is sent either way |
| `checkDisableTrackingCookie()` | `true` | theirs returns true when it just disabled sending. It is disabled |
| `urlStack()` | their six-member object | `{ restore, save, push, pop, get, getSearchInfo }`, with `getSearchInfo` answering `{ isNewSearch, term }` |
| `getProductInsightsAgentViewStatusAndQuestions()` | `{ questions: [], inView: false }` | theirs ends `return { questions: i, inView: s }` |

Statics off their constructor, from `q.X =` in the build:
`onCapture`, `offCapture`, `clearManagedListeners`, `createUserEventPromise`,
`hasUserEvents`, `eventKeys`, `parsedPageForContent`. `hasUserEvents` is a
promise there, not a function - `q.hasUserEvents = q.createUserEventPromise()`
- and this file keeps that, because a page may hold either.

Two statics are deliberately absent: `q.ConstructorioClient`, for the
reason in the section above, and `q.ConstructorioID`, their identity
module, because a page constructing one would mint the identifiers this
file just deleted.

Instance state, from `this.X =` in their constructor: `onCapture`,
`offCapture`, `storageKeyPrefix`, `CONSTANTS`, `session`, `options`,
`usedDefaultIndexKey`. `CONSTANTS` is carried out in full for the string
constants and the six storage-key descriptors, because a tenant config
reads `this.CONSTANTS.SEARCH_SUBMIT` and a page can read
`CONSTANTS.DISABLE_BEACON_TRACKING_COOKIE` to find the switch. `options`
carries `sendTrackingEvents: false`, which is the truth about this object,
and `humanityCheckLocation: 'session'`, because their own static
`createUserEventPromise` reads that exact path off the window:

```js
var a = (window.ConstructorioTracker.options.humanityCheckLocation) ?? "session"
```

`trackUsage` is published too, and is the one member here that is not on
their prototype. Their Sephora config calls `w.trackUsage("err")` inside a
`try {} catch {}`, and this build does not define it - the call is silently
swallowed on the real site. It costs nothing to answer and omitting it
would make the stub stricter than a build that does define it.

Nothing is written to `window.cnstrc`. That object is the page's side of
the contract - `indexKey`, `userId`, `userSegments`, `testCells`,
`purchaseData` - and their code only reads it, through getters installed
with `applyWindowParameterGetters` plus a poll that waits up to 25 tries
for `window.cnstrc.indexKey`. A test pins that an existing `window.cnstrc`
comes out untouched.

## What they store, and what this forgets

Cookies, from their identity module's defaults:

```js
cookie_name_client_id: "ConstructorioID_client_id",
cookie_name_session_id: "ConstructorioID_session_id",
cookie_name_session_data: "ConstructorioID_session",
cookie_days_to_live: 365
```

Local and session storage, every key this build names:

```
_constructorio_search_client_id     the client id, when stored locally
_constructorio_search_session_id    the session id
_constructorio_search_session       the session record
_constructorio_search_term          the current term
_constructorio_search_term_local    the cross-tab copy
_constructorio_selected_item        the last autocomplete selection
_constructorio_recent_searches      up to 100 of them
_constructorio_recent_actions       up to 5
_constructorio_url_stack            where the shopper has been
_constructorio_assistant_intent
_constructorio_client_environment
_constructorio_purchase_order_ids
_constructorio_is_human             the humanity flag, below
_constructorio_iv1b
_constructorio_integration_test     a cookie, their own test bypass
_constructorio_requests             a RETRY QUEUE of events
```

`_constructorio_requests` is the one that makes the sweep load-bearing
rather than tidy. It is a localStorage-backed queue of event requests their
`request-queue.js` re-sends later, with one escape hatch: a queued entry
whose `_dt` parameter is more than 180000ms old sets
`sendTrackingEvents = false` and drops the queue. Leaving it in place means
the first load where the rule does not apply flushes whatever is still
inside the window.

So the resource forgets both. Cookies by the prefix `ConstructorioID`,
deleted at every parent of the current host as well as host-only, because
a tenant config can set `cookie_domain`. Storage by `indexOf('_constructorio_')`
rather than a prefix test, because their `usePrefixedStorageKeys` option
puts the tenant's index key in front of every one of those names - the
Sephora config sets it `false`, so the keys are bare there, but a shop that
sets it true would otherwise keep everything.

The storage walk reads `length` once and collects names before removing
any of them. Removing inside the walk reindexes the store under `key(i)`
and skips roughly every second match; a mutation does exactly that and the
test catches it, which is the same trap `extra/tealium.js` documents.

One thing worth knowing about what a block alone leaves behind: nothing is
sent before a real user event anyway. `trackSessionStart` is behind
`onHasUserEvents()`, and their humanity check sets `_constructorio_is_human`
on the first of

```
scroll resize touchmove mouseover mousemove keydown keypress keyup focus
```

captured on the window, with `isBot()` also refusing a match against a
user-agent list (Bytespider, Diffbot, SEOkicks, OnCrawl, Nimbostratus-Bot
and a dozen more) or `navigator.webdriver`. A passive visitor who touches
nothing is not tracked by this vendor even unblocked. That is an argument
for the block being mild, not for leaving the storage behind.

## What the tenant half of the bundle is

Worth recording, because it is why the rule is on the directory: roughly
the last 12KB of the file is Sephora, and nothing else could use it.

- `searchUrlPattern` is `/\/search\?.*keyword=([^\&]+)/`, or
  `/\/(sale)\.*/` when the path is `/sale`.
- Item ids come out of the DOM with `/\/product\/.*-(P\d+)\?/`; variation
  ids out of the text `ITEM 123456`; revenue out of the price text with
  `$` stripped.
- Conversions are hung on `button[data-comp*="AddToBasketButton"]`,
  `button[data-at="unloved"]`, `[data-cnstrc-strategy-id] [data-cnstrc-btn]`
  and the quick-look modal, with `display_name: "Add to Loves"` for the
  wishlist ones.
- `document.referrer.match(/https:\/\/[\w]+\.sephora\.com\/sale/)` sets the
  term to `sale`, so a conversion arriving from the sale page is attributed
  to it.
- Country and language come off the page's own object:
  `window.Sephora.renderQueryParams.country === "CA"` and
  `.language === "fr"`.
- Autocomplete sections are decided by walking the DOM:
  `document.evaluate('//*[@id="site_search_listbox"]/li[text()="Trending Categories"]', ...)`
  and comparing document position to split "Categories" from
  "Search Suggestions".
- `window.ConstructorioAutocomplete = {}` is the last statement in the
  file. Their autocomplete UI is not in use here; Sephora's own search box
  is, and the beacon only listens to it.

The endpoints it posts to, all first seen in this build:
`ac.cnstrc.com` for `/behavior` and the 20-odd
`/v2/behavioral_action/<name>` paths, `pcs.cnstrc.com/item`,
`sephora.cnstrc.com`, `quizzes.cnstrc.com`, `assistant.cnstrc.com`,
`agent.cnstrc.com`, `media-cnstrc.com`. Default `trackingSendDelay` is
`1e3`, so a batch leaves a second after the event.

The payloads are not small. `trackPurchase` carries `order_id`, `revenue`
and every item, and the Sephora wrapper rewrites `customer_ids` into items
before sending:

```js
var T = w.trackPurchase.bind(w);
w.trackPurchase = function(e) { ... T({ ...e, items: t }) }
```

`trackConversion` carries the item id, variation id, name, revenue and the
button type. That is the shape of what stops.

## What a page loses

- Every event. That is the point.
- Any of their own code that reads back a stored term or list gets the
  empty answer above rather than the real one. Nothing in the file reads a
  term it did not store itself, so this only reaches a shop that calls the
  tracker directly.
- `window.ConstructorioClient`, and `getSearchModule()` with it. Covered
  above; this is the one that can break a page, and the scriptlet form is
  the answer.
- `onCapture`/`offCapture` are no-ops, so a shop using the tracker as a
  generic delegated-listener helper loses those listeners. Their own
  config is the only caller seen, and the redirect replaces it.
- Their identity module. A page constructing `ConstructorioID` directly
  throws, by the same choice as the client.

## The mutation sweep

`tools/mutations/constructorio.json`, 52 mutations, **52 killed, no
survivors and no expected equivalents**. `npm run mutate -- constructorio`.

The ones that earned their place:

- *the storage walk removes as it goes* - turns the collect-then-remove
  loop into a remove-inside-the-walk, which reindexes `key(i)`. Two of the
  five seeded keys survive and the test sees it.
- *a prefixed storage key is missed* - `indexOf(STORED) !== -1` to
  `=== 0`, which is the obvious-looking tidy-up and loses every key on a
  shop with `usePrefixedStorageKeys`.
- *a cookie on a parent domain is not reached* - `suffixes()` to `['']`.
  It survived the first draft of the tests, because every fixture set its
  cookies host-only; the fixture that parks one on `domain=example.com` was
  added for it, which also proves that test is not vacuous.
- *a beacon of theirs is replaced rather than gagged* and *an element
  parked at that name is mistaken for a tracker* - the two halves of the
  takeover check, each killed by its own fixture.
- *the event is fired under another name* - `cio.beacon.load`, which looks
  like a typo and is caught only by the client-queue test.
- *their switch is set to the wrong value* - `=false`, which their
  `toLowerCase() === "true"` test rejects, leaving the real beacon sending.
- *the 92nd member is missing* - renames `initialize`, and is killed twice
  over: by the prototype-count test and by the flags test.

## What is not done here

- **Nothing that forges an identity.** No client id, no session id, no
  `is_human` flag. `getClientID()` answers `''` and `getSessionID()` `1`.
- **No results client.** See above. If that decision is ever revisited, the
  bar is field evidence from a shop whose search breaks under the redirect
  AND works under a client that answers empty - which is a strange thing
  to find, because the second is the failure that cannot be seen.
- **No autocomplete UI.** Their bundle includes Ajax Autocomplete for
  jQuery, and the only tenant build read here does not use it
  (`window.ConstructorioAutocomplete = {}`). A shop that does use it is a
  shop whose search box is theirs, and that is an allowlist, not a stub.
- **No attempt to keep the beacon's listeners and drop only the sends.**
  That is exactly what the cookie does, with their code, which is why the
  scriptlet delivery exists instead.
