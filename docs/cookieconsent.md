# CookieConsent (Orest Bida)

Part of [consent-rr](../README.md).

`cookieconsent.umd.js`, wherever it is served from - their GitHub tag on
jsDelivr, their npm name `vanilla-cookieconsent`, unpkg, or a copy a site hosts
itself. **Not** Osano's old library of the same common name; Osano's current CMP
has its own page, [osano.md](osano.md).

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
sends GPC, which the reject resource does anyway; the accept resource grants
there all the same, as onetrust's does - accept is a per-site choice. A closer pass then found six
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

## Three things their config can do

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

## Six things their 3.3.1 does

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

## Deliberate gaps

- **Their module build.** A page that imports `cookieconsent.esm.js` calls
  `run()` off the import, so a stub that sets `window.CookieConsent` answers
  nobody, and a bundler's copy compiled into a site's own application file
  cannot be reached at all. On either of those the banner stays.
- **No banner, so no `show()`.** Their `show`, `hide`, `showPreferences` and
  `hidePreferences` are no-ops rather than lies: nothing is built to show.
- **Their stylesheet is left alone.** With no banner built, `cookieconsent.css`
  styles nothing, and blocking it would be one more request for no reason.
