
<?php

// Memulai session jika belum aktif
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        "lifetime" => 0,
        "path" => "/",
        "secure" => !empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off",
        "httponly" => true,
        "samesite" => "Lax"
    ]);

    session_start();
}

// Mengatur respons JSON
function jsonResponse($success, $message, $data = [], $statusCode = 200)
{
    http_response_code($statusCode);

    header("Content-Type: application/json; charset=UTF-8");

    echo json_encode([
        "success" => $success,
        "message" => $message,
        "data" => $data
    ]);

    exit;
}

// Memastikan request menggunakan POST
function requirePost()
{
    if ($_SERVER["REQUEST_METHOD"] !== "POST") {
        jsonResponse(
            false,
            "Metode permintaan tidak diizinkan.",
            [],
            405
        );
    }
}
// Mengambil data JSON atau FormData dari request
function getRequestData()
{
    $contentType = $_SERVER["CONTENT_TYPE"] ?? "";

    if (stripos($contentType, "application/json") !== false) {
        $rawData = file_get_contents("php://input");
        $data = json_decode($rawData, true);

        return is_array($data) ? $data : [];
    }

    return $_POST;
}
