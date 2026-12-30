# consentmanager.net

Part of [consent-rr](../README.md).

```
||consentmanager.net/delivery/js/semiautomatic.min.js$script,redirect=consentmanager-reject.js
||consentmanager.net/delivery/cmp.php$script,redirect=consentmanager-reject.js
||consentmanager.net/delivery/js/cmp_*.min.js$script,redirect=consentmanager-reject.js
```

Jaeger & Kloss's CMP, measured across all four files they serve, on two
tenants' delivery - fasthosts.co.uk and dastelefonbuch.de.

**What a page actually downloads**, and why one rule is worth having:

| | | |
| --- | --- | --- |
| `delivery/js/semiautomatic.min.js` | 18 KB | the bootstrap: builds the `cmp.php` URL from window globals and loads the bundle |
| `delivery/cmp.php?cdid=…&h=…` | 6 KB | per tenant: `window.cmp_config_data`, the loader functions, and the request for the custom data |
| `delivery/js/cmp_final.min.js` | **493 KB** | the CMP itself, also served as `cmp_<lang>.min.js` |
| `delivery/customdata/<base64>.js` | 43–147 KB | per tenant vendor and UI data |

Replacing the bootstrap or `cmp.php` takes the rest with it - better than half a
megabyte a visitor stops fetching. **Except the bundle:** their current inline
code, pasted into the page with no bootstrap file (fcn.de), asks for `cmp.php`
and the bundle side by side, naming the bundle by the visitor's language -
`delivery/js/cmp_en.min.js`, byte for byte `cmp_final.min.js`. So the bundle
rule takes either name. Both are async, so either can arrive first; whichever
copy runs second stands aside on the first one's marker. The `||` rules match every delivery host
they use (`cdn.`, `b.delivery.`, and the rest), and the customdata needs no rule
because nothing asks for it once `cmp.php` is replaced. That filename is itself
the configuration: base64 of
`m_1.w_170577.r_GDPR.l_en.d_53863.x_130.v.p.t_53863.xt_118` - the website id,
the regime and the language.

**The record that matters is not theirs.** Their own consent record is
`__cmpconsent<id>`, `__cmpconsentx<id>` or `__cmpconsents<id>`, keyed on a
`consentscope` with a per-tenant id - and both live in `cmp_config_data` inside
the file being replaced, so the name cannot be known from outside. **Nothing
else reads it**: grepped across their bootstrap, their `cmp.php` and *both*
tenants' customdata, the only reader is the 493 KB bundle. So it is not written
here, and an invented name would be a record of this repo's making.

What a third party reads is `euconsent-v2`, which their own bundle writes:

```js
r.alt = o > 0 ? (s ? "euconsent-v2" : "nc_euconsent-v2")
              : (s ? "euconsent" : "nc_euconsent");
```

so **that one is written**, with a string that grants nothing, as **cmpId 31** -
which their own `cmp.php` states outright (`"iabid":31` in `cmp_config_data`,
on both tenants) and the IAB's published list confirms. It goes into every
scope a stored one could be in, because their own `writeCookie` takes its
domain from a per-tenant `consentscope`, and their `getDomainForScope` carries
its own two-level suffix list to build one.

**Their events go to two different targets**, which is the sort of thing that
quietly reaches nobody if it is assumed:

```js
window.dispatchEvent(new CustomEvent("cmpEvent", {detail: {type, subtype, data}}));
window.dispatchEvent(new CustomEvent("cmpEvent_" + type, {detail: …}));
…
document.dispatchEvent(new CustomEvent("wp_consent_type_defined"));
```

`cmpEvent` and `cmpEvent_<type>` at the **window**, and their WordPress Consent
API bridge at the **document** - next to `window.wp_consent_type` and a
`wp_set_consent` call per category. All of it is reproduced, and the tests
listen on both targets so a dispatch at the wrong one cannot pass unnoticed.

**Everything page-facing hangs off `cmpmngr.api`**, which is their layout -
`window.__cmp` is a thin delegate to it, and `__tcfapi`, `__gpp` and `__dsa`
are the same (theirs only replaces a stub a page already installed; this one
puts `__tcfapi` up regardless, because a page waiting on it would otherwise
wait forever). Their **33-command table** is answered, and **each command gets
its own payload**, not one for all:

| command | answers |
| --- | --- |
| `getCMPData` | their 34 keys - `cmpDataObject`, `purposeLI`, `hasGlobalScope`, `publisherCC`, `choiceType` … and no `cmpId`, which lives on the ping |
| `getConsentData` | three fields: `consentData`, `gdprApplies`, `hasGlobalScope` |
| `getVendorConsents` | the custom pair `getCMPData` has not - `customPurposeConsents`, `customVendorConsents` |
| `getVendorList` | `{}`, as theirs does |
| `checkConsent` | `{consent: false, vendors: {}}` |
| `getUserLocation` / `getUserGeo` | `{cmpUserCountry, cmpUserRegion}`, empty rather than invented - theirs comes from the replaced file |
| `ping` | `apiVersion: "2.4"`, `cmpId: 31`, `tcfPolicyVersion: 5` - and **false for any version but 2**, which is theirs |

`consentExists` and `userChoiceExists` are both true, so nothing re-prompts, and
a page cannot set a consent or open a screen: `setConsent`, `showScreen` and the
rest are answered rather than obeyed. `__uspapi` answers `1YYN` - notice given,
sale opted out, not an LSPA deal. That value is this resource's own: theirs
keeps its string in `__cmpccpausps` and falls back to `1---` where that is
empty, and `1YYN` is in no part of their bundle.

`consentmanager-reject-unblock.js` is for a site that withholds something until
a purpose is consented to: the same stored and sent refusal, while the tags
their blocker parked are let go by **their own contract** - a `.cmplazyload`
element with `data-cmp-src`, the type from `data-cmp-type`, the display from
`data-cmp-hide-display`, an `onload` from `data-cmp-onload`, and a script freed
by inserting a copy marked `data-cmp-ab="1"` rather than retyping it, which is
what theirs does.

**Their events, in their order** (1.2.0). For a visitor with a stored choice
their bundle fires `init`, then `consent` with the subtype `consent-loaded` -
it has no `cmpready`, which this fired until 1.2.0. Each goes to the
listeners a page added their documented way,
`__cmp('addEventListener', ['consent', fn, false])`, as `fn(type, cmpmngr,
subtype)`, and out at the window as `cmpEvent` and `cmpEvent_<type>`. They
wait for the document and a task more: theirs fires them once their bundle
has loaded, after the page has set up, and a scriptlet runs before any page
script.

**Their stub's queue** (1.2.0). Their inline code - the kind fcn.de pastes
into its page - puts one stub function up as `__cmp`, `__tcfapi` and
`__uspapi`, and keeps every call it cannot answer in `__cmp.a`, found by that
global name. Up to 1.1.5 `__cmp` was replaced first, so the stub then handed
back an empty list, and a vendor's `getTCData` or a page's listener queued
before this arrived was never answered. The queue is now taken first and
answered as their `takeoverStub` answers it: a `2` in second place is an IAB
call, anything else theirs. `__uspapi` is left to their stub where the page has
one - but not because theirs keeps it. Their bundle's
`removeStub("__uspapi", "__uspapiLocator", 1)` drains that stub's queue and then
deletes the global outright, renaming the locator frame to
`__uspapiLocatorold`, and nothing in `cmp_en.min.js` puts `__uspapi` back. A
live consentmanager page therefore ends with none at all, and a page calling it
gets a `TypeError`. This answers instead of leaving it missing, which is more
API than the replaced file offers and is the one place here that is.

**An element named `cmpmngr`** (1.2.2). A `window.cmpmngr` the page already
made is kept and the API put on it, but only a plain object: an element with
`id="cmpmngr"` is `window.cmpmngr` too, and up to 1.2.1 the API was hung on
that DOM node. It now gets an object of its own, and the element is left alone.

**GPP** (1.2.0). The same inline code puts up a GPP stub, and their bundle
takes it over - answers its queue, keeps its listeners under their ids - and
only then sets `__gpp`, only where a stub was there. So does this, and it
takes the IAB's own stub the same way (`queue` and `events` in place of their
`q` and `e`), so a page that pasted that one loses nothing queued in it. Until then
the stub said `cmpStatus: "stub"` for good. It answers as their `gpp_ping`
does for a stored choice - loaded, hidden, `signalStatus` ready, section 2
applicable - with `DBABMA~` and the TC string as the GPP string, which the
tests decode with `@iabgpp/cmpapi`. Their `setMspa*` setters are answered,
not obeyed. A framed vendor reaches it through their stub's own message
handler, which calls `__gpp` by name.

**Google consent mode, UET and Clarity** (1.2.0). Their bundle sends the
consent-mode default - denied, with their `wait_for_update` of 500 - a
`default_consent` event, and for a stored choice the update, through a `gtag`
it defines where the page has none, with their developer id; it tells
Microsoft UET with an update, and Clarity where it is already up. Theirs does
each only where the tenant switched it on, which lives in the file being
replaced and cannot be asked - so this sends them on every page. They are
refusals: they restrict, and a page with none of those tags reads none of it.
Their own switches are honoured - `cmp_consentmode_disabled`,
`cmp_datalayername`, `cmp_consentmode_timeout`, and `cmp_nogam` for the
update.

HubSpot and etracker are told too, through queues of their own that theirs
makes where they are missing, so the order they load in does not matter:
`_hsq` gets `doNotTrack` - at load theirs sends only that - and
`_etrackerOnReady` a call that turns etracker's cookies off. **Matomo and
Piwik PRO are not:** both read `_paq`, theirs sends each only the command the
tenant's own tool knows, and Matomo throws on one it does not, part-way
through the page's own queue. Their `__cmapi`, the older name for `__cmp`, and
their `cmp_gtag` - a `gtag` that passes calls to the data layer once a choice
is stored - are put up as theirs puts them up.

**unblock frees every parked tag their own unblock would, by
`data-cmp-done` alone (1.2.4).** Until 1.2.3 it skipped anything marked
`data-cmp-ab="1"`, taking that for "already freed". It is their
autoblocker's "leave this alone", and sites put it on their own parked
tags: nn.de has it on all eleven, its "Aktuelle Videos" glomex player
included, so nothing there was freed. Their bundle skips only
`data-cmp-done`. That also frees what their `cookieblock.min.js` parks, where
a site loads it - mostly trackers, many of which uBO's lists stop. As
theirs does, a script with no `data-cmp-src` is copied only while it is still
`text/plain`, so one that already ran is not run again. What it frees is
iframes, scripts and, since 1.2.8, a link their autoblocker parked with
`data-cmp-href`. Their unblock also frees images, video, audio, embeds and
objects (`data-cmp-src`, `data-cmp-srcset`, `data-cmp-data`) and a `<source>`'s
player; this does not, because every autoblocking tenant read has their image
list off (`cmp_block_img=false`), so their autoblocker parks none there. A
site's own markup could still park one.

**Their autoblocking install is the same two halves in one file.** Some
tenants - gls-group.eu, bitrix24.com, punterforum.com, rzetelnafirma.pl -
load only `cdn.consentmanager.net/delivery/autoblocking/<id>.js`, about 70kB,
built per site: `cmp_id`, the block switches and the vendors to import come
first, then the same blocker that parks tags with `data-cmp-src`, then a
loader that inserts `//<host>/delivery/cmp.php?id=...`. That last request is
the one `||consentmanager.net/delivery/cmp.php` replaces, on whichever
delivery host the tag names, so the file is left to run: its parking is what
`-unblock` frees, and under reject what it parks stays parked, as their own
refusal leaves it.

**Not done, deliberately:**

- **no banner**, and their own markup is left as the page wrote it.
- **no cross-domain sharing.** Their `writeStore` posts
  `cmpcd:set:<key>=<value>` into a `__cmpcdframe` iframe, which is how a choice
  is shared between a customer's domains through their server.
- **no tool that has to be loaded first.** Theirs also tells Xandr, Piano,
  Shopify, Salesforce, Ecwid, AWIN, Giosg and Adobe - each only when its own
  object is already on the page, which at document_start it almost never is -
  and writes Amazon's `amzn_consent` by rules that need the tenant's country
  data. Their `send*Tracking` methods keep their shape and send nothing.
- **no cookie purge.** Theirs deletes the cookies of non-consented vendors from
  a per-tenant list in the replaced file. uBlock Origin blocks the requests
  that would set them.
