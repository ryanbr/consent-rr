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
- `PD_PS.PrivacyGuard.browse`, which their ad code calls after adding a box.
- `PD_PS.GatewayLayer`, answering that no wall is shown; `hasPurGrantSync`
  still passes on the page's own delegate, so a PUR subscriber reads as one.

**Deliberate gaps.**

- **Every vendor is refused, essentials included.** Their vendor ids come from
  the tenant's Usercentrics settings, through a mapping in their bundle, and
  this has neither. Their own deny keeps the essentials consented; this answers
  no to every id.
- **No `__tcfapi`.** Without Usercentrics there is no TCF API on the page. The
  pages do not call it themselves.
- **No settings view.** `showSecondLayer` resolves and shows nothing.
- **Embeds behind their privacy guard stay closed.** The guard's
  click-to-load box over a `privacy-guard="true"` embed is theirs, and is not
  drawn.
