# Didomi

Part of [consent-rr](../README.md).

```
||sdk.privacy-center.org/*/loader.js$script,redirect=didomi-reject.js
||sdk.privacy-center.org/sdk/*/modern/sdk.*.js$script,redirect=noopjs
||sdk.privacy-center.org/sdk/*/modern/ui-web-*.js$script,redirect=noopjs
```

**The loader is the whole CMP.** Its first line sets
`window.didomiVendorListCore` - the IAB vendor list, inlined - and it carries
the tenant's configuration and fetches both the SDK and the UI bundle. Replace
it and neither of the others is asked for; the two `noopjs` rules are for a
tenant that references them directly.

Their record, from the function in their SDK that builds a fresh one:

```js
{ user_id, created, updated,
  vendors:     { enabled: [], disabled: [] },
  purposes:    { enabled: [], disabled: [] },
  vendors_li:  { enabled: [], disabled: [] },
  purposes_li: { enabled: [], disabled: [] },
  version: null }
```

base64 in a `didomi_token` cookie **and** in localStorage under the same name,
because their `setTokenToStorages` writes both - or under the name a page's
`didomiConfig.cookies.didomiTokenCookieName` gives, which theirs takes too. An
empty `enabled` *is* the refusal.

**Writing the record is not the end of their path**, which is the mistake this
repo has made before. After storing the token their own code emits, in order:

```
internal.consent.updated
internal.consent.changed
consent.changed   { consentToken, fromEUConsent, action }
```

Those come from their `sendEvents()`, which runs on a decision and nothing
else, so they go out on the visit where the answer is new - no token, or one
that said the opposite - and not on every load: a page that reloads on
`consent.changed` would otherwise reload for ever. A returning visitor's page
hears only that the SDK is ready, as with theirs.

Both of their queues have to be drained and then kept working -
`didomiOnReady` (plain functions) and `didomiEventListeners`
(`{ event, listener }`). A page that pushes to either after the SDK would have
loaded is a page still waiting, so each is replaced with a pushable that
answers immediately.

Their SDK was read for this in 1.73.x: it replaces `push` on neither queue. It
iterates whatever the array holds and checks a `.stub` marker, so the push a page
sees from them is the array's own - which is why the two here are installed with
`Object.defineProperty` rather than assigned, and why their lengths are the one
thing still unlike theirs (both report `1` and stay empty, where a native push
appends and returns the new length). The same reading turned up a push taking
more than one entry, which theirs does itself:

```js
window.didomiEventListeners.push(
    { event: "preferences.shownpurposes", listener: ... },
    { event: "preferences.shownvendors",  listener: ... })
```

Both queues took `arguments[0]` and dropped the rest without a sound until
1.0.12.

It also publishes `didomiState`, with their own twenty field names, and pushes
it into the data layer the way their tag-manager integration does: under
`didomi-consent` and then `didomi-ready` as it comes up, and under
`didomi-consent` and `didomi-consent-changed` where the decision is new. A
container's triggers wait on those event names. `didomiPurposesConsent` is the
field sites gate their players on - the `OptanonActiveGroups` of this CMP.

`isConsentRequired()` answers yes, as theirs does wherever a regulation
applies - a page reading no would load every vendor it has - while
`shouldConsentBeCollected()` answers no, because the answer is already in.

**Their public surface, measured on their SDK** (1.0.4). Their SDK was booted
in a page with a tenant's own configuration - marmiton.org's loader - and
driven through their own refusal and acceptance. Three things came of it:

- `getUserConsentStatusForAll()` (1.0.15), their older status call, answers
  `{purposes: {enabled, disabled}, vendors: {enabled, disabled}}`, vendors
  empty as in `getUserStatus()`. redaccionmedica.com's bundle reads it in the
  `didomiOnReady` callbacks that set up its paywall, and each threw without it.
- `getCurrentUserStatus()` is not `getUserStatus()` under another name. Theirs
  keys purposes and vendors by id - `{cookies: {id: "cookies", enabled: false}}`
  - beside `regulation: "gdpr"`. This returned the other shape, so a page
  reading `.purposes.cookies.enabled`, their documented way, threw.
- Their `window.Didomi` carries 97 members; their API reference documents
  about thirty. Of those, `shouldUserStatusBeCollected` and
  `isUserStatusPartial` (false), `getExperiment` (null),
  `addVendorStatusListener` (-1, as theirs for a vendor it does not know),
  `setUser` and `clearUser` were missing here, so a page calling one threw;
  they now answer as theirs does. The undocumented rest is left out, and so
  are the documented numeric-id lookups, `syncUser` and
  `getRemoteConsentsFromAPI`, which no page seen calls.
- `openCurrentUserStatusTransaction()` (1.0.15) hands back a transaction whose
  enable and disable calls are taken and whose `commit()` answers `false`:
  nothing changes, as with `setUserStatus`. redaccionmedica.com's Utiq
  integration opens one where Utiq's answer and this one differ.
- `configure()` and `notice.configure()` (1.0.9) take a config and do
  nothing: netzwelt.de, through contentpass, calls `configure()` from
  `didomiOnReady` to bring the notice back when contentpass fails, and the
  `TypeError` stopped the rest of its callback.
- `getObservableOnUserConsentStatusForVendor()` (1.0.10) calls its subscriber
  once with the answer - true under accept, false under refusal - as their
  docs say theirs does on the page, and chains the `filter`, `first` and
  `distinctUntilChanged` their docs name. It called nobody before, so
  kleber.pl's YouTube player, which waits for that call, never appeared even
  under accept.
- **No DOM event.** Earlier versions fired `didomi-ready` at the window as
  theirs; their SDK and loader dispatch none. `didomi-ready` is only a type
  their tag-manager integrations pass, and it goes to the data layer as above.
- **No `__uspapi`.** Their SDK carries one, answering `getUSPData` - for a
  tenant that runs a US regulation, by its shape; this installs only
  `__tcfapi`. No tenant
  here runs one, and none has been seen calling it - a US Didomi page that
  does would be the evidence for answering `1---`, or `1-Y-` under Global
  Privacy Control, as inmobi does.

**An accept resource is possible here, which is not true of every CMP.**
Didomi's purpose ids are a fixed vocabulary - `cookies`,
`create_ads_profile`, `select_personalized_ads`, `measure_ad_performance` and
the rest - rather than per-tenant strings, so granting them needs no knowledge
of the tenant. OneTrust's category ids have to be harvested from the page's
own parked nodes; these do not. A tenant's own additions are read from
`didomiConfig.app.customPurposes`, the only place they can be known from.

The tenant's purpose tree - `getConfig().preferences.categories`, what their
panel draws - is in the loader too, so accept answers an empty one where the
page's `didomiConfig` has none: that is what their own accept-all amounts
to, every purpose in the tree on - a tenant's own among them, which this
cannot name when the page does not declare them. sudouest.fr's consent-or-pay wall reads advertising
consent off that tree and takes a missing one as no, so it stayed up under
accept until this. Refusal gives none, and the wall is their answer to it.

For the same reason accept's `getCurrentUserStatus().purposes` answers any
purpose asked for by id as enabled (since didomi 1.0.17), a tenant's own
among them, while listing only the ones it knows. Atresmedia's sites -
lasexta.com among them - fetch the purposes they require, two their own
(`compartir-9cQLGLrC`, `usarfuent-NFVWb27r`), and read each off it; one
missing left their wall's invisible `#didomi-backdrop` up and the page
unscrollable under accept. Under reject the backdrop stays: it is their
consent-or-pay wall, whose notice this does not draw.
`getUserConsentStatusForPurpose()` and its legitimate-interest twin give a
purpose of the tenant's own the same way. That `purposes` is a Proxy: `in`,
`hasOwnProperty` and `Object.keys()` still see only the known ids, and it
cannot be `structuredClone`d or posted to another frame as it is - no page
seen does either; Atresmedia's posts only `consent_string`.

**IAB TCF wherever no other CMP has it up.** A tenant with IAB vendors
serves Didomi's snippet, which puts up the standard `__tcfapi` stub before
their loader and queues every call into `__tcfapiBuffer`; with the loader
replaced nothing would ever replay that queue, and every ad tag waits. So the
resource answers in place of that stub, drains the buffer, and stores the TC
string as theirs does - `euconsent-v2`, or `cookies.iabCookieName` - with
`getUserStatus().consent_string`, `didomiState.didomiIABConsent` and
`getTCFVersion()` reporting it. Reject refuses consent and legitimate interest
both, as the token beside it does; accept grants. cmpId 7, theirs - or a
tenant's own `vendors.iab.cmpId`, where the page's `didomiConfig` has one.

Their stub's buffer labels its fields by position rather than meaning, so a
page's `__tcfapi('removeEventListener', 2, cb, id)` is parked as
`{ parameter: 2, version: id }` while a call their listener forwarded is
parked as named. Their SDK tells the two apart by whether the callback
mentions `postMessage`, and so does this.

A page with no `__tcfapi` at all is answered the same way (since didomi
1.0.6). Until then no stub meant no TCF, on the reading that such a
tenant has no IAB vendors - and opodo.co.uk disproved it: eDreams ODIGEO's own
bundle injects the loader of a tenant listing 28 IAB vendors with no stub
before it, and their SDK puts `__tcfapi` up itself. There TCF vendors found
no CMP at all, where theirs answers a refusal, and their bundle - which takes
an `euconsent-v2` cookie as the sign a decision exists - never told its own
listeners about one on a return visit. A refusal where nothing asked tells a
vendor nothing it would act on. A `__tcfapi` that is not their stub belongs
to another CMP and is left alone.
No `addtl_consent` either way - theirs writes one only where Google's list is
switched on, which is in the loader this replaces.

**Known limits.**

- `getUserStatus()`'s vendor lists are empty under accept, while
  `getUserConsentStatusForVendor()` answers `true` for any vendor: the
  tenant's vendor list was in the loader. A page asking vendor by vendor gets
  the grant; a page looking a vendor up in those lists finds none.
- As a scriptlet it runs, and says its line, in every frame it is injected
  into - about 38 on a sudouest.fr article - with `token=refused` where a
  frame cannot write the cookie. That is noise, not a fault; the TCF layer's
  answer to a framed vendor is why it is not skipped in frames.
