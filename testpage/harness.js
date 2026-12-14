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

    For a replaced row, stubs() then lists what the resource installed and
    asks the standard APIs among it - TCF, GPP, US Privacy - what they answer.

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
        // The standard APIs the setup put up - a CMP's embed snippet often
        // stands up a queueing __uspapi or __tcfapi before its tag - so a
        // resource taking one over can be told from one leaving it be.
        '  window.__crr.apis = {};',
        '  ["__tcfapi","__gpp","__uspapi"].forEach(function(n){',
        '    if (typeof window[n] === "function") { window.__crr.apis[n] = window[n]; }',
        '  });',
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

    // What a resource that ran installed, and whether the standard APIs among
    // it answer as their specs say - the ones a page and its ad stack call
    // without knowing which consent manager is there. Read off the frame
    // before it goes; each call is given a second to answer.
    const ANSWER_MS = 1000;
    const ask = (call) => new Promise(resolve => {
        let done = false;
        const timer = setTimeout(( ) => {
            done = true;
            resolve({ answered: false });
        }, ANSWER_MS);
        try {
            call((data, success) => {
                if ( done ) { return; }
                done = true;
                clearTimeout(timer);
                resolve({ answered: true, data, success });
            });
        } catch (e) {
            done = true;
            clearTimeout(timer);
            resolve({ answered: false, threw: String(e && e.message || e) });
        }
    });
    const unanswered = (api, r) => ({
        api, ok: false,
        detail: r.threw !== undefined ? 'threw: ' + r.threw : 'no answer in ' + ANSWER_MS + 'ms',
    });

    const CHECKS = [
        {
            global: '__tcfapi', api: 'TCF ping',
            call: fn => cb => fn('ping', 2, cb),
            judge: ({ data }) => {
                const ok = data !== null && typeof data === 'object' &&
                    data.cmpLoaded === true && data.cmpStatus === 'loaded';
                return { ok, detail: ok
                    ? 'cmpId ' + data.cmpId + ', policy ' + data.tcfPolicyVersion
                    : 'cmpLoaded ' + (data && data.cmpLoaded) + ', cmpStatus ' + (data && data.cmpStatus) };
            },
        },
        {
            global: '__tcfapi', api: 'TCF data',
            call: fn => cb => fn('getTCData', 2, cb),
            judge: ({ data, success }) => {
                const string = data !== null && typeof data === 'object' &&
                    typeof data.tcString === 'string' && data.tcString !== '';
                const ok = success === true && string;
                return { ok, detail: ok
                    ? 'tcString, ' + data.eventStatus
                    : 'success ' + success + (string ? '' : ', no tcString') };
            },
        },
        {
            global: '__gpp', api: 'GPP ping',
            call: fn => cb => fn('ping', cb),
            judge: ({ data }) => {
                const ok = data !== null && typeof data === 'object' &&
                    typeof data.gppVersion === 'string' && data.cmpStatus === 'loaded';
                return { ok, detail: ok
                    ? data.gppVersion + ', ' + data.signalStatus
                    : 'cmpStatus ' + (data && data.cmpStatus) };
            },
        },
        {
            global: '__uspapi', api: 'USP data',
            call: fn => cb => fn('getUSPData', 1, cb),
            judge: ({ data, success }) => {
                const string = data !== null && typeof data === 'object' ? data.uspString : undefined;
                const ok = success === true && /^1[-YN]{3}$/.test(String(string));
                return { ok, detail: ok ? string : 'success ' + success + ', uspString ' + string };
            },
        },
    ];

    const stubs = async w => {
        const out = { version: '', mode: '', globals: [], kept: [], checks: [] };
        const t = w.__crr || {};
        const before = new Set(t.before || []);
        try {
            // Not the index of a frame it added - window[0] is the locator
            // frame a TCF or GPP stub puts up, not a name it defined.
            out.globals = Object.getOwnPropertyNames(w)
                .filter(name => before.has(name) === false && name !== '__crr' &&
                    /^\d+$/.test(name) === false)
                .sort();
        } catch (e) {
        }
        // The resource that answered: its marker, else its console line.
        for ( const name of out.globals ) {
            let value;
            try { value = w[name]; } catch (e) { continue; }
            if ( value === null || (typeof value !== 'object' && typeof value !== 'function') ) {
                continue;
            }
            // On the CMP's own global, or a global of its own for a family
            // whose CMP has none.
            let marker;
            try {
                marker = MARKER_NAME.test(name) ? value : value.consentRR;
            } catch (e) {
                continue;
            }
            if ( marker === null || typeof marker !== 'object' ) { continue; }
            if ( typeof marker.version !== 'string' ) { continue; }
            out.version = marker.version;
            if ( typeof marker.mode === 'string' ) { out.mode = marker.mode; }
            break;
        }
        const line = /^\[consent-rr\] \S+ (\d+\.\d+\.\d+)/.exec((t.lines || [])[0] || '');
        if ( out.version === '' && line !== null ) { out.version = line[1]; }
        // Every standard API the page has now, whoever put it there: what a
        // page's ad stack calls is whatever answers to the name. One the
        // setup put up is listed too - as taken over, or as left alone.
        const setup = t.apis || {};
        const present = new Set();
        for ( const name of [ '__tcfapi', '__gpp', '__uspapi' ] ) {
            let fn;
            try { fn = w[name]; } catch (e) { continue; }
            if ( out.globals.includes(name) ) {
                present.add(name);
            } else if ( setup[name] !== undefined ) {
                present.add(name);
                if ( fn === setup[name] ) {
                    out.kept.push(name);
                } else {
                    out.globals.push(name);
                }
            }
        }
        out.globals.sort();
        out.checks = await Promise.all(CHECKS
            .filter(check => present.has(check.global))
            .map(async check => {
                let fn;
                try { fn = w[check.global]; } catch (e) {}
                if ( typeof fn !== 'function' ) {
                    return { api: check.api, ok: false, detail: 'not a function' };
                }
                const r = await ask(check.call(fn));
                if ( r.answered === false ) { return unanswered(check.api, r); }
                try {
                    return Object.assign({ api: check.api }, check.judge(r));
                } catch (e) {
                    return { api: check.api, ok: false, detail: 'unreadable answer' };
                }
            }));
        return out;
    };

    root.ConsentRRTest = { frameHtml, verdict, markers, settle, stubs };
})(typeof window !== 'undefined' ? window : globalThis);
