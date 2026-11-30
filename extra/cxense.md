# extra/cxense.js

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

`node tools/mutate.mjs cxense` - 64 mutations, 63 killed, 1 expected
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
  and the 44 tests say what that covers. A field report on a publisher
  running the CCE widget layer would be the next thing worth having.
