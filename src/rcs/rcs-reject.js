/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr
    SPDX-License-Identifier: GPL-3.0-or-later

    Home: https://github.com/ryanbr/consent-rr

    Stands in for RCS MediaGroup's CMP, rcs_iabtfc2/<v>/index.min.js on
    components2.corriereobjects.it and components2.gazzettaobjects.it, used
    by corriere.it, gazzetta.it and the group's other Italian titles.

    No pay-or-accept wall: window.CmpRcs and window.cmp stay undefined, so
    the page's own code that builds the wall never starts. __tcfapi answers
    with a refusal, in their shape and under their cmpId, and what the page's
    stub queued before it is answered too. The refusal is stored as
    euconsent-v2, where theirs stores it, as their video player needs it.

*/

(function() {
    'use strict';
    // @include lib/rcs-core.js
    consentRRRcs();
})();
