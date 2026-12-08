-- Vida no Guetto — MySQL 8 / MariaDB Schema (InfinityFree compatible)
CREATE DATABASE IF NOT EXISTS vida_no_guetto CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vida_no_guetto;

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(40) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('player','moderator','admin') NOT NULL DEFAULT 'player',
  recovery_code VARCHAR(32) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE characters (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  name VARCHAR(32) NOT NULL UNIQUE,
  level INT UNSIGNED NOT NULL DEFAULT 1,
  xp INT UNSIGNED NOT NULL DEFAULT 0,
  hp SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  max_hp SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  stamina SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  hunger SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  thirst SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  cash INT NOT NULL DEFAULT 1000,
  job_id VARCHAR(40) NULL,
  job_level INT UNSIGNED NOT NULL DEFAULT 1,
  appearance_json JSON NOT NULL,
  spouse_name VARCHAR(32) NULL,
  warnings INT UNSIGNED NOT NULL DEFAULT 0,
  banned_until DATETIME NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_char_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE player_positions (
  character_id INT UNSIGNED PRIMARY KEY,
  x FLOAT NOT NULL DEFAULT -32,
  y FLOAT NOT NULL DEFAULT 0,
  z FLOAT NOT NULL DEFAULT 32,
  rot_y FLOAT NOT NULL DEFAULT 0,
  anim VARCHAR(24) NOT NULL DEFAULT 'idle',
  anim_clip_id VARCHAR(64) NULL,
  anim_speed FLOAT NOT NULL DEFAULT 1.0,
  in_vehicle_id INT UNSIGNED NULL,
  last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pos_char FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE bank_accounts (
  character_id INT UNSIGNED PRIMARY KEY,
  balance BIGINT NOT NULL DEFAULT 2500,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bank_char FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  character_id INT UNSIGNED NOT NULL,
  type ENUM('deposit','withdraw','transfer_in','transfer_out','salary','purchase') NOT NULL,
  amount INT NOT NULL,
  description VARCHAR(180) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tx_char FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE jobs (
  id VARCHAR(40) PRIMARY KEY,
  title VARCHAR(80) NOT NULL,
  category VARCHAR(40) NOT NULL,
  description VARCHAR(255) NOT NULL,
  base_salary INT NOT NULL,
  xp_reward INT NOT NULL,
  district VARCHAR(60) NOT NULL,
  pickup_x FLOAT NOT NULL,
  pickup_z FLOAT NOT NULL,
  target_x FLOAT NOT NULL,
  target_z FLOAT NOT NULL
) ENGINE=InnoDB;

CREATE TABLE properties (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  district VARCHAR(60) NOT NULL,
  type ENUM('house','apartment','commercial') NOT NULL,
  price INT NOT NULL,
  rent_per_cycle INT NOT NULL,
  has_garage TINYINT(1) NOT NULL DEFAULT 1,
  x FLOAT NOT NULL,
  z FLOAT NOT NULL,
  owner_id INT UNSIGNED NULL,
  rented_by_id INT UNSIGNED NULL,
  decor_theme ENUM('classic','modern','street') NOT NULL DEFAULT 'classic'
) ENGINE=InnoDB;

CREATE TABLE vehicles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id INT UNSIGNED NOT NULL,
  model_key VARCHAR(24) NOT NULL,
  name VARCHAR(60) NOT NULL,
  color VARCHAR(16) NOT NULL,
  fuel FLOAT NOT NULL DEFAULT 100,
  max_fuel FLOAT NOT NULL DEFAULT 100,
  x FLOAT NOT NULL DEFAULT -10,
  y FLOAT NOT NULL DEFAULT 0,
  z FLOAT NOT NULL DEFAULT 24,
  rot_y FLOAT NOT NULL DEFAULT 0,
  in_garage TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_veh_char FOREIGN KEY (owner_id) REFERENCES characters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE inventories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  character_id INT UNSIGNED NOT NULL UNIQUE,
  slots INT UNSIGNED NOT NULL DEFAULT 24,
  CONSTRAINT fk_inv_char FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE inventory_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inventory_id INT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  category ENUM('clothing','accessory','consumable','equipment') NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  equipped TINYINT(1) NOT NULL DEFAULT 0,
  stored TINYINT(1) NOT NULL DEFAULT 0,
  effect_label VARCHAR(120) NOT NULL,
  CONSTRAINT fk_item_inv FOREIGN KEY (inventory_id) REFERENCES inventories(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE player_sessions (
  token VARCHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  character_id INT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE chat_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sender_id INT UNSIGNED NOT NULL,
  sender_name VARCHAR(32) NOT NULL,
  channel ENUM('global','proximity','private') NOT NULL DEFAULT 'global',
  recipient_name VARCHAR(32) NULL,
  text VARCHAR(200) NOT NULL,
  x FLOAT NOT NULL DEFAULT 0,
  z FLOAT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE bans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  character_id INT UNSIGNED NOT NULL,
  reason VARCHAR(200) NOT NULL,
  actor_name VARCHAR(40) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE server_settings (
  setting_key VARCHAR(40) PRIMARY KEY,
  setting_value VARCHAR(200) NOT NULL
) ENGINE=InnoDB;

INSERT INTO server_settings (setting_key, setting_value) VALUES
  ('server_name', 'Vida no Guetto — Brasil RP #1'),
  ('motd', 'Roleplay clássico de Los Santos. Respeite as regras da cidade.'),
  ('max_players', '100'),
  ('economy_multiplier', '1.0'),
  ('day_cycle_speed', '1.0'),
  ('default_weather', 'clear');
