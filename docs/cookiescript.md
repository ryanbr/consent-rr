# CookieScript

Part of [consent-rr](../README.md).

```
||cdn.cookie-script.com/s/*.js$script,redirect=cookiescript-reject.js
||geo.cookie-script.com/s/*.js$script,redirect=cookiescript-reject.js
||cdn.cookie-script.com/iabtcf/*/sdk_cmp.js$script,redirect=cookiescript-reject.js
```

One per-site bundle is the whole CMP - banner, auto-blocker, the tenant's
configuration, and the loader for their IAB SDK - with a hash of that
configuration in the path. Replacing it keeps the SDK and its vendor lists
from being asked for at all. Every rule names the same resource: the SDK's
only job is the IAB layer, which the resource already answers.

**A site that geo-targets loads the bundle from `geo.cookie-script.com`**
(redirected since cookiescript 1.1.4), as `/s/<hash>.js?country=..&region=..`.
That host serves the full bundle itself, with a 200, to a visitor inside the
regions - the same file as on `cdn.cookie-script.com` - and to one outside
them a short script that grants every Google consent key, lets every parked
script, frame, image, embed, object and link go, and fires every category
event and `CookieScriptOutsideGeoLoaded`, with no banner. Neither was ever
redirected before, so such a site showed its banner, or granted everything.
Now both get the same refusal, outside the regions included: what the site
parks under a category stays parked there too, and
`cookiescript-reject-unblock.js` is the override where that breaks a page.
The resource reads the tag the same from either host.

**Their IAB layer answers a refusal, since cookiescript 1.0.11.** An IAB
tenant's bundle installs the standard `__tcfapi` stub on every load and
fetches `sdk_cmp.js` straight away (read off two live IAB tenants, December
2026), so replacing the bundle left a page calling `__tcfapi` throwing and
every vendor finding no CMP. The resource now installs the API itself,
answering their queued calls, the `__tcfapiLocator` frame and framed callers,
with their own identity: cmpId 374, cmpVersion 2 (their SDK's), consent
screen 1 and service-specific, as their reject-all builds it, on vendor list
191, policy 5. The list they ship beside the SDK is where that number was first
read, and it is **not re-readable now**: the one vendor list their CDN still
answers for, `iabtcf/vendor-list.json`, is a TCF 2.0 relic - list 154,
`lastUpdated` 28 July 2022 - which cannot be the file a policy-5 reading came
from, and their `iabtcf/<id>/sdk_cmp.js` needs a tenant id to reach. So this
follows the published list as a snapshot, which a lag leaves valid in a string
that grants nothing. Nothing is granted:
no purpose, special feature, vendor or publisher purpose. `getTCData` carries
their two additions, `addtlConsent: "2~~dv."` - their Google string, nobody
consented - and `enableAdvertiserConsentMode: false`, their SDK's default.

The string goes where their `setCMPCookie` puts it: field `CMP` of a JSON
object in `localStorage.CookieScriptConsentString`, beside `GoogleACString`,
with the rest of that object kept. Their `getCMPCookie` falls back to field
`CMP` of the consent cookie, so one already in the record is replaced too -
none is added where there was none - and `getCMPCookie` and
`getGoogleACStringCookie` now read both the way theirs does. Before, the
first handed back the whole raw object.

Where their bundle still runs and only `sdk_cmp.js` is replaced, the resource
stands in for the SDK alone: it answers the stub their bundle left waiting
and leaves their record and their instance to them. The console says
`sdk=theirs-live tcf=refused` there.

Their record is a cookie, `CookieScriptConsent`, written field by field by
their own `a(name, value)` and read back as plain JSON. A reject-all writes:

```json
{ "action": "reject", "categories": [], "bannershown": 1 }
```

Their two refusal paths disagree on `categories`: reject-all writes the string
`"[]"`, saving a selection with nothing ticked writes the array. Records off
real sites carry the array, and their own reader ends up at `["strict"]` either
way, so the array is what this writes. Their `key`, which comes back from their
own collector, and their `consenttime`, which is configuration, are left
exactly as they were - nothing here talks to that collector. Ninety days, on
`window.location.host` with a leading `www.` dropped, both theirs.

**The record is raw JSON, through their converter.** Their cookie code is
js-cookie with a converter of their own, which escapes `;` as `%3B` in the
value and undoes exactly that on the way back - nothing else is encoded. Since
cookiescript 1.0.10 the record is read and written the same way. Before, it was
url-decoded on read and had `=` escaped on write: a field with a stray `%` made
the read throw, so their `key` and `googleconsentmap` were dropped, and one
with `=` reached their code as `%3D`. A record url-encoded whole, which their
reader cannot parse, is still read for what it carries.

**Their ready event goes out again once, not once per script.** A parked script
marked `data-reload="true"` wants `DOMContentLoaded` dispatched again once it is
freed, and their sweep sets one flag for however many it frees and dispatches
once after it. Until cookiescript 1.0.10 this dispatched once per flagged
script, so three of them ran the page's own ready handlers four times.

**Their parked tags stay parked, bar the category they never block.** The
auto-blocker parks `[data-cookiescript="accepted"]` elements with the url in
`data-src` and scripts typed `text/plain`. The subtlety is the filter: theirs
frees an element only when **every** category on it is allowed - it strips the
allowed names out of `data-cookiecategory` and skips whatever is left - so a
tag marked `"strict targeting"` stays parked where a tag marked `"strict"`
goes in. A test pins that distinction, and a mutation turning it into *any*
category is caught.

**A marked tag outside their six handlers gets `data-href` as its `href`
only for a web address** (1.1.5). Theirs frees `data-href` on `<link>`
alone. This frees it on any other marked tag too, since their blocker isn't
the only thing that writes this markup, and that includes an `<a>`.
DOMPurify's default keeps `<a>`, `class` and `data-*`, so on a page that
lets a visitor post markup, `data-href="javascript:..."` would have become
a live link. Only an address that resolves to `http:` or `https:`, relative
ones included, is copied now; anything else stays parked.

**A parked script is freed only to a url that isn't code** (1.1.9). That guard
was on the element path and not on the script one, so the same
`data-src="javascript:..."` the iframe path left parked was freed onto a
`<script>` - the same markup, the same resource, two answers. A script's
`data-src`, or the `src` a tag parked by its type already carries, is checked
the same way now; a refusal leaves the tag parked as `text/plain` and takes
only the marker off, so the sweep doesn't answer it again on every pass.

**And on a script the url has to be a web address outright** (1.1.10), or one
relative to the page. A `data:` src there is code the page's own origin runs -
the scheme that matters more than `javascript:`, which a browser won't load as a
script src at all - and their blocker parks third-party network tags, so a
`data:` one is never the real url. Their img and iframe paths keep the looser
test: a `data:` image is a real inline image.

Their two data-layer events go out, `CookieScriptConsentUpdated[strict]` and
`CookieScriptGoogleConsentUpdated`, and their consent mode is denied through
`gtag` - the page's own where it has one, otherwise the shim their `De()`
invents, `window.gtag = window.gtag || function(){dataLayer.push(arguments)}`,
so the denial waits in the layer for gtag.js to read when it loads. Their gate
for it is `x || CookieScriptData.useGoogleTemplate`, and `x` is built as
`Boolean('1')` - true on both tenant bundles read, each of which carries
`useGoogleTemplate: false` and invents the shim anyway. The console says
`gcm=denied/...` where the page supplied the function and `gcm=shim/...` where
this invented it. Until 1.1.13 it said `gcm=nogtag` and pushed nothing, which
dropped the refusal on any page whose tag came before the page's own
`function gtag(){dataLayer.push(arguments)}` - this runs at document_start, so
that is the ordering it was built for. Where something that is not a function
is already on `window.gtag`, an element with that id, the page's node is left
alone and it still says `gcm=nogtag`. Microsoft UET is told
`uetq.push('consent', 'update', { ad_storage: 'denied' })` since cookiescript
1.1.4: a tenant with Microsoft consent on gets a bundle whose `m()` pushes
that on every load, `ad_storage` from targeting, and one without has it built
out - which cannot be seen from outside, so it is told on every page, as the
osano, cookiebot and consentmanager resources tell it. A queue UET's tag left
is pushed to rather than replaced; the console says `uet=`.

**The events are their load, and their reject-all only for a choice.** Read
again against a live tenant's bundle (December 2026), every page load says,
a task after their bundle runs:

```js
setTimeout(function() { ...; d('CookieScriptLoaded');
                        d('CookieScriptCurrentState', e.currentState()) }, Z)
```

and at window `load` their `se()` frees the stored categories - for a
refusal, `CookieScriptCategory-strict` and `CookieScriptConsentUpdated[strict]`
on the data layer. Their reject-all handler is the only place that says more:

```js
Cn = function() { e.onReject(); d('CookieScriptReject');
                  d('CookieScriptCurrentState', e.currentState()); u('strict'); ... }
```

and it runs from their reject-all button alone. So `CookieScriptLoaded` and
`CookieScriptCurrentState` go out on every page, a task after this runs - a
page's listener in the script after their tag hears both - and the page's
`onReject` callback and `CookieScriptReject` go out only where this refusal is
the decision: no refusal was stored before it ran. Until cookiescript 1.0.9
`CookieScriptLoaded` went out synchronously, before a later script could
listen, and `onReject` and `CookieScriptReject` on every page - a page told a
refusal had just been made each time it loaded. Run as a scriptlet ahead of
their tag, the announce waits for the tag, so the record it decides against
is the one under the tenant's own cookie name. `CookieScriptAcceptAll` is
their accept-all event and is not fired: an earlier pass of this resource did
fire it, which is page code being told the opposite of what was recorded.
Their data layer is `window.dataLayer = window.dataLayer || []`, and a layer
that is not an array is left to the page.

**`cookiescript-reject-unblock.js`, since cookiescript 1.1.0, is for a site
that withholds an embed.** Their blocker has no runtime part - no
`MutationObserver`, no `createElement` override in either tenant's bundle -
so everything it holds back is in the site's own markup, and the same freeing
code lets it go. The record, Google consent mode and the IAB string are the
same refusal as `cookiescript-reject.js`; a tenant's `googleconsentmap` that
files a key under functionality still has it denied. What the page is told
changes, to what their own partial choice - functionality ticked, the rest
not - tells it: `currentState()` answers `action: "accept"` with
`["functionality", "strict"]`, and since cookiescript 1.1.1 a first visit
gets their `onAccept({categories})` and `CookieScriptAccept` with the same
categories rather than `onReject` and `CookieScriptReject`, which is what
their save-selection handler fires; their
`CookieScriptCategory-functionality` event goes out at the document and onto
the data layer beside strict's, and the data layer's update reads
`CookieScriptConsentUpdated[functionality,strict]`. Functionality is the one
category of theirs that by its own definition tracks nothing, where sites put
maps, players and chat.

What it frees, as Cookie Information's unblock resource does:

- everything parked behind strict and functionality alone, by their own
  every-category rule, and the notices for those two hidden;
- every parked iframe not filed under performance - an iframe a site files
  under analytics is a measuring one far more often than content. The name is
  matched as a substring, the way their own filter reads the attribute, so
  `"targeting,performance"` stays parked as `"targeting performance"` does
  (since cookiescript 1.1.2);
- YouTube, Vimeo and Google Maps in any category and any form - the iframe,
  the player or maps script, the `ytimg.com` thumbnail - matched by host.

Scripts and images behind performance, targeting and unclassified stay
parked, and so do their notices. Freeing a tag claims no consent, and uBlock
Origin still blocks whatever it asks for.

The console line keeps what is stored apart from what the page is told, as
the other unblock resources do - since cookiescript 1.1.3 it says
`action=reject categories=strict told=functionality,strict`, where it used to
print the told categories beside the stored action.

## Deliberate gaps

- **No `__uspapi`.** One tenant's build read by `tools/scan.mjs --drift`
  (`15624abd…`, December 2026) names `getUSPData`, by drift's reading; this
  answers no US Privacy call, so a page asking `__uspapi` there gets nothing.
- **Nothing is reported to their collector.** Their bundle reads
  `navigator.doNotTrack` for exactly one purpose, to put `&dnt=` on a request
  to `consent.cookie-script.com/collect` along with the consent text. No
  request is made here, with or without the signal, and a test pins that the
  refusal is the same either way.
- **The IAB layer goes in whether or not the tenant is an IAB one.** That is
  built into their bundle, which is the thing replaced, so it cannot be read
  from the page; both resources pass the layer unconditionally. A tenant
  without it therefore gets a CMP it never had, and anything probing
  `window.__tcfapi` - Google's ad stack, mostly - takes a refusal into
  account: non-personalised or limited ads, the cautious direction. Leaving
  it out fails worse on the tenants that have it: a page calling `__tcfapi`
  throws, and every vendor finds no CMP. The geo rule widens this to the
  visitors a geo-targeting tenant never asked - outside its regions, where
  theirs granted everything, the page now answers `gdprApplies: true` and a
  refusal like any other.
