# Chromium: use the scriptlet form

Part of [consent-rr](../README.md).

**A `$redirect=` rule naming a *user* resource cannot work in Chrome, Brave or
Edge.** Reported from the field as

```
GET https://transcend-cdn.com/cm/<id>/airgap.js net::ERR_UNSAFE_REDIRECT
```

and it is uBO's own storage that explains it. A resource uBO ships gets a
`warURL` and is served from the extension; one of yours does not:

```js
// redirect-engine.js, for its own
const entry = RedirectEntry.fromDetails({ ..., warURL: `/web_accessible_resources/${name}` });
// and for yours
this.resources.set(name, RedirectEntry.fromDetails({ mime, data, origin: 'user' }));
```

With no `warURL`, `toURL()` can only return a `data:` URI, and `traffic.js`
hands that to the browser as the redirect target unchanged - it rewrites only
the `/`-prefixed extension paths. Chromium refuses to redirect a network
request to a `data:` URL, so the request fails outright: the real script does
not load and neither does the replacement. Firefox allows it, which is the
platform that path is built around.

Which api does what, per mechanism:

| mechanism | Firefox | Chromium |
| --- | --- | --- |
| `$redirect=` to one of **uBO's own** resources | `webRequest.onBeforeRequest` returns `redirectUrl`, an extension url under the manifest's `web_accessible_resources: ["/web_accessible_resources/*"]` | the same |
| `$redirect=` to one of **your** resources | the same call, with `redirectUrl: data:...` - Firefox accepts a `data:` redirect target | **nothing to call.** Chromium accepts only http(s) or an extension url as a redirect target, and `web_accessible_resources` is declared in the manifest - there is no api, in MV2 or MV3, that adds a file to it at runtime. So a resource uBO was handed at runtime can never have an extension url, and the `data:` url it does have is refused: `ERR_UNSAFE_REDIRECT` |
| `$replace=` | `webRequest.filterResponseData()`, a StreamFilter with `ondata` / `onstop` | **no equivalent.** uBO gates the whole feature on `canFilterResponseData: typeof browser.webRequest.filterResponseData === 'function'`, and `Session.canFilter()` returns early when it is false |
| scriptlet `##+js(...)` | `scripting.registerContentScripts()`, `tabs.executeScript` | the same |

So the asymmetry is not that Chromium is missing a body-rewriting api it could be
given - it is that both ways of *replacing* a request need something Chromium
does not offer a user resource, while *injection* needs neither. Brave's own
shields, with no extension in the picture, land the same way: their engine
implements `$redirect` only to its own bundled resource library, and does not
parse `replace` at all (brave/brave-browser#56671).

### If you want `$redirect=` on Chromium, patch uBO rather than the browser

The reason a user resource cannot be redirected to is that it has no
`warURL`, and the reason it has no `warURL` is that
`web_accessible_resources` is declared in a manifest. Put the file in the
extension and both go away. uBO keeps its own in one folder and one map:

```js
// src/js/redirect-resources.js
export default new Map([
    [ '1x1.gif', { alias: '1x1-transparent.gif', data: 'blob' } ],
    ...
```

```
npm run ubo-war -- ../uBlock --check     # say what it would do
npm run ubo-war -- ../uBlock             # copy them in and list them
cd ../uBlock && ./tools/make-chromium.sh
# then load dist/build/uBlock0.chromium unpacked, with developer mode on
```

`tools/ubo-war.mjs` copies `dist/*.js` into their
`src/web_accessible_resources/` and adds one block to the end of the Map in
their `src/js/redirect-resources.js`:

```js
export default new Map([
    [ '1x1.gif', { alias: '1x1-transparent.gif', data: 'blob' } ],
    ...
    // consent-rr resources, added by tools/ubo-war.mjs
    [ 'ampconsent-reject.js', { data: 'text' } ],
    ...
    // end consent-rr resources
]);
```

Both details matter. `data: 'text'` is what makes uBO load the file's text
at all, and its scriptlet compiler skips any entry without it - so without
it every `##+js()` naming the resource injects nothing, which is the form
the lists ship. And the end, because uBO ships two of these names itself,
`fundingchoices-reject.js` and `transcend-reject.js`, with no data: in a Map
literal the later of two equal keys is kept, so the block has to come after
theirs. The tool says which of its names uBO already had.

It refuses a directory that is not a uBO checkout, writes nothing under
`--check`, replaces its own block rather than stacking another one on each
rebuild, and names a resource or two to take just those. **Drop those names
from `userResourcesLocation` afterwards** - they are in the extension now,
and a name in both places is served twice.

`storeWAR()` then gives it `warURL: /web_accessible_resources/<name>`,
`patchLocalRedirectURL()` turns that into an extension url, and
`$redirect=transcend-reject.js` works on Chromium exactly as it does on
Firefox - with no `userResourcesLocation` entry at all, because the resource
is in the extension now.

The cost is an unpacked build that does not auto-update, and redoing it on
each uBO release. Which is fine for testing a filter and no use for shipping
to anyone else - so the scriptlet form is still what a list ships.

**Patching the browser instead is the expensive way round**, and for this it
does not even arrive:

- **`webRequest.filterResponseData`** is what `$replace=` needs, and
  Chromium has never exposed a response body to an extension. Porting it
  means a new extension api - schema, renderer bindings for the StreamFilter
  object, and taking the body data pipe out of
  `WebRequestProxyingURLLoaderFactory` to ferry chunks to the extension and
  back - a permanently diverging patch for an api only uBO would call. And
  `$replace=` carries its replacement inline in the filter line: 11 kB over
  320 lines, with no newlines allowed and every `$`, `/` and `\` escaped. It
  is built for surgical edits, not for shipping a program.
- **Allowing a `data:` redirect target** is the small patch -
  `URLRequestJob::CanFollowRedirect()` returns `ERR_UNSAFE_REDIRECT` through
  `IsSafeRedirect()`, and the extensions layer blocks it too - but it reopens
  something Chromium closed deliberately, for every extension the browser
  has, to save a file copy.
- **The one Brave would plausibly take** is `$replace` in their own engine,
  because they already own the hard part: `components/body_sniffer/` is a
  `URLLoaderThrottle` with a `BodyHandler` that buffers and rewrites a
  response body, used today by De-AMP. That leaves adding `replace` to
  adblock-rust's option parser, which is brave/brave-browser#56671.

So on a Chromium browser, inject instead of redirecting - same resource, same
`document_start`, no redirect involved:

```
example.com##+js(transcend-reject)
```

and where the CMP's own script would otherwise still run, block it with a
plain rule beside the scriptlet rather than redirecting it:

```
||example.com/wp-content/plugins/webtoffee-gdpr-cookie-consent/public/js/cookie-law-info-public.js$script
example.com##+js(webtoffee-reject)
```

### A broad rule now says so, instead of going quiet

`||transcend-cdn.com^$script,redirect=transcend-reject.js` writes nothing, in
either browser, and for two separate reasons:

- **On Chromium the request fails before anything runs** -
  `ERR_UNSAFE_REDIRECT`, per above. Nothing is stored anywhere, because
  nothing executes.
- **In any browser it catches `airgap.js`**, which is the engine. The
  `localStorage` record is written by *their* code, in response to this
  resource calling their `setConsent` - so with the engine replaced there is
  nobody to write it and nobody to enforce it either.

The gate makes that worse before it makes it better: waiting for their global
means a replaced engine never defines one, so a resource that used to say
`via=no engine` would wait in silence. So the gate also looks at
`document.currentScript` - a scriptlet is injected inline and carries an
empty `src`, while a resource served in place of a file carries the url that
was asked for. Served as a file, the body runs at once and says what it found:

```
[consent-rr] transcend-reject 1.4.0 refused=(none) via=no engine
```

which is the one line that tells a filter author the rule took the engine.

### One line for every site, rather than a line per site

A redirect rule needs no domain, and a filter list wants the scriptlet form
to need none either:

```
*##+js(transcend-reject)
```

which injects it everywhere - **so the resource has to be inert on a page that
has never heard of its CMP.** Measured when this was written, with each
resource dropped onto a blank page: **2 of 46 were.** The rest wrote a cookie,
installed a global, changed the document or said a line, none of which belongs
on somebody else's page. `test/global-inject.test.mjs` is that measurement as
a test, with the list of the ones still to do.

`src/shared/lib/present.js` is the gate, and **Transcend is gated**: their
loader defines `self.airgap` before anything of theirs can be used, so the
assignment is the signal. It waits for that with an accessor, hands the value
straight back as a plain property, and queues the refusal in the queue their
own prelude made. On a page that never defines it, nothing runs - no global
carrying a value, no cookie, no storage, no line. So on Chromium, Transcend
needs exactly one global line and no redirect rule at all:

```
*##+js(transcend-reject)
```

Their engine still asks for `ui.js` as it boots, whatever is stored; only
showing it waits for the page's load event, and the scriptlet's refusal lands
before that - for an engine in `<head>`, where their snippet puts it; one a
tag manager loads after the page has loaded gets the refusal on the next page
instead. So with this line alone the banner file is fetched but not
shown. A list that also carries the `ui.js` rules in `filters/transcend.txt`
keeps the file out as well: on Chromium those requests fail outright.

**Or name the sites, because it only has to run once on each.** Their record
is persistent and their own boot takes it: with a confirmed refusal stored,
their engine does not prompt. The tenants read
here carry `consentExpiry: 525600` minutes with `onConsentExpiry: Prompt`, so
one run answers for a year - and the line wants leaving in place for the next
one, and for a visitor who clears their storage. `filters/transcend.txt`
ships the tenants this repo has evidence for:

```
airtable.com,classy.org,costco.ca,costco.com,gofundme.com,indiegogo.com,mayoclinic.org,skilljar.com,transcend.io##+js(transcend-reject)
```

uBO matches subdomains, so `costco.ca` covers `www.costco.ca`. To add one of
your own - and to find the rest of a tenant's domains while you are there - a
tenant's own `airgap.js` names them, at the id in its url:

```
transcend-cdn.com/cm/8aaeb48f-.../airgap.js
sites: "gofundme.com gfm-test01.com gfm-dev.com gfm-dev01.com classy.org
        classy-test.org skilljar.com gfm-lab.com"
```

which is the same list their engine matches the host against to decide whether
to write the `tcm` cookie at all.

Two families will not take a block rule beside the scriptlet, for reasons in
their own pages: [Transcend](transcend.md), where `airgap.js` is the half that
does the enforcing, and [AMP](ampconsent.md), where blocking `amp-consent-0.1.mjs` makes the runtime
re-fetch the real extension from its `/rtv/` url.

Every family's `filters/*.txt` carries the scriptlet line as well as the
redirect rules, and the console line is how to tell which one took.
