# OneTrust: what the stub actually does

Part of [consent-rr](../README.md).

The surface was read off OneTrust's own `otSDKStub.js` and `otBannerSdk.js`, so
page code cannot tell it apart from a return visit. No OneTrust code is
reproduced.

- `window.OnetrustActiveGroups` and `window.OptanonActiveGroups`, both as
  `,C0001,C0002,` — the SDK's exact format.
- `window.OneTrust` and `window.Optanon`, one object, assigned *over* anything
  the page preset there (a site can set `geolocationResponse` before load, and
  the real SDK keeps it).
- `OptanonConsent` and `OptanonAlertBoxClosed` cookies, with the fields the SDK
  writes, including `interactionCount=1` and `intType` (`1` is its
  "Banner - Allow All", `2` its "Banner - Reject All"). An existing `consentId`
  is reused so a site does not see a brand new visitor on every page load.
  Their SDK names every group the tenant has; this learns a site's own ids
  (`C0007`, `SPD_BG`...) only as the page shows them, so `OptanonConsent` is
  written again whenever that list grows - in the same `consentId`, with
  `OptanonAlertBoxClosed` left as it was - and a server reading the cookie
  answers as the page's globals do. Until onetrust 1.6.0 and zdconsent 1.0.10
  it named only the groups known at install, so under accept a later group was
  missing from the cookie while the page was told it was consented. A first
  record is stamped with their current SDK version, `202612.1.0`.
- `dataLayer` seeded or pushed with the SDK's own `OneTrustLoaded` /
  `OptanonLoaded` events, plus the `OneTrustGroupsUpdated` entry the banner half
  adds once consent is announced, so GTM triggers still fire. The two load
  events are pushed again after that entry, as their banner SDK's `Init` pushes
  them after the stub's, so a page that set `dataLayer = [...]` after the tag
  still has them (since onetrust 1.6.7). Where their real stub ran first and
  pushed the pair itself (`otStubData.gtmUpdated`, a tenant without Consent
  Mode), the first pair is left to it, so there are two pairs, as theirs makes,
  not three. Where it ran without pushing (a tenant with Consent Mode) theirs
  makes one pair, and so does this: onetrust 1.6.7 and 1.6.8 pushed two there. On a return visit that stub also announces the stored groups -
  `consent.onetrust`, `OneTrustGroupsUpdated`, and its data layer entry - and
  their banner SDK does not again; under reject and accept neither does this
  since onetrust 1.6.8 and zdconsent 1.0.18, where before GTM heard
  `OneTrustGroupsUpdated` twice. reject-unblock still does, as it reports
  every group where the stub reported the refusal. A site's own
  setting on the stub tag is honoured as their stub honours it:
  `data-dLayer-name` (or the same name as a query parameter on its `src`)
  picks the array, and `data-dLayer-ignore` turns the pushes off.
- `GetDomainData().Groups`, one entry per group with its `Status`, carrying
  both `CustomGroupId` and `OptanonGroupId`, the same id, as their domain data
  does. Tealium's OneTrust consent integration (`onetrust-2.2.0`) matches the
  groups in the data layer's `OnetrustActiveGroups` against `OptanonGroupId`;
  until onetrust 1.6.2 and zdconsent 1.0.12 it was missing, so Tealium found no
  consented group at all - under accept no Tealium tag fired, and under reject
  not even those gated on `C0001`. Under `reject-unblock` Tealium now sees
  every group, as GTM already did, since the page is told every category.
- **Their stub's postMessage bridge retired, as their `otTCF.js` does.**
  Where OneTrust's real stub ran first - the resource served at
  `otBannerSdk.js`, or the stub excepted by another list - its bridge,
  `window.receiveOTMessage`, is still listening, and it never calls
  `__tcfapi`: it answers a framed `ping` itself with `cmpStatus: "stub"` and
  parks everything else on `__tcfapi.a`. Their `otTCF.js` removes that listener
  and deletes the name when it takes over (`initializeTCF`); until onetrust
  1.6.3 and zdconsent 1.0.13 this did not. A framed `ping` was answered twice,
  "stub" first, and every other framed call was also parked on the resource's
  own `__tcfapi.a`, where nothing drained it, keeping the calling frame's
  window alive. Checked end to end on The Verge's IAB TCF tenant: their
  real stub, their domain JSON, the resource at `otBannerSdk.js`, the calls
  their stub parked replayed as `tcloaded`, one reply per framed call.
- **OneTrust's CCPA tag, `otCCPAiab.js`, still writes an opt-out.** That
  separate script provides `__uspapi` and writes the `usprivacy` cookie vendors
  read, from `OnetrustActiveGroups`: opted out unless every group on its
  `ccpa-opt-out-ids` is active. `onetrust-reject-unblock.js` tells the page
  every group, so where that list named one it knew (`C0004`) the cookie said
  `1YNN`, not opted out of sale, until onetrust 1.6.10 and zdconsent 1.0.20.
  Those groups are now learnt from the tag and left out of what the page is
  told under reject-unblock; the cookie says `1YYN`. Under accept a custom one
  (`USP`) is consented like any other group, where before the cookie said
  `1YYN` there too. A tag added after the page is ready - GTM adds it so - is
  read the moment it goes in, before it can run (since onetrust 1.6.11 and
  zdconsent 1.0.21); until then the scan's 100ms batch could come after it,
  and the cookie said what it said before.
- **Served for their standalone `tcf.stub.js` or `gpp.stub.js`, it is a stub
  until `otSDKStub.js` comes** (since onetrust 1.6.13 and zdconsent 1.0.23).
  Sites put those two above `otSDKStub.js`, and the list redirects them now.
  Installing from the earlier tag would make that install the one that counts:
  a per-site override on `otSDKStub.js` - accept, reject-unblock - would find
  the resource already there and stop, and the `data-dLayer-*` settings on
  the `otSDKStub.js` tag would go unread. So it puts up a `__tcfapi` or
  `__gpp` that holds calls, where the page has none yet, and leaves the
  install to the `otSDKStub.js` tag, waiting for one still loading. The GPP
  one carries a `__gppLocator` frame and relay, as theirs does. Where their
  real stub runs there instead - another list's exception - nothing is
  installed over it: it keeps the `__tcfapi` and `__gpp` it finds and parks
  calls on them, where their own modules take them from, and it puts up no
  GPP frame or relay beside a `__gpp` already there - nor does the IAB
  library their GPP module is built on - so the stub's are the ones. Where
  no `otSDKStub.js` tag comes at all - a tag manager uBO's lists stopped was
  to add it - it installs itself once the page is parsed: a way in the
  redirect on `otSDKStub.js` never had there.
- **Google Consent Mode is updated where the page uses it** (since onetrust
  1.6.12 and zdconsent 1.0.22). Where a tenant has it on, their banner SDK
  sends `gtag('consent', 'update', ...)` on every load with a stored decision,
  never a default. Which key follows which group is in the tenant's
  configuration, which this never reads, so the page's own `consent default`
  in the data layer is taken as the sign: then `ad_storage`,
  `analytics_storage`, `functionality_storage`, `personalization_storage`,
  `ad_user_data` and `ad_personalization` go `denied` under reject and
  reject-unblock, `granted` under accept - through the page's `gtag`, or
  pushed as `gtag` pushes where it has none. `security_storage` is left to
  the page: tenants map it to the strictly necessary group. `data-dLayer-name`
  and `data-dLayer-ignore` are followed. Before, a page whose default was
  `granted` kept it under reject, and one waiting on the update under accept
  stayed denied.
- **Both GPC fields in `OptanonConsent` follow the browser in every mode**
  (since onetrust 1.6.14 and zdconsent 1.0.24). Their SDK writes
  `isGpcEnabled` and `browserGpcFlag` on every load from
  `navigator.globalPrivacyControl` - `populateGPCSignal` and
  `populateGPCBrowserSignal` - whatever the decision; Allow All never touches
  them. Accept used to write `isGpcEnabled=0` on a GPC browser, which their SDK,
  on any later load where it ran, would read as GPC newly turned on: it would
  revoke the groups set to honour GPC and log a "GPC value changed"
  transaction. Theirs also needs a group the tenant set to honour GPC before it
  writes `1`; that setting is in the configuration this never reads, so the
  signal is taken as honoured.
- **The TCF layer answers as their loaded `otTCF.js` does** (since onetrust
  1.6.7 and zdconsent 1.0.17): calls queued on the IAB's own `@iabtcf/stub`,
  which keeps its queue in a closure and hands it back from `__tcfapi()`, are
  drained and answered the way `otTCF.js` drains them, where before only a
  queue on `__tcfapi.a` was and the rest never heard back; `ping` answers
  `apiVersion: "2"`, as `otTCF.js` does (their stub's `"2.0"` comes only with
  `cmpStatus: "stub"`); versions `0` and `"2"` are taken, as theirs takes
  them; and `removeEventListener` calls back `(removed, true)`. `InsertHtml()`
  with an id that names nothing still shows and removes what its options name
  and still calls back, as theirs does, instead of leaving a page waiting.
- `InsertScript()` and `InsertHtml()` gated per category the way
  `canInsertForGroup()` is, so a strictly-necessary insert still goes in while
  everything else is refused, and `options.ignoreGroupCheck` still overrides.
  The target is an element **id**, as theirs looks it up with `getElementById`
  (and `"head"` or `"body"` for a script); a CSS selector such as `#player`
  is still accepted after that, but a bare word is only ever an id, never a
  tag name, so a missing `#main` cannot empty the page's `<main>`. Inserted
  markup goes in a `div` of its own, as theirs does, and
  `deleteSelectorContent`, `makeSelectorVisible`, `makeElementsVisible` and
  `deleteElements` do what their names say - the last two by id only.
- `BlockGoogleAnalytics(property, group)` sets `window['ga-disable-<property>']`
  to whether the group is refused, which is how analytics.js is told to stay off.
  A call naming no group is refused, as theirs refuses it. It answers from the
  stored decision, so `onetrust-reject-unblock.js` keeps analytics.js off too:
  that flag decides what is sent, and what is sent carries the refusal.
- `OneTrustGroupsUpdated` dispatched on `window` with the granted ids, and
  pushed to the data layer.
- `window.OptanonWrapper()` called once, after that, as their banner SDK calls
  it after their stub has told the groups; kept looked-for a few seconds
  because pages often declare it after the SDK tag.
- Server-rendered banner markup (`#onetrust-consent-sdk` and friends) removed,
  as it arrives.
- The IAB **GPP** layer, the US counterpart, which `otSDKStub.js` installs
  itself: `window.__gpp` (`ping`, `addEventListener`, `removeEventListener`,
  `hasSection`, `getSection`, `getField`, plus the `queue` and `events`
  accessors), the `__gppLocator` frame and the `__gppCall` bridge. The section
  is `usnat`: refusing asserts the sale, sharing and targeted-advertising
  opt-outs, accepting declines them, and the Global Privacy Control bit carries
  the browser's own signal either way, since that is a fact about the request
  rather than part of the decision. `getGPPData` is refused, as it is not a
  command in GPP 1.1 and the reference implementation refuses it too.
- The IAB **TCF** layer the SDK installs when a tenant enables it: `window.__tcfapi`
  (`ping`, `getTCData`, `getInAppTCData`, `addEventListener`,
  `removeEventListener`), the `__tcfapiLocator` frame and the `postMessage`
  bridge framed vendors use, calls a page stub parked on `__tcfapi.a` answered,
  and the TC string stored in `eupubconsent-v2`.
- Both halves of the SDK's `substitutePlainTextScriptTags()`: a
  `script[type="text/plain"]` gated on a category is replaced by a live copy of
  itself, and a tag carrying `data-src` gets its `src` back. As in
  `reactivateTag()`, only the tag's own categories decide, never the mode - so a
  tag gated on nothing but `C0001` is revived by reject too, while one naming
  `C0004` as well stays parked. Categories are read from `optanon-category-*`
  and `ot-vscat-*` class names, including ids the site invented, and a
  `MutationObserver` keeps handling tags added later.
- Tags a site parked itself rather than letting `OtAutoBlock.js` do it: the
  categories in a `data-optanon-category` attribute, the source in `data-src` or
  base64 in `data-obfuscated-src`, which is moved across and decoded the way such
  a loader does it. Every category a tag names still has to be consented, as
  `canInsertForGroup()` requires - a site's own loader may only ask whether *any*
  of them is, but being that loose would load an advertising tag off the back of a
  consented necessary one.
- A parked script whose source comes out a `data:` or `javascript:` url - its
  own `src`, `data-src` or `data-obfuscated-src` - stays parked (1.6.25), through
  the shared check the other tags are freed with: a blocker parks network tags,
  so neither is ever the real url of one. Under reject this mattered most, since
  `C0001` is always consented.
- Tags `OtAutoBlock.js` parked. The list leaves that script to run: a site
  loads it itself, ahead of the stub, and it parks the trackers on the site's
  own list until every category a tag names is in `OptanonActiveGroups`. It
  never lets anything go, so what the resource reports decides. Reject leaves
  them parked, as a real Reject does; reject-unblock and accept report every
  category, a site's own ids included, and let them all go. Earlier, the
  list sent it to `noopjs`, which let a reject through to every one of them.
  What a site files outside "necessary" - sometimes a payment frame or an
  embed - therefore stays parked under reject; for such a site, the
  `onetrust-reject-unblock.js` override is the fix.
- **A captcha, whatever its category.** A tag whose url reads `captcha` or
  `turnstile` in its host or path, any case, is revived under reject too, as
  the Termly, tarteaucitron, TrustArc and Usercentrics resources let one go:
  a form behind it could never be sent, and there is no banner to change
  that. Its query is not read, and a tag with no url of its own is never
  one. Only a web address counts (1.6.16): `javascript:x//captcha` names one in its path, and a visitor's post can carry it. GE Appliances' tenant files `www.google.com/recaptcha/api.js` under
  `C0004`, so its `OtAutoBlock.js` parks reCAPTCHA under reject.
  The copy carries `data-ot-ignore`, `OtAutoBlock.js`'s own exemption, which
  five tenants' copies honour in their observer and in their `src` and `type`
  setters. Without it, a copy whose page writes `type` before `src` is parked
  again as it is built. In Chrome, on GE's own `OtAutoBlock.js` served from a
  local copy, reject let both reCAPTCHA tags go, the page's and one a script
  made, and left Facebook, YouTube and Pinterest parked. With Cloudflare's
  and hCaptcha's hosts added to a local copy of that list, it let a Turnstile
  iframe in the markup, Turnstile's `api.js` and an hCaptcha frame a script
  made go too, and left both YouTube embeds parked. A captcha url a site
  hides in `data-obfuscated-src` is not read, so it is not one.
  Their built-in list of advertising hosts, which tenants can turn on for
  unlisted hosts, names no captcha host, so a captcha is held only where a
  tenant's own scan listed it. Not handled: a captcha iframe that a script
  makes and puts in a closed shadow root, as Turnstile does with its widget.
  `OtAutoBlock.js` would hold it, and no search of the document reaches it.
  The TrustArc resource wraps its blocker's `createElement` for that; no
  OneTrust tenant seen here lists Cloudflare's host, so it is not built.
  Nor is a captcha a site loads through `InsertScript()` or `InsertHtml()`
  under a refused group: those stay gated by group, as theirs are. No site
  seen here loads one that way, and letting one through would make reject
  do more on no evidence.

## Deliberate gaps

- **The TC string follows the resource**, and its shape is copied from one a
  real OneTrust reject-all wrote: consents all zero, but vendor *legitimate
  interests* left intact, because refusing does not object to legitimate
  interest - that needs a separate action. Policy version 5, and timestamps
  rounded to midday UTC so the string is stable for a day rather than unique per
  page load. Vendor ids are handled as one range to 1500 instead of a bit each.
- **What varies per tenant is left alone rather than guessed.** Four sites
  sampled disagreed on the publisher country (DE, DE, US), on whether a refusal
  keeps legitimate interest at the purpose level (two of three did not), on how
  many vendors keep it (15, 22, 390) and on publisher restrictions (none, none,
  ten). So `publisherCC` is `AA`, the user-assigned code rather than a country;
  a refusal keeps legitimate interest for vendors but not for purposes, the
  majority shape; and no publisher restrictions are written.
  `vendorListVersion` is `178`, which every sample carried. Consent
  language is read off the page's `lang`. The string carries the
  disclosed-vendors segment TCF 2.3 requires and the publisher segment beside
  the core, as a real one does, and vendor ids run to 2000 - a real string
  reached 1650.
- Google's Additional Consent string is written as `2~~dv`, in the
  `OTAdditionalConsentString` cookie and as `addtlConsent` in the TCF answer:
  version, then an empty consented list, then an empty disclosed one. A real
  refusal consents to no AC vendor either - its long tail is a disclosure record,
  not consent. A real acceptance moves some 600 ids into the consented slot,
  which is Google's own global list rather than anything a replacement can
  derive, so neither resource claims them.
- **The IAB layer goes in whether or not the tenant had one.** Plenty of
  OneTrust tenants run with the IAB module off and write no `eupubconsent-v2` at
  all, and a replacement cannot tell which, since that lives in domain data it
  never reads. So those pages get a CMP where they had none, and anything
  probing `window.__tcfapi` - Google's ad stack, mostly - starts taking TCF into
  account. On reject that is the conservative direction, non-personalised or
  limited ads; on accept it grants. It goes in unconditionally because the
  alternative fails worse: a site that gates its player on `__tcfapi` never
  starts without one, with no banner left to click.
- Category sets are tenant-specific - one site defines `C0001` to `C0004` plus an
  IAB stack group, another only `C0001`, `C0002` and `C0004` - so the cookie
  carries `C0001` to `C0005` plus whatever the page's own class names mention -
  and, under reject-unblock, the tenant's own list where it could be fetched.
  Deliberately a superset: a site asking about a category its tenant never
  defined still gets an answer rather than nothing.
- **A group the tenant's rule marks "always active" is still refused.** Their
  Reject All leaves such a group on - `rejectAll` skips any group whose status
  is "always active" - and which groups those are is per rule, in configuration
  this never reads. One tenant's GDPR rule had only `C0001` so, and its
  California rule `C0003` Functional as well. On a rule like that, reject
  stores `C0003` refused, leaves it out of `OnetrustActiveGroups`, and sends
  `functionality_storage` and `personalization_storage` - the two keys that
  tenant tied to `C0003` - as `denied`. Real OneTrust would have all three on.
  Anything the site parks under `C0003` therefore stays parked, which can be a
  chat widget or an embed (a captcha is let go, above). Taking `C0003` as consented instead
  would weaken every reject where it can be refused - the GDPR rules - so it
  is not done here without evidence from real sites. For such a site, the
  `onetrust-reject-unblock.js` override is the fix.
- Sites commonly keep their own record of the choice beside OneTrust's and
  re-prompt until it is set, so both resources set `localStorage`
  `cookieChoiceMade` to `true` - the `cookiechoices.js` convention, which
  OneTrust itself never touches. The key records that a choice was made, not
  which way it went. A site using some other key needs a per-site
  `set-local-storage-item` rule; `filters/onetrust.txt` shows the form.
- **`consent.onetrust` is dispatched once on load, as on a return visit.**
  Their stub fires it with the stored groups as it reads them, before the
  banner SDK - and so before `OptanonWrapper` - has run. A listener the page
  added itself hears it; one added through `OnConsentChanged()` does not, as
  theirs cannot exist yet, so a wrapper that reloads the page on a change does
  not reload it here. Such a callback is added, as itself, once the event has
  gone, so the page can still remove it. `onetrust-reject-unblock.js` fires it after the wrapper
  instead, so a placeholder drawn before it ran is re-checked - but not to
  what `OptanonWrapper` itself registered through `OnConsentChanged()` as it
  ran. That is their documented place for
  `OnConsentChanged(function(){ location.reload(); })`, and hearing the
  re-check on every load reloaded such a page forever until onetrust 1.6.7 and
  zdconsent 1.0.17. Those callbacks join once it has gone, for a real change.
- **`OTConsentApplied` for the call that matches.** Their `AllowAll()` and
  `RejectAll()` fire it at `window` when the decision changes, so once a page.
  Here `AllowAll()` under `onetrust-accept.js`, and `RejectAll()` under the
  reject builds, fire it once, a turn later (where theirs logs receipts it
  fires when the receipt returns); the other call changes nothing and stays
  silent, and so does a visitor whose stored decision is already this one, as
  with theirs. Volksfreund's "accept or pay" wall (rp-online.de, ga.de, wz.de,
  saarbruecker-zeitung.de) calls `AllowAll()` and waits for it before going
  back to the article, so a per-site `onetrust-accept.js` redirect there left
  the reader on a spinner until onetrust 1.6.5 and zdconsent 1.0.15.
- **The site's own location, never an invented one.** `getGeolocationData()`
  answers as their SDK does, from what their stub settles on, in its order: the
  site's own `window.OneTrust.geolocationResponse` (Delta and CBS News set
  one), else the `geolocation` field their SDK keeps in `OptanonConsent`, which
  the resource now carries over instead of dropping. Where their real stub ran
  first (the `otBannerSdk.js` path), the location it settled on wins, and
  `setGeoLocation()` replaces all of it, as theirs does. With none of those it
  answers `{country: '', state: '', stateName: ''}`, their own starting value,
  and nothing is ever looked up. Until onetrust 1.6.4 and zdconsent 1.0.14 it
  always answered empty, so IKEA, which loads Google Analytics only for a
  country it can name, never loaded it.
- Cookies are scoped to the registered domain, as the SDK scopes its own -
  found by probing, since a page has no public suffix list and a cookie set on
  one is refused. A host-only copy would not replace the SDK's, it would shadow
  it: two `OptanonConsent` cookies, and a site taking the first match reads
  whichever is older. Seen happening on a live site.
- **Their do-not-track flag is not reproduced.** Theirs reads it -
  `this.DNTEnabled = "yes" === navigator.doNotTrack || "1" === navigator.doNotTrack`,
  and gives a group the status `dnt` where the group's own `IsDntEnabled` is
  set, which their `checkIfGroupHasConsent` then treats as not consented. A
  refusal writes every group off anyway, so this only shows up in
  `onetrust-accept.js`, which grants a group their own code would have left
  alone. Which groups carry `IsDntEnabled` is tenant configuration that is not
  on the page, so nothing here can tell them apart. Their GPC handling is per
  group in the same way, and not reproduced per group either (the two entries
  below); where GPC does not hang on a group setting it is carried - the
  cookie's two GPC fields, GPP's `Gpc` bit, and a refusal's TC string, which
  drops legitimate interest under it.
- **reject-unblock reads the tenant's group list (1.6.19).** A site's own
  groups can gate content that nothing on the page names until it opens:
  blog.it.playstation.com plays a YouTube embed only once
  `OnetrustActiveGroups` has `SEU21`, checked on the click. So reject-unblock
  fetches the two files their banner SDK reads - `consent/<id>/<id>.json`
  for the default ruleset, then `<ruleset>/<lang>.json` for its `Groups` -
  from where their stub would, beside the tag's `scripttemplates/`, so
  CookiePro's CDN, onetrust.com and self-hosted stubs too (1.6.20) - and
  reports every
  `OptanonGroupId` there, refused in the cookie like the rest. Where it stands
  in for `otSDKStub.js` nothing else on the page contacts OneTrust, so these
  two requests are new there. They carry no cookies and no referrer, so
  nothing ties them to a visitor's record, but OneTrust's CDN still learns the
  visitor's address and which site this is: the site's id is in the url, and
  the browser sends the site's origin with any cross-origin fetch. The
  browser caches both files for a day. Reject
  and accept fetch nothing. Where a list blocks those files, or the tag has no
  `data-domain-script`, it reports what the page shows, as before. Run as a
  scriptlet, ahead of their tag, it looks for the tag again once the document
  is parsed (1.6.25); before that, `+js()` - the only way Chrome can run it -
  never read the list.
- **reject-unblock tells the page every group is on, GPC or not.** Without a
  decision, their SDK leaves a group the tenant set to honour GPC
  (`IsGpcEnabled`) out of `OptanonActiveGroups` on a GPC browser
  (`applyGpcStatusOverride`). Which groups those are is tenant configuration
  that is not on the page, and the only way to honour it blind would be to
  report what reject does - which would end reject-unblock for every GPC
  browser, Brave's included, since Brave sends GPC by default. So the page's
  own scripts and its tag manager are told every group, as without GPC; the
  cookie, the TC string, GPP (with its `Gpc` bit set) and consent mode still
  refuse.
- **Accept grants on every load, so GPC turned on later does not revoke it.**
  For a returning visitor whose browser newly sends GPC, their SDK turns the
  groups set to honour it off again (`gpcValueChanged`). Accept is written as
  an Allow All on every load, so there is never a change for it to see - and
  their own Allow All grants those groups too, where only a banner that closes
  itself (`shouldApplyGpcOverride`, around their implicit `allowAll`) keeps
  them off. Accept is a per-site choice; the GPC fields in the cookie and the
  GPP `Gpc` bit still carry the signal.
- **A page whose CSP omits `data:` for scripts silently refuses a redirected
  resource.** User resources have no extension URL, so uBO serves them as a
  `data:` URI, and `script-src-elem`/`script-src`/`default-src` without `data:`
  blocks it. Nothing of ours runs: no console line, no cookie, no marker - and
  because the real SDK was replaced at the network layer, the banner is gone too,
  which makes it look like the resource worked. Seen on almbrand.dk, whose CSP
  allows `'self'` and named hosts only.

  The scriptlet form is not fetched, so it is not subject to that directive:

  ```
  ||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject.js,domain=example.com
  example.com##+js(cookieinformation-reject)
  ```

  The redirect keeps the real SDK out; the scriptlet supplies the stub. The tell
  is a CSP violation in the console naming a `data:` script, and
  `CookieInformation.consentRR` or `OneTrust.consentRR` being undefined.
- Trusted Types enforcement can likewise block tag revival.
- Accept mode revives advertising tags too, which is what accepting means. uBO
  still blocks the requests they make.
