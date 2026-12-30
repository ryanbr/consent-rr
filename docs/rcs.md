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
| vendor list | 189, policy 5, the list bundled in `v6`, their default CMP. Re-read 29 December 2026: still 189, `lastUpdated` 10 December, while their `v5` - reached only with `?tcfVersion=v5` - has moved to 191 (`lastUpdated` 24 December), the published list. It bundled 190 on 23 December, so **v5 tracks the list and v6 does not**. The string follows v6, because that is the CMP a page gets without the parameter, and `gvl-check` pins it for that reason rather than reporting it behind |
| publisherCC | IT |
| consentLanguage | IT for an Italian browser, EN otherwise, as their `denyAll` sets it |
| created, lastUpdated | the start of the UTC day |
| eventStatus, cmpStatus | `tcloaded`, `loaded`: their returning visit |
| addtlConsent | `"2~"` |

The list version is a snapshot of the one in their file, which they rebuild:
a string citing an older list is still valid, and grants nothing either way,
so a lag is harmless. Until rcs 1.0.2 it said 187.

`getTCData` carries their fields only, with no `publisher` and no
`outOfBand`, and their maps carry only what is set, so a refusal's are
empty. `getVendorList` and `getInAppTCData` get no answer, as with theirs,
and the version argument isn't checked. `setGdprApplies` gets no answer
either: their CMP takes it from a page to override the regulation, and this
already answers with a refusal, which an override could only undo, as with
opencmp's. Listener ids count from 1, and
`removeEventListener` compares loosely, as theirs does.

Their own refusal discloses all 1039 vendors in their list and adds six
publisher restrictions. This one discloses no vendor and restricts nothing:
a vendor not disclosed has no basis at all.

## euconsent-v2, and nothing else

Their refusal writes `euconsent-v2` and `pubconsent-v2` on the parent domain
for a year, plus their `cpmt` cookies (`__chkVLST`, `__GDPR<site>`,
`__CP<site>`, `_pc_cpwall`, and later `__ric`/`cpmt_xa`).

The resource writes `euconsent-v2` only, holding the refusal it answers
with. It goes where theirs goes: the site's last two labels as the domain
(so `style.corriere.it` shares `corriere.it`'s), path `/`, a year, and
`SameSite=None; Secure` on https. Any string already there is replaced,
including an accept left by their own CMP.

**Which it did not do, in two independent ways** (1.0.3). A cookie is
identified by its name, its domain *and* its path, so writing one replaces
only a record carrying the same three - and a visitor's can carry others. A browser also hands this document every cookie whose path
is a prefix directory of its own, and orders the deeper one *first*, so a
survivor is not merely stale - their video manager reads it **ahead of** the
refusal. Both faults, measured:

| a record already there | 1.0.2 | 1.0.3 |
| --- | --- | --- |
| `path=/`, their domain | replaced | replaced |
| `path=/`, host-only | **2 copies, stale first** | replaced |
| `/moda/news/`, host-only | **2 copies, stale first** | replaced |

The first row is what the write handled, and it is also the row the test for
this covered - which is why both faults sat here unseen. The second is nothing
to do with paths: the write carries `domain=.corriere.it`, and a browser keeps
a host-only cookie apart from a domain one, so it never replaced a host-only
record even at the root. The third is the path chain. The sweep now clears
every path a browser matches, host-only and their domain both, before writing.

`euconsent-v2` is the IAB's own name, so the CMP that left the record need not
have been theirs - but unlike the other families with this fix, the argument
is not needed here: replacing what is already there is this resource's own
documented behaviour.

**And the console says whether the cookie really went** (1.0.3). The write was
never read back, so the line said `stored=euconsent-v2` whether or not
anything was stored - on a host whose last two labels are a public suffix
(`www.example.co.uk` gives `.co.uk`, which a browser refuses) it claimed a
record that was not there, and the same went for cookies turned off or a quota
refusal. It now reads the name back and says `stored=failed` when the jar
disagrees. Their video manager builds no player without this cookie, so
whether it is really there is the one thing worth reporting.

It's needed because their video manager (`rcs_video-manager/v3`) builds no
player without the cookie: "Euconsent not available: no player." That
applies on corriere.it and gazzetta.it, not on their smaller titles
(youreporter, oggi, iodonna, amica, abitare and others). Measured in Chrome
on a video.corriere.it clip: without the cookie the poster stays and
nothing plays; with it the clip plays.

Read in their v3 on 2026-12-23, the check is `Boolean(getCookie("euconsent-v2"))`
- presence, not content, so it never looks at the TC string or the vendor list
version. It is also only half the gate on Gazzetta:

```js
const [ e, t ] = await Promise.all([
    !c() || d(),                                  // d(): the cookie is there
    i2({ predicate: ( ) => !(( ) => {             // t: no wallReject
        if ( !gazzetta.isVideo() || !window.isLeaf ) { return false; }
        try { return null !== localStorage.getItem("wallReject"); } catch { return false; }
    })(), delta: 100, timeCap: 15e3 }),
]);
return e ? t || warn("Consent wall rejected ( wallReject ): no player.")
         : warn("Euconsent not available: no player."), e && t;
```

So on a **gazzetta.it video leaf** with `localStorage.wallReject` set, the poll
never satisfies, times out after 15 seconds and the player is refused whatever
this resource wrote. Nothing here touches localStorage - a test pins it at
zero keys - and `wallReject` appears nowhere in their `rcs_iabtfc2` bundles
(v5 or v6), only as that one `getItem` in the video manager. **What writes it,
and whether anything clears it, is unestablished**: it is in the per-site
CMP-feature chunk, which both sites load as a content-hashed webpack chunk, so
it cannot be fetched by name - `rcs_cor_features`, `rcs_gaz_features`,
`rcs_orchestrator`, `rcs_gaz_my-gazzetta` and `rcs_gaz_prospect-retarget` were
each checked and hold neither `wallReject` nor `CmpRcs`.

Left alone deliberately. Clearing the key would be this resource's first
localStorage write, against a value recording the visitor's own earlier
refusal, whose lifecycle has not been read. If a "video will not play on
Gazzetta" report arrives, `localStorage.wallReject` on a video article is the
first thing to look at.

The cookie's presence turns on what their own refusal turns on:

- their tag manager loads Prebid (Rubicon), which then reads the refusal
  from `__tcfapi`;
- their orchestrator's SpeedCurve performance monitoring runs;
- Piano's mobile showcase runs;
- on their smaller titles, their anti-adblock script (`rcs_anti-adblocker-verticali`)
  loads. It isn't tested against a blocker here.

`pubconsent-v2` and the `cpmt` cookies are not written. What reads them is
their wall code, which doesn't run, plus Tealium's `privacyok` check, which
then stays false, and labels their data layer copies.

Their Adobe chunk pushes a Google consent mode default only when
`__cmpAcceptedPurposes` is non-empty. Their own refusal writes it empty, so
neither theirs nor this pushes one.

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
||components2.rcsobjects.it/rcs_iabtfc2/$script,redirect=rcs-reject.js
||la7.it/la7_iabtcf2/*index.min.js$script,redirect=rcs-reject.js

### A third components host, and it is the one they actually name

`components2.rcsobjects.it` answers `rcs_iabtfc2/v6/index.min.js` with the same
**1425581 bytes**, md5 `989e1716c86ccdbd04cc82c0190d7a96`, as corriereobjects
and gazzettaobjects do, and it is the host their own consent bootstrap points
at. That bootstrap is `rcs_cpmt/v1/distro/<site>_ct.js`:

```js
cpmt.data.cmp_file = cpmt.dev
    ? "//dev-components2.rcsobjects.it/rcs_iabtfc2/v6/index.js"
    : "//components2.rcsobjects.it/rcs_iabtfc2/v6/index.min.js"
```

Read off three sites, all three naming rcsobjects for the CMP:

| site | bootstrap | `data.pid` |
|---|---|---|
| `cairorcsmedia.it` | `corriereobjects.it/rcs_cpmt/v1/distro/cairorcsmedia_ct.js` | 5372 |
| `giroditalia.it` | `rcsobjects.it/rcs_cpmt/v1/distro/giroditalia_v2_ct.js` | 6975 |
| `trekking.it` | `rcsobjects.it/rcs_cpmt/v1/distro/trekking_ct.js` | 16110 |

cairorcsmedia is the instructive one: its bootstrap comes from corriereobjects,
which the rules already covered, and it still points the CMP at rcsobjects,
which they did not. So covering the bootstrap's host says nothing about
covering the CMP's.

**`rcs_cpmt` is left alone**, like the `<Site>-CMP-feature` chunks and la7's
`cmp_v7.js`. It injects the CMP as a `<script id="cmpFile">` and then does:

```js
e.onload = function () {
    window.addEventListener("purposeReady", function () {
        try { window.cmp = new CmpRcs(cpmt.data.gdpr_conf) ...
```

so with the CMP replaced, `purposeReady` never fires and `new CmpRcs` is never
reached. It is also the file that **builds the banner** - `banner_text` with its
`[PREFERENCES_PARTNERS]` and `[NUMERO_PARTNERS]` placeholders, into a
`div#_cpmt` - which is worth knowing, because it means the banner markup does
not come from the CMP at all. It still does not survive: the substitution reads
`cmp.getVendorNumber()` **before** `createElement("div")`, and `window.cmp` only
exists inside that listener, so the build throws before anything is appended.
A `style#_cpmt-css` is injected earlier and is all that remains.

### La7 serves the same CMP first-party

Reported as a popup still showing on `tg.la7.it`, where the two rules above
cannot reach it. It is the same CMP, deployed by the same owner - Cairo
Communication holds both RCS MediaGroup and La7 - under its own prefix:

| | RCS titles | La7 |
|---|---|---|
| prefix | `rcs_iabtfc2/` | `la7_iabtcf2/` (note the different spelling) |
| host | `components2.corriereobjects.it` | `www.la7.it`, first-party |
| constructor | `rcs_iabtfc2/v6/index.min.js` | `la7_iabtcf2/v7/index.min.js`, 1459898 b |
| glue | `<Site>-CMP-feature` chunk | `la7_iabtcf2/cmp_v7.js`, 41963 b |

That it is the same file is not inferred from the path. The 1.4 MB bundle is
UMD, and its export name is the global this resource stands in for:

```js
define("CmpRcs",[],s) ... exports.CmpRcs=s() ... e.CmpRcs=s()
```

So the rule takes **only the constructor**, as it does on the RCS titles, and
leaves `cmp_v7.js` alone for the same reason the `<Site>-CMP-feature` chunks are
left alone: it holds the page's other wiring, and without `window.CmpRcs` it
never builds the wall.

**Read their glue before trusting that.** `cmp_v7.js` is where the construction
happens, and it is the same shape as on the RCS titles:

```js
window.addEventListener("purposeReady", function () {
    window.cmp = new CmpRcs({ "notice": { ... } })
```

`purposeReady` is fired by the constructor bundle, which the rule replaces, so
the listener never runs and `new CmpRcs` is never reached. The file holds no
`try`/`catch` at all and never injects a script of its own, so there is no
fallback path waiting behind it.

The `*` is deliberately **not** anchored to a version directory, so
`la7_iabtcf2/index.min.js` matches as well as `la7_iabtcf2/v7/index.min.js`. It
was checked against `cmp_v7.js`, the site's own
`sites/all/themes/bootstrap/js/index.js`, and a same-path url on another host -
none of the three match. A rename of the bundle itself would still slip
through, which the prefix rules on the RCS titles would have caught; the
narrower shape is the price of leaving `cmp_v7.js` alone.

**What this costs on la7, which the RCS titles do not have.** Their glue also
exposes an on-demand opener:

```js
window.showCmp = function () { if (!window.cmp) { window.cmp = new CmpRcs({ "showBanner": false, ... }) } }
```

With the constructor replaced, a visitor who clicks a cookie-settings link that
calls `showCmp()` gets an uncaught `ReferenceError`, because there is no
`try`/`catch` around it. `showBanner: false` says that call opens the
preferences panel rather than the wall, so what is lost is the ability to
reopen preferences - on a page whose consent has already been refused on the
visitor's behalf. Recorded rather than fixed: defining `CmpRcs` to make that
link work would mean defining the constructor the whole approach depends on
being absent.

Their glue also returns early, building nothing, on `/privacy`,
`/cookie-policy` and any path containing `a7/privacy`.

**Two other consent surfaces live on that page and this rule is not either of
them.** `fundingchoicesmessages.google.com/i/pub-1003797122955615` is Google
Funding Choices, already covered by `filters/fundingchoices.txt`; and the
page's own `privacy_ok` reads Drupal's `cookie-agreed`, from the EU Cookie
Compliance module, which is site code rather than a CMP and is covered by
nothing here.
```

The tag manager and its `*-CMP-feature` chunks are left alone: they carry
the page's other wiring, and without `CmpRcs` they build no wall.
