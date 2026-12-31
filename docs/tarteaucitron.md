# tarteaucitron

Part of [consent-rr](../README.md).

```
||tarteaucitron.io/load.js$script,redirect=tarteaucitron-reject.js
/tarteaucitron.js$script,redirect=tarteaucitron-reject.js
/tarteaucitron.min.js$script,redirect=tarteaucitron-reject.js
/\/tarteaucitron\.[0-9a-f]{6,}\.(min\.)?js/$script,redirect=tarteaucitron-reject.js
```

Both an open-source CMP a site hosts itself and a paid service at
tarteaucitron.io, and close to universal on French public-sector and media
sites.

**Two deployments, and they hand over different things.** Measured on
`cdntag.tarteaucitron.io/load.js?domain=...&uuid=...` at 1.35.0 and on a
self-hosted build, `info.gouv.fr/build/tarteaucitron.<hash>.js`:

- the **hosted loader** is one 95 KB file with the site's configuration *and*
  its service list inlined - `tarteaucitron.init({36 keys})` and
  `tarteaucitron.job=["twitterembed"]` are in the file itself. Replacing it
  takes both with it, so the resource works from their own defaults. The one
  that matters, `cookieName`, is theirs on most sites but not all: 7 of 15
  tenants measured name their own - `tarteaucitronbnf`, `nf_cookieconsent`,
  `Site Ircam`, `cookie`. So the value is the clue rather than the name: a
  cookie already in the jar whose whole value is their `!key=status` entries
  names it, and the refusal goes there. Where their default record is there
  too, or the page's own `init` names one, those win. That only helps a
  returning visitor - a first visit has no record to read the name from - and
  a site's `cookieDomain` (ircam.fr, jet.fr) cannot be read back, so there the
  refusal is a host-only copy beside theirs rather than over it. The site's linked URL is often
  `tarteaucitron.io/load.js`, which answers with a 301 to `cdntag`; the rule
  above is anchored on the domain so it takes both directly. Fifteen tenants
  measured in December 2026 all run 1.39.0, bar one whose licence had expired
  and whose file is a single `console.error`.
- the **self-hosted build** inlines neither: the page calls
  `tarteaucitron.init({...})` and pushes its services afterwards. Both arrive
  after the resource, so `init()` merges what it is given the way theirs does -
  page values win, by `hasOwnProperty` - and `job.push` is live, which is also
  what theirs is: their own build replaces `job.push` after init. Theirs hangs
nothing beside it - a plain `tarteaucitron.job.push = function (id) { ...
Array.prototype.push.call(this, id); ... }` and no `_push` - so since 1.2.7 the
native push is held in a closure here rather than on their array.

**Their own line for adding a service assigns the list to itself**, and until
1.2.1 that hung the page:

```js
(tarteaucitron.job = tarteaucitron.job || []).push('youtube');
```

It is in their README for every service and on ten of the tenants measured. The
resource feeds an assigned list through its live `push`, so a page that assigns
instead of pushing is still decided - and assigned the live list itself, that
walked a list growing as it was walked: a page's second service took 12 seconds
and 1.3GB to a `RangeError`, and every push after it threw. Their own push
skips a name already listed (`if (job.indexOf(id) === -1)`), and 1.2.1 does
too, which ends the walk at once and tells a page a repeated service once.
Names the page queued before the resource loaded stay in the list, as theirs.

**Their record is one cookie**, named by `parameters.cookieName` and defaulting
to `tarteaucitron`, with an entry per service:

```
tarteaucitron=!youtube=true!googleads=false!xiti=false
```

each status one of `wait`, `true` or `false` - measured by driving their own
*Deny All*, which leaves exactly that and `state {twitterembed: false}`. Their
writer rewrites one entry at a time rather than appending, and this does too.

**Their per-service events go to the document**, and they are not
decoration. `sendEvent` builds a plain `Event` and calls
`document.dispatchEvent`, and their own Google, Bing and Clarity glue listens
there:

```js
document.addEventListener("bingads_consentModeKo", function() {
    window.uetq.push("consent", "update", {ad_storage: "denied"});
}, {once: true});
```

so firing `<key>_consentModeKo` is how a refusal reaches the consent-mode
layer instead of stopping at the cookie. Consent mode is denied for Google and
Bing either way - and pushed in the shape theirs pushes, which was measured
rather than assumed: an **arguments object**, `Object.keys` `"0","1","2"`, not
an array. Tag Manager reads a consent command out of that shape, and an array
only looks the same under indexing, so a denial pushed as one can be passed
over. Their own file defines no `window.gtag`, and neither does this.

Each signal has its own switch, as theirs does, all on unless the page turns
them off: `googleConsentMode` for Google, `bingConsentMode` for UET and
`pianoConsentMode` for **Piano Analytics**. A switch is only seen where the page
set it *before* the resource: a hosted site's answers are inside the replaced
file - francesoir.fr turns Bing's off there, so it gets a UET denial anyway -
and a self-hosted page's `init()` arrives after the signals went out. Both
err toward the refusal. Piano Analytics is told before its SDK loads, through
`window.pdl = {requireConsent: "v2", consent: {products: ["PA"],
defaultPreset: {PA: "opt-out"}}}`, their opt-out preset. All five tenants
measured leave that one on. Their consent-mode *services* - `gcmsecurity`,
`gcmfunctionality`, `gcmpersonalization` and the rest, which meteojob.com
lists - refuse through their `fallback()`, a denied update for their own
signals; those are pushed too, after the default.

**Their refusal still loads trackers; this one loads none.** On their
defaults (`softConsentMode` off), a refused service's `fallback()` runs its
launcher anyway, so the tracker loads in consent mode, cookieless, and is
told it was denied. As of 1.39.0 that covers `googleads`, `gtag`,
`multiplegtag`, `googletagmanager`, `multiplegoogletagmanager`, `bingads`,
`clarity`, `piwikpro` and `pianoanalytics`, along with `atinternet`,
`getquanty` and `matomotm`, which load in their own opt-out or no-cookie
modes. Here a refused service
loads nothing, which is why their Clarity (`clarity('consent', false)`) and
Piwik PRO (`setComplianceSettings`) denials have no counterpart: there is
nothing loaded to tell. Nothing a reader sees depends on those trackers.

**`tac.root_available` is the exception: it goes to the window**, from their
load step, once the page has loaded and their root is in the body - their own
glue hooks it with `window.addEventListener`. This fires it there and then,
followed by `<key>_added` at the document for each service, which their glue
also waits on (`googleads_added`), and by one `tac.consent_updated` for the
writes made at document_start; after that, every write is announced as it
happens, as theirs announces each `cookie.create`. `tac_consent_update` is not a DOM event in theirs: it is a
dataLayer event, pushed with `tacAuthorizedVendors` where the page set
`dataLayer: true` and something was authorised - so under the unblock variant
only, and never under the plain refusal. Their cookie attributes are kept as
well: `Secure` on https and `samesite=lax`.

## Keeping the videos and social embeds

`tarteaucitron-reject-unblock.js` consents to **video and social** and refuses
everything else. Their own model makes that a clean cut rather than a guess:
every service carries a type, and their own `respondAll` takes a type to act
on. Over the 247 services in 1.35.0:

| type | count | |
| --- | --- | --- |
| `analytic` | 67 | refused |
| `ads` | 51 | refused |
| `api` | 29 | refused - maps; their captcha among them is not, below |
| `video` | 26 | **consented, and started** |
| `support` | 23 | refused |
| `other` | 22 | refused |
| `social` | 21 | **consented, and started** |
| `google` | 6 | refused |
| `comment` | 2 | refused - disqus and facebookcomment, a tracker wearing a comment box |

**A captcha is never refused**, since 1.2.2, under either resource. Their
`recaptcha` is typed `api` and their `hcaptcha` `other`, both refused by type,
so a contact, login or comment form a site guards with one through them
could not be sent - and with no banner there is no "allow" box in its
placeholder to click, as theirs has. A service whose key or name reads as a
captcha - `captcha` or `turnstile`, any case: reCAPTCHA, hCaptcha, MTCaptcha -
is consented to and started, `<key>=true`, as the usercentrics resource does.
Under the plain refusal that is the one thing that can make it ask for their
services bundle: a captcha pushed before it, by a key that says so.

One name is refused despite its type, and it is there because **two of their
own bundles disagree**: `acast` is `type: "other"` in info.gouv.fr's
self-hosted build and `type: "video"` in their CDN's services bundle at the
same version. A reader's record from that page refuses it, and replacing a
site's build takes its typings with it - so the registry this falls back to
must not end up the more permissive of the two. It is podcast advertising and
measurement under either typing.

Measured against that reader's own cookie, this resource reproduces it entry
for entry, including the five services that tenant defines itself and their
public bundle has never heard of - those are refused because an unknown type
is refused:

```
!eulerian=false!locala=false!kword=false!doubleclick=false!criteo=false
!azerion=false!amazondsp=false!adform=false!brevonotification=false
!acast=false!youtube=true!vimeo=true!dailymotion=true!facebook=true
!instagram=true!twitterembed=true
```

**How it starts one**, which is the part that cannot be faked: a service's
launcher is `tarteaucitron.services[key].js()`, and it builds its embed through
this resource's own functions -

```js
js: function() {
    tarteaucitron.fallback(["youtube_player"], function(x) {
        var video_id = tarteaucitron.getElemAttr(x, "videoID"), ...
    });
}
```

- so `fallback`, `getElemAttr`, `getStyleSize` and `addScript` are implemented
rather than stubbed, and their own launchers run against them. Driven against
their real 1.35.0 bundle, their YouTube launcher builds
`<iframe src="//www.youtube-nocookie.com/embed/...">` while `googleads` stays
`!googleads=false`.

**`getElemAttr` escapes what it returns, as theirs does** (1.2.3). Their
launchers paste its result into markup, as in
`'<iframe title="' + getElemAttr(x, 'title') + '"'`, and `fallback` assigns
that to `innerHTML`. Before 1.2.3 the value came back raw, so on a page that
lets a visitor post `class` and `data-*` (DOMPurify's default keeps both), a
`data-title` of `x" onload="...` became an event handler, and the unblock
resource launches video services without a click.

It now follows theirs exactly:
- every value goes through their `fixSelfXSS`, which escapes all five of
  `& < > " '`;
- `srcdoc` is read only from the plain attribute, never from `data-srcdoc`;
- an empty `data-` attribute falls through to the bare one;
- the exported `fixSelfXSS` is the same function. It used to escape only `<`.

This was reported against Brave's copy of `tarteaucitron-reject-unblock.js`.

The two other helpers whose answers land in their launchers' markup and
URLs now match theirs too:
- **`getLanguage`** returns only a code from their 36-language list: a
  `tarteaucitronForceLanguage` on that list, then the page's `lang`, then
  the browser's, then `en`. It used to return any two characters of
  `<html lang>`, which their Amazon launcher pastes into an iframe's
  markup.
- **`getLocale`** returns their eight (`fr_FR`, `en_US` …) or `en_US`. It
  used to return the browser's own `en-US`, which their Facebook launchers
  put into `connect.facebook.net/<locale>/sdk.js`, a path that doesn't
  exist there.
- **`getElemWidth` and `getElemHeight`** (1.2.4) return the `width`/`height`
  attribute, then `clientWidth`/`clientHeight`, as theirs do. They used to
  return the rendered `offsetWidth`, which is 0 for the empty placeholder a
  launcher fills, so their RumbleTalk chat box came out `height: 0px`.

The registry those launchers live in is their services bundle. Where the page
loaded it itself, it is adopted. Where it did not - the hosted loader fetches
it with `addInternalScript(pathToServices)` - this fetches that one file and
nothing else, which is the request the replaced file would have made anyway -
sent with `referrerpolicy="no-referrer"`, since a static file needs no page
address. **A service whose type is not known yet is held in the meantime** at
their own undecided status, `!youtube=wait`, with no event, and decided once
when the bundle answers. Refusing it first told a page
`youtube_consentModeKo` and then `youtube_consentModeOk` a moment later - for
every service a hosted page pushes itself, since there the bundle is never in
place first. A page's own `setConsent(key, false)` is final, held or not,
against anything but a yes from the page: since 1.2.9 their `respondAll`,
which a site's own Refuse all link calls, no longer turns it back into a yes,
while `setConsent(key, true)` and `respondAll(true)` still can, answered by
type. Nothing starts while it is held, consent mode is already
denied, and a bundle that fails leaves everything refused rather than
everything open. A name refused whatever its type - `acast` and the `gcm*`
consent-mode services - is refused at once, and nothing is held once the
bundle has answered. The filter patterns above are written so they cannot catch that bundle,
or this variant would be a no-op.

A page cannot argue its way past the cut either: `respondAll(true)` and
`setConsent(key, true)` are answered by type, not by the caller.

**Not done, deliberately:**

- **no banner.** Nothing is built, so there is no external CSS to fetch, and a
  refused embed is left as the page wrote it rather than covered with their
  "click to allow" box. The one exception is an **empty hidden
  `#tarteaucitronRoot`**, put up at their load step: their `tac.root_available` means the markup is there
  to reach, and pages hook it to put their own button inside the root, so
  firing it over a null throws inside the page's own handler. One empty
  container is not a banner. Their own two hooks run too, since 1.2.2:
  `tarteaucitron.events.init()` at the end of every `init()` and
  `events.load()` at that load step, starting as their two no-ops so a page
  calling one does not throw. On a hosted page, whose `init()` went with
  their file, `events.init()` runs once as this loads.
- **no reload.** Their `respondAll` sets `tarteaucitron.reloadThePage` when a
  refusal revokes a service that had already launched. Nothing a refusal
  covers launches here, so there is nothing to undo.
- **no beacon.** Their `pro()` accumulates a status string and posts it to
  `logs.tarteaucitron.io/collect` with the site's uuid and domain through
  `sendBeacon`. It is a report of the visitor's choice to a third party, and it
  is most of the reason to replace the file. `pro` and `proPing` keep their
  shape and send nothing.
- **no accept-all.** A grant for an ad or analytics service would be a grant,
  and this repo's accept resources are for walls that withhold content.
  Nothing here withholds anything.

## Their do-not-track switch

Their own code reads the header four ways - `navigator.doNotTrack === "1"`,
`=== "yes"`, `navigator.msDoNotTrack === "1"`, `window.doNotTrack === "1"` - and
acts on it only where the page set `handleBrowserDNTRequest`, writing
`<service>=false` per service. A refusal is that already, so nothing changes
there; `tarteaucitron-reject-unblock.js` consents to video and social, and with
that switch on and the header sent it consents to **nothing but a captcha**.
Theirs would refuse the captcha too; it is kept, as in both variants, because a
form a site guards with one could not be sent otherwise. The flag is also
exposed the way theirs is - a boolean off their parameters, assigned inside
`init` - where it used to be a function here, which is always truthy.
