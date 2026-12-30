# Cookie Information

Part of [consent-rr](../README.md).

```
||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject.js
```

Stands in for their `uc.js` with the necessary category approved and the rest
denied: `window.cicc` and `window.cicl`, `CookieInformation.getConsentGivenFor`
(their raw `cicc` value, so nothing for a category the page does not use), their
`CookieInformationConsent` cookie in their field layout, and the tags they park
(`data-category-consent`, no `src`) freed for necessary and hidden otherwise.
As theirs, since 1.0.4, a tag parked with a placeholder `src` - `about:blank`,
a blank image - counts as parked: freed for necessary, hidden otherwise. And a
freed image or iframe drops a `style` that hid it, as their copies drop it.
The cookie is kept as theirs keeps a refusal (1.0.5): 14 days - their
`declineFrequency`; a full accept gets 365 - `SameSite=Lax`, `secure` on
https, and its value through their encoder, which escapes brackets too.

**What a page hears** (1.0.3), in their order for a load with an answer stored:
`CookieInformationAPIReady` at `window`; then their integrations - a Google
consent-mode `update` (ad, analytics and functional keys denied, security
granted; `wait_for_update: 500` and the `ad_user_data`/`ad_personalization`
keys follow `data-gcm-version`, a TCF tenant on 2.0 leaves the ad keys out,
`data-gcm-enabled="false"` or `gcmEnabledByConsentLibrary=false` on their tag
turns it off), `ads_data_redaction` and their developer id, the
`CookieInformationConsentForGCMTemplate` event their GTM template listens for,
`{event: 'cookie_cat_necessary'}` onto `dataLayer` and Matomo's `_mtm`, and
`utag_data.cookie_information_categories` for Tealium where their tag is on the
page and does not say `data-tealium-enabled="false"`; then
`CookieInformationConsentGiven` and `CookieInformationConsentSubmitted`. A
`dataLayer` the page made something other than an array is left alone, as
theirs leaves it - and, as with theirs, the consent-mode update and the
template event are then not sent.

**When.** Theirs announces once its fetches return, after the page's own ready
handlers. This runs where their tag was, so it waits for `DOMContentLoaded` and
then one task more: a listener a page adds in its own ready handler hears it.

**Deliberate differences.** `CookieInformationConsentSubmitted` is theirs for a
fresh choice and fires here on every load: pages wait on it, and to a page this
is the load where the choice was made. The cookie is scoped to the broadest
domain the browser accepts, so one refusal covers every subdomain; theirs
(library 1.2.0) writes it host-only.

**No TCF or GPP answer.** Only where their tag says
`data-tcf-v2-enabled="true"` does their `uc.js` put up a `__tcfapi` stub, with
its `__tcfapiLocator` frame, and load `tcf-cmp.js`; only where it says
`data-gpp-enabled="true"` a `__gpp` stub and `gpp-cmp.js`. Neither is
answered here, so on such a tenant a page asking `__tcfapi` or `__gpp` gets no
answer. No tenant seen so far has either on.

## For a site that withholds an embed: cookieinformation-reject-unblock.js

Their loader parks embeds the way it parks trackers - a YouTube or Maps
`<iframe>` under `cookie_cat_marketing` with no `src` - so reject hides the
video along with the pixel, and with their `CookieConsent.renew()` a no-op
here there is no way back to it on the page. Since 1.1.0 the unblock resource,
pointed at a site with `domain=`, keeps the refusal and lets the embeds go:

```
||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject-unblock.js:10,domain=example.dk
```

On Brave this is already the default - its own list points cookieinformation
at `cookieinformation-reject-unblock.js`, so the filter above is for uBlock
Origin. See the README.

- **Stored and sent: the same refusal as reject.** Their cookie approves
  `cookie_cat_necessary` alone, consent mode is the same denied update, and
  `CookieInformationConsentForGCMTemplate` - their GTM template sets consent
  mode from it - carries necessary alone.
- **Told to the page: necessary and functional.** `cicc`,
  `getConsentGivenFor`, `getStatusOfUsedConsentTypes`, their
  `CookieInformationConsentGiven` and `...Submitted` details, the category
  events on `dataLayer` and `_mtm`, and Tealium's categories. Functional is the
  category that by their own definition tracks nothing - maps, players, chat -
  and its parked tags are freed with it. Marketing, statistic and unclassified
  stay off.
- **A parked iframe goes in any category but statistic,** by their own
  loader's rules: `src` from `data-consent-src`, a hiding `style` dropped.
  Whatever loads in it is uBlock Origin's to block, as anything else is. An
  iframe filed under statistic is a measuring one far more often than content,
  and stays (1.1.1).
- **A `data-consent-src` that runs as code never becomes a `src`** (1.1.6).
  Any spelling of `javascript:` has been refused since 1.1.4; on a script a `data:`
  url is refused as well, because there it is code the page's own origin runs,
  and their blocker parks third-party network tags, so a `data:` url is never
  the real url of a parked one. It is the shared rule the other families here
  ask, consentmanager's and sirdata's before it was ours. Necessary and
  functional tags still free a real web address, and the placeholder images
  above are untouched: a `data:` image on an img is a real inline image.
  Found by scanning the built resources, not by a field report.
- **YouTube, Vimeo and Google Maps go in any category and any form** (1.1.1):
  the iframe, the script a page builds a player or a map with (`iframe_api`,
  Vimeo's `player.js`, the Maps JavaScript API), the thumbnail or static map
  it shows first. Matched by host on the url their loader would load -
  `youtube.com`, `youtube-nocookie.com`, `youtu.be`, `ytimg.com`, `vimeo.com`,
  `vimeocdn.com`, `maps.googleapis.com`, `maps.gstatic.com`, `maps.google.*`,
  and `/maps` on `google.*` alone, so Google's ad and analytics scripts are not
  matched.
- **A box the page marked around an embed is left showing** (1.1.1), where it
  holds an iframe that goes - or shown again, with its own `display`, where an
  earlier pass hid it before the iframe arrived, and every marked box around
  it with it (1.1.2). Their loader hides every marked element it will not
  free, the box included.
- **A Vimeo player is asked not to track** (1.1.1): `dnt=1`, Vimeo's own switch,
  where the url does not already set it.
- **Other parked scripts and images behind marketing, statistic or
  unclassified stay parked and hidden.** On these pages they are the trackers.

Not done, on purpose: `youtube.com/embed` is not rewritten to
`youtube-nocookie.com`, which a page whose CSP `frame-src` names only YouTube
would refuse. A player a page builds only once
`getConsentGivenFor('cookie_cat_marketing')` is true stays unbuilt, as would a
placeholder a page shows beside a video until marketing is on: either needs
the page told marketing is on, which is what this resource does not say. Built
from their `uc.js` (library 1.2.0) rather than from a site; a site that needs
more than this is the evidence for it.

The console line adds what the page was told:

```
[consent-rr] cookieinformation-reject-unblock 1.1.2 approved=cookie_cat_necessary denied=... told=cookie_cat_necessary,cookie_cat_functional cookie=written
```
