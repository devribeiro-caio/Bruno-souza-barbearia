-- =====================================================================
--  BRUNO SOUZA BARBEARIA - Sistema de Gestao para Barbearia
--  Schema MySQL 8.x  (utf8mb4)
--  Todos os valores monetarios sao armazenados em CENTAVOS (INT),
--  evitando erros de arredondamento de ponto flutuante.
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS activity_log;
DROP TABLE IF EXISTS blocked_slots;
DROP TABLE IF EXISTS appointment_items;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS staff_schedule;
DROP TABLE IF EXISTS services;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS staff;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS business_hours;
DROP TABLE IF EXISTS settings;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Configuracao geral do salao (chave/valor)
-- ---------------------------------------------------------------------
CREATE TABLE settings (
  `key`        VARCHAR(64)  NOT NULL,
  `value`      TEXT         NULL,
  `updated_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Funcionarios / profissionais
-- ---------------------------------------------------------------------
CREATE TABLE staff (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(120) NOT NULL,
  role           ENUM('barbeiro','colorista','esteticista','gerente','recepcionista') NOT NULL DEFAULT 'barbeiro',
  specialty      VARCHAR(160) NULL,
  bio            VARCHAR(500) NULL,
  phone          VARCHAR(30)  NULL,
  commission_pct DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '%% padrao de comissao sobre o servico',
  color          VARCHAR(9)   NOT NULL DEFAULT '#C8963E' COMMENT 'cor de destaque na agenda',
  avatar_url     VARCHAR(255) NULL,
  active         TINYINT(1)   NOT NULL DEFAULT 1,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_staff_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Grades de trabalho por dia da semana (0=domingo ... 6=sabado)
-- ---------------------------------------------------------------------
CREATE TABLE staff_schedule (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id   INT UNSIGNED NOT NULL,
  weekday    TINYINT      NOT NULL COMMENT '0=domingo, 1=segunda ... 6=sabado',
  start_time TIME         NOT NULL,
  end_time   TIME         NOT NULL,
  break_start TIME        NULL,
  break_end   TIME        NULL,
  active     TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_staff_weekday (staff_id, weekday, start_time),
  CONSTRAINT fk_schedule_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Horario de funcionamento do salao
-- ---------------------------------------------------------------------
CREATE TABLE business_hours (
  weekday    TINYINT     NOT NULL,
  open_time  TIME        NULL,
  close_time TIME        NULL,
  slot_min   SMALLINT    NOT NULL DEFAULT 15 COMMENT 'granularidade dos horarios oferecidos',
  active     TINYINT(1)  NOT NULL DEFAULT 1,
  PRIMARY KEY (weekday)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Categorias de servico (corte, barba, quimico, ...)
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(80)  NOT NULL,
  slug       VARCHAR(80)  NOT NULL,
  is_chemical TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '1 = procedimento quimico',
  color      VARCHAR(9)   NOT NULL DEFAULT '#C8963E',
  sort_order SMALLINT     NOT NULL DEFAULT 0,
  active     TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_category_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Servicos e valores  (cortes + procedimentos quimicos)
-- ---------------------------------------------------------------------
CREATE TABLE services (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id    INT UNSIGNED NOT NULL,
  name           VARCHAR(120) NOT NULL,
  description    VARCHAR(500) NULL,
  price_cents    INT UNSIGNED NOT NULL COMMENT 'preco em centavos (R$ 45,00 = 4500)',
  promo_price_cents INT UNSIGNED NULL  COMMENT 'preco promocional, quando houver',
  duration_min   SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  commission_pct DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '0 = usa a comissao do profissional',
  chem_neutralization_note VARCHAR(300) NULL COMMENT 'observacao de seguranca para quimicos',
  active         TINYINT(1)   NOT NULL DEFAULT 1,
  featured       TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order     SMALLINT     NOT NULL DEFAULT 0,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_service_category (category_id),
  KEY idx_service_active (active, sort_order),
  CONSTRAINT fk_service_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
CREATE TABLE customers (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(120) NOT NULL,
  phone          VARCHAR(30)  NOT NULL,
  email          VARCHAR(160) NULL,
  birth_date     DATE         NULL,
  notes          VARCHAR(500) NULL COMMENT 'preferencias, alergia a quimicos, etc.',
  chemical_safety VARCHAR(300) NULL COMMENT 'restricoes para procedimentos quimicos',
  loyalty_points INT          NOT NULL DEFAULT 0,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_customers_phone (phone),
  KEY idx_customers_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Usuarios de acesso (painel + app)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL,
  phone         VARCHAR(30)  NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('admin','gerente','barbeiro','recepcionista') NOT NULL DEFAULT 'barbeiro',
  staff_id      INT UNSIGNED NULL,
  last_login_at DATETIME     NULL,
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT fk_users_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Agendamentos
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code           VARCHAR(16)  NOT NULL COMMENT 'codigo curto exibido ao cliente',
  customer_id    INT UNSIGNED NOT NULL,
  staff_id       INT UNSIGNED NOT NULL,
  starts_at      DATETIME     NOT NULL,
  ends_at        DATETIME     NOT NULL,
  status         ENUM('pendente','confirmado','concluido','cancelado','falta') NOT NULL DEFAULT 'pendente',
  price_cents    INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'subtotal dos servicos',
  discount_cents INT UNSIGNED NOT NULL DEFAULT 0,
  total_cents    INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'total a pagar',
  commission_cents INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'comissao do profissional',
  material_cents   INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'custo de material (tinta, quimico)',
  payment_method ENUM('dinheiro','pix','credito','debito','outro') NULL,
  paid           TINYINT(1)   NOT NULL DEFAULT 0,
  notes          VARCHAR(500) NULL,
  source         ENUM('painel','app','publico','balcao') NOT NULL DEFAULT 'painel',
  created_by     INT UNSIGNED NULL,
  cancel_reason  VARCHAR(255) NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_appointment_code (code),
  KEY idx_appointments_starts (starts_at),
  KEY idx_appointments_staff (staff_id, starts_at),
  KEY idx_appointments_customer (customer_id),
  KEY idx_appointments_status (status),
  CONSTRAINT fk_appt_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_appt_staff    FOREIGN KEY (staff_id)    REFERENCES staff(id)    ON DELETE RESTRICT,
  CONSTRAINT fk_appt_user     FOREIGN KEY (created_by)  REFERENCES users(id)    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Itens (servicos) de cada agendamento - permite combo de varios servicos
CREATE TABLE appointment_items (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  appointment_id INT UNSIGNED NOT NULL,
  service_id    INT UNSIGNED  NULL,
  service_name  VARCHAR(120)  NOT NULL COMMENT 'snapshot do nome no momento da venda',
  category_slug VARCHAR(80)   NULL,
  is_chemical   TINYINT(1)    NOT NULL DEFAULT 0,
  price_cents   INT UNSIGNED  NOT NULL,
  duration_min  SMALLINT UNSIGNED NOT NULL,
  staff_id      INT UNSIGNED  NULL COMMENT 'quem executa este item (pode diferir do responsavel)',
  CONSTRAINT fk_item_appt    FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_service FOREIGN KEY (service_id)     REFERENCES services(id)     ON DELETE SET NULL,
  PRIMARY KEY (id),
  KEY idx_item_appt (appointment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bloqueios de agenda (almoco, curso, feriado, folga)
CREATE TABLE blocked_slots (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_id   INT UNSIGNED NULL COMMENT 'NULL = bloqueio do salao inteiro',
  day_date   DATE         NOT NULL,
  start_time TIME         NOT NULL,
  end_time   TIME         NOT NULL,
  reason     VARCHAR(160) NULL,
  CONSTRAINT fk_block_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  PRIMARY KEY (id),
  KEY idx_block_date (day_date, staff_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Trilha de auditoria simples
CREATE TABLE activity_log (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NULL,
  action     VARCHAR(64)  NOT NULL,
  entity     VARCHAR(64)  NULL,
  entity_id  INT UNSIGNED NULL,
  detail     VARCHAR(500) NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_log_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Visao de apoio a relatorio de faturamento
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_appointments_full AS
SELECT
  a.id,
  a.code,
  a.starts_at,
  a.ends_at,
  DATE(a.starts_at)            AS day,
  a.status,
  a.price_cents,
  a.discount_cents,
  a.total_cents,
  a.commission_cents,
  a.material_cents,
  a.payment_method,
  a.paid,
  a.source,
  c.id AS customer_id,
  c.name AS customer_name,
  c.phone AS customer_phone,
  s.id AS staff_id,
  s.name AS staff_name,
  s.commission_pct AS staff_commission_pct
FROM appointments a
JOIN customers c ON c.id = a.customer_id
JOIN staff s     ON s.id = a.staff_id;


