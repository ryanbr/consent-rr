/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    A url that runs as code where it lands: javascript:.

    A resource that frees a parked iframe, embed or link copies its data-src
    or data-href into src or href. A page that lets a visitor post an iframe
    and checks only its src lets data-src through as written, so
    data-src="javascript:..." would come out a live iframe running in the
    page's own origin. That scheme is never a real embed, and is left parked;
    every other url is freed as the page wrote it.

    Read as a browser reads a scheme: any case, leading spaces and control
    characters dropped, a tab or newline inside it ignored.

*/

function consentRRRunsAsCode(url) {
    const plain = String(url)
        .replace(/[\t\n\r]/g, '')
        .replace(/^[\u0000-\u0020]+/, '');
    return /^javascript:/i.test(plain);
}
