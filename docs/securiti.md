# Securiti

Part of [consent-rr](../README.md).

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
onto it too. **How they watch it** was read off
`cookie-consent-sdk` in 1.73.x and is not what this reproduces: their first path
wraps the array, leaving `push` alone, and catches entries through a `set` trap
on numeric indices -

```js
window.SecuritiDataLayer = new Proxy(window.SecuritiDataLayer, {
    set: function(e, t, n, o) { e = Reflect.set(e, t, n, o);
        o = Number(t); return !isNaN(o) && 0 <= o && fr(o, n), e } })
```

- with a plain `push` replacement only where `Proxy` is missing, which is the
shape here. So `layer[layer.length] = entry` and `unshift(entry)` reach theirs
and not this one, and a `for..in` here reports `push` where theirs reports only
indices. Matching them means wrapping the array as they do; no page is yet known
to need it. 1.0.0 never read it, so none of those callbacks ran. Now the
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
answered - is cleared, host-only and on the domain the record goes to (1.0.4).
A visitor id and timestamp already stored are kept.

## Their auto-blocking script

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

## Deliberate gaps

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
  fetches `sdk-stub.js` and the SDK implements `__tcfapi` and `__gpp`
  (`hasSection`, `getSection`, `getField` among it). None of that is put
  back, for the same reason as Cookiebot: the identity is not in any file
  served here, and a TC string is not something to invent.
