<?php

require_once __DIR__ . "/../auth/auth_helper.php";
require_once __DIR__ . "/../config/database.php";

date_default_timezone_set("Asia/Makassar");

if (!isset($_SESSION["user_id"])) {
    jsonResponse(false, "Pengguna belum login.", [], 401);
}

requirePost();

$uid = (int) $_SESSION["user_id"];
$data = getRequestData();
$action = $data["action"] ?? "";

function requireAdmin(PDO $pdo, int $uid): void
{
    $s = $pdo->prepare("SELECT is_admin FROM users WHERE id = :id");
    $s->execute(["id" => $uid]);
    if (!(int) $s->fetchColumn()) {
        jsonResponse(false, "Hanya admin yang dapat mengelola soal.", [], 403);
    }
}

function todayDate(): string
{
    return date("Y-m-d");
}

function yesterdayDate(): string
{
    return date("Y-m-d", strtotime("-1 day"));
}

// Rentetan bertambah saat ada aktivitas hari ini, dimulai dari 0
function touchStreak(PDO $pdo, int $uid): void
{
    $stmt = $pdo->prepare("SELECT last_active, current_streak, longest_streak FROM user_stats WHERE user_id = :id");
    $stmt->execute(["id" => $uid]);
    $s = $stmt->fetch();

    if (!$s || $s["last_active"] === todayDate()) {
        return;
    }

    $streak = $s["last_active"] === yesterdayDate() ? ((int) $s["current_streak"] + 1) : 1;
    $longest = max((int) $s["longest_streak"], $streak);

    $pdo->prepare("UPDATE user_stats SET current_streak = :st, longest_streak = :lo, last_active = :d WHERE user_id = :id")
        ->execute(["st" => $streak, "lo" => $longest, "d" => todayDate(), "id" => $uid]);
}

function addXp(PDO $pdo, int $uid, int $amount): void
{
    $pdo->prepare("UPDATE user_stats SET xp = xp + :xp WHERE user_id = :id")
        ->execute(["xp" => $amount, "id" => $uid]);
}

function snapshot(PDO $pdo, int $uid): array
{
    $userQ = $pdo->prepare("SELECT name, email, avatar, is_admin FROM users WHERE id = :id");
    $userQ->execute(["id" => $uid]);
    $u = $userQ->fetch() ?: [];

    $statsQ = $pdo->prepare("SELECT * FROM user_stats WHERE user_id = :id");
    $statsQ->execute(["id" => $uid]);
    $s = $statsQ->fetch() ?: [];

    $taskQ = $pdo->prepare("SELECT id, title, subject, priority, done FROM tasks WHERE user_id = :id ORDER BY id DESC");
    $taskQ->execute(["id" => $uid]);
    $tasks = array_map(fn($t) => [
        "id" => (int) $t["id"],
        "title" => $t["title"],
        "subject" => $t["subject"],
        "priority" => $t["priority"],
        "done" => (bool) $t["done"],
    ], $taskQ->fetchAll());

    $saved = json_decode($s["settings"] ?? "[]", true);
    $settings = array_merge(
        ["theme" => "dark", "reminder" => true, "sound" => true],
        is_array($saved) ? $saved : []
    );

    $lastActive = $s["last_active"] ?? null;
    $streak = in_array($lastActive, [todayDate(), yesterdayDate()], true)
        ? (int) $s["current_streak"]
        : 0;

    // Riwayat dan papan peringkat hanya untuk akun admin (pemantau)
    $isAdmin = (bool) ($u["is_admin"] ?? 0);
    $quizResults = [];
    $leaderboard = [];

    if ($isAdmin) {
        $resQ = $pdo->query("SELECT player_name, score, total, duration_seconds, created_at FROM quiz_history ORDER BY id DESC LIMIT 50");
        $quizResults = array_map(fn($r) => [
            "playerName" => $r["player_name"],
            "score" => (int) $r["score"],
            "total" => (int) $r["total"],
            "duration" => (int) $r["duration_seconds"],
            "date" => $r["created_at"],
        ], $resQ->fetchAll());

        // Papan peringkat: nilai tertinggi, lalu waktu tercepat
        $lbQ = $pdo->query("SELECT player_name, score, total, duration_seconds, created_at FROM quiz_results ORDER BY score DESC, duration_seconds ASC, id ASC LIMIT 10");
        $leaderboard = array_map(fn($r) => [
            "playerName" => $r["player_name"],
            "score" => (int) $r["score"],
            "total" => (int) $r["total"],
            "duration" => (int) $r["duration_seconds"],
            "date" => $r["created_at"],
        ], $lbQ->fetchAll());
    }

    $qQ = $pdo->query("SELECT id, question, option_1, option_2, option_3, option_4, correct, explanation FROM quiz_questions ORDER BY id ASC");
    $questions = array_map(fn($r) => [
        "id" => (int) $r["id"],
        "q" => $r["question"],
        "a" => [$r["option_1"], $r["option_2"], $r["option_3"], $r["option_4"]],
        "correct" => (int) $r["correct"],
        "explain" => $r["explanation"],
    ], $qQ->fetchAll());

    return [
        "questions" => $questions,
        "name" => $u["name"] ?? "Penjelajah",
        "email" => $u["email"] ?? "",
        "isAdmin" => $isAdmin,
        "avatar" => $u["avatar"] ?? null,
        "xp" => (int) ($s["xp"] ?? 0),
        "streak" => $streak,
        "longestStreak" => (int) ($s["longest_streak"] ?? 0),
        "activeToday" => $lastActive === todayDate(),
        "sessions" => (int) ($s["sessions"] ?? 0),
        "focusSeconds" => (int) ($s["focus_seconds"] ?? 0),
        "quizzesDone" => (int) ($s["quizzes_done"] ?? 0),
        "quizCorrect" => (int) ($s["quiz_correct"] ?? 0),
        "quizTotal" => (int) ($s["quiz_total"] ?? 0),
        "settings" => $settings,
        "tasks" => $tasks,
        "quizResults" => $quizResults,
        "leaderboard" => $leaderboard,
    ];
}

try {
    switch ($action) {
        case "get":
            break;

        case "add_task":
            $title = trim((string) ($data["title"] ?? ""));
            $subject = trim((string) ($data["subject"] ?? "")) ?: "Pribadi";
            $priority = in_array($data["priority"] ?? "", ["Low", "Medium", "High", "Today"], true)
                ? $data["priority"]
                : "Medium";

            if ($title === "" || mb_strlen($title) > 200 || mb_strlen($subject) > 100) {
                jsonResponse(false, "Judul tugas wajib diisi (maks. 200 karakter).", [], 422);
            }

            $pdo->prepare("INSERT INTO tasks (user_id, title, subject, priority) VALUES (:u, :t, :s, :p)")
                ->execute(["u" => $uid, "t" => $title, "s" => $subject, "p" => $priority]);
            break;

        case "toggle_task":
            $id = (int) ($data["id"] ?? 0);
            $done = !empty($data["done"]) ? 1 : 0;

            $q = $pdo->prepare("SELECT xp_claimed FROM tasks WHERE id = :id AND user_id = :u");
            $q->execute(["id" => $id, "u" => $uid]);
            $task = $q->fetch();

            if (!$task) {
                jsonResponse(false, "Tugas tidak ditemukan.", [], 404);
            }

            $pdo->prepare("UPDATE tasks SET done = :d WHERE id = :id AND user_id = :u")
                ->execute(["d" => $done, "id" => $id, "u" => $uid]);

            if ($done) {
                // XP tugas hanya didapat sekali per tugas
                if (!(int) $task["xp_claimed"]) {
                    $pdo->prepare("UPDATE tasks SET xp_claimed = 1 WHERE id = :id")->execute(["id" => $id]);
                    addXp($pdo, $uid, 25);
                }
                touchStreak($pdo, $uid);
            }
            break;

        case "delete_task":
            $pdo->prepare("DELETE FROM tasks WHERE id = :id AND user_id = :u")
                ->execute(["id" => (int) ($data["id"] ?? 0), "u" => $uid]);
            break;

        case "focus_complete":
            $seconds = min(max((int) ($data["seconds"] ?? 0), 0), 7200);
            if ($seconds < 60) {
                jsonResponse(false, "Sesi fokus terlalu singkat.", [], 422);
            }

            $pdo->prepare("UPDATE user_stats SET sessions = sessions + 1, focus_seconds = focus_seconds + :sec WHERE user_id = :id")
                ->execute(["sec" => $seconds, "id" => $uid]);
            addXp($pdo, $uid, 50);
            touchStreak($pdo, $uid);
            break;

        case "quiz_finish":
            $total = min(max((int) ($data["total"] ?? 0), 1), 50);
            $score = min(max((int) ($data["score"] ?? 0), 0), $total);

            $playerName = trim((string) ($data["player_name"] ?? ""));
            if ($playerName === "" || mb_strlen($playerName) > 100) {
                jsonResponse(false, "Nama pemain wajib diisi (maks. 100 karakter).", [], 422);
            }

            $duration = min(max((int) ($data["duration"] ?? 0), 0), 14400);

            // Satu akun hanya punya satu hasil: pengerjaan baru menggantikan yang lama
            // Riwayat: setiap pengerjaan dicatat dan tidak ikut terhapus saat reset papan peringkat
            $pdo->prepare("INSERT INTO quiz_history (user_id, player_name, score, total, duration_seconds) VALUES (:u, :n, :s, :t, :d)")
                ->execute(["u" => $uid, "n" => $playerName, "s" => $score, "t" => $total, "d" => $duration]);

            // Papan peringkat: satu baris per akun
            $pdo->prepare("INSERT INTO quiz_results (user_id, player_name, score, total, duration_seconds)
                VALUES (:u, :n, :s, :t, :d)
                ON DUPLICATE KEY UPDATE player_name = VALUES(player_name), score = VALUES(score),
                    total = VALUES(total), duration_seconds = VALUES(duration_seconds), created_at = CURRENT_TIMESTAMP")
                ->execute(["u" => $uid, "n" => $playerName, "s" => $score, "t" => $total, "d" => $duration]);

            $pdo->prepare("UPDATE user_stats SET quizzes_done = quizzes_done + 1, quiz_correct = quiz_correct + :sc, quiz_total = quiz_total + :tt WHERE user_id = :id")
                ->execute(["sc" => $score, "tt" => $total, "id" => $uid]);

            // XP hanya untuk soal yang belum pernah dijawab benar sebelumnya
            $newCorrect = 0;
            $ins = $pdo->prepare("INSERT IGNORE INTO quiz_correct (user_id, question_id) VALUES (:u, :q)");
            foreach (array_unique(array_map("intval", (array) ($data["correct_ids"] ?? []))) as $qid) {
                if ($qid > 0) {
                    $ins->execute(["u" => $uid, "q" => $qid]);
                    $newCorrect += $ins->rowCount();
                }
            }
            addXp($pdo, $uid, $newCorrect * 50);
            touchStreak($pdo, $uid);
            break;

        case "update_profile":
            $name = trim((string) ($data["name"] ?? ""));
            if ($name === "" || mb_strlen($name) > 100) {
                jsonResponse(false, "Nama tampilan wajib diisi (maks. 100 karakter).", [], 422);
            }
            $pdo->prepare("UPDATE users SET name = :n WHERE id = :id")->execute(["n" => $name, "id" => $uid]);
            $_SESSION["user_name"] = $name;
            break;

        case "avatar":
            $image = (string) ($data["image"] ?? "");
            if (!preg_match('/^data:image\/(png|jpe?g|webp|gif);base64,/', $image) || strlen($image) > 2000000) {
                jsonResponse(false, "Foto harus berupa gambar (maks. sekitar 1,5 MB).", [], 422);
            }
            $pdo->prepare("UPDATE users SET avatar = :a WHERE id = :id")->execute(["a" => $image, "id" => $uid]);
            break;

        case "settings":
            $incoming = is_array($data["settings"] ?? null) ? $data["settings"] : [];
            $clean = [];
            if (isset($incoming["theme"]) && in_array($incoming["theme"], ["dark", "light"], true)) {
                $clean["theme"] = $incoming["theme"];
            }
            if (isset($incoming["reminder"])) {
                $clean["reminder"] = (bool) $incoming["reminder"];
            }
            if (isset($incoming["sound"])) {
                $clean["sound"] = (bool) $incoming["sound"];
            }

            $sq = $pdo->prepare("SELECT settings FROM user_stats WHERE user_id = :id");
            $sq->execute(["id" => $uid]);
            $saved = json_decode((string) ($sq->fetchColumn() ?: "[]"), true);
            $merged = array_merge(is_array($saved) ? $saved : [], $clean);

            $pdo->prepare("UPDATE user_stats SET settings = :s WHERE user_id = :id")
                ->execute(["s" => json_encode($merged), "id" => $uid]);
            break;

        case "reset":
            $pdo->prepare("DELETE FROM tasks WHERE user_id = :id")->execute(["id" => $uid]);
            $pdo->prepare("DELETE FROM quiz_results WHERE user_id = :id")->execute(["id" => $uid]);
            $pdo->prepare("DELETE FROM quiz_history WHERE user_id = :id")->execute(["id" => $uid]);
            $pdo->prepare("DELETE FROM quiz_correct WHERE user_id = :id")->execute(["id" => $uid]);
            $pdo->prepare("UPDATE user_stats SET xp = 0, current_streak = 0, longest_streak = 0, last_active = NULL, sessions = 0, focus_seconds = 0, quizzes_done = 0, quiz_correct = 0, quiz_total = 0 WHERE user_id = :id")
                ->execute(["id" => $uid]);
            break;

        case "reset_leaderboard":
            requireAdmin($pdo, $uid);
            $pdo->query("DELETE FROM quiz_results");
            break;

        case "add_question":
            requireAdmin($pdo, $uid);

            $question = trim((string) ($data["question"] ?? ""));
            $options = is_array($data["options"] ?? null)
                ? array_map(fn($o) => trim((string) $o), $data["options"])
                : [];
            $correct = (int) ($data["correct"] ?? -1);
            $explanation = trim((string) ($data["explanation"] ?? ""));

            $invalidOption = count(array_filter($options, fn($o) => $o === "" || mb_strlen($o) > 255)) > 0;
            if (mb_strlen($question) < 5 || mb_strlen($question) > 500 || count($options) !== 4 || $invalidOption
                || $correct < 0 || $correct > 3 || mb_strlen($explanation) > 500) {
                jsonResponse(false, "Data soal belum lengkap atau terlalu panjang.", [], 422);
            }

            $pdo->prepare("INSERT INTO quiz_questions (question, option_1, option_2, option_3, option_4, correct, explanation) VALUES (:q, :o1, :o2, :o3, :o4, :c, :e)")
                ->execute([
                    "q" => $question, "o1" => $options[0], "o2" => $options[1],
                    "o3" => $options[2], "o4" => $options[3], "c" => $correct, "e" => $explanation,
                ]);
            break;

        case "delete_question":
            requireAdmin($pdo, $uid);
            $pdo->prepare("DELETE FROM quiz_questions WHERE id = :id")
                ->execute(["id" => (int) ($data["id"] ?? 0)]);
            break;

        default:
            jsonResponse(false, "Aksi tidak dikenal.", [], 400);
    }

    jsonResponse(true, "OK", snapshot($pdo, $uid));

} catch (PDOException $e) {
    error_log($e->getMessage());
    jsonResponse(false, "Terjadi kesalahan pada server.", [], 500);
}
