# Consently

Part of [consent-rr](../README.md).

`app.consently.net/consently.js`, which sites put in `<head>` as their install
guide gives it, with the banner's id on the tag:

```html
<script src="https://app.consently.net/consently.js" data-bannerid="..."></script>
```

Their WordPress plugin loads the same file. It is a fork of CookieConsent 3.0.1
(see [cookieconsent.md](cookieconsent.md)), but with a different contract: it
does not wait for the page to call `run(config)`. It fetches the banner's
settings from `api.consently.net/api/v1/consent-banners/public/<id>` itself.
It also carries its own script blocker, plus a TCF, GPP and US Privacy layer
and Google consent mode. The blocker keeps a registry of what it patches, so
the list is theirs rather than a reading - eleven entries, installed and
restored by the same names:

`document.createElement`, `HTMLScriptElement.src`, `Element.setAttribute`,
`Element.attachShadow`, `Image`, `fetch`, `XMLHttpRequest`,
`navigator.sendBeacon`, `WebSocket`, `EventSource` and `document.write`
(`document.writeln` with it).

None of it is reproduced - see the gaps below - but the list is what to check a
future build against.

## How it was read

Their real `consently.js` was run in jsdom against the settings two live
tenants serve: consently.net's own and dorik.com's. Their Reject all and Accept
all were clicked with their consent log answering and with it failing. Then
the record each one wrote, and the record this resource writes, were handed
back to their script on a returning visit. Both tenants are plain GDPR banners,
with no TCF, no Google consent mode and script blocking off; dorik.com's also
has its CCPA mode on.

To run it again, fetch `consently.js` and a tenant's settings into a scratch
directory, never into the repo, and serve them to the page's `fetch`.
consently.net's tenant also needs `/api/v1/vendors-list?lang=en`. A tenant that
shares its record with subdomains writes its cookie on `Domain=.<root>`, so run
the page at that tenant's own host, or the cookie is refused and nothing seems
to be stored.

## Their record

Their Reject all, as the cookie `consently`:

```json
{"categories":[],"revision":0,"data":null,"consentTimestamp":"...",
 "services":{"advertising":[],"analytics":[],"essential":[],"performance":[],
             "social":[],"unclassified":[]},
 "vendorConsents":[],"purposeConsents":[],"purposeLegitimateInterests":[],
 "specialFeatureOptions":[],"consentId":"<id>","allServices":{...},
 "consentType":"rejectAll","acceptType":"necessary","atpConsents":[],
 "lastConsentTimestamp":"...","expirationTime":<ms>}
```

The value is `encodeURIComponent`'d. The cookie lasts a year, with `Path=/`,
`SameSite=Lax`, and `Secure` on https. It is host-only unless the tenant shares
it with subdomains. With `data-storage="local"` on the tag, the same JSON goes
to localStorage under the same name instead. Where a scriptlet runs before
the tag exists, a record already in localStorage is taken to mean the same.

This resource writes that record, key for key. When their script was given it
on both tenants, it showed no banner and posted nothing. Their gate, as
measured: a record with no `consentId`, an empty one, or no
`lastConsentTimestamp` brings the banner back. `consentType` is not checked.

**The `consentId` is made here, because a blocker takes theirs away.** Theirs
comes back from their consent log, in the answer to `POST /consents`, along with
the TC and GPP strings. With that request blocked, their own Reject all writes
the record with no `consentId` at all, and the banner is back on every visit.
Their check is only that it is a non-empty string (`!!r && Ve(r)`). The shape
used is the one their API gives every other id it hands out: the 24 hex digits
of an ObjectId, seconds first. An existing one is kept, along with its first
`consentTimestamp` and its `revision`.

**Host-only, with any parent-domain copy removed.** A tenant that shares the
record writes it on `Domain=.<root domain>`, a setting in configuration this
never fetches. Where a record is already there, a copy on any parent domain of
the host is expired first. Otherwise anything that takes the first match could
read the older copy before the new one.

## What the page sees

- `cc:consently-initialized`, with no detail, then `cc:onConsent`, with
  `{framework, isCCPA, cookie}` as detail. Both go to `window` and don't
  bubble, as theirs do. They are sent once the document is parsed, because
  theirs follow a network fetch and pages listen from below the tag.
  `framework` is `tcf`, which is what their script sent on a non-TCF tenant.
- `window.Consently` is what their script blocker puts there on a site like
  these: `updateConsentFromCookie`, `unblockAll` and `getBlockingStats`. The
  same object goes on `window.__consentlyLibraryLoaded`, their own marker for
  a second copy. A page calling `Consently.unblockAll()` gets its parked tags
  freed.
- **`__gpp`, as theirs** (since consently 1.0.1). Their script puts it up on
  every tenant as it loads, GDPR ones with TCF off included, over any `__gpp`
  the page had. It is their own implementation, not the IAB's, and it is
  copied as measured, call for call:
  - One section, `usca` (8), whose two opt-outs say `1` after their Reject all,
    here in both modes.
  - `Gpc` is the browser's own signal. Theirs is whether the tenant honours
    it, which neither tenant does: a setting this never fetches.
  - It keeps nothing between calls. Every listener is number 1, a removal
    answers `false`, and a `setSection` is answered and then forgotten.
  - The callback is the last argument or there is none, and `getField` takes
    `{section, field}`. So a call in GPP's own shape (command, callback,
    parameter) to `getSection`, `getField` or `removeEventListener` gets no
    answer, from theirs or from this.
  - An unknown command, `hasSection` among them, logs their
    `Unknown __gpp command:` warning.
  - There is no `__gppLocator` frame and no relay, as theirs has none.
- `showConsentPreferences`, `showConsentUI` and `hideConsentUI` are no-ops, so
  a "Cookie settings" link doesn't throw a `ReferenceError`.
- **Google consent mode** follows what their own script does when it can't load
  the banner's settings, which is exactly the situation a replaced script is
  in. The function it calls then (`ks`) puts a consent default first in the
  data layer, with everything denied except `functionality_storage` and
  `security_storage`. It is pushed last instead where Google's tag manager is
  already running. Nothing is pushed where the page has a
  `__consentlyCallback` or a consent default of its own.
- **The page's own parked tags.** Their blocker keeps an inline
  `<script type="text/plain" data-category="...">` parked until its category is
  accepted. An external one it goes by url instead; see the gaps below. This
  resource keeps both kinds parked. The selector here is theirs, exactly. As
  measured, their Reject all left inline analytics and advertising tags parked,
  and Accept all ran them. Their
  blocker lowercases the name and frees an `essential` one, in any case, on
  every load whatever the decision, so this resource does too.
  - **reject-unblock** frees every one, in document order, as their Accept all
    does, and tells the page every category is accepted. The stored record
    still refuses.
  - Their blocker doesn't read CookieConsent's inverted `!category`: it files
    one, as it files any name it doesn't know, under `unclassified`. So their
    Reject all leaves it parked and their Accept all runs it, and so does this.
  - They are freed one at a time, in document order, and each external one
    must load or fail before the next is freed. So a parked library comes
    before the inline tag that uses it, as under their Accept all. That order
    comes from their blocker having freed the external one already, at load
    (since consently 1.0.2; before, they were all put back at once, and an
    inline tag could run ahead of a library still loading).
    A `nomodule` tag isn't waited for, because browsers with modules neither
    fetch it nor report on it. An `onload="..."` the page wrote on a tag still
    runs.
    The console line, written at `DOMContentLoaded`, counts a tag still
    waiting its turn as `queued`, apart from `parked`, which is what a refusal
    keeps (since consently 1.0.3; before, a queued tag was counted as parked).
  - Their release (`_c`) gives the tag `type="text/javascript"` and its own
    `src`, and carries CookieConsent's `data-src` and `data-type` along
    without reading them. Under their Accept all, a `data-src` tag never
    loads and a `data-type="module"` one runs as a classic script, and so it
    is here (since consently 1.0.2; before, both were honoured, so
    reject-unblock loaded scripts their own Accept all never would).
- **A copy of their script that loads after this one** takes
  `window.__consentlyLibraryLoaded` for a copy of itself, and does nothing at
  all. As measured: no request, no banner, and `window.Consently` left as this
  resource put it. That makes the scriptlet form safe where their file isn't
  blocked.

## Deliberate gaps

- **No TCF or US Privacy answer.** Their TC string comes from their consent
  log, and their `__tcfapi` goes up only where a tenant has TCF on, which
  neither tenant read has. Their `__uspapi` didn't go up on either, even for a
  US visitor. A page asking for either finds no CMP, which ad stacks take as no
  consent.
- **No GPP string.** Theirs comes from their consent log too, so `__gpp`
  answers an empty one, as theirs does with that request blocked. A stale
  string of theirs in localStorage (`consently-gpp-string`) isn't answered over
  the refusal.
- **Their CCPA mode isn't reproduced.** For a US visitor, a tenant with it on
  shows a do-not-sell banner instead. The record written here is the GDPR
  refusal; with their script gone, nothing reads the difference.
- **Their runtime blocker goes with their script, and so does everything it
  would have parked.** Tags it would have held, matched by its patterns or the
  tenant's `blockedScripts`, are left to the rest of uBlock Origin's lists.
  That is also what their own script does when its settings fail to load: it
  calls its own `unblockAll()`.
- **The six categories are their dashboard's.** Both tenants carry the same
  six. `allServices` is per tenant in theirs (consently.net's lists four), and
  their gate doesn't read it.
- **No accept resource.** Nothing seen yet needs one.
- **Not gated for a global scriptlet.** Their settings are only on the script
  tag, with no global of the page's own to wait for, so these are on the list
  in `test/global-inject.test.mjs` with most families.
- **Their blocker frees external parked tags at load, even after their Reject
  all.** It goes by the url, not the page's `data-category`. An external
  parked tag whose url isn't on their own tracker list is put back on every
  load, with no decision at all. Measured: after their Reject all, a parked
  Facebook pixel and an unknown script both ran, and only Google's tag stayed
  parked. That is a privacy bug of theirs, and it isn't copied. A refusal here
  keeps every parked tag parked, inline or external, but for an essential one.
- An inline tag that their blocker frees comes out empty: it keeps the
  attributes and loses the code. That is a bug of theirs, and isn't copied.

## Filters

```
||app.consently.net/consently.js$script,redirect=consently-reject.js
```

Both live deployments use exactly that url. For reject-unblock on one site,
give the per-site redirect a priority, so that it beats the generic rule:

```
||app.consently.net/consently.js$script,redirect=consently-reject-unblock.js:10,domain=example.com
```

On Brave this is already the default - its own list points consently at
`consently-reject-unblock.js`, so the filter above is for uBlock Origin. See
the README.
