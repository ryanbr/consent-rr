# extra/ensighten.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/ensighten.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

Notes for the Ensighten / CHEQ `Bootstrap.js` replacement. The resource's own
header carries the filter rules and the load-bearing decisions; this file
carries the evidence for them, the builds that were read, and the
member-by-member detail.

## What is being replaced

Five tenant builds were read, all fetched on 2026-12-01:

| url | bytes | bootstrapVersion | core | gateway | isPublic | clientId |
| --- | --- | --- | --- | --- | --- | --- |
| `clickcease/prod` | 358460 | `v14` | 1.26.0 | 2.3.832 | 1 | 2841 |
| `cq_powtoon/prod` | 350291 | `v9_20230706` | 1.26.0 | 2.3.824 | 1 | 2983 |
| `RSA/prod` | 500927 | `v13` | 1.26.0 | 2.3.821 | 1 | 2837 |
| `uw-nihonhotel/tokyostationhotel` | 339937 | `v13` | 1.26.0 | 2.3.812 | 0 | 2774 |
| `rws/privacy_b2c_stage` | 317078 | `v11` | 1.26.0 | 2.3.810 | 0 | 2531 |

all under `nexus.ensighten.com/<client>/<publishPath>/Bootstrap.js`. They are
not one file with different ids in it: four bootstrap versions, five gateway
versions, and one core version between them. `nexus-test.ensighten.com`
serves a sixth build of the clickcease tenant (350306 bytes), which is why
the rules name that host too.

Two more urls were asked for and answered **`//HTTP:default`** - fifteen
bytes, served as `application/javascript` with a 200. That is their CDN's
answer for a client or publish path with no build behind it, and it is
already just a comment, so a rule pointed at one replaces nothing with
nothing. Worth knowing before concluding from a 200 that a tenant is live.

What varies per tenant, measured over those five: the client, the publish
path, the client id, the bootstrap version, the gateway version, whether the
file is served from `nexus` or first-party (`nexus:""` with a relative
`serverComponentLocation` on two of five), the category names, the
per-category defaults, and `isPublic`. What did not vary once: `ns`,
`registryNs`, `dataLayerName`, `scUseCacheBuster`, `enableTagAuditBeacon`,
`enablePagePerfBeacon`, `beaconSamplingSeedValue` (11 on all five) and
`enableTCF` (false on all five).

`isPublic` is the one that looked constant on two builds and is not: it is 1
on the three `prod` paths and 0 on the two named ones
(`privacy_b2c_stage`, `tokyostationhotel`). Five for five, so it is derived
here from `publishPath === 'prod'` rather than pinned - which is a guess
about the rule behind their flag, and a better one than the 1 it used to
answer on every tenant.

One file carries three things:

- **their tag manager**, the `Bootstrapper` core, 1.26.0 in both
- **the CHEQ privacy gateway**, whose own license banner names
  `privacy-gateway-2.3.824.min.js` - a consent manager with a banner, a
  consent modal, DSAR modals, Google consent mode, a GPC monitor, reporting
  beacons, and a tag-blocking enforcement layer
- **the tenant's own compiled tags**, inline, as `Bootstrapper.bindImmediate`
  and `bindDependencyImmediate` calls with deployment ids attached

So this is not a tag loader that fetches a container, the way Adobe Launch or
Tealium are. The deployment IS the file. Replacing it means no tag, no rule,
no banner and no gateway - and nothing is left parked for anything to revive,
because the gateway's enforcement went with it.

The one request their core makes on its own is the server component, and both
tenants' answers were fetched. They are two different protocols:

    GET nexus.ensighten.com/clickcease/prod/serverComponent.php
        ?namespace=Bootstrapper&ClientID=2841&PageID=...
    {"pageFiles":[],"dataDefinitionIds":[]}

    GET nexus.ensighten.com/cq_powtoon/prod/serverComponent.php
        ?namespace=Bootstrapper&ClientID=2983&PageID=...
    Bootstrapper._serverTime = ''; Bootstrapper._clientIP = '';
    Bootstrapper.callOnPageSpecificCompletion();
    Bootstrapper.setPageSpecificDataDefinitionIds([]);

And that is only the core's own request. Everything else their file asks
for is asked for by the gateway, so with the file replaced none of it is
requested and none of it needs a rule of its own:
`nexus/privacy/environments/<client>/<env>/<hash>.json` for an async
environment, `.../banner/<hash>.html` and `.css` and the modal pair beside
it, `data.privacy.ensighten.com` and `nexus/privacy/v1/b/b.rnc` and
`/privacy/v1/c/b.rnc` for the consent and tag beacons, `nexus/error/e.gif`,
`nexus/alerts/a.gif`, `nexus/<client>/<env>/TagAuditBeacon.rnc`,
`nexus/<client>/<env>/perf.rnc`, `<client>/<env>/code/*.js` for the page
files the server component names, and `t.nc0.co/pc/<client>/privacy` for the
geolocation one tenant's tag reads its `Bootstrapper.privacy.gdpr` from.

v14 `fetch`es JSON and hands it to a `process()`; v9 inserts the answer as a
script and lets it call back into the core. That second one is worth keeping
in view: it is a vendor shipping executable JavaScript as a configuration
response, and it is also the specification for the terminal execution states
(below). With `Bootstrap.js` replaced, neither request is made.

## The field page

Neither tenant's home page carries the tag in served html any more, but
`app.clickcease.com/login` does, and the whole `<head>` is worth having
because it decides one of the arguments here:

    <script src="https://nexus.ensighten.com/clickcease/prod/Bootstrap.js">
    </script>
    ...
    <script async src="https://euob.thisgreencolumn.com/e/<hash>.js"
        data-ch="ClickCease" data-jsonp="onCheqResponse"></script>
    ...
    <script>function gtag(){dataLayer.push(arguments)}
        window.dataLayer=window.dataLayer||[]</script>
    <script>...googletagmanager.com/gtm.js?id=GTM-PDC49N...</script>
    <script>...cdn.segment.com/analytics.js/v1/<key>/analytics.min.js...</script>

Four things come out of it:

- the tag is a plain synchronous `<script src>` in the head, with no
  attributes and no configuration beside it, and it is the FIRST script on
  the page. So `document.currentScript.src` is there for the redirect
  delivery, and the tenant is read off the path.
- there is no `window.ensDataLayer` on the page at all. Their core only ever
  reads that global (for `ens.whitelist` / `ens.blacklist`); it never creates
  it, and neither does this file.
- the page loads **its own GTM and its own Segment**, below the Ensighten
  tag. Those are not Ensighten tags; they are the page's, and they run whether
  Ensighten does or not. What the gateway was doing for them is filtering
  their requests and setting their consent-mode defaults.
- `gtag` and `dataLayer` are defined BELOW the Ensighten tag, so a consent
  default pushed from where Bootstrap.js sits lands in the array before GTM
  reads it. Measured, not assumed: their own `setGTag` does
  `window[dataLayer] = window[dataLayer] || []` and pushes, which is exactly
  what the page's own two lines then adopt.

## What it leaves running, measured

A pass for leaks and reentrancy - counted over a whole lifecycle rather than
read off the source. Three rounds of every binding mode, an and-group, data
definitions, the whole gateway surface, and then 2.3 seconds of quiet to get
past the last pass of the bounded poll:

| | theirs | here |
| --- | --- | --- |
| `setInterval` | one, `testAll` every 100ms, for the life of the tab | **none** |
| `requestAnimationFrame` | none | none |
| `MutationObserver` | none in the core; the gateway watches elements | none |
| window listeners | `load` | `load`, one-shot |
| document listeners | `DOMContentLoaded` | `DOMContentLoaded`, one-shot |
| `Image` | one per error, alert and beacon | none unless something throws |
| cookies written | the whole record at every page load | **none** |
| `setTimeout` | per rule pass | one-shot only, bounded by what the page did |

Growth is bounded by the page as well: one rule per registration, one id per
run, one category per distinct name asked about, and the consent default
goes into the data layer once however many times the engine is driven. There
is no path here that grows with time.

Reentrancy, probed rather than assumed:

- **A rule that calls `testAll()` from inside its own code does not
  re-enter itself.** Their `execute()` sets `hasRun` in a `finally`, so
  during the code it is still false - what stops the recursion is the
  `runTime.length !== 0` check, which is theirs. A rule registered from
  inside another rule's code runs in the same pass.
- **A rule that registers its own id again is refused**, as theirs is.
- **The second copy of the resource is inert.** A user with the network rule
  AND the scriptlet gets this twice; the second install finds a
  `Bootstrapper` with a `bindImmediate` and returns, so there is one console
  line and one consent default rather than two.

None of that needed a fix. All of it needed a test, which is the point: the
claims were in the header and in these notes with nothing holding them up,
and the one about the interval is the whole reason the bounded poll exists.

## The regression the superset was hiding

A pass asking the other question - not what is missing, but what got worse -
and the honest answer is that removing the invented category list broke
something the invented list had been covering up.

**`getConsentStatus().<category>.categoryEnabled` threw on a first visit.**
That access is how their own API reads, and with the six-name superset in
place it answered `false` for any of those six, which covered three of the
eight tenants that have a gateway. Dropping the list left the map empty, so
the same access became `Cannot read properties of undefined`. Measured by
booting the resource and making the call, not by reading the diff.

The fix is neither of the two previous versions. The map forms -
`getConsentStatus()`, `getUserPreferences()`, `getList()` and the
environment's `optVals` - now answer for a category nobody has named, which
is the policy the calls that TAKE a name already had, while
`Object.keys` on them stays honest and lists only what a record or the page
has named. So:

    getConsentStatus()['Targeting Cookies'].categoryEnabled  ->  false
    Object.keys(getConsentStatus())                          ->  []

A page that indexes the map works on every tenant, including the five whose
categories the superset never contained; a page that iterates it still
renders nothing rather than something invented. It is a `Proxy` with a `get`
trap, falling back to the plain object where `Proxy` is missing, and `key in
target` is checked first so `hasOwnProperty` and the rest of
`Object.prototype` still behave.

**And the learned list could be poisoned with junk.** `getCookie()` with no
argument answered `'0'` and then `getCookieTypes()` listed `"undefined"` as
one of the tenant's categories - as did `null`, `7` and anything else
`String()` could stringify. Theirs throws on a non-string, because
`_parseCookieSuffix` calls `.replace` on it. A category name is a non-empty
string now, junk answers absent, and nothing is learned from it. That one
was worse than the first finding, because it corrupted the honest list that
had just replaced the dishonest one.

Both are regressions this file introduced in its own earlier commits, which
is the point of asking the question separately from "what is missing".

**And the fix for the first one hid a test.** The mutation that drops their
always-allowed `default` bucket from `getList()` survived the sweep, because
a tolerant map answers `[]` for `default` whether the key is there or not.
The test was asserting the value; it asserts the key now. That also settled
what `default` is: it is in none of the thirteen `cookieTypes` lists, so it
is not a category - it joins their bookkeeping names, which means asking
about it does not learn it, `getCookie('default')` is absent as theirs is,
and the consent map does not carry it while `getList()` still does.

## Completeness, measured

Booted and diffed against the unions extracted from all thirteen builds:

| surface | published | measured union | gap |
| --- | --- | --- | --- |
| `window.Bootstrapper` | 71 | 73 | `context`, `calculateCookieDomain` |
| the map answers | any category | per tenant | none, see the section above |
| `Bootstrapper.gateway` | 55 | 55 | none |
| `ensightenOptions` | 16 | 16 | none |
| `ensClientConfig` | 11 | 10 + `ensCreateElement` | none |
| `gateway.googleConsentManager` | 16 | 16 | none |
| `gateway.templateManager` | 3 | 3 | none |
| `gateway.environment` | 14 | per tenant | see below |
| `Bootstrapper.privacy` | created, 3 hooks called | 3 + 36 UI hooks | the 36, no UI |

Nothing is published that is not in a union - the invention check runs in
the same direction as the omission one, and a test compares the whole core
list both ways.

The three names deliberately not published:

- **`context`** is theirs and is assigned only from
  `process(response.context)`. No server component is fetched, and the one
  JSON response measured carries no such field.
- **`timing`** is theirs and is set by the page-performance beacon, behind
  `enablePagePerfBeacon`, which is the string `"false"` on all thirteen
  builds. The only thing the member exists for is a beacon that is not
  sent.
- **`calculateCookieDomain`** is not theirs at all: `rws`'s own tenant tag
  hangs it on the object. It went with the file, and so did everything that
  called it.

And `window.gateway`, their undeclared assignment, which is the internal
gateway rather than the published copy - 53 members of which 21 are not on
`Bootstrapper.gateway` at all. Its own section says why not.

What completeness does not fix, and none of it is a missing member:

- the gateway is published on all thirteen tenants though five have none
- the calls that LIST categories answer what is known rather than a list
  this file made up, while the calls that INDEX one answer for any name
- there is no IAB layer, because no build carries one
- `ensEvent` and `data` are not invented, because they live in the `code/`
  files nothing here fetches
- the 36 banner and modal hooks are never fired, because the UI that fires
  them is gone - which is also true of their own `setOpenBanner` path

## The two surfaces

### `window.Bootstrapper`, their core

Their factory builds two objects and returns one of them, so half of what
reads like API is private. The returned object's members were extracted from
both builds and diffed:

- 60 in both builds
- 7 in `v14` only: `bindAndGroup`, `context`, `dataDefinitionIds`, `extend`,
  `getAndGroups`, `initialize`, `triggerEvent`
- 3 in `v9` only: `_clientIP`, `_serverTime`, `dataDefintionIds`

That last one is theirs, spelled that way: `v9` initialises
`c.dataDefintionIds = []` and then pushes to `c.dataDefinitionIds`, which the
factory never creates. It looks like a build that cannot register a data
definition without throwing - and it is not, because the generated wrapper
repairs it from outside. Both builds carry one line immediately after the
core IIFE:

    Bootstrapper.dataDefinitionIds = [];

So `dataDefinitionIds` is an array on both and the typo'd name is a vestigial
empty one. Both names are arrays here, which is what the two builds between
them have. A first reading of this file had the v9 path throwing and said so
in two places; it was found by scanning the whole file for
`Bootstrapper.<name> =` rather than only the factory, which is also the only
way the `timing` member below turns up.

The union is 70 names. This file publishes 69 of them plus `gateway` and
`privacy`, and a test compares the whole list both ways so neither an
addition nor an omission can pass. The one left out is `context`, which is
assigned only from `process(response.context)`; no response is ever asked
for, and the clickcease response does not carry the field at all.

What is deliberately NOT published, because their factory keeps it on the
object it does not return: `version`, `nexus`, `options`, `ruleList`,
`andGroups`, `exceptionList`, `test`, `bind`, `bindDependency`,
`canRuleRunByAppId`, `checkForInvalidDependencies`, `constructScUrl`,
`process`, `initialized`, `registerAndGroup`, `resolvePageFileSrc`,
`setHasRun`, `testAndGroups`, `toTwoChar`, `updateRuleEvent`, and both
exception constructors - `DependencyNotAvailableException` and
`BeaconException`. A page cannot reach any of those through their own file,
so publishing one would be inventing API. `Bootstrapper.version` in
particular looks like the obvious thing to answer and is not available on
either build.

One more their generated wrapper can set and this does not:
`Bootstrapper.timing`, a query string of `performance.timing` deltas, built
by the page-performance beacon and sent to `<nexus>/<client>/perf.rnc` as an
image. The block is gated on `enablePagePerfBeacon`, which is the string
`"false"` on both tenants, so it never runs on either - and the only thing
the member exists for is the beacon, which is not sent from here. Published
as absent, deliberately.

Two more names their own code reads off the global and neither build ever
assigns: `Bootstrapper.ensEvent` (the named-event module their and-groups
hook) and `Bootstrapper.data` (the data-definition resolver). They come from
the `code/` files the server component names, and nothing is fetched here, so
neither is invented. `Bootstrapper.mobilePlatform` is the same case, read by
their beacon paths and never set. `Bootstrapper.getExtraParams` is read by
the last line of their file and defined by nobody: it is a tenant hook, and
this file calls it if a page has supplied one.

#### `ensightenOptions`

Their literal at the top of the file, and the only place a tenant's identity
is. Published here from the url uBO redirected, plus the values that held in
both builds:

| field | here | why |
| --- | --- | --- |
| `client`, `publishPath`, `nexus` | off the script url | the redirect keeps the original src |
| `serverComponentLocation`, `staticJavascriptPath` | built from those | strings only; nothing is fetched |
| `ns` | `Bootstrapper` | both |
| `registryNs` | `ensBootstraps` | both |
| `dataLayerName` | `ensDataLayer` | both |
| `scUseCacheBuster` | `"true"` | both |
| `enableTagAuditBeacon` | `"false"` | both |
| `enablePagePerfBeacon` | `"false"` | both |
| `beaconSamplingSeedValue` | `11` | both |
| `isPublic` | `1` | both |
| `clientId` | `-1` | 2841 and 2983; not derivable, and `-1` is their own unknown |
| `bootstrapVersion` | `''` | `v14` and `v9_20230706` |
| `generatedOn` | `''` | a fabricated build date would be read as real |

The path shapes their own `getDynamicDomain` matches, all three handled:
`/<client>/<publishPath>/Bootstrap.js`, `/<client>/Bootstrap.js` (where
`prod` is implied), and `/<client>/<publishPath>/sha<hash>/Bootstrap.js`.
The sha segment is their subresource-integrity path, read by their core into
`options.sriPath` to rewrite the server component url - and since no url is
asked for here, nothing reads it. A first draft kept it and a sweep showed
the branch was dead, which is the `cxense.getTopLevelDomain` finding again:
the test that covers the three-segment form passes without it, because
`rest[1]` is already `prod`.

### `Bootstrapper.gateway`, the privacy gateway

Their gateway builds a large internal object and copies a subset of it onto
`Bootstrapper.gateway` once it has initialized. That subset is the public
API, and across the five builds it is **the same list in the same order,
with one member added along the way**: 2.3.810 and 2.3.812 publish 53, and
2.3.821, 2.3.824 and 2.3.832 publish 54, the extra one being
`registerOnAfterInitCallback`. So the list is theirs rather than any one
tenant's, and this file publishes the newer 54 - a page on an older tenant
loses nothing by the extra member being there, and a page on a newer one
would stall without it:

    templateManager environment environmentExists getActiveEnvironment
    getActiveLocale getAvailableLocales getCookie getCookieTypes
    getCookieDomain getCookieDomainPath getVersion openBanner closeBanner
    openModal closeModal openGpcNotification closeGpcNotification
    openDoNotSellModal openRequestDataModal openDeleteDataModal
    sendCCPAEvent registerEnvironmentChangeCallback
    registerConsentChangeCallback registerOnAfterInitCallback getList
    isWhitelist resetEnvironment saveTcf setConsentStatus setConsentStatuses
    setCookie setCookies setCookieDomain setCookieDomainPath
    setCookieRetentionPeriod setEnvironment setOpenModal setOpenBanner
    flushReports getInteractedTags getConsentStatus getUserPreferences
    getUserPreference updatePreferences allowTag blockTag
    blockAllCategories clearTags getCookieRetentionPeriod getHistory
    enableBotAndFraudProtectionReason addCustomReportingEvent
    googleConsentManager singleton

`environment` and `enableBotAndFraudProtectionReason` are accessors in theirs,
and they are accessors here; the second answers `undefined` because the
config field behind it (`enableBotAndFraudProtection`) is in neither tenant's
configuration. The internal object carries another dozen members their copy
leaves off - `modal`, `doNotSellModal`, `options`, `reporter`, `history`,
`gpcNotification`, `getPrivacyCookies`, `calculateCookieDomain`,
`detectCookieDomain`, `getServiceWorkerVersion`, `gpcSignalMonitor` - and
those are not published, for the same reason the core's private half is not.

What each one answers, and why:

- **`getConsentStatus()`** - their shape, read off
  `computeCategoryConsentStatus`: with no argument a map of category to
  `{ categoryEnabled, tags: [{ tagName, tag, tagEnabled }] }`, with a
  category that one object, with a category and a tag name that tag's entry.
  Every category answers `categoryEnabled: false` and an empty tag list,
  which is true in the strongest sense available: no tag can load.
- **`getUserPreferences()`** - a map of category to `'0'`. Theirs reads the
  cookie and falls back to the environment's `optVals`.
- **`getUserPreference(type)`** / **`setCookie`** / **`setCookies`** - the
  three their own code answers with a `console.warn` deprecation. The
  warnings are kept, verbatim, because a page developer reading the console
  should see what they would have seen.
- **`getCookie(type)`** - `'0'` for a category, `undefined` for anything
  else, which is what theirs answers for a name with no cookie. It does not
  read the jar; see the record section below.
- **`getCookieTypes()`** - the category list. See the vocabulary section.
- **`getCookieDomain()`** - the registrable domain, computed from
  `location.hostname`. Theirs probes for it by WRITING a cookie at each level
  of the host and deleting it again, which this file will not do, so the
  answer is an approximation and its only consumer is this getter.
- **`getCookieRetentionPeriod()`** - `31536000000`, their
  `defaultCookieRetentionLength`, 365 days in milliseconds.
- **`getVersion()`** - `2.3.832`, the newer of the two read. Pinned, and a
  page that reads it gets a plausible string rather than an empty one to
  `split('.')`.
- **`registerOnAfterInitCallback(fn)`** - theirs queues until init is done
  and then runs each on `setTimeout(fn, 0)`. Init is over by the time this
  file has run, so a callback goes straight onto a tick. This is the one a
  page can stall on for ever, which is why it is not a no-op.
- **`registerConsentChangeCallback(fn, opts)`** - queued and never fired,
  because nothing changes. Theirs replays the consent changes its own init
  recorded when `opts.replayInitEvents` is set; there are none here.
- **`registerEnvironmentChangeCallback(fn)`** - queued and never fired; the
  environment never changes because there is only one.
- **`setConsentStatus` / `setConsentStatuses` / `saveTcf` / `setEnvironment`
  / `resetEnvironment`** - a resolved promise, as theirs are (their whole
  cookie layer is async). Every one of them stores nothing and grants
  nothing, and no change callback fires, because nothing changed.
- **`openBanner` / `openModal` / the GPC toast / the three DSAR modals** -
  quiet. Theirs THROWS when no environment initialized, with
  `"Ensighten API Error: No gateway environment found, the banner cannot
  work without it."`, and an Error out of a click handler takes the page's
  own code with it. The banner is deliberately absent, so the honest answer
  is to do nothing rather than to break the click.
- **`setOpenBanner(fn)` / `setOpenModal(fn)`** - stored, and `openBanner` /
  `openModal` then call them. Theirs replaces its own opener with the page's
  and removes its default element, so a page that brought its own UI gets
  that UI opened. This is the one path on which the UI calls do something.
- **`templateManager`** - three members, and the one that matters is keyed
  in a way reading the command list would not tell you.
  `getTemplate(key)` is indexed by the NUMBER their enum declares, not by a
  name: their own callers pass `ha.COOKIE_MODAL_CSS`, and the enum is
  `BANNER_CSS` 0, `BANNER_HTML` 1, `CONSENT_MODAL_CSS` 2,
  `CONSENT_MODAL_HTML` 3, `NO_TOGGLES_MODAL_HTML` 4, `CONSENT_WIDGET_CSS` 5,
  `CONSENT_WIDGET_HTML` 6, `CONTACT_INFO_CSS` 7, `CONTACT_INFO_HTML` 8,
  `COOKIE_MODAL_CSS` 9, `COOKIE_MODAL_HTML` 10,
  `REQUEST_CONFIRMATION_MODAL_HTML` 11, `REQUEST_CONFIRMATION_MODAL_CSS` 12.
  Their constructor copies `Bootstrapper.privacy.templates` in under the
  NAME and reads it back by the number. Both forms are accepted here.
  What theirs actually does on these two tenants is throw: `getTemplate`
  answers `useLocalTemplates ? templates[key] : getModalBannerError()`, and
  `getModalBannerError` throws
  `"Ensighten API error: Your modal template is not implemented."` -
  `featureToggles.useLocalTemplates` is in neither tenant's configuration,
  so it is `undefined` on both. This answers `''` instead, and publishes
  `getModalBannerError` as the member whose only job is to throw theirs,
  plus `useLocalTemplates: false`. Their built-in copy is 40kB of banner and
  modal CSS and HTML in the file being replaced, and there is nothing to put
  it in.
- **`getList()`** - every category empty, their `default` bucket empty, and
  `CUSTOM_ALLOW` / `CUSTOM_BLOCK` empty. Theirs is the tenant's whitelist,
  several hundred host patterns, keyed by category plus the always-allowed
  `default` their `defaultCategory` names - and on a whitelist tenant their
  own code seeds that one with `location.hostname`, `info.nexus` and
  `info.reporting`. The key is here and the entries are not: seeding it
  would claim a filtering decision that is not being made.
- **`allowTag` / `blockTag`** - answer the tag, store nothing. Theirs
  persists both to `localStorage` and re-runs its lists; there is no
  filtering to persist for, so `getList()` keeps both custom lists empty.
- **`isWhitelist()`** - `true`, which both tenants' `usesWhitelist` is.
- **`getInteractedTags()`** - `[]`. Theirs throws
  `"Ensighten API: no active environment available"` without an environment.
- **`getHistory()`** - `{ before: {}, complete: {} }`, their reporter's
  shape. **`flushReports()`** - `[]`, as theirs answers with reporting off.
- **`googleConsentManager`** - all sixteen members of their class, because
  a page reaching into it will reach for a name rather than for the seven
  that carry the answer: `isGcmEnabled`, `consentTypes`, `gcm_options`,
  `gcmPreviousState`, `consent`, `defaultConsent`, `dataLayer`, `gtag`,
  `setGTag`, `getGCMState`, `retrievePartialGcm`, `init`,
  `initGoogleConsent`, `setDefaultGcmOptions`, `checkCMP`,
  `updateGoogleConsent`. `retrievePartialGcm` is a pure filter and is
  implemented; `gtag` is their pusher; `consent` is `{}`, which is the
  value their own `init` tests before deciding not to send an update;
  `defaultConsent` is the refusal map every category answers; and the four
  lifecycle calls are no-ops, because the push has happened by the time a
  page could call one and theirs is a singleton that inits once. See below.
- **`singleton: true`**, which is also what theirs sets BEFORE constructing
  the gateway, as the guard against two of them initializing.

### `Bootstrapper.privacy`, the hooks

Not an API the page reads - an object the page (or a tenant tag) hangs
callbacks on, which the gateway then calls. Measured uses across both
builds: `onBeforeInit`, `onAfterInitInternal`, `onAfterInit`, `templates`,
and `banner` / `cookieModal` / `consentModal` each with `beforeLoad`,
`afterLoad`, `beforeOpen`, `afterOpen`, `beforeClose`, `afterClose`. Plus
the ones a tenant's own tag SETS for its rule conditions to read -
`privacy.gdpr`, `privacy.country`, `privacy.subdivision`,
`privacy.isStaff`, `privacy.appNav` - with environment conditions in the
configuration reading them back by name
(`{ type: "jsVar", key: "Bootstrapper.privacy.gdpr", value: "1" }`). Every
one of those five is tenant tag code: clickcease's sets `appNav` off
`location.pathname` against its own list of routes, which is that site's
routing and nothing a resource could derive.

This file creates the object, because theirs does (`x.privacy = x.privacy ||
{}` inside a tenant tag), and a page assigning
`Bootstrapper.privacy.onAfterInit` throws on `undefined` otherwise. It calls
`onBeforeInit`, `onAfterInitInternal` and `onAfterInit` in that order, each
at most once, each in its own `try`.

The banner and modal hooks are never called, and that is faithful rather
than a gap: theirs fires them from inside the banner and modal objects as
they load, open and close, and none of those exists here. The one path
where a page's own UI does open - `setOpenBanner` / `setOpenModal` - does
not fire them in their build either, because the function the page supplies
REPLACES the one that fired them.

It does NOT set `gdpr`, `country`, `subdivision`, `isStaff` or `appNav`.
On powtoon those come from a
synchronous `XMLHttpRequest` to
`t.nc0.co/pc/cq_powtoon/privacy?...&output=geo-is-eu,geo-country`, cached in
`sessionStorage` under `privacy_geo`, with Iceland, Liechtenstein, Norway,
Switzerland and the United Kingdom added to the EU answer by hand - and a
second synchronous request to the site's own `/api/v2/user/me/profile` to
decide whether the visitor is staff. No request is made here, so the three
are absent rather than guessed, which is also the only answer that cannot be
wrong in a way that changes what a page does. Clickcease's does the same
thing with a different endpoint, and sets `subdivision` from it as well.

**The timing.** At `document_start` the page below the tag has not run, so a
hook an inline script is about to define cannot be seen. The hooks are
therefore called once at install and once more at `DOMContentLoaded`, at
most once each, which is `adobe-launch.js`'s `__satelliteLoadedCallback`
handling for the same reason: the first pass serves the redirect delivery
(which lands where the tag was, below the page's own setup), the second
serves the scriptlet delivery (which arrives before the page has run at
all).

**A page that pre-set the global.** Theirs has exactly one guard,
`if ( !window[ensightenOptions.ns] )`, so a page that assigns
`window.Bootstrapper = { privacy: ... }` above the tag stands their WHOLE
deployment down - no core, no gateway, no tags. This file instead copies
whatever own properties that object carried onto its own core before
publishing, so the page's hooks and `getExtraParams` survive. That is a
deliberate divergence, and it can only make a page work where theirs would
not have.

## Every global their file creates

Scanned for across all five whole builds, by `window.<name> =`,
`window[<expr>] =` and by assignment with no declaration at all. Every row
holds on all five:

| global | theirs | here |
| --- | --- | --- |
| `Bootstrapper` | the core | published |
| `ensBootstraps` | `{ Bootstrapper: <core> }`, their registry | published |
| `ensClientConfig` | the whole tenant configuration, **undeclared**, and read back off `window` by their own element watcher | published, carrying only what the page can be asked for |
| `ensBrowserSupported` | a boolean, **undeclared** | published |
| `gateway` | the internal gateway object, **undeclared** | NOT published, see below |
| `dataLayer` | created when Google consent mode is on | created to push the denial, gated |
| `console` | their shim, where a browser has none | not touched |

and four patched, every one of them part of their enforcement:
`window.fetch`, `window.Request`, `window.Image`, `window.open`. Plus one
that is not a global but is just as broad:
`Object.defineProperty(Object.prototype, 'enswatch', ...)` - their element
watcher puts a method on `Object.prototype`, in both builds, behind
`Object.isExtensible(Object)` and a `hasOwnProperty` check and declared
non-enumerable. It is how they intercept an element's `src` and `srcset`
before the request goes out. None of the five is touched here, because none
of them is doing anything for a page once the tags they police are gone.

**`window.gateway`.** Their `gateway = new Gateway(ensClientConfig)` has no
`var`, so the whole internal gateway lands on `window` on every page they
run on. It is not published here, for three measured reasons. It is an
undeclared assignment rather than API - nothing in either build reads
`window.gateway`, and their own tenant code reads `Bootstrapper.gateway`.
Its shape is the internal object, not the published copy: 53 direct
members, 21 of which are not on `Bootstrapper.gateway` at all (`banner`,
`consentCookies`, `environmentManager`, `cookieModal`, `modal`,
`doNotSellModal`, `requestDataModal`, `deleteDataModal`, `gpcNotification`,
`options`, `reporter`, `history`, `isInitialized`, `getLog`,
`getPrivacyCookies`, `calculateCookieDomain`, `detectCookieDomain`,
`getServiceWorkerVersion`, `gpcSignalMonitor`, `enableCSSMonitoring`,
`monitorFormAction`, `monitorAnchorTags`), while 23 of the published copy's
members are reached through those sub-objects there rather than directly -
so standing in for it would be mostly invention. And `gateway` is a generic
enough name that creating it on a page that is not a tenant's would be the
louder mistake. A test asserts it is absent, so the decision is visible
rather than forgotten.

## A tenant can hang its own code on their object

`rws` does: its build assigns `Bootstrapper.calculateCookieDomain`, a
hand-written helper with a regex of UK second-level domains
(`.ac.uk|.co.uk|.gov.uk|...`), and then a hand-rolled consent writer beside
it that sets `RWS_ENSIGHTEN_PRIVACY_<category>` and
`RWS_ENSIGHTEN_PRIVACY_BANNER_VIEWED` with `secure; samesite=none` and its
own 30-day and 365-day expiries, per category, in a switch.

That is tenant code, not vendor API, and it is not published here - the
gateway has a `calculateCookieDomain` of its own on the internal object,
which is a different function. It is in these notes for two reasons: it
confirms the record format and the `BANNER_VIEWED` bookkeeping name from a
third direction, and it is the shape to expect when a page seems to call a
`Bootstrapper` member that is in no build's core. Whatever a tenant hung
there went with the file, and so did the code that called it, because both
were in it.

## Their record, and who reads it

Their consent cookie, from `consentCookies`:

    <CLIENT uppercased>_ENSIGHTEN_PRIVACY_<cookieType, spaces to underscores>

with `1` or `0` as the value, `path` from `cookieDomainPath`, `domain` from
their probed registrable domain, `SameSite` and `Secure` by protocol, and a
365-day expiry. So `CLICKCEASE_ENSIGHTEN_PRIVACY_Analytics=0`, and
`..._Social_Media` for the category with a space in it.

**The client in that name is their `info.name`, not the segment in the
url**, and the two differ: powtoon's path is `/cq_powtoon/` and its own
configuration says `"name":"cq-powtoon"`, so the record there is
`CQ-POWTOON_ENSIGHTEN_PRIVACY_Analytics`. The first version of this file
built the prefix out of the url segment and would have matched nothing on
that tenant; it is keyed on `_ENSIGHTEN_PRIVACY_` alone now, which is
tenant-name independent and right on both. The same prefix also
carries their own bookkeeping, which their reporting beacon enumerates:
`LOCALE`, `BANNER_VIEWED`, `BANNER_LOADED`, `MODAL_VIEWED`, `MODAL_LOADED`.
A TLD-probe result is cached in `localStorage` under
`<CLIENT>_ENSIGHTEN_PRIVACY_TLD-<host>`.

Their `setDefaultConsent` writes the whole set at every page load, before
anybody has clicked anything, and sends an implied-consent report with it.

**This file writes none of them, and clears none of them.** The reason is
the one AGENTS.md asks for: grep the consumers first. Every reader of that
record - the gateway's own list processor, its tag killer, its reporting, its
Google consent manager, the modal checkboxes - is inside the file being
replaced. Nothing survives to read it. So a record left behind by a visitor
who accepted a year ago is inert, and clearing it would be a write made for
appearances. Funding Choices is the opposite case and cleared theirs,
because `gpt.js` and `adsbygoogle.js` read that cookie directly without
asking any API.

What follows from that: the consent API here answers a refusal **from its
own state, not from the jar**. A stale `=1` is not an answer to hand back
when no tag can load either way, and a page that gates its own analytics on
`getUserPreferences()` should get the refusal rather than last year's yes.

## The category vocabulary, and why there is no list of it

Their category names are per tenant, free text, and live only in the file:

| tenant | `cookieTypes` |
| --- | --- |
| clickcease | `Analytics`, `Advertising`, `Performance` |
| cq_powtoon | `Analytics`, `Marketing` |
| rws | `Advertising`, `Functional`, `Analytics` |
| RSA | `Advertising`, `Analytics and Customization`, `Performance and Functionality` |
| uw-nihonhotel | `Strictly Necessary Cookies`, `Performance Cookies`, `Targeting Cookies` |

Twelve distinct names across five tenants, and no two lists agree.
clickcease's global config also names five in its
`globalPrivacyControlCategories`, one of which (`Social Media`) is not in its
own `cookieTypes`.

**The first version of this file published a six-name union as a superset**,
on the repo's standing position that categories are a deliberate superset so
a site asking about one its tenant never defined still gets an answer. With
two tenants that read as reasonable. With five it is measurably wrong: on
RSA and on uw-nihonhotel the six names it would have listed are names those
tenants have never defined, and none of their six real ones is in it. A
guessed list, published as `getCookieTypes()`, is the consentmanager mistake
in another costume - and a page rendering its own preference UI off that list
would render rows for categories the site does not have.

So nothing is invented. Two things are known and both are measured:

- **what a visitor's own record names.** The jar is read for anything
  carrying `_ENSIGHTEN_PRIVACY_`, by the prefix alone, because the client in
  that name is their `info.name` and not the segment in the url. The reverse
  mapping is literal - underscores back to spaces - so a tenant category
  spelled with an underscore of its own comes back with a space in it. It is
  still answered, and still answered no.
- **what the page asks about.** `getCookie`, `getUserPreference` and
  `getConsentStatus` all take a name, and a name a page passes is a name its
  tenant has. It joins the list, so the calls that LIST categories converge
  on the tenant's own vocabulary as the page uses it.

Everything that takes a name answers for any name, which is what makes the
list not needing to be known: `getConsentStatus('Strictly Necessary
Cookies')` answers the refusal on a tenant this file has never seen. What
the calls that take no name answer, on a first visit with nobody having
asked, is nothing: `getCookieTypes()` is `[]` and `getUserPreferences()` is
`{}`. That is the honest answer - this file does not know the tenant's
categories - and the cost is named in the gaps.

The only names that are **not** categories are their own bookkeeping, kept
under the same prefix and measured from their reporting beacon and their
template enum - `LOCALE`, `BANNER_VIEWED`, `BANNER_LOADED`, `MODAL_VIEWED`,
`MODAL_LOADED`, `GPC`, `GPCC`, `GPC_NOTIFICATION_VIEWED`,
`GPC_NOTIFICATION_LOADED` - plus `default`, the name of their always-allowed
bucket, which is a key of `getList()` and appears in none of the thirteen
`cookieTypes` lists. Those answer as absent, which is what theirs answers
for a name with no cookie, and asking about one does not make it a
category.

**And their per-category default is not always a refusal.** Eight
environments across the five tenants: four have every category at 0, and
four have at least one at 1 - clickcease's US `Default Environment` (all
three), RSA's two (`Performance and Functionality` in one, all three in the
other), and uw-nihonhotel's (`Performance Cookies` and `Strictly Necessary
Cookies`). This file answers 0 for every category on every tenant, which is
stronger than their own default on half the environments read. That is what
it is for. The one to keep in view is a category named `Strictly Necessary
Cookies` answering no: their model has no necessary flag on a category - the
always-allowed bucket is `whitelist.default`, not a category - so there is
nothing to read that would single it out, and with the tags gone there is
nothing it would have let through anyway.

## The execution states

Their rule engine holds a rule until every predicate in its list answers
true, and the five state flags are what the `bind*` family's predicates
read:

| state | theirs | here |
| --- | --- | --- |
| `DOMParsed` | `DOMContentLoaded`, or a `readyState` poll on AppleWebKit | the event, plus the `readyState` the document is already in |
| `DOMLoaded` | `load` | the event, same |
| `readyForServerComponent` | set by `getServerComponent`, synchronously, as the last line of their file | the same call, with the request taken out |
| `conditionalRules` | set after the page files their server component named have loaded | from the replayed response |
| `dataDefinitionComplete` | set once every data definition id named has finished registering | from the replayed response |

The DOM pair is the one that cannot be short-cut: a `bindDOMLoaded`
callback that runs at `document_start` finds no body to work on, which is
why they are driven by the real events and not forced true at install.

The other three are more interesting, because what their own server
component does with them was measured on both tenants and the answers
disagree:

- v9/powtoon's response calls `callOnPageSpecificCompletion()` and then
  `setPageSpecificDataDefinitionIds([])`. With the empty array the second
  one sets `pageSpecificDataDefinitionsSet`, runs their check over no ids at
  all, and calls `callOnDataDefintionComplete()`. So **all five states
  arrive on that tenant**, which is the whole argument for reaching them
  here, made by their own server.
- v14/clickcease's response is `{"pageFiles":[],"dataDefinitionIds":[]}`,
  and their `process()` only calls those two paths for a non-empty array.
  So on that tenant neither `conditionalRules` nor
  `dataDefinitionComplete` arrives.

So one of the two tenants reaches every state and the other reaches one,
and the difference is what the tenant has configured rather than anything
about the page. A stub that copied the thinner of the two would leave a
`bindPageSpecificCompletion` or `bindDataDefinitionComplete` callback parked
for ever, and on a tenant that HAS page files or data definitions theirs
does run them. So all three are reached here - and the mechanism is not
invented: what this file does at the end of its boot is replay the body
their own server returns for a tenant with nothing to add, `_serverTime`
and `_clientIP` included.

## No interval

Their core ends with `window.setInterval(e.testAll, c.options.interval)`, a
100ms pass over the rule list for the life of the tab. It exists for one
case: a rule registered with an arbitrary predicate that turns true with
nothing calling back into the engine.

This file does not install it. Every state change and every rule completion
drives `testAll`, which covers every predicate the `bind*` and
`bindDependency*` families build, and a rule left waiting arms a bounded
poll instead - three passes, at 100ms, 500ms and 2s, and then it stops. One
chain is outstanding at a time and a new one is only armed after something
has actually changed.

That last clause is load-bearing and was found the hard way: the first
version decremented its counter inside the timer and then called `testAll`,
so the last pass of a chain re-armed the next one, and a rule that was never
going to run kept the chain alive for ever. It read as a test run that never
ended - a leaked repeating timer wearing a bounded poll's clothes. There is
a test for the re-arm-after-change path, because that is the half a
mutation can delete without anything else noticing.

The resource installs no interval, no `requestAnimationFrame`, no observer,
and exactly two listeners - `DOMContentLoaded` and `load` - both one-shot.

## Google consent mode

Both tenants have it on. The environment config carries
`enableGoogleConsent: true` and a `gcm_options` block mapping each of
Google's seven consent types onto one of the tenant's categories:

    clickcease  ad_storage/ad_user_data/ad_personalization -> "Advertising"
                analytics_storage -> "Analytics"
    cq_powtoon  ad_storage/ad_user_data/ad_personalization -> "Marketing"
                analytics_storage -> "Analytics"
                personalization_storage -> "Marketing"
                functionality_storage: "granted", security_storage: "granted"

Their `googleConsentManager.init` then pushes, through their own `gtag`
(which is `window[dataLayer].push(arguments)`, nothing more):

    gtag('set', 'developer_id.dNjQwYj', true)
    gtag('consent', 'default', { <each mapped type>: 'granted' | 'denied' })

derived from the environment's `optVals`. This file pushes the same pair,
with the five privacy-relevant types denied and the two their own
`gcm_options` carry as literal `"granted"` left granted. The seven names and
their order are their enum's.

Three things about that decision:

- **It is not decoration.** On the field page the Google tags are the page's
  own and load regardless. Pushing nothing leaves them at Google's implicit
  default, which is a grant.
- **It is stronger than one tenant's own default.** clickcease's US
  "Default Environment" has `optVals: { Performance: 1, Advertising: 1,
  Analytics: 1 }`, so their own gateway pushes `granted` there for a
  first-time visitor; the GDPR environment on the same tenant and both of
  powtoon's are `0`. Denying regardless is what this file is: a refusal.
  Three of the four environments read agree with it.
- **It is gated.** Consent mode is the one thing here that touches a global
  that is not Ensighten's, so it is only pushed when the Ensighten tag was
  actually identified - off `currentScript` or off a `script[src]` scan.
  On a page with no tag the resource publishes its surface and leaves
  `window.dataLayer` alone, which matters because a list may inject a
  resource with no domain at all.

The `developer_id` is theirs, kept for the same reason `osano-core.js` keeps
Osano's: their default is paired with it, and a Google tag's consent
debugging reads the pair. A default the page already sent is left alone -
consent mode takes the first one - and an existing `dataLayer` is kept
rather than replaced.

## What is lost, and the one argument worth having

The gateway is not only a banner. With `enableFiltering` on - true on both
tenants - it patches `window.fetch`, `window.Request`, `window.Image` and
`window.open`, watches `document.createElement` and the `appendChild` /
`insertBefore` path, and holds a tag's requests until its category is
consented, in `enforce` or `observe` mode. Behind that sit toggles for more
of the same - `enableTagKiller`, `enableCSSMonitoring`, `monitorFormAction`,
`monitorAnchorTags`, `enableButtonMonitoring`, `enableInputMonitoring`,
`enableWindowOpenOverride`, `enableServiceWorker` - and a data-monitoring
layer that masks values in request bodies. Every one of those is off on both
tenants read; the filtering and the reporting are the two that are on.

This file patches nothing. For every tag that came through Ensighten that is
not a loss, because none of them loads at all. For the page's OWN
third-party scripts - the GTM and the Segment on that login page - it is a
real loss on a tenant running the gateway in enforce mode: those requests
were being held and now they are not. uBO's own lists do that job instead,
and for the trackers anybody cares about they do it harder. But the trade is
real and it belongs here rather than being discovered by somebody later.

The second loss is the UI. There is no banner and no consent modal, so a
page's "cookie settings" link that calls `Bootstrapper.gateway.openModal()`
does nothing - unless the page brought its own opener through
`setOpenModal`, which is honoured. Removing a CMP's UI is only earned by
having answered in its place, and here the answer is structural: with the
file replaced no tag can load, which is stronger than anything the banner
could have recorded.

## The guards, both ways

- **It stands down** where a real `Bootstrapper` with a `bindImmediate` is
  already up, so the scriptlet form on a page whose network rule did not
  fire does not replace a working deployment.
- **It stands theirs down.** Their file opens with
  `if ( !window[ensightenOptions.ns] )`, so a real `Bootstrap.js` arriving
  after this one - a second copy, a tenant's first-party build, the
  `nexus-test` host - finds the global set and does nothing at all: no
  gateway, no tags, no requests. A test runs a reduction of their own guard
  after the resource and asserts it never gets inside.
- **An element with their id is not adopted.** A page with
  `id="Bootstrapper"` makes `window.Bootstrapper` that node, and their guard
  then stands their whole deployment down. This file checks `nodeType`
  before taking the global as an object, which is the trap `zdconsent` and
  `datadome` each have a line about.

## Thirteen builds, and five of them have no gateway at all

Ten more urls, eight of them live, two more `//HTTP:default`. They change
the picture in one important way and confirm everything else.

**Five of the eight live builds carry no privacy gateway**: `choozle/17872`,
`choozle/21580`, `cq-strategus/pensacola_airport`, `delta/wadprod` and
`hearst/jumpstartauto` are 45kB to 118kB of tag manager and tenant tags, with
no gateway bundle, no `ensClientConfig`, no `Bootstrapper.gateway`, no
`enswatch`, no patched `fetch`, and no `_ENSIGHTEN_PRIVACY_` anywhere. Over
all thirteen live builds read: **eight have the gateway, five do not.**

So `Bootstrapper.gateway` is not universal, and this file publishes it on
every tenant. That is a deliberate trade with a cost on the five: a page
that feature-detects `if (Bootstrapper.gateway)` on a tag-manager-only
tenant takes the privacy path where theirs would not have, and the same goes
for `window.ensClientConfig`. The alternative is worse in both directions -
not publishing it breaks the eight outright, and there is nothing on the
page that says which kind of tenant it is: it is not in the url, not in
`isPublic`, not in the publish path (`symantec/avast_web` is `isPublic:0`
and has a gateway; `choozle/17872` is `isPublic:0` and has none), and the
only in-page signal, a visitor's own record, exists on a returning visitor
only and would make the API appear and disappear between visits. So it is
published on all, and said out loud here rather than found later.

**And there is a third gateway generation.** `underworks/en`, generated in
March 2023, carries a gateway with no `privacy-gateway-x.y.z` banner, an
older webpack shape, and a `Bootstrapper.gateway` of **38 members**. It is
not a subset: it publishes `getFilteredList`, which none of the newer ones
do. So the three generations are 38 members (2023), 53 (2.3.810, 2.3.812)
and 54 (2.3.821, 2.3.824, 2.3.827, 2.3.832), and the union is **55**. That
is what this file publishes now, with `getFilteredList` in the slot the
older literal gives it, immediately before `getList`. The older generation
also never calls `onAfterInitInternal` - that hook is newer-only - and its
`environment` is a plain value rather than an accessor.

What the eight confirm:

- **The core union holds at 70 names across all thirteen builds**, which now
  span seven bootstrap versions and six years: `v5_20200514`,
  `v8_20220915`, `v9_20230706`, `v11`, `v13`, `v14`. Not one member outside
  the union, on any of them.
- **`isPublic` tracks the publish path on twelve of twelve** where it is
  present: 1 on every `prod` path, 0 on every named one.
- **`Bootstrapper.dataDefinitionIds = []` is in twelve of thirteen.** The
  one without it is `hearst/jumpstartauto`, a v14 build whose core assigns
  the array itself - so the wrapper line is belt and braces on the builds
  that do not need it and the repair on the v9 one that does.
- **No new global, no IAB api, one `resize` event per build.**
  `window.RedirectURL` on `rws`, `Bootstrapper.calculateCookieDomain` on
  `rws` and `window.Bootstrapper = window.Bootstrapper || {}` on `RSA` are
  all that tenant's own tag code.

## What the second re-review found

A third pass, this time with five builds to scan rather than two, looking
for anything on a published surface that is not published here.

- **`ensClientConfig` was four keys of ten.** All five configurations carry
  `info`, `cookieTypes`, `whitelist`, `defaultEnv`,
  `globalPrivacyControlCategories`, `featureToggles`, `sslConfig`,
  `libraryPackage`, `dataMonitoring` and `environmentConfigs`, in that
  order, with `gcm_options`, `tcfConfig` and - on `rws` - `getCookie` and
  `setCookie` inserted per tenant. All ten are there now, with the honest
  neutral value for each: nothing is allow-listed because nothing loads,
  nothing is GPC-gated because nothing is consented, nothing is monitored
  or enforced. `libraryPackage` is `enterprise` on all five so it is
  theirs; `defaultEnv` was `""` on four and a name on one, and
  `sslEnforcementMode` was `Block` on four and `Rewrite` on one, so that
  one is a key with no mode in it rather than a mode this file made up.
- **`info.reporting` was missing and is derivable.** Their wrapper sets it
  to `data.privacy.ensighten.com` when the file came from
  `nexus.ensighten.com` or `nexus-test.ensighten.com` and to the serving
  host otherwise - which is exactly what the redirected url says. Nothing
  is sent to it.
- **`ensClientConfig.ensCreateElement` was missing.** Their gateway stashes
  the unpatched `document.createElement` there before wrapping the real
  one, and reads it back off `window` afterwards. It is the only thing
  anything of theirs sets on that global at runtime, in all five builds.
  Nothing is wrapped here, so the stash is the real function.
- **The environment had no `condition`.** All five environments carry one -
  the jsVar or url rule that selects them - so the key is there, as `null`,
  because there is one environment here and nothing selects it.
- **A tenant can replace the cookie layer.** `rws` supplies
  `getCookie` and `setCookie` functions in its configuration, and their
  `consentCookies` uses them as `customGetter` / `customSetter` in place of
  reading and writing `document.cookie` itself. Nothing here stores
  anything, so there is nothing to route through them - but it is the
  second place after `Bootstrapper.calculateCookieDomain` where a tenant's
  own code is part of the surface.
- **`tcfConfig` is in two of the five configurations** even though
  `enableTCF` is false in all five, so the IAB layer is configured on
  tenants that have it switched off. The gap note stands and now has a
  shape: those tenants' TCF module is in the async environment files, not
  in the bootstrap.

Checked and still complete across all five: no `__tcfapi`, `__uspapi` or
`__gpp` anywhere; exactly one `dispatchEvent` in each build, a `resize`
after a stylesheet is re-enabled, so the no-events claim holds 5/5; no
vendor global beyond the six in the table above - `window.RedirectURL` on
`rws` and `window.Bootstrapper = window.Bootstrapper || {}` on `RSA` are
both that tenant's own tag code; and the privacy hook union is the three
init hooks plus `templates` plus six each on `banner`, `cookieModal` and
`consentModal` - with the three DSAR modals reached as
`privacy[whichModal]`, so `doNotSellModal`, `requestDataModal` and
`deleteDataModal` have the same six. None of the eighteen is called here,
because the UI that fires them does not exist.

## What the re-review found

A second pass for missing API, run by scanning the whole of both builds
rather than the core factory, found six things. Five were fixes; the sixth
was a claim in these notes that was wrong.

- **The record's client name is not the url's.** Their cookie prefix comes
  from `ensClientConfig.info.name` and powtoon's is `cq-powtoon` where its
  path says `cq_powtoon`. The prefix was being built from the url, so the
  one feature that reads the jar - naming a category this file has never
  seen - would have matched nothing on that tenant. Keyed on
  `_ENSIGHTEN_PRIVACY_` now.
- **`getTemplate` is indexed by a number.** Their enum, not the name, and
  their own callers pass the enum member. Reading the member list told me
  the call existed and nothing about how it is keyed, which is the
  consentmanager lesson in a smaller shape. Both forms are taken now, and
  the two other members of that class - `getModalBannerError`,
  `useLocalTemplates` - are published.
- **Nine of their consent manager's sixteen members were missing.** The
  seven that carry the answer were there; `checkCMP`, `consent`,
  `dataLayer`, `defaultConsent`, `init`, `initGoogleConsent`,
  `retrievePartialGcm`, `setDefaultGcmOptions` and `setGTag` were not.
- **`getList()` was missing their `default` key**, which is the one their
  own filter asks for first.
- **`window.gateway` is a global their file creates** and this one does not,
  which is now a decision with a test on it rather than an oversight.
- **And the correction.** These notes said v9's server-component response
  throws on `setPageSpecificDataDefinitionIds([])`, because the factory
  leaves `dataDefinitionIds` undefined behind a typo. It does not: their
  generated wrapper assigns `Bootstrapper.dataDefinitionIds = []` one line
  after the core, which repairs it. So that tenant reaches all five
  execution states, and the argument for reaching them here is their own
  server rather than a judgement call. Nothing in the code changed; two
  paragraphs did.

Also checked and found complete: every name their own code reads off
`Bootstrapper` (eleven, all published or handled), every `window.<name> =`
and undeclared global in both builds, every `Object.defineProperty` target,
and the 54-member gateway list against both builds again. The only member
their wrapper can set that this does not is `Bootstrapper.timing`, behind a
toggle that is off on both tenants.

## The second cleanup pass

Comment-only, and that is the point: this file's recurring failure is prose
that goes stale while the code stays right, and thirteen builds had left
sixteen comment blocks claiming things measured on two or five of them.
Every count in the shipped file now matches what was read:

- the core version is `1.26.0` in **all thirteen** builds, which is worth
  its own line: `bootstrapVersion` moved v5_20200514 through v14 over six
  years and the core's own version string did not move at all
- seven gateway versions, not five: 2.3.611, 2.3.810, 2.3.812, 2.3.821,
  2.3.824, 2.3.827, 2.3.832
- fifty-five gateway members, not fifty-four, and the header now says in
  the shipped file that five of thirteen tenants have no gateway at all
- seventeen category names across the eight tenants that have one, and the
  six-name superset that shipped first covered three of the eight and named
  nothing at all on three
- `isPublic` twelve for twelve; `useLocalTemplates` and
  `enableBotAndFraudProtection` absent from all eight configurations; the
  `developer_id` marker confirmed on four builds; a gtag consent default
  the first act on six of the eight
- `ensBrowserSupported` is set by the gateway's bootstrap, so the comment
  that called it an implicit global "in all five builds" now says what it
  is: absent on a tag-manager-only tenant, like the gateway and the client
  config

No code changed, so the 85-mutation sweep from the commit before still
stands; the suite was re-run to prove the comments did not break the parse,
which on a file uBO reads line by line is not a formality.

## The cleanup pass

A pass for reuse, waste and altitude, after the re-review. Nothing here
changed what the file answers; the two that mattered were prose.

- **A comment that ships was still wrong.** The `dataDefintionIds` line
  said the v9 build "leaves the correctly spelled array undefined - so a
  data definition throws there", which is what the re-review had already
  corrected in these notes and not in the file. The code was right in both
  places and the comment went out to every user, which is the
  `cookieyes-tcf` failure in miniature: the code was covered by tests and
  the prose by nothing. The hooks comment had the same shape, naming three
  of the five values their tag sets.
- **`config` was declared after the function that reads it.** `hook()`
  closes over it and only runs later, so it worked - and that is exactly
  the shape of the free variable that shipped in `extra/cxense.js` once and
  threw on a single-label host. It is declared first now.
- **Four answers were the same loop.** `optVals`, `getUserPreferences()`,
  the no-argument `getConsentStatus()` and `getList()` each walked the
  category list building a map that differed only in what each entry is
  worth. One `perCategory(make)` serves all four, and a mutation that
  empties it kills across all of them.
- **`statusOf` took a parameter it never read**, because their own
  `computeCategoryConsentStatus` puts no category name in its answer.
- **`cookieDomain` was initialised twice**, once to `''` and once to the
  computed domain, because the helper was defined below it.
- **Three copies of the same literal**: `Object.assign({}, GCM_STATE)` in
  the push, in `gcmPreviousState` and in `getGCMState`. One `gcmState()`.
- **Two console guards.** `warn()` and the closing line each had their own
  `typeof console` pair; one `say(level, text)` now, with `warn` a line on
  top of it.
- **One redundant lookup** in `registerAndGroup`, which indexed
  `andGroups[id]` once per event name with the group already in hand.

Looked at and left alone, with the reason:

- **`getRule` is a linear scan and `registerRule` calls it**, so
  registering n rules is O(n squared). Theirs is the same scan and theirs
  re-tests the whole list every 100ms besides. A page's own rules number a
  handful.
- **`testAndGroups` recomputes the fired check `executeGroup` then
  repeats.** It reads like duplication and it is theirs - and it is
  load-bearing, because that check is what decides whether a group goes to
  the data-definition path at all.
- **`report()` builds a DOM Image per exception.** That is the shape their
  own `reportedErrors` holds, and the thing it is standing in for is a
  beacon.
- **Two passes over the data layer** in the consent-mode push, one for an
  existing default and one for their marker. The array has nothing in it at
  `document_start`, and two named booleans read better than one loop
  computing both.

## What five more tenants changed

Three live builds beside the first two - `RSA/prod`,
`uw-nihonhotel/tokyostationhotel`, `rws/privacy_b2c_stage` - and two urls
that answer `//HTTP:default`. What they moved:

- **The category superset went.** Twelve names across five tenants, no two
  lists agreeing, and the six this file used to publish name nothing that
  two of the five tenants have. The section above has the replacement.
- **`isPublic` is not a constant.** 1 on the three `prod` paths, 0 on the
  two named ones, so it is derived rather than pinned. It had been published
  as 1 on every tenant, which was wrong on two of the five.
- **One mutation turned into an equivalent and needed a better test.**
  `googleConsentManager.defaultConsent` is the refusal over the categories
  known when the gateway went up, and with the superset gone that is nothing
  on a first visit - so assigning it changed nothing and breaking the
  assignment changed nothing either. The test that covers it boots with a
  record in the jar now, where the assignment does have something to say.
- **The gateway's member count is per version.** 53 at 2.3.810 and
  2.3.812, 54 from 2.3.821, the extra one `registerOnAfterInitCallback`.
  The newer list is published, which is what a page can stall on.
- **Nothing new on the core.** v11 is 64 members, v13 is 67, and both are
  inside the 70-name union already read off v9 and v14: `bindAndGroup`,
  `getAndGroups` and `context` arrived with v13, and `extend`, `initialize`
  and `triggerEvent` are in v11 as well.
- **`Bootstrapper.dataDefinitionIds = []` is in all five**, one line after
  the core, which is the correction the re-review made holding across five
  builds rather than two.
- **Four of five have Google consent mode on** in at least one environment
  (`RSA` is the one without), which is the push's evidence widened.
- **`enableTCF` is false on all five**, so the missing IAB layer is still
  theoretical rather than a known gap on a real tenant.
- **The globals and the patches hold 5/5**, `Object.prototype.enswatch`
  included, and so does the undeclared `gateway`.
- **Two tenants serve it first-party** (`nexus:""` and a relative
  `serverComponentLocation`), which is the rule line a list has to write by
  hand.

## The mutation sweep

85 mutations, all killed. The ones worth naming, because each pins a
decision rather than a line:

- the two that invent or hide a member (`version` published; a private
  exception constructor published) - the whole-list comparison catches both
  directions
- the one that drops `googleConsentManager` from the gateway - the key list
  is compared in their order
- `getCookie` handing back a yes, and answering for a name that is not a
  category
- consent mode pushed on a page that is not a tenant's; the marker dropped;
  a default the page already sent overwritten; the data layer replaced;
  either of the two granted types flipped
- the UI calls throwing the way theirs do
- `insertScript` actually inserting, and `loadScriptCallback` never calling
  back
- the DOM states flipped at install, and the document listeners removed
- the bounded poll removed, and the poll never re-armed after a change
- a hook called twice, the hooks called in the wrong order, and a page's
  pre-set hooks thrown away
- the record looked for under the client in the url rather than under their
  prefix, which is the re-review's first finding
- a template asked for by their enum number not being found, their enum in
  the wrong order, and the member that throws their template error not
  throwing
- their undeclared `gateway` global created after all

## Gaps, stated rather than left to be found

- **No field test of a page that calls into `Bootstrapper`.** The one page
  found with the tag in served html (`app.clickcease.com/login`) is a React
  app whose own bundle was not read, so what it does with the global is not
  known. The call sequences exercised in the tests are built from their own
  code, not from a HAR.
- **A rule registered with a predicate this file cannot see change** is
  covered by three poll passes and then not at all, where theirs keeps
  looking for the life of the tab. Their own compiler does not emit those -
  every `bind*` predicate is a state flag or a has-run check - but a page is
  free to call `registerRule` directly.
- **`ensEvent` and `data`.** An and-group registered with event names, or
  with data-definition conditions, registers and waits, because the modules
  those paths reach for are in the `code/` files and nothing is fetched.
  Neither is invented.
- **The tenant's categories are a superset, not their list.** A page that
  iterates `getCookieTypes()` gets six names where their tenant had two or
  three.
- **No IAB layer.** `enableTCF` is false on both tenants and neither build
  carries `__tcfapi` at all; their TCF module is in the async environment
  files fetched from `/privacy/environments/<client>/`. A tenant with it on
  would have a `__tcfapi` this file does not put back, and that is the first
  thing to check if a page waiting on a CMP stalls.
