# AMP amp-consent

Part of [consent-rr](../README.md).

`cdn.ampproject.org/v0/amp-consent-0.1.mjs` (and `-0.1.js`, and the `-latest`
aliases of both).

This one is not a CMP that owns the page. It is an AMP extension, and the AMP
runtime will not build **any** element that waits on consent until the
extension has registered a service and that service has answered. From the
runtime itself:

```js
getServiceForDoc(this, 'consentPolicyManager', 'amp-consent')
    .then(s => !s || (policy ? s.whenPolicyUnblock(policy)
                             : s.whenPurposesUnblock(purposes)))
    .then(ok => { if ( !ok ) throw new Error('BLOCK_BY_CONSENT'); })
```

So **blocking the file is the one thing not to do**: with no extension, that
promise never resolves - the runtime waits 16 seconds, logs, and keeps waiting -
and every gated element stays unbuilt for the life of the page. The gate catches
anything with `data-block-on-consent` and anything whose tag is named in

```html
<meta name="amp-consent-blocking" content="AMP-AD,AMP-ANALYTICS">
```

which is why a blocked `amp-consent` can look harmless on one site and leave
holes where the video was on the next.

What goes in instead is their refusal, in their own vocabulary:

- `consentState` `REJECTED`, written where they write it. AMP has no cookie
  here: the record lives in `localStorage` under `amp-store:<source origin>` as
  base64 of `{"vv":{"amp-consent:<instanceId>":{"v":{"s":0},"t":<ms>}}}`, and
  the `0` is their own encoding - their reader maps `false` and `0` to
  `REJECTED`, `true` and `1` to `ACCEPTED`. The instance id is read off the
  page: the inline config, their legacy single-entry `consents` map, or the
  `type` attribute.
- every policy resolved with their own arithmetic rather than a verdict made up
  here. Their predefined policies carry `unblockOn` lists -

  | policy | `unblockOn` | under a refusal |
  | --- | --- | --- |
  | `default`, `_till_accepted` | `[1,3]` | stays blocked |
  | `_till_responded`, `_auto_reject` | `[4,1,2,3]` | builds |

  — and a publisher's own `unblockOn` on the default policy is honoured,
  because it is theirs. A page that already unblocks on anything needs nothing
  further.
- nothing requested: no `checkConsentHref` POST, no `promptUISrc` iframe, no
  `onUpdateHref` ping, and no anonymous page id minted for their check-consent
  url.
- the TCF postMessage API where the page's config has `"exposesTcfApi": true`,
  answered as their extension answers it: the `__tcfapiLocator` frame, then
  `ping`, `getTCData`, `addEventListener` and `removeEventListener` at version 2.
  Their answers come from the consent string their CMP returned, and there is
  none, so `getTCData` says `tcloaded` with no `tcString` and a listener is
  never called. Nothing is put up where a locator frame already is.

`ampconsent-reject-unblock.js` is for a page that withholds content behind the
default policy. It stores and reports the same refusal - what an ad request
carries is still a refusal - and answers only the build gate differently.

## The scriptlet form is the safer one here

AMP asks for these files with `crossorigin="anonymous"`, and the module build
with `type="module"`. A user resource is handed over as a `data:` URI, which a
site's CSP can refuse and which is a thornier fetch for a CORS'd module script
than for an ordinary one. The scriptlet form is injected rather than fetched:

```
example.com##+js(ampconsent-reject)
```

It does not need the file blocked as well, and this is measured rather than
assumed: a scriptlet runs at `document_start`, so its entry is in AMP's queue
first, and the runtime's own `registerExtension` takes only the first
registration of a name - the real file's arrival is then a no-op, its banner
never shows and nothing of it runs. The reverse is the thing to avoid: if the
real extension registers first, it wins and this resource does nothing.

## Deliberate gaps

- **Their vendors' check-consent endpoints** are left unblocked. A page names
  one with `<amp-consent type="...">` and their extension holds the url;
  nothing here asks for any of them, and a rule per vendor would be a second
  thing to keep in step with their table.
- **The runtime is left alone.** `v0.mjs` and `v0.js` are the whole page on an
  AMP document.
