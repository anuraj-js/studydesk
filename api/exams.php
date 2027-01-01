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
            SELECT id, name, subject, exam_date as date, exam_time as time,
                   type, topics_enabled
            FROM exams
            WHERE user_id = ?
            ORDER BY exam_date ASC, exam_time ASC, id ASC
        ");
        $stmt->execute([$userId]);
        $exams = $stmt->fetchAll();

        foreach ($exams as &$exam) {
            $exam['topics_enabled'] = (bool)$exam['topics_enabled'];

            $topicStmt = $pdo->prepare("
                SELECT id, text, completed, sort_order
                FROM topics
                WHERE exam_id = ?
                ORDER BY sort_order ASC, created_at ASC, id ASC
            ");
            $topicStmt->execute([$exam['id']]);
            $topics = $topicStmt->fetchAll();

            foreach ($topics as &$topic) {
                $topic['completed'] = (bool)$topic['completed'];
            }
            $exam['topics'] = $topics;
        }
        unset($exam, $topic);

        json_response($exams, 'Exams fetched successfully.', true, 200);

    } elseif ($method === 'POST') {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!$input) json_response(null, 'Invalid JSON payload.', false, 400);

        $action = $input['action'] ?? '';

        if ($action === 'create') {
            $type = validate_enum($input['type'] ?? 'exam', ['exam', 'event'], 'Type');
            $topicsEnabled = !empty($input['topics_enabled']) ? 1 : 0;

            $name = '';
            if ($type === 'exam') {
                $name = validate_max_length($input['name'] ?? '', 255, 'Exam name');
                if (!$name) json_response(null, 'Exam name is required.', false, 400);
            }

            $subject = validate_max_length($input['subject'] ?? '', 255, 'Subject');
            if (!$subject) json_response(null, 'Subject is required.', false, 400);

            $date = validate_date($input['date'] ?? '', 'Exam Date');
            $time = validate_time($input['time'] ?? '', 'Exam Time');

            // Past date/time rejected on create for both exams and events
            validate_future_datetime($date, $time, 'Exam date and time');

            $stmt = $pdo->prepare("
                INSERT INTO exams (user_id, type, name, subject, exam_date, exam_time, topics_enabled)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([$userId, $type, $name, $subject, $date, $time, $topicsEnabled]);

            json_response(['id' => $pdo->lastInsertId()], 'Exam created successfully.', true, 200);

        } elseif ($action === 'update') {
            $id = (int)($input['id'] ?? 0);
            if (!$id) json_response(null, 'Exam ID is required.', false, 400);

            $pdo->beginTransaction();
            try {
                $lockStmt = $pdo->prepare("
                    SELECT type, exam_date as date, exam_time as time
                    FROM exams
                    WHERE id = ? AND user_id = ?
                    FOR UPDATE
                ");
                $lockStmt->execute([$id, $userId]);
                $existing = $lockStmt->fetch();

                if (!$existing) {
                    $pdo->rollBack();
                    json_response(null, 'Exam not found or unauthorized.', false, 404);
                }

                // Type is locked once created
                if (isset($input['type']) && $input['type'] !== '' && $input['type'] !== $existing['type']) {
                    $pdo->rollBack();
                    json_response(null, 'The exam type cannot be changed after creation.', false, 400);
                }

                $type = $existing['type'];

                $name = '';
                if ($type === 'exam') {
                    $name = validate_max_length($input['name'] ?? '', 255, 'Exam name');
                    if (!$name) {
                        $pdo->rollBack();
                        json_response(null, 'Exam name is required.', false, 400);
                    }
                }

                $subject = validate_max_length($input['subject'] ?? '', 255, 'Subject');
                if (!$subject) {
                    $pdo->rollBack();
                    json_response(null, 'Subject is required.', false, 400);
                }

                $date = validate_date($input['date'] ?? '', 'Exam Date');
                $time = validate_time($input['time'] ?? '', 'Exam Time');
                $topicsEnabled = !empty($input['topics_enabled']) ? 1 : 0;

                $storedDate = $existing['date'];
                $storedTime = $existing['time'];
                $dateTimeChanged = ($date !== $storedDate) || ($time !== $storedTime);

                // Only reject past date/time when it actually changed.
                // Keeps editing name/subject/topics on already-past exams possible.
                if ($dateTimeChanged) {
                    validate_future_datetime($date, $time, 'Exam date and time');
                }

                $stmt = $pdo->prepare("
                    UPDATE exams
                    SET name = ?, subject = ?, exam_date = ?, exam_time = ?, topics_enabled = ?
                    WHERE id = ? AND user_id = ?
                ");
                $stmt->execute([$name, $subject, $date, $time, $topicsEnabled, $id, $userId]);

                $pdo->commit();
            } catch (Exception $e) {
                $pdo->rollBack();
                throw $e;
            }

            json_response(null, 'Exam updated successfully.', true, 200);

        } elseif ($action === 'delete') {
            $id = (int)($input['id'] ?? 0);
            if (!$id) json_response(null, 'Exam ID is required.', false, 400);

            $stmt = $pdo->prepare("DELETE FROM exams WHERE id = ? AND user_id = ?");
            $stmt->execute([$id, $userId]);

            if ($stmt->rowCount() === 0) {
                json_response(null, 'Exam not found or already deleted.', false, 404);
            }

            json_response(null, 'Exam deleted successfully.', true, 200);
        }
    }
} catch (Exception $e) {
    json_error($e);
}