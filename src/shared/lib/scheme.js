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

// AND A URL THAT CARRIES ITS OWN CONTENT, where the thing it is freed onto
// runs it or renders it: data:. Two elements, two reasons.
//
// A SCRIPT, which is a reading of a CMP: consentmanager's isSafeUnblockUrl
// refuses data: for a script and allows it everywhere else, and sirdata's own
// check stops at scripts too. On a script a data: url is code this origin
// runs, and a blocker parks network tags, so it is never the real url of a
// parked one. iubenda, cookiescript and cookiefirst each held that check
// themselves before this did; six families on one rule is why it moved here.
//
// A FRAME, which is a policy of ours: a data: document gets an opaque origin,
// so it cannot read the page that holds it, but it is still a visitor's
// markup painted inside that page and it can navigate the top window from
// there. No CMP parks one - a data: url makes no request, so a blocker has
// nothing to hold - so refusing it costs a real embed nothing.
//
// Asked per element, because an image is the opposite case: a
// data:image/gif is a real inline image and these CMPs free them, which
// four of their tests pin. An img, a source, a link keep the looser rule.

const consentRRRunsOrRendersContent = node => {
    try {
        const tag = String(node && node.nodeName || '').toUpperCase();
        return tag === 'SCRIPT' ||
            tag === 'IFRAME' || tag === 'FRAME' ||
            tag === 'EMBED' || tag === 'OBJECT';
    } catch ( ex ) {
    }
    return false;
};

function consentRRFreeable(url, node) {
    if ( consentRRRunsAsCode(url) ) { return false; }
    if ( consentRRRunsOrRendersContent(node) === false ) { return true; }
    const plain = String(url)
        .replace(/[\t\n\r]/g, '')
        .replace(/^[\u0000-\u0020]+/, '');
    return /^data:/i.test(plain) === false;
}
