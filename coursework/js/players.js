"use strict";

function formatTime(seconds) {
  const pad = n => String(n).padStart(2, "0");
  return pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);
}

// Only the current nickname belongs to a tab. Records belong to this browser.
function createPlayers(get, level, inProgress, goHome) {
  const playerKey = "kegl.grammar.player.v1";
  const ratingKey = "kegl.grammar.rating.v1";
  const login = get("login");
  const input = get("name");
  const error = get("name-error");
  const rating = get("rating");
  const filter = get("filter");
  const sort = get("sort");
  const warning = get("storage-status");
  const confirmDialog = get("confirm");
  let onAccept;
  let records = [];
  let storageAvailable = true;
  let player = "";

  function validName(value) {
    return typeof value === "string" && value.length <= 24 && value === value.trim()
      && /^[\p{L}\d][\p{L}\d _-]*$/u.test(value) && /\p{L}/u.test(value)
      && value.toLowerCase() !== "гость";
  }

  function validRecord(entry) {
    return entry && validName(entry.name) && Object.hasOwn(levels, entry.level)
      && Number.isSafeInteger(entry.points) && entry.points >= 0 && entry.points <= maxPoints(entry.level)
      && Number.isSafeInteger(entry.time) && entry.time >= 0;
  }

  function readRecords() {
    if (!storageAvailable) return;
    try {
      const data = JSON.parse(localStorage.getItem(ratingKey) || "[]");
      records = Array.isArray(data) ? data.filter(validRecord) : [];
    } catch (reason) {
      if (reason instanceof SyntaxError) {
        records = [];
      } else {
        storageAvailable = false;
      }
    }
  }

  function writeRecords() {
    if (!storageAvailable) return;
    try {
      if (records.length) {
        localStorage.setItem(ratingKey, JSON.stringify(records));
      } else {
        localStorage.removeItem(ratingKey);
      }
    } catch {
      storageAvailable = false;
    }
  }

  function changePlayer(name) {
    player = name;
    try {
      if (name) sessionStorage.setItem(playerKey, name);
      else sessionStorage.removeItem(playerKey);
    } catch {
      // The current page still supports a local player without Web Storage.
    }
    get("player").textContent = name || "Гость";
    get("who").textContent = name || "Гость";
    get("who").title = name || "Гость";
    get("identify").hidden = Boolean(name);
    get("logout").hidden = !name;
    get("login-open").textContent = name ? "Сменить игрока" : "Войти";
    get("player-hint").textContent = !name ? "Гостевые раунды не входят в рейтинг."
      : storageAvailable ? "В рейтинг идёт твой лучший результат на каждой сложности."
      : "Хранилище недоступно. Рейтинг сохранится только до закрытия страницы.";
  }

  function confirmAction(title, text, action, callback) {
    get("confirm-title").textContent = title;
    get("confirm-text").textContent = text;
    get("accept").textContent = action;
    onAccept = callback;
    confirmDialog.returnValue = "";
    confirmDialog.showModal();
  }

  confirmDialog.addEventListener("close", () => {
    if (confirmDialog.returnValue === "yes") onAccept();
    onAccept = null;
  });

  function byPoints(a, b) {
    return b.points - a.points || a.time - b.time;
  }

  function renderRecords() {
    readRecords();
    const compare = {
      points: byPoints,
      time: (a, b) => a.time - b.time || byPoints(a, b),
      name: (a, b) => a.name.localeCompare(b.name, "ru") || byPoints(a, b)
    };
    const filtered = records.filter(record => record.level === filter.value).sort(compare[sort.value]);
    const rows = filtered.map(({ name, points, time }, index) => {
      const row = document.createElement("tr");
      row.classList.toggle("is-player", name.toLowerCase() === player.toLowerCase());
      for (const value of [index + 1, name, points, formatTime(time)]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      return row;
    });
    get("records").replaceChildren(...rows);
    get("empty").hidden = rows.length > 0;
    get("clear").disabled = records.length === 0;
    warning.hidden = storageAvailable;
    warning.textContent = "Хранилище недоступно. Рейтинг действует только до закрытия страницы.";
  }

  function save(points, time) {
    if (!player) return "Гостевой раунд. Войди перед следующей игрой, чтобы попасть в рейтинг.";
    readRecords();
    const entry = { name: player, level: level(), time, points };
    const index = records.findIndex(r => r.level === entry.level && r.name.toLowerCase() === player.toLowerCase());
    if (index >= 0 && byPoints(entry, records[index]) >= 0) {
      return "В рейтинге остался твой лучший результат.";
    }
    if (index >= 0) records[index] = entry;
    else records.push(entry);
    writeRecords();
    return storageAvailable ? "Результат сохранён в рейтинге на этом устройстве."
      : "Хранилище недоступно. Результат виден только до закрытия страницы.";
  }

  get("login-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = input.value.trim().replace(/\s+/g, " ");
    if (!validName(name)) {
      error.textContent = name.toLowerCase() === "гость" ? "Имя «Гость» занято. Придумай своё имя."
        : !name ? "Введи имя игрока."
        : "В имени нужна хотя бы одна буква. Допустимы цифры, пробелы, дефис и подчёркивание. Начни с буквы или цифры.";
      error.hidden = false;
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    login.close();
    if (name.toLowerCase() !== player.toLowerCase()) {
      changePlayer(name);
      goHome();
    }
  });

  get("logout").addEventListener("click", () => {
    const logout = () => {
      changePlayer("");
      goHome();
    };
    if (inProgress()) confirmAction("Выйти из игры?", "Текущий раунд завершится без сохранения результата.", "Выйти", logout);
    else logout();
  });

  for (const button of document.querySelectorAll("[data-open]")) {
    button.addEventListener("click", () => {
      const dialog = get(button.dataset.open);
      if (dialog === login) {
        input.value = "";
        input.removeAttribute("aria-invalid");
        error.hidden = true;
        get("login-warning").hidden = !inProgress();
      } else if (dialog === rating) {
        filter.value = level();
        renderRecords();
      }
      dialog.showModal();
    });
  }
  for (const button of document.querySelectorAll("[data-close]")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
  filter.addEventListener("change", renderRecords);
  sort.addEventListener("change", renderRecords);
  get("clear").addEventListener("click", () => {
    confirmAction("Очистить рейтинг?", "Будут удалены результаты всех игроков на всех сложностях в этом браузере.", "Очистить", () => {
      records = [];
      writeRecords();
      renderRecords();
    });
  });
  window.addEventListener("storage", event => {
    if (rating.open && (event.key === ratingKey || event.key === null)) renderRecords();
  });

  readRecords();
  try {
    const stored = sessionStorage.getItem(playerKey);
    if (validName(stored)) player = stored;
  } catch {
    player = "";
  }
  changePlayer(player);
  return { save, confirmAction };
}
