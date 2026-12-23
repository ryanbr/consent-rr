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
// renders a document: data:. This is a policy of ours rather than a reading
// of a CMP - the only vendor rule here that was measured on the question,
// consentmanager's isSafeUnblockUrl, refuses data: for a script and allows
// it everywhere else, and sirdata's own check stops at scripts too. What is
// left after the script rule is a frame: a data: document gets an opaque
// origin, so it cannot read the page that holds it, but it is still a
// visitor's markup painted inside that page and it can navigate the top
// window from there. No CMP parks one - a data: url makes no request, so a
// blocker has nothing to hold - so refusing it costs a real embed nothing.
//
// Asked per element, because an image is the opposite case: a
// data:image/gif is a real inline image and these CMPs free them, which
// four of their tests pin. An img, a source, a link keep the looser rule.

const consentRRRendersDocument = node => {
    try {
        const tag = String(node && node.nodeName || '').toUpperCase();
        // A script as well, which is the rule the comment above reports from
        // consentmanager's own isSafeUnblockUrl and sirdata's check: on a
        // script a data: url is code this origin runs, and these blockers park
        // network tags, so it is never the real url of one. iubenda,
        // cookiescript and cookiefirst each wrote that check for themselves
        // before this did - six families holding one rule is where it belongs
        // here instead.
        return tag === 'IFRAME' || tag === 'FRAME' ||
            tag === 'EMBED' || tag === 'OBJECT' || tag === 'SCRIPT';
    } catch ( ex ) {
    }
    return false;
};

function consentRRFreeable(url, node) {
    if ( consentRRRunsAsCode(url) ) { return false; }
    if ( consentRRRendersDocument(node) === false ) { return true; }
    const plain = String(url)
        .replace(/[\t\n\r]/g, '')
        .replace(/^[\u0000-\u0020]+/, '');
    return /^data:/i.test(plain) === false;
}
