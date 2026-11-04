/* Offline annotation from supplied readings; this module never guesses a kanji reading. */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./vendor/wanakana.min.js"));
  } else if (root) {
    root.UtaRuby = factory(root.wanakana);
  }
})(typeof window === "undefined" ? null : window, function (wanakana) {
  "use strict";

  const MAX_LINE_LENGTH = 1024;
  const MAX_SEGMENTS = 128;
  const MAX_ALIGNMENT_STEPS = 20000;
  const HAN = /[\p{Script=Han}々〆〇]/u;
  const KANA = /[\u3041-\u3096\u3099-\u309f\u30a1-\u30fa\u30fc-\u30ff\uff66-\uff9f]/u;
  const HIRAGANA_READING = /^[\u3041-\u3096ー]+$/u;
  const SEPARATOR = /[\p{P}\p{S}\p{Z}\s]/u;
  const INVALID_READING_START = /^[ぁぃぅぇぉっゃゅょゎゕゖー]/u;
  const PARTICLE_READINGS = { "は": "わ", "へ": "え", "を": "お" };

  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
  }

  function toReading(value) {
    const source = value.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'");
    if (!source.trim()) return { reason: "missing-reading" };
    if (!wanakana || typeof wanakana.toHiragana !== "function") return { reason: "converter-unavailable" };
    // Macron/circumflex vowels, and phonetic oo/ee, cannot identify Japanese
    // orthography (おう/おお, えい/ええ) without a dictionary or human input.
    if (/[āīūēōâîûêô]|oo|ee/u.test(source)) return { reason: "ambiguous-long-vowel" };
    const words = [];
    let word = "";
    for (const character of source) {
      if (/[a-z']/u.test(character) || KANA.test(character)) {
        word += character;
      } else if (SEPARATOR.test(character)) {
        if (word) words.push(word);
        word = "";
      } else {
        return { reason: "unsupported-reading" };
      }
    }
    if (word) words.push(word);
    // Convert before joining: "shin ai" is しんあい, not しない.
    const reading = words.map((part) => wanakana.toHiragana(part, { convertLongVowelMark: false })).join("");
    return HIRAGANA_READING.test(reading) ? { reading } : { reason: "unsupported-reading" };
  }

  function tokenizeOriginal(original) {
    const parts = [];
    for (const character of original) {
      const kind = HAN.test(character) ? "kanji" : KANA.test(character) ? "kana" : SEPARATOR.test(character) ? "separator" : "unsupported";
      if (kind === "unsupported") return null;
      const last = parts[parts.length - 1];
      if (last && last.kind === kind) last.text += character;
      else parts.push({ kind, text: character });
    }
    return parts;
  }

  function align(parts, reading) {
    const tokens = parts.filter((part) => part.kind !== "separator");
    if (tokens.length > MAX_SEGMENTS) return { reason: "complexity-limit" };
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token.kind !== "kana") continue;
      const normalized = wanakana.toHiragana(token.text.normalize("NFKC"), { convertLongVowelMark: false });
      token.readings = [normalized];
      // Only isolated one-kana anchors after kanji qualify as particles.
      // In particular, は in はる cannot match わ, nor へ in へや match え.
      if (tokens[index - 1]?.kind === "kanji" && PARTICLE_READINGS[normalized]) {
        token.readings.push(PARTICLE_READINGS[normalized]);
      }
    }
    const minimumRemaining = Array(tokens.length + 1).fill(0);
    for (let index = tokens.length - 1; index >= 0; index -= 1) {
      minimumRemaining[index] = minimumRemaining[index + 1] + (tokens[index].kind === "kanji" ? 1 : tokens[index].readings[0].length);
    }
    const memo = new Map();
    let steps = 0;
    let exhausted = false;
    function visit(index, offset) {
      steps += 1;
      if (steps > MAX_ALIGNMENT_STEPS) {
        exhausted = true;
        return { count: 0 };
      }
      if (index === tokens.length) return { count: offset === reading.length ? 1 : 0 };
      if (reading.length - offset < minimumRemaining[index]) return { count: 0 };
      const key = index + ":" + offset;
      if (memo.has(key)) return memo.get(key);
      const token = tokens[index];
      const result = { count: 0, nextOffset: 0 };
      function consider(nextOffset) {
        const suffix = visit(index + 1, nextOffset);
        if (suffix.count > 0) {
          result.count = Math.min(2, result.count + suffix.count);
          result.nextOffset = nextOffset;
        }
      }
      if (token.kind === "kanji") {
        if (!INVALID_READING_START.test(reading.slice(offset))) {
          const end = reading.length - minimumRemaining[index + 1];
          for (let next = offset + 1; next <= end; next += 1) {
            consider(next);
            if (result.count === 2 || exhausted) break;
          }
        }
      } else {
        for (const candidate of token.readings) {
          if (reading.startsWith(candidate, offset)) consider(offset + candidate.length);
          if (result.count === 2 || exhausted) break;
        }
      }
      memo.set(key, result);
      return result;
    }
    const result = visit(0, 0);
    if (exhausted) return { reason: "complexity-limit" };
    if (result.count === 0) return { reason: "reading-mismatch" };
    if (result.count !== 1) return { reason: "ambiguous-alignment" };
    let offset = 0;
    for (let index = 0; index < tokens.length; index += 1) {
      const next = memo.get(index + ":" + offset).nextOffset;
      if (tokens[index].kind === "kanji") tokens[index].reading = reading.slice(offset, next);
      offset = next;
    }
    return { html: parts.map((part) => part.reading
      ? "<ruby>" + escapeHtml(part.text) + "<rt>" + escapeHtml(part.reading) + "</rt></ruby>"
      : escapeHtml(part.text)).join("") };
  }

  function annotate(original, roman) {
    const plain = escapeHtml(original);
    if (!HAN.test(original)) return { html: plain, annotated: false };
    if (original.length > MAX_LINE_LENGTH || roman.length > MAX_LINE_LENGTH) return { html: plain, reason: "input-too-long" };
    const parts = tokenizeOriginal(original);
    if (!parts) return { html: plain, reason: "unsupported-text" };
    const converted = toReading(roman);
    if (converted.reason) return { html: plain, reason: converted.reason };
    const result = align(parts, converted.reading);
    return result.reason ? { html: plain, reason: result.reason } : { html: result.html, annotated: true };
  }

  function generate(rows) {
    if (!Array.isArray(rows)) throw new TypeError("Lyrics must be an array of source rows");
    const result = { lyrics: [], warnings: [], annotatedCount: 0 };
    rows.forEach((row, index) => {
      const source = row && typeof row === "object" ? row : {};
      const original = String(source.original ?? "");
      const roman = String(source.roman ?? source.roman_or_pronunciation ?? "");
      const annotation = annotate(original, roman);
      result.lyrics.push({
        time: source.time ?? 0,
        original_html: annotation.html,
        translation: String(source.translation ?? ""),
        roman,
      });
      if (annotation.reason) result.warnings.push({ index: source.index ?? index, reason: annotation.reason });
      if (annotation.annotated) result.annotatedCount += 1;
    });
    return result;
  }

  return { generate };
});
