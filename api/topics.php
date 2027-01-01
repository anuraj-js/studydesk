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
    if ($method === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!$input) json_response(null, 'Invalid JSON payload.', false, 400);

        $action = $input['action'] ?? '';
        $examId = (int)($input['exam_id'] ?? 0);

        // Verify the exam belongs to the current user
        $checkStmt = $pdo->prepare("SELECT id FROM exams WHERE id = ? AND user_id = ? LIMIT 1");
        $checkStmt->execute([$examId, $userId]);
        if (!$checkStmt->fetch()) {
            json_response(null, 'Exam not found or unauthorized.', false, 403);
        }

        if ($action === 'add') {
            $text = validate_max_length($input['text'] ?? '', 500, 'Topic text');
            if (!$text) json_response(null, 'Topic text is required.', false, 400);

            $pdo->beginTransaction();
            try {
                $maxStmt = $pdo->prepare("SELECT COALESCE(MAX(sort_order), -1) FROM topics WHERE exam_id = ? FOR UPDATE");
                $maxStmt->execute([$examId]);
                $nextOrder = (int)$maxStmt->fetchColumn() + 1;

                $stmt = $pdo->prepare("INSERT INTO topics (exam_id, text, sort_order) VALUES (?, ?, ?)");
                $stmt->execute([$examId, $text, $nextOrder]);
                $newId = $pdo->lastInsertId();

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(['id' => $newId, 'sort_order' => $nextOrder], 'Topic added.', true, 200);

        } elseif ($action === 'update') {
            $topicId = (int)($input['id'] ?? 0);
            if (!$topicId) json_response(null, 'Topic ID is required.', false, 400);

            $text = validate_max_length($input['text'] ?? '', 500, 'Topic text');
            if (!$text) json_response(null, 'Topic text is required.', false, 400);

            $stmt = $pdo->prepare("UPDATE topics SET text = ? WHERE id = ? AND exam_id = ?");
            $stmt->execute([$text, $topicId, $examId]);

            if ($stmt->rowCount() === 0) {
                $check = $pdo->prepare("SELECT id FROM topics WHERE id = ? AND exam_id = ?");
                $check->execute([$topicId, $examId]);
                if (!$check->fetch()) {
                    json_response(null, 'Topic not found.', false, 404);
                }
            }

            json_response(null, 'Topic updated.', true, 200);

        } elseif ($action === 'toggle') {
            $topicId = (int)($input['id'] ?? 0);

            $stmt = $pdo->prepare("SELECT completed FROM topics WHERE id = ? AND exam_id = ? LIMIT 1");
            $stmt->execute([$topicId, $examId]);
            $topic = $stmt->fetch();

            if (!$topic) json_response(null, 'Topic not found.', false, 404);

            $newStatus = $topic['completed'] ? 0 : 1;
            $updateStmt = $pdo->prepare("UPDATE topics SET completed = ? WHERE id = ? AND exam_id = ?");
            $updateStmt->execute([$newStatus, $topicId, $examId]);

            json_response(['completed' => (bool)$newStatus], 'Topic toggled.', true, 200);

        } elseif ($action === 'delete') {
            $topicId = (int)($input['id'] ?? 0);

            $stmt = $pdo->prepare("DELETE FROM topics WHERE id = ? AND exam_id = ?");
            $stmt->execute([$topicId, $examId]);

            if ($stmt->rowCount() === 0) {
                json_response(null, 'Topic not found or already deleted.', false, 404);
            }
            json_response(null, 'Topic deleted.', true, 200);

        } elseif ($action === 'reorder') {
            $ids = $input['ids'] ?? null;

            if (!is_array($ids) || count($ids) === 0) {
                json_response(null, 'No topic order provided.', false, 400);
            }

            $cleanIds = [];
            foreach ($ids as $raw) {
                $n = (int)$raw;
                if ($n <= 0) {
                    json_response(null, 'Invalid topic ID in order.', false, 400);
                }
                $cleanIds[] = $n;
            }
            if (count($cleanIds) !== count(array_unique($cleanIds))) {
                json_response(null, 'Duplicate topic IDs in order.', false, 400);
            }

            $pdo->beginTransaction();
            try {
                // Verify all IDs belong to this exam
                $placeholders = implode(',', array_fill(0, count($cleanIds), '?'));
                $checkStmt = $pdo->prepare("
                    SELECT id FROM topics
                    WHERE exam_id = ? AND id IN ($placeholders)
                    FOR UPDATE
                ");
                $checkStmt->execute(array_merge([$examId], $cleanIds));
                $owned = $checkStmt->fetchAll(PDO::FETCH_COLUMN);

                if (count($owned) !== count($cleanIds)) {
                    $pdo->rollBack();
                    json_response(null, 'One or more topics were not found or do not belong to this exam.', false, 403);
                }

                $updateStmt = $pdo->prepare("UPDATE topics SET sort_order = ? WHERE id = ? AND exam_id = ?");
                foreach ($cleanIds as $index => $topicId) {
                    $updateStmt->execute([$index, $topicId, $examId]);
                }

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(null, 'Topic order saved.', true, 200);
        }
    }
} catch (Exception $e) {
    json_error($e);
}