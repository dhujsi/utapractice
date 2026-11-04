"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ruby = require("../web_static/lyrics-ruby.js");

function generate(original, roman, extra = {}) {
  return ruby.generate([{ index: 7, time: 12.345, original, translation: "原样的译文", roman, ...extra }]);
}

test("uses existing kana to assign only the kanji reading and preserve okurigana", () => {
  const result = generate("君が好き", "kimi ga suki");
  assert.deepEqual(result, {
    lyrics: [{ time: 12.345, original_html: "<ruby>君<rt>きみ</rt></ruby>が<ruby>好<rt>す</rt></ruby>き", translation: "原样的译文", roman: "kimi ga suki" }],
    warnings: [], annotatedCount: 1,
  });
});

test("converts supplied katakana readings without changing original kana", () => {
  const result = generate("夢を見る", "ユメヲミル");
  assert.equal(result.lyrics[0].original_html, "<ruby>夢<rt>ゆめ</rt></ruby>を<ruby>見<rt>み</rt></ruby>る");
  assert.deepEqual(result.warnings, []);
});

test("matches isolated particle anchors against their spoken forms", () => {
  const result = generate("僕は海へ行く", "boku wa umi e iku");
  assert.equal(result.lyrics[0].original_html, "<ruby>僕<rt>ぼく</rt></ruby>は<ruby>海<rt>うみ</rt></ruby>へ<ruby>行<rt>い</rt></ruby>く");
  assert.deepEqual(result.warnings, []);
});

test("does not apply particle substitutions inside an ordinary kana word", () => {
  const result = generate("春はる", "haru waru");
  assert.equal(result.lyrics[0].original_html, "春はる");
  assert.equal(result.warnings[0].reason, "reading-mismatch");
});

test("converts sokuon and an explicitly written ou long vowel", () => {
  const result = generate("学校に行った", "gakkou ni itta");
  assert.equal(result.lyrics[0].original_html, "<ruby>学校<rt>がっこう</rt></ruby>に<ruby>行<rt>い</rt></ruby>った");
});

test("keeps n at a word boundary from merging into the following vowel", () => {
  const result = generate("新愛", "shin ai");
  assert.equal(result.lyrics[0].original_html, "<ruby>新愛<rt>しんあい</rt></ruby>");
});

test("supports explicit apostrophes and Kunrei romanization", () => {
  assert.equal(generate("深夜", "shin'ya").lyrics[0].original_html, "<ruby>深夜<rt>しんや</rt></ruby>");
  assert.equal(generate("写真", "syasin").lyrics[0].original_html, "<ruby>写真<rt>しゃしん</rt></ruby>");
});

test("normalizes fullwidth uppercase romanization for conversion only", () => {
  const result = generate("君", "ＫＩＭＩ");
  assert.equal(result.lyrics[0].original_html, "<ruby>君<rt>きみ</rt></ruby>");
  assert.equal(result.lyrics[0].roman, "ＫＩＭＩ");
});

test("does not invent readings when romanization is absent", () => {
  const result = generate("明日の空", "");
  assert.equal(result.lyrics[0].original_html, "明日の空");
  assert.deepEqual(result.warnings, [{ index: 7, reason: "missing-reading" }]);
  assert.equal(result.annotatedCount, 0);
});

test("does not choose between multiple valid kana-anchor segmentations", () => {
  const result = generate("生の生", "sei no no sei");
  assert.equal(result.lyrics[0].original_html, "生の生");
  assert.equal(result.warnings[0].reason, "ambiguous-alignment");
});

test("leaves a mismatched reading unannotated", () => {
  const result = generate("歌う", "sora");
  assert.equal(result.lyrics[0].original_html, "歌う");
  assert.equal(result.warnings[0].reason, "reading-mismatch");
});

test("warns about macrons and ambiguous long-vowel spellings instead of guessing kana", () => {
  for (const reading of ["tōkyō", "tôkyô", "tookyoo", "sensee"]) {
    const result = generate("東京", reading);
    assert.equal(result.lyrics[0].original_html, "東京");
    assert.equal(result.warnings[0].reason, "ambiguous-long-vowel", reading);
  }
});

test("rejects unsupported romanization rather than emitting Latin text as ruby", () => {
  const result = generate("空", "sky");
  assert.equal(result.lyrics[0].original_html, "空");
  assert.equal(result.warnings[0].reason, "unsupported-reading");
});

test("keeps mixed English originals intact and requests review", () => {
  const result = generate("I love 君", "I love kimi");
  assert.equal(result.lyrics[0].original_html, "I love 君");
  assert.equal(result.warnings[0].reason, "unsupported-text");
});

test("does not add ruby or demand readings for kana-only or English-only lyrics", () => {
  const result = ruby.generate([
    { original: "カナ　ひらがな &", roman: "", time: 0, translation: "" },
    { original: "Hello, world!", roman: "", time: 1, translation: "" },
  ]);
  assert.deepEqual(result.lyrics.map((line) => line.original_html), ["カナ　ひらがな &amp;", "Hello, world!"]);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.annotatedCount, 0);
});

test("preserves exact spaces, punctuation and non-BMP kanji in annotated text", () => {
  const result = generate("　𠮷野に行く！\n", "yoshino ni iku");
  assert.equal(result.lyrics[0].original_html, "　<ruby>𠮷野<rt>よしの</rt></ruby>に<ruby>行<rt>い</rt></ruby>く！\n");
});

test("escapes original markup while preserving its literal visible text", () => {
  const result = generate('<img src="x" onerror=\'bad()\'>歌 & 声', "uta koe");
  assert.equal(result.lyrics[0].original_html, "&lt;img src=&quot;x&quot; onerror=&#39;bad()&#39;&gt;歌 &amp; 声");
  assert.doesNotMatch(result.lyrics[0].original_html, /<img|onerror=[^&]/);
  assert.equal(result.warnings[0].reason, "unsupported-text");
});

test("preserves source metadata, ordering and caller-owned input", () => {
  const rows = [
    { index: 42, time: 1.23456789, original: "歌", translation: " <译文> ", roman: " uta " },
    { time: "02:03.45", original: "空", translation: "", roman: "" },
  ];
  const snapshot = JSON.stringify(rows);
  const result = ruby.generate(rows);
  assert.equal(JSON.stringify(rows), snapshot);
  assert.equal(result.lyrics[0].time, 1.23456789);
  assert.equal(result.lyrics[0].translation, " <译文> ");
  assert.equal(result.lyrics[0].roman, " uta ");
  assert.equal(result.lyrics[1].time, "02:03.45");
  assert.deepEqual(result.warnings, [{ index: 1, reason: "missing-reading" }]);
  assert.equal(result.annotatedCount, 1);
});

test("bounds oversized lines without truncating preserved original text", () => {
  const original = "歌".repeat(4096);
  const result = generate(original, "uta".repeat(4096));
  assert.equal(result.lyrics[0].original_html, original);
  assert.equal(result.warnings[0].reason, "input-too-long");
});

test("rejects non-array input with a clear programming error", () => {
  assert.throws(() => ruby.generate(null), TypeError);
});

test("stops combinatorial anchor matching and leaves the source available for manual review", () => {
  const original = "漢の".repeat(10) + "漢た";
  const result = generate(original, "a no ".repeat(100) + "a na");
  assert.equal(result.lyrics[0].original_html, original);
  assert.equal(result.warnings[0].reason, "complexity-limit");
});

test("preserves halfwidth original kana while matching its normalized reading", () => {
  const result = generate("ｶﾞ歌", "ga uta");
  assert.equal(result.lyrics[0].original_html, "ｶﾞ<ruby>歌<rt>うた</rt></ruby>");
});

test("does not silently expand a supplied kana long-vowel mark", () => {
  const result = generate("超", "チョー");
  assert.equal(result.lyrics[0].original_html, "<ruby>超<rt>ちょー</rt></ruby>");
});

test("rejects a standalone small kana as a kanji reading", () => {
  const result = generate("歌", "ゃ");
  assert.equal(result.lyrics[0].original_html, "歌");
  assert.equal(result.warnings[0].reason, "reading-mismatch");
});

test("runs the same converter as a browser global without Node facilities", () => {
  const context = vm.createContext({});
  context.window = context;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../web_static/vendor/wanakana.min.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../web_static/lyrics-ruby.js"), "utf8"), context);
  const result = context.UtaRuby.generate([{ original: "歌", roman: "uta" }]);
  assert.equal(result.lyrics[0].original_html, "<ruby>歌<rt>うた</rt></ruby>");
});

test("keeps source lyrics safe when a browser failed to load the converter dependency", () => {
  const context = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../web_static/lyrics-ruby.js"), "utf8"), context);
  const result = context.window.UtaRuby.generate([{ original: "歌", roman: "uta" }]);
  assert.equal(result.lyrics[0].original_html, "歌");
  assert.equal(result.warnings[0].reason, "converter-unavailable");
});
