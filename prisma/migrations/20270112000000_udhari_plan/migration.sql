-- AlterTable
ALTER TABLE `Customer` ADD COLUMN `standingOverride` VARCHAR(8) NULL;

-- AlterTable
ALTER TABLE `CustomerCredit` ADD COLUMN `disputedNote` VARCHAR(255) NULL,
    ADD COLUMN `instalmentEveryDays` INTEGER NULL,
    ADD COLUMN `instalmentPaise` BIGINT NULL,
    ADD COLUMN `instalmentStart` DATE NULL;

