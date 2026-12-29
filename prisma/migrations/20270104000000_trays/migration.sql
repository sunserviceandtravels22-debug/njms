-- Tray weighing: the trays and every count of them.
CREATE TABLE `Tray` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(60) NOT NULL,
  `metal` ENUM('GOLD', 'SILVER') NOT NULL,
  `categories` TEXT NOT NULL,
  `purityPpt` INTEGER NULL,
  `tareMg` INTEGER NOT NULL DEFAULT 0,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `TrayCount` (
  `id` VARCHAR(191) NOT NULL,
  `trayId` VARCHAR(191) NOT NULL,
  `businessDate` DATE NOT NULL,
  `scaleMg` INTEGER NOT NULL,
  `expectedMg` INTEGER NOT NULL,
  `tareMg` INTEGER NOT NULL,
  `pieces` INTEGER NOT NULL,
  `itemIds` LONGTEXT NOT NULL,
  `status` VARCHAR(10) NOT NULL DEFAULT 'COUNTED',
  `reason` VARCHAR(255) NULL,
  `approvedById` VARCHAR(40) NULL,
  `createdById` VARCHAR(40) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `TrayCount_trayId_createdAt_idx`(`trayId`, `createdAt`),
  INDEX `TrayCount_businessDate_idx`(`businessDate`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `TrayCount` ADD CONSTRAINT `TrayCount_trayId_fkey` FOREIGN KEY (`trayId`) REFERENCES `Tray`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
