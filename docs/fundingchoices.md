# Google Funding Choices

Part of [consent-rr](../README.md).

```
||fundingchoicesmessages.google.com^$script,redirect=fundingchoices-reject.js
```

The CMP and ad-block messaging AdSense and Ad Manager publishers get from
inside the Google console, rather than as a tag of their own.

**Blocking the request is already safe, and this does not change that.** It is
here for what blocking leaves behind: a page watching for the iframes their
script appends waits for something that is never coming, and a visitor who
consented before installing a blocker keeps the cookie that says so. One host
rule covers every shape they serve a script from - `/i/pub-<id>`, `/f/<token>`,
`/l/<token>` - because the token is minted per page and there is nothing stable
in the path to match.

**What it reproduces is their own inactive path.** Their `/f/<token>` script is
what the loader serves when Funding Choices has decided it has nothing to show,
and all of this was measured by booting it rather than read from a doc:

- **two hidden iframes in the top document**, named `googlefcInactive` and
  `googlefcLoaded`. They are the signal consumers wait on, and the counterpart
  of the `googlefcPresent` iframe the publisher's own inline snippet makes -
  which is the page's and is left alone.
- **`window.googlefc.__fci` as a queue that answers rather than collects**,
  over exactly two command names, `loaded` and `prov`, each answered with the
  string `[null,[4]]` and anything else with `[null,[2]]` - a JSPB array with
  their status enum in field 2. Whatever a page queued in their pairs-of-two
  layout before this arrived is answered too, and an odd-length queue is left
  alone, as theirs is.
- **`window.__fcInternalApiManager`**, by their own method names, whose
  `setError()` is the call their inactive path makes and is what makes every
  answer the same one.
- **`window.__fcInternalApiPostMessageReady`** and a listener that answers
  `{__fciCall: {command, callId}}` with `{__fciReturn: "[<callId>,[4]]"}` to
  the sender's origin. A command outside the two, or a call with no numeric
  `callId`, gets silence - also theirs.

**The refusal is their cookie's absence, plus clearing it.** `gpt.js` and
`adsbygoogle.js` each read exactly one Funding Choices thing, and it is not an
API - it is the `FCCDCF` cookie, URI-decoded if it starts with `%`, parsed as
JSPB, field 4, whose field 1 is the TC string:

```js
this.tcString = (a = Em(document)) && dc(z(a, 1)) != null ? J(a, 1) : null;
```

No cookie means no TC string, which is the refusal. Writing one would mint a
consent string of this repo's own making, so nothing is written - and an
`FCCDCF` a visitor consented to earlier is cleared, on the host and on the
registrable domain, because theirs is set for about thirteen months and a
refusal that let it stand would not be one.

**On every path a browser would match, too** (1.1.16). The path a cookie was set
with is no more readable than the domain, and a browser hands a document every
cookie whose path is a prefix directory of its own - so the sweep walks the path
chain the way it already walked the domain chain. Only `/` and the full pathname
were swept before, which on `/a/b/article.html` left a record set on `/a`, `/a/`,
`/a/b` or `/a/b/` exactly where it was: four of the six paths a browser matches,
read by this resource, counted as a banked consent, and still there for `gpt.js`
to take a TC string out of. Measured, then fixed, then measured again.

**And the count is taken off the jar rather than off having tried.** `cleared=1`
had been written whether or not the record went, so the one case the line exists
to show - a visitor who is still consented because this could not reach their
cookie - read exactly like success. It reads `cleared=failed` now; `cleared=0`
is a visitor who had nothing banked.

**The IAB layer is answered, and refuses.** Their messaging script is the TCF
CMP, and it is the one thing the inactive path does not put up - so a page or a
vendor waiting on `__tcfapi` waits forever once the request is blocked.
`__tcfapi` answers here as **cmpId 300**, which is Google LLC on the IAB's own
published list, with `gdprApplies: true` and a string that grants nothing in
any set it carries: purposes, legitimate interests, vendors, special features,
publisher. The `__tcfapiLocator` frame and the postMessage relay go up with it,
so a vendor in a frame is answered too, and the IAB's own library reads the
string back.

**Unless the page already has a CMP** (1.1.14). Their script is loaded on many
pages for ad-block recovery alone, beside another consent manager. A
`__tcfapi` that hands back no queue is a CMP already answering, and a stub that
has parked an `init` - InMobi's choice.js does, for its own cmp2.js to come
back for - is one still loading; either stays, and the console line says
`tcf=theirs`. Draining InMobi's stub took its init away, and cmp2.js threw on
the queue it then found missing.

**A queue is not proof of a stub** (1.1.20). The `__tcfapi` that
`sourcepoint-reject.js` installs hands back `[]` with no arguments, so this took it over and answered a later Sourcepoint-only call
with `(null, false)`. azet.sk loads both, its wrapper first-party at
`privacy.azet.sk/unified/wrapperMessagingWithoutDetection.js`, and its page
reads `.grants` off Sourcepoint's `getCustomVendorConsents`; a call landing
after the takeover threw. The IAB's own `ping` tells the two apart: a CMP
answers `cmpLoaded: true` at once, a stub says `false` or only queues it - and
a ping a stub queued is taken back out, so the CMP it waits for does not
replay a call the page never made.

Nothing is stored for it - no `euconsent-v2`, no `IABTCF_` key - because theirs
keeps the string in the cookie below, which is the one being refused. The pair
is deliberate: a vendor that asks the API is told no, and Google's own ad
scripts, which read the cookie rather than any API, are told there is nothing
at all.

**There is no accept resource.** There is nothing a page needs consent for
here that blocking the request would not already have taken away.

**`__uspapi` answers beside it**: `1-Y-` where the browser sends Global
Privacy Control and `1---` otherwise, which is the string their own US flow
would have put up - and which `gpt.js` and `adsbygoogle.js` both ask for.

**The page-facing side is answered too, because that is what a site gates its
content on.** A publisher parks callbacks on `googlefc.callbackQueue`, keyed
`CONSENT_DATA_READY`, `AD_BLOCK_DATA_READY`, `CONSENT_MODE_DATA_READY` and so
on, and their queue runs a key's callbacks once its getters are installed.
This installs the getters and releases those keys, in their order:

| key | getters | answer |
| --- | --- | --- |
| `consentData`, and a bare function | `getConsentStatus`, `getConsentedProviderIds` | `NO_CONSENT`, `[]` |
| `adBlockData` | `getAdBlockerStatus`, `getWhitelistStatus`, `getAllowAdsStatus` | `UNKNOWN`, their own value before detection |
| `consentModeData` | `getGoogleConsentModeValues` | all four types `2`, DENIED in their own mapping |
| `consentApi` | `showRevocationMessage` | does nothing |

The US-state, CCPA and manual-deployment keys stay parked, because their
getters are not here and a callback released into a missing getter trades a
wait for a `TypeError`. The ad-block getters claim nothing either way:
`NO_AD_BLOCKER` or `WHITELISTED` would be defeating detection, which is a list's
job, not a consent resource's. `getConsentStatus` differs from theirs on
purpose - theirs answers `UNKNOWN` - because a refusal is what happened, and a
page that polls until the status settles would spin on `UNKNOWN`. The two
Consent Mode differences are below.

`__tcfapi`'s `displayConsentUi` is not answered. The one page seen calling it,
ringsidenews.com's privacy-settings link, tries `googlefc.showRevocationMessage`
first and the `__tcfapi` command only as a fallback; with this resource the
first is there, so the fallback is never reached.

The queue runs once the body exists rather than at document_start, so a
callback doing DOM work has a document to do it in.

An earlier version left the queue alone, because their small inactive script
does. That was the wrong path to copy: a site that gates content on the queue
is one where Funding Choices is active, and there the callbacks run.

**Not done, deliberately:**

- **Consent Mode is answered where theirs might not be.** Theirs installs
  `getGoogleConsentModeValues` only for a publisher who configured Consent
  Mode, and under one of the two modes answers "not configured" for
  analytics. That configuration came in the blocked response, so here the
  getter is always installed and analytics is denied with the rest. Both
  differences lean towards refusal, and neither can be seen once the response
  is blocked.
- **the loader's markers.** Their script stamps two window properties named
  `btoa(id + "loader_js")` and `btoa(id + "cached_js")`. On this path the id
  is the empty string, so the names are `bG9hZGVyX2pz` and `Y2FjaGVkX2pz` -
  but only their own loader reads them, and it is served from the host this
  resource stands in for, so it never runs.
- **the adblock side.** Nothing here reports a blocker, counts one, or helps
  anything else do so.
