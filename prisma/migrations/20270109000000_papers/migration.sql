-- CreateTable
CREATE TABLE `Paper` (
    `id` VARCHAR(191) NOT NULL,
    `type` VARCHAR(24) NOT NULL,
    `number` VARCHAR(30) NOT NULL,
    `recordId` VARCHAR(90) NOT NULL,
    `customerId` VARCHAR(40) NULL,
    `date` DATE NOT NULL,
    `content` LONGTEXT NOT NULL,
    `prints` INTEGER NOT NULL DEFAULT 0,
    `cancelledAt` DATETIME(3) NULL,
    `createdById` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Paper_number_idx`(`number`),
    INDEX `Paper_customerId_date_idx`(`customerId`, `date`),
    INDEX `Paper_date_idx`(`date`),
    UNIQUE INDEX `Paper_type_recordId_key`(`type`, `recordId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

