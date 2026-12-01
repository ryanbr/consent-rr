# extra/ensighten.js

Notes for the Ensighten / CHEQ `Bootstrap.js` replacement. The resource's own
header carries the filter rules and the load-bearing decisions; this file
carries the evidence for them, the builds that were read, and the
member-by-member detail.

## What is being replaced

Two tenant builds were read, both fetched on 2026-12-01:

| url | bytes | bootstrapVersion | core | gateway |
| --- | --- | --- | --- | --- |
| `nexus.ensighten.com/clickcease/prod/Bootstrap.js` | 358460 | `v14` | 1.26.0 | 2.3.832 |
| `nexus.ensighten.com/cq_powtoon/prod/Bootstrap.js` | 350291 | `v9_20230706` | 1.26.0 | 2.3.824 |

They are not the same file with different ids in it: the two bootstrap
versions are structurally different builds of the same core version, and the
privacy gateways are two releases apart. `nexus-test.ensighten.com` serves a
third build of the clickcease tenant (350306 bytes), which is why the rules
name that host too.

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
`c.dataDefintionIds = []` and then pushes to `c.dataDefinitionIds`, which it
never creates. So on that build a data definition throws
`TypeError: Cannot read properties of undefined (reading 'indexOf')` - and
their own server component's `setPageSpecificDataDefinitionIds([])` reaches
`dataDefinitionIds.length` and throws as well. Both names are arrays here.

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
API, and it is **54 members, identical in both builds, in the same order**,
across two gateway versions - so the list is theirs rather than one tenant's:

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
- **`templateManager.getTemplate(name)`** - reads
  `Bootstrapper.privacy.templates[name]`, which is where their own
  `useLocalTemplates` path reads it, and answers `''` otherwise. Their
  built-in copy is 40kB of banner and modal CSS and HTML in the file being
  replaced, and there is nothing to put it in.
- **`getList()`** - every category empty, plus `CUSTOM_ALLOW` and
  `CUSTOM_BLOCK` empty. Theirs is the tenant's whitelist, several hundred
  host patterns.
- **`allowTag` / `blockTag`** - answer the tag, store nothing. Theirs
  persists both to `localStorage` and re-runs its lists; there is no
  filtering to persist for, so `getList()` keeps both custom lists empty.
- **`isWhitelist()`** - `true`, which both tenants' `usesWhitelist` is.
- **`getInteractedTags()`** - `[]`. Theirs throws
  `"Ensighten API: no active environment available"` without an environment.
- **`getHistory()`** - `{ before: {}, complete: {} }`, their reporter's
  shape. **`flushReports()`** - `[]`, as theirs answers with reporting off.
- **`googleConsentManager`** - below.
- **`singleton: true`**, which is also what theirs sets BEFORE constructing
  the gateway, as the guard against two of them initializing.

### `Bootstrapper.privacy`, the hooks

Not an API the page reads - an object the page (or a tenant tag) hangs
callbacks on, which the gateway then calls. Measured uses across both
builds: `onBeforeInit`, `onAfterInitInternal`, `onAfterInit`, `templates`,
and `banner` / `cookieModal` / `consentModal` each with `beforeLoad`,
`afterLoad`, `beforeOpen`, `afterOpen`, `beforeClose`, `afterClose`. Plus
the ones a tenant's own tag SETS for its rule conditions to read -
`privacy.gdpr`, `privacy.country`, `privacy.isStaff`, `privacy.appNav` -
with environment conditions in the configuration reading them back by name
(`{ type: "jsVar", key: "Bootstrapper.privacy.gdpr", value: "1" }`).

This file creates the object, because theirs does (`x.privacy = x.privacy ||
{}` inside a tenant tag), and a page assigning
`Bootstrapper.privacy.onAfterInit` throws on `undefined` otherwise. It calls
`onBeforeInit`, `onAfterInitInternal` and `onAfterInit` in that order, each
at most once, each in its own `try`.

It does NOT set `gdpr`, `country` or `isStaff`. On powtoon those come from a
synchronous `XMLHttpRequest` to
`t.nc0.co/pc/cq_powtoon/privacy?...&output=geo-is-eu,geo-country`, cached in
`sessionStorage` under `privacy_geo`, with Iceland, Liechtenstein, Norway,
Switzerland and the United Kingdom added to the EU answer by hand - and a
second synchronous request to the site's own `/api/v2/user/me/profile` to
decide whether the visitor is staff. No request is made here, so the three
are absent rather than guessed, which is also the only answer that cannot be
wrong in a way that changes what a page does.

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

## Their record, and who reads it

Their consent cookie, from `consentCookies`:

    <CLIENT uppercased>_ENSIGHTEN_PRIVACY_<cookieType, spaces to underscores>

with `1` or `0` as the value, `path` from `cookieDomainPath`, `domain` from
their probed registrable domain, `SameSite` and `Secure` by protocol, and a
365-day expiry. So `CLICKCEASE_ENSIGHTEN_PRIVACY_Analytics=0`, and
`..._Social_Media` for the category with a space in it. The same prefix also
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

## The category vocabulary

Their category names are per tenant and live only in the file:

| tenant | `cookieTypes` | `globalPrivacyControlCategories` |
| --- | --- | --- |
| clickcease | `Analytics`, `Advertising`, `Performance` | `Analytics`, `Advertising`, `Functional`, `Performance`, `Social Media` |
| cq_powtoon | `Analytics`, `Marketing` | `[]` |

Six distinct names across two tenants, every one of them out of their own
configuration. The answers here cover all six, which is the repo's standing
position on categories: a deliberate superset, so a site asking about a
category its tenant never defined still gets an answer, and the answer is
no. Without that, `getConsentStatus().Marketing.categoryEnabled` is a
`TypeError` on a first visit, where theirs would have had the tenant's list.

On top of the six, a category named by a record already in the jar is added
to the answers, which is how a tenant category this list has never seen
still gets named. The reverse mapping from the cookie name is literal -
underscores back to spaces - so a tenant category spelled with an
underscore of its own comes back with a space in it. It is still answered,
and it is still answered no.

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

- v9/powtoon's response calls `callOnPageSpecificCompletion()` - so
  `conditionalRules` becomes true - and then
  `setPageSpecificDataDefinitionIds([])`, which on that build reaches the
  array their own typo left undefined and throws. So
  `dataDefinitionComplete` never arrives there.
- v14/clickcease's response is `{"pageFiles":[],"dataDefinitionIds":[]}`,
  and their `process()` only calls those two paths for a non-empty array.
  So neither state arrives there.

A stub that copied that would leave a `bindPageSpecificCompletion` or
`bindDataDefinitionComplete` callback parked for ever on every tenant, and
on a tenant that HAS page files or data definitions theirs does run them.
So all three are reached here - and the mechanism is not invented: what this
file does at the end of its boot is replay the body their own server returns
for a tenant with nothing to add, including their `_serverTime` and
`_clientIP`. The only difference is that `dataDefinitionIds` is an array
here, so the replay does not throw.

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

## The mutation sweep

67 mutations, all killed. The ones worth naming, because each pins a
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
