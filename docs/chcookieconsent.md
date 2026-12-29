# ConnectHolland CookieConsentBundle (Symfony)

Part of [consent-rr](../README.md).

`/bundles/chcookieconsent/js/cookie_consent.js` (the rule matches from
`/chcookieconsent/` on, for a theme's own copy deeper in, such as expodom.hu's
`/bundles/_themes/expodom/hu/chcookieconsent/...`) - composer package
`connectholland/cookie-consent-bundle`. Every Symfony app publishes a bundle's
assets under the same path, so one rule by path covers every site that uses it.

**Their server writes the consent**, which makes this family a different shape
from every other one here. Their script stores nothing at all: it POSTs the
banner's form over XHR, and the `Set-Cookie` headers on that response are the
record. Their Twig helper then decides server-side, at render time, whether a
tracker goes into the page:

```twig
{% if cookie_consent_is_category_allowed('analytics') %}
```

So there is nothing parked in the page for an un-block to free, and the refusal
has to be in their cookies before the next render.

**Their record**, from their own `Cookie/CookieHandler.php` and
`Enum/CookieNameEnum.php`:

```php
Cookie_Consent              date('r')
Cookie_Consent_Key          the visitor's existing key, else uniqid()
Cookie_Category_<category>  the string true or false
```

A year out, `path=/`, host-only, `SameSite=Lax` - and **no `Secure` flag**,
even on an https page. That last one is measured rather than read: their
Symfony `Cookie` is built with a null secure flag, which resolves to
`Response::prepare`'s secure default, which is the request as the *app* sees
it, and behind a proxy without `trusted_proxies` that is not secure. What
their server actually sets on the live page:

| Name | Value | Path | HttpOnly | Secure | SameSite |
| --- | --- | --- | --- | --- | --- |
| `Cookie_Category_analytics` | `false` | `/` | yes | - | Lax |
| `Cookie_Category_marketing` | `false` | `/` | yes | - | Lax |
| `Cookie_Category_tracking` | `false` | `/` | yes | - | Lax |
| `Cookie_Consent` | `Tue, 06 Oct 2026 08:00:20 +0000` | `/` | yes | - | Lax |
| `Cookie_Consent_Key` | `6ac4aa94b9c7f` | `/` | yes | - | Lax |

So no `Secure` here either - which is also what a refusal wants, because a
cookie without it is sent on both schemes and their server reads it either
way.

Their stamp is their **server's** clock, so its offset is per deployment and
not knowable from a page - `+0000` on trapicheos.net, `+0200` on
zoo-frankfurt.de. This writes UTC: their server only checks that the cookie is
there, and the visitor's own zone is the one offset worth not writing, because
it would hand their server a timezone it is not otherwise given.

Their gate is an exact compare:

```php
return $request->cookies->get(CookieNameEnum::getCookieCategoryName($category))
    === 'true';
```

and their banner shows on `Cookie_Consent` being *absent* rather than on its
value, so writing it is what stops the banner coming back.

## The oracle is what their own button posts

Their file stores nothing, so there is nothing of theirs to compare cookies
with - but their click handler posts the answer, and their server turns that
body into exactly those cookies. Their real `cookie_consent.js` was loaded onto
the live banner markup with `XMLHttpRequest` stubbed and their refusal button
clicked:

```
POST /cookies/save
cookie_consent[analytics]=false&cookie_consent[tracking]=false
&cookie_consent[marketing]=false&cookie_consent[_token]=...
&cookie_consent[use_only_functional_cookies]=
```

which is what the three category cookies are written from, and what pins
`serializeForm` in the tests.

## Their categories come off their form

`categories` is a config list - `Enum/CategoryEnum.php` names `analytics`,
`tracking`, `marketing` and `social_media`, their default config names the last
three, and a tenant can name one that no enum of theirs has. So the page's own
form is the authority:

```html
<input type="radio" name="cookie_consent[analytics]" value="true">
<input type="radio" name="cookie_consent[analytics]" value="false">
```

with their buttons and their CSRF token, which live in the same namespace,
skipped. Their banner renders only until `Cookie_Consent` exists, so from a
visitor's second page on there is no form; the `Cookie_Category_` cookies
already readable are the list then, so a category allowed later is
still found and allowed. The four names are only the fallback for a page with
neither, on a first visit - their form with no category in it (teigundzeug.de)
means the site has none - and that fallback waits for the document to finish,
because their banner is parsed *after* their script tag and a fallback at that
point would refuse a category the site does not have.

A category their form will not let anyone refuse - its `false` radio
`disabled`, measured on lookandfin.com for `functional` - is written `true`,
which is what their own refusal posts. On a later page, with no form to say
so, a category named `functional`, `necessary`, `essential`, `required` or
`technical` is left as their server set it rather than refused.

## It cannot be blocked instead

Their own template puts the script tag inside the banner:

```twig
{% block script %}
    <script src="{{ asset('bundles/chcookieconsent/js/cookie_consent.js') }}"></script>
{% endblock %}
<div class="ch-cookie-consent ...">
```

and their own form theme renders both buttons through Symfony's
`button_widget`, which is `type="button"`, not `type="submit"` - measured on the
live page. Their click handler is the only thing that submits anything, so with
the file blocked the banner **cannot be dismissed at all**; and their stylesheet
gives `.ch-cookie-consent` a `z-index` of 99999 with no `position` and no
`display:none`, so it sits in the middle of the document. Their banner is
removed here, and the margins their own positioning puts on `<body>` are
cleared, as their own submit clears them - and where their banner is left,
those margins are left too, because the space the page reserved for it is
still wanted.

## Their http_only default is the one thing this cannot answer

The bundle's `http_only` option defaults to `true`, and no page is allowed to
replace an `HttpOnly` cookie. A visitor who accepted *before* installing this
cannot be walked back from the page - clearing the site's cookies is the only
way. The resource detects it (a cookie it wrote is readable, so one that reads
back as something else is theirs) and says so rather than reporting a refusal it
did not store:

```
[consent-rr] chcookieconsent-reject 1.2.1 cookie=Cookie_Consent written=0 blocked=5 ...
```

Where a site sets `http_only: false`, a stored acceptance is overwritten
normally.

**And in that state their banner is left alone.** If not one of their cookies
could be written, their own form is the only place the visitor can change the
answer, so removing it would strand them with the answer they already have.
This replaces their script, so a banner it leaves is wired as their script
wires it, once the document is parsed as theirs is: positioned, its details
toggle working, and its buttons posting their form - only on the visitor's own
click. A banner once left stays left, so a settings panel the site opens is
not taken out by a later pass. The line says which happened:

```
... written=0 blocked=5 refused=analytics,tracking,marketing allowed=none removed=0 told=0 banner=left parked=none posted=onclick ...
```

Their `cookie-consent-form-submit-successful` event stands for their click,
and their README hands it to sites to act on - a reload is the usual use - so
it fires only on the pass that answers a banner and takes it out: never on a
page with no banner, nor beside one left standing.

## A banner nobody can see is a settings panel

Measured on zoo-frankfurt.de: once a record exists, they serve the whole
banner *again*, inside the site's own

```html
<div class="cookie-consent-div" style="position: fixed; display: none;">
```

with the radios pre-set from the stored record - `open_street_map`, `podigee`
and `youtube` checked `true`, `matomo` and `kulturkurier` `false`. That is
their form kept back as a settings panel to re-open, not a banner in anyone's
way, so a banner under an inline `display: none` is left where it is. The
refusal is still written; only the markup is left.

## A banner the page adds later is the visitor's, too

Their banner is rendered by their server into the page as it is first sent,
so the first pass once the document is parsed - at the latest the one run
straight off `DOMContentLoaded` - has seen every one of those. A banner of theirs that
turns up after that was put there by the page's own script: their show route
fetched behind a "cookie settings" link, the only place left to change an
answer. Until 1.2.2 it was taken out as soon as it arrived, and their
`cookie-consent-form-submit-successful` went out with it, so a page that
reloads on that event reloaded when the visitor only opened its settings.

Such a banner is now left exactly as it came: not taken out, not answered,
and not wired - their own file wires once, at `DOMContentLoaded`, and never
touches one that comes later, so the site that adds it wires it, and wiring
it here as well would post its form twice.

## Their year is not always a year

Their `CookieHandler` asks for `P1Y` in every released version, and that is
what this asks for too - but a browser may cap what a *page* writes harder
than what a server writes. Brave caps a cookie set from JavaScript at 7 days
and one set by a response header at 6 months, which is why the live
screenshot's `Expires` reads April 2027 rather than October 2027 for their own
server-set cookies. Nothing in a resource can change that: `HttpOnly` and
header-set lifetimes are not a page's to use, so in a browser that caps, their
banner comes back when the cap runs out and this writes the refusal again.

## Allowing the categories that carry content

Their categories are content categories as often as tracking ones - a site
puts its videos, its maps and its podcast player behind them, and the gating
is server-side, so nothing is rendered in their place until the category reads
`true`. That is what `chcookieconsent-reject-unblock.js` is for, below.

**A filter cannot name the categories, since chcookieconsent 1.2.3.** Before
that, `+js(chcookieconsent-reject, youtube, ...)` filled three `{{1}}`
placeholders in the code. An engine fills those in as plain text - Brave's
escapes `"` but not `'`, and uBO before 1.75.1 escaped nothing - so an argument
such as `x' ]; alert(document.domain); void[ 'y` ran as code, from any list
that can write a `+js()` line. uBO 1.75.1 and later fill in nothing at all, so
the names had already stopped working there.

**There is no guessing from the names here.** `matomo` is an analytics tool
and reads like none of the words that would give it away, so the kind of
word list `civic-reject-unblock.js` uses would have allowed it.

## For a redirect: chcookieconsent-reject-unblock.js

`chcookieconsent-reject-unblock.js` stands in for their file on the sites it is
pointed at, above the plain rule:

```
/chcookieconsent/js/cookie_consent.js$script,redirect=chcookieconsent-reject-unblock.js:10,domain=zoo-frankfurt.de
```

It is the same refusal, except that a category whose **whole name** is on a
short list of the names sites give their embeds is written `true`: `youtube`,
`youtube_nocookie`, `vimeo`, `dailymotion`, `video(s)`, `podigee`,
`podcast(s)`, `spotify`, `soundcloud`, `audio`, `open_street_map`,
`openstreetmap`, `google_maps`, `googlemaps`, `map(s)`, `media`,
`external_media`. It is a list of what to let through rather than of what to
keep out, for the reason above - so `matomo`, `kulturkurier` and any name a
site makes up stay refused, and `social_media` is not `media`. On
zoo-frankfurt.de:

```
[consent-rr] chcookieconsent-reject-unblock 1.2.1 cookie=Cookie_Consent written=7 blocked=0 refused=kulturkurier,matomo allowed=podigee,youtube,open_street_map removed=1 told=1 ...
```

## Re-checked across eight tenants, 29 December 2026

Eight copies read, in **three** distinct builds:

| build | bytes | tenants | difference |
| --- | --- | --- | --- |
| canonical | 4,229 | teigundzeug.de, morges.ch, bodaeventos.es, guichetdusavoir.org, commune-cransmontana.ch | md5 `a602e66…` |
| lookandfin.com | 4,467 | static.lookandfin.com | cosmetic only: `overflow: auto`, and their `#cookie_consent_save` shown with the details |
| expodom.hu | 4,493 | theme copy, deeper path | position block commented out, `serializeForm` hardened to skip nameless and submit-typed fields |

Their templates diverge further than their script does. expodom.hu renders
`type="submit"` buttons with a real form `action` and a `cookie_consent[save]`
button; lookandfin.com also has `save` and no `use_only_functional_cookies`;
**commune-cransmontana.ch renders no `cookie_consent[_token]` at all**, so CSRF
protection is off on that deployment. None of it reaches this resource, which
writes their cookies rather than posting their form. The shipped build was run
against all seven pages' real banner markup:

| tenant | categories in their form | what this writes |
| --- | --- | --- |
| teigundzeug.de | none, only the two buttons | `Cookie_Consent`, `Cookie_Consent_Key` |
| morges.ch | `analytics` | + `analytics=false` |
| guichetdusavoir.org | `analytics` | + `analytics=false` |
| commune-cransmontana.ch | `analytics` | + `analytics=false` |
| expodom.hu | `analytics`, `tracking` | + both `false` |
| bodaeventos.es | `analytics`, `marketing`, `social_media`, `tracking` | + all four `false` |
| lookandfin.com | `analytics`, `functional`, `marketing`, `tracking` | + three `false`, `functional=true` |

Their banner was out of the document in all seven, and lookandfin.com is the
`functional` case this already pins: its `false` radio is `disabled`, so their
own refusal posts it `true` and so does this.

## Most of their sites do not use their gate

This is the measurement that matters most, and it cuts against the shape of the
family. Their gating is **opt-in per template** - a tenant has to wrap its tags
in `cookie_consent_is_category_allowed()` - and five of the eight do not:

| tenant | no cookie | all refused | all granted |
| --- | --- | --- | --- |
| teigundzeug.de | 0 | 0 | 4 |
| morges.ch | 0 | 0 | 4 |
| commune-cransmontana.ch | 0 | 0 | 2 |
| guichetdusavoir.org | 2 | **2** | 2 |
| lookandfin.com | 5 | **5** | 5 |
| bodaeventos.es | 6 | **6** | 6 |
| expodom.hu | 4 | **5** | 5 |

(counts are tracker references in the served HTML)

What renders with every category refused: a self-hosted Matomo
(`matomo.js`, `matomo.php`) on guichetdusavoir.org, `GTM-K57LS7` on
lookandfin.com, and GA4 `G-9X5D4JDWJH` with `fbevents.js` on bodaeventos.es.
expodom.hu serves one *more* with a refusal on record than with no cookie at
all.

So on the gating half, refusing withholds the tags server-side and a visitor
who never answers is already clean - teigundzeug.de granted brings back GA4
`G-9X5D4JDWJH`, `fbevents.js` and a Matomo at `matomo.grow-net.de`. On the
other half **the refusal this writes is necessary but not sufficient**: it
stops the banner and records the no, and their tags come down the wire anyway.
Those are a filter-list matter, not something any resource can reach.

**A category their form does not name is refused by being absent**, which was
reasoned from their `=== 'true'` gate before and is now measured from the
server's side. teigundzeug.de is the two-button case, so this writes no
`Cookie_Category_` at all, where their own refusal button makes their server
write `analytics=false`. Both states were requested:

```
Cookie_Consent alone                      banner=0  trackers=0
Cookie_Consent + Cookie_Category_analytics=false   banner=0  trackers=0
```

and granting it is what brings them back - GA4 `G-9X5D4JDWJH`, Facebook
`fbevents.js` and a self-hosted Matomo at `matomo.grow-net.de`. So the shorter
write is not a lesser refusal.

## A different product shares the name

`/modules/chcookieconsent/views/js/chcookieconsent.js` - seen on
cricket-hockey.com - is **not this bundle**. It is a PrestaShop module of
19,815 B with nothing in common but the word: its consent is a single
`chcc_consent` cookie holding
`{"necessary":true,"analytics":…,"marketing":…,"timestamp":…}`, it is
configured from `window.chCookieConsentConfig`, it builds its banner in script
rather than being handed one, and it gates the ordinary way - parked
`script[type="text/plain"][data-cookieconsent="<category>"]` tags rewritten
live on a grant. It also signals Google Consent Mode v2 (five flags off
`analytics`/`marketing`) and Microsoft UET through `window.uetq`, exposes
`window.chccOpenSettings`, and fires `chCookieConsentUpdated` **at `window`** -
where this bundle's own event fires at `document`.

**The rule here does not reach it, and that is not an accident**: it names
`/chcookieconsent/js/cookie_consent.js`, and theirs is
`/chcookieconsent/views/js/chcookieconsent.js`. Shortening the rule to the
directory would apply a resource that writes `Cookie_Category_` cookies to a
CMP that has never read one, while taking out the only script that works its
banner. If that module ever earns a resource it is a family of its own; one
tenant is not the evidence for one.

## Deliberate gaps

- **No separate accept variant.** Their gating is server-side, so nothing in
  the page is parked for an un-block to free, and `*` already writes `true`
  for every category their form names, which is simply consenting.
- **Nothing is posted on its own**, so their `CookieLogger` writes no
  `cookie_consent_log` row and stores no IP. The one post is the visitor's own
  click on a banner this leaves standing, as their script would send it. Their form's action is left alone in the filter list -
  on the site sampled it is `/cookies/save`, a route of the site's own.
- **Their `CustomEvent` polyfill is not reinstalled.** It is for browsers
  uBlock Origin does not run in.
- **Their stylesheet is left alone.** It styles a banner that is no longer
  there.
- **A tenant that ignores its own gate is beyond this**, and five of the eight
  sampled do - see above. This still writes the refusal and still takes the
  banner out, which is all of it that is theirs to answer.
- **Their theme's own `serializeForm` is not reproduced.** This reinstalls the
  canonical one verbatim, which is what five of the eight serve; expodom.hu's
  hardened copy skips nameless and submit-typed fields and sends the clicked
  button's value rather than an empty one. The only caller is the click handler
  this replaces, so matching a per-theme patch would buy nothing and there is no
  end to it.
