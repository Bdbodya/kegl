"use strict";

const basketLabels = {
  noun: "Существительное",
  adjective: "Прилагательное",
  verb: "Глагол и его формы",
  pronoun: "Местоимение",
  numeral: "Числительное",
  adverb: "Наречие / категория состояния",
  preposition: "Предлог",
  conjunction: "Союз",
  particle: "Частица / междометие"
};

const groupedParts = {
  participle: "verb",
  gerund: "verb",
  state: "adverb",
  interjection: "particle"
};

function sortingCards(sentences, selectedWords) {
  return sentences.flatMap((sentence, number) => {
    const corrected = sentence.tokens.map(token => token.correct);
    return sentence.tokens.flatMap((token, index) => {
      if (!token.isWord || (!token.error && !selectedWords.has(token.id))) {
        return [];
      }
      return [{
        id: token.id,
        text: token.correct,
        countsForScore: Boolean(token.error),
        parts: token.part.split("/"),
        number: number + 1,
        before: corrected.slice(0, index).join(""),
        after: corrected.slice(index + 1).join("")
      }];
    });
  });
}

function basketPart(part) {
  return groupedParts[part] ?? part;
}

function matchesBasket(parts, basket) {
  return parts.some(part => basketPart(part) === basket);
}

function scoresByPart(wordResults, placed, failedAttempts) {
  const scores = new Map();
  for (const { id, part, result } of wordResults) {
    const assigned = placed.get(id);
    const category = assigned ?? basketPart(part.split("/", 1)[0]);
    if (!scores.has(category)) {
      scores.set(category, { found: 0, missed: 0, extra: 0, firstTry: 0, wrong: 0 });
    }
    const score = scores.get(category);
    const wrong = failedAttempts.get(id) ?? 0;
    score[result]++;
    score.wrong += wrong;
    if (assigned && wrong === 0) {
      score.firstTry++;
    }
  }
  return scores;
}

function createBasketBoard(root, recordStage, continueRound, setScore) {
  const get = name => root.querySelector(`#grammar-${name}`);
  const grid = get("basket-grid");
  const unsorted = get("unsorted");
  const instructions = get("sort-instructions");
  const empty = get("sort-empty");
  const progress = get("sort-progress");
  const actions = get("sort-actions");
  const check = get("check-baskets");
  const finalScore = get("final-score");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const buckets = new Map(Object.entries(basketLabels).map(([part, label]) => {
    const bucket = document.createElement("li");
    bucket.className = "grammar-baskets__bucket";
    bucket.dataset.dropTarget = part;
    const button = document.createElement("button");
    button.className = "grammar-baskets__basket-button";
    button.type = "button";
    button.dataset.basket = part;
    button.textContent = label;
    const list = document.createElement("ul");
    list.className = "grammar-baskets__words";
    list.setAttribute("aria-label", label);
    bucket.append(button, list);
    grid.append(bucket);
    return [part, { bucket, button, list, complete: false }];
  }));

  const placed = new Map();
  const failedAttempts = new Map();
  const nodes = new Map();
  let cards = [];
  let spelling = null;
  let active = null;
  let dragged = null;
  let visibleContext = null;
  let moving = null;
  let animation = null;
  let checked = false;
  let firstTry = 0;

  function makeCard(card) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grammar-baskets__word";
    button.dataset.sortWord = card.id;
    button.draggable = true;
    button.setAttribute("aria-pressed", "false");
    const word = document.createElement("strong");
    word.textContent = card.text;
    const context = document.createElement("span");
    context.className = "grammar-baskets__context";
    context.id = `grammar-context-${card.id}`;
    context.setAttribute("role", "tooltip");
    context.hidden = true;
    const mark = document.createElement("mark");
    mark.textContent = card.text;
    context.append(`${card.number}. ${card.before}`, mark, card.after);
    button.setAttribute("aria-describedby", context.id);
    button.append(word);
    item.append(button, context);

    word.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch") {
        showContext(card.id);
      }
    });
    word.addEventListener("pointerleave", () => {
      if (visibleContext === context && !button.matches(":focus-visible")) {
        hideContext();
      }
    });
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) {
        showContext(card.id);
      }
    });
    button.addEventListener("blur", () => {
      if (visibleContext === context && !word.matches(":hover")) {
        hideContext();
      }
    });
    return { item, button, word, context, parts: card.parts, countsForScore: card.countsForScore };
  }

  function hideContext() {
    if (visibleContext) {
      visibleContext.hidden = true;
      visibleContext = null;
    }
  }

  function showContext(id) {
    const { item, word, context } = nodes.get(id);
    if (dragged || moving === item) {
      return;
    }
    hideContext();
    context.hidden = false;
    const margin = 8;
    const anchor = word.getBoundingClientRect();
    const hint = context.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const left = Math.min(Math.max(margin, anchor.left), clientWidth - hint.width - margin);
    const above = anchor.top - hint.height - margin;
    const top = above >= 80
      ? above
      : Math.min(anchor.bottom + margin, clientHeight - hint.height - margin);
    context.style.left = `${left}px`;
    context.style.top = `${Math.max(margin, top)}px`;
    visibleContext = context;
  }

  window.addEventListener("scroll", hideContext, { capture: true, passive: true });
  window.addEventListener("resize", hideContext);
  root.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      hideContext();
    }
  });

  function selectCard(id) {
    nodes.get(active)?.button.setAttribute("aria-pressed", "false");
    active = id;
    nodes.get(active)?.button.setAttribute("aria-pressed", "true");
    for (const { button, complete } of buckets.values()) {
      button.disabled = active === null || complete;
    }
  }

  function updateProgress(message = "") {
    progress.textContent = cards.length ? `${message}Распределено ${placed.size} из ${cards.length}` : "";
    check.disabled = placed.size !== cards.length;
  }

  function updateCompletedBaskets() {
    const remaining = cards.filter(card => !placed.has(card.id));
    for (const [part, basket] of buckets) {
      const { bucket, button, list } = basket;
      basket.complete = list.childElementCount > 0 && !remaining.some(card => matchesBasket(card.parts, part));
      bucket.classList.toggle("grammar-baskets__bucket--complete", basket.complete);
      if (basket.complete) {
        button.disabled = true;
        button.setAttribute("aria-describedby", "grammar-basket-filled");
      } else {
        button.removeAttribute("aria-describedby");
      }
    }
  }

  function canMoveCard(id) {
    return !checked && moving === null && nodes.has(id) && !placed.has(id);
  }

  async function playMotion(element, frames, options) {
    const current = element.animate(frames, options);
    animation = current;
    await current.finished.catch(() => {});
    if (animation === current) {
      animation = null;
    }
  }

  async function slideCard(item, button, destination, duration, before = null) {
    const start = button.getBoundingClientRect();
    destination.insertBefore(item, before);
    if (reducedMotion.matches || root.hidden || !start.width || !button.animate) {
      return;
    }

    const end = button.getBoundingClientRect();
    const x = end.left - start.left;
    const y = end.top - start.top;
    if (!x && !y) {
      return;
    }

    // Animate a copy above the lists so scrollable baskets do not clip its path.
    const board = root.getBoundingClientRect();
    const flight = document.createElement("span");
    const label = button.firstElementChild.cloneNode(true);
    flight.className = `grammar-baskets__flight ${item.className}`;
    flight.setAttribute("aria-hidden", "true");
    flight.style.left = `${start.left - board.left}px`;
    flight.style.top = `${start.top - board.top}px`;
    label.className = button.className;
    flight.append(label);
    root.append(flight);
    button.classList.add("grammar-baskets__word--moving");
    try {
      await playMotion(flight, [
        { transform: "translate(0, 0)" },
        { transform: `translate(${x}px, ${y}px)` }
      ], { duration, easing: "cubic-bezier(.22, .75, .3, 1)", fill: "forwards" });
    } finally {
      flight.remove();
      button.classList.remove("grammar-baskets__word--moving");
    }
  }

  function markPlaced(id, part) {
    const { item, button } = nodes.get(id);
    placed.set(id, part);
    if (!failedAttempts.has(id) && nodes.get(id).countsForScore) firstTry++;
    item.classList.add("grammar-baskets__right");
    button.draggable = false;
    button.removeAttribute("aria-pressed");
  }

  function updateAfterPlacement() {
    updateCompletedBaskets();
    updateProgress("Верно. ");
    setScore(1, firstTry * 10);
    if (!root.hidden && placed.size === cards.length) {
      recordStage(failedAttempts.size === 0);
    }
  }

  async function moveCard(id, part) {
    const basket = buckets.get(part);
    if (!canMoveCard(id) || basket.complete) {
      return;
    }
    const { item, button, parts } = nodes.get(id);
    const nextItem = item.nextElementSibling;
    moving = item;
    hideContext();
    selectCard(null);
    button.draggable = false;
    button.disabled = true;
    await slideCard(item, button, basket.list, 220);
    if (moving !== item) {
      return;
    }

    if (matchesBasket(parts, part)) {
      markPlaced(id, part);
      updateAfterPlacement();
    } else {
      failedAttempts.set(id, (failedAttempts.get(id) ?? 0) + 1);
      item.classList.add("grammar-baskets__wrong");
      updateProgress("Попробуй другую корзину. ");
      if (reducedMotion.matches || !button.animate) {
        await new Promise(resolve => window.setTimeout(resolve, 210));
      } else {
        await playMotion(button, [
          { transform: "translateX(0)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(0)" }
        ], { duration: 210, easing: "ease-out" });
      }
      if (moving !== item) {
        return;
      }
      await slideCard(item, button, unsorted, 260, nextItem);
      if (moving !== item) {
        return;
      }
      item.classList.remove("grammar-baskets__wrong");
      button.draggable = true;
    }

    button.disabled = false;
    moving = null;
    if (!root.hidden) {
      button.focus({ preventScroll: placed.has(id) });
    }
  }

  root.addEventListener("click", event => {
    const word = event.target.closest("button[data-sort-word]");
    const basket = event.target.closest("button[data-basket]");
    if (word) {
      const { sortWord } = word.dataset;
      if (canMoveCard(sortWord)) {
        selectCard(active === sortWord ? null : sortWord);
      }
      if (event.pointerType === "touch" || window.matchMedia("(hover: none)").matches) {
        const node = nodes.get(sortWord);
        if (event.target !== node.word || visibleContext === node.context) {
          hideContext();
        } else {
          showContext(sortWord);
        }
      }
    } else if (basket && active !== null) {
      moveCard(active, basket.dataset.basket);
    }
  });
  root.addEventListener("dragstart", event => {
    const word = event.target.closest("button[data-sort-word]");
    if (!word || !canMoveCard(word.dataset.sortWord)) {
      event.preventDefault();
      return;
    }
    hideContext();
    dragged = word.dataset.sortWord;
    selectCard(dragged);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", word.querySelector("strong").textContent);
  });
  root.addEventListener("dragover", event => {
    const target = event.target.closest("[data-drop-target]");
    if (dragged && target) {
      event.preventDefault();
      event.dataTransfer.dropEffect = buckets.get(target.dataset.dropTarget).complete ? "none" : "move";
    }
  });
  root.addEventListener("drop", event => {
    const target = event.target.closest("[data-drop-target]");
    if (dragged && target) {
      event.preventDefault();
      moveCard(dragged, target.dataset.dropTarget);
      dragged = null;
    }
  });
  root.addEventListener("dragend", () => { dragged = null; });

  function renderRoundStats(wrongAttempts) {
    const totalErrors = spelling.found + spelling.missed;
    const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
    const average = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
    get("final-found-rate").textContent = totalErrors ? percent.format(spelling.found / totalErrors) : "—";
    get("final-found-detail").textContent = `${spelling.found} из ${totalErrors}`;
    get("final-extra-average").textContent = spelling.sentenceCount ? average.format(spelling.extra / spelling.sentenceCount) : "—";
    get("final-extra").textContent = `Всего ${spelling.extra}`;
    get("final-missed").textContent = spelling.missed;
    get("final-baskets").textContent = wrongAttempts;

    const scores = scoresByPart(spelling.wordResults, placed, failedAttempts);
    const rows = [];
    const headings = get("final-parts").closest("table").tHead.rows[0].cells;
    for (const [part, label] of Object.entries(basketLabels)) {
      const score = scores.get(part);
      if (!score) {
        continue;
      }
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = label;
      row.append(heading);
      for (const [index, value] of [score.found, score.firstTry, score.missed, score.extra, score.wrong].entries()) {
        const cell = document.createElement("td");
        cell.className = index < 2 ? "grammar-score__positive" : "grammar-score__negative";
        cell.dataset.label = headings[index + 1].textContent;
        cell.textContent = value;
        row.append(cell);
      }
      rows.push(row);
    }
    get("final-parts").replaceChildren(...rows);
  }

  function finish() {
    if (checked || placed.size !== cards.length) {
      return;
    }
    checked = true;
    hideContext();
    selectCard(null);
    const wrongAttempts = [...failedAttempts.values()].reduce((sum, count) => sum + count, 0);
    renderRoundStats(wrongAttempts);
    actions.hidden = true;
    instructions.hidden = true;
    finalScore.hidden = false;
    continueRound();
  }

  check.addEventListener("click", finish);

  function cancel() {
    hideContext();
    moving = null;
    animation?.cancel();
    animation = null;
    dragged = null;
    checked = true;
  }

  function open(selected, spellingScore, automatic) {
    cancel();
    cards = selected;
    spelling = spellingScore;
    checked = false;
    firstTry = 0;
    dragged = null;
    placed.clear();
    failedAttempts.clear();
    nodes.clear();
    unsorted.replaceChildren();
    for (const { list } of buckets.values()) {
      list.replaceChildren();
    }
    for (const card of cards) {
      const node = makeCard(card);
      nodes.set(card.id, node);
      if (automatic) {
        const part = basketPart(card.parts[0]);
        buckets.get(part).list.append(node.item);
        markPlaced(card.id, part);
      } else {
        unsorted.append(node.item);
      }
    }
    selectCard(null);
    empty.hidden = cards.length > 0;
    instructions.hidden = cards.length === 0;
    actions.hidden = false;
    finalScore.hidden = true;
    if (automatic) {
      updateAfterPlacement();
      finish();
    } else {
      updateProgress();
      updateCompletedBaskets();
    }
  }

  return { open, finish, cancel };
}
