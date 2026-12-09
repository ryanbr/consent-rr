/*******************************************************************************
    consent-rr - test page harness
    SPDX-License-Identifier: GPL-3.0-or-later

    One frame per case. The frame is a page of its own: what the CMP's real
    embed puts above its tag (the case's setup), then the tag itself, at the
    url the filter list targets. Whatever uBO does to that request is what the
    frame sees, and the verdict is read off what was left behind:

      replaced   consent-rr ran - its "[consent-rr]" console line, a
                 <global>.consentRR marker, or one of its *RR globals
      unblocked  the vendor's own file loaded and ran: it left globals,
                 threw, wrote to the console, or added to the document -
                 none of which an empty answer does
      neutered   it loaded and did nothing - an empty answer, noopjs
      blocked    the request failed: a network block (or, on Chromium, a
                 redirect to a user resource, which it refuses)
      timeout    neither load nor error arrived in time

    Shared by index.html and test/testpage.test.mjs, so the classification
    the page shows is the one the suite checks.
*******************************************************************************/

(function(root) {
    'use strict';

    // Names a resource here leaves on the window when it has run. Most hang a
    // consentRR object on the CMP's own global; the families whose CMP has no
    // global of its own set one named for themselves.
    const MARKER_NAME = /(?:ConsentRR|[a-z]RR|_consent_rr)$/;

    const escapeAttr = s => String(s)
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Runs first in the frame, before the case's setup and the CMP's tag:
    // listen for the console line and for errors thrown from the tag's url,
    // then snapshot the window once the setup has run, so the setup's own
    // globals are not counted as the vendor's.
    const probe = url => [
        '(function(){',
        '  var t = window.__crr = { lines: [], errors: 0, spoke: 0,',
        '    loaded: null, before: null, nodes: 0,',
        '    url: ' + JSON.stringify(url) + ' };',
        '  ["log","info","warn","error","debug"].forEach(function(m){',
        '    var o = console[m];',
        '    if (typeof o !== "function") { return; }',
        '    console[m] = function(){',
        '      try { var s = String(arguments[0]);',
        '        if (s.indexOf("[consent-rr]") === 0) { t.lines.push(s); }',
        '        else { t.spoke += 1; } }',
        '      catch (e) {}',
        '      return o.apply(console, arguments);',
        '    };',
        '  });',
        '  window.addEventListener("error", function(ev){',
        '    if (typeof ErrorEvent !== "function" ||',
        '        !(ev instanceof ErrorEvent)) { return; }',
        // A cross-origin script's error reaches the page masked, as
        // "Script error." with no file - and the tag is the only
        // cross-origin script in this frame.
        '    var file = String(ev.filename || "").split("#")[0];',
        '    if (file === t.url ||',
        '        (file === "" && /^Script error\\.?$/.test(String(ev.message)))) {',
        '      t.errors += 1;',
        '    }',
        '  }, true);',
        '})();',
    ].join('\n');

    const snapshot = [
        '(function(){',
        '  window.__crr.before = Object.getOwnPropertyNames(window);',
        // Elements so far; the tag and the body are the two still to come.
        '  window.__crr.nodes = document.getElementsByTagName("*").length + 2;',
        '})();',
    ].join('\n');

    // url is absolute: a frame from srcdoc resolves against its parent, but a
    // caller (and the suite) may not be in one.
    const frameHtml = (testCase, url) => [
        '<!DOCTYPE html><html><head><meta charset="utf-8">',
        '<script>' + probe(url) + '</script>',
        '<script>' + (testCase.setup || '') + '</script>',
        '<script>' + snapshot + '</script>',
        '<script src="' + escapeAttr(url) + '"' +
            ' onload="window.__crr.loaded=true"' +
            ' onerror="window.__crr.loaded=false"></script>',
        '</head><body></body></html>',
    ].join('\n');

    const markers = w => {
        const found = [];
        let names = [];
        try { names = Object.getOwnPropertyNames(w); } catch (e) { return found; }
        for ( const name of names ) {
            if ( name === '__crr' ) { continue; }
            if ( MARKER_NAME.test(name) ) { found.push(name); continue; }
            let value;
            try { value = w[name]; } catch (e) { continue; }
            if ( value === null || value === undefined ) { continue; }
            if ( typeof value !== 'object' && typeof value !== 'function' ) {
                continue;
            }
            // A DOM node is not a marker even if something wrote one onto it.
            try {
                if ( typeof value.nodeType === 'number' ) { continue; }
                if ( value.consentRR !== undefined ) {
                    found.push(name + '.consentRR');
                }
            } catch (e) {
            }
        }
        return found;
    };

    // The verdict, from the frame's window. Returns { status, detail }.
    const verdict = w => {
        const t = w.__crr;
        if ( t === undefined || t === null ) {
            return { status: 'timeout', detail: 'the frame never ran' };
        }
        const found = markers(w);
        if ( t.lines.length !== 0 || found.length !== 0 ) {
            return {
                status: 'replaced',
                detail: t.lines.length !== 0
                    ? t.lines[0]
                    : 'marker: ' + found.join(', '),
            };
        }
        if ( t.loaded === false ) {
            return { status: 'blocked', detail: 'the request failed' };
        }
        if ( t.loaded !== true ) {
            return { status: 'timeout', detail: 'no load or error event' };
        }
        const before = new Set(t.before || []);
        let added = [];
        try {
            added = Object.getOwnPropertyNames(w)
                .filter(name => before.has(name) === false && name !== '__crr');
        } catch (e) {
        }
        let grew = 0;
        try {
            grew = w.document.getElementsByTagName('*').length - (t.nodes || 0);
        } catch (e) {
        }
        if ( added.length !== 0 || t.errors !== 0 || t.spoke !== 0 || grew > 0 ) {
            const parts = [];
            if ( added.length !== 0 ) {
                parts.push('globals: ' + added.slice(0, 6).join(', ') +
                    (added.length > 6 ? ', +' + (added.length - 6) : ''));
            }
            if ( t.errors !== 0 ) { parts.push('threw ' + t.errors + 'x'); }
            if ( t.spoke !== 0 ) { parts.push('console ' + t.spoke + 'x'); }
            if ( grew > 0 ) { parts.push('added ' + grew + ' element(s)'); }
            return { status: 'unblocked', detail: parts.join('; ') };
        }
        return {
            status: 'neutered',
            detail: 'loaded and did nothing - an empty answer (noopjs)',
        };
    };

    // What a case knows about its own url, applied to the verdict. A url
    // with no live copy cannot tell a block from a 404; a file that is idle
    // on a bare page - it waits for something only its real page has -
    // cannot tell itself from an empty answer. Either reads inconclusive
    // rather than claim a block nobody can see.
    const settle = (testCase, result) => {
        if ( testCase.live === false &&
            (result.status === 'blocked' || result.status === 'timeout') ) {
            return { status: 'inconclusive', detail: result.detail +
                ' - and with no live copy of this url, a 404 looks the same' };
        }
        if ( typeof testCase.idle === 'string' && result.status === 'neutered' ) {
            return { status: 'inconclusive', detail: 'loaded and did nothing,' +
                ' which this file does on its own too: ' + testCase.idle };
        }
        return result;
    };

    root.ConsentRRTest = { frameHtml, verdict, markers, settle };
})(typeof window !== 'undefined' ? window : globalThis);
