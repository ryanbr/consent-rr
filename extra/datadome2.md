# extra/datadome2.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/datadome2.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

A second derivation of the DataDome client tag, read off **5.13.3** where
[datadome.md](datadome.md) was read off 5.12.0. That file holds the long notes -
every global, every event, every option and what each decision traded. This page
holds only what this scan measured, and what differs.

## The build it was read from

Fetched 2026-12-25 from `dd.blackhawknetwork.com`, a first-party host:

```
dd.blackhawknetwork.com/tags.js   144195 bytes   5.13.3
md5 8dd8046ecd589747dbde1d0fa4b347a4
```

Five such hosts are now known and all five answer with the same bytes, so there
is still no per-tenant customisation in the file itself. The tenant is named by
`window.ddjskey` on the page.

## What the re-read changed: nothing behavioural

Their defaults object was compared property by property against the one
`extra/datadome.js` was built from. **All 30 properties, in their order, with
their values, are unchanged** - `endpoint`, `version`, `ajaxListenerPath` of
`[{url: document.location.host}]`, `collectionPath` of `[{url: '*'}]`,
`ddResponsePage` of `"origin"`, `ddCookieSessionName` of `"ddSession"`,
`profiling` of `Profiling.DISABLED`, and the rest. So are:

- the **twelve** `dd_*` events, none added and none removed: `dd_blocked`,
  `dd_captcha_displayed`, `dd_captcha_error`, `dd_captcha_passed`, `dd_post`,
  `dd_post_done`, `dd_ready`, `dd_replay_request`, `dd_response_displayed`,
  `dd_response_error`, `dd_response_passed`, `dd_response_unload`
- the **four** cookie names: `datadome`, `datadome-det-a`, `datadome-det-d`,
  `datadome-jstag-ch`
- the globals the tag assigns, all of which this answers except `testJsData`,
  which is behind `testingMode` and so is correctly absent

That is the headline: **this is the same behaviour on a current read, not a new
decision.** Only `dd_ready` is dispatched, and only when the page asked for
events; the other eleven names describe things that did not happen here, and
faking one would make this an evasion tool. Nothing is signed, nothing is
solved, no request is made.

## What does differ

1. **Provenance** - the header, and `TAG_VERSION`, name 5.13.3.
2. **`check()` re-derives the endpoint.** Theirs does
   `this.endpoint = (t = ...).endpoint || (currentScript ? ... : default)`
   inside `check`, not only at load, so a page calling it afterwards gets the
   value recomputed - and with `document.currentScript` gone by then, that is
   their generic host. `extra/datadome.js` derived it once at load. Matching
   theirs costs nothing because nothing here fetches either way.
3. **The rules**, below, including a host that did not exist when the first
   file was written.

## The rules

```
||js.datadome.co/tags.js$script,redirect=datadome2.js
||dd.g2.com/tags.js$script,redirect=datadome2.js
||dd.reuters.com/tags.js$script,redirect=datadome2.js
||dd.viator.com/tags.js$script,redirect=datadome2.js
||dd.blackhawknetwork.com/tags.js$script,redirect=datadome2.js
```

One line per host, named. There is deliberately no generic `/tags.js` form:
that filename is far too common to wildcard, and a redirect that misfires
replaces somebody else's script with this one.

The collection endpoint is a **block, not a redirect**:

```
||api-js.datadome.co/js$xhr
||dd.blackhawknetwork.com/js$xhr
```

**Measured, 2026-12-25:** `dd.blackhawknetwork.com/js/` is POST-only JSON. A
GET answers `HTTP 405`; a POST answers `200` with

```
{"status":400,"body":"Content-Length HTTP header can not be 0"}
```

so pointing `redirect=datadome2.js` at it hands their XHR a JavaScript file
where a JSON verdict belongs. A plain block, typed `$xhr`, is the whole of what
it wants.

**Note the missing slash**, and keep it missing. A rule whose path ends in a
slash just before its options is read as a *regex* when this file is subscribed
as a filter list, and the two pipes of a host anchor become, in a regex, an
alternation with an empty branch - which matches every url there is. With
`$xhr` on it that is every XHR on every site, and the page goes blank. It
happened; `tools/lint.mjs` now fails the build over it.

On Chromium a redirect naming a user resource neither injects nor blocks, so
pair it with a plain block there - see
[docs/chromium.md](../docs/chromium.md).

## Booted

In jsdom, on a `dd.blackhawknetwork.com` page, with a `datadome` cookie and an
`ddOriginalReferrer` already set:

| | defaults | `enableTagEvents` + `exposeCaptchaFunction` |
|---|---|---|
| `DataDomeJsTag` | object, 0 keys | object, 0 keys |
| `dataDomeOptions` | 32 keys | 32 keys |
| `check()` | function | function |
| `displayDataDomeCaptchaPage` | **undefined** | function |
| `datadome` cookie | **kept** | **kept** |
| `ddOriginalReferrer` | removed | removed |
| events | none | `dd_ready`, `detail.context` `tags` |

The captcha entry points staying absent until asked for matches their own gate,
`!0===window.dataDomeOptions.exposeCaptchaFunction&&(...)`. The cookie being
kept is the guarantee: that is where a passed challenge lives, and clearing it
costs a person their pass.

## Which one to use

They are interchangeable, and running both at once is pointless - the second
sees `dataDomeProcessed` and stands down, reporting `from=adopted`. Prefer this
one for the current provenance; `extra/datadome.js` stays because people have
it in their `userResourcesLocation` already and nothing about it is wrong.
