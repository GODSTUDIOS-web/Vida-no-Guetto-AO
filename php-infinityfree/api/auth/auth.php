<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/security.php';

$pdo = getDb();
$action = $_GET['action'] ?? '';
$body = getJsonBody();

if ($action === 'register') {
    $username = trim((string)($body['username'] ?? ''));
    $email = trim((string)($body['email'] ?? ''));
    $password = (string)($body['password'] ?? '');
    $charName = trim((string)($body['characterName'] ?? ''));

    if (!$username || !$email || strlen($password) < 6 || !$charName) {
        jsonResponse(['error' => 'Dados invalidos para cadastro.'], 400);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT);
    $recovery = 'LS-' . random_int(1000, 9999);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('INSERT INTO users (username, email, password_hash, recovery_code) VALUES (?, ?, ?, ?)');
        $stmt->execute([$username, $email, $hash, $recovery]);
        $userId = (int)$pdo->lastInsertId();

        $defaultApp = json_encode(['skinColor' => '#8d5524', 'shirtColor' => '#16a34a', 'pantsColor' => '#1e293b', 'hatStyle' => 'cap']);
        $stmt = $pdo->prepare('INSERT INTO characters (user_id, name, appearance_json) VALUES (?, ?, ?)');
        $stmt->execute([$userId, $charName, $defaultApp]);
        $charId = (int)$pdo->lastInsertId();

        $pdo->prepare('INSERT INTO bank_accounts (character_id, balance) VALUES (?, 2500)')->execute([$charId]);
        $pdo->prepare('INSERT INTO inventories (character_id) VALUES (?)')->execute([$charId]);
        $pdo->prepare('INSERT INTO player_positions (character_id) VALUES (?)')->execute([$charId]);

        $token = bin2hex(random_bytes(24));
        $pdo->prepare('INSERT INTO player_sessions (token, user_id, character_id, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))')
            ->execute([$token, $userId, $charId]);
        $pdo->commit();

        jsonResponse(['token' => $token, 'recoveryCode' => $recovery], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Usuario ou personagem ja cadastrado.'], 409);
    }
}

if ($action === 'login') {
    $username = trim((string)($body['username'] ?? ''));
    $password = (string)($body['password'] ?? '');
    $stmt = $pdo->prepare('SELECT u.id, u.password_hash, c.id AS char_id FROM users u JOIN characters c ON c.user_id = u.id WHERE u.username = ? LIMIT 1');
    $stmt->execute([$username]);
    $row = $stmt->fetch();
    if (!$row || !password_verify($password, $row['password_hash'])) {
        jsonResponse(['error' => 'Credenciais invalidas.'], 401);
    }
    $token = bin2hex(random_bytes(24));
    $pdo->prepare('INSERT INTO player_sessions (token, user_id, character_id, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))')
        ->execute([$token, $row['id'], $row['char_id']]);
    jsonResponse(['token' => $token]);
}

jsonResponse(['error' => 'Acao invalida.'], 400);
