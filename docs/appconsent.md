# AppConsent

Part of [consent-rr](../README.md).

```
||cdn.appconsent.io/tcf2-clear/*/core.bundle.js$script,redirect=appconsent-reject.js:5
||cdn.appconsent.io/tcf2/*/core.bundle.js$script,redirect=appconsent-reject.js:5
||cdn.appconsent.io/tcf2-clear/*/*.bundle.js$script,redirect=noopjs
||cdn.appconsent.io/tcf2/*/*.bundle.js$script,redirect=noopjs
```

Two builds of the core are served. `tcf2-clear/` is the one their
documentation gives; `tcf2/` is the one their own loader,
`cdn.appconsent.io/loader.js`, appends - the same version, built differently.
Before 1.0.9 only the first was matched, so a site on their loader ran the
real CMP. Their other loader, `loader-clear.js` (basketsession.com), loads
`tcf2-clear/current/core.bundle.js`. Both loaders are left to run: each
only appends a core, and the core is what these rules replace.

Their core bundle is the whole CMP - the TCF API with the IAB's own `cmpapi`
embedded, their state, and the loader for the banner chunks it fetches
afterwards. Replacing the core means those chunks are never asked for; the
second rule only matters where something else requests one.

The identity comes from their own TC model builder, which hard-codes it:

```js
n.cmpId = 2;                               // core.bundle.js, twice
n.publisherCountryCode = "FR";
n.lastUpdated = new Date(t.setUTCHours(0, 0, 0, 0));   // midnight UTC
n.setAllVendorsDisclosed();
```

so every string carries `cmpId 2`, policy version 5, and every vendor as
disclosed - up to the **4000** their own vendor cap falls back to. Their
`cmpVersion` is **10**: the manager is built with `parseInt("10.5.0")` in every
bundle from 30.0.0 to 33.4.0, not with the bundle's own version (this said 33
before 1.0.9). It and the publisher country are read back out of the string
their own state keeps, `appconsent.consentstring`, where the visitor has one.

**No `IABTCF_` keys** (1.0.9). Earlier versions wrote seventeen of them to
localStorage on every load, three of them 4000 characters. Their web build
writes none: the key map in their bundle goes only to their mobile-app bridge,
as `sendMessage("setIabKeys")`, and the one thing it puts in localStorage is
their own state - in all five bundles checked, 30.0.0 to 33.4.0, and in the
chunks the core loads.

**What their listener does once a decision is in** (1.0.9), in their order:
it pushes `AppConsent_IAB_PURPOSES`, an `appconsent_ctrl_<id>` event for each purpose
consented, `AppConsent_EXTRA_PURPOSES`, `AppConsent_EXTRA_VENDORS` and
`appconsent_choice_available` into `dataLayer`; calls the page's
`callbacks.choiceDone(tcData, true)`; pushes `appconsent_loaded`; calls
`callbacks.listener(tcData, true)`; and their `init` resolves to
`callbacks.init(null, state)`. The callbacks are the page's
`configSFBXAppConsent`, which their documentation declares with `const` - a
global name, not a property of `window` - so it is read by name. A page
waiting on one, or a tag-manager trigger on those events, otherwise waited for
ever. Their Consent Mode, Utiq, Meta, OpenAI and script-guardian handling in
the same listener is left out: those are their features, not answers a page
waits on.

**When** (1.0.10): once the document has been parsed, and a task after that.
Theirs never runs before its own fetches return; this runs where their tag
was, which can be a parser-blocking script or an async one with nothing to
download, so the page below it has not run yet. 1.0.9 announced a task later,
and with the parser held by a slow script that was too soon: a `choiceDone`
reached for a function the page had not yet defined, and the page's own later
`var dataLayer = [...]` threw every push away. Waiting for `DOMContentLoaded`
lets every parser-blocking script run first; the task after it lets a page's
own `DOMContentLoaded` handler, registered after this one, run first too.

Their `getTCData`, and their listener with it, also adds **`extraPurpose`,
`extraVendor`, `acExtraPurposes` and `acExtraVendors`**, and their own
documentation's listener example reads `tcData.extraPurpose.consents[id]` -
which threw here before 1.0.9. They are the publisher's own purposes and
vendors, which come back with the configuration this never fetches, so they
are present and empty.

Their global answers under **their manager's own method names** - `init`,
`startCMP`, `initIAB`, `setConfiguration`, `update`, `updateExtraPurpose`,
`show`, `noShow`, `presentNotice`, `retryShow`, `accept`, `deny`, `fakedeny`,
`setExternalIds`, `getExternalIds`, `getUuid`, `isFloatingNeedUpdate`,
`extraFloatingAllowed` - and the ones that would render, record or re-ask
resolve without doing any of it.

## Granting, for a wall that charges for a refusal

```
||cdn.appconsent.io/tcf2-clear/*/core.bundle.js$script,redirect=appconsent-accept.js:10,domain=example.com
||cdn.appconsent.io/tcf2/*/core.bundle.js$script,redirect=appconsent-accept.js:10,domain=example.com
```

`appconsent-accept.js` is the same resource one line apart, and it **grants**:
every purpose, every legitimate interest, both special features, every vendor
to 4000, and the publisher purposes. It is
for a consent-or-pay wall, where refusing is what keeps the page shut.

The trade is real and worth stating plainly: **a vendor handed that string is
entitled to act on it**, exactly as with `onetrust-accept.js`. What makes it
worth having is that uBlock Origin still filters what those vendors request -
the string says yes, the network says no. Use it per site, never globally.

## Deliberate gaps

- **No GPP and no US privacy string.** Neither appears anywhere in their
  bundle, so there is none to put back.
- **Their state is restamped, never invented.** A real
  `localStorage.appconsent`, captured from a site after accepting, reads
  `{ consents: { consentables: [ { id, iab_id, name, vendors_number, status,
  legintStatus, type } ], vendors: [...] } }`, with their own enum - `ALLOWED
  1`, `PENDING 0`, `DISALLOWED -1` - and a validator in the bundle insisting a
  status is one of those three. Its `type` takes four values, and a real
  accepted state carries all of them: `0` purpose, `1` feature, `2` special
  feature, `3` special purpose.

  Where a visitor already has that state, every consentable and vendor in it
  takes the mode's status, and their names, counts and a vendor's declared id
  lists are left as they are.

  `legintStatus` needs more care, because `-1` means two different things
  depending on the record it is in - *not applicable* in an accepted one,
  *refused* in a refused one - so granting from a refusal cannot tell from the
  field alone which entries could carry a legitimate interest. For purposes it
  does not need to: which of them may be taken on legitimate interest is TCF
  policy rather than a tenant's data, and it is `2, 7, 8, 9, 10, 11` - exactly
  where a real accepted record carries a yes. Everything else keeps what it
  had.

  Measured against both of their real records: granting from their accepted one
  reproduces it field for field, and refusing from it reproduces their
  continue-without-accepting record - the one that forwards to the wall -
  field for field. Granting from *that* record matches on every status and
  every purpose, and leaves three non-purpose flags at `-1` that their own
  accept sets: feature 2, special purpose 2 and special feature 2. Their basis
  for granting those is not visible outside that record - TCF gives a feature
  no legitimate interest at all - so this does not invent one. A test pins all
  three facts.

  Where there is no state, the key is untouched: the list comes back with the
  configuration this never fetches. An earlier pass also wrote `hasConsent` and
  `consentedAll` there - neither appears anywhere in their bundle.
- **GPC and DNT are not read**, because they do not read them either: neither
  `globalPrivacyControl` nor `doNotTrack` appears in their bundle.
