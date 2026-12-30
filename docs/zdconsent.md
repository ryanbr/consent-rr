# Ziff Davis zdconsent

Part of [consent-rr](../README.md).

```
||cdn.ziffstatic.com/jst/zdconsent*.js$script,redirect=zdconsent-reject.js
```

Ziff Davis's own consent layer - mashable.com, speedtest.net, askmen.com,
pcmag.com and the rest of the group.

**It is a OneTrust front end**, which is why this is the first resource here
built out of another one. Their script's first act is to inject OneTrust's
`otSDKStub.js`, and the function that decides what is consented reads
OneTrust's own record - the `OptanonConsent` cookie's groups, or
`window.OnetrustActiveGroups` - over the top of its own defaults. So the
resource is the OneTrust layer plus theirs, and both records are written: a
page reading `OptanonActiveGroups` and a page reading `zdconsent.optins` are
told the same thing. With their script replaced, `cdn.cookielaw.org` is never
asked for anything. Each layer says its own console line.

**Two files, one difference.** `zdconsent_eu.js` is byte-identical to
`zdconsent.js` but for two booleans - `gdprApplies` and `optinApplies` - baked
true, and the site decides which one a visitor is served. One wildcard covers
both, and the resource reads back which it was: uBO redirects the request, so
the script element keeps its original `src`. Their own `geoCC`/`geoRC` cookies,
`window.OOKLA` on speedtest.net, and their `?zdconsent2=EU` override all refine
it afterwards, exactly as their own geo code does.

**The queues are the point.** A page pushes work into `window.zdconsent.run`,
`cmd`, `analytics`, `functional`, `social` and `useractioncomplete`, and their
script runs each queue once the matching consent exists. An entry can be a
function, a URL, or `{ src, type }` - all three appear on their own sites.
`run` is ungated: mashable.com queues nine things into it, and speedtest.net
declares the queues inline above the tag. Blocking the file outright leaves
every queue unrun, which is the breakage this replaces. The stub runs `run` and
`useractioncomplete` whatever was decided, and leaves the consent-gated ones
parked exactly as their own Deny All does.

Tags parked behind a OneTrust category are revived by the OneTrust core this
stub is built on, so the same rule holds: they stay parked under a refusal,
except a captcha, which is let go whatever its category (see
[onetrust.md](onetrust.md)).

Their record, from the function their Deny All button ends in:

```
cookie zdconsent=optout       their own decision, and the one their code reads
cookie opt_out=1              set alongside it
cookie zd_core_lialready=true added by their opt-out path
cookie usprivacy=1YYY         outside GDPR only, where theirs writes it
```

**Their ad stack is a client of this.** Each Ziff site loads its own Pogo
config, `cdn.ziffstatic.com/pg/<site>.js` (askmen, mashable, speedtest2),
which sets up the same queues itself and then reads `inited`,
`gdprApplies`, `geoCC`, `geoRC`, `optins.core`, `optinApplies` and
`userActionDone` to set Prebid's consent management. It builds a US string
from `optins.core` - `1YYY`, opted out, when that is false - and takes the
`__uspapi` answer over it where there is one. Every member it reads is
answered here, so it needs no rule of ours; it is the ad stack, not the CMP.

**GPC is honoured, but only outside GDPR, and their own cookie overrides it:**

```js
!q && navigator.globalPrivacyControl && (K = false, P = true);
a && (a === 'optin' ? (K = true, P = false)
                    : a === 'optout' && (K = false, P = true));
```

so a stored `optin` silently cancels a visitor's GPC header. `reject` agrees
with GPC and is written whatever the browser sends. `accept` does not override
it: outside GDPR, where their own code reads it, a page that asked for accept
keeps the refusal, both layers stand down together, and the console line says
`gpc=set skipped=accept want=gpc`. Under GDPR their gate is `!gdprApplies`, so
the EU build never reads GPC and neither does this.
Underneath, OneTrust's own `OptanonConsent` records the browser's GPC in
`isGpcEnabled` and `browserGpcFlag` in both modes, as their SDK does (since
zdconsent 1.0.24; accept used to write `isGpcEnabled=0`).

**Is an accept resource needed at all?** For the sites sampled, no - `reject`
is the default and leaves them working. The consent-gated queues on
mashable.com and speedtest.net hold analytics and push-notification code, not
content, and `run` is ungated. Two cases make `accept` worth having:

- **the EU build**, where nothing is consented until a visitor answers, so a
  site that queues real functionality behind `functional` or `social` is only
  usable with consent;
- **accept-or-pay**, which their script implements by rewriting OneTrust's
  *Reject All* button into a **Subscribe** link to `/subscribe`, disabling the
  toggles and adding a login link. There is no refusal on offer there. Note
  that `reject` already beats that wall rather than losing to it: no banner is
  ever built, so the dialog never appears and the refusal is recorded anyway.

**Not done here, deliberately:**

- **the adblock report.** Their script sets `window.adblock`, calls
  `Pogo.setADB(true)`, writes a `_pgabp` cookie and sends
  `gtag('event', 'adblock', { has_adblock: 1 })`. It is a report about the
  visitor, and this file only exists because a blocker is installed.
- **`https://zdbb.net/optout`.** Their own refusal calls it, server-side, along
  with `zd.core.setLocalOptout`. A redirected script talks to nobody; the
  cookie record is the part the page reads.
- **an invented site id.** `siteId`, `bu` and `oneTrustSiteId` come from a
  hostname table inside their file, so they are empty rather than guessed. The
  cookie domain is computed with their own function, and `isPremiumSubscriber`
  is left alone because it is the page's field, not theirs - their script reads
  it.

One thing worth knowing if you read their markup: a page that gives the tag
`id="zdconsent"`, as speedtest.net does, makes `window.zdconsent` the *script
element* until something assigns over it, because a document's ids are named
properties of the window. The resource will not hang the API on a node. Nor on a collection (1.0.27): a second element with that id - a comment's `<a id="zdconsent">` beside their tag - makes it one, and only a plain object is adopted.
