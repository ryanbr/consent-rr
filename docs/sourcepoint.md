# Sourcepoint

Part of [consent-rr](../README.md).

`cdn.privacy-mgmt.com/unified/wrapperMessagingWithoutDetection.js`, matched by
filename because the same file is served from their preprod endpoint, from a
versioned `/unified/<version>/` path when a page asks for one with
`_sp_version`, and from a first-party host where a tenant points their own CDN
at it. The same name at the root, `cdn.privacy-mgmt.com/wrapperMessagingWithoutDetection.js`,
is a different file - their legacy wrapper - and the rule takes that too; see
below.

**One file is the whole CMP.** It is a webpack bundle whose campaign modules
are chunks it fetches itself, off its own publicPath:

```js
window._sp_.config.baseEndpoint || "https://cdn.privacy-mgmt.com"
    + "/unified/4.42.0/"
```

`ccpa`, `ccpa-gpp`, `custom`, `gdpr`, `gdpr-tcf`, `globalcmp`, `hbbtv`,
`preferences`, `usnat`, `usnat-gpp` (since 4.42.0), `usnat-uspapi`. Nothing else ever asks for them, so one
rule takes the message iframe, the privacy manager and the consent call with
it - and there is no banner left to hide, because their banner is one of those
iframes.

**The rule carries `important`**, which is unusual here and is earned: the big
lists hold a pile of exceptions for this host, because blocking it breaks the
sites that wall off behind it.

```
@@||privacy-mgmt.com^$script,domain=faz.net|focus.de|golem.de|stern.de
@@||privacy-mgmt.com^$script,domain=n-tv.de
@@||cdn.privacy-mgmt.com/wrapperMessagingWithoutDetection.js$script,domain=giga.de|spieletipps.de
```

An exception beats a plain `$redirect`, so without `important` the resource
never loads on exactly the sites it was written for. Those exceptions are there
because the page needs an answer, and an answer is what this gives it. A
site-wide allowlist of the user's own still wins.

**What their own script does with nothing to show** is the specification, the
same way Funding Choices' inactive script was for theirs. Their gdpr campaign's
`checkForMessage()` ends:

```js
executeEventCallback("onMessageReceiveData", [{messageId: 0}], "gdpr")
executeEventCallback("onConsentReady",
    [uuid, euconsent, {addtlConsent, applies, consentedToAll}], "gdpr")
```

with `onSPPMObjectReady` and `onSPReady` fired before it, then
`sp:onBeforeShowMessages` at the window carrying a `messageCount`, then
`onInteractionComplete` and `sp:onAfterShowMessages`. That order is reproduced
exactly, with `messageCount` 0.

**And at their time, not at once.** Theirs runs that pass in a
`Promise.all(...).then`, behind the campaign modules it fetches, so a listener a
page registers after their tag - through `_sp_queue`, as their own snippet
does, or on `_sp_` directly - is heard. Until 1.0.4 this ran the pass in the
same turn as the install, and such a listener missed every event. The pass now
waits for the document to be parsed, or for the next task where it already is;
`_sp_.gdpr` and `__tcfapi` are still there at once, and an SPA's
`executeMessaging` is untouched. Checked again against their wrapper at build
4.42.0, whose number `_sp_.version` now carries.

**What their pass reads, it reads every time** (1.2.1, from an independent
review). Their `m()` runs for the first pass, for each `executeMessaging` and
for a back-forward restore, and each time:

- reads `window._sp_.config` afresh - a replaced object included - drops every
  listener (`clearEventListeners`) and adds `config.events` again. Here the
  first pass only adds what the config has gained since the install, which a
  scriptlet can have run ahead of, and keeps what the page added on `_sp_`
  meanwhile; later passes clear and re-add as theirs. Their legacy wrapper
  adds the events again without clearing, and so does this, minus the
  duplicate call;
- hands `_sp_queue` over in the pass, just before `onSPPMObjectReady` (after
  it, in the legacy wrapper), and again after `destroyMessages` has emptied
  it. Until 1.2.1 the hand-off was at the install, so a page whose
  `pagehide`/`pageshow` pair called `destroyMessages` was left with a dead
  queue, and a listener queued through `_sp_queue` was added before one put
  on `_sp_` directly rather than after it, as in theirs;
- treats a campaign as present when its key is truthy - `O && ...` - so
  `gdpr: true` is a GDPR property with the TCF layer, and `usnat: 1` a US one.
  Until 1.2.1 only an object counted, and such a config was taken for the
  legacy wrapper, its callbacks a position out.

`__gpp` and `__uspapi` go up at the pass too, where their US chunk puts them -
behind the campaign fetch. Up at the install, a scriptlet's `__gpp` came
before an IAB GPP stub placed after the config, which then installs nothing
at all - no `__gppLocator` frame, no message handler - so a framed vendor had
nobody to ask. `__tcfapi` answers version `0` as well as `2`, `undefined` and
`null`, their accepted set, and replays a stub's queue whatever array-like it
pushed, as `__uspapi` does.

**Their campaigns do not answer alike**, which only reading each chunk says.
With nothing to show, their own `checkForMessage` fires:

| campaign | after `onMessageReceiveData` |
| --- | --- |
| `gdpr` | `onConsentReady [uuid, euconsent, {addtlConsent, applies, consentedToAll}]` |
| `ccpa` | `onConsentReady [uuid, uspString, {applies, gpcEnabled}]` |
| `usnat` | the same two fields as `ccpa` |
| `globalcmp` | the same again |
| `custom` | nothing else at all |
| `preferences` | nothing else at all |

So a US campaign is answered in their US shape, with `gpcEnabled` read the way
their own wrapper reads it - `navigator.globalPrivacyControl === true` - and
without the two fields their ccpa path never carries. The first draft here
fired one gdpr-shaped callback for every campaign and skipped `custom`
entirely, which would have handed a US page a `consentedToAll` their own code
never sends and left a `custom` property without the one call theirs does make.

**Their callback signature puts the campaign first**, which their docs do not
make obvious and their dispatcher does:

```js
l[name].forEach(cb => cb.call(null, category, ...args))
```

so a page's `onConsentReady` is called `(campaign, uuid, euconsent, info)`. Read
off a doc page instead, every argument a page destructures would be one
position out.

**`__tcfapi` is not in the wrapper at all** - the string does not appear in it.
It is in the `gdpr-tcf` chunk, which is why blocking the file leaves every
vendor waiting on a CMP that is never coming. The layer here answers as cmpId
6, their own default in the bundle and Sourcepoint Technologies, Inc. on the
IAB's published list, with cmpVersion 1, `isServiceSpecific` true, policy
version 5, `apiVersion` the string `"2"`, publisher country `AA` and a string
that grants nothing in any set it carries. Each of those was read out of that
chunk. Versions are taken as their `@iabtcf/cmpapi` takes them, `0`, `2`,
`undefined` and `null` with a string as its number, and `removeEventListener`
calls back `(removed, true)` (since sourcepoint 1.2.3). Their five custom
commands answer too -
`euconsentWithDisclosedVendors`, `getCustomVendorConsents`,
`postCustomConsent`, `postRejectAll` and `getVendorPurposeMapping`, the last
with `(null, false)`, which is their own failure path for it. They answer as
theirs does in every build read, 4.0.0, 4.20.0, 4.30.0, 4.40.3 and 4.42.0 -
the same here and on `_sp_.gdpr`, which shares their module:
`euconsentWithDisclosedVendors` and `getCustomVendorConsents` at once, as
theirs reads them from memory, and the three that go to their service a
microtask later, never before the caller's next line. `postRejectAll` answers
`(null, true)`, no payload, as theirs does once it is stored; until 1.0.5 it
answered the consents object, which no build of theirs ever has.

**The string carries a disclosed-vendors segment** (1.2.2): core, disclosed
vendors, publisher - the order of the IAB's encoder, and of their bundle's
`ID_TO_KEY`. TCF 2.3 makes that segment mandatory, and a vendor may read a
string without one as invalid. It is empty, as no dialog disclosed a vendor,
so a vendor has no basis here at all, legitimate interest included. TCData
carries `vendor.disclosedVendors` to match, as their `CmpApi` sets it
whenever GDPR applies, and no longer carries `outOfBand`, which theirs adds
only to a string that is not service-specific. `euconsentWithDisclosedVendors`
answers that same string.

**The US APIs** (1.1.0). Their wrapper picks one US chunk per page, from the
config, and each puts up a different pair:

| config | their chunk | puts up |
| --- | --- | --- |
| `usnat` with `includeGppApi: false` | `usnat` | neither |
| `usnat` with `includeUspApi: true` | `usnat-uspapi` | `__gpp`, `__uspapi` |
| `usnat`, otherwise | `usnat-gpp` | `__gpp` |
| `ccpa` with `includeGppApi` set | `ccpa-gpp` | `__gpp`, `__uspapi` |
| `ccpa`, otherwise | `ccpa` | `__uspapi` |
| `globalcmp` | `globalcmp` | neither |

This puts up the same, and answers each with a refusal. With `usnat` set
their loader drops `ccpa` - "ccpa module will be disabled and config ignored" -
and so does this now; until 1.1.0 both were answered.

Each chunk also fills its campaign's object on `_sp_` (1.1.5; until then they
were left empty, so a page calling one threw). `_sp_.usnat` and
`_sp_.globalcmp` get `getUserConsents`, answered at once with a refusal -
`{categories: [], vendors: []}`, so a page looking a vendor up in `vendors`
finds nothing granted - and `postRejectAll`, answered `(null, true)` a
microtask later, as theirs does once its POST is back. `_sp_.ccpa` gets the
loaders only, as theirs does. The privacy-manager loaders,
`loadPrivacyManager` and `loadPrivacyManagerModal` (and the two `Ott` ones on
`ccpa`), resolve and open nothing. Only campaigns the page runs get them:
`_sp_.ccpa` stays empty where `usnat` drops it. ibaset.com's `globalcmp`
property reads `getUserConsents` to decide on HubSpot and opens the manager
from its footer.

`__uspapi` answers `1YYN`, which is not minted by their service, as this list
said until 1.1.0: their chunks build it in the page, `getUspString(1, status,
applies, signedLspa)` for ccpa and `"1" + (sellStatus ? "YNN" : "YYN")` for
usnat. Theirs never puts up a `__uspapi` of its own - it hangs a hook on the
one the page's stub put up and takes that stub's queue, `__uspapi.a` - so
neither does this, and where the page has no stub it puts up none. Theirs
takes the stub over when its campaign has run; a scriptlet installs this the
moment the config appears, which on a page that puts its stub after its
config is before the stub exists - so it looks again at its message pass, the
point theirs would have, and every call the stub queued meanwhile is
answered.
`getCustomVendorRejects` answers `(null, false)`, their failure path when
their service is not there, and `postRejectAll` `(null, true)`.

`__gpp` is the IAB's own library in their chunks, `new CmpApi(6, 1)`: it keeps
the listeners the stub registered, under their ids, takes the stub's queue,
and sets `__gpp` whether or not a stub was there. Each of those listeners is
then told `cmpStatus` loaded and, as for a stored choice, `sectionChange`,
`cmpDisplayStatus` hidden and `signalStatus` ready, in their chunk's order -
so a vendor that registered early and waits for ready is not left waiting.
New listener ids start at 1000, as theirs do. Its section
is usnat, 7. Their `ccpa-gpp` builds it in the page from a constant -
`BVQVAAAAAgA` for a refusal - then sets the three MSPA fields from the page's
own `includeGppApi` and a GPC segment from the browser's signal, and this does
exactly that; the tests encode the expected string with `@iabgpp/cmpapi` from
their constant, not with the code under test. Their `usnat` chunks take the
string from their service instead, so the same refusal of theirs is what they
get here: sale, sharing and targeted advertising opted out. Its commands
answer as their library's do, down to `(null, false)` for what it does not
know. `onConsentReady` is handed `1YYN` for ccpa and the GPP string for a
usnat chunk with `__gpp`, as theirs is.

**Their usnat chunks' custom commands** (sourcepoint 1.2.6). Their usnat
chunks hand `CmpApi` every function of their usnat API with `Usnat` on the
end, so `__gpp('getUserConsentsUsnat', cb)` answers `{categories: [],
vendors: []}, true` at once and `postRejectAllUsnat` `(null, true)` once its
post is back - the same as `_sp_.usnat`. viki.com asks the first before its
player starts and reads `.applies` off the answer; a `(null, false)` threw
there and the page never loaded. `ccpa-gpp` registers none of them.
`GetCustomVendorRejectsUspv1` (1.2.7), which both usnat chunks add, is their
`__uspapi`'s `getCustomVendorRejects` again and answers as that does here,
`(null, false)` after the caller: theirs asks their service for the lists, and
empty ones are what it hands back for a visitor who consented to all.

**Their preferences campaign** (1.2.8). Where a page runs one, their chunk
hangs two functions on `_sp_.preferences`: `getUserPreferences(cb)`, which
hands `cb` the stored `[{categoryId, consented}]` - `[]` where nothing is
stored - and `loadPreferenceCenter(id)`, which opens their preference centre
and rejects a call with no id. Here the list is `[]`, granting nothing, and
the centre resolves and opens nothing, as the privacy-manager loaders do. A
page calling either got a `TypeError` before.

**Their legacy wrapper** (1.1.1). The root path still serves their pre-unified
GDPR wrapper, build `2.19.0-dev`: one file, `__tcfapi` built into it, and a
config with no campaigns in it - account, property, events. Until 1.1.1 such
a config read here as no campaigns at all, so a page on it got the `_sp_`
surface and nothing else: no `__tcfapi`, no refusal, no `onConsentReady`.
A config with no campaign is now taken for the legacy wrapper - the unified
one does nothing without a campaign, so nothing unified is lost - and
answered as it answers with nothing to show:

- `__tcfapi` refusing as cmpId 6, cmpVersion 1, service-specific - theirs is
  `new CmpApi(cmpId || 6, 1, true, customCommands)` - with the same five
  custom commands as the unified `gdpr-tcf` chunk;
- `onSPPMObjectReady`, `onMessageReceiveData [{messageId: 0}]` and
  `onConsentReady [uuid, euconsent, {addtlConsent, consentedToAll}]`, and
  nothing else: no `onSPReady`, no `onInteractionComplete`, no `sp:` events;
- called **with no campaign in front**, because their legacy dispatcher is
  `fn.apply(null, args)` - the unified shape would put every argument one out;
- `deleteConsentCookies` and `loadPrivacyManagerModal` on `_sp_` itself, where
  unified hangs them on `_sp_.gdpr`, and `_sp_.version` `2.19.0`.

No live site was found on it when this was written: giga.de and
spieletipps.de, which the big lists still hold an exception for at that path,
have moved to the unified wrapper. A config split across two script tags,
account first and campaigns in a later one, is read as legacy by a scriptlet
that runs in between - a redirect always sees it whole - so the choice is
made again at the message pass, where their own wrapper reads the config:
campaigns that have appeared by then make it unified, with the version, the
`_sp_.gdpr` methods, the US layer and the callback shape that go with it
(1.1.2).

With `isSPA`, their legacy wrapper puts nothing up until the page calls
`_sp_.executeMessaging`, and sets `_sp_.version` only when that pass starts.
contentpass, which drives Sourcepoint this way (inside-digital.de), reads a
version that is already there as "Sourcepoint already running" and never
makes the call, so the page's `onConsentReady` would never fire. Ours
therefore sets the legacy version at the same point theirs does: at install
without `isSPA`, at the pass with it (1.1.3). Any truthy `isSPA` counts,
as theirs branches on `config.isSPA ? ...` (1.1.4). The custom-vendor answer also
carries `consentedAll: false`, which both their builds include and
contentpass reads.

Their unified wrapper does the same, which went unnoticed until 1.2.9: it
builds `_sp_`, `version` included, in the function it hands over as
`executeMessaging` with `isSPA`, so before the page calls it there is no
version. Ours set the unified one at install whatever `isSPA` said, so
contentpass's own snippet - on goal.com, standard.co.uk and bbcgoodfood.com,
`else if (window._sp_.version) ... already running` - never called it, and
`onConsentReady` never fired there. The unified version now goes up at the
pass with `isSPA` too, and at install without it, as before.

**Their standalone `ccpa.js`** (1.2.0). Older than either wrapper and still
served at `ccpa.sp-prod.net/ccpa.js` and `cdn.privacy-mgmt.com/ccpa.js` - and
under a build segment, `ccpa.sp-prod.net/latest/ccpa.js`, which answers 200
with the same script at 18951 bytes against the root path's 19694, 7 `__uspapi`
references in each. No tenant here loads that one yet; it was found by probing
after iubenda turned out to serve its loader at a second path, and is matched
now rather than after a tenant moves. `cdn.privacy-mgmt.com` answers 403 for
every subpath and `ccpa.sp-prod.net/stable/ccpa.js` 404s, so the wildcard is on
that one host. It is
configured through `window._sp_ccpa` rather than `_sp_` and does nothing
without it. The same resource answers it, each half only on a page with its
own global. As theirs: `_sp_ccpa.version` `1.1.0` (their own package version -
the `2.6.10` in the file is core-js's), `requestUUID`, the two listener
methods and `delete_consent_cookies` at once; then, where theirs gets past two
calls to their service, the privacy-manager loaders (resolving, opening
nothing), the events of the branch the config picks - none by default,
`onMessageReceiveData [{msg_id: 0}]` and `onConsentReady [consentUUID,
euconsent]` with `getDnsMsgMms`, `onSPPMObjectReady` alone with
`alwaysDisplayDns` - the page's `__uspapi` stub taken and its queue answered
`1YYN`, and last `_sp_ccpa_queue` drained. `getcustomvendorrejects` answers
`(null, false)`, their own failure path: an empty list of rejected vendors
would read as nothing rejected. No live page has been seen loading it.

A scriptlet sees `_sp_ccpa` the moment it is assigned, which a page can do
before it writes the config - `window._sp_ccpa = window._sp_ccpa || {}` and
the config a line later. Theirs only ever runs after both, so this looks again
on the next task, at `DOMContentLoaded` and at `load`, and installs at the
first that finds a config (1.2.1); until then a config written that way got
nothing. Served in the GDPR wrapper's place it finds no `_sp_ccpa` and waits
for none, as theirs does: one set up later belongs to the `ccpa.js` the page
loads next, whose own copy answers it.

Two things about `__uspapi` came out of that work and apply to every
campaign. A stub's queued calls are replayed whatever array-like the stub
pushed - its `arguments` object as well as a copied array - as theirs replays
them with `apply(null, entry)`; until 1.2.0 only real arrays were, and an
early `getUSPData` from a stub that pushes `arguments` went unanswered. And
one half of the file leaves an `__uspapi` the other half put up alone, rather
than taking it as a page's stub.

**No legitimate interest is kept**, unlike the InMobi resource. That one could
read a real refusal of theirs off a sampled `euconsent-v2` and keep what it
kept; Sourcepoint's refusal string is minted by their consent service - the
campaign response carries the cookies to write - so there is no sample to copy
and nothing to justify keeping anything.

**The locator frame and the postMessage relay are the one place this does more
than they do.** Neither `__tcfapiLocator` nor `__tcfapiCall` appears in their
wrapper or in the chunk: they leave both to the IAB stub a publisher pastes
above the script tag, whose own relay forwards to whatever `window.__tcfapi`
is. So the relay goes up only where that stub had not already defined
`__tcfapi` - two replies to one `callId` being what answering alongside it
would mean - and the frame only where there is none.

**What that is decided on is the stub, not the frame.** The IAB stub installs
the function and the listener together, while a frame on its own says nothing
about who is listening: a snippet that adds the frame and no relay would, on a
frame-based check, leave every vendor inside a frame unanswered. A missing
relay is the failure that matters; a duplicate reply carrying the same answer
is not.

**The refusal is `euconsent-v2` and nothing else of theirs.** Their own script
writes no consent cookie directly: the campaign response carries a `cookies`
array and their `setCookiesAction` writes what their service says. Their
`resetUserState` names the set for a gdpr property -
`["consentUUID", "gdprApplies", "euconsent-v2"]` - and `euconsent-v2` is the
one in it that anything else reads, off an ad stack or off the `Cookie` header.
A record a visitor accepted before this was installed is cleared: the
localStorage record under `_sp_user_consent_<propertyId>`, its
`_sp_sync_consent_` twin, the legacy `_sp_user_consent` their own
`cleanOldConsent` removes, and the `consentUUID` that keys them at their
service.

**Nothing is written in their record's place.** Its key needs the `propertyId`
their own endpoint answers with, and the only thing that reads the record is
the script being replaced.

**It waits for their configuration.** A `$redirect=` install lands where their
script tag is, below the snippet that sets `window._sp_`, so the config is
already there. Injected as a scriptlet it runs before the page has run
anything, so the install waits - on the next tick, and on every pass as the
document arrives - and an `_sp_` with nothing in it is not a deployment.

## sourcepoint-accept.js

For a site whose wall keeps the page shut until the answer is yes: per site,
never a default, with a filter like

```
/wrapperMessagingWithoutDetection.js$script,important,redirect=sourcepoint-accept.js:10,domain=example.com
```

whose priority puts it ahead of the refusal. It is the same stand-in, with
four things changed:

- the TC string, in `euconsent-v2` and from `__tcfapi`, consents to all
  eleven purposes and to vendor ids 1-2000 as one range, discloses that range,
  and consents to the publisher's own eleven purposes;
- `getCustomVendorConsents`, from `__tcfapi` and from `_sp_.gdpr`, answers
  `consentedAll: true`, which contentpass reads;
- `onConsentReady` hands a gdpr campaign `consentedToAll: true`, unified and
  legacy;
- the console line says `sourcepoint-accept` and `tcf=granted`.

What it does not say yes to: no legitimate interest, no special feature
(precise geolocation, device scanning), and no Google additional consent
(`addtlConsent` stays empty). None of those is what a wall waits on.
`consentedPurposes`, `consentedVendors` and `grants` stay empty: their entries
are Sourcepoint's own ids, minted by their service, which isn't asked. A US
campaign and their standalone `ccpa.js` are still answered with the refusal.

No Sourcepoint Accept all was measured: clicking it posts the choice to their
consent service, which these runs never let through. The string is built to
the IAB's format and checked with their own decoder. On bild.de, which shows
a pay-or-accept wall, `sourcepoint-reject.js` already let the page through,
so that site doesn't need this one.

## Deliberate gaps

- **Their US state sections.** `__gpp` carries the national section only.
  Their `usnat` chunks take theirs from their consent service, which picks a
  state section (California, Virginia and the rest) by where the visitor is -
  nothing the page can know.
- **A `globalcmp` or plain `usnat` string.** Their chunks for those hand
  `onConsentReady` a string from their service, and put up no US API to ask;
  it is `null` here.
- **`wrapperMessagingWithDetection.js`.** Not served: at both the root and
  `/unified/` it answers 403, as their CDN does for any file it does not have
  (checked December 2026), so there is nothing to stand in for.
- **Their standalone `ccpa.js` on a first-party host.** It is matched at
  `ccpa.sp-prod.net` and `cdn.privacy-mgmt.com` only: `ccpa.js` is too common
  a name to match anywhere, the way the wrapper is.
- **`gdprApplies`.** Their cookie says whether the regulation applies to this
  visitor, which is not an answer a visitor gave. Neither written nor cleared.
- **Their Google consent mode.** `_sp_.updateGoogleConsentMode` takes a
  callback and nothing is pushed to a page's dataLayer, because the `gcmStatus`
  their callbacks are handed is built by their service.
- **The `uuid` their callbacks carry** is `null` rather than minted: theirs is
  the id their consent service answered with, and there is no call to make.
- **Global Privacy Control.** Their own wrapper reads it for `ccpa`,
  `globalcmp` and `usnat` properties and not for `gdpr`, and a string that
  grants nothing is already everything that signal could ask for here.
- **`SameSite=None; Secure` on the cookies.** Their `setCookiesAction` writes
  consent cookies with `Path=/`, as this does, and on https adds
  `Secure=true; SameSite=None`, which sends them on cross-site requests as
  well. That part is not copied. (Until 1.2.1 this list said theirs wrote no
  path; that is only their `setCookies`, used for deletions.)
