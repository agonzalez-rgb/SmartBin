<?php
// api.php
header('Content-Type: application/json');
require 'db_connect.php';

$data = json_decode(file_get_contents('php://input'), true);
$action = $data['action'] ?? null;

try {
    switch ($action) {
        case 'loadUsers':
            $stmt = $pdo->query("SELECT u.username as label, fd.descriptor FROM users u JOIN face_descriptors fd ON fd.user_id = u.id");
            $users = $stmt->fetchAll(PDO::FETCH_GROUP);
            $labeledDescriptors = [];
            foreach ($users as $label => $descriptors) {
                $labeledDescriptors[] = [
                    'label' => $label,
                    'descriptors' => array_map(fn($d) => json_decode($d['descriptor']), $descriptors)
                ];
            }
            echo json_encode($labeledDescriptors);
            break;

        case 'register':
            $username = $data['name'] ?? null; $descriptor = $data['descriptor'] ?? null;
            if (!$username || !$descriptor) throw new Exception('Faltan datos para el registro.');
            $pdo->beginTransaction();
            $stmt = $pdo->prepare("INSERT INTO users (username, achievements) VALUES (:username, :achievements)");
            $stmt->execute([':username' => $username, ':achievements' => json_encode(array_fill(0, 5, false))]);
            $userId = $pdo->lastInsertId();
            $stmt = $pdo->prepare("INSERT INTO face_descriptors (user_id, descriptor) VALUES (:user_id, :descriptor)");
            $stmt->execute([':user_id' => $userId, ':descriptor' => json_encode($descriptor)]);
            $pdo->commit();
            echo json_encode(['success' => true]);
            break;

        case 'getUserData':
            $username = $data['name'] ?? null;
            if (!$username) throw new Exception('Nombre de usuario no proporcionado.');
            $stmt = $pdo->prepare("SELECT * FROM users WHERE username = :username");
            $stmt->execute([':username' => $username]);
            $user = $stmt->fetch();
            if ($user) {
                $user['achievements'] = json_decode($user['achievements']);
                echo json_encode($user);
            } else { throw new Exception('Usuario no encontrado.'); }
            break;

        case 'updateProgress':
            $userId = $data['userId'] ?? null; $progress = $data['progress'] ?? null;
            if (!$userId || !$progress) throw new Exception('Datos de progreso incompletos.');
            $stmt = $pdo->prepare("UPDATE users SET total_points = :tp, current_streak = :cs, last_use_date = :lud, total_co2_saved = :co2, total_water_saved = :water, total_trees_saved = :trees, achievements = :ach WHERE id = :id");
            $stmt->execute([':id' => $userId, ':tp' => $progress['totalPoints'], ':cs' => $progress['currentStreak'], ':lud' => $progress['lastUseDate'], ':co2' => $progress['totalImpact']['co2'], ':water' => $progress['totalImpact']['water'], ':trees' => $progress['totalImpact']['trees'], ':ach' => json_encode($progress['achievements'])]);
            echo json_encode(['success' => true]);
            break;
            
        case 'getMapPoints':
            $stmt = $pdo->query("SELECT name, latitude, longitude, accepted_materials FROM recycling_points");
            echo json_encode($stmt->fetchAll());
            break;

        case 'getLeaderboard':
            $stmt = $pdo->query("SELECT username, total_points FROM users WHERE is_admin = 0 ORDER BY total_points DESC LIMIT 10");
            echo json_encode($stmt->fetchAll());
            break;

        default:
            http_response_code(404);
            throw new Exception('Acción no válida.');
    }
} catch (Exception $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
?>