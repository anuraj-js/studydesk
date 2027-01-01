let currentDate = new Date();
currentDate.setDate(1);

let calendarEvents = { tasks: [], exams: [] };

function toYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getEventType(e) {
  return e.type === 'event' ? 'event' : 'exam';
}

function renderCalendar() {
  const grid = document.getElementById('calendarGrid');
  const monthYear = document.getElementById('calMonthYear');

  if (!grid) return;

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  monthYear.textContent = currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const today = new Date();
  const todayStr = toYMD(today);

  let html = '';

  for (let i = 0; i < firstDay; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const thisDate = new Date(year, month, d);
    const thisDateStr = toYMD(thisDate);

    const isToday = thisDateStr === todayStr;
    const todayClass = isToday ? 'today' : '';

    const dayTasks = calendarEvents.tasks.filter(t => t.date === thisDateStr);
    const dayEntries = calendarEvents.exams.filter(e => e.date === thisDateStr);

    const dots = [];
    if (dayTasks.length > 0)
      dots.push('dot-task');
    if (dayEntries.some(e => getEventType(e) === 'exam'))
      dots.push('dot-exam');
    if (dayEntries.some(e => getEventType(e) === 'event'))
      dots.push('dot-event');

    const eventClass = dots.length ? 'has-event' : '';
    const dotsHtml = dots.length
      ? `<span class="event-dots">${dots.map(c => `<span class="event-dot ${c}"></span>`).join('')}</span>`
      : '';

    html += `
      <div class="cal-day ${todayClass} ${eventClass}" data-date="${thisDateStr}">
        <span class="cal-date">${d}</span>
        ${dotsHtml}
      </div>
    `;
  }

  grid.innerHTML = html;

  grid.querySelectorAll('.cal-day:not(.empty)').forEach(dayEl => {
    dayEl.addEventListener('click', () => openDayModal(dayEl.dataset.date));
  });
}

function prevMonth() {
  currentDate.setDate(1);
  currentDate.setMonth(currentDate.getMonth() - 1);
  renderCalendar();
}

function nextMonth() {
  currentDate.setDate(1);
  currentDate.setMonth(currentDate.getMonth() + 1);
  renderCalendar();
}

function goToToday() {
  currentDate = new Date();
  currentDate.setDate(1);
  renderCalendar();
}

function openDayModal(dateStr) {
  const modal = document.getElementById('dayModal');
  const modalTitle = document.getElementById('dayModalTitle');
  const modalBody = document.getElementById('dayModalBody');

  if (!modal || !modalTitle || !modalBody) return;

  const dateObj = new Date(dateStr + 'T00:00:00');
  const formatted = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  modalTitle.textContent = formatted;

  const tasks = calendarEvents.tasks.filter(t => t.date === dateStr);
  const dayEntries = calendarEvents.exams.filter(e => e.date === dateStr);
  const exams = dayEntries.filter(e => getEventType(e) === 'exam');
  const events = dayEntries.filter(e => getEventType(e) === 'event');

  let html = '';

  if (!tasks.length && !exams.length && !events.length) {
    html = '<div class="empty-state">Nothing scheduled for this day.</div>';
  } else {
    if (exams.length) {
      html += `<h4 class="event-section-title" style="color:var(--dot-exam); margin-bottom:0.5rem;">Exams</h4>`;
      html += exams.map(e => `
        <div class="event-item">
          <i class="fa-solid fa-graduation-cap" style="color:var(--dot-exam);"></i>
          <div>
            <div style="font-weight:600;">${esc(e.subject)}</div>
            <div style="font-size:0.75rem; color:var(--text-muted);">${esc(e.name || '')}</div>
          </div>
        </div>
      `).join('');
    }

    if (events.length) {
      const gap = html ? ' margin-top:1rem;' : '';
      html += `<h4 class="event-section-title" style="color:var(--dot-event); margin-bottom:0.5rem;${gap}">Events</h4>`;
      html += events.map(e => `
        <div class="event-item">
          <i class="fa-solid fa-flag" style="color:var(--dot-event);"></i>
          <div>
            <div style="font-weight:600;">${esc(e.subject)}</div>
          </div>
        </div>
      `).join('');
    }

    if (tasks.length) {
      html += `<h4 class="event-section-title" style="color:var(--dot-task); margin-bottom:0.5rem; margin-top:1rem;">Tasks</h4>`;
      html += tasks.map(t => `
        <div class="event-item ${t.completed ? 'completed' : ''}">
          <i class="fa-solid fa-list-check" style="color:var(--dot-task);"></i>
          <div>
            <div style="font-weight:600;">${esc(t.title)}</div>
            <div style="font-size:0.75rem; color:var(--text-muted);">Priority: ${esc(t.priority)}</div>
          </div>
        </div>
      `).join('');
    }
  }

  modalBody.innerHTML = html;
  modal.style.display = 'flex';
}

function closeDayModal() {
  const modal = document.getElementById('dayModal');
  if (modal) modal.style.display = 'none';
}

window.initCalendar = function(eventsData) {
  calendarEvents = eventsData || { tasks: [], exams: [] };

  const prevBtn = document.getElementById('prevMonth');
  const nextBtn = document.getElementById('nextMonth');
  const todayBtn = document.getElementById('todayBtn');
  const modalClose = document.getElementById('dayModalClose');

  if (prevBtn && !prevBtn.dataset.bound) {
    prevBtn.addEventListener('click', prevMonth);
    prevBtn.dataset.bound = '1';
  }
  if (nextBtn && !nextBtn.dataset.bound) {
    nextBtn.addEventListener('click', nextMonth);
    nextBtn.dataset.bound = '1';
  }
  if (todayBtn && !todayBtn.dataset.bound) {
    todayBtn.addEventListener('click', goToToday);
    todayBtn.dataset.bound = '1';
  }
  if (modalClose && !modalClose.dataset.bound) {
    modalClose.addEventListener('click', closeDayModal);
    modalClose.dataset.bound = '1';
  }

  const modalOverlay = document.getElementById('dayModal');
  if (modalOverlay && !modalOverlay.dataset.bound) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeDayModal();
    });
    modalOverlay.dataset.bound = '1';
  }

  renderCalendar();
};