/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Every path a browser hands this document a cookie on.

    A resource that clears a consent record has the same problem with the path
    as it has with the domain: the one a cookie was set with is not readable,
    so clearing "the" cookie means clearing every candidate. The domain half
    of that was always there - on the host, then on each parent. The path half
    was not, and it was found twice in a day, in fundingchoices and then in
    opencmp and sirdata.

    A browser hands a document every cookie whose path is a prefix DIRECTORY
    of its own, and orders the deeper one first. So on /a/b/page.html a stale
    record on /a/b/ is not merely surviving beside a refusal written on / - it
    is handed to a vendor ahead of it, and a reader taking the first match
    gets the consent. Where the resource verifies its write by reading the
    name back, that check does not catch it either: the value it wrote is
    among the copies, so the write reports a success.

    Both spellings of each ancestor are returned, "/a" and "/a/", because a
    cookie set on either is matched here and the two are distinct in the jar.
    The document's own path comes last when it is not a directory. Measured on
    /a/b/page.html, a browser matches six:

        /  /a  /a/  /a/b  /a/b/  /a/b/page.html

    Give it location.pathname. Clearing a path the record was never on costs
    one assignment and removes nothing.

*/

function consentRRCookiePaths(pathname) {
    const here = String(pathname || '/');
    const out = [ '/' ];
    let at = here.indexOf('/', 1);
    while ( at !== -1 ) {
        out.push(here.slice(0, at));
        out.push(here.slice(0, at + 1));
        at = here.indexOf('/', at + 1);
    }
    if ( out.includes(here) === false ) { out.push(here); }
    return out;
}
