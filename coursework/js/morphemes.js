"use strict";

const morphemeShortcuts = { prefix: "Q", root: "W", suffix: "E" };

function makeMorphemeSymbol(part) {
  const symbol = document.createElement("span");
  symbol.className = `grammar-morphemes__symbol grammar-morphemes__symbol--${part}`;
  symbol.setAttribute("aria-hidden", "true");
  return symbol;
}

function createMorphemeQuiz(root, recordStage, continueRound, setScore) {
  const get = name => root.querySelector(`#grammar-morpheme-${name}`);
  const choices = get("choices");
  const play = get("play");
  const word = get("word");
  const progress = get("progress");
  const feedback = get("feedback");
  const results = get("results");
  const resultsTitle = get("results-title");
  const finish = get("finish");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const labels = Object.entries(morphemeLabels);
  const shortcuts = new Map(labels.map(([part]) => [morphemeShortcuts[part].toLowerCase(), part]));
  const buttons = new Map(labels.map(([part, label]) => {
    const button = document.createElement("button");
    button.className = "grammar-morphemes__choice";
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-keyshortcuts", morphemeShortcuts[part]);
    button.append(makeMorphemeSymbol(part));
    button.addEventListener("click", () => answer(part));
    choices.append(button);
    return [part, button];
  }));
  const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
  let words = [];
  let index = 0;
  let correctCount = 0;
  let byPart = new Map();
  let passed = false;
  let answerTimer = null;
  let wordMotion = null;
  const firstWordObserver = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio < .75) {
      return;
    }
    firstWordObserver.unobserve(word);
    if (!root.hidden && wordMotion?.playState === "paused") {
      wordMotion.play();
    }
  }, { threshold: .75 });

  function animateWord(entering) {
    wordMotion?.cancel();
    wordMotion = null;
    if (reducedMotion.matches || !word.animate) {
      return null;
    }

    const edge = {
      opacity: .38,
      transform: `translateX(${entering ? "-" : ""}1.6rem) scale(.88)`
    };
    const center = { opacity: 1, transform: "translateX(0) scale(1)" };
    wordMotion = word.animate(entering ? [edge, center] : [center, edge], {
      duration: 280,
      easing: entering ? "ease-out" : "ease-in",
      fill: entering ? "none" : "forwards"
    });
    return wordMotion;
  }

  function showWord() {
    word.textContent = words[index].text;
    word.removeAttribute("data-answer");
    progress.textContent = `Слово ${index + 1} из ${words.length}`;
    feedback.textContent = "";
    feedback.removeAttribute("data-answer");
    for (const button of buttons.values()) {
      button.removeAttribute("data-answer");
      button.removeAttribute("aria-disabled");
    }
    const entrance = animateWord(true);
    if (index === 0 && entrance) {
      entrance.pause();
      entrance.currentTime = 0;
      firstWordObserver.observe(word);
    }
  }

  function showResults() {
    passed = recordStage(correctCount === words.length) === 3;
    resultsTitle.textContent = passed ? "Раунд пройден!" : "Итоги разбора слов";
    get("rate").textContent = words.length ? percent.format(correctCount / words.length) : "—";
    get("count").textContent = `${correctCount} из ${words.length}`;
    get("wrong").textContent = words.length - correctCount;
    get("parts").replaceChildren(...labels.map(([part, label]) => {
      const { correct, wrong } = byPart.get(part);
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      const rightCell = document.createElement("td");
      const wrongCell = document.createElement("td");
      heading.scope = "row";
      heading.textContent = label;
      rightCell.className = "grammar-score__positive";
      rightCell.textContent = correct;
      wrongCell.className = "grammar-score__negative";
      wrongCell.textContent = wrong;
      row.append(heading, rightCell, wrongCell);
      return row;
    }));
    finish.textContent = passed ? "Сыграть снова" : "Новый раунд";
    play.hidden = true;
    results.hidden = false;
    resultsTitle.focus({ preventScroll: true });
    results.scrollIntoView({ block: "start" });
  }

  function scoreAnswer(part, correct) {
    const outcome = correct ? "correct" : "wrong";
    if (correct) {
      correctCount++;
      setScore(2, correctCount * 10);
    }
    byPart.get(part)[outcome]++;
    return outcome;
  }

  function answer(guess) {
    if (root.hidden || play.hidden || answerTimer !== null) {
      return;
    }
    const current = words[index];
    const { part, before, mistake, after } = current.morpheme;
    const correct = guess === part;
    const outcome = scoreAnswer(part, correct);
    for (const button of buttons.values()) {
      button.setAttribute("aria-disabled", "true");
    }
    buttons.get(guess).dataset.answer = outcome;

    const highlight = document.createElement("span");
    highlight.className = "grammar-morphemes__marked";
    highlight.append(makeMorphemeSymbol(part), mistake);
    word.dataset.answer = outcome;
    word.replaceChildren(before, highlight, after);
    feedback.dataset.answer = outcome;
    feedback.textContent = `${correct ? "Верно" : "Правильный ответ"} — ${morphemeLabels[part].toLowerCase()}. Правильное написание — «${current.correct}».`;

    answerTimer = window.setTimeout(async () => {
      if (!root.hidden) {
        const exit = animateWord(false);
        if (exit) {
          await exit.finished.catch(() => {});
          if (wordMotion !== exit) {
            return;
          }
        }
      }
      answerTimer = null;
      if (root.hidden) {
        return;
      }
      index++;
      if (index === words.length) {
        showResults();
      } else {
        showWord();
      }
    }, correct ? 1050 : 1550);
  }

  document.addEventListener("keydown", event => {
    if (root.hidden || play.hidden || event.defaultPrevented || event.repeat || event.isComposing
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const active = document.activeElement;
    if (active !== document.body && !root.contains(active)) {
      return;
    }
    const key = event.code.startsWith("Key") ? event.code.slice(3) : event.key;
    const part = shortcuts.get(key.toLowerCase());
    if (part) {
      event.preventDefault();
      answer(part);
    }
  });

  finish.addEventListener("click", () => continueRound(passed));
  function cancel() {
    window.clearTimeout(answerTimer);
    answerTimer = null;
    firstWordObserver.unobserve(word);
    wordMotion?.cancel();
    wordMotion = null;
  }

  function open(roundWords, automatic) {
    cancel();
    words = roundWords;
    index = 0;
    correctCount = 0;
    byPart = new Map(labels.map(([part]) => [part, { correct: 0, wrong: 0 }]));
    if (automatic) {
      for (const { morpheme } of words) {
        scoreAnswer(morpheme.part, true);
      }
      showResults();
    } else {
      results.hidden = true;
      play.hidden = false;
      showWord();
    }
  }
  return { open, cancel };
}
