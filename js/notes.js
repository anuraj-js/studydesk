const PREVIEW_LENGTH = 40;
const SNIPPET_LEAD   = 10;   // characters of context shown before a match
const DEFAULT_TITLE  = 'Untitled Note';
const NON_PASTE_INPUT_TYPES = ['historyUndo', 'historyRedo', 'insertReplacementText'];

let allNotes = [];
let activeNoteId = null;
let searchQuery = '';
let isNewUnsavedNote = false;
let saveTimeout;
let saveSeq = 0;
let lastBodyLength = 0;

const isDefaultTitle = t => !t.trim() || t.trim() === DEFAULT_TITLE;

function readEditor() {
  return {
    title: document.getElementById('editNoteTitle').value.trim(),
    body:  document.getElementById('editNoteBody').value
  };
}

function setEditorOpen(isOpen) {
  document.getElementById('notesSidebar').classList.toggle('hidden-view', isOpen);
  document.getElementById('notesEditor').classList.toggle('active-view', isOpen);
  document.getElementById('emptyEditor').style.display = isOpen ? 'none' : 'flex';
  document.getElementById('noteEditor').style.display  = isOpen ? 'flex' : 'none';
}

function buildPreview(body, query) {
  if (!body) return 'Empty note';

  const flat = body.replace(/\n/g, ' ');
  const idx  = query ? flat.toLowerCase().indexOf(query.toLowerCase()) : -1;

  // Not searching, no body match, or match already inside normal preview
  if (idx === -1 || idx + query.length <= PREVIEW_LENGTH) {
    return flat.substring(0, PREVIEW_LENGTH) + (flat.length > PREVIEW_LENGTH ? '…' : '');
  }

  // Show a window of text starting a little before the match
  const start = Math.max(0, idx - SNIPPET_LEAD);
  const end   = start + PREVIEW_LENGTH;

  return (start > 0 ? '…' : '') +
         flat.substring(start, end) +
         (end < flat.length ? '…' : '');
}

// Convert UTC DB string to local Nepal time display date
function formatNoteDate(dateStr, opts) {
  const safe = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  return new Date(safe).toLocaleDateString('en-US', {
    timeZone: 'Asia/Kathmandu',
    ...opts
  });
}

function renderNotesList() {
  const listEl = document.getElementById('notesList');

  let list = allNotes;
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(n =>
      (n.title || '').toLowerCase().includes(q) ||
      (n.body  || '').toLowerCase().includes(q)
    );
  }

  if (!list.length) {
    const msg = searchQuery
      ? 'No notes match your search.'
      : 'No notes yet.<br>Create one to get started.';
    listEl.innerHTML = `<div class="empty-state" style="padding:2rem 1rem;">${msg}</div>`;
    return;
  }

  // Pinned first, then newest first within each group
  list = list.slice().sort((a, b) =>
    Boolean(b.pinned) - Boolean(a.pinned) ||
    new Date(b.updated_at.replace(' ', 'T') + 'Z') - new Date(a.updated_at.replace(' ', 'T') + 'Z') ||
    b.id - a.id
  );

  listEl.innerHTML = list.map(n => {
    const date    = formatNoteDate(n.updated_at, { month: 'short', day: 'numeric' });
    const preview = buildPreview(n.body, searchQuery);
    const isActive = n.id == activeNoteId ? ' active-note' : '';

    return `
      <div class="note-list-item${n.pinned ? ' pinned-note' : ''}${isActive}" data-id="${esc(n.id)}">
        <div class="note-list-text">
          <div class="note-list-title">${highlightText(n.title || DEFAULT_TITLE, searchQuery)}</div>
          <div class="note-list-preview">${highlightText(preview, searchQuery)}</div>
          <div class="note-list-date">${date}</div>
        </div>
        <button type="button" class="note-pin-btn${n.pinned ? ' pinned' : ''}"
                aria-label="Pin note" aria-pressed="${n.pinned ? 'true' : 'false'}"
                title="${n.pinned ? 'Unpin note' : 'Pin note'}">
          <i class="fa-solid fa-thumbtack"></i>
        </button>
      </div>
    `;
  }).join('');
}

function openNote(id, isNew = false) {
  const note = allNotes.find(n => n.id == id);
  if (!note) return;

  activeNoteId     = id;
  isNewUnsavedNote = isNew;

  // Add history entry so phone back button closes the note
  history.pushState({ noteOpen: true }, '');

  setEditorOpen(true);

  document.getElementById('editNoteTitle').value = note.title || DEFAULT_TITLE;
  document.getElementById('editNoteBody').value  = note.body  || '';
  lastBodyLength = (note.body || '').length;

  renderWordCount();
  updateSaveStatus(note.updated_at || new Date().toISOString());
  renderNotesList();
}

function requestCloseNote() {
  if (history.state && history.state.noteOpen) {
    history.back(); // triggers popstate -> closeNote()
  } else {
    closeNote();
  }
}

async function closeNote() {
  await flushActiveNote();

  activeNoteId     = null;
  isNewUnsavedNote = false;

  setEditorOpen(false);
  renderNotesList();
}

function renderWordCount() {
  const text  = document.getElementById('editNoteBody').value;
  const count = (text.match(/\S+/g) || []).length;

  document.getElementById('wordCount').textContent =
    `${count.toLocaleString('en-US')} ${count === 1 ? 'word' : 'words'}`;
}

function updateSaveStatus(dateStr) {
  const safeDateStr = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const date = new Date(safeDateStr);

  const today = new Date();
  const isToday = date.toLocaleDateString('en-US', { timeZone: 'Asia/Kathmandu' }) === today.toLocaleDateString('en-US', { timeZone: 'Asia/Kathmandu' });

  const timeString = date.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu'
  });

  const dot = '<span class="save-dot saved"></span>';

  if (isToday) {
    document.getElementById('saveStatus').innerHTML = `${dot}Saved at ${timeString}`;
  } else {
    const dateString = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kathmandu' });
    document.getElementById('saveStatus').innerHTML = `${dot}Saved at ${dateString}, ${timeString}`;
  }
}

async function saveActiveNote() {
  if (!activeNoteId) return;

  const myReq = ++saveSeq;
  const { title, body } = readEditor();
  const finalTitle = title || DEFAULT_TITLE;

  // Optimistic local update
  const note = allNotes.find(n => n.id == activeNoteId);
  if (note) {
    note.title = finalTitle;
    note.body = body;
    note.updated_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
  }

  try {
    const res = await apiFetch('../api/notes.php', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', id: activeNoteId, title: finalTitle, body })
    });

    if (myReq !== saveSeq) return;

    if (res.success) {
      isNewUnsavedNote = false;
      updateSaveStatus(new Date().toISOString());
      renderNotesList();
    } else {
      document.getElementById('saveStatus').textContent = 'Save failed';
      showToast(res.message, 'error');
    }
  } catch (err) {
    if (myReq !== saveSeq) return;
    document.getElementById('saveStatus').textContent = 'Save failed';
    showToast('Failed to save note.', 'error');
  }
}

function triggerAutoSave() {
  if (!activeNoteId) return;

  document.getElementById('saveStatus').innerHTML = '<span class="save-dot"></span>Saving…';

  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(saveActiveNote, 600);
}

async function flushActiveNote() {
  clearTimeout(saveTimeout);

  if (!activeNoteId) return;

  const { title, body } = readEditor();
  const finalTitle = title || DEFAULT_TITLE;

  // Delete newly created notes that are still completely empty
  if (isNewUnsavedNote && isDefaultTitle(title) && !body.trim()) {
    try {
      await apiFetch('../api/notes.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id: activeNoteId })
      });
    } catch (_) {}
    allNotes = allNotes.filter(n => n.id != activeNoteId);
    isNewUnsavedNote = false;
    return;
  }

  const note = allNotes.find(n => n.id == activeNoteId);
  if (!note) return;

  const changed =
    finalTitle !== (note.title || DEFAULT_TITLE) ||
    body !== (note.body || '');

  if (changed) {
    await saveActiveNote();
  }

  isNewUnsavedNote = false;
}

// If the title is empty/default, moves the first line of the body into the title.
function autoTitleFromBody(titleEl, bodyEl) {
  if (!isDefaultTitle(titleEl.value)) return;

  const lines = bodyEl.value.split('\n');

  if (lines.length > 1 && lines[0].trim()) {
    titleEl.value  = lines[0].trim();
    bodyEl.value   = lines.slice(1).join('\n').trimStart();
    lastBodyLength = bodyEl.value.length;
  }
}

async function loadNotes() {
  try {
    const res = await apiFetch('../api/notes.php');
    if (res.success) {
      allNotes = res.data;
      renderNotesList();
    } else {
      showToast(res.message, 'error');
    }
  } catch (err) {
    showToast('Failed to load notes.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  loadNotes();

  window.addEventListener('beforeunload', (e) => {
    if (saveTimeout) {
      clearTimeout(saveTimeout);
      if (activeNoteId) {
        const csrfMeta = document.querySelector('meta[name="csrf-token"]');
        const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';
        const payload = JSON.stringify({
          action: 'update',
          id: activeNoteId,
          title: document.getElementById('editNoteTitle').value.trim() || DEFAULT_TITLE,
          body: document.getElementById('editNoteBody').value,
          _csrf: csrfToken
        });
        navigator.sendBeacon('../api/notes.php', payload);
      }
    }
  });

  window.addEventListener('pageshow', e => {
    if (e.persisted) location.reload();
  });

  document.getElementById('searchNotes').addEventListener('input', e => {
    searchQuery = e.target.value;
    renderNotesList();
  });

  // One delegated listener: pin button toggles pin, anything else opens note
  document.getElementById('notesList').addEventListener('click', async e => {
    const item = e.target.closest('.note-list-item');
    if (!item) return;

    if (e.target.closest('.note-pin-btn')) {
      const id = item.dataset.id;
      try {
        const res = await apiFetch('../api/notes.php', {
          method: 'POST',
          body: JSON.stringify({ action: 'pin', id })
        });
        if (res.success) {
          const note = allNotes.find(n => n.id == id);
          if (note) note.pinned = res.data.pinned;
          renderNotesList();
          showToast(res.data.pinned ? 'Note pinned.' : 'Note unpinned.', 'success');
        } else {
          showToast(res.message, 'error');
        }
      } catch (err) {
        showToast('Failed to update pin.', 'error');
      }
      return;
    }

    openNote(item.dataset.id);
  });

  document.getElementById('newNoteBtn').addEventListener('click', async () => {
    try {
      const res = await apiFetch('../api/notes.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'create' })
      });
      if (res.success) {
        allNotes.unshift(res.data);
        openNote(res.data.id, true);
        document.getElementById('editNoteTitle').value = '';
        setTimeout(() => document.getElementById('editNoteTitle').focus(), 100);
      } else {
        showToast(res.message, 'error');
      }
    } catch (err) {
      showToast('Failed to create note.', 'error');
    }
  });

  document.getElementById('deleteNoteBtn').addEventListener('click', () => {
    if (!activeNoteId) return;
    showDialog({
      title: 'Delete Note',
      message: 'Delete this note permanently?',
      confirmText: 'Delete',
      onConfirm: async () => {
        try {
          const res = await apiFetch('../api/notes.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'delete', id: activeNoteId })
          });
          if (res.success) {
            allNotes = allNotes.filter(n => n.id != activeNoteId);
            activeNoteId = null;
            isNewUnsavedNote = false;
            setEditorOpen(false);
            renderNotesList();
            requestCloseNote();
            showToast('Note deleted.', 'success');
          } else {
            showToast(res.message, 'error');
          }
        } catch (err) {
          showToast('Failed to delete note.', 'error');
        }
      }
    });
  });

  // Clear stale history state on reload
  if (history.state && history.state.noteOpen) {
    history.replaceState(null, '');
  }

  // Phone back button / browser back
  window.addEventListener('popstate', () => {
    if (activeNoteId) closeNote();
  });

  document.getElementById('backToListBtn').addEventListener('click', requestCloseNote);

  document.getElementById('editNoteTitle').addEventListener('input', triggerAutoSave);

  document.getElementById('editNoteBody').addEventListener('input', e => {
    const bodyEl  = e.target;
    const titleEl = document.getElementById('editNoteTitle');

    const inserted = bodyEl.value.length - lastBodyLength;
    lastBodyLength = bodyEl.value.length;

    const isBulkInsert =
      e.inputType === 'insertFromPaste' ||
      (!NON_PASTE_INPUT_TYPES.includes(e.inputType) && inserted > 1 && !e.isComposing);

    if (isBulkInsert) autoTitleFromBody(titleEl, bodyEl);

    renderWordCount();
    triggerAutoSave();
  });

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      if (!activeNoteId) return;

      clearTimeout(saveTimeout);
      saveActiveNote().then(() => showToast('Note saved.', 'success'));
    }
  });
});