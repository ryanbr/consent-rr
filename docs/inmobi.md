# InMobi Choice

Part of [consent-rr](../README.md).

Two files make up this CMP, and **the replacement goes on the second one**:

```
||cmp.inmobi.com/tcfv2/cmp2.js$script,redirect=inmobi-reject.js
||cmp.inmobi.com/tcfv2/*/cmp2.js$script,redirect=inmobi-reject.js
```

The second is for an account that pins a build: its `choice.js` names
`tcfv2/<n>/cmp2.js` (classicreload.com's asks for `tcfv2/56/`), which the first
does not match. The list has the same pair for `cmp2-polyfilled.js`.

`choice.js` is a per-site loader. It inserts `cmp2.js`, injects the banner's CSS,
and calls `__tcfapi('init', 2, fn, config)` with the tenant's entire
configuration inline. `cmp2.js` reads that config back out of the page's IAB
stub - `window.__tcfapi()` with no arguments returns the stub's queue, and the
argument list whose first entry is `init` carries it. So leaving `choice.js` alone
is what gets the tenant's own publisher country, consent language and
legitimate-interest purposes into the answer; replacing `choice.js` instead works
too, on defaults.

The stub then installs what `cmp2.js` installs: `window.__tcfapi` (the built-in
commands plus the custom ones the page itself calls, `init`, `getConfig` and the
`displayConsentUi` behind a privacy-settings button), `window.__gpp` with a
`tcfeuv2` section, `window.__uspapi`, `window.__tcfapiui`, both locator frames and
both `postMessage` bridges, and a `gtag` shim on `dataLayer` where the page has
none. Anything the page parked before the redirect landed is replayed. Where
the tenant turned Google consent mode on (`gbcConfig.enabled`), their
`setGbcConsents` is reproduced: the default from its `applicablePurposes`
unless the page sent one, an update with every type the decision, their
`ads_data_redaction` and `url_passthrough` sets, and `consent_cookie_refresh`.
Theirs also gates that on `gbcConfig.locations` by the visitor's country, from a
lookup this does not make, so it goes in wherever the tenant enabled it. The TC
string goes into `euconsent-v2` and the GPP string into `IABGPP_HDR_GppString`,
with the attributes and the 390-day life `cmp2.js` uses - scoped to the hostname,
as its own writer scopes it, rather than to the registered domain.

Its refusal was measured against a real one on the same tenant, and differs in
three places, all documented in the source: a real refusal keeps legitimate
interest for 212 *named* vendors where this keeps it as one range (which 212 is a
fact about the vendor list, not about the page); it carries five publisher
restrictions, which cannot be derived; and its disclosed-vendors segment lists
1015 named vendors where this discloses the same range it grants anything to. Global Privacy Control withdraws legitimate interest
altogether, as it does for OneTrust. `addtl_consent` is deliberately not written:
with nothing consented to, `cmp2.js` deletes that cookie rather than writing one.
`__uspapi` answers `1---`, no notice and no opt-out applicable, because where in
the world the visitor is is not something a page can tell - and `1-Y-` where the
browser sends Global Privacy Control (since inmobi 1.2.0), in both modes, since
that signal is an opt-out by itself wherever the visitor is. Brave sends it by
default. The other three of their `__uspapi` commands, `uspPing`,
`setUspDftData` and `displayUspUi`, are answered `(null, false)` here on
purpose. Their inline install tag (techrepublic.com) pings first, and on a
success with USP in the mode, where the page has a `#choice-footer-msg`, adds a
"Do Not Sell My Data" link whose `displayUspUi` has no dialog to open here - a
dead link the page does not have now - then calls `setUspDftData`, which writes
their default `usprivacy` cookie - `1---` outside the US, but `1NN` (not opted
out) inside it without Global Privacy Control - where `getUSPData` here answers
`1---`, or `1-Y-` under GPC.
classicreload.com's own link handler calls `displayUspUi` too, and gets nothing.
