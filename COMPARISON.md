# Resources compared

Measured, not described: this file is written by `tools/comparison.mjs`, which
boots each built resource on a page its own consent manager would recognise and
records what it did. `npm run build` regenerates it and CI fails if the
committed copy has drifted.

Two parts: the three OneTrust modes row by row, because they are the same CMP
answered three ways and worth comparing closely, then every resource in the
repo side by side.

# The three OneTrust modes

From the OneTrust resources at **1.6.25**.
A row in bold is one where the three differ.

## What is stored

Written to the visitor's own browser, and read back by the site on the next page.

| | `reject` | `reject-unblock` | `accept` |
| --- | --- | --- | --- |
| **cookie `groups`** | `C0001:1,C0002:0,C0003:0,C0004:0,C0005:0,V2STACK42:0` | `C0001:1,C0002:0,C0003:0,C0004:0,C0005:0,V2STACK42:0` | `C0001:1,C0002:1,C0003:1,C0004:1,C0005:1,V2STACK42:1` |
| **cookie `intType`** | 2 (Banner - Reject All) | 2 (Banner - Reject All) | 1 (Banner - Allow All) |
| `OptanonAlertBoxClosed` | written | written | written |
| `OTAdditionalConsentString` | `2~~dv` | `2~~dv` | `2~~dv` |
| localStorage `cookieChoiceMade` | `true` | `true` | `true` |

## What is sent

The IAB strings, which is what a vendor is handed and may act on.

| | `reject` | `reject-unblock` | `accept` |
| --- | --- | --- | --- |
| **TCF purpose consents** | 0 of 11 | 0 of 11 | 11 of 11 |
| **TCF purpose legitimate interests** | 0 of 11 | 0 of 11 | 6 of 11 |
| **TCF special feature opt-ins** | 0 of 2 | 0 of 2 | 2 of 2 |
| **TCF vendor consents** | 0 | 0 | 2000 |
| TCF vendor legitimate interests | 2000 | 2000 | 2000 |
| **GPP sale / sharing / targeted** | opted out | opted out | not opted out |

## What the page can read

Variables and API answers, local to the page. Nothing here leaves the browser.

| | `reject` | `reject-unblock` | `accept` |
| --- | --- | --- | --- |
| **`OnetrustActiveGroups`** | `,C0001,` | `,C0001,C0002,C0003,C0004,C0005,V2STACK42,` | `,C0001,C0002,C0003,C0004,C0005,V2STACK42,` |
| **`OptanonActiveGroups`** | `,C0001,` | `,C0001,C0002,C0003,C0004,C0005,V2STACK42,` | `,C0001,C0002,C0003,C0004,C0005,V2STACK42,` |
| **`GetDomainData()` C0004** | inactive | active | active |
| `IsAlertBoxClosed()` | true | true | true |

## What happens on the page

| | `reject` | `reject-unblock` | `accept` |
| --- | --- | --- | --- |
| tag gated on C0001 | freed | freed | freed |
| **tag gated on C0002** | parked | freed | freed |
| **embed gated on C0003** | parked | freed | freed |
| **tag gated on C0004** | parked | freed | freed |
| **tag the site parked itself (C0002)** | parked | freed | freed |
| banner markup | removed | removed | removed |
| `OneTrustGroupsUpdated` fired | 1 | 1 | 1 |
| **`consent.onetrust` fired** | 0 | 1 | 0 |

## By category

Each cell reads: the value in the cookie `groups` field · whether the page is
told the category is on · what happens to a tag gated on it · whether an
`InsertScript()` call naming it goes in.

| | `reject` | `reject-unblock` | `accept` |
| --- | --- | --- | --- |
| C0001 | 1 · told · freed · inserted | 1 · told · freed · inserted | 1 · told · freed · inserted |
| **C0002** | 0 · hidden · parked · refused | 0 · told · freed · inserted | 1 · told · freed · inserted |
| **C0003** | 0 · hidden · parked · refused | 0 · told · freed · inserted | 1 · told · freed · inserted |
| **C0004** | 0 · hidden · parked · refused | 0 · told · freed · inserted | 1 · told · freed · inserted |
| **C0005** | 0 · hidden · parked · refused | 0 · told · freed · inserted | 1 · told · freed · inserted |
| **V2STACK42** | 0 · hidden · parked · refused | 0 · told · freed · inserted | 1 · told · freed · inserted |

`C0001` is strictly necessary and is never refused. `V2STACK42` is the IAB
stack group, which every IAB-enabled tenant sampled carries. A tag naming more
than one category needs all of them, so one marked `C0001,C0004` stays parked
wherever `C0004` does.

## Choosing

`reject` refuses, and nothing gated on a category other than `C0001` runs.

`reject-unblock` is **reject's record with accept's page surface**: every row
under *stored* and *sent* matches `reject` exactly, every row under *read* and
*page* matches `accept`. It is for a site that withholds content until you
agree - it satisfies the site's own check and frees its parked tags, while no
vendor or server is ever told you consented. The cost is precisely that those
tags execute; uBlock Origin still filters what they request.

`accept` grants: the cookie, every TCF vendor and the GPP string all say yes,
and a vendor receiving that string is entitled to act on it.

Keep `reject` global and escalate per site. The console line names which one ran:

```
[consent-rr] onetrust-reject 1.6.25 groups=,C0001, tcf=refused gpp=refused
[consent-rr] onetrust-reject-unblock 1.6.25 groups=,C0001,C0002,C0003,C0004,C0005,V2STACK42, stored=,C0001, tcf=refused gpp=refused
[consent-rr] onetrust-accept 1.6.25 groups=,C0001,C0002,C0003,C0004,C0005,V2STACK42, tcf=granted gpp=granted
```

Sizes: `reject` 59.5 KB, `reject-unblock` 59.5 KB, `accept` 59.5 KB.

# Every resource, side by side

43 consent managers, 77 resources. Each one was booted on a page its own
consent manager would recognise, and the rows below are what it did there - the
globals it defined, the cookies it wrote, the signals it sent. 18 of them share a
page with a sibling of the same consent manager, and were measured on its
fixture: `onetrust-accept`, `onetrust-reject-unblock`, `inmobi-accept`, `sourcepoint-accept`, `civic-reject-unblock`, `cookiebot-reject-unblock`, `lmdconsent-reject-unblock`, `webtoffee-reject-unblock`, `webtoffee-wcc-reject-unblock`, `cookieyes-wp-reject-unblock`, `cookiescript-reject-unblock`, `appconsent-accept`, `ketch-reject-unblock`, `chcookieconsent-reject-unblock`, `clickio-accept`, `sirdata-reject-unblock`, `usercentrics-accept`, `usercentrics-reject-unblock`.

| Resource | Size | What it defines |
| --- | --- | --- |
| `onetrust-reject` | 59.5 KB | `Optanon`, `OneTrust`, `OnetrustActiveGroups`, `OptanonActiveGroups`, `__tcfapi`, `__gpp` |
| `onetrust-accept` | 59.5 KB | `Optanon`, `OneTrust`, `OnetrustActiveGroups`, `OptanonActiveGroups`, `__tcfapi`, `__gpp` |
| `onetrust-reject-unblock` | 59.5 KB | `Optanon`, `OneTrust`, `OnetrustActiveGroups`, `OptanonActiveGroups`, `__tcfapi`, `__gpp` |
| `chcookieconsent-reject` | 20.4 KB | `serializeForm` |
| `cookieinformation-reject` | 18.0 KB | `CookieInformation`, `CookieConsent`, `CookieConsentDialog`, `cicc`, `cicl`, `isCookieInformationAPIReady` +1 more |
| `cookieinformation-reject-unblock` | 18.0 KB | `CookieInformation`, `CookieConsent`, `CookieConsentDialog`, `cicc`, `cicl`, `isCookieInformationAPIReady` +1 more |
| `inmobi-reject` | 30.8 KB | `__gpp`, `__uspapi`, `__tcfapiui` |
| `inmobi-accept` | 30.8 KB | `__gpp`, `__uspapi`, `__tcfapiui` |
| `sourcepoint-accept` | 55.2 KB | `__tcfapi`, `_sp_ccpa`, `_sp_queue` |
| `osano-reject` | 36.3 KB | `Osano`, `uetq`, `__uspapi`, `__tcfapi`, `__gpp` |
| `civic-reject` | 28.7 KB | `CookieControl` |
| `civic-reject-unblock` | 28.7 KB | `CookieControl` |
| `cookiebot-reject-unblock` | 23.0 KB | `CookieConsent`, `Cookiebot`, `__uspapi`, `uetq`, `CB_OnTagsExecuted_Processed` |
| `cookiebot-reject` | 23.0 KB | `CookieConsent`, `Cookiebot`, `__uspapi`, `uetq`, `CB_OnTagsExecuted_Processed` |
| `securiti-reject` | 11.8 KB | `SecuritiDataLayer`, `SecuritiSDK`, `__ScrtSdkApiOps`, `initCmp`, `setConsentBannerParams`, `showConsentPreferencesPopup` +5 more |
| `pdprivacy-reject` | 10.9 KB | `PD_PS`, `PD_PS_InitLayer` |
| `lmdconsent-reject` | 11.0 KB | `GDPR_CONFIG` |
| `lmdconsent-reject-unblock` | 11.0 KB | `GDPR_CONFIG` |
| `uimconsent-reject` | 3.1 KB | - |
| `trustarc-reject` | 22.7 KB | `truste`, `PrivacyManagerAPI`, `__uspapi` |
| `transcend-reject` | 15.5 KB | - |
| `complianz-reject-unblock` | 40.4 KB | `cmplz_get_cookie`, `cmplz_set_cookie`, `cmplz_has_consent`, `cmplz_in_array`, `cmplz_get_banner_status`, `cmplz_set_banner_status` +13 more |
| `complianz-reject` | 40.3 KB | `cmplz_get_cookie`, `cmplz_set_cookie`, `cmplz_has_consent`, `cmplz_in_array`, `cmplz_get_banner_status`, `cmplz_set_banner_status` +13 more |
| `complianz-accept` | 30.0 KB | `cmplz_get_cookie`, `cmplz_set_cookie`, `cmplz_has_consent`, `cmplz_in_array`, `cmplz_get_banner_status`, `cmplz_set_banner_status` +13 more |
| `zdconsent-reject` | 72.4 KB | `Optanon`, `OneTrust`, `OnetrustActiveGroups`, `OptanonActiveGroups`, `__tcfapi`, `__gpp` +2 more |
| `zdconsent-accept` | 72.4 KB | `Optanon`, `OneTrust`, `OnetrustActiveGroups`, `OptanonActiveGroups`, `__tcfapi`, `__gpp` +2 more |
| `consently-reject` | 18.4 KB | `Consently`, `__consentlyLibraryLoaded`, `__gpp`, `showConsentPreferences`, `showConsentUI`, `hideConsentUI` +2 more |
| `consently-reject-unblock` | 18.4 KB | `Consently`, `__consentlyLibraryLoaded`, `__gpp`, `showConsentPreferences`, `showConsentUI`, `hideConsentUI` +2 more |
| `cookiefirst-reject` | 20.2 KB | `CookieFirst`, `CF_visiblity`, `cookiefirst_show_settings`, `addCFGTMConsentListener`, `initCookieFirstBannerInstance`, `CF_CUSTOM_INIT_BANNER` +1 more |
| `cookiefirst-reject-unblock` | 20.2 KB | `CookieFirst`, `CF_visiblity`, `cookiefirst_show_settings`, `addCFGTMConsentListener`, `initCookieFirstBannerInstance`, `CF_CUSTOM_INIT_BANNER` +1 more |
| `cookietractor-reject` | 15.9 KB | `uetq`, `cookieTractor` |
| `consentmanager-reject` | 41.0 KB | `cmpmngr`, `__cmp`, `__cmapi`, `__uspapi`, `__tcfapi`, `cmp_dataLayer` +5 more |
| `consentmanager-reject-unblock` | 41.0 KB | `cmpmngr`, `__cmp`, `__cmapi`, `__uspapi`, `__tcfapi`, `cmp_dataLayer` +5 more |
| `ampconsent-reject` | 18.8 KB | `AMP` |
| `ampconsent-reject-unblock` | 18.8 KB | `AMP` |
| `iubenda-reject` | 49.9 KB | `__tcfapi`, `_cmp` |
| `iubenda-reject-unblock` | 49.9 KB | `__tcfapi`, `_cmp` |
| `iubenda-accept` | 49.9 KB | `__tcfapi`, `_cmp` |
| `cookieconsent-reject` | 28.2 KB | `CookieConsent`, `_ccRun` |
| `cookieconsent-reject-unblock` | 28.2 KB | `CookieConsent`, `_ccRun` |
| `cookieconsent-accept` | 28.2 KB | `CookieConsent`, `_ccRun` |
| `cookielawinfo-reject` | 8.4 KB | `cli_show_cookiebar`, `l1hs` |
| `webtoffee-reject` | 32.1 KB | `CLI_ACCEPT_COOKIE_NAME`, `CLI_PREFERNCE_COOKIE`, `CLI_ACCEPT_COOKIE_EXPIRE`, `CLI_COOKIEBAR_AS_POPUP`, `CLI`, `CLI_Cookie` +1 more |
| `webtoffee-reject-unblock` | 32.1 KB | `CLI_ACCEPT_COOKIE_NAME`, `CLI_PREFERNCE_COOKIE`, `CLI_ACCEPT_COOKIE_EXPIRE`, `CLI_COOKIEBAR_AS_POPUP`, `CLI`, `CLI_Cookie` +1 more |
| `webtoffee-wcc-reject` | 22.8 KB | `webtoffee`, `getWccConsent`, `revisitWccConsent` |
| `webtoffee-wcc-reject-unblock` | 22.8 KB | `webtoffee`, `getWccConsent`, `revisitWccConsent` |
| `cookiez-reject` | 12.5 KB | - |
| `cookiez-reject-unblock` | 12.5 KB | - |
| `cookieyes-reject` | 30.7 KB | `_ckyStore`, `_ckyGetFromStore`, `_ckySetInStore`, `_ckyGetCookieMap`, `_ckySetCookie`, `_ckyIsCategoryToBeBlocked` +19 more |
| `cookieyes-reject-unblock` | 30.7 KB | `wp_set_consent`, `wp_fallback_consent_type`, `_ckyStore`, `_ckyGetFromStore`, `_ckySetInStore`, `_ckyGetCookieMap` +21 more |
| `cookieyes-wp-reject` | 22.8 KB | `cookieyes`, `getCkyConsent`, `revisitCkyConsent` |
| `cookieyes-wp-reject-unblock` | 22.8 KB | `wp_set_consent`, `wp_fallback_consent_type`, `cookieyes`, `getCkyConsent`, `revisitCkyConsent` |
| `tarteaucitron-reject` | 28.8 KB | `pdl`, `uetq` |
| `tarteaucitron-reject-unblock` | 28.8 KB | `pdl`, `uetq` |
| `fundingchoices-reject` | 28.7 KB | `googlefc`, `__fcInternalApiManager`, `__fcInternalApiPostMessageReady`, `__tcfapi`, `__uspapi`, `__uspapiPostMessageReady` |
| `didomi-reject` | 32.3 KB | `Didomi`, `didomiState`, `didomiEventListeners`, `didomiOnReady` |
| `didomi-accept` | 32.3 KB | `Didomi`, `didomiState`, `didomiEventListeners`, `didomiOnReady` |
| `cookiescript-reject` | 38.8 KB | `__tcfapi`, `uetq`, `CookieScriptData`, `CookieScript` |
| `cookiescript-reject-unblock` | 38.9 KB | `__tcfapi`, `uetq`, `CookieScriptData`, `CookieScript` |
| `appconsent-reject` | 18.2 KB | `__tcfapi`, `appconsent` |
| `appconsent-accept` | 18.2 KB | `__tcfapi`, `appconsent` |
| `ketch-reject` | 37.2 KB | - |
| `ketch-reject-unblock` | 37.2 KB | - |
| `chcookieconsent-reject-unblock` | 20.4 KB | `serializeForm` |
| `termly-reject` | 20.4 KB | `TERMLY_RESOURCE_BLOCKER_LOADED`, `displayPreferenceModal`, `Termly`, `wp_consent_type` |
| `pubtech-reject` | 19.1 KB | `__tcfapi`, `__pubtech_queue_on_consent__pre`, `__pubtech_queue_on_consent`, `__pub_tech_cmp_on_consent_queue__pre`, `__pub_tech_cmp_on_consent_queue`, `__pub_tech_cmp_consent_rr` |
| `opencmp-reject` | 19.6 KB | `__cmpConfig`, `__tcfapi` |
| `clickio-reject` | 31.7 KB | `__lxG__consent__`, `__lxG__`, `disableGoogleLoadControl`, `__tcfapi` |
| `clickio-accept` | 31.7 KB | `__lxG__consent__`, `__lxG__`, `disableGoogleLoadControl`, `__tcfapi` |
| `sirdata-reject` | 26.9 KB | `Sddan`, `__tcfapi`, `__sdcmpapi` |
| `sirdata-reject-unblock` | 26.9 KB | `Sddan`, `__tcfapi`, `__sdcmpapi` |
| `trustcommander-reject` | 18.0 KB | - |
| `rcs-reject` | 10.5 KB | `__tcfapi` |
| `usercentrics-reject` | 79.5 KB | `__ucCmp`, `UC_UI` |
| `usercentrics-accept` | 79.5 KB | `__ucCmp`, `UC_UI` |
| `usercentrics-reject-unblock` | 79.5 KB | `__ucCmp`, `UC_UI` |
| `sourcepoint-reject` | 55.2 KB | `__tcfapi`, `_sp_ccpa`, `_sp_queue` |

## What each one stores and sends

| Resource | Cookies written | In localStorage | Google consent mode | Without a page `gtag` | IAB APIs | GPC changes it |
| --- | --- | --- | --- | --- | --- | --- |
| `onetrust-reject` | `OptanonConsent`, `OptanonAlertBoxClosed`, `OTAdditionalConsentString`, `eupubconsent-v2` | `cookieChoiceMade` | - | - | `__tcfapi`, `__gpp` | yes |
| `onetrust-accept` | `OptanonConsent`, `OptanonAlertBoxClosed`, `OTAdditionalConsentString`, `eupubconsent-v2` | `cookieChoiceMade` | - | - | `__tcfapi`, `__gpp` | yes |
| `onetrust-reject-unblock` | `OptanonConsent`, `OptanonAlertBoxClosed`, `OTAdditionalConsentString`, `eupubconsent-v2` | `cookieChoiceMade` | - | - | `__tcfapi`, `__gpp` | yes |
| `chcookieconsent-reject` | `Cookie_Consent`, `Cookie_Consent_Key`, `Cookie_Category_analytics`, `Cookie_Category_tracking` | - | - | - | - | no |
| `cookieinformation-reject` | `CookieInformationConsent` | - | update: granted security_storage | same | - | no |
| `cookieinformation-reject-unblock` | `CookieInformationConsent` | - | update: granted security_storage | same | - | no |
| `inmobi-reject` | `euconsent-v2`, `IABGPP_HDR_GppString` | - | - | - | `__tcfapi`, `__gpp`, `__uspapi` | yes |
| `inmobi-accept` | `euconsent-v2`, `IABGPP_HDR_GppString` | - | - | - | `__tcfapi`, `__gpp`, `__uspapi` | yes |
| `sourcepoint-accept` | `euconsent-v2` ×2 | - | - | - | `__tcfapi` | no |
| `osano-reject` | `osano_consentmanager`, `osano_consentmanager_uuid` | `osano_consentmanager`, `osano_consentmanager_uuid` | default: granted security_storage, functionality_storage | same | `__tcfapi`, `__gpp`, `__uspapi` | yes |
| `civic-reject` | `CookieControl` | - | - | - | - | no |
| `civic-reject-unblock` | `CookieControl` | - | - | - | - | no |
| `cookiebot-reject-unblock` | `CookieConsent` | - | update: granted security_storage | same | `__uspapi` | no |
| `cookiebot-reject` | `CookieConsent` | - | update: granted security_storage | same | `__uspapi` | no |
| `securiti-reject` | `__privaci_cookie_consents`, `__privaci_cookie_consent_uuid` | - | update: granted security_storage | same | - | no |
| `pdprivacy-reject` | - | - | - | - | - | no |
| `lmdconsent-reject` | - | - | - | - | - | no |
| `lmdconsent-reject-unblock` | - | - | - | - | - | no |
| `uimconsent-reject` | - | - | - | - | - | no |
| `trustarc-reject` | `notice_preferences`, `notice_gdpr_prefs`, `cmapi_gtm_bl`, `cmapi_cookie_privacy`, `TAconsentID`, `optout_domains_pc` | `truste.eu.cookie.TAconsentID`, `truste.eu.cookie.cmapi_cookie_privacy`, `truste.eu.cookie.cmapi_gtm_bl`, `truste.eu.cookie.notice_gdpr_prefs` +1 more | - | - | `__uspapi` | no |
| `transcend-reject` | - | - | - | - | - | no |
| `complianz-reject-unblock` | `cmplz_functional`, `cmplz_preferences`, `cmplz_statistics`, `cmplz_marketing`, `cmplz_policy_id`, `cmplz_banner-status`, `cmplz_saved_categories`, `cmplz_consented_services`, `cmplz_saved_services` | - | - | - | - | no |
| `complianz-reject` | `cmplz_functional`, `cmplz_preferences`, `cmplz_statistics`, `cmplz_marketing`, `cmplz_policy_id`, `cmplz_banner-status`, `cmplz_saved_categories`, `cmplz_consented_services`, `cmplz_saved_services` | - | - | - | - | no |
| `complianz-accept` | `cmplz_functional`, `cmplz_preferences`, `cmplz_statistics`, `cmplz_marketing`, `cmplz_policy_id`, `cmplz_banner-status`, `cmplz_saved_categories`, `cmplz_consented_services`, `cmplz_saved_services` | - | - | - | - | no |
| `zdconsent-reject` | `OptanonConsent`, `OptanonAlertBoxClosed`, `OTAdditionalConsentString`, `eupubconsent-v2`, `zdconsent`, `opt_out`, `zd_core_lialready`, `usprivacy` | `cookieChoiceMade` | - | - | `__tcfapi`, `__gpp`, `__uspapi` | yes |
| `zdconsent-accept` | `OptanonConsent`, `OptanonAlertBoxClosed`, `OTAdditionalConsentString`, `eupubconsent-v2`, `zdconsent` | `cookieChoiceMade` | - | - | `__tcfapi`, `__gpp`, `__uspapi` | yes |
| `consently-reject` | `consently` | - | default: granted functionality_storage, security_storage | same | `__gpp` | yes |
| `consently-reject-unblock` | `consently` | - | default: granted functionality_storage, security_storage | same | `__gpp` | yes |
| `cookiefirst-reject` | `cookiefirst-consent` | `cookiefirst-consent` | default: granted nothing | same | - | no |
| `cookiefirst-reject-unblock` | `cookiefirst-consent` | `cookiefirst-consent` | default: granted nothing | same | - | no |
| `cookietractor-reject` | `_cc_cookieConsent` | - | default: granted security_storage | same | - | no |
| `consentmanager-reject` | `euconsent-v2` ×2 | - | default: granted nothing | same | `__tcfapi`, `__uspapi` | no |
| `consentmanager-reject-unblock` | `euconsent-v2` ×2 | - | default: granted nothing | same | `__tcfapi`, `__uspapi` | no |
| `ampconsent-reject` | - | - | - | - | - | no |
| `ampconsent-reject-unblock` | - | - | - | - | - | no |
| `iubenda-reject` | `_iub_cs-7654321`, `euconsent-v2` | - | default: granted nothing | **nothing** | `__tcfapi` | no |
| `iubenda-reject-unblock` | `_iub_cs-7654321`, `euconsent-v2` | - | default: granted nothing | **nothing** | `__tcfapi` | no |
| `iubenda-accept` | `_iub_cs-7654321`, `euconsent-v2` | - | default: granted analytics_storage, ad_storage, functionality_storage, personalization_storage, security_storage, ad_personalization, ad_user_data | **nothing** | `__tcfapi` | no |
| `cookieconsent-reject` | `cc_cookie` | - | - | - | - | yes |
| `cookieconsent-reject-unblock` | `cc_cookie` | - | - | - | - | yes |
| `cookieconsent-accept` | `cc_cookie` | - | - | - | - | yes |
| `cookielawinfo-reject` | `viewed_cookie_policy` | - | - | - | - | no |
| `webtoffee-reject` | `viewed_cookie_policy`, `cookielawinfo-checkbox-necessary`, `cli_user_preference`, `CookieLawInfoConsent` | - | - | - | - | no |
| `webtoffee-reject-unblock` | `viewed_cookie_policy`, `cookielawinfo-checkbox-necessary`, `cli_user_preference`, `CookieLawInfoConsent` | - | - | - | - | no |
| `webtoffee-wcc-reject` | `wt_consent` ×2 | - | - | - | - | no |
| `webtoffee-wcc-reject-unblock` | `wt_consent` ×2 | - | - | - | - | no |
| `cookiez-reject` | `cookiez-user-consent` | - | update: granted nothing | **nothing** | - | no |
| `cookiez-reject-unblock` | `cookiez-user-consent` | - | update: granted nothing | **nothing** | - | no |
| `cookieyes-reject` | `cookieyes-consent` ×2 | - | update: granted security_storage | **nothing** | `__tcfapi` | no |
| `cookieyes-reject-unblock` | `cookieyes-consent` ×2 | - | update: granted security_storage | **nothing** | `__tcfapi` | no |
| `cookieyes-wp-reject` | `cookieyes-consent` ×2 | - | - | - | - | no |
| `cookieyes-wp-reject-unblock` | `cookieyes-consent` ×2 | - | - | - | - | no |
| `tarteaucitron-reject` | `tarteaucitron` | - | default: granted nothing | same | - | no |
| `tarteaucitron-reject-unblock` | `tarteaucitron` | - | default: granted nothing | same | - | no |
| `fundingchoices-reject` | - | - | - | - | `__tcfapi`, `__uspapi` | no |
| `didomi-reject` | `euconsent-v2`, `didomi_token` | `didomi_token`, `euconsent-v2` | - | - | `__tcfapi` | no |
| `didomi-accept` | `euconsent-v2`, `didomi_token` | `didomi_token`, `euconsent-v2` | - | - | `__tcfapi` | no |
| `cookiescript-reject` | `CookieScriptConsent` | `CookieScriptConsentString` | update: granted security_storage | same | `__tcfapi` | no |
| `cookiescript-reject-unblock` | `CookieScriptConsent` | `CookieScriptConsentString` | update: granted security_storage | same | `__tcfapi` | no |
| `appconsent-reject` | - | - | - | - | `__tcfapi` | no |
| `appconsent-accept` | - | - | - | - | `__tcfapi` | no |
| `ketch-reject` | `_ketch_consent_v1_` | - | default: granted security_storage | same | - | no |
| `ketch-reject-unblock` | `_ketch_consent_v1_` | - | default: granted security_storage | same | - | no |
| `chcookieconsent-reject-unblock` | `Cookie_Consent`, `Cookie_Consent_Key`, `Cookie_Category_analytics`, `Cookie_Category_tracking` | - | - | - | - | no |
| `termly-reject` | - | `TERMLY_API_CACHE` | default: granted security_storage | same | - | no |
| `pubtech-reject` | `pubtech-cmp-pcstring`, `euconsent-v2`, `ac_euconsent-v2` | `ac_euconsent-v2` | - | - | `__tcfapi` | no |
| `opencmp-reject` | `euconsent-v2` | - | default: granted nothing | same | `__tcfapi` | no |
| `clickio-reject` | - | - | update: granted nothing | same | `__tcfapi` | no |
| `clickio-accept` | - | - | update: granted ad_storage, ad_user_data, ad_personalization, analytics_storage, functionality_storage, personalization_storage, security_storage | same | `__tcfapi` | no |
| `sirdata-reject` | `euconsent-v2` | - | default: granted nothing | same | `__tcfapi` | no |
| `sirdata-reject-unblock` | `euconsent-v2` | - | default: granted nothing | same | `__tcfapi` | no |
| `trustcommander-reject` | `TC_PRIVACY` | - | default: granted nothing | same | - | no |
| `rcs-reject` | `euconsent-v2` | - | - | - | `__tcfapi` | no |
| `usercentrics-reject` | - | `ucData`, `uc_interaction_type`, `uc_user_interaction` | update: granted nothing | same | - | no |
| `usercentrics-accept` | - | `ucData`, `uc_interaction_type`, `uc_user_interaction` | update: granted ad_storage, ad_personalization, ad_user_data, analytics_storage | same | - | no |
| `usercentrics-reject-unblock` | - | `ucData`, `uc_interaction_type`, `uc_user_interaction` | update: granted nothing | same | - | no |
| `sourcepoint-reject` | `euconsent-v2` ×2 | - | - | - | `__tcfapi` | no |

11 of them grant - the `-accept` ones - and the other 66 refuse; what
differs is what each consent manager gives a page to read, and therefore what
an answer has to cover. A cookie marked ×2 is one name written twice -
once for the host alone and once for the site's domain - so a page on either
reads it.

`Without a page `gtag`` is a third boot, on a page carrying no Google tag at
all - no `gtag` and no layer. Every other boot here hands one over, so a
resource that only calls a `gtag` the page supplied looked identical to one
that makes its own until this column existed; cookiescript did, and shipped
that way. `same` means the refusal still reached the layer, `**nothing**`
that it did not. 7 do not, and that is a flag to check rather than a verdict:
cookiez is right to send nothing, because its own plugin prints a `gtag` and
its default at the top of every page it runs on, so the page this models is one
it never sees. iubenda is right too, on this fixture: their own `start()` makes
a layer only where the tenant set `googleConsentMode` true, which this tenant
does not, and their push is guarded by `void 0 !== t` - so theirs sends nothing
here either. Set that option on the fixture and the cell moves to `same`.
cookieyes is right as well: their own sender is gated on
`Array.isArray(window[dataLayerName])`, read on both tenant banners, so a page
without a layer gets nothing from theirs - while their `uetq` queue, which they
do make, is made here too. Every `**nothing**` above is therefore accounted
for, which is the point of the column: a new one is a question to answer.

The last column is measured by booting each one twice, with the clock and the
randomness pinned so the two runs differ in nothing but the signal, and then
comparing what the visitor is left carrying. The 13 it changes carry a
field for it to change - OneTrust's own `browserGpcFlag`, InMobi's
legitimate interest, Osano's opt-out. The 64 it does not have nowhere to
put it: the answer is the same with or without the signal.

## What each one does to a parked tag

A tag the site parked behind a category, and one it parked behind nothing but
its necessary category, on the fixtures that have them.

| Resource | Parked tags after it ran |
| --- | --- |
| `onetrust-reject` | `nec: freed`, `ads: parked` |
| `onetrust-accept` | `nec: freed`, `ads: freed` |
| `onetrust-reject-unblock` | `nec: freed`, `ads: freed` |
| `cookieinformation-reject` | `nec: freed`, `stat: parked` |
| `cookieinformation-reject-unblock` | `nec: freed`, `stat: parked` |
| `civic-reject` | `stat: parked`, `content: parked` |
| `civic-reject-unblock` | `stat: parked`, `content: freed` |
| `cookiebot-reject-unblock` | `nec: freed`, `stat: parked` |
| `cookiebot-reject` | `nec: freed`, `stat: parked` |
| `complianz-reject-unblock` | `stat: parked` |
| `complianz-reject` | `stat: parked` |
| `complianz-accept` | `stat: freed` |
| `cookiescript-reject` | `nec: freed`, `stat: parked` |
| `cookiescript-reject-unblock` | `nec: freed`, `stat: parked` |
| `termly-reject` | `nec: freed`, `stat: parked` |
| `usercentrics-reject` | `stat: parked` |
| `usercentrics-accept` | `stat: freed` |
| `usercentrics-reject-unblock` | `stat: parked` |

Where a consent manager parks tags in the markup, a refusal leaves them parked -
except the ones gated on nothing but a necessary category, which its own script
would run too. Osano and Securiti do not park tags in the markup at all: they
patch the DOM at runtime, so with them replaced there is nothing parked and
uBlock Origin does the blocking.

## What each one says

```
[consent-rr] onetrust-reject 1.6.25 groups=,C0001, tcf=refused gpp=refused
[consent-rr] onetrust-accept 1.6.25 groups=,C0001,C0002,C0003,C0004,C0005,V2STACK42, tcf=granted gpp=granted
[consent-rr] onetrust-reject-unblock 1.6.25 groups=,C0001,C0002,C0003,C0004,C0005,V2STACK42, stored=,C0001, tcf=refused gpp=refused
[consent-rr] chcookieconsent-reject 1.2.3 cookie=Cookie_Consent written=4 blocked=0 refused=analytics,tracking allowed=none removed=1 told=1 banner=none parked=none posted=none logged=none
[consent-rr] cookieinformation-reject 1.1.6 approved=cookie_cat_necessary denied=cookie_cat_functional,cookie_cat_statistic,cookie_cat_marketing,cookie_cat_unclassified cookie=written
[consent-rr] cookieinformation-reject-unblock 1.1.6 approved=cookie_cat_necessary denied=cookie_cat_functional,cookie_cat_statistic,cookie_cat_marketing,cookie_cat_unclassified told=cookie_cat_necessary,cookie_cat_functional cookie=written
[consent-rr] inmobi-reject 1.2.11 config=read cc=IT lang=IT tcf=refused li=kept gpp=refused usp=1--- cookie=written gppcookie=written gcm=off
[consent-rr] inmobi-accept 1.2.11 config=read cc=IT lang=IT tcf=granted li=kept gpp=refused usp=1--- cookie=written gppcookie=written gcm=off
[consent-rr] sourcepoint-accept 1.2.12 campaigns=gdpr tcf=granted us=off written=1 cleared=0 events=0 queued=0 banner=none
[consent-rr] osano-reject 1.2.5 consent=ESSENTIAL denied=STORAGE,MARKETING,PERSONALIZATION,ANALYTICS,OPT_OUT tcf=refused li=kept gpp=refused usp=1--- consentmode=gtag uet=told cookie=written
[consent-rr] civic-reject 1.4.17 mode=gdpr revoked=analytics,embedded iab=off cookie=written
[consent-rr] civic-reject-unblock 1.4.17 mode=gdpr revoked=analytics accepted=embedded iab=off cookie=written
[consent-rr] cookiebot-reject-unblock 1.0.13 necessary=true denied=preferences,statistics,marketing iab=off blocking=manual cookie=written
[consent-rr] cookiebot-reject 1.0.13 necessary=true denied=preferences,statistics,marketing iab=off blocking=manual cookie=written
[consent-rr] securiti-reject 1.0.4 consents=none tenant=read gcm=denied cookie=written
[consent-rr] pdprivacy-reject 1.0.5 consent=refused wall=none config=read
[consent-rr] trustarc-reject 1.0.7 domain=mindbodyonline-business.com store=top id=new consent=required usp=1YYN blocker=none banner=none
[consent-rr] transcend-reject 1.5.7 refused=Advertising,Analytics,Functional,SaleOfInfo via=setConsent
[consent-rr] complianz-reject-unblock 1.3.8 categories=functional embeds=youtube cookies=4 services=2 revived=1 told=8 prefix=cmplz_ policy=kept consenttype=optin tcf=off
[consent-rr] complianz-reject 1.3.8 categories=functional cookies=4 services=2 revived=0 told=8 prefix=cmplz_ policy=kept consenttype=optin tcf=off
[consent-rr] complianz-accept 1.3.8 categories=all cookies=4 services=2 revived=2 told=15 prefix=cmplz_ policy=kept consenttype=optin tcf=off
[consent-rr] zdconsent-reject/onetrust 1.0.37 groups=,C0001, tcf=refused gpp=refused
[consent-rr] zdconsent-accept/onetrust 1.0.37 groups=,C0001,C0002,C0003,C0004,C0005,V2STACK42, tcf=granted gpp=granted
[consent-rr] consently-reject 1.0.7 store=cookie id=new categories=none gcm=denied gpp=refused freed=0 queued=0 parked=1 banner=none
[consent-rr] consently-reject-unblock 1.0.7 store=cookie id=new categories=advertising,analytics,essential,performance,social,unclassified gcm=denied gpp=refused freed=1 queued=0 parked=0 banner=none
[consent-rr] cookiefirst-reject 1.0.8 settings=none store=cookie+local categories=necessary gcm=denied/update freed=0 parked=1 banner=none
[consent-rr] cookiefirst-reject-unblock 1.0.8 settings=none store=cookie+local categories=necessary,performance,functional,advertising gcm=denied/update freed=1 parked=0 banner=none
[consent-rr] cookietractor-reject 1.0.4 store=cookie consents=necessary,undefined gcm=advanced/default+update clarity=none embeds=0 freed=0 parked=1 banner=none
[consent-rr] consentmanager-reject 1.2.8 purposes=none vendors=none api=__cmp+__uspapi tcf=refused gpp=absent gcm=denied signals=uet+hubspot+etracker freed=0 events=1 told=waiting banner=none crossdomain=none
[consent-rr] consentmanager-reject-unblock 1.2.8 purposes=none vendors=none api=__cmp+__uspapi tcf=refused gpp=absent gcm=denied signals=uet+hubspot+etracker freed=1 events=1 told=waiting banner=none crossdomain=none
[consent-rr] iubenda-reject 1.0.28 cookie=_iub_cs-7654321 stored=cookie mode=per-purpose accepted=necessary surface=denied tcf=refused told=2 banner=none sent=none
[consent-rr] iubenda-reject-unblock 1.0.28 cookie=_iub_cs-7654321 stored=cookie mode=per-purpose accepted=necessary surface=granted tcf=refused told=2 banner=none sent=none
[consent-rr] iubenda-accept 1.0.28 cookie=_iub_cs-7654321 stored=cookie mode=per-purpose accepted=necessary,functionality,experience,measurement,marketing surface=granted tcf=granted told=2 banner=none sent=none
[consent-rr] cookieconsent-reject 1.0.7 store=cookie name=cc_cookie accepted=necessary type=necessary surface=necessary parked=1 freed=0 cleared=0 told=2 banner=none
[consent-rr] cookieconsent-reject-unblock 1.0.7 store=cookie name=cc_cookie accepted=necessary type=necessary surface=all parked=1 freed=1 cleared=0 told=2 banner=none
[consent-rr] cookieconsent-accept 1.0.7 store=cookie name=cc_cookie accepted=necessary,analytics type=all surface=all parked=1 freed=1 cleared=0 told=2 banner=none
[consent-rr] cookielawinfo-reject 1.0.5 cookie=viewed_cookie_policy=no stored=yes was=absent removed=2 banner=none blocked=none sent=none
[consent-rr] webtoffee-reject 1.1.22 cookie=viewed_cookie_policy=no written=4 erased=0 categories=necessary,analytics surface=necessary removed=3 parked=1 freed=0 told=1 banner=none logged=none
[consent-rr] webtoffee-reject-unblock 1.1.22 cookie=viewed_cookie_policy=no written=4 erased=0 categories=necessary,analytics surface=all removed=3 parked=1 freed=0 told=1 banner=none logged=none
[consent-rr] webtoffee-wcc-reject 1.1.22 law=gdpr categories=necessary config=page cookie=written path=/ consentid=none erased=0 events=2 gpc=unset banner=none log=none
[consent-rr] webtoffee-wcc-reject-unblock 1.1.22 law=gdpr categories=necessary+analytics+advertisement config=page cookie=written path=/ consentid=none erased=0 events=2 gpc=unset banner=none log=none
[consent-rr] cookiez-reject 1.1.6 categories=necessary cookie=written hash=theirs consentid=none told=1 freed=0 gpc=unset banner=none log=none
[consent-rr] cookiez-reject-unblock 1.1.6 categories=necessary cookie=written hash=theirs consentid=none told=1 freed=1 gpc=unset banner=none log=none
[consent-rr] cookieyes-reject 1.3.15 categories=necessary cookie=written consentid=none freed=0 events=2 tags=2 tcf=refused euconsent=none gpc=unset banner=none log=none
[consent-rr] cookieyes-reject-unblock 1.3.15 categories=necessary+functional+analytics+performance+advertisement+other cookie=written consentid=none freed=1 events=2 tags=2 tcf=refused euconsent=none gpc=unset banner=none log=none
[consent-rr] cookieyes-wp-reject 1.3.15 law=gdpr categories=necessary config=page cookie=written path=/ consentid=none erased=0 events=1 gpc=unset banner=none log=none
[consent-rr] cookieyes-wp-reject-unblock 1.3.15 law=gdpr categories=necessary+functional+analytics+advertisement config=page cookie=written path=/ consentid=none erased=0 events=1 gpc=unset banner=none log=none
[consent-rr] tarteaucitron-reject 1.2.9 refused=2 allowed=0 launched=0 cookie=tarteaucitron entries=2 events=2 banner=none reload=no beacon=none
[consent-rr] tarteaucitron-reject-unblock 1.2.9 refused=1 allowed=1 launched=0 types=video+social cookie=tarteaucitron entries=2 events=2 banner=none reload=no beacon=none
[consent-rr] fundingchoices-reject 1.1.23 frames=2 answered=0 replied=0 cleared=0 tcf=refused usp=1--- queued=0
[consent-rr] didomi-reject 1.0.17 purposes=none token=written ready=0 listeners=0 decision=new tcf=on
[consent-rr] didomi-accept 1.0.17 purposes=all token=written ready=0 listeners=0 decision=new tcf=on
[consent-rr] cookiescript-reject 1.1.16 action=reject categories=strict cookie=written freed=1 removed=0 gcm=denied/default uet=denied tcf=refused api=ready watch=watching reload=reloading
[consent-rr] cookiescript-reject-unblock 1.1.16 action=reject categories=strict told=functionality,strict cookie=written freed=1 removed=0 gcm=denied/default uet=denied tcf=refused api=ready watch=watching reload=reloading
[consent-rr] appconsent-reject 1.0.15 tcf=refused cmp=2/10/default cc=FR state=absent drained=0
[consent-rr] appconsent-accept 1.0.15 tcf=granted cmp=2/10/default cc=FR state=absent drained=0
[consent-rr] ketch-reject 1.4.11 purposes=2 denied record=revoked gcm=denied usprivacy=none tcf=waiting gpp=waiting queue=ready drained=0
[consent-rr] ketch-reject-unblock 1.4.11 purposes=2 denied surface=untracked stored=denied record=revoked gcm=denied usprivacy=none tcf=waiting gpp=waiting queue=ready drained=0
[consent-rr] chcookieconsent-reject-unblock 1.2.3 cookie=Cookie_Consent written=4 blocked=0 refused=analytics,tracking allowed=none removed=1 told=1 banner=none parked=none posted=none logged=none
[consent-rr] termly-reject 1.3.9 consented=essential denied=advertising,analytics,performance,social_networking,unclassified dns=true gcm=denied freed=1 api=ready tcf=off wp=waiting cache=written
[consent-rr] pubtech-reject 1.0.10 pc=0-000 tcf=refused cc=AA/default ac=empty queues=drained gtm=sent
[consent-rr] opencmp-reject 1.0.5 tcf=refused cookie=written gcm=later
[consent-rr] clickio-reject 1.0.1 sid=201911 tcf=refused event=waiting queue=0 tags=1/2 gcm=later
[consent-rr] clickio-accept 1.0.1 sid=201911 tcf=granted event=waiting queue=0 tags=2/2 gcm=later
[consent-rr] sirdata-reject 1.0.7 tcf=refused cookie=written gcm=later
[consent-rr] sirdata-reject-unblock 1.0.7 tcf=refused cookie=written gcm=later
[consent-rr] trustcommander-reject 1.0.3 consent=refused tcf=none gcm=later
[consent-rr] rcs-reject 1.0.5 cmpId=218 purposes=0 vendors=0 lang=EN replayed=0 stored=euconsent-v2 cmp=absent banner=none
[consent-rr] usercentrics-reject 1.10.6 settings=sROYKApBP lang=de revoked=none gcm=denied status=pushed gpc=off cmp=v3 answered=true iab=off gpp=off usp=off data=written clarity=denied
[consent-rr] usercentrics-accept 1.10.6 settings=sROYKApBP lang=de granted=1 gcm=granted status=pushed gpc=off cmp=v3 answered=true iab=off gpp=off usp=off data=written
[consent-rr] usercentrics-reject-unblock 1.10.6 settings=sROYKApBP lang=de revoked=none gcm=denied status=pushed gpc=off cmp=v3 answered=true iab=off gpp=off usp=off data=written clarity=denied
[consent-rr] sourcepoint-reject 1.2.12 campaigns=gdpr tcf=refused us=off written=1 cleared=0 events=0 queued=0 banner=none
```
