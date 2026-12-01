
<?php

require_once __DIR__ . "/auth_helper.php";

header("Content-Type: application/json; charset=UTF-8");

if (!isset($_SESSION["user_id"])) {
    jsonResponse(
        false,
        "Pengguna belum login.",
        [],
        401
    );
}

jsonResponse(
    true,
    "Session pengguna masih aktif.",
    [
        "id" => (int) $_SESSION["user_id"],
        "name" => $_SESSION["user_name"],
        "email" => $_SESSION["user_email"]
    ]
);
