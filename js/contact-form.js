const contactForm = document.getElementById('contact-form');
const submitButton = contactForm.querySelector('button[type="submit"]');
const formStatus = contactForm.querySelector('[role="status"]');

contactForm.addEventListener('submit', (event) => {
  event.preventDefault();
  formStatus.textContent = 'Поля заполнены. Отправка появится после подключения сервера.';
});

contactForm.addEventListener('input', () => {
  formStatus.textContent = '';
});

submitButton.disabled = false;
