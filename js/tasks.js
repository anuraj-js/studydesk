let activeFilter = 'all';
let allTasks = [];
let searchQuery = '';

function isOverdue(task) {
    if (task.completed || !task.due_date) return false;
    const today = new Date(); today.setHours(0,0,0,0);
    return new Date(task.due_date + 'T00:00:00') < today;
}

function renderTasks() {
    // Silent-cancel any in-progress drag on full re-render
    if (taskDrag) {
        clearTaskDragIndicators();
        taskDrag = null;
    }

    // 1. Apply Status Filter
    let list;
    if      (activeFilter === 'active')    list = allTasks.filter(t => !t.completed);
    else if (activeFilter === 'completed') list = allTasks.filter(t =>  t.completed);
    else if (activeFilter === 'overdue')   list = allTasks.filter(t => isOverdue(t));
    else                                   list = allTasks;

    // 2. Apply Search Query
    if (searchQuery) {
        const q = searchQuery.toLowerCase();
        list = list.filter(t => t.title.toLowerCase().includes(q));
    }

    // Update overdue tab count badge (based on ALL tasks, not filtered)
    const overdueCount = allTasks.filter(t => isOverdue(t)).length;
    const badge = document.getElementById('overdueCount');
    if (badge) {
        badge.textContent = overdueCount;
        badge.style.display = overdueCount > 0 ? 'inline-block' : 'none';
    }

    const el = document.getElementById('taskList');

    if (!list.length) {
        const emptyMsg = searchQuery
            ? 'No tasks match your search'
            : (activeFilter === 'overdue' ? 'No overdue tasks' : 'Nothing here');
        el.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
        return;
    }

    el.innerHTML = list.map(t => {
        const overdue = isOverdue(t);
        const highlightedTitle = highlightText(t.title, searchQuery);
        const safeId = esc(t.id);
        const safeDueDate = esc(t.due_date || '');
        const safePriority = ['low', 'medium', 'high'].includes(t.priority)
            ? t.priority
            : 'medium';

        return `
            <div class="task-item task-page-item ${t.completed ? 'completed' : ''}" data-id="${safeId}">

                <div class="task-main-content">
                    <span class="task-drag-handle" data-id="${safeId}" title="Drag to reorder">
                        <i class="fa-solid fa-grip-vertical"></i>
                    </span>

                    <input type="checkbox" class="task-checkbox" data-id="${safeId}" ${t.completed ? 'checked' : ''} />

                    <div class="task-content">
                        <div class="task-title">${highlightedTitle}</div>
                        ${t.due_date ? `<div class="task-due ${overdue ? 'overdue' : ''}">
                            <i class="fa-regular fa-calendar"></i> ${safeDueDate}
                            ${overdue ? ' &middot; <strong>Overdue</strong>' : ''}
                        </div>` : ''}
                    </div>
                </div>

                <div class="task-meta">
                    <span class="badge badge-${safePriority}">${esc(safePriority)}</span>
                    <button class="btn btn-ghost btn-sm edit-btn" data-id="${safeId}">
                        <i class="fa-solid fa-pen"></i> Edit
                    </button>
                    <button class="btn btn-danger btn-sm delete-btn" data-id="${safeId}">
                        <i class="fa-solid fa-trash"></i> Delete
                    </button>
                </div>

            </div>
        `;
    }).join('');

    attachTaskEvents();
}

function attachTaskEvents() {
    const el = document.getElementById('taskList');

    // Toggle Checkboxes
    el.querySelectorAll('.task-checkbox').forEach(cb => {
        cb.addEventListener('change', async () => {
            const id = cb.dataset.id;
            try {
                const res = await apiFetch('../api/tasks.php', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'toggle', id: id })
                });
                if (res.success) {
                    const task = allTasks.find(t => t.id == id);
                    if (task) task.completed = res.data.completed;
                    renderTasks();
                } else {
                    showToast(res.message, 'error');
                    cb.checked = !cb.checked;
                }
            } catch (err) {
                showToast('Failed to toggle task.', 'error');
                cb.checked = !cb.checked;
            }
        });
    });

    // Delete Buttons
    el.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.id;
            showDialog({
                title: 'Delete Task',
                message: 'Are you sure you want to delete this task?',
                confirmText: 'Delete',
                onConfirm: async () => {
                    try {
                        const res = await apiFetch('../api/tasks.php', {
                            method: 'POST',
                            body: JSON.stringify({ action: 'delete', id: id })
                        });
                        if (res.success) {
                            allTasks = allTasks.filter(t => t.id != id);
                            renderTasks();
                            showToast('Task deleted.', 'success');
                        } else {
                            showToast(res.message, 'error');
                        }
                    } catch (err) {
                        showToast('Failed to delete task.', 'error');
                    }
                }
            });
        });
    });

    // Edit Buttons
    el.querySelectorAll('.edit-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            openEditTaskModal(btn.dataset.id);
        });
    });
}

// ── Task drag-and-drop (pointer-based) ────────
let taskDrag = null;

function getTaskListEl() {
    return document.getElementById('taskList');
}

function clearTaskDragIndicators() {
    const listEl = getTaskListEl();
    if (!listEl) return;
    listEl.querySelectorAll('.task-item').forEach(el => {
        el.classList.remove('dragging', 'drag-over', 'drag-insert-before', 'drag-insert-after');
    });
}

function startTaskDrag(e, handle) {
    const taskId = handle.dataset.id;
    const listEl = getTaskListEl();
    if (!listEl) return;

    const startRow = handle.closest('.task-item');
    if (!startRow) return;

    e.preventDefault();

    taskDrag = { taskId, listEl, startRow, pointerId: e.pointerId, handle };
    startRow.classList.add('dragging');

    try { handle.setPointerCapture(e.pointerId); } catch (_) {}

    const onMove = (ev) => onTaskDragMove(ev);
    const onUp   = (ev) => {
        endTaskDrag(ev, true);
        cleanup();
    };
    const onCancel = (ev) => {
        endTaskDrag(ev, false);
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

function onTaskDragMove(e) {
    if (!taskDrag) return;
    const { listEl, startRow } = taskDrag;
    const rows = Array.from(listEl.querySelectorAll('.task-item')).filter(r => r !== startRow);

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

async function endTaskDrag(e, commit) {
    if (!taskDrag) return;
    const { taskId, listEl, startRow } = taskDrag;
    taskDrag = null;

    const rows = Array.from(listEl.querySelectorAll('.task-item'));

    if (!commit) {
        clearTaskDragIndicators();
        return;
    }

    const target = rows.find(r => r !== startRow &&
        (r.classList.contains('drag-insert-before') || r.classList.contains('drag-insert-after')));

    if (!target) {
        clearTaskDragIndicators();
        return;
    }

    const insertAfter = target.classList.contains('drag-insert-after');

    const currentIds = rows.map(r => r.dataset.id);
    const withoutDragged = currentIds.filter(id => id !== taskId);

    const targetId = target.dataset.id;
    let targetIdx = withoutDragged.indexOf(targetId);
    if (insertAfter) targetIdx++;
    withoutDragged.splice(targetIdx, 0, taskId);

    // Optimistically update local state so UI doesn't flicker
    const orderMap = new Map(withoutDragged.map((id, idx) => [String(id), idx]));
    allTasks.forEach(t => {
        if (orderMap.has(String(t.id))) t.sort_order = orderMap.get(String(t.id));
    });
    allTasks.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    clearTaskDragIndicators();

    try {
        const res = await apiFetch('../api/tasks.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'reorder', ids: withoutDragged })
        });
        if (!res.success) {
            showToast(res.message || 'Failed to save new order.', 'error');
            loadTasks(); // resync from server
            return;
        }
        renderTasks();
    } catch (err) {
        showToast('Failed to save new order.', 'error');
        loadTasks();
    }
}

// ── Edit Modal Logic ──
function openEditTaskModal(id) {
    const task = allTasks.find(t => t.id == id);
    if (!task) return;

    const dueDateInput = document.getElementById('editTaskDue');
    document.getElementById('editTaskId').value       = task.id;
    document.getElementById('editTaskTitle').value    = task.title;
    document.getElementById('editTaskPriority').value = task.priority || 'medium';
    dueDateInput.value                                = task.due_date || '';
    // Store original due date so submit can tell whether it changed
    dueDateInput.dataset.originalDue                  = task.due_date || '';

    if (window.resetTaskSaveBtn) window.resetTaskSaveBtn();
    document.getElementById('editTaskModal').style.display = 'flex';
}

function closeEditTaskModal() {
    document.getElementById('editTaskModal').style.display = 'none';
    document.getElementById('editTaskForm').reset();
}

async function loadTasks() {
    try {
        const res = await apiFetch('../api/tasks.php');
        if (res.success) {
            allTasks = res.data;
            renderTasks();
        } else {
            showToast(res.message, 'error');
        }
    } catch (err) {
        showToast('Failed to load tasks.', 'error');
    }
}

// ── Initialization ──
document.addEventListener('DOMContentLoaded', () => {
    // Set min=today on date inputs
    initDateInputsMinToday();

    loadTasks();

    // Search Input
    document.getElementById('searchTask').addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderTasks();
    });

    // Filter Tabs
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            activeFilter = tab.dataset.filter;
            document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            renderTasks();
        });
    });

    // Add Task Form
    document.getElementById('taskForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('addTaskBtn');
        const originalText = submitBtn.innerHTML;

        const title = document.getElementById('taskTitle').value.trim();
        const priority = document.getElementById('taskPriority').value;
        const due_date = document.getElementById('taskDue').value;

        if (!title) {
            showToast('Task title is required.', 'error');
            return;
        }

        if (due_date && Validation.isPastDate(due_date)) {
            showToast('Due date cannot be in the past.', 'error');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Adding...';

        try {
            const [res] = await Promise.all([
                apiFetch('../api/tasks.php', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'create', title, priority, due_date })
                }),
                new Promise(r => setTimeout(r, 500))
            ]);

            if (res.success) {
                document.getElementById('taskForm').reset();
                document.getElementById('searchTask').value = '';
                searchQuery = '';
                document.querySelector('.collapsible-card').removeAttribute('open');
                showToast('Task added successfully.', 'success');
                loadTasks();
            } else {
                showToast(res.message, 'error');
            }
        } catch (err) {
            showToast('Failed to add task.', 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    });

    // Edit Task Form
    document.getElementById('editTaskForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('saveTaskBtn');
        const originalText = submitBtn.innerHTML;

        const id = document.getElementById('editTaskId').value;
        const title = document.getElementById('editTaskTitle').value.trim();
        const priority = document.getElementById('editTaskPriority').value;
        const dueDateInput = document.getElementById('editTaskDue');
        const due_date = dueDateInput.value;
        const originalDue = dueDateInput.dataset.originalDue || '';

        if (!title) {
            showToast('Task title is required.', 'error');
            return;
        }

        // Only reject past date if it changed from original
        if (due_date && due_date !== originalDue && Validation.isPastDate(due_date)) {
            showToast('Due date cannot be in the past.', 'error');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

        try {
            const [res] = await Promise.all([
                apiFetch('../api/tasks.php', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'update', id, title, priority, due_date })
                }),
                new Promise(r => setTimeout(r, 500))
            ]);

            if (res.success) {
                if (window.resetTaskSaveBtn) window.resetTaskSaveBtn();
                closeEditTaskModal();
                showToast('Task updated.', 'success');
                loadTasks();
            } else {
                showToast(res.message, 'error');
            }
        } catch (err) {
            showToast('Failed to update task.', 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    });

    // Modal Close Handlers
    document.getElementById('editTaskModalClose').addEventListener('click', closeEditTaskModal);
    document.getElementById('editTaskModalCancel').addEventListener('click', closeEditTaskModal);
    document.getElementById('editTaskModal').addEventListener('click', e => {
        if (e.target === document.getElementById('editTaskModal')) closeEditTaskModal();
    });

    // Drag handle pointerdown (delegated on list)
    document.getElementById('taskList').addEventListener('pointerdown', e => {
        const handle = e.target.closest('.task-drag-handle');
        if (!handle) return;
        startTaskDrag(e, handle);
    });

    // Unsaved changes tracker for edit modal save button
    window.resetTaskSaveBtn = initUnsavedChangesTracker(
        ['editTaskTitle', 'editTaskPriority', 'editTaskDue'],
        'saveTaskBtn',
        'saveTaskBtnText'
    );
});