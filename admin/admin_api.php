<?php
// admin/admin_api.php
session_start();
require '../db_connect.php';
header('Content-Type: application/json');

// --- Seguridad: Solo permitir acceso a administradores logueados ---
if (!isset($_SESSION['admin_logged_in']) || $_SESSION['admin_logged_in'] !== true) {
    http_response_code(403);
    echo json_encode(['error' => 'Acceso denegado. Se requiere iniciar sesión.']);
    exit;
}

// Obtenemos los datos de entrada, ya sea por GET o POST (JSON)
$input = json_decode(file_get_contents('php://input'), true);
$action = $_GET['action'] ?? ($input['action'] ?? null);

// Envolvemos toda la lógica en un try-catch para devolver errores JSON limpios
try {
    switch ($action) {
        // --- ESTADÍSTICAS GENERALES Y GRÁFICAS ---
        case 'getGeneralStats':
            $params = [];
            $dateWhereClause = "";

            if (!empty($_GET['startDate']) && !empty($_GET['endDate'])) {
                $dateWhereClause = " WHERE rl.created_at BETWEEN :start_date AND :end_date";
                $params[':start_date'] = $_GET['startDate'] . ' 00:00:00';
                $params[':end_date'] = $_GET['endDate'] . ' 23:59:59';
            }

            // Consultas que no dependen del filtro de fecha
            $totalUsers = $pdo->query("SELECT COUNT(*) FROM users WHERE is_admin = 0")->fetchColumn();
            $totals = $pdo->query("SELECT SUM(total_points) as total_points, SUM(total_co2_saved) as total_co2, SUM(total_water_saved) as total_water, SUM(total_trees_saved) as total_trees FROM users WHERE is_admin = 0")->fetch();
            $topUsers = $pdo->query("SELECT username, total_points FROM users WHERE is_admin = 0 ORDER BY total_points DESC LIMIT 5")->fetchAll();

            // Consultas que SÍ usan el filtro de fecha
            $logQuery = "SELECT COUNT(*) FROM recycling_log rl" . $dateWhereClause;
            $logStmt = $pdo->prepare($logQuery);
            $logStmt->execute($params);
            $totalItems = $logStmt->fetchColumn();

            $catQuery = "SELECT category, COUNT(*) as count FROM recycling_log rl" . $dateWhereClause . " GROUP BY category";
            $catStmt = $pdo->prepare($catQuery);
            $catStmt->execute($params);
            $categories = $catStmt->fetchAll();

            echo json_encode([
                'totals' => $totals,
                'totalUsers' => (int) $totalUsers,
                'totalItems' => (int) $totalItems,
                'topUsers' => $topUsers,
                'categories' => $categories
            ]);
            break;

        // --- GESTIÓN DE USUARIOS ---
        case 'getAllUsers':
            $stmt = $pdo->query("SELECT id, username, total_points, last_use_date FROM users WHERE is_admin = 0 ORDER BY username ASC");
            echo json_encode($stmt->fetchAll());
            break;

        case 'getUserDetails':
            $userId = $_GET['userId'] ?? null;
            if (!$userId) throw new Exception("ID de usuario requerido.");
            $stmt = $pdo->prepare("SELECT * FROM users WHERE id = :id AND is_admin = 0");
            $stmt->execute([':id' => $userId]);
            $user = $stmt->fetch();
            if($user) $user['achievements'] = json_decode($user['achievements']);
            $stmtLog = $pdo->prepare("SELECT item_name, category, points_earned, created_at FROM recycling_log WHERE user_id = :id ORDER BY created_at DESC LIMIT 50");
            $stmtLog->execute([':id' => $userId]);
            $history = $stmtLog->fetchAll();
            echo json_encode(['user' => $user, 'history' => $history]);
            break;

        case 'deleteUser':
            if (!isset($input['userId'])) throw new Exception("ID de usuario requerido.");
            $userId = (int)$input['userId'];
            $pdo->beginTransaction();
            $stmt = $pdo->prepare("DELETE FROM users WHERE id = :id AND is_admin = 0");
            $stmt->execute([':id' => $userId]);
            $rowCount = $stmt->rowCount();
            $pdo->commit();
            if ($rowCount > 0) echo json_encode(['success' => true]);
            else throw new Exception("El usuario no pudo ser eliminado (no existe o es un admin).");
            break;

        // --- GESTIÓN DE RECOMPENSAS Y REDENCIÓN ---
        case 'getRewards':
            echo json_encode($pdo->query("SELECT * FROM rewards ORDER BY cost_in_points ASC")->fetchAll());
            break;
            
        case 'addReward':
            if (empty($input['name']) || !isset($input['cost'])) throw new Exception("Nombre y costo son requeridos.");
            $stmt = $pdo->prepare("INSERT INTO rewards (name, description, cost_in_points, stock_available) VALUES (:name, :desc, :cost, :stock)");
            $stmt->execute([':name' => $input['name'], ':desc' => $input['desc'], ':cost' => $input['cost'], ':stock' => $input['stock'] === '' ? null : (int)$input['stock']]);
            echo json_encode(['success' => true]);
            break;
            
        case 'updateReward':
             if (empty($input['id'])) throw new Exception("ID requerido.");
             $stmt = $pdo->prepare("UPDATE rewards SET name=:name, description=:desc, cost_in_points=:cost, stock_available=:stock WHERE id=:id");
             $stmt->execute([':id' => $input['id'], ':name' => $input['name'], ':desc' => $input['desc'], ':cost' => $input['cost'], ':stock' => $input['stock'] === '' ? null : (int)$input['stock']]);
             echo json_encode(['success' => true]);
            break;
            
        case 'deleteReward':
            if (empty($input['id'])) throw new Exception("ID requerido.");
            $stmt = $pdo->prepare("DELETE FROM rewards WHERE id=:id");
            $stmt->execute([':id' => $input['id']]);
            echo json_encode(['success' => true]);
            break;
            
        case 'redeemPoints':
            if (!isset($input['userId']) || !isset($input['rewardId'])) throw new Exception("Datos de redención incompletos.");
            $userId = (int)$input['userId']; $rewardId = (int)$input['rewardId'];
            
            $pdo->beginTransaction();
            $stmtUser = $pdo->prepare("SELECT total_points FROM users WHERE id = :id FOR UPDATE");
            $stmtUser->execute([':id' => $userId]);
            $user = $stmtUser->fetch();
            
            $stmtReward = $pdo->prepare("SELECT * FROM rewards WHERE id = :id FOR UPDATE");
            $stmtReward->execute([':id' => $rewardId]);
            $reward = $stmtReward->fetch();

            if (!$user || !$reward) { $pdo->rollBack(); throw new Exception("Usuario o recompensa no encontrados."); }
            if ($user['total_points'] < $reward['cost_in_points']) { $pdo->rollBack(); throw new Exception("Puntos insuficientes."); }
            if (isset($reward['stock_available']) && $reward['stock_available'] <= 0) { $pdo->rollBack(); throw new Exception("Recompensa agotada."); }

            if (isset($reward['stock_available'])) {
                $pdo->prepare("UPDATE rewards SET stock_available = stock_available - 1 WHERE id = :id")->execute([':id' => $rewardId]);
            }
            $pdo->prepare("UPDATE users SET total_points = total_points - :cost WHERE id = :id")->execute([':cost' => $reward['cost_in_points'], ':id' => $userId]);
            $pdo->prepare("INSERT INTO redemptions (user_id, reward_id, points_spent) VALUES (:uid, :rid, :cost)")->execute([':uid' => $userId, ':rid' => $rewardId, ':cost' => $reward['cost_in_points']]);
            
            $pdo->commit();
            echo json_encode(['success' => true, 'new_points' => $user['total_points'] - $reward['cost_in_points']]);
            break;

        // --- GESTIÓN DE ADMINISTRADORES Y REGISTRO ---
        case 'createAdmin':
            if (empty($input['username']) || empty($input['password'])) throw new Exception("Usuario y contraseña requeridos.");
            $stmt = $pdo->prepare("SELECT id FROM users WHERE username = :user");
            $stmt->execute([':user' => $input['username']]);
            if($stmt->fetch()) throw new Exception("El nombre de usuario ya existe.");
            $hashedHash = password_hash($input['password'], PASSWORD_DEFAULT);
            $achievements = json_encode([true, true, true, true, true]);
            $stmt = $pdo->prepare("INSERT INTO users (username, password, is_admin, achievements) VALUES (:user, :pass, 1, :ach)");
            $stmt->execute([':user' => $input['username'], ':pass' => $hashedHash, ':ach' => $achievements]);
            echo json_encode(['success' => true]);
            break;

        case 'registerUserFromAdmin':
            $name = $input['name'] ?? null;
            $descriptorObj = $input['descriptor'] ?? null;
            if (!$name || !$descriptorObj) throw new Exception("Faltan datos de registro.");
            $descriptorArray = array_values($descriptorObj);
            
            $pdo->beginTransaction();
            $stmt = $pdo->prepare("SELECT id FROM users WHERE username = :name");
            $stmt->execute([':name' => $name]);
            if($stmt->fetch()) throw new Exception("El nombre de usuario ya existe.");
            $stmt = $pdo->prepare("INSERT INTO users (username, achievements) VALUES (:name, :ach)");
            $stmt->execute([':name' => $name, ':ach' => json_encode(array_fill(0, 5, false))]);
            $userId = $pdo->lastInsertId();
            $stmt = $pdo->prepare("INSERT INTO face_descriptors (user_id, descriptor) VALUES (:uid, :desc)");
            $stmt->execute([':uid' => $userId, ':desc' => json_encode($descriptorArray)]);
            $pdo->commit();
            
            echo json_encode(['success' => true]);
            break;

        // --- PUNTOS DE RECICLAJE ---
        case 'getRecyclingPoints':
            $stmt = $pdo->query("SELECT * FROM recycling_points ORDER BY name ASC");
            echo json_encode($stmt->fetchAll());
            break;

        case 'addRecyclingPoint':
            if (empty($input['name']) || !isset($input['lat']) || !isset($input['lng'])) throw new Exception("Nombre y coordenadas son requeridos.");
            $stmt = $pdo->prepare("INSERT INTO recycling_points (name, address, latitude, longitude, accepted_materials) VALUES (:name, :address, :lat, :lng, :materials)");
            $stmt->execute([':name' => $input['name'], ':address' => $input['address'], ':lat' => $input['lat'], ':lng' => $input['lng'], ':materials' => $input['materials']]);
            echo json_encode(['success' => true]);
            break;
            
        case 'deleteRecyclingPoint':
            if (empty($input['id'])) throw new Exception("ID requerido.");
            $stmt = $pdo->prepare("DELETE FROM recycling_points WHERE id = :id");
            $stmt->execute([':id' => $input['id']]);
            echo json_encode(['success' => true]);
            break;
            
        // --- PROXY DE GEOCODIFICACIÓN ---
        case 'geocodeAddress':
            $address = $_GET['address'] ?? null;
            if (!$address) { throw new Exception("Se requiere una dirección."); }
            $url = "https://nominatim.openstreetmap.org/search?format=json&q=" . urlencode($address);
            $options = ['http' => ['header' => "User-Agent: SmartBinApp/1.0 (tuemail@ejemplo.com)\r\n"]];
            $context = stream_context_create($options);
            $response = file_get_contents($url, false, $context);
            if ($response === FALSE) { throw new Exception("No se pudo contactar con el servicio de geocodificación."); }
            echo $response;
            break;

        default:
            http_response_code(404);
            throw new Exception("Acción no válida o no encontrada.");
    }

} catch (Exception $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
?>