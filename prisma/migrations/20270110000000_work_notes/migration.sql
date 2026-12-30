-- CreateTable
CREATE TABLE `WorkNote` (
    `key` VARCHAR(90) NOT NULL,
    `snoozeUntil` DATE NULL,
    `snoozeRank` INTEGER NULL,
    `dismissedAt` DATETIME(3) NULL,
    `dismissReason` VARCHAR(255) NULL,
    `dismissedAmountPaise` BIGINT NULL,
    `handlerId` VARCHAR(40) NULL,
    `note` VARCHAR(255) NULL,
    `outcome` VARCHAR(20) NULL,
    `promiseDate` DATE NULL,
    `promisePaise` BIGINT NULL,
    `lastContactAt` DATETIME(3) NULL,
    `updatedById` VARCHAR(40) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

