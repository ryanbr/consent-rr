# Osano

Part of [consent-rr](../README.md).

The whole CMP is one per-tenant file, so there is one thing to replace:

```
||cmp.osano.com/*/osano.js$script,redirect=osano-reject.js
```

`window.Osano` is a function of their own making - `osano.js` installs
`Osano = Osano || function(){ Osano.data.push(arguments) }` so a page can call it
before the script lands, then drains that queue and replaces its `push` so later
calls are handled live. This does the same, with their own mapping:
`Osano("onConsentSaved", fn)` becomes the `osano-cm-consent-saved` listener, and
any other first argument sets a property on `Osano.cm`.

`Osano.cm` answers as it would on a return visit: `getConsent()`, the
`analytics` / `marketing` / `personalization` / `optOut` flags, `locale`,
`userData`, the event methods, and the show/hide methods as no-ops, because
nothing was rendered to show. The record goes into `osano_consentmanager` and
`osano_consentmanager_uuid` - in localStorage *and* a cookie, as theirs does,
scoped to the registered domain for a year - and `osano_consentmanager_expdate`
is cleared, which is what their own save does. An id and timestamp already
stored are kept, so a site does not see a decision made afresh on every load.
Google consent mode gets their signal map, with `ad_storage`, `ad_user_data`,
`ad_personalization`, `analytics_storage` and `personalization_storage` denied
and the two `ESSENTIAL` ones granted, as a `default` - through the page's own
`gtag` where there is one and, as their build does, pushed into the dataLayer
as an arguments object where there is not. That is the usual case this early,
and always on a page that runs Tag Manager alone. A default the page already
sent is left alone, as theirs leaves it. Microsoft UET is told
`uetq.push("consent", "update", {ad_storage: "denied"})`, as theirs tells it on
every load where the tenant has it switched on - a setting that cannot be seen
from outside, so it is told on every page.

## The IAB layers

How much Osano installs depends on the tenant, and the tail of its bundle says
which: `C({usp: ...})` for a tenant with the IAB module off, or
`C({gpp: ..., tcf: ..., usp: ...})` for one with it on. All three go in here,
because that switch lives in configuration a page cannot be asked, and a vendor
stalled on an API that never answers is the worse failure.

`__tcfapi` carries their own values - cmpId 279, cmpVersion 3460, policy version
5, GVL fallback 187 - and their own default IAB state: no purpose consents,
legitimate interest for purposes 2, 7, 8, 9, 10 and 11, and **no vendors at
all**, which is where this differs from the OneTrust and InMobi resources, both
of which grant vendors a range. Their command set is `setGdprApplies`, `ping`,
`getTCData`, `addEventListener` and `removeEventListener` - no `getInAppTCData`,
no `getVendorList` - and that is the set answered. A version is refused as
theirs refuses it, only where one is given and does not read as 2 (so `0`,
`"2"` and `"2.0"` are taken, since osano 1.2.4). The string carries the core
segment and an empty disclosed-vendors one, as their newer builds' field
sequences do (older ones write the core alone), with timestamps at UTC
midnight; their TCData names that set `vendor.vendorsDisclosed`, and so does
this.

`__gpp` reports the two sections it can build, `tcfeuv2` (2) and `uspv1` (6),
under the `DBACNYA` header; their Canadian section is left out rather than
invented. Their own passthrough works too: `__gpp("uspv1.getUSPData", fn)` is
routed to that section's API. `__uspapi` answers `1---`, or `1-Y-` where the
browser sends Global Privacy Control - which is also the one input their code
turns into a CCPA opt-out by itself, so `OPT_OUT` follows it, and here it
withdraws legitimate interest as well.

## Deliberate gaps

- **Nothing is un-blocked, because nothing was blocked.** Osano holds tags back
  by patching the DOM at runtime - `createElement`, `setAttribute`, the `src`
  setters, `document.cookie` - rather than by parking them in the markup the way
  OneTrust and Cookie Information do. With the CMP replaced, a tag it would have
  held back simply runs, and uBlock Origin blocks what it makes of it at the
  network layer. Re-implementing that interception would mean shipping a second
  content blocker inside a consent stub.
- **The record is plain JSON where theirs is encrypted.** Their own reader tries
  `JSON.parse` first and only then decrypts, so what this writes is what
  `osano.js` itself would read back if it ever loaded - it would honour the
  refusal rather than re-prompt. The cookie copy is percent-encoded, unlike
  theirs: an unencoded quote or comma in a `Cookie` header is what a strict
  server-side parser refuses, taking the rest of the header with it. localStorage,
  which their reader consults first, carries it verbatim.
- **Two departures inside the IAB layer.** Their publisher country falls back to
  `US` where the location lookup has not answered; this writes `AA`, the
  user-assigned code, because `US` names a country a page cannot know. And
  Global Privacy Control withdraws legitimate interest here, as it does in the
  other resources - their own default keeps it either way, but that signal is
  the objection a plain refusal is not.
- **Tenant data is left empty rather than invented**: `jurisdiction` and
  `countryCode` come from a location lookup, `revision`, `cmpContentHash` and
  `publishTimestamp` from the tenant's own configuration. `gdprApplies` answers
  `true`, the protective answer where it cannot be known.
- **Cross-domain sync is not copied.** A tenant with `crossDomain` on - 10 of
  18 sampled, builds 2026.5.5 to 2026.12.3 - mirrors its record into a hidden
  frame on `cmp.osano.com`, so a company's other domains can read it. Nothing on
  the page reads that frame, so it is never loaded here and each domain refuses
  on its own.
- **No `usnat` section in `__gpp`.** Their IAB builds ship GPP's US National
  section (7), but a tenant switches it on in its own configuration, and only
  for a visitor in the US; none of the 18 had it on. Their code counts a
  denied `MARKETING` as an opt-out of sale and targeted advertising there, so
  adding it later would say what this refusal already says.
- **Signals told where the tenant may not send them.** Consent mode and UET
  are each a tenant setting that cannot be seen from outside, so both go out on
  every page: of the 18, consent mode was on in 16 and UET in 1, which pushes
  the same command this does. Where a tenant has them off, theirs is silent,
  and this sends a `denied` that only makes a tag more cautious. So do the two
  tenants pinned to older builds (2026.5.5 and 2026.6.8), whose consent mode
  calls gtag with no dataLayer fallback and so says nothing where there is no
  gtag; this follows the newer builds there. Amazon's `amznConsent` is the
  third such setting (3 of 18); theirs calls it only where Amazon's tag already
  defined it, which it never has at document_start, so it is left out.
