# PubTech CMP

Part of [consent-rr](../README.md).

```
||cmp.pubtech.ai/*/pubtech-cmp-*.js$script,redirect=pubtech-reject.js
```

One file is the whole CMP - the TCF API, the banner, the vendor lists it goes
on to fetch - and the tenant's configuration is inlined at the top of that very
file as `window.__pub_tech_cmp_config`. So replacing it takes the configuration
with it, which decides what a refusal can state.

Five tenants were read - 312, 466, 121, 356 and 188 - across both builds they
ship, the module one and the classic `pubtech-cmp-v2.js`. They differ in
configuration and agree on the identity, so it is hard-coded: **cmpId 352,
cmpVersion 6, vendor list 191, policy version 5**. `@iabtcf/core` decodes the
string in the tests and every vector in it is empty.

What the configuration took with it is recovered from the visitor instead of
guessed:

| | theirs | without it |
| --- | --- | --- |
| `publisherCountryCode` | `IT` on both tenants | read back out of an existing TC string, else `AA` |
| `publisherCookieVersion` | `3`, `3`, `6`, `22`, `3` across the five | read back out of an existing pcstring, else `0`, which is their own fallback |

Their publisher-cookie string is their own codec - the version, a `-`, then one
character each for feature, user-experience and measurement cookies, with `1`
enabled and `0` disabled - so a full refusal is `<version>-000` and
`technicalCookies`, which has no character, stays on as their necessary
category. The TC string goes in `euconsent-v2` and the additional-consent
string in `ac_euconsent-v2`, left empty in both the cookie and localStorage
because it lists the Google vendors a visitor consented to and this one
consented to none.

**The part worth getting right is their consent queue.** A page registers
callbacks by pushing onto `__pub_tech_cmp_on_consent_queue`, and their drainer
calls each one, records the arguments, then **replaces `push`** so a callback
registered later fires at once with those same arguments:

```js
r[e].latestArgs = n;                       // their lt()
r[e].push = async function(cb) { cb(...r[e].latestArgs); Array.prototype.push.call(r[e], cb) };
```

Page code gated on consent is waiting on exactly that, so it is reproduced
rather than left hanging - both that queue and the `__pre` one - along with
their two GTM events, pushed once the callbacks have run, as theirs are.
Every live build now drains a newer pair first, `__pubtech_queue_on_consent__pre`
and `__pubtech_queue_on_consent`, whose callbacks get `(cmpType,
{consentBaseApi, consentBundle, integrations})`; those are drained too, first,
as theirs are (1.0.7).

A callback gets their four arguments, in their shapes. The second is their
IAB TC model, and pages read it as theirs is read: gds.it's own callback opens
with `consentObject.purposeConsents.has(id)`. So every one of its eleven sets
is there and empty, with `has`, `forEach`, `size`, `maxId` and an iterator, as
the TC string beside it says. The fourth is their seven Google consent types,
`{ googleConsents: { adConsentGranted, ..., securityConsentGranted } }`, all
`false`. Before 1.0.6 the model was a plain object, `.has` threw, and nothing
after it in the page's callback ran.

## Deliberate gaps

- **No GPP.** Their bundle has no `__gpp` at all, so there is none to put back.
- **No `openConsentManager`.** ubitennis.com's own "preferenze cookie" link
  calls `__tcfapi('openConsentManager', 2, fn)`, and their bundle has no such
  command in any build read - accounts 8, 272, 310, 312, 366, 444 and 452 -
  so on their own page the call goes unanswered too. It is the page's code,
  not a gap here.
- **No `getInAppTCData`, `getVendorList` or `setGdprApplies`.** Their
  bundle's IAB library answers the first two, but its only caller of either is
  their WebView connector, for a CMP inside a mobile app; their dev tools and
  consent-mode debugger ask only `getTCData` and the listener calls, and no
  page of the eleven tenants calls either. `setGdprApplies` is their stub's,
  and once their core loads it calls back `(null, false)` for it, as this does.
- **No publisher restrictions.** Their own string carries more here on a
  tenant with legitimate interest switched off, which is four of the five
  sampled: they unset the legitimate-interest vectors and then restrict
  purposes 2 and up to `REQUIRE_CONSENT`. This writes the empty vectors and
  not the restrictions - a vendor with neither consent nor legitimate interest
  has no basis either way, and a malformed restriction block would cost the
  whole string its parse. A test pins that choice.
- **Their module build is one of two.** `pubtech-cmp-v2-esm.js` is a module and
  `pubtech-cmp-v2.js` is not; tenant 188 serves the latter. A `data:` URI
  module script may be declined by the browser, and a user resource is served
  as one, so on a module tenant the scriptlet form is the reliable shape -
  `filters/pubtech.txt` says so. The classic build has no such question.
- **Their tag un-locker is not here.** Once the DOM is ready their bundle frees
  tags parked with the classes `_js_pt_activate` and `_js_pt_activate__inline`,
  each gated by `data-js-pt-purposes` or `data-js-pt-categories` (their bundle
  names `data-js-pt-label` and `data-js-pt-wait-for` with them). Level 1 is
  always granted, so a refusal still frees necessary tags, and a tag with
  neither attribute too. None of the six pages checked parks a tag that way,
  gds.it included, so it waits for one that does: it needs the document-start
  re-pass in `src/shared/lib/deferred.js`, which is not worth building blind.
- **No Google Consent Mode.** A tenant with `googleConsentModeWebTcfFlag` on -
  312 has it, 466 does not - gets `consent default` with all four types
  denied as their bundle boots, and `consent update` for `analytics_storage`
  on a decision. The flag was in the file this replaces, so whether to send
  them cannot be known; Google's tags still read the refusal from `__tcfapi`.
- **The asset host is left alone**: the vendor lists and the publisher-cookie
  declarations are fetched by the CMP this replaces, so nothing asks for them,
  and a rule for them would only break a banner on a page where their CMP is
  still running.
