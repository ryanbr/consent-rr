# TrustArc

Part of [consent-rr](../README.md).

A site loads TrustArc's notice for its own domain, hard-coded or from a tag
manager:

```html
<script src="https://consent.trustarc.com/notice?domain=<domain>&c=teconsent&js=nj&noticeType=bb&text=true&gtm=1&pcookie"></script>
```

Their CCM Pro names the tenant by its consent manager ID in the path
instead:

```html
<script src="https://consent.trustarc.com/v2/notice/<cmId>"></script>
```

The ID may be the domain (mindbodyonline-business.com's is) or an opaque
one. The v2 answer is a smaller bundle (20 KB to the classic 68 KB) for the
same consent manager. It loads the same `asset/notice.js` and reads and
writes the same record. In Chrome, mindbody's v2 notice, from a local copy
switched to opt-in, wrote the same five cookies on Reject All as the classic
one. It skipped `optout_domains_pc`. Given this resource's record, it showed
no banner on the next page.

Their server answers it per visitor location. Depending on where the visitor
is, it serves an opt-in notice (`behavior: "expressed"`), an opt-out one
(`"implied"`), or a stub for a region the tenant hasn't set up. The answer
carries the tenant's configuration (`truste.eu.bindMap`) and their code, and
loads `consent.trustarc.com/asset/notice.js/v/<build>` and their consent
manager. Their parameters come in any order, and `domain=` is the tenant, not
always the site: gamestop.com loads gamestopus.com's notice.

The filter redirects `||consent.trustarc.com/notice$script`,
`||consent.trustarc.com/v2/notice/$script` and the older host's
`||consent.truste.com/notice$script` to `trustarc-reject.js`, so nothing of
theirs is fetched. The older host serves the same notice, byte for byte
(capgemini.com's and napier.ac.uk's, compared), and capgemini's own loader
falls back to it; its `/v2/notice/` answers nothing - 503, re-checked on the
24th, so the missing fourth rule has nothing to match. The live `/v2/notice/`
on the current host checks the region as well as the referrer, and refuses a
visitor outside the tenant's: with `lumentum.com` as `Referer` it answered
`//TA Exception: Notice Exception: Referer: https://www.lumentum.com/en,
Region: oc, Country: nz , State: null is invalid for this domain.` So a
tenant's own notice is a comment, and no CMP at all, outside the regions it is
set up for - worth knowing before reading a fetch of it as a failure. The
tenant this resource names is the tag's `domain=`, or a v2 ID that is a
domain.
`form-renderer.trustarc.com/browser/client.js` is their data-subject request
form renderer, not a consent banner, so it is left to the block lists.

## How it was read

Their real notice was run in headless Chrome, driven over the DevTools
protocol, from local copies of two live tenants' notices:

- mindbodyonline-business.com's, edited to its opt-in behaviour, with the
  consent manager modal and Reject All;
- gamestopus.com's, an opt-out notice with the black bar and Opt-Out, on the
  page `www.gamestop.com`.

Their asset files and the tenant's category list (`/cm/<domain>/...`) were let
through. Their consent log (`/consent/log`) and analytics beacons were failed,
never sent. Each was clicked, the next page loaded, and their API asked; then
this resource ran on the first page and their real notice on the next.

To run it again, fetch the notice into a scratch directory, never into the
repo. The notice embeds the visitor's country, region and IP as their server
saw them, so remove those before it is shared, and don't send a forged
location to their category list. Serve the page and the notice from request
interception. The opt-out banner needs `<div id="consent_blackbar">` on the
page. The consent manager's buttons are in a shadow root under
`[id^=pop-frame]`.

## Their record

Both tenants' refusals wrote the same cookies:

| Cookie | Value |
| --- | --- |
| `notice_preferences` | `0:` - the lowest level, required only |
| `notice_gdpr_prefs` | `0:` - the categories, required only |
| `cmapi_cookie_privacy` | `permit 1 required` |
| `cmapi_gtm_bl` | `ga-ms-ua-ta-asp-bzi-sp-awct-cts-csm-img-flc-fls-mpm-mpr-m6d-tc-tdc`, their tag manager blocklist |
| `TAconsentID` | a fresh UUID |
| `optout_domains_pc` | empty; only the opt-in consent manager wrote it |

Each lasts 365 days, with `Path=/`, `SameSite=Lax`, and `Secure` on https.
The domain is chosen as theirs chooses it:

- normally, `.` plus the hostname without `www.`;
- when the tag carries `pcookie`, the top domain the browser lets a cookie be
  set on, found the way theirs finds it, with a throwaway `_gd<time>` cookie;
- on an IP or localhost, the host alone.

The `domain=` parameter plays no part: on www.gamestop.com theirs wrote
`.gamestop.com`, and so does this.

On a v2 tag, `pcookie` is a setting TrustArc fills in on their server (the
`{Pcookie}` token in the bundle), not a URL parameter. This resource can't
see it. On a v2 tag without `?pcookie` in its URL, it writes to the host
without `www.`, as mindbody's v2 notice (with the setting unset) does. Where
a tenant has it on, the two differ only on a subdomain page, and this
resource writes the record again on every page anyway.

Each cookie but `optout_domains_pc` is mirrored in localStorage as
`truste.eu.cookie.<name>` = `{"name","value","path":"/","expires":<ms>}`.

This resource writes all of that. It keeps a `TAconsentID` already stored, and
removes an earlier choice at any level of the host before writing. Their real
notice, given this record on the next page, showed no banner on either tenant
and answered `getConsentDecision` with 1, asserted.

`notice_behavior` and `TAsessionID` are theirs to set: one is the server's
behaviour for the region, and the other is per session. Neither is written
here.

## Their API

`truste.cma` and `window.PrivacyManagerAPI` are one object. A `window.truste` the page set up first is kept, if it is a plain object (1.0.5): an element with `id="truste"` is a window property too, and two of them a collection.
`callApi(action, self, domain, authority, type)` after their refusal answers:

| Call | Answer |
| --- | --- |
| `getConsent`, no type | `{source: "asserted", consent: "denied", origin: <host>}` |
| `getConsent`, `required` or `1` | `approved` |
| `getConsent`, `functional`, `advertising`, `2`, `3` | `denied` |
| `getConsentDecision` | `{consentDecision: 1, source: "asserted"}` |
| `getGDPRConsentDecision` | `{consentDecision: [1], source: "asserted"}` |

This resource answers the same. Their notice also accepts the tenant's own
category names as types, which it learns from the category list. This
resource never fetches that list, so a name that reads as the required one
(`Essential`, `Necessary`, ...) is approved and any other is denied. Theirs
answers an unknown type with an error. `getConsentCategories` answers
`no categories`, as theirs does before the list arrives.

The same `getConsent` is answered to a postMessage of
`{"PrivacyManagerAPI": {action, timestamp, self, type}}`. This resource reads
it as theirs does (asset/notice.js), and answered as theirs did in Chrome:

- **What counts as a request.** A JSON string or the object itself. One
  carrying `capabilities` or an `error` is taken for an answer and ignored.
- **Where the answer goes.** Only to `event.source`, at its origin (`*` where
  that is `null`), as a JSON string. The answer is the request with `source`,
  `consent`, `cmId`/`domain` and `capabilities` added. `cmId` and `domain` are
  the requested domain, or the asker's origin host, with a dot in front.
- **Requests it can't serve.**
  - With no `timestamp` or `action`, the answer is
    `API Object missing required fields`.
  - From an empty or `null` origin, it is
    `Call is malformed and missing information`.
  - With no `self`, it is the same identify-yourself error as theirs.
- **Other actions.** `getConsentDecision` is answered with
  `consentDecision: null`, as theirs does by message. Anything else gets
  `Call is not available`.

Theirs also checks a caller's authority before answering for another
domain. This resource answers denied either way.

`truste.util.readCookie(name)` returns a cookie's value, or null, as theirs
does. Google's consent mode snippet for TrustArc (CCM Pro, in their Tag
Manager setup guide) polls every 100 ms until `window.truste` exists. It then
calls `callApi("getGDPRConsentDecision", ...)` and
`truste.util.readCookie("notice_behavior")`, and only after both stops
polling. Without `readCookie`, it threw every 100 ms and never sent a default.
With it, given this record, it sends one default: `security_storage`
granted, the rest denied. `notice_behavior` itself is their server's
behaviour for the visitor's region, so it is not written here, and the
snippet takes a null for it.

`truste.eu.clickListener`, which a site's "Cookie Preferences" link calls, is
a no-op: there is no consent manager to open.

## Their events

On a returning visit theirs sends, at `document.body`, bubbling:

- `truste-cookie`, detail `"0"`;
- `trustarc-ccm-ready`, detail
  `{event, timestamp, consent: {ta_category_1: true, ta_category_2: false, ...}, consentModel: "opt-out"}`.

This resource sends both when the document is parsed, with three categories.
The count is the tenant's: gamestopus has two. Their data layer gets nothing
on a returning visit, and nothing here pushes to it either. Their tag manager
integration reads `cmapi_gtm_bl`.

## Their auto-blocker

Some tenants also run TrustArc's auto-blocker, a separate pair of tags that
their setup puts before the notice:

- `consent.trustarc.com/v2/autoblockasset/core.min.js`, the engine;
- `consent.trustarc.com/v2/autoblock?cmId=<tenant>`, the tenant's config and
  category lists. It answers only with the site as Referer.

An older form of the same pair is
`consent.trustarc.com/autoblockasset/core.min.<build>.js?domain=<domain>`
and `/autoblockoptout?domain=<domain>`. TrustArc's own site and capgemini.com
use it. For capgemini it served the same engine as the v2 form, version
1adb0fe byte for byte, and `autoblockoptout` is the same config wrapper.

Neither is redirected. gamestopus.com's notice has `autoblock: true`, and the
two files were read for that tenant.

It holds scripts, iframes and images by host, from the tenant's category
lists. It needs nothing from the notice to start. When it starts, it takes the
consented categories from `notice_gdpr_prefs`. A tenant's GPC or DNT settings
can narrow that set. It lets through every host listed under a category in
that set, or under category "0" (required), and holds every other listed host.
A host in both a required and another category is let through. An unlisted
host is held only in strict mode. A host is looked up by exact key, so
wildcard entries in a tenant's lists (gamestop's `*.akamaihd.net`) match
nothing.

Their notice calls `trustarc.ccm.cab.submitConsent()` at DOMContentLoaded,
which runs the same decision again. This resource doesn't call it, for these
reasons:

- **After the first page:** this record (`0:`) holds what their own Opt-Out
  holds.
- **On the first page:** the blocker starts before this record exists. With
  gamestop's config (`enableAutoBlockOnConsent` off, strict mode off, no
  default levels), no consent at all already lets through only the required
  hosts. A tenant with `enableAutoBlockOnConsent` on would let everything
  through on that first page until consent arrives. None has been seen yet,
  and uBO's lists still block the trackers.

On gamestop, a refusal keeps `challenges.cloudflare.com`, Forter, Stripe,
PayPal and `www.google.com`/`www.gstatic.com`, which are all in its required
category. It holds "Personalize My Ads": `*.akamaihd.net`,
`ds-aksb-a.akamaihd.net` and the Google Analytics hosts among them. A visitor
who clicks their Opt-Out gets the same.

### Captchas are let go

Under a refusal, theirs holds whatever a tenant filed outside required.
capgemini files `challenges.cloudflare.com` (Turnstile), `www.google.com` and
`www.gstatic.com` (reCAPTCHA's hosts), and `login.microsoftonline.com` as
"Functional Cookies". Their blocker also holds those with no decision at all.
With their banner, a visitor can accept. With this resource there is none,
so a form behind a captcha could never be sent.

So, as the Termly, tarteaucitron and Usercentrics resources do, a held tag
whose url reads `captcha` or `turnstile` in its host or path, any case, is
let go: reCAPTCHA, hCaptcha, Turnstile and the rest. Its query is not read. Only a web address counts (1.0.4): `javascript:x//captcha` names one in its path, and a visitor's post can carry it.
The rule is by url, not by host, because releasing `www.google.com` would
also release the Maps embeds a refusal holds. The Microsoft login host is not
a captcha and stays held, as their own refusal holds it.

It runs only where their engine is on the page (`trustarc.ccm.cab`), and
works in two places, both through their own exemption,
`data-ta-type="ignore"`:

- **What a script makes.** Their `document.createElement` gives each script,
  iframe and image its own `src` setter and `setAttribute`, and holds the
  url there, before the element is anywhere. Turnstile sets its widget's
  `src` that way, then puts the iframe in a closed shadow root, where no
  search of the document reaches. So their `createElement` is wrapped once
  more: a captcha url gets the attribute and goes in through the element's
  prototype setter, which theirs leaves alone. Any other url goes on to
  theirs. This is how reCAPTCHA's iframe and release script, which its
  `api.js` adds, get through.
- **What is in the markup.** Theirs holds it as the parser inserts it. Once
  the document is parsed, and then as nodes arrive, a held script is
  replaced by a copy carrying the attribute, as their own release does. A
  held iframe gets the attribute, `data-ta-blocked="0"`, and its url back.

The result, measured in Chrome on capgemini's own blocker pair, served from
a local copy:

- **Let go:** Turnstile's `api.js` and its widget iframe in a closed shadow
  root; reCAPTCHA's `api.js`, its iframe, its release script and an image;
  an hCaptcha iframe.
- **Still held:** Maps embeds and tiles, made in the markup or by a script,
  and Clarity's scripts.

`submitConsent()`, which their notice calls, is not used. It works by host
and persists nothing.

## Their US Privacy API

Where a tenant has CCPA on, their notice loads `asset/uspapi.js` (crain-
adage.com's does: `enableCCPA` on, `lspa` "N"). Their opt-out then writes a
`usprivacy` cookie that `__uspapi` answers from: version 1, notice given,
opted out, and the tenant's LSPA - `1YYN` for crain. Behind the redirect
neither arrives, and a US ad stack that finds no `__uspapi` reads no opt-out.

Their unprovisioned tenants write one themselves rather than waiting for an
opt-out: `e.feat.unprovisionedCCPA === !0 && (i("uspapi.js"),
c("notice_gdpr_prefs") || truste.util.createCookie("usprivacy", "1---", null,
!1))`, so `uspapi.js` goes in and the string is `1---`, not applicable, until
a decision exists. The guard is the `notice_gdpr_prefs` cookie, which the
record here writes, so theirs would leave that default alone on a page this
has already run on.

This resource puts `__uspapi` up answering `1YYN`. Theirs writes the
opted-out string only where their server says CCPA applies, which depends on
the visitor's location, and this has none to go on. It says opted out
everywhere, which only ever restricts. The Osano resource answers `1---`
(not applicable) for the same lack of a location, so the families differ
here, on purpose.

Their commands are mirrored from `uspapi.js`:

- **`getUSPData`:** `({version: 1, uspString}, true)`; any version but 1
  gets `(null, false)`.
- **`registerDeletion` and `performDeletion`:** the second hands each
  registered callback the parameter when its `platform` is one of theirs
  (`google`, `amazon`, `ios`, `samsung`, `huawei`, `sony`, `lg`), and null
  otherwise.
- **`__uspapi`:** answers true. One already on the page that says so is
  kept, as theirs keeps it.

Framed callers post `{__uspapiCall}` objects through a `__uspapiLocator`
frame and are answered to `*`. A page's own relay is not answered twice (see
`src/shared/lib/relay.js`). The `usprivacy` cookie itself is not written.

## What is not covered

- **IAB TCF.** A tenant with TCF on (`iabGdprApplies`) gets `__tcfapi` from
  their notice. Behind the redirect there is none. Prebid, configured for
  TCF, then cancels the auction ("CMP not found ... Canceling auction as per
  consentManagement config", read in its source, 2026-12): no bidder is
  asked, so none gets data, which is as far as the refusal goes. The page's
  Prebid ads do not run.
- **No reject-unblock.** TrustArc parks nothing in the page's markup the way
  CookieFirst or OneTrust do: their notice has no `text/plain` or `data-src`
  contract. The one thing that holds tags is their auto-blocker (above), and
  releasing it under a refusal would take its `unblockAll()` - an accept in
  all but the stored record. Without a page that breaks under the refusal,
  none is built.
- **Their notice without this resource.** With the filter off, their notice
  reads this record as asserted level 1. Without the tenant's category list in
  localStorage (`optout_domains`), their own answer to `getConsent` with no
  type is `approved`, as it is for any visitor whose storage was cleared
  after a refusal. With this resource in place, it is never asked.
