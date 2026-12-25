# extra/liveramp-launchpad.js

> **Not in `dist/`.** This resource is hand-maintained and `tools/build.mjs`
> never sees it, so any `redirect=` rule here names something a standard
> install does not have - uBO blocks the request and injects nothing, which
> blanks a page as surely as a broken stub. Add this file's own raw URL to
> uBO's `userResourcesLocation` (Settings -> Advanced settings):
>
> ```
> https://raw.githubusercontent.com/ryanbr/consent-rr/main/extra/liveramp-launchpad.js
> ```
>
> **Never put that URL under Filter lists.** uBO reads every line of a
> subscribed file as a filter, and a comment holding an example rule can
> compile to a regex that matches every url - which is what happened, and
> why `tools/lint.mjs` now checks for it. A resource is not a filter list.

Notes for the LiveRamp LaunchPad replacement. Everything here was read off
their files, fetched 2026-12-13, and none of it comes from documentation:

```
launchpad.privacymanager.io/latest/launchpad.bundle.js   200888 bytes  2.0.3  sha256 a8efb8c5148d8144...
launchpad-wrapper.privacymanager.io/e031648f-.../launchpad-liveramp.js   2249   stocktwits.com, US
launchpad-wrapper.privacymanager.io/8a66bd99-.../launchpad-liveramp.js   1971   estadao.com.br, BR
launchpad-wrapper.privacymanager.io/0787f10e-.../launchpad-liveramp.js   9610   ~80 Postmedia sites, CA
```

## What it is

LaunchPad is not a consent manager. The bundle reads the page's own CMP
through `__tcfapi`, `__uspapi` and `__gpp`, and checks per-state GPP
sections. In the US it treats a null USP string as consent. It looks up
geo at `geo.privacymanager.io`, and where it decides it may, it inserts
LiveRamp's identity product, ATS, from
`ats-wrapper.privacymanager.io/ats-modules/<id>/ats.js`.

All three wrappers configure `atsRules` and nothing else, and `cmpRules`
is unused in 2.0.3.

## Why a block breaks pages

Each wrapper is a tenant file. It puts up a stub before it inserts the
bundle:

- a hidden `__launchpadLocator` iframe;
- `__launchpad(command, version, callback, parameter)`, which answers
  `ping` with `{loaded:false, apiVersion:"1.0"}` and pushes everything
  else onto `__launchpad.commandQueue`;
- `__launchpad.start`;
- a `message` listener relaying `__launchpadCall` to `__launchpad` and
  answering `__launchpadReturn`.

The bundle's `onload` calls `__launchpad.start(launchPadConfiguration)`.
If the bundle is blocked, that stub stays up for good. Every
`addEventListener` is queued and never answered, so a page waiting for
`isReady` or for ATS to settle waits forever.

## What it publishes

The bundle's `processCommand`, with the four commands from their `commands`
object:

| Command | Theirs | This |
|---|---|---|
| `ping` | `{loaded, status, apiVersion:'1.0', libraryVersion, atsLoaded}`; `(null,false)` for a version other than 1 | `loaded:true, status:'loaded', libraryVersion:2, atsLoaded:false` |
| `addEventListener` | registers; `{error:'Event not provided'},false` with no event; a late `isLoaded` is answered at once | the same |
| `removeEventListener` | clears one event's set, or all; answers `isNaN(event)`, or `true` with no event | the answer only (see below) |
| `ecst` | held until ATS loads | never answered, because ATS never loads |

Like theirs, unknown commands are dropped. Before ready, only `ping`,
`ecst` and `addEventListener` run. Theirs pushes the rest onto the
command queue, and the only later drain of that queue is
`atsWrapperLoaded`. Here those calls are dropped, and the effect is the
same: they never run.

The events go out in their order:

1. `isLoaded`. Theirs sends it before the queue runs, to nobody, and a
   listener added later is answered as it is added.
2. The wrapper stub's queue is drained.
3. `isReady`.
4. `atsWrapperNotLoaded`. Theirs sends this only when an ATS rule matched
   the page's geo and domain and the ATS script then failed. That is what
   a list blocking ATS makes of it on those pages. Where no rule matches,
   theirs sends neither `atsWrapperLoaded` nor this, and a page waiting
   for either waits for good even with theirs. Sending it always is the
   superset, and it costs a page nothing it would otherwise have had.

`disabledCookies` is not sent. Neither is `commandQueued`, which theirs
sends whenever it holds a command, `ecst` included. No page has been seen
listening for it, so it is left out until one is.

Ready comes one task after `DOMContentLoaded`, or one task after the
resource if the document is already parsed. Theirs waits for a geo lookup,
so it is always after the page's inline scripts; at document_start the
page's listeners do not exist yet.

`removeEventListener` touches nothing. It runs only once ready, and by
then every event this file sends has gone out, so a removed listener has
nothing left to miss. A mutation that kept the listeners survived for
exactly that reason.

## How it is delivered

As a redirect, the tenant wrapper's stub is already up and has queued the
page's calls. This takes the queue over, and the frame relay keeps
working, because the stub's listener calls whatever `__launchpad` is by
then. The wrapper's `onload` then calls `start`, which here does nothing.

As a scriptlet, it is up before the wrapper. Their stub sees a
`__launchpad` function and stands aside entirely, locator frame and relay
included. A frame asking through postMessage gets no answer, but nothing
that would ask is loaded.

It stands aside for theirs (a `__launchpad` carrying `receiveMessage`,
which their `processCommand` has) and for itself.

If their bundle loads anyway, behind an allowlist exception or a missing
block, its last lines put their `start` on this `__launchpad`, and the
wrapper's `onload` calls it. Their `init` reads `commandQueue` and
`VERSION` off `__launchpad`, and if `VERSION` is set it logs
"LaunchPad already loaded" and returns (bundle lines 2150-2158 and
6226-6229). `api.VERSION = 2` is therefore what keeps ATS out with only the
scriptlet in place, and a test and a mutation cover it.

## What a page keeps and loses

A page keeps an api that answers and events that arrive. It loses ATS: no
envelope, no `ecst` answer, and no `window.ats`. Nothing is loaded,
stored or requested.

`ats.js` itself is a different file with a different global and is not
replaced here.

## The mutation sweep

`tools/mutations/liveramp-launchpad.json` has 17 mutations, all killed.
Two earlier ones, which kept a removed listener, survived and were dropped:
by the time a removal runs no event is left to send, so they were
equivalent.
