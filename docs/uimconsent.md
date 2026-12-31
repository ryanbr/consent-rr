# United Internet consent wall (web.de)

```
web.de##+js(uimconsent-reject)
```

A visit to web.de without their consent cookies does not get a banner: it is
sent to a full-page consent wall, `https://web.de/consent-management/` from the
homepage and `https://web.de/magazine/consent-management/` from the magazine,
before any content. The page behind it is served whole either way.

**How the wall is reached.** An inline script, the first thing in the page's
`<head>`, builds a POST form to that page - carrying the page's own url as
`redirectUrl` or `origin` - gives the document a `<body>` to hold it, and calls
`form.submit()`. The magazine's copy skips that when their `euconsent-bypass`
cookie is set (it writes one for five minutes itself, then redirects); the
homepage's has no client-side check at all - the server writes the script into
any response whose request carried no consent cookie, and in testing it did so
even with `euconsent-bypass=1` sent, issuing a fresh bypass timestamp of its own.
So `set-cookie euconsent-bypass 1`, AdGuard's rule for mail.com, keeps the
magazine off the wall but not the homepage.

**What this does.** `uimconsent-reject` runs before that script and refuses one
submit: `form.submit()` on a POST form whose action is this origin and a path
ending in `/consent-management/`. The form, and the empty body made to hold it,
are taken out, so the parser builds the page's own body. A submit from a button
the visitor presses does not go through `form.submit()` and is left alone, as
is every other form; the footer's *Datenschutz-Einstellungen* link
(`/consent-resurface/`) still opens their settings.

**What the page then does.** The server renders the page in its own
`PRIVACY_BY_DEFAULT` mode (`ui.tcfInfo`), and their TCF API,
`dl.web.de/tcf/live/v1/js/tcf-api.js`, finds no `euconsent-v2` and answers no
consent ("applying privacy by default"). Nothing is written: no consent cookie,
no record, nothing sent to their permission service. Checked in Firefox on an
article and on the homepage in January 2027: no redirect, one body, the page's
content in it.

**Not a `$redirect=`.** The redirect is inline in the HTML; their TCF API and
permission client (`dl.web.de/permission/live/portal/v1/ppp/js/permission-client.js`)
load after it, and on the wall itself. Blocking the POST would land on uBO's
block page instead.

**Deliberate gaps.**

- **web.de only.** The same script names gmx.net, gmx.at, gmx.ch, gmx.com,
  mail.com and 1und1.de, unchecked.
- **The wall's page itself is not handled.** Reached by the footer link or by
  hand, it shows their layer as usual.
- **The server's view is unchanged.** Without a consent cookie it keeps writing
  the redirect script into its pages - apart from the few minutes after each
  visit that its own `euconsent-bypass` covers - and this refuses it each time.
