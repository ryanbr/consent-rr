# Termly

Part of [consent-rr](../README.md).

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

**Only a tag they park, still parked, is released** (1.3.2). Their release runs
every element through `isElementManuallyBlocked` first: an `embed`, `iframe`,
`img` or `object` with a `data-src` and no `src`, a `link` with a `data-href`
and no `href`, or a `script` typed `text/plain`. Any other tag they never
release. This one released any tag, so an `<a data-categories="essential"
data-href="javascript:...">` left in a page's comments - `data-*` attributes
survive a sanitiser - came out a live `javascript:` link that ran in the site's
origin when clicked. Theirs leaves it dead, and so does this one now. Everything their
own auto-blocker parks passes the gate: it moves `src` to `data-src` and types
scripts `text/plain`. A released link takes its `data-href` only when that is
a web address or one relative to the page (1.3.5); a `data:` or `javascript:`
one is dropped. **A released script's `src` is held to the same rule** (1.3.6):
their clone is retyped `text/javascript`, so whatever lands in its `src` runs,
and a `data:` one there is code the page's own origin executes. An `img`, an
`iframe` and the rest keep the looser test, because a `data:` image is a real
inline image. So is the `src` a script parked by hand
already carries, which their clone keeps (1.3.9): one that is not a web
address stays parked.

**A captcha is released whatever it was parked under** (1.3.1). A site files a
tag by hand, and an hCaptcha or a Turnstile filed as `advertising` or
`unclassified` stayed parked under a refusal - a form nobody could send, with
no banner here to change it. A parked tag whose url - `data-src`,
`data-href`, or a `src` left in place with only the type changed - reads in its host or path
`captcha` or `turnstile`, any case, goes in as an essential one does: reCAPTCHA,
hCaptcha, Turnstile, MTCaptcha, Friendly Captcha. Its query is not read, so
`t.js?from=captcha` stays parked. Only a web address counts (1.3.3): `javascript:x//captcha` names one in its path, and a visitor's post can carry it. Their own auto-blocker never blocks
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

## Deliberate gaps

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
