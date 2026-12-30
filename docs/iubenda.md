# iubenda

Part of [consent-rr](../README.md).

`cdn.iubenda.com/cs/iubenda_cs.js`, which is a 4KB loader: it reads
`_iub.csConfiguration`, installs `window._cmp.pubSub`, sets a few `_iub`
fields and fetches the real thing -

```js
"https://cdn.iubenda.com/cookie_solution/iubenda_cs/1.112.0/core-" + o.lang + ".js"
```

— 450KB of it. Replace the loader and neither arrives.

The same loader sits at a second path, with a build segment after `cs/`:
`cdn.iubenda.com/cs/stable/iubenda_cs.js`, 4088 bytes against 4093. automoto.it
loads that one twice, written protocol-relative, and this doc knew only the
first. Their IAB stubs and safe mode carry the segment too -
`cs/tcf/stable/stub-v2.js`, `cs/gpp/stable/stub.js` and
`cs/tcf/stable/safe-tcf-v2.js` all answer - while `cs/gpp/stable/stub-v2.js`
and `cookie_solution/safemode/stable/iubenda_cs.js` both 404, so it exists
under `cs/`, `cs/tcf/` and `cs/gpp/` and nowhere else. Every rule in
`filters/iubenda.txt` is paired with a wildcard on that segment rather than a
second literal path, the rename being what caught us the first time.

`cs.iubenda.com/sync/<id>.js` is **deliberately not matched**, beside their
auto-blocker and their per-site configuration. The id in the path is not a
tenant: ansa.it and automoto.it are served the same 6293 bytes, byte for byte.
It reads the stored record and writes Google's consent mode from it - against
this resource's refusal, all seven of `analytics_storage`, `ad_storage`,
`functionality_storage`, `personalization_storage`, `security_storage`,
`ad_personalization` and `ad_user_data` go out `denied`, with
`ads_data_redaction` and `url_passthrough` set true; fed an acceptance record
instead it sends the same seven `granted`, so it is reading the record rather
than guessing. Blocking it would leave Google Tag Manager with no consent
default and no redaction flag, which is more permissive than leaving it alone.
Its `uetq` half does the same for Microsoft.

**Their record**, which is what stops the banner coming back, built the way
their own `getConsentObj` builds it and written where theirs is: a cookie named
`_iub_cs-` plus their storage id, URL-encoded because their own converter
encodes a value that looks like JSON for a cookie and leaves it decoded for
`localStorage`.

```json
{"timestamp":"2026-10-06T00:00:00.000Z","version":"1.112.0",
 "purposes":{"1":true,"2":false,"3":false,"4":false,"5":false}}
```

Their five purposes, from their own `per_purpose` table: 1 necessary,
2 functionality, 3 experience, 4 measurement, 5 marketing. Purpose 1 is true in
every mode because their own `storeConsent` forces it, and a tenant without
`perPurposeConsent` gets their simple form, `"consent": false`, instead. The
storage id is `"s" + siteId` where `storage.useSiteId` is on and the
`cookiePolicyId` otherwise, and `storage.type` - per item, with a group default
behind it - picks between the cookie and `localStorage`, read as their core
reads it since 1.0.15: `"cookie"`, `"local_storage"`, or `"all"` for both, in
any case. Where a record already
sits in the other one it is overwritten there too, because with their
`autoSync` on the one left behind would be read back.

Their preference id is **not** minted: `cons.rand` comes from their consent-log
server, and a record without it simply has no preference id, which is a shape
their own `getPreferenceId` handles. An existing one is carried over.

**Their callbacks** fire in the order their own code fires them for a stored
decision, including the two quirks worth copying: `onReady` is called with
`consent.consent` as its argument, and `onConsentRead` falls back to
`onConsentGiven` where consent was given and no `onConsentRead` is defined -
which is how a page's `onConsentGiven` fires on a return visit.

**Google consent mode** is theirs as well, mapping and sender both: `gtag`
where the page has one, their `template` pair at `_iub.gtmDataLayer` and
`_iub.gtmDataLayerV2` where the tenant asked for it, and the data layer their
`googleConsentModeDataLayerName` names otherwise - and that layer is made
where the page has none, as their `Be.start()` makes it:

```js
!0 === this.cs.options.googleConsentMode &&
    (window[name] = window[name] || [])
```

read off `cookie_solution/iubenda_cs/1.112.0/core-en.js`. Until 1.0.25 nothing
was sent on a page without one, which is the usual page at `document_start`;
their core is fetched late enough that a page's own layer is normally there by
the time theirs runs. Anything else already under that name is the page's and
is left alone.

Their two gates are not the same one, which 1.0.25 missed. Their sender pushes
under `if (!1 !== n)`, so an unset `googleConsentMode` still sends - but only
to a layer that is already there, since `start()` makes one under
`!0 === googleConsentMode` and the push is guarded by `void 0 !== t`. So on a
tenant that never asked for consent mode, with no layer on the page, theirs
sends nothing at all. 1.0.25 made one there and sent anyway, which is more than
their script does; 1.0.26 makes it only where the tenant set it true.

| signal | purpose |
| --- | --- |
| `analytics_storage` | 4 |
| `ad_storage`, `ad_personalization`, `ad_user_data` | 5 |
| `functionality_storage`, `security_storage` | 2 |
| `personalization_storage` | 3 |

## Their auto-blocker stays

`cs.iubenda.com/autoblocking/<siteId>.js` is the file parking the trackers: it
rewrites a tag's `src` into `data-suppressedsrc` and marks it
`_iub_cs_activate` before anything runs. **Blocking it would let every tracker
load unparked**, so nothing here touches it, and the reject resource leaves
what it parked exactly where it is.

`iubenda-reject-unblock.js` frees those tags by their own markers, and the pass
runs again as the document arrives because this resource stands in for a script
in `<head>` and the parked tags are below it. Their suppressed reader is
`data-suppressed<attr>` → `suppressed<attr>` → `<attr>`, and their own
activators call it with **`href`** for a link, **`poster`** for a video and
**`data`** for an object as well as `src` - all four are restored, and every
marker comes off the freed node.

Theirs restores `href` on a `<link>` alone. Here it goes back on any freed
tag, but since 1.0.17 only as a web address unless the tag is a `<link>`.
Their class and `data-suppressedhref` both survive DOMPurify's default, so
on a page that lets a visitor post markup, an `<a>` carrying
`javascript:...` would otherwise have become a live link. Relative, `http:`
and `https:` addresses go back as before, and `src` and the rest are
untouched.

**And a parked script is freed only to a url that isn't code** (1.0.21). That
guard was on `restore`, which frees everything in place, and not on the copy a
parked script is freed as - so the same `data-suppressedsrc="javascript:..."`
their activator left parked on an iframe was freed onto a `<script>`. Both
spellings of the attribute are read, and a refusal leaves the tag parked and
uncounted; the pass's own seen set holds it, so it isn't tried again. It
showed up under `-accept` and `-reject-unblock`, which free the category; plain
`-reject` never reached it. **Since 1.0.22 that url has to be a web address**,
or one relative to the page: a `data:` src on a script is code this origin runs.
`restore`, which frees everything else in place, keeps the looser test - their
own activator frees a `data:` image, and that is a real inline image.

Since 1.0.12 the rest of their activator is followed too. Only a script is
rebuilt, and the copy gets the type their blocker kept (`suppressedtype`, then
`data-iub-type`), so a parked module runs as one, and the nonce the element
holds, because a browser empties the attribute once the page is parsed and a
CSP refuses a copy without it. Everything else is freed where it stands: a
`<picture>` with its image and its sources' `srcset`, a video or audio with
the sources and tracks inside it, and an element carrying `suppressedcontent`
with that markup put back inside it. A freed inline snippet runs with
`document.write` caught, as theirs runs it: what it writes goes after it,
where a write left to the browser once the page is parsed opens the document
again and wipes it.

**One at a time, in document order** (1.0.16), as their `activateSnippets`
goes through the list: an external script holds the rest until it loads or
fails, so a library runs before the inline snippet that uses it. Before, every
tag went in at once with `async` turned off, which kept external scripts in
order but let an inline snippet run ahead of a library still loading. The copy
now keeps `async` as the tag had it, as theirs does, and an `onload` the page
wrote on its tag still runs. A `nomodule` tag isn't waited on, because a
browser with modules never fetches it. Theirs waits on more: on a freed iframe
until it loads, a video until its metadata does, and on external scripts a
freed snippet writes. Here only an external script holds the queue.

Not copied: **`data-iub-cs-wait-for`**. Theirs holds a tag carrying it until the
JavaScript expression in it comes out true, polling it with `eval` every 100ms.
That would mean evaluating code from the page's markup inside this resource,
which a CSP without `unsafe-eval` refuses (theirs too), so such a tag is freed
in its turn without the wait.

## The consent wall

Theirs is often run as a wall, and a wall answers to the record rather than to
the tags - freeing the parked scripts does not take it down. `iubenda-accept.js`
is the one for that case: every purpose true in their record, consent mode told
granted, and the IAB string consenting to every vendor id in the list their
loader names (`_iub.GVL3`, 191): 1 to 1682, its highest. The publisher segment
- the site's own purposes - grants only what the tenant's `tcfPublisher` names,
`"consent"` and `"li"`, as their TCF module fills it: by default nothing, so
since 1.0.14 an acceptance no longer grants the site more than theirs would. Their
`_iub.vendorsCountGVL3`, 1250, counts the vendors rather than bounding their
ids; until iubenda 1.0.8 it was taken for the ceiling, and list 179's 1223
left every vendor from 1224 up without consent. It consents on your behalf;
`iubenda-reject.js` is the default everywhere else.

### ansa.it builds its own wall behind theirs

Measured in a browser by `tools/live.mjs`, which loads the page untouched and
then with `filters/iubenda.txt` applied. Our half works: `#iubenda-cs-banner`
is in the untouched load at z299999 and is simply not in the page once
`cdn.iubenda.com/cs/iubenda_cs.js` is answered with `iubenda-reject.js`.

What stays is ANSA's own, and it is a full wall: the "Consentless" subscription
at EUR 16,99/yr on one side, "ALTRI ABBONAMENTI" on the other, and "ACCETTA I
COOKIE E CONTINUA" below. The same markup sits **inside** `#iubenda-cs-banner`
in the untouched load, so ANSA renders the offer and iubenda's banner was only
hosting it - which is why removing the host leaves the content standing, in a
plain `div` at z9999.

So this is not a gap in the resource. Taking down a publisher's own
consent-or-pay markup is a different job from standing in for a CMP, and
nothing here claims to do it: there is no tenant-specific cosmetic rule in
`filters/iubenda.txt` and adding one would start a list this repo does not
keep. The case is marked `known` in `tools/live.json` so the run stays honest
without the finding costing an exit code.

## The IAB layer

Installed only where their tenant sets `"enableTcf": true`, and every constant
read off something of theirs: cmp id **123** from the IAB's published list
(their own bundle reads `_iub.IUBENDA_CMP_ID`, which arrives with the per-tenant
configuration) - or, since 1.0.11, the tenant's own `cmpId.tcf` where it sets
one, as their TCF module (`cs/tcf/versions/tcf-v2-0.31.16.js`) puts it first -
cmp version **398** (397 until their 0.31.16), that module's own default behind the tenant's
`cmpVersion.tcf` (1.0.13; until then 1, which no iubenda page writes), vendor
list **191** from their
loader's `_iub.GVL3`, policy version **5** from their own TCF module, publisher
country `AA` because `tcfPublisherCC` is per tenant. The cookie goes under the
name their `preferenceCookie.tcfV2Name` gives it, read as their core reads it
(1.0.11): trimmed, every `%{cookie_policy_id}` in it the tenant's id, and
`euconsent-v2` where it is blank - so a stored acceptance cannot outlive the
refusal.

Their own `cs/tcf/stub-v2.js` and `cs/gpp/stub.js` are dropped by the list: each
installs a window-level API that queues every call until their core arrives, and
a stub that loads *after* this resource would overwrite a working `__tcfapi`
with one that answers nothing. Their safe mode, `cs/tcf/safe-tcf-v2.js`, is
redirected to the resource instead (1.0.11): it answers `__tcfapi` straight
from a stored string - an earlier acceptance included - before their core
arrives, and a page loads it after its configuration and ahead of the loader.
The resource lands there first, and the loader's redirect finds it installed.

## It waits for their configuration

Their loader reads `_iub.csConfiguration` synchronously and cannot work without
it, so a page always sets it above their script tag - which is where a redirect
lands. A scriptlet runs earlier than that, at document_start, before the page
has run anything. Measured before this waited: a record named `_iub_cs-` with no
tenant id, in their simple form on a per-purpose tenant, and not one of the
page's callbacks fired. Nothing is written until the configuration exists, and
an empty configuration object is not the same thing as none.

Injected twice - the network rule and the scriptlet both landing - it installs
once: the marker is the guard, and without it the page's own callbacks fired
twice and the consent-mode signals went out twice.

## Deliberate gaps

- **`__gpp` and `usprivacy`.** Their US flow writes `_iub_cs-uspr` and
  `usprivacy` and answers `__gpp` through a module of its own. Nothing here
  writes or answers either, so a US page gets the refusal above and no US
  signal.
- **Their CCPA opt-out.** `isCcpaAcknowledged` and `isCcpaOptedOut` answer
  false, which is their own default for a visitor who was never asked.
- **Global Privacy Control.** Their own `getPreferences` applies a GPC signal to
  the US purposes `s`, `sh` and `adv`. A refusal here is already stronger than
  that, and accept is an explicit choice that overrides it.
- **Their consent database.** `cdn.iubenda.com/cons/iubenda_cons.js` loads
  a core that, with the page's api key, catches a form's submit, posts the
  subject, preferences and legal notices to consent.iubenda.com, and then
  lets the form go. It never reads the banner's state, so it logs no cookie
  refusal, this one included; blocking it is a privacy list's call, not this
  resource's. `cookie_solution/empty.html` is the blank page their blocker
  puts in a parked iframe until consent.
- **A granting additional-consent string.** It would need the tenant's own
  Google vendor list, which is not on the page. The refusal carries `2~~dv`, the
  shape their `gacVersion` 2 gives for consenting to nothing.
