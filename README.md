<p align="center">
  <img src="https://raw.githubusercontent.com/ryanbr/consent-rr/main/docs/consent-rr-logo.png" alt="Consent RR - Consent Resource Replacements" width="600">
</p>

# consent-rr

Cookie-consent **r**esource **r**eplacements for uBlock Origin and Brave.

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
| `onetrust-reject.js` | A stored *reject all*: `C0001` on, everything else off. Tags parked behind a category stay parked, except a captcha, which is let go whatever its category. |
| `onetrust-accept.js` | A stored *accept all*: every category on, and tags parked behind one are switched back on. |
| `cookieinformation-reject.js` | Cookie Information: the necessary category approved, everything else denied. |
| `cookieinformation-reject-unblock.js` | Cookie Information, for a site that withholds a video, a map or another embed: the same stored and sent refusal, while the page is told the functional category is on, the iframes they parked are let go - not one filed under statistic - and YouTube, Vimeo and Google Maps go in any category and any form. Other scripts and images behind marketing, statistic and unclassified stay parked. |
| `inmobi-reject.js` | InMobi Choice: a stored refusal. Nothing consented to, a TC string that says so, and `__tcfapi`, `__gpp` and `__uspapi` all answering instead of stalling. |
| `inmobi-accept.js` | InMobi Choice, granting - for a wall that keeps the page shut until the answer is yes. The purposes, special features and vendors the tenant's own configuration names, consented to. Global Privacy Control is not overruled by it: where the browser sends one, legitimate interest is still objected to and `__uspapi` still answers an opt-out. |
| `civic-reject.js` | Civic Cookie Control: every optional category the site declares recorded as `revoked`, the necessary ones untouched, and `CookieControl` answering. |
| `civic-reject-unblock.js` | Civic, for a site that withholds content until a category is on: accepts the categories that do not read as tracking, refuses the ones that do, and still refuses the IAB layer. |
| `cookiebot-reject.js` | Cookiebot: their own default state, which is already a refusal - `necessary` true, `preferences`, `statistics` and `marketing` false - with `CookieConsent` answering and parked tags left parked. |
| `cookiebot-reject-unblock.js` | Cookiebot, for a site that withholds something until a category is on: the same stored cookie and denied consent mode, while the page reads `preferences`, `statistics` and `marketing` as on, so its own checks pass and parked tags go. |
| `securiti-reject.js` | Securiti: a refusal recorded in their own `__privaci_cookie_consents`, with the API their loader parks answering instead of queueing for an SDK that never arrives. |
| `uimconsent-reject.js` | United Internet's consent wall (web.de, gmx, mail.com), as a scriptlet: the inline redirect to their full-page consent page is not sent; as the redirect for their `permission-client.js` (united-internet-media.de), no consent layer, and the page stays in their own default with no consent. |
| `lmdconsent-reject.js` | The Le Monde group's own CMP (lemonde.fr, telerama.fr, courrierinternational.com, lavie.fr, nouvelobs.com, huffingtonpost.fr): no banner and no wall, their `lmd_consent` record and `gdprConsentGiven` event saying all five of their purposes are refused, and `__tcfapi` answering their own deny-all string. |
| `lmdconsent-reject-unblock.js` | The Le Monde group's CMP, for a page whose embeds a refusal leaves off: the same refusal of ads, analytics and personalization, with their `mediaPlatforms` and `social` purposes - the videos and social posts - on. |
| `pdprivacy-reject.js` | PD Privacy Service (Mediengruppe Pressedruck's titles - augsburger-allgemeine.de, mainpost.de): no consent wall and no Usercentrics behind it, with the `PD_PS` API their pages call answering no for every vendor. |
| `transcend-reject.js` | Transcend: no banner, and the refusal recorded through airgap's own API - which leaves airgap itself in place, blocking by that refusal. |
| `trustarc-reject.js` | TrustArc (`consent.trustarc.com/notice?domain=<domain>`, the older `consent.truste.com/notice`, or CCM Pro's `/v2/notice/<cmId>`): stands in for the notice a site loads for its own domain. No banner, and their own refusal in their own cookies and localStorage, written where theirs writes them - `notice_preferences` and `notice_gdpr_prefs` at required only, their `cmapi_cookie_privacy` and tag manager blocklist, a `TAconsentID`. `truste.cma` / `PrivacyManagerAPI` answer as theirs does after it, by call and by postMessage, and their returning-visit events go to `document.body`. `__uspapi` answers opted out (`1YYN`), and a captcha their auto-blocker holds is let go. |
| `cookiescript-reject.js` | CookieScript: their own reject-all record in their cookie, their consent mode denied, and the tags their auto-blocker parked left parked. |
| `cookiescript-reject-unblock.js` | CookieScript, for a site that withholds a video, a map or another embed: the same stored and sent refusal, while the page is told their functionality category is on, every parked iframe not filed under performance is let go, and YouTube, Vimeo and Google Maps go in any category and any form. Scripts and images behind performance, targeting and unclassified stay parked. |
| `appconsent-reject.js` | AppConsent: nothing consented, `__tcfapi` answering instead of a stub nothing will replace, and the page's own callbacks told so. |
| `appconsent-accept.js` | AppConsent, granting - for a consent-or-pay wall that keeps the page shut until the answer is yes. Every purpose and vendor consented, and a vendor handed that string may act on it. |
| `ketch-reject.js` | Ketch: their 1.9MB SDK never fetched, their command queue answering a refusal, and a returning visitor's record revoked code by code. |
| `ketch-reject-unblock.js` | Ketch, for a site that withholds content until a purpose is consented to: the same stored and sent refusal, while the API tells the page every purpose is on except the tracking ones. |
| `termly-reject.js` | Termly: no banner, their own opted-in record - essential alone - with their denied Google consent mode, their consent events and WordPress Consent API bridge, and the tags a site parked for them left parked. Their auto-blocker goes with their file. |
| `pubtech-reject.js` | PubTech CMP: no banner, their publisher-cookie string with every choice off, and `__tcfapi` answering a refusal the IAB's own library agrees is one. |
| `opencmp-reject.js` | OpenCMP, Traffective's CMP: no banner and no consent-or-pay wall, a refusal in `euconsent-v2`, and `__tcfapi` answering it under their cmpId 21, with what their stub queued answered too. |
| `clickio-reject.js` | Clickio Consent: no banner, their `__lxG__consent__` answering a decided refusal - Google declined, TCF purpose 1 refused - and `__tcfapi` answering a refusal the IAB's own library agrees is one, under their cmpId 63. Their `clickioConsentEvent` is fired where their own bundle fires it and their consent queue is run. Tags a publisher parked as `type="text/clickiocmp"` are swept the way their loader sweeps them, and the ones a refusing visitor meets - their paywall conditions - are freed, while anything resting on purpose or vendor consent stays parked. |
| `clickio-accept.js` | Clickio, granting - for a page that gates an embed or an ad-funded player on the consent signal, or that parks it behind purpose consent. Every purpose and vendor consented, Google Consent Mode granted, their simplified API answering personalized ads, and the purpose-gated tags freed along with the rest. |
| `sirdata-reject.js` | Sirdata's CMP (`consentframework.com`): no banner, a refusal in `euconsent-v2`, and `__tcfapi` and their own `__sdcmpapi` answering it under their cmpId 92, with what their stub queued answered too; tags parked with `data-cmp-src` stay parked, as their refusal leaves them |
| `sirdata-reject-unblock.js` | Sirdata, for a site that withholds something until consent - Kotaku's comments: the same refusal, while every tag parked with `data-cmp-src` is freed and YouTube embeds are taken back from their video wall |
| `trustcommander-reject.js` | Commanders Act's TrustCommander banner (`cdn.trustcommander.net/privacy/`), on edf.fr and group.vig: no banner, and a refusal saved through the site's own TagCommander container, which writes their `TC_PRIVACY` record, holds its tags back by it and wakes what waits on `cact('consent.onReady')`; the choice is not logged to their servers, and Google consent mode is denied. On a tenant that runs the IAB's framework, the `__tcfapi` stub their container puts up is answered with a refusal under their cmpId 90. Redirect only. |
| `rcs-reject.js` | RCS MediaGroup's own CMP (`components2.corriereobjects.it/rcs_iabtfc2/`, or `gazzettaobjects.it`), on corriere.it, gazzetta.it and the group's other Italian titles: no pay-or-accept wall, because `window.CmpRcs` and `window.cmp` are left undefined and the page's own code that builds the wall never starts. `__tcfapi` answers a refusal under their cmpId 218, and what the page's stub queued is answered too. The refusal is stored as `euconsent-v2`, where theirs puts it, because their video player won't build without it. |
| `usercentrics-accept.js` | Usercentrics, granting - for a wall that keeps the page shut until the answer is yes. Every service the record already names is consented to, and their Google consent mode is granted. Every service in the tenant's published settings is named, on; where those cannot be read, a first visit grants nothing. On a TCF tenant the TC string still refuses: the IAB vendors are not in that file. |
| `usercentrics-reject.js` | Usercentrics: no banner, and no service consented in the record their own blocker reads - which leaves that blocker in place, blocking by it. A service a returning visitor had accepted is revoked by name. |
| `usercentrics-reject-unblock.js` | Usercentrics, for a site that withholds a map or a video: the same stored and sent refusal, while the tenant's maps and videos - Google Maps, YouTube, Vimeo, OpenStreetMap, Mapbox, Bing Maps, HERE, Amazon Web Services and Amazon Location, by the names in its published settings - are turned on. A tag manager, monitoring or anything else filed beside them stays off. |
| `didomi-reject.js` | Didomi: no banner, their own token with nothing consented - in the cookie and in localStorage, as their storage service writes both - and the three events their own refusal emits, in their order. Where the page put up their IAB stub, `__tcfapi` answers in its place with a refusal. |
| `didomi-accept.js` | Didomi, granting: every purpose they define consented, plus any the tenant named in `didomiConfig`. Content a site gates on its own purpose read is shown. Where the page put up their IAB stub, `__tcfapi` answers with a TC string that grants. |
| `complianz-reject.js` | Complianz (WordPress): their own refusal written per category under the site's own cookie prefix, with their policy id kept so the next page does not wipe it, and the tags their blocker parked left parked. |
| `complianz-reject-unblock.js` | Complianz, refusing with the embeds back: every category still denied, and a parked YouTube, Vimeo or Google Maps tag freed by the host it would load, with consent recorded for that service alone the way their own `clean_cookies` button does. A marketing tag that is not one of those embeds stays parked, and on a tenant that enabled their do-not-track switch a visitor sending GPC or DNT gets the refusal instead - Brave sends GPC by default. |
| `complianz-accept.js` | Complianz, granting: every category consented, and the elements their blocker rewrote to `data-src-cmplz` put back - script, iframe, image and stylesheet - with their content notice removed. |
| `zdconsent-reject.js` | Ziff Davis (mashable.com, speedtest.net, askmen.com): their own Deny All record, the OneTrust record underneath that their script actually reads, and the queued work a page waits on run - which blocking the file outright leaves unrun. |
| `zdconsent-accept.js` | Ziff Davis, granting - for the EU build, where nothing is consented until a visitor answers, and for an accept-or-pay site where their script rewrites OneTrust's reject button into a subscribe link. It will not overrule a GPC header. |
| `fundingchoices-reject.js` | Google Funding Choices: the inactive path their own script takes - the two iframes consumers wait on, their internal queue answering instead of collecting - plus the IAB layer it leaves out, `__tcfapi` refusing as cmpId 300 and `__uspapi` answering `1---`, or `1-Y-` where the browser sends Global Privacy Control. The `googlefc` callback queue runs, over the keys theirs releases, with the ad-block status getters answering `UNKNOWN` - their own value before detection - so a wrapper gating content proceeds without being told the browser is clean. Consent Mode v2 is answered `DENIED` on all four purposes, so a publisher forwarding the decision to gtag forwards a refusal. Their `FCCDCF` consent cookie is cleared rather than replaced, because absent is how Google's own readers read a refusal. No accept resource. |
| `sourcepoint-reject.js` | Sourcepoint's unified wrapper: one rule takes the whole CMP, because their campaign modules are chunks only that file fetches - so no message iframe, no privacy manager, no banner. The page gets the state their own script reaches with nothing to show: the `_sp_` surface, their `_sp_queue` hand-off, their event callbacks in their order, and `__tcfapi` refusing as cmpId 6. `euconsent-v2` carries the refusal; the rest of their consent state is their service's to mint, so a record a visitor accepted earlier is cleared rather than rewritten. |
| `sourcepoint-accept.js` | Sourcepoint, granting - per site, for a wall that keeps the page shut until the answer is yes. The same stand-in, with a TC string that consents to every purpose and to vendor ids 1-2000, and their `consentedAll` and `consentedToAll` saying yes. No legitimate interest, no special feature, no Google additional consent; a US campaign is still refused. |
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
| `consently-reject.js` | Consently (`app.consently.net/consently.js`), a fork of CookieConsent 3.0.1 that loads its settings from its own server: their own Reject all in their own `consently` record, with a `consentId` made here - theirs comes from a consent log a blocker keeps it from, and without one their banner is back every visit - the denied consent mode default their script sends when its settings cannot load, their own `__gpp` answering both US opt-outs, and `cc:onConsent` on window. |
| `consently-reject-unblock.js` | Consently, for a site that withholds something: the same stored refusal, while the page is told every category is accepted and its own `data-category` tags are freed. |
| `cookiefirst-reject.js` | CookieFirst (`consent.cookiefirst.com`): stands in for a site's settings file, `/sites/<host>-<key>/consent.js`, or their banner. Their own Reject all in their own `cookiefirst-consent` cookie and localStorage, with a fresh timestamp. Their returning-visit events on window, and their data-layer pushes with a denied Google consent mode update. `window.CookieFirst` as theirs is after a refusal, and necessary parked tags freed, as their banner frees them on every load. |
| `cookiefirst-reject-unblock.js` | CookieFirst, for a site that withholds something: the same stored refusal and denied consent mode update, while the page is told every category is accepted and its parked tags are freed. |
| `cookietractor-reject.js` | Cookie Tractor (`cdn.cookietractor.com/cookietractor.js`, or `cdn-eu.`): stands in for their script and the site's config it loads. Their own Only necessary in their own `_cc_cookieConsent` cookie. A denied Google consent mode default and update and Microsoft UET's, their returning-visit events on window, and `window.cookieTractor` answering as theirs does after it. YouTube embeds go to `youtube-nocookie.com` and Vimeo gets `dnt=1`, as theirs does; parked tags stay parked but for necessary ones. |
| `cookielawinfo-reject.js` | The legacy Cookie Law Info plugin for WordPress (WebToffee's "GDPR Cookie Consent", not the hosted CookieYes script): their decline in their own `viewed_cookie_policy` cookie, their two globals put back because the page calls one from an inline script, and their server-rendered bar taken out - on 1.x the markup is printed by PHP and their own script is what hides it. The smallest resource here, and one rule by path covers every site that self-hosts it. |
| `webtoffee-reject.js` | WebToffee's current GDPR Cookie Consent plugin - the one with categories, an API and real script blocking, which the legacy resource above does not cover. Their refusal in all three of their records (`viewed_cookie_policy`, `cli_user_preference` and the base64 `CookieLawInfoConsent`), their non-necessary category cookies erased, their whole banner and settings modal taken out, their parked tags left parked, and their `cli_consent_update` fired at the document where theirs fires it. |
| `webtoffee-reject-unblock.js` | The same stored refusal, for a site that withholds something: the page is told every category is allowed and the tags their blocker parked are freed by their own `data-cli-src` / `data-cli-script-type` contract. |
| `webtoffee-wcc-reject.js` | WebToffee Cookie Consent 3.x (webtoffee-cookie-consent) - a different plugin from the one above: CookieYes's WordPress engine renamed. The site's own categories refused in their `wt_consent` record at the site's own cookie path, their category cookies erased, `wcc_consent_update` and their dataLayer push fired, and their Google consent mode file told denied. |
| `webtoffee-wcc-reject-unblock.js` | The same stored refusal - Google consent mode still denied - while `getWccConsent` tells the page every category is on. |
| `chcookieconsent-reject.js` | ConnectHolland's CookieConsentBundle for Symfony, where the consent is written by their *server*: their script only POSTs the banner's form, and their Twig helper gates trackers at render time. Their own refusal goes straight into their cookies - `Cookie_Consent`, `Cookie_Consent_Key` and `Cookie_Category_<category>` set to `false` - and their server-rendered banner is removed, because their own buttons are `type="button"` and blocking the file leaves a banner that cannot be dismissed. For a site that puts its videos or its maps behind a category, use `chcookieconsent-reject-unblock.js`. |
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
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/onetrust-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/onetrust-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/onetrust-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieinformation-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieinformation-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookielawinfo-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/webtoffee-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/webtoffee-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/webtoffee-wcc-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/webtoffee-wcc-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/chcookieconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/chcookieconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/inmobi-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/inmobi-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/iubenda-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/iubenda-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/iubenda-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/osano-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/civic-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/civic-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiebot-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiebot-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/securiti-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/pdprivacy-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/lmdconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/lmdconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/uimconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/transcend-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/usercentrics-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/usercentrics-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/usercentrics-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/pubtech-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/opencmp-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/clickio-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/clickio-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/sirdata-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/sirdata-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/trustcommander-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/termly-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/ketch-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/ketch-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/appconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/appconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiescript-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiescript-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/didomi-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/didomi-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/complianz-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/complianz-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/complianz-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/zdconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/zdconsent-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/fundingchoices-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/tarteaucitron-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/tarteaucitron-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieyes-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieyes-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieyes-wp-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookieyes-wp-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/consentmanager-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/consentmanager-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiez-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiez-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/sourcepoint-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/sourcepoint-accept.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/ampconsent-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/ampconsent-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/trustarc-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiefirst-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookiefirst-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/consently-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/consently-reject-unblock.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/cookietractor-reject.js
   https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/rcs-reject.js
   ```

   Then reload the filter lists (*Filter lists* → *Purge all caches* →
   *Update now*).

   Pinned to a release: the URL never moves, and it changes with each one, which
   is what makes uBO refetch - it will not ask again for a URL it already has.
   Swap the tag for `main` to track every push instead.

   Every release is on npm as well, so the same files come off a CDN if you
   would rather not fetch from GitHub - same bytes, same pinning:

   ```
   https://cdn.jsdelivr.net/npm/consent-rr@1.77.0/dist/onetrust-reject.js
   https://unpkg.com/consent-rr@1.77.0/dist/onetrust-reject.js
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
   [`filters/pdprivacy.txt`](filters/pdprivacy.txt) and
   [`filters/lmdconsent.txt`](filters/lmdconsent.txt) and
   [`filters/uimconsent.txt`](filters/uimconsent.txt) and
   [`filters/transcend.txt`](filters/transcend.txt) and
   [`filters/usercentrics.txt`](filters/usercentrics.txt) and
   [`filters/pubtech.txt`](filters/pubtech.txt) and
   [`filters/opencmp.txt`](filters/opencmp.txt) and
   [`filters/clickio.txt`](filters/clickio.txt) and
   [`filters/sirdata.txt`](filters/sirdata.txt) and
   [`filters/trustcommander.txt`](filters/trustcommander.txt) and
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

### Brave already ships these, and defaults differently

Brave carries these resources in its own list, `brave-elc-resources.txt` in
`brave/adblock-lists`, and its rules are not the ones in `filters/`. For 18
families Brave's default rule points at the **reject-unblock** build where the
rule here points at the plain **reject**:

`ampconsent`, `civic`, `consently`, `consentmanager`, `cookieconsent`,
`cookiefirst`, `cookieinformation`, `cookiescript`, `cookieyes`, `cookieyes-wp`,
`cookiez`, `iubenda`, `ketch`, `onetrust`, `sirdata`, `tarteaucitron`,
`webtoffee`, `webtoffee-wcc`.

So a `:10` filter pointing at the unblock, which several of the per-family pages
below give, is what a **uBlock Origin** reader needs and is redundant on Brave -
there the unblock is already what runs. Read the console line to tell which you
have: it names the resource. The resource versions Brave serves also lag this
repo, because its library tracks the last pull request rather than `main`.

### On Chromium, use the scriptlet form

**A `$redirect=` rule naming a *user* resource cannot work in Chrome, Brave or
Edge.** uBO serves a user resource as a `data:` URI, and Chromium refuses to
redirect a request there, so the request fails outright -
`net::ERR_UNSAFE_REDIRECT` - and neither the real script nor the replacement
loads. Firefox allows it. So on a Chromium browser, inject instead of
redirecting - same resource, same `document_start`, no redirect involved:

```
example.com##+js(transcend-reject)
```

and where the CMP's own script would otherwise still run, block it with a
plain rule beside the scriptlet rather than redirecting it:

```
||example.com/wp-content/plugins/webtoffee-gdpr-cookie-consent/public/js/cookie-law-info-public.js$script
example.com##+js(webtoffee-reject)
```

Two families will not take a block rule beside the scriptlet, for reasons on
their own pages: [Transcend](docs/transcend.md), where `airgap.js` is the half
that does the enforcing, and [AMP](docs/ampconsent.md), where blocking
`amp-consent-0.1.mjs` makes the runtime re-fetch the real extension from its
`/rtv/` url.

Every family's `filters/*.txt` carries the scriptlet line as well as the
redirect rules, and the console line is how to tell which one took.

[docs/chromium.md](docs/chromium.md) has the rest: why the redirect fails,
api by api; patching uBO so it does not; how a broad rule now reports itself;
and one line for every site instead of a line per site.

### The `extra/` resources are not in `dist/`, and are added one by one

`extra/` holds hand-maintained replacements for SDKs that are not consent
managers - `datadome.js`, `perimeterx.js`, `tealium.js`, `vwo.js`,
`optimizely.js`, `adobe-launch.js`, `application-insights.js`, `cxense.js`,
`ensighten.js`, `constructorio.js`, `liveramp-launchpad.js`. **The build never
sees them**, so none of them is in `dist/` and none is covered by the resource
URLs above. A `redirect=` rule naming one of them resolves to nothing on a
standard install: uBO blocks the request and injects no replacement, which
blanks a page as surely as a broken stub would.

To use one, add that file's own raw URL to `userResourcesLocation`, alongside
whichever `dist/` resources you already list:

```
https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/datadome.js
```

**Never put an `extra/` URL under Filter lists.** uBO reads every line of a
subscribed file as a filter, including the comments, and an example rule in a
comment can compile to a regex that matches every url - with `$xhr` on it, that
is every XHR on every site, and the page goes blank. That is a real report
rather than a hypothetical; `tools/lint.mjs` now fails any line in `dist/` or
`extra/` that could match a request, and each page in `extra/` repeats the
warning. A resource is not a filter list.

Each one's rules, and what it answers, are on its own page in `extra/`.

## Per-family notes

How each stub was read off the CMP it replaces, what it answers, what it
deliberately leaves out, and the filters for it - one page each:

| Family | Notes |
| --- | --- |
| OneTrust | [docs/onetrust.md](docs/onetrust.md) - what the stub actually does, and its deliberate gaps |
| Cookie Information | [docs/cookieinformation.md](docs/cookieinformation.md) |
| InMobi Choice | [docs/inmobi.md](docs/inmobi.md) |
| Osano | [docs/osano.md](docs/osano.md) |
| Civic Cookie Control | [docs/civic.md](docs/civic.md) |
| Cookiebot | [docs/cookiebot.md](docs/cookiebot.md) |
| Securiti | [docs/securiti.md](docs/securiti.md) |
| PD Privacy Service | [docs/pdprivacy.md](docs/pdprivacy.md) |
| Le Monde group | [docs/lmdconsent.md](docs/lmdconsent.md) |
| United Internet (web.de, gmx, mail.com) | [docs/uimconsent.md](docs/uimconsent.md) |
| Transcend | [docs/transcend.md](docs/transcend.md) |
| TrustArc | [docs/trustarc.md](docs/trustarc.md) |
| Didomi | [docs/didomi.md](docs/didomi.md) |
| Usercentrics | [docs/usercentrics.md](docs/usercentrics.md) |
| PubTech CMP | [docs/pubtech.md](docs/pubtech.md) |
| OpenCMP | [docs/opencmp.md](docs/opencmp.md) |
| Clickio | [docs/clickio.md](docs/clickio.md) |
| Sirdata | [docs/sirdata.md](docs/sirdata.md) |
| TrustCommander | [docs/trustcommander.md](docs/trustcommander.md) |
| Termly | [docs/termly.md](docs/termly.md) |
| Ketch | [docs/ketch.md](docs/ketch.md) |
| AppConsent | [docs/appconsent.md](docs/appconsent.md) |
| CookieScript | [docs/cookiescript.md](docs/cookiescript.md) |
| Complianz | [docs/complianz.md](docs/complianz.md) |
| Ziff Davis zdconsent | [docs/zdconsent.md](docs/zdconsent.md) |
| Google Funding Choices | [docs/fundingchoices.md](docs/fundingchoices.md) |
| tarteaucitron | [docs/tarteaucitron.md](docs/tarteaucitron.md) |
| CookieYes | [docs/cookieyes.md](docs/cookieyes.md) |
| consentmanager.net | [docs/consentmanager.md](docs/consentmanager.md) |
| Cookiez | [docs/cookiez.md](docs/cookiez.md) |
| AMP amp-consent | [docs/ampconsent.md](docs/ampconsent.md) |
| iubenda | [docs/iubenda.md](docs/iubenda.md) |
| CookieConsent (Orest Bida) | [docs/cookieconsent.md](docs/cookieconsent.md) |
| Consently | [docs/consently.md](docs/consently.md) |
| CookieFirst | [docs/cookiefirst.md](docs/cookiefirst.md) |
| Cookie Tractor | [docs/cookietractor.md](docs/cookietractor.md) |
| Cookie Law Info (legacy WordPress plugin) | [docs/cookielawinfo.md](docs/cookielawinfo.md) |
| WebToffee GDPR Cookie Consent (the current plugin) | [docs/webtoffee.md](docs/webtoffee.md) |
| ConnectHolland CookieConsentBundle (Symfony) | [docs/chcookieconsent.md](docs/chcookieconsent.md) |
| Sourcepoint | [docs/sourcepoint.md](docs/sourcepoint.md) |
| RCS MediaGroup (corriere.it, gazzetta.it) | [docs/rcs.md](docs/rcs.md) |

Across families:

- [docs/tcf.md](docs/tcf.md) - TCF 2.3: the disclosed-vendors segment every
  resource that answers `__tcfapi` writes.
- [docs/chromium.md](docs/chromium.md) - the scriptlet form on Chromium, in full.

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
https://raw.githubusercontent.com/ryanbr/consent-rr/v1.77.0/dist/onetrust-reject.js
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
