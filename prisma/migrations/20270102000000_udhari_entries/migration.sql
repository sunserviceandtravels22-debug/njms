-- Udhari: reversible receipts, advances, cheques, dated terms and write-off details.
-- Columns are only added, so the version already running keeps working.
ALTER TABLE `CustomerCredit`
  ADD COLUMN `termsHistory` TEXT NULL,
  ADD COLUMN `writtenOffAt` DATE NULL,
  ADD COLUMN `writtenOffPaise` BIGINT NOT NULL DEFAULT 0;

ALTER TABLE `CreditPayment`
  ADD COLUMN `advancePaise` BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN `cashbookPaymentId` VARCHAR(40) NULL,
  ADD COLUMN `chequeNo` VARCHAR(40) NULL,
  ADD COLUMN `chequeStatus` VARCHAR(10) NULL,
  ADD COLUMN `reversedAt` DATETIME(3) NULL,
  ADD COLUMN `reversedById` VARCHAR(40) NULL,
  ADD COLUMN `reversalReason` VARCHAR(255) NULL;
