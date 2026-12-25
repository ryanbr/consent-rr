# extra/datadome.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/datadome.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

Notes for the DataDome replacement. First read off this build, fetched
2026-12-01, and the section numbers and option names below are all from it:

```
js.datadome.co/tags.js    149075 bytes   version 5.12.0
```

They have shipped since, and the notes have been re-checked against the current
one rather than re-written from it - see
[the rules](#what-this-is-and-the-rules) for what was compared:

```
js.datadome.co/tags.js    144195 bytes   version 5.13.3   2026-12-25
```

Their own banner calls it "a cyberfraud solution to detect bot activity",
and that is the thing to hold on to while reading the rest: this is an
anti-bot client, so it is the same KIND of resource as
[perimeterx](perimeterx.md) and not the same kind as
[tealium](tealium.md).

## Contents

- [The two absolutes](#the-two-absolutes)
- [What this is, and the rules](#what-this-is-and-the-rules)
- [The whole page-facing api](#the-whole-page-facing-api)
- [Their options, and where the defaults came from](#their-options-and-where-the-defaults-came-from)
- [Their events](#their-events)
- [Their records, and which of them is a person's pass](#their-records-and-which-of-them-is-a-persons-pass)
- [What a page loses](#what-a-page-loses)
- [The mutation sweep](#the-mutation-sweep)
- [What is not done here](#what-is-not-done-here)

## The two absolutes

**Nothing is faked and no token is forged.** This answers their page-side
api and collects nothing. It does not sign anything, does not solve
anything, and does not try to look like a client that passed. There is no
value anywhere in it that could stand in for a sensor payload or a pass -
a test asserts the published surface carries no base64-shaped blob at all.
A stub that tried to look like a passing client would be an evasion tool,
and that is not what this is.

**Never block the challenge.** `captcha-delivery.com` and `datado.me` are
their two trusted origins, and the pair is theirs, read off
`w.isTrustedOrigin`:

```js
c = [ "datado.me", "captcha-delivery.com" ]
```

Those hosts serve the page a real visitor needs in order to get past a
block, and so does a served block page's own html. Blocking any of them
turns a solvable challenge into a dead end for a person. A test walks
every `||` rule in the resource header and fails if either name appears.

## What this is, and the rules

```
||js.datadome.co/tags.js$script,redirect=datadome.js
```

A tenant can serve the same file from its own hostname, and their own
`check()` says so - it reads `document.currentScript.src` and, when that
is not under `js.datadome.co`, turns the `/tags.js` in it into `/js/` to
find the collection endpoint. So the collection becomes first-party too,
which is the point of serving it that way.

Four such hosts are known, all re-fetched 2026-12-25:

```
js.datadome.co/tags.js            144195   8dd8046ecd589747dbde1d0fa4b347a4
dd.g2.com/tags.js                 144195   8dd8046ecd589747dbde1d0fa4b347a4
dd.reuters.com/tags.js            144195   8dd8046ecd589747dbde1d0fa4b347a4
dd.viator.com/tags.js             144195   8dd8046ecd589747dbde1d0fa4b347a4
dd.blackhawknetwork.com/tags.js   144195   8dd8046ecd589747dbde1d0fa4b347a4
```

They have shipped since this was first read: **5.12.0 at 149075 bytes became
5.13.3 at 144195**, and the whole page-facing surface is unchanged. Checked
rather than assumed, because a version that moves is the one worth checking -
every global the 5.13.3 build assigns is answered here:

```
DataDomeCaptchaDisplayed  DataDomeResponseDisplayed  DataDomeServiceWorkerConnected
dataDomeOptions  dataDomeProcessed  dataDomeUnpartitionedCookieCleanupExecuted
ddSbh  ddShouldSkipFingerPrintReq  displayDataDomeCaptchaPage
displayDataDomeResponsePage  Request  fetch
```

The one global it assigns that is not answered is `testJsData`, and that is
correct: it is set only behind `dataDomeOptions.testingMode`, which no
production page sets, and a stub inventing one would be inventing their test
harness. All 30 options the build reads are carried, `check`, `debug` and
`testingMode` included. Every boolean default the build sets that this also
carries agrees with it, all 19 of them - `collectionEnabled` and
`eventsTrackingEnabled` among them - so the defaults below did not move with
the version either. Names and defaults were both compared; the behaviour behind
them was not re-derived.

**Byte-identical, all five.** There is no per-tenant customisation in the
file at all - none of the three carries its own hostname anywhere in it -
so one resource covers every host, and the tenant is named by
`window.ddjskey` on the page rather than in the build. That is worth
knowing before anyone goes looking for a per-tenant variant to handle.

So each gets a line of its own:

```
||dd.g2.com/tags.js$script,redirect=datadome.js
||dd.reuters.com/tags.js$script,redirect=datadome.js
||dd.viator.com/tags.js$script,redirect=datadome.js
||dd.blackhawknetwork.com/tags.js$script,redirect=datadome.js
```

A fifth host is no more work than the fourth, and that is the point of the
paragraph above: the file carries no tenant of its own. The new one was checked
the same way - `blackhawk` appears nowhere in its 144195 bytes.

and there is deliberately no generic `/tags.js` form: that filename is far
too common to wildcard, and a redirect that misfires replaces somebody
else's script with this one. A first-party host also collects on its own
`/js/` path, so `||dd.g2.com/js$xhr` goes with the line above it rather
than relying on the `api-js.datadome.co` block.

A test drives the derivation for all three, because the endpoint is the
one thing the serving host actually changes.

Their collection endpoint is a block rather than a redirect, and nothing
on a challenge path reaches it. **Neither of those ends in a slash, and
that is deliberate** - see the note in AGENTS.md: a rule written
`||host/js/$xhr` inside a `//` comment is read as a regex if the file is ever
subscribed as a filter list, and `||` in a regex is an empty alternation that
matches every url. A prefix match needs no trailing slash anyway.
**A redirect on `/js/` is a mistake worth naming, because someone made it:** it is a POST endpoint - a GET answers
HTTP 405 - so `redirect=datadome.js` hands their XHR a JavaScript file where a
JSON verdict belongs, and their tag gets a parse failure instead of an answer.
`$xhr` is not another spelling of the redirect here; it is the whole of what
this endpoint wants.

```
||api-js.datadome.co/js$xhr
```

On Chromium a redirect naming a user resource neither injects nor blocks,
so pair it with `||js.datadome.co/tags.js`.

**Which sites this is safe on, measured rather than assumed.**

A **navigation block is not affected at all.** Three sites were asked for
their front page and all three answered with a DataDome block, which is
itself the evidence: the block page is self-contained server-served html -

```html
<p id="cmsg">Please enable JS and disable any ad blocker</p>
<script data-cfasync="false">var dd={'rt':'c','cid':'...','hsh':'...',
  't':'bv','qp':'','s':48621,'e':'...',
  'host':'geo.captcha-delivery.com','cookie':'...'}</script>
<script src="https://ct.captcha-delivery.com/c.js">
```

and it **does not reference `tags.js` anywhere**. The block, the
challenge and the pass all run on `ct.captcha-delivery.com/c.js` against
`geo.captcha-delivery.com`. So that whole flow works with this resource in
place, or with `tags.js` blocked outright. The three differed only in
their ids and in `t` - `bv` on two, `fe` on the third - and those two
hosts are now named in the never-block note, because a list author who
blocked `ct.captcha-delivery.com/c.js` specifically would break every
challenge on every DataDome site at once.

**What is lost is the mid-session challenge.** A background fetch that
comes back 403 while the page is already open: that path lives entirely
inside `tags.js`, which wraps `fetch` and `XMLHttpRequest` to notice it
and renders the response itself. With the tag replaced the request simply
fails, and the page does whatever it does with a failed request.

Worth being honest about the scope of that: their default
`ajaxListenerPath` is `[ { url: document.location.host } ]`, so **every
same-host XHR is watched by default**. This is the default configuration
and not an exotic one. What it does not tell you is whether a given site
actually answers 403 mid-session, as opposed to only at navigation - and
that is the thing that decides the risk, so it is the thing a HAR would
settle.

So, ranked:

- **safest**: a site that blocks only at navigation. The block page is
  untouched by this, and that is the common case on the three looked at.
- **riskiest**: a site that 403s its own API mid-session and relies on the
  tag to put a challenge in front of the person. Nothing here can stand in
  for that, and no amount of api coverage changes it.

  First instance of it, reported 2026-12-25:
  `kegsteakhouse.cashstar.com/store-v2/product?locale=en-us`, blank with this
  in place. A `store-v2` single-page app on a DataDome-protected host,
  `dd.blackhawknetwork.com` - content by XHR, so a mid-session 403 is a failed
  request and nothing renders it. Its navigation still answers the ordinary
  self-contained block page to an automated fetch, so that path is as safe as
  the three measured above, and `ct.captcha-delivery.com/c.js` answers 200 and
  is blocked by nothing here: EasyPrivacy carries `||datado.me^$third-party`
  but nothing for `captcha-delivery.com`. What is NOT established is which of
  two things blanks it - a challenge that never rendered because the tag is
  gone, or a block page whose `c.js` the reader's own lists stopped. They look
  identical from outside, and a view-source showing `<p id="cmsg">` separates
  them. That is the HAR this section has wanted since it was written.
- **separately**: all three block pages say *"Please enable JS and disable
  any ad blocker"*, so on sites configured like these a person using a
  blocker is already being challenged at navigation, before this resource
  enters the picture at all.

## The whole page-facing api

Smaller than it looks, and the first finding is the useful one:

**`window.DataDomeJsTag` is an empty object.** Their bundle is
`var DataDomeJsTag = (()=>{ ... return R })()` where `R` starts as `{}`
and never has a property put on it - zero matches for `R.<name> =` in
149KB. So no page can be calling a method on that global, and this file
publishes `{}` to match. A mutation that gives it an `init` is killed,
because inventing a member is as wrong as missing one.

Everything therefore goes **in** through globals the page sets:

```
ddjskey             their client key
ddoptions           the page's configuration - 31 names, see below
ddCaptchaOptions    present only on their own challenge page
ddCbh  ddm  _hsv    read by their tag, set by their own pages
```

and comes **out** through globals their tag sets:

```
DataDomeJsTag                               {} - see above
dataDomeOptions                             the normalised configuration
dataDomeProcessed                           their already-ran flag
DataDomeCaptchaDisplayed                    false
DataDomeResponseDisplayed                   false
DataDomeServiceWorkerConnected              false
dataDomeUnpartitionedCookieCleanupExecuted  true
ddSbh                                       false
ddShouldSkipFingerPrintReq                  true
displayDataDomeCaptchaPage                  only when asked for
displayDataDomeResponsePage                 only when asked for
```

plus the twelve `dd_*` events. `testJsData` is theirs too and is not
published: it only exists on their own testing path.

`fetch` and `Request` are **not** patched. Theirs wraps both; a
replacement that wrapped them would be standing between a page and its own
traffic for no gain. A test marks both globals before the resource runs
and asserts the marks survive - jsdom has neither global, so comparing to
`[native code]` would have asserted nothing.

## Their options, and where the defaults came from

Their `H()` constructor, property for property, in their order. Thirty of
them:

```js
this.endpoint = "https://api-js.datadome.co/js/"
this.version = v.version
this.ajaxListenerPath = [ { url: document.location.host } ]
this.ajaxListenerPathExclusion = [ { url: "https://www.google-analytics.com" } ]
this.collectionPath = [ { url: "*" } ]
this.collectionPathExclusion = null
this.collectionEnabled = !0
this.customParam = null
this.exposeCaptchaFunction = !1
this.abortAsyncOnChallengeDisplay = !0
this.patternToRemoveFromReferrerUrl = null
this.eventsTrackingEnabled = !0
this.overrideAbortFetch = !0
this.ddResponsePage = "origin"
this.isSalesforce = !1
this.disableAutoRefreshOnCaptchaPassed = !1
this.enableTagEvents = !1
this.withCredentials = !1
this.overrideCookieDomain = !1
this.dryRun = []
this.sessionByHeader = !1
this.ddCookieSessionName = "ddSession"
this.enableServiceWorkerPlugin = !1
this.deferSignals = !1
this.replayAfterChallenge = !1
this.enableCookieDomainFallback = !1
this.readResponseHeadersByName = !1
this.challengeLanguage = null
this.challengeRoot = null
this.profiling = I.DISABLED
```

All thirty are published at those values, `profiling` as the `0` their
`Profiling.DISABLED` is. Two more exist that `H()` never initialises and
`check()` does copy, so they are absent until a page asks for one, which
is theirs exactly:

```
debug         read as window.dataDomeOptions.debug by their own logger
testingMode   gates window.testJsData = [ ... ] on their testing path
```

**What a page may SET is a different list from what the options CARRY**,
and this is where a re-review found six dropped options. `check()` reads
**31** names, and four of them are stored under another:

```
abortAsyncOnCaptchaDisplay  ->  abortAsyncOnChallengeDisplay
responsePage                ->  ddResponsePage
sfcc                        ->  isSalesforce
cookieName                  ->  ddCookieSessionName, PREFIXED
```

their own lines being

```js
null != t.abortAsyncOnCaptchaDisplay && (this.abortAsyncOnChallengeDisplay = t.abortAsyncOnCaptchaDisplay)
null != t.responsePage && (this.ddResponsePage = t.responsePage)
null != t.sfcc && (this.isSalesforce = t.sfcc)
(null != t.cookieName) && "" != t.cookieName && (this.ddCookieSessionName = "ddSession_" + t.cookieName)
```

`cookieName` is not an alias but a prefix, and that is worth knowing twice
over: it is also the reason the clearing above spares anything beginning
`ddSession`, because a tenant's session cookie is `ddSession_<their name>`.

This file configured itself by looping over the fields it already had,
which silently dropped all six - the two `H()` does not declare and the
four that are renamed. It now works from their list of page-side names,
which is closer to their `check()` than the loop was.

Two names a page may NOT set, and theirs ignores both:

- `collectionEnabled`, because theirs derives it -
  `this.collectionEnabled = b(this.collectionPath, ...)`, where `b` is
  `shouldCollectPayload` over the current page url. It stays `true`, which
  is what theirs derives for the default `collectionPath` of `*`.
- `version`, which is the tag's own.

And their skip test is `null != t.x`, so a `false`, a `0` and an empty
string are all taken and only `null` and `undefined` are passed over. A
mutation that skips falsy values with the nulls is killed.

`check()` is left on the object because theirs is and a page that
reconfigures after load calls it.

Two pieces of their `check()` are reproduced and one is not:

- the endpoint derivation, above, because a page can read
  `dataDomeOptions.endpoint` back;
- dropping `ajaxListenerPath` to `null` when `window.ddCaptchaOptions`
  exists and the page named no path of its own, which is their marker for
  being on their own challenge page;
- **not** `buildUrlPatternList`, their pattern normaliser. A list given as
  a string, an object or an array is kept as the page wrote it. Nothing
  here matches a url against it, and a page reading the value back sees
  what it supplied.

One addition that is not theirs: `dataDomeOptions.consentRR`, so a second
copy of this file can tell itself from their tag. Their flag
`dataDomeProcessed` is what both copies check first.

## Their events

From their own `dispatchEvent`:

```js
this.dispatchEvent = function (t, n) {
    (n = n || {}).context = "tags",
    t = "function" == typeof window.CustomEvent
        ? new CustomEvent(t, { detail: n })
        : ... initCustomEvent(t, !1, !1, n) ...,
    t && window.dispatchEvent(t)
}
```

So: **window**, a `CustomEvent`, `detail.context` always `"tags"`, and
neither bubbling nor cancelable - the IE fallback passes `!1, !1` for
exactly those two. A page listening on `document` hears nothing from
theirs, and a test asserts it hears nothing from this either. That
distinction is in CLAUDE.md for a reason: a test that listens on `window`
cannot tell the two apart, so this one listens on both.

The twelve names, from their `eventNames`:

```
ready               dd_ready
posting             dd_post
posted              dd_post_done
blocked             dd_blocked
responseDisplayed   dd_response_displayed
responseError       dd_response_error
responsePassed      dd_response_passed
responseUnload      dd_response_unload
captchaDisplayed    dd_captcha_displayed
captchaError        dd_captcha_error
captchaPassed       dd_captcha_passed
replayRequest       dd_replay_request
```

Only `dd_ready` is fired, and only when the page set `enableTagEvents` -
which is how theirs gates it, at the end of its bootstrap. The other
eleven describe things that did not happen here, and firing one would be
a lie a page can act on. `dd_response_error` is the one exception, and it
is fired on the honest occasion: see below.

## Their records, and which of them is a person's pass

Classified by reading every write, not by the shape of the name - which is
how three of these were wrong in the first version of this file.

**Cookies theirs writes: two, and both are a person's pass.**

```
datadome            the verdict, and where a solved challenge lives
ddSession_<name>    the session under sessionByHeader, from
                    this.ddCookieSessionName = "ddSession_" + t.cookieName
```

There is nothing else. The only cookie literal in 149KB is

```js
document.cookie = "datadome=1; Max-Age=0; Path=/;"
```

which is them expiring it as a capability probe, reported as `nddc`.

So **this file never assigns `document.cookie` at all**, and that is the
guarantee rather than an allow-list: it cannot cost anyone their pass
because it has no path to. A test spies the `document.cookie` setter
through the whole run and asserts the only writes are the fixture's own.
That is a stronger property than the `KEEP` predicate it replaced, and
stronger than the explicit list that replaced that.

**Web storage theirs writes: three, and one of them is a pass.**

```
ddOriginalReferrer        sessionStorage, telemetry, TAKEN
ddCookieCandidateDomain   sessionStorage, their cookie-domain fallback's
                          working value, telemetry, TAKEN
ddSession / ddSession_x   localStorage, THE PASS, left alone
```

`ddCookieCandidateDomain` is storage and not a cookie, which their own
code settles - `window.sessionStorage.removeItem(i)` with
`i = "ddCookieCandidateDomain"` inside `setCookieWithFallback`.

The third was missed until an "is the api complete" pass went looking at
the three page-read globals nothing had explained. `window.ddCbh` turned
out to be half of this:

```js
(window.ddCbh || window.ddSbh) && isLocalStorageEnabled() &&
  "function" == typeof localStorage.setItem &&
  null != (o = s.getCookie(s.dataDomeCookieName, t.cookie)) &&
  localStorage.setItem(window.dataDomeOptions.ddCookieSessionName, o)
```

So under either flag their tag mirrors the `datadome` cookie into
**localStorage**, under `ddCookieSessionName` - `ddSession` by default and
`ddSession_<cookieName>` when the page named one. A person's pass can
therefore be in web storage as well as in a cookie.

Nothing here was clearing it, because the list has always been two names
rather than a prefix - but the reason it is named rather than prefixed is
now recorded where it belongs, and a test seeds a pass in localStorage
under both spellings and asserts it survives. The mutation that sweeps web
storage by a `dd` prefix is the one that would take it.

**Three names that are NOT records at all.** `datadome-det-a`,
`datadome-det-d` and `datadome-jstag-ch` were in the clearing list as
telemetry cookies. They are **window event names**: the tag does
`addEventListener("datadome-det-d", ...)`, dispatches
`datadome-jstag-ch` from inside it, and listens for that to start
`processSyncRequest`. A re-review read the call sites. Nothing clears them
now, because there is nothing there to clear, and a page firing one is
firing at a tag that is no longer present.

That also means `datadome-jstag-ch` is a thirteenth event name, outside
their `eventNames` table - the twelve `dd_*` are the page-facing ones and
this one is internal plumbing.

**One cookie of somebody else's that their tag reads.** `correlation_id`,
via `getCookie("correlation_id")`, reported as `uid`. It is the site's
own, sitting in what looks like a per-customer integration block, and it
is not touched here.

## What a page loses

- **An in-page challenge is no longer rendered.** The big one; see the
  rules section. `displayDataDomeCaptchaPage` and
  `displayDataDomeResponsePage` are published when
  `exposeCaptchaFunction` asks for them, and they answer **`false`** and
  fire `dd_response_error` rather than doing nothing. A no-op returning
  `undefined` would read as success to a page that checks; answering
  false and firing their own error event is the truthful report that
  nothing was shown.
- **No bot signal reaches them**, which is the point of blocking it, and
  means a site relying on the tag for its own fraud decisions makes that
  decision without it. That is a reason to be careful where the rule is
  applied, not a defect in the file.
- **Nothing is replayed after a challenge.** `replayAfterChallenge` is
  published and honoured as a value; there is no request layer to replay.

What a page KEEPS: every global exists with their value, `ddoptions` is
read and normalised, `check()` still works, `dd_ready` still fires for a
page whose own code waits on it, and `fetch` is the page's own.

## The mutation sweep

`node tools/mutate.mjs datadome` - 35 mutations, 28 tests. One is the
failure this resource would be judged on:

```
THE PASS GOES: it starts writing document.cookie
```

It is killed by the test that spies the setter, which is the whole point
of the resource not holding that pen.

**The first sweep had four survivors and every one was a test that could
not see what it named**, which is worth recording because two of them
were the pass:

- the original pair of pass mutations were equivalents. They broke a
  `KEEP` guard that an explicit allow-list had already made redundant, so
  the tests passed with it and without it. The guard is gone and the
  mutations now break the list itself.
- the endpoint derivation could not be reached at all: an inline script
  has no `src`, so `document.currentScript.src` was always the fallback.
  The test now shadows `currentScript` and checks all three branches -
  their host, a first-party host, and a page naming its own endpoint.
- the domain on the cookie expiry did nothing in the fixture, because
  every seeded cookie was host-only and `path=/` alone clears those. One
  is now seeded on `.example.com`.

## What is not done here

- **No filter list ships with this.** `extra/` resources are not wired
  into `filters/`; the rules above are for whoever adds them to a list.
- **Their url-pattern matcher is not reproduced.** See the options
  section. Nothing here matches a url, so the normaliser would be
  machinery with no caller.
- **`window.testJsData` is not published.** Theirs sets it only when
  `testingMode` is on, and it holds the request payload. Since
  `testingMode` IS settable here, a page that sets it and reads
  `window.testJsData` gets `undefined` - there is no payload to put
  there, which is the honest answer rather than a gap.
- **`window.ddCbh`, `window.ddm` and `window._hsv` are read, never
  created.** They are the page's or their edge's: `ddCbh` turns on the
  localStorage cookie mirror above, `ddm.cid` is a session id fallback,
  and `_hsv` is a value their payload carries, defaulting to 33. A
  replacement has no business inventing any of them.
- **The service worker plugin is not stood up.**
  `enableServiceWorkerPlugin` is published as `false` and
  `DataDomeServiceWorkerConnected` as `false`; nothing registers a worker.
- **No site was field-tested.** One build was read, the behaviour was
  reproduced in jsdom against their own documented globals, and the 28
  tests say what that covers. A HAR from a site that challenges a visitor
  mid-session is the thing that would settle how much the lost in-page
  challenge actually costs.
