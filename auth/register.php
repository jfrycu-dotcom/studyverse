
<?php

require_once __DIR__ . "/auth_helper.php";
require_once __DIR__ . "/../config/database.php";

requirePost();

$data = getRequestData();

$name = trim($data["name"] ?? "");
$email = trim($data["email"] ?? "");
$password = $data["password"] ?? "";

// Validasi nama
if ($name === "" || mb_strlen($name) > 100) {
    jsonResponse(
        false,
        "Nama wajib diisi dan maksimal 100 karakter.",
        [],
        422
    );
}

// Validasi email
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 150) {
    jsonResponse(
        false,
        "Alamat email tidak valid.",
        [],
        422
    );
}

// Validasi password
if (!is_string($password) || strlen($password) < 8) {
    jsonResponse(
        false,
        "Kata sandi minimal harus 8 karakter.",
        [],
        422
    );
}

try {
    // Memulai transaksi database
    $pdo->beginTransaction();

    // Memeriksa email yang sudah terdaftar
    $checkEmail = $pdo->prepare(
        "SELECT id FROM users WHERE email = :email LIMIT 1"
    );

    $checkEmail->execute([
        "email" => $email
    ]);

    if ($checkEmail->fetch()) {
        $pdo->rollBack();

        jsonResponse(
            false,
            "Email sudah terdaftar. Silakan gunakan email lain.",
            [],
            409
        );
    }

    // Mengamankan password
    $hashedPassword = password_hash(
        $password,
        PASSWORD_DEFAULT
    );

    // Menyimpan akun pengguna
    $insertUser = $pdo->prepare(
        "INSERT INTO users (name, email, password)
         VALUES (:name, :email, :password)"
    );

    $insertUser->execute([
        "name" => $name,
        "email" => $email,
        "password" => $hashedPassword
    ]);

    // Mengambil ID pengguna yang baru dibuat
    $userId = (int) $pdo->lastInsertId();

    // Membuat statistik awal pengguna
    $insertStats = $pdo->prepare(
        "INSERT INTO user_stats
         (user_id, xp, current_streak, longest_streak)
         VALUES (:user_id, 0, 0, 0)"
    );

    $insertStats->execute([
        "user_id" => $userId
    ]);

    // Menyelesaikan transaksi
    $pdo->commit();

    // Membuat session pengguna
    session_regenerate_id(true);

    $_SESSION["user_id"] = $userId;
    $_SESSION["user_name"] = $name;
    $_SESSION["user_email"] = $email;

    jsonResponse(
        true,
        "Pendaftaran berhasil. Selamat datang di StudyVerse!",
        [
            "id" => $userId,
            "name" => $name,
            "email" => $email
        ],
        201
    );

} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log($e->getMessage());

    // Menangani kemungkinan email didaftarkan bersamaan
    if ($e->getCode() === "23000") {
        jsonResponse(
            false,
            "Email sudah digunakan.",
            [],
            409
        );
    }

    jsonResponse(
        false,
        "Pendaftaran gagal. Silakan coba kembali.",
        [],
        500
    );
}
