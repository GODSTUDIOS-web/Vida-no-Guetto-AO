# Vida no Guetto — Deploy PHP 8 + MySQL (InfinityFree) & Pipeline DFF/TXD/IFP

## 1. Requisitos de Hospedagem (InfinityFree)
- PHP 8.1+ com extensões `pdo_mysql` e `json`
- Banco de Dados MySQL / MariaDB

## 2. Passo a Passo de Instalação
1. Compile o cliente React + Three.js:
   ```bash
   npm install && npm run build
   ```
2. No painel **InfinityFree / VistaPanel**, crie um banco MySQL e importe `php-infinityfree/database/schema.sql` via phpMyAdmin.
3. Edite `php-infinityfree/config/database.php` com o host (`sqlXXX.infinityfree.com`), usuário, senha e nome do banco.
4. Envie os arquivos de `dist/` para `/htdocs/public/` e a pasta `php-infinityfree/` para `/htdocs/`.
5. Para migrar futuramente para servidor dedicado com WebSockets, basta substituir `HttpPollingTransport` por `WebSocketTransport` em `src/game/multiplayer/transport.ts`.
