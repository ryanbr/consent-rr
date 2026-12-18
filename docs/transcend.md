# Transcend

Part of [consent-rr](../README.md).

```
||transcend-cdn.com/cm*/*/ui.js$script,redirect=transcend-reject.js
||transcend-cdn.com/cm*/*/uiV2.js$script,redirect=transcend-reject.js
```

**Replace the banner, not the engine.** Transcend ships in two halves, and the
page loads the engine first: `airgap.js` is the init script, and it carries the
tenant's whole configuration - the purposes, the cookie-to-purpose table, the
allowed hosts - and blocks requests and cookies itself, by consent. `ui.js` is
the banner, 390 kB of Preact, which airgap fetches on every page unless a site
turns that off - its boot ends `r && !ed && !NR && !yd() && lC(r)`, with `r`
the banner's url - not only when it is about to prompt.

So this stands in for `ui.js`: nothing is rendered, and the refusal is recorded
through airgap's own API, which leaves the engine in place as the thing
enforcing it.

```js
airgap.ready(ag => {
    const purposes = ag.getConsent().purposes;   // the tenant's own names
    …                                            // every one of them false
    ag.setConsent(null, refused, { confirmed: true, prompted: true, timestamp });
});
```

The purpose names never have to be known: `getConsent()` hands them over,
including their tri-state `"Auto"`, which becomes an explicit no. Eight tenants
sampled - Costco, Airtable, Mayo Clinic and five others - have between four and
seven purposes, and barely any two sets are the same; Airtable's include
`Marketing`, `Sales` and `EnrichmentConsent`, and others add `Video`,
`GcmAdvanced`, `BrowserCookies` or `AdvertisingSaleOfInfo`. The resource was run against all eight and refuses every purpose
of each.

**How the decision is authorised** is their `requireAuth` option, and not one
of the eight sets it. So the auth is their own load branch:

```js
Bp = e => isTrusted(e) && e.type === "load" && e.timeStamp <= <init time>
```

a trusted `load` event, which every page fires - their path for a decision
nobody clicked. That is waited for rather than guessed at, and the refusal
lands on the current page. Where a tenant does set `requireAuth: "off"`, `null`
is proof enough and no waiting is needed; asking `loadOptions` first keeps their
own *Authorization proof is untrusted* out of the console everywhere else.

Because airgap fetches `ui.js` on every page, this runs on every page: a
visitor with nothing recorded has the refusal recorded, and one who already
has it has the same refusal recorded again, unchanged but for its timestamp.

**Their banner's API is stood in for too** (1.5.6). `ui.js` is what installs
`self.transcend` - `showConsentManager`, `ready(cb)`, `doNotSell` and the rest
- and airgap leaves only a placeholder that queues. Replacing the banner left
a page's `transcend.ready(cb)` never called, and the promises airgap's own
`showConsentManager()`, `doNotSell()` and the like return never settled, since
airgap answers them through `transcend.ready`; under a rule that takes
`airgap.js` too there was no `transcend` at all, and a footer link's
`transcend.showConsentManager()` threw. Served in place of a file, this now
installs their API over their placeholder, keeping what their prelude put
there (`country`, `countryRegion`, `xdi`):

| | |
| --- | --- |
| `ready(cb)` | calls back at once with the API, as uiV2's does; the queued callbacks run in order, each awaited, as uiV2 drains them |
| `show`/`hide`/`toggle`/`autoShowConsentManager`, `doNotSell`, `optOutNotice` | resolve, and show nothing |
| `setActiveLocale`, `setPrivacyPolicy`, `setSecondaryPolicy`, `setUiVariables` | resolve |
| `setAuth`, `setConfig`, `getVariant` | nothing |
| `getViewState()` | `'Hidden'`, and `viewStates` a `Set` of that alone |
| `getActiveLocale()` | `'en'` |
| `getPolicies()`, `getUiVariables()` | `[]` and `{}` |
| `addEventListener`, `removeEventListener`, `dispatchEvent` | taken and never fired: nothing here has an event to fire |

As a scriptlet it is left alone - their real banner may still arrive, and
then `transcend` is theirs. Where a site's filters carry both installs, the
scriptlet runs first and records the refusal, and the copy served for their
banner then puts up this API and nothing else - one refusal, one line. How it went is on the marker,
`airgap.consentRR.banner`: `off`, or `ready+<callbacks drained>`.

Two names and two paths, because their builds differ. An older one points at
one UI for the whole tenant, `ui: "/cm/<id>/ui.js"`; a newer one names it per
regime and under a different prefix - Airtable's is
`[{"url":"uiV2.js","kind":"ui"}]` served from `/cm-test/`. The engine and the
API are the same in both, so the resource is too; only the filename and the
path move, and a test checks the rules against a real url of each kind.

**A third file, and the wildcard reaches it on purpose.** A tenant with the IAB
layer on serves a second banner at `/cm/<id>/tcf/ui.js`, and because `*` spans a
path separator the rules above match that one too. It is the file that owns the
TCF record, declaring the keys itself -

```js
var Xr = "tcmTcf", zt = "tcmTcfMP";
```

- and its own modal copy names the whole store set: *"saved in local storage
entries called tcmConsent and tcmTcf for websites as well as
Transcend_Consent_Data and IABTCF_TCString for mobile apps. They may also be
stored in a cookie called tcm."* Replacing it means no TCF banner, no
`__tcfapi` and no `tcmTcf`, which leaves a TCF vendor with no consent signal
rather than a fabricated one - the same reason a TC string is not invented
anywhere here. Leaving it alone instead would put their real TCF modal back in
front of the visitor, which is what the resource exists to avoid. For a tenant
where that trade is the wrong way round, add
`@@||transcend-cdn.com/cm*/*/tcf/ui.js$script`; an `@@` exception beats a plain
`$redirect`.

**One store is not the resource's business, and reads like a failure.**
`tcmQuarantine` holds the requests and cookies airgap intercepted, so it can
replay them if consent is later granted, and the engine writes it. An empty
`{"requests":[],"cookies":[]}` says nothing about whether a refusal took: the
feature is off unless the tenant sets `quarantineSyncBudget`, because `ss()`
attaches the block only where that is non-zero, and the Informa tenant sets
neither it nor `quarantineSize`. What does say so is the tenant's own matcher
table - 66 host-to-purpose entries on that tenant - so refusing Advertising and
Analytics there takes `securepubads.g.doubleclick.net/tag/js/gpt.js` and
`clarity.ms` out of the network log. Both confirmed gone in a browser, which is
the only way that question gets answered; the consent record only ever shows
that a refusal was written.

Worth knowing before reading breakage as a bug: that same table maps
`https://www.routledge.com/ajax/*` and `hubspot.*` to **Functional**, so a
blanket refusal has airgap block some of the site's own endpoints. That is the
tenant's mapping, not the stub's doing.

**And the bundle need not be on their CDN at all.** airgap takes the UI from
`loadOptions.ui`, so a tenant can point that anywhere: Mayo Clinic's airgap
config names the usual `/cm/<id>/ui.js`, yet the page overrides it and serves
the banner from `assets.mayoclinic.org`, which no `transcend-cdn.com` rule can
reach. It needs no rule of its own: Mayo Clinic is on the scriptlet line, and
for any other site that does the same, the scriptlet form needs no url:

```
example.com##+js(transcend-reject)
```

It works in either position. Served in place of the banner it runs with airgap
already ready. Injected as a scriptlet it runs at `document_start`, before
`airgap.js` - the first script on the page - has executed, and installs their
own stub shape, `{ readyQueue, ready }`, which `airgap.js` spreads over its own
definition, so the callback queued there is one it drains.

## Do not catch the engine in the rule

Reported from the field as *nothing happens, and no cookie is set*:

```
||transcend-cdn.com^$script,redirect-rule=transcend-reject.js
```

Two separate faults in one line:

1. **`^$script` matches every script on their CDN**, `airgap.js` included, so
   the engine is replaced by the banner's stub. Nothing then records a refusal,
   because this queues on airgap and airgap never arrives - and nothing
   enforces one either, because airgap is the half that does the blocking.
2. **`redirect-rule=` only fires where another filter blocks the request.** On
   its own it does nothing at all and their real `ui.js` loads as usual. The
   rules here use `redirect=`, which blocks and serves in one.

Neither fault needs that exact line. Two more shapes reported, both using
`redirect=` so the second fault does not apply - and both still losing the
engine to the first:

```
||transcend-cdn.com/*/airgap.js$script,redirect=transcend-reject.js
||transcend-cdn.com/cm/$script,redirect=transcend-reject.js
```

The first names the engine outright. The second catches everything under
`/cm/`, the engine among it. Either way `ui.js` is then never requested at
all - airgap is what requests it - so the rule that was wanted could not fire
even if it were alongside.

What the difference looks like, measured on the Informa tenant across two
loads of the same page:

| | engine replaced | banner replaced |
| --- | --- | --- |
| the line | `refused=Advertising,Analytics,BrowserCookies,EnrichmentConsent,Functional,SaleOfInfo via=cookie+storage, no engine` | `refused=Advertising,Analytics,Functional,SaleOfInfo via=setConsent` |
| purposes | the stand-in list, two of them names this tenant does not declare | the tenant's own four, `GcmAdvanced` left at `"Auto"` as theirs leaves it |
| `updated` | `false`, written by this | `true`, computed by airgap |
| `gpt.js`, `clarity.ms` | still loading | gone from the network log |

The second column is byte-identical to a real click-through refusal on that
tenant in everything but `prompted`, which theirs omits because that visitor
reached the modal themselves rather than being prompted.

So the engine wants leaving strictly alone: not redirected, and not blocked
either.

Either fault used to be silent, because everything this does hangs off
`airgap.ready()`. It now says so, a second after `load`:

```
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no engine
```

And where their engine *is* in the page but never becomes ready - blocked by
another list, or throwing on something - the purposes are still knowable. The
hand-written head of `airgap.js` runs before the engine it carries and puts
them on the object it merges:

```js
self.airgap = Object.assign({ readyQueue: [], ready(c) {...}, purposes: {
    useDefault: false,
    types: { Functional: { essential: false, configurable: true, ... }, ... },
} }, self.airgap);
```

so the refusal goes to their cookie for the next page to read, naming every
purpose that is theirs to move:

```
[consent-rr] transcend-reject 1.3.1 refused=Functional,SaleOfInfo,Advertising,Marketing,Sales,Analytics via=cookie, no engine
```

Which ones those are is read off their own boot rather than judged -
`T.configurable && !T.essential`, the same pair their writer enforces on the
way in - so a tenant's non-configurable purpose is left alone, as theirs
leaves it.

## Nothing it reads off their objects may abort it

By the time the engine has booted, `airgap` is their own API object behind
their realm protection, and a read of a key it does not hold can throw. Every
read here is from inside their `ready()` callback, which is wrapped in a catch
of its own - so one unguarded read used to take the whole refusal with it and
say nothing at all. Measured against an object that throws on an unknown key:
`setConsent` went from called to never called, and the line said `via=no
engine` while their engine was sitting right there.

So each option is read on its own, in its own `try`, and the watchdog tells
the two faults apart:

```
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no engine   their airgap never arrived
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no record   it arrived, nothing was recorded
```

With `requireAuth` unreadable there is nothing saying `null` will be taken, so
it waits for their trusted `load` event instead of giving up - the same path
as a tenant that requires auth.

## Where their record actually lives

**`localStorage['tcmConsent']` always; the `tcm` cookie only sometimes.** Off
their own persister:

```js
Hn = "tcm" + (Mt ? "MP" : "") + "Consent"   // the localStorage key
Ar = Mt ? ed + "-" + Mt : ed                // the cookie name, ed = "tcm"
qa = Lv || RR && <the sites entry matching this host>
Ai = xR !== "private-only";  Wv = Ai && xR !== "private"
Zr = C && qa && Wv
...
mt[Hn] = Mt && o || r;                      // always
if ( Zr ) { ...; mu(i) }                    // the cookie, conditionally
```

with `{ site: Lv, sites: RR, localSync: xR, partition: Mt }` off their
`loadOptions`. So a tenant that configures neither `site` nor a `sites` entry
matching the host it is on - or sets `localSync` to `private` - **never writes
a `tcm` cookie at all**, and keeps the record in `localStorage.tcmConsent`.
Airtable's does configure it (`sites: "airtable.com transcend.io ..."`), which
is why a `tcm` cookie shows up there.

Reported from the field as *not seeing the `tcm` cookie*, with
`localStorage.tcmConsent` present: that is the refusal recorded and enforced,
on a tenant whose config has the cookie off. Their own log says which store it
read from, where the tenant has logging up:

```
Consent read from localStorage[tcmConsent]
Consent read from cookie (tcm)
```

and `airgap.loadOptions.site`, `.sites` and `.localSync` in the console say
whether a cookie was ever going to be written.

Since the cookie can be the store nobody reads, the fallback writes **both** -
and where `localSync` is `private-only` it writes storage alone, because the
cookie read is behind that same flag:

```
[consent-rr] transcend-reject 1.3.1 refused=... via=cookie+storage
[consent-rr] transcend-reject 1.3.1 refused=... via=storage
```

A partitioned tenant gets their partitioned shapes: the record under its
partition key inside `tcmMPConsent`, merged into whatever other partitions are
there, and the cookie named `tcm-<partition>`.

A tenant whose firewall refuses raw JSON in a Cookie header sets their `waf`
load option, and theirs then encodes the cookie - `"esc"` URI-encoded, `"b64"`
as base64 - and reads either back. The cookie here is encoded the same way
(1.5.7); `localStorage` keeps the plain JSON, as theirs does.

## On their object (1.5.5)

`airgap.consentRR` answers in one expression what the line says:

```
airgap.consentRR   // { mode: "reject", version: "1.5.5", via: "load" }
```

Their engine boots into an object of its own and installs it over the one
their prelude made, so a marker left only on the prelude's is gone once it
has booted. Up to 1.5.4 that also broke the second-copy guard: on a site with
both installs - the scriptlet line, and a redirect rule that answers the
engine's request for `ui.js` - the redirect found no marker and ran again, for
two refusals and two lines. The marker is now carried over to their object as
their engine drains its queue, which is before it asks for its banner, and
before a tamper-resistant tenant freezes the object.

## Reading their cookie afterwards

A purpose may still say `"Auto"` in `tcm` once this has run, and that is not
the refusal failing. Four genuine records off four tenants show it:

| purposes | updated |
| --- | --- |
| `SaleOfInfo,Analytics,Functional,Advertising` all `false` | `true` |
| `GcmAdvanced:"Auto"`, four others `false` | `true` |
| seven `false`, including a non-configurable `EnrichmentConsent` | `false` |
| `AlwaysBlock:"Auto"`, four others `false` | `true` |
| `Functional:"Auto"`, five others `false`, two names new to this list | `true` |

Every purpose is asked to go off; their own writer applies a value only where
that purpose is `configurable`, so one their tenant does not hold configurable
keeps whatever its default resolved to. **Which purpose that is, is the
tenant's choice, not a class of purpose** - the fifth record leaves
`Functional` at `"Auto"`, and `Functional` is configurable on other tenants. `confirmed: true` is the field their
engine gates the prompt on - its boot takes the stored record as the answer
where that is set and the record has not expired - and `updated` is neither a
gate nor constant in their own records.

## Deliberate gaps

- **Injected after the page has loaded**, that trusted event has been and gone,
  and the refusal goes to their `tcm` cookie instead - read on the next page
  rather than this one. The console line says which way it went:
  `via=setConsent`, `via=load` or `via=cookie`. That record is the one their own
  banner writes: a genuine cookie from Indiegogo, one of the eight, taken with
  none of this in play, carries the same fields with the same values for a full
  refusal - in the same key order, because both build it from that tenant's own
  purpose list - bar `updated`, which says the decision replaced an earlier one,
  is `false` for a first record, and which airgap coerces and reports rather
  than enforces. A test holds ours against it.
- **A site with a consent UI of its own** - Costco builds one on airgap rather
  than using `ui.js` - reads the same refusal, so it has nothing to prompt for,
  but it may ask before airgap has got as far as fetching `ui.js`. The scriptlet
  form records the refusal before anything renders; `filters/transcend.txt` has
  the lines.
- **`airgap.js` is deliberately left alone**, and a test asserts the filter list
  never names it. Replacing the engine would drop its blocking and mean
  reimplementing the API it exposes.
