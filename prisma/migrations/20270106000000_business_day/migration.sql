-- Day opening and closing, one row per day.
CREATE TABLE `BusinessDay` (
  `id` VARCHAR(191) NOT NULL,
  `date` DATE NOT NULL,
  `state` VARCHAR(10) NOT NULL,
  `openedAt` DATETIME(3) NULL,
  `openedById` VARCHAR(40) NULL,
  `openingExpectedPaise` BIGINT NULL,
  `openingCountedPaise` BIGINT NULL,
  `openingReason` VARCHAR(255) NULL,
  `closedAt` DATETIME(3) NULL,
  `closedById` VARCHAR(40) NULL,
  `expectedPaise` BIGINT NULL,
  `countedPaise` BIGINT NULL,
  `differencePaise` BIGINT NULL,
  `reason` VARCHAR(255) NULL,
  `details` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `BusinessDay_date_key`(`date`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
