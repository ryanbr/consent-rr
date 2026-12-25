# extra/adobe-launch.js, the notes

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/adobe-launch.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

What the Adobe Experience Platform Tags replacement does, what it keeps
working for a page, what it refuses, and where every claim came from. The
resource is hand-maintained and ships as it is, so the notes live here
rather than in its header.

Everything below was read off a real runtime or measured. The runtime is

```
https://assets.adobedtm.com/5d4962a43b79/96fada676f0e/launch-95431b44ee81.min.js
```

1.8MB unminified-in-name-only, turbine 29.1.0, built 2026-11-17. Quoted
strings and function bodies in this document are theirs.

## Contents

- [What this is, and the rule](#what-this-is-and-the-rule)
- [Why the runtime and not the RC files](#why-the-runtime-and-not-the-rc-files)
- [How it has to be delivered, which changes what it may do](#how-it-has-to-be-delivered-which-changes-what-it-may-do)
- [What a page keeps, and what it loses](#what-a-page-keeps-and-what-it-loses)
- [And the extension's own library code](#and-the-extensions-own-library-code)
- [The hosted library files stop too](#the-hosted-library-files-stop-too)
- [What it breaks, and the check before shipping a rule](#what-it-breaks-and-the-check-before-shipping-a-rule)
- [What it publishes, and where each member came from](#what-it-publishes-and-where-each-member-came-from)
- [The census, which is how the list above was closed](#the-census-which-is-how-the-list-above-was-closed)
- [Field evidence, from the page that reported it broken](#field-evidence-from-the-page-that-reported-it-broken)
- [The decisions](#the-decisions)
- [What it costs per page](#what-it-costs-per-page)
- [The loaded callback, and when it can be called](#the-loaded-callback-and-when-it-can-be-called)
- [The mutation sweep](#the-mutation-sweep)
- [The probe, for a page that breaks under this](#the-probe-for-a-page-that-breaks-under-this)
- [What is not done here](#what-is-not-done-here)

## What this is, and the rule

Adobe's tag manager has had three names - DTM, then Launch, now Experience
Platform Tags - and one global, `_satellite`. The runtime is served from

```
||assets.adobedtm.com/*/launch-*.min.js$script,redirect=adobe-launch.js
||assets.adobedtm.com/launch-*.min.js$script,redirect=adobe-launch.js
||assets.adobedtm.com/*/satelliteLib-*.js$script,redirect=adobe-launch.js
||assets.adobedtm.com/satelliteLib-*.js$script,redirect=adobe-launch.js
||lightning.cnn.com/launch/*/launch-*.min.js$script,redirect=adobe-launch.js
```

The first is the current shape,
`assets.adobedtm.com/<property>/<environment>/launch-<build>.min.js`. The
second is the older flat one, `launch-EN<32 hex>.min.js`, still served.

The last two are the filename a property migrated from DTM keeps,
`assets.adobedtm.com/<hash>/satelliteLib-<hash>.js`, and **the name is the
only thing old about it.** One was read in full:

```
turbineVersion   29.1.0           the same as the launch- build read here
buildDate        2026-11-25       newer than it
_satellite       19 names         the same surface, name for name
track            same wording     "X" does not match any direct call identifiers.
```

So it is this replacement and not an older one. The environment id for
that shape lives in the container rather than the path - the one read says
`ENf535e47c14e34217baab978db67bcfcc` - so nothing is reported for it, and
nothing is invented.

A redirect leaves the script element carrying the url it was going to
fetch, which is the only place the property and environment hashes
survive.

## Why the runtime and not the RC files

The files that look like the thing to block are the rule components:

```
assets.adobedtm.com/<property>/<env>/<build>/RC<uuid>-source.min.js
```

Each is one custom-code action. Four from one real property: three were a
few hundred bytes of first-party code - a privacy preference call, a
third-party pixel loader, a cookie and localStorage write - and the fourth
was 413KB, a whole Web SDK bundle. They are worth stopping.

They are not worth a rule, for two reasons, both of them in their own
runtime rather than in anybody's opinion.

**Nothing but the runtime asks for them.** The chain is

```
core/src/lib/actions/customCode.js      (isExternal)
  -> ./helpers/loadCodeSequentially(url)
  -> ./helpers/getSourceByUrl(url)
  -> @adobe/reactor-load-script(url)    injects the script element
```

So a replaced runtime, which has no rules and runs no actions, asks for
none of them - whatever the property adds later, and however many there
are.

**Blocking one breaks nothing, so redirecting one buys nothing.** This is
`getSourceByUrl`, theirs, reformatted:

```
var o = {};                              // url -> registered code
var s = {};                              // in-flight loads
var c = function(e) { return s[e] || (s[e] = loadScript(e)), s[e]; };

_satellite.__registerScript = function(e, t) {
    var n;
    if (document.currentScript) n = document.currentScript.getAttribute("src");
    else { var i = new RegExp(".*" + e + ".*"); n = byRegexPattern(i).getAttribute("src"); }
    o[n] = t;
};

module.exports = function(e) {
    return o[e] ? Promise.resolve(o[e]) : new Promise(function(t) {
        c(e).then(function() { t(o[e]); }, function() { t(); });
    });
};
```

The failure handler is `function() { t(); }` - it **resolves** with
`undefined`, it does not reject. And the action does

```
return settings.isExternal
    ? loadCodeSequentially(source).then(function(code) {
          return code ? (n = decorateCode(r, code), postscribe(n.code), n.promise)
                      : Promise.resolve();
      })
    : ...
```

`code ? run : resolve()`. A blocked RC file is a skipped action, and the
rest of the rule's actions still run. There is no error path to repair,
which is the opposite of the tealium case, where a block takes out the
page's own inline calls and everything after them in that script.

Two details worth keeping: `__registerScript` keys the registry by
`document.currentScript.getAttribute("src")`, the **element's src**, not
by its first argument - the argument is only a regex fallback for finding
the element. And the registry is checked before loading, so an RC file
already in the page is never fetched twice.

### And the extension's own library code

A fourth shape, and the last of their four library types to turn up
served:

```
assets.adobedtm.com/<property>/<env>/<build>/EX<id>-libraryCode_source.min.js
```

An `EX` file is an extension's library code, and unlike an `RC` component
it is not wrapped in `__registerScript` at all - it is plain script that
installs globals the extension's modules then call. The one read defines
`_trackData`, `window.TMS_getQueryParam`, `window.TMS_AdobeInit` and a
`#TMS_State` element.

Its own container names who fetches it, and which library type it is:

```
"adobe-analytics": { settings: { libraryCode: {
    type: "custom",
    source: ".../9aeb474cc2a9/EX<id>-libraryCode_source.min.js" } } }
```

`type: "custom"` is the `CUSTOM` entry of the `LIB_TYPES` enum below, so
all four of their types now have a case: `MANAGED` is the
`/extensions/EP<id>/` files, `CUSTOM` is an `EX` file like this, `REMOTE`
is an arbitrary url, and `PREINSTALLED` is the page's own copy. Only the
last is outside a replaced runtime's reach.

A second one, from another property, is the same shape with different
contents: it installs `window._uxa`, which is Contentsquare's queue, a
global `s_doPlugins`, which is the hook AppMeasurement calls on every
beacon, and `window.s_objectID` for ActivityMap. Both are `type: "custom"`
in their containers.

One caveat this shape raises and does not settle: an `EX` library installs
globals in the page's namespace, so unlike a rule component it *could* be
what page code calls. Nothing outside that container references the four
above, but the site refuses an automated fetch of its pages, so page-level
use there is unchecked rather than ruled out.

### The hosted library files stop too

Two more url shapes turn up on the same host and look like separate
things to block:

```
assets.adobedtm.com/extensions/EP<id>/AppMeasurement.min.js
assets.adobedtm.com/extensions/EP<id>/AppMeasurement_Module_ActivityMap.min.js
```

The first is stock Adobe Analytics 2.27.0, installing `AppMeasurement`,
`s_gi`, `s_c_il`, `window.s` and `s_objectID`; the second is its
ActivityMap click-tracking module. They are *managed library files*,
fetched by the Analytics extension inside the runtime, and their own
source names them:

```
adobe-analytics/src/lib/helpers/settingsHelper.js
  LIB_TYPES: { MANAGED, PREINSTALLED, REMOTE, CUSTOM }
  MANAGED_LIB_PATHS: {
      APP_MEASUREMENT:     "AppMeasurement.js",
      ACTIVITY_MAP:        "AppMeasurement_Module_ActivityMap.js",
      AUDIENCE_MANAGEMENT: "AppMeasurement_Module_AudienceManagement.js" }

extensions: { core: { hostedLibFilesBaseUrl:
      "https://assets.adobedtm.com/extensions/EP<id>/" } }
```

So a replaced runtime asks for these as well, and they need no rule of
their own - the same argument as the rule components. The tie is direct
rather than inferred: a runtime read here carries
`hostedLibFilesBaseUrl:
"https://assets.adobedtm.com/extensions/EP31dbb9c60e404ba1aa6e746d49be6f29/"`
under its `adobe-analytics` extension, which is the exact path those two
files came from - and the same `EP` id appeared for a different property,
because the id is the extension package rather than the property. The
exception is the
`PREINSTALLED` type, where the property uses an AppMeasurement the page
installed itself: that copy is embedded by the page, usually from its own
host, and nothing here touches it.

## How it has to be delivered, which changes what it may do

On Firefox a `$redirect=` rule naming a user resource works. On Chromium it cannot: uBO
serves its own resources from the extension with a `warURL`, while a user
resource has only its bytes, so the redirect becomes a `data:` URI and
Chromium refuses it with `ERR_UNSAFE_REDIRECT` - the request fails and
neither the real library nor the replacement loads. AGENTS.md has the
mechanism. The symptom is a broken page and an empty console, because
nothing ran.

Measured on Chromium with a live `redirect=` rule naming a user resource:
the request is not redirected AND not blocked. The real library loads and
runs, with no error event on the script element, where the same rule
written as a plain block always logs one. So the rule reads as protection
and is doing nothing at all - worse than either outcome, because the page
looks fine while the container runs.

The form that works there is a scriptlet injection beside a blocking rule:

```
www.example.com##+js(user-adobe-launch)
||assets.adobedtm.com/*/satelliteLib-*.js$script,important
```

Two consequences follow, and both have cost real time. There is no
`document.currentScript` with the embed's url, so `environment.id` is
empty - harmless. And the scriptlet runs whether or not anything is
blocked, so the real library may load immediately afterwards: this must
not do anything that stops it. That is why `window.__satelliteLoaded` is
left alone, below.

## What a page keeps, and what it loses

The page keeps a working `window._satellite`: `getVar`, `setVar`, `track`,
`pageBottom`, `cookie`, `logger`, `notify`, the three deprecated cookie
aliases, `getVisitorId`, `setDebug`, `__registerScript`, and the
`property`, `company`, `environment`, `buildInfo` and `_container`
objects. Page code and container code that calls into it proceeds instead
of meeting `undefined`.

What it loses is every rule, data element and extension: no Analytics, no
Target, no Audience Manager, no ECID, no Web SDK, no direct-call rules, no
page-bottom or DOM-ready or history-change rules, and no custom code
fetched from their CDN.

## What it breaks, and the check before shipping a rule

A tag manager is not a tracker with a fixed api: it is a general-purpose
code injector, and what a redirect removes depends on what the property
was injecting. The api stays - nothing throws - but the work stops.

From the four rule components of one real property, read in full:

- one reads the `CPRA` cookie and calls
  `allytm.extensions.privacy.processCustomerPreference(false)`, then
`allytm.CustomerPreferences.removeUnusedCookies()`
- one writes the `AllyLoginLOB` and `_dtm_cid_guid` cookies, copies a guid
  into `localStorage.CPRAGUID`, and then **dispatches a `guidSet`
CustomEvent at `document`**
- one loads a third-party tag and fires its pixel
- one is a 413KB Web SDK bundle

Two of those four are not only tracking. A page listening for `guidSet`
never hears it, and a login flow reading `AllyLoginLOB` loses a cookie
somebody meant to be functional. That is the shape of the breakage: not
the interface, which this keeps, but the side effects the container had.

**The worst case is a consent manager deployed through Launch.** The
container that was read here resolves `OptanonConsent`, so OneTrust is in
that property. If a property *injects* its banner from a Launch rule, a
redirect takes the banner with it - and AGENTS.md is explicit that a
resource which cannot store the refusal must not remove the UI that could.

**Against a block this is better or equal, and on the sample read so far
it is equal.** Blocked, `_satellite` is undefined, so an unguarded caller
throws and takes out the rest of its script; redirected, it answers. But
the page-level calls that were actually found do not need it. Of the four
sites behind the sample urls, two call `_satellite` from their own html
and both guard it:

```
nvidia       //if(typeof _satellite !== "undefined"){
             //    _satellite.pageBottom();
             //}                                     (commented out entirely)

canadapost   typeof(_satellite) !== "undefined" ? _satellite.pageBottom() : null;
```

`pageBottom` is the only member either page calls, and Adobe's own
documented snippet is guarded, which is presumably why. The other two
sites load the library from script rather than markup, and their
first-party bundles - 225KB and 96KB, both read - reference `_satellite`
not once.

So the honest position: this does not repair a breakage that was
demonstrated on these urls, the way the tealium replacement repairs an
inline `utag.view(...)` that a block takes out. What it does buy is that
the request succeeds rather than failing, that an unguarded caller - page
code, or a first-party wrapper that is not public - finds an object
instead of `undefined`, and that none of the rule components is ever
requested. A sample of four is also not a licence to assume every page
guards its calls.

### Ad-block detection: reported, not performed

Worth knowing in this repo of all places. Twenty containers were searched
for detection - the word itself, the known detector vendors, bait class
names, the zero-height probe, `adsbygoogle`, `/ads.js` - and none of them
detects anything. Two forward a verdict something else reached:

```
localStorage.getItem('adBlockStatus')  ->  dimensionContainer.adBlockStatus
data element %adBlock%                 ->  eVar4, in the Web SDK payload
```

So replacing the runtime stops the reporting and cannot touch the
detecting: whatever wrote that localStorage key, and whatever filled that
data element, is page code or another tag, and would need its own rule.
Nothing here should try to interfere with a value it did not compute - a
stub that answered "no ad blocker" would be inventing an answer, and
`getVar` already returns the empty string it returns for everything else.

Two cautions from running that search. A container variable called `s_adb`
is not ad-block detection: in the one read it is a second configured
AppMeasurement instance, `s_adb = s_gi(s_account)`, parked on `window`.
And every hit for a detector vendor was the substring `inStart` inside
`taggingLoginStart`. Both were read before being believed, which is the
only way to do this.

### The signals a container makes, which are the real loss

The api survives a redirect; a signal the container invented does not. Two
from the corpus, both of them things a page can be waiting for:

```
ally       document.dispatchEvent(new CustomEvent("guidSet", { ... }))
           plus the AllyLoginLOB and _dtm_cid_guid cookies it writes first

another    let e = new Event("pmSegmentsUpdated");
           window.pmSegmentsUpdated = false;
           alloy("getIdentity").then(function (t) { ecid = t.identity.ECID; ... })
```

The second is the sharper case, because it sets a flag on `window` as well
as dispatching at `window`: a page can poll `window.pmSegmentsUpdated` or
listen for the event, and with the runtime replaced it gets neither.
Nothing in the resource can help - the signal is the container's, not
Adobe's, and there is no list of them.

A third shape of the same risk, from another property: not an event or a
flag but an api the container installs on `window`, with the `X = X || {}`
idiom that augments whatever the page already made.

```
window.wgLaunch = window.wgLaunch || {};
window.wgLaunch.ddEventControl = window.wgLaunch.ddEventControl || {};
    ... registerEventListener, eventListeners, processingReady ...

window.digitalData = window.digitalData || {};
    ... page.pageInfo.pageTemplate, derived from location.pathname ...
```

Page code calling `wgLaunch.ddEventControl.registerEventListener(...)` or
reading `digitalData.page.pageInfo.pageTemplate` loses it when the runtime
goes, even though the object it hangs on survives because the page made
it. That is harder to spot than a missing event, because the object is
still there and only some of its contents are gone.

Which makes the pre-flight grep worth running on a property's components
before shipping a rule for its site: `dispatchEvent`, `new CustomEvent`,
and `window.<name> =`, that last one catching the augmenting idiom as
well. What turns up is either telemetry, which is the point of replacing
the runtime, or a page surface, which is a reason to leave that site
alone.

### Body hiding, which is the one that would be a blank page

Adobe Target and the Web SDK can hide the page until they answer. Two
routes, and they end differently.

Configured inside the extension, it never happens: one property read runs
`adobe-target-v2` with `bodyHidingEnabled: true` and `bodyHiddenStyle:
"body {opacity: 0}"`, and at.js is what applies that - bundled in the
library being replaced, so with a stub in place the style is never added.

The other route is the pre-hiding snippet their own instructions put **in
the page**, beside the embed. It adds a style element and waits for at.js
or alloy to take it away. Neither runs now, so a page carrying it stays
hidden until the snippet's own timer - if it has one - which is a blank
page somebody has to write an exception for.

So this resource does what they would: it removes those style elements, by
the ids their own libraries use.

```
at-body-style      at.js, in five of the runtimes read
alloy-prehiding    the Web SDK, in five more
```

Three passes, because the snippet can sit either side of the embed: once
at boot for a snippet already there, then a MutationObserver while the
head is still arriving, and once more at DOMContentLoaded, where the watch
comes down. The watch is on the head's own children, not the document's
subtree - measured before narrowing it, a subtree watch made the engine
build 12001 mutation records on a page of 8000 nodes, for two ids that can
only appear in one place. A test counts the records now. Nothing is
watched after that - a style the page adds later is
the page's own business - and no watch is installed at all when the
document has already loaded.

This is the one place the resource touches the page rather than only
answering it, and the justification is that it is doing the removal the
replaced library would have done, by that library's own id, which can only
reveal content. It is also the only reason this installs a listener: one,
on `document`, for `DOMContentLoaded`, while the document is loading.

### The check

The container is inside the `launch-*.min.js` file, so what a property
injects can be read before a rule is written for it. Fetch the embed and
look at the `modulePath` values and the extension names in
`_satellite.container`:

```
adobe-analytics
core
```

is what one of the properties read here carries - analytics and custom
code, and nothing else, so a redirect there loses tracking and nothing
more. The other carries

```
adobe-analytics
adobe-target-v2
common-analytics-plugins
core
youtube-playback
```

which is a property where the answer is not automatic: Target can
personalise or redirect a page, and losing it changes what a visitor sees
rather than only what is measured. A property carrying something that is
not measurement needs the rule written per site, or not at all - and the
corpus holds four such extensions rather than hypothetical ones:
`adobe-target-v2`, which personalises or redirects a page;
`qualtrics-website-feedback` and `medallia-for-adobe-launch`, which put a
survey in front of a visitor; `branch-mobile-growth`, which handles deep
links into an app; and `adobegoogledatalayer`, which bridges a data layer
the page may read itself. Searching its `RC<uuid>-source.min.js` files for
`dispatchEvent`, `document.cookie`, `localStorage` and third-party script
loaders finds the rest in minutes.

## What it publishes, and where each member came from

Their public API is assembled in one block in the runtime, and this is the
list it assigns - which is why this resource publishes these and not a
guess:

```
n.track, n.getVisitorId, n.property, n.company, n.buildInfo,
n.environment, n.logger, n.notify, n.getVar, n.setVar, n.setCookie,
n.readCookie, n.removeCookie, n.cookie, n.pageBottom, n.setDebug,
Object.defineProperty(n, "_container", ...)
```

plus, from elsewhere in the same library, `__registerScript`,
`_onCustomCodeSuccess`, `_onCustomCodeFailure` and `_monitors`, and
`container` beside `_container`.

### `getVar`

Returns `''` for a name it does not hold. This is a deliberate divergence
and the most important line in the file: a real container calls string
methods straight on the answer. From the one read:

```
var n = _satellite.getVar("OptanonConsentVariable").toLowerCase(),
    i = _satellite.getVar("OptanonConsent").toLowerCase();
```

Theirs can answer that because data elements carry a `defaultValue`,
almost always `''`. A stub that answered `undefined` would throw a
TypeError inside the page's own code, which is worse than answering
nothing.

### `setVar`

Writes a custom var that `getVar` reads back, including the object form
`setVar({ guid: ..., cif: ... })`. Their own custom-code examples use
both.

### `track`

With no rules of any kind, theirs logs exactly

```
"<identifier>" does not match any direct call identifiers.
```

so the stub says their words rather than inventing a message. It trims the
identifier as theirs does. Theirs would throw on a non-string, because it
calls `.trim()` unguarded; this coerces instead, which is the one place
the stub is kinder than the original.

### `pageBottom`

A no-op. Theirs is bound to the page-bottom lifecycle trigger, and in the
custom-script context theirs is literally `function(){}`. With no rules,
nothing is waiting on it either way.

### `notify`

Deprecated in theirs, and still present. The level mapping is copied: 3 is
`info`, 4 is `warn`, 5 is `error`, anything else is `log`, and every call
carries their deprecation notice.

### `cookie`

`get` reads the document's own jar and decodes the value. `remove` writes
the expiry. `set` is a no-op - see the decisions below.

### `setCookie`, `readCookie`, `removeCookie`

The deprecated aliases, each printing the wording theirs prints, including
the suggested replacement call with the arguments interpolated.

### `getVisitorId`

Answers a Visitor-shaped object, not `null`, and this is the one decision
here taken on field evidence rather than on reading their code.

Their custom-script surface is `n.getVisitorId = function() { return null;
}`, and the ECID extension replaces it with the real instance. On a
property that carries that extension - and the one this came from does - a
page sees an object, and page code chains off it.
`getVisitorId().getMarketingCloudVisitorID()` appears 32 times across the
corpus, five of them inside a satelliteLib runtime.

So `null` was worse than the block it replaced: a page guarded on
`_satellite` existing skips the whole branch when the script is blocked,
and enters it when a stub answers - then throws on
`null.getMarketingCloudVisitorID()`. That was reported from the field as a
blank page needing a per-domain exception, on a rule that worked
everywhere else.

The members are read off the ECID library bundled in their runtimes,
confirmed in three of them:

```
getMarketingCloudVisitorID   getVisitorValues      getAnalyticsVisitorID
getAudienceManagerLocationHint                     getAudienceManagerBlob
getLocationHint              getCustomerIDs        getSupplementalDataID
isClientSideMarketingCloudVisitorID                getOptOut
setCustomerIDs               setMarketingCloudVisitorID
idSyncByURL                  resetState            version
```

Every getter answers empty - `''`, or a fresh `{}` where theirs answers an
object - and calls a callback it is handed, synchronously. Theirs takes
one, and a page waiting for a callback that never comes is the same blank
page as one that throws. The object is built per call, as theirs is: a
shared one means a page that writes on the answer sees its own write come
back later, which is the sort of thing that cannot be found from the
symptom. The setters take their arguments and do nothing.

### The same question asked of the other answers `getVisitorId` was the
case where an empty answer threw. The same census over every other stubbed
answer says where it does not:

```
getVar()      .toLowerCase 59  .includes 30  .indexOf 23  .split 16
              .toUpperCase 16  .length 12  .match 11  .replace 10
              .join 12  .map 1  .getItem 2
cookie.get()  .match 8  .indexOf 2
```

The string methods are all safe on `''`, which is 170-odd call sites
arguing the empty string is the right answer. The twelve `.join` and one
`.map` expect an array and would throw on it - but every one of those is
container code, which no longer runs, and no page-level chain of that
shape has been seen. `getVar` keeps answering `''`.

`cookie.get` answers `undefined` for a cookie that is not there, which is
what theirs answers, and ten call sites chain `.match` or `.indexOf` off
it. Those would throw against the real library too on a first visit,
before their own cookie has been written, so the chains are already
fragile and the faithful answer is kept.

On a property with no ECID extension the real `getVisitorId` does answer
`null`, so this is more forgiving than theirs there. That is the right
direction for the error: a missing member is a blank page, an extra one is
an unused object.

### The globals their extensions install

`_satellite` is not the only
thing a page reaches for. Their extensions put their own libraries on
`window`, and a blocked runtime leaves those undefined - so a page guarded
on one skips its work and a page that is not guarded throws. That is the
shape that broke `getVisitorId`. These are the two most-called in the
corpus:

```
adobe.target    VERSION applyOffer applyOffers event getOffer getOffers
                registerExtension sendNotifications trackEvent triggerView
Visitor         getInstance AuthState version
```

36 call sites for `adobe.target`, and an SPA calls `triggerView` on every
route change. `Visitor.getInstance` is in the container of the very
property that reported a page broken by this resource - `window.vsi =
Visitor.getInstance("...@AdobeOrg")` - so a page can as easily do the
same.

Every call answers or settles. `getOffer` calls its `success` with an
empty offer list; `getOffers` calls `success` and resolves with their
response shape, `{ execute: { pageLoad: {}, mboxes: [] } }`; `applyOffers`
and `sendNotifications` resolve; `triggerView`, `trackEvent` and
`registerExtension` do nothing. A page waiting on a Target response that
never comes is a blank page, which is the whole lesson of this file.

Neither is installed over something already there: `window.adobe` is
adopted if it exists, `adobe.target` filled only if absent, `Visitor` only
if absent. In the scriptlet delivery form nothing is blocked, so the real
library may load immediately afterwards and has to win.

Not done: `window.s`, `s_gi` and `AppMeasurement`. That is Analytics' own
library, a far larger surface, and nothing in the corpus shows a page
calling it where the container does not. It is the obvious next one if a
page turns up that needs it.

### `_container` and `container`

`_container` is a getter that warns once, with their wording - "may change
at any time and should only be used for debugging" - and answers a
container shaped like theirs: `buildInfo`, `environment`, `property`,
`company`, `dataElements`, `rules`, `extensions`, with the collections
empty.

### `window.__satelliteLoaded`, which this does NOT set

Every runtime read sets it, at the point it hydrates the satellite object,
and guards on it first:

```
if ( container && !window.__satelliteLoaded ) {
    window.__satelliteLoaded = true;
    ...
```

This used to set it too, for fidelity, and that was a defect reported from
the field. The flag is how their library decides not to hydrate. A stub
that sets it makes a real library arriving afterwards stand down - so a
page where nothing blocked that library loses it anyway, and the page
breaks with the stub alone.

Which is not a corner case, because of how a user resource has to be
delivered. On Chromium a `$redirect=` to a user resource cannot work at
all, so the working form is a scriptlet injection, and that blocks
nothing: the real library loads right after the stub every time. Setting
the flag turned every one of those pages into a page with no Launch at
all.

So it is left alone. If the real library arrives it hydrates over this
object - `window._satellite = window._satellite || {}` and then its own
members - and wins, which is the right outcome for a page nobody asked to
block. The note that used to be here said "it does mean this neutralises a
copy it did not block", which was the bug written down as a curiosity.

### `_monitors`

A page or a debugger can set `window._satellite = { _monitors: [ ... ] }`
before the library loads, and theirs keeps it, because it does
`window._satellite = window._satellite || {}` and assigns onto that. This
adopts the same object and keeps whatever array is there, so a monitor
installed early is not thrown away.

### `buildInfo`

`minified: true`, the turbine version, and empty build dates. The version
is one a real runtime reports, 29.1.0. It varies: twenty-one of the twenty-two
read say 29.1.0 and one says 28.0.0, so this is the modal answer rather
than the only one, and a page that compares it against something exact
will not find what it expects. Nothing read so far compares it at all.

### The census, which is how the list above was closed

Every `_satellite` reference in the twenty-two runtimes and the ninety-one
rule components was counted and diffed against what this publishes. The
union is exactly the 22 members here, plus two typos in properties' own
custom code: `_satellite.geVar`, and `_satellite.looger.error(e)` inside a
`catch`, which against the real library throws a second TypeError out of
the error handler. Both are undefined against their library too, so
matching theirs means not adding them.

A cross-check that does not depend on counting references: the members a
runtime assigns directly, as `_satellite.X = ...` rather than through its
local alias, are `__registerScript`, `_onCustomCodeFailure`,
`_onCustomCodeSuccess`, `container`, `getVisitorId`, `pageBottom` and
`track`. All seven are published here.

The sub-objects were counted the same way: `cookie.get` 53 times,
`cookie.set` 20, `cookie.remove` 4, `logger.log` 14, `logger.info` 4,
`company.orgId` 6, `environment.stage` 7, `environment.id` 1,
`property.name` 4, `buildInfo.buildDate` 1. All present.

A second outlier is worth more than a mention, because it looks exactly
like a missing member. One property's container calls

```
"doi" !== _satellite.getQueryParam("pageMode") ? ... : ...
```

`getQueryParam` was a DTM member and turbine dropped it. No runtime read
here assigns `_satellite.getQueryParam` - the two apparent definitions
turn out to be AppMeasurement's own `s.Util.getQueryParam`, which hangs
off `window.s`, and the `common-analytics-plugins` plugin module of the
same name. So that call throws a TypeError against Adobe's own library too, and
matching theirs means not publishing it. Two properties carry such a call
now, and the second shows why nobody notices - it is inside a `try`:

```
try {
    e = digitalData.page.attributes.productFindingMethod ||
        _satellite.getQueryParam("view")
} catch (e) { }
```
 A container migrated from DTM can carry calls its
own runtime no longer answers.

What the census did find is a second class of api, and it is deliberately
not here: the vendor libraries the runtime bundles install their own
globals, and those go with it. Counted across the corpus -
`adobe.target.getOffers` 9, `applyOffers` 9, `getOffer` 6, `triggerView`
5, `trackEvent` 2, `registerExtension` 4, `VERSION` 4;
`Visitor.getInstance` 4; `adobeDataLayer.getState` 4, `push` 6, `version`
2; `AppMeasurement` 20; `s_gi` 5; `alloy` 57.

Every one of those calls is made by container code or by the bundled
library itself - code that no longer runs - so none of it is page-level
breakage in this corpus. The one to watch is `adobeDataLayer.getState`,
because the client data layer library is bundled in the runtime and
upgrades the page's plain `adobeDataLayer` array in place: a page that
calls `getState()` itself gets a TypeError, and the check is a grep of the
page rather than of the container.

One finding from the census went into the resource. A container's custom
code flattens its data layer into `setVar` calls and then **reassigns
`_satellite.getVar`** with a wrapper of its own. A stub that published its
members read-only would throw there, so the surface is writable and a test
pins it.

## Field evidence, from the page that reported it broken

A product listing page on one property was reported as a blank page under
this resource, and was the reason an exception was nearly shipped for it.
Three console runs with the probe, same url, same session:

```
library allowed, no block    children 17 at DCL -> 43 at load
                             _satellite at load is a real library, hydrated
                             over it | members 21
                             its rules ran: pixels, and one error of its own
                             digitalData read 116 times

blocked, this resource       DID NOT LOAD satelliteLib-5768eb8c....js
                             children 14 at DCL -> 21 at load, body visible
                             _satellite at load is still this replacement
                             track("cpj_plp"), track("internal_campaign"),
                             track("feedbackImpression") all answered
                             nothing threw, digitalData read 21 times
```

Reproduced on two separate runs, the second on a later build of the probe,
with the same numbers each time. So the page renders with the replacement in
place and needs no exception.
The smaller child count is the pixel nodes their container appends, which
is the blocking working rather than content missing; nothing in the log
says anything is absent, and the body is visible with the listing present.

Then the same property stopped working again after its cookies were
cleared, and ten rounds went into it. What was established, each from a
console run rather than from reasoning:

```
no consent manager anywhere      none of 20 globals, top frame or any iframe
nothing Adobe is read            s, s_gi, adobeDataLayer, AppMeasurement,
                                 alloy: every count 0, no call but pageBottom
the data layer reaches {page,search}   and stops short of cpj, activity,
                                 flag, internal, geolocation, form - the six
                                 that arrive with the three track() calls
every other cookie is present    jarvis-id, sessionId, globalAccessToken,
                                 rl_anonymous_id, _ga, _gcl_au and 12 more
their cookies                    none, and blocked they never come back
```

So the page is warm in every respect except Adobe, it asks this
replacement for nothing, and it stops where enrichment that depends on
their state would start. The one untested explanation left is that cookie:
allow the library once so it writes AMCV and s_ecid, block it again
without clearing, and see whether the page recovers.

Until that is run, the honest answer for this one property is
`domain=~tatacliq.com` on the blocking rule. The candidate fix - writing
an `AMCV_<org>@AdobeOrg` with a synthetic MCMID - means inventing an
identifier for every site that uses this resource, which is the one thing
it was built not to do, and the org id is not knowable from a blocked url
anyway.

Four defects came out of those rounds and all of them were in this repo
rather than on the page: the stand-down flag, a visitor id of null, a
missing Target api and a missing Visitor global. Three more were in the
probe, and one of those - patching fetch - invented a failure of its own.
That is the return on the exercise; the site itself is unresolved.

What actually caused the blank page was in here: this resource used to set
`window.__satelliteLoaded`, their own double-init guard, which made a real
library stand down while a stub that could not answer stood in for it. The
notes recorded that the flag was set and even what it was for, three
commits before the report came in, as a curiosity rather than a
consequence.

An error their own container throws - a Criteo custom-code action reading
a property of something undefined - appears only in the runs where the
library is allowed. Blocking it removes that error rather than causing
one. It is worth knowing before the next report arrives naming it.

The exception that was nearly shipped would also not have worked as
written: `@@` does not disable a `##+js()` scriptlet, which needs `#@#`,
and a `,important` block beats the `@@` anyway.

## The decisions

**`getVar` answers `''` for a name it does not hold, not `undefined`.**
The evidence is above. It is a divergence from theirs for unknown names,
and it is the difference between a page continuing and a page throwing. It
is not a coercion: a value the page stored through `setVar` comes back as
it went in, including `undefined` and `null`, because that is what theirs
does with what it was handed. The empty string is for names nothing has
set.

**`cookie.set` writes nothing, but carries out a deletion.** A write is
the thing being removed - this is how their containers persist identifiers
like `_dtm_cid_guid` and `s_ecid` - so a `set` that keeps a value is
ignored, and an existing cookie keeps the value it had. A deletion can
only take data away, so it is honoured, in each of the three shapes real
containers use: an empty value, `expires: 0`, and a bare negative day
count, which is the DTM-era third argument their own js-cookie would not
honour either. A read answers the page about state it already has, over no
network, so it is honoured too.

`remove` removes, and expires both spellings of the name when they differ.
Theirs encodes the name it writes and decodes the name it reads, so a jar
can hold either - one the page wrote raw, one their library wrote encoded
- and a removal that expires only the encoded form leaves the raw one
behind. It did, until a re-review reproduced it: `remove("a b")` wrote
`a%20b=` and `a b=1` stayed in the jar. Expiring both can only take
something away, and the read decodes for the same reason in the other
direction.

**`environment.stage` is always `production`, and not derived.** The embed
url can in principle name a staging or development build, and deriving the
stage from it was considered and dropped: `stage` is `"production"` in
every container read, and no `-staging` or `-development` embed url
appears anywhere in the corpus. Reporting anything else would be
inventing. The filters test asserts those two url shapes are covered by
the rule, which is true of the pattern, but neither shape has been seen
served.

**Nothing about the property is invented.** `property.name`, `property.id`
and `company.orgId` are empty strings, because they live in the container
and not in the url. `environment.id` is the hash the url carries, and
`stage` is `production`, which is what a `launch-<build>.min.js` without a
`-staging` or `-development` suffix is.

**Empty strings rather than absent members**, for the same reason as
`getVar`: page code reaches through these.

**It says nothing until a page asks.** `setDebug(true)` is the only thing
that turns the logger on, matching a runtime whose logger checks a debug
flag before printing. `setDebug` does not persist the flag anywhere;
theirs writes it to storage, and a replacement that writes storage to
record its own debug state would be writing storage.

## What it costs per page

```
file on disk      18622 bytes
injected          13639 bytes
compile           0.063 ms (median of 200)
boot              0.17 ms (median of 25, in jsdom)
timers            0
listeners         0
cookie reads      0
cookie writes     0
storage calls     0
requests          0
```

Those bytes went three ways and are worth separating. An optimisation pass
took 812 off by deleting dead computation. Two compatibility changes - the
deletion-shaped `cookie.set` and the two cookie-name spellings - put 1724
back, knowingly: a page that clears a cookie through their api now has it
cleared. A second optimisation pass took 541 off again without changing
any behaviour, by writing the same thing in fewer statements: one decoder
for the name and the value instead of two try/catches, one line per expiry
instead of an array, the five logger levels generated rather than listed,
and their notify mapping as a table. Net 371 more than before any of it,
and compile and boot are the same within the noise of measuring them.

The first was dead computation. The identity helper captured the property
hash, the environment hash and the build from the redirected url, and only
the environment is published: the other two would be inventing an id,
which the decisions above say not to do. It captures one group now, and
the two regex groups and the three-field object are gone.

The second was the two-line comments inside the body, where uBO strips
only the ones at column zero. There were twelve: eleven are a line each
now and the twelfth went with the code it described. Eighteen comment
lines ship, 1284 bytes of the 7930, and this file's reasoning is in this
document anyway.

Every zero is pinned by a test that wraps the accessor before any script
runs, rather than reading the result afterwards: `document.cookie` both
ways, all five methods on `Storage.prototype`, `fetch`, `sendBeacon`,
`XMLHttpRequest`, script insertion, and `addEventListener` on window and
document. The expected record is empty - unlike the other three, this one
installs no listener at all, because it has no lifecycle to run.

## The loaded callback, and when it can be called

`window.__satelliteLoadedCallback` is a legacy hook a page defines to be
told the library is up. No runtime in the corpus of 123 bundled files
calls it, while 23 of them publish `pageBottom`, so it is a leftover
rather than something live - but a page that defines it and is never
called waits forever, which is the failure mode this whole file exists to
avoid, so it is answered.

When was wrong until now. The check ran once, at `document_start`, where
the page below does not exist yet: an inline script that is about to
define the callback has not run. So the call could only ever fire for the
redirect delivery, which runs at the embed's own position after earlier
inline scripts, and never for the scriptlet delivery - the delivery every
Chromium user gets. That is the same mistake AGENTS.md records for tags a
consent manager parks.

It now runs twice, at install and again at `DOMContentLoaded`, at most
once in total, and it rides the listener the pre-hiding reveal already
registers instead of adding a second one, because a test asserts this file
touches the page exactly once and that is worth keeping.

One subtlety the sweep forced out: the guard has to be `typeof fn !==
'function'` and not `fn === undefined`. Reaching the call with a number
throws into the catch, which from the page looks the same - except the
callback has been marked as told, so a real one defined a moment later
never runs. A page that sets the property to something else first and the
function afterwards is what tells them apart, and that is now a test. The
equivalent mutant this replaced has been removed from the sweep's expected
list.

This does not fix the property that reported a stall. The probe showed
that page never defines the callback at all. It is a gap for whichever
page does.

### The comment trim

Injected was 15881 with 5042 of that comment - 32%, the highest in this
directory and three times any sibling's absolute total. uBO strips only
the comments at column zero, and only when followed by a space, so an
indented one ships to every user. The long blocks moved into the header,
where they cost nothing: 13639 injected, 2800 of comment, 21%.

Nothing was lost. The three things that cost a field report - the
double-init flag, the visitor id, the loaded callback's schedule - are
written out at the top in more detail than they had beside the code, and
39 one-line comments remain where an edit could go wrong. The code lines
are byte-identical before and after, checked by comparing the non-comment
lines, with the suite and the sweep re-run and the probe regenerated,
since tools/make-probe.mjs builds it from this file.

The cost block above had also gone stale at 12057 and 9113, from before
several changes. It is measured now.

## The mutation sweep

`tools/mutations/adobe-launch.json`, run by `npm run mutate --
adobe-launch`:

```
68 mutations: 66 killed, 2 expected survivors
```

Four of the first pass's six survivors were worth the sweep on their own.
One was not a weak test but a defect: the legacy flat-embed branch parsed
a build id that nothing publishes, so it was dead code shipping to every
user, and it was deleted rather than tested. The other three were real
gaps - a cookie name matched as a prefix rather than exactly, which a
property writing both `CPRA` and `CPRAGUID` would get wrong; a throwing
`__satelliteLoadedCallback` reaching the page as an uncaught error; and a
stub that locks `window._satellite` so the real library could never take
over. The two that remain cannot be killed, and the file names why, with
the paired mutation that kills the second one when both of its guards go
at once.

## The probe, for a page that breaks under this
`extra/adobe-launch-probe.js` is this resource with instrumentation around
it, and it is not for a filter list. Point one rule at it while diagnosing
a page, read the console, then put the rule back.

It reports, in this order: how it was delivered - a redirect names the
url, a scriptlet says so, and silence means the resource never reached the
page at all, which on Chromium is what a `$redirect=` to a user resource
always means; every call on what this publishes, with arguments, answer,
and chains off a returned object; every read or write of `s`, `s_gi`,
`adobe`, `adobeDataLayer`, `Visitor`, `AppMeasurement`, `alloy`,
`digitalData` and the two satellite callbacks, capped at three reads each
with a total at load; whether a pre-hiding style is still present and what
the body's computed opacity, visibility, display and child count are; and
anything that threw, told apart from anything that failed to load - an
error event on an element carries no message, which is why a blocked
request reads as an empty exception until it is labelled.

Everything is buffered on `window.__probeLog` as well, because lines
scroll away and pages navigate.

Request tracking is off unless asked for, with `#probeRequests` on the url
or `localStorage.probeRequests = '1'`, and the log says which. Patching
`fetch` and `XMLHttpRequest` is detectable - `String(fetch)` stops saying
`[native code]` - and a site that checks stops making api calls. One did:
a product listing never issued its search request at all while those were
patched, and two runs were read as this resource breaking the page when
the probe was breaking it. An instrument that changes what it measures is
worse than a blind spot, because a blind spot does not invent a defect.
Anything here that patches something a page can inspect has to be opt-in
for the same reason.

It is generated by `tools/make-probe.mjs` and a test compares the
committed file against what that script builds from the current resource.
That test exists because the probe drifting is not a hypothetical: six
rounds of one field report were spent on a probe whose embedded resource
predated every fix being tested, while its build stamp hashed only the
resource and could not say so. The stamp now covers both, and the test
fails on drift.

## What is not done here

**The corpus, and what it still cannot say.** Twenty-two runtimes were
read in full, ninety-one rule components and three extension libraryCode
files, across thirty-three properties - twenty-eight identified by the
hash in their path, plus five flat `launch-EN<id>.min.js` embeds whose url
carries no property at all - and four of the pages that embed them.

The counts are derived from the files rather than remembered: every rule
component names its own url inside its `__registerScript` call, so the
properties can be counted by reading them. Derived every time, too - one
revision of these notes incremented the runtime figure by arithmetic
instead of recounting, and stood a runtime ahead of its own evidence until
the next batch happened to make it true.

All twenty-two runtimes carry the same `_satellite` surface, checked three
independent ways - the members each one references, the members each one
assigns directly, and their own string literals rather than minified
variable names. Twenty-one are turbine 29.1.0 and one is 28.0.0, which is
better evidence than a single version would have been: the surface is the
same across two majors. tealium and perimeterx were written against dozens
of builds each, so this is still the thinnest corpus of the four, and what
it cannot tell is how a property unlike these thirty-three behaves.

Two of those runtimes were worth reading for one line each: the sixth is
where `window.__satelliteLoaded` was found, and the eighth is where
`_satellite.getQueryParam` turned out not to be missing.

**No `s_code` or `AppMeasurement` stub.** This replaces the tag manager,
not the Analytics library it fetches - and when the runtime is replaced
that library is never fetched, so there is nothing to stub. What is not
covered is a page that embeds AppMeasurement itself, their `PREINSTALLED`
library type: those `window.s` calls would meet a blocked script rather
than this. That is a second resource, not a rule here.

**A self-hosted runtime needs its own line.** One is in the rules above. A
site can serve the whole thing from its own host, and the layout is
Adobe's mirrored exactly:

```
<host>/launch/<property>/<env>/launch-<build>.min.js
<host>/launch/<property>/<env>/<build>/RC<id>-source.min.js
<host>/launch/<property>/<env>/<build>/hostedLibFiles/EP<id>/AppMeasurement.min.js
```

The runtime read from one is turbine 29.1.0 with the same surface and
nothing unpublished, so the resource is already right for it; what is
missing is only a rule, and there is no generic one to write. The path
shape is Adobe's and the host is anybody's, so a pattern over hosts would
replace whatever else happened to use the same layout. Each site is its
own line, written against a url somebody has seen, and a test asserts no
rule here carries a wildcard in its host.

It is also where this resource matters most. Everything that deployment
fetches - the components, the Analytics library under its own
`hostedLibFiles/EP<id>/` path - is first-party as well, so nothing else
there can be reached by host without hitting the site's own scripts.
Replacing the runtime is the only clean lever.

**Nothing for a property's private additions.** Two routes were seen, both
made by code that no longer runs once the runtime is replaced, and neither
with a list to publish from. One container's scroll-depth trigger keeps
its state on `_satellite._ags055`, created by the extension that reads it -
`ags055-time-spent-and-scroll-depth-combined-event`, which is in two of
the properties read.
Another defines a helper on the object from a custom-code action with
`global: true`, the author's comment included:

```
//utility function so you don't always have to do a bunch of
//redundant typeof if statements
_satellite.safeCheck = function (obj) {
    ... _satellite.logger.warn("safeCheck error:" + e) ...
}
```

`safeCheck` is in one of twenty-two runtimes. This is the boundary tealium's
notes draw around per-tenant extension members, with one addition: a
container can extend `_satellite` itself, so a member a census finds is
not necessarily Adobe's.

A property can also *read* members that something outside the runtime
wrote. One has a `javascriptVariable` data element whose path is
`"_satellite.db.currentOPrAURL"`, and another reads `_satellite._db`
defensively, falling back to `adobeDataLayer.getState()`. No runtime
assigns either, so the writer is the page or another tag - which is why
this publishes an extensible object, with a test pinning
`Object.isExtensible` and both of those names. Sealing it would break that
silently in strict mode and loudly outside it.

**Nothing for the RC files, by choice.** See above: their loader resolves
a failed one to `undefined` and the rule carries on.
