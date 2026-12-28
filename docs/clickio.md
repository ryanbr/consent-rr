# Clickio

Part of [consent-rr](../README.md).

```
||clickiocmp.com/t/consent_$script,redirect=clickio-reject.js
```

Clickio Consent is a TCF v2.2 CMP on Italian publishers among others. A site
loads one file, numbered with its own site id:

```html
<script src="https://clickiocmp.com/t/consent_247823.js"></script>
```

That file is not a stub. It is 78630 bytes on each of the three tenants read -
201911 `laleggepertutti.it`, 202485 `navigaweb.net`, 247823 `fcinter1908.it` -
with the IAB's own cmpapi inside it and their configuration baked in:

```js
let Xs = { cmpId: 63, cmpVersion: 5,
           baseUrl: "https://clickiocmp.com/t/cmp/v3/",
           addtlConsent: "",
           backupBaseUrls: [ "https://cdn.clickiocdn.com/t/cmp/v3/",
                             "https://s.clickiocdn.com/t/cmp/v3/",
                             "https://s.clickiocdn.com/t/cmp/v3/prev/" ] };
```

So cmpId 63 and cmpVersion 5 are read off their own bundle rather than taken
from documentation, and the UI under `/t/cmp/v3/` is theirs to fetch - with the
loader replaced, none of it is requested.

The same three files answer the same byte count with three different checksums:
the configuration is per site. It is also **per region**, and the header says
so, which is the one thing a reader outside the EEA has to keep in mind:

```
/* src: 2026-12-03 14:14:04 GMT */
/* gen: 2026-12-03 16:07:22 GMT */
/* geo: NonEu */

(window.__lxG__=window.__lxG__||{}).geo='NZ';
(window.__lxG__=window.__lxG__||{}).ray='0';
(window.__lxG__=window.__lxG__||{}).isGdpr=0;
```

Both builds were also run against `laleggepertutti.it` (201911) and
`navigaweb.net` (202485) in a real browser, with the loader served from `dist/`:
the site id is read back off the replaced file's name, `__tcfapi` answers cmpId
63 and cmpVersion 5, and `getTCData` carries 0 purposes and 0 vendors on the
reject build against 11 and 4000 on the accept build.

Everything below was read off a `geo: NonEu` build, because that is what this
repository's network is served. Their own documentation says `__tcfapi` is not
published to non-EEA visitors at all, so the values an in-scope visitor is
given come from their documentation where the bundle only carries the
out-of-scope path. The two agree wherever both can be read, which is what the
cross-check below rests on.

## They do park tags, under a MIME type of their own

An earlier version of this page said they park nothing. That was wrong, and the
way it was wrong is worth keeping: the bundle was counted for
`type="text/plain"`, `data-src` rewriting, `setAttribute("type")` and
`beforescriptexecute`, found none of them, and the conclusion was drawn. Clickio
uses **its own MIME type**, which none of those greps would ever find:

```html
<script async type="text/clickiocmp"
        data-clickio-cmp-paywall-subscribed="0"
        src="https://cdn.example/prebid.js"></script>
```

and their loader sweeps for exactly that:

```js
var p = document.querySelectorAll('script[type="text/clickiocmp"]'), n = [];
w(p, function(B){ p[B].getAttribute("src") && null !== p[B].getAttribute("async")
    ? n.push(p[B]) : p[B].getAttribute("src") || n.push(p[B]) });
```

Of thirteen tenants read, two use it: **`meteoweb.eu` parks seventeen tags and
`dday.it` one.** So the feature is opt-in, and the first three tenants read
happened to be the ones not using it.

### What a tag is gated on

The conditions are `data-clickio-cmp-*` attributes, read through
`element.dataset`, and their sweep names them:

| condition | met by a refusing visitor |
|---|---|
| `paywall-logged-in`, `paywall-subscribed` | `0` is met - a visitor whose CMP never loaded is neither |
| `purpose-consent`, `vendor-consent`, `purpose-li`, `vendor-li`, `other-vendor-li`, `special-feature-consent` | no |
| `nontcf-purpose-consent`, `custom-purpose-consent`, `other-vendor-consent` | no |
| `usnat` present | a US regulation this does not answer - left parked |
| `gdpr="0"` | wants a visitor the framework does not cover; this one is covered |

The zero matters, and their own code is what says so. A condition is parsed with

```js
(h(B,G) || "").split(",").map(K => "" !== K ? ha(K) : null)
  .filter(K => ~u.indexOf(G) || null === K ? null !== K : 0 < K)
```

where `u` holds the two paywall keys. For those, every number survives the
filter, a zero included; for every other condition only the positive ids do. So
`paywall-subscribed="0"` is a real condition meaning *not subscribed*, while a
consent condition is a list of ids that must have been consented to.

Two details are copied deliberately. Their sweep takes a tag with a `src` **only
where it also carries `async`**, so a deferred one is left where it is -
`meteoweb.eu` parks `cdn.unblockia.com/h.js` exactly that way, and freeing it
would be doing something theirs does not. And their `xa()` builds the
replacement with the `src` and the `className` and nothing else:

```js
var q = wa("script", d); q.type = "text/javascript";
if (z(a.src) && a.src) q.src = a.src, q.className = a.className;
else { var v = a.text || a.textContent || a.innerHTML || ""; q.className =
  a.className; q.appendChild(d.createTextNode(v)); }
a.parentNode.insertBefore(q, a.nextSibling); a.parentNode.removeChild(a);
```

so `async`, `defer` and the data attributes are **not** carried over, and the
copy goes in after the original before the original is removed.

### What the out-of-scope build cannot tell you

Reading the gating off a `geo: NonEu` bundle does not work, and it is worth
being clear why. In that build the loop that would check the conditions it has
just parsed runs over an empty array:

```js
ba && w([], function(Y, pa){ if (e(K[pa])) return ba = !1 });
ba && xa(G, !0)
```

so `ba` stays true and every parked tag is released, whatever its conditions
say - which is right, because nothing applies to that visitor. `dday.it` shows
it: out of scope there, `getState()` is `null`, and their own loader frees its
one parked tag. The condition semantics above therefore come from the names,
from the `u`/`F`/`H` split, and from `meteoweb.eu`, where the framework does
apply.

### Measured

`meteoweb.eu` in a real browser, control against `clickio-reject.js`:

| | control | `clickio-reject.js` |
|---|---|---|
| `cl-consent` overlay | drawn | none |
| `getState()` | `-1`, shown and undecided | `1`, decided |
| `/t/cmp/v3/` requests | 3 | 0 |
| tags left parked | 17 | 2 |

The two left are the `purpose-consent="1,3,4"` tag, which a refusal does not
meet, and the deferred `h.js`, which their own sweep passes over. Note the
control: their CMP left all seventeen parked while it waited for an answer, so
the tags are not held back by the refusal - they are held back by the question.

**That overlay is a notice, not a wall**, and the distinction matters for what
this family can claim. In the control the article is fully readable behind it -
2690 words, `overflow: visible` on both `body` and `documentElement`, the page
scrollable - and its text is the ordinary TCF one, "Abbiamo a cuore la tua
privacy / Noi e i nostri partner archiviamo e/o accediamo a informazioni su un
dispositivo". Clickio does sell a wall: Consent or Pay, their Built-in Paywall
from January 2024, and a Paywall Integration on PRO+ that sends a visitor who
declines personalized ads to a subscription page - which is what the
`paywall-logged-in` and `paywall-subscribed` conditions serve. **Not one of the
thirteen tenants read runs it**, so this repo has never seen one and nothing
here should be read as a measurement against one. What can be said is narrower
and comes from the request log: the UI is drawn by the CMP core under
`/t/cmp/v3/`, and with the loader replaced that is never fetched - three
requests in the control, none with the resource - so a wall Clickio itself
draws cannot render. A paywall the publisher enforces server-side, by
truncating the article or checking a subscription before it answers, is outside
anything a resource can reach.

`clickio-accept.js` frees the purpose-gated one too, which is the only thing
granting consent changes here.

### Which tenants put anything on screen

Of the thirty-one read, **six draw Clickio's own notice from outside the EEA** -
`meteoweb.eu`, `meteolive.it`, `scattidigusto.it`, `rockit.it`,
`artribune.com` and `dizy.com` - each with `#cl-consent` present and
`getState()` answering `-1`. It is theirs, and the test is causal rather than
circumstantial: on every one tried, replacing the loader removes `#cl-consent`
and takes `/t/cmp/v3/` from three requests to none.

Two other overlays look like consent notices and are not. `adv_Intropage` on
`dday.it` is an ad interstitial and `menu-panel` on `webnews.it` is the site's
own navigation; both are present with the loader replaced, because nothing of
Clickio's drew them. Any survey that counts fixed, high-z-index boxes will
report them, which is why the causal test is the one that settles it.

**One tenant is actually walled, and it is not the obvious one.**
`artribune.com` carries `overflow: hidden` on both `body` and the root element
in the control, and `visible` on both with the loader replaced.

Measuring that needs care, and the first attempt here got it wrong.
`window.scrollTo()` moves the page on `artribune.com` even with the notice up,
which reads as "not blocking" and is an artefact: `overflow: hidden` on the
root stops a visitor's wheel and not a script. Driven with twelve real wheel
ticks instead:

| | scrollY after wheeling |
| --- | --- |
| `artribune.com`, control | **0** - the visitor cannot move |
| `artribune.com`, with `clickio-reject.js` | **2640** |
| `rockit.it`, control | 2640 |
| `rockit.it`, with `clickio-reject.js` | 2640 |

So `artribune.com` really does trap a visitor at the top of the page until they
answer, and this frees them - not by undoing the lock but by never letting it be
applied, since the code that would set it is not fetched. `rockit.it` carries
`body { overflow: hidden }` too and was called locked here on that basis, but
its root element still scrolls and a visitor moves 2640px in both passes: that
one is the site's own styling and was never a wall. `meteoweb.eu`, which these
docs have used as the example throughout, never locked anything either - its
article is readable behind the notice in both passes.

Use a wheel, not `scrollTo`, and read the scroll position rather than the
`overflow` value, which says what the page asked for and not what the visitor
gets.

The other four were then wheeled as well, rather than left on the `overflow`
reading that this section has just finished calling unreliable, and the answer
holds: `meteoweb.eu` moves 2420px behind its notice, `meteolive.it` and
`scattidigusto.it` 2640px, `dizy.com` 1065px. **`artribune.com` is the only one
of the six that blocks a visitor**, and that is measured on all six now and
inferred on none.

The same pass counted what sits over the page - anything fixed or sticky,
covering most of the viewport, visible and not transparent - and each of those
four carries exactly one in the control and **none** with `clickio-reject.js`.
That is the notice itself, and it is the plainest statement of what this
resource does to these tenants: the cover is gone on every one, whether or not
it was holding the visitor still.

### Refusing does not cost you the video; leaving the notice up does

The thing a refusal is expected to break is an embed, and on the one tenant
read that carries real video embeds it is the other way round. `rockit.it` is a
music magazine with five YouTube embeds in its markup, and it is one of the
sites that calls `getState()`:

| `rockit.it` | YouTube frames | YouTube requests | ad requests | iframes |
| --- | --- | --- | --- | --- |
| control, notice unanswered | **0** | **0** | 1 | 0 |
| `clickio-reject.js` | **1** | **23** | 55 | 8 |
| `clickio-accept.js` | 1 | 24 | 67 | 15 |

With the notice sitting there undecided the page loads no embed at all. A
refusal makes it inject the embed and fetch it, because what that page waits for
is a decision and not a particular one - `getState()` answering `-1` holds it,
and `1` releases it either way. Refusing and consenting differ only in how much
advertising comes with it: 55 ad requests against 67, eight iframes against
fifteen.

`meteoweb.eu`'s native `<video>` carries the same `src` and the same
`readyState` in all three passes, so consent never touched it; consenting adds
seven ad iframes and takes ad requests from three to thirty-eight.

This is the same shape as the first measurement this family was built on, on
`fcinter1908.it`, where the Dailymotion player loaded and fetched its video
identically with and without the resource while ad-exchange calls fell from 212
to 40.

Checked across every tenant whose markup carries a player, control against
`clickio-reject.js`:

| tenant | players | media requests | ad requests | requests in all |
| --- | --- | --- | --- | --- |
| `violanews.com` | 1 -> 1 | 48 -> **60** | 196 -> **60** | 426 -> 235 |
| `forzaroma.info` | 1 -> 1 | 48 -> **56** | 152 -> **40** | 359 -> 204 |
| `superluchas.com` | 1 -> 1 | 1 -> 1 | 81 -> 75 | 352 -> 358 |
| `rockit.it` | **0 -> 1** | **0 -> 23** | 1 -> 55 | 106 -> 288 |
| `gossip.it` | 0 -> 0 | 0 -> 0 | 10 -> 5 | 90 -> 80 |
| `gotovim-doma.ru` | 0 -> 0 | 0 -> 0 | 129 -> 82 | 504 -> 459 |
| `medicitalia.it` | 0 -> 0 | 0 -> 0 | 0 -> 1 | 41 -> 45 |

**Every player that exists survives the refusal, and the media requests never
fall.** On the two Dailymotion tenants they rise - 48 to 60 and 48 to 56 - which
is what skipping an ad break looks like from the network's side: the content
stream goes on being fetched and the preroll negotiation does not happen. The
advertising is what collapses, by 69% on `violanews.com` and 74% on
`forzaroma.info`.

Two of those rows are not evidence and should not be read as any.
`gotovim-doma.ru` has eleven YouTube references in its markup and initialised no
player in either pass - click-to-play thumbnails that scrolling does not
trigger - so it is unmeasured rather than unaffected. And `medicitalia.it`'s
single ad request where the control made none is this resource's own doing: it
is the queued AdSense call that `__lxG__.onConsentStateUpdate` had been
throwing on before that was put on the right object.

Counted honestly, that is nine tenants measured of which **five had a player or
a video element to lose** - `violanews.com`, `forzaroma.info`,
`superluchas.com`, `rockit.it` and `meteoweb.eu`, plus `fcinter1908.it`
earlier - and **not one of them lost it to a refusal.** The remaining four had
nothing to lose, so they are arithmetic rather than evidence. What costs the
visitor the video is the question nobody answered.

### Blocking the loader breaks the video; this is what fixes it

The reason this resource exists, measured. Twenty tenants were reported as
losing their video when Clickio is blocked, so each was loaded three ways: the
control, with the loader request **aborted** the way a plain block rule aborts
it, and with the loader answered by `clickio-reject.js`.

| | tenants with a player | player iframes | media requests |
| --- | --- | --- | --- |
| control, Clickio loading | 17 of 19 | 1 | 36-57 |
| **loader blocked** | **0 of 19** | **0** | **5** |
| `clickio-reject.js` | **19 of 19** | **1** | 50-62 |

**Blocking breaks the video on every tenant, and this restores it on every
tenant.** The failure is total and identical across all of them - the player
iframe is never created and media requests fall to five - which is what the
report described. The site list: `calcionapoli1926.it`, `cittaceleste.it`,
`derbyderbyderby.it`, `fantamagazine.com`, `fcinter1908.it`, `forzaroma.info`,
`golssip.it`, `ilmilanista.it`, `juvenews.eu`, `mediagol.it`,
`milanistichannel.com`, `mondoudinese.it`, `numericalcio.it`, `padovasport.tv`,
`pianetamilan.it`, `sosfanta.com`, `toronews.net`, `tuttobolognaweb.it` and
`violanews.com`. `hellas1903.it` was on the report and carries no Clickio loader
at all, so it is unaffected in all three passes and whatever broke there is
something else.

Two of them are worth separating out. `ilmilanista.it` and `juvenews.eu` have
**no player in the control either** - 0 players and five media requests with
Clickio running normally and its notice unanswered - and the resource is what
frees them, at one player and 51 media requests. So on those two this is not
repairing damage a block did; it is better than leaving the CMP alone, the same
shape `rockit.it` showed.

**The API surface was checked on the same nineteen, and nothing is missing.**
With `clickio-reject.js` answering the loader: **zero uncaught exceptions on all
nineteen**, no tag left parked anywhere, `getState()` answering 1 and `__tcfapi`
a function on every one. The only console error across the set is
`fantamagazine.com`'s id-sync script saying *"Aborting because no consent was
present on the request or stored server-side"*, which is a third party declining
to sync because the refusal reached it - the resource working rather than a gap.

The objects end up carrying `consentQueue`, `getConsentApplicable`,
`getConsentType`, `isGdpr` and `onConsentStateUpdate` on `__lxG__`, and
`consentCallback`, `consentRR`, `consentToAll`, `getGoogleConsentMode`,
`getPurposeOneAllowed`, `getState`, `messageControl`, `showConsent`, `sid` and
`ver` on `__lxG__consent__`. `messageControl` is **not** this resource's - the
page's own ad stack puts it there, and it survives because the resource adopts
the object it finds rather than replacing it. `geo` and `ray` stay absent, which
is the deliberate gap recorded below and not an oversight; nothing on these
nineteen reads them.

**None of these nineteen carries a loader tag in its markup.** Each has only
`<link rel="preconnect" href="https://clickiocmp.com">` and an identical
preconnect block naming the same UUID-named wrapper host, so the loader is
injected at runtime by a shared ad-management layer rather than written into the
page. That is the `forzaroma.info` and `violanews.com` case from earlier, and it
is the norm across this publisher network rather than an exception - a static
grep for `consent_<sid>.js` finds nothing on any of them. It also confirms the
filter rule reaches a dynamically injected loader: `$script` matches the request
whoever created it, and all nineteen were answered.

**Measure the blocked pass, not just control against the resource.** The
nine-tenant table above compares those two and concludes a refusal costs no
video, which is true and is the weaker half of the story. Only the blocked
column shows what the resource is *for*: without it, every one of these pages
loses its player, and the filter list this ships with has no plain block rule on
`clickiocmp.com` precisely so that never happens - the single rule is
`||clickiocmp.com/t/consent_$script,redirect=clickio-reject.js`, a redirect
rather than a block.

### Their five second fallback is a race this cannot reliably win

`superluchas.com` and `tvdream.net` carry the same snippet, which gives the CMP
five seconds and then answers for it:

```js
setTimeout(function(){ l || document.documentElement.dispatchEvent(
    new CustomEvent("clickioConsentEvent", { detail: { state: 0 } })) }, 5e3)
```

The announcement here goes out at `DOMContentLoaded`, and on most tenants that
is inside five seconds - but not on all of them. Timed from navigation start,
with `clickio-reject.js` answering the loader, over three runs:

| tenant | DOMContentLoaded | announcement |
| --- | --- | --- |
| `superluchas.com` | 812 - 1045ms | tracks it within 100ms |
| `tvdream.net` | 2192 - 2325ms | tracks it within 10ms |
| `tvblog.it` | 2436 - 3352ms | tracks it within 1ms |
| `meteoweb.eu` | 4023 - 4768ms | tracks it within 10ms |
| `pcbolsa.com` | 6056 - 8229ms | tracks it within 50ms |

Read those as ranges and not as figures. `pcbolsa.com` moved by two seconds
between runs on the same machine and the same connection, so any single number
here says more about the run than about the tenant. What does not move is that
the announcement lands with `DOMContentLoaded`, give or take milliseconds,
which is the only part the resource controls.

Losing that race would cost the **accept** build its grant, because their queue
runs its functions on the fallback's no-consent answer and blanks each one
afterwards, so a later state of 1 arrives at callbacks that are already spent.
The reject build is unharmed either way, since the fallback's 0 and this
resource's 1 both come out as no consent.

**Capping the wait does not fix it, and it was tried.** A 3000ms timer
alongside the `DOMContentLoaded` listener changed no measured outcome on any of
those six: their deadline is counted from their own snippet, which runs early in
`<head>`, while any timer here can only start when the loader is fetched. On
`pcbolsa.com` that is around 3.4s and on `meteoweb.eu` around 1.8s, so
`start + 3000` lands at or past `DOMContentLoaded` anyway and the listener still
wins. The change cost 726 bytes for nothing and was reverted.

So this is a documented race and not a fixed one. It is also not currently lost.
Of the twenty-nine tenants whose markup was read, three listen for
`clickioConsentEvent` at all and only two answer it themselves - and those two,
`superluchas.com` and `tvdream.net`, reach `DOMContentLoaded` in about one and
two seconds. `meteoweb.eu` listens without any fallback, so its 4600ms costs it
nothing. `pcbolsa.com`, the slow one, does not listen at all; it only calls
`showConsent`.

Losing the race needs a tenant with both the snippet and a slow document, and
none read has both. That is twenty-nine of thirty-one, read statically, so it is
not a guarantee for two reasons: two tenants were never sampled, and a snippet
injected at runtime would not appear in markup at all - which is exactly how
`forzaroma.info` and `violanews.com` turned out to carry the loader after a
static grep said they did not.

**If one does turn up, the fix is not a timer** - it is to announce as soon as a
listener could exist, which means knowing where that tenant registers one.

**None of the six is a Consent or Pay wall.** Every one offers "Rifiuta e
chiudi" alongside "Continua senza accettare" or "Se vuoi puoi non accettare",
and not one offers a price, a subscription or a paid tier. The partner counts
differ per tenant - 1761 on `meteoweb.eu`, 476 on four of them, 459 on
`dizy.com` - which is vendor configuration, not a different product. So the
paywall conditions this resource answers are provided for, and no tenant read
has yet exercised them.

All of it from outside the EEA, where `getState()` answers `-1` or `null`.
Consent or Pay is aimed at EEA visitors, so none of this rules it out; it only
says that none of thirty-one tenants shows one here.

The consequence people expect from that is a player which stops on a refusal,
and **on the one page where it was measured it does not**. On `fcinter1908.it`
the Dailymotion player is embedded with `dailymotion-adv-enabled-value` and
nothing in that page's markup gates it on consent - no `consentQueue`, no
`__lxG__consent__`, no `__tcfapi` near it - so the player reads the consent
signal itself and decides. Measured in a real browser, both passes scrolled to
bring the scroll-triggered player into view:

| | control | `clickio-reject.js` |
| --- | --- | --- |
| player iframes | 1 | 1 |
| dailymotion requests | 38 (6 video-ish) | 39 (8 video-ish) |
| ad-exchange requests | 212 | 40 |
| `__tcfapi` `getTCData` | refused | `gdprApplies=true`, 0 purposes |

The player loads and fetches its video either way. What falls away is the
advertising, which is the refusal doing its job. That is one page from one
network position, so it is not a promise about every tenant - a player that
does gate itself on consent would stop, and `clickio-accept.js` is the build
for that page.

## What it answers

Their object is `window.__lxG__consent__`, with `sid` taken from the replaced
file's own name - their regex is `/__lxG(\d+?)__/im` over
`"__lxG<sid>__consent__"` - and `ver` `"V4"`. A redirected script keeps that
name, so the id is read back off `document.currentScript`, failing that off a
script the page wrote, failing that off a `window.__lxG<sid>__` the page set up
first.

| method | reject | accept |
| --- | --- | --- |
| `getState()` | `1` | `1` |
| `getGoogleConsentMode()` | `0` | `2` |
| `getPurposeOneAllowed()` | `0` | `1` |
| `showConsent()` | `null` | `null` |
| `consentToAll()` | `null` | `null` |

Three more hang off **`__lxG__`**, not off this object, and a first cut of this
family put all three in the wrong place. Read off a live page, their
`__lxG__` carries `consentQueue`, `geo`, `ray`, `isGdpr`, `getConsentType`,
`getConsentApplicable` and `onConsentStateUpdate`, while their
`__lxG__consent__` carries only the seven above. Their own source says the same:

```js
z(Q().getConsentType) || (Q().getConsentType = function(){ return "tcf" },
  Q().getConsentApplicable = function(){ return !1 },
  Q().onConsentStateUpdate = function(e){ ... })
```

where `Q()` is `c.__lxG__`.

The command surface is exact. Their loader answers `ping`, `getTCData`,
`getInAppTCData`, `addEventListener`, `removeEventListener`, `getVendorList`
and `setGdprApplies`, and those seven are what this answers - no more, and
nothing of theirs left out. Verified on `donnaglamour.it` and
`blitzquotidiano.it` with the loader request answered by the resource, as uBO
answers it: a listener registered the way those pages register theirs is called
back with `success: true`, `eventStatus: "tcloaded"`, `cmpId: 63`,
`gdprApplies: true` and no purpose consented, at `listenerId` 6 and 14 - so
five and thirteen listeners of the pages' own were already registered and being
served.

**Whether theirs publishes `__tcfapi` to a non-EEA visitor varies by tenant**,
and an earlier version of this page said flatly that it does not, on two tenants
that do not. `donnaglamour.it` and `blitzquotidiano.it` publish none, matching
their documented "not present for non-EEA users by default". `tvdream.net` and
`dmove.it` publish one, which answers `cmpId: 63`, `eventStatus: "tcloaded"`,
`gdprApplies: false` and no `purpose` object at all. So the setting is
per-tenant, and the honest statement is that some tenants answer out of scope
and some do not answer.

Either way the difference from this resource is the intended one and the
largest it makes: theirs answers `gdprApplies: false`, because nothing applies
to that visitor, and this answers `true` with every purpose refused, because a
refusal only means something where the framework applies. That is the same
decision `getConsentApplicable()` records below, reached through the IAB's API
instead of theirs.

| method, on `__lxG__` | reject | accept |
| --- | --- | --- |
| `getConsentType()` | `"tcf"` | `"tcf"` |
| `getConsentApplicable()` | `true` | `true` |
| `onConsentStateUpdate(fn)` | `fn(null, true)` | `fn(null, true)` |

`medicitalia.it` is why the placement matters rather than being a tidiness
point. Its own markup queues this:

```js
window.__lxG__.consentQueue.push(function() {
    __lxG__.onConsentStateUpdate(function (consentData) {
        runWhenIdle(loadAdSenseBottom);
        googletag.cmd.push(function(){ googletag.setConfig({targeting: {...}}); });
    });
});
```

so with the method on the wrong object that call throws, and the page's AdSense
load and its ad targeting never happen.

`getState()` is `1` on both because **a refusal is a decision**. Their scale is
`null` out of scope, `-1` shown and undecided, `1` decided, and `0` only as a
timeout fallback their own code never reports. Leaving it at `-1` would say the
banner is up and waiting, which is the one thing that is not true here.

`getGoogleConsentMode()` runs `null` unknown, `0` declined, `1`
non-personalized, `2` personalized, `3` Google requests, `4` limited ads.
`getPurposeOneAllowed()` runs `null`, `0`, `1`.

The cross-check that makes those values more than documentation: the
out-of-scope stub in their own bundle is

```js
function N(){ return { state:function(){return null},
                       I:function(){return 2},
                       Z:function(){return 1} } }
```

a visitor nothing applies to, reported as state `null`, Google `2`
(personalized) and purpose one `1` - exactly what the documented scale predicts
for someone outside the regulation. Their `showConsent` and `consentToAll` are
assigned `function(){return null}` on that same path.

`consentToAll()` is **not** a grant on the reject build. There is nothing here
that can consent, and `null` is what theirs answers where it cannot either.

`getConsentApplicable()` is the one value deliberately not copied: their bundle
answers `false`, but that is the out-of-scope path talking. A refusal only means
anything where consent applies, so it answers `true`.

`onConsentStateUpdate(fn)` hands `fn` **`(null, true)`**, which is theirs rather
than a guess. The merge their source appears to do is dead - it is guarded by
`if (O && O !== O)`, which is never true - so what actually runs is `O.H(e)`,
and the only `O.H` that can be read is

```js
H: function(a){ a.apply(null, [null, !0]) }
```

The in-scope object is built in the CMP core under `/t/cmp/v3/`, which this
stops being fetched, and the one key name visible anywhere in their loader is
`otherVendors` - not enough to build a schema from. An earlier cut passed the
TC data instead, which no version of theirs does. `medicitalia.it` binds the
argument and never reads it. The answer never changes here, so each watcher is
called once, and one registered after the state was announced is called at
once.

## A tenant's own listener, which is the best check there is

`superluchas.com` writes this, and it reads as a specification for everything
above:

```js
document.documentElement.addEventListener("clickioConsentEvent", function(o){
    var a = o.detail.state; l = true;
    null === a ? (t = true, n = true, s())
      : -1 === a || (0 === a ? (t = false, n = false, s())
      : 1 === a && (t = !!e.__lxG__consent__.getGoogleConsentMode(),
                    n = !!e.__lxG__consent__.getPurposeOneAllowed(), s()))
}, false);
setTimeout(function(){ l || document.documentElement.dispatchEvent(
    new CustomEvent("clickioConsentEvent", {detail:{state:0}})) }, 5000);
```

Every detail this family had to get right is in those nine lines: the listener
is on `document.documentElement` and not on `window` or `document`, the payload
is read as `detail.state`, and a state of `1` sends it straight to
`getGoogleConsentMode()` and `getPurposeOneAllowed()` **on `__lxG__consent__`** -
which is where those two live and where `onConsentStateUpdate` does not. There
is also a **five second deadline**: if no event has arrived the page fires its
own with `state: 0`. The announcement here waits for `DOMContentLoaded`, which
is inside that window on every page measured.

Measured on that page, control against the resource: the control's event carries
`state: null`, which sends its handler down the `null === a` branch and has it
assume **consent** - out of scope, nothing applies. The resource's event carries
`state: 1`, so the same handler reads `!!getGoogleConsentMode()`, gets `false`
from the declined `0`, and treats the visitor as refusing. The page needs no
changes for that to work; it was already written to read it.

`showConsent()` answering `null` is theirs, not an assumption: called on that
page's control, where the real CMP is loaded, it also answers `null` and draws
nothing. It is the most-reached-for method across the tenants read - a footer
control on `pcbolsa.com` ("Gestionar cookies") and the Azerion privacy badge on
`pianetabambini.it`, which guards it with `null !== getState()` and so does try
it here. Those controls do nothing, and nothing is what the CMP they call into
can do once it is not there.

## The loader is not always fetched at document_start

`pianetabambini.it` parks the Clickio loader itself, with a WordPress
performance plugin:

```html
<script async type="pmdelayedscript" src="//clickiocmp.com/t/consent_236852.js"
        data-perfmatters-type="text/javascript" data-cfasync="false"
        data-no-optimize="1" data-no-defer="1" data-no-minify="1"></script>
```

Perfmatters holds it until the visitor interacts, so on a page opened and left
alone the loader is never requested at all - and `meteoweb.eu` carries
`data-no-optimize="1"` on 29 tags for the same family of plugin. The
consequence for this resource is that it can start long after the document is
parsed rather than at `document_start`, with `readyState` already `complete`
and every parked tag already in the page. Both paths are covered: the
announcement and the consent-mode push run at once where the document is no
longer `loading`, and the first sweep catches tags that are already there.

## Where the event goes

This is the whole of it, and it is the easiest thing to get wrong. Their
bundle:

```js
var E=document, c=window, ya=E.body, za=E.documentElement;
...
za.dispatchEvent(b(e));
```

`clickioConsentEvent` is dispatched at **`document.documentElement`** - not at
the window, and not at the document. It does not bubble either: the string
`bubbles` does not appear in that bundle once, and their modern path builds the
event as

```js
new CustomEvent("clickioConsentEvent", {detail:{state:e}})
```

where `bubbles` defaults to false. Only their legacy `initCustomEvent` path
passes `true`, and no current browser takes it.

So a listener attached where theirs fires hears it, and one attached to the
document in the bubble phase does not - because theirs does not reach there
either. Dispatched at the window this would reach nobody listening where theirs
fires; dispatched with `bubbles` it would reach page handlers theirs never
reaches. The test for this asserts all three positions at once, so either
mistake fails it.

The detail is `{state}` plus whatever their decorators add, and the Google one
adds `.google` - `P.detail.google = N().I()` - so it is `{state, google}`.

**And it cannot go out at `document_start`.** This runs in place of their
loader, before the page below it exists; theirs does not settle a state until
it has fetched its configuration, by which time the page has its listeners up.
A first cut announced immediately and reached nobody - on `laleggepertutti.it`
it logged `callback=none` against a page that had not yet been given the chance
to set one. So the event and the callback wait for `DOMContentLoaded`, the same
treatment the tag-manager push gets, and a callback the page assigns later
still fires: the state is settled from the start, and theirs calls it "once the
user consent state is determined". Verified in Chrome on that tenant - a
capturing listener on the document records `target: HTML`, `bubbles: false`,
`readyState: "interactive"`, and a bubble-phase listener on the document
records nothing.

## The record

**Their loader writes no client storage.** No `localStorage`, no
`sessionStorage`, no `document.cookie` write anywhere in that bundle, and a
reading of `laleggepertutti.it` and `navigaweb.net` in a real browser found no
`euconsent-v2` and no consent cookie of any kind. Their consent record lives
behind `__tcfapi` and their own endpoint at `up.clickiocdn.com`. So this writes
none either, and there is nothing here to clear - nor any earlier string to
recover a publisher country from, which is why `publisherCC` is a fallback
every time.

Clickio as a whole is not storage-free, though, and the distinction is worth
keeping straight: their ad stack `s.clickiocdn.com/t/<sid>/360.js` writes
`localStorage.__lxG__storage__`, which holds `__lxGr__ses` and `__lxGr__var_*`
- a session id and ad-slot variant buckets, no consent. The key name is built
at runtime, so it appears in none of their files as a literal. It is theirs to
keep: a consent resource has no business grooming ad-slot buckets.

`__tcfapi` answers a refusal the IAB's own library agrees is one, under cmpId
63, cmpVersion 5, policy version 5, with the disclosed-vendors segment TCF 2.3
requires. `addtlConsent` is the empty string their own config carries.

Their `setGdprApplies` is theirs and not the IAB's: their bundle calls
`__tcfapi("setGdprApplies", 2, fn, false)` on the out-of-scope path. Nothing of
theirs is left to call it once the bundle is replaced, and a page that calls it
is acknowledged rather than obeyed - switching GDPR off would discard the
refusal this exists to carry.

## Google consent mode

Theirs calls `gtag("consent", "update", {...})` with all seven signals -
`ad_storage`, `ad_user_data`, `ad_personalization`, `analytics_storage`,
`functionality_storage`, `personalization_storage`, `security_storage` - each
`granted` or `denied`, and pushes to the tag manager beside it:
`{consent_scope_applies: ...}` then `{event: "clickio_consent_update"}`. A page
whose tags wait on that event waits for ever without it, so both are sent, and
both wait for `DOMContentLoaded` where the document is still arriving: a page's
own `window.dataLayer = [...]` further down would otherwise take the pushes
with it.

**And theirs makes both exist before it pushes**, which matters more than it
looks:

```js
c.dataLayer = c.dataLayer || [];
c.gtag = c.gtag || function(k){ c.dataLayer.push(arguments) };
```

so the update lands on a page whose tag manager has not loaded yet, and the
container reads the queue when it arrives. An earlier cut here required both to
be up already and silently dropped the refusal where `gtag` was not - and that
call is the only thing carrying the denials. On `laleggepertutti.it` and
`navigaweb.net` `gtag` is a function by then and the all-denied update lands
after the site's own `consent default`, so the gap was latent on both; it is
closed anyway.

They tell **Microsoft UET** as well - `c.uetq = c.uetq || []` then
`c.uetq.push("consent", "update", {...})`, gated on a tenant flag. That flag
arrives with the configuration a replaced bundle never fetches, so this tells a
queue the page already has and does not invent one on a page with no Bing tag.
Neither tenant read carries one.

`disableGoogleLoadControl` is settled too, because their loader settles it
before anything of theirs runs - `c.disableGoogleLoadControl =
c.disableGoogleLoadControl || !1` - and a page reading it would otherwise find
`undefined` where theirs leaves `false`.

Their consent queue is run too. Their documentation says it stays usable
afterwards - "The queue may be consistently used even after the logic loading,
there is no need to add any additional checks" - so `push` runs the function
from then on, and the array stays an array for anything reading its length.

## Deliberate gaps

- **No `-unblock` build.** The reject build already frees what a refusing
  visitor meets, which is the paywall-gated tags - fifteen of the seventeen on
  `meteoweb.eu`. An unblock build would additionally free the ones resting on
  purpose or vendor consent, and the field evidence for that is one tag across
  thirteen tenants. If a site turns up withholding its content behind such a
  tag, that is what would justify one.
- **`data-clickio-cmp-json` is not read.** Their sweep looks it up as
  `G.dataset["clickio-cmp-json"]`, and a `dataset` key never contains a dash -
  the attribute would be `dataset.clickioCmpJson` - so that lookup is always
  `undefined` and the JSON path in their own code cannot fire. The per-condition
  attributes, which do work, are read instead.
- **`geo` is not set, and `isGdpr` is theirs in practice.** Their bundle sets
  `geo`, `ray` and `isGdpr` before anything else runs. `isGdpr` is set here,
  because a refusal rests on the framework applying; the country is theirs to
  know and not ours to invent. But their ad stack carries the same preamble -
  `s.clickiocdn.com/t/<sid>/360.js`, 767KB, stamped `/* isEu: noneu */` - and
  assigns `(window.__lxG__=window.__lxG__||{}).isGdpr=0` plainly, with no
  guard. That file is the ad stack rather than the CMP, so no rule here matches
  it, and on any page carrying it theirs is the value that survives. A reading
  from `laleggepertutti.it` and `navigaweb.net` shows `isGdpr: 0` for exactly
  that reason. Inside the EEA theirs says 1, which agrees.
- **`displayConsentUi` is not answered either, and neither is theirs.**
  `donnaglamour.it` binds it to a "Gestione Consensi" link -
  `jQuery(".change-consent").bind("click", function(){
  window.__tcfapi('displayConsentUi', 2, function(){}); })` - and the string
  appears zero times in their loader, so what would have answered it is the CMP
  core under `/t/cmp/v3/` that this stops being fetched. It falls through to
  `(null, false)`, the page's empty callback absorbs it, and the link does
  nothing. The same thing as `showConsent()`, reached a different way: a control
  for reopening a dialog that is no longer there.
- **`showUi` and `openPage` are not answered**, and that is the point: neither
  string appears in their bundle once. An earlier cut answered them `false`,
  copied from a sibling family and justified with a claim about Clickio that
  was never checked. They now fall through to `(null, false)`, which is what
  the IAB's own cmpapi does with a command it does not carry.
- **`__gpp` is not answered, and theirs does not install one either.** Their
  bundle only *patches* a `__gpp` stub the page already put up - setting
  `cmpStatus: "loaded"`, `cmpDisplayStatus: "disabled"`, `signalStatus:
  "ready"`, `applicableSections: [-1]` - and it does that on the out-of-scope
  path, beside `setGdprApplies(false)`. For an in-scope visitor there is
  nothing of theirs to match. A US (GPP national) tenant is a different job.
- **`getConsentType()` always answers `"tcf"`.** Their bundle carries `usnat`
  too, for a US-regulation tenant; which one applies arrives with the
  configuration, and every tenant read here is TCF.
- **The `clickio_cmp_<name>` tag-manager variables are not pushed.** Their
  pusher is generic - `var F={}; u((F["clickio_cmp_"+m] = k, F))`, where the
  value is a `,key:value,` string - and the names come from the configuration
  this never fetches. A container keyed on one finds it missing; inventing
  names would be worse than leaving them out.
- **`policyUrlMap` is not provided.** Their bundle reads it off their object to
  resolve a policy link per hostname. It is configuration, not behaviour.
- **`messageControl`** is on the live object on `fcinter1908.it` and appears in
  none of their three files - not the loader, not `360.js`, not
  `common_258.js` - so it comes from the CMP core under `/t/cmp/v3/` that this
  stops being fetched, and is not stood in for.
- **GPT's initial load is left alone.** Theirs calls
  `googletag.setConfig({disableInitialLoad: true})` only where `getState()` is
  `-1` - shown and undecided - and the state here is decided, so theirs would
  not either. Nothing of theirs paused the ad stack, so there is nothing here
  to resume.
- **The vendor list** is answered with its header only. The entries arrive with
  the configuration a replaced bundle never fetches, so they cannot be
  invented.
- **No EU-geo reading.** Everything here was read off a `geo: NonEu` build. The
  values an in-scope visitor is given come from their documentation, and agree
  with the out-of-scope stub wherever both can be read. A reading from inside
  the EEA would settle `getConsentApplicable`, the in-scope `N()`, and whether
  their CMP core writes `euconsent-v2` where the loader does not.
