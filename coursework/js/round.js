"use strict";

const levels = {
  easy:   { label: "Лёгкая",   doubles: 1, suffixes: 1 },
  normal: { label: "Средняя",  doubles: 3, suffixes: 3 },
  hard:   { label: "Сложная",  doubles: 5, suffixes: 5 }
};
const errorTypes = ["sound", "vowel", "prefix", "swap", "unstressed-ao", "unstressed-ei"];

function maxPoints(level) {
  const { doubles, suffixes } = levels[level];
  const errors = doubles * 2 + errorTypes.length + suffixes;
  return 3 * (10 * errors + 20);
}

function buildCatalog(bank, answers) {
  if (!Array.isArray(bank) || !(answers instanceof Map)) return [];
  return bank.flatMap((entry, id) => {
    if (!Array.isArray(entry)) return [];
    const [sentence, variants, annotatedParts] = entry;
    if (typeof sentence !== "string" || !sentence.trim() || !Array.isArray(variants)
      || typeof annotatedParts !== "string" || !variants.every(Array.isArray)) return [];
    const parts = annotatedParts.split(" ");
    let wordIndex = 0;
    const tokens = sentence.split(/([\p{L}]+(?:[-‑][\p{L}]+)*)/u).filter(Boolean).map(text => {
      const isWord = /^\p{L}/u.test(text);
      return {
        text,
        isWord,
        part: isWord ? parts[wordIndex++] : null,
        variants: variants
          .filter(([original]) => original === text)
          .flatMap(([, misspelling, type]) => {
            const morpheme = answers.get(`${text}:${misspelling}`);
            return morpheme ? [{ misspelling, type, morpheme }] : [];
          })
      };
    });
    if (wordIndex !== parts.length || parts.some(p => !p.split("/").every(t => Object.hasOwn(basketLabels, basketPart(t))))) {
      return [];
    }
    return [{ id, tokens }];
  });
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function generateRound(catalog, level, previousIds = new Set()) {
  if (!Array.isArray(catalog) || catalog.length < 20 || !Object.hasOwn(levels, level)) {
    throw new Error("Проверь сложность и банк предложений.");
  }
  const { doubles, suffixes } = levels[level];
  const size = 20;
  const available = shuffle(catalog.map(entry => ({
    entry,
    targets: entry.tokens.map((token, index) => ({
      index,
      variants: token.variants.filter(variant => errorTypes.includes(variant.type))
    })).filter(target => target.variants.length)
  }))).sort((a, b) => Number(previousIds.has(a.entry.id)) - Number(previousIds.has(b.entry.id)));

  // Different sentences can contain the same word. Avoid duplicate error cards.
  const usedWords = new Set();
  function takeSentence(errorCount, accepts) {
    const uniqueTargets = ({ entry, targets }) => {
      const seen = new Set();
      return targets.filter(target => {
        const word = entry.tokens[target.index].text.toLowerCase();
        if (usedWords.has(word) || seen.has(word)) return false;
        seen.add(word);
        return true;
      });
    };
    const index = available.findIndex(candidate => {
      if (!errorCount) return true;
      const targets = uniqueTargets(candidate);
      return targets.length >= errorCount && (!accepts || targets.some(target => target.variants.some(accepts)));
    });
    if (index === -1) {
      throw new Error("Недостаточно проверенных предложений для раунда.");
    }

    const [candidate] = available.splice(index, 1);
    const { entry } = candidate;
    const candidates = shuffle(uniqueTargets(candidate));
    if (accepts) {
      const requiredIndex = candidates.findIndex(target => target.variants.some(accepts));
      const [required] = candidates.splice(requiredIndex, 1);
      candidates.unshift({ ...required, variants: required.variants.filter(accepts) });
    }

    const replacements = new Map(candidates.slice(0, errorCount).map(target => [
      target.index, shuffle(target.variants)[0]
    ]));
    for (const tokenIndex of replacements.keys()) {
      usedWords.add(entry.tokens[tokenIndex].text.toLowerCase());
    }
    return {
      id: entry.id,
      tokens: entry.tokens.map((token, tokenIndex) => {
        const variant = replacements.get(tokenIndex);
        return {
          id: `${entry.id}-${tokenIndex}`,
          text: variant?.misspelling ?? token.text,
          correct: token.text,
          isWord: token.isWord,
          part: token.part,
          error: variant?.type ?? null,
          morpheme: variant?.morpheme ?? null
        };
      })
    };
  }

  const sentences = [];
  for (let index = 0; index < doubles; index++) {
    sentences.push(takeSentence(2));
  }
  // Reserve one sentence per error type so every round contains all types.
  for (const type of errorTypes) {
    sentences.push(takeSentence(1, variant =>
      variant.type === type && (type !== "vowel" || variant.morpheme.part === "root")
    ));
  }
  for (let index = 0; index < suffixes; index++) {
    sentences.push(takeSentence(1, variant => variant.morpheme.part === "suffix"));
  }
  while (sentences.length < size) {
    sentences.push(takeSentence(0));
  }
  return shuffle(sentences);
}

function wordResult(token, selected) {
  if (token.error) {
    return selected ? "found" : "missed";
  }
  return selected ? "extra" : null;
}

function scoreRound(sentences, selectedWords) {
  const score = { found: 0, missed: 0, extra: 0, sentenceCount: sentences.length, wordResults: [] };
  for (const sentence of sentences) {
    for (const token of sentence.tokens) {
      const result = wordResult(token, selectedWords.has(token.id));
      if (result) {
        score[result]++;
        score.wordResults.push({ id: token.id, part: token.part, result });
      }
    }
  }
  return score;
}
