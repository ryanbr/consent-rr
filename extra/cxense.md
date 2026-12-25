# extra/cxense.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/cxense.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

Notes for the Cxense replacement - the Piano Browser SDK, which is what
Cxense became after Piano bought it in 2019. The global is still `cX`, the
hosts are still `*.cxense.com`, and the files are still named `cx.js` and
`cx.cce.js`. Everything here was read off real builds fetched 2026-12-01,
never from documentation:

```
cdn.cxense.com/cx.js          119945 bytes   "Piano Browser SDK-cx@3.6.1"
cdn.cxense.com/cx.cce.js       26364          "2.0.67", NOT minified
scdn.cxense.com/cx.js         119945          the other host, same bytes
scdn.cxense.com/cx.cce.js      26364          same
cdn.cxense.com/cx.cce.js.map   29426          a source map ships with it
```

`cx.cce.js` arriving unminified is the reason this file is as detailed as
it is: the CCE half was read as source, not inferred.

## Contents

- [What this is, and the rules](#what-this-is-and-the-rules)
- [Two start scripts, each of which loads the other](#two-start-scripts-each-of-which-loads-the-other)
- [Their two stand-down guards, which this file uses](#their-two-stand-down-guards-which-this-file-uses)
- [What the SDK actually does](#what-the-sdk-actually-does)
- [What it publishes, and where each came from](#what-it-publishes-and-where-each-came-from)
- [The five other globals it does not create](#the-five-other-globals-it-does-not-create)
- [The calls a page can WAIT on](#the-calls-a-page-can-wait-on)
- [What it refuses to do](#what-it-refuses-to-do)
- [Their records](#their-records)
- [The element that shadows the global](#the-element-that-shadows-the-global)
- [Is the coverage complete](#is-the-coverage-complete)
- [What it costs a page](#what-it-costs-a-page)
- [The consent queue, which has to be released](#the-consent-queue-which-has-to-be-released)
- [The cleanup pass](#the-cleanup-pass)
- [What the re-review found](#what-the-re-review-found)
- [Leaks and reentrancy](#leaks-and-reentrancy)
- [Web compatibility, and where it is thin](#web-compatibility-and-where-it-is-thin)
- [The mutation sweep](#the-mutation-sweep)
- [What is not done here](#what-is-not-done-here)

## What this is, and the rules

A redirect, not a scriptlet, for the same reason as
[application-insights](application-insights.md): nothing is hidden, so
there is no document_start requirement, and this is a generic third-party
SDK on thousands of publisher sites that a domain list cannot keep up
with. Match the filename on the host, because two of their hosts serve
the same bytes:

```
||cxense.com/cx.js$script,redirect=cxense.js
||cxense.com/cx.cce.js$script,redirect=cxense.js
```

`||cxense.com/` reaches `cdn.` and `scdn.` and anything else they add,
because `||` matches at a label boundary. It does NOT reach
`api.cxense.com/public/widget/data`, which is the widget request and a
different rule's job - a test asserts that, because the widget URL is
usually the first thing a list sees and the temptation is to write the
rule for it.

A white-labelled tenant serves the same two filenames from its own
hostname. `cX.CCE.library._whiteLabeledUrl()` builds it:

```js
if (whiteLabel.domain) {
    var prefix = whiteLabel.prefix != null ? whiteLabel.prefix : "cx-";
    return "https://" + prefix + defaultHost.replace(/\.cxense\.com$/, "")
        + "." + whiteLabel.domain + "/" + path
}
```

so `cdn.cxense.com` becomes `cx-cdn.<their domain>`, and a tenant can
override the prefix or hand over
`cX.options.whiteLabel.makeWhiteLabeledUrlEndpoint` and build whatever it
likes. Those need a line each, the way `tealium.js` carries a line per
first-party host.

On Chromium a redirect naming a USER resource neither injects nor blocks,
so pair it with a plain block there:

```
||cxense.com/cx.js
||cxense.com/cx.cce.js
```

No `$important`: a plain block composes with another list's exception for
a site that genuinely needs the SDK.

## Two start scripts, each of which loads the other

This is the thing to get right. Both files are init scripts, loaded in
the head, and **each one loads the other**:

- `cx.cce.js` ends its definition block on `cX.CCE.library._loadCxJs()`,
  which appends `cdn.cxense.com/cx.js` to the head unless a cx.js is
  already standing.
- A page that names only `cx.js` in its head gets `cx.cce.js` from its tag
  manager, or from a recommendation snippet further down.

So replacing one and letting the other through is the one arrangement
that does not work: the replaced half stands up, and the real half either
fetches the other half back or walks over the stub. Point both at this
resource. The resource is written to survive being loaded twice - see
[the guards](#their-two-stand-down-guards-which-this-file-uses).

The widget request is **secondary**. It is what `cX.insertWidget()` makes
after the queue has drained:

```
https://api.cxense.com/public/widget/data
    ?json=%7B%22context%22%3A%7B...%7D%2C%22widgetId%22%3A%22<40 hex>%22...
    &media=javascript&sid=<19 digits>&widgetId=<40 hex>
    &usi=<16 base36>&eid0=<30 hex>&eit0=acb&rnd=<10 digits>
    &prnd=<16 base36>&tzo=-780&callback=cXJsonpCB2
```

`usi` and `prnd` are `getRandomString()` output - `Date.now().toString(36)`
padded with random base 36 to sixteen characters - and `tzo` is
`getTimezoneOffset()`. `cXJsonpCB2` is their jsonp callback counter, so
the `2` says this was the second jsonp of the page.

## Their two stand-down guards, which this file uses

Both are read off `cx.cce.js`, and both are load-bearing here:

```js
_loadCxJs: function () {
    if (cX.library && cX.library.jsonpRequest) { return }
    ... appends cdn.cxense.com/cx.js ...
}
```

```js
if (!cX.CCE.library) {
    cX.CCE.library = { ... };
    cX.CCE.library._loadCxJs()
}
```

So this resource publishing `cX.library.jsonpRequest` and `cX.CCE.library`
means a real `cx.cce.js` that is NOT blocked - a tenant host nobody has a
rule for yet - fetches nothing and redefines nothing. It runs its tail:
it drains its own queue through `cX.callQueue`, overrides
`cX.CCE.callQueue.push`, copies `cX.CCE.library`'s own properties onto
`cX.CCE`, and sets `window.cxTest`. All of which this file has already
done, idempotently.

The resource's own second-copy guard is `cX.library.consentRR`, because
`cX.library.jsonpRequest` cannot tell their SDK apart from this one. The
console line says which it found: `from=adopted` with `took=theirs` for a
real SDK, `took=again` for this file's second copy.

## What the SDK actually does

Worth writing down, because "a recommendation widget" undersells it. From
`cx.js`:

- **A cookie-sync hub.** The `sync` partner table has 36 entries and
  `cx.js` hardcodes 33 third-party endpoints: `ads.pubmatic.com`,
  `idsync.rlcdn.com` (LiveRamp), `secure.adnxs.com` (AppNexus),
  `match.adsrvr.org` (The Trade Desk), `cm.g.doubleclick.net`,
  `tags.bluekai.com`, `dpm.demdex.net`, `sync.smartadserver.com`,
  `um.simpli.fi`, `loadm.exelator.com`, `aa.agkn.com`,
  `ad.360yield.com`, `sync.search.spotxchange.com`, and sixteen Japanese
  DMPs and DSPs (`microad`, `deqwas`, `socdm`, `fout`, `im-apps`,
  `impact-ad`, `advg`, `ladsp`, `treasuredata`, ...).
- **A user-segment lookup**, `getUserSegmentIds()`, which caches the
  answer in a `cX_segmentInfo` cookie as
  `<queryId>_<requestTime>_<id>.<id>.<id>/...`, five queries deep.
- **A pageview gif** with `tzo`, `wsz` (window size), `res` (screen
  size), `dpr`, `col` (colour depth), `bln` (`navigator.language`) and
  `chs` (`document.characterSet`) - a small fingerprint, gated on their
  `device` consent class.
- **An ad server**, `insertAdSpace` / `insertMultipleAdSpaces`, with five
  creative renderers including a `ThirdPartyCreativeFeature` one that
  `document.write`s the creative's `thirdPartyAdCode` into an iframe.
- **An activity poller.** `requireActivityEvents()` hooks click,
  mousemove and HID events and reports `aatm` (active time), `amvw` (max
  view), `axtl` (exit link) and `ascp` (scroll) on unload.
- **A client-storage iframe** on `clientstorage.cxense.com`, with
  `getClientStorageVariable` / `set` / `remove` over postMessage.
- **Cint**, a separate pixel at `c.cintnetworks.com`, behind
  `cint()`.

And from `cx.cce.js`:

- **The widget and A/B layer.** `run`, `runMulti`, `runTest`,
  `insertMaster`, bucketed 0-99 by a hash of the user id.
- **A visibility reporter**, `api.cxense.com/public/widget/visibility`,
  one request per rendered item.
- **A conversion endpoint**, `comcluster.cxense.com/cce/push`.
- **A toolkit loader**, `rscdn.cxense.com/cxense-toolkit.js`, behind a
  `showTools=1` URL argument that it remembers in `localStorage`.
- **A Piano Composer hand-off**: an item of `type: "piano"` makes it load
  `https://sandbox.tinypass.com/xbuilder/experience/load?aid=<id>`.

## What it publishes, and where each came from

Their bootstrap, at the end of `cx.js`:

```js
e.callQueue = e.callQueue || [];
e._consentCallQueue = e._consentCallQueue || [];
e._prebidCallQueue = e._prebidCallQueue || [];
e.loaded || (e.library = $c, Gc = function () {
    ...
    cr.forEach(e.library, function (fn, name) {
        Kn(fn) && 0 !== name.indexOf("_") && (window.cX[name] = fn)
    }),
    e.consent = e.library.consent, e.JSON = e.library.JSON,
    e.Array = e.library.Array, e.Object = e.library.Object,
    e.version = "3.6.1"
}, ... Gc()), e.loaded = !0
```

Two things follow, and this file does both:

1. `cX.library` is the object with everything on it - 164 members in
   `$c`, of which **124 do not start with an underscore**.
2. every non-underscore FUNCTION of it is **also** put on `cX` itself,
   as the same function object. So `cX.getUserId === cX.library.getUserId`
   holds in their build, and a test asserts it holds here. A page may
   hold either reference.

All 124 are published, by name, grouped as their table groups them. A
script in `tools/` was not kept for this: the list was diffed against the
table once, with the diff printed, and the test suite asserts the
mirroring rather than the names.

```
consent        consent consentClasses consentClassesV2 denyWithoutConsent
               requireConsent isConsentRequired setConsent allUserConsents
               hasConsent ignoreConsentCache isConsentCacheIgnored
               setAllConsentsTo setupIabCmp setupTcfApi requireTcf20
               setRestrictionsToConsentClasses
identity       getSiteId setSiteId getAccountId setAccountId getUserId
               getCxenseUserId getSessionId getRandomId setRandomId
               getRandomString getPageContext clearIds onClearIds
               addExternalId setGeoPosition requireOnlyFirstPartyIds
               requireSecureCookies makeUrlEndpoint
parameters     setCustomParameters clearCustomParameters
               setRetargetingParameters setUserProfileParameters
               setEventAttributes startSessionAnnotation
               stopSessionAnnotation stopAllSessionAnnotations
reporting      initializePage initCampaignReporting isPageViewReported
               sendPageViewEvent sendActivityEvent sendARIEvent sendEvent
               reportActivity requireActivityEvents shouldPollActivity
               setupPolling stopPolling trackElement trackAmpIFrame
               isAmpIFrame
segments       getUserSegmentIds getSegments
syncing        sync cint prebid decrypt
widgets        insertWidget insertAdSpace insertMultipleAdSpaces
               calculateAdSpaceSize renderTemplate renderContainedImage
               defaultAdRenderer clickTracker sendSpaRecsClick
storage        setCookie getCookie deleteCookie getTopLevelDomain
               hasLocalStorage hasSessionStorage hasPostMessage hasHistory
               hasPassiveEventListeners getClientStorageVariable
               setClientStorageVariable removeClientStorageVariable
               startLocalStats getLocalStats
loading        loadScript jsonpRequest
helpers        Array Object JSON isArray isObject isTopWindow isSafari
               isFirefox isIE6Or7 isEdge isCompatModeActive setCompatMode
               isRecsDestination trim combineArgs combineKeywordsIntoArray
               createDelegate decodeUrlEncodedNameValuePairs parseUrlArgs
               parseHashArgs getHashFragment parseMargins getAllText
               isTextNode getNodeValue setNodeValue addEventListener
               removeEventListener getElementPosition getWindowSize
               getDocumentSize getScrollPos getNowSeconds getTimezoneOffset
               postMessageToParent invoke
```

Twelve of their 62 underscore members are published too, and the split is
deliberate:

- `_renderTemplate` and `_domClosest`, because `cx.cce.js` calls those two
  by name - a cross-check of every `cX.*` and `cX.library.*` reference in
  their CCE half resolves against this file, with `cX.options` the only
  miss, and that one is the page's;
- `_domMatches` and `_encodeUrlEncodedNameValuePairs`, the pure-helper
  counterparts of two that are published, kept beside them;
- `_getSessionAnnotations` and `_setSessionAnnotations`, which are the only
  route to the annotation store now that it is a closure;
- `_insertWidget` and their five `_default*CreativeRenderer` members,
  because a widget template with a custom renderer falls back to one of
  those, and `_insertWidget` is the alias their own `insertWidget` wraps.

The remaining 50 are event handlers (`_onClickEvent`, `_onHIDEvent`,
`_onPollActivity`), consent internals (`_doesNotHaveConsent`,
`_cmpFunc`), clone helpers (`_clone`, `_cloneArray`, `_applyObject`), the
client-storage iframe plumbing and the unload handlers. None is mirrored
onto `cX` by their own bootstrap either, so the only route to one is
`cX.library._x` from page code, and nothing was found taking it.

The state lives **on the library**, as theirs does (`t.m_logs = []` where
`t` is `e.library`). That is not cosmetic: `cx.cce.js` walks
`cX.library.m_rawCustomParameters` by that exact name in
`_applyContext()`, and keeping the state in a closure variable left it
`undefined` there. A test caught it, which is the second time in this repo
that "where the state lives" was the bug rather than what it held.

All **30** of their `m_*` properties are present, with their initialised
values - `m_siteId` and `m_accountId` are `'0'` and not `undefined`,
`m_previousPageViewReport` is `null`, `m_useCases` is `0`, and
`m_activityState` and `m_clientStorage` carry their own shapes emptied.
That set was checked both ways against `cx.js`, which found the one
invention: the session annotations had an `m_sessionAnnotations` that is
not theirs at all. Theirs keeps them in sessionStorage as `_cX_SA` and has
no property for them, so they are a closure here and
`_getSessionAnnotations` is the way in.

`cX.CCE` gets all **48** non-underscore members of `cX.CCE.library`, plus
19 underscore ones and `__cx-toolkit__`, and - as theirs does - every own
property is copied onto `cX.CCE` itself. Note that this copies the DATA
properties too, so `cX.CCE.testGroup` is a snapshot of
`cX.CCE.library.testGroup` rather than a view of it. That is theirs:
their own loop is

```js
for (var propName in cX.CCE.library) {
    if (cX.CCE.library.hasOwnProperty(propName)) {
        cX.CCE[propName] = cX.CCE.library[propName]
    }
}
```

and their methods run with `this` bound to whichever of the two the page
called through. Kept, because a page that reads `cX.CCE.testGroup` back
after calling `cX.CCE.setTestGroup()` sees the same thing it would have.

`window.ari` is created empty, as `cx.js` does on its first line; their
own code only fills it when `cX.options.campaignReporting` is set.
`window.cxTest` is set to `cX.CCE` if nothing else claimed it, as
`cx.cce.js` does on its last.

## The consent queue, which has to be released

Their drain parks a gated call rather than running it when the class it
needs has no consent:

```js
if (eo(bi[r]) && or.some(n, function (e) { return r === e }))
    e._consentCallQueue.push(t)
```

and `_i()` is what lets it go again:

```js
function _i() { for (var t; t = e._consentCallQueue.shift();)
    e.callQueue.push(t) }
```

It is called from exactly two places, and this file now reproduces both:

```js
function Ii(t) {                                  // requireConsent
    e.library.m_usesConsent = $n(t) || nr(t); ...
    e.library.m_usesConsent || _i(); ...
}
function Ai(t, n) {                               // setConsent
    var r = !Qn(n) && n.runCallQueue; ...
    var o = cr.some(i, function (e) { return e });
    t && r && o && _i(); ...
}
```

So `setConsent(given, { runCallQueue: true })` releases the queue only
when something was given AND the option was asked for AND at least one
consent came out granted; `requireConsent(false)` releases it because
consent has stopped being required. Both conditions are copied, and three
mutations hold each clause.

This file never parks anything there itself - nothing is sent, so there is
nothing to gate - so the queue only fills when a page pushes into
`cX._consentCallQueue` directly. That is a page reaching for an internal,
but the queue exists in their build and a page that uses it would
otherwise wait for ever, which is the breakage class this resource is for.
It was missed on the first pass and found by the review in
[the cleanup pass](#the-cleanup-pass).

## The five other globals it does not create

`cx.js` assigns seven globals. Two are its own, `cX` and `ari`. The other
five all come out of `initCampaignReporting()` - their `nc()`, reached
only when the page sets `cX.options.campaignReporting` - and all five are
left alone:

```js
window.googletag = window.googletag || { cmd: [] },
window.googletag.cmd.push(function () {
    var e = window.googletag.pubads();
    e.addEventListener("slotRenderEnded", Ja),
    e.addEventListener("impressionViewable", Za),
    e.addEventListener("slotVisibilityChanged", ec),
    no(window, "message", tc)
}),
window.OBREvents = window.OBREvents || [],
window.OBREvents.push({ name: "rendered", widgetId: "all", ... }),
window.OBREvents.push({ name: "norecs",   widgetId: "all", ... }),
window._taboola = window._taboola || [],
window._taboola.push({ listenTo: "render", handler: ... }),
window.ntv = window.ntv || {}, window.ntv.cmd = window.ntv.cmd || [],
window.ntv.cmd.push(function () { window.ntv.events.on(
    "adRenderingComplete", ... ) })
```

Google Publisher Tag, Outbrain, Taboola and Nativo. Four other vendors'
globals, loaded by the page itself, and the only reason theirs touches
them is to count ad impressions into `window.ari` - which is the tracking
this file is removing. Creating them would mean standing in for four more
vendors on a page that may not have any of them.

The fifth is not a hook but a hand-off, from `Da()`:

```js
window.__pctx_connection__ = function (factory) {
    if (factory) {
        var c = factory("get-data");
        cached = Object.assign({}, c.getCachedData());
        c.terminate()
    }
    return "uvm42pas28m"
}
```

Another Piano script calls it with a factory, this one drains that
script's cached data and answers with a token. Not installed.

A test calls `initializePage`, `initCampaignReporting` and
`sendPageViewEvent` and asserts all five are still `undefined`, with a
mutation per global - because "it does not create X" is the kind of claim
that quietly stops being true.

`cX.options` is in the same category from the other direction: both of
their files READ it and neither creates it, so it stays the page's. Their
own code guards it (`cX.options && cX.options.whiteLabel`, `e.options ||
{}`), and a stub that invented an empty one would change which branch
their CCE takes. The same test asserts it is absent.

## The calls a page can WAIT on

This is the breakage a block alone leaves, and the reason this file
exists. Their SDK answers on a network event, so with the request gone
the callback never comes:

| call | where theirs answers | what this answers |
| --- | --- | --- |
| `sendPageViewEvent(args, cb)` | the pageview gif's `onload`, with `{url, context, isAnonymous}` | the same object, `url: ''` and `isAnonymous: true` - nothing was sent at all |
| `getUserSegmentIds(opts)` | the segment jsonp, with an array | `opts.defaultValue` or `[]`, which is **their own** answer when the `segment` class is denied |
| `getSegments(id, cb)` | the lookup jsonp | `[]`, in both of their call forms |
| `sendEvent(type, params, opts)` | the DMP push jsonp, with `(response, {url, request})` | `({}, {url: '', request: {}})` |
| `insertWidget(params)` | the widget jsonp: `renderFunction(data, params)`, then `onImpressionResult(counts, data, params)` | both, with `{response: {items: [], template: '', style: '', head: ''}}` |
| `getClientStorageVariable(ns, name, opts)` | the storage iframe's postMessage | `opts.success(null)` |
| `decrypt(opts)` | the decrypt jsonp | `opts.callback('')` |
| `CCE.sendConversionEvent(params, opts)` | `cce/push` | `opts.callback({}, {url: '', request: {}})` |
| `CCE.run(params, ctx, cb)` | through `insertWidget` | the same route, so `cb` gets the empty response |
| `CCE.runTest(...)` | the cx arm or the ctrl arm, by bucket | the ctrl arm, always |
| `requireConsent(false)` / `setConsent(given, {runCallQueue: true})` | their `_i()`, which empties `_consentCallQueue` into `callQueue` | the same, under the same two conditions |

Two details that are easy to get wrong:

**`insertWidget` must answer with the shape, not `undefined`.** A real
`cx.cce.js` may be the thing reading it, and its `_renderFunction` opens
on `var items = data.response.items`. An `undefined` there throws inside
their code, where this file's try/catch cannot reach it.

**`getUserSegmentIds` must still throw on a bad `persistedQueryId`.**
Theirs validates BEFORE it checks consent:

```js
getUserSegmentIds: function (t, n) {
    if (!t || !Jn(t.persistedQueryId) || t.persistedQueryId.length < 5)
        throw new Error("A valid persistedQueryId is required");
    var r = t.defaultValue || [];
    if (eo("segment")) return Kn(t.callback) && t.callback(r), [];
    ...
```

so a page passing garbage sees the same throw it sees today, and the
denied path is exactly `callback(defaultValue)`. Both are copied.

Two deliberate divergences in that one member, both recorded here because
they are the kind of thing a later reader would call a bug:

- their denied path **returns `[]`** while handing the callback `r`, the
  default. This returns the default from both, because the two answers
  disagreeing is not a behaviour worth reproducing and a page that reads
  the return value wants the same list its callback is about.
- their denied path calls back **synchronously**; their cached path uses
  `setTimeout(..., 1)` and their fresh path is a jsonp. This is always
  async, because two of their three paths are and a page that declares
  something on the line after the call only works that way.

**`runTest` always takes the control arm.** The control arm of their A/B
test is the page as it already is, which is what a page without this
vendor gets. The mutation sweep records that this is not distinguishable
from the cx arm here, because with nothing to render both arms do the
same thing: the cx arm reaches `insertWidget`, gets an empty response,
renders nothing and runs the callback. The control arm is kept because it
describes the intent, not because a test can tell.

## What it refuses to do

Seven refusals, each with the line of theirs that it is refusing.

**`loadScript` loads nothing.** It is the single most dangerous member,
because it is how their own code reaches the rest of itself:

```js
function Or(e, t, n, r) {
    if (nr(t)) { var i = Cn("script"); ... i.src = e; ... }
    else document.write('<script type="text/javascript" src="' + e + '"...')
}
```

and the three things it is asked to load are `cdn.cxense.com/cx.js`,
`rscdn.cxense.com/cxense-toolkit.js` and
`sandbox.tinypass.com/xbuilder/experience/load`. Note the
`document.write` branch, which a page can reach by passing `async` as
false.

**`jsonpRequest` fetches nothing.** Theirs installs
`window["cXJsonpCB" + (++n)]`, appends a script, and removes it on
answer. Nothing here installs a global callback either, which is worth
saying: an uncollected `cXJsonpCBn` is a page-visible leak.

**`displayResult` renders nothing.** Theirs appends their response's
`head` field to the document head as a `<script>`:

```js
if (rawCode && rawCode.length) {
    var codeObj = document.createElement("script");
    codeObj.type = "text/javascript";
    codeObj.text = rawCode;
    document.getElementsByTagName("head")[0].appendChild(codeObj)
}
```

That is remote code from their endpoint, chosen per widget, and a
replacement that forwarded it would be worse than no replacement at all.
A test hands `displayResult` a response whose `head` sets a flag and
asserts the flag stays false.

**`_executeCallback` will not evaluate a string.** Theirs accepts a
callback as a STRING and writes a script element to turn it into a
function:

```js
var functionName = "cx_" + cX.getRandomString();
var codeObj = document.createElement("script");
codeObj.text = "function " + functionName + "(data,context) {("
    + callback + ")(data,context);}";
```

Only a function is called here. A page that passes a string loses its
callback, and that is the right trade: the string came back from the same
request that is gone.

**No IAB API is installed.** `setupTcfApi`, `requireTcf20` and
`setupIabCmp` do nothing. `__tcfapi` and `__gpp` belong to the site's
real CMP, which has its own resource under `src/`, and two things writing
that global is how a consent state ends up disagreeing with itself.
Their own `setupIabCmp` is already a no-op (`setupIabCmp: yr`); the other
two are not.

**`hasConsent()` answers false.** Nothing here records consent, so
claiming any is a lie a page can act on. Their default is stranger -
`hasConsent('pv')` is false and `hasConsent('geo')` is true, because the
test is `!(2 === version || !inList(t)) || !!stored[t]` with
`inList = ['geo','device']` - and matching that quirk buys nothing.

**`hasLocalStorage()` and `hasSessionStorage()` answer false**, and
`cX.env` says the same. Theirs feature-detects by writing and removing a
`_cX_check` key. Nothing here stores, so there is no storage to have, and
answering false keeps their own CCE from reaching for `localStorage` in
`_parseSavedParameter`.

## Their records

`forget()` runs before anything else is published, and clears:

- **cookies** whose name begins `cX_` - which is all fourteen of theirs:
  `cX_P` (the browser id), `cX_G` (the global id), `cX_S` (session),
  `cX_SA` (session annotations), `cX_GAttempt`, `cX_cons` (their consent
  record), `cX_segmentInfo`, `cX_lst`, `cX_atfr`, `cX_expires`,
  `cX_cintSet`, `cX_clearId`, `cX_lastP1Time` and `cX_partner` - plus
  `gckp` and `_cookie_test` by name, which are the two of theirs that
  carry no prefix. Both appear in their own consent item list:
  `{ _cookie_test: "mandatory", cX_P: "essential", cX_G: "essential",
  cX_S: "essential", cX_segmentInfo: "essential", gckp: "essential",
  "cX_*": "optional" }`.
- **localStorage and sessionStorage** keys beginning `cX_` or `_cX_`.
  Theirs prefixes a web-storage copy with an underscore - `_cX_S`,
  `_cX_partner`, `_cX_GAttempt`, `_cX_segmentInfo`, `_cX_lastP1Time`,
  `_cX_showTools`, `_cX_useLocalToolkit`, `_cX_check`.

`cbcdfp` is NOT cleared: it is Cint's, set on `c.cintnetworks.com`, and
is not reachable from the page's own document.

The storage walk reads `length` once, collects the names, and only then
removes them - removing inside the walk reindexes the store and skips the
key after each hit. A mutation that removes during the walk is killed by
the clears test, which seeds two matching keys and a third that must
survive.

Cookies are cleared at every domain suffix of the current host, as
`tealium.js` does, because a cookie set on `.example.com` is not removed
by an expiry written without a domain.

## The element that shadows the global

A page element with `id="cX"` makes `window.cX` that node. Their own
snippet is `window.cX = window.cX || {}`, so their SDK would hang itself
off the node and a page that later replaced the element would take the
SDK with it. This is the trap CLAUDE.md records from OneTrust, and it is
handled rather than inherited:

- a value with a numeric `nodeType` is not built on;
- but its `callQueue` is taken if it is an array, because the page's
  snippet may have put one there and that queue is the whole point;
- and a fresh object is installed on `window.cX`.

Two tests cover it: one asserts nothing lands on the node, the other that
a queue the page left on the node is still drained.

## Is the coverage complete

Yes, and it was checked rather than asserted. The first count came from a
brace-matching key extractor that silently stopped early on a regex
literal in their source - `/Chrom[[e|ium]+/i`, whose unbalanced `[` ended
the object as far as the scanner was concerned - and the tail was patched
in by hand, which is exactly the kind of number that is right by luck. It
was redone with a tokenizer that tells a regex literal from a division,
and the three counts now agree:

```
cx.js       $c              186 keys   124 public   62 underscore
cx.cce.js   cX.CCE.library   68 keys    48 public   20 underscore
cx.js       m_* state        30 properties
```

- all **124** public members of `cX.library`, none invented, and every one
  of the 117 that is a function mirrored onto `cX` as the same function
  object. The seven that are objects - `consent`, `consentClasses`,
  `consentClassesV2`, `denyWithoutConsent`, `Array`, `Object`, `JSON` -
  are not mirrored, because their bootstrap mirrors only functions and
  then assigns four of those seven by hand. So `cX.denyWithoutConsent` is
  undefined in their build too.
- all **48** public and all **20** underscore members of
  `cX.CCE.library`, and nothing invented.
- all **30** `m_*` state properties, both directions checked.
- **12 of the 62** underscore members of `cX.library`, for the reasons
  above.
- every `cX.*` reference in `cx.cce.js` resolves, bar `cX.options`.

What is **reduced** rather than absent, and why:

- `_applyContext` keeps the shape, the custom parameters, the utm
  parameters and the test group, and drops the `ctrlUrl1..n` scrape of
  the target element's links. That scrape exists to measure a control
  arm against a request that is not being made.
- `init` keeps the URL arguments it reads (`testVariant`, `testId`,
  `previewCampaign`, `previewDiv`, `previewId`, `cx_productId`,
  `cx_nocache`, `utm_*`) and drops the `#`-fragment form, which reads
  them off their own script tag's `src` - and there is no such tag.
- `getTopLevelDomain` returns the last two labels of the hostname.
  Theirs calls into the Piano data layer, which carries a public-suffix
  list and an override list (`pantheon.io`, `go-vip.net`, `cue.cloud`,
  ...). It is used here only to pick the domains a cookie is cleared at,
  and every suffix is tried anyway.
- `trackElement`, `trackVisibility`, `instrumentClickLinks`,
  `updateRecsClickUrls`, `processCxResult`, `sendFrequencyEvent` and
  `_reportWidgetVisible` are no-ops. All seven are impression and click
  measurement for content that is never rendered.
- `clickTracker` returns a `cXLinkId<16>` id, as theirs does, and wires
  nothing. Theirs sets `linkElem.href` to the tracking URL on mousedown;
  there is no tracking URL.

## Web compatibility, and where it is thin

The question is not whether the members exist - they all do - but whether
a page that USES their answers still works. Two things were done for it.

**A real call sequence, replayed.** The widget request a live publisher
page made encodes what that page called: `userState=anon`,
`hasSubThisMarket=no`, `newsMarket=sanfrancisco` as custom parameters,
`testgroup=37`, `eit0=acb` which is an `addExternalId` of type `acb`, the
widget id, `resizeToContentSize` and `useSecureUrls`. Reconstructed from
it and run against this file, with the page reading `getUserId()` back
inside its own `invoke`:

```
threw             nothing
read back         getUserId=null, siteId=1136312745665585376
segments          anon            the page's own defaultValue
widget items      0, and the callback ran
custom params     all three, in m_rawCustomParameters
external ids      one, type acb
pageview flagged  true
requests          0        cookies  none        their div  untouched
```

That is test 55, so it stays true.

**The answers that actually differ.** A first audit listed 89 members
answering empty, which was misleading: nearly all of them are void in
their build too - `setSiteId`, `sync`, every sender. The real list is
short:

| | here | theirs |
| --- | --- | --- |
| `getUserId`, `getCxenseUserId` | `null` | the id - but `undefined` on a first visit |
| `getCookie(name)` | `undefined` | the value, `undefined` when absent |
| `getUserSegmentIds`, `getSegments` | the caller's `defaultValue`, `[]` | the segments; identical when consent is denied |
| `defaultAdRenderer`, `renderContainedImage` | `''` | ad markup |
| `hasConsent` | `false` | mostly false by default anyway |

The first row carries the argument. Their `fo()` is

```js
function fo(t) {
    if (eo("pv")) return null;
    ... window.cXNative ...
    var r = Fi("cX_P");
    if (!nr(t)) return r;      // undefined when the cookie is not there yet
```

so a first-time visitor gets a falsy answer from the real SDK. A page that
does not break on a first visit does not break on this one, and a page
that does `cX.getUserId().slice(...)` was already broken before anyone
blocked anything.

**Where it is thin: there is still no field test.** Four publishers known
for this vendor were fetched to find real call sites and none carries it
in served HTML any more - `vg.no`, `aftonbladet.se`, `nzherald.co.nz` -
and `bizjournals.com` answered 403. So the single real-world call site on
record is the one reconstructed above. A HAR from a live Cxense page is
the thing that would change that, and until there is one this section is
reasoning from their source plus one reconstruction, not from a browser.

## What it costs a page

- **Recommendation widgets do not appear.** That is the visible loss, and
  it is the same loss a plain block gives. The container stays where the
  page put it, empty. Nothing is hidden and no layout is held back:
  unlike VWO or Adobe Target, this vendor gates no render.
- **Segments come back empty**, so a page that chooses a paywall message
  or a module order by segment gets its own `defaultValue` - which the
  page author wrote for exactly that case.
- **A page that passes a callback as a string loses it.** See above.
- **An A/B test is always the control.** A page measuring its own variant
  against a Cxense one sees the control.
- **`cX.options.whiteLabel.makeWhiteLabeledUrlEndpoint` is not called.**
  A tenant hook, and the only thing it decides is a hostname to fetch
  from.

What a page KEEPS, which is the point of the file over a plain block:
every call returns what theirs returns, every callback runs, the queue
drains so a page's own code inside `['invoke', fn]` runs, and
`cX.library.m_rawCustomParameters` and the CCE context are built the way
their own code builds them.

## The mutation sweep

`node tools/mutate.mjs cxense` - 77 mutations, 76 killed, 1 expected
survivor, recorded in `tools/mutations/cxense.json` with its reason.

The suite also carries a reduction of `cx.cce.js` itself - its two guards,
its queue drain, its mirror loop and its `window.cxTest` line - run AFTER
this resource, to hold the central claim to a test: their file fetches no
`cx.js`, redefines no library, and a CCE call pushed afterwards still
reaches this file's member through their own drain. The real file is never
run; the reduction was written from it, which is how every vendor snippet
in this repo's tests is handled.

Three of the four things the sweep found are worth keeping here, because
they were all the same shape of mistake - a test that could not see the
thing it named:

1. **The drain's robustness was untestable through separate pushes.**
   Three mutations turned a `continue` into a `return` in the queue
   drain, and all three survived. The reason is this file's own push
   override: every `push` schedules a drain of its own, so a drain that
   returns early is simply resumed by the next one. The case that matters
   is the queue the page's snippet filled BEFORE either of their files
   arrived - those entries share one drain, and an early return strands
   every entry after the bad one. The test was rewritten to seed the
   queue in a script tag ahead of the resource. It then killed all three.
2. **The CCE queue's first drain was untested** for the same reason: the
   ordering test pushed after the override was installed. A second test
   now seeds `cX.CCE.callQueue` from their own snippet shape.
3. **The state was in the wrong place.** Not a mutation but a test
   failure on first run: `cX.library.m_rawCustomParameters` was
   `undefined`, because the state was a closure variable rather than a
   property of the library. `cx.cce.js` reads it by that name.

## The cleanup pass

`/simplify` over the finished file, four reviewers on reuse,
simplification, efficiency and altitude. What it changed, and what it
did not.

**The one behaviour gap:** the consent queue, above. Everything else was
either a reduction with no observable effect or a fidelity correction.

**Reductions.** Each of these was one decision written out two to twenty
times:

- `isBag` / `bag` - the "is this an options object" test appeared twenty
  times in two spellings. It is NOT `usable()`, which also refuses a DOM
  node, and NOT the published `library.isObject`, which also refuses an
  array - `setCustomParameters([ ... ])` relies on an array being a bag.
  All three now exist with that difference stated where they are defined.
- `locOf(key)` - six guarded `w.location` reads, two of them inside an
  IIFE used as a default argument.
- `pump(queue, fn)` - the push override, written twice. It also fixed
  something measured: the override scheduled a drain on EVERY push, so a
  page pushing twenty entries registered twenty-one timers and twenty of
  them found an empty queue. One pending flag coalesces them, and a test
  counts the timers.
- `someOf(each)` - `cxArray.some` and `cxObject.some`, the same six lines
  twice. Worth recording what was NOT changed: neither short-circuits,
  because neither of theirs does (`or.some` and `cr.some` are both
  `r = r || t.call(...)` inside their own forEach), and a page's predicate
  can see the difference.
- `listenerFor(kind)` - `addEventListener` and `removeEventListener`, one
  body with their options normalisation in one place.
- `cxObject.keys` is `Object.keys` with their no-throw guard, rather than
  a hand-rolled accumulator over the same `for...in`.
- `parseMargins` is their four CSS shorthand forms as the index table they
  are. The 3-value case taking `left` from `right` is the off-by-one a
  table makes visible.
- The three client-storage members, `cce.run` (which past its guard IS
  `runCxVersion`), `cce.clickTracker`, `getElementPosition`, the `from`
  assignment and `_isEmptyType`'s table all lost a copy of something.

**Fidelity corrections.** `cX.env`'s `hasHistory`, `hasLocalStorage` and
`hasSessionStorage` were literals beside two that called through to the
library - so the claim "`hasLocalStorage()` and `cX.env` say the same"
lived in two places and the mutation list needed two entries to say one
thing. All five derive now.

**`window.ari` is published their way.** Theirs is
`window.ari = window.ari || {}` on its first line - the same form the
header quotes for the four sibling globals - so a page carrying
`<div id="ari">` keeps the node. This file was asking `usable()` instead,
which refuses a node, and so replaced a global the page owned. `usable()`
answers a different question - may this be built on - and that question is
only asked of `cX`.

**The queue salvage got the other three queues.** A page with
`<div id="cX">` has its queues on the node, and only `callQueue` was being
lifted off it; `_consentCallQueue`, `_prebidCallQueue` and - because
`cX.CCE` is reached through the same refused value - `cX.CCE.callQueue`
were dropped. The test now seeds all four.

**The drain dispatches to an own member only.** `library['toString']` and
`library['constructor']` are functions, so `cX.callQueue.push(['toString'])`
was applied. Harmless in effect, but `combine()` already makes exactly
that decision for its own keys, and now the drain does too.

**Rejected, with the reason.** Three proposals would have made this file
diverge from the vendor, and one would have cost something the file
depends on:

- *Move the `prebid` parking into `library.prebid` so the direct call
  parks too.* Their `prebid` is `prebid: yr` - a no-op member - and their
  drain parks the queued form. Two answers for two routes is theirs, so
  both are kept and the asymmetry is now stated where the drain parks.
- *Share one function value for the seven `( ) => ''` renderers, the two
  `( ) => null` id getters, and the two `invoke`s.* It would make
  `cX.invoke === cX.CCE.invoke` and
  `cX.defaultAdRenderer === cX.library._defaultImageCreativeRenderer`
  true, where the vendor has distinct function objects. This file treats
  function identity as load-bearing elsewhere - the mirror loop exists so
  `cX.getUserId === cX.library.getUserId` holds as it does in their build -
  so it is not going to be casual about it here.
- *Make `cX.CCE` a view over `cX.CCE.library` instead of a snapshot.*
  Their own copy loop re-runs afterwards and would overwrite a view with
  snapshots anyway, and a page assigning `cX.CCE.testGroup` would start
  writing through where theirs keeps the two separate.
- *Replace the `store_.key(i)` walk in `forget()` with `Object.keys`.*
  Measured 11x faster in jsdom at 2000 keys and no faster in Chrome or
  Firefox, both of which cache the key list. It is a privacy-critical
  clear path; it is not being touched for a win that is zero where it
  ships.
- *Drop `cce.getTestGroup`'s user-id branch, which cannot be reached
  because `getUserId` always answers null.* Kept: it records their
  bucketing arithmetic, which is the same reason the five
  `_default*CreativeRenderer` members are published.

**Three of the new mutations survived the first sweep**, all for the same
reason: the test could not see what it named. The three-value form of
`parseMargins` was never asserted, `cX.env.isSecureProtocol` was never
asserted, and the own-member dispatch could not be tested with `toString`
or `constructor` because applying either is harmless - it takes a member
planted on `Object.prototype` to see whether the lookup walks the chain.

**And one of them hung the sweep for twenty minutes.** The mutation written
for `release()` replaced its `shift()` with `[0]`, which never empties the
queue, so `release()` span for ever; `MUTATE_RUN_TIMEOUT` had been raised
to 20 minutes for a slow machine, so nothing cut it off and fifty test
processes stacked up behind it. The mutation now drops what it takes off
the queue instead of never taking it, which fails the same tests and
terminates. Two lessons worth keeping: a mutation must terminate, and the
run timeout is the only thing standing between a non-terminating one and
the afternoon. `tools/mutate.mjs` also refuses a `MUTATE_TEST_TIMEOUT`
larger than the run timeout, which is how the first re-run failed.

**Measured and left alone**, so the next reader does not re-measure:
the two mirror loops cost 7.9 us of a 28 us execution and an indexed form
saves 2.3 us; `rand()` twice at startup is 0.40 us; `cX.env`'s two UA
regexes are 0.037 us; `report()` runs once per page and costs 0.006 us;
hoisting the string out of `setCustomParameters`' scan loop measured
slower than leaving it. The file's cost is its byte count, not its
instructions - an uncached compile of it is ~1 ms against ~28 us to run.

## What the re-review found

A read of the cleanup pass after it was committed, which is the habit this
repo keeps because it keeps paying.

**One real bug, shipped.** `getTopLevelDomain()` threw
`ReferenceError: host is not defined` on any single-label host -
`localhost`, an intranet name. The `locOf` refactor took the `let host`
declaration and left the reference on the `parts.length < 2` branch.
Nothing caught it: `tools/lint.mjs` compiles each resource with
`vm.Script`, which checks syntax and not free variables, and no test
called that member. It went through 49 tests, 73 mutations and a push
clean.

And the sweep had the better version of the finding: the mutation that
deleted the short branch could not be killed, because
`[ 'localhost' ].slice(-2).join('.')` is already `'localhost'`. The branch
the ReferenceError lived on was dead logic, and the first fix had repaired
it rather than removed it. `getTopLevelDomain` is one expression now, with
no `host` binding to dangle, and the mutation tests the label count.

The guard that would have caught the original throw is now a test: call
every published member with benign arguments, on a one-label host so the
short branches are taken. Five members throw and are excused by name, because each throws
on the same input in their build too - `mi(e)` is `e || location.href`, so
`getHashFragment({})` throws there as well, and `_domMatches` is
`Element.prototype.matches.call(e, t)`.

**The link id's shape was never asserted**, so `linkId: ( ) => ''`
survived the sweep. A widget template uses what comes back as an element
id, which makes the shape the contract: `cXLinkId` plus their sixteen
base-36 characters, now asserted on both libraries' `clickTracker`, along
with two calls giving two ids.

**`cce.clickTracker` was delegating with mismatched arguments.** Their CCE
one takes `(item, callback, redirectParams)`; `library.clickTracker` takes
`(url, element, callback)`. Harmless only because the body ignores all
three, which means a function was sitting in the `element` position
waiting for someone to use it. The id shape is shared through a `linkId()`
helper now, not the call.

**`release()` could have spun for ever.** A page that aliased
`_consentCallQueue` to `callQueue` would have had it move one array into
itself. The first fix was an `===` guard, which was wrong for a reason
worth writing down: a guard on a termination condition can only be killed
by a test that HANGS, and a non-terminating mutation is exactly what cost
an afternoon of sweeps one level up. So the loop is bounded by the length
it reads once, the mutation drops the last entry rather than removing a
bound, and the aliased case is a test that cannot hang.

## Leaks and reentrancy

Measured, because "no leaks" is not a claim worth making from a reading.
Over a full lifecycle - boot, a queued call, a pageview, a widget, a CCE
run, a segment lookup:

```
setTimeout             7   every one a one-shot
setInterval            0
requestAnimationFrame  0
window events       none
document events     none
MutationObserver       0
```

Nothing is installed, so nothing survives the page. The only DOM value in
scope is `held` - what `window.cX` is on a page carrying `<div id="cX">` -
and it is referenced by top-level statements only, never from a function
that outlives boot, so no closure retains the node. The queue it is
relieved of IS retained, which is the point of taking it.

**One real growth path, and it is fixed.** `cce.utmParams` grew three
entries per `CCE.sendPageViewEvent`, because their `init()` pushes without
looking and `sendPageViewEvent` calls `init()` every time - and
`_applyContext` then copied all of them into every widget context:

```
before   3 -> 6 -> 9 -> 12 -> 15      widget context: 17 parameters
after    3 -> 3 -> 3 -> 3 -> 3        widget context:  5 parameters
```

An SPA reporting a pageview per route would have grown that for the life
of the tab. The dedupe is a deliberate divergence: for them the duplicates
appear in the request, and nothing is ever sent from here, so they were
growth and nothing else.

**Two bounded paths left alone**, both theirs and both driven by what the
page does rather than by time: `m_customParameters` takes one entry per
distinct key, and `_prebidCallQueue` fills and is never drained because a
prebid module takes it over in their build. `m_externalUserIds` caps at
five as theirs does, and `m_timerIds`, `m_logs` and
`m_previousSegmentReport` stay empty here.

**Reentrancy.** Two paths could bite and neither does:

- `requireConsent` dispatched from INSIDE the drain releases the parked
  queue mid-loop. The released entry appends to the tail and the same pass
  picks it up, so the order is `before, after, parked` - which is their
  `_i()` plus shift-loop ordering exactly. The length bound means even a
  page that re-parks terminates.
- `pump`'s pending flag clears BEFORE the drain runs, so a push from
  inside a handler schedules the next drain rather than being swallowed.

**A known limit, not a regression.** A page that replaces a queue array
outright - `cX.callQueue = []` rather than their documented
`cX.callQueue = cX.callQueue || []` - loses the push override, and nothing
drains for either queue. Their own bootstrap binds its override to the
array that existed then and breaks the same way, so this is left rather
than made an accessor the vendor does not have.

## What is not done here

- **No filter list ships with this.** `extra/` resources are not wired
  into `filters/`; the rules above are for whoever adds them to a list.
- **The ad-serving half is stubbed, not reproduced.** `insertAdSpace` and
  `insertMultipleAdSpaces` route to the same empty answer as
  `insertWidget`. Their five creative renderers, including the
  `document.write` third-party one, are published as functions returning
  `''`. Nothing was read off a live ad response, so there is nothing to
  claim about a page that renders one itself.
- **`window.pdl` is left alone.** The Piano data layer is read by
  `cx.js` (`window.pdl.requireConsent`) and created by neither of their
  files: it is the page's, or another Piano product's.
- **The campaign-reporting half of `window.ari` is empty.** It is filled
  only when `cX.options.campaignReporting` is set, and nothing was seen
  setting it. The five globals that path hooks are
  [left alone](#the-five-other-globals-it-does-not-create).
- **No site was field-tested.** The two builds were read, the behaviour
  was reproduced in jsdom against faithful copies of their own snippets,
  and the 55 tests say what that covers - including one replay of a real
  page's call sequence, reconstructed from a widget request rather than
  observed in a browser. See
  [web compatibility](#web-compatibility-and-where-it-is-thin). A HAR from
  a publisher running the CCE widget layer is the next thing worth having.
