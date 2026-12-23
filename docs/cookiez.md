# Cookiez

Part of [consent-rr](../README.md).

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
tenant delegates it to Site Kit. Checked against their build, plugin 0.0.13
from wordpress.org: `assets/build/banner.js` holds one `gtag` reference,
`window.gtag("consent","update",t)`, with no assignment to `window.gtag` and no
mention of a data layer at all - so where a page had none theirs would throw,
and the `typeof` guard here is that call without the exception.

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
