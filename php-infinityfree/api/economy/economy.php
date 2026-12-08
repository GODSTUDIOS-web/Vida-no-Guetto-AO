<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/security.php';

$pdo = getDb();
$player = authenticateSession($pdo);
$action = $_GET['action'] ?? '';
$body = getJsonBody();

if ($action === 'deposit') {
    $amount = (int)($body['amount'] ?? 0);
    if ($amount <= 0) jsonResponse(['error' => 'Valor invalido.'], 400);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT cash FROM characters WHERE id = ? FOR UPDATE');
        $stmt->execute([$player['id']]);
        $cash = (int)$stmt->fetchColumn();
        if ($cash < $amount) {
            $pdo->rollBack();
            jsonResponse(['error' => 'Dinheiro insuficiente na carteira.'], 400);
        }
        $pdo->prepare('UPDATE characters SET cash = cash - ? WHERE id = ?')->execute([$amount, $player['id']]);
        $pdo->prepare('UPDATE bank_accounts SET balance = balance + ? WHERE character_id = ?')->execute([$amount, $player['id']]);
        $pdo->prepare('INSERT INTO transactions (character_id, type, amount, description) VALUES (?, "deposit", ?, "Deposito em conta")')
            ->execute([$player['id'], $amount]);
        $pdo->commit();
        jsonResponse(['ok' => true]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Falha ao processar deposito.'], 500);
    }
}

jsonResponse(['error' => 'Acao economica invalida.'], 400);
