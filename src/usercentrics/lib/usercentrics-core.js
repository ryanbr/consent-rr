/*******************************************************************************

    consent-rr - cookie-consent resource replacements for uBlock Origin
    Copyright (C) 2026-present ryanbr

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/ryanbr/consent-rr

    Stands in for Usercentrics' loader.js, the CMP itself. Their blocker is a
    separate script, uc-block.bundle.js from privacy-proxy.usercentrics.eu, and
    it is deliberately left in place: it is the thing that enforces a refusal,
    and it reads that refusal out of localStorage rather than from the CMP.

    Read off the shipped bundles rather than from documentation:
      uc-block.js         isCMPv3() is script[src$=".cmp.usercentrics.eu/ui
                          /loader.js"], and for v3 it reads consent from
                          JSON.parse(localStorage.ucData).consent.services
      uc-block.js         it patches Storage.prototype.setItem and watches
                          uc_settings, ucSettings and ucData: a write marks the
                          CMP loaded and sets each service's status. A write of
                          a value it already has is skipped, so the write here
                          happens once
      uc-block.js         disabledProviders is every provider NOT in
                          whitelisted, and whitelisted holds the ids that have
                          consent - so a provider it was never told about stays
                          blocked
      loader.js           window.__ucCmp = new D, then UC_CMP_API_READY, then
                          the config off <script id="usercentrics-cmp">, then
                          UC_UI_INITIALIZED once the UI is up
      websdk.js           localStorage keys ucString, ucData, ucTaglogger,
                          cmpPrivacyNoticeDismissed. ucGcmStatus is theirs no
                          longer: 4.37.0 removes it on every start and keeps
                          the consent-mode state in ucData's gcmStatus
      websdk.js           the Google consent-mode map, adsDataRedaction with
                          adStorage, adPersonalization, adUserData and
                          analyticsStorage, pushed as gtag pushes: the
                          arguments object into window.dataLayer

    Two generations are in the field and they keep their record in different
    places, so both are written where it is not clear which one a page is:
      v3                  web.<region>.cmp.usercentrics.eu/ui/loader.js, the
                          record in ucData, the API __ucCmp with UC_UI beside
                          it, and UC_CMP_API_READY before the rest
      v2                  app.usercentrics.eu/browser-ui/<version>/, 3.108.0
                          sampled, the record in uc_settings in the shape its
                          own mapSettings builds - { controllerId, id,
                          language, services: [ { history, id, processorId,
                          status } ], version } - and UC_UI alone, 31 methods
                          of it, with no __ucCmp and no UC_CMP_API_READY. Its
                          gtag push is the same arguments object, and it
                          touches no cookie at all.
      browser-sdk        app.usercentrics.eu/browser-sdk/<version>/bundle.js,
                          4.53.0 sampled: the same storage keys as v2, but a
                          library rather than a loader - UMD, global UC_SDK,
                          no banner of its own - so the site calls it and
                          builds its own UI. It is not replaced; what makes a
                          refusal hold there is that it is recorded the way
                          their own code records one.
    The blocker reads uc_settings on any page where it cannot see a v3 loader
    tag, which is a v2 page and equally an injection with no tag at all.

    Their own "the visitor answered" state, which is what stops a re-prompt
    where the SDK is still running rather than replaced:
      setUserActionPerformed(t)   uc_user_interaction = JSON.stringify(t), and
                                  uc_interaction_type = "user" when true
      fetchUserActionPerformed()  "true" === uc_user_interaction
    So those two go in beside the record. Nothing stubbed here reads them; they
    are for the SDK that is not.

    The service ids are the part no page can supply. They come back from their
    settings API, keyed per tenant, so a first visit whose settings read fails
    can only write a services map naming reCAPTCHA alone, on - which is
    enough, because the blocker's disabledProviders is every provider NOT in
    its whitelist, so an id it was never told about stays blocked.

    That map is not enough for a visitor who had accepted, though, and that
    is the one case worth getting right. The blocker builds its whitelist at
    construction from whatever record is already there, and its setItem hook
    only visits the ids present in the value written over it - so an empty map
    says nothing about them and they stay consented. The ids are in that old
    record, so the refusal names every one of them with consent:false, which is
    what their own deny-all writes too. Both shapes are read: ucData for a v3
    page, and uc_settings - their v2 key, { services: [ { id, status } ] } -
    because the blocker falls back to the v2 branch whenever it cannot see a
    loader tag, which is what injecting as a scriptlet looks like.

*/

// For this family's own IAB libs, which answer framed vendors: an include
// is taken once per resource, so it comes in here for all of them.
// @include ../../shared/lib/relay.js
// @include ../../shared/lib/scheme.js

function consentRRUsercentrics(grant) {
    const w = window;
    const doc = w.document;
    const VERSION = '@@VERSION@@';
    // Granting is the same record with the answer the other way round. Where
    // the settings read fails it cannot name a service the record does not
    // already carry, so such a first visit grants nothing - see the accept
    // resource's own header.
    const GRANT = grant === true;
    // reject-unblock: the same refusal, with the tenant's maps and videos on
    // - see EMBED_NAME.
    const UNBLOCK = grant === 'reject-unblock';
    const NAME = GRANT ? 'usercentrics-accept'
        : UNBLOCK ? 'usercentrics-reject-unblock' : 'usercentrics-reject';
    // The embeds reject-unblock turns on, by the tenant's own service names:
    // a map or a video, which a page withholds until it is on - gls-pakete.de
    // draws its store finder only with Amazon Web Services, its AWS Location
    // map. Names, not categories: GLS files Google Tag Manager, Datadog and
    // Firebase as functional beside its map.
    const EMBED_NAME = /google maps|youtube|vimeo|openstreetmap|mapbox|bing maps|amazon location|amazon web services|^here( maps| wego)?$/i;

    // Does nothing the second time it is injected - unless the first time was
    // blind. Injected as a scriptlet and as the loader's redirect both, the
    // scriptlet runs first, at document_start, ahead of their tag: it sees no
    // data-settings-id and cannot tell v2 from v3. The redirect runs where the
    // tag is, and sees both. So a run that saw nothing stands aside for one
    // that can see the tag, and every other second run returns, as before.
    // Which run is the page's: UC_UI is not there until their CMP is up, so
    // a run is known by this, off the page's own enumeration.
    const RUN = Symbol.for('consentRR.usercentrics');
    let blind = null;
    for ( const name of [ '__ucCmp', 'UC_UI', RUN ] ) {
        let standing;
        try {
            standing = w[name];
        } catch(ex) {
            continue;
        }
        if ( standing === null || typeof standing !== 'object' ) { continue; }
        if ( standing.consentRR === undefined ) { continue; }
        if ( standing.consentRRBlind !== true ) { return; }
        blind = standing;
    }
    if ( blind !== null ) {
        let seen = null;
        try {
            seen = doc.getElementById('usercentrics-cmp');
        } catch(ex) {
        }
        if ( seen === null ) { return; }
    }

    // Their localStorageService key, and the v2 one their blocker still reads.
    const DATA = 'ucData';
    const SETTINGS = 'uc_settings';
    // Their record of the visitor having answered at all.
    const INTERACTION = 'uc_user_interaction';
    const INTERACTION_TYPE = 'uc_interaction_type';
    // Their TCF record, which only a TCF tenant has.
    const TCF = 'uc_tcf';

    // Which generation the page carries, by the script it loads the CMP from.
    // Neither means it was injected rather than served, and then both records
    // are written: the blocker picks its branch off the DOM, not off storage.
    const srcs = ( ) => {
        try {
            return Array.from(doc.querySelectorAll('script[src]'))
                .map(node => node.getAttribute('src') || '');
        } catch(ex) {
        }
        return [];
    };
    const sources = srcs();
    const isV3 = sources.some(src => src.includes('.cmp.usercentrics.eu/ui/'));
    const isV2 = isV3 === false &&
        sources.some(src => src.includes('usercentrics.eu/browser-ui'));

    // Their own script tag lookup, which also carries the configuration.
    const tag = doc.getElementById('usercentrics-cmp');

    const attribute = name => {
        if ( tag === null ) { return ''; }
        try {
            const value = tag.getAttribute(name);
            return typeof value === 'string' ? value : '';
        } catch(ex) {
        }
        return '';
    };

    // A switch on their tag, which v2 reads by presence alone - "tcfEnabled"
    // in the tag's dataset, whatever its value.
    const flagged = name => {
        if ( tag === null ) { return false; }
        try {
            return tag.hasAttribute(name);
        } catch(ex) {
        }
        return false;
    };

    // Their loader's own order: the tag, then the configuration a tag
    // manager template leaves on the window when there is no tag.
    const gtmConfig = name => {
        try {
            const config = w.ucCmpGTMConfig;
            if ( config === null || typeof config !== 'object' ) { return ''; }
            if ( config.nodeType !== undefined ) { return ''; }
            const value_ = config[name];
            return typeof value_ === 'string' ? value_ : '';
        } catch(ex) {
        }
        return '';
    };

    const settingsId = attribute('data-settings-id') || gtmConfig('settingsId');
    // Theirs passes it on as !!dataset.sandbox, and their autoblocker builds
    // its configuration url off it.
    const sandbox = attribute('data-sandbox') !== '';

    // Their languages are lowercase two-letter codes, so a document language
    // of en-GB is read as en. Only the blocker reads this, to pick the
    // translation for a placeholder it leaves in place.
    const language = ( ) => {
        const named = attribute('data-language');
        if ( named !== '' ) { return named.toLowerCase().slice(0, 2); }
        try {
            const lang = doc.documentElement.lang;
            if ( typeof lang === 'string' && lang !== '' ) {
                return lang.toLowerCase().slice(0, 2);
            }
        } catch(ex) {
        }
        return 'en';
    };

    const gpc = w.navigator.globalPrivacyControl === true;

    // Their GcmModel map. adsDataRedaction is the one field that is not a
    // consent state: theirs is true for a denied visitor and false for a
    // granting one, which is what their own accept-all writes.
    const GCM = GRANT
        ? {
            adsDataRedaction: false,
            adStorage: 'granted',
            adPersonalization: 'granted',
            adUserData: 'granted',
            analyticsStorage: 'granted',
        }
        : {
            adsDataRedaction: true,
            adStorage: 'denied',
            adPersonalization: 'denied',
            adUserData: 'denied',
            analyticsStorage: 'denied',
        };

    // Writing can throw, because the blocker patches Storage.prototype.setItem
    // and its hook runs before the real write. A blocker of October 2026 threw
    // there every time on a page carrying the legacy v1 tag while v1's
    // main.js was gone from their CDN and window.usercentrics never existed.
    // The hook sets its own loaded flag before that, so a second attempt
    // skips the branch and lands - and the record would otherwise be silently
    // missing. 3.3.22 guards that branch, and main.js is served again; the
    // retry costs nothing and stays.
    const write = (name, value_) => {
        for ( let attempt = 0; attempt < 2; attempt += 1 ) {
            try {
                w.localStorage.setItem(name, value_);
                return w.localStorage.getItem(name) === value_;
            } catch(ex) {
            }
        }
        try {
            return w.localStorage.getItem(name) === value_;
        } catch(ex) {
        }
        return false;
    };

    const read = name => {
        try {
            const raw = w.localStorage.getItem(name);
            if ( typeof raw !== 'string' || raw === '' ) { return null; }
            const parsed = JSON.parse(raw);
            if ( parsed === null || typeof parsed !== 'object' ) { return null; }
            return parsed;
        } catch(ex) {
        }
        return null;
    };

    // What their own deny-all leaves consented. Their essential services stay
    // true through it - a captured deny on a v3 tenant kept six, among them a
    // payment CDN, Cloudflare, Google Fonts and the CMP itself - so refusing
    // those is refusing more than the visitor's own Deny would, and takes out
    // delivery and checkout with it.
    //
    // Which services a tenant calls essential is the tenant's own, and it is
    // not in any record here. Two ways to tell, in order:
    //
    //   - a record their CMP wrote for a deny-all names them: anything still
    //     consented in it survived a refusal, so it is essential by their own
    //     classification. Exact, and it needs no list here.
    //   - with no such record - a visitor who accepted, where everything is
    //     true and says nothing - only the names are left. The set below is
    //     deliberately small: consent plumbing, fonts and anything named a CDN.
    //     reCAPTCHA is not in it, because this same tenant marks it
    //     non-essential, which is the reminder that a guess here overrides
    //     their classification rather than reading it.
    const ESSENTIAL_NAMES = [
        'google fonts',
        'cloudflare',
    ];
    const isEssentialName = name => {
        if ( typeof name !== 'string' || name === '' ) { return false; }
        const lower = name.toLowerCase();
        // Their own CMP, which a tenant names as it likes: the captured one
        // calls it "Usercentrics Consent Management Platform", and refusing
        // the consent plumbing itself is never what a visitor asked for.
        if ( lower.startsWith('usercentrics') ) { return true; }
        if ( ESSENTIAL_NAMES.includes(lower) ) { return true; }
        return /(^|[^a-z])cdn([^a-z]|$)/.test(lower);
    };

    // Their deny-all is what wrote the record, so what is still consented in
    // it is their essential set rather than a leftover grant.
    const deniedBefore = record_ => {
        try {
            const status = record_.gcmStatus.consentStatus;
            return status.updatedBy === 'onDenyAllServices';
        } catch(ex) {
        }
        return false;
    };

    // The same, in v2's record. Its deny-all leaves the essential services on
    // and adds an entry to each service's history - read off browser-ui
    // 3.116.0, whose denyAllServices skips isEssential and whose history keeps
    // the last few entries. So a service still on with that deny in its
    // history, on, survived it - an accept since does not undo that. This
    // writes the status only and keeps the history, so a later visit reads
    // the same.
    const survivedDeny = service => {
        try {
            if ( service.status !== true ) { return false; }
            const history = service.history;
            if ( Array.isArray(history) === false || history.length === 0 ) {
                return false;
            }
            return history.some(item => item !== null && typeof item === 'object' &&
                item.action === 'onDenyAllServices' && item.status === true);
        } catch(ex) {
        }
        return false;
    };

    // A captcha is never refused, under either resource: a form cannot be
    // sent without one. Whatever the tenant calls it, and whatever their own
    // deny did with it. Their blocker blocks reCAPTCHA by this template id
    // unless the record says it is consented - and while it is not, it also
    // stops every click on a .g-recaptcha[data-sitekey] button, which is how
    // an invisible reCAPTCHA submit button is built - so the record always
    // carries it, on.
    const CAPTCHA_NAME = /captcha|turnstile/i;
    const CAPTCHA_ID = 'Hko_qNsui-Q';

    let previousRecord = null;

    // Every service id already on record, named so the refusal revokes it.
    // Their own deny-all keeps each service's name beside its consent, so a
    // name already there is kept.
    const refuse = ( ) => {
        const services = {};
        const previous = read(DATA);
        previousRecord = previous;
        const theirsIsDenial = previous !== null && deniedBefore(previous);
        try {
            const theirs = previous !== null && previous.consent !== null &&
                typeof previous.consent === 'object'
                ? previous.consent.services
                : null;
            if ( theirs !== null && typeof theirs === 'object' ) {
                for ( const id of Object.keys(theirs) ) {
                    // An id that would set the map's prototype, not an entry.
                    if ( id === '__proto__' ) { continue; }
                    const service = theirs[id];
                    // An entry that is not an object still names an id to
                    // refuse, and must not end the walk for the ids after it.
                    const usable = service !== null && typeof service === 'object';
                    const name = usable ? service.name : undefined;
                    const consent = GRANT || ( theirsIsDenial
                        ? usable && service.consent === true
                        : isEssentialName(name) );
                    services[id] = typeof name === 'string'
                        ? { name, consent }
                        : { consent };
                }
            }
        } catch(ex) {
        }
        // Their v2 record, which is a list rather than a map.
        const legacy = read(SETTINGS);
        try {
            const list = legacy !== null ? legacy.services : null;
            if ( Array.isArray(list) ) {
                for ( const service of list ) {
                    if ( service === null || typeof service !== 'object' ) { continue; }
                    const id = service.id;
                    if ( typeof id !== 'string' || id === '' ) { continue; }
                    if ( services[id] !== undefined ) { continue; }
                    const consent = GRANT || survivedDeny(service) ||
                        isEssentialName(service.name);
                    services[id] = typeof service.name === 'string'
                        ? { name: service.name, consent }
                        : { consent };
                }
            }
        } catch(ex) {
        }
        for ( const id of Object.keys(services) ) {
            const name = services[id].name;
            if ( typeof name === 'string' && CAPTCHA_NAME.test(name) ) {
                services[id].consent = true;
            }
        }
        const captcha = services[CAPTCHA_ID];
        services[CAPTCHA_ID] = captcha !== undefined
            ? Object.assign({}, captcha, { consent: true })
            : { name: 'reCAPTCHA', consent: true };
        return { services, legacy };
    };

    const refused = refuse();

    // Their consentStatus keys its services by name rather than by id, and
    // carries both halves of the Google consent state under gcmStatus. A
    // manual deny-all on a v3 tenant writes exactly this shape.
    //
    // Four of its fields are left out because they cannot be known from here:
    // consentHash, which varies per visitor for the same consent state and so
    // is not derivable; settingsVersion and reshowAfterDays, which come from
    // the configuration this does not read; and categories, whose names are
    // the tenant's own. A reader after any of those finds them missing rather
    // than invented.
    const byName = ( ) => {
        const named = {};
        for ( const id of Object.keys(refused.services) ) {
            const service = refused.services[id];
            const name = service !== null && typeof service === 'object'
                ? service.name
                : undefined;
            if ( typeof name === 'string' && name !== '' ) {
                named[name] = service.consent === true;
            }
        }
        return named;
    };

    // Their categories, whose names are the tenant's own - marketing and
    // essential on the one captured, but that is theirs to choose. So they are
    // carried over from a record that already names them rather than invented:
    // all consented where this grants, and all refused where it refuses except
    // the one their own deny keeps, which is the essential one. A first visit
    // has none to carry, and the field stays absent rather than guessed.
    const categories = ( ) => {
        try {
            const theirs = previousRecord.gcmStatus.consentStatus.categories;
            if ( theirs === null || typeof theirs !== 'object' ) { return null; }
            const names = Object.keys(theirs);
            if ( names.length === 0 ) { return null; }
            const next = {};
            for ( const name of names ) {
                next[name] = GRANT || /essential/i.test(name);
            }
            return next;
        } catch(ex) {
        }
        return null;
    };

    const consentStatus = {
        type: 'EXPLICIT',
        updatedBy: GRANT ? 'onAcceptAllServices' : 'onDenyAllServices',
        services: byName(),
    };
    if ( settingsId !== '' ) {
        consentStatus.settingsId = settingsId;
    }
    const theirCategories = categories();
    if ( theirCategories !== null ) {
        consentStatus.categories = theirCategories;
    }

    // Whether the consent differs from the record already stored, which is
    // what their applyConsents compares - as a hash of the consent, so a
    // record that differs only in its language is the same consent. No
    // record, another kind of decision, or any service consented the other
    // way is a change.
    const differs = ( ) => {
        if ( previousRecord === null ) { return true; }
        try {
            const status = previousRecord.gcmStatus.consentStatus;
            if ( status.updatedBy !== consentStatus.updatedBy ) { return true; }
            const theirs = previousRecord.consent.services;
            for ( const id of Object.keys(refused.services) ) {
                const was = theirs[id];
                if ( was === null || typeof was !== 'object' ) { return true; }
                if ( (was.consent === true) !== (refused.services[id].consent === true) ) {
                    return true;
                }
            }
            return false;
        } catch(ex) {
        }
        return true;
    };
    let consentChanged = differs();

    // The record their blocker reads.
    const record = {
        consent: { services: refused.services },
        gcmStatus: {
            consentStatus,
            gcmUpdate: GCM,
            dataLayerNames: [ 'dataLayer' ],
        },
        ui: { language: language() },
    };

    // Theirs, from the record a returning visitor already carries. It is the
    // one field of their identity that is in a record this reads, and a page
    // asking for it is better answered with their own than with nothing.
    const controllerId = ( ( ) => {
        try {
            const legacy = refused.legacy;
            const id = legacy !== null ? legacy.controllerId : '';
            if ( typeof id === 'string' ) { return id; }
        } catch(ex) {
        }
        return '';
    } )();

    const value = JSON.stringify(record);

    // Their setItem patch skips a value it already has, which would leave the
    // blocker unaware on a second page. Reading first keeps the write to the
    // one case where it tells them something.
    const store = ( ) => {
        try {
            if ( w.localStorage.getItem(DATA) === value ) { return 'kept'; }
        } catch(ex) {
            return 'refused';
        }
        return write(DATA, value) ? 'written' : 'refused';
    };

    // Their v2 record, in the shape their own mapSettings builds. It is the
    // only one the blocker reads on a page without a v3 loader tag, so it is
    // written there rather than only corrected: for a v2 page, and for an
    // injection where the generation cannot be told. On a page that is plainly
    // v3 it is left alone unless one is already there, where a status left
    // true would keep that service whitelisted.
    const storeLegacy = ( ) => {
        const legacy = refused.legacy;
        const existing = legacy !== null && Array.isArray(legacy.services);
        if ( existing === false && isV3 ) { return 'absent'; }
        try {
            const services = existing
                ? legacy.services.map(service => {
                    if ( service === null || typeof service !== 'object' ) {
                        return service;
                    }
                    // The decision both records share - what their deny kept,
                    // and a service the visitor turned on by a click. An
                    // entry with no id names nothing a blocker can act on.
                    const known = typeof service.id === 'string'
                        ? refused.services[service.id]
                        : undefined;
                    return Object.assign({}, service, {
                        status: known !== null && typeof known === 'object'
                            ? known.consent === true
                            : GRANT || isEssentialName(service.name),
                    });
                })
                : [];
            // reCAPTCHA, on, where the list does not carry it - see refuse().
            // With a history, as their mapSettings writes one: v2 reads
            // every stored entry's history.map and history.length unguarded.
            if ( services.some(service => service !== null &&
                typeof service === 'object' && service.id === CAPTCHA_ID) === false )
            {
                services.push({ id: CAPTCHA_ID, name: 'reCAPTCHA', status: true, history: [] });
            }
            const base = existing ? legacy : {
                controllerId,
                id: settingsId,
                language: record.ui.language,
            };
            const next = JSON.stringify(Object.assign({}, base, { services }));
            if ( w.localStorage.getItem(SETTINGS) === next ) { return 'kept'; }
            return write(SETTINGS, next) ? 'written' : 'refused';
        } catch(ex) {
        }
        return 'refused';
    };

    // Their GcmModel.push: the arguments object, into window.dataLayer. Not an
    // array of it - consent mode reads the first kind.
    const pushGcm = ( ) => {
        try {
            if ( Array.isArray(w.dataLayer) === false ) { w.dataLayer = []; }
            const layer = w.dataLayer;
            const push = function() {
                layer.push(arguments);
            };
            // Their order, and their own condition: an explicit save pushes
            // the update even when everything in it is denied.
            push('consent', 'update', {
                ad_storage: GCM.adStorage,
                ad_personalization: GCM.adPersonalization,
                ad_user_data: GCM.adUserData,
                analytics_storage: GCM.analyticsStorage,
            });
            push('set', 'ads_data_redaction', GCM.adsDataRedaction);
            return true;
        } catch(ex) {
        }
        return false;
    };

    // The tenant's own window events, named in its settings
    // (dataExchangeOnPage, type 4) and dispatched by theirs with the
    // consent_status object. A page can wait on one: gls-pakete.de's store
    // finder draws nothing until its ucEvent says whether AWS Location, the
    // map, is consented. Filled from the settings read - see essentials().
    const windowEvents = [];
    // The tenant's services and its own labels, from the same read, for the
    // settings dialog.
    const tenant = { services: [], labels: {} };
    const tenantEvents = ( ) => {
        for ( const name of windowEvents ) {
            fire(name, consentStatusEvent(consentDetails()));
        }
    };
    const consentStatusEvent = details => {
        const ucCategory = {};
        for ( const slug of Object.keys(details.categories) ) {
            const state = details.categories[slug].state;
            ucCategory[slug] = state === 'SOME_ACCEPTED'
                ? null
                : state === 'ALL_ACCEPTED';
        }
        const out = {
            action: details.consent.updatedBy,
            event: 'consent_status',
            type: details.consent.type,
            ucCategory,
        };
        for ( const id of Object.keys(details.services) ) {
            const service = details.services[id];
            // Theirs keys by name; an id with no name has nothing to key by.
            if ( typeof service.name !== 'string' ) { continue; }
            out[service.name] = service.consent.given === true;
        }
        return out;
    };

    // v2's, after consent_status in the same layer, read off browser-ui
    // 3.116.0: on an explicit decision, one { event: "<name> EXPLICIT_DENY" }
    // for each service refused - unless the tag carries
    // data-block-data-layer-push, the one push that switch stops. v3 has
    // none, so it goes in where the page is not plainly v3. A first visit
    // names no service, and pushes none.
    const denialsWanted = ( ) => isV3 === false &&
        flagged('data-block-data-layer-push') === false;
    // What this run pushed of them on load, so a run after it that can see
    // the tag can take them back out - see the handover below.
    const denialsPushed = [];
    const denials = details => {
        const out = [];
        if ( denialsWanted() === false ) { return out; }
        if ( details.consent.type !== 'EXPLICIT' ) { return out; }
        for ( const id of Object.keys(details.services) ) {
            const service = details.services[id];
            if ( typeof service.name !== 'string' ) { continue; }
            if ( service.consent.given === true ) { continue; }
            out.push({ event: service.name + ' EXPLICIT_DENY' });
        }
        return out;
    };

    // Their consent_status, the payload their V2BridgeCustomEvents builds out
    // of the consent details: action and type off the decision, each category
    // true, false or null for partly, and each service by name. Their
    // DataLayerService pushes it into every data layer the tenant configured,
    // on every load that carries a decision - which is what Usercentrics' own
    // GTM setup has its triggers wait on. The configured names are in the
    // settings this does not read, so it goes into the record's, dataLayer.
    const pushConsentStatus = ( ) => {
        const pushed = [];
        try {
            for ( const name of record.gcmStatus.dataLayerNames ) {
                if ( Array.isArray(w[name]) === false ) { w[name] = []; }
                const details = consentDetails();
                const entry = consentStatusEvent(details);
                w[name].push(entry);
                pushed.push(entry);
                // Beside consent_status, so a redirect that finds that entry
                // still in the layer pushes neither again.
                for ( const denial of denials(details) ) {
                    w[name].push(denial);
                    denialsPushed.push(denial);
                }
            }
            return pushed;
        } catch(ex) {
        }
        return null;
    };

    // Whether what a run before pushed is still in the layer. A page's own
    // head snippet - window.dataLayer = [ ... ] - replaces the array between
    // the scriptlet and the redirect and takes those pushes with it.
    const stillIn = entries => {
        if ( Array.isArray(entries) === false || entries.length === 0 ) {
            return false;
        }
        try {
            const layer = w.dataLayer;
            if ( Array.isArray(layer) === false ) { return false; }
            return entries.every(entry => layer.includes(entry));
        } catch(ex) {
        }
        return false;
    };

    const fire = (name, detail) => {
        try {
            const event = detail === undefined
                ? new w.CustomEvent(name)
                : new w.CustomEvent(name, { detail });
            w.dispatchEvent(event);
        } catch(ex) {
        }
    };

    // Their events that come with the decision - consent mode, UET and
    // Clarity, UC_CONSENT, out of v3's applyConsents or v2's own data-layer
    // pass - and UC_UI_INITIALIZED after them all go out only once their
    // settings have come down, a network round trip after their loader runs.
    // Served locally, this runs while the page may still be parsing, so fired
    // here they reach no listener a later script adds. They
    // are queued and go out a task after the document is parsed - see
    // announceLater() at the end. UC_CMP_API_READY is not among them: their
    // loader fires that one the moment it runs.
    const later = [];
    // And until then theirs is not up: UC_UI does not exist yet, and the
    // __ucCmp their loader puts there first answers isInitialized() only at
    // INIT_COMPLETE, just before UC_UI_INITIALIZED. So a page that sees it
    // initialized knows the event has gone, and one that does not, listens.
    // Answering true from the start told a page that listens and also checks
    // to run its setup twice. UC_UI itself only goes up then, so its own
    // isInitialized() is true whenever there is one to ask, as v2's is.
    let markReady = null;
    const whenReady = new Promise(resolve => { markReady = resolve; });
    const becomeReady = ( ) => {
        markReady(true);
    };
    const announce = (name, detail) => {
        later.push([ name, detail ]);
    };

    const resolved = value_ => ( ) => Promise.resolve(value_);

    // The answers their own API gives, in the shape it gives them. Empty
    // objects were the stand-in before these were read off a live tenant, and
    // a page indexing into one - details.services[id].consent.given - got a
    // TypeError rather than a no.
    //
    // Their fields that are theirs to issue are left out, the way consentHash
    // is: version, processorId, description and legalBasis come from the
    // configuration this does not read. What is here is what the record knows.
    // Services the visitor turned on themselves, one click on their
    // autoblocker's overlay at a time - see saveConsents.
    const optedIn = new Set();

    const serviceEntries = ( ) => {
        const entries = [];
        for ( const id of Object.keys(refused.services) ) {
            const service = refused.services[id];
            const consented = service.consent === true;
            const entry = {
                id,
                consent: { status: consented, history: [] },
                isEssential: consented && GRANT === false && optedIn.has(id) === false,
                isHidden: false,
                subServices: [],
                subServicesLength: 0,
            };
            if ( typeof service.name === 'string' ) { entry.name = service.name; }
            entries.push(entry);
        }
        return entries;
    };

    // Their categories, as getConsentDetails reports them: a dps map of the
    // services in each, and the state of the lot. Only the names a record
    // already carries, for the same reason the record's own categories are
    // only carried over.
    const detailCategories = ( ) => {
        const named = {};
        const base = consentStatus.categories;
        if ( base === undefined ) { return named; }
        for ( const slug of Object.keys(base) ) {
            const on = base[slug] === true;
            named[slug] = {
                dps: {},
                state: on ? 'ALL_ACCEPTED' : 'ALL_DENIED',
            };
            if ( /essential/i.test(slug) ) { named[slug].essential = true; }
        }
        return named;
    };

    // Their consent record, which is what getConsentDetails answers with and
    // what their ucString carries compressed. serviceIds is the consented set,
    // empty for a refusal of everything.
    const consentRecord = ( ) => {
        const consented = [];
        for ( const id of Object.keys(refused.services) ) {
            if ( refused.services[id].consent === true ) { consented.push(id); }
        }
        const out = {
            language: record.ui.language,
            updatedBy: consentStatus.updatedBy,
            required: false,
            status: GRANT ? 'ALL_ACCEPTED' : 'ALL_DENIED',
            type: 'EXPLICIT',
            serviceIds: consented,
            interaction: 'user',
            fromUserAction: true,
        };
        if ( settingsId !== '' ) {
            out.setting = { type: 'GDPR', id: settingsId };
        }
        if ( controllerId !== '' ) { out.controllerId = controllerId; }
        return out;
    };

    const consentDetails = ( ) => {
        const services = {};
        for ( const entry of serviceEntries() ) {
            services[entry.id] = {
                consent: { given: entry.consent.status, type: 'EXPLICIT' },
                essential: entry.isEssential,
                subservices: {},
            };
            if ( entry.name !== undefined ) { services[entry.id].name = entry.name; }
        }
        // A refusal whose list holds only what is given - the essentials, on
        // a visit whose settings read failed - reads as everything accepted
        // to a page that checks every listed service, as PD Privacy Service's
        // pay-or-accept wall does. One refused entry with no name says
        // otherwise; the data-layer entries key by name, so they leave it out.
        const ids = Object.keys(services);
        if ( GRANT === false && ids.every(id => services[id].consent.given === true) ) {
            services['consent-rr'] = {
                consent: { given: false, type: 'EXPLICIT' },
                essential: false,
                subservices: {},
            };
        }
        return {
            consent: consentRecord(),
            services,
            categories: detailCategories(),
        };
    };

    // Their autoblocker's overlay over a blocked embed: its Accept button
    // calls updateServicesConsents([ { id, consent: true } ]) and then
    // saveConsents(), and waits for UC_CONSENT to let the embed go. That is
    // the visitor asking for one service by a click, so it is honoured - but
    // only while the click is live: a page calling it on its own, with no
    // user activation, is a page arguing with the filter, and the filter
    // wins. Nothing is ever taken off; only consent:true entries count.
    // Under accept too: it grants only what the record names, which on a
    // first visit is nothing, and this click names the one it wants.
    let pending = new Set();
    const clicked = ( ) => {
        try {
            const activation = w.navigator.userActivation;
            return activation !== undefined && activation !== null &&
                activation.isActive === true;
        } catch(ex) {
        }
        return false;
    };
    const updateServicesConsents = list => {
        if ( Array.isArray(list) && clicked() ) {
            for ( const entry of list ) {
                if ( entry === null || typeof entry !== 'object' ) { continue; }
                if ( entry.consent !== true ) { continue; }
                if ( typeof entry.id !== 'string' || entry.id === '' ) { continue; }
                pending.add(entry.id);
            }
        }
        return Promise.resolve();
    };
    // A save, and what the settings dialog below turns off again.
    const commit = revoke => {
        let revoked = false;
        for ( const id of revoke ) {
            const service = refused.services[id];
            if ( service === undefined || service.consent !== true ) { continue; }
            refused.services[id] = Object.assign({}, service, { consent: false });
            optedIn.delete(id);
            revoked = true;
        }
        if ( pending.size !== 0 || revoked ) {
            const ids = pending;
            pending = new Set();
            for ( const id of ids ) {
                const service = refused.services[id];
                refused.services[id] = service !== null && typeof service === 'object'
                    ? Object.assign({}, service, { consent: true })
                    : { consent: true };
                optedIn.add(id);
            }
            consentStatus.services = byName();
            write(DATA, JSON.stringify(record));
            // And v2's, which their blocker reads where it sees no v3 tag.
            storeLegacy();
            // Their save tells the data layer before the window, as on load:
            // consent_status, and v2's EXPLICIT_DENY for what is still refused.
            pushConsentStatus();
            // v2 frees the tags of what is now on, on every save.
            unpark();
            // Each generation's own event, as on load.
            if ( isV2 === false ) { fire('UC_CONSENT', consentDetails()); }
            if ( isV3 === false ) {
                fire('UC_SDK_EVENT', consentStatusEvent(consentDetails()));
            }
            tenantEvents();
        }
        return Promise.resolve();
    };
    const saveConsents = ( ) => commit([]);
    // Their direct implementation: a site parks a tag as
    // <script type="text/plain" data-usercentrics="Service Name">, the name
    // as the tenant spells it, and their CMP swaps in a live copy once that
    // service is consented - v3's unblockScripts after DOMContentLoaded, by
    // name or by a ~|UC|~ list of ids that must all be consented, v2's on
    // every save, by name. Here: everything under accept, and under reject
    // what this record keeps on - what their deny-all kept, a name it names
    // that is taken for essential, a service the visitor clicked on - and
    // nothing it does not name, as getServicesBaseInfo() and their blocker
    // read it.
    const PARKED = 'data-usercentrics';
    const nameOn = name => {
        if ( GRANT ) { return true; }
        for ( const id of Object.keys(refused.services) ) {
            const service = refused.services[id];
            if ( service.name === name && service.consent === true ) { return true; }
        }
        // A captcha the record does not name: a form cannot be sent without
        // it, and a parked tag has no placeholder to click.
        return CAPTCHA_NAME.test(name);
    };
    const idsOn = ids => ids.every(id => {
        if ( GRANT ) { return true; }
        const service = refused.services[id];
        return service !== undefined && service.consent === true;
    });
    // The page's CSP nonce, where theirs finds it - their loader tag, then
    // ucCmpConfig - and in their form. A parked tag is inert text and usually
    // carries none, so under a nonce CSP the copy runs only with this.
    const NONCE_FORM = /^[A-Za-z0-9+/=_-]+$/;
    const pageNonce = ( ) => {
        const valid = value => typeof value === 'string' && NONCE_FORM.test(value)
            ? value : '';
        try {
            const loader = doc.getElementById('usercentrics-cmp');
            if ( loader !== null ) {
                const found = valid(loader.nonce) || valid(loader.getAttribute('nonce'));
                if ( found !== '' ) { return found; }
            }
        } catch(ex) {
        }
        try {
            const config = w.ucCmpConfig;
            if ( config !== null && typeof config === 'object' ) {
                return valid(config.nonce);
            }
        } catch(ex) {
        }
        return '';
    };
    const unpark = ( ) => {
        let parked;
        try {
            parked = doc.querySelectorAll('script[' + PARKED + '][type="text/plain"]');
        } catch(ex) {
            return;
        }
        for ( const tag of parked ) {
            try {
                const label = tag.getAttribute(PARKED);
                if ( typeof label !== 'string' || label === '' ) { continue; }
                const ids = label.split('~|UC|~');
                const on = ids.length === 1
                    ? nameOn(label)
                    : ids.some(id => id !== '') &&
                        idsOn(ids.filter(id => id !== ''));
                if ( on === false || tag.parentNode === null ) { continue; }
                // A data: or javascript: src is left parked: a blocker parks
                // network tags, so neither is ever the real url of one. The
                // shared check, as the other families free theirs.
                if ( tag.hasAttribute('src') &&
                    consentRRFreeable(tag.getAttribute('src'), tag) === false )
                {
                    continue;
                }
                const live = doc.createElement('script');
                for ( const attr of Array.from(tag.attributes) ) {
                    if ( attr.name.toLowerCase() === 'nonce' ) { continue; }
                    live.setAttribute(attr.name, attr.value);
                }
                live.removeAttribute(PARKED);
                // The type v3's autoblocker took off and keeps on the node,
                // as its own release puts it back: a module stays a module.
                const kept = tag.origScriptType;
                live.type = typeof kept === 'string' ? kept : 'text/javascript';
                const nonce = pageNonce() || tag.nonce || tag.getAttribute('nonce') || '';
                // The attribute sets the nonce CSP checks, on an element
                // not yet in the page.
                if ( nonce !== '' ) { live.setAttribute('nonce', nonce); }
                if ( tag.hasAttribute('src') === false ) { live.text = tag.text; }
                tag.parentNode.replaceChild(live, tag);
            } catch(ex) {
            }
        }
    };

    // Their settings view, which a page opens with showSecondLayer: a footer's
    // "cookie settings" link (festool.de, falke.com, oeamtc.at), or
    // gls-pakete.de's map placeholder, whose build names no service. Here it
    // is a list of the tenant's services to turn on, or off again, and
    // nothing else: opened by a click only; nothing ticked the visitor did
    // not turn on; what their deny keeps, and captchas, shown on and locked;
    // no accept-all; a closed shadow root the page cannot reach into; and a
    // save that counts only a real click. Reject only, and only where the
    // settings read named the services.
    // Open while its host is in the page: a page that re-renders may drop it.
    let dialogHost = null;
    const showSettings = ( ) => {
        if ( GRANT || (dialogHost !== null && dialogHost.isConnected) ||
            tenant.services.length === 0 || clicked() === false )
        {
            return Promise.resolve();
        }
        try {
            const make = (tag, text) => {
                const node = doc.createElement(tag);
                if ( text !== undefined ) { node.textContent = text; }
                return node;
            };
            const label = (key, fallback) => typeof tenant.labels[key] === 'string' &&
                tenant.labels[key] !== '' ? tenant.labels[key] : fallback;
            const host = make('div');
            const root = host.attachShadow({ mode: 'closed' });
            const back = make('div');
            back.className = 'bg';
            const box = make('div');
            box.className = 'box';
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            const title = make('h2', label('titleCenterSecondary', 'Privacy settings'));
            box.setAttribute('aria-label', title.textContent);
            box.appendChild(title);
            const boxes = [];
            for ( const service of tenant.services ) {
                const row = make('label');
                const input = make('input');
                input.type = 'checkbox';
                const current = refused.services[service.id];
                const locked = service.essential || CAPTCHA_NAME.test(service.name) ||
                    (UNBLOCK && EMBED_NAME.test(service.name));
                input.checked = locked || (current !== undefined && current.consent === true);
                input.disabled = locked;
                row.append(input, make('span', service.name));
                box.appendChild(row);
                if ( locked === false ) { boxes.push([ service.id, input ]); }
            }
            const save = make('button', label('btnSave', 'Save'));
            const close = make('button', label('btnClose', 'Close'));
            save.type = 'button';
            close.type = 'button';
            const buttons = make('div');
            buttons.className = 'btns';
            buttons.append(close, save);
            box.appendChild(buttons);
            const shut = ( ) => { host.remove(); };
            close.addEventListener('click', shut);
            box.addEventListener('keydown', ev => {
                if ( ev.key === 'Escape' ) { shut(); }
            });
            save.addEventListener('click', ev => {
                if ( ev.isTrusted !== true ) { return; }
                const grant = [];
                const revoke = [];
                for ( const [ id, input ] of boxes ) {
                    const current = refused.services[id];
                    const on = current !== undefined && current.consent === true;
                    if ( input.checked && on === false ) { grant.push({ id, consent: true }); }
                    if ( input.checked === false && on ) { revoke.push(id); }
                }
                shut();
                updateServicesConsents(grant);
                commit(revoke);
            });
            back.appendChild(box);
            // A constructed sheet, which a page's style-src does not govern;
            // a style element where there is none.
            let adopted = false;
            try {
                const sheet = new w.CSSStyleSheet();
                sheet.replaceSync(DIALOG_CSS);
                root.adoptedStyleSheets = [ sheet ];
                adopted = true;
            } catch(ex) {
            }
            if ( adopted === false ) { root.appendChild(make('style', DIALOG_CSS)); }
            root.appendChild(back);
            (doc.body !== null ? doc.body : doc.documentElement).appendChild(host);
            dialogHost = host;
            save.focus();
        } catch(ex) {
        }
        return Promise.resolve();
    };
    const DIALOG_CSS = ':host{all:initial}' +
        '.bg{position:fixed;inset:0;z-index:2147483647;display:flex;' +
        'align-items:center;justify-content:center;background:rgba(0,0,0,.4);' +
        'font:14px/1.4 system-ui,sans-serif}' +
        '.box{background:#fff;color:#111;width:calc(100% - 32px);max-width:420px;' +
        'max-height:80vh;overflow:auto;border-radius:8px;padding:16px}' +
        'h2{font-size:16px;margin:0 0 12px}' +
        'label{display:flex;gap:8px;align-items:center;padding:4px 0}' +
        '.btns{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}' +
        'button{font:inherit;padding:6px 12px;cursor:pointer}';
    // Their privacy-proxy blocker's placeholder over a blocked embed: its
    // Accept button calls UC_UI.acceptService(id) - and on v3 then
    // __ucCmp.saveConsents() - and lets the embed go once the record says so.
    // The same click, honoured the same way - updateServicesConsents takes it
    // only while the click is live.
    const acceptServices = ids => {
        if ( Array.isArray(ids) === false ) { return Promise.resolve(); }
        updateServicesConsents(ids.map(id => ({ id, consent: true })));
        return saveConsents();
    };

    // Their __ucCmp facade, which answers with promises as theirs does. The
    // ones that would show a layer, save a decision or take one resolve
    // without doing anything: there is no UI, and nothing is granted here.
    const cmp = {
        consentRR: VERSION,
        // No tag to read: a run that can see one takes over from this one.
        consentRRBlind: tag === null,
        init: resolved(undefined),
        isInitialized: ( ) => whenReady,
        getCmpConfig: resolved({ i18n: {}, ui: {} }),
        getConsentDetails: ( ) => Promise.resolve(consentDetails()),
        getServicesBaseInfo: ( ) => Promise.resolve(serviceEntries()),
        getServicesFullInfo: ( ) => Promise.resolve(serviceEntries()),
        getActiveLanguage: resolved(record.ui.language),
        getControllerId: resolved(controllerId),
        getSettingsCore: resolved(settingsId === ''
            ? undefined
            : { id: settingsId }),
        isConsentRequired: resolved(false),
        // Not on their __ucCmp - only their UC_UI has these - but kept for a
        // page that calls them here, and answering as UC_UI does below.
        areAllConsentsAccepted: resolved(GRANT),
        areAllRequiredConsentsAccepted: resolved(true),
        showFirstLayer: resolved(undefined),
        showSecondLayer: showSettings,
        showServiceDetails: resolved(undefined),
        showDsrForm: resolved(undefined),
        showAutoblockerMoreInfoView: resolved(undefined),
        closeCmp: resolved(undefined),
        acceptAllConsents: resolved(undefined),
        denyAllConsents: resolved(undefined),
        updateServicesConsents: list => updateServicesConsents(list),
        updateCategoriesConsents: resolved(undefined),
        updateTcfConsents: resolved(undefined),
        saveConsents: ( ) => saveConsents(),
        changeLanguage: resolved(undefined),
        updateTheme: resolved(undefined),
        // v3's unblockScriptsWithConsent, which a page calls for tags it
        // parked after load - UC_UI's enableScriptsForServicesWithConsent.
        refreshScripts: ( ) => {
            unpark();
            return Promise.resolve();
        },
        removePreviousEmbeddings: resolved(undefined),
        hydrateEmbeddings: resolved(undefined),
        isAgeVerificationConfigured: resolved(false),
        isAgeVerificationEnabled: resolved(false),
        isAgeVerificationRequired: resolved(false),
        clearUserSession: resolved(undefined),
        clearStorage: resolved(undefined),
        restoreUserSession: resolved(undefined),
        setView: resolved(undefined),
        loadCmpView: resolved(undefined),
    };

    // Their v2 getSettingsCore answers settingsV2.core - and throws, never
    // answers undefined, before init. Code written for v2 reads it at once:
    // the Usercentrics Unity SDK's WebGL bridge does getSettingsCore()["id"],
    // ["isTcfEnabled"] and ["isCcpaEnabled"], and a TypeError there stalls
    // the game's load. Only their v3 compat layer answers undefined, so only
    // a page plainly on v3 is told that - checked when asked, since a
    // scriptlet at document_start cannot see the loader yet.
    let core = null;
    const settingsCore = ( ) => {
        try {
            if ( srcs().some(src => src.includes('.cmp.usercentrics.eu/ui/')) ) {
                return undefined;
            }
        } catch(ex) {
        }
        if ( core !== null ) { return core; }
        let tcfOn = false;
        try {
            tcfOn = tcf !== null;
        } catch(ex) {
        }
        let uspOn = false;
        try {
            uspOn = usp === 'granted' || usp === 'refused';
        } catch(ex) {
        }
        // Their core class, field for field, so v2 code that walks one of
        // its lists does not throw on it either. One object, as theirs is.
        core = {
            acceptAllImplicitlyOutsideEU: false,
            supportedRegions: [],
            consentAnalytics: false,
            consentAPIv2: false,
            consentXDevice: false,
            consentSharingIFrameIsActive: false,
            dataExchangeSettings: [],
            googleConsentMode: false,
            id: settingsId,
            isCcpaEnabled: uspOn,
            isEmbeddingsEnabled: true,
            isTagLoggerActive: false,
            isTcfEnabled: tcfOn,
            language: {
                available: [ record.ui.language ],
                selected: record.ui.language,
            },
            reshowBanner: -1,
            renewConsentsTimestamp: null,
            showFirstLayerOnVersionChange: [],
            version: '',
        };
        return core;
    };

    // Their UC_UI compat layer, which is what a site's own code calls and what
    // the blocker asks when it cannot see a v3 loader tag - injected as a
    // scriptlet there is none, and its isCMPv2() branch is the one that runs.
    const ui = {
        consentRR: VERSION,
        consentRRBlind: tag === null,
        isInitialized: ( ) => true,
        // Synchronous here, as v2's are and as their blocker expects - but the
        // entries are the record's, not an empty list.
        getServicesBaseInfo: ( ) => serviceEntries(),
        getServicesFullInfo: ( ) => serviceEntries(),
        getSettingsLabels: ( ) => ({}),
        getSettingsCore: settingsCore,
        // Theirs answer undefined on a v3 page, so these do too.
        getSettingsUI: ( ) => undefined,
        getTCFVendors: ( ) => undefined,
        // What the record says, rather than a fixed no: granting consents to
        // every service it names, and the answer a page gates on has to agree
        // with the record it reads beside it.
        areAllConsentsAccepted: ( ) => GRANT,
        // Their required consents are the essential services, which survive
        // their own deny - so a refusal leaves these accepted, and answering
        // no re-prompts a visitor who has already answered. An empty record
        // names no required service, which makes it vacuously so.
        areAllRequiredConsentsAccepted: ( ) => true,
        // Synchronous, as v2's are: a page doing getActiveLanguage()
        // .toUpperCase() breaks on a promise, while awaiting a plain value is
        // fine either way.
        getControllerId: ( ) => controllerId,
        getActiveLanguage: ( ) => record.ui.language,
        getThirdPartyCount: ( ) => 0,
        getConsentDetails: cmp.getConsentDetails,
        isConsentRequired: ( ) => false,
        restoreUserSession: resolved(undefined),
        acceptService: id => acceptServices([ id ]),
        acceptServices: ids => acceptServices(ids),
        rejectService: resolved(undefined),
        rejectServices: resolved(undefined),
        acceptAllConsents: resolved(undefined),
        denyAllConsents: resolved(undefined),
        denyAndCloseCcpa: resolved(undefined),
        updateServices: resolved(undefined),
        updateChoicesForTcf: resolved(undefined),
        enableScriptsForServicesWithConsent: ( ) => {
            unpark();
            return Promise.resolve();
        },
        getTCFDisclosedVendorsSegmentString: resolved(''),
        injectTCString: resolved(false),
        showFirstLayer: resolved(undefined),
        showSecondLayer: showSettings,
        showServiceDetails: resolved(undefined),
        closeCMP: resolved(undefined),
        restartCMP: resolved(undefined),
        restartEmbeddings: resolved(undefined),
        updateLanguage: resolved(undefined),
        clearStorage: resolved(undefined),
    };

    const define = (name, object) => {
        try {
            w[name] = object;
            return w[name] === object;
        } catch(ex) {
        }
        return false;
    };

    // v2 has neither of these - UC_UI is the whole API there - so a page that
    // is plainly v2 is not told it has a v3 one.
    if ( isV2 === false ) {
        define('__ucCmp', cmp);
        // Their order: the API exists, and is announced, before anything else.
        fire('UC_CMP_API_READY');
    } else if ( blind !== null ) {
        // The blind run could not tell, and put the v3 API in. This page is
        // plainly v2, which has none.
        try {
            const standing = w.__ucCmp;
            if ( standing !== null && typeof standing === 'object' &&
                standing.consentRR !== undefined )
            {
                delete w.__ucCmp;
            }
        } catch(ex) {
        }
    }

    // Whether this tenant is TCF cannot be read from the page: it comes back
    // from their settings API as framework TCF2, which a replaced CMP never
    // fetches. So the layer goes in on evidence the page carries instead -
    // the stub or locator frame a TCF publisher puts there, or a uc_tcf
    // record from a previous visit. On a tenant that is not TCF there is
    // neither, and nothing is added that their own CMP would not have.
    const tcfWanted = ( ) => {
        try {
            if ( read(TCF) !== null ) { return 'record'; }
        } catch(ex) {
        }
        try {
            if ( typeof w.__tcfapi === 'function' ) { return 'stub'; }
        } catch(ex) {
        }
        try {
            if ( w.frames.__tcfapiLocator !== undefined ) { return 'locator'; }
        } catch(ex) {
        }
        // v2's own switch: with data-tcf-enabled on their tag, their loader
        // puts the __tcfapi stub up itself, so a publisher has none of its
        // own - and with the loader replaced, nothing else says TCF.
        if ( flagged('data-tcf-enabled') ) { return 'tag'; }
        return '';
    };

    // GPP is a setting of its own on their side - gppEnabled, with the API
    // built from the same identity as the TCF one - so it goes in on its own
    // evidence rather than following TCF: the stub a publisher puts there, or
    // the locator frame a cross-frame caller looks for.
    const gppWanted = ( ) => {
        try {
            if ( typeof w.__gpp === 'function' ) { return 'stub'; }
        } catch(ex) {
        }
        try {
            if ( w.frames.__gppLocator !== undefined ) { return 'locator'; }
        } catch(ex) {
        }
        // And v2's data-gpp-enabled, which puts their __gpp stub up.
        if ( flagged('data-gpp-enabled') ) { return 'tag'; }
        return '';
    };

    // US Privacy, which v2 puts up for a CCPA tenant and v3's US controller
    // for one still on CCPA rather than GPP - read off browser-ui 3.116.0 and
    // UsCmpController 4.37.0. Whether a tenant is CCPA is in settings this
    // does not read, so it goes in on evidence too: the string a previous
    // visit stored in uc_usprivacy, a stub of the page's own, or the locator
    // frame. v2's loader puts no stub up, so a v2 tenant's first visit has
    // none of them, and gets nothing.
    const USP = 'uc_usprivacy';
    const USP_DATA = 'uc_ccpa';
    const USP_FORM = /^1[nNyY-][nNyY-][nNyY-]$/;
    const uspStored = ( ) => {
        try {
            const raw = w.localStorage.getItem(USP);
            if ( typeof raw === 'string' && USP_FORM.test(raw) ) { return raw; }
        } catch(ex) {
        }
        return '';
    };
    const uspWanted = ( ) => {
        if ( uspStored() !== '' ) { return 'record'; }
        try {
            if ( typeof w.__uspapi === 'function' ) { return 'stub'; }
        } catch(ex) {
        }
        try {
            if ( w.frames.__uspapiLocator !== undefined ) { return 'locator'; }
        } catch(ex) {
        }
        return '';
    };

    const tcfEvidence = tcfWanted();
    const gppEvidence = gppWanted();
    const uspEvidence = uspWanted();
    let tcf = null;
    if ( tcfEvidence !== '' ) {
        try {
            tcf = consentRRUsercentricsTcf(record.ui.language, read(TCF));
        } catch(ex) {
            tcf = null;
        }
    }

    // Their setUserActionPerformed(true), which is a decision having been
    // made - not a decision to accept. An SDK this did not replace reads it
    // and leaves the visitor alone.
    const storeInteraction = ( ) => {
        const marked = write(INTERACTION, JSON.stringify(true));
        write(INTERACTION_TYPE, 'user');
        return marked;
    };

    const stored = store();
    const storedLegacy = storeLegacy();
    const answered = storeInteraction();
    // v2's own Microsoft signals, which its data-layer pass sends ahead of the
    // consent-mode update - read off browser-ui 3.116.0. Both are decided by
    // service ids in the decision, so a record that names none says nothing,
    // as theirs would not on a decision without them. v3 decides UET off a
    // per-service flag in settings this does not read, so it is left alone.
    //   UET       any of their six UET template ids: uetq gets ad_storage,
    //             granted only where every one of them is consented, unless
    //             the tag turned it off with data-disable-uet - which v2
    //             reads by presence, as it reads all its switches
    //   Clarity   their Clarity id: consentv2 to window.clarity. Theirs also
    //             needs Clarity switched on in the tenant's settings, which
    //             cannot be read - so it is told a refusal, never a grant
    //             theirs might not have sent.
    const UET_IDS = [
        'BkeKqEjuoZQ', 'dUzxiHb6Q', 'dsS7z9Hv4', 'l5j0HxFqd', '2AMblLg3I', '00xb_vkGq',
    ];
    const CLARITY_ID = 'jzMEq56vW';
    const stateOf = ids => ids.every(id => refused.services[id].consent === true)
        ? 'granted'
        : 'denied';
    const microsoft = ( ) => {
        if ( isV2 === false ) { return ''; }
        const ids = Object.keys(refused.services);
        const told = [];
        const uet = ids.filter(id => UET_IDS.includes(id));
        if ( uet.length !== 0 && flagged('data-disable-uet') === false ) {
            const adStorage = stateOf(uet);
            try {
                w.uetq = w.uetq || [];
                w.uetq.push('consent', 'update', { ad_storage: adStorage });
            } catch(ex) {
            }
            announce('UC_UET_UPDATE', { adStorage });
            told.push('uet=' + adStorage);
        }
        if ( ids.includes(CLARITY_ID) && stateOf([ CLARITY_ID ]) === 'denied' ) {
            try {
                if ( typeof w.clarity !== 'function' ) {
                    const queue = function() {
                        queue.q = queue.q || [];
                        queue.q.push(Array.from(arguments));
                    };
                    w.clarity = queue;
                }
                w.clarity('consentv2', {
                    source: 151,
                    ad_Storage: 'denied',
                    analytics_Storage: 'denied',
                });
            } catch(ex) {
            }
            announce('UC_CLARITY_UPDATE', { adStorage: 'denied', analyticsStorage: 'denied' });
            told.push('clarity=denied');
        }
        return told.join(' ');
    };
    const microsoftTold = microsoft();

    // The consent-mode update goes in on every run. The redirect's lands
    // where theirs does, at their tag, after a site's own consent default;
    // the scriptlet's went in before any page script.
    //
    // A page that sets window.ucSkipGtagUpdates = "true" drives consent mode
    // itself, and theirs then skips the whole step - the update, the
    // redaction flag and UC_GCM_UPDATE - in both controllers' applyConsents
    // and in their early push from the stored snapshot. Honoured where this
    // grants: a refusal's update is a denial, which is never weaker than the
    // page's own, while a grant is exactly what the page said it decides. A
    // scriptlet run at document_start comes before the page could set it.
    // v2 never reads the flag - browser-ui 3.116.0 has no mention of it - so a
    // plainly v2 page is granted as theirs grants it.
    const skipGtag = ( ) => {
        if ( GRANT === false || isV2 ) { return false; }
        try {
            return w.ucSkipGtagUpdates === 'true';
        } catch(ex) {
        }
        return false;
    };
    const gtagSkipped = skipGtag();
    const pushed = gtagSkipped ? false : pushGcm();
    // v3's Clarity, after the consent-mode update as their applyConsents
    // orders it - read off GdprCmpController 4.37.0. Theirs tells it denied
    // unless their Clarity service is explicitly consented, whether or not the
    // tenant has that service at all, but only where the tenant switched
    // Clarity on in settings this does not read - so, as on v2, only a
    // refusal is told. Theirs calls window.clarity only where the page loaded
    // it, and fires the event either way. The page can turn it off itself,
    // with ucCmpConfig.clarityConfig.disabled.
    const clarityV3 = ( ) => {
        if ( isV3 === false || GRANT ) { return ''; }
        try {
            const config = w.ucCmpConfig;
            if ( config !== null && typeof config === 'object' &&
                config.clarityConfig !== null && typeof config.clarityConfig === 'object' &&
                config.clarityConfig.disabled )
            {
                return '';
            }
        } catch(ex) {
        }
        const consented = refused.services[CLARITY_ID] !== undefined &&
            refused.services[CLARITY_ID].consent === true;
        if ( consented ) { return ''; }
        try {
            if ( typeof w.clarity === 'function' ) {
                w.clarity('consentv2', {
                    source: 151,
                    ad_Storage: 'denied',
                    analytics_Storage: 'denied',
                });
            }
        } catch(ex) {
        }
        announce('UC_CLARITY_UPDATE', { adStorage: 'denied', analyticsStorage: 'denied' });
        return 'clarity=denied';
    };
    const clarityTold = clarityV3();
    // Theirs pushes the decision after the consent-mode update, in the same
    // pass: early from their stored snapshot, or out of applyConsents - once.
    // Where the scriptlet already pushed it and it is still in the layer, a
    // second push would fire every consent_status trigger twice; both runs
    // read the same record, so it has nothing to add. Where the page replaced
    // the layer since, it is gone, and goes in again.
    let before = {};
    try {
        if ( blind !== null && blind.consentRRPushed !== null &&
            typeof blind.consentRRPushed === 'object' )
        {
            before = blind.consentRRPushed;
        }
    } catch(ex) {
    }
    let statusEntries = before.status;
    let statusPushed = 'kept';
    if ( stillIn(statusEntries) === false ) {
        statusEntries = pushConsentStatus();
        statusPushed = statusEntries !== null ? 'pushed' : 'refused';
    } else if ( denialsWanted() === false && Array.isArray(before.denials) ) {
        // The blind run could not see the tag, and pushed v2's EXPLICIT_DENY
        // beside its consent_status. This one can: on a v3 page, or under
        // data-block-data-layer-push, they are not theirs to send, and the
        // ones still in the layer come back out.
        try {
            const layer = w.dataLayer;
            for ( const denial of before.denials ) {
                const at = layer.indexOf(denial);
                if ( at !== -1 ) { layer.splice(at, 1); }
            }
        } catch(ex) {
        }
    }
    cmp.consentRRPushed = ui.consentRRPushed = {
        status: statusEntries,
        denials: denialsPushed.slice(),
    };
    // A blind run before this wrote the record this reads, so the change it
    // saw is the visitor's, and this one, announcing in its place, says so.
    try {
        if ( blind !== null && blind.consentRRChanged === true ) {
            consentChanged = true;
        }
    } catch(ex) {
    }
    cmp.consentRRChanged = ui.consentRRChanged = consentChanged;
    let iab = 'off';
    if ( tcf !== null ) {
        const kept = write(TCF, JSON.stringify(tcf.record()));
        const installed = tcf.install();
        iab = installed
            ? 'refused' + (tcf.reusedIdentity ? '' : '/default') +
                (kept ? '' : ' tcfrecord=refused')
            : 'refused/noapi';
    }
    // The GPP form of the same refusal, carrying the same string in section 2.
    // Without a TCF string there is no section to carry, and the US sections
    // need a jurisdiction this never learns, so it waits on the TCF layer.
    let gpp = 'off';
    if ( gppEvidence !== '' ) {
        if ( tcf === null ) {
            gpp = 'nosection';
        } else {
            try {
                // v3 lists what its own GPP model lists, read off WebSdk
                // 4.37.0: setSupportedAPIs(["7:usnat","13:usfl"]), for a TCF
                // tenant too. v2 keeps the list it was read off.
                gpp = consentRRUsercentricsGpp(
                    tcf.tcString, tcf.section, tcf.cmpId, tcf.cmpVersion,
                    isV2 ? undefined : [ '7:usnat', '13:usfl' ]
                ) !== '' ? 'refused' : 'refused/noapi';
            } catch(ex) {
                gpp = 'refused/noapi';
            }
        }
    }

    // Their string is 1, the notice, the opt-out, the LSPA - theirs builds it
    // as "1" + notice + (opted out ? Y : N) + (LSPA ? Y : -). The opt-out is
    // the decision; the notice and the LSPA are the tenant's, so a stored
    // string's are kept, and with none, - for not known.
    const installUsp = ( ) => {
        const previous = uspStored();
        const uspString = '1' +
            (previous !== '' ? previous.charAt(1) : '-') +
            (GRANT ? 'N' : 'Y') +
            (previous !== '' ? previous.charAt(3) : '-');
        // Their record of it, as their setCcpaString leaves it.
        write(USP, uspString);
        const data = { ccpaString: uspString, timestamp: Date.now() };
        if ( GRANT === false ) { data.isOptedOut = true; }
        write(USP_DATA, JSON.stringify(data));
        const relay = consentRRRelayWatch(w);
        // getUSPData, as v3's answers it - whatever the version. Anything
        // else is refused, as both of theirs refuse it.
        const api = (command, version, callback) => {
            relay.seen(command, version);
            if ( typeof callback !== 'function' ) { return; }
            try {
                if ( command === 'getUSPData' ) {
                    callback({ version: 1, uspString }, true);
                } else {
                    callback(null, false);
                }
            } catch(ex) {
            }
        };
        // A run before this one hands over: the listener it added calls
        // whatever API is current, so a second is not added.
        let handoff = null;
        let queued = [];
        try {
            const standing = w.__uspapi;
            if ( typeof standing === 'function' ) {
                if ( standing.consentRRHandoff !== undefined ) {
                    handoff = standing.consentRRHandoff;
                } else if ( Array.isArray(standing.a) ) {
                    // The IAB stub's own queue, of [ command, version, callback ].
                    queued = standing.a.slice();
                }
            }
        } catch(ex) {
        }
        try {
            w.__uspapi = api;
        } catch(ex) {
            return false;
        }
        if ( w.__uspapi !== api ) { return false; }
        const holder = handoff !== null ? handoff : {};
        holder.api = api;
        holder.relay = relay;
        api.consentRRHandoff = holder;
        for ( const call of queued ) {
            if ( Array.isArray(call) === false ) { continue; }
            try {
                api(call[0], call[1], call[2]);
            } catch(ex) {
            }
        }
        if ( handoff !== null ) { return true; }
        // Their locator frame, which a framed vendor looks for, and their
        // relay through it - which answers any frame, to any origin.
        const addLocatorFrame = ( ) => {
            try {
                if ( w.frames.__uspapiLocator !== undefined ) { return; }
                if ( doc.body === null ) {
                    if ( doc.readyState === 'loading' ) {
                        w.setTimeout(addLocatorFrame, 5);
                    }
                    return;
                }
                const frame = doc.createElement('iframe');
                frame.style.cssText = 'display:none';
                frame.name = '__uspapiLocator';
                doc.body.appendChild(frame);
            } catch(ex) {
            }
        };
        addLocatorFrame();
        try {
            w.addEventListener('message', ev => {
                const call = ev.data && ev.data.__uspapiCall;
                if ( call === null || typeof call !== 'object' ) { return; }
                const source = ev.source;
                if ( holder.relay.answered(call.command, call.version) ) { return; }
                holder.api(call.command, call.version, (returnValue, success) => {
                    try {
                        source.postMessage({
                            __uspapiReturn: { callId: call.callId, returnValue, success },
                        }, '*');
                    } catch(ex) {
                    }
                });
            });
        } catch(ex) {
        }
        return true;
    };
    let usp = 'off';
    if ( uspEvidence !== '' ) {
        try {
            usp = installUsp() ? (GRANT ? 'granted' : 'refused') : 'refused/noapi';
        } catch(ex) {
            usp = 'refused/noapi';
        }
    }
    // This run is the page's now. UC_UI itself goes up later, with
    // UC_UI_INITIALIZED - see announceLater().
    try {
        Object.defineProperty(w, RUN, {
            value: ui, configurable: true, writable: true, enumerable: false,
        });
    } catch(ex) {
    }

    if ( settingsId !== '' ) {
        fire('UC_SETTINGS_ID_RESOLVED', { settingsId, sandbox });
    }
    // Their v3 autoblocker, modules/autoblocker.js, holds the scripts it
    // caught until it has its configuration, and only asks for that once
    // UC_SETTINGS_ID_RESOLVED names the settings. Their loader always fires
    // it - resolving a ruleset id over the network if it has to. With no id
    // to name, nothing would: the autoblocker then polls every millisecond
    // from window load on and never lets the held scripts go. So where this
    // names none, it is released the way their own data-disableapi does it.
    // Never once it has stopped waiting, whoever stopped it.
    const releaseAutoblocker = ( ) => {
        try {
            const blocker = w.AutoblockerInstance;
            if ( blocker === null || typeof blocker !== 'object' ) { return false; }
            // Theirs only, waiting: an element with that id is a window
            // property too, and carries no such flag.
            if ( blocker.waitingForSettings !== true ) { return false; }
            blocker.waitingForSettings = false;
            blocker.apiDisabled = true;
            blocker.waitingForConfiguration = false;
            return true;
        } catch(ex) {
        }
        return false;
    };
    let autoblocker = '';
    if ( settingsId === '' ) {
        if ( releaseAutoblocker() ) {
            autoblocker = 'released';
        } else if ( doc.readyState !== 'complete' ) {
            // A scriptlet runs before the autoblocker exists. Not at
            // DOMContentLoaded: their snippet loads the loader async, so the
            // redirect, which can name the settings, may not have run yet,
            // and a release then would cost it its configuration. The page
            // waits for async scripts before load, and the autoblocker's own
            // wait only begins there.
            // By load a GTM tag may have set ucCmpGTMConfig, which their
            // loader reads the settings from - and with no usercentrics-cmp
            // tag the redirect stands aside, so nothing else would tell the
            // autoblocker. Told the settings, it configures itself and blocks
            // by the record already written, rather than letting all go. Only
            // while it still waits, so a redirect that told it is not doubled.
            const late = ( ) => {
                const lateId = gtmConfig('settingsId');
                if ( lateId !== '' ) {
                    try {
                        const blocker = w.AutoblockerInstance;
                        if ( blocker !== null && typeof blocker === 'object' &&
                            blocker.waitingForSettings === true )
                        {
                            fire('UC_SETTINGS_ID_RESOLVED', {
                                settingsId: lateId,
                                sandbox: false,
                            });
                        }
                    } catch(ex) {
                    }
                }
                // Theirs takes the settings in the same turn; one that did not
                // is still waiting, and is let go rather than left hanging.
                releaseAutoblocker();
            };
            try {
                w.addEventListener('load', late, { once: true });
            } catch(ex) {
            }
        }
    }
    if ( gtagSkipped === false ) { announce('UC_GCM_UPDATE', GCM); }
    // Their applyConsents, on every load that carries a decision and not only
    // when one is made: UC_CONSENT with what getConsentDetails answers. It is
    // their v3 CustomEventService, built for every tenant whatever it
    // configured, so a page that waits on it is told. A plainly v2 page is
    // left its own events. The tenant's own window event names go out beside
    // it, read from its settings - see tenantEvents.
    //
    // UC_CONSENT_CHANGED follows it where the consent differs from what was
    // stored - their applyConsents compares the consent's hash with the
    // stored one, saves where they differ, and then tells the page. A first
    // visit differs, and so does a visitor who had decided otherwise; a
    // returning visitor with the same decision does not.
    // Built when they go out, after the tenant's essential services are in.
    if ( isV2 === false ) {
        announce('UC_CONSENT', consentDetails);
        if ( consentChanged ) { announce('UC_CONSENT_CHANGED', consentDetails); }
    }
    // v2's own window event, which it always adds to the tenant's configured
    // names and dispatches with the consent_status object, on every load that
    // carries a decision - read off browser-ui 3.116.0. v3 has none, so it
    // goes out where the page is not plainly v3.
    if ( isV3 === false ) {
        announce('UC_SDK_EVENT', ( ) => consentStatusEvent(consentDetails()));
    }
    // Last, as theirs is: the blocker marks the CMP loaded here, and for a v3
    // page re-reads the record this already wrote.
    announce('UC_UI_INITIALIZED');

    // A task after the document is parsed, as CookieYes does: a page that
    // adds its listener in a later script, or in its own ready handler, is in
    // time. Where a later run of this has taken over since - the redirect
    // after a blind scriptlet run - that run announces, and this one keeps
    // quiet, or the page would hear everything twice.
    //
    // UC_UI goes up here, just before UC_UI_INITIALIZED, where theirs creates
    // it: v3's loader once their settings are in, v2's as its UI mounts. A
    // page that listens for the event and also sets up wherever UC_UI already
    // exists then sets up once, as with theirs, rather than twice.
    const theirsIsUp = ( ) => {
        try {
            const standing = w.UC_UI;
            return standing !== null && typeof standing === 'object' &&
                standing.consentRR === undefined &&
                typeof standing.isInitialized === 'function';
        } catch(ex) {
        }
        return false;
    };
    // v3's own autoblocker, modules/autoblocker.js, holds what its
    // configuration lists until every one of that node's serviceIds is
    // consented - the tenant's own ids, which a captcha need not have as the
    // Hko_qNsui-Q the record carries. Its configuration comes over the network
    // once the settings are named, so it is read when it is in: a node whose
    // src is a captcha has its ids turned on, the autoblocker is told so as
    // their own UC_CONSENT handler tells it, and the scripts it parked are let
    // go, as their unblockScripts lets them go. Bounded: ten seconds, then
    // nothing more is asked of it.
    // Only a captcha node none of whose ids another script's node lists: an
    // id a tracker's script shares would let the tracker go too, and the
    // captcha cannot go without it. A node with no src - an inline snippet,
    // known by its hash - is the captcha's own setup as often as not, and
    // does not count against it.
    const captchaIds = blocker => {
        const nodes = blocker.configuration.nodes;
        if ( Array.isArray(nodes) === false ) { return []; }
        const idsOf = node => Array.isArray(node.serviceIds)
            ? node.serviceIds.filter(id => typeof id === 'string' && id !== '')
            : [];
        const usable = nodes.filter(node => node !== null && typeof node === 'object');
        const srcOf = node => typeof node.src === 'string' ? node.src : '';
        const others = new Set();
        for ( const node of usable ) {
            const src = srcOf(node);
            if ( src === '' || CAPTCHA_NAME.test(src) ) { continue; }
            for ( const id of idsOf(node) ) { others.add(id); }
        }
        const wanted = [];
        for ( const node of usable ) {
            if ( CAPTCHA_NAME.test(srcOf(node)) === false ) { continue; }
            const ids = idsOf(node);
            if ( ids.some(id => others.has(id)) ) { continue; }
            for ( const id of ids ) {
                const service = refused.services[id];
                if ( service !== undefined && service.consent === true ) { continue; }
                if ( wanted.includes(id) === false ) { wanted.push(id); }
            }
        }
        return wanted;
    };
    const freeCaptchas = blocker => {
        const ids = captchaIds(blocker);
        if ( ids.length === 0 ) { return; }
        for ( const id of ids ) {
            refused.services[id] = Object.assign({}, refused.services[id], { consent: true });
        }
        consentStatus.services = byName();
        write(DATA, JSON.stringify(record));
        storeLegacy();
        // What their UC_CONSENT handler sets, before the copies go in: the
        // autoblocker looks at every script added, and would hold them again.
        try {
            blocker.consent = JSON.parse(JSON.stringify(refused.services));
        } catch(ex) {
        }
        unpark();
        // And their handler itself, for a captcha iframe it holds.
        fire('UC_CONSENT', consentDetails());
    };
    const watchAutoblocker = ( ) => {
        let tries = 0;
        const look = ( ) => {
            let blocker;
            try {
                blocker = w.AutoblockerInstance;
            } catch(ex) {
                return;
            }
            if ( blocker === null || typeof blocker !== 'object' ) { return; }
            try {
                if ( blocker.apiDisabled === true ) { return; }
                if ( blocker.waitingForConfiguration === false &&
                    blocker.configuration !== null &&
                    typeof blocker.configuration === 'object' )
                {
                    freeCaptchas(blocker);
                    return;
                }
            } catch(ex) {
                return;
            }
            tries += 1;
            if ( tries < 200 ) { w.setTimeout(look, 50); }
        };
        look();
    };

    const announceLater = ( ) => {
        const flush = ( ) => {
            try {
                if ( w[RUN] !== ui ) {
                    // Up all the same, for a page still holding this run's
                    // __ucCmp from before the redirect took over.
                    becomeReady();
                    return;
                }
            } catch(ex) {
            }
            // The page is parsed: their v3 frees the parked tags now.
            unpark();
            for ( const [ name, detail ] of later ) {
                if ( name === 'UC_UI_INITIALIZED' ) {
                    tenantEvents();
                    // Where their own CMP got there first - the scriptlet
                    // alone, on a page whose loader still runs - theirs stays,
                    // as it did when this one went up at once and theirs
                    // replaced it.
                    if ( theirsIsUp() === false ) { define('UC_UI', ui); }
                    becomeReady();
                }
                fire(name, typeof detail === 'function' ? detail() : detail);
            }
            watchAutoblocker();
        };
        const soon = ( ) => {
            try {
                w.setTimeout(flush, 0);
            } catch(ex) {
                flush();
            }
        };
        try {
            if ( doc.readyState === 'loading' ) {
                doc.addEventListener('DOMContentLoaded', soon, { once: true });
                return;
            }
        } catch(ex) {
        }
        soon();
    };
    // Their essential services, which their own deny-all leaves consented,
    // and every other service the tenant has, refused and named, as their
    // deny's record lists it - so a service the visitor later turns on by a
    // click is told to the page by name. Which services those are
    // is the tenant's, in its published settings -
    // api.usercentrics.eu/settings/<id>/latest/<lang>.json, which v2 and their
    // browser SDK fetch and the filters leave alone; v3's loader reads the same
    // configuration from api.service.cmp.usercentrics.eu. It is read here, and
    // what this announces waits for it, as theirs waits for its settings. A
    // failed or blocked read leaves the refusal as it was; a slow one is not
    // waited on past the cap.
    const SETTINGS_WAIT = 3000;
    const essentials = ( ) => {
        // Under accept too: the tenant's events name each service, and
        // accept-all's record has every one of them on.
        if ( settingsId === '' || typeof w.fetch !== 'function' ) {
            return Promise.resolve(0);
        }
        const base = 'https://api.usercentrics.eu/settings/' +
            encodeURIComponent(settingsId) + '/latest/';
        // No cookies, and no Referer, so a page with a loose referrer policy
        // does not send its full URL. A read of a cross-origin response still
        // carries Origin, and the settings id names the site anyway.
        const get = file => w.fetch(base + file + '.json',
            { credentials: 'omit', referrerPolicy: 'no-referrer' })
            .then(response => response.ok ? response.json() : null);
        const list = value_ => Array.isArray(value_) ? value_ : [];
        // A page in a language the tenant has no file for: theirs reads
        // languages.json and takes one it has, and any says the same here.
        const lang = record.ui.language;
        const fetched = get(encodeURIComponent(lang))
            .then(settings => settings !== null ? settings : get('languages')
                .then(languages => {
                    const other = list(languages !== null ? languages.languagesAvailable : [])
                        .find(name => typeof name === 'string' &&
                            /^[\w-]+$/.test(name) && name !== lang);
                    return other !== undefined ? get(other) : null;
                }))
            .then(settings => {
                if ( settings === null || typeof settings !== 'object' ) { return 0; }
                const slugs = new Set();
                for ( const category of list(settings.categories) ) {
                    // Only a real slug: otherwise a template with none would
                    // match a category with none, and count as essential.
                    if ( category !== null && typeof category === 'object' &&
                        category.isEssential === true &&
                        typeof category.categorySlug === 'string' && category.categorySlug !== '' )
                    {
                        slugs.add(category.categorySlug);
                    }
                }
                for ( const exchange of list(settings.dataExchangeOnPage) ) {
                    if ( exchange === null || typeof exchange !== 'object' ) { continue; }
                    if ( exchange.type !== 4 ) { continue; }
                    for ( const name of list(exchange.names) ) {
                        if ( typeof name === 'string' && /^[\w.:-]+$/.test(name) ) {
                            windowEvents.push(name);
                        }
                    }
                }
                const labels = settings.labels;
                if ( labels !== null && typeof labels === 'object' ) {
                    for ( const key of [ 'titleCenterSecondary', 'btnSave', 'btnClose' ] ) {
                        if ( typeof labels[key] === 'string' ) { tenant.labels[key] = labels[key]; }
                    }
                }
                let added = 0;
                for ( const template of list(settings.consentTemplates) ) {
                    if ( template === null || typeof template !== 'object' ) { continue; }
                    if ( template.isDeactivated === true ) { continue; }
                    const id = template.templateId;
                    if ( typeof id !== 'string' || /^[\w-]+$/.test(id) === false ||
                        id === '__proto__' )
                    {
                        continue;
                    }
                    const essential = slugs.has(template.categorySlug);
                    const embed = UNBLOCK && EMBED_NAME.test(
                        template._meta !== null && typeof template._meta === 'object' &&
                        typeof template._meta.name === 'string' ? template._meta.name : '');
                    const title = template._meta !== null && typeof template._meta === 'object' &&
                        typeof template._meta.name === 'string' ? template._meta.name : '';
                    if ( title !== '' ) { tenant.services.push({ id, name: title, essential }); }
                    const service = refused.services[id];
                    if ( service !== undefined &&
                        (service.consent === true || (essential === false && embed === false)) &&
                        typeof service.name === 'string' )
                    {
                        continue;
                    }
                    const meta = template._meta;
                    const named = meta !== null && typeof meta === 'object' &&
                        typeof meta.name === 'string'
                        ? { name: meta.name }
                        : {};
                    // A captcha is never refused - see refuse().
                    const on = GRANT || essential || embed ||
                        (service !== undefined && service.consent === true) ||
                        (typeof named.name === 'string' && CAPTCHA_NAME.test(named.name));
                    refused.services[id] = Object.assign(named, service, { consent: on });
                    added += 1;
                }
                if ( added !== 0 ) {
                    consentStatus.services = byName();
                    write(DATA, JSON.stringify(record));
                    storeLegacy();
                }
                return added;
            })
            .catch(( ) => 0);
        const cap = new Promise(resolve => {
            w.setTimeout(( ) => { resolve(0); }, SETTINGS_WAIT);
        });
        return Promise.race([ fetched, cap ]);
    };
    essentials().then(announceLater);

    try {
        w.console.info(
            '[consent-rr] ' + NAME + ' ' + VERSION +
            ' settings=' + (settingsId !== '' ? settingsId : 'unknown') +
            ' lang=' + record.ui.language +
            ' ' + (GRANT ? 'granted=' : 'revoked=') +
            // What went the decision's way: a captcha, on under reject, and
            // a service their deny kept are not revoked.
            (Object.keys(refused.services).filter(id =>
                (refused.services[id].consent === true) === GRANT).length || 'none') +
            ' gcm=' + (gtagSkipped ? 'skipped'
                : (pushed ? (GRANT ? 'granted' : 'denied') : 'refused')) +
            ' status=' + statusPushed +
            ' gpc=' + (gpc ? 'on' : 'off') +
            ' cmp=' + (isV3 ? 'v3' : (isV2 ? 'v2' : 'unknown')) +
            ' answered=' + (answered ? 'true' : 'refused') +
            ' iab=' + iab +
            (tcfEvidence !== '' ? ' tcf=' + tcfEvidence : '') +
            ' gpp=' + gpp +
            (gppEvidence !== '' ? ' gppvia=' + gppEvidence : '') +
            ' usp=' + usp +
            (uspEvidence !== '' ? ' uspvia=' + uspEvidence : '') +
            ' data=' + stored +
            (storedLegacy !== 'absent' ? ' v2=' + storedLegacy : '') +
            (autoblocker !== '' ? ' autoblocker=' + autoblocker : '') +
            (microsoftTold !== '' ? ' ' + microsoftTold : '') +
            (clarityTold !== '' ? ' ' + clarityTold : '')
        );
    } catch(ex) {
    }
}
