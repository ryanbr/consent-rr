// What tools/lint.mjs does not do. That one is about the resource format uBO
// parses - blank lines, non-ASCII, template literals, the header - and it reads
// each src file on its own, which is why it cannot say anything about a name: a
// src file is a fragment, and what it calls is declared in a lib the bundler
// concatenates beside it. This reads the finished article instead.
//
// Two targets, for two different reasons.
//
// dist/*.js is what uBlock Origin fetches and runs, and each one is a complete
// script by then, so a name that resolves nowhere is a real defect here. It
// matters more than it looks: uBO wraps a scriptlet in an empty catch, so a
// ReferenceError in a resource is not a stack trace in anyone's console - the
// resource simply stops, the CMP stays up, and nothing anywhere says why.
//
// tools/ and test/ are ordinary modules, and `no-undef` is worth having for the
// plain reason that it caught a test calling a helper that file never imported.
// That one only showed up as a runtime failure, after a build and a suite run.

const BROWSER = [
    'window', 'document', 'navigator', 'location', 'localStorage',
    'sessionStorage', 'setTimeout', 'clearTimeout', 'setInterval',
    'clearInterval', 'console', 'JSON', 'Date', 'Math', 'Object', 'Array',
    'String', 'Number', 'Boolean', 'RegExp', 'Error', 'TypeError', 'Promise',
    'Map', 'Set', 'WeakMap', 'WeakSet', 'Symbol', 'Proxy', 'Reflect',
    'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI',
    'btoa', 'atob', 'escape', 'unescape', 'parseInt', 'parseFloat', 'isNaN',
    'isFinite', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder',
    'MutationObserver', 'Node', 'Element', 'HTMLElement', 'HTMLScriptElement',
    'Event', 'CustomEvent', 'MessageEvent', 'XMLHttpRequest', 'fetch',
    'Response', 'Request', 'Headers', 'FormData', 'Blob', 'File', 'FileReader',
    'Image', 'Audio', 'CSS', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame', 'queueMicrotask', 'structuredClone', 'crypto',
    'performance', 'history', 'screen', 'frames', 'parent', 'top', 'self',
    'globalThis', 'Function', 'Intl', 'ArrayBuffer', 'Uint8Array', 'DataView',
    'BigInt', 'Infinity', 'NaN', 'undefined', 'addEventListener',
    'removeEventListener', 'dispatchEvent', 'postMessage', 'getSelection',
    'innerHeight', 'innerWidth', 'outerHeight', 'outerWidth', 'scrollX',
    'scrollY', 'pageXOffset', 'pageYOffset', 'devicePixelRatio', 'matchMedia',
    'scrollTo', 'scrollBy', 'alert', 'confirm', 'prompt', 'frameElement',
    'DOMParser', 'XPathResult', 'NodeFilter', 'ShadowRoot', 'customElements',
];

const NODE = [
    'console', 'process', 'Buffer', 'URL', 'URLSearchParams', 'TextEncoder',
    'TextDecoder', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'setImmediate', 'queueMicrotask', 'structuredClone', 'fetch', 'Response',
    'Request', 'Headers', 'FormData', 'Blob', 'AbortController', 'AbortSignal',
    'btoa', 'atob', 'crypto', 'performance', 'globalThis', '__dirname',
    '__filename', 'require', 'module', 'exports',
];

// Names a resource reads that nothing in the bundle declares, each one checked
// by hand and each safe where it stands. Keep this list short, and add to it
// only with the reason, because its whole purpose is that anything NOT on it
// fails.
const READ_BARE = {
    // A page global, read as `configSFBXAppConsent.callbacks` inside a try, so
    // a page without it throws a ReferenceError the catch is there to swallow.
    configSFBXAppConsent: 'readonly',
    // Declared by lib/complianz-tcf.js, which complianz-reject.js includes and
    // complianz-accept.js does not, so in the accept build the shared call site
    // in complianz-core.js finds nothing. It is guarded - the line above it is
    // `if ( typeof consentRRComplianzTcf !== 'function' ) { return 'left'; }` -
    // so the accept build answers no __tcfapi rather than throwing. Whether it
    // should answer one is an open question, not a crash; see docs/complianz.md.
    consentRRComplianzTcf: 'readonly',
};

const asGlobals = names => Object.fromEntries(names.map(n => [ n, 'readonly' ]));

// Three names are unused on purpose, and a permanent warning is how a check
// earns being ignored - so they are named here instead of left to sit:
//
//   consentRRDeferredFind  shared/lib/deferred.js goes in whole, and 14 families
//                          call it where 5 do not. Splitting the lib to save 744
//                          bytes would complicate the build for nothing.
//   ITEM_UNKNOWN           the fourth member of their CONSENT_ITEM_STATE enum,
//                          transcribed from AppConsent's own bundle beside
//                          ACCEPTED, REJECTED and NOT_REQUIRED. The record of
//                          what their reader returns is the point of it.
//   CMP_VERSION            in sourcepoint/lib/sourcepoint-us.js: their GPP
//                          CmpApi is constructed with version 1, which is worth
//                          recording even though @iabgpp/cmpapi's own PingData
//                          carries no cmpVersion field for it to go in.
//
// Anything else unused is a leftover and should go. Warnings do not fail the
// run; errors do.
const UNUSED = [ 'warn', {
    caughtErrors: 'none',
    args: 'none',
    varsIgnorePattern: '^(consentRRDeferredFind|ITEM_UNKNOWN|CMP_VERSION)$',
} ];

const CORRECTNESS = {
    'no-undef': 'error',
    'no-dupe-args': 'error',
    'no-dupe-keys': 'error',
    'no-dupe-class-members': 'error',
    'no-dupe-else-if': 'error',
    'no-duplicate-case': 'error',
    'no-unreachable': 'error',
    'no-self-compare': 'error',
    'no-cond-assign': 'error',
    'no-unsafe-negation': 'error',
    'no-unsafe-finally': 'error',
    'no-sparse-arrays': 'error',
    'no-compare-neg-zero': 'error',
    'use-isnan': 'error',
    'valid-typeof': 'error',
    'no-func-assign': 'error',
    'no-import-assign': 'error',
    'no-obj-calls': 'error',
    'getter-return': 'error',
    'no-setter-return': 'error',
    'no-constant-binary-expression': 'error',
    'no-unused-vars': UNUSED,
};

export default [
    {
        // The shipped resources, as uBO runs them.
        files: [ 'dist/*.js' ],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: { ...asGlobals(BROWSER), ...READ_BARE },
        },
        rules: CORRECTNESS,
    },
    {
        files: [ 'tools/**/*.mjs', 'test/**/*.mjs' ],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: 'module',
            globals: asGlobals(NODE),
        },
        rules: CORRECTNESS,
    },
    {
        // tools/live.mjs hands functions to a real browser through
        // page.evaluate, so the browser's globals are in scope inside them even
        // though the file around them is Node.
        files: [ 'tools/live.mjs', 'tools/boot.mjs', 'tools/ubo-war.mjs' ],
        languageOptions: {
            globals: { ...asGlobals(NODE), ...asGlobals(BROWSER) },
        },
    },
];
