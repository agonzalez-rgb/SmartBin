<?php
// admin/login.php
session_start();
require '../db_connect.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';
    $stmt = $pdo->prepare("SELECT * FROM users WHERE username = :username AND is_admin = 1");
    $stmt->execute([':username' => $username]);
    $admin = $stmt->fetch();
    if ($admin && password_verify($password, $admin['password'])) {
        $_SESSION['admin_logged_in'] = true;
        echo json_encode(['success' => true]);
    } else {
        http_response_code(401);
        echo json_encode(['error' => 'Credenciales incorrectas.']);
    }
    exit;
}
header('Content-Type: application/javascript');
?>
const isLoggedIn = <?php echo isset($_SESSION['admin_logged_in']) && $_SESSION['admin_logged_in'] === true ? 'true' : 'false'; ?>;
if (isLoggedIn) {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('dashboard-container').classList.remove('hidden');
} else {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('dashboard-container').classList.add('hidden');
}