# WebToffee GDPR Cookie Consent (the current plugin)

Part of [consent-rr](../README.md).

`/public/js/cookie-law-info-public.js` - the same vendor as the legacy plugin
([cookielawinfo.md](cookielawinfo.md)), and a different piece of software: categories, a documented API, a real
script blocker and three stored records. Slug `webtoffee-gdpr-cookie-consent` or
`cookie-law-info` depending on the vintage, and one site sampled
(`mahidol.ac.th`) serves it out of `/site-modules/` (once `/lib/`) rather than
`/wp-content/plugins/`,
which is why the rule names the path from `public/js/` on.

**Their script ships unminified**, so this family was built the way the
CookieConsent one was: their own 2.5.3 file loaded into the same page as the
resource, given the same `Cli_Data` and `cli_cookiebar_settings`, and their
reject button pressed. For a fresh visitor all three records come out byte for
byte the same.

**Their three records**, and their own constants - all four of which are the
page's to set, and are honoured:

```js
CLI_ACCEPT_COOKIE_NAME   = 'viewed_cookie_policy'     // 'no'
CLI_PREFERNCE_COOKIE     = 'CookieLawInfoConsent'     // their spelling
CLI_ACCEPT_COOKIE_EXPIRE = 365
CLI_COOKIEBAR_AS_POPUP   = false
```

- `viewed_cookie_policy=no`.
- `cli_user_preference` = `en-cli-no-checkbox-necessary-yes-checkbox-analytics-no-...`,
  their language, then the accept cookie's value, then every category.
- `CookieLawInfoConsent` = `btoa(JSON.stringify({ver, necessary:'true', ...}))`,
  with the version from their `Cli_Data.consentVersion` because their own gate
  compares it. Fields of an existing record are kept, unless one holds a
  character `btoa` cannot take - possible in their older url-encoded form -
  where the refusal is written without them (1.1.22).

All of them with their attributes: `path=/`, 365 days, `secure` and `domain`
from `Cli_Data.secure_cookies` and `Cli_Data.cookieDomain`.

Their per-category cookies are handled the way theirs does, which is not
symmetrical: their reject **erases**, while their load-time
`toggleUserPreferenceCheckBox` leaves the necessary one set to `yes`. That is
what a refusal looks like in their own storage, so that is what goes in.

**What is erased, and what never is.** `Cli_Data.nn_cookie_ids` is the site's
whole cookie table on a live payload - `paykickstart.com`'s carries
`XSRF-TOKEN`, `csrftoken`, `laravel_session` and `__stripe_mid` beside `_ga` and
`_fbp` - and `non_necessary_cookies` files those names by category, the
necessary one included. Their reject button erases the whole table once; on
each load after that, their `removeCookieByCategory` erases only what is filed
under a refused category. This runs on every load, so it erases what both
would, less anything the site filed under a category kept as necessary: a CSRF
token or a payment cookie is never touched. An older payload lists category
cookies (`cookielawinfo-checkbox-analytics`) in `nn_cookie_ids` instead, and
those are erased as before.

**Their globals.** Theirs defines `CLI_ACCEPT_COOKIE_NAME`,
`CLI_PREFERNCE_COOKIE`, `CLI_ACCEPT_COOKIE_EXPIRE` and `CLI_COOKIEBAR_AS_POPUP`
at the top of its file, and their separate `cookie-law-info-ccpa.js` reads two
of them by name - without them it throws before its opt-out link is wired. They
are defined here too, unless the page printed its own.

## Which category is theirs to keep

`Cli_Data.strictlyEnabled`, not the checkbox's `disabled` attribute. Their own
`disableAllCookies` unticks every box whose slug is not in that list, and their
`enableAllCookies` skips `checkbox-necessary` by name; the `disabled` attribute
is only how their CSS stops a click. The payload measured carries
`[ 'necessary', 'obligatoire' ]` - a translated site names the category in its
own language, and a stub that read the attribute instead would write `yes` for a
category their own reject erases.

The category list comes off their `.cli-user-preference-checkbox` boxes where
they are in the page - but this runs at `document_start`, ahead of their
banner, so on a real page it comes from `Cli_Data`: the keys of
`non_necessary_cookies`, which are the category slugs, and any
`cookielawinfo-checkbox-<slug>` in `nn_cookie_ids`. Any other name there is a
cookie and is never read as a category. A necessary category is always
recorded, under their default `necessary` where the payload names none, since
theirs only ever records with its banner - and so its necessary box - present.

## Their banner is server-rendered

Printed by PHP, like the legacy plugin's 1.x markup, so replacing the file
leaves all of it on screen. Taken out, not hidden: `#cookie-law-info-bar`,
`#cookie-law-info-again`, `#cliSettingsPopup`, `.cli-modal-backdrop` and
`.cli-settings-overlay`, plus the `cli-barmodal-open` class their modal puts on
the body. Not the body's inline `overflow`, which nothing of theirs sets: until
webtoffee 1.1.7 every pass cleared it, for the life of the page, and a page's
own modal that had locked scrolling with it scrolled behind itself.

**Their reject first unticks every box** (1.1.7). Their button runs
`disableAllCookies` - each non-necessary `cookielawinfo-checkbox-<slug>` set to
`no` - and only then erases `nn_cookie_ids`. Current sites do not list those
cookies there, so a visitor's earlier accept left them at `yes` until 1.1.7;
they are `no` now, unless the site lists them to be erased. A category with no
cookie filed under it is in no list `Cli_Data` carries - only its checkbox
names it, and that arrives with their banner, below this - so it is refused
when the checkbox arrives, and `cli_user_preference` and the record are
written again with it.

**As a scriptlet it waits for their `Cli_Data`** (1.1.7), which the page prints
inline above their script: run ahead of it, `+js()` erased nothing, recorded
only necessary, and stood the informed redirect copy down beside it.

## Their event goes to the document

Their own `ConsentAction` fires `cli_consent_update` at `document`, carrying
`{ status, categories: { accepted, rejected } }`. Fired there, with the split
the refusal actually produced - and in `reject-unblock`, with nothing rejected,
because that is what the page is being told.

**It is for a decision, not for every load.** Their script calls `AfterConsent`
from its buttons and `ConsentAction` only, so a returning visitor's page is told
nothing. Here it goes out only where no decision was stored before this ran -
their own test, `!CLI_Cookie.read(CLI_ACCEPT_COOKIE_NAME)`, so an empty value
is none either - and their `AfterConsent`, called by the page, still fires it.
Until webtoffee 1.1.5 it went out on every page. A choice comes after the
page's listeners exist, so it goes out on the turn after `DOMContentLoaded` -
heard by a listener a body script or a ready handler adds; until 1.1.7 it went
out at document_start, before any of them.

Once per page: a second copy - their tag printed twice, or a redirect and a
`+js()` both - finds `CLI.consentRR` from the first, says `kept=` and does
nothing else, rather than telling the page again and putting a second watcher
up beside the first.

## Their blocker, after a refusal

Theirs releases parked tags on every load, and a refusal does not keep all of
them parked: a script whose `data-cli-script-type` is one of
`Cli_Data.strictlyEnabled` and whose tag says `data-cli-block="false"` runs
whatever was decided. `webtoffee-reject` releases those too, and nothing else -
iframes and images stay parked, as theirs keep them. `webtoffee-reject-unblock`
releases everything but the "do not sell" tags below.

A released script is typed `text/javascript`, as theirs is:
`data-cli-script-type` is the category, not a MIME type. It runs from its own
`src`, which is where theirs looks, or from `data-cli-src` where that is all the
tag carries. Read off their 2.6.6 file. **Either only where it isn't a url that
runs as code** (1.1.17): `releaseElement` refused one and `releaseScript` didn't,
so the same markup was left parked on an iframe and freed onto a script. A
refusal releases nothing and counts nothing - the tag keeps their type and stays
inert, and `pump()` has already seen it, so it isn't tried again. **Since 1.1.18
it has to be a web address**, or one relative to the page: a `data:` src on a
script is code this origin runs, and their blocker parks network tags.
`releaseElement` keeps the looser test, because a `data:` image is a real inline
image.

**When and in what order** (1.1.8), as their `renderScripts` and `seq()` do it,
from their jQuery ready handler:

- Nothing is released before their ready: the turn after `DOMContentLoaded`,
  so after `defer` scripts and after the page's own `DOMContentLoaded`
  listeners (1.1.9; 1.1.8 went when `readyState` left `loading`, which is
  before both). Until 1.1.8 a parked script could run before a later,
  unparked library it needs - jQuery moved to the footer, or deferred -
  which theirs, releasing at ready, never does. A copy installed after
  `DOMContentLoaded` releases at `load`.
- Scripts go one after another in document order, each waiting for the one
  before it to load or fail - so `initMap` runs after the Maps library above
  it. One queue for the life of the page: a tag that arrives later joins it
  behind the rest, and one that never loads holds those behind it, as in
  theirs. A tag the page has taken out of the document is passed over
  rather than waited on, since it never loads (1.1.9). Until 1.1.8 a later
  pass went past a slow script, and anything over about 90ms let the script
  below it run first. Iframes and images do not
  wait, as theirs do not.
- An `onload` or `onerror` the page wrote on a parked tag runs, and the
  queue still goes on after it (1.1.14). Their `insertScript` sets its own callback
  and then copies the tag's attributes, so the page's handler replaces it:
  the handler runs and nothing after that tag is freed. Until 1.1.14 this
  assigned its callback after the copy, so the queue went on but the page's
  handler never ran. The CookieYes (wcc) resources have no such queue and
  are unchanged.
- A tag's `data-cli-id` becomes the copy's id, ahead of an id of its own, as
  their `insertScript` sets it - a loader that finds its own tag by id, as
  HubSpot's `hs-script-loader` does, finds it.
- Where the site sets `Cli_Data.triggerDomRefresh`, `DOMContentLoaded` goes
  out again at the end of that first sequence, their `scriptsDone`, for the
  scripts they parked that start on it.

**`reject-unblock` tells the page an acceptance** (1.1.8): `cli_consent_update`
says `status: "accept"`, as their `ConsentAction` does for one, beside the
categories it already listed as all accepted; and the page's
`CookieLawInfo_Accept_Callback`, which their init calls on every load for a
visitor who accepted, is called. The stored records still say no.
`webtoffee-reject` does neither.

## CCPA, and Global Privacy Control

Where the site has CCPA on (`Cli_Data.ccpaEnabled`), the refusal carries their
CCPA opt-out too: `ccpaOptout: true` in `CookieLawInfoConsent`, the boolean
their own `cookie-law-info-ccpa.js` writes there and their blocker reads back.
Their opt-out link, which that separate script drives and which is left alone,
then shows the visitor as opted out.

Their blocker follows it, and so does this:

- A tag marked `data-cli-block-if-ccpa-optout="true"` stays parked - the
  "do not sell" tags - even a strictly necessary script that would otherwise
  run, and under `reject-unblock` too (1.1.12): they are the sale and sharing
  tags, not the embeds unblock is for, and the record says opted out.
- In their US-only mode, `ccpaType: "ccpa"`, with CCPA on and their CCPA bar
  off, everything else runs, scripts and embeds alike, whatever the accept
  cookie says: their blocker is lifted there. The stored records still say no.
- With their CCPA bar on, or CCPA off, the GDPR refusal above holds instead
  (1.1.12): free 2.x keeps its blocker there, and for an opted-out visitor
  keeps every tag parked. Premium 2.5.3 lets a tag through on `ccpaType`
  alone; the stricter of the two is taken, since a resource cannot tell
  them apart. Until 1.1.12 analytics ran there that free keeps parked.
- In their combined mode, `ccpa_gdpr`, the GDPR refusal above holds.
- Their own "Do Not Sell" confirmation is left alone (1.1.12). It opens with a
  backdrop of the same classes as their banner's overlay, which the sweep
  used to delete; their confirm and cancel then threw removing it, and left
  the page unable to scroll. The overlays are not swept while
  `#cLiCcpaOptoutPrompt` is open.

Whether CCPA applies to the visitor is a geo-IP lookup theirs makes; none is
made here, so the opt-out is assumed to apply, the stricter reading.

They have **no Global Privacy Control handling** - nothing in their scripts or
PHP reads it. Nothing is added for it here either, because nothing needs to be:
every refusal already carries the opt-out GPC asks for.

## Nothing is logged

Their `saveLog` posts the consent to `admin-ajax.php` with
`action=wt_cli_log_consent`. The stub's `saveLog` is a no-op and the endpoint is
left alone in the filter list, because it is the site's own WordPress endpoint
and everything else on the page uses it too.

## Their stylesheets are left alone

Three ship with the plugin, and none needs replacing:

- `public/css/cookie-law-info-public.css` and `cookie-law-info-gdpr.css` style
  the bar and the settings modal - markup this resource removes, so they style
  nothing.
- `public/css/cookie-law-info-table.css` has to stay. It styles their
  `[cookie_audit]` shortcode, which is the cookie table a privacy page puts in
  its own content; `cbu.edu`'s privacy page renders seven `cookielawinfo-row`
  elements with it. Blocking that stylesheet would wreck page content that has
  nothing to do with the banner.

## Deliberate gaps

- **No accept variant.** Their blocker is the only thing they gate, and
  `reject-unblock` already frees it while storing a refusal.
- **One divergence from their own reject, deliberate.** Theirs builds
  `cli_user_preference` and `CookieLawInfoConsent` by *reading the checkbox
  states* and does not untick them first, so a visitor who had previously
  accepted gets `analytics:'true'` recorded by their own decline - beside the
  cookie it has just erased. The refusal goes in all three records here.
- **Their geo-IP gate is ignored.** `Cli_Data.geoIP` and `eu_countries` decide
  whether their banner shows at all; with no banner there is nothing to gate,
  and the refusal is stored either way.

## One engine, two WordPress plugins

```
/cookie-law-info/lite/frontend/js/script.min.js$script,redirect=cookieyes-wp-reject.js
/cookie-law-info/lite/frontend/js/script.js$script,redirect=cookieyes-wp-reject.js
/webtoffee-cookie-consent/lite/frontend/js/script.min.js$script,redirect=webtoffee-wcc-reject.js
/webtoffee-cookie-consent/lite/frontend/js/script.js$script,redirect=webtoffee-wcc-reject.js
```

CookieYes's WordPress plugin (cookie-law-info 3.x) and WebToffee Cookie
Consent 3.x run the same script with the identifiers renamed - `_cky` to `_wcc`,
the same reject loop, the same comma-separated record, the same runtime
blocker. Measured against CookieYes 3.0.0, 3.2.0, 3.4.0 and 3.6.0 from the
wordpress.org repository and WebToffee 3.5.6 as a live site serves it, and
checked by booting their own `script.min.js` on a page this had written for:
it reads the record back as refused, with the visitor's action done.

**The configuration is the page's**, unlike the hosted CookieYes script. WordPress
prints it with `wp_localize_script` just ahead of the file being replaced, so the
site's own categories, its law, its expiry and the cookies it files under each
category are all read rather than assumed. On Chromium, where a `$redirect=` to
a user resource cannot work, the scriptlet - `##+js(cookieyes-wp-reject)` or
`##+js(webtoffee-wcc-reject)` - waits for that configuration and does nothing
on a page without it.

Where the two differ, each is written as theirs writes it:

| | CookieYes | WebToffee |
| --- | --- | --- |
| record | `cookieyes-consent` at `/` | `wt_consent` at the site's own folder, with a `cookie_path` pair their reader checks - a record from another path reads as none |
| law | `_bannerConfig.settings.applicableLaw` | `_bannerConfig` keyed `GDPR` and `CCPA`; theirs asks a geo endpoint when there are two, and GDPR is taken here |
| consent under a CCPA opt-out | `yes` | `no` |
| expiry | `_expiry` | `consentExpiry` of the law |
| event | `cookieyes_consent_update` `{accepted, rejected}` | `wcc_consent_update` `{status, categories, currentLaw}`, and `wcc_cookie_consent_update` pushed to `dataLayer` |

**The WP Consent API is told deny under `reject-unblock` too** (1.3.9). Their
`wca.js` passes `getCkyConsent()` to `wp_set_consent`, which stores
`wp_consent_<category>` - the cookie the server's `wp_has_consent()` reads -
and tells every `wp_listen_for_consent_change` listener. Under unblock the
getter says every category is on, so until 1.3.9 a refusal was stored and sent
as `allow` for marketing, statistics and the rest. `wp_set_consent` is now
wrapped so `allow` becomes `deny` for their five categories, the state
`reject` leaves; the getter still says yes, which is what their video-player
and Maps modules free their held scripts on. Their file declares the function
at the top level, which replaces anything put on `window` beforehand, so it is
wrapped once their file has run - on its first assignment, or at
`DOMContentLoaded` - in time for `wca.js`, which calls it from events or as it
runs. An optimiser's try/catch around their debug build makes the declaration
an assignment, which an accessor on `wp_set_consent` wraps as it lands; a hook
another resource here already put on that first assignment is chained. The same goes for `cookieyes-reject-unblock` on a WordPress site
connected to their web app, which prints `wca.js` too.

**Their inline style goes** (1.3.8 / 1.1.10). Their PHP prints
`<style id="cky-style-inline">[data-cky-tag]{visibility:hidden;}</style>` -
`wcc-style-inline` for WebToffee - for the moment before their script runs,
and their render removes it on every load. It is removed at their init time
here too; left, the video-player and Maps placeholders, which say what is held
and offer the choice again, stayed blank.

**The refusal is their own GDPR reject**: `isNecessary` yes, every other
category no, action yes. Under CCPA WebToffee's own reject writes the
categories so too, but `consent` yes unless the opt-out box is ticked (no
until 1.1.6 said "the same"); nothing of theirs reads that token under CCPA,
and here it is no, the stricter value. CookieYes's CCPA banner has no reject,
and its opt-out leaves a category that sells nothing at yes - here it is no,
the stricter of the two.

**A record kept for another path is not a decision here** (1.1.6), as their
`isCorrectPath` has it: where consent is not shared, a stored `wt_consent`
counts only if its `cookie_path` is this site's, or it has none and the site's
path is `/`. A multisite visitor who refused on the main site has a record at
`/`; on a subsite at `/blog/` theirs treats that as a first visit and fires
`wcc_consent_update` and the `wcc_cookie_consent_update` push - until 1.1.6
this fired neither there. Nothing else is taken from such a record either: its
`consentid` - another site's consent-log id on the same domain - is not
carried into this site's record (1.1.9). Nor is a stored one that would break the
record - with a `;`, `,` or control character in it (1.1.21): it goes back
into the cookie as read, and a `;` ended the value before the refusal.

**Shared consent clears the folder's record** (1.1.9). With
`_enableConsentSharing` on, theirs and this write `wt_consent` at `/`. An
accept stored at the site's own folder from before sharing was turned on is
still there, comes first in `document.cookie` on that folder's pages, and is
the record their GCM file reads - so it granted. That one is expired at the
folder, every domain scope, and the refusal at `/` is the only record left.

**Their category cookies are erased**, as their init does on every load for
each category not at yes: each `cookieID` the site filed under a refused
category, at the domain it was filed under and host-only - with WebToffee's `*`
read as theirs reads it. Theirs expires it at their cookie path alone, which on
a WebToffee site in a folder is the folder, where no tag's cookie is; `/` is
done as well.

**Google consent mode is their separate `gcm.min.js`, and it stays.** It reads
the record. WebToffee's also waits for `_wccBannerVisible`, which theirs fires
on every load - and told the banner was *not* visible, it grants every category,
because that means the visitor was outside the banner's regions. So it is fired
here as visible, at the body and bubbling as theirs is, and their GCM, run
against this with a site default of granted, sends Google a denied update.

**The events carry the record in both modes.** `reject-unblock` tells the page's
own scripts every category is on through the getter - CookieYes's video-player
and WP Go Maps modules hold their scripts as `type="text/plain"` and free them
on `getCkyConsent` - but WebToffee's GCM turns a `wcc_consent_update` into a
Google consent update, so an event saying yes would be a consent signal sent on.

**WP Go Maps' consent cookie is kept under `reject-unblock`** (cookieyes 1.3.10).
CookieYes's module for it sets `wpgmza-api-consent-given=true` off the getter's
yes and, where WP Go Maps left the Maps API out on the server, reloads so the
server sends it; it clears the cookie on a `cookieyes_consent_update` that does
not accept the maps category. On a first visit the refusal event cleared what
the getter had set, so the reload could come back without the API and their
once-per-page guard left the map blank. The event still carries the refusal,
for their Google consent mode, and the cookie is put back straight after it, as
their module writes it - only where it was set before the event and the event
cleared it. The hosted `cookieyes-reject-unblock`'s event already says yes, so
it never cleared it.

**WebToffee's events are for a decision, not for every load.** Their
`_wccSendConsentEvent` - `wcc_consent_update` and the `wcc_cookie_consent_update`
push - runs from `_wccSetInitialState` and a choice, and their
`cookie_consent_updated` push from a choice. `_wccSetInitialState` runs where no
`action` is stored, or where the site renewed consent after the record's
`consent_time` (theirs reads a missing time as null, which any renewal beats).
So those go out here only in the same cases, as CookieYes's update does;
`_wccBannerVisible` still fires on every load, as their render fires it, and it
is what has their GCM read the stored refusal and send Google denied for a
returning visitor - their `isConsentGiven()` is true there. Until webtoffee
1.1.5 all three went out on every page.

**Their blocker is runtime only** and lives in the replaced file; nothing else
is parked in the markup, and uBlock Origin is what blocks. CookieYes 3.6 skips
itself where `window.cookieyes._ckyStore` is already set, so where their file
runs anyway it stands down rather than raising a second banner.

Not done: no banner (theirs is an inert template built only by the replaced
file), no consent log, no geo lookup, and no `consentid` minted - one already
stored is kept.

```
[consent-rr] webtoffee-wcc-reject 1.1.0 law=gdpr categories=necessary config=page cookie=written path=/blog/ consentid=none erased=1 events=2 gpc=unset banner=none log=none
```
