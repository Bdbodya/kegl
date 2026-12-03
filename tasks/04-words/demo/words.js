"use strict";

const alphabet = new Intl.Collator(["ru", "en"]);
const sourceColors = ["#eadac0", "#e7d8ee", "#dce6cd", "#f0d7ce", "#d6e5ec", "#e8dfb8"];
const boardColors = ["#9b3429", "#6e459c", "#255e96", "#2c6a4d", "#8b471d", "#823755", "#3b626b", "#595a25"];

function parseWords(value) {
  const lowercase = [];
  const uppercase = [];
  const numbers = [];

  for (const word of value.split(/[-–—]/u).map(part => part.trim()).filter(Boolean)) {
    if (/^\d+$/.test(word)) {
      numbers.push({ word, number: BigInt(word) });
    } else if (/^\p{Lu}/u.test(word)) {
      uppercase.push(word);
    } else {
      lowercase.push(word);
    }
  }

  lowercase.sort(alphabet.compare);
  uppercase.sort(alphabet.compare);
  numbers.sort((a, b) => Number(a.number > b.number) - Number(a.number < b.number));

  return {
    ...Object.fromEntries(lowercase.map((word, index) => [`a${index + 1}`, word])),
    ...Object.fromEntries(uppercase.map((word, index) => [`b${index + 1}`, word])),
    ...Object.fromEntries(numbers.map(({ word }, index) => [`n${index + 1}`, word]))
  };
}

function randomColor(palette, excluded = []) {
  const available = palette.filter(color => !excluded.includes(color));
  const choices = available.length ? available : palette;
  return choices[Math.floor(Math.random() * choices.length)];
}

for (const lab of document.querySelectorAll(".word-lab")) {
  const form = lab.querySelector(".word-lab__form");
  const input = form.elements.words;
  const pool = lab.querySelector(".word-lab__pool");
  const board = lab.querySelector(".word-lab__board");
  const output = lab.querySelector(".word-lab__output");
  const status = lab.querySelector(".word-lab__status");
  const poolHint = pool.querySelector(".word-lab__empty");
  const boardHint = board.querySelector(".word-lab__empty");
  const outputHint = output.querySelector(".word-lab__empty");
  const inset = 8;
  const items = new Map();
  let sourceColor = "";
  let drag = null;
  let suppressedClick = null;

  function updateHints() {
    poolHint.hidden = Boolean(pool.querySelector(".word-lab__chip"));
    poolHint.textContent = items.size
      ? "Все элементы сейчас в поле 2."
      : "Овалы появятся после разбора строки.";
    boardHint.hidden = Boolean(board.querySelector(".word-lab__chip"));
  }

  function addToOutput(item) {
    const word = document.createElement("span");
    word.textContent = item.word;
    word.style.color = item.color;
    outputHint.hidden = true;
    output.append(word);
    output.scrollTop = output.scrollHeight;
  }

  function makeChip(key, word) {
    const button = document.createElement("button");
    const label = document.createElement("span");
    const text = document.createElement("span");
    button.type = "button";
    button.className = "word-lab__chip";
    button.title = `${key} ${word}`;
    button.draggable = false;
    label.textContent = key;
    text.textContent = word;
    button.append(label, text);
    button.style.setProperty("--chip-color", sourceColor);
    return button;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (drag) endDrag();
    for (const { button } of items.values()) button.remove();
    items.clear();
    output.replaceChildren(outputHint);
    outputHint.hidden = false;

    const entries = Object.entries(parseWords(input.value));
    sourceColor = randomColor(sourceColors, [sourceColor]);
    for (const [rank, [key, word]] of entries.entries()) {
      const button = makeChip(key, word);
      items.set(button, { word, rank, button, position: null, color: sourceColor });
      pool.append(button);
    }
    updateHints();
    status.textContent = entries.length
      ? `Элементов в строке: ${entries.length}.`
      : "Введите хотя бы одно слово или число.";
  });

  function availableSpace(button) {
    return {
      x: Math.max(0, board.clientWidth - button.offsetWidth - 2 * inset),
      y: Math.max(0, board.clientHeight - button.offsetHeight - 2 * inset)
    };
  }

  function drawPosition(item) {
    const space = availableSpace(item.button);
    item.button.style.left = `${inset + item.position.x * space.x}px`;
    item.button.style.top = `${inset + item.position.y * space.y}px`;
  }

  function placeAt(item, x, y) {
    const space = availableSpace(item.button);
    item.position = {
      x: space.x ? Math.max(0, Math.min(1, (x - inset) / space.x)) : 0,
      y: space.y ? Math.max(0, Math.min(1, (y - inset) / space.y)) : 0
    };
    drawPosition(item);
  }

  function freePosition(item) {
    const others = [...board.querySelectorAll(".word-lab__chip")].filter(button => button !== item.button);
    const space = availableSpace(item.button);
    const width = item.button.offsetWidth;
    const height = item.button.offsetHeight;

    for (let y = inset; y <= inset + space.y; y += height + 8) {
      for (let x = inset; x <= inset + space.x; x += 16) {
        const overlaps = others.some(button =>
          x < button.offsetLeft + button.offsetWidth + 4 &&
          x + width + 4 > button.offsetLeft &&
          y < button.offsetTop + button.offsetHeight + 4 &&
          y + height + 4 > button.offsetTop
        );
        if (!overlaps) return { x, y };
      }
    }

    return { x: inset + space.x / 2, y: inset + space.y / 2 };
  }

  function enterBoard(item) {
    const activeColors = [...items.values()].filter(entry => entry.position).map(entry => entry.color);
    item.color = randomColor(boardColors, activeColors);
    item.button.style.setProperty("--chip-color", item.color);
    item.button.style.setProperty("--chip-ink", "#fff");
    board.append(item.button);
    updateHints();
  }

  function returnToPool(item) {
    const next = [...items.values()].find(entry => entry.rank > item.rank && entry.button.parentElement === pool);
    item.position = null;
    item.color = sourceColor;
    item.button.style.removeProperty("left");
    item.button.style.removeProperty("top");
    item.button.style.removeProperty("--chip-ink");
    item.button.style.setProperty("--chip-color", item.color);
    pool.insertBefore(item.button, next?.button ?? null);
    updateHints();
  }

  function activateChip(item) {
    if (item.position) {
      addToOutput(item);
      return;
    }

    enterBoard(item);
    const { x, y } = freePosition(item);
    placeAt(item, x, y);
    item.button.focus({ preventScroll: true });
  }

  function dropTarget(x, y) {
    const hit = document.elementFromPoint(x, y);
    if (board.contains(hit)) return board;
    if (pool.contains(hit)) return pool;
    return null;
  }

  lab.addEventListener("pointerdown", event => {
    const item = items.get(event.target.closest(".word-lab__chip"));
    if (!item || drag || !event.isPrimary || event.button !== 0) return;
    const rect = item.button.getBoundingClientRect();
    suppressedClick = null;
    drag = {
      item,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      anchorX: (event.clientX - rect.left) / rect.width,
      anchorY: (event.clientY - rect.top) / rect.height,
      ghost: null
    };
  });

  document.addEventListener("pointermove", event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { item, startX, startY, anchorX, anchorY } = drag;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < 6) return;
      item.button.setPointerCapture(event.pointerId);
      drag.ghost = item.button.cloneNode(true);
      drag.ghost.classList.add("word-lab__ghost");
      drag.ghost.style.width = `${item.button.offsetWidth}px`;
      drag.ghost.style.left = "0";
      drag.ghost.style.top = "0";
      drag.ghost.tabIndex = -1;
      drag.ghost.setAttribute("aria-hidden", "true");
      document.body.append(drag.ghost);
      item.button.classList.add("is-dragging");
    }
    const x = event.clientX - anchorX * drag.ghost.offsetWidth;
    const y = event.clientY - anchorY * drag.ghost.offsetHeight;
    drag.ghost.style.transform = `translate(${x}px, ${y}px)`;
    const target = dropTarget(event.clientX, event.clientY);
    board.classList.toggle("is-target", target === board);
    pool.classList.toggle("is-target", target === pool && Boolean(item.position));
  });

  function endDrag() {
    const { item, ghost } = drag;
    drag = null;
    ghost?.remove();
    item.button.classList.remove("is-dragging");
    board.classList.remove("is-target");
    pool.classList.remove("is-target");
  }

  document.addEventListener("pointerup", event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { item, ghost, anchorX, anchorY } = drag;
    endDrag();
    if (!ghost) {
      if (event.pointerType === "touch" && item.button.contains(document.elementFromPoint(event.clientX, event.clientY))) {
        suppressedClick = item.button;
        activateChip(item);
      }
      return;
    }
    suppressedClick = item.button;
    const target = dropTarget(event.clientX, event.clientY);
    if (target === pool && item.position) {
      returnToPool(item);
      item.button.focus({ preventScroll: true });
    }
    if (target !== board) return;

    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const other = items.get(hit?.closest(".word-lab__chip"));
    if (item.position && other?.position && other !== item) {
      const { offsetLeft, offsetTop } = item.button;
      placeAt(item, other.button.offsetLeft, other.button.offsetTop);
      placeAt(other, offsetLeft, offsetTop);
    } else {
      if (!item.position) enterBoard(item);
      const rect = board.getBoundingClientRect();
      placeAt(item,
        event.clientX - rect.left - board.clientLeft - anchorX * item.button.offsetWidth,
        event.clientY - rect.top - board.clientTop - anchorY * item.button.offsetHeight
      );
    }
    board.append(item.button);
    item.button.focus({ preventScroll: true });
  });

  for (const type of ["pointercancel", "lostpointercapture"]) {
    lab.addEventListener(type, event => {
      if (drag?.pointerId === event.pointerId) endDrag();
    });
  }

  lab.addEventListener("click", event => {
    const item = items.get(event.target.closest(".word-lab__chip"));
    if (!item) return;
    if (item.button === suppressedClick && event.detail > 0) {
      suppressedClick = null;
      return;
    }
    activateChip(item);
  });

  const steps = {
    ArrowLeft: [-12, 0],
    ArrowRight: [12, 0],
    ArrowUp: [0, -12],
    ArrowDown: [0, 12]
  };

  board.addEventListener("keydown", event => {
    const item = items.get(event.target);
    if (!item?.position) return;
    if (event.key === "Delete") {
      event.preventDefault();
      returnToPool(item);
      item.button.focus();
    } else if (Object.hasOwn(steps, event.key)) {
      event.preventDefault();
      const [x, y] = steps[event.key];
      placeAt(item, item.button.offsetLeft + x, item.button.offsetTop + y);
    }
  });

  new ResizeObserver(() => {
    for (const item of items.values()) {
      if (item.position) drawPosition(item);
    }
  }).observe(board);
}
