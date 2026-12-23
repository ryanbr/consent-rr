# Civic Cookie Control

Part of [consent-rr](../README.md).

```
||cc.cdn.civiccomputing.com/9/cookieControl-9*.js$script,redirect=civic-reject.js
```

The page drives this one. It loads the script and then calls
`CookieControl.load({...})` with its whole configuration inline - the categories,
their `onAccept` and `onRevoke` callbacks, the cookie settings, and whether the
IAB module is on - so everything the stub answers with is the site's own, and
none of it has to be guessed at.

`CookieControl` is in place before that call and carries their method set:
`load`, `update`, `config`, `info`, `getCategoryConsent`, `changeCategory`,
`toggleCategory`, `open`, `hide`, `notify`, `acceptAll`, `rejectAll`, the
`getCookie` / `getAllCookies` / `saveCookie` / `delete` helpers, `geoInfo` and
`geoTest`. The decision goes into their `CookieControl` cookie as plain JSON
(see below) - `necessaryCookies`, `optionalCookies` keyed by their own
`_validCookieName` (the name with separators stripped, so `marketing (social)`
becomes `marketingsocial`), `statement`, `consentDate`, `consentExpiry`,
`interactedWith` and `user` - scoped to the registered domain, `SameSite=Lax`,
for the site's `consentCookieExpiry` or 90 days. An existing record's `user` and
`consentDate` are kept, so a site does not see a decision made afresh each load.

`interactedWith: true` is what does the work: their `finaliseSetup` only builds a
notification when it is false.

One difference from what their own script writes, and it is deliberate: a real
refusal leaves `optionalCookies` **empty**, where this names every category as
`revoked`. Their code accepts anything that is *not* revoked - a `ccpa`-mode site
does that to every category on load, and a `gdpr`-mode one to any category whose
`lawfulBasis` is legitimate interest - so an empty map hands those straight back.
Everything else matches field for field, down to the uuid shape.

The record goes in as **plain JSON, not percent-encoded** - their `saveConsent`
passes `configuration.encodeCookie` as the encode flag and it is false by
default. That is not a detail: sites read this cookie back with their own
helpers, and those do not decode. Goldsmiths runs `JSON.parse` straight over the
raw value and asks whether a category is accepted, so an encoded record throws
there and the site concludes nothing was consented to - which is exactly what an
earlier version of this resource caused. Where a site sets `encodeCookie`,
theirs encodes and so does this. (Osano's cookie is the other way round: theirs
is encrypted, so the plain JSON written there is percent-encoded to keep a
`Cookie` header well formed. The rule is the CMP's own format, not a preference.)

## The IAB layer

Unlike the other consent managers here, this one needs no guessing: the IAB
module is a paid option and the page declares it as `iabCMP: true`. With it off
their script installs no `__tcfapi` at all, and neither does this. With it on,
`__tcfapi` goes in with cmpId 259 and cmpVersion 9, their `update` / `ping` /
`getTCData` / `addEventListener` / `removeEventListener` set, the
`__tcfapiLocator` frame and the `postMessage` bridge - and the TC string goes
where theirs goes, into `iabConsent` inside the same cookie, which their reader
takes verbatim when no compressed `addtlConsent` sits beside it. The separate
`CookieControlTC` cookie follows `setCookieControlTC`, as theirs does.

A refusal here turns **legitimate interest off as well**, which is where this
differs from the OneTrust and InMobi resources: their `_defaultStore` has every
purpose consent and legitimate interest false, and their reject-all leaves them
that way.

## Sites that withhold content

Refusing is the point, but a site may gate its videos, maps or embeds on one of
its own categories and show a placeholder until that category's `onAccept` has
run. Goldsmiths does exactly that, from the configuration on its own page:

```js
{ name: "embedded", label: "Embedded content", …
  onAccept: function() {
      dataLayer.push({ civic_cookies_embedded: "consent_given", … });
      document.dispatchEvent(new Event("embeddedConsentGiven"));   // the page listens for this
  } }
```

The category is the site's own, so no resource can know its name.
`civic-reject-unblock.js` decides from what the site called it:

```
||cc.cdn.civiccomputing.com/9/cookieControl-9*.js$script,redirect=civic-reject-unblock.js:10,domain=example.com
```

The `:10` raises its priority above the plain `civic-reject.js` rule in
`filters/civic.txt`, which matches the same request.

**On Brave this filter is redundant**: its own list already points civic at
`civic-reject-unblock.js` by default, and carries no rule naming
`civic-reject.js` at all. The README says which families that applies to.

It accepts the categories whose name and label do not read as tracking, and
refuses the ones that do - `analyt`, `statistic`, `performance`, `advertis`,
`marketing`, `targeting`, `tracking`, `remarket`, `personali[sz]`. On
Goldsmiths that is `embedded` accepted, `analytics` and `advertising` refused,
so the videos play while the two `gtag("consent", "update", …)` calls their
other categories make are never run.

**This is the one thing in the repo that is guessed at rather than read off
somebody's code**, so the console line prints both lists:

```
[consent-rr] civic-reject-unblock 1.4.0 mode=gdpr revoked=analytics,advertising accepted=embedded iab=off cookie=written
```

Plenty of sites park their embeds under a category called `marketing`, where
that guess refuses the thing you wanted, and nothing overrules it. The IAB layer
still refuses: unblocking a site's own content is no reason to consent for a
vendor list.

**With the IAB module on, nothing is freed and no `onAccept` runs** - and that
is their own behaviour, not a decision here. Their `initialiseSetup` opens the
whole accept path with `if(!1===t.iabCMP)`; the else branch,
`else if(!0===t.iabCMP)`, fetches the vendor list and goes straight to
`finaliseSetup`, calling `_optionalCategoryAccept` nowhere. All three of their
load-time call sites are inside the first branch, and the other two,
`consentChange` and `consentAll`, want a visitor who clicked something. So on
such a site their script frees no parked tag until somebody interacts, and
there is no interface here to interact with.

1.4.11 freed them, on the reasoning that the gate guarded no property access -
true, and beside the point. 1.4.12 puts it back and quotes their condition, and
the console line now reports what was accepted rather than what the name guess
would allow, so a site owner reads `revoked=` for every category instead of an
`accepted=` that did nothing.

**Their `mode: "hidden"` frees nothing either** (1.4.13), and that branch is
taken before everything above: it runs every category's `onAccept` and calls
`_optionalCategoryAccept` nowhere. So the unblock keeps its own callbacks
there, which are fewer than theirs, and stops copying `data-src` into `src`.
Found by reading the same file as the IAB branch, and the same fault - freeing
where their own script does not.

**A filter cannot name the categories, since civic 1.4.7.** Before that,
`+js(civic-reject, embedded)` filled three `{{1}}` placeholders in the code. An
engine fills those in as plain text - Brave's escapes `"` but not `'`, and uBO
before 1.75.1 escaped nothing - so an argument such as
`x' ]; alert(document.domain); void[ 'y` ran as code, from any list that can
write a `+js()` line. uBO 1.75.1 and later fill in nothing at all, so the names
had already stopped working there.

## Deliberate gaps

- **The rule is scoped to their 9 line, and that is the point.** It matches
  `/9/cookieControl-9*.js`, which covers every build they serve - 9.0 to 9.12,
  with `9.x` an alias for the newest and `/10/`, `9.12.1` and an unversioned
  `cookieControl.min.js` all 404 today. Everything this answers with was read
  off that line. A major 10 could move any of it, and a stub that keeps
  standing in across a rewrite is worse than one that stops applying, so the
  rule is left to stop. Worth knowing that Brave's own list is not scoped that
  way: `||civiccomputing.com^*/cookieControl-` would hand a future
  `cookieControl-10` this 9.x stub.

- **Nothing is freed and nothing is deleted** under a plain refusal. A tag
  parked for a category carries `data-cc-category` and `data-src`, and their
  script frees it by copying `data-src` into `src` when that category is
  accepted. None is, so parked tags stay parked - but for a category named in
  the filter or let through by `civic-reject-unblock`, as above. Their
  `deleteAll` - which removes every cookie outside the consented set on each
  load - answers `false` here: that is the blocking half
  of this CMP, uBlock Origin is doing it, and deleting a visitor's cookies is not
  a consent stub's to do.
- **A `data-src` that runs as code is not copied into `src`** (1.4.10). Any
  spelling of `javascript:` has been refused since 1.4.8; a `data:` url on a script
  is refused too, because there it is code the page's own origin runs, and
  their blocker parks third-party network tags, so a `data:` url is never the
  real url of a parked one. The refusal is the shared one every family here
  asks, and it was already consentmanager's and sirdata's own rule before it
  was this one's. An unblocked category still frees a real web address, and a
  `data:` image on an img is still a real inline image. Found by scanning the
  built resources, not by a field report.
- **The category callbacks are not called.** Their own load calls `onAccept`
  only for accepted categories, and `onRevoke` only when somebody changes one.
  Nothing is accepted and nobody changed anything, so neither fires, except
  `onAccept` for a named or unblocked category. `onLoad`
  does, a second later, as theirs does.
- **The decision cannot be changed from the page.** `changeCategory`,
  `toggleCategory`, `acceptAll` and `rejectAll` answer without doing anything -
  theirs re-render a panel that was never built. A site whose own preferences
  page is built on those calls will find them inert, so a category that has to
  be on is named in the filter instead.
- **The vendor list version is a snapshot**, 190 in December 2026. Theirs
  fetches the list and follows it; a string citing an older one is still valid,
  and a refusal grants nothing either way. (Until civic 1.4.6, `tcfPolicyVersion`
  was answered as 4 beside a string carrying 5, copying their 9.11; their 9.12
  answers 5.)
- **No API key check, and no claimed location.** Theirs will not start without
  validating the key against `apikeys.civiccomputing.com`, which also returns
  the visitor's country. `geo` is `null` and `geoInfo()` answers `false`.
- **Version 9 only.** Version 8 is a different, much smaller build and the
  filter deliberately does not match it.
