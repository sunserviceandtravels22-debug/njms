-- Cash book: what each line is for, who it was with, gateway charges and cheques.
-- Columns are only added, so the version already running keeps working.
ALTER TABLE `Payment`
  ADD COLUMN `purpose` VARCHAR(24) NULL,
  ADD COLUMN `party` VARCHAR(120) NULL,
  ADD COLUMN `note` VARCHAR(255) NULL,
  ADD COLUMN `chargePaise` BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN `chequeNo` VARCHAR(40) NULL,
  ADD COLUMN `chequeStatus` VARCHAR(10) NULL;

CREATE INDEX `Payment_businessDate_idx` ON `Payment`(`businessDate`);
