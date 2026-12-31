# PD Privacy Service

Part of [consent-rr](../README.md).

```
||privacy-service.mgpd.de/*PrivacyService_Loader.bundle.js$script,redirect=pdprivacy-reject.js
```

Mediengruppe Pressedruck's consent wall, on augsburger-allgemeine.de, mainpost.de
and their other titles. The page carries

```html
<script id="PrivacyServiceLoader" config="Z997N9" gatewayLayerContainer="pur_layer"
    src="https://privacy-service.mgpd.de/live/PrivacyService_Loader.bundle.js">
```

and their loader reads the `config` id, fetches
`/live/<build>/assets/config/<id>.json` and loads one of three bundles by its
`mode`. On both sites that is `FULL_SERVICE`: `PrivacyService_PurGatewayLayer`,
which loads Usercentrics - v2 unless the config names v3 - and puts up a wall,
*subscribe or accept all*, for as long as their CMP does not say everything is
accepted. A refusal through Usercentrics, theirs or `usercentrics-reject`, is
exactly what keeps it up. Replacing the loader means the config, the bundle and
Usercentrics behind it are never fetched, and no wall goes up.

On Chromium, where a redirect to a user resource fails, inject it and block
their loader beside it:

```
augsburger-allgemeine.de,mainpost.de##+js(pdprivacy-reject)
||privacy-service.mgpd.de/*PrivacyService_Loader.bundle.js$script
```

Injected, it runs before the page's head, which then assigns its own
`window.PD_PS = { botMode, config }`; that assignment is taken in - its flags and
config go onto this object - rather than replacing it.

**What the pages call**, read off both sites and off build 261211115042:

- `window.PD_PS`, which the page sets first with `botMode` and `config` - the
  delegates their wall calls, `getPurGrantStatus` among them. Kept, with the API
  put beside it on a fresh object.
- `PD_PS_InitLayer`, callbacks the page parks until the bundle is in. Their
  loader drains it on the bundle's load, after the page's head; this drains it
  when the document is parsed, and a callback pushed later runs at once.
- `PD_PS.CMP.addObserver`, called at once with the CMP info, as their rxjs
  `BehaviorSubject` does: `cmpWorkflowCompleted` true, `areAllConsentsAccepted`
  false. The pages call `enableScripts` there, which frees a parked
  `<template data-script-consent-required="<vendor>">` only where
  `PD_PS.CMP.hasConsent(<vendor>)` says yes - and it says no.
- `PD_PS.EventDispatcher.addEventListener`. Nothing is dispatched: on CMP
  `ON_DENY_ALL_SERVICES` the pages reload.
- `PD_PS.CMP.showSecondLayer`, the footer's *Privatsphaere* link, which opens
  nothing - there is no CMP behind it.
- `PD_PS.PrivacyGuard.browse`, which their ad code calls after adding a box -
  see the guard below.
- `PD_PS.GatewayLayer`, answering that no wall is shown; `hasPurGrantSync`
  still passes on the page's own delegate, so a PUR subscriber reads as one.

**Their privacy guard, since pdprivacy 1.0.1.** An embed behind it - the
glomex player in an article, the social and video boxes their ad code adds - is
a `<div privacy-guard="true" privacy-guard-guard-id="<id>">` holding a
`<template>`. Theirs draws a toggle there, and under a refusal a click still
turns that one embed on. 1.0.0 drew nothing, so the embed never came; now each
box gets an *Externen Inhalt laden* button - styled inline since 1.0.2, because
unstyled it read on their page as a line of text - on the document's arrival and on
each `browse()`. A click frees it as theirs does - the content cloned into a
`ppg_content_container`, each script made again so it runs, a script whose
`src` is a `data:` or `javascript:` url left out, and since 1.0.3 a
`javascript:` url dropped from a frame, embed, object or link and a `data:` one
from a frame, embed or object, as `shared/lib/scheme.js` rules; since 1.0.4 an
`area`, an SVG link's `xlink:href` and a form's `action` or `formaction` too -
and keeps the choice in
their own `pdPrivacyGuardData`, `{ <id>: { consentState: "GRANTED", expires,
guardId } }`, in localStorage for their 100 days. Theirs keeps a box marked
`privacy-guard-international-data-transfers` for the session only; this keeps
that one in localStorage too - reading one more attribute name takes the
attacker-markup matrix past its heap tripwire. A box granted
before is freed on load. Nothing goes in without a click, and the ad templates
behind `data-script-consent-required` stay parked.

That url check is the repo's rule for what a resource frees, not a sanitiser: a
box's inline scripts and `on...` handlers run as written, as under theirs, and the
glomex embed needs them. The stored record matches theirs - `expires` in seconds,
granted until it has passed - so a choice carries across either way. A box their
ad code adds later gets its button on the `browse()` it calls, as theirs; one
that threw is tried again then.

A box tied to a CMP vendor (`privacy-guard-implicit-consent` with
`privacy-guard-cmp-vendor-id`, their CUSTOM mode) gets a link to the privacy
settings from theirs under a refusal, where the vendor would be allowed; this
gives it the same button as any other, and the click is the visitor's consent to
that one embed.

**Deliberate gaps.**

- **Every vendor is refused, essentials included.** Their vendor ids come from
  the tenant's Usercentrics settings, through a mapping in their bundle, and
  this has neither. Their own deny keeps the essentials consented; this answers
  no to every id.
- **No `__tcfapi`.** Without Usercentrics there is no TCF API on the page. The
  pages do not call it themselves.
- **No companion elements.** Their guard also frees a
  `<template privacy-guard-companion-for="<guardId>">` elsewhere on the page
  once that guard is granted; this does not, and none was seen on either site.
- **No settings view.** `showSecondLayer` resolves and shows nothing.
