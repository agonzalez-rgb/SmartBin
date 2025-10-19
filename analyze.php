<?php
// analyze.php
header('Content-Type: application/json');
require 'db_connect.php';

$data = json_decode(file_get_contents('php://input'), true);
$imageBase64 = $data['image'] ?? null;
$userId = $data['userId'] ?? null;

if (!$imageBase64 || !$userId) {
    http_response_code(400);
    echo json_encode(['error' => 'Faltan datos (imagen o ID de usuario).']);
    exit;
}

$apiKey = "AIzaSyCa-xY4GIfT1swqXNquc_8i4-rlZJ0GIm0"; // ¡No olvides poner tu clave aquí!
$apiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' . $apiKey;

// --- PROMPT CORREGIDO ---
$requestBody = [
    'contents' => [[
        'parts' => [
            ['text' => "Analiza este objeto y clasifícalo. Responde ÚNICA Y EXCLUSIVAMENTE con un objeto JSON, sin texto adicional antes o después. El JSON debe tener estas claves: 'nombre' (string), 'categoria' (string: 'Reciclable', 'No Reciclable' u 'Orgánico'), 'material' (string: 'PET', 'HDPE', 'Plástico', 'Aluminio', 'Vidrio', 'Papel', 'Carton', 'Metal', 'Otro', 'Orgánico'), 'descripcion' (string), y 'peso_estimado_gramos' (integer)."],
            ['inline_data' => ['mime_type' => "image/jpeg", 'data' => $imageBase64]]
        ]
    ]]
];

$ch = curl_init($apiUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($requestBody));
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
$response = curl_exec($ch);
$httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

// --- Manejo de errores de la API de IA mejorado ---
if ($response === false || $httpcode >= 400) {
    http_response_code(502); // Bad Gateway
    echo json_encode(['error' => 'La API de IA devolvió un error.', 'details' => json_decode($response)]);
    exit;
}

$responseData = json_decode($response, true);
$jsonText = $responseData['candidates'][0]['content']['parts'][0]['text'] ?? null;

if (!$jsonText) {
    http_response_code(500);
    echo json_encode(['error' => 'Respuesta inesperada de la API de IA.']);
    exit;
}

preg_match('/\{.*\}/s', $jsonText, $matches);
$aiResult = json_decode($matches[0] ?? '{}', true);

if (empty($aiResult['nombre'])) {
    http_response_code(500);
    echo json_encode(['error' => 'La IA no pudo identificar el objeto.']);
    exit;
}

try {
    $pdo->beginTransaction();

    $pointsEarned = 0;
    if ($aiResult['categoria'] === 'Reciclable') $pointsEarned = 10;
    elseif ($aiResult['categoria'] === 'Orgánico') $pointsEarned = 5;
    else $pointsEarned = 1;

    $impactFactors = [
        'pet' => ['co2' => 2.0, 'agua' => 25, 'trees' => 0], 'hdpe' => ['co2' => 1.8, 'agua' => 22, 'trees' => 0],
        'aluminio' => ['co2' => 9.0, 'agua' => 40, 'trees' => 0], 'vidrio' => ['co2' => 0.3, 'agua' => 12, 'trees' => 0],
        'papel' => ['co2' => 0.9, 'agua' => 26, 'trees' => 0.017], 'carton' => ['co2' => 0.8, 'agua' => 20, 'trees' => 0.017],
        'metal' => ['co2' => 1.5, 'agua' => 35, 'trees' => 0]
    ];
    $co2ToAdd = 0; $waterToAdd = 0; $treesToAdd = 0;
    $material = strtolower($aiResult['material'] ?? '');
    $weightGrams = $aiResult['peso_estimado_gramos'] ?? 0;
    if ($weightGrams > 0 && isset($impactFactors[$material])) {
        $weightKg = $weightGrams / 1000;
        $co2ToAdd = $impactFactors[$material]['co2'] * $weightKg;
        $waterToAdd = $impactFactors[$material]['agua'] * $weightKg;
        $treesToAdd = $impactFactors[$material]['trees'] * $weightKg;
    }
    
    $stmt = $pdo->prepare(
        "INSERT INTO recycling_log (user_id, item_name, category, material, estimated_weight_g, points_earned)
         VALUES (:user_id, :item, :cat, :mat, :weight, :points)"
    );
    $stmt->execute([
        ':user_id' => $userId, ':item' => $aiResult['nombre'], ':cat' => $aiResult['categoria'],
        ':mat' => $aiResult['material'], ':weight' => $weightGrams, ':points' => $pointsEarned
    ]);

    $stmt = $pdo->prepare("SELECT last_use_date, current_streak FROM users WHERE id = :id FOR UPDATE");
    $stmt->execute([':id' => $userId]);
    $user = $stmt->fetch();
    $today = new DateTime();
    $lastUse = $user['last_use_date'] ? new DateTime($user['last_use_date']) : null;
    $newStreak = $user['current_streak'];
    if (!$lastUse || $lastUse->format('Y-m-d') !== $today->format('Y-m-d')) {
        if ($lastUse && $lastUse->diff($today)->days == 1) $newStreak++;
        else $newStreak = 1;
    }
    
    $stmt = $pdo->prepare(
        "UPDATE users SET total_points = total_points + :points, current_streak = :streak, last_use_date = :last_use,
            total_co2_saved = total_co2_saved + :co2, total_water_saved = total_water_saved + :water,
            total_trees_saved = total_trees_saved + :trees
         WHERE id = :id"
    );
    $stmt->execute([
        ':id' => $userId, ':points' => $pointsEarned, ':streak' => $newStreak,
        ':last_use' => $today->format('Y-m-d H:i:s'), ':co2' => $co2ToAdd, ':water' => $waterToAdd, ':trees' => $treesToAdd
    ]);
    
    $stmt = $pdo->prepare("SELECT * FROM users WHERE id = :id");
    $stmt->execute([':id' => $userId]);
    $updatedUser = $stmt->fetch();
    $updatedUser['achievements'] = json_decode($updatedUser['achievements']);

    $pdo->commit();

    echo json_encode(['aiResult' => $aiResult, 'updatedUser' => $updatedUser, 'pointsEarned' => $pointsEarned]);

} catch (Exception $e) {
    $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['error' => 'Error al procesar la transacción.', 'details' => $e->getMessage()]);
}
?>