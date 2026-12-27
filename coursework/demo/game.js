"use strict";

const roundConfig = {
  size: 20,
  doubles: 3,
  suffixes: 3,
  types: ["sound", "vowel", "prefix", "swap", "unstressed-ao", "unstressed-ei"]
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
        .flatMap(([, misspelling, type]) => {
          const morpheme = morphemeAnswers.get(`${text}:${misspelling}`);
          return morpheme ? [{ misspelling, type, morpheme }] : [];
        })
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

function generateRound(previousIds = new Set()) {
  const { size, doubles, suffixes, types } = roundConfig;
  const available = shuffle(catalog.map(entry => ({
    entry,
    targets: entry.tokens.map((token, index) => ({
      index,
      variants: token.variants.filter(variant => types.includes(variant.type))
    })).filter(target => target.variants.length)
  }))).sort((a, b) => Number(previousIds.has(a.entry.id)) - Number(previousIds.has(b.entry.id)));

  function takeSentence(errorCount, accepts) {
    const index = available.findIndex(({ targets }) =>
      targets.length >= errorCount && (!accepts || targets.some(target => target.variants.some(accepts)))
    );
    if (index === -1) {
      throw new Error("Недостаточно проверенных предложений для раунда.");
    }

    const [{ entry, targets }] = available.splice(index, 1);
    const candidates = shuffle(targets);
    if (accepts) {
      const requiredIndex = candidates.findIndex(target => target.variants.some(accepts));
      const [required] = candidates.splice(requiredIndex, 1);
      candidates.unshift({ ...required, variants: required.variants.filter(accepts) });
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
  for (const type of types) {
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

const byId = id => document.getElementById(`grammar-${id}`);
const setup = byId("setup");
const startButton = byId("start");
const game = byId("game");
const basketStage = byId("baskets");
const morphemeStage = byId("morphemes");
const list = byId("sentence-list");
const layout = byId("round-layout");
const playPanel = byId("play-panel");
const resultPanel = byId("result-panel");
const resultTitle = byId("result-title");
const roundInstructions = byId("round-instructions");
const selectionNumber = byId("selection-count").querySelector("strong");
const markMode = byId("mark-mode");
const sentenceActions = byId("sentence-actions");
const sentenceProgress = byId("sentence-progress");
const advanceButton = byId("advance");
const showAllButton = byId("show-all");
const nextButton = byId("next");
const backToStartButton = byId("back-to-start");
const resultLabels = { found: "Найденная ошибка", missed: "Пропущенная ошибка", extra: "Лишняя отметка" };

const quickButton = byId("quick-open");
const quickDialog = byId("quick");
const quickForm = byId("quick-form");
const quickAll = byId("quick-all");
const quickApply = byId("quick-apply");
const stageChoices = [...quickForm.querySelectorAll('input[name="stage"]')];
const automaticStages = new Set();
const stageResults = [];

let roundNumber = 0;
let perfectStreak = 0;
let sentences = [];
let revealedCount = 0;
const selectedWords = new Set();
const confirmedWords = new Set();
let spellingScore;
const openMorphemes = createMorphemeQuiz(morphemeStage, recordStage, passed => passed ? showSetup() : beginRound());
const basketBoard = createBasketBoard(basketStage, recordStage, showMorphemes);

function errorWords() {
  return sentences.flatMap(sentence => sentence.tokens.filter(token => token.error));
}

function showBaskets() {
  if (basketStage.hidden) {
    prepareAnnouncements().catch(() => {});
  }
  basketStage.hidden = false;
  basketStage.querySelector(".grammar-demo__round-heading").prepend(quickButton);
  const automatic = automaticStages.has(2);
  basketBoard.open(sortingCards(sentences, selectedWords), spellingScore, automatic);
  if (!automatic) {
    focusHeading(byId("baskets-title"), basketStage, stageScrollBehavior());
  }
}

function showMorphemes() {
  morphemeStage.hidden = false;
  morphemeStage.querySelector(".grammar-demo__round-heading").prepend(quickButton);
  const automatic = automaticStages.has(3);
  openMorphemes(errorWords(), automatic);
  if (!automatic) {
    focusHeading(byId("morpheme-title"), morphemeStage, stageScrollBehavior());
  }
}

const announcements = new Map([
  [2, { url: "coursework/demo/audio/double-kill.mp3" }],
  [3, { url: "coursework/demo/audio/triple-kill.mp3" }]
]);
let audioContext;

async function prepareAnnouncements() {
  if (!window.AudioContext || location.protocol === "file:") {
    return;
  }
  // Unlock audio on the player's click, before the final animations finish.
  audioContext ??= new AudioContext();
  await audioContext.resume();
  await Promise.all(Array.from(announcements.values(), async clip => {
    if (!clip.buffer) {
      const response = await fetch(clip.url);
      clip.buffer = await audioContext.decodeAudioData(await response.arrayBuffer());
    }
  }));
}

// Two stages can finish on the same click. Let the first voice line finish before the next.
let playingAnnouncement = null;
const announcementQueue = [];

function stopAnnouncements() {
  announcementQueue.length = 0;
  const source = playingAnnouncement;
  playingAnnouncement = null;
  if (source instanceof HTMLAudioElement) {
    source.pause();
  } else {
    source?.stop();
  }
}

function playNextAnnouncement() {
  if (playingAnnouncement || !announcementQueue.length) {
    return;
  }
  const clip = announcementQueue.shift();
  const buffered = clip.buffer && audioContext.state === "running";
  const source = buffered ? audioContext.createBufferSource() : new Audio(clip.url);
  playingAnnouncement = source;
  function finish() {
    if (playingAnnouncement === source) {
      playingAnnouncement = null;
      playNextAnnouncement();
    }
  }
  source.onended = finish;
  if (buffered) {
    source.buffer = clip.buffer;
    source.connect(audioContext.destination);
    source.start();
  } else {
    source.onerror = finish;
    source.play().catch(finish);
  }
}

function recordStage(perfect) {
  stageResults.push(perfect);
  if (stageResults.length === stageChoices.length) {
    quickDialog.close();
    quickButton.hidden = true;
    const summary = byId("quick-summary");
    const stages = [...automaticStages].sort();
    summary.hidden = stages.length === 0;
    if (stages.length === 1) {
      summary.textContent = `Этап ${stages[0]} пройден автоматически`;
    } else if (stages.length > 1) {
      const subject = stages.length === stageChoices.length ? "Все этапы" : `Этапы ${stages.join(" и ")}`;
      summary.textContent = `${subject} пройдены автоматически`;
    }
  } else if (quickDialog.open) {
    updateQuickForm();
  }
  perfectStreak = perfect ? perfectStreak + 1 : 0;
  const clip = announcements.get(perfectStreak);
  if (clip) {
    announcementQueue.push(clip);
    playNextAnnouncement();
  }
  return perfectStreak;
}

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

function revealSentences(showAll = false) {
  const end = showAll ? sentences.length : revealedCount + 1;
  const rows = sentences.slice(revealedCount, end).map((sentence, offset) => {
    const index = revealedCount + offset;
    const row = renderSentence(sentence, index);
    if (showAll) {
      row.classList.add("sentence-entering", "sentence-entering--batch");
      row.style.setProperty("--sentence-delay", `${Math.min(offset, 10) * 10}ms`);
    } else if (index > 0) {
      row.classList.add("sentence-entering");
    }
    return row;
  });
  list.append(...rows);
  revealedCount += rows.length;
  const fullyRevealed = revealedCount === sentences.length;
  advanceButton.textContent = fullyRevealed ? "Проверить" : "Далее";
  showAllButton.hidden = fullyRevealed;
  sentenceProgress.textContent = `Показано ${revealedCount} из ${sentences.length}`;
  return rows[0];
}

function resetRoundProgress() {
  stopAnnouncements();
  perfectStreak = 0;
  automaticStages.clear();
  stageResults.length = 0;
  quickButton.hidden = false;
}

function showSetup() {
  resetRoundProgress();
  byId("launch").append(quickButton);
  game.hidden = true;
  basketStage.hidden = true;
  morphemeStage.hidden = true;
  setup.hidden = false;
  backToStartButton.hidden = true;
  focusHeading(byId("demo-title"));
}

function focusHeading(element, scrollTarget = element, behavior = "auto") {
  element.focus({ preventScroll: true });
  scrollTarget.scrollIntoView({ behavior, block: "start" });
}

function stageScrollBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function beginRound() {
  const previousIds = new Set(sentences.map(sentence => sentence.id));
  sentences = generateRound(previousIds);
  resetRoundProgress();
  game.querySelector(".grammar-demo__round-heading").prepend(quickButton);
  revealedCount = 0;
  selectedWords.clear();
  confirmedWords.clear();
  spellingScore = null;
  roundNumber++;

  selectionNumber.textContent = "0";
  setMarkMode(false);
  byId("round-meta").textContent = `Этап 1 из 3 · Раунд ${roundNumber} · ${sentences.length} предложений`;
  layout.classList.remove("is-result");
  list.replaceChildren();
  revealSentences();

  sentenceActions.hidden = false;
  resultPanel.hidden = true;
  playPanel.hidden = false;
  setup.hidden = true;
  basketStage.hidden = true;
  morphemeStage.hidden = true;
  game.hidden = false;
  backToStartButton.hidden = false;
  focusHeading(byId("game-title"), game);
}

function checkRound() {
  spellingScore = scoreRound(sentences, selectedWords);
  const spellingPassed = spellingScore.missed === 0 && spellingScore.extra === 0;
  recordStage(spellingPassed);
  resultTitle.textContent = "Итоги поиска";
  byId("found-count").textContent = spellingScore.found;
  byId("missed-count").textContent = spellingScore.missed;
  byId("extra-count").textContent = spellingScore.extra;
  roundInstructions.textContent = spellingPassed
    ? "Ты нашёл все ошибки без лишних отметок."
    : "Посмотри, какие слова ты нашёл, пропустил или отметил по ошибке.";
  layout.classList.add("is-result");
  list.replaceChildren(...sentences.map((sentence, index) => renderSentence(sentence, index, true)));
  sentenceActions.hidden = true;
  playPanel.hidden = true;
  resultPanel.hidden = false;
  focusHeading(resultTitle, game);
}

startButton.addEventListener("click", () => {
  roundNumber = 0;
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

function marksCorrectWithLeftClick() {
  return markMode.getAttribute("aria-pressed") === "true";
}

function setMarkMode(asCorrect) {
  markMode.setAttribute("aria-pressed", String(asCorrect));
  roundInstructions.textContent = asCorrect
    ? "Левый клик помечает верное слово серым, правый отмечает ошибку. Повтори действие, чтобы снять отметку."
    : "Левый клик отмечает ошибку, правый помечает верное слово серым. Повтори действие, чтобы снять отметку.";
}

markMode.addEventListener("click", () => setMarkMode(!marksCorrectWithLeftClick()));

list.addEventListener("click", event => {
  const button = event.target.closest("button[data-token]");
  if (button) {
    markWord(button, marksCorrectWithLeftClick());
  }
});

list.addEventListener("contextmenu", event => {
  const button = event.target.closest("button[data-token]");
  if (button) {
    event.preventDefault();
    markWord(button, !marksCorrectWithLeftClick());
  }
});

advanceButton.addEventListener("click", event => {
  if (revealedCount === sentences.length) {
    checkRound();
    return;
  }
  const row = revealSentences();
  if (event.detail === 0) {
    row.querySelector("button")?.focus({ preventScroll: true });
  }
  sentenceActions.scrollIntoView({ block: "nearest" });
});

showAllButton.addEventListener("click", () => {
  const row = revealSentences(true);
  if (row) {
    row.querySelector("button")?.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  }
});

backToStartButton.addEventListener("click", showSetup);
nextButton.addEventListener("click", () => {
  if (basketStage.hidden) {
    showBaskets();
  } else {
    focusHeading(byId("baskets-title"), basketStage, stageScrollBehavior());
  }
});

function updateQuickForm() {
  byId("quick-all-label").textContent = stageResults.length ? "Все оставшиеся этапы" : "Все этапы";
  for (const [index, choice] of stageChoices.entries()) {
    const status = choice.parentElement.querySelector("small");
    choice.disabled = index < stageResults.length;
    if (choice.disabled) {
      choice.checked = stageResults[index];
      status.textContent = choice.checked ? "Без ошибок" : "С ошибками";
    } else {
      status.textContent = "";
    }
  }
  const available = stageChoices.filter(choice => !choice.disabled);
  const selected = available.filter(choice => choice.checked);
  quickAll.checked = selected.length === available.length;
  quickAll.indeterminate = selected.length > 0 && !quickAll.checked;
  quickApply.disabled = !selected.length && !available.some(choice => automaticStages.has(Number(choice.value)));
}

quickButton.addEventListener("click", () => {
  for (const choice of stageChoices) {
    choice.checked = automaticStages.has(Number(choice.value));
  }
  quickApply.textContent = setup.hidden ? "Применить" : "Начать раунд";
  updateQuickForm();
  quickDialog.showModal();
});

byId("quick-cancel").addEventListener("click", () => quickDialog.close());
quickForm.addEventListener("change", event => {
  if (event.target === quickAll) {
    for (const choice of stageChoices) {
      if (!choice.disabled) {
        choice.checked = quickAll.checked;
      }
    }
  }
  updateQuickForm();
});

quickForm.addEventListener("submit", event => {
  event.preventDefault();
  quickDialog.close();
  if (!setup.hidden) {
    roundNumber = 0;
    beginRound();
  }
  for (const choice of stageChoices.slice(stageResults.length)) {
    const stage = Number(choice.value);
    if (choice.checked) {
      automaticStages.add(stage);
    } else {
      automaticStages.delete(stage);
    }
  }

  // Keep the current sentences and any completed stages, even if a later stage is selected.
  const nextStage = stageResults.length + 1;
  if (!automaticStages.has(nextStage)) {
    return;
  }
  if (nextStage === 1) {
    selectedWords.clear();
    confirmedWords.clear();
    for (const token of errorWords()) {
      selectedWords.add(token.id);
    }
    selectionNumber.textContent = selectedWords.size;
    revealedCount = sentences.length;
    checkRound();
    showBaskets();
  } else if (nextStage === 2) {
    showBaskets();
  } else if (morphemeStage.hidden) {
    basketBoard.finish();
  } else {
    showMorphemes();
  }
});
