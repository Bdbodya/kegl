"use strict";

const basketLabels = {
  noun: "Существительное",
  adjective: "Прилагательное",
  verb: "Глагол",
  pronoun: "Местоимение",
  numeral: "Числительное",
  adverb: "Наречие",
  participle: "Причастие",
  gerund: "Деепричастие",
  preposition: "Предлог",
  conjunction: "Союз",
  particle: "Частица",
  interjection: "Междометие",
  state: "Категория состояния"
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

function sortingErrors(cards, assignments) {
  return cards.filter(card => !card.parts.includes(assignments.get(card.id)));
}

function createBasketBoard(root, continueRound) {
  const get = name => root.querySelector(`#grammar-${name}`);
  const grid = get("basket-grid");
  const pool = get("word-pool");
  const unsorted = get("unsorted");
  const instructions = get("sort-instructions");
  const empty = get("sort-empty");
  const progress = get("sort-progress");
  const returnWord = get("return-word");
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

  pool.dataset.dropTarget = "";
  const assignments = new Map();
  const nodes = new Map();
  let cards = [];
  let spelling = null;
  let active = null;
  let dragged = null;
  let visibleContext = null;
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

    button.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch") {
        showContext(card.id);
      }
    });
    button.addEventListener("pointerleave", () => {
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
      if (visibleContext === context && !button.matches(":hover")) {
        hideContext();
      }
    });
    return { item, button, context };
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
    const { button, context } = nodes.get(id);
    hideContext();
    context.hidden = false;
    const margin = 8;
    const anchor = button.getBoundingClientRect();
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
    returnWord.hidden = !assignments.has(active);
    for (const { button } of buckets.values()) {
      button.disabled = active === null;
    }
  }

  function updateProgress() {
    const remaining = cards.length - assignments.size;
    progress.textContent = cards.length ? `Распределено ${assignments.size} из ${cards.length}` : "";
    check.disabled = remaining > 0;
  }

  function moveCard(id, part) {
    const node = nodes.get(id);
    if (checked || !node) {
      return;
    }
    hideContext();
    if (part) {
      assignments.set(id, part);
      buckets.get(part).list.append(node.item);
    } else {
      assignments.delete(id);
      unsorted.append(node.item);
    }
    selectCard(null);
    updateProgress();
    node.button.focus({ preventScroll: true });
  }

  root.addEventListener("click", event => {
    const word = event.target.closest("button[data-sort-word]");
    const basket = event.target.closest("button[data-basket]");
    if (word) {
      const { sortWord } = word.dataset;
      if (!checked) {
        selectCard(active === sortWord ? null : sortWord);
      }
      if (event.pointerType === "touch" || window.matchMedia("(hover: none)").matches) {
        if (checked && visibleContext === nodes.get(sortWord).context) {
          hideContext();
        } else {
          showContext(sortWord);
        }
      }
    } else if (basket && active !== null) {
      moveCard(active, basket.dataset.basket);
    }
  });
  returnWord.addEventListener("click", () => moveCard(active, ""));

  root.addEventListener("dragstart", event => {
    const word = event.target.closest("button[data-sort-word]");
    if (!word || checked) {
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
    if (checked || assignments.size !== cards.length) {
      return;
    }
    checked = true;
    hideContext();
    selectCard(null);
    const errors = new Set(sortingErrors(cards, assignments).map(card => card.id));
    for (const card of cards) {
      const { item, button } = nodes.get(card.id);
      const incorrect = errors.has(card.id);
      button.draggable = false;
      button.removeAttribute("aria-pressed");
      item.classList.add(incorrect ? "grammar-baskets__wrong" : "grammar-baskets__right");
      const feedback = document.createElement("small");
      feedback.textContent = incorrect
        ? `Верно: ${card.parts.map(part => basketLabels[part].toLowerCase()).join(" или ")}`
        : "Верно";
      button.append(feedback);
    }
    passed = spelling.missed === 0 && spelling.extra === 0 && errors.size === 0;
    finalTitle.textContent = passed ? "Раунд пройден!" : "Итоги раунда";
    get("final-missed").textContent = spelling.missed;
    get("final-extra").textContent = spelling.extra;
    get("final-baskets").textContent = errors.size;
    finish.textContent = passed ? "Сыграть снова" : "Новый раунд";
    actions.hidden = true;
    instructions.hidden = true;
    finalScore.hidden = false;
    finalTitle.focus();
  });
  finish.addEventListener("click", () => continueRound(passed));

  return (selected, spellingScore) => {
    hideContext();
    cards = selected;
    spelling = spellingScore;
    checked = false;
    passed = false;
    dragged = null;
    assignments.clear();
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
    check.textContent = cards.length ? "Проверить корзины" : "К итогам";
    actions.hidden = false;
    finalScore.hidden = true;
  };
}
