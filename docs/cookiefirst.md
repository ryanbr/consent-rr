# CookieFirst

Part of [consent-rr](../README.md).

A site puts its own settings file in `<head>`:

```html
<script src="https://consent.cookiefirst.com/sites/<host>-<key>/consent.js"></script>
```

Their deprecated `banner.js` writes the same tag. The settings file is an
ordinary script. It sets `window.__COOKIE_BANNER_SETTINGS__` and adds their
banner as a module, `consentBanner.no-autoblock.js`. On some tenants it first
pushes a denied Google consent mode default. Where the tenant has their auto-blocker on,
it adds `consentBanner.js` instead. The banner (3.0.37 when read, 3.0.38 on
their CDN as of 2026-12-23) imports its chunks from
`consent.cookiefirst.com/banner/v<version>/`, from `static-main-no-autoblock/`
or, for the auto-blocking build, `static-main/`. A directory per build on
3.0.38, both fetched and read; the no-autoblock one held on 3.0.37 too. On a
build where it holds, the chunk path says which one a page is running.

## How it was read

Their real banner was run in headless Chrome, driven over the DevTools
protocol, against one live tenant's settings file (aboutgjirafa.com's). Their
own CDN files were let through. Their location lookup
(`edge.cookiefirst.com/prod/location`) and their consent log
(`api.cookiefirst.com/prod/consent`) were failed, never sent. Reject all and
Accept all were clicked and the next page loaded. Then records were set
before the page loaded, this resource's own among them, and handed back to
their banner.

Chrome rather than jsdom, because their banner is a module that loads its
chunks with `import()`. To run it again, fetch the settings file into a
scratch directory, never into the repo, serve the page and that file from the
request interception, and let their CDN answer the rest.

## Their record

Their Reject all writes:

```json
{"necessary":true,"performance":false,"functional":false,"advertising":false,
 "timestamp":<unix seconds>,"type":"category","version":"<widgetConfig.version>"}
```

It goes in the cookie `cookiefirst-consent`, `encodeURIComponent`'d,
host-only, with `Path=/`, `SameSite=Lax`, and `Secure` on https. The cookie
lasts the tenant's `consentLifetime` (31104000 seconds, 360 days). The same
JSON also goes to localStorage under the same name. Their consent-log POST
failing doesn't stop it, and the banner stays away.

Their gate, as measured:

- Either copy alone is enough.
- A record of another version is taken, and so is one with no `version`,
  no `type` or no `timestamp`.
- A record whose timestamp is older than `consentLifetime` is refused, and
  the banner is back.

This resource writes that record, key for key. Where their settings file ran,
the record carries its `version`; otherwise it keeps the old record's version,
if there is one. Their banner, given this record with their settings file and
nothing of this on the page, showed nothing, and sent the same returning-visit
events and data layer as after their own Reject all.

**The timestamp is fresh on every load.** A tenant's `reconsent` setting
re-asks a refusal a set number of days after its timestamp, and
`consentLifetime` expires it. Their own record keeps the timestamp of the
click. Measured on mbl.is's tenant, which re-asks after 14 days unless
performance and functional are both on: their files, given a refusal 15 days
old, brought the banner back. With this on the page first, the same old
refusal was rewritten, and their files on the next page took it with no
banner.

**Host-only, with any parent-domain copy removed.** Theirs is written on the
tenant's base domain only for consent shared across domains (`bulkConsent`).
Where a record is already there, a copy on any parent domain of the host is
expired first, so nothing that takes the first match reads the older one.

## What the page sees

- **Their events, on a returning visit.** `cf_init`, then `cf_consent_loaded`
  with the category map, then `cf_services_consent_loaded` with the map of the
  tenant's services. They go to `window` and don't bubble, as theirs do, once
  the document is parsed, which is where their module runs. Where the settings
  file was replaced, there are no services and that map is `{}`.
- **Their data layer**, in their order: `cf_init`, a gtag consent update,
  `set ads_data_redaction true`, then the `cf_consent_<key>` pushes:
  - first, one for each of the tenant's `gtm_load` services;
  - then the four categories in their order: necessary, advertising,
    performance, functional;
  - then `cf_after_consent_update`.

  A `cf_<key>_enabled` value the data layer already holds isn't pushed again,
  as theirs isn't. The update has `security_storage` granted and the rest
  denied. It goes through the page's `gtag`, or through one of theirs on the
  data layer. That layer is the one the tenant names (`integration.dataLayer`).
- **Google consent mode.** Whether a settings file pushes a default is up to
  the tenant, and can't be seen from the url. aboutgjirafa.com's pushes an
  all-denied one, twice, the second limited to the EEA, the UK and
  Switzerland. driversupport.com's
  pushes none, with consent mode on in both. Where this stands in for the
  settings file, it pushes that all-denied default where the file stood,
  unless the page has a consent default already. On a tenant whose file
  pushes none, Google is told "denied" sooner than their banner's update
  would tell it after their own Reject all, and ends in the same state.
  A visitor who hasn't chosen yet gets no default from theirs at all. The update follows at parse
  time. Where their settings file ran, the default is whatever it pushed,
  if anything.
  - Where the tenant has consent mode off, nothing about consent mode is
    pushed.
  - Where the tenant has turned updates off (`disableGCMUpdateEvents`), the
    update is skipped and `ads_data_redaction` is still set.
  - A function the page handed to `addCFGTMConsentListener` is given the
    four categories of the stored refusal instead of the update, as theirs
    is given its category map.
  - The update is the stored refusal in both modes.
- **`window.CookieFirst`** is what theirs holds after a refusal:
  - `hasConsented: true`, `stealthMode: false` and `visitorId: null`;
  - `consent`, the category map alone;
  - `acceptedServices` and `consentTimestamp`;
  - and their sixteen methods.

  The methods change nothing. Those that save a decision on theirs answer
  with a promise, as measured, so a page chaining `.then()` doesn't throw;
  here it settles at once. These are `updateConsent`, the accept and decline
  methods, `deny`, `withdrawConsent` and `fetchLatestScan`. The rest return
  nothing, as theirs do. The ones that take a name take one, as theirs do.
  `cookiefirst_show_settings` is a no-op too, so a "Cookie settings" link
  doesn't throw. `CF_visiblity`, their spelling, is `false`, as theirs is
  once there is a decision. (Since cookiefirst 1.0.1; before, every method
  returned nothing, and `CF_visiblity` wasn't set.)
- **The settings file's own functions**, where this stands in for it:
  `initCookieFirstBannerInstance`, and `CF_CUSTOM_INIT_BANNER`, which a page
  that holds the banner back calls itself later.
- **Their own switch for holding the banner back,
  `__CF_PREVENT_AUTO_BANNER_INIT`, is set** wherever no settings were there
  yet. A settings file that runs after this, as it does under the scriptlet
  form, then keeps its banner to itself rather than loading it. Measured in
  Chrome: without the switch, their banner loaded and sent every event and
  data-layer push a second time. Under reject-unblock it also told the page
  "no" after this had said "yes", and replaced `window.CookieFirst`. With the
  switch, their banner is never asked for. Where the settings file is
  replaced, nothing reads it.
- **The page's own parked tags.** On every load, decided or not, their banner
  frees each of these whose comma-listed categories are all granted:
  - `<script type="text/plain" data-cookiefirst-category="...">`;
  - `<iframe data-cookiefirst-category="..." data-src="...">`.

  Names are matched exactly, case and all. It also runs each of the tenant's
  services that are granted:
  - a `banner_load` service is the tenant's own HTML, put in a hidden
    `#cf-scripts` holder with its scripts run;
  - an `edit` service is the page's tags marked
    `data-cookiefirst-script="<key>"`.

  As measured, a necessary tag ran with no decision and after Reject all, and
  a performance one didn't. So necessary ones are freed here in every mode.
  Their release (`dn`) is copied:
  - `data-src` becomes `src`, and on a script only where that is a web address
    or one relative to the page (1.0.4, tightened in 1.0.5) - their iframe pass
    refused a `javascript:` one and both script passes didn't, so the same
    markup was parked on one tag and freed onto the other. A `data:` src on a
    script is code this origin runs, and their blocker parks network tags, so it
    is never the real url. The iframe pass refuses a `data:` one too, through
    the shared check. The `src` a tag parked by its type already carries is
    checked too, since every other attribute rides along - and where a tag
    has both, both are, since the one written last is the one that ends up
    live (1.0.8; before, a `src` after a web-address `data-src` was not);
  - a type that isn't JavaScript's becomes `application/javascript`;
  - everything else rides along;
  - all are freed at once, as theirs are.

  Tags that arrive after the resource, the whole page below it included, are
  freed as they arrive.
  - **reject-unblock** tells the page every category is accepted:
    `CookieFirst.consent`, the events and the `cf_consent_*` pushes. It frees
    every tag named only with their four categories, as their Accept all
    does. A tag with a name they don't know stays parked under both modes.
    The stored record still refuses.
  - For an `edit` service's tags, theirs would also run a live, unparked
    inline tag a second time. Only parked ones are freed here.

## Gaps

- **A tenant's services are unknown where the settings file is replaced.**
  Their names exist only in that file. So the `cf_consent_<service>` pushes a
  tenant's Google Tag Manager tags fire on don't go out. Neither do its
  `banner_load` snippets or its `edit` service tags.
  - That includes a service the tenant files as necessary, which their own
    Reject all lets through. Measured on vegascreativesoftware.com's tenant:
    after their Reject all, their banner pushed `cf_zendesk_enabled: true`
    and `false` for its five other services. In place of their file, this
    pushes none of the six, so a zendesk tag waiting on that event never
    fires.
  - It's the same as where their file is simply blocked, which is what the
    cookie lists do now.
  - Where the settings file runs and only their banner is replaced, the
    services are known and pushed as theirs are. A site that needs one could
    take a per-site rule that lets the file through, subject to "Their
    banner as a module" below.

- **Their auto-blocker is not loaded.** A tenant with it on has its settings
  file add `consentBanner.js`. That file blocks tags as they are added,
  against lists in the tenant's settings. Replacing the settings file means it
  never loads, so tags the site left for it to hold run. That is the same as
  where the file is simply blocked, which is what the cookie lists do now.
  Their auto-blocking banner itself is left alone by the filters.
- **No TCF.** A tenant with `tcfEnabled` gets no `__tcfapi` from this. None
  seen so far has it on.
- **Their banner as a module.** The banner's redirect serves a module, and a
  user resource is served as a `data:` URI, which a browser may decline to run
  as a module. Then their banner is simply blocked. The settings-file redirect
  is an ordinary script and has no such question. The settings file comes
  first in the filters for that reason, and with it replaced the banner is
  never requested.
- **Microsoft and Amazon consent signals are not sent.** These are tenant
  switches (`microsoftConsentModeEnabled`, `microsoftClarityEnabled`,
  `amazonConsentSignalEnabled`). Under a refusal theirs sends a denial to
  each:
  - `uetq.push('consent', 'update', {ad_storage: 'denied'})`;
  - Clarity's `consentv2`, both denied;
  - `amznConsent()` with ad storage and user data off.

  The defaults can come from the settings file itself. mbl.is's file has
  Google consent mode off and pushes none for Google, but pushes two
  Microsoft ones, both `uetq.push('consent', 'default', {ad_storage:
  'denied'})`. Replacing the file drops them too. Those tags
  are on the lists' block side. Where one runs anyway, it keeps whatever
  default the page itself gave it, or none.

- **The scriptlet form runs ahead of the tenant's settings.** It sees no
  settings, so it works as it does where the settings file is replaced:
  - the tenant's `banner_load` snippets and `edit` service tags don't run;
  - the service map in `cf_services_consent_loaded` and `acceptedServices`
    is `{}`;
  - the record carries no `version` beyond one an earlier record had. Their
    gate takes a record without one, as measured.

  Reading the settings again once the document is parsed would close this.
  It isn't done.
- **The switch may stop an auto-blocker too.** Under the scriptlet form,
  `__CF_PREVENT_AUTO_BANNER_INIT` holds back whatever the settings file's
  init function would load. If an auto-blocking tenant's file loads
  `consentBanner.js` from the same function, the auto-blocker is held back
  too, as it is where the settings file is replaced. Confirmed on
  stiftung-gesundheitswissen.de's file (December 2026): its
  `initCookieFirstBannerInstance()` adds `consentBanner.js`, and the file
  ends by handing that function to `CF_CUSTOM_INIT_BANNER` instead of
  calling it when `__CF_PREVENT_AUTO_BANNER_INIT` is set.
- **A page that starts the banner itself.** Under the scriptlet form, their
  settings file replaces the stand-in `CF_CUSTOM_INIT_BANNER` with its own.
  A page that calls it later therefore still loads their banner. The banner
  takes the stored refusal and stays hidden, but sends its events and
  data-layer pushes a second time.
- **A tenant can hide the banner outside the EU** (`hideOutsideEU`, as
  driversupport.com's does). The countries it adds still get the banner:
  Iceland, Norway, Switzerland and the UK on that tenant. Where their location
  lookup places the visitor anywhere else, their banner stays away. With the
  lookup failing, it showed. What it then treats the visitor
  as having chosen isn't measured here: that would mean answering their
  location lookup with a made-up country. This writes and reports the same
  refusal wherever the visitor is.

## Filters

- `||consent.cookiefirst.com/sites/*/consent.js$script,redirect=cookiefirst-reject.js`
- `||consent.cookiefirst.com/consentBanner.no-autoblock.js$script,redirect=cookiefirst-reject.js`

The chunks under `/banner/v<version>/` aren't redirected. They are ES modules
their banner imports by name, and an import of this resource would fail to
link. With either file above replaced, they are never asked for.
