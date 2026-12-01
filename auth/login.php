
<?php

require_once __DIR__ . "/auth_helper.php";
require_once __DIR__ . "/../config/database.php";

requirePost();

$data = getRequestData();

$email = trim($data["email"] ?? "");
$password = $data["password"] ?? "";

// Validasi input
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || !is_string($password) || $password === "") {
    jsonResponse(
        false,
        "Email atau kata sandi tidak valid.",
        [],
        422
    );
}

try {
    // Mencari akun berdasarkan email
    $query = $pdo->prepare(
        "SELECT id, name, email, password
         FROM users
         WHERE email = :email
         LIMIT 1"
    );

    $query->execute([
        "email" => $email
    ]);

    $user = $query->fetch();

    // Memeriksa password
    if (!$user || !password_verify($password, $user["password"])) {
        jsonResponse(
            false,
            "Email atau kata sandi salah.",
            [],
            401
        );
    }

    // Memperbarui hash jika algoritma password sudah perlu diperbarui
    if (password_needs_rehash($user["password"], PASSWORD_DEFAULT)) {
        $newHash = password_hash($password, PASSWORD_DEFAULT);

        $updatePassword = $pdo->prepare(
            "UPDATE users SET password = :password WHERE id = :id"
        );

        $updatePassword->execute([
            "password" => $newHash,
            "id" => $user["id"]
        ]);
    }

    // Membuat ulang ID session
    session_regenerate_id(true);

    $_SESSION["user_id"] = (int) $user["id"];
    $_SESSION["user_name"] = $user["name"];
    $_SESSION["user_email"] = $user["email"];

    jsonResponse(
        true,
        "Login berhasil. Selamat datang kembali!",
        [
            "id" => (int) $user["id"],
            "name" => $user["name"],
            "email" => $user["email"]
        ]
    );
} catch (PDOException $e) {

    error_log($e->getMessage());

    jsonResponse(
        false,
        "Terjadi kesalahan pada server.",
        [],
        500
    );
}
