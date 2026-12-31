# CookieYes

Part of [consent-rr](../README.md).

```
||cdn-cookieyes.com/client_data/*/script.js$script,redirect=cookieyes-reject.js
||cdn-cookieyes.com/client_data/*/banner.js$script,redirect=cookieyes-reject.js
```

**One file is the whole install.** `client_data/<id>/script.js` carries the IAB
TCF stub, their auto-blocker, the tenant's configuration *and* the request for
`banner.js` - so replacing it means `banner.js` is never asked for either, and
neither is `common/iab-gvl-v3.json`, the global vendor list they ship, which is
**917 KB** a visitor stops fetching.

**It is domain-locked**, which is worth knowing before testing one: the
registered domain is inlined in the file and compared to `location.hostname` by
suffix, and a mismatch *throws*:

```js
const e = { registeredDomain: "www.fontsquirrel.com",
            currentDomain: window.location.hostname };
...
throw new Error("Looks like your website URL has changed...")
```

So a tenant's loader booted anywhere else does nothing at all. Nothing in the
resource checks a domain.

**Measured on two tenants** - fontsquirrel.com and domaintools.com - which
agree on six categories and their `isNecessary` flags, the cookie shape and
pair order, the minted `consentid`, the log beacon, and `script.js` requesting
nothing but `banner.js`. They differ in two ways worth knowing: `_rootDomain` is
a full host on one and **empty** on the other, so their own cookie is host-only
there; and one carries the IAB TCF stub while the other carries neither, so
whether a tenant is IAB-enabled is configuration inside the replaced file. The
refusal installs the IAB layer either way - a vendor that asks is told no, which
is never weaker than no answer, and a page that waits gets an answer rather than
stalling. The console line reports it as `tcf=refused`.

A newer deployment **splits the configuration out** into
`client_data/<id>/<random>.json`, the banner targeting rules, and
`client_data/<id>/config/<banner>.json`, the banner itself. Both are fetched by
`banner.js`, not by `script.js`, so replacing the loader still takes all of it
and there is nothing extra to match. Measured again on domaintools.com in
December 2026: `script.js` and `banner.js` are about 26 KB each.

**Their helpers hang off `window.cookieyes`.** `script.js` opens with
`window.cookieyes = window.cookieyes || {}` and puts `_ckyStore`,
`_ckyGetFromStore`, `_ckySetInStore`, `_ckyGetCookieMap` and the rest there,
with the record itself in a `Map`, `_ckyConsentStore`. The resource puts them
there in the same shapes, and on the window as well. Their install tag is
`<script id="cookieyes">`, which makes `window.cookieyes` that script element -
their file hangs everything on it, and so does this.

**Their record** is one cookie of comma-separated pairs, measured on a first
visit:

```
cookieyes-consent=consentid:c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFNZlZVcGV3Y2c,
                  consent:,action:,necessary:,functional:,analytics:,
                  performance:,advertisement:,other:
```

**The categories are a tenant's own.** Four more tenants checked in December
2026 - domaintools.com, fontspace.com, prezi.com and zamzar.com - carry six,
six, four and two: prezi.com has `necessary`, `functional`, `analytics` and
`advertisement`, with `functional` defaulting to yes, and zamzar.com only
`necessary` and `analytics`. The list is in the file being replaced, so the
refusal writes the six the first tenants carry, every one but `necessary` as
`no`. A tenant with fewer gets a category or two it never asks about, each a
refusal; readers look categories up by name. One that defaults to yes makes no
difference: their own reject-all writes `no` for it too.

Six categories - `necessary`, `functional`, `analytics`, `performance`,
`advertisement`, `other` - each `yes` or `no`, with `consent` the decision and
`action` whether the visitor answered. The refusal written here is `necessary`
yes and the other five no, `consent:no`, `action:yes`, so nothing re-prompts.

**The `consentid` is not minted.** Theirs is 32 random characters from
`_ckyRandomString`; an id invented here would be an id this repo created and
then handed to a page's analytics. One already in the cookie is kept, and
otherwise it stays empty - which `getCkyConsent()` reports as `""`. A stored
one is kept only in their form, base64 (1.3.15): it goes back into the cookie
as read, and a `;` in it ended the value before the refusal. The WordPress
builds keep any stored id that leaves the record whole - no `;`, `,` or
control character - because theirs is read the same way.

**Their events go to the document**, through a single dispatcher:

```js
function C(e, t) {
    const n = new CustomEvent(e, {detail: t});
    document.dispatchEvent(n);
}
```

`cookieyes_banner_load` carries `getCkyConsent()`, and
`cookieyes_consent_update` carries `{ accepted: [slug], rejected: [slug] }`.
**They wait, as theirs do**: `banner.js` does its work at `DOMContentLoaded`,
or at once where the document has already parsed, and fires only after its
configuration has come down - so a page's listener in the body, or one attached
in its own ready handler, is in time. These fire a task after
`DOMContentLoaded`; fired at document_start they would reach nobody.

**The update is for a choice, not for every load.** Their `banner.js` (read on
a live tenant, December 2026) fires `cookieyes_consent_update` at load only
where no `action` is stored - a first visit, carrying the default state - and
otherwise only when the visitor chooses; a returning visitor gets the tags
told and `cookieyes_banner_load`, nothing else. Their WordPress plugin is the
same, from `_ckySetInitialState`. So these fire it at load only where no
decision was stored before they ran, and `performBannerAction` still fires it.
Until cookieyes 1.3.2 it went out on every page, so a site that reloads on it
to apply a new decision reloaded on every page.

**Google consent mode and Microsoft UET are told**, as their `banner.js` tells
them on every load: where `window[ckySettings.dataLayerName || "dataLayer"]` is
an array,

```js
gtag("consent", "update", { ad_storage, ad_user_data, ad_personalization,
    analytics_storage, functionality_storage, personalization_storage,
    security_storage: "granted" });
dataLayer.push({ event: "cookie_consent_update" });
uetq.push("consent", "update", { ad_storage });
```

Each value comes off the record, so every one is `denied` but
`security_storage`, in both modes - `reject-unblock` tells the page's own
scripts yes, but what goes to Google and Microsoft is the refusal, as the IAB
answer is. Their `set developer_id` is left out: it is CookieYes's own Google
partner id. The console line counts these as `tags=`.

**Both are a tenant's own setting**, compiled into its `banner.js` or left out.
Of 16 tenants with a banner, 14 push consent mode and 5 tell UET
(with Clarity's `consentv2`, which theirs sends only on a click);
factorydirectcraft.com tells UET and not consent mode, and rotowire.com
neither. Which a tenant has cannot be seen from outside, so both are told on
every page - where the tenant never had one, that is a denied update nothing
reads.

**Two stubs are served at the same URL** in place of their loader: about 15 KB
of browser polyfills ending in

```js
console.log("Pageview limit exceeded: Banner disabled")  // over the plan's quota
console.log("Banner disabled")                           // switched off by the owner
```

Neither has a banner, a blocker, a record or a request for `banner.js`, so the
page has no CMP at all. The rule still takes it, and there the resource does
more than theirs - the refusal is stored and answered, as on a tenant without
their IAB build - because a stored no is never weaker than no answer.
`getCkyConsent()`, `performBannerAction()` and `revisitCkyConsent()` all answer,
and a page cannot argue a refused category into a yes through any of them.

**The IAB layer refuses as cmpId 401** - CookieYes Limited, from the IAB's own
published list - with `gdprApplies: true` and a string that grants nothing in
any set it carries. The vendor list version it reports, **191** with policy
version 5, is read off the vendor list *their own file ships*, not a third
party's copy: `common/iab-gvl-v3.json`, which their `banner.js` loads as its
latest. It said 179 when first read, 189 on 11 December; 1.3.13 follows it to
190 on 17 December, and 1.3.14 to 191 - read straight from that file of
theirs on 29 December 2026, which says list 191, policy 5, spec 3, lastUpdated
2026-12-24 and 1250 vendors, so this one is confirmed against their own copy
rather than assumed from the IAB's. The refusal names no vendor, so the version
is informational - but it is the one value in the string tied to their file.

**Their IAB build keeps its TC string in a cookie of its own**, `euconsent` -
not `euconsent-v2` - as the string, a comma, and their encoding of Google's
additional-consent string, which their `script.js` reads back on the next
visit. Measured on three IAB tenants: fontspace.com, galeriasavaria.hu and
rotowire.com. Where one is already there, it holds whatever the visitor chose
before - possibly acceptance, beside a `__tcfapi` that now refuses - so it is
**rewritten to the refusal**, `<TC string>,`, the way theirs stores one, in
every scope `cookieyes-consent` is written to. Where there is none, none is
made: a tenant without their IAB build never writes it. The console line says
`euconsent=rewritten` or `euconsent=none`.

## CCPA, GPC and DNT

Measured on both tenants' `banner.js`, because the record has to mean the right
thing under either law. Their default state is:

```js
_ckySetInStore("consent", activeLaw === "ccpa" && shouldFollowGPC ? "yes" : "no");
for (const cat of _ckyStore._categories) {
    let s = "yes";
    if ( (activeLaw === "gdpr" && !cat.isNecessary && !cat.defaultConsent.gdpr)
      || (activeLaw === "ccpa" && optedOut && !cat.defaultConsent.ccpa) ) { s = "no"; }
    _ckySetInStore(cat.slug, s);
}
```

Under GDPR a category is `no` unless it is necessary - which is exactly the
record written here, so their own default confirms it. **Under CCPA the
categories start as `yes` and the consent token inverts**: `"yes"` there means
the visitor *opted out*, which is why their opt-out checkbox is pre-checked when
consent is `yes` or GPC is set.

So the consent token is the one ambiguous field, and **every category being
`no` is not ambiguous at all** - it reads as refused under either law. The
resource reports `activeLaw: gdpr`, under which its own token is the protective
one and the whole record is consistent; the tenant's real law is in the file
being replaced, and claiming `ccpa` would mean writing a `yes` that a GDPR
reader takes as consent.

**GPC is read and reported.** Their `script.js` seeds
`_ckyStore._gpcStatus = !!navigator.globalPrivacyControl` and their `banner.js`
computes `shouldFollowGPC = respectGPC && _gpcStatus`, where `respectGPC` is a
tenant's setting. Both fields are kept, with `respectGPC` true - the
privacy-forward of the two values it can take - and the console line says
whether the browser sent one. Nothing about the refusal changes with it: a
refusal already says what GPC asks for.

**Their DNT check cannot fire, and this does not copy it.** Their un-parking
routine opens with

```js
if (1 === navigator.doNotTrack) return;
```

a strict comparison against a *number* where the DOM gives the string `"1"`, so
the guard never holds and DNT reaches nothing. The intent is plain - do not free
parked tags for a visitor who asked not to be tracked - and `reject` frees
nothing anyway, so the intent is met without reproducing dead code.

There is **no `__uspapi`, no `__gpp` and no `us_privacy` string** anywhere in
either tenant's files: their CCPA support is their own cookie and their own
opt-out UI, so the resource puts none of those up either.

**Their blocker is in the file being replaced**, and that is a trade worth
stating plainly. `script.js` patches `document.createElement` so a script whose
`src` matches their provider list has its `type` flipped to
`javascript/blocked`, and `_ckyIsCategoryToBeBlocked` treats an *empty* store as
blocked for every non-necessary category - their default-deny. With the file
replaced that machinery is gone and uBlock Origin is what blocks. What their
WordPress plugin parked in the markup - `type="text/plain"` with
`data-cookieyes="cookieyes-analytics"` - stays parked under `reject`, because
nothing turns it back on.

`cookieyes-reject-unblock.js` is for a site that withholds something until a
category is on: the same stored refusal and the same IAB refusal, while the
page's own scripts are told every category is on and their parked tags are let
go. Only what *they* parked - their attribute, or the `javascript/blocked` type
their own blocker writes - is freed; a bare `type="text/plain"` script might be
a template's or another CMP's, and freeing one on a guess would be this resource
running code nobody asked it to. A parked node is replaced by a copy rather
than retyped, because a type alone does not run a script already in the
document, which is why their own un-parking inserts one too.

**Scripts only, and that is not an omission.** An iframe is never parked in the
markup: their blocker handles one at runtime by inserting a sized
`video-placeholder` div - with the YouTube thumbnail where the `src` is a
YouTube URL - and takes the iframe out, keeping it in `_backupNodes`. Neither
`data-src` nor any `data-cky-src` appears anywhere in their files. With their
script replaced that blocker never runs, so an iframe is simply an iframe and
uBlock Origin decides what it may fetch; there is nothing moved aside to put
back.

**An untyped tag of theirs is left alone** (1.3.8). A `data-cookieyes` script
with no `type` ran when the parser met it - nothing of theirs was there to take
it out - so `reject-unblock` frees only the `text/plain` and
`javascript/blocked` ones. Until 1.3.8 it copied an untyped one in again, which
ran it twice.

**A `data:` or `javascript:` source stays parked** (1.3.15). `reject-unblock`
leaves a parked script whose `src` is one of those: on a script a `data:` url
is code the page's own origin runs.

**Behind a `script.js` of theirs that got through** (1.3.8). This also answers
for their `banner.js`, so it can run after their own `script.js` - another
list's exception, a first-party proxy. Their blocker's `document.createElement`
calls `_ckyCreateElementBackup` on their object each time; that stays the real
`createElement`. Until 1.3.8 it was a no-op there, and every `createElement` on
the page threw.

**`getTCData` says `enableAdvertiserConsentMode: true`** (1.3.8), which their
IAB build adds to that command and no other.

**The record is written in every scope a stored yes could be in.** Theirs goes
out with `domain=_ckyStore._rootDomain`, which is per-tenant configuration
*inside* the file being replaced, and the two readers disagree on which
duplicate wins - their own `_ckyGetCookieMap` assigns over its map as it goes,
so the last wins, where a first-match read takes the first. A refusal written
to one scope only could therefore be shadowed by an acceptance in another, so
it is written host-only and on each domain above, with their own attributes:
their expiry, `SameSite=Strict` unless a tenant turned iframe support on, and
`secure` - which theirs adds even on `http`, where the browser then drops the
cookie and no decision is recorded at all.

**Not done, deliberately:**

- **no banner**, and their placeholder markup is left as the page wrote it.
- **no log.** Theirs sends a `sendBeacon` to `log.cookieyes.com/api/v1/log` on
  load, *before any decision*, carrying a consent session id and the banner id.
  It is a page view reported to a third party, and it is most of the reason to
  replace the file.
- **no cookie purge.** Theirs deletes the cookies it lists per category - `_ga`,
  `lidc`, `demdex` and the rest - but that list is per tenant and inlined in the
  replaced file, so it cannot be known from outside. uBlock Origin blocks the
  requests that would set them in the first place.
