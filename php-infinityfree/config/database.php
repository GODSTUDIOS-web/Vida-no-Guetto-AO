<?php
declare(strict_types=1);

// Configuracao MySQL PDO para InfinityFree ou servidor dedicado
function getDb(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $host = getenv('DB_HOST') ?: 'sqlXXX.infinityfree.com';
    $db   = getenv('DB_NAME') ?: 'epiz_00000000_vidanoguetto';
    $user = getenv('DB_USER') ?: 'epiz_00000000';
    $pass = getenv('DB_PASS') ?: '';

    $dsn = "mysql:host={$host};dbname={$db};charset=utf8mb4";
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
