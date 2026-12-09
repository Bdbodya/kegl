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
  return sentences.flatMap((sentence, number) => sentence.tokens.flatMap((token, index) => {
    if (!token.isWord || !selectedWords.has(token.id)) {
      return [];
    }
    return [{
      id: token.id,
      text: token.text,
      parts: token.part.split("/"),
      number: number + 1,
      before: sentence.tokens.slice(0, index).map(item => item.text).join(""),
      after: sentence.tokens.slice(index + 1).map(item => item.text).join("")
    }];
  }));
}

function matchesBasket(parts, basket) {
  return parts.some(part => (groupedParts[part] ?? part) === basket);
}

function createBasketBoard(root, continueRound) {
  const get = name => root.querySelector(`#grammar-${name}`);
  const grid = get("basket-grid");
  const unsorted = get("unsorted");
  const instructions = get("sort-instructions");
  const empty = get("sort-empty");
  const progress = get("sort-progress");
  const actions = get("sort-actions");
  const check = get("check-baskets");
  const finalScore = get("final-score");
  const finalTitle = get("final-title");
  const finish = get("finish-round");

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
    return [part, { button, list }];
  }));

  const placed = new Set();
  const nodes = new Map();
  let cards = [];
  let spelling = null;
  let active = null;
  let dragged = null;
  let visibleContext = null;
  let returnTimer = null;
  let wrongAttempts = 0;
  let checked = false;
  let passed = false;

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
    return { item, button, word, context, parts: card.parts };
  }

  function hideContext() {
    if (visibleContext) {
      visibleContext.hidden = true;
      visibleContext = null;
    }
  }

  function showContext(id) {
    if (dragged) {
      return;
    }
    const { word, context } = nodes.get(id);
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
    for (const { button } of buckets.values()) {
      button.disabled = active === null;
    }
  }

  function updateProgress(message = "") {
    progress.textContent = cards.length ? `${message}Распределено ${placed.size} из ${cards.length}` : "";
    check.disabled = placed.size !== cards.length;
  }

  function canMoveCard(id) {
    return !checked && returnTimer === null && nodes.has(id) && !placed.has(id);
  }

  function moveCard(id, part) {
    if (!canMoveCard(id)) {
      return;
    }
    const { item, button, parts } = nodes.get(id);
    hideContext();
    buckets.get(part).list.append(item);
    selectCard(null);
    button.draggable = false;
    if (matchesBasket(parts, part)) {
      placed.add(id);
      item.classList.add("grammar-baskets__right");
      button.removeAttribute("aria-pressed");
      updateProgress("Верно. ");
      button.focus({ preventScroll: true });
      return;
    }

    wrongAttempts++;
    item.classList.add("grammar-baskets__wrong");
    button.disabled = true;
    updateProgress("Попробуй другую корзину. ");
    returnTimer = window.setTimeout(() => {
      hideContext();
      item.classList.remove("grammar-baskets__wrong");
      unsorted.append(item);
      button.disabled = false;
      button.draggable = true;
      returnTimer = null;
      if (!root.hidden) {
        button.focus();
      }
    }, 550);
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
    if (dragged && event.target.closest("[data-drop-target]")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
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

  check.addEventListener("click", () => {
    if (checked || placed.size !== cards.length) {
      return;
    }
    checked = true;
    hideContext();
    selectCard(null);
    passed = spelling.missed === 0 && spelling.extra === 0 && wrongAttempts === 0;
    finalTitle.textContent = passed ? "Раунд пройден!" : "Итоги раунда";
    get("final-missed").textContent = spelling.missed;
    get("final-extra").textContent = spelling.extra;
    get("final-baskets").textContent = wrongAttempts;
    finish.textContent = passed ? "Сыграть снова" : "Новый раунд";
    actions.hidden = true;
    instructions.hidden = true;
    finalScore.hidden = false;
    finalTitle.focus();
  });
  finish.addEventListener("click", () => continueRound(passed));

  return (selected, spellingScore) => {
    hideContext();
    window.clearTimeout(returnTimer);
    returnTimer = null;
    wrongAttempts = 0;
    cards = selected;
    spelling = spellingScore;
    checked = false;
    passed = false;
    dragged = null;
    placed.clear();
    nodes.clear();
    unsorted.replaceChildren();
    for (const { list } of buckets.values()) {
      list.replaceChildren();
    }
    for (const card of cards) {
      const node = makeCard(card);
      nodes.set(card.id, node);
      unsorted.append(node.item);
    }
    selectCard(null);
    updateProgress();
    empty.hidden = cards.length > 0;
    instructions.hidden = cards.length === 0;
    actions.hidden = false;
    finalScore.hidden = true;
  };
}
