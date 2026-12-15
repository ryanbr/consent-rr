# TCF 2.3: the disclosed-vendors segment

Part of [consent-rr](../README.md).

Every resource that answers `__tcfapi` writes a TC string with the
disclosed-vendors segment (segment type 1) straight after the core and before
the publisher segment - the order of the IAB's own encoder. TCF 2.3 makes the
segment mandatory, and under it a vendor counts as granted - consent or
legitimate interest - only if it is disclosed, so a string without one can be
read as invalid. `getTCData` carries the set too, as
`vendor.disclosedVendors` (`vendor.vendorsDisclosed` for Osano, as theirs
names it).

What is disclosed is exactly what the string grants anything to:

- **A refusal that grants no vendor anything** discloses none - CookieYes,
  consentmanager, Funding Choices, Ketch, PubTech, Usercentrics, Civic, Osano,
  Sourcepoint, and the reject side of AppConsent, Didomi and iubenda.
- **Where a vendor is granted something** the same range is disclosed: the
  accept resources, and the OneTrust and InMobi refusals, which keep vendor
  legitimate interest as a real refusal does. Under Global Privacy Control
  that legitimate interest goes, and so does the disclosure - except where an
  acceptance still grants consent, which InMobi's can.

Checked against each vendor's own code where it is on hand. AppConsent,
CookieYes, Didomi, Ketch and Usercentrics ship the IAB's `@iabtcf/core`, whose
`SegmentSequence` writes the segment for every service-specific string, empty
or not (Didomi's own choice of segments falls back to that for a refusal).
OneTrust sets `vendorsDisclosed` from the vendors it lists; a real InMobi
refusal discloses 1015; consentmanager writes it when its `tcfversion` is past
3; Osano's newer bundles write core and disclosed vendors. iubenda's bundle
can write it but only sets it from a string it read, and nothing of PubTech,
Funding Choices or Civic was on hand - for those the requirement alone is the
basis, and an empty segment beside a refusal changes what no vendor may do.
