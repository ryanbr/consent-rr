# RCS MediaGroup

RCS MediaGroup's own CMP, on its Italian titles: corriere.it (and
cook., style., living.), gazzetta.it, iodonna.it, oggi.it, amica.it,
abitare.it, solferinolibri.it and others. Their tag manager has 27 site
entries that load it. The Spanish half of the group (elmundo.es, marca.com)
uses Didomi instead.

It puts up a pay-or-accept wall: **Accetta e continua**, or
**Rifiuta e abbonati** (refuse and subscribe).

`rcs-reject.js` stands in for the CMP file. With it, the wall doesn't
appear, the page reads and scrolls, and `__tcfapi` answers with a refusal.

## How the page is put together

Their tag manager, `components2.corriereobjects.it/rcs_tag-manager/v1/`
(or `gazzettaobjects.it` for Gazzetta), loads in this order:

1. `Common-CMP-feature.min.js`, on the newer titles;
2. **`rcs_iabtfc2/v6/index.min.js`**, the CMP. A `?tcfVersion=v5` on the page
   picks another version;
3. `<Site>-CMP-feature.min.js`, the site's glue.

The CMP file only defines a constructor, `window.CmpRcs`. The glue chunk is
what runs it:

```
window.cmp = new window.CmpRcs(window.cpmtDataGdprConf);
document.dispatchEvent(new CustomEvent('cmpFileLoaded'));
// and if that throws: window.addEventListener('purposeReady', ...)
```

Then that same chunk (their `cpmt` code, not the CMP) builds the wall
(`#ac-Overlay`, `#ac-notice`, `.privacy-cp-wall`), unless their `__ric` or
`cpmt_xa` cookie says a choice was made. After a refusal it calls
`window.cmp.needToSubscribe()`. That is `!hasAcceptedMinCookie`: consent to
purposes 1 and 3 to 8, and to vendors 755 (Google) and 361 (Permutive).
Anything less puts up the subscription offer.

## So no window.cmp

That is why the resource defines neither `CmpRcs` nor `window.cmp`, and
fires neither `cmpFileLoaded` nor `purposeReady`. Their chunk's `new CmpRcs`
throws, it waits for a `purposeReady` that never comes, and no wall is
built.

Defining them is not an option. With `window.cmp` present, their code
either shows the wall (no `__ric`) or asks `needToSubscribe()`, which a
refusal answers yes.

The other readers of `window.cmp` already treat it missing as a no:

- **Permutive's chunk:** `void 0 !== window.cmp && window.cmp.getUserConsentStatusForVendor(361)`,
  else `permutive.consent({ opt_in: false })`.
- **The video manager's Comscore:** with no
  `cmp.getUserConsentStatusForCustomPurpose`, it returns `optedOut: true`.
- **Gazzetta's user-auth:** runs its privacy-consent modal for logged-in
  users on `cmpFileLoaded`, so that modal doesn't come up. Not tested
  signed in.

## What it does answer

The TCF API their CMP would install. The page carries an inline IAB stub
("DO NOT TOUCH THIS SCRIPT. ASK TO TRC / ADV TEAM") that queues calls until
the CMP loads. The resource drains that queue as theirs does:

- `__tcfapi()` with no arguments returns the queue, and it is replayed;
- a queued `removeEventListener` is told `true`;
- a call with no callback is dropped.

Their stub's relay still forwards framed calls. The resource's own relay
answers only what that one did not (see `src/shared/lib/relay.js`).

Values, read off their file and from their own refusal in Chrome:

| | |
|---|---|
| cmpId | 218 |
| cmpVersion | `0` in the string and `getTCData` (their TC model never sets it); `"2"` in `ping` |
| apiVersion | `"2.3"` |
| vendor list | 187, policy 5, the list they bundle |
| publisherCC | IT |
| consentLanguage | IT for an Italian browser, EN otherwise, as their `denyAll` sets it |
| created, lastUpdated | the start of the UTC day |
| eventStatus, cmpStatus | `tcloaded`, `loaded`: their returning visit |
| addtlConsent | `"2~"` |

`getTCData` carries their fields only, with no `publisher` and no
`outOfBand`, and their maps carry only what is set, so a refusal's are
empty. `getVendorList` and `getInAppTCData` get no answer, as with theirs,
and the version argument isn't checked. Listener ids count from 1, and
`removeEventListener` compares loosely, as theirs does.

Their own refusal discloses all 1039 vendors in their list and adds six
publisher restrictions. This one discloses no vendor and restricts nothing:
a vendor not disclosed has no basis at all.

## Nothing stored

Their refusal writes `euconsent-v2` and `pubconsent-v2` on the parent domain
for a year, plus their `cpmt` cookies (`__chkVLST`, `__GDPR<site>`,
`__CP<site>`, `_pc_cpwall`, and later `__ric`/`cpmt_xa`). The resource
writes none of them. Nothing of theirs is left on the page to read them,
and the wall doesn't depend on them while `window.cmp` is absent.

## Measured

In Chrome, with their CMP file served as `rcs-reject.js`:

- **Pages:** corriere.it (home, a section and an article), gazzetta.it,
  iodonna.it, oggi.it and abitare.it.
- **Result on each:** no overlay, `__tcfapi` answering cmpId 218 `tcloaded`
  with nothing granted, and the stub's queued calls answered (three on
  corriere.it). Their glue chunk didn't replace `__tcfapi`: it installs its
  own stub only when it finds no `__tcfapiLocator` frame.

With their file only blocked, the wall is gone too, but `__tcfapi` stays
the page's stub and queues forever.

**Not yet tested under uBO itself.** The script tag is
`crossorigin="anonymous"`, and a uBO user resource is served as a `data:`
URL. The Chrome runs above used the resource as the file's response, with a
CORS header. A plain HTTP redirect to `data:` fails, as the Fetch spec
requires, but uBO's redirect is made by the extension, which Chrome treats
differently. If it does fail, the file is still blocked: no wall, as
measured, but `__tcfapi` left to the page's stub.

A `##+js(rcs-reject)` form would not help. At document_start there is no
body for the locator frame, so the page's inline stub finds none and
replaces `__tcfapi`.

## Filters

```
||components2.corriereobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js
||components2.gazzettaobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js
```

The tag manager and its `*-CMP-feature` chunks are left alone: they carry
the page's other wiring, and without `CmpRcs` they build no wall.
