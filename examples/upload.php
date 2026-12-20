<?php
/**
 * Example for the "uploadUrl" option: stores one image and answers {"url": "..."}.
 * Put it where only logged-in editors can reach it, and change the two places marked CHANGE.
 */
session_start();
header('Content-Type: application/json');

function fail(int $status, string $message): void
{
    http_response_code($status);
    exit(json_encode(['error' => $message]));
}

// CHANGE: your own login and CSRF check. Without it, anybody could upload files.
if (empty($_SESSION['user_id'])) {
    fail(403, 'Please log in first.');
}
if (!hash_equals($_SESSION['csrf'] ?? '', (string) ($_POST['csrf'] ?? '')) || empty($_SESSION['csrf'])) {
    fail(403, 'Please reload the page and try again.');
}

// CHANGE: folder for the images and its public address.
$folder = __DIR__ . '/uploads';
$public = '/uploads';

$file = $_FILES['file'] ?? null;
if (!$file || $file['error'] !== UPLOAD_ERR_OK) {
    fail(400, 'No image received.');
}
if ($file['size'] > 5 * 1024 * 1024) {
    fail(413, 'This image is larger than 5 MB.');
}

// The real type of the file decides, not the name or type sent by the browser.
$types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp', 'image/avif' => 'avif'];
$type = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
if (!isset($types[$type])) {
    fail(415, 'Please choose a JPG, PNG, GIF, WEBP or AVIF image.');
}

$name = bin2hex(random_bytes(12)) . '.' . $types[$type];
if ((!is_dir($folder) && !mkdir($folder, 0755, true)) || !move_uploaded_file($file['tmp_name'], "$folder/$name")) {
    fail(500, 'The image could not be saved.');
}

echo json_encode(['url' => "$public/$name"]);
