# Cookie Tractor

Part of [consent-rr](../README.md).

Cookie Tractor is a Danish consent manager. A site puts their one script in
`<head>`:

```html
<script src="https://cdn.cookietractor.com/cookietractor.js"
        data-lang="en-US" data-id="<website key>"></script>
```

Some sites load it from `cdn-eu.cookietractor.com`. Once the body is there, it
loads the site's own config, `/ext/<key>/<host>/<lang>.js`, which holds the
banner's HTML and the site's cookie lists and calls
`cookieTractor.initCookieConsent()`. A choice is logged by a POST to
`app.cookietractor.com/consent/save`, but the choice itself lives in a
first-party cookie.

Sites seen: webmatematik.dk and mathplanet.com on `cdn.`, and proffsmagasinet.se
and staypro.dk, .no and .fi on `cdn-eu.`. EasyList Cookie blocks
`||cookietractor.com^$third-party`, and allowlists `cookietractor.js` on the
last four, where the real banner then shows.

## How it was read

Their script (about 29 KB) was run in headless Chrome, driven over the
DevTools protocol, against one live site's config (mathplanet.com's). Both
files were served from local copies. Everything else was failed, never sent,
their consent log among it. Their Only necessary was clicked and the next page
loaded. Then this resource ran in place of their script, and its record was
handed back to their real script.

Their script shows no banner to a crawler, and it counts HeadlessChrome as
one, so the harness gives the browser an ordinary Chrome user agent. To run
it again, fetch the two files into a scratch directory, never into the repo,
and serve the page and both files from the request interception.

## Their record

Only necessary writes the cookie `_cc_cookieConsent`, `encodeURI`'d JSON:

```json
{"user":"<uuid v4>","consents":["necessary","undefined"],
 "availableConsents":["undefined","necessary",<the site's categories>],
 "utc":<ms>}
```

It's host-only, or on the config's `cookieDomain` where one is set. It has
`Path=/` and lasts 365 days from `utc`, with `SameSite=None;Secure` on https
and `Lax` on http. With their consent log failing, the cookie is still
written, and the banner stays down on the next page.

This writes the same record. It keeps the `user` key of a record already
there and takes a fresh `utc` on every load. A copy on a parent domain, from a
`cookieDomain`, is expired so it can't be read first. Their real script,
handed this record, showed no banner and read the refusal from it.

`availableConsents` comes from the site's config, which isn't loaded here, so
it lists all four categories. That matters for one Google consent mode key:
theirs grants `functionality_storage` on a site with no functional category,
as mathplanet.com's has none. Listing all four keeps it denied, the stricter
answer. Their script, given this record, sent it denied too.

## What the page sees

At boot, as theirs does with a record:

- **Google consent mode:** `set ads_data_redaction`, `url_passthrough` and
  their `developer_id`, then a default with all denied but
  `security_storage`, `wait_for_update: 1500`, then an update, the same
  denial. This goes to the data layer their tag names in
  `data-gtm-data-layer-name`, or `dataLayer`, through the page's own `gtag`
  if it has one. Their tag's `data-gcm-mode="disabled"` or
  `data-gcm-disabled="true"` turns this off, and `data-gcm-defaults="false"`
  leaves only the update. A `data-gcm-mode` they don't know is ignored, and
  with one there at all `data-gcm-disabled` isn't read, as theirs. A page's
  `window.cookieConsentSettings` comes last: its `cmMode` wins over the tag,
  and anything but `advanced` or `basic` sends nothing; `cmInitialized` says
  the page set consent mode up itself, and then nothing is sent either; and
  `cmAdsDataRedaction`, `cmUrlPassthrough` and `cmWaitForUpdate` go into the
  default as given. Those are the ones theirs reads from it.
- **Microsoft UET:** `uetq.push('consent', 'default', {ad_storage:
  'denied'})`, then the same `update`.
- **`window.cookieTractor`:**
  - `consent.contains()` and `consentGivenFor()` answer true for
    `necessary` and `undefined` only;
  - `consent.current`, `consent.available`, `consent.key` (the record's
    `user`), `category` and `debug` are as theirs after Only necessary, and
    so is the deprecated `userConsent.consents`, which is not enumerable;
  - nothing changes the decision from the page, as in the
    [Cookiebot](cookiebot.md) and [CookieFirst](cookiefirst.md) resources.
    `openConsentSettings()`, `consent.add()`, `cookie.remove()` and
    `initCookieConsent()` do nothing, and `consent.remove()` throws "Not
    implemented", as theirs does once there is a decision. A
    `.cookie-consent-settings` link, which theirs wires to open the banner,
    is kept from following its `href`.

Once the document is parsed, where theirs does it once their config has run:

- `{event: 'cookies_necessary'}` and `{event: 'cookies_undefined'}` go to the
  data layer, and to Matomo's `_mtm` where that is a different queue;
- `CookieConsentGiven` with `{consents}` is fired at `window`;
- the page's parked tags are freed, as below;
- `CookieConsent` with `{added: [], removed: [], current, trigger:
  'pageload'}` is fired at `window`.

Neither event bubbles, as theirs doesn't, so a listener on `document` hears
nothing from theirs or from this. webmatematik.dk loads its Facebook SDK from
a `CookieConsentGiven` listener when marketing is in the consents, so it
stays unloaded.

- **Microsoft Clarity:** where `window.clarity` is a function, it gets
  `consentv2` with both denied, then `consent(false)`. Theirs sends that when
  the choice is made, and on a returning visit sends Clarity nothing for a
  refusal. This sends it on every load, since every load here stands in for
  the choice.

## Parked tags

Theirs frees an element with `data-consent-category` whose category is
granted. If it has a `data-consent-src`, that becomes its `src`. Otherwise,
if it is `type="text/plain"`, the type comes off and a copy takes its place,
which runs. Both attributes are then removed - from `t`, which in the
`text/plain` case is the copy's predecessor and detached by then, so theirs
leaves `data-consent-category` on the tag that is now live and clears it on
the one it threw away. This removes them from the live copy instead. Theirs
tidies up on any later pass, since the copy still matches
`[data-consent-category]` and no longer has the type to act on, so the only
difference is what a page selecting on that attribute counts in between.
Measured: after Only necessary, a `necessary` tag ran, and a `statistical`
one didn't.

This does the same for `necessary` and `undefined`, as the document arrives
and for tags added later. The staypro sites park their Exponea tracker under
`marketing`, so it stays parked.

A `data-consent-src` that runs as code does not become a `src` (1.0.3). Any
spelling of `javascript:` has been refused since 1.0.1; on a script a `data:` url is
refused too - there it is code the page's own origin runs, and their blocker
parks third-party network tags, so a `data:` url is never the real url of a
parked one. The check is the shared one, and the rule was consentmanager's and
sirdata's before it was ours. A `necessary` or `undefined` tag still frees a
real web address. Found by scanning the built resources, not by a field
report.

Theirs has no observer. It frees tags once, when the site's config runs, and
again only when a choice is made. Measured: after their Only necessary, a
`necessary` tag added a second later stayed parked. This keeps watching, as
the other families here do, so a `necessary` or `undefined` tag a tag manager
adds later runs here and would not under theirs. Nothing in another category
is ever freed. No site seen adds one late.

## YouTube and Vimeo

Without marketing consent, theirs moves `www.youtube.com` embeds to
`www.youtube-nocookie.com`, with `autoplay=1` made `autoplay=0`. Without
statistics consent, it gives `player.vimeo.com` embeds `dnt=1`. This does
both, once, when the document is parsed, as theirs does once when its config
runs. Their tag's `data-disable-youtube-wrapper` and
`data-disable-vimeo-wrapper` turn each off.

Theirs also covers each YouTube embed with an overlay: "You need to accept
marketing cookies to play the video", and an "Accept marketing cookies"
button. That isn't done here. Its one button accepts, which this never does,
so the video would stay covered for good. The network side is the same either
way: their covered embed loads `youtube-nocookie.com` too.

## Gaps

- **No accept and no unblock variant.** No site seen withholds anything a
  refusal should let through: staypro's parked tag is a marketing tracker.
- **The site's config isn't loaded,** so its own category list, cookie lists
  and `cookieDomain` are unknown. Theirs deletes the cookies a site lists
  under a refused category when the choice changes. Nothing is deleted here.
- **Embeds added after the document is parsed** are left alone, as theirs
  leaves embeds added after its config runs.
- **A named data layer and the page's own `gtag`.** Their script always
  puts in its own `gtag`, pushing to the layer their tag names. This goes
  through the page's `gtag` where there is one, as the other families here
  do. A page with a `gtag` for `dataLayer` and their tag naming another layer
  would get the consent commands in `dataLayer`. No site seen names one.
- **Run as a `+js()` scriptlet, their tag is not there yet at boot.** The
  scriptlet runs at document_start, ahead of it, so `data-gcm-mode`,
  `data-gcm-disabled`, `data-gcm-defaults` and `data-gtm-data-layer-name`
  can't be read, and consent mode goes to `dataLayer` with the defaults, all
  denied. Served as the redirect, it runs from their tag and reads them all.
  The two embed settings, `data-disable-youtube-wrapper` and
  `data-disable-vimeo-wrapper`, are read once the document is parsed, so
  they are followed either way (1.0.4).
- **A language switch and debug mode (`?ct-debug=true`)** are banner
  features, and there is no banner.
- **Their crawl mode is not followed, and it is not a banner feature.**
  `runInCrawlMode` makes theirs grant every category -
  `H.runInCrawlMode && (e = [necessary, undefined, functional, statistical,
  marketing])` - skip the `/consent/save` post, and leave the YouTube and
  Vimeo embeds alone. A page can set it without their config ever being
  fetched: the function that reads `window.cookieConsentSettings` is the one
  that applies `o.runInCrawlMode`, after the tag's attributes, the same
  precedence `cmMode` has above. This reads the global for `cmMode` and
  ignores `runInCrawlMode` on purpose - following it would grant all five
  categories, which is the resource turned inside out. Their separate bot
  check is a different thing and is above: it skips their whole boot, so a
  crawler gets nothing at all.

## Filters

- `||cookietractor.com/cookietractor.js$script,redirect=cookietractor-reject.js`

One rule covers `cdn.` and `cdn-eu.`. The config under `/ext/` and the consent
log aren't named. With their script replaced, neither is ever asked for.

EasyList Cookie allowlists `cookietractor.js` on proffsmagasinet.se and
staypro.dk, .no and .fi. In uBO an exception unblocks the request, and a
redirect is only served for a blocked one, so on those four sites their real
banner still shows until that exception is dropped from the list.
