CREATE DATABASE IF NOT EXISTS animiso CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE animiso;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS password_resets;
DROP TABLE IF EXISTS attachments;
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS reactions;
DROP TABLE IF EXISTS feed_views;
DROP TABLE IF EXISTS updates;
DROP TABLE IF EXISTS milestones;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS activity_log;
DROP TABLE IF EXISTS login_attempts;
DROP TABLE IF EXISTS clients;
DROP TABLE IF EXISTS freelancers;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE freelancers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  business_name VARCHAR(160) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  freelancer_id INT NOT NULL,
  token VARCHAR(80) UNIQUE NOT NULL,
  expires_at DATETIME NOT NULL,
  used TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (freelancer_id) REFERENCES freelancers(id) ON DELETE CASCADE,
  INDEX idx_token (token)
) ENGINE=InnoDB;

CREATE TABLE login_attempts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(160) NOT NULL,
  success TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_time (email, created_at)
) ENGINE=InnoDB;

CREATE TABLE clients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  freelancer_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(160) DEFAULT NULL,
  company VARCHAR(160) DEFAULT NULL,
  access_token VARCHAR(64) UNIQUE NOT NULL,
  verify_email TINYINT(1) DEFAULT 0,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (freelancer_id) REFERENCES freelancers(id) ON DELETE CASCADE,
  INDEX idx_freelancer (freelancer_id)
) ENGINE=InnoDB;

CREATE TABLE projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  freelancer_id INT NOT NULL,
  client_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  status ENUM('active','paused','completed','archived') DEFAULT 'active',
  progress INT DEFAULT 0,
  hourly_rate DECIMAL(10,2) DEFAULT NULL,
  budget DECIMAL(12,2) DEFAULT NULL,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (freelancer_id) REFERENCES freelancers(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  INDEX idx_freelancer (freelancer_id),
  INDEX idx_client (client_id)
) ENGINE=InnoDB;

CREATE TABLE milestones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  due_date DATE DEFAULT NULL,
  completed TINYINT(1) DEFAULT 0,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  INDEX idx_project (project_id)
) ENGINE=InnoDB;

CREATE TABLE updates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  milestone_id INT DEFAULT NULL,
  title VARCHAR(200) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  progress INT DEFAULT NULL,
  milestone TINYINT(1) DEFAULT 0,
  hours DECIMAL(6,2) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (milestone_id) REFERENCES milestones(id) ON DELETE SET NULL,
  INDEX idx_project (project_id),
  INDEX idx_created (created_at DESC)
) ENGINE=InnoDB;

CREATE TABLE attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  update_id INT NOT NULL,
  filename VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime VARCHAR(120) DEFAULT NULL,
  size INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (update_id) REFERENCES updates(id) ON DELETE CASCADE,
  INDEX idx_update (update_id)
) ENGINE=InnoDB;

CREATE TABLE reactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  update_id INT NOT NULL,
  emoji VARCHAR(10) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (update_id) REFERENCES updates(id) ON DELETE CASCADE,
  INDEX idx_update (update_id)
) ENGINE=InnoDB;

CREATE TABLE comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  update_id INT NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  body TEXT NOT NULL,
  read_by_freelancer TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (update_id) REFERENCES updates(id) ON DELETE CASCADE,
  INDEX idx_update (update_id)
) ENGINE=InnoDB;

CREATE TABLE feed_views (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NOT NULL,
  viewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  INDEX idx_client (client_id)
) ENGINE=InnoDB;

CREATE TABLE activity_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  freelancer_id INT NOT NULL,
  type VARCHAR(40) NOT NULL,
  message VARCHAR(400) NOT NULL,
  ref_id INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (freelancer_id) REFERENCES freelancers(id) ON DELETE CASCADE,
  INDEX idx_freelancer (freelancer_id),
  INDEX idx_created (created_at DESC)
) ENGINE=InnoDB;