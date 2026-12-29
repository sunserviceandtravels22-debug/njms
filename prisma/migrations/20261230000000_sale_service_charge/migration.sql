-- Repair or polish charge on a bill
ALTER TABLE `Sale` ADD COLUMN `serviceChargePaise` BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN `serviceNote` VARCHAR(120) NULL;
