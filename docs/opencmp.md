# OpenCMP

Part of [consent-rr](../README.md).

```
||opencmp.net/*/cmp-stub-latest.js$script,redirect=opencmp-reject.js
```

OpenCMP is Traffective's TCF v2 CMP, on German publishers such as
serienjunkies.de, where the page's own config says `use_trf_cmp`. A site
loads one file, their stub:

```html
<script async src="https://cdn.opencmp.net/tcf-v2/cmp-stub-latest.js" id="open-cmp-stub"></script>
```

The stub is their loader. It reads the tag's `data-` attributes into
`window.__cmpConfig`, queues `__tcfapi` calls, and adds
`platforms/<modern|legacy>/cmp-latest.js`, which fetches the site's settings
and vendor list from `cdn.opencmp.net/publisher/dvl/<domain>/` and then
`ui.js`. Replacing the stub means none of that is requested: no banner, and
no consent-or-pay wall either. serienjunkies.de runs theirs with
`paywallEnabled` on (provider `freechoice`) and `rejectButtonVisibility` off,
so a visitor there is offered "accept, or subscribe" and no refusal at all.

## What it answers

Their core is `@iabtcf/core` and `@iabtcf/cmpapi` bundled, so the API's
shapes are the IAB library's, with these read off `cmp-latest.js`:

| | value | where it comes from |
| --- | --- | --- |
| cmpId, cmpVersion | 21, 2 | constants in their config class |
| apiVersion | `"2"` | `@iabtcf/cmpapi`'s CmpApiModel |
| publisherCC | `DE` | their consent model sets it, not the tenant |
| isServiceSpecific | true | the same |
| vendor list | 191 | the published list; 189 came off serienjunkies.de's `vendor-list-de.json`, not reachable to re-read |
| policy version | 5 | the same list |
| consentLanguage | the browser's | theirs guesses it from `navigator.language`, falling back to `EN` where the site does not offer it |

A refusal is theirs: `rejectEverything()` empties purpose consents and
legitimate interests, vendor consents and legitimate interests and the special
features alike, so the string has nothing set, and each map `getTCData`
answers with is `{}` - the library's `createVectorField` over an emptied
vector. Versions are taken as `@iabtcf/cmpapi` takes them (0, 2, undefined,
null, a string as its number), and a removal answers whether the listener
existed, with success.

Their dispatcher keys on an enum of six - `ping`, `getTCData`,
`getInAppTCData`, `getVendorList`, `addEventListener` and
`removeEventListener` - and all six are answered, with their own `showUi` and
`openPage` on top. `getVendorList` carries the published list's own header,
spec version 3, list 191, policy 5 and `lastUpdated` 24 December 2026, and
empty maps where theirs holds 1250 vendors and 11 purposes: that list is
957 KB, which a resource cannot carry, and an empty map reads as nothing being
on the list, so a vendor that looks itself up finds it is not there.
`standardTexts` is left out, as theirs leaves it out for a list without them.
Theirs takes a list version as the parameter and fetches any other from
`archives/vendor-list-v<VERSION>.json`, answering only once that fetch
resolves - so a version it cannot fetch leaves theirs never calling back at
all. The one version named here is answered and any other refused.

Their own commands sit on top of the IAB ones. `showUi` and `openPage` answer
`false`, which is theirs on their dev path - serienjunkies.de's footer link
calls `__tcfapi('showUi', ...)`, and there is no interface here to open. The
others (`setConsentString`, `clearConsent`, `exportConsentData` and the like)
work on a model this does not have and are refused as an unknown command is.

Their stub's queue is handed back by a call with no arguments, as their core
drains it, so a call made before this arrived is answered. The locator frame
and the postMessage bridge are put back, the bridge through
`src/shared/lib/relay.js`.

## The record

Unless a tenant sets `ownCookie`, theirs shares a refusal: it clears its four
cookies on the host and on every parent domain, writes them again on the
registrable domain (`SameSite=None`, `secure`, 365 days) and removes its four
localStorage keys.

| cookie | theirs | here |
| --- | --- | --- |
| `euconsent-v2` | the TC string | the refusal |
| `trf-euconsent-v2` | their custom-vendor string | cleared |
| `google-euconsent-v2` | Google's additional consent, removed when there is none | cleared |
| `trf-euconsent-meta` | `{"dv":<their list version>}` | cleared |

The last two cookies are read by their own core and by nothing else found, and
the core is what this replaces, so a returning visitor's copies are cleared
rather than rewritten.

**On every path a browser matches, not only the root** (1.0.1). Their
`removeAllCookiesByName` sweeps `path=/` and this followed it - but the record
here is written as well as cleared, and a browser hands a deeper path first, so
a stale `euconsent-v2` on `/sub/` was given to a vendor *ahead of* the refusal
rather than merely surviving beside it. Measured on `/sub/page.html`: two copies
in the jar, the stale one first. The sweep walks the path chain now, the way it
already walked the domain chain, and clearing more than their own core does is
the deliberate part - `euconsent-v2` is the IAB's own name and another CMP may
have set it with a path. A name absent from the jar is skipped, since the sweep
is a write per path per domain and a visitor with no record is the common case.

## Google consent mode

Where a tenant turns it on (`google.enableConsentMode`, serienjunkies.de does)
theirs pushes gtag's `consent default` - all four types denied,
`wait_for_update: 500` - unless the page set one first, then a `consent update`,
all denied on a refusal. Both go onto `dataLayer` as `arguments`, or onto the
layer a googletagmanager script names with `l=`. This does the same on every
page, because whether the tenant turned it on is in their settings, which are
never fetched; a denied update on a page that never used consent mode denies
what was never asked. Theirs pushes once its settings have come down, and this
waits for `DOMContentLoaded` to match: pushed at document_start, a tag manager
further down the page was not there to name its layer, and a page's own
`window.dataLayer = [...]` threw both pushes away.

## Injected as a scriptlet

Gated by `src/shared/lib/present.js` on `window.__cmpConfig`, which their stub
sets: served in place of the stub it runs at once, and injected anywhere else
it waits and does nothing unless their stub turns up. A page's ids are window
properties, so only a plain object there is adopted. `__cmpConfig.consentRR`
carries the version, and a second copy stops on it.

## Deliberate gaps

- **Parked tags stay parked.** Theirs parks with
  `script[type="text/plain"][data-cmp-script]`, and frees a tag on a refusal
  only where it is marked `data-cmp-on-consent-once`, or
  `data-cmp-google-consent-mode` on a tenant with consent mode. serienjunkies.de
  parks three - Google Tag Manager, Braze and CleverPush - each by vendor, and
  a refusal keeps all three, none of them carrying either marker.
  mactechnews.de is the other case: it parks two, the inline gtag bootstrap and
  `gtag/js?id=G-1P727N2X3D`, and marks both `data-cmp-google-consent-mode`,
  which theirs frees on a refusal where that tenant has consent mode on. Both
  stay parked here, so that page gets no gtag at all - less than theirs frees,
  which is the direction a stub may differ in, and it is why the console says
  `gcm=later`. It does mean the consent-mode pushes above have no gtag of the
  tenant's to read them on exactly the tenant that chose consent mode; a page
  that loads gtag by another route still finds them on the layer.
  "By vendor" is `data-cmp-vendor`, an IAB id, or `data-cmp-custom-vendor`, one
  of their custom vendors: their core frees the tag when that vendor is
  consented, and frees every parked tag when `gdprApplies` is false. A refusal
  consents to no vendor, so neither is read here.
- **One tenant's settings.** No tenant's settings are fetched, and they were
  read off serienjunkies.de alone; the stub's tag, the parked-tag markers and
  the commands pages call were since read off seven - serienjunkies.de,
  markt.de, shooter-bubble.com, brutto-netto-rechner.info, iphone-tricks.de,
  mactechnews.de and jornadaperfecta.com - every one of them loading the same
  `tcf-v2/cmp-stub-latest.js`. foraum.de and idowa.de had EasyList Cookie allowlists for
  OpenCMP in 2022; idowa.de no longer showed it in a plain fetch in December
  2026, and foraum.de answered that fetch with a 403.
- **The getTCData extras.** Theirs adds `opencmp`, `addtlConsent` and
  `customVendors` to its answer; they describe a model this does not have, so
  they are left out.
