# Le Monde group CMP

The Le Monde group runs its own consent tool rather than a vendor's - not
Didomi, not Sourcepoint. It is built once per title and served from the
title's own `cmp.` host:

| Site | Script |
|---|---|
| lemonde.fr | `cmp.lemonde.fr/js/lemonde.min.js` (`lemonde-en.min.js` in English) |
| telerama.fr | `cmp.telerama.fr/js/telerama.min.js` |
| courrierinternational.com | `cmp.courrierinternational.com/js/courrier.min.js` |
| lavie.fr | `cmp.lavie.fr/js/mp.min.js` |
| nouvelobs.com | `cmp.nouvelobs.com/js/nouvelobs.min.js` |
| huffingtonpost.fr | `cmp.huffingtonpost.fr/js/huffpost.min.js` |

Some titles also load `tcfv2-stub.min.js` from the same host: the standard
IAB stub, which queues `__tcfapi` calls until the CMP arrives. It is left
alone; the resource answers what it queued.

## What theirs does

Read off `cmp.lemonde.fr/js/lemonde.min.js` and the titles' homepages.

- **Five purposes of their own**: `ads`, `analytics`, `personalization`,
  `mediaPlatforms` and `social`. The embeds are the last two. Each page's
  `window.GDPR_CONFIG` lists its vendors under them: YouTube, Dailymotion,
  Digiteka and Spotify under `mediaPlatforms`, X, Instagram, Facebook and
  LinkedIn under `social`.
- **The record** is the `lmd_consent` cookie, JSON with a `purposes` object,
  beside `euconsent-v2` and `lmd_gdpr_token`. Their server writes them, from
  a POST to `cmp.<site>/api/consent`.
- **The pages read it themselves.** nouvelobs.com's inline `getPurposes()`
  parses `lmd_consent` out of `document.cookie`, on load and on each
  `gdprConsentGiven`, and sets `cmp-allowed-<purpose>` or
  `cmp-refused-<purpose>` on `<html>`. telerama.fr listens for
  `gdprConsentGiven` and reads `event.purposes`.
- **The event** is a `CustomEvent` at `document`, with `detail.purposes` and
  the purposes on the event itself, and `window.gdprConsentGiven` set true.
- **The API** is `window.gdpr`: `hasConsent`, `getPurposes`, `saveConsent`,
  `getOptoutAnalytics`, `setOptoutAnalytics`, `configuration`. `__tcfapi` is
  theirs too, CMP id 371.
- **Parked tags.** The pages park scripts as
  `<script type="text/plain" data-gdpr-purposes="<purpose>" ...>`, and the
  CMP's own `loadContent` frees them for a returning visitor once the
  document has arrived, before `gdprConsentGiven`: for a purpose given,
  `data-gdpr-src` becomes the `src` and `data-gdpr-inline` is run again; for a
  purpose refused, `data-gdpr-no-consent-src` becomes the `src`. `essential`
  is always given. On huffingtonpost.fr it refuses Google Analytics and gtag
  whatever the purpose.
- **The pages read the record themselves too.** Le Monde's bundles match
  `lmd_consent` out of `document.cookie`, for podcasts, ads, analytics and
  Forecast, and read `optoutAnalytics` from it.
- **Display modes** include `cookiewall`, their accept-or-subscribe wall.

## Why blocking it breaks embeds

With the script blocked there is no record, no `gdprConsentGiven` and no
`window.gdpr`. lemonde.fr's tag has an `onerror` that sets
`window.cmpLoadFailed` and sends `gdprCmpLoadFailed`, but that says nothing
about the purposes. Page code waiting for a record or the event to switch its
embeds never switches them, so the placeholders stay.

## What the resources do

`lmdconsent-reject.js` stands in for the CMP script:

- writes `lmd_consent` with all five purposes false, on the same domain their
  cookie library uses (the host's last two labels), with the page's
  `GDPR_CONFIG.cookiePrefix` if it sets one;
- sends `gdprConsentGiven` at `document` once the document has arrived, so a
  listener the page adds below the tag hears it;
- puts a fresh `window.gdpr` in place (not whatever an element `id="gdpr"`
  made of that name) that reports the refusal, and whose `saveConsent` sends
  nothing;
- runs their `loadContent` before the event: the `essential` tags freed -
  telerama.fr's subscription script and capping, Outbrain - and each refused
  purpose's `data-gdpr-no-consent-src` stand-in; Google Analytics and gtag
  are refused on every title, not huffingtonpost.fr's alone. Only a
  `<script>` is freed - every tag the six homepages park is one, 24 of 24 -
  and never to a `javascript:` or `data:` url, so the marker in a visitor's
  post on an `<img>` or an `<iframe>` frees nothing;
- records `optoutAnalytics` - in the cookie, in `getOptoutAnalytics()` and in
  the event's detail - so their CMP, Le Monde's bundles and lavie.fr put
  Piano in `optout` rather than the consent-exempt measurement their own
  deny-all leaves on. It is their panel's own toggle, and every reader seen
  returns early on it; nothing shows the visitor anything;
- answers `setOptoutAnalytics` with a promise, as theirs does: nouvelobs.com's
  opt-out checkbox chains on it;
- answers `__tcfapi`, including what their stub queued, with their own
  deny-all string from the same bundle: CMP id 371, nothing consented, no
  legitimate interest.

Nothing is sent to their consent API, and no banner or wall is drawn.

`lmdconsent-reject-unblock.js` is the same, with `mediaPlatforms` and `social`
true, so the videos and social posts load. Ads, analytics and personalization
stay off, and the TC string is the same deny-all string: the embeds are their
own purposes, not IAB ones.

## Chromium

A `$redirect=` to a user resource fails there (ERR_UNSAFE_REDIRECT), so the
resource runs as a scriptlet on the six sites, with the CMP's own script
blocked; `filters/lmdconsent.txt` has the lines. As a scriptlet it waits for
`GDPR_CONFIG`, which every title sets inline above its tag, and on a page
that never sets it, does nothing. nouvelobs.com's own inline IAB stub comes
after that and replaces `__tcfapi`, so the resource takes it back once the
document has arrived and answers what the stub queued. With the CMP blocked,
lemonde.fr's `onerror` still sets `cmpLoadFailed`; the record and event are
there beside it.

Checked in Firefox on all six homepages, both ways, with every other request
refused: the config found, the record written, the event heard once,
`__tcfapi` answering 371, and nouvelobs.com's own classes at
`cmp-refused-mediaPlatforms`, or `cmp-allowed-mediaPlatforms` under
`-reject-unblock`. lavie.fr's `ATInternet is not defined` is there with
nothing injected, too.

## Deliberate gaps

- **The refusal is written, not read.** A visitor who accepted earlier has it
  overwritten on the next page, as any reject resource does.
- **The server's copy is not replaced.** Their server may still set its own
  `lmd_consent` and `euconsent-v2` on a response. The resource writes its
  record on every page, so the page reads the refusal, but a server-side check
  would see whatever their server last set.
- **Their wall is not a separate page.** If a title runs in `cookiewall` mode,
  the wall is drawn by this script, so replacing it removes the wall too. No
  title was seen in that mode.
- **Their footer link opens nothing.** "Gestion des cookies" is a link their
  script binds a click handler to (`.gdpr-cs-parameters-link`); with the
  script replaced there is no handler and no settings panel.
- **`saveConsent` saves nothing.** That is on purpose: a Le Monde bundle
  turns `analytics` on and calls `saveConsent` itself, not from a visitor's
  click, and saving it would grant that.
- **A per-embed "allow" lasts one page.** nouvelobs.com's
  `[data-gdpr-accept="mediaPlatforms"]` button does not go through the CMP:
  its bundle writes `lmd_consent` with `mediaPlatforms` on and frees the
  embeds itself, so it works with the resource in place. The next page
  writes the refusal again. `-reject-unblock` keeps the embeds on.
- **Read on the homepages and their bundles only.** lemonde.fr's article
  pages answered 402, so an article's own embed markup was not read; its
  bundles' podcast and video code reads `mediaPlatforms` out of the cookie.
