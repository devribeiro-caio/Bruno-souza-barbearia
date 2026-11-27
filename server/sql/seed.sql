-- =====================================================================
--  Bruno Souza - Dados iniciais (seed)
--  Rode depois do schema.sql. Preços em CENTAVOS.
-- =====================================================================

SET NAMES utf8mb4;

-- ------------------------- Configuração do salão ---------------------
INSERT INTO settings (`key`,`value`) VALUES
  ('salon.name','BRUNO SOUZA BARBEARIA'),
  ('salon.tagline','Barbearia'),
  ('salon.phone',''),
  ('salon.whatsapp',''),
  ('salon.email',''),
  ('salon.address',''),
  ('salon.instagram',''),
  ('salon.cnpj',''),
  ('booking.min_advance_min','30'),
  ('booking.max_days_ahead','45'),
  ('booking.cancel_cutoff_hours','3'),
  ('booking.auto_confirm','1'),
  ('sales.chemical_default_commission_pct','40'),
  ('sales.corte_default_commission_pct','50')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`);

-- --------------------- Horário de funcionamento ----------------------
-- weekday: 0=domingo ... 6=sábado
INSERT INTO business_hours (weekday, open_time, close_time, slot_min, active) VALUES
  (0, NULL,     NULL,     15, 0),  -- domingo fechado
  (1, '09:00',  '19:00',  15, 1),
  (2, '09:00',  '20:00',  15, 1),
  (3, '09:00',  '20:00',  15, 1),
  (4, '09:00',  '21:00',  15, 1),
  (5, '09:00',  '21:00',  15, 1),
  (6, '08:00',  '19:00',  15, 1)
ON DUPLICATE KEY UPDATE open_time=VALUES(open_time), close_time=VALUES(close_time);

-- ---------------------------- Profissionais --------------------------
INSERT INTO staff (id,name,role,specialty,bio,phone,commission_pct,color,active) VALUES
  (1,'Equipe Bruno Souza','gerente','Atendimento da barbearia','',NULL,0.00,'#C8963E',1);

-- Grades de segunda a sábado (com intervalo de almoço)
INSERT INTO staff_schedule (staff_id, weekday, start_time, end_time, break_start, break_end, active) VALUES
  (1,1,'09:00','19:00','12:00','13:00',1),(2,1,'09:00','19:00','12:30','13:30',1),
  (3,1,'10:00','19:00','13:00','14:00',1),(4,1,'09:00','18:00','12:00','13:00',1),
  (1,2,'09:00','20:00','12:00','13:00',1),(2,2,'09:00','20:00','12:30','13:30',1),
  (3,2,'10:00','20:00','13:00','14:00',1),(4,2,'09:00','19:00','12:00','13:00',1),
  (1,3,'09:00','20:00','12:00','13:00',1),(2,3,'09:00','20:00','12:30','13:30',1),
  (3,3,'10:00','20:00','13:00','14:00',1),(4,3,'09:00','19:00','12:00','13:00',1),
  (1,4,'09:00','21:00','12:00','13:00',1),(2,4,'09:00','21:00','12:30','13:30',1),
  (3,4,'10:00','21:00','13:00','14:00',1),(4,4,'09:00','20:00','12:00','13:00',1),
  (1,5,'09:00','21:00','12:00','13:00',1),(2,5,'09:00','21:00','12:30','13:30',1),
  (3,5,'10:00','20:00','13:00','14:00',1),(4,5,'09:00','20:00','12:00','13:00',1),
  (1,6,'08:00','19:00','12:00','13:00',1),(2,6,'08:00','18:00','12:00','12:30',1),
  (3,6,'09:00','17:00','12:30','13:30',1),(4,6,'08:00','17:00','12:00','12:30',1);

-- ------------------------------ Categorias ---------------------------
INSERT INTO categories (id,name,slug,is_chemical,color,sort_order,active) VALUES
  (1,'Cortes','corte',0,'#C8963E',10,1),
  (2,'Barba & Acabamento','barba',0,'#8A6E3F',20,1),
  (3,'Procedimentos Químicos','quimico',1,'#8E5BDE',30,1),
  (4,'Cuidados & Estética','cuidados',0,'#3DBE8B',40,1),
  (5,'Combos','combo',0,'#5B8DEF',50,1);

-- -------------------------------- Serviços ---------------------------
-- Cortes
INSERT INTO services (id,category_id,name,description,price_cents,promo_price_cents,duration_min,commission_pct,featured,sort_order,active) VALUES
  (1 ,1,'Corte de Cabelo Clássico','Tesoura e máquina, lavado e finalização. Inclui acabamento na nuca.',4500,NULL,40,50.00,1,10,1),
  (2 ,1,'Degradê Navalhado','Fade europeu, americano ou low com acabamento na navalha.',5500,NULL,50,50.00,1,20,1),
  (3 ,1,'Corte Social Executivo','Corte discreto para o dia a dia, com finalização em pomada ou cera.',6000,5400,45,50.00,0,30,1),
  (4 ,1,'Corte Infantil (até 10 anos)','Atendimento paciente, sem máquina barulhenta. Poltrona elevatória.',4000,NULL,30,45.00,0,40,1),
  (5 ,1,'Corte Black / Curly','Técnica de definição de cachos e corte a seco.',6500,NULL,60,50.00,0,50,1),
  (6 ,1,'Corte Máquina 100% (unidade)','Passada única de máquina, mesmo comprimento.',3000,NULL,20,50.00,0,60,1),
  (7 ,1,'Pezinho / Acabamento','Refaça o contorno da nuca e costeletas entre um corte e outro.',2000,NULL,15,50.00,0,70,1);

-- Barba & acabamento
INSERT INTO services (id,category_id,name,description,price_cents,promo_price_cents,duration_min,commission_pct,featured,sort_order,active) VALUES
  (8 ,2,'Barba Tradicional','Toalha quente, óleo pré-barba, navalhado e balm final.',3500,NULL,30,50.00,1,110,1),
  (9 ,2,'Barba Premium','Esfoliação, toalha quente, duas navalhadas e massagem facial.',5000,NULL,45,50.00,0,120,1),
  (10,2,'Desenho de Barba','Ajuste de linhas e volume, sem navalhado completo.',2500,NULL,20,50.00,0,130,1),
  (11,2,'Sobrancelha na Navalha','Alinhamento masculino com efeito natural.',1500,NULL,10,40.00,0,140,1);

-- Procedimentos químicos (destaque do pedido do cliente)
INSERT INTO services (id,category_id,name,description,price_cents,promo_price_cents,duration_min,commission_pct,chem_neutralization_note,featured,sort_order,active) VALUES
  (12,3,'Camuflagem de Grisalhos (Tonalizante)','Reduz até 70% dos fios brancos com efeito natural, sem mudança drástica de tom. Teste de mecha obrigatório.',6000,NULL,40,40.00,'Aplicar oxidante de no máximo 20 vol. Fazer teste de mecha e de pele 48h antes.',1,210,1),
  (13,3,'Coloração Completa','Cobertura total dos fios brancos ou mudança de tom, inclui matização.',9000,NULL,70,40.00,'Obrigatório teste de toque/mecha. Não aplicar sobre química de tioglicolato sem avaliação.',0,220,1),
  (14,3,'Descoloração / Platinado','Abertura de tom com pó descolorante, inclui matização e reconstrução.',16000,14500,140,40.00,'Uso de oxidante até 30 vol. Intervalo mínimo de 30 dias entre sessões. Realizar reconstrução no mesmo dia.',1,230,1),
  (15,3,'Alisamento Masculino (Tioglicolato)','Alisa e reduz volume de cachos e crespos, resultado duradouro.',13000,NULL,110,40.00,'INCOMPATÍVEL com guanidina, henna ou_progressiva anterior. Avaliação de elasticidade obrigatória.',1,240,1),
  (16,3,'Progressiva sem Formol','Redução de volume com ácido lático / organotratamento, sem formol.',11000,NULL,100,40.00,'Pré-lavagem com shampoo antirresíduos. Não lavar o cabelo por 48h após o procedimento.',0,250,1),
  (17,3,'Relaxamento de Barba','Alinha e doma fios rebeldes da barba, deixando o caimento uniforme.',7000,NULL,50,40.00,'Não aplicar pele irritada ou com cortes. Tempo de pausa máximo de 20 minutos.',0,260,1),
  (18,3,'Botox Capilar Masculino','Reconstrução de massa com máscaras ácidas e selagem térmica.',9500,NULL,80,40.00,'Evitar prancha acima de 200°C em fios descoloridos.',0,270,1),
  (19,3,'Matização / Banho de Brilho','Neutraliza amarelado de loiros e platinados.',5500,NULL,40,40.00,'Deixar agir no máximo 15 minutos acompanhando a cor.',0,280,1),
  (20,3,'Teste de Mecha + Avaliação Química','Avaliação de porosidade e Elasticidade antes de qualquer química (gratuito para agendados).',0,NULL,15,0.00,'Serviço obrigatório antes de qualquer procedimento químico pela primeira vez.',0,290,1);

-- Cuidados & estética
INSERT INTO services (id,category_id,name,description,price_cents,promo_price_cents,duration_min,commission_pct,featured,sort_order,active) VALUES
  (21,4,'Hidratação Profunda','Máscara reconstrutora com vapor e massagem capilar.',5500,NULL,45,40.00,0,310,1),
  (22,4,'Esfoliação Facial',    'Remoção de células mortas e desobstrução de poros.',4500,NULL,30,40.00,0,320,1),
  (23,4,'Limpeza de Pele Masculina','Extração, máscara calmante e alta frequência.',8500,NULL,60,40.00,0,330,1),
  (24,4,'Drenagem Facial Express','Massagem modeladora para redução de inchaço.',4000,NULL,25,40.00,0,340,1);

-- Combos
INSERT INTO services (id,category_id,name,description,price_cents,promo_price_cents,duration_min,commission_pct,featured,sort_order,active) VALUES
  (25,5,'Combo Corte + Barba','O pacote clássico da casa: corte completo e barba navalhada.',7500,6900,75,50.00,1,410,1),
  (26,5,'Combo Completo (Corte + Barba + Sobrancelha)','Experiência completa com acabamento total.',9000,8200,95,50.00,1,420,1),
  (27,5,'Combo Química + Corte','Camuflagem ou coloração com corte incluso.',10500,9900,95,45.00,0,430,1),
  (28,5,'Dia do Noivo (2 pessoas)','Corte + barba para dois, com café e sala reservada.',18000,NULL,150,50.00,0,440,1);

-- ------------------------------- Usuários ----------------------------
-- Contas são criadas pelo bootstrap administrativo protegido; não há credenciais padrão.

-- ------------------------- Agendas de exemplo ------------------------
-- Geradas dinamicamente por `npm run db:seed` (seed.js) para os próximos 7 dias.











