<?php
// db_connect.php

// --- ¡CONFIGURA TUS CREDENCIALES AQUÍ! ---
$db_host = 'localhost';      // Generalmente 'localhost'
$db_name = 'smartbin_db';    // El nombre de tu base de datos
$db_user = 'exploraplus';           // Tu usuario de la base de datos
$db_pass = 'Dreamers.4988';               // Tu contraseña de la base de datos
// -----------------------------------------

$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO("mysql:host=$db_host;dbname=$db_name;charset=utf8mb4", $db_user, $db_pass, $options);
} catch (\PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Error de conexión a la base de datos.']);
    exit;
}
?>