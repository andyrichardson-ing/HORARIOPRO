const STORAGE_KEY = 'horario-items-v5';
const SETTINGS_KEY = 'horario-settings-v1';
const DAY_ORDER = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const taskForm = document.querySelector('#taskForm');
const taskList = document.querySelector('#taskList');
const emptyState = document.querySelector('#emptyState');
const clearAllBtn = document.querySelector('#clearAll');
const template = document.querySelector('#taskTemplate');
const installBtn = document.querySelector('#installBtn');
const noteDialog = document.querySelector('#noteDialog');
const createDialog = document.querySelector('#createDialog');
const openCreateDialogBtn = document.querySelector('#openCreateDialog');
const dialogTitle = document.querySelector('#dialogTitle');
const dialogNotes = document.querySelector('#dialogNotes');
const dialogColor = document.querySelector('#dialogColor');
const saveNoteBtn = document.querySelector('#saveNoteBtn');
const deleteTaskBtn = document.querySelector('#deleteTaskBtn');
const notiToggleBtn = document.querySelector('#notiToggle');
const currentDayEl = document.querySelector('#currentDay');
const kindSelect = document.querySelector('#kind');
const titleLabel = document.querySelector('#titleLabel');
const titleInput = document.querySelector('#title');
const horarioFields = document.querySelector('#horarioFields');
const actividadFields = document.querySelector('#actividadFields');
const pendingHint = document.querySelector('#pendingHint');
const dayInput = document.querySelector('#day');
const startTimeInput = document.querySelector('#startTime');
const endTimeInput = document.querySelector('#endTime');
const dateInput = document.querySelector('#date');
const timeOnceInput = document.querySelector('#timeOnce');
const cancelCreateBtn = document.querySelector('.js-cancel-create');
const cancelEditBtn = document.querySelector('.js-cancel-edit');
const filterChips = document.querySelectorAll('.filter-chip');

let items = loadItems();
let settings = loadSettings();
let deferredPrompt = null;
let selectedId = null;

render();
setupPwa();
setupReminders();
setupCreateFormMode();

function openDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

function loadItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return parsed.map((item) => ({
      ...item,
      notes: item.notes ?? '',
      scheduleType: item.scheduleType ?? (item.kind === 'Horario' ? 'weekly' : item.kind === 'Pendiente' ? 'pending' : 'once'),
      done: Boolean(item.done),
      doneWeek: item.doneWeek ?? '',
    }));
  } catch {
    return [];
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return { reminderMinutes: Number(parsed.reminderMinutes || 15), delivered: parsed.delivered || {}, notificationsEnabled: Boolean(parsed.notificationsEnabled), activeFilter: parsed.activeFilter || 'hoy' };
  } catch {
    return { reminderMinutes: 15, delivered: {}, notificationsEnabled: false, activeFilter: 'hoy' };
  }
}

function persistItems() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function persistSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function isWeekly(item) {
  return item.scheduleType === 'weekly';
}

function isPending(item) {
  return item.scheduleType === 'pending';
}

function getCurrentDayName(date = new Date()) {
  return DAY_ORDER[(date.getDay() + 6) % 7];
}

function sameDate(date, ymd) {
  if (!ymd) return false;
  return date.toISOString().slice(0, 10) === ymd;
}

function isPendingStatus(item) {
  return !isDone(item);
}


function weekToken(date) {
  const start = new Date(date);
  const day = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - day);
  start.setHours(0, 0, 0, 0);
  return start.toISOString().slice(0, 10);
}

function isDone(item) {
  if (isWeekly(item)) return item.doneWeek === weekToken(new Date());
  return Boolean(item.done);
}

function computeNextDate(item, from = new Date()) {
  if (isPending(item)) return new Date(item.createdAt || Date.now());

  if (isWeekly(item)) {
    const [hours, minutes] = (item.startTime || '00:00').split(':').map(Number);
    const nowDay = (from.getDay() + 6) % 7;
    const targetDay = DAY_ORDER.indexOf(item.day);
    if (targetDay < 0) return null;

    let diff = targetDay - nowDay;
    if (diff < 0) diff += 7;

    const date = new Date(from);
    date.setDate(from.getDate() + diff);
    date.setHours(hours, minutes, 0, 0);
    if (date <= from) date.setDate(date.getDate() + 7);
    return date;
  }

  if (!item.date || !item.time) return null;
  return new Date(`${item.date}T${item.time}:00`);
}

function sortChronologically() {
  const now = new Date();
  items.sort((a, b) => {
    const ap = isPending(a) ? 0 : 1;
    const bp = isPending(b) ? 0 : 1;
    if (ap !== bp) return ap - bp;

    const ad = computeNextDate(a, now);
    const bd = computeNextDate(b, now);
    const at = ad ? ad.getTime() : Number.MAX_SAFE_INTEGER;
    const bt = bd ? bd.getTime() : Number.MAX_SAFE_INTEGER;
    return at - bt;
  });
}

function saveItem(formData) {
  const kind = formData.get('kind').toString();

  if (kind === 'Horario') {
    const startTime = formData.get('startTime').toString();
    const endTime = formData.get('endTime').toString();
    if (endTime <= startTime) {
      window.alert('La hora de fin debe ser mayor a la hora de inicio.');
      return;
    }

    items.push({
      id: crypto.randomUUID(),
      title: formData.get('title').toString().trim(),
      kind,
      scheduleType: 'weekly',
      day: formData.get('day').toString(),
      startTime,
      endTime,
      notes: '',
      color: formData.get('color').toString(),
      done: false,
      doneWeek: '',
      createdAt: Date.now(),
    });
  } else if (kind === 'Actividad') {
    items.push({
      id: crypto.randomUUID(),
      title: formData.get('title').toString().trim(),
      kind,
      scheduleType: 'once',
      date: formData.get('date').toString(),
      time: formData.get('timeOnce').toString(),
      notes: '',
      color: formData.get('color').toString(),
      done: false,
      doneWeek: '',
      createdAt: Date.now(),
    });
  } else {
    items.push({
      id: crypto.randomUUID(),
      title: formData.get('title').toString().trim(),
      kind: 'Pendiente',
      scheduleType: 'pending',
      notes: '',
      color: formData.get('color').toString(),
      done: false,
      doneWeek: '',
      createdAt: Date.now(),
    });
  }

  sortChronologically();
  persistItems();
  render();
}

function removeItem(id) {
  items = items.filter((item) => item.id !== id);
  persistItems();
  render();
}

function toggleDone(id, checked) {
  const target = items.find((item) => item.id === id);
  if (!target) return;

  if (isWeekly(target)) target.doneWeek = checked ? weekToken(new Date()) : '';
  else target.done = checked;

  persistItems();
  render();
}

function clearAll() {
  if (!items.length) return;
  if (!window.confirm('¿Seguro que quieres borrar todos tus elementos?')) return;
  items = [];
  settings.delivered = {};
  persistItems();
  persistSettings();
  render();
}

function openEditor(id) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;

  selectedId = id;
  dialogTitle.textContent = `Editar: ${item.title}`;
  dialogNotes.value = item.notes || '';
  dialogColor.value = item.color || '#2563eb';
  openDialog(noteDialog);
}

function saveEditorChanges() {
  if (!selectedId) return;
  const target = items.find((item) => item.id === selectedId);
  if (!target) return;

  target.notes = dialogNotes.value.trim();
  target.color = dialogColor.value;
  persistItems();
  render();
  closeDialog(noteDialog);
  selectedId = null;
}

function bindOpenEditor(node, id) {
  node.addEventListener('click', () => openEditor(id));
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openEditor(id);
    }
  });
}

function formatMeta(item) {
  if (isPending(item)) return 'Pendiente inmediato';
  if (isWeekly(item)) return `${item.day} • ${item.startTime} - ${item.endTime}`;
  return `${item.date} • ${item.time}`;
}

function updateNotificationStatus() {
  if (!notiToggleBtn) return;

  if (!('Notification' in window)) {
    notiToggleBtn.textContent = 'Noti 🚫';
    notiToggleBtn.disabled = true;
    return;
  }

  if (Notification.permission === 'denied') {
    notiToggleBtn.textContent = 'Noti 🚫';
    notiToggleBtn.disabled = true;
    return;
  }

  if (Notification.permission === 'granted' && settings.notificationsEnabled) {
    notiToggleBtn.textContent = 'Noti 🔔';
    notiToggleBtn.disabled = false;
    return;
  }

  notiToggleBtn.textContent = 'Noti 🔕';
  notiToggleBtn.disabled = false;
}


function getVisibleItems() {
  const today = new Date();
  const todayName = getCurrentDayName(today);

  if (settings.activeFilter === 'todos') {
    return items;
  }

  if (settings.activeFilter === 'pendientes') {
    return items.filter((item) => isPendingStatus(item));
  }

  if (settings.activeFilter === 'completados') {
    return items.filter((item) => isDone(item));
  }

  return items.filter((item) => {
    if (isPending(item)) return true;
    if (isWeekly(item)) return item.day === todayName;
    return sameDate(today, item.date);
  });
}

function updateFilterUI() {
  filterChips.forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.filter === settings.activeFilter);
  });
}


function render() {
  taskList.innerHTML = '';
  sortChronologically();

  const today = getCurrentDayName();
  if (currentDayEl) currentDayEl.textContent = `Hoy: ${today}`;

  const visibleItems = getVisibleItems();

  for (const item of visibleItems) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.querySelector('.color-dot').style.background = item.color;
    node.querySelector('.kind').textContent = item.kind;
    node.querySelector('h3').textContent = item.title;
    node.querySelector('.meta').textContent = formatMeta(item);
    node.querySelector('.notes').textContent = item.notes || 'Sin nota. Toca para agregar una.';

    const check = node.querySelector('.done-toggle');
    const done = isDone(item);
    check.checked = done;
    if (done) node.classList.add('completed');

    check.addEventListener('click', (event) => event.stopPropagation());
    check.addEventListener('change', (event) => {
      event.stopPropagation();
      toggleDone(item.id, event.target.checked);
    });

    bindOpenEditor(node, item.id);
    taskList.append(node);
  }

  emptyState.hidden = visibleItems.length > 0;
  updateNotificationStatus();
  updateFilterUI();
}



async function tryRegisterPushSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.pushManager.getSubscription();
    return true;
  } catch {
    return false;
  }
}

async function sendNotification(title, body) {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' });
      return;
    }
  } catch {
    // fallback below
  }

  new Notification(title, { body, icon: '/icons/icon-192.png' });
}

async function maybeNotifyUpcoming() {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !settings.notificationsEnabled || !items.length) return;

  const now = new Date();
  const windowMs = settings.reminderMinutes * 60 * 1000;

  for (const item of items) {
    if (isPending(item)) continue;

    const when = computeNextDate(item, now);
    if (!when) continue;

    const timeLeft = when.getTime() - now.getTime();
    if (timeLeft <= 0 || timeLeft > windowMs) continue;

    const baseToken = isWeekly(item) ? weekToken(when) : when.toISOString().slice(0, 16);
    const key = `${item.id}:${baseToken}:${settings.reminderMinutes}`;
    if (settings.delivered[key]) continue;

    await sendNotification(`⏰ ${item.title} en ${Math.ceil(timeLeft / 60000)} min`, formatMeta(item));

    settings.delivered[key] = Date.now();
    persistSettings();
  }
}


function setupReminders() {
  if (!notiToggleBtn) return;

  notiToggleBtn.addEventListener('click', async () => {
    if (!('Notification' in window)) return;

    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        updateNotificationStatus();
        return;
      }
    }

    if (Notification.permission !== 'granted') {
      updateNotificationStatus();
      return;
    }

    settings.notificationsEnabled = !settings.notificationsEnabled;
    persistSettings();
    if (settings.notificationsEnabled) { await tryRegisterPushSubscription(); await maybeNotifyUpcoming(); }
    updateNotificationStatus();
  });

  maybeNotifyUpcoming();
  setInterval(maybeNotifyUpcoming, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') maybeNotifyUpcoming();
  });
  updateNotificationStatus();
  updateFilterUI();
}


function setCreateMode() {
  const kind = kindSelect.value;
  const isHorario = kind === 'Horario';
  const isActividad = kind === 'Actividad';
  const isPendiente = kind === 'Pendiente';

  horarioFields.hidden = !isHorario;
  actividadFields.hidden = !isActividad;
  pendingHint.hidden = !isPendiente;

  dayInput.required = isHorario;
  startTimeInput.required = isHorario;
  endTimeInput.required = isHorario;

  dateInput.required = isActividad;
  timeOnceInput.required = isActividad;

  if (isHorario) {
    titleLabel.textContent = 'Nombre del curso';
    titleInput.placeholder = 'Ej: Matemáticas';
  } else if (isActividad) {
    titleLabel.textContent = 'Nombre de la actividad';
    titleInput.placeholder = 'Ej: Exposición de ciencias';
  } else {
    titleLabel.textContent = 'Nombre del pendiente';
    titleInput.placeholder = 'Ej: Comprar material';
  }
}

function setupCreateFormMode() {
  kindSelect.addEventListener('change', setCreateMode);
  setCreateMode();
}


filterChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    settings.activeFilter = chip.dataset.filter;
    persistSettings();
    render();
  });
});

openCreateDialogBtn.addEventListener('click', () => openDialog(createDialog));

taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(taskForm);
  saveItem(formData);
  taskForm.reset();
  taskForm.color.value = '#2563eb';
  kindSelect.value = 'Horario';
  setCreateMode();
  closeDialog(createDialog);
});

cancelCreateBtn.addEventListener('click', () => closeDialog(createDialog));
cancelEditBtn.addEventListener('click', () => {
  closeDialog(noteDialog);
  selectedId = null;
});

clearAllBtn.addEventListener('click', clearAll);
saveNoteBtn.addEventListener('click', saveEditorChanges);
deleteTaskBtn.addEventListener('click', () => {
  if (!selectedId) return;
  removeItem(selectedId);
  closeDialog(noteDialog);
  selectedId = null;
});
noteDialog.addEventListener('close', () => {
  selectedId = null;
});

function setupPwa() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
}