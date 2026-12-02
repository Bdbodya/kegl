
(function () {
  'use strict';

  console.log('quiz.js загружен');

  const stage = document.getElementById('stage');
  const counter = document.getElementById('counter');
  const progress = document.getElementById('progress');
  const endMessage = document.getElementById('end');
  const result = document.getElementById('result');
  const score = document.getElementById('score');
  const restartBtn = document.getElementById('restart');
  const restartAgainBtn = document.getElementById('restartAgain');

  if (typeof QUESTIONS === 'undefined') {
    console.warn('QUESTIONS не найден: questions.js должен подключаться ДО quiz.js');
    return;
  }
  if (!stage) {
    console.warn('На странице нет блока #stage — тест не запускается');
    return;
  }

  let deck = [];          
  let step = 0;          
  let correctCount = 0;
  let locked = false;     
  let finished = false;
  let openedCard = null;  
  let timers = [];
  let pickedIdx = [];     

  /* Перемешивание массива */
  function swapper(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /* Сколько верных ответов у вопроса: 1 обычно, 2 у вопроса про «охренел» */
  function needCount(item) {
    return item.answers.filter(function (a) { return a.correct; }).length;
  }

  function updateBar() {
    if (counter) {
      counter.textContent = finished
        ? 'Пройдено ' + deck.length + ' из ' + deck.length
        : 'Вопрос ' + (step + 1) + ' из ' + deck.length;
    }
    if (progress) progress.style.width = (step / deck.length * 100) + '%';
  }

  /* Запуск и перезапуск: порядок вопросов и ответов каждый раз новый */
  function start() {
    clearTimers();
    stage.innerHTML = '';
    deck = swapper(QUESTIONS).map(function (question) {
      return Object.assign({}, question, { answers: swapper(question.answers) });
    });

    console.log('QUESTIONS — исходный массив:', QUESTIONS);
    console.log('deck — массив этого запуска:', deck);
    window.deck = deck;

    step = 0;
    correctCount = 0;
    locked = false;
    finished = false;
    openedCard = null;
    pickedIdx = [];
    if (endMessage) endMessage.hidden = true;
    if (result) result.hidden = true;
    updateBar();
    showQuestion();
  }

  /* Новый блок вопроса добавляется в область теста */
  function showQuestion() {
    const item = deck[step];
    pickedIdx = [];

    const card = el('article', 'qcard qcard--active');
    card.dataset.index = step;

    const head = el('div', 'qcard__head');
    head.appendChild(el('span', 'qcard__num', 'Вопрос ' + (step + 1)));
    const right = el('span', 'qcard__right');
    right.appendChild(el('span', 'qcard__more', 'Правильный ответ →'));
    right.appendChild(el('span', 'qcard__mark'));
    head.appendChild(right);
    card.appendChild(head);

    card.appendChild(el('p', 'qcard__text', item.text));
    if (item.hint) card.appendChild(el('p', 'qcard__hint', item.hint));

    const body = el('div', 'qcard__body');
    const answers = el('div', 'qcard__answers');
    answers.dataset.count = item.answers.length;
    item.answers.forEach(function (option, index) {
      const button = el('button', 'ans', option.text);
      button.type = 'button';
      button.addEventListener('click', function () { answer(card, item, index, button); });
      answers.appendChild(button);
    });
    const note = el('p', 'qcard__note');
    note.hidden = true;
    body.appendChild(answers);
    body.appendChild(note);
    card.appendChild(body);

    card.addEventListener('click', function (event) {
      if (!finished) return;
      if (event.target.closest('.qcard__reveal')) return;
      toggleReview(card);
    });

    stage.appendChild(card);
    locked = false;
    updateBar();

    if (card.getBoundingClientRect().bottom > window.innerHeight) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /* Обработка выбора ответа */
  function answer(card, item, index, button) {
    if (locked || finished) return;

    const need = needCount(item);
    const buttons = Array.prototype.slice.call(card.querySelectorAll('.ans'));

  
    if (need > 1 && pickedIdx.length < need - 1) {
      pickedIdx.push(index);
      button.disabled = true;
      button.classList.add('ans--shake');
      later(function () {
        button.classList.remove('ans--shake');
        button.classList.add('ans--pick');
      }, 400);
      const hint = card.querySelector('.qcard__hint');
      if (hint) hint.textContent = 'Выбран 1 ответ из ' + need + ' — выберите второй из оставшихся.';
      return;
    }

    /* Вопрос решается: одиночный вопрос или второй клик в мульти-вопросе */
    locked = true;
    pickedIdx.push(index);
    const isCorrect = pickedIdx.length === need && pickedIdx.every(function (i) {
      return item.answers[i].correct;
    });

    buttons.forEach(function (b) { b.disabled = true; });
    button.classList.add('ans--shake');

    later(function () {
      button.classList.remove('ans--shake');
      button.classList.add('ans--pick');
    }, 400);

    /* маркер, подсветка и пояснение — только когда вопрос закрыт */
    later(function () {
      const mark = card.querySelector('.qcard__mark');
      mark.textContent = isCorrect ? '✓ Верно' : '✕ Неверно';
      mark.classList.add(isCorrect ? 'is-ok' : 'is-bad');

      if (isCorrect) {
        pickedIdx.forEach(function (i) { buttons[i].classList.add('ans--right'); });
        correctCount++;
      } else {
        item.answers.forEach(function (a, i) {
          if (a.correct) {
            buttons[i].classList.add('ans--truth');
          } else if (pickedIdx.indexOf(i) !== -1) {
            buttons[i].classList.add('ans--wrong');
          }
        });
      }

      const note = card.querySelector('.qcard__note');
      note.hidden = false;
      if (!isCorrect) {
        note.classList.add('qcard__note--bad');
        const rightAnswers = item.answers
          .filter(function (a) { return a.correct; })
          .map(function (a) { return a.text; })
          .join(' + ');
        note.appendChild(el('b', null, 'Правильный ответ: ' + rightAnswers + '. '));
      }
      note.appendChild(document.createTextNode(item.explain));
    }, 1200);

    /* через пару секунд блоки по очереди уезжают вниз */
    later(function () {
      const moving = isCorrect
        ? buttons.filter(function (b, i) { return pickedIdx.indexOf(i) === -1; })
        : buttons;
      moving.forEach(function (b, i) {
        b.style.transitionDelay = (i * 0.12) + 's';
        b.classList.add('ans--down');
      });
    }, 1900);

    /* выбранные верные блоки уезжают последними */
    if (isCorrect) {
      later(function () {
        pickedIdx.forEach(function (i) {
          buttons[i].style.transitionDelay = '0s';
          buttons[i].classList.add('ans--down');
        });
      }, 2600);
    }

    later(function () { closeCard(card, item); }, isCorrect ? 3250 : 3000);
  }

  /* Ответ уехал — вопрос превращается в компактную строку */
  function closeCard(card, item) {
    const body = card.querySelector('.qcard__body');
    body.style.maxHeight = body.offsetHeight + 'px';
    requestAnimationFrame(function () {
      body.classList.add('qcard__body--gone');
      body.style.maxHeight = '0px';
    });

    later(function () {
      body.remove();
      card.classList.remove('qcard--active');
      card.classList.add('qcard--done');
      const pickedText = pickedIdx
        .map(function (i) { return item.answers[i].text; })
        .join(' + ');
      card.appendChild(el('p', 'qcard__picked', 'Ваш ответ: ' + pickedText));
      step++;
      if (step < deck.length) {
        showQuestion();
      } else {
        finish();
      }
    }, 450);
  }

  /* Вопросы закончились: надпись, статистика, разбор по клику */
  function finish() {
    finished = true;
    locked = true;
    updateBar();
    if (endMessage) endMessage.hidden = false;
    const percent = Math.round(correctCount / deck.length * 100);
    if (score) {
      score.textContent = 'Правильных ответов: ' + correctCount + ' из ' + deck.length + ' (' + percent + '%)';
    }
    if (result) result.hidden = false;

    Array.prototype.forEach.call(stage.children, function (card) {
      card.classList.add('qcard--openable');
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-expanded', 'false');
      card.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggleReview(card);
        }
      });
    });
  }

 
  function toggleReview(card) {
    if (!finished) return;
    if (openedCard === card) { closeReview(); return; }
    closeReview();

    const item = deck[Number(card.dataset.index)];
    const rightAnswers = item.answers.filter(function (a) { return a.correct; });
    const box = el('div', 'qcard__reveal');
    box.appendChild(el('p', 'qcard__reveal-title', rightAnswers.length > 1 ? 'Правильные ответы' : 'Правильный ответ'));
    rightAnswers.forEach(function (a) { box.appendChild(el('div', 'ans ans--truth', a.text)); });
    box.appendChild(el('p', 'qcard__note', item.explain));

    card.appendChild(box);
    card.classList.add('qcard--open');
    card.setAttribute('aria-expanded', 'true');
    card.querySelector('.qcard__more').textContent = 'Скрыть ↑';
    openedCard = card;
  }

  function closeReview() {
    if (!openedCard) return;
    const box = openedCard.querySelector('.qcard__reveal');
    if (box) box.remove();
    openedCard.classList.remove('qcard--open');
    openedCard.setAttribute('aria-expanded', 'false');
    openedCard.querySelector('.qcard__more').textContent = 'Правильный ответ →';
    openedCard = null;
  }

  if (restartBtn) restartBtn.addEventListener('click', start);
  if (restartAgainBtn) restartAgainBtn.addEventListener('click', start);

  start();
})();