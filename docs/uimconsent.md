# United Internet consent wall (web.de, gmx, mail.com, united-internet-media.de)

```
web.de,gmx.net,gmx.at,gmx.ch,mail.com,gmx.com,gmx.es,gmx.fr,gmx.co.uk##+js(uimconsent-reject)
```

A visit to web.de without their consent cookies does not get a banner: it is
sent to a full-page consent wall, `https://web.de/consent-management/` from the
homepage and `https://web.de/magazine/consent-management/` from the magazine,
before any content. The page behind it is served whole either way.

**The same wall on their other portals, since uimconsent 1.0.1.** The script is
shared, and only the wall's address differs:

| Portal | The wall |
|---|---|
| web.de, gmx.net | this site's `/consent-management/` |
| gmx.at, gmx.ch | `https://www.gmx.net/consent-management/`, where the record for all three is kept |
| mail.com, gmx.com, gmx.es, gmx.fr, gmx.co.uk | this site's `/consentpage` |

1und1.de is named in the same script, but answered a bot challenge and is
unchecked.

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
submit: `form.submit()` on a POST form whose action is a path ending in
`/consent-management/` or `/consentpage`. The host is not asked - gmx.at and
gmx.ch post to gmx.net's - so no domain is written into the scriptlet: where it
runs is the filter's choice, and a refused submit only keeps the page where it
is. The form, and the empty body made to hold it,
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
content in it; 1.0.1 checked the same way on the homepages of gmx.net, gmx.at,
gmx.ch, mail.com, gmx.com, gmx.es, gmx.fr and gmx.co.uk.

**united-internet-media.de, since uimconsent 1.0.1: the same consent as a layer.**

```
||dl.united-internet-media.de/permission/*/ppp/js/permission-client.js$script,redirect=uimconsent-reject.js
```

There is no redirect there: the page loads their permission client and calls
`PermissionClient.init({ portal: 'uim', category: 'permission' })` itself,
which draws the layer over the page through a hidden iframe and their ad server.
That client is a file, so it is redirected, and the resource - seeing that the
script running is a `permission-client.js` tag - stands in for it:
`PermissionClient.init()` resolves, its `DEFAULT_HANDLER` answers, and no iframe,
ad-server request or layer follows. As a scriptlet it defines nothing. Checked
in Firefox in January 2027 with the request answered by the built resource: no
iframe, no page error. The footer's *Datenschutz-Einstellungen*
(`resurfaceConsent()`) then opens nothing - their settings cannot be reached
there. The rule is for that site only: on web.de and gmx the same client draws
the wall page's own layer, which their footer link opens.

**On Chromium** a `$redirect=` to a user resource fails with
`ERR_UNSAFE_REDIRECT`, and as a scriptlet this defines no client, so the rule
above does nothing there. A plain block does the same job, less quietly:

```
||dl.united-internet-media.de/permission/*/ppp/js/permission-client.js$script
```

The page's `PermissionClient.init(...)` then throws inside its own `<script>`
block, and the footer link throws when clicked; neither stops the rest of the
page, and no layer comes. Brave serves the resource itself once it is in
adblock-resources.

**Not a `$redirect=`** on web.de and gmx. The redirect is inline in the HTML; their TCF API and
permission client (`dl.web.de/permission/live/portal/v1/ppp/js/permission-client.js`)
load after it, and on the wall itself. Blocking the POST would land on uBO's
block page instead.

**Deliberate gaps.**

- **Not 1und1.de.** Its homepage answered a bot challenge, so it is unchecked.
- **The wall's page itself is not handled.** Reached by the footer link or by
  hand, it shows their layer as usual.
- **The server's view is unchanged.** Without a consent cookie it keeps writing
  the redirect script into its pages - apart from the few minutes after each
  visit that its own `euconsent-bypass` covers - and this refuses it each time.
