# Vendored browser libraries

WanaKana 5.3.1: https://github.com/WaniKani/WanaKana (MIT).

`wanakana.min.js` is the UMD bundle from the npm `wanakana@5.3.1` tarball.
Only its unavailable source-map comment was removed. License: `wanakana.LICENSE`.
Tarball integrity: `sha512-OSDqupzTlzl2LGyqTdhcXcl6ezMiFhcUwLBP8YKaBIbMYW1wAwDvupw2T9G9oVaKT9RmaSpyTXjxddFPUcFFIw==`.

The shared Web/APK page loads this local asset; no CDN or network request is needed
for kana conversion. WanaKana transliterates existing readings; it does not infer
kanji readings. `lyrics-ruby.js` validates and aligns those readings separately.
