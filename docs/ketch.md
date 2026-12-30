# Ketch

Part of [consent-rr](../README.md).

```
||ketchcdn.com/web/*/config/*/boot.js$script,redirect=ketch-reject.js
||cdn.ketchjs.com/ketchtag/*/ketch-sdk.js$script,redirect=noopjs
```

**Replace the loader and the rest never arrives.** `boot.js` inlines the
property's configuration and a country-to-jurisdiction table, puts their
command queue on the page, and then fetches the SDK - 1.9 MB of it - which goes
on to fetch `config.json`, a geo lookup and the vendor list. Replacing the
loader means none of that is requested, so the second rule above only matters
where a property names the SDK directly.

**Their queue is the contract worth reproducing**, because page code waits on
it:

```js
window.semaphore = window.semaphore || [];              // boot.js
window.ketch = function() { window.semaphore.push(arguments) };
window.semaphore.unshift(["init", config]);
```

Their SDK shifts that `init` entry off, drains whatever the page queued behind
it, then replaces `semaphore.push` with its own router and sets
`semaphore.ketch` and `semaphore.loaded`. All of that happens here too, with
the router answering a refusal - including their argument convention, where
trailing functions are the resolve and reject callbacks, so
`ketch("getConsent", fn)` works. Which trailing functions are callbacks is
counted their way too, by how many arguments each command takes, read off
their class - `registerPlugin`'s plugin is an argument, not a callback, and a
lone function after `rejectAllConsent` is their reload flag - and `trigger` by
their own rule, up to its first function. The command names are theirs, read
off that router: `showConsent` and `showPreferences` rather than the longer
spellings their SDK object uses, and the emitter's own `on`, `once`, `off` and
`emit`. All fifty-three are routed since 1.4.5; before that fourteen were
dropped without a word - `showConsentGate`, `setSubscriptions`, `setProfile`,
`trigger` and the rest - and a page waiting on one of their callbacks waited
for ever. The ones that would show or store something resolve without doing
either. Each
answer is built fresh per call, because a page that mutated the object it was
handed would otherwise be mutating what every later caller reads. `getConsent()` answers the shape their own
`retrieveConsent()` returns when nothing is recorded:

```js
{ purposes: {}, vendors: [], googleVendors: [], vendorConsents: { tcf: {}, google: {} } }
```

**The purpose codes are what a replaced loader cannot know** - they arrive in
the `config.json` the SDK fetches. So the refusal is expressed where it does
not need them: the API answers nothing consented, and Google consent mode goes
out denied with their two data-layer events, `ketchPermitChanged` and
`switchbitPermitChanged`. The public record, `_ketch_consent_v1_` - base64 JSON
of `{ <code>: { status, canonicalPurposes } }`, in localStorage and a cookie -
is rewritten only where the visitor already has one, with every status flipped
to `denied` and their canonical purposes kept, since that record is the only
place those are visible. On a first visit nothing is written, which is their own
behaviour: `setPublicConsent()` returns without writing when the map comes out
empty.

## For a site that withholds content

```
||ketchcdn.com/web/*/config/*/boot.js$script,redirect=ketch-reject-unblock.js:10,domain=realtruck.com
```

On Brave this is already the default - its own list points ketch at `ketch-
reject-unblock.js`, so the filter above is for uBlock Origin. See the README.

`ketch-reject-unblock.js` is **reject's record with accept's page surface**,
the same trade as OneTrust's and Civic's: what is stored and what is sent are
the refusal, field for field, while the API tells the page every purpose is
consented **except the tracking ones**, so the content is released and what
the page gates on advertising or analytics is not. Whatever else the site had
withheld now runs, and uBlock Origin is what filters its requests.

Tracking is read the way Civic's unblock reads it, and from the best source on
hand. A returning visitor's record carries the canonical purposes their config
maps each code to, so that mapping decides: chipotle's `us_nonessential` maps
to analytics, advertising, data broking and marketing and reads off, forbes's
`functional` maps to product enhancement and personalization and reads on.
Where the record has none - a first visit, or a code mapped to nothing - the
code's own words decide: advertising, analytics, marketing, targeting,
tracking, sale, selling, sharing, data broking, non-essential and session
recording read off, as do every `tcf_purpose_` code and OneTrust's group ids
for performance and targeting, `C0002` and `C0004`, which properties migrated
from OneTrust carry - ticketmaster's do - and the usual names for an analytics
or profiling category: performance, measurement, statistics, profiling and
retargeting. Social media reads on: its embeds are content, as tarteaucitron's
unblock grants them too.

Only a key that starts with a letter or a digit is answered as a purpose, as
every code in those configs does. The keys frameworks probe an object with -
Vue's `__v_isRef`, React's `$$typeof`, Immutable's
`@@__IMMUTABLE_ITERABLE__@@` - read through to the object underneath, so Vue
does not take the answer for a ref, nor Immutable for one of its
collections. Everything else reads on, realtruck's
`optional` included. Across the configs of realtruck, forbes, chipotle and
accuweather, a first visit and a returning one get the same answer. A purpose
read wrongly as not tracking is granted, which is what every purpose was
before, so the trade is only ever narrower.

Their `acceptAllConsent` and `rejectAllConsent`, which a site's own buttons
call, resolve without recording anything or reloading the page, in either
mode. Their two arguments - whether to reload, and a flag - come before any
callback: `ketch("rejectAllConsent", false, false, done)`.

The site's own gate decides what has to be answered, and theirs reads a single
purpose code:

```js
window.ketch("on", "consent", e => { hasConsent = e?.purposes?.optional || false })
window.ketch("on", "userConsentUpdated", e => { c && !e?.purposes?.optional && location.reload() })
```

Two things follow. The code is the property's own, so the answer cannot be a
list of names prepared in advance - it answers **by key**, and a purpose it has
never heard of reads as consented unless it reads as tracking, while only the codes it actually knows stay
enumerable so stringifying the answer invents nothing. And `userConsentUpdated`
is never emitted: that second listener reloads the page when an update says the
purpose is off, which would be a reload for every page view. A test holds both
modes to firing `consent` once and that event never.

A code that is asked for is remembered, so a site that reads one and then
iterates - or spreads, or stringifies - finds it there rather than an empty
map. Before anything asks, the enumerable codes are only the ones the visitor's
own record carried; nothing is invented.

The names that are not purposes read through to the object underneath rather
than answering a consent value: `then`, because a truthy one makes an awaited answer hang,
`toJSON`, because it would break stringifying, the object's own methods, and
`__proto__`, which would otherwise hand back a boolean where a prototype
belongs. The same test governs `in`, so a caller checking for `Symbol.iterator`
is told no rather than being sent down an iterate path that throws.

## Deliberate gaps

- **IAB only where their own stubs show it.** Their SDK carries `__tcfapi`,
  `__gpp` and `__uspapi`, each switched on by a plugin in a property
  configuration a replaced loader never sees. TCF and GPP are the ones with
  evidence on the page: a property can load their stubs,
  `cdn.ketchjs.com/plugins/v1/tcf/stub.js` (forbes.com does) and
  `.../plugins/v1/gpp/stub.js`, which answer vendors from localStorage caches
  the SDK keeps - `_ketch_tcf_ping_v1_`, `_ketch_tcf_tcdata_v1_` and
  `_ketch_gpp_v1_`. Where a stub runs, before this or after it (one listener
  watches for their load events), a refusal takes its queue and its place,
  under their CMP id 340, and its caches are rewritten with it. GPP answers
  `usnat` opted out of everything, and the listeners their stub registered
  from the cache are told it. Elsewhere nothing is put on the window, not even
  an empty `__tcfapi` or `__gpp`; accuweather.com, whose properties turn TCF
  and GPP on but load no stub, gets neither. No `__uspapi` is put back - a
  page that calls `getUSPData` has to check for it first, as the one seen
  does - but
  their `usprivacy` and `us_privacy` cookies, where they already say a notice
  was given (`1Y..`), are turned into the sale opt-out `1YY`, keeping the
  property's LSPA flag; `1---` and absent ones are left alone.
- **A property that loads the SDK without the loader** gets no stub from the
  redirect, since there is no `boot.js` request to replace. The scriptlet form
  covers it, and `filters/ketch.txt` says so.
- **Only the consent event is answered late.** Their SDK keeps six values
  and hands each to a listener that arrives after it is known: `consent`,
  `jurisdiction`, `environment`, `regionInfo`, `identities` and `geoip`. The
  last five come from the configuration and the geo lookup this never makes,
  so a listener for one of them waits, as it does when the request is simply
  blocked; answering it would mean inventing a jurisdiction.
- **GPC changes their side, not this one.** They read it strictly -
  `navigator.globalPrivacyControl === true` **and** a `gpcsignal` cookie - and
  then only in a jurisdiction their `gpc` plugin lists, where it maps to a set
  of purposes to deny. This refuses with or without any of that.
