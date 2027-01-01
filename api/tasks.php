<?php
require_once __DIR__ . '/../includes/response.php';
require_once __DIR__ . '/../includes/auth_guard.php';
require_once __DIR__ . '/../includes/csrf.php';
require_once __DIR__ . '/../includes/validate.php';
require_once __DIR__ . '/../config/db.php';

require_user_api();

$userId = $_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    $headers = getallheaders();
    $csrfToken = $headers['X-CSRF-Token'] ?? '';
    if (!csrf_verify($csrfToken)) {
        json_response(null, 'Invalid CSRF token.', false, 403);
    }
}

try {
    if ($method === 'GET') {
        $stmt = $pdo->prepare("
            SELECT id, title, priority, due_date, completed, sort_order, created_at
            FROM tasks
            WHERE user_id = ?
            ORDER BY sort_order ASC, created_at DESC, id DESC
        ");
        $stmt->execute([$userId]);
        $tasks = $stmt->fetchAll();

        foreach ($tasks as &$task) {
            $task['completed'] = (bool)$task['completed'];
        }

        json_response($tasks, 'Tasks fetched successfully.', true, 200);

    } elseif ($method === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!$input) {
            json_response(null, 'Invalid JSON payload.', false, 400);
        }

        $action = $input['action'] ?? 'create';

        if ($action === 'create') {
            $title = validate_max_length($input['title'] ?? '', 255, 'Task title');
            if (!$title) json_response(null, 'Task title is required.', false, 400);

            $priority = validate_enum($input['priority'] ?? 'medium', ['high', 'medium', 'low'], 'Priority');
            $dueDate = validate_future_or_today(validate_date($input['due_date'] ?? '', 'Due Date', false), 'Due Date');

            $pdo->beginTransaction();
            try {
                // Lock user's rows so concurrent creates get sequential sort_order
                $maxStmt = $pdo->prepare("SELECT COALESCE(MAX(sort_order), -1) FROM tasks WHERE user_id = ? FOR UPDATE");
                $maxStmt->execute([$userId]);
                $nextOrder = (int)$maxStmt->fetchColumn() + 1;

                $stmt = $pdo->prepare("
                    INSERT INTO tasks (user_id, title, priority, due_date, sort_order)
                    VALUES (?, ?, ?, ?, ?)
                ");
                $stmt->execute([$userId, $title, $priority, $dueDate, $nextOrder]);
                $newId = $pdo->lastInsertId();

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(['id' => $newId, 'sort_order' => $nextOrder], 'Task created successfully.', true, 200);

        } elseif ($action === 'update') {
            $id = (int)($input['id'] ?? 0);
            if (!$id) json_response(null, 'Task ID is required.', false, 400);

            $title = validate_max_length($input['title'] ?? '', 255, 'Task title');
            if (!$title) json_response(null, 'Task title is required.', false, 400);

            $priority = validate_enum($input['priority'] ?? 'medium', ['high', 'medium', 'low'], 'Priority');
            $dueDate = validate_date($input['due_date'] ?? '', 'Due Date', false);

            $pdo->beginTransaction();
            try {
                $lockStmt = $pdo->prepare("SELECT due_date FROM tasks WHERE id = ? AND user_id = ? FOR UPDATE");
                $lockStmt->execute([$id, $userId]);
                $existing = $lockStmt->fetch();

                if (!$existing) {
                    $pdo->rollBack();
                    json_response(null, 'Task not found or unauthorized.', false, 404);
                }

                $storedDue = $existing['due_date']; // string|null
                $dueChanged = (string)($dueDate ?? '') !== (string)($storedDue ?? '');

                // Past due dates are rejected only when they were actually changed.
                // This lets users edit other fields on already-overdue tasks.
                if ($dueDate && $dueChanged) {
                    $dueDate = validate_future_or_today($dueDate, 'Due Date');
                } elseif (!$dueChanged) {
                    // Preserve stored value verbatim (may be a past date)
                    $dueDate = $storedDue;
                }

                $stmt = $pdo->prepare("UPDATE tasks SET title = ?, priority = ?, due_date = ? WHERE id = ? AND user_id = ?");
                $stmt->execute([$title, $priority, $dueDate, $id, $userId]);

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(null, 'Task updated successfully.', true, 200);

        } elseif ($action === 'toggle') {
            $id = (int)($input['id'] ?? 0);
            if (!$id) json_response(null, 'Task ID is required.', false, 400);

            $stmt = $pdo->prepare("SELECT completed FROM tasks WHERE id = ? AND user_id = ? LIMIT 1");
            $stmt->execute([$id, $userId]);
            $task = $stmt->fetch();

            if (!$task) {
                json_response(null, 'Task not found.', false, 404);
            }

            $newStatus = $task['completed'] ? 0 : 1;
            $updateStmt = $pdo->prepare("UPDATE tasks SET completed = ? WHERE id = ? AND user_id = ?");
            $updateStmt->execute([$newStatus, $id, $userId]);

            json_response(['completed' => (bool)$newStatus], 'Task toggled.', true, 200);

        } elseif ($action === 'delete') {
            $id = (int)($input['id'] ?? 0);
            if (!$id) json_response(null, 'Task ID is required.', false, 400);

            $stmt = $pdo->prepare("DELETE FROM tasks WHERE id = ? AND user_id = ?");
            $stmt->execute([$id, $userId]);

            if ($stmt->rowCount() === 0) {
                json_response(null, 'Task not found or already deleted.', false, 404);
            }

            json_response(null, 'Task deleted successfully.', true, 200);

        } elseif ($action === 'reorder') {
            $ids = $input['ids'] ?? null;

            if (!is_array($ids) || count($ids) === 0) {
                json_response(null, 'No task order provided.', false, 400);
            }

            // Cast, reject invalid, and reject duplicates
            $cleanIds = [];
            foreach ($ids as $raw) {
                $n = (int)$raw;
                if ($n <= 0) {
                    json_response(null, 'Invalid task ID in order.', false, 400);
                }
                $cleanIds[] = $n;
            }
            if (count($cleanIds) !== count(array_unique($cleanIds))) {
                json_response(null, 'Duplicate task IDs in order.', false, 400);
            }

            $pdo->beginTransaction();
            try {
                // Verify all IDs belong to the current user
                $placeholders = implode(',', array_fill(0, count($cleanIds), '?'));
                $checkStmt = $pdo->prepare("
                    SELECT id FROM tasks
                    WHERE user_id = ? AND id IN ($placeholders)
                    FOR UPDATE
                ");
                $checkStmt->execute(array_merge([$userId], $cleanIds));
                $owned = $checkStmt->fetchAll(PDO::FETCH_COLUMN);

                if (count($owned) !== count($cleanIds)) {
                    $pdo->rollBack();
                    json_response(null, 'One or more tasks were not found or are not yours.', false, 403);
                }

                $updateStmt = $pdo->prepare("UPDATE tasks SET sort_order = ? WHERE id = ? AND user_id = ?");
                foreach ($cleanIds as $index => $taskId) {
                    $updateStmt->execute([$index, $taskId, $userId]);
                }

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(null, 'Task order saved.', true, 200);
        }
    }
} catch (Exception $e) {
    json_error($e);
}