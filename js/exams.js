let allExams = [];
let searchQuery = '';
let activeFilter = 'all';

// All type-specific wording and icons live here
const TYPE_TEXT = {
  exam: {
    label: 'Exam',
    icon: 'fa-graduation-cap',
    ended: 'Exam time has ended.',
    pastError: 'Exam date and time cannot be in the past.',
    created: 'Exam created.',
    updated: 'Exam updated.',
    deleted: 'Exam deleted.',
    deleteTitle: 'Delete Exam',
    deleteMessage: 'Delete this exam and all its topics?',
    editTitle: 'Edit Exam',
    subjectLabel: 'Subject',
    subjectPlaceholder: 'e.g. Physics, Chemistry, Mathematics',
    dateLabel: 'Exam date',
    timeLabel: 'Exam time',
    submitText: 'Create exam plan',
    confirmTitle: 'Create Exam?',
    confirmButton: 'Create Exam'
  },
  event: {
    label: 'Event',
    icon: 'fa-flag',
    ended: 'Event time has ended.',
    pastError: 'Event date and time cannot be in the past.',
    created: 'Event created.',
    updated: 'Event updated.',
    deleted: 'Event deleted.',
    deleteTitle: 'Delete Event',
    deleteMessage: 'Delete this event and all its topics?',
    editTitle: 'Edit Event',
    subjectLabel: 'Event title',
    subjectPlaceholder: 'e.g. Interview, Trip to Pokhara',
    dateLabel: 'Event date',
    timeLabel: 'Event time',
    submitText: 'Create event',
    confirmTitle: 'Create Event?',
    confirmButton: 'Create Event'
  }
};

const EMPTY_TEXT = {
  all:   { none: 'No exams or events added yet', search: 'No exams or events match your search' },
  exam:  { none: 'No exams added yet',            search: 'No exams match your search' },
  event: { none: 'No events added yet',           search: 'No events match your search' }
};

function setActiveFilter(filter) {
  activeFilter = filter;
  document.querySelectorAll('.filter-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.filter === filter);
  });
}

function getExamType(exam) {
  return exam.type === 'event' ? 'event' : 'exam';
}

function isTopicsEnabled(exam) {
  return exam.topics_enabled === true || exam.topics_enabled === 1 || exam.topics_enabled === '1';
}

// ── Countdown helpers ──
function getCountdown(dateStr, timeStr, type = 'exam') {
  const now = new Date();
  const examEnd = new Date(dateStr + 'T' + (timeStr || '23:59'));
  const diff = examEnd - now;

  if (diff <= 0) return { text: TYPE_TEXT[type].ended, cls: 'past' };

  const totalSecs = Math.floor(diff / 1000);
  const days  = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const mins  = Math.floor((totalSecs % 3600) / 60);
  const secs  = totalSecs % 60;

  const cls  = days < 3 ? 'urgent' : '';
  const text = `${days}d ${hours}h ${mins}m ${secs}s left`;
  return { text, cls };
}

function tickCountdowns() {
  allExams.forEach(e => {
    const el = document.getElementById('countdown-' + e.id);
    if (!el) return;
    const { text, cls } = getCountdown(e.date, e.time, getExamType(e));
    el.textContent = text;
    el.className   = 'exam-countdown-live ' + cls;
  });
}

// ── Topics rendering ──
function renderTopicsHtml(exam) {
  const topics = exam.topics || [];
  const done   = topics.filter(t => t.completed).length;
  const total  = topics.length;
  const pct    = total ? Math.round((done / total) * 100) : 0;

  const topicsHtml = topics.length
    ? topics.map(t => `
        <div class="topic-item" data-topic-id="${esc(t.id)}">
          <span class="topic-drag-handle" data-exam-id="${esc(exam.id)}" data-topic-id="${esc(t.id)}" title="Drag to reorder">
            <i class="fa-solid fa-grip-vertical"></i>
          </span>
          <input type="checkbox" class="task-checkbox topic-check"
            data-exam-id="${esc(exam.id)}" data-topic-id="${esc(t.id)}"
            ${t.completed ? 'checked' : ''} />
          <span class="topic-text ${t.completed ? 'done' : ''}">${esc(t.text)}</span>
          <button class="topic-edit" data-exam-id="${esc(exam.id)}" data-topic-id="${esc(t.id)}" title="Edit">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button class="topic-delete" data-exam-id="${esc(exam.id)}" data-topic-id="${esc(t.id)}" title="Remove">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      `).join('')
    : '<div class="empty-state" style="padding:.5rem 0;text-align:left;font-size:.82rem">No topics yet. Add one below.</div>';

  return { topicsHtml, pct, done, total };
}

// ── Render all exam cards ──
function renderExams() {
  // Silent-cancel any in-progress drag on full re-render
  if (topicDrag) {
    clearDragIndicators(topicDrag.listEl);
    topicDrag = null;
  }

  const el = document.getElementById('examList');

  // Apply Type Filter
  let exams = activeFilter === 'all'
    ? allExams
    : allExams.filter(e => getExamType(e) === activeFilter);

  // Apply Search Filter
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    exams = exams.filter(e =>
      e.subject.toLowerCase().includes(q) ||
      (e.name || '').toLowerCase().includes(q)
    );
  }

  if (!exams.length) {
    const empty = EMPTY_TEXT[activeFilter];
    el.innerHTML = `<div class="empty-state">${searchQuery ? empty.search : empty.none}</div>`;
    return;
  }

  el.innerHTML = exams.map(exam => {
    const type = getExamType(exam);
    const t    = TYPE_TEXT[type];
    const { text, cls } = getCountdown(exam.date, exam.time, type);

    const dateFormatted = new Date(exam.date + 'T00:00:00').toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
    });

    const timeFormatted = exam.time
      ? new Date(exam.date + 'T' + exam.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : '';

    const highlightedSubject = highlightText(exam.subject, searchQuery);
    const highlightedName = type === 'event' ? t.label : highlightText(exam.name || '', searchQuery);

    let topicsSection = '';
    if (isTopicsEnabled(exam)) {
      const { topicsHtml, pct, done, total } = renderTopicsHtml(exam);
      topicsSection = `
        <div class="topics-meta">${pct}% topics done &middot; ${done} of ${total} completed</div>
        <div class="topic-bar-row">
          <div class="topic-bar-wrap">
            <div class="topic-bar" style="width:${pct}%"></div>
          </div>
          <span class="topic-bar-pct">${pct}%</span>
        </div>

        <hr class="topics-divider" />

        <div class="topics-list" id="topics-${esc(exam.id)}">${topicsHtml}</div>

        <div class="topic-input-row">
          <input type="text" class="topic-input" data-exam-id="${esc(exam.id)}" placeholder="Add topic" />
          <button class="btn btn-primary btn-sm add-topic-btn" data-exam-id="${esc(exam.id)}">Add</button>
        </div>
      `;
    }

    return `
      <div class="card exam-card" data-exam-id="${esc(exam.id)}">
        <div class="exam-card-header">
          <div>
            <div class="exam-subject-title"><i class="fa-solid ${t.icon} type-icon"></i>${highlightedSubject}</div>
            <div class="exam-name-label">${highlightedName} &middot; ${dateFormatted} ${timeFormatted ? 'at ' + timeFormatted : ''}</div>
          </div>
          <div class="exam-actions">
            <button class="btn btn-ghost btn-sm edit-btn" data-id="${esc(exam.id)}">
              <i class="fa-solid fa-pen"></i> Edit
            </button>
            <button class="btn btn-danger btn-sm delete-btn" data-id="${esc(exam.id)}">
              <i class="fa-solid fa-trash"></i> Delete
            </button>
          </div>
        </div>

        <div class="exam-countdown-live ${cls}" id="countdown-${esc(exam.id)}">${text}</div>
        ${topicsSection}
      </div>
    `;
  }).join('');
}

function refreshTopics(examId) {
  const exam = allExams.find(e => e.id == examId);
  if (!exam) return;
  const { topicsHtml, pct, done, total } = renderTopicsHtml(exam);

  const topicsEl = document.getElementById('topics-' + examId);
  if (topicsEl) topicsEl.innerHTML = topicsHtml;

  const card = document.querySelector(`[data-exam-id="${examId}"]`);
  if (card) {
    const meta  = card.querySelector('.topics-meta');
    const bar   = card.querySelector('.topic-bar');
    const pctEl = card.querySelector('.topic-bar-pct');
    if (meta)  meta.textContent  = `${pct}% topics done · ${done} of ${total} completed`;
    if (bar)   bar.style.width   = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';
  }
}

async function addTopicFromInput(examId) {
  const input = document.querySelector(`.topic-input[data-exam-id="${examId}"]`);
  if (!input) return;
  const text = input.value.trim();
  if (!text) {
    showToast('Topic text is required.', 'error');
    return;
  }

  try {
    const res = await apiFetch('../api/topics.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'add', exam_id: examId, text })
    });

    if (res.success) {
      const exam = allExams.find(e => e.id == examId);
      if (exam) {
        exam.topics = exam.topics || [];
        exam.topics.push({
          id: res.data.id,
          text,
          completed: false,
          sort_order: res.data.sort_order ?? exam.topics.length
        });
      }
      input.value = '';
      refreshTopics(examId);
    } else {
      showToast(res.message, 'error');
    }
  } catch (err) {
    showToast('Failed to add topic.', 'error');
  }
}

// ── Topic drag-and-drop (pointer-based) ────────
let topicDrag = null;

function getTopicListEl(examId) {
  return document.getElementById('topics-' + examId);
}

function clearDragIndicators(listEl) {
  if (!listEl) return;
  listEl.querySelectorAll('.topic-item').forEach(el => {
    el.classList.remove('dragging', 'drag-over', 'drag-insert-before', 'drag-insert-after');
  });
}

function startTopicDrag(e, handle) {
  const examId  = handle.dataset.examId;
  const topicId = handle.dataset.topicId;
  const listEl  = getTopicListEl(examId);
  if (!listEl) return;

  const startRow = handle.closest('.topic-item');
  if (!startRow) return;

  e.preventDefault();

  topicDrag = { examId, topicId, listEl, startRow, pointerId: e.pointerId, handle };
  startRow.classList.add('dragging');

  try { handle.setPointerCapture(e.pointerId); } catch (_) {}

  const onMove = (ev) => onTopicDragMove(ev);
  const onUp   = (ev) => {
    endTopicDrag(ev, true);
    cleanup();
  };
  const onCancel = (ev) => {
    endTopicDrag(ev, false);
    cleanup();
  };
  const cleanup = () => {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
  };

  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onCancel);
}

function onTopicDragMove(e) {
  if (!topicDrag) return;
  const { listEl, startRow } = topicDrag;
  const rows = Array.from(listEl.querySelectorAll('.topic-item')).filter(r => r !== startRow);

  rows.forEach(r => r.classList.remove('drag-over', 'drag-insert-before', 'drag-insert-after'));

  const target = rows.find(r => {
    const rect = r.getBoundingClientRect();
    return e.clientY >= rect.top && e.clientY <= rect.bottom;
  });

  if (!target) return;

  const rect = target.getBoundingClientRect();
  const insertAfter = e.clientY > rect.top + rect.height / 2;

  target.classList.add('drag-over');
  target.classList.add(insertAfter ? 'drag-insert-after' : 'drag-insert-before');
}

async function endTopicDrag(e, commit) {
  if (!topicDrag) return;
  const { examId, topicId, listEl, startRow } = topicDrag;
  topicDrag = null;

  const rows = Array.from(listEl.querySelectorAll('.topic-item'));

  if (!commit) {
    clearDragIndicators(listEl);
    return;
  }

  const target = rows.find(r => r !== startRow &&
    (r.classList.contains('drag-insert-before') || r.classList.contains('drag-insert-after')));

  if (!target) {
    clearDragIndicators(listEl);
    return;
  }

  const insertAfter = target.classList.contains('drag-insert-after');

  const currentIds = rows.map(r => r.dataset.topicId);
  const withoutDragged = currentIds.filter(id => id !== topicId);

  const targetId = target.dataset.topicId;
  let targetIdx = withoutDragged.indexOf(targetId);
  if (insertAfter) targetIdx++;
  withoutDragged.splice(targetIdx, 0, topicId);

  // Optimistic local update
  const exam = allExams.find(e => e.id == examId);
  if (exam && exam.topics) {
    const orderMap = new Map(withoutDragged.map((id, idx) => [String(id), idx]));
    exam.topics.forEach(t => {
      if (orderMap.has(String(t.id))) t.sort_order = orderMap.get(String(t.id));
    });
    exam.topics.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }

  clearDragIndicators(listEl);
  refreshTopics(examId);

  try {
    const res = await apiFetch('../api/topics.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'reorder', exam_id: examId, ids: withoutDragged })
    });
    if (!res.success) {
      showToast(res.message || 'Failed to save topic order.', 'error');
      loadExams();
    }
  } catch (err) {
    showToast('Failed to save topic order.', 'error');
    loadExams();
  }
}

// ── Add form helpers ──
function getSelectedAddType() {
  return document.getElementById('examTypeEvent').checked ? 'event' : 'exam';
}

function applyAddFormType(type) {
  const t = TYPE_TEXT[type];
  const isEvent = type === 'event';

  document.getElementById('examNameGroup').style.display = isEvent ? 'none' : '';
  document.getElementById('examName').required = !isEvent;

  document.getElementById('examSubjectLabelText').textContent = t.subjectLabel;
  document.getElementById('examSubject').placeholder          = t.subjectPlaceholder;
  document.getElementById('examDateLabelText').textContent    = t.dateLabel;
  document.getElementById('examTimeLabelText').textContent    = t.timeLabel;
  document.getElementById('examSubmitBtnText').textContent    = t.submitText;
}

// ── Edit modal helpers ──
function applyEditFormType(type) {
  const t = TYPE_TEXT[type];
  const isEvent = type === 'event';

  document.getElementById('editModalTitleText').textContent   = t.editTitle;
  document.getElementById('editExamTypeIcon').className       = 'fa-solid ' + t.icon;
  document.getElementById('editExamTypeText').textContent     = t.label;

  document.getElementById('editExamNameGroup').style.display  = isEvent ? 'none' : '';
  document.getElementById('editExamName').required            = !isEvent;

  document.getElementById('editExamSubjectLabelText').textContent = t.subjectLabel;
  document.getElementById('editExamDateLabelText').textContent    = t.dateLabel;
  document.getElementById('editExamTimeLabelText').textContent    = t.timeLabel;
}

function openEditModal(id) {
  const exam = allExams.find(e => e.id == id);
  if (!exam) return;

  const dateInput = document.getElementById('editExamDate');
  const timeInput = document.getElementById('editExamTime');
  const shownTime = exam.time || '09:00';
  const topicsOn  = isTopicsEnabled(exam);

  applyEditFormType(getExamType(exam));

  document.getElementById('editExamId').value      = exam.id;
  document.getElementById('editExamName').value    = exam.name || '';
  document.getElementById('editExamSubject').value = exam.subject || '';
  dateInput.value                                  = exam.date;
  timeInput.value                                  = shownTime;
  document.getElementById('editTopicsOn').checked  = topicsOn;
  document.getElementById('editTopicsOff').checked = !topicsOn;
  dateInput.dataset.originalDate                   = exam.date;
  timeInput.dataset.originalTime                   = shownTime;

  if (window.resetExamSaveBtn) window.resetExamSaveBtn();
  document.getElementById('editModal').style.display = 'flex';
}

function closeEditModal() {
  document.getElementById('editModal').style.display = 'none';
  document.getElementById('editExamForm').reset();
}

function openTopicEditModal(examId, topicId) {
  const exam = allExams.find(e => e.id == examId);
  if (!exam) return;
  const topic = (exam.topics || []).find(t => t.id == topicId);
  if (!topic) return;

  document.getElementById('editTopicExamId').value = examId;
  document.getElementById('editTopicId').value     = topicId;
  document.getElementById('editTopicText').value   = topic.text;

  if (window.resetTopicSaveBtn) window.resetTopicSaveBtn();
  document.getElementById('editTopicModal').style.display = 'flex';
}

function closeTopicEditModal() {
  document.getElementById('editTopicModal').style.display = 'none';
  document.getElementById('editTopicForm').reset();
}

async function loadExams() {
  try {
    const res = await apiFetch('../api/exams.php');
    if (res.success) {
      allExams = res.data;
      renderExams();
    } else {
      showToast(res.message, 'error');
    }
  } catch (err) {
    showToast('Failed to load exams.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initDateInputsMinToday();

  loadExams();

  const searchInput = document.getElementById('searchExam');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderExams();
    });
  }

  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      setActiveFilter(tab.dataset.filter);
      renderExams();
    });
  });

  ['examTypeExam', 'examTypeEvent'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      applyAddFormType(getSelectedAddType());
    });
  });
  applyAddFormType(getSelectedAddType());

  // Add form submit
  document.getElementById('examForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('addExamBtn');
    const originalText = submitBtn.innerHTML;

    const type = getSelectedAddType();
    const t    = TYPE_TEXT[type];
    const name = type === 'event' ? '' : document.getElementById('examName').value.trim();
    const subject = document.getElementById('examSubject').value.trim();
    const date = document.getElementById('examDate').value;
    const time = document.getElementById('examTime').value;
    const topicsEnabled = document.getElementById('examTopicsOn').checked;

    if ((type === 'exam' && !name) || !subject || !date || !time) {
      showToast('Please fill in all required fields.', 'error');
      return;
    }

    if (Validation.isPastDateTime(date, time)) {
      showToast(t.pastError, 'error');
      return;
    }

    showDialog({
      title: t.confirmTitle,
      message: `"${esc(subject)}" will be created as an ${t.label}. The type can't be changed after it's created. Continue?`,
      confirmText: t.confirmButton,
      confirmClass: 'btn-primary',
      onConfirm: async () => {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating...';

        try {
          const [res] = await Promise.all([
            apiFetch('../api/exams.php', {
              method: 'POST',
              body: JSON.stringify({
                action: 'create',
                type,
                name,
                subject,
                date,
                time,
                topics_enabled: topicsEnabled
              })
            }),
            new Promise(r => setTimeout(r, 500))
          ]);

          if (res.success) {
            document.getElementById('examForm').reset();
            if (searchInput) searchInput.value = '';
            searchQuery = '';
            setActiveFilter('all');
            const details = document.querySelector('.collapsible-card');
            if (details) details.removeAttribute('open');
            showToast(t.created, 'success');
            loadExams();
          } else {
            showToast(res.message, 'error');
          }
        } catch (err) {
          showToast('Failed to create exam.', 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalText;
          applyAddFormType(getSelectedAddType());
        }
      }
    });
  });

  // Edit exam submit
  document.getElementById('editExamForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('saveExamBtn');
    const originalText = submitBtn.innerHTML;

    const id      = document.getElementById('editExamId').value;
    const current = allExams.find(x => x.id == id);
    const type    = getExamType(current || {});
    const t       = TYPE_TEXT[type];

    const name      = type === 'event' ? '' : document.getElementById('editExamName').value.trim();
    const subject   = document.getElementById('editExamSubject').value.trim();
    const dateInput = document.getElementById('editExamDate');
    const timeInput = document.getElementById('editExamTime');
    const date      = dateInput.value;
    const time      = timeInput.value;
    const topicsEnabled = document.getElementById('editTopicsOn').checked;
    const originalDate = dateInput.dataset.originalDate || '';
    const originalTime = timeInput.dataset.originalTime || '';

    if ((type === 'exam' && !name) || !subject || !date || !time) {
      showToast('Please fill in all required fields.', 'error');
      return;
    }

    const dateTimeChanged = date !== originalDate || time !== originalTime;
    if (dateTimeChanged && Validation.isPastDateTime(date, time)) {
      showToast(t.pastError, 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

    try {
      const [res] = await Promise.all([
        apiFetch('../api/exams.php', {
          method: 'POST',
          body: JSON.stringify({
            action: 'update',
            id,
            type,
            name,
            subject,
            date,
            time,
            topics_enabled: topicsEnabled
          })
        }),
        new Promise(r => setTimeout(r, 500))
      ]);

      if (res.success) {
        if (window.resetExamSaveBtn) window.resetExamSaveBtn();
        closeEditModal();
        showToast(t.updated, 'success');
        loadExams();
      } else {
        showToast(res.message, 'error');
      }
    } catch (err) {
      showToast('Failed to update exam.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalText;
    }
  });

  document.getElementById('modalClose').addEventListener('click', closeEditModal);
  document.getElementById('modalCancel').addEventListener('click', closeEditModal);
  document.getElementById('editModal').addEventListener('click', e => {
    if (e.target === document.getElementById('editModal')) closeEditModal();
  });

  // Edit Topic Modal wiring
  const editTopicForm = document.getElementById('editTopicForm');
  if (editTopicForm) {
    editTopicForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('saveTopicBtn');
      const originalText = submitBtn.innerHTML;

      const examId  = document.getElementById('editTopicExamId').value;
      const topicId = document.getElementById('editTopicId').value;
      const text    = document.getElementById('editTopicText').value.trim();

      if (!text) {
        showToast('Topic text is required.', 'error');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

      try {
        const [res] = await Promise.all([
          apiFetch('../api/topics.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'update', exam_id: examId, id: topicId, text })
          }),
          new Promise(r => setTimeout(r, 500))
        ]);

        if (res.success) {
          const exam = allExams.find(e => e.id == examId);
          if (exam) {
            const topic = (exam.topics || []).find(t => t.id == topicId);
            if (topic) topic.text = text;
          }
          if (window.resetTopicSaveBtn) window.resetTopicSaveBtn();
          closeTopicEditModal();
          refreshTopics(examId);
          showToast('Topic updated.', 'success');
        } else {
          showToast(res.message, 'error');
        }
      } catch (err) {
        showToast('Failed to update topic.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalText;
      }
    });

    document.getElementById('editTopicModalClose').addEventListener('click', closeTopicEditModal);
    document.getElementById('editTopicModalCancel').addEventListener('click', closeTopicEditModal);
    document.getElementById('editTopicModal').addEventListener('click', e => {
      if (e.target.id === 'editTopicModal') closeTopicEditModal();
    });
  }

  window.resetExamSaveBtn = initUnsavedChangesTracker(
    ['editExamName', 'editExamSubject', 'editExamDate', 'editExamTime', 'editTopicsOn', 'editTopicsOff'],
    'saveExamBtn',
    'saveExamBtnText'
  );

  window.resetTopicSaveBtn = initUnsavedChangesTracker(
    ['editTopicText'],
    'saveTopicBtn',
    'saveTopicBtnText'
  );

  const examList = document.getElementById('examList');

  // Topic drag handle pointerdown
  examList.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.topic-drag-handle');
    if (!handle) return;
    startTopicDrag(e, handle);
  });

  examList.addEventListener('click', async (e) => {
    const deleteBtn = e.target.closest('.delete-btn');
    if (deleteBtn) {
      const target = allExams.find(x => x.id == deleteBtn.dataset.id);
      const t = TYPE_TEXT[getExamType(target || {})];
      showDialog({
        title: t.deleteTitle,
        message: t.deleteMessage,
        confirmText: 'Delete',
        onConfirm: async () => {
          try {
            const res = await apiFetch('../api/exams.php', {
              method: 'POST',
              body: JSON.stringify({ action: 'delete', id: deleteBtn.dataset.id })
            });
            if (res.success) {
              allExams = allExams.filter(x => x.id != deleteBtn.dataset.id);
              renderExams();
              showToast(t.deleted, 'success');
            } else {
              showToast(res.message, 'error');
            }
          } catch (err) {
            showToast('Failed to delete exam.', 'error');
          }
        }
      });
      return;
    }

    const editBtn = e.target.closest('.edit-btn');
    if (editBtn) {
      openEditModal(editBtn.dataset.id);
      return;
    }

    const topicEditBtn = e.target.closest('.topic-edit');
    if (topicEditBtn) {
      openTopicEditModal(topicEditBtn.dataset.examId, topicEditBtn.dataset.topicId);
      return;
    }

    const topicDeleteBtn = e.target.closest('.topic-delete');
    if (topicDeleteBtn) {
      const { examId, topicId } = topicDeleteBtn.dataset;
      showDialog({
        title: 'Remove Topic',
        message: 'Remove this topic?',
        confirmText: 'Remove',
        onConfirm: async () => {
          try {
            const res = await apiFetch('../api/topics.php', {
              method: 'POST',
              body: JSON.stringify({ action: 'delete', exam_id: examId, id: topicId })
            });
            if (res.success) {
              const exam = allExams.find(e => e.id == examId);
              if (exam) exam.topics = (exam.topics || []).filter(t => t.id != topicId);
              refreshTopics(examId);
              showToast('Topic removed.', 'success');
            } else {
              showToast(res.message, 'error');
            }
          } catch (err) {
            showToast('Failed to delete topic.', 'error');
          }
        }
      });
      return;
    }

    const addTopicBtn = e.target.closest('.add-topic-btn');
    if (addTopicBtn) {
      addTopicFromInput(addTopicBtn.dataset.examId);
      return;
    }
  });

  examList.addEventListener('change', async (e) => {
    const cb = e.target.closest('.topic-check');
    if (cb) {
      const { examId, topicId } = cb.dataset;
      try {
        const res = await apiFetch('../api/topics.php', {
          method: 'POST',
          body: JSON.stringify({ action: 'toggle', exam_id: examId, id: topicId })
        });
        if (res.success) {
          const exam = allExams.find(e => e.id == examId);
          if (exam) {
            const topic = (exam.topics || []).find(t => t.id == topicId);
            if (topic) topic.completed = res.data.completed;
          }
          refreshTopics(examId);
        } else {
          showToast(res.message, 'error');
          cb.checked = !cb.checked;
        }
      } catch (err) {
        showToast('Failed to toggle topic.', 'error');
        cb.checked = !cb.checked;
      }
    }
  });

  examList.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const input = e.target.closest('.topic-input');
      if (input) {
        e.preventDefault();
        addTopicFromInput(input.dataset.examId);
      }
    }
  });

  setInterval(tickCountdowns, 1000);
});