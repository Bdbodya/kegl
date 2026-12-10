"use strict";

const levels = {
  easy: { name: "Лёгкий", size: 16, singles: 9, doubles: 1, types: ["sound", "vowel"] },
  medium: { name: "Средний", size: 18, singles: 9, doubles: 3, types: ["prefix", "swap"] },
  hard: {
    name: "Сложный",
    size: 20,
    singles: 6,
    doubles: 6,
    types: ["sound", "vowel", "prefix", "swap", "unstressed-ao", "unstressed-ei"]
  }
};

const catalog = sentenceBank.map(([sentence, variants, annotatedParts], id) => {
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
        .map(([, misspelling, type]) => ({ misspelling, type }))
    };
  });
  return { id, tokens };
});

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function generateRound(level, previousIds = new Set()) {
  const available = shuffle(catalog.map(entry => ({
    entry,
    targets: entry.tokens.map((token, index) => ({
      index,
      variants: token.variants.filter(variant => level.types.includes(variant.type))
    })).filter(target => target.variants.length)
  }))).sort((a, b) => Number(previousIds.has(a.entry.id)) - Number(previousIds.has(b.entry.id)));

  function hasType(target, type) {
    return target.variants.some(variant => variant.type === type);
  }

  function takeSentence(errorCount, requiredType) {
    const index = available.findIndex(({ targets }) =>
      targets.length >= errorCount && (!requiredType || targets.some(target => hasType(target, requiredType)))
    );
    if (index === -1) {
      throw new Error("Недостаточно проверенных предложений для выбранного уровня.");
    }

    const [{ entry, targets }] = available.splice(index, 1);
    const candidates = shuffle(targets);
    if (requiredType) {
      const requiredIndex = candidates.findIndex(target => hasType(target, requiredType));
      const [required] = candidates.splice(requiredIndex, 1);
      candidates.unshift({ ...required, variants: required.variants.filter(variant => variant.type === requiredType) });
    }

    const replacements = new Map(candidates.slice(0, errorCount).map(target => [
      target.index, shuffle(target.variants)[0]
    ]));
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
          error: variant?.type ?? null
        };
      })
    };
  }

  const sentences = [];
  for (let index = 0; index < level.doubles; index++) {
    sentences.push(takeSentence(2));
  }
  // Reserve one sentence per error type so every round covers its level's types.
  for (const type of level.types) {
    sentences.push(takeSentence(1, type));
  }
  for (let index = level.types.length; index < level.singles; index++) {
    sentences.push(takeSentence(1));
  }
  while (sentences.length < level.size) {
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

const byId = id => document.getElementById(`grammar-${id}`);
const setup = byId("setup");
const form = byId("setup-form");
const game = byId("game");
const basketStage = byId("baskets");
const list = byId("sentence-list");
const layout = byId("round-layout");
const playPanel = byId("play-panel");
const resultPanel = byId("result-panel");
const resultTitle = byId("result-title");
const selectionNumber = byId("selection-count").querySelector("strong");
const markMode = byId("mark-mode");
const sentenceActions = byId("sentence-actions");
const sentenceProgress = byId("sentence-progress");
const advanceButton = byId("advance");
const nextButton = byId("next");
const changeLevelButton = byId("change-level");
const resultLabels = { found: "Найденная ошибка", missed: "Пропущенная ошибка", extra: "Лишняя отметка" };

let levelKey = "easy";
let roundNumber = 0;
let sentences = [];
let revealedCount = 0;
const selectedWords = new Set();
const confirmedWords = new Set();
let spellingScore;
const openBasketBoard = createBasketBoard(basketStage, passed => passed ? showSetup() : beginRound());

function renderSentence(sentence, index, showResults = false) {
  const row = document.createElement("li");
  const number = document.createElement("span");
  number.className = "sentence-number";
  number.setAttribute("aria-hidden", "true");
  number.textContent = String(index + 1).padStart(2, "0");

  const content = document.createElement("p");
  content.className = "sentence-text";
  for (const token of sentence.tokens) {
    if (!token.isWord) {
      content.append(token.text);
      continue;
    }

    if (!showResults) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "word";
      button.dataset.token = token.id;
      button.setAttribute("aria-pressed", "false");
      button.textContent = token.text;
      content.append(button);
      continue;
    }

    const result = wordResult(token, selectedWords.has(token.id));
    if (!result && !confirmedWords.has(token.id)) {
      content.append(token.text);
      continue;
    }

    const mark = document.createElement("span");
    mark.className = result ? `result-word result-${result}` : "word-confirmed";
    mark.textContent = token.text;
    const label = document.createElement("span");
    label.className = "visually-hidden";
    label.textContent = ` (${result ? resultLabels[result] : "Отмечено как верное"})`;
    mark.append(label);
    if (token.error) {
      const correction = document.createElement("span");
      correction.className = "correction";
      correction.textContent = ` → ${token.correct}`;
      mark.append(correction);
    }
    content.append(mark);
  }
  row.append(number, content);
  return row;
}

function revealSentence() {
  const row = renderSentence(sentences[revealedCount], revealedCount);
  if (revealedCount > 0) {
    row.classList.add("sentence-entering");
  }
  list.append(row);
  revealedCount++;
  advanceButton.textContent = revealedCount === sentences.length ? "Проверить" : "Далее";
  sentenceProgress.textContent = `Показано ${revealedCount} из ${sentences.length}`;
  return row;
}

function showSetup() {
  game.hidden = true;
  basketStage.hidden = true;
  setup.hidden = false;
  changeLevelButton.hidden = true;
  focusHeading(byId("demo-title"));
}

function focusHeading(element, scrollTarget = element, behavior = "auto") {
  element.focus({ preventScroll: true });
  scrollTarget.scrollIntoView({ behavior, block: "start" });
}

function beginRound() {
  const level = levels[levelKey];
  const previousIds = new Set(sentences.map(sentence => sentence.id));
  sentences = generateRound(level, previousIds);
  revealedCount = 0;
  selectedWords.clear();
  confirmedWords.clear();
  spellingScore = null;
  roundNumber++;

  selectionNumber.textContent = "0";
  markMode.setAttribute("aria-pressed", "false");
  byId("round-meta").textContent = `Этап 1 из 2 · Раунд ${roundNumber} · ${level.name} уровень · ${level.size} предложений`;
  byId("round-instructions").textContent = "Нажми на слово, чтобы отметить ошибку. Правый клик или режим «Отмечать верные» помечает слово серым. Повтори действие, чтобы снять отметку.";
  layout.classList.remove("is-result");
  list.replaceChildren();
  revealSentence();

  sentenceActions.hidden = false;
  resultPanel.hidden = true;
  playPanel.hidden = false;
  setup.hidden = true;
  basketStage.hidden = true;
  game.hidden = false;
  changeLevelButton.hidden = false;
  focusHeading(byId("game-title"), game);
}

function checkRound() {
  spellingScore = scoreRound(sentences, selectedWords);
  const spellingPassed = spellingScore.missed === 0 && spellingScore.extra === 0;
  resultTitle.textContent = "Итоги поиска";
  byId("found-count").textContent = spellingScore.found;
  byId("missed-count").textContent = spellingScore.missed;
  byId("extra-count").textContent = spellingScore.extra;
  byId("round-instructions").textContent = spellingPassed
    ? "Ты нашёл все ошибки без лишних отметок."
    : "Посмотри, какие слова ты нашёл, пропустил или отметил по ошибке.";
  layout.classList.add("is-result");
  list.replaceChildren(...sentences.map((sentence, index) => renderSentence(sentence, index, true)));
  sentenceActions.hidden = true;
  playPanel.hidden = true;
  resultPanel.hidden = false;
  focusHeading(resultTitle, game);
}

form.addEventListener("submit", event => {
  event.preventDefault();
  levelKey = new FormData(form).get("level");
  roundNumber = 0;
  sentences = [];
  beginRound();
});

function markWord(button, asCorrect) {
  const id = button.dataset.token;
  if (asCorrect) {
    if (!confirmedWords.delete(id)) {
      confirmedWords.add(id);
    }
    selectedWords.delete(id);
  } else if (confirmedWords.has(id)) {
    return;
  } else if (!selectedWords.delete(id)) {
    selectedWords.add(id);
  }

  const confirmed = confirmedWords.has(id);
  button.classList.toggle("word-confirmed", confirmed);
  button.setAttribute("aria-pressed", String(selectedWords.has(id)));
  if (confirmed) {
    button.setAttribute("aria-describedby", "grammar-word-confirmed");
  } else {
    button.removeAttribute("aria-describedby");
  }
  selectionNumber.textContent = selectedWords.size;
}

markMode.addEventListener("click", () => {
  markMode.setAttribute("aria-pressed", String(markMode.getAttribute("aria-pressed") !== "true"));
});

list.addEventListener("click", event => {
  const button = event.target.closest("button[data-token]");
  if (button) {
    markWord(button, markMode.getAttribute("aria-pressed") === "true");
  }
});

list.addEventListener("contextmenu", event => {
  const button = event.target.closest("button[data-token]");
  if (button) {
    event.preventDefault();
    markWord(button, true);
  }
});

advanceButton.addEventListener("click", event => {
  if (revealedCount === sentences.length) {
    checkRound();
    return;
  }
  const row = revealSentence();
  if (event.detail === 0) {
    row.querySelector("button")?.focus({ preventScroll: true });
  }
  sentenceActions.scrollIntoView({ block: "nearest" });
});

changeLevelButton.addEventListener("click", showSetup);
nextButton.addEventListener("click", () => {
  if (basketStage.hidden) {
    openBasketBoard(sortingCards(sentences, selectedWords), spellingScore);
    basketStage.hidden = false;
  }
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  focusHeading(byId("baskets-title"), basketStage, behavior);
});
