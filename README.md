# consent-rr

Cookie-consent **r**esource **r**eplacements for uBlock Origin.

A consent manager is normally dealt with by hiding its banner and clicking its
buttons (`trusted-click-element`), which means the banner has to render first,
the selector has to keep matching, and the click has to land. These resources
take the other route: uBO redirects the CMP's own script to a stub that reports
a decision the visitor already made. No banner is ever built, nothing has to be
clicked, and the page's consent API answers normally.

Currently covered: **OneTrust** (and its CookiePro tier), **Cookie Information**,
**InMobi Choice** (formerly Quantcast Choice), **Osano**, **Civic Cookie
Control**, **Cookiebot**, **Securiti**, **Transcend**, **Usercentrics**,
**PubTech**, **Termly**, **Ketch**, **AppConsent**, **CookieScript**,
**Didomi**, **Complianz**, **Ziff Davis's own zdconsent**,
**Google Funding Choices**, **tarteaucitron**, **CookieYes**,
**consentmanager.net**, **Cookiez** and **Sourcepoint**.

| Resource | What the page sees |
| --- | --- |
| `onetrust-reject.js` | A stored *reject all*: `C0001` on, everything else off. Tags parked behind a category stay parked. |
| `onetrust-accept.js` | A stored *accept all*: every category on, and tags parked behind one are switched back on. |
| `cookieinformation-reject.js` | Cookie Information: the necessary category approved, everything else denied. |
| `cookieinformation-reject-unblock.js` | Cookie Information, for a site that withholds a video, a map or another embed: the same stored and sent refusal, while the page is told the functional category is on, the iframes they parked are let go - not one filed under statistic - and YouTube, Vimeo and Google Maps go in any category and any form. Other scripts and images behind marketing, statistic and unclassified stay parked. |
| `inmobi-reject.js` | InMobi Choice: a stored refusal. Nothing consented to, a TC string that says so, and `__tcfapi`, `__gpp` and `__uspapi` all answering instead of stalling. |
| `inmobi-accept.js` | InMobi Choice, granting - for a wall that keeps the page shut until the answer is yes. The purposes, special features and vendors the tenant's own configuration names, consented to. Global Privacy Control is not overruled by it: where the browser sends one, legitimate interest is still objected to and `__uspapi` still answers an opt-out. |
| `civic-reject.js` | Civic Cookie Control: every optional category the site declares recorded as `revoked`, the necessary ones untouched, and `CookieControl` answering. |
| `civic-reject-unblock.js` | Civic, for a site that withholds content until a category is on: accepts the categories that do not read as tracking, refuses the ones that do, and still refuses the IAB layer. |
| `cookiebot-reject.js` | Cookiebot: their own default state, which is already a refusal - `necessary` true, `preferences`, `statistics` and `marketing` false - with `CookieConsent` answering and parked tags left parked. |
| `securiti-reject.js` | Securiti: a refusal recorded in their own `__privaci_cookie_consents`, with the API their loader parks answering instead of queueing for an SDK that never arrives. |
| `transcend-reject.js` | Transcend: no banner, and the refusal recorded through airgap's own API - which leaves airgap itself in place, blocking by that refusal. |
| `cookiescript-reject.js` | CookieScript: their own reject-all record in their cookie, their consent mode denied, and the tags their auto-blocker parked left parked. |
| `cookiescript-reject-unblock.js` | CookieScript, for a site that withholds a video, a map or another embed: the same stored and sent refusal, while the page is told their functionality category is on, every parked iframe not filed under performance is let go, and YouTube, Vimeo and Google Maps go in any category and any form. Scripts and images behind performance, targeting and unclassified stay parked. |
| `appconsent-reject.js` | AppConsent: nothing consented, `__tcfapi` answering instead of a stub nothing will replace, and the page's own callbacks told so. |
| `appconsent-accept.js` | AppConsent, granting - for a consent-or-pay wall that keeps the page shut until the answer is yes. Every purpose and vendor consented, and a vendor handed that string may act on it. |
| `ketch-reject.js` | Ketch: their 1.9MB SDK never fetched, their command queue answering a refusal, and a returning visitor's record revoked code by code. |
| `ketch-reject-unblock.js` | Ketch, for a site that withholds content until a purpose is consented to: the same stored and sent refusal, while the API tells the page every purpose is on except the tracking ones. |
| `termly-reject.js` | Termly: no banner, their own opted-in record - essential alone - with their denied Google consent mode, their consent events and WordPress Consent API bridge, and the tags a site parked for them left parked. Their auto-blocker goes with their file. |
| `pubtech-reject.js` | PubTech CMP: no banner, their publisher-cookie string with every choice off, and `__tcfapi` answering a refusal the IAB's own library agrees is one. |
| `usercentrics-accept.js` | Usercentrics, granting - for a wall that keeps the page shut until the answer is yes. Every service the record already names is consented to, and their Google consent mode is granted. A first visit grants nothing, because the service ids come from the settings payload this never fetches; on a TCF tenant the TC string still refuses, for the same reason. |
| `usercentrics-reject.js` | Usercentrics: no banner, and no service consented in the record their own blocker reads - which leaves that blocker in place, blocking by it. A service a returning visitor had accepted is revoked by name. |
| `didomi-reject.js` | Didomi: no banner, their own token with nothing consented - in the cookie and in localStorage, as their storage service writes both - and the three events their own refusal emits, in their order. Where the page put up their IAB stub, `__tcfapi` answers in its place with a refusal. |
| `didomi-accept.js` | Didomi, granting: every purpose they define consented, plus any the tenant named in `didomiConfig`. Content a site gates on its own purpose read is shown. Where the page put up their IAB stub, `__tcfapi` answers with a TC string that grants. |
| `complianz-reject.js` | Complianz (WordPress): their own refusal written per category under the site's own cookie prefix, with their policy id kept so the next page does not wipe it, and the tags their blocker parked left parked. |
| `complianz-accept.js` | Complianz, granting: every category consented, and the elements their blocker rewrote to `data-src-cmplz` put back - script, iframe, image and stylesheet - with their content notice removed. |
| `zdconsent-reject.js` | Ziff Davis (mashable.com, speedtest.net, askmen.com): their own Deny All record, the OneTrust record underneath that their script actually reads, and the queued work a page waits on run - which blocking the file outright leaves unrun. |
| `zdconsent-accept.js` | Ziff Davis, granting - for the EU build, where nothing is consented until a visitor answers, and for an accept-or-pay site where their script rewrites OneTrust's reject button into a subscribe link. It will not overrule a GPC header. |
| `fundingchoices-reject.js` | Google Funding Choices: the inactive path their own script takes - the two iframes consumers wait on, their internal queue answering instead of collecting - plus the IAB layer it leaves out, `__tcfapi` refusing as cmpId 300 and `__uspapi` answering `1---`, or `1-Y-` where the browser sends Global Privacy Control. The `googlefc` callback queue runs, over the keys theirs releases, with the ad-block status getters answering `UNKNOWN` - their own value before detection - so a wrapper gating content proceeds without being told the browser is clean. Consent Mode v2 is answered `DENIED` on all four purposes, so a publisher forwarding the decision to gtag forwards a refusal. Their `FCCDCF` consent cookie is cleared rather than replaced, because absent is how Google's own readers read a refusal. No accept resource. |
| `sourcepoint-reject.js` | Sourcepoint's unified wrapper: one rule takes the whole CMP, because their campaign modules are chunks only that file fetches - so no message iframe, no privacy manager, no banner. The page gets the state their own script reaches with nothing to show: the `_sp_` surface, their `_sp_queue` hand-off, their event callbacks in their order, and `__tcfapi` refusing as cmpId 6. `euconsent-v2` carries the refusal; the rest of their consent state is their service's to mint, so a record a visitor accepted earlier is cleared rather than rewritten. No accept resource. |
| `tarteaucitron-reject.js` | tarteaucitron, hosted or self-hosted: their own refusal in their own cookie, one `!service=false` entry each, and the per-service events their Google, Bing and Clarity glue listens for - so the refusal reaches consent mode and not just the cookie. No banner, no reload, and their `pro()` beacon not sent. |
| `tarteaucitron-reject-unblock.js` | tarteaucitron, consenting to **video and social** and refusing the rest - their own service types make the cut. A consented embed is started by their own launcher, so the video actually appears; ads, analytics and the rest stay refused. |
| `cookieyes-reject.js` | CookieYes: their own reject-all in their `cookieyes-consent` record - necessary yes, the other five no - the two events they fire at the document once it has parsed, Google consent mode and Microsoft UET told denied as theirs tell them, and the IAB layer their file only stubs answered as a refusal. Their `consentid` is kept, never minted, and their page-view beacon is not sent. |
| `cookieyes-reject-unblock.js` | CookieYes, for a site that withholds something until a category is on: the same stored refusal, while the page's own scripts are told every category is on and the tags their plugin parked are let go - only the ones they parked. The WP Consent API, where a site connected to their web app prints their `wca.js`, is still told deny. |
| `cookieyes-wp-reject.js` | CookieYes's WordPress plugin (cookie-law-info 3.x), which serves the same engine out of the plugin with the site's configuration printed into the page: the site's own categories refused in their `cookieyes-consent` record, the cookies the site files under each refused category erased as theirs does, and their event at the document. Their GCM, WP Consent API, video-player and Maps modules stay and are told no. |
| `cookieyes-wp-reject-unblock.js` | The same stored refusal, while `getCkyConsent` tells the page every category is on - which is what their own video-player and Maps modules free their held scripts on. The WP Consent API is still told deny. |
| `consentmanager-reject.js` | consentmanager.net: their `__cmp` answering a refusal across all eighteen commands, the IAB layer refused as cmpId 31 with `euconsent-v2` written, and their events fired where they fire them - `cmpEvent` at the window, their WordPress bridge at the document. One rule drops better than half a megabyte of delivery. |
| `consentmanager-reject-unblock.js` | consentmanager.net, for a site that withholds something until a purpose is on: the same stored and sent refusal, while the tags their blocker parked are let go by their own `data-cmp-src` contract. |
| `cookiez-reject.js` | Cookiez (WordPress): their own refusal in their own record - necessary true, the other four false - carrying the `cookiesHash` their gate checks, without which the record is thrown away and the banner returns. Their WordPress Consent API and Google consent mode bridges go with it; nothing is posted to their REST route. |
| `cookiez-reject-unblock.js` | Cookiez, for a site that withholds something until a category is on: the same stored refusal, and the scripts their blocker parked freed by their own selector - including leaving `data-cc-mode="always"` nodes parked, which is their never-free marker. |
| `ampconsent-reject.js` | AMP's own `amp-consent` extension: their refusal (`REJECTED`) in their own store, `amp-consent:<instanceId>` as `{"s":0}`, and every consent policy answered with their own `unblockOn` arithmetic - an element on the default policy stays blocked, one on `_till_responded` builds, because a refusal is a response. This one cannot be blocked instead: with no extension registered the AMP runtime never builds anything carrying `data-block-on-consent`. |
| `ampconsent-reject-unblock.js` | AMP `amp-consent`, for a page that withholds content behind the default policy: the same stored and reported refusal, with only the runtime's build gate answered yes. |
| `iubenda-reject.js` | iubenda's Cookie Solution: their own refusal in their own record - necessary true, functionality, experience, measurement and marketing false - under the cookie their configuration names, with their api answering, their callbacks fired in their own order, consent mode told denied through their own mapping and the IAB layer refusing as cmp 123 where their tenant switched it on. One rule drops a 4KB loader and the 450KB core behind it. |
| `iubenda-reject-unblock.js` | iubenda, for a site that withholds content: the same stored and sent refusal, while the page's own scripts are told every purpose is on and the tags their auto-blocker parked are freed by their own `_iub_cs_activate` and `data-suppressedsrc` markers. |
| `iubenda-accept.js` | iubenda, for when you actually mean it - which on their deployments is often the only way past the page, because theirs is frequently run as a consent wall and a wall answers to the record rather than to the tags. Grants every purpose, tells consent mode granted, and consents to their own vendor count in the IAB string. |
| `cookieconsent-reject.js` | CookieConsent v3 by Orest Bida (not Osano's old library of the same name): their own refusal in their own record - the read-only categories accepted, everything else refused, with the `consentId`, both timestamps and the revision their gate checks. Their whole API answers, their auto-clear deletes what a refused category names, and their `cc:onConsent` goes to the window as theirs does. |
| `cookieconsent-reject-unblock.js` | CookieConsent v3, for a site that withholds something: the same stored refusal, while the page is told every category is accepted and the tags their manager parked are freed by their own `data-category` / `data-src` / `data-type` contract. |
| `cookieconsent-accept.js` | CookieConsent v3, granting - every category their config names, their services with them, and the parked tags freed, which is what their accept-all does. |
| `cookielawinfo-reject.js` | The legacy Cookie Law Info plugin for WordPress (WebToffee's "GDPR Cookie Consent", not the hosted CookieYes script): their decline in their own `viewed_cookie_policy` cookie, their two globals put back because the page calls one from an inline script, and their server-rendered bar taken out - on 1.x the markup is printed by PHP and their own script is what hides it. The smallest resource here, and one rule by path covers every site that self-hosts it. |
| `webtoffee-reject.js` | WebToffee's current GDPR Cookie Consent plugin - the one with categories, an API and real script blocking, which the legacy resource above does not cover. Their refusal in all three of their records (`viewed_cookie_policy`, `cli_user_preference` and the base64 `CookieLawInfoConsent`), their non-necessary category cookies erased, their whole banner and settings modal taken out, their parked tags left parked, and their `cli_consent_update` fired at the document where theirs fires it. |
| `webtoffee-reject-unblock.js` | The same stored refusal, for a site that withholds something: the page is told every category is allowed and the tags their blocker parked are freed by their own `data-cli-src` / `data-cli-script-type` contract. |
| `webtoffee-wcc-reject.js` | WebToffee Cookie Consent 3.x (webtoffee-cookie-consent) - a different plugin from the one above: CookieYes's WordPress engine renamed. The site's own categories refused in their `wt_consent` record at the site's own cookie path, their category cookies erased, `wcc_consent_update` and their dataLayer push fired, and their Google consent mode file told denied. |
| `webtoffee-wcc-reject-unblock.js` | The same stored refusal - Google consent mode still denied - while `getWccConsent` tells the page every category is on. |
| `chcookieconsent-reject.js` | ConnectHolland's CookieConsentBundle for Symfony, where the consent is written by their *server*: their script only POSTs the banner's form, and their Twig helper gates trackers at render time. Their own refusal goes straight into their cookies - `Cookie_Consent`, `Cookie_Consent_Key` and `Cookie_Category_<category>` set to `false` - and their server-rendered banner is removed, because their own buttons are `type="button"` and blocking the file leaves a banner that cannot be dismissed. A filter can name the categories to allow - `+js(chcookieconsent-reject, youtube, open_street_map, podigee)` - for a site that puts its videos or its maps behind one. |
| `chcookieconsent-reject-unblock.js` | ConnectHolland's CookieConsentBundle, for a site that renders its embeds only once their category is true: the same refusal, except a category whose whole name is one sites give their embeds - `youtube`, `vimeo`, `podigee`, `open_street_map`, `google_maps`, `video`, `media` and the like - is written `true`. Anything the list does not know, analytics such as `matomo` included, stays refused. For a redirect, which takes no names; pointed at a site with `domain=`. |
| `osano-reject.js` | Osano: their own default state, which is already a refusal - `ESSENTIAL` accepted, `STORAGE`, `MARKETING`, `PERSONALIZATION` and `ANALYTICS` denied - stored where they store it, with `Osano.cm`, `__tcfapi`, `__gpp` and `__uspapi` answering. |
| `onetrust-reject-unblock.js` | Stores and sends the same refusal as reject - cookie, TCF and GPP all say no - while telling the page's own scripts - and a tag manager reading its dataLayer - every category is on, and letting every parked tag go. |

Pick `reject` as the default. `reject-unblock` is for a site that withholds the
content until you agree: it stores and sends the same refusal as `reject` - the
cookie, the TC string and the GPP string all say no - and separately tells the
page's own scripts that every category is on, because that is a variable on the
page rather than anything transmitted. It also un-parks every gated tag. Sites
gate their players on precisely that read:

```js
window.OptanonActiveGroups.includes('C0004')   // automobiles.honda.com
```

Un-parking is a pass that runs again, not once. A resource replacement runs
where the CMP's own script tag is, which is in `<head>`, and uBlock Origin runs
it at document_start - so every tag the page parked is still below it and does
not exist yet. The pass therefore runs at boot, on each batch of nodes the
parser delivers, at `DOMContentLoaded` and at `load`, and a pass after the
first that frees something says so:

```
[consent-rr] cookieyes-reject-unblock 1.1.0 freed=3 deferred
```

Un-parking a tag claims no consent and asks for nothing on its own: uBlock
Origin's own blocking still applies to whatever the freed tag then requests.

`accept` is for when you actually mean it: it grants consent in the cookie, to
every TCF vendor and in the GPP string as well.

[COMPARISON.md](COMPARISON.md) sets the three side by side, row by row, and then
every resource in the repo against each other - measured by running the built
files, not described.

## Install

1. **Resources.** uBlock Origin → *Settings* → *Advanced settings* →
   `userResourcesLocation`. Set it to whichever resource you want, or to both,
   whitespace-separated:

   ```
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/onetrust-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/onetrust-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/onetrust-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieinformation-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieinformation-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookielawinfo-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/webtoffee-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/webtoffee-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/webtoffee-wcc-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/webtoffee-wcc-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/chcookieconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/chcookieconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/inmobi-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/iubenda-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/iubenda-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/iubenda-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/osano-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/civic-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/civic-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookiebot-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/securiti-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/transcend-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/usercentrics-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/usercentrics-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/pubtech-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/termly-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/ketch-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/ketch-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/appconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/appconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookiescript-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookiescript-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/didomi-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/didomi-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/complianz-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/complianz-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/zdconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/zdconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/fundingchoices-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/tarteaucitron-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/tarteaucitron-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieyes-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieyes-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieyes-wp-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookieyes-wp-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/consentmanager-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/consentmanager-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookiez-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/cookiez-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/sourcepoint-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/ampconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/ampconsent-reject-unblock.js
   ```

   Then reload the filter lists (*Filter lists* → *Purge all caches* →
   *Update now*).

   Pinned to a release: the URL never moves, and it changes with each one, which
   is what makes uBO refetch - it will not ask again for a URL it already has.
   Swap the tag for `main` to track every push instead.

   Every release is on npm as well, so the same files come off a CDN if you
   would rather not fetch from GitHub - same bytes, same pinning:

   ```
   https://cdn.jsdelivr.net/npm/consent-rr@1.67.36/dist/onetrust-reject.js
   https://unpkg.com/consent-rr@1.67.36/dist/onetrust-reject.js
   ```

   The package is `dist/` and `filters/` and nothing else; `npm i consent-rr`
   is for hosting the files yourself rather than for importing anything.

   Each file stands on its own: nothing else has to be loaded for it to work.
   Its first line, `/// onetrust-reject.js`, is the resource header uBO reads -
   and a comment to JavaScript, so the file is a readable script at the same
   time.
2. **Filters.** Paste [`filters/onetrust.txt`](filters/onetrust.txt),
   [`filters/cookieinformation.txt`](filters/cookieinformation.txt),
   [`filters/inmobi.txt`](filters/inmobi.txt),
   [`filters/osano.txt`](filters/osano.txt) and
   [`filters/civic.txt`](filters/civic.txt) and
   [`filters/cookiebot.txt`](filters/cookiebot.txt) and
   [`filters/securiti.txt`](filters/securiti.txt) and
   [`filters/transcend.txt`](filters/transcend.txt) and
   [`filters/usercentrics.txt`](filters/usercentrics.txt) and
   [`filters/pubtech.txt`](filters/pubtech.txt) and
   [`filters/termly.txt`](filters/termly.txt) and
   [`filters/ketch.txt`](filters/ketch.txt) and
   [`filters/appconsent.txt`](filters/appconsent.txt) and
   [`filters/cookiescript.txt`](filters/cookiescript.txt) and
   [`filters/didomi.txt`](filters/didomi.txt) and
   [`filters/complianz.txt`](filters/complianz.txt) and
   [`filters/zdconsent.txt`](filters/zdconsent.txt) and
   [`filters/fundingchoices.txt`](filters/fundingchoices.txt) and
   [`filters/tarteaucitron.txt`](filters/tarteaucitron.txt) and
   [`filters/cookieyes.txt`](filters/cookieyes.txt) and
   [`filters/consentmanager.txt`](filters/consentmanager.txt) and
   [`filters/cookiez.txt`](filters/cookiez.txt) and
   [`filters/sourcepoint.txt`](filters/sourcepoint.txt) into *My filters*, or
   host them and subscribe via *Import*.

Redirecting the SDK's own request is the usual way in, but where a tag manager
loads OneTrust there is no request to redirect - uBO's lists neuter
`googletagmanager.com/gtm.js`, so the container never runs and `otSDKStub.js` is
never asked for. The same resources inject as scriptlets, which also puts them
at `document_start`:

```
example.com##+js(onetrust-reject)
```

Written without `.js`: uBO appends that itself when resolving a scriptlet token,
so `+js(onetrust-reject.js)` looks for `onetrust-reject.js.js`, finds nothing and
injects nothing at all. Only `$redirect=` takes the full resource name.

The scriptlet is also the way in where the site's OneTrust tag carries an
`integrity` attribute. Their stub then fetches the version's `sri-hashes.json`
and puts the hash on the `otBannerSdk.js` tag it adds too, and the browser runs
neither file unless its bytes match - so a redirect of either is refused, and
the site is left with no OneTrust at all, as though the stub were blocked.
Checked in Chrome 157, both for a response replaced in place and for one
redirected elsewhere: "Failed to find a valid digest in the 'integrity'
attribute". An injected scriptlet is not a fetched file, and is not checked.

Check it took: each resource announces itself on load, so the console on a
OneTrust site shows a line like

```
[consent-rr] onetrust-reject 1.6.0 groups=,C0001, tcf=refused gpp=refused
```

and `OneTrust.consentRR` reports the same mode and version.

uBlock Origin (the MV2 extension) only — uBO Lite cannot load user resources.

### On Chromium, use the scriptlet form

**A `$redirect=` rule naming a *user* resource cannot work in Chrome, Brave or
Edge.** Reported from the field as

```
GET https://transcend-cdn.com/cm/<id>/airgap.js net::ERR_UNSAFE_REDIRECT
```

and it is uBO's own storage that explains it. A resource uBO ships gets a
`warURL` and is served from the extension; one of yours does not:

```js
// redirect-engine.js, for its own
const entry = RedirectEntry.fromDetails({ ..., warURL: `/web_accessible_resources/${name}` });
// and for yours
this.resources.set(name, RedirectEntry.fromDetails({ mime, data, origin: 'user' }));
```

With no `warURL`, `toURL()` can only return a `data:` URI, and `traffic.js`
hands that to the browser as the redirect target unchanged - it rewrites only
the `/`-prefixed extension paths. Chromium refuses to redirect a network
request to a `data:` URL, so the request fails outright: the real script does
not load and neither does the replacement. Firefox allows it, which is the
platform that path is built around.

Which api does what, per mechanism:

| mechanism | Firefox | Chromium |
| --- | --- | --- |
| `$redirect=` to one of **uBO's own** resources | `webRequest.onBeforeRequest` returns `redirectUrl`, an extension url under the manifest's `web_accessible_resources: ["/web_accessible_resources/*"]` | the same |
| `$redirect=` to one of **your** resources | the same call, with `redirectUrl: data:...` - Firefox accepts a `data:` redirect target | **nothing to call.** Chromium accepts only http(s) or an extension url as a redirect target, and `web_accessible_resources` is declared in the manifest - there is no api, in MV2 or MV3, that adds a file to it at runtime. So a resource uBO was handed at runtime can never have an extension url, and the `data:` url it does have is refused: `ERR_UNSAFE_REDIRECT` |
| `$replace=` | `webRequest.filterResponseData()`, a StreamFilter with `ondata` / `onstop` | **no equivalent.** uBO gates the whole feature on `canFilterResponseData: typeof browser.webRequest.filterResponseData === 'function'`, and `Session.canFilter()` returns early when it is false |
| scriptlet `##+js(...)` | `scripting.registerContentScripts()`, `tabs.executeScript` | the same |

So the asymmetry is not that Chromium is missing a body-rewriting api it could be
given - it is that both ways of *replacing* a request need something Chromium
does not offer a user resource, while *injection* needs neither. Brave's own
shields, with no extension in the picture, land the same way: their engine
implements `$redirect` only to its own bundled resource library, and does not
parse `replace` at all (brave/brave-browser#56671).

#### If you want `$redirect=` on Chromium, patch uBO rather than the browser

The reason a user resource cannot be redirected to is that it has no
`warURL`, and the reason it has no `warURL` is that
`web_accessible_resources` is declared in a manifest. Put the file in the
extension and both go away. uBO keeps its own in one folder and one map:

```js
// src/js/redirect-resources.js
export default new Map([
    [ '1x1.gif', { alias: '1x1-transparent.gif', data: 'blob' } ],
    ...
```

```
npm run ubo-war -- ../uBlock --check     # say what it would do
npm run ubo-war -- ../uBlock             # copy them in and list them
cd ../uBlock && ./tools/make-chromium.sh
# then load dist/build/uBlock0.chromium unpacked, with developer mode on
```

`tools/ubo-war.mjs` copies `dist/*.js` into their
`src/web_accessible_resources/` and adds one block to the end of the Map in
their `src/js/redirect-resources.js`:

```js
export default new Map([
    [ '1x1.gif', { alias: '1x1-transparent.gif', data: 'blob' } ],
    ...
    // consent-rr resources, added by tools/ubo-war.mjs
    [ 'ampconsent-reject.js', { data: 'text' } ],
    ...
    // end consent-rr resources
]);
```

Both details matter. `data: 'text'` is what makes uBO load the file's text
at all, and its scriptlet compiler skips any entry without it - so without
it every `##+js()` naming the resource injects nothing, which is the form
the lists ship. And the end, because uBO ships two of these names itself,
`fundingchoices-reject.js` and `transcend-reject.js`, with no data: in a Map
literal the later of two equal keys is kept, so the block has to come after
theirs. The tool says which of its names uBO already had.

It refuses a directory that is not a uBO checkout, writes nothing under
`--check`, replaces its own block rather than stacking another one on each
rebuild, and names a resource or two to take just those. **Drop those names
from `userResourcesLocation` afterwards** - they are in the extension now,
and a name in both places is served twice.

`storeWAR()` then gives it `warURL: /web_accessible_resources/<name>`,
`patchLocalRedirectURL()` turns that into an extension url, and
`$redirect=transcend-reject.js` works on Chromium exactly as it does on
Firefox - with no `userResourcesLocation` entry at all, because the resource
is in the extension now.

The cost is an unpacked build that does not auto-update, and redoing it on
each uBO release. Which is fine for testing a filter and no use for shipping
to anyone else - so the scriptlet form is still what a list ships.

**Patching the browser instead is the expensive way round**, and for this it
does not even arrive:

- **`webRequest.filterResponseData`** is what `$replace=` needs, and
  Chromium has never exposed a response body to an extension. Porting it
  means a new extension api - schema, renderer bindings for the StreamFilter
  object, and taking the body data pipe out of
  `WebRequestProxyingURLLoaderFactory` to ferry chunks to the extension and
  back - a permanently diverging patch for an api only uBO would call. And
  `$replace=` carries its replacement inline in the filter line: 11 kB over
  320 lines, with no newlines allowed and every `$`, `/` and `\` escaped. It
  is built for surgical edits, not for shipping a program.
- **Allowing a `data:` redirect target** is the small patch -
  `URLRequestJob::CanFollowRedirect()` returns `ERR_UNSAFE_REDIRECT` through
  `IsSafeRedirect()`, and the extensions layer blocks it too - but it reopens
  something Chromium closed deliberately, for every extension the browser
  has, to save a file copy.
- **The one Brave would plausibly take** is `$replace` in their own engine,
  because they already own the hard part: `components/body_sniffer/` is a
  `URLLoaderThrottle` with a `BodyHandler` that buffers and rewrites a
  response body, used today by De-AMP. That leaves adding `replace` to
  adblock-rust's option parser, which is brave/brave-browser#56671.

So on a Chromium browser, inject instead of redirecting - same resource, same
`document_start`, no redirect involved:

```
example.com##+js(transcend-reject)
```

and where the CMP's own script would otherwise still run, block it with a
plain rule beside the scriptlet rather than redirecting it:

```
||example.com/wp-content/plugins/webtoffee-gdpr-cookie-consent/public/js/cookie-law-info-public.js$script
example.com##+js(webtoffee-reject)
```

#### A broad rule now says so, instead of going quiet

`||transcend-cdn.com^$script,redirect=transcend-reject.js` writes nothing, in
either browser, and for two separate reasons:

- **On Chromium the request fails before anything runs** -
  `ERR_UNSAFE_REDIRECT`, per above. Nothing is stored anywhere, because
  nothing executes.
- **In any browser it catches `airgap.js`**, which is the engine. The
  `localStorage` record is written by *their* code, in response to this
  resource calling their `setConsent` - so with the engine replaced there is
  nobody to write it and nobody to enforce it either.

The gate makes that worse before it makes it better: waiting for their global
means a replaced engine never defines one, so a resource that used to say
`via=no engine` would wait in silence. So the gate also looks at
`document.currentScript` - a scriptlet is injected inline and carries an
empty `src`, while a resource served in place of a file carries the url that
was asked for. Served as a file, the body runs at once and says what it found:

```
[consent-rr] transcend-reject 1.4.0 refused=(none) via=no engine
```

which is the one line that tells a filter author the rule took the engine.

#### One line for every site, rather than a line per site

A redirect rule needs no domain, and a filter list wants the scriptlet form
to need none either:

```
*##+js(transcend-reject)
```

which injects it everywhere - **so the resource has to be inert on a page that
has never heard of its CMP.** Measured when this was written, with each
resource dropped onto a blank page: **2 of 46 were.** The rest wrote a cookie,
installed a global, changed the document or said a line, none of which belongs
on somebody else's page. `test/global-inject.test.mjs` is that measurement as
a test, with the list of the ones still to do.

`src/shared/lib/present.js` is the gate, and **Transcend is gated**: their
loader defines `self.airgap` before anything of theirs can be used, so the
assignment is the signal. It waits for that with an accessor, hands the value
straight back as a plain property, and queues the refusal in the queue their
own prelude made. On a page that never defines it, nothing runs - no global
carrying a value, no cookie, no storage, no line. So on Chromium, Transcend
needs exactly one global line and no redirect rule at all:

```
*##+js(transcend-reject)
```

Their engine still asks for `ui.js` as it boots, whatever is stored; only
showing it waits for the page's load event, and the scriptlet's refusal lands
before that - for an engine in `<head>`, where their snippet puts it; one a
tag manager loads after the page has loaded gets the refusal on the next page
instead. So with this line alone the banner file is fetched but not
shown. A list that also carries the `ui.js` rules in `filters/transcend.txt`
keeps the file out as well: on Chromium those requests fail outright.

**Or name the sites, because it only has to run once on each.** Their record
is persistent and their own boot takes it: with a confirmed refusal stored,
their engine does not prompt. The tenants read
here carry `consentExpiry: 525600` minutes with `onConsentExpiry: Prompt`, so
one run answers for a year - and the line wants leaving in place for the next
one, and for a visitor who clears their storage. `filters/transcend.txt`
ships the tenants this repo has evidence for:

```
airtable.com,classy.org,costco.ca,costco.com,gofundme.com,indiegogo.com,mayoclinic.org,skilljar.com,transcend.io##+js(transcend-reject)
```

uBO matches subdomains, so `costco.ca` covers `www.costco.ca`. To add one of
your own - and to find the rest of a tenant's domains while you are there - a
tenant's own `airgap.js` names them, at the id in its url:

```
transcend-cdn.com/cm/8aaeb48f-.../airgap.js
sites: "gofundme.com gfm-test01.com gfm-dev.com gfm-dev01.com classy.org
        classy-test.org skilljar.com gfm-lab.com"
```

which is the same list their engine matches the host against to decide whether
to write the `tcm` cookie at all.

Two families will not take a block rule beside the scriptlet, for reasons in
their own sections: **Transcend**, where `airgap.js` is the half that does the
enforcing, and **AMP**, where blocking `amp-consent-0.1.mjs` makes the runtime
re-fetch the real extension from its `/rtv/` url.

Every family's `filters/*.txt` carries the scriptlet line as well as the
redirect rules, and the console line is how to tell which one took.

## What the stub actually does

The surface was read off OneTrust's own `otSDKStub.js` and `otBannerSdk.js`, so
page code cannot tell it apart from a return visit. No OneTrust code is
reproduced.

- `window.OnetrustActiveGroups` and `window.OptanonActiveGroups`, both as
  `,C0001,C0002,` — the SDK's exact format.
- `window.OneTrust` and `window.Optanon`, one object, assigned *over* anything
  the page preset there (a site can set `geolocationResponse` before load, and
  the real SDK keeps it).
- `OptanonConsent` and `OptanonAlertBoxClosed` cookies, with the fields the SDK
  writes, including `interactionCount=1` and `intType` (`1` is its
  "Banner - Allow All", `2` its "Banner - Reject All"). An existing `consentId`
  is reused so a site does not see a brand new visitor on every page load.
  Their SDK names every group the tenant has; this learns a site's own ids
  (`C0007`, `SPD_BG`...) only as the page shows them, so `OptanonConsent` is
  written again whenever that list grows - in the same `consentId`, with
  `OptanonAlertBoxClosed` left as it was - and a server reading the cookie
  answers as the page's globals do. Until onetrust 1.6.0 and zdconsent 1.0.10
  it named only the groups known at install, so under accept a later group was
  missing from the cookie while the page was told it was consented. A first
  record is stamped with their current SDK version, `202612.1.0`.
- `dataLayer` seeded or pushed with the SDK's own `OneTrustLoaded` /
  `OptanonLoaded` events, plus the `OneTrustGroupsUpdated` entry the banner half
  adds once consent is announced, so GTM triggers still fire. The two load
  events are pushed again after that entry, as their banner SDK's `Init` pushes
  them after the stub's, so a page that set `dataLayer = [...]` after the tag
  still has them (since onetrust 1.6.7). Where their real stub ran first and
  pushed the pair itself (`otStubData.gtmUpdated`, a tenant without Consent
  Mode), the first pair is left to it, so there are two pairs, as theirs makes,
  not three. Where it ran without pushing (a tenant with Consent Mode) theirs
  makes one pair, and so does this: onetrust 1.6.7 and 1.6.8 pushed two there. On a return visit that stub also announces the stored groups -
  `consent.onetrust`, `OneTrustGroupsUpdated`, and its data layer entry - and
  their banner SDK does not again; under reject and accept neither does this
  since onetrust 1.6.8 and zdconsent 1.0.18, where before GTM heard
  `OneTrustGroupsUpdated` twice. reject-unblock still does, as it reports
  every group where the stub reported the refusal. A site's own
  setting on the stub tag is honoured as their stub honours it:
  `data-dLayer-name` (or the same name as a query parameter on its `src`)
  picks the array, and `data-dLayer-ignore` turns the pushes off.
- `GetDomainData().Groups`, one entry per group with its `Status`, carrying
  both `CustomGroupId` and `OptanonGroupId`, the same id, as their domain data
  does. Tealium's OneTrust consent integration (`onetrust-2.2.0`) matches the
  groups in the data layer's `OnetrustActiveGroups` against `OptanonGroupId`;
  until onetrust 1.6.2 and zdconsent 1.0.12 it was missing, so Tealium found no
  consented group at all - under accept no Tealium tag fired, and under reject
  not even those gated on `C0001`. Under `reject-unblock` Tealium now sees
  every group, as GTM already did, since the page is told every category.
- **Their stub's postMessage bridge retired, as their `otTCF.js` does.**
  Where OneTrust's real stub ran first - the resource served at
  `otBannerSdk.js`, or the stub excepted by another list - its bridge,
  `window.receiveOTMessage`, is still listening, and it never calls
  `__tcfapi`: it answers a framed `ping` itself with `cmpStatus: "stub"` and
  parks everything else on `__tcfapi.a`. Their `otTCF.js` removes that listener
  and deletes the name when it takes over (`initializeTCF`); until onetrust
  1.6.3 and zdconsent 1.0.13 this did not. A framed `ping` was answered twice,
  "stub" first, and every other framed call was also parked on the resource's
  own `__tcfapi.a`, where nothing drained it, keeping the calling frame's
  window alive. Checked end to end on The Verge's IAB TCF tenant: their
  real stub, their domain JSON, the resource at `otBannerSdk.js`, the calls
  their stub parked replayed as `tcloaded`, one reply per framed call.
- **OneTrust's CCPA tag, `otCCPAiab.js`, still writes an opt-out.** That
  separate script provides `__uspapi` and writes the `usprivacy` cookie vendors
  read, from `OnetrustActiveGroups`: opted out unless every group on its
  `ccpa-opt-out-ids` is active. `onetrust-reject-unblock.js` tells the page
  every group, so where that list named one it knew (`C0004`) the cookie said
  `1YNN`, not opted out of sale, until onetrust 1.6.10 and zdconsent 1.0.20.
  Those groups are now learnt from the tag and left out of what the page is
  told under reject-unblock; the cookie says `1YYN`. Under accept a custom one
  (`USP`) is consented like any other group, where before the cookie said
  `1YYN` there too. A tag added after the page is ready - GTM adds it so - is
  read the moment it goes in, before it can run (since onetrust 1.6.11 and
  zdconsent 1.0.21); until then the scan's 100ms batch could come after it,
  and the cookie said what it said before.
- **Served for their standalone `tcf.stub.js` or `gpp.stub.js`, it is a stub
  until `otSDKStub.js` comes** (since onetrust 1.6.13 and zdconsent 1.0.23).
  Sites put those two above `otSDKStub.js`, and the list redirects them now.
  Installing from the earlier tag would make that install the one that counts:
  a per-site override on `otSDKStub.js` - accept, reject-unblock - would find
  the resource already there and stop, and the `data-dLayer-*` settings on
  the `otSDKStub.js` tag would go unread. So it puts up a `__tcfapi` or
  `__gpp` that holds calls, where the page has none yet, and leaves the
  install to the `otSDKStub.js` tag, waiting for one still loading. The GPP
  one carries a `__gppLocator` frame and relay, as theirs does. Where their
  real stub runs there instead - another list's exception - nothing is
  installed over it: it keeps the `__tcfapi` and `__gpp` it finds and parks
  calls on them, where their own modules take them from, and it puts up no
  GPP frame or relay beside a `__gpp` already there - nor does the IAB
  library their GPP module is built on - so the stub's are the ones. Where
  no `otSDKStub.js` tag comes at all - a tag manager uBO's lists stopped was
  to add it - it installs itself once the page is parsed: a way in the
  redirect on `otSDKStub.js` never had there.
- **Google Consent Mode is updated where the page uses it** (since onetrust
  1.6.12 and zdconsent 1.0.22). Where a tenant has it on, their banner SDK
  sends `gtag('consent', 'update', ...)` on every load with a stored decision,
  never a default. Which key follows which group is in the tenant's
  configuration, which this never fetches, so the page's own `consent default`
  in the data layer is taken as the sign: then `ad_storage`,
  `analytics_storage`, `functionality_storage`, `personalization_storage`,
  `ad_user_data` and `ad_personalization` go `denied` under reject and
  reject-unblock, `granted` under accept - through the page's `gtag`, or
  pushed as `gtag` pushes where it has none. `security_storage` is left to
  the page: tenants map it to the strictly necessary group. `data-dLayer-name`
  and `data-dLayer-ignore` are followed. Before, a page whose default was
  `granted` kept it under reject, and one waiting on the update under accept
  stayed denied.
- **The TCF layer answers as their loaded `otTCF.js` does** (since onetrust
  1.6.7 and zdconsent 1.0.17): calls queued on the IAB's own `@iabtcf/stub`,
  which keeps its queue in a closure and hands it back from `__tcfapi()`, are
  drained and answered the way `otTCF.js` drains them, where before only a
  queue on `__tcfapi.a` was and the rest never heard back; `ping` answers
  `apiVersion: "2"`, as `otTCF.js` does (their stub's `"2.0"` comes only with
  `cmpStatus: "stub"`); versions `0` and `"2"` are taken, as theirs takes
  them; and `removeEventListener` calls back `(removed, true)`. `InsertHtml()`
  with an id that names nothing still shows and removes what its options name
  and still calls back, as theirs does, instead of leaving a page waiting.
- `InsertScript()` and `InsertHtml()` gated per category the way
  `canInsertForGroup()` is, so a strictly-necessary insert still goes in while
  everything else is refused, and `options.ignoreGroupCheck` still overrides.
  The target is an element **id**, as theirs looks it up with `getElementById`
  (and `"head"` or `"body"` for a script); a CSS selector such as `#player`
  is still accepted after that, but a bare word is only ever an id, never a
  tag name, so a missing `#main` cannot empty the page's `<main>`. Inserted
  markup goes in a `div` of its own, as theirs does, and
  `deleteSelectorContent`, `makeSelectorVisible`, `makeElementsVisible` and
  `deleteElements` do what their names say - the last two by id only.
- `BlockGoogleAnalytics(property, group)` sets `window['ga-disable-<property>']`
  to whether the group is refused, which is how analytics.js is told to stay off.
  A call naming no group is refused, as theirs refuses it. It answers from the
  stored decision, so `onetrust-reject-unblock.js` keeps analytics.js off too:
  that flag decides what is sent, and what is sent carries the refusal.
- `OneTrustGroupsUpdated` dispatched on `window` with the granted ids, and
  pushed to the data layer.
- `window.OptanonWrapper()` called once, after that, as their banner SDK calls
  it after their stub has told the groups; kept looked-for a few seconds
  because pages often declare it after the SDK tag.
- Server-rendered banner markup (`#onetrust-consent-sdk` and friends) removed,
  as it arrives.
- The IAB **GPP** layer, the US counterpart, which `otSDKStub.js` installs
  itself: `window.__gpp` (`ping`, `addEventListener`, `removeEventListener`,
  `hasSection`, `getSection`, `getField`, plus the `queue` and `events`
  accessors), the `__gppLocator` frame and the `__gppCall` bridge. The section
  is `usnat`: refusing asserts the sale, sharing and targeted-advertising
  opt-outs, accepting declines them, and the Global Privacy Control bit carries
  the browser's own signal either way, since that is a fact about the request
  rather than part of the decision. `getGPPData` is refused, as it is not a
  command in GPP 1.1 and the reference implementation refuses it too.
- The IAB **TCF** layer the SDK installs when a tenant enables it: `window.__tcfapi`
  (`ping`, `getTCData`, `getInAppTCData`, `addEventListener`,
  `removeEventListener`), the `__tcfapiLocator` frame and the `postMessage`
  bridge framed vendors use, calls a page stub parked on `__tcfapi.a` answered,
  and the TC string stored in `eupubconsent-v2`.
- Both halves of the SDK's `substitutePlainTextScriptTags()`: a
  `script[type="text/plain"]` gated on a category is replaced by a live copy of
  itself, and a tag carrying `data-src` gets its `src` back. As in
  `reactivateTag()`, only the tag's own categories decide, never the mode - so a
  tag gated on nothing but `C0001` is revived by reject too, while one naming
  `C0004` as well stays parked. Categories are read from `optanon-category-*`
  and `ot-vscat-*` class names, including ids the site invented, and a
  `MutationObserver` keeps handling tags added later.
- Tags a site parked itself rather than letting `OtAutoBlock.js` do it: the
  categories in a `data-optanon-category` attribute, the source in `data-src` or
  base64 in `data-obfuscated-src`, which is moved across and decoded the way such
  a loader does it. Every category a tag names still has to be consented, as
  `canInsertForGroup()` requires - a site's own loader may only ask whether *any*
  of them is, but being that loose would load an advertising tag off the back of a
  consented necessary one.
- Tags `OtAutoBlock.js` parked. The list leaves that script to run: a site
  loads it itself, ahead of the stub, and it parks the trackers on the site's
  own list until every category a tag names is in `OptanonActiveGroups`. It
  never lets anything go, so what the resource reports decides. Reject leaves
  them parked, as a real Reject does; reject-unblock and accept report every
  category, a site's own ids included, and let them all go. Earlier, the
  list sent it to `noopjs`, which let a reject through to every one of them.
  What a site files outside "necessary" - sometimes a captcha, a payment frame
  or an embed - therefore stays parked under reject; for such a site, the
  `onetrust-reject-unblock.js` override is the fix.

### Deliberate gaps

- **The TC string follows the resource**, and its shape is copied from one a
  real OneTrust reject-all wrote: consents all zero, but vendor *legitimate
  interests* left intact, because refusing does not object to legitimate
  interest - that needs a separate action. Policy version 5, and timestamps
  rounded to midday UTC so the string is stable for a day rather than unique per
  page load. Vendor ids are handled as one range to 1500 instead of a bit each.
- **What varies per tenant is left alone rather than guessed.** Four sites
  sampled disagreed on the publisher country (DE, DE, US), on whether a refusal
  keeps legitimate interest at the purpose level (two of three did not), on how
  many vendors keep it (15, 22, 390) and on publisher restrictions (none, none,
  ten). So `publisherCC` is `AA`, the user-assigned code rather than a country;
  a refusal keeps legitimate interest for vendors but not for purposes, the
  majority shape; and no publisher restrictions are written.
  `vendorListVersion` is `178`, which every sample carried. Consent
  language is read off the page's `lang`. The string carries the
  disclosed-vendors segment TCF 2.3 requires and the publisher segment beside
  the core, as a real one does, and vendor ids run to 2000 - a real string
  reached 1650.
- Google's Additional Consent string is written as `2~~dv`, in the
  `OTAdditionalConsentString` cookie and as `addtlConsent` in the TCF answer:
  version, then an empty consented list, then an empty disclosed one. A real
  refusal consents to no AC vendor either - its long tail is a disclosure record,
  not consent. A real acceptance moves some 600 ids into the consented slot,
  which is Google's own global list rather than anything a replacement can
  derive, so neither resource claims them.
- **The IAB layer goes in whether or not the tenant had one.** Plenty of
  OneTrust tenants run with the IAB module off and write no `eupubconsent-v2` at
  all, and a replacement cannot tell which, since that lives in domain data it
  never fetches. So those pages get a CMP where they had none, and anything
  probing `window.__tcfapi` - Google's ad stack, mostly - starts taking TCF into
  account. On reject that is the conservative direction, non-personalised or
  limited ads; on accept it grants. It goes in unconditionally because the
  alternative fails worse: a site that gates its player on `__tcfapi` never
  starts without one, with no banner left to click.
- Category sets are tenant-specific - one site defines `C0001` to `C0004` plus an
  IAB stack group, another only `C0001`, `C0002` and `C0004` - so the cookie
  carries `C0001` to `C0005` plus whatever the page's own class names mention.
  Deliberately a superset: a site asking about a category its tenant never
  defined still gets an answer rather than nothing.
- **A group the tenant's rule marks "always active" is still refused.** Their
  Reject All leaves such a group on - `rejectAll` skips any group whose status
  is "always active" - and which groups those are is per rule, in configuration
  this never fetches. One tenant's GDPR rule had only `C0001` so, and its
  California rule `C0003` Functional as well. On a rule like that, reject
  stores `C0003` refused, leaves it out of `OnetrustActiveGroups`, and sends
  `functionality_storage` and `personalization_storage` - the two keys that
  tenant tied to `C0003` - as `denied`. Real OneTrust would have all three on.
  Anything the site parks under `C0003` therefore stays parked, which can be a
  chat widget, an embed or a captcha. Taking `C0003` as consented instead
  would weaken every reject where it can be refused - the GDPR rules - so it
  is not done here without evidence from real sites. For such a site, the
  `onetrust-reject-unblock.js` override is the fix.
- Sites commonly keep their own record of the choice beside OneTrust's and
  re-prompt until it is set, so both resources set `localStorage`
  `cookieChoiceMade` to `true` - the `cookiechoices.js` convention, which
  OneTrust itself never touches. The key records that a choice was made, not
  which way it went. A site using some other key needs a per-site
  `set-local-storage-item` rule; `filters/onetrust.txt` shows the form.
- **`consent.onetrust` is dispatched once on load, as on a return visit.**
  Their stub fires it with the stored groups as it reads them, before the
  banner SDK - and so before `OptanonWrapper` - has run. A listener the page
  added itself hears it; one added through `OnConsentChanged()` does not, as
  theirs cannot exist yet, so a wrapper that reloads the page on a change does
  not reload it here. Such a callback is added, as itself, once the event has
  gone, so the page can still remove it. `onetrust-reject-unblock.js` fires it after the wrapper
  instead, so a placeholder drawn before it ran is re-checked - but not to
  what `OptanonWrapper` itself registered through `OnConsentChanged()` as it
  ran. That is their documented place for
  `OnConsentChanged(function(){ location.reload(); })`, and hearing the
  re-check on every load reloaded such a page forever until onetrust 1.6.7 and
  zdconsent 1.0.17. Those callbacks join once it has gone, for a real change.
- **`OTConsentApplied` for the call that matches.** Their `AllowAll()` and
  `RejectAll()` fire it at `window` when the decision changes, so once a page.
  Here `AllowAll()` under `onetrust-accept.js`, and `RejectAll()` under the
  reject builds, fire it once, a turn later (where theirs logs receipts it
  fires when the receipt returns); the other call changes nothing and stays
  silent, and so does a visitor whose stored decision is already this one, as
  with theirs. Volksfreund's "accept or pay" wall (rp-online.de, ga.de, wz.de,
  saarbruecker-zeitung.de) calls `AllowAll()` and waits for it before going
  back to the article, so a per-site `onetrust-accept.js` redirect there left
  the reader on a spinner until onetrust 1.6.5 and zdconsent 1.0.15.
- **The site's own location, never an invented one.** `getGeolocationData()`
  answers as their SDK does, from what their stub settles on, in its order: the
  site's own `window.OneTrust.geolocationResponse` (Delta and CBS News set
  one), else the `geolocation` field their SDK keeps in `OptanonConsent`, which
  the resource now carries over instead of dropping. Where their real stub ran
  first (the `otBannerSdk.js` path), the location it settled on wins, and
  `setGeoLocation()` replaces all of it, as theirs does. With none of those it
  answers `{country: '', state: '', stateName: ''}`, their own starting value,
  and nothing is ever looked up. Until onetrust 1.6.4 and zdconsent 1.0.14 it
  always answered empty, so IKEA, which loads Google Analytics only for a
  country it can name, never loaded it.
- Cookies are scoped to the registered domain, as the SDK scopes its own -
  found by probing, since a page has no public suffix list and a cookie set on
  one is refused. A host-only copy would not replace the SDK's, it would shadow
  it: two `OptanonConsent` cookies, and a site taking the first match reads
  whichever is older. Seen happening on a live site.
- **Their do-not-track flag is not reproduced.** Theirs reads it -
  `this.DNTEnabled = "yes" === navigator.doNotTrack || "1" === navigator.doNotTrack`
  - and gives a group the status `dnt` where the group's own `IsDntEnabled` is
  set, which their `checkIfGroupHasConsent` then treats as not consented. A
  refusal writes every group off anyway, so this only shows up in
  `onetrust-accept.js`, which grants a group their own code would have left
  alone. Which groups carry `IsDntEnabled` is tenant configuration that is not
  on the page, so nothing here can tell them apart; GPC is honoured instead
  because the flag is per-visitor rather than per-group.
- **A page whose CSP omits `data:` for scripts silently refuses a redirected
  resource.** User resources have no extension URL, so uBO serves them as a
  `data:` URI, and `script-src-elem`/`script-src`/`default-src` without `data:`
  blocks it. Nothing of ours runs: no console line, no cookie, no marker - and
  because the real SDK was replaced at the network layer, the banner is gone too,
  which makes it look like the resource worked. Seen on almbrand.dk, whose CSP
  allows `'self'` and named hosts only.

  The scriptlet form is not fetched, so it is not subject to that directive:

  ```
  ||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject.js,domain=example.com
  example.com##+js(cookieinformation-reject)
  ```

  The redirect keeps the real SDK out; the scriptlet supplies the stub. The tell
  is a CSP violation in the console naming a `data:` script, and
  `CookieInformation.consentRR` or `OneTrust.consentRR` being undefined.
- Trusted Types enforcement can likewise block tag revival.
- Accept mode revives advertising tags too, which is what accepting means. uBO
  still blocks the requests they make.

## TCF 2.3: the disclosed-vendors segment

Every resource that answers `__tcfapi` writes a TC string with the
disclosed-vendors segment (segment type 1) straight after the core and before
the publisher segment - the order of the IAB's own encoder. TCF 2.3 makes the
segment mandatory, and under it a vendor counts as granted - consent or
legitimate interest - only if it is disclosed, so a string without one can be
read as invalid. `getTCData` carries the set too, as
`vendor.disclosedVendors` (`vendor.vendorsDisclosed` for Osano, as theirs
names it).

What is disclosed is exactly what the string grants anything to:

- **A refusal that grants no vendor anything** discloses none - CookieYes,
  consentmanager, Funding Choices, Ketch, PubTech, Usercentrics, Civic, Osano,
  Sourcepoint, and the reject side of AppConsent, Didomi and iubenda.
- **Where a vendor is granted something** the same range is disclosed: the
  accept resources, and the OneTrust and InMobi refusals, which keep vendor
  legitimate interest as a real refusal does. Under Global Privacy Control
  that legitimate interest goes, and so does the disclosure - except where an
  acceptance still grants consent, which InMobi's can.

Checked against each vendor's own code where it is on hand. AppConsent,
CookieYes, Didomi, Ketch and Usercentrics ship the IAB's `@iabtcf/core`, whose
`SegmentSequence` writes the segment for every service-specific string, empty
or not (Didomi's own choice of segments falls back to that for a refusal).
OneTrust sets `vendorsDisclosed` from the vendors it lists; a real InMobi
refusal discloses 1015; consentmanager writes it when its `tcfversion` is past
3; Osano's newer bundles write core and disclosed vendors. iubenda's bundle
can write it but only sets it from a string it read, and nothing of PubTech,
Funding Choices or Civic was on hand - for those the requirement alone is the
basis, and an empty segment beside a refusal changes what no vendor may do.

## Cookie Information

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

### For a site that withholds an embed: cookieinformation-reject-unblock.js

Their loader parks embeds the way it parks trackers - a YouTube or Maps
`<iframe>` under `cookie_cat_marketing` with no `src` - so reject hides the
video along with the pixel, and with their `CookieConsent.renew()` a no-op
here there is no way back to it on the page. Since 1.1.0 the unblock resource,
pointed at a site with `domain=`, keeps the refusal and lets the embeds go:

```
||policy.app.cookieinformation.com/uc.js$script,redirect=cookieinformation-reject-unblock.js:10,domain=example.dk
```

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

## InMobi Choice

Two files make up this CMP, and **the replacement goes on the second one**:

```
||cmp.inmobi.com/tcfv2/cmp2.js$script,redirect=inmobi-reject.js
```

`choice.js` is a per-site loader. It inserts `cmp2.js`, injects the banner's CSS,
and calls `__tcfapi('init', 2, fn, config)` with the tenant's entire
configuration inline. `cmp2.js` reads that config back out of the page's IAB
stub - `window.__tcfapi()` with no arguments returns the stub's queue, and the
argument list whose first entry is `init` carries it. So leaving `choice.js` alone
is what gets the tenant's own publisher country, consent language and
legitimate-interest purposes into the answer; replacing `choice.js` instead works
too, on defaults.

The stub then installs what `cmp2.js` installs: `window.__tcfapi` (the built-in
commands plus the custom ones the page itself calls, `init`, `getConfig` and the
`displayConsentUi` behind a privacy-settings button), `window.__gpp` with a
`tcfeuv2` section, `window.__uspapi`, `window.__tcfapiui`, both locator frames and
both `postMessage` bridges, and a `gtag` shim on `dataLayer` where the page has
none. Anything the page parked before the redirect landed is replayed. The TC
string goes into `euconsent-v2` and the GPP string into `IABGPP_HDR_GppString`,
with the attributes and the 390-day life `cmp2.js` uses - scoped to the hostname,
as its own writer scopes it, rather than to the registered domain.

Its refusal was measured against a real one on the same tenant, and differs in
three places, all documented in the source: a real refusal keeps legitimate
interest for 212 *named* vendors where this keeps it as one range (which 212 is a
fact about the vendor list, not about the page); it carries five publisher
restrictions, which cannot be derived; and its disclosed-vendors segment lists
1015 named vendors where this discloses the same range it grants anything to. Global Privacy Control withdraws legitimate interest
altogether, as it does for OneTrust. `addtl_consent` is deliberately not written:
with nothing consented to, `cmp2.js` deletes that cookie rather than writing one.
`__uspapi` answers `1---`, no notice and no opt-out applicable, because where in
the world the visitor is is not something a page can tell.

## Osano

The whole CMP is one per-tenant file, so there is one thing to replace:

```
||cmp.osano.com/*/osano.js$script,redirect=osano-reject.js
```

`window.Osano` is a function of their own making - `osano.js` installs
`Osano = Osano || function(){ Osano.data.push(arguments) }` so a page can call it
before the script lands, then drains that queue and replaces its `push` so later
calls are handled live. This does the same, with their own mapping:
`Osano("onConsentSaved", fn)` becomes the `osano-cm-consent-saved` listener, and
any other first argument sets a property on `Osano.cm`.

`Osano.cm` answers as it would on a return visit: `getConsent()`, the
`analytics` / `marketing` / `personalization` / `optOut` flags, `locale`,
`userData`, the event methods, and the show/hide methods as no-ops, because
nothing was rendered to show. The record goes into `osano_consentmanager` and
`osano_consentmanager_uuid` - in localStorage *and* a cookie, as theirs does,
scoped to the registered domain for a year - and `osano_consentmanager_expdate`
is cleared, which is what their own save does. An id and timestamp already
stored are kept, so a site does not see a decision made afresh on every load.
Google consent mode gets their signal map, with `ad_storage`, `ad_user_data`,
`ad_personalization`, `analytics_storage` and `personalization_storage` denied
and the two `ESSENTIAL` ones granted, as a `default` - through the page's own
`gtag` where there is one and, as their build does, pushed into the dataLayer
as an arguments object where there is not. That is the usual case this early,
and always on a page that runs Tag Manager alone. A default the page already
sent is left alone, as theirs leaves it. Microsoft UET is told
`uetq.push("consent", "update", {ad_storage: "denied"})`, as theirs tells it on
every load where the tenant has it switched on - a setting that cannot be seen
from outside, so it is told on every page.

### The IAB layers

How much Osano installs depends on the tenant, and the tail of its bundle says
which: `C({usp: ...})` for a tenant with the IAB module off, or
`C({gpp: ..., tcf: ..., usp: ...})` for one with it on. All three go in here,
because that switch lives in configuration a page cannot be asked, and a vendor
stalled on an API that never answers is the worse failure.

`__tcfapi` carries their own values - cmpId 279, cmpVersion 3332, policy version
5, GVL fallback 187 - and their own default IAB state: no purpose consents,
legitimate interest for purposes 2, 7, 8, 9, 10 and 11, and **no vendors at
all**, which is where this differs from the OneTrust and InMobi resources, both
of which grant vendors a range. Their command set is `setGdprApplies`, `ping`,
`getTCData`, `addEventListener` and `removeEventListener` - no `getInAppTCData`,
no `getVendorList` - and that is the set answered. A version is refused as
theirs refuses it, only where one is given and does not read as 2 (so `0`,
`"2"` and `"2.0"` are taken, since osano 1.2.4). The string carries the core
segment and an empty disclosed-vendors one, as their newer builds' field
sequences do (older ones write the core alone), with timestamps at UTC
midnight; their TCData names that set `vendor.vendorsDisclosed`, and so does
this.

`__gpp` reports the two sections it can build, `tcfeuv2` (2) and `uspv1` (6),
under the `DBACNYA` header; their Canadian section is left out rather than
invented. Their own passthrough works too: `__gpp("uspv1.getUSPData", fn)` is
routed to that section's API. `__uspapi` answers `1---`, or `1-Y-` where the
browser sends Global Privacy Control - which is also the one input their code
turns into a CCPA opt-out by itself, so `OPT_OUT` follows it, and here it
withdraws legitimate interest as well.

### Deliberate gaps

- **Nothing is un-blocked, because nothing was blocked.** Osano holds tags back
  by patching the DOM at runtime - `createElement`, `setAttribute`, the `src`
  setters, `document.cookie` - rather than by parking them in the markup the way
  OneTrust and Cookie Information do. With the CMP replaced, a tag it would have
  held back simply runs, and uBlock Origin blocks what it makes of it at the
  network layer. Re-implementing that interception would mean shipping a second
  content blocker inside a consent stub.
- **The record is plain JSON where theirs is encrypted.** Their own reader tries
  `JSON.parse` first and only then decrypts, so what this writes is what
  `osano.js` itself would read back if it ever loaded - it would honour the
  refusal rather than re-prompt. The cookie copy is percent-encoded, unlike
  theirs: an unencoded quote or comma in a `Cookie` header is what a strict
  server-side parser refuses, taking the rest of the header with it. localStorage,
  which their reader consults first, carries it verbatim.
- **Two departures inside the IAB layer.** Their publisher country falls back to
  `US` where the location lookup has not answered; this writes `AA`, the
  user-assigned code, because `US` names a country a page cannot know. And
  Global Privacy Control withdraws legitimate interest here, as it does in the
  other resources - their own default keeps it either way, but that signal is
  the objection a plain refusal is not.
- **Tenant data is left empty rather than invented**: `jurisdiction` and
  `countryCode` come from a location lookup, `revision`, `cmpContentHash` and
  `publishTimestamp` from the tenant's own configuration. `gdprApplies` answers
  `true`, the protective answer where it cannot be known.
- **Cross-domain sync is not copied.** A tenant with `crossDomain` on - 10 of
  18 sampled, builds 2026.5.5 to 2026.12.3 - mirrors its record into a hidden
  frame on `cmp.osano.com`, so a company's other domains can read it. Nothing on
  the page reads that frame, so it is never loaded here and each domain refuses
  on its own.
- **No `usnat` section in `__gpp`.** Their IAB builds ship GPP's US National
  section (7), but a tenant switches it on in its own configuration, and only
  for a visitor in the US; none of the 18 had it on. Their code counts a
  denied `MARKETING` as an opt-out of sale and targeted advertising there, so
  adding it later would say what this refusal already says.
- **Signals told where the tenant may not send them.** Consent mode and UET
  are each a tenant setting that cannot be seen from outside, so both go out on
  every page: of the 18, consent mode was on in 16 and UET in 1, which pushes
  the same command this does. Where a tenant has them off, theirs is silent,
  and this sends a `denied` that only makes a tag more cautious. So do the two
  tenants pinned to older builds (2026.5.5 and 2026.6.8), whose consent mode
  calls gtag with no dataLayer fallback and so says nothing where there is no
  gtag; this follows the newer builds there. Amazon's `amznConsent` is the
  third such setting (3 of 18); theirs calls it only where Amazon's tag already
  defined it, which it never has at document_start, so it is left out.

## Civic Cookie Control

```
||cc.cdn.civiccomputing.com/9/cookieControl-9*.js$script,redirect=civic-reject.js
```

The page drives this one. It loads the script and then calls
`CookieControl.load({...})` with its whole configuration inline - the categories,
their `onAccept` and `onRevoke` callbacks, the cookie settings, and whether the
IAB module is on - so everything the stub answers with is the site's own, and
none of it has to be guessed at.

`CookieControl` is in place before that call and carries their method set:
`load`, `update`, `config`, `info`, `getCategoryConsent`, `changeCategory`,
`toggleCategory`, `open`, `hide`, `notify`, `acceptAll`, `rejectAll`, the
`getCookie` / `getAllCookies` / `saveCookie` / `delete` helpers, `geoInfo` and
`geoTest`. The decision goes into their `CookieControl` cookie as URL-encoded
JSON - `necessaryCookies`, `optionalCookies` keyed by their own
`_validCookieName` (the name with separators stripped, so `marketing (social)`
becomes `marketingsocial`), `statement`, `consentDate`, `consentExpiry`,
`interactedWith` and `user` - scoped to the registered domain, `SameSite=Lax`,
for the site's `consentCookieExpiry` or 90 days. An existing record's `user` and
`consentDate` are kept, so a site does not see a decision made afresh each load.

`interactedWith: true` is what does the work: their `finaliseSetup` only builds a
notification when it is false.

One difference from what their own script writes, and it is deliberate: a real
refusal leaves `optionalCookies` **empty**, where this names every category as
`revoked`. Their code accepts anything that is *not* revoked - a `ccpa`-mode site
does that to every category on load, and a `gdpr`-mode one to any category whose
`lawfulBasis` is legitimate interest - so an empty map hands those straight back.
Everything else matches field for field, down to the uuid shape.

The record goes in as **plain JSON, not percent-encoded** - their `saveConsent`
passes `configuration.encodeCookie` as the encode flag and it is false by
default. That is not a detail: sites read this cookie back with their own
helpers, and those do not decode. Goldsmiths runs `JSON.parse` straight over the
raw value and asks whether a category is accepted, so an encoded record throws
there and the site concludes nothing was consented to - which is exactly what an
earlier version of this resource caused. Where a site sets `encodeCookie`,
theirs encodes and so does this. (Osano's cookie is the other way round: theirs
is encrypted, so the plain JSON written there is percent-encoded to keep a
`Cookie` header well formed. The rule is the CMP's own format, not a preference.)

### The IAB layer

Unlike the other consent managers here, this one needs no guessing: the IAB
module is a paid option and the page declares it as `iabCMP: true`. With it off
their script installs no `__tcfapi` at all, and neither does this. With it on,
`__tcfapi` goes in with cmpId 259 and cmpVersion 9, their `update` / `ping` /
`getTCData` / `addEventListener` / `removeEventListener` set, the
`__tcfapiLocator` frame and the `postMessage` bridge - and the TC string goes
where theirs goes, into `iabConsent` inside the same cookie, which their reader
takes verbatim when no compressed `addtlConsent` sits beside it. The separate
`CookieControlTC` cookie follows `setCookieControlTC`, as theirs does.

A refusal here turns **legitimate interest off as well**, which is where this
differs from the OneTrust and InMobi resources: their `_defaultStore` has every
purpose consent and legitimate interest false, and their reject-all leaves them
that way.

### Sites that withhold content

Refusing is the point, but a site may gate its videos, maps or embeds on one of
its own categories and show a placeholder until that category's `onAccept` has
run. Goldsmiths does exactly that, from the configuration on its own page:

```js
{ name: "embedded", label: "Embedded content", …
  onAccept: function() {
      dataLayer.push({ civic_cookies_embedded: "consent_given", … });
      document.dispatchEvent(new Event("embeddedConsentGiven"));   // the page listens for this
  } }
```

The category is the site's own, so no resource can know its name. Name it in
the filter instead, alongside the redirect:

```
gold.ac.uk##+js(civic-reject, embedded)
```

That category is then recorded as `accepted`, its `onAccept` runs, and anything
parked for it with `data-cc-category` gets its `data-src` back - their own accept
path, for that one category. Everything else stays refused. Up to three names,
and `*` for all of them; the console line prints the names a site uses.

Both lines are needed: the scriptlet supplies the stub with its argument at
`document_start`, and the redirect keeps the real script from replacing it.

Arguments only reach the scriptlet form - a `$redirect=` takes none. Where one
line is wanted instead, `civic-reject-unblock.js` decides for itself:

```
||cc.cdn.civiccomputing.com/9/cookieControl-9*.js$script,redirect=civic-reject-unblock.js:10,domain=example.com
```

The `:10` raises its priority above the plain `civic-reject.js` rule, which
matches the same request.

It accepts the categories whose name and label do not read as tracking, and
refuses the ones that do - `analyt`, `statistic`, `performance`, `advertis`,
`marketing`, `targeting`, `tracking`, `remarket`, `personali[sz]`. On
Goldsmiths that is `embedded` accepted, `analytics` and `advertising` refused,
so the videos play while the two `gtag("consent", "update", …)` calls their
other categories make are never run.

**This is the one thing in the repo that is guessed at rather than read off
somebody's code**, so the console line prints both lists:

```
[consent-rr] civic-reject-unblock 1.4.0 mode=gdpr revoked=analytics,advertising accepted=embedded iab=off cookie=written
```

Plenty of sites park their embeds under a category called `marketing`, where
that guess refuses the thing you wanted. Name it instead - an argument overrules
the guess, in either direction. Either way the IAB layer still refuses:
unblocking a site's own content is no reason to consent for a vendor list.

### Deliberate gaps

- **Nothing is freed and nothing is deleted.** A tag parked for a category
  carries `data-cc-category` and `data-src`, and their script frees it by copying
  `data-src` into `src` when that category is accepted. None is, so parked tags
  stay parked. Their `deleteAll` - which removes every cookie outside the
  consented set on each load - answers `false` here: that is the blocking half
  of this CMP, uBlock Origin is doing it, and deleting a visitor's cookies is not
  a consent stub's to do.
- **The category callbacks are not called.** Their own load calls `onAccept`
  only for accepted categories, and `onRevoke` only when somebody changes one.
  Nothing is accepted and nobody changed anything, so neither fires. `onLoad`
  does, a second later, as theirs does.
- **The decision cannot be changed from the page.** `changeCategory`,
  `toggleCategory`, `acceptAll` and `rejectAll` answer without doing anything -
  theirs re-render a panel that was never built. A site whose own preferences
  page is built on those calls will find them inert, so a category that has to
  be on is named in the filter instead.
- **`tcfPolicyVersion` is answered as 4 while the string carries 5.** That is
  their inconsistency - their API hardcodes 4, their encoder takes 5 from the
  vendor list they fetch - kept rather than tidied up, so a vendor branching on
  either gets what their script would have given it.
- **No API key check, and no claimed location.** Theirs will not start without
  validating the key against `apikeys.civiccomputing.com`, which also returns
  the visitor's country. `geo` is `null` and `geoInfo()` answers `false`.
- **Version 9 only.** Version 8 is a different, much smaller build and the
  filter deliberately does not match it.

## Cookiebot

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
kept; where there is none their placeholder `0` stands in, because the real one
is a hash their server issues and nothing here can compute it. The region is
named only where the site's tag says which it is.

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

**On every load, as theirs does.** Read again against `uc.js` 2.152.0: their
`triggerOnloadEvents` fires `OnLoad` and then the accepted or declined half for
a stored decision on every page, and their `init` sends the consent modes for
one on every page - so a site's `CookiebotOnDecline` handler and the
`cookie_consent_update` trigger hear a refusal each time, with theirs as with
this.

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

### Deliberate gaps

- **A tag marked `necessary` runs; everything else stays parked.** Their own
  check tests a tag's categories against `preferences`, `statistics` and
  `marketing` only, so a tag naming none of those is freed - by this as by them.
  `script[type="text/plain"][data-cookieconsent]` and the `data-src` /
  `data-cookieblock-src` forms on `iframe`, `img`, `embed`, `video`, `audio`,
  `picture` and `source` are all handled, `ignore` is left alone, and the
  `cookieconsent-optin-…` classes go on either way.
- **No IAB TCF layer.** Where a site sets `data-framework` to one of the IAB
  values, `uc.js` installs the IAB stub and then loads a separate module that
  implements `__tcfapi`. That module is in neither file, so its identity cannot
  be read off anything and a TC string is not something to invent. Such a site
  is named on the console line - `iab=IAB` rather than `iab=off` - so it is
  visible rather than silent. Tell me if you hit one and it can be built from
  that site's own module.
- **No auto-blocking.** Under `data-blockingmode="auto"` - their standard
  install - a site leaves its tags unmarked and `uc.js` blocks them as they
  are added, watching every script and iframe and wrapping their `src`
  setters, against the tracking domains of the site's own configuration. That
  configuration comes from their server, which this never asks, so on such a
  site Cookiebot blocks nothing: tags the site parked by hand stay parked, and
  the rest run. Their built-in fallback, for before the configuration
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
  `data-ms-consent-mode="disabled"`, and no `ads_data_redaction` unless
  redaction is `dynamic`. Every signal this sends is a refusal, so it sends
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
- **The decision cannot be changed from the page.** `show`, `renew`, `withdraw`
  and `submitCustomConsent` answer without doing anything: theirs re-render a
  dialog that was never built.

## Securiti

```
||securiti.ai/consent/cookie-consent-sdk-loader.js$script,redirect=securiti-reject.js:5
```

Their loader is served from more than one host - `cdn-prod.securiti.ai`,
`cdn-prod.eu.securiti.ai` (vox.com's, byte-identical) and
`cdn-app5.securiti.ai` are all in public pages - so the rules match the path on
any `securiti.ai` host. Before 1.0.1 only the first was matched, and a site on
the EU host ran the real CMP.

The loader is a bootstrapper: it asks `app.securiti.ai` where the visitor is,
decides whether TCF applies, and then fetches the SDK - 600 kB of it - with its
stylesheet, its utils and the site's configuration. Replacing the loader means
none of that is requested.

It parks five functions for the SDK to drain - `initCmp`,
`setConsentBannerParams`, `showConsentPreferencesPopup`, `overrideThemeMatching`
and `registerSrtiCookieSDKEvents` - and those answer here rather than queueing
for something that never arrives. Their Google consent mode goes out denied, in
their own key order, the way gtag pushes it.

**How a page hears the answer** (1.0.1). Pages register by pushing `[event,
callback]` onto **`window.SecuritiDataLayer`** - vox.com, Tealium's own
Securiti integration and others do - and their SDK creates that queue if the
page has not, drains it, then watches it; `SecuritiSDK.registerEvent` is a push
onto it too. 1.0.0 never read it, so none of those callbacks ran. Now the
events a decided visit raises are answered, in the order theirs raises them -
`beforeLoad`, `onConfigLoad`, `onLoad`, `onReady` - and `onConsentGiven`, as
the decision is this load's, then `onGCMConsentGiven` with the denied Google
consent types, which their `fireOnConsentGiven` raises next for a consent that
carries them (1.0.3; before that it never came, and a page wiring Google's
update off it waited). The ones that wait on a click never come.

Each callback is handed **their API object**, not `SecuritiSDK`:
`isConsentGiven` (yes), `getConsent` (`{category: {}, gcm}`),
`getCategoryConsent` (`"not_available"`, theirs for a category its record does
not name), `getCategories` (none), `getDefaultConsentState`, the version
getters (`null`, theirs before its configuration loads), and
`showPreferenceCenter`, `showBanner`, `acceptAll`, `rejectAll`,
`changeLanguage`, `setLanguage`, `setLocation`, `setUuid` and the rest doing
nothing. 1.0.0 handed over `SecuritiSDK`, so Tealium's integration - which
calls `sdk.isConsentGiven()` - threw, and a page checking for those methods
decided the CMP had failed.

**When**: once the document has been parsed, and a task after that - theirs
answers only once its own fetches return, and the page below their tag has not
run when this does. After that a registration is answered a task later, not
inside the page's own `push`, and `SecuritiSDK.onReady` answers at once, as
theirs does when ready. A page that both pushes `onReady` and calls
`SecuritiSDK.onReady` hears it twice here where theirs, already ready, would
answer only the call; being ready sooner than theirs, this answers a late push
rather than dropping it.

**What a page below the tag replaces** (1.0.2). Theirs sets up
`SecuritiDataLayer` and pushes its Google consent-mode update only after its
fetches return, so after the page has run; this does both where their tag
was. A page that then assigns either outright - the classic GTM snippet is
`dataLayer = [{...}]`, and `SecuritiDataLayer = [[...]]` is the same idiom -
replaced what was there: in 1.0.1 its registrations went unanswered and the
denied update was gone. Once the page has been parsed, a replaced queue is now
taken over - drained, watched, and answered in the same batch, in their order,
with nothing answered twice - and a lost update is pushed again. Where the page
kept the layer, nothing is pushed twice; where it put something other than an
array there, that is left alone.

**The categories are the part no page can supply.** They live in the tenant's
configuration, fetched from their CDN by id, so a refusal cannot name them - and
does not have to. Every reader in their SDK asks whether a category's id is set
in the record's `consents` map, so a record whose map is empty refuses all of
them, whatever they turn out to be called:

```json
{"consents":{},"st":{},"gcm":{"1":0,"2":0,"3":0,"4":0,"5":0,"6":0,"7":1},"ts":1790666096}
```

`gcm` is kept as theirs keeps it (1.0.3): by each type's place in their list,
`ad_storage` first and `security_storage` seventh, counting from 1, with `1`
for granted - their `Yt()` writes it that way and their `getConsent` maps it
back. Before 1.0.3 it was keyed by name, which their reader drops. The API and
the `dataLayer` update carry the names, as theirs do.

That goes in `__privaci_cookie_consents` with `__privaci_cookie_consent_uuid`
beside it, and `__privaci_cookie_no_action` - the marker that says nobody has
answered - is cleared. A visitor id and timestamp already stored are kept.

### Their auto-blocking script

A site may load a second, per-tenant file beside the loader:

```
cdn-app3.securiti.ai/consent/auto_blocking/<tenant>/<domain>.js
```

**Leave it alone.** It blocks tags by the site's own classification - moving
`src` to `data-src` and the type to `text/plain` - and releases a category when
the SDK calls `setConsentedCategories`. With the loader replaced that call never
comes, and its own rule is

```js
function O(e) {                                 // allow this resource?
    var t = n.concat(c.non_optout_categories);  // consented ids + Essential
    return t.length && e && e.length && t.some(t => -1 < e.indexOf(t));
}
```

so it reads the refusal this writes, releases nothing, and still lets essential
scripts run. That is the refusal enforced a second time by the site's own list,
at no cost - blocking or nooping that file makes things worse, not better.

One caveat: it reads the consent cookie when it loads, which can be before the
loader runs. A visitor who had previously accepted gets one more page load on
the old cookie before this takes over.

### Deliberate gaps

- **The category names are never known**, so anything a site drives off them
  sees an empty map rather than a list of refusals: `getConsent().category`,
  `getCategories()`, a preference centre built from them. The per-category
  events - `onCategoryConsented`, `onCategoryDeclined`, `onCategoryChange` -
  never fire, as theirs fire them per category on a click. Nothing is granted
  either way.
- **No `onGpcDetected`.** Theirs raises it on load where the tenant turned
  GPC handling on and the browser sends the signal; that setting is in the
  configuration this never fetches.
- **No location is claimed.** `__isTcfEnabledForLocation` is `false` and
  `getUserLocationAndLanguage()` answers `null`; theirs come back from the
  lookup this never makes.
- **No IAB layer.** Where a tenant's location has TCF on, their loader also
  fetches `sdk-stub.js` and the SDK implements `__tcfapi`. None of that is put
  back, for the same reason as Cookiebot: the identity is not in any file
  served here, and a TC string is not something to invent.

## Transcend

```
||transcend-cdn.com/cm*/*/ui.js$script,redirect=transcend-reject.js
||transcend-cdn.com/cm*/*/uiV2.js$script,redirect=transcend-reject.js
```

**Replace the banner, not the engine.** Transcend ships in two halves, and the
page loads the engine first: `airgap.js` is the init script, and it carries the
tenant's whole configuration - the purposes, the cookie-to-purpose table, the
allowed hosts - and blocks requests and cookies itself, by consent. `ui.js` is
the banner, 390 kB of Preact, which airgap fetches on every page unless a site
turns that off - its boot ends `r && !ed && !NR && !yd() && lC(r)`, with `r`
the banner's url - not only when it is about to prompt.

So this stands in for `ui.js`: nothing is rendered, and the refusal is recorded
through airgap's own API, which leaves the engine in place as the thing
enforcing it.

```js
airgap.ready(ag => {
    const purposes = ag.getConsent().purposes;   // the tenant's own names
    …                                            // every one of them false
    ag.setConsent(null, refused, { confirmed: true, prompted: true, timestamp });
});
```

The purpose names never have to be known: `getConsent()` hands them over,
including their tri-state `"Auto"`, which becomes an explicit no. Eight tenants
sampled - Costco, Airtable, Mayo Clinic and five others - have between four and
seven purposes, and barely any two sets are the same; Airtable's include
`Marketing`, `Sales` and `EnrichmentConsent`, and others add `Video`,
`GcmAdvanced`, `BrowserCookies` or `AdvertisingSaleOfInfo`. The resource was run against all eight and refuses every purpose
of each.

**How the decision is authorised** is their `requireAuth` option, and not one
of the eight sets it. So the auth is their own load branch:

```js
Bp = e => isTrusted(e) && e.type === "load" && e.timeStamp <= <init time>
```

a trusted `load` event, which every page fires - their path for a decision
nobody clicked. That is waited for rather than guessed at, and the refusal
lands on the current page. Where a tenant does set `requireAuth: "off"`, `null`
is proof enough and no waiting is needed; asking `loadOptions` first keeps their
own *Authorization proof is untrusted* out of the console everywhere else.

Because airgap fetches `ui.js` on every page, this runs on every page: a
visitor with nothing recorded has the refusal recorded, and one who already
has it has the same refusal recorded again, unchanged but for its timestamp.

**Their banner's API is stood in for too** (1.5.6). `ui.js` is what installs
`self.transcend` - `showConsentManager`, `ready(cb)`, `doNotSell` and the rest
- and airgap leaves only a placeholder that queues. Replacing the banner left
a page's `transcend.ready(cb)` never called, and the promises airgap's own
`showConsentManager()`, `doNotSell()` and the like return never settled, since
airgap answers them through `transcend.ready`; under a rule that takes
`airgap.js` too there was no `transcend` at all, and a footer link's
`transcend.showConsentManager()` threw. Served in place of a file, this now
installs their API over their placeholder, keeping what their prelude put
there (`country`, `countryRegion`, `xdi`):

| | |
| --- | --- |
| `ready(cb)` | calls back at once with the API, as uiV2's does; the queued callbacks run in order, each awaited, as uiV2 drains them |
| `show`/`hide`/`toggle`/`autoShowConsentManager`, `doNotSell`, `optOutNotice` | resolve, and show nothing |
| `setActiveLocale`, `setPrivacyPolicy`, `setSecondaryPolicy`, `setUiVariables` | resolve |
| `setAuth`, `setConfig`, `getVariant` | nothing |
| `getViewState()` | `'Hidden'`, and `viewStates` a `Set` of that alone |
| `getActiveLocale()` | `'en'` |
| `getPolicies()`, `getUiVariables()` | `[]` and `{}` |
| `addEventListener`, `removeEventListener`, `dispatchEvent` | taken and never fired: nothing here has an event to fire |

As a scriptlet it is left alone - their real banner may still arrive, and
then `transcend` is theirs. Where a site's filters carry both installs, the
scriptlet runs first and records the refusal, and the copy served for their
banner then puts up this API and nothing else - one refusal, one line. How it went is on the marker,
`airgap.consentRR.banner`: `off`, or `ready+<callbacks drained>`.

Two names and two paths, because their builds differ. An older one points at
one UI for the whole tenant, `ui: "/cm/<id>/ui.js"`; a newer one names it per
regime and under a different prefix - Airtable's is
`[{"url":"uiV2.js","kind":"ui"}]` served from `/cm-test/`. The engine and the
API are the same in both, so the resource is too; only the filename and the
path move, and a test checks the rules against a real url of each kind.

**A third file, and the wildcard reaches it on purpose.** A tenant with the IAB
layer on serves a second banner at `/cm/<id>/tcf/ui.js`, and because `*` spans a
path separator the rules above match that one too. It is the file that owns the
TCF record, declaring the keys itself -

```js
var Xr = "tcmTcf", zt = "tcmTcfMP";
```

- and its own modal copy names the whole store set: *"saved in local storage
entries called tcmConsent and tcmTcf for websites as well as
Transcend_Consent_Data and IABTCF_TCString for mobile apps. They may also be
stored in a cookie called tcm."* Replacing it means no TCF banner, no
`__tcfapi` and no `tcmTcf`, which leaves a TCF vendor with no consent signal
rather than a fabricated one - the same reason a TC string is not invented
anywhere here. Leaving it alone instead would put their real TCF modal back in
front of the visitor, which is what the resource exists to avoid. For a tenant
where that trade is the wrong way round, add
`@@||transcend-cdn.com/cm*/*/tcf/ui.js$script`; an `@@` exception beats a plain
`$redirect`.

**One store is not the resource's business, and reads like a failure.**
`tcmQuarantine` holds the requests and cookies airgap intercepted, so it can
replay them if consent is later granted, and the engine writes it. An empty
`{"requests":[],"cookies":[]}` says nothing about whether a refusal took: the
feature is off unless the tenant sets `quarantineSyncBudget`, because `ss()`
attaches the block only where that is non-zero, and the Informa tenant sets
neither it nor `quarantineSize`. What does say so is the tenant's own matcher
table - 66 host-to-purpose entries on that tenant - so refusing Advertising and
Analytics there takes `securepubads.g.doubleclick.net/tag/js/gpt.js` and
`clarity.ms` out of the network log. Both confirmed gone in a browser, which is
the only way that question gets answered; the consent record only ever shows
that a refusal was written.

Worth knowing before reading breakage as a bug: that same table maps
`https://www.routledge.com/ajax/*` and `hubspot.*` to **Functional**, so a
blanket refusal has airgap block some of the site's own endpoints. That is the
tenant's mapping, not the stub's doing.

**And the bundle need not be on their CDN at all.** airgap takes the UI from
`loadOptions.ui`, so a tenant can point that anywhere: Mayo Clinic's airgap
config names the usual `/cm/<id>/ui.js`, yet the page overrides it and serves
the banner from `assets.mayoclinic.org`, which no `transcend-cdn.com` rule can
reach. It needs no rule of its own: Mayo Clinic is on the scriptlet line, and
for any other site that does the same, the scriptlet form needs no url:

```
example.com##+js(transcend-reject)
```

It works in either position. Served in place of the banner it runs with airgap
already ready. Injected as a scriptlet it runs at `document_start`, before
`airgap.js` - the first script on the page - has executed, and installs their
own stub shape, `{ readyQueue, ready }`, which `airgap.js` spreads over its own
definition, so the callback queued there is one it drains.

### Do not catch the engine in the rule

Reported from the field as *nothing happens, and no cookie is set*:

```
||transcend-cdn.com^$script,redirect-rule=transcend-reject.js
```

Two separate faults in one line:

1. **`^$script` matches every script on their CDN**, `airgap.js` included, so
   the engine is replaced by the banner's stub. Nothing then records a refusal,
   because this queues on airgap and airgap never arrives - and nothing
   enforces one either, because airgap is the half that does the blocking.
2. **`redirect-rule=` only fires where another filter blocks the request.** On
   its own it does nothing at all and their real `ui.js` loads as usual. The
   rules here use `redirect=`, which blocks and serves in one.

Neither fault needs that exact line. Two more shapes reported, both using
`redirect=` so the second fault does not apply - and both still losing the
engine to the first:

```
||transcend-cdn.com/*/airgap.js$script,redirect=transcend-reject.js
||transcend-cdn.com/cm/$script,redirect=transcend-reject.js
```

The first names the engine outright. The second catches everything under
`/cm/`, the engine among it. Either way `ui.js` is then never requested at
all - airgap is what requests it - so the rule that was wanted could not fire
even if it were alongside.

What the difference looks like, measured on the Informa tenant across two
loads of the same page:

| | engine replaced | banner replaced |
| --- | --- | --- |
| the line | `refused=Advertising,Analytics,BrowserCookies,EnrichmentConsent,Functional,SaleOfInfo via=cookie+storage, no engine` | `refused=Advertising,Analytics,Functional,SaleOfInfo via=setConsent` |
| purposes | the stand-in list, two of them names this tenant does not declare | the tenant's own four, `GcmAdvanced` left at `"Auto"` as theirs leaves it |
| `updated` | `false`, written by this | `true`, computed by airgap |
| `gpt.js`, `clarity.ms` | still loading | gone from the network log |

The second column is byte-identical to a real click-through refusal on that
tenant in everything but `prompted`, which theirs omits because that visitor
reached the modal themselves rather than being prompted.

So the engine wants leaving strictly alone: not redirected, and not blocked
either.

Either fault used to be silent, because everything this does hangs off
`airgap.ready()`. It now says so, a second after `load`:

```
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no engine
```

And where their engine *is* in the page but never becomes ready - blocked by
another list, or throwing on something - the purposes are still knowable. The
hand-written head of `airgap.js` runs before the engine it carries and puts
them on the object it merges:

```js
self.airgap = Object.assign({ readyQueue: [], ready(c) {...}, purposes: {
    useDefault: false,
    types: { Functional: { essential: false, configurable: true, ... }, ... },
} }, self.airgap);
```

so the refusal goes to their cookie for the next page to read, naming every
purpose that is theirs to move:

```
[consent-rr] transcend-reject 1.3.1 refused=Functional,SaleOfInfo,Advertising,Marketing,Sales,Analytics via=cookie, no engine
```

Which ones those are is read off their own boot rather than judged -
`T.configurable && !T.essential`, the same pair their writer enforces on the
way in - so a tenant's non-configurable purpose is left alone, as theirs
leaves it.

### Nothing it reads off their objects may abort it

By the time the engine has booted, `airgap` is their own API object behind
their realm protection, and a read of a key it does not hold can throw. Every
read here is from inside their `ready()` callback, which is wrapped in a catch
of its own - so one unguarded read used to take the whole refusal with it and
say nothing at all. Measured against an object that throws on an unknown key:
`setConsent` went from called to never called, and the line said `via=no
engine` while their engine was sitting right there.

So each option is read on its own, in its own `try`, and the watchdog tells
the two faults apart:

```
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no engine   their airgap never arrived
[consent-rr] transcend-reject 1.3.1 refused=(none) via=no record   it arrived, nothing was recorded
```

With `requireAuth` unreadable there is nothing saying `null` will be taken, so
it waits for their trusted `load` event instead of giving up - the same path
as a tenant that requires auth.

### Where their record actually lives

**`localStorage['tcmConsent']` always; the `tcm` cookie only sometimes.** Off
their own persister:

```js
Hn = "tcm" + (Mt ? "MP" : "") + "Consent"   // the localStorage key
Ar = Mt ? ed + "-" + Mt : ed                // the cookie name, ed = "tcm"
qa = Lv || RR && <the sites entry matching this host>
Ai = xR !== "private-only";  Wv = Ai && xR !== "private"
Zr = C && qa && Wv
...
mt[Hn] = Mt && o || r;                      // always
if ( Zr ) { ...; mu(i) }                    // the cookie, conditionally
```

with `{ site: Lv, sites: RR, localSync: xR, partition: Mt }` off their
`loadOptions`. So a tenant that configures neither `site` nor a `sites` entry
matching the host it is on - or sets `localSync` to `private` - **never writes
a `tcm` cookie at all**, and keeps the record in `localStorage.tcmConsent`.
Airtable's does configure it (`sites: "airtable.com transcend.io ..."`), which
is why a `tcm` cookie shows up there.

Reported from the field as *not seeing the `tcm` cookie*, with
`localStorage.tcmConsent` present: that is the refusal recorded and enforced,
on a tenant whose config has the cookie off. Their own log says which store it
read from, where the tenant has logging up:

```
Consent read from localStorage[tcmConsent]
Consent read from cookie (tcm)
```

and `airgap.loadOptions.site`, `.sites` and `.localSync` in the console say
whether a cookie was ever going to be written.

Since the cookie can be the store nobody reads, the fallback writes **both** -
and where `localSync` is `private-only` it writes storage alone, because the
cookie read is behind that same flag:

```
[consent-rr] transcend-reject 1.3.1 refused=... via=cookie+storage
[consent-rr] transcend-reject 1.3.1 refused=... via=storage
```

A partitioned tenant gets their partitioned shapes: the record under its
partition key inside `tcmMPConsent`, merged into whatever other partitions are
there, and the cookie named `tcm-<partition>`.

### On their object (1.5.5)

`airgap.consentRR` answers in one expression what the line says:

```
airgap.consentRR   // { mode: "reject", version: "1.5.5", via: "load" }
```

Their engine boots into an object of its own and installs it over the one
their prelude made, so a marker left only on the prelude's is gone once it
has booted. Up to 1.5.4 that also broke the second-copy guard: on a site with
both installs - the scriptlet line, and a redirect rule that answers the
engine's request for `ui.js` - the redirect found no marker and ran again, for
two refusals and two lines. The marker is now carried over to their object as
their engine drains its queue, which is before it asks for its banner, and
before a tamper-resistant tenant freezes the object.

### Reading their cookie afterwards

A purpose may still say `"Auto"` in `tcm` once this has run, and that is not
the refusal failing. Four genuine records off four tenants show it:

| purposes | updated |
| --- | --- |
| `SaleOfInfo,Analytics,Functional,Advertising` all `false` | `true` |
| `GcmAdvanced:"Auto"`, four others `false` | `true` |
| seven `false`, including a non-configurable `EnrichmentConsent` | `false` |
| `AlwaysBlock:"Auto"`, four others `false` | `true` |
| `Functional:"Auto"`, five others `false`, two names new to this list | `true` |

Every purpose is asked to go off; their own writer applies a value only where
that purpose is `configurable`, so one their tenant does not hold configurable
keeps whatever its default resolved to. **Which purpose that is, is the
tenant's choice, not a class of purpose** - the fifth record leaves
`Functional` at `"Auto"`, and `Functional` is configurable on other tenants. `confirmed: true` is the field their
engine gates the prompt on - its boot takes the stored record as the answer
where that is set and the record has not expired - and `updated` is neither a
gate nor constant in their own records.

### Deliberate gaps

- **Injected after the page has loaded**, that trusted event has been and gone,
  and the refusal goes to their `tcm` cookie instead - read on the next page
  rather than this one. The console line says which way it went:
  `via=setConsent`, `via=load` or `via=cookie`. That record is the one their own
  banner writes: a genuine cookie from Indiegogo, one of the eight, taken with
  none of this in play, carries the same fields with the same values for a full
  refusal - in the same key order, because both build it from that tenant's own
  purpose list - bar `updated`, which says the decision replaced an earlier one,
  is `false` for a first record, and which airgap coerces and reports rather
  than enforces. A test holds ours against it.
- **A site with a consent UI of its own** - Costco builds one on airgap rather
  than using `ui.js` - reads the same refusal, so it has nothing to prompt for,
  but it may ask before airgap has got as far as fetching `ui.js`. The scriptlet
  form records the refusal before anything renders; `filters/transcend.txt` has
  the lines.
- **`airgap.js` is deliberately left alone**, and a test asserts the filter list
  never names it. Replacing the engine would drop its blocking and mean
  reimplementing the API it exposes.

## Didomi

```
||sdk.privacy-center.org/*/loader.js$script,redirect=didomi-reject.js
||sdk.privacy-center.org/sdk/*/modern/sdk.*.js$script,redirect=noopjs
||sdk.privacy-center.org/sdk/*/modern/ui-web-*.js$script,redirect=noopjs
```

**The loader is the whole CMP.** Its first line sets
`window.didomiVendorListCore` - the IAB vendor list, inlined - and it carries
the tenant's configuration and fetches both the SDK and the UI bundle. Replace
it and neither of the others is asked for; the two `noopjs` rules are for a
tenant that references them directly.

Their record, from the function in their SDK that builds a fresh one:

```js
{ user_id, created, updated,
  vendors:     { enabled: [], disabled: [] },
  purposes:    { enabled: [], disabled: [] },
  vendors_li:  { enabled: [], disabled: [] },
  purposes_li: { enabled: [], disabled: [] },
  version: null }
```

base64 in a `didomi_token` cookie **and** in localStorage under the same name,
because their `setTokenToStorages` writes both - or under the name a page's
`didomiConfig.cookies.didomiTokenCookieName` gives, which theirs takes too. An
empty `enabled` *is* the refusal.

**Writing the record is not the end of their path**, which is the mistake this
repo has made before. After storing the token their own code emits, in order:

```
internal.consent.updated
internal.consent.changed
consent.changed   { consentToken, fromEUConsent, action }
```

Those come from their `sendEvents()`, which runs on a decision and nothing
else, so they go out on the visit where the answer is new - no token, or one
that said the opposite - and not on every load: a page that reloads on
`consent.changed` would otherwise reload for ever. A returning visitor's page
hears only that the SDK is ready, as with theirs.

Both of their queues have to be drained and then kept working -
`didomiOnReady` (plain functions) and `didomiEventListeners`
(`{ event, listener }`). A page that pushes to either after the SDK would have
loaded is a page still waiting, so each is replaced with a pushable that
answers immediately.

It also publishes `didomiState`, with their own twenty field names, and pushes
it into the data layer the way their tag-manager integration does: under
`didomi-consent` and then `didomi-ready` as it comes up, and under
`didomi-consent` and `didomi-consent-changed` where the decision is new. A
container's triggers wait on those event names. `didomiPurposesConsent` is the
field sites gate their players on - the `OptanonActiveGroups` of this CMP.

`isConsentRequired()` answers yes, as theirs does wherever a regulation
applies - a page reading no would load every vendor it has - while
`shouldConsentBeCollected()` answers no, because the answer is already in.

**Their public surface, measured on their SDK** (1.0.4). Their SDK was booted
in a page with a tenant's own configuration - marmiton.org's loader - and
driven through their own refusal and acceptance. Three things came of it:

- `getCurrentUserStatus()` is not `getUserStatus()` under another name. Theirs
  keys purposes and vendors by id - `{cookies: {id: "cookies", enabled: false}}`
  - beside `regulation: "gdpr"`. This returned the other shape, so a page
  reading `.purposes.cookies.enabled`, their documented way, threw.
- Their `window.Didomi` carries 97 members; their API reference documents
  about thirty. Of those, `shouldUserStatusBeCollected` and
  `isUserStatusPartial` (false), `getExperiment` (null),
  `addVendorStatusListener` (-1, as theirs for a vendor it does not know),
  `setUser` and `clearUser` were missing here, so a page calling one threw;
  they now answer as theirs does. The undocumented rest is left out, and so
  are the documented numeric-id lookups, `openCurrentUserStatusTransaction`,
  `syncUser` and `getRemoteConsentsFromAPI`, which no page seen calls.
- **No DOM event.** Earlier versions fired `didomi-ready` at the window as
  theirs; their SDK and loader dispatch none. `didomi-ready` is only a type
  their tag-manager integrations pass, and it goes to the data layer as above.

**An accept resource is possible here, which is not true of every CMP.**
Didomi's purpose ids are a fixed vocabulary - `cookies`,
`create_ads_profile`, `select_personalized_ads`, `measure_ad_performance` and
the rest - rather than per-tenant strings, so granting them needs no knowledge
of the tenant. OneTrust's category ids have to be harvested from the page's
own parked nodes; these do not. A tenant's own additions are read from
`didomiConfig.app.customPurposes`, the only place they can be known from.

**IAB TCF wherever no other CMP has it up.** A tenant with IAB vendors
serves Didomi's snippet, which puts up the standard `__tcfapi` stub before
their loader and queues every call into `__tcfapiBuffer`; with the loader
replaced nothing would ever replay that queue, and every ad tag waits. So the
resource answers in place of that stub, drains the buffer, and stores the TC
string as theirs does - `euconsent-v2`, or `cookies.iabCookieName` - with
`getUserStatus().consent_string`, `didomiState.didomiIABConsent` and
`getTCFVersion()` reporting it. Reject refuses consent and legitimate interest
both, as the token beside it does; accept grants. cmpId 7, theirs - or a
tenant's own `vendors.iab.cmpId`, where the page's `didomiConfig` has one.

Their stub's buffer labels its fields by position rather than meaning, so a
page's `__tcfapi('removeEventListener', 2, cb, id)` is parked as
`{ parameter: 2, version: id }` while a call their listener forwarded is
parked as named. Their SDK tells the two apart by whether the callback
mentions `postMessage`, and so does this.

A page with no `__tcfapi` at all is answered the same way (since didomi
1.0.6). Until then no stub meant no TCF, on the reading that such a
tenant has no IAB vendors - and opodo.co.uk disproved it: eDreams ODIGEO's own
bundle injects the loader of a tenant listing 28 IAB vendors with no stub
before it, and their SDK puts `__tcfapi` up itself. There TCF vendors found
no CMP at all, where theirs answers a refusal, and their bundle - which takes
an `euconsent-v2` cookie as the sign a decision exists - never told its own
listeners about one on a return visit. A refusal where nothing asked tells a
vendor nothing it would act on. A `__tcfapi` that is not their stub belongs
to another CMP and is left alone.
No `addtl_consent` either way - theirs writes one only where Google's list is
switched on, which is in the loader this replaces.

## Usercentrics

```
||cmp.usercentrics.eu/ui/loader.js$script,redirect=usercentrics-reject.js
||app.usercentrics.eu/browser-ui/*/loader.js$script,redirect=usercentrics-reject.js
```

**Replace the CMP, not the blocker.** Usercentrics also ships in two halves,
and they come from different hosts: `loader.js` off
`web.<region>.cmp.usercentrics.eu` is the CMP, which reads its configuration
off its own script tag and fetches the SDK, a legislation-specific controller
and the banner - around 450 kB across four files. `uc-block.bundle.js` off
`privacy-proxy.usercentrics.eu` is the blocker, and it carries a list of some
111 providers with the patterns that match their scripts, iframes, images and
embeds.

What makes this work is where the blocker gets its answer. Not from the CMP -
out of storage:

```js
getCMPv3Settings() {                       // uc-block.bundle.js
    const i = JSON.parse(localStorage.getItem('ucData'));
    return i?.consent?.services ?? {};
}
```

and its own rule is that `disabledProviders` is every provider **not** in its
whitelist, where the whitelist holds the ids that have consent. So a service it
was never told about stays blocked, and a refusal does not have to name the
tenant's services to be complete. Their own deny-all record agrees: the
`ucString` a denied visitor carries decompresses to `"status":"ALL_DENIED"`
with `"serviceIds":[]`.

Booted against the real bundle, that leaves 89 script patterns and 86 iframe
patterns disabled, nothing whitelisted, and the record their blocker reads
written by this instead of by them.

**A returning visitor is the case an empty record cannot carry**, and it is
worth the extra work. The blocker builds its whitelist at construction from
whatever is already in storage, and its `setItem` hook only visits the ids
present in the value written over it - so an empty map says nothing about the
two services that visitor had accepted and they stay consented. The ids are in
that old record, so each one is named with `consent: false`, which is what
their own deny-all writes too. Both shapes are read: `ucData` for a v3 page and
`uc_settings`, their v2 key, because the blocker falls back to its v2 branch
whenever it cannot see a loader tag - which is what a scriptlet injection looks
like. No v2 record is invented where the page has none.

**What their own deny-all leaves on stays on.** Their deny keeps the tenant's
essential services consented - a captured v3 deny kept six, among them a
payment CDN, Cloudflare, Google Fonts and the CMP itself - so refusing those
would refuse more than the visitor's own Deny, and take checkout with it. Which
services are essential is the tenant's own setting, which this never fetches,
so it is read off the record:

- v3: a `ucData` record their deny-all wrote, with `updatedBy:
  "onDenyAllServices"`. What is still consented in it survived the deny.
- v2, since usercentrics 1.9.17: a `uc_settings` service still on with an
  `onDenyAllServices` entry, on, in its history. browser-ui 3.116.0's
  `denyAllServices` skips `isEssential` and adds an entry to every service, so
  that entry marks one their deny kept - an accept since does not undo it. A
  service that is off now stays off. v2's CCPA opt-out writes the same action
  through the same function, and reads the same. Until 1.9.17 a v2 record was read by name
  alone, and a tenant's essential payment or map service was refused.
- Otherwise, for a visitor who accepted, where everything is on and says
  nothing, only the name is left: their CMP itself, Google Fonts, Cloudflare
  and anything named a CDN.

Only the status is written; the history is kept, so the next visit reads the
same.

**The tags a site parks for them are freed by the same decision**, since
usercentrics 1.9.23. Their direct implementation has a site park each tag as
`<script type="text/plain" data-usercentrics="Service Name">`, and their CMP
swaps in a live copy once that service is consented: v3 after
`DOMContentLoaded`, by name or by a `~|UC|~` list of ids that must all be on,
and v2 on every save. Until 1.9.23 nothing freed them, so under accept a
direct-implementation site's analytics, maps and embeds never ran. Now, once
the page is parsed:

- accept frees every one;
- reject frees only what its record keeps on - what their deny-all kept, a
  name the record carries that is taken for essential, a service the visitor
  clicked on in their blocker's placeholder - and nothing the record does not
  name, as `getServicesBaseInfo()` and their blocker read the same record. A
  first visit names nothing but reCAPTCHA, and frees only a captcha - see
  below.

**A captcha is never refused**, since usercentrics 1.9.24, under either
resource. A form cannot be sent without one, and nothing would put it back:

- their blocker blocks reCAPTCHA, by template id `Hko_qNsui-Q`, unless the
  record says it is consented, and until then cancels every click on a
  `.g-recaptcha[data-sitekey]` button - which is how an invisible reCAPTCHA's
  submit button is built - with an alert asking for consent. Until 1.9.24
  that broke a protected form on every first visit, under accept too, since a
  first visit's record named nothing for the blocker to let go. So both
  records now always carry `Hko_qNsui-Q`, on, and the blocker whitelists it
  from the start; nothing else it blocks changes.
- a service the record names whose name reads as a captcha - `captcha` or
  `turnstile`, any case: reCAPTCHA, hCaptcha, Cloudflare Turnstile, Friendly
  Captcha - is written on, over their own deny too, where a tenant marked it
  non-essential.
- a parked tag whose name reads so is freed even where no record names it.
- v3's own autoblocker, `modules/autoblocker.js`, holds what its configuration
  lists until every one of that entry's service ids is consented - the
  tenant's own ids, and a tenant's reCAPTCHA need not be `Hko_qNsui-Q`: the
  one captured runs it as `2wopwegpKV4eJV`. Since 1.9.25, once its
  configuration is in (watched for ten seconds), an entry whose `src` is a
  captcha has its ids turned on in the record, the autoblocker is told as
  their own `UC_CONSENT` handler tells it, and the scripts it held are let
  go - proved in Chrome against their own autoblocker, where 1.9.24 left a
  tenant-id reCAPTCHA and hCaptcha held under reject. Not an entry sharing an
  id with any other script's entry, which would let that script go too: such
  a captcha stays held. An inline entry, with no `src`, is the captcha's own
  setup as often as not and does not count against it. Since 1.9.26 a script
  it held goes back in with the type it took off, as its own release puts it
  back, so a captcha loaded as `type="module"` stays a module.

So the record, `getServicesBaseInfo()`, `consent_status` and the details on
`UC_CONSENT` name reCAPTCHA as consented on every visit, and a visitor coming
from 1.9.23 or earlier hears `UC_CONSENT_CHANGED` once for it.

The copy keeps the tag's attributes and runs as `text/javascript`. It takes
the page's CSP nonce where theirs finds it - their loader tag, then
`ucCmpConfig.nonce`, in their form - and the tag's own only failing that: a
parked tag is inert text and usually carries none, so under a nonce CSP the
copy would otherwise be blocked.
A tag parked after that is freed when the page calls
`UC_UI.enableScriptsForServicesWithConsent()` or, since 1.9.25, v3's
`__ucCmp.refreshScripts()`, or on the next save, as theirs.

It works in either position. Served in place of `loader.js` it runs after the
blocker, and the write tells it. Injected as a scriptlet it runs first, and the
blocker reads the refusal at construction instead.

**Both generations are covered**, because they keep the record in different
places and both are still deployed. v3 is `web.<region>.cmp.usercentrics.eu`,
`ucData`, and `__ucCmp` with `UC_UI` beside it. v2 is
`app.usercentrics.eu/browser-ui/<version>/` - 3.108.0 and 3.64.0 sampled, and
their contract is the same bar one unused key - `uc_settings`
in the shape its own `mapSettings` builds, and `UC_UI` as the whole API, 31
methods of it, with no `__ucCmp` and no `UC_CMP_API_READY`:

```js
mapSettings(t, n) {                        // index.module.js, v2
    return { controllerId: t.controllerId, id: t.id, language: t.selectedLanguage,
             services: mapServices(n), version: t.version };
}
```

**`UC_UI.getSettingsCore()` answers v2's settings core** (1.9.12): their core
class field for field (1.9.13) - its lists empty, so v2 code that walks one does
not throw - and one object, as theirs is. Theirs answers
`settingsV2.core` on v2, and only their v3 compatibility layer answers
`undefined` - so only a page plainly on v3 is told `undefined` here, checked
when asked, since a scriptlet at document_start cannot see the loader yet.
Code written for v2 reads it at once: the Usercentrics Unity SDK's WebGL bridge
does `getSettingsCore()["id"]`, `["isTcfEnabled"]` and `["isCcpaEnabled"]`, and
the throw there stalled a game's load at 16% until 1.9.12. `isTcfEnabled` is
whether the IAB layer went in, and `isCcpaEnabled` whether US Privacy did
(since 1.9.16; before, CCPA was never on).

The generation is read off the script the page loads the CMP from, and the
record that generation's blocker reads is the one written - so a v2 page is not
handed a v3 API it would not otherwise have. Where there is no such script,
because this was injected rather than served, both records go in: the blocker
picks its branch off the DOM, and with no tag at all that is the v2 branch.
Booted against the real bundle on a v2 page, that is again nothing whitelisted
and 89 script patterns left disabled.

Their v2 gtag push is the same `window.dataLayer.push(arguments)`, and v2
touches no cookie at all - `document.cookie` appears nowhere in its 464 kB.

**Their SDK announces the decision on every load, not only when it is made.**
Its `applyConsents` runs at start-up with the stored decision and dispatches
`UC_CONSENT` with what `getConsentDetails()` answers, and pushes
`{ event: 'consent_status', action, type, ucCategory, <service name>: true|false }`
into the data layer - the object Usercentrics' own GTM setup has its triggers
wait on. Both go out here too, after the consent-mode update and before
`UC_UI_INITIALIZED`, from the record written; a plainly v2 page is left its own
events and gets only the push. A tenant can also name window events of its
own, sent beside `UC_CONSENT`, but those names are in the settings this never
fetches, so none is guessed.

**`UC_CONSENT_CHANGED` follows it where the decision is new.** Their
`applyConsents` compares the stored consent's hash - a hash of when it was
decided - with the one in hand, saves where they differ, and then dispatches
`UC_CONSENT_CHANGED` with the same details. So a first visit gets it, and so
does a visitor who had decided otherwise; a returning refusal does not. Here a
decision is new where there is no record, the record's `updatedBy` is another
kind of decision, or any service in it is consented the other way - a record
that differs only in its language is the same decision. Since usercentrics
1.9.14.

**Their events wait for the page, as theirs do.** Everything theirs
dispatches with the decision - `UC_GCM_UPDATE`, `UC_UET_UPDATE`,
`UC_CLARITY_UPDATE`, `UC_CONSENT`, `UC_CONSENT_CHANGED`, out of v3's
`applyConsents` or v2's own data-layer pass - and `UC_UI_INITIALIZED` after them
goes out only once their settings have come down, a network round trip after
their loader runs. Served locally, this can run while the page is
still parsing, and until usercentrics 1.9.14 fired them there and then: a
listener in a later script heard none of them. They now go out a task after
the document is parsed, so a listener in the body, or one added in the page's
own ready handler, is in time. The pushes into `dataLayer`, `uetq` and
`clarity` are not deferred - a queue is read whenever its reader arrives - and
neither is `UC_CMP_API_READY`, which their loader fires the moment it runs.
Where a scriptlet run is followed by the redirect, only the redirect
announces, so nothing is heard twice.

`UC_UI` and `isInitialized()` wait with them. Their `UC_UI` does not exist
until their CMP is up - v3's loader creates it just before `UC_UI_INITIALIZED`
- and the `__ucCmp` their loader puts there first answers `isInitialized()`
only then: a page that sees either knows the event has gone. So `UC_UI` goes
up, and `__ucCmp.isInitialized()` resolves, only as that event goes out, and
`UC_UI.isInitialized()` is true whenever there is a `UC_UI` to ask. Answering
true from the start had a page that listens and also checks run its setup
twice; until usercentrics 1.9.22 `UC_UI` was there from the start, so a page
that listens and also checks only whether `UC_UI` exists still did. A page
that reads `UC_UI` before the event finds nothing, as it would with theirs.
Where their own CMP still runs - the scriptlet alone, on a page whose loader is
not redirected - and its `UC_UI` is up first, theirs is left in place.

**A page that drives consent mode itself is left to it, where this grants.**
`window.ucSkipGtagUpdates = "true"` makes theirs skip the whole consent-mode
step - the update, `ads_data_redaction` and `UC_GCM_UPDATE` - in both
controllers and in their early push from the stored snapshot. The accept
resource honours it, the string `"true"` exactly as theirs reads it; the
decision still goes out as `consent_status`. The reject resource still pushes
its update, because a denial is never weaker than whatever the page does
itself. A scriptlet run at document_start comes before the page could set the
flag. Since usercentrics 1.9.14. The flag is v3's alone - browser-ui 3.116.0
never reads it - so since 1.9.15 a plainly v2 page is granted as v2 grants.

**v2 says two more things on every load, and since 1.9.15 they are said here.**
Read off browser-ui 3.116.0, its data-layer pass - which runs with the stored
decision on load, not only when one is made - does more than `consent_status`:

- it dispatches `UC_SDK_EVENT`, a window event it always adds to the tenant's
  configured names, with the same `consent_status` object as its detail. It
  goes out with the other events, a task after the parse, wherever the page is
  not plainly v3.
- on an explicit decision it pushes `{ event: "<service name> EXPLICIT_DENY" }`
  for each service refused, right after `consent_status` - unless the tag
  carries `data-block-data-layer-push`, which stops that push and no other. A
  first visit names no service but reCAPTCHA, which is on, and pushes none;
  under the accept resource none is refused. A redirect that finds the scriptlet's `consent_status` still in
  the layer pushes neither again.
- the scriptlet runs before the tag exists, so it cannot tell v3 or see
  `data-block-data-layer-push`, and pushes the denials anyway. Since
  usercentrics 1.9.21, a redirect that then sees a v3 tag, or that switch,
  takes the scriptlet's own denial entries back out of the layer, leaving any
  the page pushed itself. Until then a v3 page reached by both kept them.

Its `developer_id.dOThhZD` - Usercentrics' own Google partner id - is left out,
as CookieYes's is.

**A third flavour is a library rather than a loader.** Their browser-sdk -
`app.usercentrics.eu/browser-sdk/<version>/bundle.js`, 4.53.0 sampled - is UMD
with a global `UC_SDK` and no banner of its own: the site calls it and builds
its own UI. There is nothing to stand in for, so it is not replaced, and no
rule names it. What makes a refusal hold there is that it is recorded the way
their own code records one:

```js
setUserActionPerformed(t) {                // browser-sdk, and v2
    localStorage.setItem('uc_user_interaction', JSON.stringify(t));
    if (t) localStorage.setItem('uc_interaction_type', 'user');
}
fetchUserActionPerformed() { return 'true' === localStorage.getItem('uc_user_interaction'); }
```

so both of those go in beside the record. **Answered, not accepted**: the
record beside them consents to nothing, and the SDK reading it leaves the
visitor alone rather than prompting again. It keeps the same `uc_settings` that
v2 does, so the blocker needs nothing else. The scriptlet form is what to use
on such a site - `example.com##+js(usercentrics-reject)` - since there is no
CMP script to redirect.

Its settings and template fetches are left alone too
(`api.usercentrics.eu/settings/<id>/latest/<lang>.json` and
`aggregator.service.usercentrics.eu/aggregate/<lang>?templates=...`): a
replaced CMP never asks for either, and a running SDK fares worse with them
broken than answered. That aggregate url is also where the service ids come
from, and they are global template ids pinned per tenant -
`HkocEodjb7@52.11.43` is Google Analytics, `H1Vl5NidjWX@40.18.46` their own
CMP.

**Their v3 autoblocker is left in place as well**, for the same reason:
`web.cmp.usercentrics.eu/modules/autoblocker.js`, on its own tag ahead of the
loader, is what enforces the refusal. It reads `ucData` as it starts, and
`UC_CONSENT` from the moment `UC_SETTINGS_ID_RESOLVED` names the settings -
which is when it fetches its configuration, and until then it holds every
script it caught. Their loader always fires that event; so does this, with the
settings id off the tag or, as their loader falls back to, off
`window.ucCmpGTMConfig`, and `sandbox` off `data-sandbox`. A ruleset tenant -
`data-ruleset-id`, which their loader resolves over the network - leaves no id
to name, and an autoblocker that never hears one polls every millisecond from
window load on and never lets those scripts go. There this releases it as its
own `data-disableapi` does: done waiting, with no configuration to fetch.
Where the scriptlet runs before the autoblocker exists, the release waits for
window `load`, not `DOMContentLoaded`: their snippet loads the loader `async`,
so the redirect that can name the settings may not have run by then, and a
release before it would cost the autoblocker its configuration. A tenant
configured through `ucCmpGTMConfig`, with no `usercentrics-cmp` tag, is caught
there too: the redirect stands aside for want of a tag, and GTM usually sets
the config after the scriptlet has run, so at load the scriptlet reads it
again. If it names the settings now and the autoblocker still waits, it is told
them in `UC_SETTINGS_ID_RESOLVED` - as their loader would, `sandbox: false`,
since only the tag carries that - and configures itself, blocking by the record
already written instead of letting everything go. A ruleset id alone cannot be
resolved here, and an autoblocker that did not take the settings is released as
before. Nothing of this has been seen on a GTM tenant in the field.

Its overlay over a blocked embed has an Accept button, which calls
`__ucCmp.updateServicesConsents([ { id, consent: true } ])` and
`saveConsents()` and waits for `UC_CONSENT`. That is honoured for the one
service, under the refusal and under accept alike - accept grants only what the
record names, which on a first visit is nothing - and only while the click is
live (`navigator.userActivation.isActive`): the record names it consented and
`UC_CONSENT` lets the embed go. A page calling the same functions without a
click changes nothing, and nothing is ever turned off through them.

**Their privacy-proxy blocker's placeholder works the same way, since
usercentrics 1.9.18.** Its Accept button calls `UC_UI.acceptService(id)` - and
on v3 then `__ucCmp.saveConsents()` - and lets the embed go once the record
says so. Until 1.9.18 `acceptService` did nothing here, so a visitor who
clicked to load a blocked video or map got nothing. Now `acceptService` and
`acceptServices` take a live click the way the overlay's calls do:

- that service, and no other, is consented in `ucData`, and in `uc_settings`
  where there is one, which is the record their blocker reads on a page with no
  v3 tag. So the embed goes on either generation, and the next visit reads it
  back from both.
- the data layer is told first, as their save tells it: `consent_status`, and
  on v2 `EXPLICIT_DENY` for each named service still refused. The overlay's
  save does the same now; before, neither pushed anything.
- then the page hears each generation's own event, as on load: `UC_CONSENT`
  where the page is not plainly v2, `UC_SDK_EVENT` where it is not plainly v3.
- a first visit works too: the service need not be in any record.
- with no live click nothing changes.

`uc_settings` follows the decision the two records share since then, rather
than service names alone, so the two never disagree about a service. On a page
carrying both, where `ucData` came from their accept-all rather than their
deny, that decision is by name, and a v2 service whose history shows their deny
kept it goes off in `uc_settings` too. Only a tenant moving from v2 to v3 has
both.

**v2 tells Microsoft too**, as of browser-ui 3.116.0, ahead of the
consent-mode update, and so does this on a v2 page. Both are decided by the
service ids in the decision, so a record naming none says nothing:

- **UET**, where the record names one of their six UET template ids:
  `uetq.push('consent', 'update', { ad_storage })` and `UC_UET_UPDATE`,
  `granted` only where every one of them is consented - unless the tag carries
  `data-disable-uet`, which v2 reads by presence, whatever its value (since
  usercentrics 1.9.19; before, only `"true"` counted, and accept granted UET
  on a tag that had turned it off).
- **Clarity**, where it names theirs, `jzMEq56vW`:
  `clarity('consentv2', { source: 151, ad_Storage, analytics_Storage })` and
  `UC_CLARITY_UPDATE`. Theirs also needs Clarity switched on in the tenant's
  settings, which this never fetches, so Clarity is only ever told a refusal:
  a grant theirs might not have sent is not sent.

UET is not given the same care, and may be told a grant theirs would not send:
the tenant switch is `enableMicrosoftUET`, and the one tenant's settings seen
(`api.usercentrics.eu/settings/<id>/latest/en.json`) had it `false`. That
tenant names no UET service, so it is told nothing here either; one that names
one and has the switch off gets `granted` under accept - which UET assumes
anyway unless told otherwise - and `denied` under the refusal.

v3 does it differently (`GdprCmpController` 4.37.0): its applyConsents sends
the consent-mode update first, then UET, Amazon's ACS (`amznConsent`) and
Clarity, each only where the tenant's settings switch it on. UET and ACS are
decided by flags on each service in those settings, which no record here
carries, so a v3 page is told neither. Clarity it tells `denied` unless their
Clarity service was explicitly consented, whether or not the tenant has it at
all - so under the refusal a v3 page gets that, after the consent-mode update:
`consentv2` to `window.clarity` where the page loaded it (v3 makes no queue of
its own) and `UC_CLARITY_UPDATE` either way, unless the page set
`ucCmpConfig.clarityConfig.disabled`. As on v2, never a grant.

### The IAB layer

A TCF tenant's `__tcfapi` comes from the SDK a redirect keeps out, so a page
waiting on one would get nothing. It is answered, with a refusal:

```
cmpId=5 cmpVersion=3 policy=5 isServiceSpecific=true
purposeConsents=0 purposeLegitimateInterests=0
vendorConsents=0 vendorLegitimateInterests=0 specialFeatureOptins=0
```

decoded there by `@iabtcf/core` in the tests rather than by this repo's reading
of the spec. Every vector is empty because **that is their own deny-all**:
`denyAllDisclosed()` calls `unsetAllVendorConsents`,
`unsetAllVendorLegitimateInterests`, and then unsets purpose consents and
purpose legitimate interests too. InMobi's refusal keeps legitimate interest
because InMobi's own default does; this one objects because theirs does.

`gdprApplies` is the one field that is not a refusal but a claim about the law,
and it says GDPR applies - a vendor told otherwise may process with no consent
at all. A mutation flipping it survived the first pass of tests, which is why
it has an assertion of its own now.

**The identity is the part a replaced CMP cannot know.** It is per tenant:
`tcf2.cmpId` and `tcf2.cmpVersion` come back from their settings API, and the
two tenants sampled read `318`/`1` and `null`/`null`. So where the visitor
already carries a `uc_tcf` string, the identity is read back out of it - cmpId,
cmpVersion, list version, publisher country, scope - and reused exactly. Where
there is none, their own fallback is used, `cmpId = tcf2.cmpId || 5` and
`cmpVersion = tcf2.cmpVersion || 3`, and the console says `iab=refused/default`
rather than `iab=refused`.

**Whether a tenant is TCF at all cannot be read either** - it comes back as
`framework: "TCF2"` - so the layer goes in on evidence the page carries: a
`uc_tcf` record from a previous visit, the `__tcfapi` stub a TCF publisher puts
there, or a `__tcfapiLocator` frame - or, on v2, `data-tcf-enabled` on their
tag. v2's loader puts the `__tcfapi` stub up itself where the tag carries that,
so a v2 publisher has no stub of its own, and until usercentrics 1.9.15 a first
visit there got no TCF answer at all. A tenant that is not TCF has none of them
and gets nothing added that their own CMP would not have had. Whatever the
page's stub had queued is answered on the way in, rather than left in a queue
nothing will read.

A framed vendor is answered through the `__tcfapiLocator` frame, put up where
the page has none, with the message relay every TCF layer here has. Their
`stub.js` matters both ways round: arriving first, its own relay answers and
this one stays quiet; arriving after, it finds the frame up and stands aside,
where without one it would take `__tcfapi` back into a queue nothing drains.
Injected as a scriptlet and as the redirect both, the second run takes over
the first one's listener rather than adding its own - two listeners answered
every framed call twice, on GPP as well - and the `consent_status` push is made
once, because a push stays in the layer and fires its triggers again. Once
where it is still there, that is: a page whose own head assigns the layer
between the two runs - `window.dataLayer = [ ... ]` - throws the scriptlet's
push away, so the redirect checks for its entry in the layer rather than
trusting that it was made, and pushes it again where it is gone. The
consent-mode update goes in on both runs: the redirect's lands where theirs
does, at their tag and after a site's own consent default, where the
scriptlet's went in before any page script.

The record goes in their own `uc_tcf`, `{ acString, tcString, timestamp,
vendors }`, with the AC string left empty rather than invented: it lists
Google's additional-consent vendors, a refusal consents to none of them, and
their own resurface check reads an empty one as nothing to compare.

**GPP carries the same refusal**, as `DBABMA~<tc string>` - section 2,
`tcfeuv2`, whose payload is that string. `@iabgpp/cmpapi` decodes what this
builds and the test compares its parse field for field against what callers
are handed, so a drift in either shows up. `supportedAPIs` is theirs verbatim,
per generation, even though neither list is what is carried: v2's API lists
`["2:tcfeuv2","5:tcfcav1","6:uspv1"]`, and v3's GPP model - WebSdk 4.37.0 -
lists `["7:usnat","13:usfl"]` for every tenant, TCF ones included (until
usercentrics 1.9.14 a v3 page got v2's list). The identity is the one the TCF layer resolved, because their own
`CmpApi` is built from the same pair:

```js
this.cmpId = tcf2.cmpId || 5;            // browser-sdk
this.cmpVersion = tcf2.cmpVersion || 3;
this.gppApi = new CmpApi(this.cmpId, this.cmpVersion);
```

GPP is a setting of its own on their side, `gppEnabled`, so it does **not**
follow TCF: it goes in on its own evidence, a `__gpp` stub or a `__gppLocator`
frame - or v2's `data-gpp-enabled` on their tag, for the same reason - and a page with the TCF stub alone gets the TCF layer only. Where there
is GPP evidence but no TC string there is no section to carry, so their stub is
left exactly as it was rather than replaced by one answering with an empty
string. A queued call on their stub is answered on the way in, and the locator
frame their own API creates is created here too. `getGPPData` is refused,
because it is not a command in GPP 1.1 and the reference implementation refuses
it.

**US Privacy goes in on evidence too, since usercentrics 1.9.16.** v2 puts
`__uspapi` up for a CCPA tenant, and v3's US controller for one still on CCPA
rather than GPP (browser-ui 3.116.0, UsCmpController 4.37.0). Whether a tenant
is CCPA is in settings this never fetches, so it goes in where the page shows
it: a string in their `uc_usprivacy` from a previous visit, in their form
`1[YN-]{3}`, a `__uspapi` stub of the page's own, or a `__uspapiLocator` frame.
v2's loader puts no stub up, so a v2 tenant's first visit carries none of them
and gets nothing, as before.

- `getUSPData` answers `{ version: 1, uspString }`, whatever the version asked,
  as v3's does. The string is theirs, `1` + notice + opt-out + LSPA: the
  opt-out is `Y` under reject and `N` under accept, and the notice and LSPA are
  kept from a stored string, or `-` with none. Any other command is refused.
- It goes back into `uc_usprivacy`, and `uc_ccpa` as their `setCcpaString`
  leaves it, `{ ccpaString, timestamp }` plus `isOptedOut: true` under reject.
- A queued call on the IAB stub (`__uspapi.a`) is answered on the way in.
- The `__uspapiLocator` frame goes up once there is a body, and framed calls
  are answered through it as theirs are, to any origin - once, where the
  page's stub brings its own relay, and once where this is injected twice.
- The console says `usp=refused`, `granted` or `off`, and `uspvia=` the
  evidence.

The IAB has retired US Privacy in favour of GPP, but some vendors still ask it.

### Deliberate gaps

- **The service names are only known where the visitor had accepted**, since
  that is the only place they appear. A first visit writes a map holding
  only reCAPTCHA, on, so a site driving a preference centre off
  `getServicesBaseInfo()` sees that one rather than a list of refusals.
  **Tealium is the common case of it.** Their Usercentrics v2 consent
  integration (`usercentrics-1.1.0`, in Tealium's docs) decides off that list
  and the settings id: `getSettingsCore().id` as its lookup key, and a service
  as a consented Tealium group by its `name`. Under `-reject` that is the
  refusal it should be - no groups, so no consent-gated tag fires; and a
  page naming only a ruleset reports an empty id, which Tealium takes as a
  mismatched vendor id and blocks every tag. Under **`-accept`** a returning
  visitor whose record names the services gets them all as consented groups,
  but a first visit gets reCAPTCHA alone - until 1.9.24 an empty list, which
  Tealium calls not well-formed and treats as an opt-out - so only a tag in a
  reCAPTCHA group fires, and none of the rest on a page `-accept` was meant to
  open. Closing it needs the site's services from their settings API, a
  request this never makes. Until 1.9.12 the lookup key threw instead -
  `getSettingsCore()` answered `undefined` on a v2 page.
- **No `ucString`.** That is their cross-domain record, lz-string-compressed,
  and it is what carries a decision to a sibling domain. It is not written:
  nothing on the page reads it once the CMP is replaced, and the sibling domain
  gets this resource too.
- **No US or Canadian GPP section.** Which one applies needs the jurisdiction
  their location lookup returns, and a replaced CMP never makes it. Section 2
  is carried, and `hasSection("usnat")` answers false rather than guessing.
- **The legacy CMP before v2 is not handled.** Its loader,
  `app.usercentrics.eu/latest/main.js`, is served again (it answered 404 with
  their marketing page in October 2026), and loads `latest/bundle.js`, its own
  banner. Its tag is `<script id="<settingsId>" src=".../latest/main.js">`; it
  defines `window.usercentrics` with `getConsents()`, keeps its decision in
  `localStorage` under `usercentrics`, `ucSettings` and `ucConsents`, frees
  parked tags itself and tells the privacy-proxy blocker through
  `uc.setStatus`. No filter here matches it and no record written here is one
  it reads, so a v1 site shows its own banner as if this were not installed.
  Building it would be close to a new resource, and waits on field evidence
  that v1 tags are still out there. Their blocker keeps a branch for it,
  guarded on `window.usercentrics` as of 3.3.22. While `main.js` was gone, a
  blocker of the time threw out of its own `setItem` hook on a page carrying
  the tag, which is why writes here are retried once; the retry costs nothing
  and stays.
- **No cross-domain record.** Their `cross-domain-bridge.html`, an iframe on
  their own origin, is how a decision reaches a sibling domain, and v3's
  lz-string `ucString` is what it carries. Neither is written: nothing on the
  page reads them once the CMP is replaced, and the sibling domain gets this
  resource too.

## PubTech CMP

```
||cmp.pubtech.ai/*/pubtech-cmp-*.js$script,redirect=pubtech-reject.js
```

One file is the whole CMP - the TCF API, the banner, the vendor lists it goes
on to fetch - and the tenant's configuration is inlined at the top of that very
file as `window.__pub_tech_cmp_config`. So replacing it takes the configuration
with it, which decides what a refusal can state.

Five tenants were read - 312, 466, 121, 356 and 188 - across both builds they
ship, the module one and the classic `pubtech-cmp-v2.js`. They differ in
configuration and agree on the identity, so it is hard-coded: **cmpId 352,
cmpVersion 6, vendor list 178, policy version 5**. `@iabtcf/core` decodes the
string in the tests and every vector in it is empty.

What the configuration took with it is recovered from the visitor instead of
guessed:

| | theirs | without it |
| --- | --- | --- |
| `publisherCountryCode` | `IT` on both tenants | read back out of an existing TC string, else `AA` |
| `publisherCookieVersion` | `3`, `3`, `6`, `22`, `3` across the five | read back out of an existing pcstring, else `0`, which is their own fallback |

Their publisher-cookie string is their own codec - the version, a `-`, then one
character each for feature, user-experience and measurement cookies, with `1`
enabled and `0` disabled - so a full refusal is `<version>-000` and
`technicalCookies`, which has no character, stays on as their necessary
category. The TC string goes in `euconsent-v2` and the additional-consent
string in `ac_euconsent-v2`, left empty in both the cookie and localStorage
because it lists the Google vendors a visitor consented to and this one
consented to none.

**The part worth getting right is their consent queue.** A page registers
callbacks by pushing onto `__pub_tech_cmp_on_consent_queue`, and their drainer
calls each one, records the arguments, then **replaces `push`** so a callback
registered later fires at once with those same arguments:

```js
r[e].latestArgs = n;                       // their lt()
r[e].push = async function(cb) { cb(...r[e].latestArgs); Array.prototype.push.call(r[e], cb) };
```

Page code gated on consent is waiting on exactly that, so it is reproduced
rather than left hanging - both that queue and the `__pre` one - along with
their two GTM events, pushed once the callbacks have run, as theirs are.

A callback gets their four arguments, in their shapes. The second is their
IAB TC model, and pages read it as theirs is read: gds.it's own callback opens
with `consentObject.purposeConsents.has(id)`. So every one of its eleven sets
is there and empty, with `has`, `forEach`, `size`, `maxId` and an iterator, as
the TC string beside it says. The fourth is their seven Google consent types,
`{ googleConsents: { adConsentGranted, ..., securityConsentGranted } }`, all
`false`. Before 1.0.6 the model was a plain object, `.has` threw, and nothing
after it in the page's callback ran.

### Deliberate gaps

- **No GPP.** Their bundle has no `__gpp` at all, so there is none to put back.
- **No publisher restrictions.** Their own string carries more here on a
  tenant with legitimate interest switched off, which is four of the five
  sampled: they unset the legitimate-interest vectors and then restrict
  purposes 2 and up to `REQUIRE_CONSENT`. This writes the empty vectors and
  not the restrictions - a vendor with neither consent nor legitimate interest
  has no basis either way, and a malformed restriction block would cost the
  whole string its parse. A test pins that choice.
- **Their module build is one of two.** `pubtech-cmp-v2-esm.js` is a module and
  `pubtech-cmp-v2.js` is not; tenant 188 serves the latter. A `data:` URI
  module script may be declined by the browser, and a user resource is served
  as one, so on a module tenant the scriptlet form is the reliable shape -
  `filters/pubtech.txt` says so. The classic build has no such question.
- **Their tag un-locker is not here.** Once the DOM is ready their bundle frees
  tags parked with the classes `_js_pt_activate` and `_js_pt_activate__inline`,
  each gated by `data-js-pt-purposes` or `data-js-pt-categories`. Level 1 is
  always granted, so a refusal still frees necessary tags, and a tag with
  neither attribute too. None of the six pages checked parks a tag that way,
  gds.it included, so it waits for one that does: it needs the document-start
  re-pass in `src/shared/lib/deferred.js`, which is not worth building blind.
- **No Google Consent Mode.** A tenant with `googleConsentModeWebTcfFlag` on -
  312 has it, 466 does not - gets `consent default` with all four types
  denied as their bundle boots, and `consent update` for `analytics_storage`
  on a decision. The flag was in the file this replaces, so whether to send
  them cannot be known; Google's tags still read the refusal from `__tcfapi`.
- **The asset host is left alone**: the vendor lists and the publisher-cookie
  declarations are fetched by the CMP this replaces, so nothing asks for them,
  and a rule for them would only break a banner on a page where their CMP is
  still running.

## Termly

```
||app.termly.io/resource-blocker/$script,redirect=termly-reject.js
||app.termly.io/embed.min.js$script,redirect=termly-reject.js
```

`embed.min.js` is their older install of the same bundle - banner, auto-blocker
and the same consent cache - which reads the website uuid off its own tag and
only warns that it is outdated, so it gets the same stand-in. Their policy
documents come from `embed-policy.min.js`, left alone.

One file is their whole CMP - the auto-blocker, the banner, the tenant
configuration and the visitor's geo, around 460 kB served per request, with the
website uuid in the path and the options in the query string (`autoBlock=on`,
and `masterConsentsOrigin` where a group of sites shares one consent). The rule
stops at the path so both forms match.

**The polarity was the thing to get right**, and their own constants read
backwards at first glance:

```js
OPT_IN:  { ...map(defaultValue=false), do_not_sell: false }   // essential only
OPT_OUT: { ...map(defaultValue=true),  do_not_sell: false }   // everything
map = ({defaultValue}) => values.map(c => [ c, c === ESSENTIAL || defaultValue ])
```

`consentAll()` sets **OPT_OUT**, and their `isAllDeclined()` is
`every(c => c === ESSENTIAL || !state[c])` - so `true` is consented, and their
`OPT_IN` is the refusal. That is what goes into
`localStorage.TERMLY_API_CACHE`, which is a namespaced cache,
`{ TERMLY_COOKIE_CONSENT: { createdAt, value } }`, merged rather than replaced
so the entries beside it and any `document_version_id` already recorded
survive. `do_not_sell` is set where theirs leaves it false: a visitor refusing
is refusing that too.

**The tags a site parked for them stay parked, bar the ones they never
block** - parked by hand, since their auto-blocker goes with their file (see
below). Their markup is `[data-categories]` elements with the real url in `data-src`
or `data-href` and scripts typed `text/plain`; releasing one clones the node,
puts the url back, retypes the script `text/javascript` and replaces the
original. This releases the elements whose categories include `essential` -
their filter is `some()`, so a tag marked `essential,analytics` goes in on that
path too - which is exactly what their own code does where the CMP is off for a
region and the visitor sends GPC.

**A captcha is released whatever it was parked under** (1.3.1). A site files a
tag by hand, and an hCaptcha or a Turnstile filed as `advertising` or
`unclassified` stayed parked under a refusal - a form nobody could send, with
no banner here to change it. A parked tag whose url - `data-src`,
`data-href`, or a `src` left in place with only the type changed - reads in its host or path
`captcha` or `turnstile`, any case, goes in as an essential one does: reCAPTCHA,
hCaptcha, Turnstile, MTCaptcha, Friendly Captcha. Its query is not read, so
`t.js?from=captcha` stays parked. Their own auto-blocker never blocks
`www.google.com/recaptcha/api` and files `recaptcha.net` as essential; that
list went with their file, so this is what stands in for it.

Google consent mode is derived rather than invented: their keys map to
categories (`ad_*` to advertising, `analytics_storage` to analytics,
`functionality_storage` and `personalization_storage` to performance,
`security_storage` to essential, `social_storage` and `unclassified_storage` to
their own), so this refusal produces their denied map exactly - everything
denied but `security_storage`. It goes out through their gtag, which is
`dataLayer.push(arguments)`, after their developer id and before the
`userPrefUpdate` and `Termly.consentSaveDone` events, and `window
.TERMLY_FORCE_DISABLE_GCM` is honoured.

Their two events - `consent` and `initialized` - are answered, including for
a listener that arrives late. Both pass `categories` as theirs does: the
**list** of consented names, `['essential']`, with the state object beside it
as `consentState`; `getUpdatedCookieWhitelistByTermly` gets the same list.
`initialized` carries their keys with the account and geo values left empty
rather than guessed.

They happen when theirs makes them happen, which is not at document_start:
their file waits for the document to be interactive, so a page has had its
whole head and body to define the hook or register a listener, and a handler
may read the body. At that moment `initialized` goes out, then `termlyConsent`
at the document - not bubbling, with `['essential']` as its detail - then
`onWidgetLoadComplete` at the window. `consent` and the hook follow a fetch of
the cookie list in theirs, so here a task later. A listener registered after
any of these is still answered, on the next microtask.

`window.displayPreferenceModal` is a no-op, so a "Consent Preferences" link
wired to it does not throw - there is no preference screen to open. A page's
own is kept. And `TERMLY_RESOURCE_BLOCKER_LOADED` is set: both their files
check it first and throw "already been loaded", so a copy of theirs that gets
past the filter - another path, a self-hosted file - stops there instead of
putting its banner over the refusal.

Their WordPress Consent API bridge goes too: `wp_consent_type` and
`wp_consent_type_defined` at the document, and `wp_set_consent` with their own
mapping - `functional` allowed, `statistics`, `statistics-anonymous`,
`preferences` and `marketing` denied. The type is `optin` rather than the
site's own, which is in the configuration this replaces: with `optin` a plugin
asking `wp_has_consent` is told no even before the calls. WordPress loads that
API in the footer, so the calls go in when it arrives, as for consentmanager.

### Deliberate gaps

- **No TC string.** A TCF tenant's `__tcfapi` comes from this same file, and
  where their CMP is off they leave behind a ping answering `cmpId 412`,
  `cmpVersion 1`, `cmpStatus "error"`, `cmpLoaded false` - preserving whatever
  `gdprApplies` the page's own stub had. That is what goes back, on evidence of
  a stub or a locator frame, rather than a string invented for a framework the
  tenant may not have enabled: a vendor reading an error has no consent to act
  on, which is the answer.
- **Their documents are left alone** - `embed-policy.min.js` and
  `/document/...` render a published policy or cookie list, which is content a
  visitor asked for rather than consent machinery.
- **Their auto-blocker goes with their file.** It is installed at runtime by
  the same bundle this replaces - a MutationObserver and overrides of
  `document.createElement` and `Image.prototype.src`, parking whatever matches
  their list of about 1,700 tracker hosts. So the tags that stay parked here
  are the ones a site parked by hand; a tracker their auto-blocker would have
  caught is left to the rest of uBlock Origin's lists, with consent mode
  denied.
- **GPC changes their side, not this one.** They read it: in a region where
  their CMP is disabled, a GPC visitor gets essentials released and denied
  consent-mode defaults, while one without gets everything released. This
  refuses either way.

## Ketch

```
||ketchcdn.com/web/*/config/*/boot.js$script,redirect=ketch-reject.js
||cdn.ketchjs.com/ketchtag/*/ketch-sdk.js$script,redirect=noopjs
```

**Replace the loader and the rest never arrives.** `boot.js` inlines the
property's configuration and a country-to-jurisdiction table, puts their
command queue on the page, and then fetches the SDK - 1.9 MB of it - which goes
on to fetch `config.json`, a geo lookup and the vendor list. Replacing the
loader means none of that is requested, so the second rule above only matters
where a property names the SDK directly.

**Their queue is the contract worth reproducing**, because page code waits on
it:

```js
window.semaphore = window.semaphore || [];              // boot.js
window.ketch = function() { window.semaphore.push(arguments) };
window.semaphore.unshift(["init", config]);
```

Their SDK shifts that `init` entry off, drains whatever the page queued behind
it, then replaces `semaphore.push` with its own router and sets
`semaphore.ketch` and `semaphore.loaded`. All of that happens here too, with
the router answering a refusal - including their argument convention, where
trailing functions are the resolve and reject callbacks, so
`ketch("getConsent", fn)` works. Which trailing functions are callbacks is
counted their way too, by how many arguments each command takes, read off
their class - `registerPlugin`'s plugin is an argument, not a callback, and a
lone function after `rejectAllConsent` is their reload flag - and `trigger` by
their own rule, up to its first function. The command names are theirs, read
off that router: `showConsent` and `showPreferences` rather than the longer
spellings their SDK object uses, and the emitter's own `on`, `once`, `off` and
`emit`. All fifty-three are routed since 1.4.5; before that fourteen were
dropped without a word - `showConsentGate`, `setSubscriptions`, `setProfile`,
`trigger` and the rest - and a page waiting on one of their callbacks waited
for ever. The ones that would show or store something resolve without doing
either. Each
answer is built fresh per call, because a page that mutated the object it was
handed would otherwise be mutating what every later caller reads. `getConsent()` answers the shape their own
`retrieveConsent()` returns when nothing is recorded:

```js
{ purposes: {}, vendors: [], googleVendors: [], vendorConsents: { tcf: {}, google: {} } }
```

**The purpose codes are what a replaced loader cannot know** - they arrive in
the `config.json` the SDK fetches. So the refusal is expressed where it does
not need them: the API answers nothing consented, and Google consent mode goes
out denied with their two data-layer events, `ketchPermitChanged` and
`switchbitPermitChanged`. The public record, `_ketch_consent_v1_` - base64 JSON
of `{ <code>: { status, canonicalPurposes } }`, in localStorage and a cookie -
is rewritten only where the visitor already has one, with every status flipped
to `denied` and their canonical purposes kept, since that record is the only
place those are visible. On a first visit nothing is written, which is their own
behaviour: `setPublicConsent()` returns without writing when the map comes out
empty.

### For a site that withholds content

```
||ketchcdn.com/web/*/config/*/boot.js$script,redirect=ketch-reject-unblock.js:10,domain=realtruck.com
```

`ketch-reject-unblock.js` is **reject's record with accept's page surface**,
the same trade as OneTrust's and Civic's: what is stored and what is sent are
the refusal, field for field, while the API tells the page every purpose is
consented **except the tracking ones**, so the content is released and what
the page gates on advertising or analytics is not. Whatever else the site had
withheld now runs, and uBlock Origin is what filters its requests.

Tracking is read the way Civic's unblock reads it, and from the best source on
hand. A returning visitor's record carries the canonical purposes their config
maps each code to, so that mapping decides: chipotle's `us_nonessential` maps
to analytics, advertising, data broking and marketing and reads off, forbes's
`functional` maps to product enhancement and personalization and reads on.
Where the record has none - a first visit, or a code mapped to nothing - the
code's own words decide: advertising, analytics, marketing, targeting,
tracking, sale, selling, sharing, data broking, non-essential and session
recording read off, as do every `tcf_purpose_` code and OneTrust's group ids
for performance and targeting, `C0002` and `C0004`, which properties migrated
from OneTrust carry - ticketmaster's do - and the usual names for an analytics
or profiling category: performance, measurement, statistics, profiling and
retargeting. Social media reads on: its embeds are content, as tarteaucitron's
unblock grants them too.

Only a key that starts with a letter or a digit is answered as a purpose, as
every code in those configs does. The keys frameworks probe an object with -
Vue's `__v_isRef`, React's `$$typeof`, Immutable's
`@@__IMMUTABLE_ITERABLE__@@` - read through to the object underneath, so Vue
does not take the answer for a ref, nor Immutable for one of its
collections. Everything else reads on, realtruck's
`optional` included. Across the configs of realtruck, forbes, chipotle and
accuweather, a first visit and a returning one get the same answer. A purpose
read wrongly as not tracking is granted, which is what every purpose was
before, so the trade is only ever narrower.

Their `acceptAllConsent` and `rejectAllConsent`, which a site's own buttons
call, resolve without recording anything or reloading the page, in either
mode. Their two arguments - whether to reload, and a flag - come before any
callback: `ketch("rejectAllConsent", false, false, done)`.

The site's own gate decides what has to be answered, and theirs reads a single
purpose code:

```js
window.ketch("on", "consent", e => { hasConsent = e?.purposes?.optional || false })
window.ketch("on", "userConsentUpdated", e => { c && !e?.purposes?.optional && location.reload() })
```

Two things follow. The code is the property's own, so the answer cannot be a
list of names prepared in advance - it answers **by key**, and a purpose it has
never heard of reads as consented unless it reads as tracking, while only the codes it actually knows stay
enumerable so stringifying the answer invents nothing. And `userConsentUpdated`
is never emitted: that second listener reloads the page when an update says the
purpose is off, which would be a reload for every page view. A test holds both
modes to firing `consent` once and that event never.

A code that is asked for is remembered, so a site that reads one and then
iterates - or spreads, or stringifies - finds it there rather than an empty
map. Before anything asks, the enumerable codes are only the ones the visitor's
own record carried; nothing is invented.

The names that are not purposes read through to the object underneath rather
than answering a consent value: `then`, because a truthy one makes an awaited answer hang,
`toJSON`, because it would break stringifying, the object's own methods, and
`__proto__`, which would otherwise hand back a boolean where a prototype
belongs. The same test governs `in`, so a caller checking for `Symbol.iterator`
is told no rather than being sent down an iterate path that throws.

### Deliberate gaps

- **IAB only where their own stubs show it.** Their SDK carries `__tcfapi`,
  `__gpp` and `__uspapi`, each switched on by a plugin in a property
  configuration a replaced loader never sees. TCF and GPP are the ones with
  evidence on the page: a property can load their stubs,
  `cdn.ketchjs.com/plugins/v1/tcf/stub.js` (forbes.com does) and
  `.../plugins/v1/gpp/stub.js`, which answer vendors from localStorage caches
  the SDK keeps - `_ketch_tcf_ping_v1_`, `_ketch_tcf_tcdata_v1_` and
  `_ketch_gpp_v1_`. Where a stub runs, before this or after it (one listener
  watches for their load events), a refusal takes its queue and its place,
  under their CMP id 340, and its caches are rewritten with it. GPP answers
  `usnat` opted out of everything, and the listeners their stub registered
  from the cache are told it. Elsewhere nothing is put on the window, not even
  an empty `__tcfapi` or `__gpp`; accuweather.com, whose properties turn TCF
  and GPP on but load no stub, gets neither. No `__uspapi` is put back, but
  their `usprivacy` and `us_privacy` cookies, where they already say a notice
  was given (`1Y..`), are turned into the sale opt-out `1YY`, keeping the
  property's LSPA flag; `1---` and absent ones are left alone.
- **A property that loads the SDK without the loader** gets no stub from the
  redirect, since there is no `boot.js` request to replace. The scriptlet form
  covers it, and `filters/ketch.txt` says so.
- **Only the consent event is answered late.** Their SDK keeps six values
  and hands each to a listener that arrives after it is known: `consent`,
  `jurisdiction`, `environment`, `regionInfo`, `identities` and `geoip`. The
  last five come from the configuration and the geo lookup this never makes,
  so a listener for one of them waits, as it does when the request is simply
  blocked; answering it would mean inventing a jurisdiction.
- **GPC changes their side, not this one.** They read it strictly -
  `navigator.globalPrivacyControl === true` **and** a `gpcsignal` cookie - and
  then only in a jurisdiction their `gpc` plugin lists, where it maps to a set
  of purposes to deny. This refuses with or without any of that.

## AppConsent

```
||cdn.appconsent.io/tcf2-clear/*/core.bundle.js$script,redirect=appconsent-reject.js:5
||cdn.appconsent.io/tcf2/*/core.bundle.js$script,redirect=appconsent-reject.js:5
||cdn.appconsent.io/tcf2-clear/*/*.bundle.js$script,redirect=noopjs
||cdn.appconsent.io/tcf2/*/*.bundle.js$script,redirect=noopjs
```

Two builds of the core are served. `tcf2-clear/` is the one their
documentation gives; `tcf2/` is the one their own loader,
`cdn.appconsent.io/loader.js`, appends - the same version, built differently.
Before 1.0.9 only the first was matched, so a site on their loader ran the
real CMP.

Their core bundle is the whole CMP - the TCF API with the IAB's own `cmpapi`
embedded, their state, and the loader for the banner chunks it fetches
afterwards. Replacing the core means those chunks are never asked for; the
second rule only matters where something else requests one.

The identity comes from their own TC model builder, which hard-codes it:

```js
n.cmpId = 2;                               // core.bundle.js, twice
n.publisherCountryCode = "FR";
n.lastUpdated = new Date(t.setUTCHours(0, 0, 0, 0));   // midnight UTC
n.setAllVendorsDisclosed();
```

so every string carries `cmpId 2`, policy version 5, and every vendor as
disclosed - up to the **4000** their own vendor cap falls back to. Their
`cmpVersion` is **10**: the manager is built with `parseInt("10.5.0")` in every
bundle from 30.0.0 to 33.4.0, not with the bundle's own version (this said 33
before 1.0.9). It and the publisher country are read back out of the string
their own state keeps, `appconsent.consentstring`, where the visitor has one.

**No `IABTCF_` keys** (1.0.9). Earlier versions wrote seventeen of them to
localStorage on every load, three of them 4000 characters. Their web build
writes none: the key map in their bundle goes only to their mobile-app bridge,
as `sendMessage("setIabKeys")`, and the one thing it puts in localStorage is
their own state - in all five bundles checked, 30.0.0 to 33.4.0, and in the
chunks the core loads.

**What their listener does once a decision is in** (1.0.9), in their order:
it pushes `AppConsent_IAB_PURPOSES`, an `appconsent_ctrl_<id>` event for each purpose
consented, `AppConsent_EXTRA_PURPOSES`, `AppConsent_EXTRA_VENDORS` and
`appconsent_choice_available` into `dataLayer`; calls the page's
`callbacks.choiceDone(tcData, true)`; pushes `appconsent_loaded`; calls
`callbacks.listener(tcData, true)`; and their `init` resolves to
`callbacks.init(null, state)`. The callbacks are the page's
`configSFBXAppConsent`, which their documentation declares with `const` - a
global name, not a property of `window` - so it is read by name. A page
waiting on one, or a tag-manager trigger on those events, otherwise waited for
ever. Their Consent Mode, Utiq, Meta, OpenAI and script-guardian handling in
the same listener is left out: those are their features, not answers a page
waits on.

**When** (1.0.10): once the document has been parsed, and a task after that.
Theirs never runs before its own fetches return; this runs where their tag
was, which can be a parser-blocking script or an async one with nothing to
download, so the page below it has not run yet. 1.0.9 announced a task later,
and with the parser held by a slow script that was too soon: a `choiceDone`
reached for a function the page had not yet defined, and the page's own later
`var dataLayer = [...]` threw every push away. Waiting for `DOMContentLoaded`
lets every parser-blocking script run first; the task after it lets a page's
own `DOMContentLoaded` handler, registered after this one, run first too.

Their `getTCData`, and their listener with it, also adds **`extraPurpose`,
`extraVendor`, `acExtraPurposes` and `acExtraVendors`**, and their own
documentation's listener example reads `tcData.extraPurpose.consents[id]` -
which threw here before 1.0.9. They are the publisher's own purposes and
vendors, which come back with the configuration this never fetches, so they
are present and empty.

Their global answers under **their manager's own method names** - `init`,
`startCMP`, `initIAB`, `setConfiguration`, `update`, `updateExtraPurpose`,
`show`, `noShow`, `presentNotice`, `retryShow`, `accept`, `deny`, `fakedeny`,
`setExternalIds`, `getExternalIds`, `getUuid`, `isFloatingNeedUpdate`,
`extraFloatingAllowed` - and the ones that would render, record or re-ask
resolve without doing any of it.

### Granting, for a wall that charges for a refusal

```
||cdn.appconsent.io/tcf2-clear/*/core.bundle.js$script,redirect=appconsent-accept.js:10,domain=example.com
||cdn.appconsent.io/tcf2/*/core.bundle.js$script,redirect=appconsent-accept.js:10,domain=example.com
```

`appconsent-accept.js` is the same resource one line apart, and it **grants**:
every purpose, every legitimate interest, both special features, every vendor
to 4000, and the publisher purposes. It is
for a consent-or-pay wall, where refusing is what keeps the page shut.

The trade is real and worth stating plainly: **a vendor handed that string is
entitled to act on it**, exactly as with `onetrust-accept.js`. What makes it
worth having is that uBlock Origin still filters what those vendors request -
the string says yes, the network says no. Use it per site, never globally.

### Deliberate gaps

- **No GPP and no US privacy string.** Neither appears anywhere in their
  bundle, so there is none to put back.
- **Their state is restamped, never invented.** A real
  `localStorage.appconsent`, captured from a site after accepting, reads
  `{ consents: { consentables: [ { id, iab_id, name, vendors_number, status,
  legintStatus, type } ], vendors: [...] } }`, with their own enum - `ALLOWED
  1`, `PENDING 0`, `DISALLOWED -1` - and a validator in the bundle insisting a
  status is one of those three. Its `type` takes four values, and a real
  accepted state carries all of them: `0` purpose, `1` feature, `2` special
  feature, `3` special purpose.

  Where a visitor already has that state, every consentable and vendor in it
  takes the mode's status, and their names, counts and a vendor's declared id
  lists are left as they are.

  `legintStatus` needs more care, because `-1` means two different things
  depending on the record it is in - *not applicable* in an accepted one,
  *refused* in a refused one - so granting from a refusal cannot tell from the
  field alone which entries could carry a legitimate interest. For purposes it
  does not need to: which of them may be taken on legitimate interest is TCF
  policy rather than a tenant's data, and it is `2, 7, 8, 9, 10, 11` - exactly
  where a real accepted record carries a yes. Everything else keeps what it
  had.

  Measured against both of their real records: granting from their accepted one
  reproduces it field for field, and refusing from it reproduces their
  continue-without-accepting record - the one that forwards to the wall -
  field for field. Granting from *that* record matches on every status and
  every purpose, and leaves three non-purpose flags at `-1` that their own
  accept sets: feature 2, special purpose 2 and special feature 2. Their basis
  for granting those is not visible outside that record - TCF gives a feature
  no legitimate interest at all - so this does not invent one. A test pins all
  three facts.

  Where there is no state, the key is untouched: the list comes back with the
  configuration this never fetches. An earlier pass also wrote `hasConsent` and
  `consentedAll` there - neither appears anywhere in their bundle.
- **GPC and DNT are not read**, because they do not read them either: neither
  `globalPrivacyControl` nor `doNotTrack` appears in their bundle.

## CookieScript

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
189, policy 5, from the list they ship beside the SDK. Nothing is granted:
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

Their two data-layer events go out, `CookieScriptConsentUpdated[strict]` and
`CookieScriptGoogleConsentUpdated`, and their consent mode is denied through
the page's own `gtag` - where there is none, the console says `gcm=nogtag`
rather than inventing one. Microsoft UET is told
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

### Deliberate gaps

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

## Complianz

```
/wp-content/plugins/*/complianz.min.js$script,redirect=complianz-reject.js
```

**Complianz is a WordPress plugin, so it is served first-party from the site's
own path.** There is no vendor host to match, and the plugin directory is not
one name but several - `complianz-gdpr`, `complianz-gdpr-premium`, and themes
that vendor the banner under their own name. The rule matches the *file* under
any plugins path, which is what keeps working when the next theme does the same
thing.

**Nothing in their record can be hardcoded.** Every cookie name is
`complianz.prefix + name`, and the prefix, the expiry, the policy id, the
consent type, the region and the cookie domain and path all come from a
`complianz` object the page declares before their script would have run. The
resource reads that object and uses their defaults only where it is silent.

Three of their behaviours the resource has to follow rather than approximate:

- **An empty cookie can mean yes.** Their `cmplz_has_consent` treats an absent
  record as consent where `complianz.consenttype` is `optout` or `other`, so a
  refusal writes `deny` explicitly. Writing nothing would consent on exactly
  the sites that assume consent.
- **The policy id is part of the record.** Their
  `cmplz_check_cookie_policy_id` compares the stored id against
  `complianz.current_policy_id` and, on a mismatch, calls `cmplz_deny_all()`,
  clears every `cmplz` cookie and shows the banner again. A record without the
  current id is wiped on the next page.
- **A choice and a page load are told differently.** `cmplz_set_consent`,
  which runs when a choice is made, ends in one `cmplz_status_change` for that
  category, `{ category, value, region, categories }`, and a call to the
  WordPress Consent API's `wp_set_consent`. A page load fires no
  `cmplz_status_change`. Firing it on every load - as this did before 1.2.0 -
  told a page "consent just changed" on every page, and on a site that reloads
  when marketing turns to `allow`, that was a reload on every page under
  accept. The WordPress Consent API is still told on every load, every
  category and `statistics-anonymous` as their choice tells it: its own
  `wp_set_consent` writes its cookie and fires nothing where the value has not
  changed, so the first load records the answer and the rest are quiet - and a
  plugin gated on `wp_has_consent` hears the accept resource's yes. Where the
  API's script comes after this one, it is told at DOMContentLoaded.
- **The cookie domain is theirs only where they use it.** Their
  `cmplz_get_cookie_domain` scopes the record to `complianz.cookie_domain` only
  where `set_cookies_on_root` is 1, the domain is longer than three characters
  and it is not a localhost one; otherwise their cookies are host-only. Their
  PHP prints `cookie_domain` whatever the switch says, so before 1.2.1 a site
  that had filled it in and then turned root cookies off got this refusal on
  the domain while an `allow` their own script wrote earlier stayed on the
  host, beside it - and their server-side `cmplz_has_consent` reads `$_COOKIE`,
  where PHP keeps the first of two same-named cookies, which is the older one.
  Written where theirs writes, the refusal replaces it.

Their four categories are fixed - `functional`, `preferences`, `statistics`,
`marketing` - and `functional` is always consented, because their own
`cmplz_has_consent` returns true for it unconditionally.

**The accept resource revives the tags their blocker parked.** Complianz
rewrites a blocked element's `src` to `data-src-cmplz` and leaves a
`.cmplz-blocked-content-notice` over it; accept walks those back for LINK, IMG,
IFRAME and SCRIPT using their own attribute names, marks each `cmplz-activated`
and removes the notice. A reject leaves all of it exactly as it is, which is
the blocking the plugin is for.

**What a page load says is their `conditionally_show_banner`, in its order**,
read off their 7.5.9 `cookiebanner/js/complianz.js`:

```
wp_consent_type_defined        window.wp_consent_type set first, for the
                               WordPress Consent API
cmplz_before_cookiebanner
cmplz_before_categories_consent  { categories, region }
  per consented category:
    cmplz_event_<category>     to the dataLayer, with cmplz_tag_manager_event,
                               where the site has tm_categories on
    cmplz_before_category      { category, categories, region }
    cmplz_enable_category      not for functional: { category, service:
                               'do_not_match', categories, services, region },
                               and cmplz_run_after_all_scripts once, its detail
                               the category
cmplz_cookie_banner_data       their complianz object
body classes                   cmplz-<category>, -<service>, -<region>,
                               -<consenttype>, then cmplz_set_category_as_bodyclass
cmplz_fire_categories          { category, categories, region, source: 'init' }
cmplz_banner_status            'dismissed'
cmplz_cookie_warning_loaded    the region
```

Their script does this the moment it runs, without waiting for the document,
and WordPress prints it where the redirect runs - so the moment is theirs too.
Under a refusal only functional is consented, so a tag-manager site's
`cmplz_event_functional` trigger fires as it would with their script. Their
categories array comes out reversed under accept, because theirs reverses its
own list in place on load; nothing reads it by position, and this keeps
functional first.

Their do-not-track handling is left alone. `cmplz_do_not_track()` reads
`navigator.globalPrivacyControl` and `navigator.doNotTrack`, and a visitor who
set either has already said something this should not talk over.

Deliberately left alone as well: their `/wp-json/complianz/` REST routes, which
only the banner script calls, and `complianz-gpc.min.js`, their Global Privacy
Control helper, which is on the visitor's side.

### Their TCF mode (Premium)

```
/wp-content/plugins/*/pro/tcf/build/index.js$script,redirect=noopjs
```

**With `complianz.tcf_active` on, the refusal answers `__tcfapi` too** (1.3.0).
Premium then loads two more files beside the banner script: `pro/tcf-stub/`,
the IAB's standard stub, and `pro/tcf/build/index.js`, the IAB's own `CmpApi`.
Their build records a decision only on `cmplz_revoke`, and only for a region in
`tcf_regions`; on a geo-IP site that region comes from a REST call the banner
script makes. With the banner script replaced, neither happens, so their
`CmpApi` never gets an `update()` and holds every ad tag's `getTCData` and
`addEventListener` for good. Their build is `defer` and comes first in the
document, so the list keeps it out rather than overwriting it, and the
resource answers the refusal itself, adopting their stub's queue. The string
carries their identity, read off their 7.5.6.1 and 7.6.9 builds: cmpId 332,
cmpVersion 1, and vendor list 149 with policy 5, from the list the plugin
ships. It also takes the site's `cmplz_tcf.publisherCountryCode` (`AA` where
there is none) and their `isServiceSpecific` switch.

**A stored acceptance is rewritten.** Their string lives in
`localStorage.cmplz_tcf_consent`, with Google's additional-consent string in
`cmplz_ac_string`. Their build reads it back while the policy id matches, and
the resource keeps the policy id, so a visitor who once accepted was answered
that acceptance under the refusal. A stored string is now replaced with the
refusal, and the AC string is dropped, as their own save does when no vendor
is consented. Nothing is stored where nothing was.

`complianz-accept.js` answers no TCF. On a site swapped to it, let their build
run again with
`@@/wp-content/plugins/*/pro/tcf/build/index.js$script,domain=example.com`.

## Ziff Davis zdconsent

```
||cdn.ziffstatic.com/jst/zdconsent*.js$script,redirect=zdconsent-reject.js
```

Ziff Davis's own consent layer - mashable.com, speedtest.net, askmen.com,
pcmag.com and the rest of the group.

**It is a OneTrust front end**, which is why this is the first resource here
built out of another one. Their script's first act is to inject OneTrust's
`otSDKStub.js`, and the function that decides what is consented reads
OneTrust's own record - the `OptanonConsent` cookie's groups, or
`window.OnetrustActiveGroups` - over the top of its own defaults. So the
resource is the OneTrust layer plus theirs, and both records are written: a
page reading `OptanonActiveGroups` and a page reading `zdconsent.optins` are
told the same thing. With their script replaced, `cdn.cookielaw.org` is never
asked for anything. Each layer says its own console line.

**Two files, one difference.** `zdconsent_eu.js` is byte-identical to
`zdconsent.js` but for two booleans - `gdprApplies` and `optinApplies` - baked
true, and the site decides which one a visitor is served. One wildcard covers
both, and the resource reads back which it was: uBO redirects the request, so
the script element keeps its original `src`. Their own `geoCC`/`geoRC` cookies,
`window.OOKLA` on speedtest.net, and their `?zdconsent2=EU` override all refine
it afterwards, exactly as their own geo code does.

**The queues are the point.** A page pushes work into `window.zdconsent.run`,
`cmd`, `analytics`, `functional`, `social` and `useractioncomplete`, and their
script runs each queue once the matching consent exists. An entry can be a
function, a URL, or `{ src, type }` - all three appear on their own sites.
`run` is ungated: mashable.com queues nine things into it, and speedtest.net
declares the queues inline above the tag. Blocking the file outright leaves
every queue unrun, which is the breakage this replaces. The stub runs `run` and
`useractioncomplete` whatever was decided, and leaves the consent-gated ones
parked exactly as their own Deny All does.

Their record, from the function their Deny All button ends in:

```
cookie zdconsent=optout       their own decision, and the one their code reads
cookie opt_out=1              set alongside it
cookie zd_core_lialready=true added by their opt-out path
cookie usprivacy=1YYY         outside GDPR only, where theirs writes it
```

**GPC is honoured, but only outside GDPR, and their own cookie overrides it:**

```js
!q && navigator.globalPrivacyControl && (K = false, P = true);
a && (a === 'optin' ? (K = true, P = false)
                    : a === 'optout' && (K = false, P = true));
```

so a stored `optin` silently cancels a visitor's GPC header. `reject` agrees
with GPC and is written whatever the browser sends. `accept` does not override
it: outside GDPR, where their own code reads it, a page that asked for accept
keeps the refusal, both layers stand down together, and the console line says
`gpc=set skipped=accept want=gpc`. Under GDPR their gate is `!gdprApplies`, so
the EU build never reads GPC and neither does this.

**Is an accept resource needed at all?** For the sites sampled, no - `reject`
is the default and leaves them working. The consent-gated queues on
mashable.com and speedtest.net hold analytics and push-notification code, not
content, and `run` is ungated. Two cases make `accept` worth having:

- **the EU build**, where nothing is consented until a visitor answers, so a
  site that queues real functionality behind `functional` or `social` is only
  usable with consent;
- **accept-or-pay**, which their script implements by rewriting OneTrust's
  *Reject All* button into a **Subscribe** link to `/subscribe`, disabling the
  toggles and adding a login link. There is no refusal on offer there. Note
  that `reject` already beats that wall rather than losing to it: no banner is
  ever built, so the dialog never appears and the refusal is recorded anyway.

**Not done here, deliberately:**

- **the adblock report.** Their script sets `window.adblock`, calls
  `Pogo.setADB(true)`, writes a `_pgabp` cookie and sends
  `gtag('event', 'adblock', { has_adblock: 1 })`. It is a report about the
  visitor, and this file only exists because a blocker is installed.
- **`https://zdbb.net/optout`.** Their own refusal calls it, server-side, along
  with `zd.core.setLocalOptout`. A redirected script talks to nobody; the
  cookie record is the part the page reads.
- **an invented site id.** `siteId`, `bu` and `oneTrustSiteId` come from a
  hostname table inside their file, so they are empty rather than guessed. The
  cookie domain is computed with their own function, and `isPremiumSubscriber`
  is left alone because it is the page's field, not theirs - their script reads
  it.

One thing worth knowing if you read their markup: a page that gives the tag
`id="zdconsent"`, as speedtest.net does, makes `window.zdconsent` the *script
element* until something assigns over it, because a document's ids are named
properties of the window. The resource will not hang the API on a node.

## Google Funding Choices

```
||fundingchoicesmessages.google.com^$script,redirect=fundingchoices-reject.js
```

The CMP and ad-block messaging AdSense and Ad Manager publishers get from
inside the Google console, rather than as a tag of their own.

**Blocking the request is already safe, and this does not change that.** It is
here for what blocking leaves behind: a page watching for the iframes their
script appends waits for something that is never coming, and a visitor who
consented before installing a blocker keeps the cookie that says so. One host
rule covers every shape they serve a script from - `/i/pub-<id>`, `/f/<token>`,
`/l/<token>` - because the token is minted per page and there is nothing stable
in the path to match.

**What it reproduces is their own inactive path.** Their `/f/<token>` script is
what the loader serves when Funding Choices has decided it has nothing to show,
and all of this was measured by booting it rather than read from a doc:

- **two hidden iframes in the top document**, named `googlefcInactive` and
  `googlefcLoaded`. They are the signal consumers wait on, and the counterpart
  of the `googlefcPresent` iframe the publisher's own inline snippet makes -
  which is the page's and is left alone.
- **`window.googlefc.__fci` as a queue that answers rather than collects**,
  over exactly two command names, `loaded` and `prov`, each answered with the
  string `[null,[4]]` and anything else with `[null,[2]]` - a JSPB array with
  their status enum in field 2. Whatever a page queued in their pairs-of-two
  layout before this arrived is answered too, and an odd-length queue is left
  alone, as theirs is.
- **`window.__fcInternalApiManager`**, by their own method names, whose
  `setError()` is the call their inactive path makes and is what makes every
  answer the same one.
- **`window.__fcInternalApiPostMessageReady`** and a listener that answers
  `{__fciCall: {command, callId}}` with `{__fciReturn: "[<callId>,[4]]"}` to
  the sender's origin. A command outside the two, or a call with no numeric
  `callId`, gets silence - also theirs.

**The refusal is their cookie's absence, plus clearing it.** `gpt.js` and
`adsbygoogle.js` each read exactly one Funding Choices thing, and it is not an
API - it is the `FCCDCF` cookie, URI-decoded if it starts with `%`, parsed as
JSPB, field 4, whose field 1 is the TC string:

```js
this.tcString = (a = Em(document)) && dc(z(a, 1)) != null ? J(a, 1) : null;
```

No cookie means no TC string, which is the refusal. Writing one would mint a
consent string of this repo's own making, so nothing is written - and an
`FCCDCF` a visitor consented to earlier is cleared, on the host and on the
registrable domain, because theirs is set for about thirteen months and a
refusal that let it stand would not be one.

**The IAB layer is answered, and refuses.** Their messaging script is the TCF
CMP, and it is the one thing the inactive path does not put up - so a page or a
vendor waiting on `__tcfapi` waits forever once the request is blocked.
`__tcfapi` answers here as **cmpId 300**, which is Google LLC on the IAB's own
published list, with `gdprApplies: true` and a string that grants nothing in
any set it carries: purposes, legitimate interests, vendors, special features,
publisher. The `__tcfapiLocator` frame and the postMessage relay go up with it,
so a vendor in a frame is answered too, and the IAB's own library reads the
string back.

Nothing is stored for it - no `euconsent-v2`, no `IABTCF_` key - because theirs
keeps the string in the cookie below, which is the one being refused. The pair
is deliberate: a vendor that asks the API is told no, and Google's own ad
scripts, which read the cookie rather than any API, are told there is nothing
at all.

**There is no accept resource.** There is nothing a page needs consent for
here that blocking the request would not already have taken away.

**`__uspapi` answers beside it**: `1-Y-` where the browser sends Global
Privacy Control and `1---` otherwise, which is the string their own US flow
would have put up - and which `gpt.js` and `adsbygoogle.js` both ask for.

**The page-facing side is answered too, because that is what a site gates its
content on.** A publisher parks callbacks on `googlefc.callbackQueue`, keyed
`CONSENT_DATA_READY`, `AD_BLOCK_DATA_READY`, `CONSENT_MODE_DATA_READY` and so
on, and their queue runs a key's callbacks once its getters are installed.
This installs the getters and releases those keys, in their order:

| key | getters | answer |
| --- | --- | --- |
| `consentData`, and a bare function | `getConsentStatus`, `getConsentedProviderIds` | `NO_CONSENT`, `[]` |
| `adBlockData` | `getAdBlockerStatus`, `getWhitelistStatus`, `getAllowAdsStatus` | `UNKNOWN`, their own value before detection |
| `consentModeData` | `getGoogleConsentModeValues` | all four types `2`, DENIED in their own mapping |
| `consentApi` | `showRevocationMessage` | does nothing |

The US-state, CCPA and manual-deployment keys stay parked, because their
getters are not here and a callback released into a missing getter trades a
wait for a `TypeError`. The ad-block getters claim nothing either way:
`NO_AD_BLOCKER` or `WHITELISTED` would be defeating detection, which is a list's
job, not a consent resource's. `getConsentStatus` differs from theirs on
purpose - theirs answers `UNKNOWN` - because a refusal is what happened, and a
page that polls until the status settles would spin on `UNKNOWN`. The two
Consent Mode differences are below.

The queue runs once the body exists rather than at document_start, so a
callback doing DOM work has a document to do it in.

An earlier version left the queue alone, because their small inactive script
does. That was the wrong path to copy: a site that gates content on the queue
is one where Funding Choices is active, and there the callbacks run.

**Not done, deliberately:**

- **Consent Mode is answered where theirs might not be.** Theirs installs
  `getGoogleConsentModeValues` only for a publisher who configured Consent
  Mode, and under one of the two modes answers "not configured" for
  analytics. That configuration came in the blocked response, so here the
  getter is always installed and analytics is denied with the rest. Both
  differences lean towards refusal, and neither can be seen once the response
  is blocked.
- **the loader's markers.** Their script stamps two window properties named
  `btoa(id + "loader_js")` and `btoa(id + "cached_js")`. On this path the id
  is the empty string, so the names are `bG9hZGVyX2pz` and `Y2FjaGVkX2pz` -
  but only their own loader reads them, and it is served from the host this
  resource stands in for, so it never runs.
- **the adblock side.** Nothing here reports a blocker, counts one, or helps
  anything else do so.

## tarteaucitron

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
  what theirs is: their own build replaces `job.push` after init.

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

### Keeping the videos and social embeds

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
place first. A page's own `setConsent(key, false)` is final, held or not. Nothing starts while it is held, consent mode is already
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

### Their do-not-track switch

Their own code reads the header four ways - `navigator.doNotTrack === "1"`,
`=== "yes"`, `navigator.msDoNotTrack === "1"`, `window.doNotTrack === "1"` - and
acts on it only where the page set `handleBrowserDNTRequest`, writing
`<service>=false` per service. A refusal is that already, so nothing changes
there; `tarteaucitron-reject-unblock.js` consents to video and social, and with
that switch on and the header sent it now consents to **nothing**, because
theirs would not either. The flag is also exposed the way theirs is - a boolean
off their parameters, assigned inside `init` - where it used to be a function
here, which is always truthy.

## CookieYes

```
||cdn-cookieyes.com/client_data/*/script.js$script,redirect=cookieyes-reject.js
||cdn-cookieyes.com/client_data/*/banner.js$script,redirect=cookieyes-reject.js
```

**One file is the whole install.** `client_data/<id>/script.js` carries the IAB
TCF stub, their auto-blocker, the tenant's configuration *and* the request for
`banner.js` - so replacing it means `banner.js` is never asked for either, and
neither is `common/iab-gvl-v3.json`, the global vendor list they ship, which is
**917 KB** a visitor stops fetching.

**It is domain-locked**, which is worth knowing before testing one: the
registered domain is inlined in the file and compared to `location.hostname` by
suffix, and a mismatch *throws*:

```js
const e = { registeredDomain: "www.fontsquirrel.com",
            currentDomain: window.location.hostname };
...
throw new Error("Looks like your website URL has changed...")
```

So a tenant's loader booted anywhere else does nothing at all. Nothing in the
resource checks a domain.

**Measured on two tenants** - fontsquirrel.com and domaintools.com - which
agree on six categories and their `isNecessary` flags, the cookie shape and
pair order, the minted `consentid`, the log beacon, and `script.js` requesting
nothing but `banner.js`. They differ in two ways worth knowing: `_rootDomain` is
a full host on one and **empty** on the other, so their own cookie is host-only
there; and one carries the IAB TCF stub while the other carries neither, so
whether a tenant is IAB-enabled is configuration inside the replaced file. The
refusal installs the IAB layer either way - a vendor that asks is told no, which
is never weaker than no answer, and a page that waits gets an answer rather than
stalling. The console line reports it as `tcf=refused`.

A newer deployment **splits the configuration out** into
`client_data/<id>/<random>.json`, the banner targeting rules, and
`client_data/<id>/config/<banner>.json`, the banner itself. Both are fetched by
`banner.js`, not by `script.js`, so replacing the loader still takes all of it
and there is nothing extra to match. Measured again on domaintools.com in
December 2026: `script.js` and `banner.js` are about 26 KB each.

**Their helpers hang off `window.cookieyes`.** `script.js` opens with
`window.cookieyes = window.cookieyes || {}` and puts `_ckyStore`,
`_ckyGetFromStore`, `_ckySetInStore`, `_ckyGetCookieMap` and the rest there,
with the record itself in a `Map`, `_ckyConsentStore`. The resource puts them
there in the same shapes, and on the window as well. Their install tag is
`<script id="cookieyes">`, which makes `window.cookieyes` that script element -
their file hangs everything on it, and so does this.

**Their record** is one cookie of comma-separated pairs, measured on a first
visit:

```
cookieyes-consent=consentid:c3pOWHhYcHNXT3Byb2ljcTFtazJSeUFNZlZVcGV3Y2c,
                  consent:,action:,necessary:,functional:,analytics:,
                  performance:,advertisement:,other:
```

**The categories are a tenant's own.** Four more tenants checked in December
2026 - domaintools.com, fontspace.com, prezi.com and zamzar.com - carry six,
six, four and two: prezi.com has `necessary`, `functional`, `analytics` and
`advertisement`, with `functional` defaulting to yes, and zamzar.com only
`necessary` and `analytics`. The list is in the file being replaced, so the
refusal writes the six the first tenants carry, every one but `necessary` as
`no`. A tenant with fewer gets a category or two it never asks about, each a
refusal; readers look categories up by name. One that defaults to yes makes no
difference: their own reject-all writes `no` for it too.

Six categories - `necessary`, `functional`, `analytics`, `performance`,
`advertisement`, `other` - each `yes` or `no`, with `consent` the decision and
`action` whether the visitor answered. The refusal written here is `necessary`
yes and the other five no, `consent:no`, `action:yes`, so nothing re-prompts.

**The `consentid` is not minted.** Theirs is 32 random characters from
`_ckyRandomString`; an id invented here would be an id this repo created and
then handed to a page's analytics. One already in the cookie is kept, and
otherwise it stays empty - which `getCkyConsent()` reports as `""`.

**Their events go to the document**, through a single dispatcher:

```js
function C(e, t) {
    const n = new CustomEvent(e, {detail: t});
    document.dispatchEvent(n);
}
```

`cookieyes_banner_load` carries `getCkyConsent()`, and
`cookieyes_consent_update` carries `{ accepted: [slug], rejected: [slug] }`.
**They wait, as theirs do**: `banner.js` does its work at `DOMContentLoaded`,
or at once where the document has already parsed, and fires only after its
configuration has come down - so a page's listener in the body, or one attached
in its own ready handler, is in time. These fire a task after
`DOMContentLoaded`; fired at document_start they would reach nobody.

**The update is for a choice, not for every load.** Their `banner.js` (read on
a live tenant, December 2026) fires `cookieyes_consent_update` at load only
where no `action` is stored - a first visit, carrying the default state - and
otherwise only when the visitor chooses; a returning visitor gets the tags
told and `cookieyes_banner_load`, nothing else. Their WordPress plugin is the
same, from `_ckySetInitialState`. So these fire it at load only where no
decision was stored before they ran, and `performBannerAction` still fires it.
Until cookieyes 1.3.2 it went out on every page, so a site that reloads on it
to apply a new decision reloaded on every page.

**Google consent mode and Microsoft UET are told**, as their `banner.js` tells
them on every load: where `window[ckySettings.dataLayerName || "dataLayer"]` is
an array,

```js
gtag("consent", "update", { ad_storage, ad_user_data, ad_personalization,
    analytics_storage, functionality_storage, personalization_storage,
    security_storage: "granted" });
dataLayer.push({ event: "cookie_consent_update" });
uetq.push("consent", "update", { ad_storage });
```

Each value comes off the record, so every one is `denied` but
`security_storage`, in both modes - `reject-unblock` tells the page's own
scripts yes, but what goes to Google and Microsoft is the refusal, as the IAB
answer is. Their `set developer_id` is left out: it is CookieYes's own Google
partner id. The console line counts these as `tags=`.

**Both are a tenant's own setting**, compiled into its `banner.js` or left out.
Of 16 tenants with a banner, 14 push consent mode and 5 tell UET
(with Clarity's `consentv2`, which theirs sends only on a click);
factorydirectcraft.com tells UET and not consent mode, and rotowire.com
neither. Which a tenant has cannot be seen from outside, so both are told on
every page - where the tenant never had one, that is a denied update nothing
reads.

**Two stubs are served at the same URL** in place of their loader: about 15 KB
of browser polyfills ending in

```js
console.log("Pageview limit exceeded: Banner disabled")  // over the plan's quota
console.log("Banner disabled")                           // switched off by the owner
```

Neither has a banner, a blocker, a record or a request for `banner.js`, so the
page has no CMP at all. The rule still takes it, and there the resource does
more than theirs - the refusal is stored and answered, as on a tenant without
their IAB build - because a stored no is never weaker than no answer.
`getCkyConsent()`, `performBannerAction()` and `revisitCkyConsent()` all answer,
and a page cannot argue a refused category into a yes through any of them.

**The IAB layer refuses as cmpId 401** - CookieYes Limited, from the IAB's own
published list - with `gdprApplies: true` and a string that grants nothing in
any set it carries. The vendor list version it reports, **189** with policy
version 5, is read off the vendor list *their own file ships*, not a third
party's copy: `common/iab-gvl-v3.json`, which their `banner.js` loads as its
latest. It said 179 when first read; 1.3.4 follows it to 189 (lastUpdated
10 December 2026, 1247 vendors). The refusal names no vendor, so the version
is informational - but it is the one value in the string tied to their file.

**Their IAB build keeps its TC string in a cookie of its own**, `euconsent` -
not `euconsent-v2` - as the string, a comma, and their encoding of Google's
additional-consent string, which their `script.js` reads back on the next
visit. Measured on three IAB tenants: fontspace.com, galeriasavaria.hu and
rotowire.com. Where one is already there, it holds whatever the visitor chose
before - possibly acceptance, beside a `__tcfapi` that now refuses - so it is
**rewritten to the refusal**, `<TC string>,`, the way theirs stores one, in
every scope `cookieyes-consent` is written to. Where there is none, none is
made: a tenant without their IAB build never writes it. The console line says
`euconsent=rewritten` or `euconsent=none`.

### CCPA, GPC and DNT

Measured on both tenants' `banner.js`, because the record has to mean the right
thing under either law. Their default state is:

```js
_ckySetInStore("consent", activeLaw === "ccpa" && shouldFollowGPC ? "yes" : "no");
for (const cat of _ckyStore._categories) {
    let s = "yes";
    if ( (activeLaw === "gdpr" && !cat.isNecessary && !cat.defaultConsent.gdpr)
      || (activeLaw === "ccpa" && optedOut && !cat.defaultConsent.ccpa) ) { s = "no"; }
    _ckySetInStore(cat.slug, s);
}
```

Under GDPR a category is `no` unless it is necessary - which is exactly the
record written here, so their own default confirms it. **Under CCPA the
categories start as `yes` and the consent token inverts**: `"yes"` there means
the visitor *opted out*, which is why their opt-out checkbox is pre-checked when
consent is `yes` or GPC is set.

So the consent token is the one ambiguous field, and **every category being
`no` is not ambiguous at all** - it reads as refused under either law. The
resource reports `activeLaw: gdpr`, under which its own token is the protective
one and the whole record is consistent; the tenant's real law is in the file
being replaced, and claiming `ccpa` would mean writing a `yes` that a GDPR
reader takes as consent.

**GPC is read and reported.** Their `script.js` seeds
`_ckyStore._gpcStatus = !!navigator.globalPrivacyControl` and their `banner.js`
computes `shouldFollowGPC = respectGPC && _gpcStatus`, where `respectGPC` is a
tenant's setting. Both fields are kept, with `respectGPC` true - the
privacy-forward of the two values it can take - and the console line says
whether the browser sent one. Nothing about the refusal changes with it: a
refusal already says what GPC asks for.

**Their DNT check cannot fire, and this does not copy it.** Their un-parking
routine opens with

```js
if (1 === navigator.doNotTrack) return;
```

a strict comparison against a *number* where the DOM gives the string `"1"`, so
the guard never holds and DNT reaches nothing. The intent is plain - do not free
parked tags for a visitor who asked not to be tracked - and `reject` frees
nothing anyway, so the intent is met without reproducing dead code.

There is **no `__uspapi`, no `__gpp` and no `us_privacy` string** anywhere in
either tenant's files: their CCPA support is their own cookie and their own
opt-out UI, so the resource puts none of those up either.

**Their blocker is in the file being replaced**, and that is a trade worth
stating plainly. `script.js` patches `document.createElement` so a script whose
`src` matches their provider list has its `type` flipped to
`javascript/blocked`, and `_ckyIsCategoryToBeBlocked` treats an *empty* store as
blocked for every non-necessary category - their default-deny. With the file
replaced that machinery is gone and uBlock Origin is what blocks. What their
WordPress plugin parked in the markup - `type="text/plain"` with
`data-cookieyes="cookieyes-analytics"` - stays parked under `reject`, because
nothing turns it back on.

`cookieyes-reject-unblock.js` is for a site that withholds something until a
category is on: the same stored refusal and the same IAB refusal, while the
page's own scripts are told every category is on and their parked tags are let
go. Only what *they* parked - their attribute, or the `javascript/blocked` type
their own blocker writes - is freed; a bare `type="text/plain"` script might be
a template's or another CMP's, and freeing one on a guess would be this resource
running code nobody asked it to. A parked node is replaced by a copy rather
than retyped, because a type alone does not run a script already in the
document, which is why their own un-parking inserts one too.

**Scripts only, and that is not an omission.** An iframe is never parked in the
markup: their blocker handles one at runtime by inserting a sized
`video-placeholder` div - with the YouTube thumbnail where the `src` is a
YouTube URL - and takes the iframe out, keeping it in `_backupNodes`. Neither
`data-src` nor any `data-cky-src` appears anywhere in their files. With their
script replaced that blocker never runs, so an iframe is simply an iframe and
uBlock Origin decides what it may fetch; there is nothing moved aside to put
back.

**An untyped tag of theirs is left alone** (1.3.8). A `data-cookieyes` script
with no `type` ran when the parser met it - nothing of theirs was there to take
it out - so `reject-unblock` frees only the `text/plain` and
`javascript/blocked` ones. Until 1.3.8 it copied an untyped one in again, which
ran it twice.

**Behind a `script.js` of theirs that got through** (1.3.8). This also answers
for their `banner.js`, so it can run after their own `script.js` - another
list's exception, a first-party proxy. Their blocker's `document.createElement`
calls `_ckyCreateElementBackup` on their object each time; that stays the real
`createElement`. Until 1.3.8 it was a no-op there, and every `createElement` on
the page threw.

**`getTCData` says `enableAdvertiserConsentMode: true`** (1.3.8), which their
IAB build adds to that command and no other.

**The record is written in every scope a stored yes could be in.** Theirs goes
out with `domain=_ckyStore._rootDomain`, which is per-tenant configuration
*inside* the file being replaced, and the two readers disagree on which
duplicate wins - their own `_ckyGetCookieMap` assigns over its map as it goes,
so the last wins, where a first-match read takes the first. A refusal written
to one scope only could therefore be shadowed by an acceptance in another, so
it is written host-only and on each domain above, with their own attributes:
their expiry, `SameSite=Strict` unless a tenant turned iframe support on, and
`secure` - which theirs adds even on `http`, where the browser then drops the
cookie and no decision is recorded at all.

**Not done, deliberately:**

- **no banner**, and their placeholder markup is left as the page wrote it.
- **no log.** Theirs sends a `sendBeacon` to `log.cookieyes.com/api/v1/log` on
  load, *before any decision*, carrying a consent session id and the banner id.
  It is a page view reported to a third party, and it is most of the reason to
  replace the file.
- **no cookie purge.** Theirs deletes the cookies it lists per category - `_ga`,
  `lidc`, `demdex` and the rest - but that list is per tenant and inlined in the
  replaced file, so it cannot be known from outside. uBlock Origin blocks the
  requests that would set them in the first place.

## consentmanager.net

```
||consentmanager.net/delivery/js/semiautomatic.min.js$script,redirect=consentmanager-reject.js
||consentmanager.net/delivery/cmp.php$script,redirect=consentmanager-reject.js
||consentmanager.net/delivery/js/cmp_*.min.js$script,redirect=consentmanager-reject.js
```

Jaeger & Kloss's CMP, measured across all four files they serve, on two
tenants' delivery - fasthosts.co.uk and dastelefonbuch.de.

**What a page actually downloads**, and why one rule is worth having:

| | | |
| --- | --- | --- |
| `delivery/js/semiautomatic.min.js` | 18 KB | the bootstrap: builds the `cmp.php` URL from window globals and loads the bundle |
| `delivery/cmp.php?cdid=…&h=…` | 6 KB | per tenant: `window.cmp_config_data`, the loader functions, and the request for the custom data |
| `delivery/js/cmp_final.min.js` | **493 KB** | the CMP itself, also served as `cmp_<lang>.min.js` |
| `delivery/customdata/<base64>.js` | 43–147 KB | per tenant vendor and UI data |

Replacing the bootstrap or `cmp.php` takes the rest with it - better than half a
megabyte a visitor stops fetching. **Except the bundle:** their current inline
code, pasted into the page with no bootstrap file (fcn.de), asks for `cmp.php`
and the bundle side by side, naming the bundle by the visitor's language -
`delivery/js/cmp_en.min.js`, byte for byte `cmp_final.min.js`. So the bundle
rule takes either name. Both are async, so either can arrive first; whichever
copy runs second stands aside on the first one's marker. The `||` rules match every delivery host
they use (`cdn.`, `b.delivery.`, and the rest), and the customdata needs no rule
because nothing asks for it once `cmp.php` is replaced. That filename is itself
the configuration: base64 of
`m_1.w_170577.r_GDPR.l_en.d_53863.x_130.v.p.t_53863.xt_118` - the website id,
the regime and the language.

**The record that matters is not theirs.** Their own consent record is
`__cmpconsent<id>`, `__cmpconsentx<id>` or `__cmpconsents<id>`, keyed on a
`consentscope` with a per-tenant id - and both live in `cmp_config_data` inside
the file being replaced, so the name cannot be known from outside. **Nothing
else reads it**: grepped across their bootstrap, their `cmp.php` and *both*
tenants' customdata, the only reader is the 493 KB bundle. So it is not written
here, and an invented name would be a record of this repo's making.

What a third party reads is `euconsent-v2`, which their own bundle writes:

```js
r.alt = o > 0 ? (s ? "euconsent-v2" : "nc_euconsent-v2")
              : (s ? "euconsent" : "nc_euconsent");
```

so **that one is written**, with a string that grants nothing, as **cmpId 31** -
which their own `cmp.php` states outright (`"iabid":31` in `cmp_config_data`,
on both tenants) and the IAB's published list confirms. It goes into every
scope a stored one could be in, because their own `writeCookie` takes its
domain from a per-tenant `consentscope`, and their `getDomainForScope` carries
its own two-level suffix list to build one.

**Their events go to two different targets**, which is the sort of thing that
quietly reaches nobody if it is assumed:

```js
window.dispatchEvent(new CustomEvent("cmpEvent", {detail: {type, subtype, data}}));
window.dispatchEvent(new CustomEvent("cmpEvent_" + type, {detail: …}));
…
document.dispatchEvent(new CustomEvent("wp_consent_type_defined"));
```

`cmpEvent` and `cmpEvent_<type>` at the **window**, and their WordPress Consent
API bridge at the **document** - next to `window.wp_consent_type` and a
`wp_set_consent` call per category. All of it is reproduced, and the tests
listen on both targets so a dispatch at the wrong one cannot pass unnoticed.

**Everything page-facing hangs off `cmpmngr.api`**, which is their layout -
`window.__cmp` is a thin delegate to it, and `__tcfapi`, `__gpp` and `__dsa`
are the same (theirs only replaces a stub a page already installed; this one
puts `__tcfapi` up regardless, because a page waiting on it would otherwise
wait forever). Their **30-command table** is answered, and **each command gets
its own payload**, not one for all:

| command | answers |
| --- | --- |
| `getCMPData` | their 34 keys - `cmpDataObject`, `purposeLI`, `hasGlobalScope`, `publisherCC`, `choiceType` … and no `cmpId`, which lives on the ping |
| `getConsentData` | three fields: `consentData`, `gdprApplies`, `hasGlobalScope` |
| `getVendorConsents` | the custom pair `getCMPData` has not - `customPurposeConsents`, `customVendorConsents` |
| `getVendorList` | `{}`, as theirs does |
| `checkConsent` | `{consent: false, vendors: {}}` |
| `getUserLocation` / `getUserGeo` | `{cmpUserCountry, cmpUserRegion}`, empty rather than invented - theirs comes from the replaced file |
| `ping` | `apiVersion: "2.3"`, `cmpId: 31`, `tcfPolicyVersion: 5` - and **false for any version but 2**, which is theirs |

`consentExists` and `userChoiceExists` are both true, so nothing re-prompts, and
a page cannot set a consent or open a screen: `setConsent`, `showScreen` and the
rest are answered rather than obeyed. `__uspapi` answers `1YYN`.

`consentmanager-reject-unblock.js` is for a site that withholds something until
a purpose is consented to: the same stored and sent refusal, while the tags
their blocker parked are let go by **their own contract** - a `.cmplazyload`
element with `data-cmp-src`, the type from `data-cmp-type`, the display from
`data-cmp-hide-display`, an `onload` from `data-cmp-onload`, and a script freed
by inserting a copy marked `data-cmp-ab="1"` rather than retyping it, which is
what theirs does.

**Their events, in their order** (1.2.0). For a visitor with a stored choice
their bundle fires `init`, then `consent` with the subtype `consent-loaded` -
it has no `cmpready`, which this fired until 1.2.0. Each goes to the
listeners a page added their documented way,
`__cmp('addEventListener', ['consent', fn, false])`, as `fn(type, cmpmngr,
subtype)`, and out at the window as `cmpEvent` and `cmpEvent_<type>`. They
wait for the document and a task more: theirs fires them once their bundle
has loaded, after the page has set up, and a scriptlet runs before any page
script.

**Their stub's queue** (1.2.0). Their inline code - the kind fcn.de pastes
into its page - puts one stub function up as `__cmp`, `__tcfapi` and
`__uspapi`, and keeps every call it cannot answer in `__cmp.a`, found by that
global name. Up to 1.1.5 `__cmp` was replaced first, so the stub then handed
back an empty list, and a vendor's `getTCData` or a page's listener queued
before this arrived was never answered. The queue is now taken first and
answered as their `takeoverStub` answers it: a `2` in second place is an IAB
call, anything else theirs. `__uspapi` is left to their stub, as their bundle
leaves it, answering from their own cookie.

**GPP** (1.2.0). The same inline code puts up a GPP stub, and their bundle
takes it over - answers its queue, keeps its listeners under their ids - and
only then sets `__gpp`, only where a stub was there. So does this, and it
takes the IAB's own stub the same way (`queue` and `events` in place of their
`q` and `e`), so a page that pasted that one loses nothing queued in it. Until then
the stub said `cmpStatus: "stub"` for good. It answers as their `gpp_ping`
does for a stored choice - loaded, hidden, `signalStatus` ready, section 2
applicable - with `DBABMA~` and the TC string as the GPP string, which the
tests decode with `@iabgpp/cmpapi`. Their `setMspa*` setters are answered,
not obeyed. A framed vendor reaches it through their stub's own message
handler, which calls `__gpp` by name.

**Google consent mode, UET and Clarity** (1.2.0). Their bundle sends the
consent-mode default - denied, with their `wait_for_update` of 500 - a
`default_consent` event, and for a stored choice the update, through a `gtag`
it defines where the page has none, with their developer id; it tells
Microsoft UET with an update, and Clarity where it is already up. Theirs does
each only where the tenant switched it on, which lives in the file being
replaced and cannot be asked - so this sends them on every page. They are
refusals: they restrict, and a page with none of those tags reads none of it.
Their own switches are honoured - `cmp_consentmode_disabled`,
`cmp_datalayername`, `cmp_consentmode_timeout`, and `cmp_nogam` for the
update.

HubSpot and etracker are told too, through queues of their own that theirs
makes where they are missing, so the order they load in does not matter:
`_hsq` gets `doNotTrack` - at load theirs sends only that - and
`_etrackerOnReady` a call that turns etracker's cookies off. **Matomo and
Piwik PRO are not:** both read `_paq`, theirs sends each only the command the
tenant's own tool knows, and Matomo throws on one it does not, part-way
through the page's own queue. Their `__cmapi`, the older name for `__cmp`, and
their `cmp_gtag` - a `gtag` that passes calls to the data layer once a choice
is stored - are put up as theirs puts them up.

**Not done, deliberately:**

- **no banner**, and their own markup is left as the page wrote it.
- **no cross-domain sharing.** Their `writeStore` posts
  `cmpcd:set:<key>=<value>` into a `__cmpcdframe` iframe, which is how a choice
  is shared between a customer's domains through their server.
- **no tool that has to be loaded first.** Theirs also tells Xandr, Piano,
  Shopify, Salesforce, Ecwid, AWIN, Giosg and Adobe - each only when its own
  object is already on the page, which at document_start it almost never is -
  and writes Amazon's `amzn_consent` by rules that need the tenant's country
  data. Their `send*Tracking` methods keep their shape and send nothing.
- **no cookie purge.** Theirs deletes the cookies of non-consented vendors from
  a per-tenant list in the replaced file. uBlock Origin blocks the requests
  that would set them.
- **unblock frees only what the site parked.** Their `cookieblock.min.js`, where
  a site loads it, parks tags of its own as the page loads - scripts and
  iframes from domains in its vendor list - as copies marked `data-cmp-ab="1"`.
  Their bundle frees those too, by `data-cmp-done`; the unblock variant skips
  anything marked `data-cmp-ab`, so they stay parked. What it parks is mostly
  trackers, and under the plain refusal that is welcome. Freeing them would
  make the variant let more go, so it waits for a site where their blocker
  holds back something a visitor wants - a video, a map.

## Cookiez

```
/plugins/cookiez*/assets/build/banner.js$script,redirect=cookiez-reject.js
/plugins/cookiez*/assets/build/lang-*.js$script,redirect=noopjs
```

A WordPress plugin, so like Complianz it is served **first-party** from the
site's own `wp-content` path and there is no vendor host to match. The rule
matches the file under any `cookiez*` plugin directory, which keeps working
when a premium or renamed build turns up, and the `?ver=` query does not get in
the way. Their language file is a webpack chunk of banner text that the
bundle's own chunk loader fetches, so with `banner.js` replaced nothing asks
for it - the `noopjs` rule is for a page that hardcodes it anyway.

**Their record**, reproduced field for field from a real refusal on a site
running it:

```json
cookiez-user-consent={"data":{"consent":{"necessary":true,"functional":false,
    "analytics":false,"advertising":false,"unclassified":false}},
    "meta":{"cookiesHash":"79a37b2f…","timestamp":1791239063}}
```

URI-encoded, `path=/`, `max-age` of `86400 * consentExpiration` and
`SameSite=Lax`, all from their own writer. Five categories, and their builder is

```js
J = e => Object.fromEntries(Object.values(R).map(t => [t, t === Necessary || e]));
```

so `J(false)` *is* the refusal above - necessary true and the other four false.

**The hash decides whether the record counts at all.** Their gate:

```js
if (!e?.meta) return false;
if (Date.now()/1e3 - e.meta.timestamp > 86400 * consentExpiration) return false;
const n = window.cookiezBannerSettings?.cookiesHash;
return !n || e.meta.cookiesHash === n;
```

A record whose `cookiesHash` does not match the current one is thrown away and
**the banner shows again** - the same shape of trap as Complianz's `policy_id`.
The hash is a page global, read here exactly where their own writer reads it,
which is the only reason a record written from outside survives.

**The `consentId` is not minted, and here that is not a judgement call.**
Theirs comes back from their own server:

```js
n = (await N.sendConsentLog(e, t, Q()?.data?.consentId)).consentId;
const o = {data: n ? {consentId: n, consent: e} : {consent: e}, …};
```

When that call fails, their own record carries **no `consentId` key at all**. So
one already stored is carried over, and otherwise the key is left out - a shape
their own code produces.

**Their two bridges** go with the record, gated as theirs are on `supportGcm`
and the tenant's integrations: the **WordPress Consent API**, whose names are
not the category names (`analytics` becomes `statistics`, `advertising` becomes
`marketing`), and **Google consent mode**, which theirs calls through
`window.gtag` directly rather than pushing to a data layer, and skips where a
tenant delegates it to Site Kit.

**When the Consent API is told** (1.1.5). Its `wp_set_consent` comes from that
plugin's own script, which it puts in the footer, so on the page this writes
the record on it is not there yet where this runs. Up to 1.1.4 it was then not
told on that page at all - and on their opt-out template the API answers
`wp_has_consent` true until a deny is stored, so a plugin asking it heard yes
for one page. It is now told as soon as that script is in: their PHP
dispatches `wp_consent_type_defined` right after it, before anything enqueued
after it, with `load` as the fallback, and the console says
`told=wp-consent-api late`. From the next page on, their PHP prints the denials
itself, from the record. Google consent mode needs no such wait: their PHP
defines `gtag` and prints its default at the top of `<head>`.

**There is no page-facing API to reproduce**, which is worth saying plainly
because the temptation is to invent one. Their bundle dispatches no
`CustomEvent` and no DOM event of any kind, and the one global it sets -
`window.cookiezBanner` - is banner internals (`screenManager`, `translations`,
`content`, `apiConfig`) put up only when a banner is actually built. So this
resource puts nothing of its own up: the record is the interface.

`cookiez-reject-unblock.js` frees the scripts their blocker parked, by **their
own selector**:

```
script[type="text/plain"][data-cc-category="<category>"]:not([data-cc-mode="always"])
```

The copy drops every `data-cc-` attribute and the `type`, takes its `src` from
`data-cc-src`, keeps inline text, and goes back in at the original position -
all of which is what theirs does. A node marked `data-cc-mode="always"` stays
parked even there, because that is their own never-free marker.

**A freed script runs once** (1.1.4). Their PHP also prints a fallback blocker
inline in `<head>`: a `MutationObserver` that parks a script inserted after the
page, once per pattern. Where their server parked the original, the copy this
inserts is the first insertion that pattern meets, so theirs re-parks it in
place. That cannot stop it - the script is already loading - but the node then
reads as parked, and up to 1.1.3 the next pass freed it again: measured with
their fallback script itself, the script ran twice. A copy this inserted is
never freed a second time, so it now runs once, and the node may be left
looking parked.

**What their boot does that this deliberately overrides.** Their settings come
from `cookiezBannerSettings.settings` merged over their own defaults
(`consentExpiration` 180, `gpcDntSupport` false, `supportGcm` false), with
`integrations` merged in from the *top level* of that global - which is why
those two are read from two different places here. Then, on a site configured
`adaptive` and `opt-in-out`:

```js
const n = await Mt(e.regionalRules, {...});                 // their geo endpoint
if (n === NoBanner) { const t = J(true); q(t); re(t, e); return {skipBanner: true}; }
const o = n === OptOut ? OptOut : OptIn;
if (o === OptOut) { re(J(true), e); }
```

so in a no-banner region their own code **un-parks everything and tells both
bridges granted**, and in an opt-out region it **tells both bridges granted** -
with no banner and no user action. The refusal written here is what overrides
that, and it also stops the geo call happening at all on the next page: their
gate is short-circuited by `ee()`, which is simply *a record exists*.

**Their DNT support does not exist.** The setting is called `gpcDntSupport`, and
`doNotTrack` appears nowhere in their bundle - only
`navigator.globalPrivacyControl` is read. Nothing is claimed on DNT's behalf
here either; the console line reports whether a GPC signal was sent.
`googleTagsBeforeConsent` is likewise only in their defaults object and never
read by the bundle, so it is a server-side setting their PHP consumes.

**Not done, deliberately:** no banner, no geo lookup, nothing posted to their
REST route (`cookiezBannerSettings.serviceUrl`, with an `X-WP-Nonce` header),
and no banner internals of this repo's making. The one property this resource
does define, its own re-entry marker, is **not enumerable** - a page's walk of
`window` sees nothing that was not already there.

## AMP amp-consent

`cdn.ampproject.org/v0/amp-consent-0.1.mjs` (and `-0.1.js`, and the `-latest`
aliases of both).

This one is not a CMP that owns the page. It is an AMP extension, and the AMP
runtime will not build **any** element that waits on consent until the
extension has registered a service and that service has answered. From the
runtime itself:

```js
getServiceForDoc(this, 'consentPolicyManager', 'amp-consent')
    .then(s => !s || (policy ? s.whenPolicyUnblock(policy)
                             : s.whenPurposesUnblock(purposes)))
    .then(ok => { if ( !ok ) throw new Error('BLOCK_BY_CONSENT'); })
```

So **blocking the file is the one thing not to do**: with no extension, that
promise never resolves - the runtime waits 16 seconds, logs, and keeps waiting -
and every gated element stays unbuilt for the life of the page. The gate catches
anything with `data-block-on-consent` and anything whose tag is named in

```html
<meta name="amp-consent-blocking" content="AMP-AD,AMP-ANALYTICS">
```

which is why a blocked `amp-consent` can look harmless on one site and leave
holes where the video was on the next.

What goes in instead is their refusal, in their own vocabulary:

- `consentState` `REJECTED`, written where they write it. AMP has no cookie
  here: the record lives in `localStorage` under `amp-store:<source origin>` as
  base64 of `{"vv":{"amp-consent:<instanceId>":{"v":{"s":0},"t":<ms>}}}`, and
  the `0` is their own encoding - their reader maps `false` and `0` to
  `REJECTED`, `true` and `1` to `ACCEPTED`. The instance id is read off the
  page: the inline config, their legacy single-entry `consents` map, or the
  `type` attribute.
- every policy resolved with their own arithmetic rather than a verdict made up
  here. Their predefined policies carry `unblockOn` lists -

  | policy | `unblockOn` | under a refusal |
  | --- | --- | --- |
  | `default`, `_till_accepted` | `[1,3]` | stays blocked |
  | `_till_responded`, `_auto_reject` | `[4,1,2,3]` | builds |

  — and a publisher's own `unblockOn` on the default policy is honoured,
  because it is theirs. A page that already unblocks on anything needs nothing
  further.
- nothing requested: no `checkConsentHref` POST, no `promptUISrc` iframe, no
  `onUpdateHref` ping, and no anonymous page id minted for their check-consent
  url.
- the TCF postMessage API where the page's config has `"exposesTcfApi": true`,
  answered as their extension answers it: the `__tcfapiLocator` frame, then
  `ping`, `getTCData`, `addEventListener` and `removeEventListener` at version 2.
  Their answers come from the consent string their CMP returned, and there is
  none, so `getTCData` says `tcloaded` with no `tcString` and a listener is
  never called. Nothing is put up where a locator frame already is.

`ampconsent-reject-unblock.js` is for a page that withholds content behind the
default policy. It stores and reports the same refusal - what an ad request
carries is still a refusal - and answers only the build gate differently.

### The scriptlet form is the safer one here

AMP asks for these files with `crossorigin="anonymous"`, and the module build
with `type="module"`. A user resource is handed over as a `data:` URI, which a
site's CSP can refuse and which is a thornier fetch for a CORS'd module script
than for an ordinary one. The scriptlet form is injected rather than fetched:

```
example.com##+js(ampconsent-reject)
```

It does not need the file blocked as well, and this is measured rather than
assumed: a scriptlet runs at `document_start`, so its entry is in AMP's queue
first, and the runtime's own `registerExtension` takes only the first
registration of a name - the real file's arrival is then a no-op, its banner
never shows and nothing of it runs. The reverse is the thing to avoid: if the
real extension registers first, it wins and this resource does nothing.

### Deliberate gaps

- **Their vendors' check-consent endpoints** are left unblocked. A page names
  one with `<amp-consent type="...">` and their extension holds the url;
  nothing here asks for any of them, and a rule per vendor would be a second
  thing to keep in step with their table.
- **The runtime is left alone.** `v0.mjs` and `v0.js` are the whole page on an
  AMP document.

## iubenda

`cdn.iubenda.com/cs/iubenda_cs.js`, which is a 4KB loader: it reads
`_iub.csConfiguration`, installs `window._cmp.pubSub`, sets a few `_iub`
fields and fetches the real thing -

```js
"https://cdn.iubenda.com/cookie_solution/iubenda_cs/1.111.1/core-" + o.lang + ".js"
```

— 450KB of it. Replace the loader and neither arrives.

**Their record**, which is what stops the banner coming back, built the way
their own `getConsentObj` builds it and written where theirs is: a cookie named
`_iub_cs-` plus their storage id, URL-encoded because their own converter
encodes a value that looks like JSON for a cookie and leaves it decoded for
`localStorage`.

```json
{"timestamp":"2026-10-06T00:00:00.000Z","version":"1.111.1",
 "purposes":{"1":true,"2":false,"3":false,"4":false,"5":false}}
```

Their five purposes, from their own `per_purpose` table: 1 necessary,
2 functionality, 3 experience, 4 measurement, 5 marketing. Purpose 1 is true in
every mode because their own `storeConsent` forces it, and a tenant without
`perPurposeConsent` gets their simple form, `"consent": false`, instead. The
storage id is `"s" + siteId` where `storage.useSiteId` is on and the
`cookiePolicyId` otherwise, and `storage.type` - per item, with a group default
behind it - picks between the cookie and `localStorage`, read as their core
reads it since 1.0.15: `"cookie"`, `"local_storage"`, or `"all"` for both, in
any case. Where a record already
sits in the other one it is overwritten there too, because with their
`autoSync` on the one left behind would be read back.

Their preference id is **not** minted: `cons.rand` comes from their consent-log
server, and a record without it simply has no preference id, which is a shape
their own `getPreferenceId` handles. An existing one is carried over.

**Their callbacks** fire in the order their own code fires them for a stored
decision, including the two quirks worth copying: `onReady` is called with
`consent.consent` as its argument, and `onConsentRead` falls back to
`onConsentGiven` where consent was given and no `onConsentRead` is defined -
which is how a page's `onConsentGiven` fires on a return visit.

**Google consent mode** is theirs as well, mapping and sender both: `gtag`
where the page has one, their `template` pair at `_iub.gtmDataLayer` and
`_iub.gtmDataLayerV2` where the tenant asked for it, and the data layer their
`googleConsentModeDataLayerName` names otherwise.

| signal | purpose |
| --- | --- |
| `analytics_storage` | 4 |
| `ad_storage`, `ad_personalization`, `ad_user_data` | 5 |
| `functionality_storage`, `security_storage` | 2 |
| `personalization_storage` | 3 |

### Their auto-blocker stays

`cs.iubenda.com/autoblocking/<siteId>.js` is the file parking the trackers: it
rewrites a tag's `src` into `data-suppressedsrc` and marks it
`_iub_cs_activate` before anything runs. **Blocking it would let every tracker
load unparked**, so nothing here touches it, and the reject resource leaves
what it parked exactly where it is.

`iubenda-reject-unblock.js` frees those tags by their own markers, and the pass
runs again as the document arrives because this resource stands in for a script
in `<head>` and the parked tags are below it. Their suppressed reader is
`data-suppressed<attr>` → `suppressed<attr>` → `<attr>`, and their own
activators call it with **`href`** for a link, **`poster`** for a video and
**`data`** for an object as well as `src` - all four are restored, and every
marker comes off the freed node.

Since 1.0.12 the rest of their activator is followed too. Only a script is
rebuilt, and the copy gets the type their blocker kept (`suppressedtype`, then
`data-iub-type`), so a parked module runs as one, and the nonce the element
holds, because a browser empties the attribute once the page is parsed and a
CSP refuses a copy without it. Everything else is freed where it stands: a
`<picture>` with its image and its sources' `srcset`, a video or audio with
the sources and tracks inside it, and an element carrying `suppressedcontent`
with that markup put back inside it. A freed inline snippet runs with
`document.write` caught, as theirs runs it: what it writes goes after it,
where a write left to the browser once the page is parsed opens the document
again and wipes it.

### The consent wall

Theirs is often run as a wall, and a wall answers to the record rather than to
the tags - freeing the parked scripts does not take it down. `iubenda-accept.js`
is the one for that case: every purpose true in their record, consent mode told
granted, and the IAB string consenting to every vendor id in the list their
loader names (`_iub.GVL3`, 189): 1 to 1679, its highest. The publisher segment
- the site's own purposes - grants only what the tenant's `tcfPublisher` names,
`"consent"` and `"li"`, as their TCF module fills it: by default nothing, so
since 1.0.14 an acceptance no longer grants the site more than theirs would. Their
`_iub.vendorsCountGVL3`, 1247, counts the vendors rather than bounding their
ids; until iubenda 1.0.8 it was taken for the ceiling, and list 179's 1223
left every vendor from 1224 up without consent. It consents on your behalf;
`iubenda-reject.js` is the default everywhere else.

### The IAB layer

Installed only where their tenant sets `"enableTcf": true`, and every constant
read off something of theirs: cmp id **123** from the IAB's published list
(their own bundle reads `_iub.IUBENDA_CMP_ID`, which arrives with the per-tenant
configuration) - or, since 1.0.11, the tenant's own `cmpId.tcf` where it sets
one, as their TCF module (`cs/tcf/versions/tcf-v2-0.31.15.js`) puts it first -
cmp version **397**, that module's own default behind the tenant's
`cmpVersion.tcf` (1.0.13; until then 1, which no iubenda page writes), vendor
list **189** from their
loader's `_iub.GVL3`, policy version **5** from their own TCF module, publisher
country `AA` because `tcfPublisherCC` is per tenant. The cookie goes under the
name their `preferenceCookie.tcfV2Name` gives it, read as their core reads it
(1.0.11): trimmed, every `%{cookie_policy_id}` in it the tenant's id, and
`euconsent-v2` where it is blank - so a stored acceptance cannot outlive the
refusal.

Their own `cs/tcf/stub-v2.js` and `cs/gpp/stub.js` are dropped by the list: each
installs a window-level API that queues every call until their core arrives, and
a stub that loads *after* this resource would overwrite a working `__tcfapi`
with one that answers nothing. Their safe mode, `cs/tcf/safe-tcf-v2.js`, is
redirected to the resource instead (1.0.11): it answers `__tcfapi` straight
from a stored string - an earlier acceptance included - before their core
arrives, and a page loads it after its configuration and ahead of the loader.
The resource lands there first, and the loader's redirect finds it installed.

### It waits for their configuration

Their loader reads `_iub.csConfiguration` synchronously and cannot work without
it, so a page always sets it above their script tag - which is where a redirect
lands. A scriptlet runs earlier than that, at document_start, before the page
has run anything. Measured before this waited: a record named `_iub_cs-` with no
tenant id, in their simple form on a per-purpose tenant, and not one of the
page's callbacks fired. Nothing is written until the configuration exists, and
an empty configuration object is not the same thing as none.

Injected twice - the network rule and the scriptlet both landing - it installs
once: the marker is the guard, and without it the page's own callbacks fired
twice and the consent-mode signals went out twice.

### Deliberate gaps

- **`__gpp` and `usprivacy`.** Their US flow writes `_iub_cs-uspr` and
  `usprivacy` and answers `__gpp` through a module of its own. Nothing here
  writes or answers either, so a US page gets the refusal above and no US
  signal.
- **Their CCPA opt-out.** `isCcpaAcknowledged` and `isCcpaOptedOut` answer
  false, which is their own default for a visitor who was never asked.
- **Global Privacy Control.** Their own `getPreferences` applies a GPC signal to
  the US purposes `s`, `sh` and `adv`. A refusal here is already stronger than
  that, and accept is an explicit choice that overrides it.
- **A granting additional-consent string.** It would need the tenant's own
  Google vendor list, which is not on the page. The refusal carries `2~~dv`, the
  shape their `gacVersion` 2 gives for consenting to nothing.

## CookieConsent (Orest Bida)

`cookieconsent.umd.js`, wherever it is served from - their GitHub tag on
jsDelivr, their npm name `vanilla-cookieconsent`, unpkg, or a copy a site hosts
itself. **Not** Osano's old library of the same common name; Osano's current CMP
has its own section above.

This is the first family here whose bundle is open source, which gave it an
oracle the others did not have: the real `cookieconsent.umd.js` 3.1.0 was run
beside the resource in the same page, with the same config, and the two were
compared - the record field for field, their `getUserPreferences`, which cookies
their auto-clear deleted, which parked tags were freed and which callbacks fired
in which order. They agreed on all of it. The self-hosted copy measured
(`csc.edu`) is byte-identical to jsDelivr's 3.1.0, same sha1, which is why one
rule by filename covers every deployment.

**Re-run against 3.3.1** (December 2026), with 3.2.1 and 3.3.0 between: a first
refusal, a returning one and a stored acceptance refused, and the accept
resource's same three, agree with theirs on events, callbacks, record and
auto-clear - `onConsent` on every load, `onFirstConsent` and `onChange` only
where theirs sends them. Their opt-in `respectGpc` refuses a first visit that
sends GPC, which the reject resource does anyway. A closer pass then found six
things their 3.2.0 to 3.3.1 do that this did not - see below; 1.0.2 does them.

**Older builds agree too.** Their 3.0.0-rc.17, 3.0.0 and 3.0.1 were run the
same way (December 2026), against the reject and reject-unblock resources: the
same nineteen-function API, `cc_cookie`, `data-category` / `data-service` and
`cc:` events, and on a first refusal, a returning one and a stored acceptance
refused, the same preferences, parked tags, auto-clear and callbacks; what
reject-unblock frees is what each frees for accept-all. The one difference is
the record's fields - 3.0.x writes no `languageCode`, and rc.17 no
`expirationTime` either - and each of them reads the fuller one written here
as a valid refusal, with no banner and `onConsent` alone. A one-off run, not
pinned: the suite pins 3.1.0 and 3.3.1.

**Their record**, and their own gate on it:

```js
e.V && _ && d !== t.revision && (e.j = !1)
e.T = !(_ && e.j && e.C && e.S && f)
```

a string `consentId`, a revision equal to the page's, a `consentTimestamp`, a
`lastConsentTimestamp` and `categories` as an array - miss any one and their
banner is back, so all of them are written:

```json
{"categories":["necessary"],"revision":0,"data":null,
 "consentTimestamp":"...","consentId":"<uuid>",
 "services":{"necessary":[]},"languageCode":"en",
 "lastConsentTimestamp":"...","expirationTime":1806989257050}
```

**The `consentId` is minted here**, which is the opposite of what this repo does
for families whose id comes from a consent-log server. Theirs is made in the
browser with `crypto.getRandomValues`, so this makes it the same way - and an
existing one is carried over with their first `consentTimestamp`.

**Their API waits for `run(config)`**, which is their own contract: the bundle
only puts `window.CookieConsent` in place, and everything - the categories, the
cookie name, the revision, the callbacks, whether they manage script tags - comes
from the config the page passes. All nineteen of their methods answer.

**Their auto-clear is done**, because it is the visible half of a refusal: a
refused category's `autoClear.cookies` are deleted their own way, host-only, the
configured domain dot-prefixed and for a `www` host the bare domain too, with a
regexp entry matched against the cookies actually there. **Their `reloadPage` is
not** - theirs reloads when a category goes from accepted to refused, and a
resource that refuses on every load would reload every load.

**Their events go to the window**, because their dispatcher is a bare
`dispatchEvent(new CustomEvent(name, {detail}))`. A first consent fires
`cc:onFirstConsent` then `cc:onConsent`; overwriting a stored acceptance fires
`cc:onConsent` and `cc:onChange` with `changedCategories` and `changedServices`,
which is what their own bundle does - measured against it.

**Bots are left alone**, because theirs leaves them alone: with their
`hideFromBots` on, a user agent matching `/bot|crawl|spider|slurp|teoma/i` or
`navigator.webdriver` makes their own `run()` return before doing anything.

### Three things their config can do

Found by running their own bundle beside the resource a second time and
comparing more of the surface:

- **`expiresAfterDays` can be a function**, and theirs calls it with the
  acceptType (`$ = () => w(e) ? e(m.o.F) : e`). A tenant writing
  `type => type === 'all' ? 365 : 30` was getting the 182-day default.
- **A service carries its own `onAccept` and `onReject`**, called from the same
  pass that runs their script tags. A refusal calls neither, because their own
  flag starts false; the unblock and accept resources call `onAccept`.
- **`setLanguage` answers `false`** for a code that is not in their
  translations *and* for one that is already current, unless `force` is passed.

### Six things their 3.3.1 does

Each measured with their 3.3.1 beside the resource, in 1.0.2:

- **A site can leave the cookie domain out** (their 3.2.0), and their eraser
  then falls back to the page's host -
  `const n = o || g.t.cookie.domain || location.hostname` - so a refused
  category's `_ga` goes host-only, on `.www.example.org` and on `.example.org`.
  This erased host-only alone, and a domain-scoped cookie outlived the refusal.
  jsdom keeps the two as one cookie, which is why the first 3.3.1 run missed it;
  the test watches the writes instead. The record itself gets no empty
  `Domain=` then, as theirs.
- **An expired localStorage record is dropped** -
  `useLocalStorage && Date.now() > (n.expirationTime || 0) && (Fe(name), n = {})` -
  so that visit is a first consent again under a new id. This read it as
  held, and fired `onConsent` alone.
- **A service the config no longer lists is not a change** (their 3.2.1). A
  stored `necessary: ["gone"]` fired `onChange` here; both their 3.1.0 and
  3.3.1 send `onConsent` alone.
- **The cookie name is matched literally** (their 3.2.0), in the reader and
  `validCookie`: a name with a `+` or `(` in it read as no record, every load.
- **`loadScript` finds an existing tag by comparing `src`** (their 3.2.0): a
  selector built from a src with a quote in it threw, and nothing loaded.

### Deliberate gaps

- **Their module build.** A page that imports `cookieconsent.esm.js` calls
  `run()` off the import, so a stub that sets `window.CookieConsent` answers
  nobody, and a bundler's copy compiled into a site's own application file
  cannot be reached at all. On either of those the banner stays.
- **No banner, so no `show()`.** Their `show`, `hide`, `showPreferences` and
  `hidePreferences` are no-ops rather than lies: nothing is built to show.
- **Their stylesheet is left alone.** With no banner built, `cookieconsent.css`
  styles nothing, and blocking it would be one more request for no reason.

## Cookie Law Info (legacy WordPress plugin)

`/wp-content/plugins/cookie-law-info/js/cookielawinfo.js` - WebToffee's "GDPR
Cookie Consent", plugin slug `cookie-law-info`, the ancestor of today's
CookieYes plugin. **Not** the hosted CookieYes script, which has its own section
here; nothing of `_ckyStore`, `cookieyes-consent` or `data-cookieyes` exists in
this one.

Every copy is served by the site itself, so one rule by path covers all of them.
The file shipped in plugin 1.0.1 to 1.6.5 - 1.6.6 replaced it with
`public/js/cookie-law-info-public-1.6.6.js` - and all nine distinct copies in
the wordpress.org repository were read, and four live ones. This is the whole
plugin: two globals, one cookie, no
script blocking, no categories, no API. It is the smallest resource in the repo.

**Their record** is one cookie, and their own constants:

```js
ACCEPT_COOKIE_NAME = 'viewed_cookie_policy'
ACCEPT_COOKIE_EXPIRE = 365
document.cookie = name+"="+value+expires+"; path=/";
```

`'yes'` from their accept, `'no'` from their decline - which only 1.5.4 and
later write, the earlier files having no decline path at all. `'no'` is what goes
in, and a stored `'yes'` is overwritten. Their banner shows on that cookie being
*absent* rather than on its value.

### Their banner is not always theirs to insert

This is the thing to know about this plugin. 1.0.1 to 1.4 prepend the markup
themselves (`jQuery('body').prepend(html)`), so replacing the file leaves nothing
in the document. **1.5 to 1.6.5 have no prepend at all** - their markup is
printed into the page by PHP and the script only wires and positions it. A live
1.6.3 page carries `#cookie-law-info-bar` and `#cookie-law-info-again`, and
their own `cli-style.css` gives the bar `position:absolute; z-index:9999` with
**no `display:none`** - their script is what hides it once the cookie exists. So
a stub that only wrote the cookie would leave a dead cookie bar on screen.

Both of theirs are taken out, by the ids their own settings name
(`notify_div_id`, `showagain_div_id`) and by their defaults where the page never
calls in. Removed rather than hidden: with no banner to reopen, a show-again tab
that does nothing is worse than no tab.

**A renamed bar is remembered** (1.0.3). Their PHP prints the bar under the
site's own `notify_div_id`, and the call that names it comes in a jQuery ready
handler, after the document - so the watch, which knew only the default ids,
left a renamed bar that a theme's AJAX page change put back. The ids their call
names are now added to the watch - exactly as their PHP prints them, every
leading `#` stripped (their `cookielawinfo_remove_hash` recurses, which 1.0.4
follows) and nothing else, and looked up with `getElementById`, which answers
from the document's id map where an `[id="..."]` selector would walk the whole
page on every pass. Since 1.0.5 the call itself takes them the same way, as
does the sweep for their two defaults: `my.bar` is that id and not `#my` with
a class, and `.promo` is printed by their PHP as `id=".promo"`, so that is the
bar taken - not the page's own `.promo` elements, which 1.0.4 removed at the
call while leaving the bar. The moment before their call cannot be
closed without reading their inline script, and is not: their stylesheet styles
the default id, so a renamed bar is an unstyled block in the footer, not an
overlay.

**The `?ver=` on their URL is not always their version.** Up to 1.5 the plugin
enqueues the file with no version, so WordPress appends its own: live copies at
`?ver=3.3.2` and `?ver=4.1.10` are WordPress core versions on sites running a
plugin from 1.0.1 to 1.4 (both prepend, and are byte-identical). From 1.5.3 it
passes its own, so `?ver=1.5.4` and `?ver=1.6.3` are the plugin's. 1.0.1 also
takes `cli_show_cookiebar(html, json_payload)` as two arguments; the resource
then finds no settings object and sweeps the default ids, which is all there is
on a page whose plugin prepends.

### It cannot be blocked instead

The page calls their function from an inline script:

```js
cli_show_cookiebar({
    html: '<div id="cookie-law-info-bar">...</div>',
    settings: '{"notify_div_id":"#cookie-law-info-bar", ...}'
});
```

With the file gone that is a `ReferenceError`, and it takes the rest of that
inline block with it - on the sites sampled the call sits inside a jQuery ready
handler shared with other plugins. Their other global, `l1hs`, goes back in for
the same reason (it normalises a colour to a leading `#`, and their own file
calls it with `settings.text` and `settings.border`).

### Deliberate gaps

- **The modern plugin's own script** is a different resource.
  `cookie-law-info-public.js` parks scripts (`data-cli-class`, `text/plain`) and
  writes `cookielawinfo-checkbox-<category>` cookies beside this one. None of
  the four sites sampled ships it; a site that does wants
  `webtoffee-reject.js`, in the next section.
- **No accept variant.** Nothing is gated behind consent in any version of this
  plugin, so there is nothing an acceptance would release.
- **Their stylesheet is left alone.** `cli-style.css` styles a bar that is no
  longer there.
- **Once per page.** A second copy finds `window.cookieLawInfoRR` from the
  first, says `kept=` and writes nothing - the first one's watcher already
  covers the whole page.

## WebToffee GDPR Cookie Consent (the current plugin)

`/public/js/cookie-law-info-public.js` - the same vendor as the legacy section
above, and a different piece of software: categories, a documented API, a real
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
  compares it.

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

### Which category is theirs to keep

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

### Their banner is server-rendered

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

### Their event goes to the document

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

### Their blocker, after a refusal

Theirs releases parked tags on every load, and a refusal does not keep all of
them parked: a script whose `data-cli-script-type` is one of
`Cli_Data.strictlyEnabled` and whose tag says `data-cli-block="false"` runs
whatever was decided. `webtoffee-reject` releases those too, and nothing else -
iframes and images stay parked, as theirs keep them. `webtoffee-reject-unblock`
releases everything but the "do not sell" tags below.

A released script is typed `text/javascript`, as theirs is:
`data-cli-script-type` is the category, not a MIME type. It runs from its own
`src`, which is where theirs looks, or from `data-cli-src` where that is all the
tag carries. Read off their 2.6.6 file.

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

### CCPA, and Global Privacy Control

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

### Nothing is logged

Their `saveLog` posts the consent to `admin-ajax.php` with
`action=wt_cli_log_consent`. The stub's `saveLog` is a no-op and the endpoint is
left alone in the filter list, because it is the site's own WordPress endpoint
and everything else on the page uses it too.

### Their stylesheets are left alone

Three ship with the plugin, and none needs replacing:

- `public/css/cookie-law-info-public.css` and `cookie-law-info-gdpr.css` style
  the bar and the settings modal - markup this resource removes, so they style
  nothing.
- `public/css/cookie-law-info-table.css` has to stay. It styles their
  `[cookie_audit]` shortcode, which is the cookie table a privacy page puts in
  its own content; `cbu.edu`'s privacy page renders seven `cookielawinfo-row`
  elements with it. Blocking that stylesheet would wreck page content that has
  nothing to do with the banner.

### Deliberate gaps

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

### One engine, two WordPress plugins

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
carried into this site's record (1.1.9).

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

## ConnectHolland CookieConsentBundle (Symfony)

`/bundles/chcookieconsent/js/cookie_consent.js` (the rule matches from
`/chcookieconsent/` on, for a theme's own copy deeper in, such as expodom.hu's
`/bundles/_themes/expodom/hu/chcookieconsent/...`) - composer package
`connectholland/cookie-consent-bundle`. Every Symfony app publishes a bundle's
assets under the same path, so one rule by path covers every site that uses it.

**Their server writes the consent**, which makes this family a different shape
from every other one here. Their script stores nothing at all: it POSTs the
banner's form over XHR, and the `Set-Cookie` headers on that response are the
record. Their Twig helper then decides server-side, at render time, whether a
tracker goes into the page:

```twig
{% if cookie_consent_is_category_allowed('analytics') %}
```

So there is nothing parked in the page for an un-block to free, and the refusal
has to be in their cookies before the next render.

**Their record**, from their own `Cookie/CookieHandler.php` and
`Enum/CookieNameEnum.php`:

```php
Cookie_Consent              date('r')
Cookie_Consent_Key          the visitor's existing key, else uniqid()
Cookie_Category_<category>  the string true or false
```

A year out, `path=/`, host-only, `SameSite=Lax` - and **no `Secure` flag**,
even on an https page. That last one is measured rather than read: their
Symfony `Cookie` is built with a null secure flag, which resolves to
`Response::prepare`'s secure default, which is the request as the *app* sees
it, and behind a proxy without `trusted_proxies` that is not secure. What
their server actually sets on the live page:

| Name | Value | Path | HttpOnly | Secure | SameSite |
| --- | --- | --- | --- | --- | --- |
| `Cookie_Category_analytics` | `false` | `/` | yes | - | Lax |
| `Cookie_Category_marketing` | `false` | `/` | yes | - | Lax |
| `Cookie_Category_tracking` | `false` | `/` | yes | - | Lax |
| `Cookie_Consent` | `Tue, 06 Oct 2026 08:00:20 +0000` | `/` | yes | - | Lax |
| `Cookie_Consent_Key` | `6ac4aa94b9c7f` | `/` | yes | - | Lax |

So no `Secure` here either - which is also what a refusal wants, because a
cookie without it is sent on both schemes and their server reads it either
way.

Their stamp is their **server's** clock, so its offset is per deployment and
not knowable from a page - `+0000` on trapicheos.net, `+0200` on
zoo-frankfurt.de. This writes UTC: their server only checks that the cookie is
there, and the visitor's own zone is the one offset worth not writing, because
it would hand their server a timezone it is not otherwise given.

Their gate is an exact compare:

```php
return $request->cookies->get(CookieNameEnum::getCookieCategoryName($category))
    === 'true';
```

and their banner shows on `Cookie_Consent` being *absent* rather than on its
value, so writing it is what stops the banner coming back.

### The oracle is what their own button posts

Their file stores nothing, so there is nothing of theirs to compare cookies
with - but their click handler posts the answer, and their server turns that
body into exactly those cookies. Their real `cookie_consent.js` was loaded onto
the live banner markup with `XMLHttpRequest` stubbed and their refusal button
clicked:

```
POST /cookies/save
cookie_consent[analytics]=false&cookie_consent[tracking]=false
&cookie_consent[marketing]=false&cookie_consent[_token]=...
&cookie_consent[use_only_functional_cookies]=
```

which is what the three category cookies are written from, and what pins
`serializeForm` in the tests.

### Their categories come off their form

`categories` is a config list - `Enum/CategoryEnum.php` names `analytics`,
`tracking`, `marketing` and `social_media`, their default config names the last
three, and a tenant can name one that no enum of theirs has. So the page's own
form is the authority:

```html
<input type="radio" name="cookie_consent[analytics]" value="true">
<input type="radio" name="cookie_consent[analytics]" value="false">
```

with their buttons and their CSRF token, which live in the same namespace,
skipped. Their banner renders only until `Cookie_Consent` exists, so from a
visitor's second page on there is no form; the `Cookie_Category_` cookies
already readable are the list then, so a category a filter names later is
still found and allowed. The four names are only the fallback for a page with
neither, on a first visit - their form with no category in it (teigundzeug.de)
means the site has none - and that fallback waits for the document to finish,
because their banner is parsed *after* their script tag and a fallback at that
point would refuse a category the site does not have.

A category their form will not let anyone refuse - its `false` radio
`disabled`, measured on lookandfin.com for `functional` - is written `true`,
which is what their own refusal posts. On a later page, with no form to say
so, a category named `functional`, `necessary`, `essential`, `required` or
`technical` is left as their server set it rather than refused.

### It cannot be blocked instead

Their own template puts the script tag inside the banner:

```twig
{% block script %}
    <script src="{{ asset('bundles/chcookieconsent/js/cookie_consent.js') }}"></script>
{% endblock %}
<div class="ch-cookie-consent ...">
```

and their own form theme renders both buttons through Symfony's
`button_widget`, which is `type="button"`, not `type="submit"` - measured on the
live page. Their click handler is the only thing that submits anything, so with
the file blocked the banner **cannot be dismissed at all**; and their stylesheet
gives `.ch-cookie-consent` a `z-index` of 99999 with no `position` and no
`display:none`, so it sits in the middle of the document. Their banner is
removed here, and the margins their own positioning puts on `<body>` are
cleared, as their own submit clears them - and where their banner is left,
those margins are left too, because the space the page reserved for it is
still wanted.

### Their http_only default is the one thing this cannot answer

The bundle's `http_only` option defaults to `true`, and no page is allowed to
replace an `HttpOnly` cookie. A visitor who accepted *before* installing this
cannot be walked back from the page - clearing the site's cookies is the only
way. The resource detects it (a cookie it wrote is readable, so one that reads
back as something else is theirs) and says so rather than reporting a refusal it
did not store:

```
[consent-rr] chcookieconsent-reject 1.2.1 cookie=Cookie_Consent written=0 blocked=5 ...
```

Where a site sets `http_only: false`, a stored acceptance is overwritten
normally.

**And in that state their banner is left alone.** If not one of their cookies
could be written, their own form is the only place the visitor can change the
answer, so removing it would strand them with the answer they already have.
This replaces their script, so a banner it leaves is wired as their script
wires it, once the document is parsed as theirs is: positioned, its details
toggle working, and its buttons posting their form - only on the visitor's own
click. A banner once left stays left, so a settings panel the site opens is
not taken out by a later pass. The line says which happened:

```
... written=0 blocked=5 refused=analytics,tracking,marketing allowed=none removed=0 told=0 banner=left parked=none posted=onclick ...
```

Their `cookie-consent-form-submit-successful` event stands for their click,
and their README hands it to sites to act on - a reload is the usual use - so
it fires only on the pass that answers a banner and takes it out: never on a
page with no banner, nor beside one left standing.

### A banner nobody can see is a settings panel

Measured on zoo-frankfurt.de: once a record exists, they serve the whole
banner *again*, inside the site's own

```html
<div class="cookie-consent-div" style="position: fixed; display: none;">
```

with the radios pre-set from the stored record - `open_street_map`, `podigee`
and `youtube` checked `true`, `matomo` and `kulturkurier` `false`. That is
their form kept back as a settings panel to re-open, not a banner in anyone's
way, so a banner under an inline `display: none` is left where it is. The
refusal is still written; only the markup is left.

### A banner the page adds later is the visitor's, too

Their banner is rendered by their server into the page as it is first sent,
so the first pass once the document is parsed - at the latest the one run
straight off `DOMContentLoaded` - has seen every one of those. A banner of theirs that
turns up after that was put there by the page's own script: their show route
fetched behind a "cookie settings" link, the only place left to change an
answer. Until 1.2.2 it was taken out as soon as it arrived, and their
`cookie-consent-form-submit-successful` went out with it, so a page that
reloads on that event reloaded when the visitor only opened its settings.

Such a banner is now left exactly as it came: not taken out, not answered,
and not wired - their own file wires once, at `DOMContentLoaded`, and never
touches one that comes later, so the site that adds it wires it, and wiring
it here as well would post its form twice.

### Their year is not always a year

Their `CookieHandler` asks for `P1Y` in every released version, and that is
what this asks for too - but a browser may cap what a *page* writes harder
than what a server writes. Brave caps a cookie set from JavaScript at 7 days
and one set by a response header at 6 months, which is why the live
screenshot's `Expires` reads April 2027 rather than October 2027 for their own
server-set cookies. Nothing in a resource can change that: `HttpOnly` and
header-set lifetimes are not a page's to use, so in a browser that caps, their
banner comes back when the cap runs out and this writes the refusal again.

### Allowing the categories that carry content

Their categories are content categories as often as tracking ones - a site
puts its videos, its maps and its podcast player behind them, and the gating
is server-side, so nothing is rendered in their place until the category reads
`true`. Name those categories in the filter and they go in as `true`, with
everything else still refused:

```
zoo-frankfurt.de##+js(chcookieconsent-reject, youtube, open_street_map, podigee)
```

Up to three names, `*` for all of them, case-insensitive on both sides -
their `getCookieCategoryName` pastes the site's own spelling onto the cookie,
so the cookie keeps it while the filter need not. A name the site does not use
writes nothing, and the line prints both lists so a typo shows up as a name in
neither:

```
[consent-rr] chcookieconsent-reject 1.2.1 cookie=Cookie_Consent written=5 blocked=0 refused=matomo allowed=youtube,open_street_map,podigee removed=1 told=1 ...
```

The event then carries their `save` button rather than their
`use_only_functional_cookies` one, because `save` is the button of theirs that
posts a mixed answer.

**Both lines are this same resource**, which is why it runs once: the
scriptlet carries the names at `document_start`, the generic redirect rule
keeps their real file from loading, and whichever gets there first wins while
the second copy leaves its work alone. Arguments only reach the scriptlet form
- a `$redirect=` takes none, and then the placeholders match no category and
everything is refused.

**There is no guessing from the names here.** `matomo` is an analytics tool
and reads like none of the words that would give it away, so the kind of
word list `civic-reject-unblock.js` uses would have allowed it. Name them.

### For a redirect: chcookieconsent-reject-unblock.js

A redirect carries no arguments, so where the scriptlet line is not wanted,
`chcookieconsent-reject-unblock.js` stands in for their file on the sites it is
pointed at, above the plain rule:

```
/chcookieconsent/js/cookie_consent.js$script,redirect=chcookieconsent-reject-unblock.js:10,domain=zoo-frankfurt.de
```

It is the same refusal, except that a category whose **whole name** is on a
short list of the names sites give their embeds is written `true`: `youtube`,
`youtube_nocookie`, `vimeo`, `dailymotion`, `video(s)`, `podigee`,
`podcast(s)`, `spotify`, `soundcloud`, `audio`, `open_street_map`,
`openstreetmap`, `google_maps`, `googlemaps`, `map(s)`, `media`,
`external_media`. It is a list of what to let through rather than of what to
keep out, for the reason above - so `matomo`, `kulturkurier` and any name a
site makes up stay refused, and `social_media` is not `media`. On
zoo-frankfurt.de:

```
[consent-rr] chcookieconsent-reject-unblock 1.2.1 cookie=Cookie_Consent written=7 blocked=0 refused=kulturkurier,matomo allowed=podigee,youtube,open_street_map removed=1 told=1 ...
```

A scriptlet line naming categories on the same site wins, because it runs
first and this runs once.

### Deliberate gaps

- **No separate accept variant.** Their gating is server-side, so nothing in
  the page is parked for an un-block to free, and `*` already writes `true`
  for every category their form names, which is simply consenting.
- **Nothing is posted on its own**, so their `CookieLogger` writes no
  `cookie_consent_log` row and stores no IP. The one post is the visitor's own
  click on a banner this leaves standing, as their script would send it. Their form's action is left alone in the filter list -
  on the site sampled it is `/cookies/save`, a route of the site's own.
- **Their `CustomEvent` polyfill is not reinstalled.** It is for browsers
  uBlock Origin does not run in.
- **Their stylesheet is left alone.** It styles a banner that is no longer
  there.

## Sourcepoint

`cdn.privacy-mgmt.com/unified/wrapperMessagingWithoutDetection.js`, matched by
filename because the same file is served from their preprod endpoint, from a
versioned `/unified/<version>/` path when a page asks for one with
`_sp_version`, and from a first-party host where a tenant points their own CDN
at it. The same name at the root, `cdn.privacy-mgmt.com/wrapperMessagingWithoutDetection.js`,
is a different file - their legacy wrapper - and the rule takes that too; see
below.

**One file is the whole CMP.** It is a webpack bundle whose campaign modules
are chunks it fetches itself, off its own publicPath:

```js
window._sp_.config.baseEndpoint || "https://cdn.privacy-mgmt.com"
    + "/unified/4.40.3/"
```

`ccpa`, `ccpa-gpp`, `custom`, `gdpr`, `gdpr-tcf`, `globalcmp`, `hbbtv`,
`preferences`, `usnat`, `usnat-gpp` (since 4.42.0), `usnat-uspapi`. Nothing else ever asks for them, so one
rule takes the message iframe, the privacy manager and the consent call with
it - and there is no banner left to hide, because their banner is one of those
iframes.

**The rule carries `important`**, which is unusual here and is earned: the big
lists hold a pile of exceptions for this host, because blocking it breaks the
sites that wall off behind it.

```
@@||privacy-mgmt.com^$script,domain=faz.net|focus.de|golem.de|stern.de
@@||privacy-mgmt.com^$script,domain=n-tv.de
@@||cdn.privacy-mgmt.com/wrapperMessagingWithoutDetection.js$script,domain=giga.de|spieletipps.de
```

An exception beats a plain `$redirect`, so without `important` the resource
never loads on exactly the sites it was written for. Those exceptions are there
because the page needs an answer, and an answer is what this gives it. A
site-wide allowlist of the user's own still wins.

**What their own script does with nothing to show** is the specification, the
same way Funding Choices' inactive script was for theirs. Their gdpr campaign's
`checkForMessage()` ends:

```js
executeEventCallback("onMessageReceiveData", [{messageId: 0}], "gdpr")
executeEventCallback("onConsentReady",
    [uuid, euconsent, {addtlConsent, applies, consentedToAll}], "gdpr")
```

with `onSPPMObjectReady` and `onSPReady` fired before it, then
`sp:onBeforeShowMessages` at the window carrying a `messageCount`, then
`onInteractionComplete` and `sp:onAfterShowMessages`. That order is reproduced
exactly, with `messageCount` 0.

**And at their time, not at once.** Theirs runs that pass in a
`Promise.all(...).then`, behind the campaign modules it fetches, so a listener a
page registers after their tag - through `_sp_queue`, as their own snippet
does, or on `_sp_` directly - is heard. Until 1.0.4 this ran the pass in the
same turn as the install, and such a listener missed every event. The pass now
waits for the document to be parsed, or for the next task where it already is;
`_sp_.gdpr` and `__tcfapi` are still there at once, and an SPA's
`executeMessaging` is untouched. Checked again against their wrapper at build
4.42.0, whose number `_sp_.version` now carries.

**What their pass reads, it reads every time** (1.2.1, from an independent
review). Their `m()` runs for the first pass, for each `executeMessaging` and
for a back-forward restore, and each time:

- reads `window._sp_.config` afresh - a replaced object included - drops every
  listener (`clearEventListeners`) and adds `config.events` again. Here the
  first pass only adds what the config has gained since the install, which a
  scriptlet can have run ahead of, and keeps what the page added on `_sp_`
  meanwhile; later passes clear and re-add as theirs. Their legacy wrapper
  adds the events again without clearing, and so does this, minus the
  duplicate call;
- hands `_sp_queue` over in the pass, just before `onSPPMObjectReady` (after
  it, in the legacy wrapper), and again after `destroyMessages` has emptied
  it. Until 1.2.1 the hand-off was at the install, so a page whose
  `pagehide`/`pageshow` pair called `destroyMessages` was left with a dead
  queue, and a listener queued through `_sp_queue` was added before one put
  on `_sp_` directly rather than after it, as in theirs;
- treats a campaign as present when its key is truthy - `O && ...` - so
  `gdpr: true` is a GDPR property with the TCF layer, and `usnat: 1` a US one.
  Until 1.2.1 only an object counted, and such a config was taken for the
  legacy wrapper, its callbacks a position out.

`__gpp` and `__uspapi` go up at the pass too, where their US chunk puts them -
behind the campaign fetch. Up at the install, a scriptlet's `__gpp` came
before an IAB GPP stub placed after the config, which then installs nothing
at all - no `__gppLocator` frame, no message handler - so a framed vendor had
nobody to ask. `__tcfapi` answers version `0` as well as `2`, `undefined` and
`null`, their accepted set, and replays a stub's queue whatever array-like it
pushed, as `__uspapi` does.

**Their campaigns do not answer alike**, which only reading each chunk says.
With nothing to show, their own `checkForMessage` fires:

| campaign | after `onMessageReceiveData` |
| --- | --- |
| `gdpr` | `onConsentReady [uuid, euconsent, {addtlConsent, applies, consentedToAll}]` |
| `ccpa` | `onConsentReady [uuid, uspString, {applies, gpcEnabled}]` |
| `usnat` | the same two fields as `ccpa` |
| `globalcmp` | the same again |
| `custom` | nothing else at all |
| `preferences` | nothing else at all |

So a US campaign is answered in their US shape, with `gpcEnabled` read the way
their own wrapper reads it - `navigator.globalPrivacyControl === true` - and
without the two fields their ccpa path never carries. The first draft here
fired one gdpr-shaped callback for every campaign and skipped `custom`
entirely, which would have handed a US page a `consentedToAll` their own code
never sends and left a `custom` property without the one call theirs does make.

**Their callback signature puts the campaign first**, which their docs do not
make obvious and their dispatcher does:

```js
l[name].forEach(cb => cb.call(null, category, ...args))
```

so a page's `onConsentReady` is called `(campaign, uuid, euconsent, info)`. Read
off a doc page instead, every argument a page destructures would be one
position out.

**`__tcfapi` is not in the wrapper at all** - the string does not appear in it.
It is in the `gdpr-tcf` chunk, which is why blocking the file leaves every
vendor waiting on a CMP that is never coming. The layer here answers as cmpId
6, their own default in the bundle and Sourcepoint Technologies, Inc. on the
IAB's published list, with cmpVersion 1, `isServiceSpecific` true, policy
version 5, `apiVersion` the string `"2"`, publisher country `AA` and a string
that grants nothing in any set it carries. Each of those was read out of that
chunk. Versions are taken as their `@iabtcf/cmpapi` takes them, `0`, `2`,
`undefined` and `null` with a string as its number, and `removeEventListener`
calls back `(removed, true)` (since sourcepoint 1.2.3). Their five custom
commands answer too -
`euconsentWithDisclosedVendors`, `getCustomVendorConsents`,
`postCustomConsent`, `postRejectAll` and `getVendorPurposeMapping`, the last
with `(null, false)`, which is their own failure path for it. They answer as
theirs does in every build read, 4.0.0, 4.20.0, 4.30.0, 4.40.3 and 4.42.0 -
the same here and on `_sp_.gdpr`, which shares their module:
`euconsentWithDisclosedVendors` and `getCustomVendorConsents` at once, as
theirs reads them from memory, and the three that go to their service a
microtask later, never before the caller's next line. `postRejectAll` answers
`(null, true)`, no payload, as theirs does once it is stored; until 1.0.5 it
answered the consents object, which no build of theirs ever has.

**The string carries a disclosed-vendors segment** (1.2.2): core, disclosed
vendors, publisher - the order of the IAB's encoder, and of their bundle's
`ID_TO_KEY`. TCF 2.3 makes that segment mandatory, and a vendor may read a
string without one as invalid. It is empty, as no dialog disclosed a vendor,
so a vendor has no basis here at all, legitimate interest included. TCData
carries `vendor.disclosedVendors` to match, as their `CmpApi` sets it
whenever GDPR applies, and no longer carries `outOfBand`, which theirs adds
only to a string that is not service-specific. `euconsentWithDisclosedVendors`
answers that same string.

**The US APIs** (1.1.0). Their wrapper picks one US chunk per page, from the
config, and each puts up a different pair:

| config | their chunk | puts up |
| --- | --- | --- |
| `usnat` with `includeGppApi: false` | `usnat` | neither |
| `usnat` with `includeUspApi: true` | `usnat-uspapi` | `__gpp`, `__uspapi` |
| `usnat`, otherwise | `usnat-gpp` | `__gpp` |
| `ccpa` with `includeGppApi` set | `ccpa-gpp` | `__gpp`, `__uspapi` |
| `ccpa`, otherwise | `ccpa` | `__uspapi` |
| `globalcmp` | `globalcmp` | neither |

This puts up the same, and answers each with a refusal. With `usnat` set
their loader drops `ccpa` - "ccpa module will be disabled and config ignored" -
and so does this now; until 1.1.0 both were answered.

Each chunk also fills its campaign's object on `_sp_` (1.1.5; until then they
were left empty, so a page calling one threw). `_sp_.usnat` and
`_sp_.globalcmp` get `getUserConsents`, answered at once with a refusal -
`{categories: [], vendors: []}`, so a page looking a vendor up in `vendors`
finds nothing granted - and `postRejectAll`, answered `(null, true)` a
microtask later, as theirs does once its POST is back. `_sp_.ccpa` gets the
loaders only, as theirs does. The privacy-manager loaders,
`loadPrivacyManager` and `loadPrivacyManagerModal` (and the two `Ott` ones on
`ccpa`), resolve and open nothing. Only campaigns the page runs get them:
`_sp_.ccpa` stays empty where `usnat` drops it. ibaset.com's `globalcmp`
property reads `getUserConsents` to decide on HubSpot and opens the manager
from its footer.

`__uspapi` answers `1YYN`, which is not minted by their service, as this list
said until 1.1.0: their chunks build it in the page, `getUspString(1, status,
applies, signedLspa)` for ccpa and `"1" + (sellStatus ? "YNN" : "YYN")` for
usnat. Theirs never puts up a `__uspapi` of its own - it hangs a hook on the
one the page's stub put up and takes that stub's queue, `__uspapi.a` - so
neither does this, and where the page has no stub it puts up none. Theirs
takes the stub over when its campaign has run; a scriptlet installs this the
moment the config appears, which on a page that puts its stub after its
config is before the stub exists - so it looks again at its message pass, the
point theirs would have, and every call the stub queued meanwhile is
answered.
`getCustomVendorRejects` answers `(null, false)`, their failure path when
their service is not there, and `postRejectAll` `(null, true)`.

`__gpp` is the IAB's own library in their chunks, `new CmpApi(6, 1)`: it keeps
the listeners the stub registered, under their ids, takes the stub's queue,
and sets `__gpp` whether or not a stub was there. Each of those listeners is
then told `cmpStatus` loaded and, as for a stored choice, `sectionChange`,
`cmpDisplayStatus` hidden and `signalStatus` ready, in their chunk's order -
so a vendor that registered early and waits for ready is not left waiting.
New listener ids start at 1000, as theirs do. Its section
is usnat, 7. Their `ccpa-gpp` builds it in the page from a constant -
`BVQVAAAAAgA` for a refusal - then sets the three MSPA fields from the page's
own `includeGppApi` and a GPC segment from the browser's signal, and this does
exactly that; the tests encode the expected string with `@iabgpp/cmpapi` from
their constant, not with the code under test. Their `usnat` chunks take the
string from their service instead, so the same refusal of theirs is what they
get here: sale, sharing and targeted advertising opted out. Its commands
answer as their library's do, down to `(null, false)` for what it does not
know. `onConsentReady` is handed `1YYN` for ccpa and the GPP string for a
usnat chunk with `__gpp`, as theirs is.

**Their legacy wrapper** (1.1.1). The root path still serves their pre-unified
GDPR wrapper, build `2.19.0-dev`: one file, `__tcfapi` built into it, and a
config with no campaigns in it - account, property, events. Until 1.1.1 such
a config read here as no campaigns at all, so a page on it got the `_sp_`
surface and nothing else: no `__tcfapi`, no refusal, no `onConsentReady`.
A config with no campaign is now taken for the legacy wrapper - the unified
one does nothing without a campaign, so nothing unified is lost - and
answered as it answers with nothing to show:

- `__tcfapi` refusing as cmpId 6, cmpVersion 1, service-specific - theirs is
  `new CmpApi(cmpId || 6, 1, true, customCommands)` - with the same five
  custom commands as the unified `gdpr-tcf` chunk;
- `onSPPMObjectReady`, `onMessageReceiveData [{messageId: 0}]` and
  `onConsentReady [uuid, euconsent, {addtlConsent, consentedToAll}]`, and
  nothing else: no `onSPReady`, no `onInteractionComplete`, no `sp:` events;
- called **with no campaign in front**, because their legacy dispatcher is
  `fn.apply(null, args)` - the unified shape would put every argument one out;
- `deleteConsentCookies` and `loadPrivacyManagerModal` on `_sp_` itself, where
  unified hangs them on `_sp_.gdpr`, and `_sp_.version` `2.19.0`.

No live site was found on it when this was written: giga.de and
spieletipps.de, which the big lists still hold an exception for at that path,
have moved to the unified wrapper. A config split across two script tags,
account first and campaigns in a later one, is read as legacy by a scriptlet
that runs in between - a redirect always sees it whole - so the choice is
made again at the message pass, where their own wrapper reads the config:
campaigns that have appeared by then make it unified, with the version, the
`_sp_.gdpr` methods, the US layer and the callback shape that go with it
(1.1.2).

With `isSPA`, their legacy wrapper puts nothing up until the page calls
`_sp_.executeMessaging`, and sets `_sp_.version` only when that pass starts.
contentpass, which drives Sourcepoint this way (inside-digital.de), reads a
version that is already there as "Sourcepoint already running" and never
makes the call, so the page's `onConsentReady` would never fire. Ours
therefore sets the legacy version at the same point theirs does: at install
without `isSPA`, at the pass with it (1.1.3). Any truthy `isSPA` counts,
as theirs branches on `config.isSPA ? ...` (1.1.4). The custom-vendor answer also
carries `consentedAll: false`, which both their builds include and
contentpass reads.

**Their standalone `ccpa.js`** (1.2.0). Older than either wrapper and still
served at `ccpa.sp-prod.net/ccpa.js` and `cdn.privacy-mgmt.com/ccpa.js`, it is
configured through `window._sp_ccpa` rather than `_sp_` and does nothing
without it. The same resource answers it, each half only on a page with its
own global. As theirs: `_sp_ccpa.version` `1.1.0` (their own package version -
the `2.6.10` in the file is core-js's), `requestUUID`, the two listener
methods and `delete_consent_cookies` at once; then, where theirs gets past two
calls to their service, the privacy-manager loaders (resolving, opening
nothing), the events of the branch the config picks - none by default,
`onMessageReceiveData [{msg_id: 0}]` and `onConsentReady [consentUUID,
euconsent]` with `getDnsMsgMms`, `onSPPMObjectReady` alone with
`alwaysDisplayDns` - the page's `__uspapi` stub taken and its queue answered
`1YYN`, and last `_sp_ccpa_queue` drained. `getcustomvendorrejects` answers
`(null, false)`, their own failure path: an empty list of rejected vendors
would read as nothing rejected. No live page has been seen loading it.

A scriptlet sees `_sp_ccpa` the moment it is assigned, which a page can do
before it writes the config - `window._sp_ccpa = window._sp_ccpa || {}` and
the config a line later. Theirs only ever runs after both, so this looks again
on the next task, at `DOMContentLoaded` and at `load`, and installs at the
first that finds a config (1.2.1); until then a config written that way got
nothing. Served in the GDPR wrapper's place it finds no `_sp_ccpa` and waits
for none, as theirs does: one set up later belongs to the `ccpa.js` the page
loads next, whose own copy answers it.

Two things about `__uspapi` came out of that work and apply to every
campaign. A stub's queued calls are replayed whatever array-like the stub
pushed - its `arguments` object as well as a copied array - as theirs replays
them with `apply(null, entry)`; until 1.2.0 only real arrays were, and an
early `getUSPData` from a stub that pushes `arguments` went unanswered. And
one half of the file leaves an `__uspapi` the other half put up alone, rather
than taking it as a page's stub.

**No legitimate interest is kept**, unlike the InMobi resource. That one could
read a real refusal of theirs off a sampled `euconsent-v2` and keep what it
kept; Sourcepoint's refusal string is minted by their consent service - the
campaign response carries the cookies to write - so there is no sample to copy
and nothing to justify keeping anything.

**The locator frame and the postMessage relay are the one place this does more
than they do.** Neither `__tcfapiLocator` nor `__tcfapiCall` appears in their
wrapper or in the chunk: they leave both to the IAB stub a publisher pastes
above the script tag, whose own relay forwards to whatever `window.__tcfapi`
is. So the relay goes up only where that stub had not already defined
`__tcfapi` - two replies to one `callId` being what answering alongside it
would mean - and the frame only where there is none.

**What that is decided on is the stub, not the frame.** The IAB stub installs
the function and the listener together, while a frame on its own says nothing
about who is listening: a snippet that adds the frame and no relay would, on a
frame-based check, leave every vendor inside a frame unanswered. A missing
relay is the failure that matters; a duplicate reply carrying the same answer
is not.

**The refusal is `euconsent-v2` and nothing else of theirs.** Their own script
writes no consent cookie directly: the campaign response carries a `cookies`
array and their `setCookiesAction` writes what their service says. Their
`resetUserState` names the set for a gdpr property -
`["consentUUID", "gdprApplies", "euconsent-v2"]` - and `euconsent-v2` is the
one in it that anything else reads, off an ad stack or off the `Cookie` header.
A record a visitor accepted before this was installed is cleared: the
localStorage record under `_sp_user_consent_<propertyId>`, its
`_sp_sync_consent_` twin, the legacy `_sp_user_consent` their own
`cleanOldConsent` removes, and the `consentUUID` that keys them at their
service.

**Nothing is written in their record's place.** Its key needs the `propertyId`
their own endpoint answers with, and the only thing that reads the record is
the script being replaced.

**It waits for their configuration.** A `$redirect=` install lands where their
script tag is, below the snippet that sets `window._sp_`, so the config is
already there. Injected as a scriptlet it runs before the page has run
anything, so the install waits - on the next tick, and on every pass as the
document arrives - and an `_sp_` with nothing in it is not a deployment.

### Deliberate gaps

- **Their US state sections.** `__gpp` carries the national section only.
  Their `usnat` chunks take theirs from their consent service, which picks a
  state section (California, Virginia and the rest) by where the visitor is -
  nothing the page can know.
- **A `globalcmp` or plain `usnat` string.** Their chunks for those hand
  `onConsentReady` a string from their service, and put up no US API to ask;
  it is `null` here.
- **`wrapperMessagingWithDetection.js`.** Not served: at both the root and
  `/unified/` it answers 403, as their CDN does for any file it does not have
  (checked December 2026), so there is nothing to stand in for.
- **Their standalone `ccpa.js` on a first-party host.** It is matched at
  `ccpa.sp-prod.net` and `cdn.privacy-mgmt.com` only: `ccpa.js` is too common
  a name to match anywhere, the way the wrapper is.
- **`gdprApplies`.** Their cookie says whether the regulation applies to this
  visitor, which is not an answer a visitor gave. Neither written nor cleared.
- **Their Google consent mode.** `_sp_.updateGoogleConsentMode` takes a
  callback and nothing is pushed to a page's dataLayer, because the `gcmStatus`
  their callbacks are handed is built by their service.
- **The `uuid` their callbacks carry** is `null` rather than minted: theirs is
  the id their consent service answered with, and there is no call to make.
- **Global Privacy Control.** Their own wrapper reads it for `ccpa`,
  `globalcmp` and `usnat` properties and not for `gdpr`, and a string that
  grants nothing is already everything that signal could ask for here.
- **`SameSite=None; Secure` on the cookies.** Their `setCookiesAction` writes
  consent cookies with `Path=/`, as this does, and on https adds
  `Secure=true; SameSite=None`, which sends them on cross-site requests as
  well. That part is not copied. (Until 1.2.1 this list said theirs wrote no
  path; that is only their `setCookies`, used for deletions.)

## Development

```sh
npm run build   # src/ -> dist/, one flat file per resource
npm run lint    # every source file on its own, before it is concatenated
npm test        # builds, then runs the suite against the built files
```

`lint` walks `src/` rather than naming files, because the script it replaced
named three by hand and two of them had moved. It reports a syntax error
against the file it is in rather than the resource that file was concatenated
into, flags a template literal before the bundler silently strips the line it
is on, and finds a lib under a family's `lib/` that no entry includes. CI runs
it ahead of the suite.

Each consent manager carries its own version, from `resourceVersions` in
`package.json`, so adding or fixing one never restamps another's resources. The
build substitutes `@@VERSION@@` with that family's version and refuses to ship a
file where the placeholder survived. `version` in `package.json` is the repo's
own, which is what a release and its tag are named after:

```sh
# bump the family's entry in resourceVersions if its resources changed
npm version minor --no-git-tag-version   # the repo's own version
npm run build && npm test                # dist/ carries the new number
git commit -a && git tag -a v1.3.0 -m '1.3.0 - what changed'
git push origin main --follow-tags
gh release create v1.3.0 --verify-tag --title v1.3.0 --notes-file notes.md
```

The install URLs above are pinned, so they move with each release too - the build
refuses to run while they name a different version from `package.json`, which
stops a release shipping instructions for the one before it.

Every version has a [release](https://github.com/ryanbr/consent-rr/releases),
and its tag gives a URL that never moves - useful both for pinning and as its own
cache-buster, since uBO will not refetch a URL it already has:

```
https://raw.githubusercontent.com/ryanbr/consent-rr/v1.67.36/dist/onetrust-reject.js
```

[AGENTS.md](AGENTS.md) is the working guide - the format traps, the filter-token
rules, where the values come from, and why the tests are written the way they are.

One directory per consent manager under `src/`, its shared code in that
directory's `lib/`, and `dist/` stays flat because uBO addresses a resource by
name alone.

`src/onetrust/onetrust-*.js` are thin entry points; the behaviour is in
`src/onetrust/lib/onetrust-core.js`, pulled in by a `// @include` line, so accept and
reject cannot drift apart. The build inlines it, leaving one self-contained file
per resource. `dist/` is committed, because those are the files uBO fetches.

uBO's resources format is line-based and unforgiving, and the bundler enforces
it: a **blank line ends a resource**, a line starting with `// ` or `#` is
**dropped**, and a `/// ` line is the header or a directive — so blank lines and
whole-line comments are stripped from the output, and no code line may begin
with `/// `. Resources must also stay **ASCII**,
because uBO encodes a user resource with `btoa()`. Sources may not use template
literals, since the stripping is line-based.

Tests run the built files in jsdom, parsed with the same rules uBO applies and
joined the way uBO joins several `userResourcesLocation` URLs. The TC string is
not taken on trust: `@iabtcf/core`, the IAB reference implementation, decodes it
and the tests assert which purposes, special features and vendor ranges come
back, in both directions.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
