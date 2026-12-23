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
| vendor list | 190 | the published list; 189 came off serienjunkies.de's `vendor-list-de.json`, not reachable to re-read |
| policy version | 5 | the same list |
| consentLanguage | the browser's | theirs guesses it from `navigator.language`, falling back to `EN` where the site does not offer it |

A refusal is theirs: `rejectEverything()` empties purpose consents and
legitimate interests, vendor consents and legitimate interests and the special
features alike, so the string has nothing set, and each map `getTCData`
answers with is `{}` - the library's `createVectorField` over an emptied
vector. Versions are taken as `@iabtcf/cmpapi` takes them (0, 2, undefined,
null, a string as its number), and a removal answers whether the listener
existed, with success.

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
  a refusal keeps all three; no page seen uses either marker, so nothing here
  frees them.
- **One tenant.** The vendor list version and the settings were read off
  serienjunkies.de. foraum.de and idowa.de had EasyList Cookie allowlists for
  OpenCMP in 2022; idowa.de no longer showed it in a plain fetch in December
  2026, and foraum.de answered that fetch with a 403.
- **The getTCData extras.** Theirs adds `opencmp`, `addtlConsent` and
  `customVendors` to its answer; they describe a model this does not have, so
  they are left out.
