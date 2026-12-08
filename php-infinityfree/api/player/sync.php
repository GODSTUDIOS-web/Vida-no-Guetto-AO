<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/security.php';

$pdo = getDb();
$player = authenticateSession($pdo);
$body = getJsonBody();

$x = max(-90.0, min(90.0, (float)($body['x'] ?? -32)));
$y = max(0.0, min(30.0, (float)($body['y'] ?? 0)));
$z = max(-90.0, min(90.0, (float)($body['z'] ?? 32)));
$rotY = (float)($body['rotY'] ?? 0);
$anim = preg_replace('/[^a-z_]/', '', (string)($body['anim'] ?? 'idle')) ?: 'idle';
$animClipIdRaw = preg_replace('/[^a-zA-Z0-9_:-]/', '', (string)($body['animClipId'] ?? ''));
$animClipId = $animClipIdRaw !== '' ? substr($animClipIdRaw, 0, 64) : null;
$animSpeed = max(0.2, min(3.0, (float)($body['animSpeed'] ?? 1.0)));

$stmt = $pdo->prepare(
    'INSERT INTO player_positions (character_id, x, y, z, rot_y, anim, anim_clip_id, anim_speed, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE x=VALUES(x), y=VALUES(y), z=VALUES(z), rot_y=VALUES(rot_y), anim=VALUES(anim), anim_clip_id=VALUES(anim_clip_id), anim_speed=VALUES(anim_speed), last_seen=NOW()'
);
$stmt->execute([$player['id'], $x, $y, $z, $rotY, $anim, $animClipId, $animSpeed]);

if (isset($body['hunger']) || isset($body['thirst'])) {
    $hunger = max(0, min(100, (int)($body['hunger'] ?? $player['hunger'] ?? 100)));
    $thirst = max(0, min(100, (int)($body['thirst'] ?? $player['thirst'] ?? 100)));
    $updVitals = $pdo->prepare('UPDATE characters SET hunger = ?, thirst = ? WHERE id = ?');
    $updVitals->execute([$hunger, $thirst, $player['id']]);
}

$othersStmt = $pdo->prepare(
    'SELECT p.character_id AS id, c.name, p.x, p.y, p.z, p.rot_y AS rotY, p.anim, p.anim_clip_id AS animClipId, p.anim_speed AS animSpeed, c.appearance_json
     FROM player_positions p
     JOIN characters c ON c.id = p.character_id
     WHERE p.character_id <> ? AND p.last_seen > DATE_SUB(NOW(), INTERVAL 45 SECOND)'
);
$othersStmt->execute([$player['id']]);
$players = $othersStmt->fetchAll();

jsonResponse([
    'players' => $players,
    'serverTime' => time() * 1000,
]);
