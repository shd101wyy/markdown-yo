# Bytes that are no UTF-8 are read as valid characters: a link label ending in a lone 0xC3 resolves to `[ã]`

**Status:** Fixed
**Date:** 2026-12-31
**Severity:** Medium — a link reference that is no label resolves to another label's destination

## Symptom

```
[ã]: /valid-target

link: [<C3>]
```

where `<C3>` is the single byte 0xC3, rendered a link to `/valid-target`. After
`\`, a lead byte whose sequence is cut short also took the bytes that follow it
(`a\<E2>*b*` lost its emphasis).

## Root cause

Several places decoded UTF-8 by hand. A truncated sequence stood for its lead
byte's own number (0xC3 is `Ã`, which folds to `ã`), continuation bytes were not
checked, and overlong forms and surrogates were accepted. Steps over a code
point used the lead byte's length alone.

## Fix

`decode_utf8` in `src/common/utils.yo` is the one decoder. An ill-formed
sequence is U+FFFD, one for each maximal subpart, as in the decoder that gives
markdown-it its text; so two labels that differ only in invalid bytes match, as
they do there. Tests in `tests/main.test.yo`.
