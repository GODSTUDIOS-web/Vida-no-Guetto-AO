<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

function jsonResponse(array $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw ?: '{}', true);
    return is_array($decoded) ? $decoded : [];
}

function requireCsrfOrBearer(): string {
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (str_starts_with($auth, 'Bearer ')) {
        return trim(substr($auth, 7));
    }
    session_start();
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!empty($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $csrf)) {
        return $_SESSION['auth_token'] ?? '';
    }
    jsonResponse(['error' => 'Autenticacao ou token CSRF ausente.'], 401);
}

function authenticateSession(PDO $pdo): array {
    $token = requireCsrfOrBearer();
    $stmt = $pdo->prepare(
        'SELECT s.user_id, s.character_id, c.*, u.role, b.balance AS bank_balance
         FROM player_sessions s
         JOIN users u ON u.id = s.user_id
         JOIN characters c ON c.id = s.character_id
         LEFT JOIN bank_accounts b ON b.character_id = c.id
         WHERE s.token = ? AND s.expires_at > NOW() LIMIT 1'
    );
    $stmt->execute([$token]);
    $row = $stmt->fetch();
    if (!$row) {
        jsonResponse(['error' => 'Sessao invalida ou expirada.'], 401);
    }
    if (!empty($row['banned_until']) && strtotime($row['banned_until']) > time()) {
        jsonResponse(['error' => 'Personagem suspenso pela administracao.'], 403);
    }
    return $row;
}
