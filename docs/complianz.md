# Complianz

Part of [consent-rr](../README.md).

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
moves a blocked frame's or image's `src` to `data-src-cmplz`, a script's to
`data-cmplz-src`, and a stylesheet's to `data-href`, and leaves a
`.cmplz-blocked-content-notice` over it; accept walks those back for LINK, IMG,
IFRAME and SCRIPT using their own attribute names, marks each `cmplz-activated`
and removes the notice. A stylesheet is freed only to a web address or one
relative to the page, as their scripts and frames already were (1.3.5). A
frame's url goes where theirs puts it (1.3.7): into the attribute its
`data-cmplz-target` names - a lazy loader's - or `src`, with `&autoplay=1`
added where that attribute's url carried it; a frame or image with
`data-deferlazy` gets `loading="lazy"`. A target is taken only as `src` or a
`data-` name, never a handler. A reject leaves all of it exactly as it is,
which is the blocking the plugin is for.

Up to 1.3.0 a parked script was read from `data-src`, which their blocker
never writes - so accept put an empty script beside each one and the real
file never loaded. 1.3.1 reads `data-cmplz-src`, with `data-src` after it.

**`data-waitfor`** (1.3.2). Their way for a parked script to wait for another:
one carrying `data-waitfor="x"` runs only once a script whose `src` contains
`x` has loaded, or an inline one whose code contains it has run. Before 1.3.2
accept freed it at once, so an inline call could run ahead of the library it
needs. Theirs keeps one waiting tag per key, so a second with the same key is
lost, and waits for ever on a match that fails to load or that it doesn't
free. Here a tag waits only while a script this resource is itself freeing
still matches, parked or loading; it goes on after an error too, and every
waiting tag runs, in document order.

**1.3.1 also follows three more of theirs.** `cmplz_set_consent` does nothing
where the value is the stored one - no cookie, no WordPress call, no
`cmplz_status_change` - as theirs returns at once; it used to tell a page's own
agreeing call as a change. `cmplz_is_service_denied` and
`cmplz_has_service_consent` read their `consented_services` record: a service
it does not name is not denied and answers for its category, so a service
filed as functional is consented, as in theirs. One it names answers the
mode - a yes the page writes there does not overturn the refusal. A
service whose name carries a `;` is left out of
that record (1.3.8): it goes into the cookie as raw JSON, and a `;` ended
the value there, so no service in it read as denied. And three
page-level functions their own integrations call from inline scripts are put
up: `cmplz_set_blocked_content_container` (Beaver Builder PowerPack, every two
seconds), `cmplz_get_services_on_page` and `cmplz_remove_placeholder`
(Elementor popups). Without them each call threw.

## complianz-reject-unblock

**The refusal, with the embeds a site most often withholds freed anyway**
(1.3.6). Reported on a WordPress site where every article's YouTube video was
gone: under a refusal their blocker's placeholder stays parked, so the visitor
is offered a "click to accept marketing cookies" button that this resource
answers no to - `cmplz_set_consent` refuses an `allow` that disagrees with the
mode, which is deliberate and stays that way. There was no middle option, so
this is it.

Which tags: a parked `iframe`, `script` or image whose url - `data-src-cmplz`,
`data-src`, `data-cmplz-src` or `data-href` - loads from YouTube, Vimeo or
Google Maps, matched by host as cookiescript's unblock matches them. Not by the
category the site filed it under: a marketing tag that is not one of those
embeds stays parked, and so does a measuring one. What the embed then loads is
still the network's to block, as anything else is. The url is freed as the page
wrote it - no rewrite to `youtube-nocookie.com`, because a page whose CSP
`frame-src` names YouTube alone would refuse that host.

**The grant is per service, which is their path and not ours.** Read off
7.5.10's `cookiebanner/js/complianz.js`, their click handler for
`.cmplz-accept-category` branches on the tenant's `clean_cookies`: with it on
they call `cmplz_set_service_consent(service, true)` and
`cmplz_enable_category('', service)` and flip no category at all, and their
`cmplz_enable_category` then removes `.cmplz-blocked-content-notice
[data-service="x"]` for that service alone and skips anything
`cmplz_is_service_denied` says no to. So this writes the same pair: every
category stays `deny`, `cmplz_has_consent('marketing')` still answers false,
and only the freed service turns true in `consented_services` and
`saved_services`. Without that second half the page would show a playing video
while their own reader told the site there was no consent for it, which is the
disagreement that makes a page believe the wrong record.

The record is written again whenever a later pass frees something: a resource
runs at document_start, so the first write happened before any of those tags
existed.

**The notice and the record follow a release, never precede it.** Their
`revive` releases a link, an image, a frame and a script and has no branch for
anything else, so noting the service first meant a tag it could not release
lost its "click to accept" button anyway and read as consented - their own
control taken away with nothing put in its place, which is the ConnectHolland
rule in reverse. A test holds an `<object>` carrying a Vimeo url: nothing
released, button kept, `consented_services` still false for it.

**And their event goes out for the freed service** (parity audit against
7.5.10). Their `cmplz_enable_category('', service)` dispatches
`cmplz_enable_category` with that service in its detail once the consent is
stored, and their own `cmplzLoadConsentAreaContent` listens for it - as do nine
of their plugin integrations, which all register
`document.addEventListener("cmplz_enable_category", ...)`: divi (twice),
elementor, hubspot, wp-rocket, lazy-loader, yotu and their own
`class-document.php`. Freeing the embed without it left every one of them
unaware the service was live. The payload is theirs field for field -
`category` reads `do_not_match`, which is what theirs substitutes for the empty
one it is called with, `categories` still answers `["functional"]`, and
`services` is the map `cmplz_get_all_service_consents` answers. Once per
service, not once per pass.

**It stands down on their own do-not-track switch.** `cmplz_do_not_track()` is
`do_not_track_enabled && ( GPC || DNT )`, and with it true their own script
shows no banner at all and their `cmplz_has_consent` stops applying the
consenttype default, reading the stored value alone - so their CMP consents to
nothing it was not explicitly told to. `-reject` does not read the signal
because a refusal is already as strong as it gets; this mode CONSENTS, so it
follows theirs, exactly as tarteaucitron's unblock follows
`handleBrowserDNTRequest`. One gate, so every branch then behaves as the plain
refusal does.

Said plainly because it is large: **Brave sends GPC by default**, so on a tenant
that ticked that box every Brave visitor gets the refusal and no embed. That is
what their own CMP does for that visitor, and being more permissive than the
script being replaced is the one thing a stub here must never be. A tenant that
left the switch off has said the signal changes nothing, and the embeds come
back there. The console line reads `embeds=dnt` when it stands down.

**One sweep a pass, and none where nothing was freed.** The observer stays for
the life of the page, so a document-wide query per embed is a cost the page pays
for ever - and that is what this did: five embeds, five
`.cmplz-blocked-content-notice` scans, plus a service map rebuilt from the
document once per event. Counted on a thousand-element page with five embeds it
was fifteen whole-document queries against the refusal's one; it is six now, and
five of those are the pass over the parked tags that freeing requires at all.
The notices come off in one sweep at the end of a pass, the map and the category
list are built once for it, and `writeRecord` hands back the service list it
already read so the map does not read it again. A test counts the sweeps,
because nothing about the result would show it.

**The surface was audited against their 7.5.10 bundle** and carries no
invention: all eighteen `cmplz_*` names this installs exist in their file. The
eighty-two it does not install are their internals - `cmplz_add_event`,
`cmplz_escape_html`, the `cmplz_fired_*` state - and none of them is called
from outside their own script anywhere in the plugin.

**The service name is read, never written into a selector.** It is the page's
own text - their own guard beside the class writer says exactly that - and
building `[data-service="..."]` out of it closed the attribute and matched
wider: measured with `data-service='a"], .cmplz-blocked-content-notice
[data-category="marketing'`, a visitor's post carrying that and an embed-host
url took away the notice for a service nobody had consented to. Each notice is
asked for its own service instead.

**Two gaps worth naming.** An embed with a category and no `data-service` is
freed on its host like any other, but there is no service to record, so a site
asking `cmplz_has_consent('marketing')` is still told no while the video plays
- their own model has nothing else to say about such a tag, and refusing to
free it would leave the visitor where they started. And the other variants are
unchanged: `complianz-reject.js` frees nothing, as before.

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

## Their TCF mode (Premium)

```
/wp-content/plugins/*/pro/tcf/build/index.js$script,redirect=noopjs
```

**With `complianz.tcf_active` on, the refusal answers `__tcfapi` too** (1.3.0). The
**accept build answers nothing**, and deliberately so as far as the layer goes:
`complianz-tcf.js` is a refusal, which writes a string granting no vendor
anything and rewrites a stored acceptance, so including it in the accept build
would answer an accept user with a refusal - worse than silence.

What was wrong until 1.3.6 was the reason given for it, which said TCF was there
"left to their build". It is not, twice over. The list redirects
`pro/tcf/build/index.js` to `noopjs`; and even unblocked their build cannot
answer, because `CmpApi.update()` is only reached from their banner script's own
decision path, and that script is the one the resource replaced. Reproduced
against the built resources on a page carrying the IAB stub, which the list does
not keep out: `complianz-reject` replaces `__tcfapi` and answers `getTCData`,
while `complianz-accept` leaves `__tcfapi` theirs and the calls sit in the stub's
queue for good.

How much it costs: `tcf_active` was read as on for two of seven tenants in
December 2026 - disclose.tv and mundo.com, the two this layer was read off - and
empty on leanlibrary.com, radio.cmc.com.hr, rambox.app and statisticsanddata.org,
with thebarn.de no longer carrying their config at all. The shipped filter list
points at the refusal, so what is affected is an opt-in accept user on a Premium
TCF site, where every TCF vendor waits on a queue nothing drains.

Closing it means a grant mode in `complianz-tcf.js` - `didomi-tcf.js` carries
both in 457 lines and is the template - and a decision on their
`cmplz_ac_string`, which this layer drops because their own save drops it when no
vendor is consented, and which an accept would have to write instead.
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
