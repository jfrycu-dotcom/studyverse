
<?php

$host = "localhost";
$username = "root";
$password = "";
$database = "studyverse_db";

try {
    $pdo = new PDO(
        "mysql:host=$host;dbname=$database;charset=utf8mb4",
        $username,
        $password
    );

    $pdo->setAttribute(
        PDO::ATTR_ERRMODE,
        PDO::ERRMODE_EXCEPTION
    );

    $pdo->setAttribute(
        PDO::ATTR_DEFAULT_FETCH_MODE,
        PDO::FETCH_ASSOC
    );
} catch (PDOException $e) {
    error_log($e->getMessage());

    http_response_code(500);
    exit("Koneksi ke database gagal. Silakan coba kembali.");
}
