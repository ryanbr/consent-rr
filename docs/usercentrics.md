# Usercentrics

Part of [consent-rr](../README.md).

```
||cmp.usercentrics.eu/ui/loader.js$script,redirect=usercentrics-reject.js
||app.usercentrics.eu/browser-ui/*/loader.js$script,redirect=usercentrics-reject.js
```

**Replace the CMP, not the blocker.** Usercentrics also ships in two halves,
and they come from different hosts: `loader.js` off
`web.<region>.cmp.usercentrics.eu` is the CMP, which reads its configuration
off its own script tag and fetches the SDK, a legislation-specific controller
and the banner - around 450 kB across four files. `uc-block.bundle.js` off
`privacy-proxy.usercentrics.eu` is the blocker, and it carries a list of some
111 providers with the patterns that match their scripts, iframes, images and
embeds.

What makes this work is where the blocker gets its answer. Not from the CMP -
out of storage:

```js
getCMPv3Settings() {                       // uc-block.bundle.js
    const i = JSON.parse(localStorage.getItem('ucData'));
    return i?.consent?.services ?? {};
}
```

and its own rule is that `disabledProviders` is every provider **not** in its
whitelist, where the whitelist holds the ids that have consent. So a service it
was never told about stays blocked, and a refusal does not have to name the
tenant's services to be complete. Their own deny-all record agrees: the
`ucString` a denied visitor carries decompresses to `"status":"ALL_DENIED"`
with `"serviceIds":[]`.

Booted against the real bundle, that leaves 89 script patterns and 86 iframe
patterns disabled, nothing whitelisted, and the record their blocker reads
written by this instead of by them.

**A returning visitor is the case an empty record cannot carry**, and it is
worth the extra work. The blocker builds its whitelist at construction from
whatever is already in storage, and its `setItem` hook only visits the ids
present in the value written over it - so an empty map says nothing about the
two services that visitor had accepted and they stay consented. The ids are in
that old record, so each one is named with `consent: false`, which is what
their own deny-all writes too. Both shapes are read: `ucData` for a v3 page and
`uc_settings`, their v2 key, because the blocker falls back to its v2 branch
whenever it cannot see a loader tag - which is what a scriptlet injection looks
like. No v2 record is invented where the page has none.

**What their own deny-all leaves on stays on.** Their deny keeps the tenant's
essential services consented - a captured v3 deny kept six, among them a
payment CDN, Cloudflare, Google Fonts and the CMP itself - so refusing those
would refuse more than the visitor's own Deny, and take checkout with it. Which
services are essential is the tenant's own setting. Since usercentrics 1.9.27
it is read from the tenant's published settings,
`api.usercentrics.eu/settings/<id>/latest/<lang>.json` - the file v2 and their
browser SDK fetch, which the filters leave alone; v3's loader reads the same
configuration from `api.service.cmp.usercentrics.eu`. Where the page's language
has no file, `languages.json` names one that has. The request carries no
cookies and no `Referer`, so a page with a loose referrer policy does not send
its full URL; the `Origin` header and the visitor's IP still reach Usercentrics,
as with their own CMP. Before 1.9.27 reject made no request to them at all. Every service in a category
with `isEssential` is consented, unless it is `isDeactivated`; every other one
the tenant has goes in refused, by name, as their deny's record has it - but a
captcha, by name, goes in on, as everywhere else here. Under accept every one
goes in on, by name, as their accept-all records them.

The same file names the tenant's own window events (`dataExchangeOnPage`,
type 4), which theirs dispatches with the `consent_status` object - each
service by name, true or false - on load and on every save. Since usercentrics
1.9.28 this does too. A page can wait on one: gls-pakete.de's store finder
draws nothing until its `ucEvent` arrives, and once told AWS Location, its map
and a functional service there, is refused, shows its own prompt to consent to
it - what their own deny leaves too. Its button calls `UC_UI.showSecondLayer()`
with no service named, because their build carries no AWS id, so it opens the
settings below.

**`usercentrics-reject-unblock.js`, since usercentrics 1.10.0, is for a site
that withholds a map or a video.** It stores and sends the same refusal as
reject - TCF and consent mode denied, analytics and marketing refused - and
turns on the tenant's maps and videos by the names in its published settings:
Google Maps, YouTube, Vimeo, OpenStreetMap, Mapbox, Bing Maps, HERE, and Amazon
Web Services or Amazon Location, in whatever category the tenant filed them.
Names, not a category: gls-pakete.de files Google Tag Manager, Datadog,
Firebase and two chat tools as functional beside its map, and those stay off.
"Amazon Web Services" is a broad name - elsewhere it is hosting - but hosting
tracks nothing either. A service it turns on shows on, and locked, in the
settings list below. Where the settings cannot be read it is reject, and
turns nothing on.

What it turns on stays on for the site. Each variant writes its record as
their deny-all does, and a deny-all record's consented services are read as
ones their deny kept - so after reject-unblock, plain reject on the same site
keeps the map and the video on too, as it keeps a service the tenant has since
moved out of its essential category. Undoing that would make the two variants
fight where both run on one site. Clearing the site's data resets it.

```
||usercentrics.eu^$script,third-party,redirect=usercentrics-reject-unblock.js:10,domain=gls-pakete.de
```

The whole host, not only `loader.js`: GLS also loads their `tcf/stub.js`, and a
list that redirects that to usercentrics-reject.js can have reject run first,
see the tag, and leave reject-unblock nothing to do. One variant for both
scripts avoids it.

**PD Privacy Service.** Mediengruppe Pressedruck's consent wall
(privacy-service.mgpd.de, on augsburger-allgemeine.de and mainpost.de) loads
Usercentrics itself and keeps its wall up for as long as not everything is
accepted - so a refusal, theirs or this one, is what keeps it up.
[pdprivacy-reject](pdprivacy.md) replaces their loader instead, and neither the
wall nor Usercentrics behind it is requested. usercentrics 1.10.5 listed an
extra refused service to keep the wall up on their v3 path; both sites use v2,
which reads `UC_UI.areAllConsentsAccepted()` and already refused, so 1.10.6 takes
it out.

**A settings view, since usercentrics 1.9.29.** A page sends the visitor to
their banner with `showSecondLayer` - a footer's "cookie settings" link on
festool.de, falke.com and oeamtc.at, or the GLS map placeholder - and with no
banner that did nothing, so under reject nothing could be turned on after the
fact, and nothing turned on could be turned off. A clicked `showSecondLayer`,
on `UC_UI` or `__ucCmp`, now opens a list of the tenant's services from the
settings read, under its own title and button labels:

- Opened by a click only (`navigator.userActivation`), one at a time.
- Nothing ticked that the visitor did not turn on. What their deny keeps, and
  captchas, are shown on and cannot be changed.
- Save and Close only - no accept-all. Escape closes too.
- Save counts a real click on it (`isTrusted`); a page's `.click()` grants
  nothing. The page's own API is another matter: `updateServicesConsents` and
  `acceptService` ask only for a click somewhere on the page
  (`userActivation`), as before the dialog. Save goes through the same save as
  a clicked `acceptService`: the record, `UC_CONSENT`, `ucEvent`. Turning one off stops it from the next load;
  a tag already freed has already run.
- In a closed shadow root, so the page can neither read nor tick it, nor
  restyle it. Its styles are a constructed sheet, which a page's `style-src`
  does not govern, so a strict CSP does not leave it unstyled; a `<style>`
  element where a browser has none.
- Nothing is sent anywhere: no consent log, no request of its own.
- Reject only, and only where the settings read named the services - where a
  list blocks `api.usercentrics.eu`, `showSecondLayer` still does nothing.

`UC_CONSENT`, `UC_UI_INITIALIZED`, the tenant's events and `UC_UI` itself wait
for the read, as theirs waits for its settings, for at most three seconds. Where
the read fails - no settings
id, a list that blocks the host, no network - it falls back to the record:

- v3: a `ucData` record their deny-all wrote, with `updatedBy:
  "onDenyAllServices"`. What is still consented in it survived the deny.
- v2, since usercentrics 1.9.17: a `uc_settings` service still on with an
  `onDenyAllServices` entry, on, in its history. browser-ui 3.116.0's
  `denyAllServices` skips `isEssential` and adds an entry to every service, so
  that entry marks one their deny kept - an accept since does not undo it. A
  service that is off now stays off. v2's CCPA opt-out writes the same action
  through the same function, and reads the same. Until 1.9.17 a v2 record was read by name
  alone, and a tenant's essential payment or map service was refused.
- Otherwise, for a visitor who accepted, where everything is on and says
  nothing, only the name is left: their CMP itself, Google Fonts, Cloudflare
  and anything named a CDN.

Only the status is written; the history is kept, so the next visit reads the
same.

**The tags a site parks for them are freed by the same decision**, since
usercentrics 1.9.23. Their direct implementation has a site park each tag as
`<script type="text/plain" data-usercentrics="Service Name">`, and their CMP
swaps in a live copy once that service is consented: v3 after
`DOMContentLoaded`, by name or by a `~|UC|~` list of ids that must all be on,
and v2 on every save. Until 1.9.23 nothing freed them, so under accept a
direct-implementation site's analytics, maps and embeds never ran. Now, once
the page is parsed:

- accept frees every one;
- reject frees only what its record keeps on - what their deny-all kept, a
  name the record carries that is taken for essential, a service the visitor
  clicked on in their blocker's placeholder - and nothing the record does not
  name, as `getServicesBaseInfo()` and their blocker read the same record. A
  first visit whose settings read fails names nothing but reCAPTCHA, and frees
  only a captcha - see below.

**A captcha is never refused**, since usercentrics 1.9.24, under either
resource. A form cannot be sent without one, and nothing would put it back:

- their blocker blocks reCAPTCHA, by template id `Hko_qNsui-Q`, unless the
  record says it is consented, and until then cancels every click on a
  `.g-recaptcha[data-sitekey]` button - which is how an invisible reCAPTCHA's
  submit button is built - with an alert asking for consent. Until 1.9.24
  that broke a protected form on every first visit, under accept too, since a
  first visit's record named nothing for the blocker to let go. So both
  records now always carry `Hko_qNsui-Q`, on, and the blocker whitelists it
  from the start; nothing else it blocks changes.
- a service the record names whose name reads as a captcha - `captcha` or
  `turnstile`, any case: reCAPTCHA, hCaptcha, Cloudflare Turnstile, Friendly
  Captcha - is written on, over their own deny too, where a tenant marked it
  non-essential.
- a parked tag whose name reads so is freed even where no record names it.
- v3's own autoblocker, `modules/autoblocker.js`, holds what its configuration
  lists until every one of that entry's service ids is consented - the
  tenant's own ids, and a tenant's reCAPTCHA need not be `Hko_qNsui-Q`: the
  one captured runs it as `2wopwegpKV4eJV`. Since 1.9.25, once its
  configuration is in (watched for ten seconds), an entry whose `src` is a
  captcha has its ids turned on in the record, the autoblocker is told as
  their own `UC_CONSENT` handler tells it, and the scripts it held are let
  go - proved in Chrome against their own autoblocker, where 1.9.24 left a
  tenant-id reCAPTCHA and hCaptcha held under reject. Not an entry sharing an
  id with any other script's entry, which would let that script go too: such
  a captcha stays held. An inline entry, with no `src`, is the captcha's own
  setup as often as not and does not count against it. Since 1.9.26 a script
  it held goes back in with the type it took off, as its own release puts it
  back, so a captcha loaded as `type="module"` stays a module.

So the record, `getServicesBaseInfo()`, `consent_status` and the details on
`UC_CONSENT` name reCAPTCHA as consented on every visit, and a visitor coming
from 1.9.23 or earlier hears `UC_CONSENT_CHANGED` once for it.

The copy keeps the tag's attributes and runs as `text/javascript`. It takes
the page's CSP nonce where theirs finds it - their loader tag, then
`ucCmpConfig.nonce`, in their form - and the tag's own only failing that: a
parked tag is inert text and usually carries none, so under a nonce CSP the
copy would otherwise be blocked. A tag whose `src` is a `data:` url stays
parked (1.10.4), through the shared check the other families free theirs
with: a blocker parks network tags, so that is never the real url of one.
A tag parked after that is freed when the page calls
`UC_UI.enableScriptsForServicesWithConsent()` or, since 1.9.25, v3's
`__ucCmp.refreshScripts()`, or on the next save, as theirs.

It works in either position. Served in place of `loader.js` it runs after the
blocker, and the write tells it. Injected as a scriptlet it runs first, and the
blocker reads the refusal at construction instead.

**Both generations are covered**, because they keep the record in different
places and both are still deployed. v3 is `web.<region>.cmp.usercentrics.eu`,
`ucData`, and `__ucCmp` with `UC_UI` beside it. v2 is
`app.usercentrics.eu/browser-ui/<version>/` - 3.108.0 and 3.64.0 sampled, and
their contract is the same bar one unused key - `uc_settings`
in the shape its own `mapSettings` builds, and `UC_UI` as the whole API, 31
methods of it, with no `__ucCmp` and no `UC_CMP_API_READY`:

```js
mapSettings(t, n) {                        // index.module.js, v2
    return { controllerId: t.controllerId, id: t.id, language: t.selectedLanguage,
             services: mapServices(n), version: t.version };
}
```

**`UC_UI.getSettingsCore()` answers v2's settings core** (1.9.12): their core
class field for field (1.9.13) - its lists empty, so v2 code that walks one does
not throw - and one object, as theirs is. Theirs answers
`settingsV2.core` on v2, and only their v3 compatibility layer answers
`undefined` - so only a page plainly on v3 is told `undefined` here, checked
when asked, since a scriptlet at document_start cannot see the loader yet.
Code written for v2 reads it at once: the Usercentrics Unity SDK's WebGL bridge
does `getSettingsCore()["id"]`, `["isTcfEnabled"]` and `["isCcpaEnabled"]`, and
the throw there stalled a game's load at 16% until 1.9.12. `isTcfEnabled` is
whether the IAB layer went in, and `isCcpaEnabled` whether US Privacy did
(since 1.9.16; before, CCPA was never on).

The generation is read off the script the page loads the CMP from, and the
record that generation's blocker reads is the one written - so a v2 page is not
handed a v3 API it would not otherwise have. Where there is no such script,
because this was injected rather than served, both records go in: the blocker
picks its branch off the DOM, and with no tag at all that is the v2 branch.
Booted against the real bundle on a v2 page, that is again nothing whitelisted
and 89 script patterns left disabled.

Their v2 gtag push is the same `window.dataLayer.push(arguments)`, and v2
touches no cookie at all - `document.cookie` appears nowhere in its 464 kB.

**Their SDK announces the decision on every load, not only when it is made.**
Its `applyConsents` runs at start-up with the stored decision and dispatches
`UC_CONSENT` with what `getConsentDetails()` answers, and pushes
`{ event: 'consent_status', action, type, ucCategory, <service name>: true|false }`
into the data layer - the object Usercentrics' own GTM setup has its triggers
wait on. Both go out here too, after the consent-mode update and before
`UC_UI_INITIALIZED`, from the record written; a plainly v2 page is left its own
events and gets only the push. A tenant can also name window events of its
own, sent beside `UC_CONSENT`, but those names are in the settings this never
fetches, so none is guessed.

**`UC_CONSENT_CHANGED` follows it where the decision is new.** Their
`applyConsents` compares the stored consent's hash - a hash of when it was
decided - with the one in hand, saves where they differ, and then dispatches
`UC_CONSENT_CHANGED` with the same details. So a first visit gets it, and so
does a visitor who had decided otherwise; a returning refusal does not. Here a
decision is new where there is no record, the record's `updatedBy` is another
kind of decision, or any service in it is consented the other way - a record
that differs only in its language is the same decision. Since usercentrics
1.9.14.

**Their events wait for the page, as theirs do.** Everything theirs
dispatches with the decision - `UC_GCM_UPDATE`, `UC_UET_UPDATE`,
`UC_CLARITY_UPDATE`, `UC_CONSENT`, `UC_CONSENT_CHANGED`, out of v3's
`applyConsents` or v2's own data-layer pass - and `UC_UI_INITIALIZED` after them
goes out only once their settings have come down, a network round trip after
their loader runs. Served locally, this can run while the page is
still parsing, and until usercentrics 1.9.14 fired them there and then: a
listener in a later script heard none of them. They now go out a task after
the document is parsed, so a listener in the body, or one added in the page's
own ready handler, is in time. The pushes into `dataLayer`, `uetq` and
`clarity` are not deferred - a queue is read whenever its reader arrives - and
neither is `UC_CMP_API_READY`, which their loader fires the moment it runs.
Where a scriptlet run is followed by the redirect, only the redirect
announces, so nothing is heard twice.

`UC_UI` and `isInitialized()` wait with them. Their `UC_UI` does not exist
until their CMP is up - v3's loader creates it just before `UC_UI_INITIALIZED`
- and the `__ucCmp` their loader puts there first answers `isInitialized()`
only then: a page that sees either knows the event has gone. So `UC_UI` goes
up, and `__ucCmp.isInitialized()` resolves, only as that event goes out, and
`UC_UI.isInitialized()` is true whenever there is a `UC_UI` to ask. Answering
true from the start had a page that listens and also checks run its setup
twice; until usercentrics 1.9.22 `UC_UI` was there from the start, so a page
that listens and also checks only whether `UC_UI` exists still did. A page
that reads `UC_UI` before the event finds nothing, as it would with theirs.
Where their own CMP still runs - the scriptlet alone, on a page whose loader is
not redirected - and its `UC_UI` is up first, theirs is left in place.

**A page that drives consent mode itself is left to it, where this grants.**
`window.ucSkipGtagUpdates = "true"` makes theirs skip the whole consent-mode
step - the update, `ads_data_redaction` and `UC_GCM_UPDATE` - in both
controllers and in their early push from the stored snapshot. The accept
resource honours it, the string `"true"` exactly as theirs reads it; the
decision still goes out as `consent_status`. The reject resource still pushes
its update, because a denial is never weaker than whatever the page does
itself. A scriptlet run at document_start comes before the page could set the
flag. Since usercentrics 1.9.14. The flag is v3's alone - browser-ui 3.116.0
never reads it - so since 1.9.15 a plainly v2 page is granted as v2 grants.

**v2 says two more things on every load, and since 1.9.15 they are said here.**
Read off browser-ui 3.116.0, its data-layer pass - which runs with the stored
decision on load, not only when one is made - does more than `consent_status`:

- it dispatches `UC_SDK_EVENT`, a window event it always adds to the tenant's
  configured names, with the same `consent_status` object as its detail. It
  goes out with the other events, a task after the parse, wherever the page is
  not plainly v3.
- on an explicit decision it pushes `{ event: "<service name> EXPLICIT_DENY" }`
  for each service refused, right after `consent_status` - unless the tag
  carries `data-block-data-layer-push`, which stops that push and no other. A
  first visit whose settings read fails names no service but reCAPTCHA, which
  is on, and pushes none;
  under the accept resource none is refused. A redirect that finds the scriptlet's `consent_status` still in
  the layer pushes neither again.
- the scriptlet runs before the tag exists, so it cannot tell v3 or see
  `data-block-data-layer-push`, and pushes the denials anyway. Since
  usercentrics 1.9.21, a redirect that then sees a v3 tag, or that switch,
  takes the scriptlet's own denial entries back out of the layer, leaving any
  the page pushed itself. Until then a v3 page reached by both kept them.

Its `developer_id.dOThhZD` - Usercentrics' own Google partner id - is left out,
as CookieYes's is.

**A third flavour is a library rather than a loader.** Their browser-sdk -
`app.usercentrics.eu/browser-sdk/<version>/bundle.js`, 4.53.0 sampled - is UMD
with a global `UC_SDK` and no banner of its own: the site calls it and builds
its own UI. There is nothing to stand in for, so it is not replaced, and no
rule names it. What makes a refusal hold there is that it is recorded the way
their own code records one:

```js
setUserActionPerformed(t) {                // browser-sdk, and v2
    localStorage.setItem('uc_user_interaction', JSON.stringify(t));
    if (t) localStorage.setItem('uc_interaction_type', 'user');
}
fetchUserActionPerformed() { return 'true' === localStorage.getItem('uc_user_interaction'); }
```

so both of those go in beside the record. **Answered, not accepted**: the
record beside them consents to nothing, and the SDK reading it leaves the
visitor alone rather than prompting again. It keeps the same `uc_settings` that
v2 does, so the blocker needs nothing else. The scriptlet form is what to use
on such a site - `example.com##+js(usercentrics-reject)` - since there is no
CMP script to redirect.

Its settings and template fetches are left alone too
(`api.usercentrics.eu/settings/<id>/latest/<lang>.json` and
`aggregator.service.usercentrics.eu/aggregate/<lang>?templates=...`): a
replaced CMP never asks for either, and a running SDK fares worse with them
broken than answered. That aggregate url is also where the service ids come
from, and they are global template ids pinned per tenant -
`HkocEodjb7@52.11.43` is Google Analytics, `H1Vl5NidjWX@40.18.46` their own
CMP.

**Their v3 autoblocker is left in place as well**, for the same reason:
`web.cmp.usercentrics.eu/modules/autoblocker.js`, on its own tag ahead of the
loader, is what enforces the refusal. It reads `ucData` as it starts, and
`UC_CONSENT` from the moment `UC_SETTINGS_ID_RESOLVED` names the settings -
which is when it fetches its configuration, and until then it holds every
script it caught. Their loader always fires that event; so does this, with the
settings id off the tag or, as their loader falls back to, off
`window.ucCmpGTMConfig`, and `sandbox` off `data-sandbox`. A ruleset tenant -
`data-ruleset-id`, which their loader resolves over the network - leaves no id
to name, and an autoblocker that never hears one polls every millisecond from
window load on and never lets those scripts go. There this releases it as its
own `data-disableapi` does: done waiting, with no configuration to fetch.
Where the scriptlet runs before the autoblocker exists, the release waits for
window `load`, not `DOMContentLoaded`: their snippet loads the loader `async`,
so the redirect that can name the settings may not have run by then, and a
release before it would cost the autoblocker its configuration. A tenant
configured through `ucCmpGTMConfig`, with no `usercentrics-cmp` tag, is caught
there too: the redirect stands aside for want of a tag, and GTM usually sets
the config after the scriptlet has run, so at load the scriptlet reads it
again. If it names the settings now and the autoblocker still waits, it is told
them in `UC_SETTINGS_ID_RESOLVED` - as their loader would, `sandbox: false`,
since only the tag carries that - and configures itself, blocking by the record
already written instead of letting everything go. A ruleset id alone cannot be
resolved here, and an autoblocker that did not take the settings is released as
before. Nothing of this has been seen on a GTM tenant in the field.

Its overlay over a blocked embed has an Accept button, which calls
`__ucCmp.updateServicesConsents([ { id, consent: true } ])` and
`saveConsents()` and waits for `UC_CONSENT`. That is honoured for the one
service, under the refusal and under accept alike - accept grants only what the
record names, which on a first visit with no settings read is nothing - and
only while the click is
live (`navigator.userActivation.isActive`): the record names it consented and
`UC_CONSENT` lets the embed go. A page calling the same functions without a
click changes nothing, and nothing is ever turned off through them.

**Their privacy-proxy blocker's placeholder works the same way, since
usercentrics 1.9.18.** Its Accept button calls `UC_UI.acceptService(id)` - and
on v3 then `__ucCmp.saveConsents()` - and lets the embed go once the record
says so. Until 1.9.18 `acceptService` did nothing here, so a visitor who
clicked to load a blocked video or map got nothing. Now `acceptService` and
`acceptServices` take a live click the way the overlay's calls do:

- that service, and no other, is consented in `ucData`, and in `uc_settings`
  where there is one, which is the record their blocker reads on a page with no
  v3 tag. So the embed goes on either generation, and the next visit reads it
  back from both.
- the data layer is told first, as their save tells it: `consent_status`, and
  on v2 `EXPLICIT_DENY` for each named service still refused. The overlay's
  save does the same now; before, neither pushed anything.
- then the page hears each generation's own event, as on load: `UC_CONSENT`
  where the page is not plainly v2, `UC_SDK_EVENT` where it is not plainly v3.
- a first visit works too: the service need not be in any record.
- with no live click nothing changes.

`uc_settings` follows the decision the two records share since then, rather
than service names alone, so the two never disagree about a service. On a page
carrying both, where `ucData` came from their accept-all rather than their
deny, that decision is by name, and a v2 service whose history shows their deny
kept it goes off in `uc_settings` too. Only a tenant moving from v2 to v3 has
both.

**v2 tells Microsoft too**, as of browser-ui 3.116.0, ahead of the
consent-mode update, and so does this on a v2 page. Both are decided by the
service ids in the decision, so a record naming none says nothing:

- **UET**, where the record names one of their six UET template ids:
  `uetq.push('consent', 'update', { ad_storage })` and `UC_UET_UPDATE`,
  `granted` only where every one of them is consented - unless the tag carries
  `data-disable-uet`, which v2 reads by presence, whatever its value (since
  usercentrics 1.9.19; before, only `"true"` counted, and accept granted UET
  on a tag that had turned it off).
- **Clarity**, where it names theirs, `jzMEq56vW`:
  `clarity('consentv2', { source: 151, ad_Storage, analytics_Storage })` and
  `UC_CLARITY_UPDATE`. Theirs also needs Clarity switched on in the tenant's
  settings, which this does not read, so Clarity is only ever told a refusal:
  a grant theirs might not have sent is not sent.

UET is not given the same care, and may be told a grant theirs would not send:
the tenant switch is `enableMicrosoftUET`, and the one tenant's settings seen
(`api.usercentrics.eu/settings/<id>/latest/en.json`) had it `false`. That
tenant names no UET service, so it is told nothing here either; one that names
one and has the switch off gets `granted` under accept - which UET assumes
anyway unless told otherwise - and `denied` under the refusal.

v3 does it differently (`GdprCmpController` 4.37.0): its applyConsents sends
the consent-mode update first, then UET, Amazon's ACS (`amznConsent`) and
Clarity, each only where the tenant's settings switch it on. UET and ACS are
decided by flags on each service in those settings, which no record here
carries, so a v3 page is told neither. Clarity it tells `denied` unless their
Clarity service was explicitly consented, whether or not the tenant has it at
all - so under the refusal a v3 page gets that, after the consent-mode update:
`consentv2` to `window.clarity` where the page loaded it (v3 makes no queue of
its own) and `UC_CLARITY_UPDATE` either way, unless the page set
`ucCmpConfig.clarityConfig.disabled`. As on v2, never a grant.

## The IAB layer

A TCF tenant's `__tcfapi` comes from the SDK a redirect keeps out, so a page
waiting on one would get nothing. It is answered, with a refusal:

```
cmpId=5 cmpVersion=3 policy=5 isServiceSpecific=true
purposeConsents=0 purposeLegitimateInterests=0
vendorConsents=0 vendorLegitimateInterests=0 specialFeatureOptins=0
```

decoded there by `@iabtcf/core` in the tests rather than by this repo's reading
of the spec. Every vector is empty because **that is their own deny-all**:
`denyAllDisclosed()` calls `unsetAllVendorConsents`,
`unsetAllVendorLegitimateInterests`, and then unsets purpose consents and
purpose legitimate interests too. InMobi's refusal keeps legitimate interest
because InMobi's own default does; this one objects because theirs does.

`gdprApplies` is the one field that is not a refusal but a claim about the law,
and it says GDPR applies - a vendor told otherwise may process with no consent
at all. A mutation flipping it survived the first pass of tests, which is why
it has an assertion of its own now.

**The identity is the part a replaced CMP cannot know.** It is per tenant:
`tcf2.cmpId` and `tcf2.cmpVersion` come back from their settings API, and the
two tenants sampled read `318`/`1` and `null`/`null`. So where the visitor
already carries a `uc_tcf` string, the identity is read back out of it - cmpId,
cmpVersion, list version, publisher country, scope - and reused exactly. Where
there is none, their own fallback is used, `cmpId = tcf2.cmpId || 5` and
`cmpVersion = tcf2.cmpVersion || 3`, and the console says `iab=refused/default`
rather than `iab=refused`.

**Whether a tenant is TCF at all cannot be read either** - it comes back as
`framework: "TCF2"` - so the layer goes in on evidence the page carries: a
`uc_tcf` record from a previous visit, the `__tcfapi` stub a TCF publisher puts
there, or a `__tcfapiLocator` frame - or, on v2, `data-tcf-enabled` on their
tag. v2's loader puts the `__tcfapi` stub up itself where the tag carries that,
so a v2 publisher has no stub of its own, and until usercentrics 1.9.15 a first
visit there got no TCF answer at all. A tenant that is not TCF has none of them
and gets nothing added that their own CMP would not have had. Whatever the
page's stub had queued is answered on the way in, rather than left in a queue
nothing will read.

A framed vendor is answered through the `__tcfapiLocator` frame, put up where
the page has none, with the message relay every TCF layer here has. Their
`stub.js` matters both ways round: arriving first, its own relay answers and
this one stays quiet; arriving after, it finds the frame up and stands aside,
where without one it would take `__tcfapi` back into a queue nothing drains.
Injected as a scriptlet and as the redirect both, the second run takes over
the first one's listener rather than adding its own - two listeners answered
every framed call twice, on GPP as well - and the `consent_status` push is made
once, because a push stays in the layer and fires its triggers again. Once
where it is still there, that is: a page whose own head assigns the layer
between the two runs - `window.dataLayer = [ ... ]` - throws the scriptlet's
push away, so the redirect checks for its entry in the layer rather than
trusting that it was made, and pushes it again where it is gone. The
consent-mode update goes in on both runs: the redirect's lands where theirs
does, at their tag and after a site's own consent default, where the
scriptlet's went in before any page script.

The record goes in their own `uc_tcf`, `{ acString, tcString, timestamp,
vendors }`, with the AC string left empty rather than invented: it lists
Google's additional-consent vendors, a refusal consents to none of them, and
their own resurface check reads an empty one as nothing to compare.

**GPP carries the same refusal**, as `DBABMA~<tc string>` - section 2,
`tcfeuv2`, whose payload is that string. `@iabgpp/cmpapi` decodes what this
builds and the test compares its parse field for field against what callers
are handed, so a drift in either shows up. `supportedAPIs` is theirs verbatim,
per generation, even though neither list is what is carried: v2's API lists
`["2:tcfeuv2","5:tcfcav1","6:uspv1"]`, and v3's GPP model - WebSdk 4.37.0 -
lists `["7:usnat","13:usfl"]` for every tenant, TCF ones included (until
usercentrics 1.9.14 a v3 page got v2's list). The identity is the one the TCF layer resolved, because their own
`CmpApi` is built from the same pair:

```js
this.cmpId = tcf2.cmpId || 5;            // browser-sdk
this.cmpVersion = tcf2.cmpVersion || 3;
this.gppApi = new CmpApi(this.cmpId, this.cmpVersion);
```

GPP is a setting of its own on their side, `gppEnabled`, so it does **not**
follow TCF: it goes in on its own evidence, a `__gpp` stub or a `__gppLocator`
frame - or v2's `data-gpp-enabled` on their tag, for the same reason - and a page with the TCF stub alone gets the TCF layer only. Where there
is GPP evidence but no TC string there is no section to carry, so their stub is
left exactly as it was rather than replaced by one answering with an empty
string. A queued call on their stub is answered on the way in, and the locator
frame their own API creates is created here too. `getGPPData` is refused,
because it is not a command in GPP 1.1 and the reference implementation refuses
it.

**US Privacy goes in on evidence too, since usercentrics 1.9.16.** v2 puts
`__uspapi` up for a CCPA tenant, and v3's US controller for one still on CCPA
rather than GPP (browser-ui 3.116.0, UsCmpController 4.37.0). Whether a tenant
is CCPA is in settings this does not read, so it goes in where the page shows
it: a string in their `uc_usprivacy` from a previous visit, in their form
`1[YN-]{3}`, a `__uspapi` stub of the page's own, or a `__uspapiLocator` frame.
v2's loader puts no stub up, so a v2 tenant's first visit carries none of them
and gets nothing, as before.

- `getUSPData` answers `{ version: 1, uspString }`, whatever the version asked,
  as v3's does. The string is theirs, `1` + notice + opt-out + LSPA: the
  opt-out is `Y` under reject and `N` under accept, and the notice and LSPA are
  kept from a stored string, or `-` with none. Any other command is refused.
- It goes back into `uc_usprivacy`, and `uc_ccpa` as their `setCcpaString`
  leaves it, `{ ccpaString, timestamp }` plus `isOptedOut: true` under reject.
- A queued call on the IAB stub (`__uspapi.a`) is answered on the way in.
- The `__uspapiLocator` frame goes up once there is a body, and framed calls
  are answered through it as theirs are, to any origin - once, where the
  page's stub brings its own relay, and once where this is injected twice.
- The console says `usp=refused`, `granted` or `off`, and `uspvia=` the
  evidence.

The IAB has retired US Privacy in favour of GPP, but some vendors still ask it.

## Deliberate gaps

- **Where the settings read fails, the service names are only known where the
  visitor had accepted**, since that is then the only place they appear. Such
  a first visit writes a map holding only reCAPTCHA, on, so a site driving a preference centre off
  `getServicesBaseInfo()` sees that one rather than a list of refusals.
  **Tealium is the common case of it.** Their Usercentrics v2 consent
  integration (`usercentrics-1.1.0`, in Tealium's docs) decides off that list
  and the settings id: `getSettingsCore().id` as its lookup key, and a service
  as a consented Tealium group by its `name`. Under `-reject` that is the
  refusal it should be - no groups, so no consent-gated tag fires; and a
  page naming only a ruleset reports an empty id, which Tealium takes as a
  mismatched vendor id and blocks every tag. Under **`-accept`** a returning
  visitor whose record names the services gets them all as consented groups,
  but a first visit with no settings read gets reCAPTCHA alone - until 1.9.24
  an empty list, which
  Tealium calls not well-formed and treats as an opt-out - so only a tag in a
  reCAPTCHA group fires, and none of the rest on a page `-accept` was meant to
  open. Since 1.9.28 the settings read closes it wherever that request gets
  through. Until 1.9.12 the lookup key threw instead -
  `getSettingsCore()` answered `undefined` on a v2 page.
  The same visit under **`-reject`** lists only the essentials, each given: a
  v3 page that takes every listed service given as all accepted - PD Privacy
  Service's v3 gateway does - reads that refusal as consent, while the record's
  own `status` says `ALL_DENIED` and v2's `areAllConsentsAccepted()` false.
  1.10.5 listed one more service, refused, for it; 1.10.6 took that out, since
  neither PD site takes that path and no other page has been seen reading it so.
- **No `ucString`.** That is their cross-domain record, lz-string-compressed,
  and it is what carries a decision to a sibling domain. It is not written:
  nothing on the page reads it once the CMP is replaced, and the sibling domain
  gets this resource too.
- **No US or Canadian GPP section.** Which one applies needs the jurisdiction
  their location lookup returns, and a replaced CMP never makes it. Section 2
  is carried, and `hasSection("usnat")` answers false rather than guessing.
- **The legacy CMP before v2 is not handled.** Its loader,
  `app.usercentrics.eu/latest/main.js`, is served again (it answered 404 with
  their marketing page in October 2026), and loads `latest/bundle.js`, its own
  banner. Its tag is `<script id="<settingsId>" src=".../latest/main.js">`; it
  defines `window.usercentrics` with `getConsents()`, keeps its decision in
  `localStorage` under `usercentrics`, `ucSettings` and `ucConsents`, frees
  parked tags itself and tells the privacy-proxy blocker through
  `uc.setStatus`. No filter here matches it and no record written here is one
  it reads, so a v1 site shows its own banner as if this were not installed.
  Building it would be close to a new resource, and waits on field evidence
  that v1 tags are still out there. Their blocker keeps a branch for it,
  guarded on `window.usercentrics` as of 3.3.22. While `main.js` was gone, a
  blocker of the time threw out of its own `setItem` hook on a page carrying
  the tag, which is why writes here are retried once; the retry costs nothing
  and stays.
- **No cross-domain record.** Their `cross-domain-bridge.html`, an iframe on
  their own origin, is how a decision reaches a sibling domain, and v3's
  lz-string `ucString` is what it carries. Neither is written: nothing on the
  page reads them once the CMP is replaced, and the sibling domain gets this
  resource too.
