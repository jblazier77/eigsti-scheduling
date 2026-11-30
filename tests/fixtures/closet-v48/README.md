# Audited Closet v48 renderer reference

`closet-designer.tsx` is the original Eigsti Closet source from commit
`257b92564cd5057375cdaa4637c27e4fa1a22754`, with CRLF normalized to LF.
Its SHA-256 must equal the existing `app/closet-designer.tsx` entry in
`docs/closet-integration-source-manifest.json`:

`8acf1d8228c44777ed3ad6671122222ee63e357c324df84771af0bcfc5164e1f`

The integration test compiles this frozen reference and compares elevation SVG
and the full build package against the ported renderer for fractional geometry.
Only the previously approved employee terminology changes are normalized.

This fixture replaces a test-time dependency on the original Windows project
folder. It is not application code and contains no saved customer projects.
Do not regenerate it from the current renderer or silently update its expected
fingerprint to make a failing comparison pass.
