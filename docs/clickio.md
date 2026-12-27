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

## They park nothing

There is no auto-blocker in that bundle. Counted over it: no
`type="text/plain"`, no `data-src` rewriting, no `setAttribute("type")`, no
`beforescriptexecute`. Their pausing feature is opt-in and publisher-driven,
through `data-clickio-cmp-json` attributes their bundle reads off the
publisher's own tags (`G.dataset["clickio-cmp-json"]`), and **none of the three
tenants read carries a single one**.

That is why there is no `clickio-reject-unblock.js`. An unblock build exists to
free a tag a CMP parked, and there is no parked tag here to free. What gates a
page instead is the TCF string and Google Consent Mode, which the vendors read
for themselves.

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
| `getConsentType()` | `"tcf"` | `"tcf"` |
| `getConsentApplicable()` | `true` | `true` |
| `showConsent()` | `null` | `null` |
| `consentToAll()` | `null` | `null` |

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

`onConsentStateUpdate(fn)` hands `fn` the TC data. Theirs merges two snapshots
its TCF accessor returns and passes the result; the answer never changes here,
so it is called once.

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

- **No `-unblock` build**, for the reason above: there is no parked tag to
  free. If a tenant turns up using `data-clickio-cmp-json` on its own tags,
  that is the evidence that would justify one.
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
