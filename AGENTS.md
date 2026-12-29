# Working on consent-rr

Resource replacements for uBlock Origin that stand in for a cookie-consent SDK.
`dist/*.js` is fetched by uBO over a raw URL, so a mistake there reaches everyone
pointed at it. The notes below are the things that have actually gone wrong.

## Layout

- One directory per consent manager under `src/`, shared code in its `lib/`.
  `dist/` stays flat: uBO addresses a resource by name alone. Thirty-eight
  families so far; `ls src/` is the list, and `src/shared/` is the one
  directory there that is not a consent manager.
- `src/shared/lib/` - the cross-family libs, each included by the family lib
  that needs it, with a relative `// @include ../../shared/lib/<name>.js`;
  nested includes resolve relative to the including file, so a core can pull
  in a lib of its own. A file is taken **once per resource** - a second
  include of it fails the build as a cycle - so where two libs of one family
  need it, the core includes it for both, and hoisting does the rest.
  - `deferred.js` - running a pass over the document again as the document
    arrives, for every resource that frees tags a CMP parked.
  - `present.js` - waiting for a CMP's own global before acting on it.
  - `cookiepath.js` - every path a browser hands this document a cookie on,
    for a resource that clears a consent record. The path a cookie was set
    with is no more readable than the domain, and a browser orders the deeper
    one FIRST, so a stale record on `/a/b/` is handed to a vendor ahead of a
    refusal written on `/` rather than merely surviving beside it - and a
    write that verifies itself by reading the name back does not catch it,
    because the value it wrote is among the copies. Found in fundingchoices,
    then in opencmp and sirdata; shared after the third, not the first.
  - `scheme.js` - what a parked url may be freed onto, asked per element.
    `consentRRRunsAsCode` is the `javascript:` question and the answer is
    never, on anything. `consentRRFreeable` adds the one that depends on the
    tag: a `data:` url is refused where the thing it is freed onto renders a
    document - an iframe, a frame, an embed, an object - and taken anywhere
    else, because a `data:image/gif` is a real inline image and these CMPs
    free them. **The frame half is a policy of ours, not a reading of a
    CMP**: the only vendor rule here measured on the question is
    consentmanager's `isSafeUnblockUrl`, which refuses `data:` for a script
    and allows it everywhere else, and consentmanager keeps its own
    `safeUrl` for that reason. A script's src is stricter still and is each
    family's own local `web()` - a web address or one relative to the page -
    because that is the one place a `data:` url is code this origin runs.
    Read the scheme off the string, never by resolving the protocol against
    `doc.baseURI`: that reads a relative `/t.js` on a `file:` page as `file:`
    and parks it.
  - `relay.js` - answering a framed vendor's postMessage call once where the
    page brought its own IAB stub relay as well, without going quiet where
    the stub has no relay. Every `__tcfapiCall`, `__gppCall` and
    `__uspapiCall` relay uses it - except sourcepoint's, which stays quiet
    wherever a stub came first, as it did before this existed, and
    ampconsent's, which puts up no `__tcfapi` for a page's relay to call
    and, as AMP's own extension does, stays out wherever a locator frame is
    already up. A new relay
    should use it and get a row in `test/relay.test.mjs`. GPP is checked on
    the command alone: the IAB GPP stub sends a version its own way.
- `src/onetrust/lib/onetrust-core.js` - OneTrust's own API, cookies, banner
  removal, tag revival. Shared by its resources.
- `src/onetrust/lib/onetrust-tcf.js`, `.../onetrust-gpp.js` - the IAB layers.
- `src/onetrust/onetrust-*.js` - entry points, pulled
  together by `// @include` lines. **The two built files differ by one line**, the
  mode argument; a test asserts that, so anything landing in one and not the other
  is a bug.
- `src/inmobi/lib/inmobi-core.js` - the config hand-off, cookies and the CCPA
  API; `.../inmobi-tcf.js` and `.../inmobi-gpp.js` are the IAB layers, and this
  CMP is nothing but those.
- `src/osano/lib/osano-core.js` - the whole of that CMP's surface, because
  Osano ships as one per-tenant file; `.../osano-usp.js` is the CCPA API its
  bundle carries.
- `src/civic/lib/civic-core.js` - the CookieControl object and its cookie;
  `.../civic-tcf.js` is the IAB layer, which only installs where the page's own
  load() config asks for it.
- `extra/` - hand-maintained resources that are not consent managers and are
  not built, so **none of them is in `dist/`** and a `redirect=` rule naming one
  resolves to nothing on a standard install - uBO blocks and injects nothing.
  Each is added by its own raw URL to `userResourcesLocation`, and never as a
  filter list; README and every page in `extra/` say so, because a reader did
  the other thing. The list: `tealium.js`, `perimeterx.js`, `optimizely.js`,
  `adobe-launch.js`, `vwo.js`, `application-insights.js`, `cxense.js`,
  `datadome.js`, `datadome2.js`, `ensighten.js`, `constructorio.js`,
  `liveramp-launchpad.js`. `ensighten.js` is the
  odd one there: the
  file it replaces is a tag manager AND a consent manager in one, because
  CHEQ's privacy gateway ships inside the tenant's own `Bootstrap.js` along
  with every tag it gates - so replacing it is the whole deployment, and
  there is nothing left parked for anything to revive. Its notes carry the
  one trade that follows: their gateway patches `fetch`, `Request`, `Image`
  and `window.open` to hold a tag's requests until its category is
  consented, and with the file replaced that enforcement is gone for the
  page's OWN third-party scripts. `datadome.js` and `perimeterx.js` are the two ANTI-BOT
  ones, and they answer to a rule the others do not: nothing is faked and
  no token is forged, and the vendor's challenge origins are never
  blocked, because a person behind a block needs them to get out. Each
  file says so at the top and a test checks the rules for those hostnames.
  `cxense.js` stands in for BOTH of that vendor's start scripts, `cx.js`
  and `cx.cce.js`, because each of them loads the other - so it has to
  survive being loaded twice, and a test asserts it does.
  `constructorio.js` is the one with TWO deliveries that do different
  things: as a `redirect=` it replaces the Constructor.io beacon, and as a
  `##+js()` scriptlet it sets that vendor's OWN kill-switch cookie,
  `ConstructorioDisableBeaconTracking`, so their file still loads and still
  answers every call while sending nothing. The scriptlet is there because
  their bundle also carries the library that FETCHES search results and
  leaves it on the window, and this resource does not fake that - a client
  answering empty turns a broken search into a search with no products,
  which is the failure nobody can see. It is also the delivery for the
  builds that bundle their jQuery autocomplete widget at
  `window.ConstructorioAutocomplete`: two of the three tenant builds read
  do, and redirecting one of those deletes the search box's suggestions.
  The file's last line says which build it is, and the check is in
  `extra/constructorio.md`. Their separate autocomplete UI at
  `cnstrc.com/ui/autocomplete/<version>.js` is a different product and
  must never be caught by a rule: keep every rule on `/js/cust/`.
  Plus two diagnostics that are NOT for a filter list: `fingerprint-probe.js`,
  which reports the fingerprinting surfaces a page touches and changes no
  answer, and `adobe-launch-probe.js`, which is NOT for a filter
  list: it is that resource with instrumentation, for diagnosing a page that
  breaks under it, generated by `tools/make-probe.mjs` and pinned to the
  resource by a test - a probe older than the fix it is testing cannot say
  so, and that cost six rounds of a field report. They ship as they
  are, so they are written as uBO will see them. Two rules of their own:
  **uBO strips a comment only at column zero**, so an indented comment is
  shipped to every user, and the long form of the notes lives in a sibling
  `extra/<name>.md` rather than in the file - `tealium.md`, `perimeterx.md`,
  `optimizely.md`, `adobe-launch.md`, `cxense.md`, `datadome.md`,
  `ensighten.md`, `constructorio.md` and `liveramp-launchpad.md`, one per
  resource. The header carries the filter
  rules and the load-bearing decisions; the `.md` carries the evidence for
  them, the builds that were read, and the member-by-member detail. Keep it
  that way: `tealium.js` was once 75% header, and the notes are easier to
  read - and to correct - as prose.
- `tools/build.mjs` - bundles, substitutes, and refuses to ship what uBO cannot
  parse. `npm run build`.
- `tools/scan.mjs` + `tools/sites.json` - reads the html of the tenants listed
  per family and reports where a page has moved past the resource. `npm run
  scan`, `--preview` to read what it would file on GitHub, `--issue` to file
  it, deduplicated by a fingerprint in the issue body.
  **It reports change, not state.** The baseline is `_findings` in
  `tools/snapshot.json`, beside the vendors' scripts: a finding is new the
  first time it appears and known ever after, so a run prints `NEW` against
  what moved and `GONE` against what the CMP stopped doing, and `--preview` and
  `--issue` act on the new alone. Without that it reported all 24 findings
  every run, 21 of them settled long ago - and `--issue` would have opened 24
  issues on a repo that had one. The baseline is written on every run, the way
  `--drift` writes its half, so git holds the history and a finding is printed
  before it is absorbed; only the families a run looked at are touched, so
  scanning one does not retire the rest. `--drift` carries `_findings` across
  its own rewrite, which is what stops a drift run retiring everything. All three checks derive
  their vocabulary from this repo - rules and vendor domains out of
  `filters/<family>.txt`, markers out of `src/` and `docs/`, answered commands
  out of `src/` - so none of them can drift from the code they describe, and
  adding a case or a doc line is what retires a finding.
  **Its value is precision, not recall.** Four false positives were designed
  out while writing it, each of which would have taught a reader to ignore it:
  every url on the page flagged a `preconnect`, a "do not sell" link and a
  preferences link, none of which a `$script` rule can act on; requiring a
  literal `<script src>` instead reported nandos.co.uk and bolero.be as having
  dropped TrustArc, whose url has no `.js` on it and whose tag they build in
  js; excluding a url for sitting in a `<link>` took three cookiebot tenants'
  script with their preload of it; and counting only checkable urls called
  three more cookiebot tenants gone when the tag is simply built in js, which
  is now its own quiet finding. A page the scan cannot read is never a gap:
  unreachable, no longer loads it and not checkable here are reported and
  never filed. It reads html only, so a family whose tag lives in an SPA
  bundle is under-read - absence of a finding is not evidence.
- `.github/workflows/watch.yml` - runs all three of the below weekly, and on
  dispatch. A whole run is about three minutes: gvl-check 1s, the 96-tenant
  scan 71s, the 45-script drift 88s. Not on push: nothing in a commit here
  changes what a website serves. **Findings are never a build failure** - a red
  X on somebody else's website change teaches everyone to ignore the workflow,
  so the report goes to the step summary and the job stays green. **The
  schedule files issues**, which it can only because the scan reports change
  rather than state: it files what is absent from the `_findings` baseline, so
  a week in which the CMPs did nothing files nothing. Filing happens inside the
  tenants step, not a step of its own - the scan writes its baseline on every
  run, so a second invocation would compare against the baseline the first one
  just wrote and file nothing for ever, a switch that looks on and does
  nothing. Two brakes: at most ten issues a run, the rest named in the report
  and already in the baseline so they are neither lost nor new again next week;
  and the fingerprint in each issue body, checked against the open issues.
  A dispatch can file too, with `file_issues`.
  **Only a filing run writes the baseline** (`--baseline` seeds one), because
  the two readers sit in different regions: the first CI run disagreed with the
  locally built baseline by 11 findings out of 33 - 6 it alone saw, 5 seen only
  here - and read 23 families' vendor scripts where a local run reached 17.
  Both writing means each side calls the other's view a change for ever, so a
  local `npm run scan` reports against the committed baseline and leaves it
  alone. That first run was dispatched report-only for exactly this reason;
  with filing on it would have opened 6 issues about which region answered. Two caveats
  the workflow's own header spells out: a runner answers from another region
  and CMP behaviour is regional, so **the snapshot is the workflow's to own** -
  running `--drift` locally and committing it would diff against every CI run
  for ever on nothing but where it was read from; and a datacentre address is
  likelier to be refused than a maintainer's, so a run warns loudly when a
  quarter or more of the tenants come back unreachable, a run like that having
  measured nothing.
- **`tools/live.mjs` is the only check here that looks at a page.** Everything
  else reads text: the suite boots a resource in jsdom, lint parses lines, the
  scan hashes files. This loads a real tenant in a real browser twice - once
  untouched, once with the family's own `filters/<family>.txt` redirect rules
  serving `dist/<resource>.js` - and compares what is on screen. The rules are
  parsed by `tools/lib/rules.mjs`, the same matcher `tools/scan.mjs` uses, so a
  rule that reaches nothing here reaches nothing in uBO either; a hand-written
  pattern would only have proved the resource works once something calls it.
  **A control with no banner is not a pass**, it is `INCONCLUSIVE` - from
  outside the EU that is the usual outcome, because several CMPs only raise a
  wall for European visitors, so run it from where the tenant's readers are.
  **What it cannot prove:** the browser is Chromium driven by request
  interception, and a real uBO `$redirect=` to a *user* resource fails on
  Chromium with `ERR_UNSAFE_REDIRECT` (see the Chromium note below). A pass
  says the rule matches and the resource does its job - the two halves this
  repo owns - and says nothing about delivery. puppeteer is deliberately NOT a
  dependency: it drags a ~150MB browser into every `npm ci`, including the one
  that publishes. `npm install --no-save puppeteer` when you want to run it.
- **A case that can never pass is as useless as one that cannot fail.** A
  `known` string on a case in `tools/live.json` downgrades a FAIL to KNOWN and
  leaves the exit code alone, for a wall this repo does not claim to remove:
  ansa.it builds its own consent-or-pay markup first-party, and iubenda's
  banner was only hosting it, so our half works and a wall still stands. It
  only ever downgrades a FAIL, so a case that starts passing still passes.
- **Two loads in one browser are not a control and a treatment.** The first
  version of `live.mjs` shared a browser between the two passes and reported
  corriere as "not one request matched a rule" - a coverage gap that was not
  there. The control pass had already run, and its cookies and cached scripts
  meant the CMP was never fetched again on the second pass: nothing to
  intercept, and a clean miss. The rule matched that exact url perfectly when
  tested on its own. Each load now gets its own browser context with the cache
  off. The lesson generalises: when a check loads the same page twice, the
  second load is not the same experiment as the first unless you make it one.
- **`extra/` is wired into `--drift` only, and the empty-facts guard is what
  makes it worth anything.** Those families have no tenants in `sites.json` -
  they are not consent managers and this repo does not track who deploys them -
  so the tenant scan has nothing to do for them and the vendor's own file is the
  whole of what there is to watch. Their urls are named in `tools/scripts.json`,
  because an `extra/` rule is often a path prefix or carries a wildcard and a
  rule is not a url; `familyFacts()` reads `extra/<family>.js` for markers and
  commands, and falls back to the rule lines in the resource's own comments
  because there is no `filters/<family>.txt`. **The trap:** drift keeps a
  sha-only change out of the headline when the command and marker lists are
  unchanged, and for these families both lists are empty on every run, so
  `sameList()` is trivially true and every release of theirs would have been
  filed as a rebuild. Wiring them in without the `reads === false` branch would
  have reproduced the exact blindness it was built to fix. Mutation-tested by
  seeding DataDome's old 5.12.0 reading: with the guard, `CHANGED, 149075 ->
  144195`; without it, `rebuilt, nothing this reads moved`. Where there are no
  facts to speak, the sha is the alert.
- **A filtered `--drift` used to take the other families' baselines with it.**
  `after` is built only from the families a run read, so `--drift datadome`
  wrote a snapshot holding datadome alone, 28 families to 1. Found by running
  exactly that. The untouched families are now carried over from `before`, and
  the run says how many.
- **An example rule in a comment can become a filter that blocks everything.**
  A resource is not a filter list, but somebody will subscribe to one as if it
  were, and uBO then reads every line in it as a filter. `//   ||dd.g2.com/js/
  $xhr` has a pattern that starts and ends with `/`, so uBO compiles it as a
  **regex** - and `||` inside a regex is alternation with an empty branch, which
  matches every url there is. With `$xhr` that blocks every XHR on every site,
  and a single-page app goes blank. Reported from the field on
  kegsteakhouse.cashstar.com, where disabling the reader's own rules changed
  nothing because the rule was never theirs - the uBO logger named
  `extra/datadome.js` as the list it came from. `extra/` is where this bites:
  those files ship with their comments, where `src/` is compacted and loses
  them. Two shapes do it, so what `tools/lint.mjs` asks is not "does this
  look like a rule" but **can this line match a request**: the regex above, and
  a plain pattern whose `*` wildcards reduce it to nothing - `/*****...` is the
  banner every file here opens with, and as a filter that means "any url with a
  slash in it". The check is scoped to `dist/` and `extra/`, which is what a raw
  URL serves. Measured: `dist/` is compacted and carries 0 commented rules and 0
  matching lines, which is the whole reason only `extra/` has ever been exposed;
  `src/` matches on its banner in all 147 files, and is safe only because
  nothing subscribes to the build input. Mutation-tested on both shapes - the
  regex line and an unindented `//dd.g2.com/tags.js` - and on the fixed form.
  The 44 commented rules in `extra/` are inert for one reason only: they are
  indented, and uBO rejects a plain pattern holding whitespace. Keep them
  indented, and do not let a pattern end in a slash.
- `tools/boot.mjs` + `tools/cookies.json` - the cookie and storage names each
  resource **actually writes**, recorded by booting it in jsdom and watching
  the setters. `npm run cookies`; rebuild it whenever a resource changes what it
  stores, and `test/cookies.test.mjs` fails if you forget. Reading the names out
  of `src/` instead reached 15 families of 37: an identifier assigned a literal
  is one shape of several, didomi and transcend compute theirs, and onetrust,
  usercentrics, cookielawinfo and complianz carry theirs as bare strings sitting
  beside `'OptanonLoaded'` and `'AwaitingReconsent'`, which are event names and
  not cookies. Nothing in the text tells those apart, and an invented name
  becomes a claim that a vendor dropped a cookie. Booting settles it: 30
  families with no cookie names became 6. Three things it has to keep doing -
  watch the **setter** and not just the jar at the end, because ten families
  clear a CMP's cookies by expiring them and an expired cookie is already gone;
  wrap `Storage.prototype`, not the instance, which silently caught nothing and
  lost usercentrics' four keys; and drop **our own** names, the `consentRRProbe`
  / `consentrr<random>` writability probes and cookiescript's
  `consent-rr-cookiescript` reload marker, which no vendor was ever going to
  name and whose random half rewrote the manifest every run. A family that
  writes nothing against a bare page is **named in the report**, not recorded as
  empty: an empty list would read as "no names" and pass, which is the blind
  spot wearing a better disguise. 15 of the 40 resources are in that state,
  waiting on a tenant's config.
- `tools/scan.mjs --drift` + `tools/snapshot.json` + `tools/scripts.json` -
  reads the CMPs' **own scripts** and records size, sha256 and what of their
  surface bears on this repo. `npm run drift`. Commit the snapshot: its diff is
  the alert, and the lists beside each sha say whether a change touches us -
  It **follows a loader down to the bundle**, because what a tenant's html
  names is often not the code that decides consent: cookiefirst's named file is
  6370 bytes and holds the urls of a 64125-byte banner bundle, ketch's is a
  22017-byte boot config, trustarc's answered 50. Hashing the loader says a CMP
  has not changed when its whole implementation has. Absolute `.js` urls are
  read out of each script a tenant named, kept only if the host is one of that
  family's own vendor domains - following every `.js` a CMP mentions walks into
  googletagmanager and the tenant's own bundle - and capped at 6 a family, one
  level deep: the bundle a bundle mentions is a chunk of itself. 25 assets
  across 9 families, 69 scripts to 95, 88s to 152s. Each carries `followedFrom`,
  so a file a tenant named is distinguishable from one followed out of it.
  Vendor code is **not executed** to find these; the urls turned out to be
  literal strings in the loaders, which is worth re-checking before anyone
  reaches for a headless boot. What it brings with it: a banner bundle is full
  of selectors for its own banner, so cookieyes' `data-cky-tag` and six
  `data-cookiefirst-*` arrived as unknown markers. They are its own UI, not
  parking - cookieyes parks with `data-cky-src`, which `src/` answers - and they
  are in `DECIDED` with that reason.
  Each script keeps a short **history** of the builds it has served, newest
  last, capped at 12. One generation could only answer "different from last
  time", which is the question that called 17 of 65 scripts changed between two
  CI runs nine minutes apart; a history answers the useful one, because a hash
  that comes back is an edge another run already read and a hash that arrives
  and stays is a release. Measured first: three reads of termly, pubtech and
  osano from one place gave one hash each, so the variation is at the edge, not
  the request. This is the direct form of the test the extracted lists below
  only approximate, and it catches what they cannot - a real release that
  happens to touch no command and no marker.
  **A sha is not an alert on its own, either.** Two CI runs nine minutes apart
  reported 17 of 65 scripts changed; one was a different tenant answering for
  the same host+path, and all 16 of the rest carried identical command and
  marker lists, byte counts often identical to the byte - the same files from
  another CDN edge. Every one would have said "the CMPs moved" every week,
  which is how an alert stops being read. A changed sha whose extracted lists
  are identical is now reported as `rebuilt, nothing this reads moved` and
  counted apart from the headline; the sha is still recorded, so the history is
  there. Mutation-tested both ways - a script whose command list moves still
  reports `CHANGED`.
  Beside that,
  a command theirs quotes that `src/` has no case for, a marker theirs names
  that neither `src/` nor `docs/` knows, and the reverse, a command or cookie
  of ours their scripts no longer name. **This is the check that catches a
  CMP changing under a site**; everything in the tenant-page scan is
  downstream of it. Script urls are harvested from the tenants already
  fetched, so a vendor moving a path is followed with no edit; the ones no
  tenant's html can name - a loader that builds its next url at runtime, like
  OpenCMP's two `platforms/*/cmp-latest.js` - are listed in `scripts.json`,
  and a stale entry there is reported as unreachable rather than skipped,
  which is how a wrong `cookietractor.com/cookietractor.js` showed up as a 404.
  Four things it got wrong first, all worth keeping in mind for any check like
  it: asking "is ours in theirs" **per script** called every opencmp command
  and all four of its cookies gone, because they live in their core while a
  tenant's html only names the stub - it is one question per family, over the
  union; matching a command as a bare substring said their script answers
  `addEventListener` and `ping`, a DOM method and an English word that every
  bundle contains, so a command counts only where theirs **quotes** it;
  a family whose command set cannot be derived has every command theirs names
  look unanswered, so that check is skipped rather than guessed; and `name ===
  'string'` was being counted as an answered command, which pads the set and
  is how a real gap would read as clean. Absent from the scripts read is NOT
  removed - trustarc's notice does not name `getUSPData` because their
  `uspapi.js` does - so that direction says "not in the scripts read" and asks
  for their other assets to be checked. `DECIDED` holds findings already
  weighed, with the reason, so they stop being reported.
- `tools/gvl-check.mjs` - checks every vendor list version named in `src/`
  against the published IAB list. `npm run gvl`. **Nothing in the suite can
  catch a stale one**: a list version that was right when it was read still
  encodes and still round-trips, so the tests stay green while the TC string
  claims a list that is months old. It is deliberately not part of `npm test`,
  because the published list bumps about every fortnight and would turn an IAB
  publication into a red build on a repo that had not changed. A number
  *ahead* of the published list is the worse find - that list does not exist
  yet, so nothing read it off a real list or a real tenant. A family whose
  number is the vendor's own constant rather than the IAB's goes in
  `PINNED_TO_THEIRS` with where it was read; anything not named there is
  compared, so a new family drifts loudly instead of being skipped in silence.
  `complianz` joined `osano` there in the 191 bump: Complianz Premium ships its
  own `vendor-list.json` and their build fetches that one, so its 149 was
  reported as behind on every single run, which is how a check earns being
  ignored.

  **Moving the number is not the whole job.** A family that grants every vendor
  as one range has to reach the list's **highest id**, which is not its count -
  ids left behind by departed vendors put the top well above it. List 191
  carries 1250 vendors and runs to 1682, where 190 ran to 1679, so iubenda's
  `VENDOR_MAX` moved with it; iubenda once used the count for the ceiling and
  left every vendor above it unconsented, which is the bug this guards. The
  check for it is in the tool now - a `VENDOR_MAX` below the list's highest id
  is reported and exits 1, while the deliberate over-grants (2000, 4000) sit
  above it and say nothing. Where a family also reproduces the CMP's own
  published defaults, those move too: iubenda sets `_iub.GVL3` and
  `_iub.vendorsCountGVL3` for an integration that reads them while it waits, and
  leaving those behind would have the resource name one list while its string
  named another.

  **Where the number came from decides whether it moves at all.** Read the
  comment above the constant and `docs/<family>.md` before bumping it, because
  there are three kinds and only one of them follows the IAB:

  - *A snapshot of the published list* - appconsent, clickio, inmobi, onetrust,
    usercentrics and opencmp say so in as many words, and a lag leaves a refusal
    valid. These follow the published list.
  - *The vendor's own shipped list* - re-read **theirs**, not the IAB's. In the
    191 bump cookieyes' own `common/iab-gvl-v3.json` had moved to 191 and was
    confirmed against, while RCS's v6 - the CMP a page gets without
    `?tcfVersion=v5` - was still on 189 with their v5 at 191, so rcs went back to
    189 and joined `PINNED_TO_THEIRS`. Its `dist/` came out byte-identical to
    what had already shipped, which is the tell that the bump was never theirs
    to make.
  - *Not re-readable any more* - cookiescript's list "beside the SDK" is now a
    2022 TCF 2.0 relic at list 154, and pubtech's bundle no longer carries a
    list literal at all. The snapshot convention applies, and the doc should say
    the number cannot be re-read instead of implying it was.

  A family whose doc records a divergence from the published list - "the two
  differ" - is telling you it is the second kind. Bumping it to the IAB's number
  makes the resource answer for a CMP that would not.
- `tools/mutate.mjs` + `tools/mutations/*.json` - mutation testing for the
  twelve in `extra/` that have a list. `npm run mutate` sweeps all of them, `npm run mutate --
  optimizely` one, and a second argument filters by mutation name. Each entry
  is one substitution whose `from` must occur exactly once; `expected` names
  the mutations that cannot be killed, with the reason, and every other
  survivor exits 1. It edits the resource in place and puts it back, including
  on ctrl-c. It runs each suite unmutated first and refuses to sweep a red
  one, because a sweep over a red suite reports every mutation as killed by
  the failure already in it - which once looked like a kill for a mutation
  whose own notes say it cannot be killed.
  `MUTATE_TEST_TIMEOUT` and `MUTATE_RUN_TIMEOUT` raise its two
  timeouts on a slow machine: cutting a run short that was going to fail
  reads as a survivor, which is the one way it can lie about the code rather
  than about itself. `.github/workflows/mutate.yml` runs the three as a
  matrix, but only when `extra/`, one of their three tests, a list or the
  tool itself changes - plus weekly, because the tests lean on jsdom and node
  behaviour that `npm ci` can change under us. It is not on every push: a
  sweep is minutes and `src/` cannot move the answer.
- `testpage/` - a page to open in a real browser under a real uBO: one row
  per generic `redirect=` to a consent-rr resource in `filters/`, each loading
  that rule's url in a frame of its own, and saying what happened - replaced,
  unblocked, or blocked (a network block, or an empty `noopjs` answer). Serve
  it over http(s), not `file://`. `testpage/cases.json` holds a live url per
  rule; the self-hosted families (WordPress, Symfony) get a one-line stand-in
  under `testpage/` at a path their rule matches, never the vendor's file.
  `test/testpage.test.mjs` fails when a list gains a rule with no row, when a
  row's url is one its rule does not match, and checks the classifier against
  each resource served at its url. A url that answers but does nothing on a
  bare page is marked `idle`, so it reads inconclusive rather than blocked;
  check that a new row does something unblocked before adding one.
- `dist/` is committed, because that is what uBO fetches. CI fails when it does
  not match `src/`.
- `docs/<family>.md` - each family's notes: how it was read off the CMP, what
  it answers, its deliberate gaps and its filters. A new family gets a page
  there and a row in the README's "Per-family notes" table; the README itself
  stays an overview, with install and the version pins the build checks.

## The resources format will bite you

uBO parses these line by line (`RedirectEngine.resourcesFromString`):

- **a blank line ends a resource** - one inside the code truncates it silently
- a line starting with `// ` or `#` is **dropped**, comments included
- `/// name.js` is the header, and is also a JavaScript comment, which is why one
  file is both a resources file and a readable script
- user resources have no extension URL, so uBO serves them as
  `data:text/javascript;base64,` via `btoa()`: **ASCII only**
- sources may not use template literals, because the bundler strips lines

The build enforces all of it, plus that `@@VERSION@@` was substituted and that
the README's pinned URLs name the version being built. Don't defeat those checks;
they have each caught a real mistake.

## When a redirect silently does nothing

A redirected resource is served as a `data:` URI, so a page whose CSP omits
`data:` for scripts refuses it. Nothing runs, and because the real SDK was
replaced at the network layer the banner is gone as well, which reads as success.
Check `<cmp>.consentRR` in the console: undefined means it never ran. The
scriptlet form is not fetched and is not subject to that directive, so pair the
two - the redirect to keep the SDK out, `##+js(<resource>)` to supply the stub.

## Filters

- `+js(onetrust-reject)` - **no `.js`**. uBO appends it, so `+js(name.js)`
  resolves to `name.js.js`, finds nothing, and injects nothing. Silently: uBO
  wraps scriptlets in `try {} catch {}` with an empty handler.
- `redirect=onetrust-reject.js` - **with** `.js`. Redirect tokens are the resource
  name verbatim.
- Match by filename, not host and path: the SDK rewrites its own URL for migrated
  tenants and is served from several CDNs.
- Another list's `@@` exception beats a plain `$redirect`; `important` is needed
  to override one.
- Two tests read every list in `filters/` and check each token against the above,
  for every family in `resourceVersions` - so a list added for a new consent
  manager is held to the same rules rather than skipped by them.
- **Where the replacement goes matters.** InMobi's `choice.js` hands `cmp2.js`
  the tenant configuration through the page's stub queue, so the redirect belongs
  on `cmp2.js`: taking out `choice.js` instead means no config to read, and
  another list blocking `choice.js` means `cmp2.js` is never requested and the
  redirect never fires at all. A test asserts the list targets `cmp2.js`.

## Fidelity comes from evidence, not from prose

Every value in here was read off the SDK that is being replaced - OneTrust's
`otSDKStub.js` / `otBannerSdk.js` / `otTCF.js`, Cookie Information's `uc.js`,
InMobi's `choice.js` / `cmp2.js` - off the IAB reference libraries, or off real
cookies captured from a real click. **Don't add a value because a spec or a doc page says so** - the docs
disagree with the shipped SDK in several places (`InsertHTML` vs `InsertHtml`,
`getGPPData` which is not a GPP 1.1 command at all).

- The SDK's files are third-party: fetch them from `cdn.cookielaw.org` into a
  scratchpad if you need them, never commit them.
- TC and GPP strings are validated by `@iabtcf/core` and `@iabgpp/cmpapi` in the
  tests. Never hand-assert a string; derive it and let the library decode it.
- **Don't over-fit to one sample.** `publisherCC` was changed to `DE` on two
  samples and a third said `US`; purpose-level legitimate interest was changed on
  one sample and two others disagreed. Both had to be reverted.
- **How a CMP blocks decides how much a stub has to do.** OneTrust and Cookie
  Information park a tag in the markup, so their stubs have to revive the ones a
  decision allows. Osano patches the DOM at runtime instead - `createElement`,
  `setAttribute`, the `src` setters, `document.cookie` - so with it replaced
  there is nothing parked and nothing to revive, and uBO does the blocking. Check
  which kind you have before writing revival code for a CMP that has no parking.
- **The CMP's own cookie format is not yours to choose.** Civic writes its
  record as plain JSON, because `encodeCookie` defaults to false, and sites read
  it back with helpers that do not decode - Goldsmiths runs `JSON.parse` over
  the raw value. Percent-encoding it there means the site parses nothing and
  shows its "you have not consented" placeholder, with no error anywhere. Osano
  is the opposite case (below). Check how the CMP writes it *and* how a real
  site reads it before choosing.
- **A cookie value goes to the server.** Osano's own record is encrypted, so its
  quotes and commas never reach a `Cookie` header; plain JSON in their format
  does, and a strict server-side parser drops the whole header over it. The copy
  in the cookie is percent-encoded for that reason, the one in localStorage - the
  store their reader consults first - is not.
- **A script tag is configuration too.** Cookiebot's `<script id="Cookiebot"
  data-cbid=… data-framework=…>` carries the site's settings, and a redirected
  resource can read them: `document.currentScript` is that element. Injected as
  a scriptlet there is none, so fall back to the lookup their own code does.
- **Record the decision through the CMP's own API where it has one.** Transcend
  splits into an engine that blocks and a banner that asks; replacing the banner
  and calling `airgap.setConsent` leaves the engine in place to enforce the
  refusal, which is better than anything a stub could do instead. Look for that
  split before deciding what to replace - Securiti's auto-blocker is the same
  shape, and nooping either would weaken the result.
- **And some keep it on a server.** Securiti's categories are per-tenant ids
  fetched from their CDN, so a refusal cannot name them - but it does not have
  to: their readers ask whether an id is set in the record's map, and an empty
  map refuses every id there could be. Look for the shape of the *question*
  before concluding you need the data to answer it.
- **Some CMPs hand you the configuration.** Civic's page calls
  `CookieControl.load({...})` with its categories, callbacks and cookie settings
  inline, and InMobi's `choice.js` passes a `coreConfig` through the TCF stub's
  queue. Where that exists, take the values from it rather than defaulting: the
  refusal then names the site's own categories, and the IAB layer goes in only
  where the site asked for one. Check for it before writing a fallback.
- **The same CMP ships a different bundle per tenant.** Osano's per-tenant file
  ends `C({usp: ...})` where the IAB module is off and
  `C({gpp: ..., tcf: ..., usp: ...})` where it is on - so one tenant's copy
  installs `__uspapi` alone and another's installs all three. Three sampled
  tenants agreed on all twenty structural checks and differed on exactly that,
  so check the module init at the tail of a second tenant's bundle before
  concluding which APIs a stub has to put back.
- Read the CMP's own bootstrap before deciding what to install. `cmp2.js` finds
  its configuration by calling `window.__tcfapi()` with no arguments and taking
  the `init` entry's fourth argument; both it and `window.__gpp()` drain a stub's
  queue that way. That convention is why the InMobi resource can be tenant-
  accurate at all, and it is not in any documentation.
- **Read the CMP's decision path to its last call.** CookieScript's refusal
  paths `qt()` and `yt()` both end in `oe()`, which is `window.location.reload()`
  - and its loader opens with `Mt()`, which removes banner markup the page may
  already carry, a `position: fixed` full-screen dialog among it. Four releases
  wrote a perfect record while the page stayed broken, because the record was
  never the part that mattered: tags are parked in markup rendered before any
  decision existed, and only a fresh render brings them back. Grep a new family
  for `location.reload`, `removeChild` and the teardown that runs before they
  inject anything. A reload needs guards - no prior decision, the record
  verifiably written, top document, a one-shot marker - and the document hidden
  while it is in flight, or the page paints unstyled first.
- **Where the CMP dispatches, dispatch.** CookieScript's `s()` fires at
  `window.document` with `bubbles`; firing at `window` reaches no page listener.
  CookieScript is the odd one - Cookiebot and Usercentrics both fire at `window`
  - so check the vendor's own dispatcher rather than copying a sibling resource. Clickio is a third answer again: `za = E.documentElement` and
  then `za.dispatchEvent`, so `clickioConsentEvent` fires at
  `document.documentElement`, and the string `bubbles` is not in that bundle once
  - their `new CustomEvent(name, {detail})` path leaves it false, and only their
  dead `initCustomEvent` path passes true. So it reaches a listener on `<html>`
  and a capturing one above it, and a bubble-phase listener on `document` hears
  nothing. Adding `bubbles` to be safe is not safe: it reaches page handlers
  theirs never reaches. Assert all three positions at once and either mistake
  fails. **And an event is no use at `document_start`**: fired in place of a
  loader, before the page below it exists, it reaches nobody, and the same goes
  for a callback the page has not had the chance to assign yet. Hold the
  announcement until `DOMContentLoaded` - as the tag-manager push already is -
  and take a late assignment through a setter. Clickio logged `callback=none`
  against a live tenant before that was fixed. Beware the probe, too: Chrome
  replaces the `documentElement` that `evaluateOnNewDocument` sees when the real
  document parses, so a listener attached there hears nothing and the resource
  looks broken when it is not.
- **A tenant can rename what you write.** CookieScript's `j()` takes the consent
  cookie's *name* off a `script[data-cs-cookiename]` attribute and only then
  falls back to `CookieScriptConsent`. A redirected script keeps its attributes
  in the document, so read them; hardcoding the default writes a record nothing
  reads, on a page that looks fine otherwise.
- **Matching a selector exactly can do more harm than approximating it.**
  CookieScript's refusal reaches its unblocker as `k(['strict'])`, and with a
  non-empty list their selector requires `[data-cookiecategory]` to be present,
  their script selector wanting `type="text/plain"` besides. A re-review matched
  that and broke a page that had been working, because the element it needs
  carries no category. Freeing is decided on the category rule alone now, with
  the refusal invariant kept explicit instead: a declared category must be the
  never-refused one, and the CMP's own bucket for unidentified trackers
  (`unclassified`) stays refused. **Any finding that makes a resource do less
  needs field evidence, not just a reading of the SDK.**
- **Assert every string replacement, or a header ends up describing another
  CMP.** cookieyes-tcf.js was written by adapting the Funding Choices one, and
  the replacement of its comment block silently did not match - so three
  releases carried a module whose header said "The IAB layer for Google
  Funding Choices", cmpId 300, FCCDCF, while the code correctly used 401. The
  code was covered by tests; the prose was covered by nothing. Every edit that
  rewrites a block has to assert the old text was there AND assert the new
  text is, and a module adapted from another family needs its header re-read
  before it ships. Auditing all twenty families afterwards found no second
  case - every other cross-family mention was a deliberate comparison - which
  is worth knowing too.
- **A hash in the record is a policy id by another name.** Cookiez stores a
  cookiesHash in its record's meta and throws the whole record away when it
  does not match window.cookiezBannerSettings.cookiesHash - or when it is
  older than consentExpiration days - and then the banner comes back. That is
  the Complianz policy_id trap in a different shape, and the third family
  where a record only counts if it carries something the page declares. When a
  record has a meta block, find what reads it before assuming the consent
  fields are the whole story.
- **A CMP may have no API at all, and then the restraint is the work.**
  Cookiez dispatches no event of any kind and sets one global, which is banner
  internals that exist only when a banner is built. There was nothing to put
  up, so nothing was put up. Coming straight off a family where an invented
  surface shipped, the useful instinct is the opposite one: grep for
  dispatchEvent and for window.<name> assignments, and if they are not there,
  write down that they are not.
- **A second-evaluation test needs something that changes.** The Cookiez guard
  survived its mutation because the test compared a timestamp the CMP keeps in
  SECONDS, so two runs in the same second look identical. Count the bridge
  calls, or the events, or anything that increments.
- **Measure the payload, not just the command names.** The consentmanager
  resource shipped with a getCMPData of twenty invented field names: purposeLIs
  for their purposeLI, hasGlobalConsent for their hasGlobalScope, a cmpId their
  payload does not carry at all, and a dozen more. It also answered ONE payload
  for every command, where theirs answers a different object per command -
  getConsentData is three fields, getVendorConsents carries a custom pair,
  getVendorList answers {}, and a ping of any version but 2 answers false. And
  seventeen of the twenty-six methods it put on their manager object do not
  exist in their bundle, which is a page feature-detecting its way down a path
  the CMP never offered. Reading a command LIST out of a minified file is easy
  and proves nothing about the shapes; pull the object literal each one
  returns, and check where the methods actually hang - theirs are on
  cmpmngr.api, not cmpmngr. Nine tests failed when this was corrected, because
  they were pinning the invention.
- **Find out who reads a record before writing one.** consentmanager's own
  consent cookie is named from a consentscope and a tenant id that live only
  in the 493KB bundle being replaced, and grepping their bootstrap, their
  cmp.php and both tenants' custom data shows nothing else reads it. So it is
  not written, while euconsent-v2 - which their bundle also writes, and which
  a third party reads without asking any API - is. The split is the opposite
  of Funding Choices, where the cookie was everything and there was no API at
  all. Grep the consumers first; the answer differs per family.
- **A loader can be domain-locked, and then nothing you boot tells you
  anything.** CookieYes inlines the registered domain in
  client_data/<id>/script.js and compares it to location.hostname by suffix,
  throwing "Looks like your website URL has changed" on a mismatch - so a
  tenant's file booted on a test fixture defines a couple of globals and
  stops. Read the file for the domain it expects (it is in there, in the
  clear) and boot on that, or every measurement is of the error path. The same
  trick appears as a per-page token elsewhere: Funding Choices' /l/ url answers
  403 to anything but the page it was minted for.
- **What the shipped resources are allowed to touch, and what guards it.**
  Audited across all 73: no `eval`, no `new Function`, no `document.write`, no
  `fetch`, no `sendBeacon`, no `new Image`, no `WebSocket`, no `document.referrer`
  and no `window.name` anywhere. **Exactly one resource writes storage** (ketch,
  three of its own CMP's consent keys), **one writes a cookie** (consentmanager,
  the standard `euconsent-v2`), and **one makes a request** (chcookieconsent,
  POSTing the page's own form to `form.action` on a real user click). Everything
  else is inert, and a resource acquiring a fourth of those is the thing to
  notice in review. Two false positives to avoid when re-running this: the
  system `grep` here is ugrep, which **rejects lookahead** - `\.innerHTML\s*=(?!=)`
  errors out rather than matching nothing - so use python; and a naive write
  pattern counts `localStorage.length === 0` as a write, which is how a first
  pass reported 23 storage writers where there is one.

- **The HTML sinks are all revivals, and the two guards are worth keeping.**
  21 `innerHTML`/`insertAdjacentHTML` writes across eight families, every one of
  them page-authored markup being put back: a parked element's own `outerHTML`,
  the CMP's script registry, its service catalogue. iubenda parses into an inert
  `<template>` first, which is the pattern to copy. consentmanager is the only
  resource that sets an inline `on*` attribute, and it is gated on a capability
  check - the page's own `cmp_abkey`, at least 16 characters, matching the
  node's `data-cmp-onload-key` - so an injected node cannot obtain a handler.
  Its `safeUrl` strips control characters **before** sniffing the scheme, which
  is what defeats `java&#10;script:`, and blocks `data:` for scripts. zdconsent is
  the only resource reading `location.hash` or `location.search`; one read is a
  fixed six-literal alternation and the other is gated by an anchored
  `/^[a-z0-9.-]+$/i` before it reaches a cookie's `domain=`, which is what keeps
  a `;` from injecting cookie attributes. **Do not loosen either regex.**

- **Count the deferred sweep's work, do not time it.** Timing it here is
  useless: the same benchmark, run twice in a row on the same build, reported
  the resource making DOM insertion *faster* (-19us and -55us per insertion)
  and its absolute times swung from 1414ms to 7329ms. A machine that noisy
  cannot resolve a per-insertion cost, and a negative answer is the tell.
  Count selector queries instead, by wrapping `document.querySelectorAll` and
  `Element.prototype.querySelectorAll` - deterministic, and it answers the
  actual question. For clickio that gives one scoped query per added node under
  light traffic and, once a batch passes `MOST`, a single document-wide query
  for the batch: 2000 nodes cost 9 queries and 5000 nodes cost 3, so the cost
  per node *falls* as churn rises. **Drain the debounce before reading the
  counter.** jsdom delivers observer callbacks as microtasks and the pass is on
  a timer, so a synchronous read after the insertion loop reports zero work and
  looks like a perfect result.

- **Seed the gate, then check the resource actually started.** Comparing cold
  cost across resources, three of four never ran - didomi, sourcepoint and
  usercentrics each wait on a global the harness had not set - and their 0.11ms
  "results" read as the others being fifty times slower. Assert a side effect
  (`typeof __tcfapi === 'function'` serves) before believing any number, or the
  comparison is between one resource working and three parsing.

- **A static grep for a CMP's loader proves nothing about whether a site runs
  it.** Nineteen Clickio tenants were checked and **not one** has a loader tag in
  its markup: each carries only `<link rel="preconnect">` for the host, with the
  script injected at runtime by a shared ad layer. A grep for `consent_<sid>.js`
  finds nothing on any of them, and all nineteen answer the loader request at
  runtime. Two earlier sites were recorded as carrying no loader on exactly this
  evidence and both inject one. Load the page and watch the requests; treat a
  markup grep as a lower bound and never as an absence. The upside is that a
  `$script` redirect rule still catches an injected loader, because the rule
  matches the request and not whoever created it.

- **To ask whether a visitor is blocked, use a wheel.** `overflow: hidden` on
  the root stops a visitor and not a script, so `window.scrollTo()` moves a
  page that a person cannot move, and reading `getComputedStyle(...).overflow`
  tells you what the page asked for rather than what the visitor gets. On
  `artribune.com` those two readings disagree completely: `scrollTo` says the
  page scrolls behind Clickio's notice, and twelve real wheel ticks leave
  `scrollY` at 0. Drive `page.mouse.wheel` and read the resulting scroll
  position. The same care applies to calling an overlay a wall at all: a survey
  of fixed, high-z-index boxes called six things walls across thirty-one Clickio
  tenants, of which one blocked anything, one was an ad interstitial and one was
  a navigation menu. **The test that settles whose overlay it is, is causal** -
  replace the CMP's loader and see whether the element is still drawn.
- **A tenant that listens is worth more than the bundle that dispatches.**
  Everything this repo got wrong about Clickio's event - the target, the
  payload, which object the methods hang off - is spelled out in nine lines of
  `superluchas.com`'s own markup, which listens on `document.documentElement`,
  reads `detail.state`, and on a decided state reaches for
  `getGoogleConsentMode()` and `getPurposeOneAllowed()` on `__lxG__consent__`.
  It also sets a **five second deadline**, firing its own `state: 0` if nothing
  came. When a family is being built, grep the tenants for
  `addEventListener`, the CMP's own globals and its event name before reading
  the bundle a third time: the publisher's integration is a specification
  written by someone who had the documentation.
- **The CMP's loader does not always run at document_start.** WordPress
  performance plugins park it like any other script - `pianetabambini.it` has
  `type="pmdelayedscript"` on `consent_<sid>.js`, held until the visitor
  interacts, and `meteoweb.eu` carries `data-no-optimize="1"` on 29 tags. So a
  resource standing in for a loader can start with `readyState` already
  `complete` and the whole page, parked tags included, already there. Both ends
  need to work: the deferred sweep for the document_start case, and an
  immediate pass plus an immediate announcement for the late one. A probe that
  injects at document start only ever tests the first.
- **Which object a method hangs off is a finding, not a detail.** Clickio's
  simplified API lives on `__lxG__consent__`, so this repo put
  `getConsentType`, `getConsentApplicable` and `onConsentStateUpdate` there too.
  All three are on `__lxG__`, which their own source says -
  `z(Q().getConsentType) || (Q().getConsentType = ..., Q().onConsentStateUpdate
  = ...)`, where `Q()` is `c.__lxG__` - and a live page confirms: their
  `__lxG__` has seven keys, their `__lxG__consent__` has seven different ones.
  Nothing failed, no error was logged, and the suite was green, because every
  test asked the same wrong object. What found it was a tenant's own markup:
  medicitalia.it queues a function calling `__lxG__.onConsentStateUpdate`, and
  on the wrong object that throws and takes the page's AdSense and ad targeting
  with it. **Enumerate the real objects' keys on a live page and diff them
  against the resource's** - `Object.keys` on both, control against resource.
  It takes one probe and it is the only check that catches this.
- **Do not invent a callback's arguments.** The same method was handing its
  callback the TC data, which no version of theirs does. Their merge branch is
  dead - `if (O && O !== O)` is never true - and what actually runs is `O.H(e)`
  with `H: function(a){ a.apply(null, [null, !0]) }`, so the callback gets
  `(null, true)`. When the real shape is built in a file the resource stops
  being fetched, copy the shape that can be read and write down that the rest
  is unknown; a schema invented from nothing is worse than the vendor's own
  degenerate one, because a page reading a key that never existed fails in a
  place nobody will look.
- **"It parks nothing" needs the CMP's own marker, not the usual ones.** The
  Clickio family shipped claiming they park no tags, on a bundle counted for
  type="text/plain", data-src rewriting, setAttribute("type") and
  beforescriptexecute - none present. Their marker is
  `type="text/clickiocmp"`, and their loader sweeps
  `script[type="text/clickiocmp"]` with `data-clickio-cmp-*` conditions. No
  grep in that list could find it. Two of thirteen tenants use it, and the
  first three read were not among them, so the sample agreed with the wrong
  answer. Before concluding a CMP parks nothing: grep the bundle for
  querySelectorAll and for the vendor's own name as a MIME type, and read the
  markup of a tenant that actually uses the feature. A sample of three that all
  say no is not evidence that the feature does not exist.
- **An out-of-scope bundle cannot tell you what gates a tag.** Clickio's NonEu
  build parses every condition into a map and then checks it with
  `w([], ...)` - a loop over an empty array - so every parked tag is released
  whatever its conditions say, which is correct for a visitor nothing applies
  to. Read the gating off a tenant the framework covers, or off the condition
  names; a geo-specific build will happily show you a pass-through and look
  like the whole story.
- **Free only what the CMP itself parked.** A script with type="text/plain"
  might be a template's, another CMP's, or the page's own data; CookieYes
  parks with its own data-cookieyes attribute and with the
  javascript/blocked type its blocker writes. Matching the bare type as well
  would have this repo running code nobody asked it to - the opposite error
  to the cookiescript one, and just as much a behaviour change.
- **Where a CMP types its services, the type is the cut.** tarteaucitron
  gives every one of its 247 services a type - analytic, ads, api, video,
  support, other, social, google, comment - and its own respondAll takes a
  type to act on, so "keep the videos, refuse the trackers" is their model
  rather than a guess of ours. Count them before choosing: 67 analytic and 51
  ads against 26 video and 21 social is what makes the cut worth having.
- **Two of a vendor's own bundles can disagree, and replacing a build takes
  its answers with it.** tarteaucitron types acast "other" in info.gouv.fr's
  self-hosted build and "video" in their CDN's services bundle at the same
  version. A reader's real record from that page refuses it; the registry the
  unblock variant falls back to would have allowed it. So when a resource
  replaces a site's own file and then fetches the vendor's generic one to
  replace what it lost, check that the generic one is not the more permissive
  of the two - and when it is, say which name and why, in the code. Before
  concluding that a vendor's classification contradicts a field record, line
  the record up with the deployment it came from: the first reading here had
  the right answer for the wrong reason.
- **A consent a resource cannot act on is worse than a refusal.** Consenting
  to a tarteaucitron video does nothing on its own: the embed is built by that
  service's own launcher, services[key].js(), and that launcher reaches its
  elements through the replaced file's OWN helpers - fallback, getElemAttr,
  getStyleSize, addScript. Stub those and a consented video still never
  appears. Implement them, and their launchers run unchanged. Where the
  registry of launchers is not on the page, fetch the one file the replaced
  script fetches itself - and refuse anything whose type is not known yet, so
  a registry that never arrives fails closed rather than open.
- **A refusal can be the absence of a record, and then clearing it is the
  whole job.** Google Funding Choices has no API the ad stack reads: gpt.js and
  adsbygoogle.js each read exactly one thing, the FCCDCF cookie, and take the
  TC string out of its field 4. No cookie means no TC string, so writing a
  refusal there would mean minting a consent string - while writing nothing at
  all leaves a visitor who consented before installing the resource with a
  record that still says yes, for about thirteen months. So that resource
  writes nothing and clears theirs, on the host and on every registrable
  domain above it, because the domain a cookie was set with is not readable.
  Before building a record for a new family, grep the consumer - the ad or
  tag script that reads it - and find out whether it reads an API at all.
  **And expect more than one consumer, wanting different answers.** The same
  resource answers __tcfapi with a refusal, because a page-side vendor waiting
  on a CMP waits forever otherwise, while leaving the cookie absent, because
  that is the stronger statement to the ad scripts that read only the cookie.
  Nothing is stored for the API at all. That is not an inconsistency: one says
  no and the other says nothing, and neither says yes.
- **A vendor's own fallback path is the specification for a stub.** Funding
  Choices serves a different script when it has nothing to show, and booting
  that one answers every question worth asking: which globals, which iframe
  names, which command names, and the exact strings its internal queue
  answers with. It also answers the ones that look like bugs: it does NOT run
  a publisher's callbackQueue, so neither does the resource. Running it would
  be inventing a behaviour the CMP does not have on that path, which is the
  same mistake as making one do less than it does.
- **A CMP can be a front end for another CMP, and then the record that counts
  is the inner one's.** Ziff Davis's zdconsent.js injects OneTrust's
  otSDKStub.js and its own decision function reads OneTrust's groups - the
  OptanonConsent cookie, or window.OnetrustActiveGroups - over the top of the
  defaults its own cookie set. So that resource is built out of the OneTrust
  one (`// @include ../onetrust/lib/...`, with the layer handed in rather than
  called alongside) instead of reimplementing it. The trap in composing: the
  outer layer decides, so it has to drive the inner one. An accept that stands
  down - over a GPC header, there - must stand the layer underneath down with
  it, or the record the file writes and the record the CMP's own code reads
  disagree, and the page believes the inner one.
- **Read the variant off the element uBO redirected.** Two files that differ by
  two booleans (zdconsent.js and zdconsent_eu.js: gdprApplies and optinApplies)
  cannot be told apart by a resource that only looks at the page - but the
  script element keeps its original src through a `redirect=`, so
  `document.currentScript.src` says which file was asked for. A scriptlet
  injection has no currentScript, so sweep `script[src*=...]` as well.
- **A page's element ids are named properties of the window.** speedtest.net
  gives their tag `id="zdconsent"`, which makes `window.zdconsent` the script
  ELEMENT until something assigns over it. A stub that adopts "whatever object
  is already there" will hang its API on a DOM node, silently, and the page
  then replaces it. Check `nodeType === undefined` before adopting.
- **Writing nothing is not always a refusal.** Complianz's `cmplz_has_consent`
  returns true for an absent cookie where the tenant's `consenttype` is `optout`
  or `other`, so a refusal has to write `deny` per category explicitly - leaving
  the record empty consents on exactly the sites that assume consent. Check what
  the CMP's own reader does with a missing value before deciding a stub can stay
  quiet. Their record also carries the current policy id, and
  `cmplz_check_cookie_policy_id` denies everything and re-shows the banner when
  it does not match, so a record written without it is wiped on the next page.
- What varies per tenant is left alone deliberately: `publisherCC`, publisher
  restrictions, how many vendors keep legitimate interest, the tenant's consent
  language, whether Google vendors are enabled. None is derivable from a page.
- Categories and cookie fields are a deliberate superset, so a site asking about
  one its tenant never defined still gets an answer.
- **Ask who puts the banner in the page.** The legacy Cookie Law Info plugin
  looks like the easiest family here - two globals, one cookie, nothing parked
  - and a stub that only wrote the cookie would have left a visible, dead
  cookie bar on half its deployments. 3.3.2 and 4.1.10 prepend their markup
  themselves, so replacing the file leaves nothing; 1.5.4 and 1.6.3 have no
  prepend at all, because PHP prints the markup and their script only hides
  it. Grep the file for `prepend`, `appendTo`, `innerHTML` and `body` before
  deciding a no-op is enough, and look at a live page to see whether the
  markup is already there and whether their CSS hides it.
- **When the CMP is open source, run it beside the resource.** CookieConsent
  v3 is MIT-licensed, so its own `cookieconsent.umd.js` could be loaded into
  the same jsdom page as the replacement, given the same config, and compared:
  the record field for field, their `getUserPreferences`, which cookies their
  auto-clear deleted, which parked tags were freed, which callbacks fired in
  which order. That oracle found a divergence no amount of reading would have:
  a visitor who had already answered gets `onChange`, not `onFirstConsent`,
  carrying `changedCategories` and `changedServices` - and the first draft
  fired the first-consent pair every time. Do this before writing the tests,
  and pin what it establishes; do not vendor their bundle into the repo, the
  way the AMP family does not.
- **Two of their behaviours look like bugs in a harness and are not.** Their
  script manager chains on load, so a freed tag with a `src` holds the rest
  until it fires - in a page with no network nothing after it ever runs, with
  their own bundle as much as with this one. A test that put an inline parked
  tag behind a src'd one passed without having looked at it, and a test for
  their inverted `!category` form did the same. Put the tag under test first.
- **A browser signal their own code reads is theirs to honour, and the gate is
  their own switch.** A refusal is already as strong as GPC or DNT can make it,
  which is why most families here say "GPC changes their side, not this one".
  The divergence is in the other variants: tarteaucitron's unblock consents to
  video and social, and their own code, on their own
  `parameters.handleBrowserDNTRequest`, writes `<service>=false` when the
  header is sent - so with that switch on it now consents to nothing. Honour it
  where their config asks for it; where the signal is per-visitor and the
  behaviour is per-group tenant configuration that is not on the page -
  OneTrust's `IsDntEnabled` - say so in the gaps instead of guessing. And note
  that a console line said at boot cannot report any of it: theirs runs init
  afterwards.
- **A constant copied from another family is a constant nobody measured.**
  Adapting an IAB layer from `onetrust/lib/onetrust-tcf.js` carries its
  answers with it, and two of them were wrong for iubenda: the ping's
  `apiVersion`, and whether a refusal keeps vendor legitimate interests. An
  audit of all eleven layers found the same thing in inmobi. Three CMPs answer
  three different strings, each measured in their own bundle:

      OneTrust   "2"     their otTCF.js, the loaded CMP; their stub's
                         "2.0" comes only with cmpStatus "stub"
      Civic      "2.2"   their cookieControl-9.x.min.js, which also answers
                         tcfPolicyVersion 4 while its string says 5
      @iabtcf    "2"     iubenda and inmobi both build on @iabtcf/cmpapi,
                         whose CmpApiModel sets apiVersion to "2"

  Everything else in that audit held up, because it had been measured: the
  ten cmp ids all match the IAB's published list, appconsent's 4000 vendor
  ceiling is "their own vendor cap", pubtech's vendor list 178 is "pinned in
  the bundle as the list they fetch", osano's 187 is "their
  fallbackGvlVersion", and the 178/179 split across families is per-CMP rather
  than staleness. The lesson is not "re-measure everything" - it is that an
  adapted file needs its constants walked one by one against the CMP it now
  stands in for.
  The same copy carried two behaviours nobody walked: which versions are
  taken and what a removal calls back. @iabtcf/cmpapi - iubenda's
  safe-tcf-v2.js, inmobi's cmp2.js, Sourcepoint's gdpr-tcf.js, OneTrust's
  otTCF.js - takes new Set([0, 2, undefined, null]) with a string as its
  number, and calls removeEventListener back (removed, true); Osano refuses
  only a version that is given and does not parseFloat to 2. All five had
  refused "2" and some refused 0 until the round after onetrust 1.6.10.
- **Grep the family, not the file.** That audit first reported four families
  missing the stub drain. Three of them do it in the core
  (`appconsent`, `inmobi`) or through a local alias the pattern missed
  (`consentmanager`, `cookieyes`, `fundingchoices`, `pubtech`), and the
  mutation that was supposed to prove inmobi's new drain survived - because
  the core had drained already, measured, with the same zero-argument call
  their own bundle uses. The addition was reverted. Two families really do
  not drain: `civic`, where theirs does not either, and `osano` and
  `usercentrics`, whose bundles are per-tenant and were not available to say.
- **A configuration the page sets is not there at document_start.** Several of
  these read a global the page prints above the CMP's script tag -
  `_iub.csConfiguration`, `window.cookiezBannerSettings`, `window.complianz`.
  A redirect lands where that tag was, so the global is already there; a
  scriptlet runs before the page has run anything at all, and the same code
  then reads an empty object. Measured on iubenda: a record under `_iub_cs-`
  with no tenant id, in their simple form on a per-purpose tenant, and not one
  of the page's callbacks fired. On Cookiez: a record carrying an empty
  `cookiesHash`, which is the one thing their own gate checks. **Both filter
  lists recommend the scriptlet form for CSP sites, so this was the
  recommended path.** The fix is the same in both: do nothing until the
  configuration exists, then install - at once where it already does, on the
  next tick otherwise, and on every pass of
  `src/shared/lib/deferred.js` until it appears. Check this for any family
  that reads a page-authored global; complianz and tarteaucitron were checked
  and behave the same either way.
- **An absent configuration is not an empty one.** Waiting has to end
  somewhere, and `Object.keys(config).length !== 0` is the line: a settings
  object of theirs that is present but missing a field is a real deployment
  and still gets a record, while nothing at all means not yet.
- **The marker is the once-only guard.** A user with the network rule AND the
  scriptlet gets the resource twice. Cookiez already returned early on its own
  marker; iubenda did not, and injected twice it fired the page's callbacks
  twice and pushed the consent-mode signals twice. Guard on the marker, and
  mutate BOTH guards at once when testing it - a mutation that leaves the
  other one standing survives and looks like a coverage gap.
- **A loader is a better thing to replace than a bundle.** iubenda ships a
  4KB loader that reads the page's configuration and fetches 450KB of core;
  Ziff Davis and consentmanager are the same shape. Replacing the loader means
  the core is never requested, so the rule is one line and the stub does not
  have to live alongside a running CMP. Check what the loader fetches before
  writing a rule for the big file.
- **A CMP's own stub can overwrite the replacement.** iubenda's page loads
  `cs/tcf/stub-v2.js` and `cs/gpp/stub.js` itself, ahead of the loader, and
  each installs a window-level API that queues every call until their core
  arrives. One that loads *after* the replacement overwrites a working
  `__tcfapi` with one that answers nothing, so the list drops them. Their stub
  also hands its queue back differently from OneTrust's - calling `__tcfapi()`
  with no arguments returns the array, rather than parking it on
  `__tcfapi.a` - so a drain copied from one family answers nothing in another.
- **Do not block the auto-blocker.** iubenda's
  `cs.iubenda.com/autoblocking/<siteId>.js` is the file parking the trackers:
  it rewrites a tag's `src` into `data-suppressedsrc` before anything runs.
  Blocking it lets every tracker load unparked, which is the opposite of the
  point. The same reasoning applies to any CMP's blocker.
- **Some of these cannot be blocked at all, and the replacement is the only
  option.** AMP's `amp-consent` is not a CMP that owns the page, it is an
  extension of a host runtime, and that runtime refuses to build any element
  carrying `data-block-on-consent` until the extension registers a service and
  the service answers. Blocking it is worse than doing nothing: the page keeps
  the holes for ever. Before writing a rule for something that is loaded *by*
  another script rather than by the page, read what the loader does when it
  never arrives.
- **Registering with a host runtime means meeting its contract exactly, and
  the contract is in the runtime, not the extension.** For AMP, measured in
  `v0.mjs` and `v0.js`: an entry pushed onto `self.AMP` is dropped by the
  module runtime when `m` is falsy and by the classic runtime when it is
  truthy, so both entries are pushed and each runtime takes its own; and on a
  version mismatch the runtime calls `reloadExtension`, which fetches the real
  file from its `/rtv/` url and the replacement never runs at all. A hardcoded
  version is therefore not a staleness problem, it is a silent bypass - so the
  version is read through a getter, when the runtime reads the entry, from the
  `amp-version` attribute the runtime itself set. Both failures were measured
  by mutating the resource and watching the real runtime re-fetch the real
  file.
- **A console line is worth more where the work happened than where the
  script ran.** The AMP resource says its line from inside the registration
  callback, so the line names the runtime that accepted it and its absence
  means no registration - a version mismatch, or the real extension having got
  there first. Said at the top of the script instead, it reported
  `runtime=unknown` on every page that loads the way a page actually loads.
- **A pass over the document at boot matches nothing.** The replacement runs
  where the CMP's script tag is, which is in `<head>`, and uBO runs it at
  document_start: every tag the page parked for the CMP to free is below that
  point and does not exist yet. A single synchronous `querySelectorAll` is not
  a small bug, it is the whole feature failing silently, and no test built
  around a ready fixture can see it - the fixture has the nodes already. Prove
  it the way a page does, with the resource inline in `<head>` and the parked
  tag in the body, parsed: five of the six resources that free parked tags
  freed nothing. `src/shared/lib/deferred.js` is the pass-again mechanism
  (scan now, on added nodes debounced, at DOMContentLoaded, at load), and only
  the modes that free something install it.
- **A pass that runs again has to be idempotent, and freeing is usually not.**
  Where the resource removes the parked node, a second pass is a no-op. Where
  it leaves the node and inserts a copy - which is what Complianz,
  consentmanager and Termly all do, because that is what theirs do - the copy
  carries the class or the `data-` attribute that the selector matched, so the
  pass answers its own work, and the insertion is itself a mutation: it never
  stops. Read what the CMP's own code uses as its done-marker
  (`data-cmp-ab`, `cmplz-activated`) and honour it; where there is none, keep a
  `WeakSet` here rather than writing a marker onto their page. Pin it with a
  test that counts after settling twice.
- **Search what was added, not the page, once the page is parsed.** The
  observer stays for the life of the page, so a scan that walks the whole
  document runs on every batch of changes for ever - about 450us a pass on a
  thousand-element page in jsdom. `deferred.js` hands a pass after load the
  elements added since the last one; look through
  `consentRRDeferredFind(doc, added, selector)` instead of
  `doc.querySelectorAll` and the pass searches those and what is inside them,
  in document order. That is only the same answer where a scan's verdict on
  an element rests on the element and its contents - not its ancestors, not
  page state that changes without an element being added. Prove it the way
  the families here do: break the narrowed lookup and the late-tag tests have
  to fail.
- **A resource that cannot store the refusal must not remove the UI that
  could.** ConnectHolland's cookies are HttpOnly by default and no page may
  replace an HttpOnly cookie, so on a visitor who had already accepted, every
  write is dropped - and the first version of that resource still removed
  their banner, which left the visitor with the acceptance they had and no
  form to change it. Removing a CMP's UI is only earned by having answered in
  its place; where nothing could be stored, leave the UI and say so on the
  line (`written=0 blocked=5 removed=0 told=0 banner=left`), and do not fire
  the CMP's own "consent saved" event, which a page may act on. The same test
  found the sibling case: a CMP's banner served again under the site's own
  `display:none` is a settings panel to re-open, not a banner in the way.
- **On Chromium a `$redirect=` rule naming a user resource cannot work, so
  the resource has to survive being injected everywhere.** uBO gives its own
  resources a `warURL` and serves them from the extension; one of ours has
  only its bytes, so `toURL()` returns a `data:` URI, `traffic.js` passes it
  through, and Chromium refuses a data: redirect - the request fails with
  `ERR_UNSAFE_REDIRECT` and neither the CMP's script nor the replacement
  loads. The form that works there is scriptlet injection, and a list wants
  it without a domain, which puts every resource on every page. Measured by
  dropping each one onto a blank page: 2 of 46 were inert; the rest wrote a
  cookie, installed a global, changed the document or said a line.
  `src/shared/lib/present.js` is the gate - wait for the CMP's own global to
  be assigned, hand it back as a plain property, and do nothing where it
  never comes - and `test/global-inject.test.mjs` holds the line, with the
  list of families still to gate. Do not put a stub of our own where the
  CMP's global goes if waiting for theirs will do: the stub is what makes a
  resource loud on a page that is not its CMP's.
- **A read off the CMP's own object can throw, and inside its own callback
  that is silent.** Transcend's `airgap` is their API object behind their
  realm protection by the time the engine has booted, and everything this
  repo does with it runs inside their `ready()` callback, which is wrapped in
  a catch of its own. One unguarded `airgap.loadOptions.requireAuth` was
  enough to take the whole refusal with it: measured against an object that
  throws on an unknown key, `setConsent` went from called to never called and
  nothing was said. Read one key at a time, each in its own `try`, and give
  the watchdog two words rather than one - `no engine` where it never
  arrived, `no record` where it did and nothing was stored, because the
  second sends the reader somewhere else entirely.
- **Where the CMP's server writes the record, the oracle is the request its
  own script would have sent.** ConnectHolland's CookieConsentBundle stores
  nothing from JavaScript: its script POSTs the banner's form and the
  response's Set-Cookie headers are the consent, so there is no cookie of
  theirs to compare with. Their own file was loaded onto the live markup with
  XMLHttpRequest stubbed and their refusal button clicked, and the body it
  posted - `cookie_consent[analytics]=false&...` - is what their server turns
  into `Cookie_Category_analytics=false`. That body is as good an oracle as a
  stored record, and it also pins their one helper function exactly.
- **A default list is as wrong at document_start as a scan is.** The same
  family takes its categories off the form in the banner, with the four names
  from its enum as a fallback - and the banner is parsed one line *below* the
  script tag, so the fallback fired on every page and refused a category the
  site did not have (measured: a `Cookie_Category_social_media` cookie no
  Symfony route would ever read). A fallback has to wait until the thing it
  falls back from is impossible - here, until the document is no longer
  loading - and it has to stop applying once the real list has been read,
  because the pass runs again after the banner has been removed and the form
  is gone by then.
- **An attribute in a CMP's markup is not its data model.** WebToffee's
  settings modal disables its necessary checkbox, so reading `disabled` looks
  like the obvious way to tell which category is theirs to keep - but their own
  `disableAllCookies` unticks every box whose slug is not in
  `Cli_Data.strictlyEnabled`, and `disabled` is only how their CSS stops a
  click. The live payload carries `[ 'necessary', 'obligatoire' ]`: a translated
  site names the category in its own language, and the attribute reading would
  have written `yes` for a category their own reject erases. Find the list the
  CMP's own code reads and read that one.

### Read `docs/<family>.md` before changing that family's resource

The wrong ketch change below was avoidable without fetching anything. The repo
already held the answer, in `docs/ketch.md`, written when the family was built:

> Their SDK shifts that `init` entry off, drains whatever the page queued behind
> it, then **replaces `semaphore.push` with its own router and sets
> `semaphore.ketch` and `semaphore.loaded`**. All of that happens here too

That is the whole finding - their SDK replaces push, plainly, beside those two
properties - sitting in a 169-line file next to the resource, while the change
went ahead on a reading of `boot.js` alone and had to be reverted. The family
docs are where the evidence from the last reading lives; a grep of `src/` is not
a substitute for them, and neither is a fresh fetch, because the fetch can only
tell you what is true today while the doc tells you what was already settled.

`docs/securiti.md` is the counter-case and worth the contrast: it says their SDK
"drains it, then watches it" and never says how, which is exactly the gap the
Proxy reading below filled. When a reading turns up something the family doc does
not have, it belongs in that doc, not only here.

### A loader is not the library: read what it fetches

This cost two wrong "fixes" in one sitting. A page writes
`window.q = window.q || []`, and an array's own `push` is not enumerable, so
replacing it with a plain assignment adds an enumerable own property - which
looked like a defect worth correcting across the resources. ketch's `boot.js`
replaces `push` nowhere, and securiti's loader and `sdk-stub.js` replace it
nowhere either, so both were changed to `Object.defineProperty`. Both changes
were wrong, and the scripts those loaders fetch say so plainly:

```
ketch-sdk.js      window.semaphore.push = c.push.bind(c),
                  window.semaphore.ketch = a,
                  window.semaphore.loaded = !0;

cookie-consent-   o = window.SecuritiDataLayer.push,
sdk-latest.js     window.SecuritiDataLayer.push = function(){ ...
                      o.apply(this, arguments) ... return t }
```

Both plain, enumerable assignments, and both already matched line for line by
what the resources did before the "fix". A loader's job is to fetch the library
and get out of the way; the queue a page actually ends up with is installed by
the library. Checking only the loader tells you the opposite of the truth.

So there is no blanket rule here, and `defineProperty` is not the tidier option:

| the CMP | what installs the queue's push | so ours |
| --- | --- | --- |
| clickio | their loader, `defineProperty(..., { enumerable: !1 })` | `defineProperty` |
| ketch | `ketch-sdk.js`, plain assignment by `ketch` and `loaded` | plain assignment |
| securiti | `cookie-consent-sdk`: a **Proxy**, and a plain assignment only where Proxy is missing | plain assignment, and see below |
| osano | `n.push = t, n.forEach(t), n.splice(0, n.length)` | plain assignment |
| zdconsent | `_push = push`, plain assignment, `_processed = !0` | plain assignment |
| pubtech | plain assignment by `latestArgs` / `proxyEnabled` | plain assignment |
| tarteaucitron | plain assignment, appends, **no `_push`** | plain, native push in a closure |
| didomi | nothing - their SDK iterates the array and never replaces push | `defineProperty` |

Six of the eight want the plain assignment. Where a resource already matches the
CMP, leave it alone, and write down which of their files you read, because the
next person will otherwise read the loader and reach for `defineProperty` again.

Three further things to check once you have the right file open. Whether the
replacement still **appends**, wherever theirs does. Whether it **returns the new
length**. And whether it takes **every argument**: didomi's own SDK registers two
listeners in one call,
`didomiEventListeners.push({ event: "preferences.shownpurposes", ... }, { event: "preferences.shownvendors", ... })`,
and a stub reading `arguments[0]` alone dropped the second without a sound. That
was a real bug, found only because the SDK was finally read, and it is the kind
that costs a page a listener rather than tidiness.

Two gaps are known and left open deliberately, because both are fidelity rather
than a page breaking, and unevidenced tidying of exactly this kind is what
produced the two wrong fixes above.

**securiti captures only `push`, theirs captures every write.** Their SDK's
first path is not the assignment quoted above - that is the fallback for a
browser without `Proxy`. What actually runs is

```
window.SecuritiDataLayer = new Proxy(window.SecuritiDataLayer, {
    set: function(e, t, n, o) { e = Reflect.set(e, t, n, o);
        o = Number(t); return !isNaN(o) && 0 <= o && fr(o, n), e } })
```

so on every browser uBO runs on, their `push` is never replaced at all - it
stays native and non-enumerable, and entries are caught by a `set` trap on
numeric indices. Against `dist/securiti-reject.js`, `layer[layer.length] = entry`
and `unshift(entry)` both grow the array without our `take` ever seeing them,
because `push` is the only hook there is; and a `for..in` yields `["push"]` where
theirs yields nothing. Matching them means wrapping the array in a Proxy as they
do, which also settles the descriptor question by leaving `push` alone. It is a
design change to a resource that works, so it wants field evidence first.

**didomi's queues report a length no array would.** Their SDK never replaces
`push` on `didomiOnReady` or `didomiEventListeners`, so theirs is the native one:
it appends and returns the new length. Ours runs the entry and returns `1`, and
the array stays empty - so a second push returns `1` where theirs returns `2`,
and `.length` reads `0` throughout. Appending would fix both and nothing in the
resource iterates those arrays, but no page is known to read either.

`fundingchoices` looks like one of these and is not: its queue is
`googlefc.__fci`, a plain object whose `push(command, entry)` answers with a
count. A grep for `.push =` cannot tell the two apart, and a regex guessing at
"does this append" misjudged every case that was then read by hand.

### A mutant that fails to build is not a surviving mutant

The harness mutates a file in `src/`, runs `npm run build`, then the tests. A
syntactically invalid mutation makes the build **fail**, which leaves the old
`dist/` in place - so the tests run against unmutated code, pass, and the
mutation is reported as having survived. One was, and the test it was meant to
challenge was fine. Check the build's exit status before believing a survivor.

## A new family has to be registered in six places

`src/`, `filters/`, `test/`, `docs/` and `package.json` are the obvious five.
These are the ones the suite fails on, and each failure names something other
than the thing that is actually missing:

- **`test/onetrust.test.mjs`** holds a hardcoded list of every built resource
  (`resources file` / `holds exactly the named resources`). An unlisted resource
  fails a test in another family's file.
- **`tools/comparison.mjs`'s `FIXTURES`** needs an entry per resource, or
  `comparison.test.mjs` fails `has a row for every built resource` - and
  regenerating `COMPARISON.md` will not fix it, because the side-by-side table is
  built from `FIXTURES` and not from `dist/`. A sibling takes
  `sameAs: '<the reject>.js'` and needs no page of its own.
- **`testpage/cases.json`**, `tools/sites.json`, `tools/live.json` and the four
  places in `README.md` - the resource table, the pinned resource URLs, the
  filter list and the docs table.

And the one that is a real requirement rather than a registry: **a resource must
be inert on a page that has never heard of its CMP**, which
`global-inject.test.mjs` enforces two ways - `is inert where it has been gated`
and `names the gate in every resource that is off the list`. Wrap the body in
`consentRRWhenPresent(w, { globals: [ ... ] }, start)` and name the globals the
CMP itself defines. Do not reach for the `UNGATED` list to make the failure go
away: it is for the ones still to do, not for new ones.

## Two lints, and they do different jobs

`npm run lint` is `tools/lint.mjs`: the resource **format** uBO parses - blank
lines, non-ASCII, template literals, the `///` header, a lib no entry includes -
read per src file.

`npm run lint:js` is eslint, and it reads **names**, which lint.mjs cannot: a src
file is a fragment, and what it calls is declared in a lib the bundler puts
beside it. So eslint reads `dist/`, where each resource is a whole script, plus
`tools/` and `test/`. Why it is worth a step of its own: uBO wraps a scriptlet in
an empty `catch`, so a `ReferenceError` in a resource is not an error in anyone's
console - the resource stops, the CMP stays up, and nothing anywhere says why.
A mistyped helper was injected to prove it: `dist/didomi-reject.js` and
`dist/didomi-accept.js` both failed on the name.

Only correctness rules are on, no style ones. Warnings do not fail the run,
because a bundler includes a lib whole and an unused helper in some resource is
expected. `eslint.config.mjs` carries a short list of names a resource reads that
the bundle does not declare, each with the reason it is safe; the point of the
list is that anything not on it fails.

It paid for itself on the first run, on `test/`, not on a resource:

- `test/tarteaucitron.test.mjs` asserted
  `job._push === (undefined || job._push)`, which is `X === X` and could not
  fail. It was there to say something about `_push`, and when `_push` was taken
  off the array in 1.2.7 it went on passing. This is the hazard CLAUDE.md names,
  caught by a linter rather than by mutation.
- Two tests had a `set(value)` that returned a value.
- And the thing that prompted this: a test calling a `plain()` helper it never
  imported, which cost a build and a suite run to find as `plain is not defined`.

## `npm run build` is not enough before a commit

CI's build job does not only rebuild `dist/` - it diffs **`COMPARISON.md`** too:

```
- name: dist and COMPARISON.md match src
  if ! git diff --exit-code --stat -- dist COMPARISON.md; then
```

and `COMPARISON.md` is written by `tools/comparison.mjs`, which `npm run build`
does not run. Bumping a `resourceVersions` entry changes the version strings and
the KB sizes in that file, so a commit that rebuilds `dist/` alone leaves it
stale and the build goes red with every test passing locally. Four commits in a
row went red this way, each one looking clean under `npm run build` and
`node --test test/*.test.mjs`.

`npm test` runs `build`, then `comparison`, then the suite, which is why it is
the thing to run before committing. `npm run comparison` on its own is the fix
once it has already happened.

## Testing

`npm test` builds, then runs the suite **against `dist/`**, parsed with uBO's own
line rules and joined the way uBO joins several resource URLs.

- **The suite needs more heap than node gives it by default, and the flag has to
  be an environment variable.** `attacker-markup.test.mjs` boots every resource
  over the full attacker markup, twice per document - once in the body, once
  appended after load - and that one subtest runs against node's ~4.1GB default
  old-space ceiling. It usually wins and sometimes does not, and when it loses
  the worker dies with `FATAL ERROR: Ineffective mark-compacts near heap limit`
  rather than a failed assertion: the file reports `'test failed'` at `:1:1`
  with no message and its remaining subtests never report, so the run comes
  back 3061/3052/1 instead of 3062/3054/0. It reads exactly like a flaky test
  and is not one. `npm test` therefore sets
  `NODE_OPTIONS=--max-old-space-size=6144`. It must be the environment
  variable: `node --max-old-space-size=... --test` does **not** reach the test
  workers, which is where the memory is spent - measured, the flag on the
  parent left the ceiling where it was. Nothing is leaking, so do not go
  hunting, and measure the live set before you believe otherwise: collected
  deliberately between batches, the live heap is 1487MB after the first and
  then 294, 415, 297 and 55MB - it falls, so nothing accumulates. It is all
  collectable garbage, and V8 grows toward whatever ceiling it has rather than
  collecting, so peak RSS tracks the ceiling and not the live set: halving the
  resources swept moved it 4179MB to 3834MB and cutting the batch from 16 to 4
  moved it 4034MB to 3805MB, while a 7GB ceiling put it at 6161MB and forcing
  collection brought it down to 3422MB. Shrinking the markup or the sweep would
  cut real coverage, which is the one thing not to trade for a green run.

  Two measurements here were wasted on the same mistake, so take the warning
  twice: `--expose-gc` on the parent does not reach the worker either, which
  leaves `global.gc` undefined inside the test and a "forced collection" that
  silently never happens. Pass both flags through `NODE_OPTIONS` or neither
  does anything.

- **An object the page built is not deep-equal to one built in the test.**
  `assert.deepEqual` compares constructors too, so an array or object that came
  out of the jsdom realm fails against a literal here with "same structure but
  not reference-equal" - which reads like a real difference and is not. Compare
  a copy made in this realm: spread it, take `Object.keys`, or round-trip it
  through JSON. It has cost time in four families now.
- **Mutation-test anything you add.** Break the code the test covers and watch it
  fail. Three tests here passed for weeks against the wrong thing: they were
  satisfied by the document-ready full scan, not by the observer they claimed to
  test, and deleting the observer left them green. It happened again in
  cookiescript afterwards, so here is the mechanism: **jsdom fires
  `DOMContentLoaded` in the same turn as an insertion**, so a test that injects
  markup while the document is loading and then awaits a microtask is served by
  the ready-event sweep whether the observer runs or not. To test an observer,
  inject into a document that has already loaded (`await settle(50)` before
  `eval`): the ready and load sweeps are then never registered and their delayed
  pass is far off, so nothing but the observer can act.
- **An event-target bug hides behind a `window` listener.** A bubbling event
  dispatched at `document` reaches a `window` listener too, so a test listening
  there passes either way. Listen where a page listens, and assert `ev.target`
  and `ev.bubbles`.
- **Don't write a mutation that leaves a long timer.** `node --test` waits for
  the event loop to drain, so stretching a cleanup timer to ten minutes hangs
  the run rather than failing it - remove the cleanup call instead. (And a
  `pkill -f` pattern matches its own command line; kill by pid.)
- A surviving mutation is not automatically a coverage gap - check the mutation
  actually disabled the behaviour. Zeroing `maxVendorId` changes nothing because
  the decoder reads the range entries. Four more ways the same illusion appears,
  all from one sweep over `extra/optimizely.js`: an anchor that occurs twice is
  never applied at all (`referrer: ''` is in both the modern and the Classic
  visitor, so the substitution was refused and reported as a survivor); the
  wrapper that was meant to catch it was written onto a `localStorage`
  **instance**, which jsdom serves through a proxy, so it recorded nothing - wrap
  `Storage.prototype`; a baseline read after the fixture returns is a baseline of
  the damage, because an inline script in the head has already run (take it in
  `beforeParse`); and two guards that each hold the same invariant survive one at
  a time and only fall when mutated **together**.
- **A mutation that blanks a line truncates the resource, and then every test
  fails at once.** Neutering a statement by replacing it with the empty string
  leaves a blank line in `dist/`, which is where uBO's parser stops - so the rest
  of the resource is gone and the whole file reports failures. It reads as the
  strongest possible catch and proves nothing about the line you removed. Four
  mutations over `clickio` came back `fail=17` out of 17 tests that way. Replace
  the statement with `void 0;` instead and the count drops to the one or two
  tests that actually claim the behaviour. **A mutation that fails every test is
  the tell.**
- **A hang is not a survivor.** A mutation that leaks an interval leaves node
  alive after the suite has finished, so the harness reads no summary tally. Read
  the partial output before calling it a gap: the spec reporter has already
  marked each test, and it writes its own mark, not TAP's `not ok`.
- jsdom quirks that will waste your time: `deepStrictEqual` fails on objects from
  the page's realm (JSON round-trip instead); a `MessageEvent`'s `source` cannot
  be a stand-in window (define the property on the event); `document.cookie` does
  not expose a cookie's scope (use `dom.cookieJar`).

## Releasing

**Most pushes are not releases.** Push as often as you like; a version is only
for a push that changes what a user fetches. Everything else - a filter list, the
README, a test, a tool - lands on `main` with no bump, no tag and no release.

The other side of that: a release needs a version of its own, always. npm will
not take a version twice, so publishing is what a bump is for - the question is
never whether to bump a release, only whether this push is one.

That holds for a publish by hand as much as for a release. Dispatching
`publish.yml` without bumping first does nothing at all: the version is already
on npm, so the run skips the publish step and says so. Bump, push, then
dispatch.

So before reaching for `npm version`, check there is anything to ship:

```sh
git status --short dist/                 # a new resource is untracked
git diff --stat <last tag> -- dist/      # both empty means do not bump
```

Both of them, because `git diff` against a tag cannot see an untracked file, so
a whole new resource looks like nothing to ship.

Empty means the resources are byte-identical to the last release, pinned URLs
still serve the right file, and a new version would only move the pins and
publish release notes for a file nobody needs again. 1.18.1 was released that
way by mistake; it shipped a filter line and two paragraphs.

**One release has been cut with `dist/` unchanged on purpose, and 1.73.1 is it.**
npm's package page showed "This package does not have a README" for 1.73.0 while
the registry held the file perfectly well - `npm view consent-rr readme` printed
all 47,986 characters, the packument's top-level `readme` was byte-identical to
`README.md`, `README.md` was in the tarball, and npmmirror had synced it. The
page for 1.72.0 rendered its README and the page for 1.73.0 did not, from the
same stored data, which puts it in npm's own per-version indexing rather than in
anything publishable. A publish event is the only thing that re-runs that
indexing from outside, so the version was spent to get one - **and it worked**:
the page carried the README again as soon as 1.73.1 was published. So this is a
remedy that has been tried rather than a theory, and the next occurrence can go
straight to it.

**Rule out a parse failure first, because it costs nothing and a republish will
not fix one.** Render the README that failed and the last one that rendered
through any markdown parser and compare: 1.72.0 gave 55,220 characters of HTML
and 1.73.0 gave 56,583, two tables and five headings each, neither throwing. The
version that failed producing *more* HTML is what rules out anything being
swallowed. Check as well that code fences are balanced, that no line carries an
odd number of backticks, that no table row's column count differs from its
header, and that no pipe sits inside inline code - any one of those does swallow
the rest of a document, and all of them are cheap to check.

That is the exception and not a loosening of the rule above: a release with no
`dist/` change needs a reason this concrete, and the reason belongs in its commit
message. Note also that npmjs.com cannot be read from here at all - curl, headless
Chrome and WebFetch each get a 403 or a Cloudflare interstitial - so what the page
shows has to come from the person asking, which is how the 1.72.0-against-1.73.0
comparison was made.

The pins come in two shapes now - `consent-rr/v<version>/` for raw GitHub and
the name, an `@`, the version and a slash for the CDNs - and a bump has to move
both. The build fails on either being stale, which is how the CDN pair was
caught. Do not sweep a version string across these files blindly: the sentence
above names a release rather than pinning one, and a sweep rewrote it to say
the wrong release had been the mistake.

Each consent manager has its own version under `resourceVersions` in
`package.json`; the repo's `version` is what releases are named after. Bump the
family's entry when its resources change, and not otherwise - a version on a stub
means that stub changed.

When `dist/` really has changed:

```sh
# bump resourceVersions.<family> if that family's resources changed
npm pkg set version=1.2.5                   # the repo's own version
# bump the pinned URLs in README.md - the build refuses to run otherwise
npm run build && npm test
git commit -a && git push origin main          # no tag yet - see below
gh run watch "$(gh run list --workflow=build.yml --limit 1 \
    --json databaseId -q '.[0].databaseId')" --exit-status
git tag -a v1.2.5 -m '1.2.5 - what changed' && git push origin v1.2.5
gh release create v1.2.5 --verify-tag --title v1.2.5 --notes-file notes.md
```

**Tag after CI is green, not before.** A green `npm test` here is not evidence
that CI will pass: the suite leans on sleeps, so a slow or contended runner can
fail a test this machine never fails. That is not hypothetical. 1.72.0 was
bumped, committed, tagged, pushed and released on GitHub, and only then did
`publish.yml` run the suite and fail on one test in `test/iubenda.test.mjs` -
`settle(60)` followed by an assertion, which had passed here through eight
consecutive runs of that file and four of the whole suite. npm never got the
version. The tag and the release existed for a broken state, and fixing it
meant force-moving a tag that was already public.

Pushing first costs one wait and removes that entirely: `build.yml` runs on
every push to `main`, so the flake surfaces while the release is still nothing
but a commit. If it goes red, fix it and push again - no tag to move, no
release to explain, no version burnt.

If you are reading this *after* tagging a release whose publish failed, and
`dist/` is byte-identical to what the tag names, moving the tag onto the fix is
sound: nothing was ever published from it, so no consumer holds the old commit.
Cut a new version instead when anything a user fetches has changed.

`npm pkg set` rather than `npm version`, because `npm version` rewrites the
root version in `package-lock.json` too and that lands two lines of noise in
every release commit. Nothing needs them in step: `npm ci` installs fine with
the lockfile naming an older version of the project itself - it only checks
dependencies - and `npm publish` reads `package.json`. An `npm install` will
re-sync it eventually; let it, rather than carrying it in the release.

Tags sit on the last commit carrying a version, which is the state that shipped.

Publishing the GitHub release runs `.github/workflows/publish.yml`, which puts
the same version on npm with `NPM_TOKEN`. It bumps nothing: it publishes what
the tag carries, and refuses if the tag and `package.json` disagree, if the
committed `dist/` is stale, or if the suite fails. A version already on npm is a
no-op rather than a failure, because a release can be published twice and npm
versions cannot be replaced.

npm matters here because jsDelivr and unpkg then serve every resource at a
pinned url, which is a second place a uBO user resource can point at. Those urls
pin with the name, an `@`, the version and a slash, and the pin check in
`tools/build.mjs` reads that shape as well as the raw-GitHub one, so a stale CDN
url in the docs fails the build the same way. (Writing one of those urls here
with a version in it would itself fail the check, which is the check working.)

## Upstreaming to Brave

Brave carries these resources in [brave/adblock-resources](https://github.com/brave/adblock-resources),
under `resources/`, **byte-identical to `dist/`**. So a PR there is a file copy
and a rebuild, and nothing else.

Release first. Their library tracks the last merged pull request rather than
`main`, so the files in a PR should be a published tag - and the per-family
versions in the headers are what a reviewer reads to see what moved.

Pick the files by **content, not by version string**: `filecmp.cmp(..., shallow=False)`
between their `resources/<name>` and our `dist/<name>`. Only files already in
their tree - adding one is a different PR and a different conversation - and
never an `extra/` family, which they do not carry at all and which are not
consent managers.

**Then rebuild `dist/resources.json`, or CI fails.** That file is generated
*and committed*, and it holds every resource base64-encoded, so updating
`resources/` alone leaves it naming the previous builds. Their `verify.js` says
so outright:

```js
test('dist/resources.json is up to date', t => {
    const committed = JSON.parse(fs.readFileSync('dist/resources.json', 'utf8'))
    const generated = readResources()
    assert.deepStrictEqual(committed, generated, 'dist/resources.json is out of date - run "pnpm build"')
})
```

PR #382 failed exactly that way: 37 files updated, the artifact left behind, and
the base64 in the diff decoded to `consent-rr zdconsent 1.0.34` where 1.0.35 was
expected. `metadata.json` is a different matter and needs nothing - it carries
names and mime rather than contents, so it only changes when a resource is added
or renamed. Checking that one and stopping there is what caused the miss.

```sh
# in a clone of the fork, branched from upstream/master (not main)
# copy the differing files from dist/, then:
node build                      # regenerates dist/resources.json
git diff --stat                 # the 37 files plus dist/resources.json, nothing else
```

`npm install` there needs the `adblock-rs` cdylib and a Rust toolchain, so
`node verify` may not run locally - but **`node build` imports only `fs`, `path`
and `./index.js`**, so it runs anywhere. Run it before pushing even when the
suite cannot: it is the half that was missed, and their CI is an expensive place
to discover it.

Worth saying in the PR body, because a reviewer cannot see it: which files were
deliberately left out and why. The `-unblock` builds Brave defaults to for 18
families, resources they carry no copy of, and any coverage that lives in
`filters/` rather than in a resource - RCS's extra hosts are rules, so bumping
`rcs-reject.js` does not carry them, and that belongs in `brave-elc-resources.txt`
in `brave/adblock-lists` instead.

## Commits

Authored `ryanbr <mp3geek@gmail.com>`. No AI attribution trailers, no
`Co-Authored-By`. Write what changed and why it was wrong before, in prose; the
commit log here is the design record.
