# TrustCommander

Part of [consent-rr](../README.md).

```
||cdn.trustcommander.net/privacy/*/privacy_v2_$script,redirect=trustcommander-reject.js
```

TrustCommander is the consent banner of Commanders Act's TagCommander tag
manager, on French and Central European sites: edf.fr and group.vig among
them. A site loads its container:

```html
<script src="https://cdn.tagcommander.com/1922/tc_edfgroupe_1.js"></script>
```

That is `window.tC`, the site's tag manager, and it carries the whole
privacy module: the record, the gating of its tags by category, the
`cact('consent.*')` api and the events. It then adds the banner itself, with
`tC.script.add('https://cdn.trustcommander.net/privacy/1922/privacy_v2_129.js')`,
or the page adds it with a tag of its own after the container, as Knight
Frank's does. The banner holds that site's settings - categories, vendors,
texts - and the interface. The number is the banner's id, not a version: edf's
container picks one of 16 by hostname and language, and a republished banner
overwrites its file in place. Read off `privacy_v2_38.js` (group.vig) and
`privacy_v2_129.js` (edf, by December 2026 loaded only on its pre-production
hosts; `privacy_v2_120.js`, its French IAB banner, is the one drift reads), and
the containers that load them.

## What it does

The banner is replaced; the container is left alone. The resource calls the
container's own `tC.privacy.saveConsent` with a refusal, which is what their
"refuse all" does:

| | |
|---|---|
| the record | `TC_PRIVACY`, in their format, with a leading `1` - an opt-out of everything - and `TC_PRIVACY_CENTER`, both written by their code. A site that renamed it with `window.tc_privacy_cookie_name` gets its own name. |
| the events | whatever the container's own build fires on a save, on `tC.eventTarget`: `before-consent-update`, `consent-ready` on a first save, `consent-update` and `consent-updated` in current builds; `consent-update` alone in 2022-2024 ones (VR's, site 6513's) |
| the page api | a `cact('consent.onReady', cb)` the page left waiting is called, with the refusal: the container's own waits on `consent-update`, which every build fires |
| their log | not sent: `saveConsent` logs each choice to their servers unless `sendHit` is `false`, and here it is `false` |
| consent mode | the container's own gtag consent update, sent by their save unless the site turned it off; and this one's, `ad_storage`, `analytics_storage`, `ad_user_data` and `ad_personalization` denied, with a denied default first where the page set none |
| their window | the banner's entry points do nothing: `tC.privacyCenter.showPrivacyCenter`, which a site's "cookie settings" link calls, and `getSettings`; `tC.privacy.showPrivacyCenter`, `showBanner`, `showPrivacy`, `closePrivacyCenter`, `close`, `closeBanner`, `setOptinAll` and `setOptoutAll`; and the cact commands the banner adds, `consentBanner.show` and `.hide` and `consentCenter.show` and `.hide`, where the container has none. `consent.update` and `consent.revoke` are not answered. |

A stored refusal is left as it is: the container read it as it loaded and
fired `consent-ready` from it. A record that consents to anything, or none,
is saved over with the refusal - from the next page on, where a choice was
stored: the container reads the record and fires its tags as it loads,
before the banner, so what it fired on that page stays fired. Where cookies
are off, their `saveConsent` saves nothing and says nothing; the resource
reads the record back and says `consent=blocked`.

Why blocking alone is not enough: with the banner blocked, nothing is ever
saved, the status stays `unset`, and a `cact('consent.onReady')` callback
waits for good - a player, a form, a login step a site put behind it.

## The IAB's framework

On a tenant that runs it - edf.fr and lecomparateurassurance.com among the
containers read - the container itself puts up a `__tcfapi` stub, a queue
with its locator frame, and adds their module,
`cdn.trustcommander.net/iab-tcfapi/tcfapi.js` (0.8.37, cmpId 90). That
module takes the stub over only once the banner has set the vendor list, or
a record is cached from an earlier visit, and looks again every 100ms until
then. With the banner replaced, nothing would ever answer: the queue grows
and whatever waits on it - an ad stack - waits for good.

So where the container has put up such a stub, the resource answers it, with
a refusal under their cmpId 90 and cmpVersion 3, as their module would:
`ping`, `getTCData`, `addEventListener` and `removeEventListener`; a version
of 5 or less and not 1, so `2`, `"2"` and `0`; the calls already queued; and
a framed caller over `postMessage`, once - their stub's own relay passes it
on and answers, so this one stays quiet. The string's vendor list (191) and
policy version (5) are fixed: theirs takes the banner's.

Their module is not replaced. It still loads: where it finds a record it
cached on an earlier visit it takes `__tcfapi` over, and this answers framed
callers no more; elsewhere it keeps looking for a vendor list that never
comes - a check of two properties every 100ms. Replacing it as well would
break the one case that matters: where a list allows their banner -
EasyList Cookie does on edf.fr - only the banner's rule is cancelled, and
nothing would answer their real banner's `__tcfapi` at all.

The check is for an IAB stub, a queue: their container puts one up only
where there is no `__tcfapi` yet, but another CMP's stub looks the same. A
page with both another CMP and their banner would have its `__tcfapi`
answered by this; none has been seen.

## No unblock

TrustCommander parks nothing in the page: no `data-` attributes, no
`text/plain` scripts, no placeholders. Its gating happens inside the
container, on the tags the container fires. Content a page holds back until
consent waits on a `cact` callback that checks categories, so freeing it
would mean granting them - an accept resource, not an unblock, and only with
a site that needs it.

## Redirect only

The container is `window.tC` on sites that use TagCommander without the
banner - tf1info.fr and lci.fr, which moved their banner to Didomi, still
load it. So the global is no sign the banner is wanted, and a scriptlet that
answered it would write a refusal on a site that never asked. The resource
runs only when served in place of the banner file, and as a scriptlet does
nothing.

On Chromium, where a redirect to a user resource fails, the banner can only
be blocked, with the `cact` wait that leaves.

## Filters

A site that serves the banner from its own host is out of the rule's reach
and needs one of its own - promod.com's is `asset.promod.com/utils/privacy.js`:

```
||asset.promod.com/utils/privacy.js$script,redirect=trustcommander-reject.js,domain=promod.com
```

AdGuard's Cookie Notices and EasyList Cookie allowlist
`cdn.trustcommander.net/privacy/` per site, which cancels the redirect. Where
either list is also in use, add `important` to the rule.

## Gaps

- **Always-on categories.** Each site's banner lists categories that stay
  on under a refusal (`blockedOnCategories`: group.vig's `[100]`, its
  strictly necessary cookies; site 7049's `[1]`; edf.fr's none). The
  container fires their tags whatever the choice, and writes the list into
  the record. That list is the banner's, and the banner is what this
  replaces: the container here has none, so a site's tags filed under such
  a category do not fire, where theirs, refusing, fires them. The ids
  differ by site and the container does not say which is required, so it
  cannot be supplied. A site that loses something by it needs a rule of its
  own; none has been seen.
- **A record cached by their module.** A visitor who chose with their
  banner before may have a TC string cached in `TC_PRIVACY_TCF`. Their
  container's save removes it; it stays only where the stored record is
  already a refusal, so the save is skipped - and then it is one too.
- **Their module first.** Should their `tcfapi.js` run before this - it
  comes over the network, this is served locally, so it seldom will - and
  find an acceptance it cached, it takes the stub over with that, and this
  leaves it alone (`tcf=none`). The save then removes the record, and their
  `__tcfapi` answers with a failure after it.

- **Tested against a stand-in.** The tests run a cut-down copy of the
  container's privacy module, written from their code; the container itself
  was not run.
- **The privacy id and version.** Their banner writes both into the record;
  here both are left empty, the container's own fallback. Nothing in the
  container reads them back.
- **A banner ahead of its container.** Their banner can stand alone and
  define `tC` itself. Served where the page's tag for it comes before the
  container's - or with no container - this finds none, says
  `container=none` and does nothing. No site seen loads it that way.
