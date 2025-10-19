<?php
// create_admin.php
require 'db_connect.php'; // Asegúrate de que la ruta es correcta

$admin_user = 'ALEX'; // El nombre de usuario de tu admin
$admin_pass = 'admin'; // ¡CAMBIA ESTO!

// Hasheamos la contraseña de forma segura
$hashed_password = password_hash($admin_pass, PASSWORD_DEFAULT);

try {
    // CORRECCIÓN: Se usan marcadores únicos (:pass1 y :pass2)
    $stmt = $pdo->prepare(
        "INSERT INTO users (username, password, is_admin, achievements) 
         VALUES (:user, :pass1, 1, :achievements)
         ON DUPLICATE KEY UPDATE password = :pass2, is_admin = 1"
    );
    
    // CORRECCIÓN: Se vinculan ambos marcadores de contraseña al mismo valor
    $stmt->execute([
        ':user' => $admin_user,
        ':pass1' => $hashed_password,
        ':pass2' => $hashed_password,
        ':achievements' => json_encode([true, true, true, true, true])
    ]);

    echo "¡Usuario administrador '{$admin_user}' creado/actualizado con éxito!";

} catch (PDOException $e) {
    echo "Error: " . $e->getMessage();
}
?>