# Cookiebot

Part of [consent-rr](../README.md).

```
||consent.cookiebot.com/uc.js$script,redirect=cookiebot-reject.js
||consent.cookiebot.eu/uc.js$script,redirect=cookiebot-reject.js
```

`uc.js` is the engine - it defines the API, blocks the tags, writes the cookie
and fires the events. `cc.js` beside it is the dialog and the site's own
configuration, and is never asked for once `uc.js` is replaced.

`window.CookieConsent` and `window.Cookiebot` are one object, as theirs are, and
it carries their default state, which is already a refusal: `necessary` true,
`preferences`, `statistics` and `marketing` false, `consented` false, `declined`
true, and **`hasResponse` true**, which is what stops their banner being built.
The site's configuration is read off their own script tag - `data-cbid`,
`data-framework`, `data-user-country` - so `Cookiebot.serial` answers with the
site's id rather than an empty string.

The cookie is written the way theirs is, with the quotes and commas already
percent-escaped inside the value, which their own reader unescapes:

```
CookieConsent={stamp:%270%27%2Cnecessary:true%2Cpreferences:false%2Cstatistics:false%2Cmarketing:false%2Cmethod:%27explicit%27%2Cver:1%2Cutc:…}
```

Run through their own parser that yields `declined`. A `stamp` already issued is
kept, in their own form only - a base64 hash or their `-1` - since it goes back
into the cookie as written, and a `;` their unescape turned up would cut the
record short (1.0.13); where there is none their placeholder `0` stands in,
because the real one is a hash their server issues and nothing here can compute
it. The region is named only where the site's tag says which it is.

**The US Privacy API answers, as theirs does on every page** (since cookiebot
1.0.3). Their `uc.js` installs `window.__uspapi`, the `__uspapiLocator`
frame and a `postMessage` handler whatever the tenant configured, and answers
`getUSPData` from the record: marketing refused is an opt-out of sale, `1YYY`.
Without it a US ad stack - Prebid's USP module, say - found no CMP and went
ahead with no opt-out at all. Theirs answers `1---` only where the visitor's
country is known and not on their CCPA list, `["us-06"]`; the country here
comes only off `data-user-country`, and where there is none theirs answers as
applying, and so does this. Version `1` is compared strictly, as theirs does;
a framed call is answered only from an `https` origin, to that origin, and
once where the page's own relay answered first.

Their events fire in their order - `CookiebotOnLoad`, then the declined half,
then `CookiebotOnTagsExecuted`, then `CookiebotOnConsentReady` a tick later -
each with its `CookieConsent…` twin and its `CookiebotCallback_…` global. The
consent-mode signals are theirs too, values and all: Google's seven keys with
`security_storage` granted and the rest denied, their developer id,
`ads_data_redaction`, Microsoft's `uetq` and Clarity.

**On every load, as theirs does.** Read again against `uc.js` 2.153.0: their
`triggerOnloadEvents` fires `OnLoad` and then the accepted or declined half for
a stored decision on every page, and their `init` sends the consent modes for
one on every page - so a site's `CookiebotOnDecline` handler and the
`cookie_consent_update` trigger hear a refusal each time, with theirs as with
this.

2.153.0 brought three things over 2.152.0, the version read before it, and none
of them asks anything of this. `isGpcEnabled` and `shouldGpcOverrideStoredConsent`
are new: where `navigator.globalPrivacyControl` is true, a stored record carries a
stamp other than `-1` and granted `preferences`, `statistics` or `marketing`, and
no explicit consent was given on the page, theirs now turns that stored
acceptance into an opt-out and flags one to submit. Their two call sites are the
stored record and the bulk-consent path. The third is `"module"`, added to the
script types their auto-blocking observer admits and to the `preloadMutationScript`
gate. Nothing is stored here but a refusal, so the override has no acceptance to
act on and GPC changes no answer this gives - their `__uspapi` reads it only in
the branch where `hasResponse` is false, which this never takes - and the
auto-blocking path is not reproduced at all. Measured off the Wayback Machine:
2.152.0 served 12 to 14 December at 124,995 bytes, 2.153.0 from the 15th at
126,485, the string and function sets otherwise identical.

**Into the data layer theirs uses.** Their `dataLayerName` is the tag's
`data-layer-name`, else the data layer of a GTM container already on the page,
else `dataLayer`; Google's signals go there, so a site on a renamed layer gets
the denied update where its GTM reads. A layer that is not an array is left
alone, as theirs leaves it, and so is UET's queue once its tag has replaced the
array - theirs is `window.uetq = window.uetq || []`. Before cookiebot 1.0.2
the signals went to `dataLayer` whatever the tag said, and either value was
replaced with an empty array.

**`Cookiebot.loaded`** is false until the events start, and true by the time
`onload` runs, as their `triggerOnloadEvents` sets it - so a page that checks
it before listening for `CookiebotOnLoad` is not left waiting for an event
that has already gone.

**`cookiebot-reject-unblock.js`** (1.0.9), for a site that withholds
something until a category is on. japan.go.jp builds its video player only
when `Cookiebot.consent.preferences`, `statistics` and `marketing` are all
true, so under the refusal its videos open empty, as they do after their own
"deny". This variant answers those three as true to the page, and their own
tag rule then lets the parked scripts, iframes and images go. What is stored
and sent stays the refusal: the cookie is written with `necessary` alone,
Google's consent mode is denied, `declined` is true and the decline events
fire. Un-parking a tag claims no consent, and uBlock Origin still blocks
whatever it asks for.

## Deliberate gaps

- **A tag marked `necessary` runs; everything else stays parked.** Their own
  check tests a tag's categories against `preferences`, `statistics` and
  `marketing` only, so a tag naming none of those is freed. That matches them
  under `data-blockingmode="auto"` and not under `manual`, which is worth
  stating plainly: a stored refusal makes their own
  `this.consent.preferences || this.consent.statistics ||
  this.consent.marketing || (this.declined = !0, this.consented = !1)` take
  the declining branch of `setOnload`, and that branch fires
  `CookiebotOnDecline` without calling `runScripts()`. Their other route to
  freeing, the mutation observer and the `document.write` override, is behind
  `if (this.autoblock && !(preferences && statistics && marketing))`, so it is
  never installed on a manual tenant. Theirs therefore frees nothing there,
  `necessary` included, where this frees it.

  Left standing deliberately. Freeing less needs field evidence and this is a
  reading of their minified bundle, not a site that broke; a tag the site
  marked `necessary` is one it calls essential, so not running it is the
  direction that breaks pages; and their own documentation says `necessary`
  tags always run, which makes this look like a quirk kept out of sight by
  sites not parking `necessary` tags in manual mode - none of
  `intercity.pl`, `iracing.com`, `ucc.ie` or `fractal-design.com` does. Tell
  me if a manual tenant parks one and it matters.
  `script[type="text/plain"][data-cookieconsent]` and the `data-src` /
  `data-cookieblock-src` forms on `iframe`, `img`, `embed`, `video`, `audio`,
  `picture` and `source` are all handled, `ignore` is left alone, and the
  `cookieconsent-optin-…` classes go on either way.
  Freed scripts go one at a time, in document order, as their
  `runScriptTags` does: an external one holds the rest until it loads or fails,
  so a library runs before the inline tag that uses it. The copy loses `async`,
  as theirs does, and a `nomodule` tag isn't waited on. An `onload` the page
  wrote on its tag still runs; theirs assigns its own over it. (Since 1.0.6;
  before, they all went in at once, `async` kept, and an inline tag could run
  ahead of a library still loading.)
  The copy also carries the tag's nonce, which the attributes alone cannot
  give it: a browser blanks the `nonce` content attribute once the document is
  parsed and keeps the value on the property, so the copy reads `node.nonce`
  and sets both, as their `applyNonce` does off `sanitizeNonce(tag.nonce)`.
  Without it a page whose `script-src` names a nonce and no `unsafe-inline`
  refuses the inline script just freed. `e-klase.lv` and
  `domainssaubillig.de` put a nonce on their tag, the latter under exactly
  such a policy, though neither parks a tag for this to free. (Since 1.0.12.)
  A parked script whose `src` is a `data:` or `javascript:` url stays parked,
  through the same shared check the iframes and images are freed with
  (1.0.13).
  The pass runs once, at `DOMContentLoaded`, so a tag parked after it stays
  parked until the page calls `Cookiebot.runScripts()`, which does free it.
  Theirs keeps watching, under `auto`, with the mutation observer and the
  wrapped `src` setters. Nothing seen needs it: a parked tag is one the site's
  own build marked, so it comes in the markup, and the tenants that inject
  late inject the tag itself rather than parked tags.
- **No IAB TCF layer.** Where a site sets `data-framework` to one of the IAB
  values, `uc.js` installs the IAB stub and then loads a separate module that
  implements `__tcfapi`. That module is in neither file, so its identity cannot
  be read off anything and a TC string is not something to invent. Such a site
  is named on the console line - `iab=IAB` rather than `iab=off` - so it is
  visible rather than silent, except where the tag arrives late; see below.
  Tell me if you hit one and it can be built from that site's own module.
  `internations.org` is one, confirmed: its tag is built in
  `_next/static/chunks/12bf8lqv8m-x9.js` with
  `data-cbid="027a2704-49bf-4fec-b7c7-65773549910a"`,
  `data-framework="TCFv2.2"` and `data-culture="EN"`, and the same chunk
  carries the inline `Frameworks.IABTCF2` - 37 allowed vendors, purposes 1-4
  and 6-11, special purposes 1 to 3, features 1 and 3, special feature 1, no
  vendor restrictions. So the framework is really on there and that block is
  live. The module that would answer `__tcfapi` is still not in anything
  served, which is the part that leaves this a gap.

- **A tag injected after `document_start` is read too late for the console
  line.** `internations.org` adds its tag with next/script
  `strategy: "afterInteractive"`, so nothing is there when this runs and the
  line prints `iab=off blocking=manual` on a `TCFv2.2` tenant and is never
  revised. The refusal itself is unaffected - `Cookiebot.consent.marketing`
  is `false` and their own reader of it gets that - but the promise above,
  that an IAB site is visible rather than silent, does not hold on a site
  whose tag comes late. The tag is still found once it lands, through the
  `script[data-cbid]` fallback rather than the id.

- **Their inline configuration is read, but it cannot declare a framework.**
  A tenant may ship `<script id="CookiebotConfiguration" type="application/json">`
  carrying `Frameworks`, `TagConfiguration` and `WidgetConfiguration`. Their
  `loadInlineConfiguration` throws the `Frameworks` section away unless the
  tag has already enabled one - `hasEnabledFramework && Frameworks.IABTCF2 !==
  undefined || (Frameworks = undefined)`, with `hasEnabledFramework` reading
  the tag - so the json configures a framework and never turns one on. That is
  why reading `data-framework` alone is correct here rather than a shortcut.

- **`id="Cookiebot"` on their tag is usual, not universal.**
  `cointracking.info`, `iv.lt` and `fractal-design.com` set it, so
  `window.Cookiebot` is that script element before this runs;
  `internations.org` uses `id="CookiebotScript"` instead and is found by the
  `script[data-cbid]` fallback. It is never
  adopted: the globals are assigned over whatever holds the name, which is
  what their own `window.Cookiebot = this` does, and theirs tests
  `window.CookieConsent.nodeType` to catch the same thing.
- **No auto-blocking.** Under `data-blockingmode="auto"` - their standard
  install - a site leaves its tags unmarked and `uc.js` blocks them as they
  are added, watching every script and iframe and wrapping their `src`
  setters, against the tracking domains of the site's own configuration. That
  configuration comes from their server, which this never asks, so on such a
  site Cookiebot blocks nothing: tags the site parked by hand stay parked, and
  the rest run. Less rides on that than it sounds, though, because the refusal
  still reaches whatever reads it. Measured on `cointracking.info`, an auto
  tenant that parks nothing by hand: this puts consent mode denied for every
  storage, and `ads_data_redaction`, into the data layer before the page's own
  GTM snippet runs, so a Consent-Mode-aware tag inside GTM sees the refusal,
  and the site's own gate - `window.Cookiebot.consent.marketing` - holds its
  pixel back and clears its cookies. What goes unblocked on such a site is a
  tag that consults neither. Their built-in fallback, for before the configuration
  arrives, is seventeen of the largest trackers and embed hosts; the trackers
  among them the filter lists block already, and the embeds - YouTube,
  Dailymotion - load where their refusal would have held them. Such a site is
  named on the console line, `blocking=auto` rather than `blocking=manual`.
- **Their regulations are answered from the country, as theirs are.**
  `Cookiebot.regulations` stands at their default - all three applying -
  until a country is known, off the tag's `data-user-country` or the `region`
  their own stored record carries, which is where theirs takes it on a return
  visit. Then each comes off their `regulationRegions`: GDPR for the EEA and
  the UK, CCPA for `us-06`, LGPD for `br` (1.0.4; it said `ccpaApplies: false`
  everywhere before, while `__uspapi` answered as applying). The same country
  answers `__uspapi`. A country is taken only in their own shape - `de`, `gb`,
  `us-06` - because it goes back into their cookie as written.
- **Their consent-mode switches are not followed.** Theirs sends nothing to
  Google under `data-consentmode="disabled"`, nothing to UET under
  `data-ms-consent-mode="disabled"`, no Clarity signal under
  `data-ms-clarity-consent-mode="disabled"`, and no `ads_data_redaction` unless
  redaction - `data-consentmode-dataredaction`, `true`, `false` or `dynamic` -
  is `dynamic`. Every signal this sends is a refusal, so it sends
  them whatever the tag says rather than leave a site's default standing.
- **No Amazon consent signal.** A site can switch theirs on with
  `data-amazon-consent-signal="enabled"` on the tag, or
  `amazonConsentSignal=enabled` in its url; it is off by default, and an IAB
  framework turns it off. Where it is on, `uc.js` defines `window.amznConsent`,
  writes an `amzn_consent` cookie - `amznAdStorage` and `amznUserData` both
  `DENIED`, 28 days, `SameSite=Strict` - on load where there is none, writes it
  again from the decision, and fires `amznConsentChange` at the window. None of
  that is done here, so on such a site Amazon's ad tags find no signal at all
  where theirs would find a refusal. It is not built because no site seen so
  far switches it on; tell me if you hit one.
- **No TWIPLA analytics, either half of it.** Where a site's configuration
  carries `twipla.domains` and one of its keys matches the page's hostname,
  their `injectTwipla` puts an analytics snippet in the body and keeps it in
  step with the decision: with `statistics` consented, their tracking build
  from `app-worker.visitor-analytics.io/main.js`; **under a refusal, their
  "max privacy" build from `privacy-analytics-proxy.cookiebot.com`**, which is
  their own proxy, swapped in by `id` - `cookiebot-visitor-analytics-snippet`
  and `cookiebot-visitor-analytics` - whenever the half changes. So a refusal
  of theirs still ships analytics, cookieless by their account. Those domains
  come from the configuration on their server, which this never asks, so
  `twipla` is never populated here and neither build is injected: on such a
  site this loads less than their refusal does, not more. Nothing goes to
  either host from this.
- **No `window.CookieControl`.** Theirs puts that namespace up on every page -
  `void 0 === window.CookieControl && (window.CookieControl = {})` - and then
  hangs `CookieControl.Cookie` on it, the constructor their own
  `window.CookieConsent` is built from, along with a `CookieControl.DateTime`
  date helper. Neither is defined here, so a page reading
  `window.CookieControl.Cookie` gets a `TypeError` where theirs hands back a
  constructor. It is left out rather than overlooked: `CookieControl` is Civic
  Cookie Control's own API object - `CookieControl.load({...})`, which
  `src/civic/` stands in for - so two CMPs claim that one name, and putting a
  Cookiebot-shaped namespace there could land on a live Civic API. Nothing seen
  reads it; tell me if you hit a page that does.
- **The decision cannot be changed from the page.** `show`, `renew`, `withdraw`
  and `submitCustomConsent` answer without doing anything: theirs re-render a
  dialog that was never built.
  `getDomainUrlParam` and `setOutOfRegion` are not there at all. Theirs has
  both, and `jyllands-posten.dk` calls them -
  `if ( Cookiebot.getDomainUrlParam("CookiebotScan") === "true" ) {
  Cookiebot.setOutOfRegion() }` - but from inside a `CookiebotOnDialogInit`
  listener, an event that is in neither of their files here, because their
  dialog bundle fires it and this builds no dialog. So the handler never runs
  and the absence never shows. A page that called either outside a dialog
  event would get a `TypeError`; tell me if you hit one.
- **Cookies a refused category already left are not deleted.** For each
  category it refuses, theirs wipes that category's cookies -
  `!this.consent.statistics && this.wipe.statistics &&
  resetForCookieTable(cookieIndex.cookieTableStatistics)`, and the same for
  preferences and advertising - on by default, `wipe` being
  `{preferences:!0, statistics:!0, marketing:!0}`, and turned off per category
  with `data-wipe-statistics="0"` (`data-wipe-preferences`,
  `data-wipe-marketing`) on the tag or `wipe_statistics=0` in the url. This
  deletes nothing, so a visitor who accepted before keeps what they were
  given, which is the permissive direction. It is also not something to
  close: `cookieIndex.cookieTable…` is that tenant's own scan data, so which
  cookies belong to a category is per-tenant information fetched from their
  server, and nothing here fetches a configuration. Theirs wipes nothing
  either while `cookieIndex` is null.
- **`data-georegions` is ignored.** A tag can map regions to other tenant ids -
  `doteasy.com` carries
  `{'region':'US-06','cbid':'b9e46f8b-…'},{'region':'FR',…}` for US-06, FR, DE
  and GB - and theirs forwards the lot to their server as a `georegions=`
  query string, which is how the right configuration comes back. Nothing here
  asks for a configuration, so the only trace is `Cookiebot.serial`, which
  answers the tag's own `data-cbid` rather than the region's.
