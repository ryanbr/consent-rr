# Sirdata

Part of [consent-rr](../README.md).

```
||consentframework.com/js/$script,redirect=sirdata-reject.js
```

Sirdata's CMP runs from `consentframework.com`, on French publishers and
on Kotaku and Gizmodo. A site loads two files:

```html
<script src="https://cache.consentframework.com/js/pa/41707/c/KGWlR/stub"></script>
<script src="https://cache.consentframework.com/js/pa/41707/c/KGWlR/cmp" async></script>
```

The stub queues `__tcfapi`, their own `__sdcmpapi` and `__gpp`, and puts up
a locator frame for each. The second file is the loader, with the tenant's
settings and vendor lists inlined. It adds the engine,
`choices.consentframework.com/js/b/gdpr-v3/<hash>/banner.js`, or `cmp.js`
where that fails. The engine shows the banner and logs a choice to
`api.consentframework.com/api/v1/public/user-action`. All of these files are
under `/js/`, so one rule replaces them all. The resource does nothing the
second time it runs, so it can answer both the stub and the loader. With the
loader replaced, neither the engine nor the logging endpoint is requested.

## What it answers

Their engine answers `__tcfapi` and `__sdcmpapi` with one handler, and so
does this. Read off `cmp.js`:

- **cmpId** 92, **cmpVersion** 23, **apiVersion** `"2.0"`.
- **Vendor list** 190 and **policy version** 5: the list the loader for
  partner 24697 carried.
- **publisherCC** `FR`. Theirs takes each tenant's own from the loader
  this replaces: of nine tenants seen, six `FR`, and `US` (Kotaku's), `ES`
  and `UY`.
- **isServiceSpecific** true.
- **ping** answers `displayStatus: "disabled"`, as theirs does once a
  choice is on record.
- **Versions:** only 2, 0 or none is taken. The string `"2"` is refused,
  as theirs refuses it.
- **removeEventListener** answers with one argument, `true` or `false`.
- **getTCData** refuses a vendor list holding anything but positive numbers.

The string refuses everything: no purpose, special feature, vendor or
publisher purpose. Their maps list each id the vendor list has as `false`.
Here they are empty, which reads the same to anything that asks whether an
id is granted.

`getVendorList`, `getContextData`, `revokeUtiq`, `getLateConsentStatus` and
the rest fetch or read state this does not have, and are refused as an
unknown command is. Theirs also puts `hostName` and `cookieList` in
`getTCData`; this does not. `__gpp` is not answered: theirs builds it from their
engine, and with the stub replaced there is no `__gpp` on the page.
`window.Sddan.cmp.displayUI` is there and does nothing, so a site's "cookie
settings" link, Kotaku's among them, does not throw.

## What it writes

- **`euconsent-v2`**, as theirs writes it: on the registrable domain,
  `SameSite=Lax`, `Secure` on https, for 180 days. Tenants set their own,
  180 to 390 days seen; this writes the cookie again on every visit. A
  tenant can have theirs write it on the host only; this always writes it
  on the registrable domain. Every earlier copy, on the host or any parent,
  and on every path a browser matches rather than the root alone, is cleared
  first (1.0.4) - a browser hands a deeper path first, so a stale
  `euconsent-v2` on `/a/b/` was given to a vendor *ahead of* the refusal, and
  the write's own check could not see it: it finds this value among the copies
  and reports a success either way. `euconsent-v2` is the IAB's own name, so a
  CMP the site used before this one may have set it with a path. A tenant that
  turns the TCF off has theirs write `sdconsent-v2` instead; this always
  writes `euconsent-v2`.
- **Google consent mode:** all four signals denied, as a `default` where the
  page set none and then an `update`, once the page is parsed.

## Parked tags

A site parks a tag by putting its url in `data-cmp-src`, with conditions in
`data-cmp-vendor`, `data-cmp-purposes` and the like, and a fallback in
`data-cmp-fallback-src`. Their engine marks each tag `data-cmp-handled="1"`
and frees it once its conditions pass:

- A script is copied into `<head>` with every attribute except their
  `data-cmp-` ones. If `data-cmp-parent` names an element id, the copy goes
  there instead.
- An image, frame or media element gets the url as its `src`.

`sirdata-reject.js` frees what theirs frees under a refusal. That is only a
tag with no purpose, provider or publisher purpose that is either
unchecked (`data-cmp-disable-check="true"`) or a fallback. A tag with no
conditions at all is checked against purpose 1 plus one other, which a
refusal does not give.

That leaves Kotaku's and Gizmodo's comments off. Their spot.im launcher is
parked with nothing but `data-cmp-src`, so refusing on their own banner
leaves the comments off too. It is also why a cookie list that blocks
their CMP leaves the comments off.
[AdGuard allowlisted the CMP](https://github.com/AdguardTeam/AdguardFilters/issues/240003)
there for that reason.

`sirdata-reject-unblock.js` is for such a site. It writes the same refusal,
gives the same TCF answer and sends the same consent mode, but frees every
parked tag:

```
||consentframework.com/js/$script,redirect=sirdata-reject-unblock.js:10,domain=kotaku.com|gizmodo.com
```

On Brave this is already the default - its own list points sirdata at
`sirdata-reject-unblock.js`, so the filter above is for uBlock Origin. See the
README.

The freed tag loads its vendor's script. That vendor reads the refusal
through `__tcfapi`, but it can see the visit. Use that rule per site,
where the site is broken without it.

Their `cdn.sirdata.eu/youtube-iframe.js`, on Kotaku as well, points every
YouTube embed at a wall, `cdn.sirdata.eu/load_with_tcf.php?url=<embed>`.
The wall asks `__tcfapi` and plays only with purposes 1, 3 and 4 granted,
which neither resource grants. Its "Update my choices" button asks for
their banner again, and with `displayUI` doing nothing here, the video
stays behind it under `sirdata-reject.js`.

`sirdata-reject-unblock.js` puts the embed back. The wrapper walls a frame
by setting its `src`: when the page is parsed, as a frame goes in, and
through the `createElement` it replaces, whose frames get a `src` setter
and `setAttribute` of their own. Unblock watches for that change and sets
the `url=` back with the element's own `setAttribute`, so the wrapper does
not catch it. Only a url on the YouTube hosts their wrapper checks is put
back, and only in a frame pointed at the wall. The embed then loads with
the page, no click asked, so YouTube sees the visit as the vendor of a
freed tag does; it too reads the refusal through `__tcfapi`. Vimeo and the
rest are not wrapped by theirs. A frame a page builds in script, a player
made with the YouTube API among them, goes in already walled and is put
back as it goes in. A frame inside a shadow root is out of reach.

AdGuard's Cookie Notices list allowlists their stub and loader on these two
sites, and any exception cancels a redirect that is not `$important`. With
that list on, add `,important` to the `consentframework.com` rule.

Neither resource runs a `data-cmp-src` as code. If the attribute reads as a
function, theirs calls it; here a `javascript:` url is skipped, and so is a
`data:` url on a script, which would carry its code in the attribute
itself. Theirs loads both. Anything else is loaded as a url.
