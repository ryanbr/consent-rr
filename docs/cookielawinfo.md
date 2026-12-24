# Cookie Law Info (legacy WordPress plugin)

Part of [consent-rr](../README.md).

`/wp-content/plugins/cookie-law-info/js/cookielawinfo.js` - WebToffee's "GDPR
Cookie Consent", plugin slug `cookie-law-info`, the ancestor of today's
CookieYes plugin. **Not** the hosted CookieYes script, which has its own page,
[cookieyes.md](cookieyes.md); nothing of `_ckyStore`, `cookieyes-consent` or `data-cookieyes` exists in
this one.

Every copy is served by the site itself, so one rule by path covers all of them.
The file shipped in plugin 1.0.1 to 1.6.5 - 1.6.6 replaced it with
`public/js/cookie-law-info-public-1.6.6.js` - and all nine distinct copies in
the wordpress.org repository were read, and four live ones. This is the whole
plugin: two globals, one cookie, no
script blocking, no categories, no API. It is the smallest resource in the repo.

**Their record** is one cookie, and their own constants:

```js
ACCEPT_COOKIE_NAME = 'viewed_cookie_policy'
ACCEPT_COOKIE_EXPIRE = 365
document.cookie = name+"="+value+expires+"; path=/";
```

`'yes'` from their accept, `'no'` from their decline - which only 1.5.4 and
later write, the earlier files having no decline path at all. `'no'` is what goes
in, and a stored `'yes'` is overwritten. Their banner shows on that cookie being
*absent* rather than on its value.

## Their banner is not always theirs to insert

This is the thing to know about this plugin. 1.0.1 to 1.4 prepend the markup
themselves (`jQuery('body').prepend(html)`), so replacing the file leaves nothing
in the document. **1.5 to 1.6.5 have no prepend at all** - their markup is
printed into the page by PHP and the script only wires and positions it. A live
1.6.3 page carries `#cookie-law-info-bar` and `#cookie-law-info-again`, and
their own `cli-style.css` gives the bar `position:absolute; z-index:9999` with
**no `display:none`** - their script is what hides it once the cookie exists. So
a stub that only wrote the cookie would leave a dead cookie bar on screen.

Both of theirs are taken out, by the ids their own settings name
(`notify_div_id`, `showagain_div_id`) and by their defaults where the page never
calls in. Removed rather than hidden: with no banner to reopen, a show-again tab
that does nothing is worse than no tab.

**A renamed bar is remembered** (1.0.3). Their PHP prints the bar under the
site's own `notify_div_id`, and the call that names it comes in a jQuery ready
handler, after the document - so the watch, which knew only the default ids,
left a renamed bar that a theme's AJAX page change put back. The ids their call
names are now added to the watch - exactly as their PHP prints them, every
leading `#` stripped (their `cookielawinfo_remove_hash` recurses, which 1.0.4
follows) and nothing else, and looked up with `getElementById`, which answers
from the document's id map where an `[id="..."]` selector would walk the whole
page on every pass. Since 1.0.5 the call itself takes them the same way, as
does the sweep for their two defaults: `my.bar` is that id and not `#my` with
a class, and `.promo` is printed by their PHP as `id=".promo"`, so that is the
bar taken - not the page's own `.promo` elements, which 1.0.4 removed at the
call while leaving the bar. The moment before their call cannot be
closed without reading their inline script, and is not: their stylesheet styles
the default id, so a renamed bar is an unstyled block in the footer, not an
overlay.

**The `?ver=` on their URL is not always their version.** Up to 1.5 the plugin
enqueues the file with no version, so WordPress appends its own: live copies at
`?ver=3.3.2` and `?ver=4.1.10` are WordPress core versions on sites running a
plugin from 1.0.1 to 1.4 (both prepend, and are byte-identical). From 1.5.3 it
passes its own, so `?ver=1.5.4` and `?ver=1.6.3` are the plugin's. 1.0.1 also
takes `cli_show_cookiebar(html, json_payload)` as two arguments; the resource
then finds no settings object and sweeps the default ids, which is all there is
on a page whose plugin prepends.

## It cannot be blocked instead

The page calls their function from an inline script:

```js
cli_show_cookiebar({
    html: '<div id="cookie-law-info-bar">...</div>',
    settings: '{"notify_div_id":"#cookie-law-info-bar", ...}'
});
```

With the file gone that is a `ReferenceError`, and it takes the rest of that
inline block with it - on the sites sampled the call sits inside a jQuery ready
handler shared with other plugins. Their other global, `l1hs`, goes back in for
the same reason (it normalises a colour to a leading `#`, and their own file
calls it with `settings.text` and `settings.border`).

## Deliberate gaps

- **The modern plugin's own script** is a different resource.
  `cookie-law-info-public.js` parks scripts (`data-cli-class`, `text/plain`) and
  writes `cookielawinfo-checkbox-<category>` cookies beside this one. None of
  the four sites sampled ships it; a site that does wants
  `webtoffee-reject.js`, on [webtoffee.md](webtoffee.md).
    Tenants that do ship it carry the whole parking set on one tag -
    crimsontech.jp and energylandia.pl both serve `<script type="text/plain"
    data-cli-class="cli-blocker-script" data-cli-script-type="analytics"
    data-cli-block="true" data-cli-element-position="head" src=...>`.
    `data-cli-script-type` is the category, `data-cli-block` the flag and
    `data-cli-element-position` where the tag belonged; all three sit on a tag
    this resource leaves parked, and a refusal that frees none of them needs
    none of them. Named here so the scan stops reporting them, not because
    anything reads them.
- **No accept variant.** Nothing is gated behind consent in any version of this
  plugin, so there is nothing an acceptance would release.
- **Their stylesheet is left alone.** `cli-style.css` styles a bar that is no
  longer there.
- **Once per page.** A second copy finds `window.cookieLawInfoRR` from the
  first, says `kept=` and writes nothing - the first one's watcher already
  covers the whole page.
