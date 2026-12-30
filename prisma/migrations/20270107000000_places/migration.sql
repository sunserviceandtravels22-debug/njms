-- AlterTable
ALTER TABLE `InventoryItem` ADD COLUMN `homePlaceId` VARCHAR(40) NULL,
    ADD COLUMN `placeId` VARCHAR(40) NULL;

-- AlterTable
ALTER TABLE `StorageLocation` ADD COLUMN `capacity` INTEGER NULL,
    ADD COLUMN `code` VARCHAR(24) NULL,
    ADD COLUMN `colour` VARCHAR(20) NULL,
    ADD COLUMN `dailyOut` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `emptyWeightMg` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `holdsMetal` VARCHAR(6) NULL,
    ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT 'OTHER',
    ADD COLUMN `parentId` VARCHAR(40) NULL,
    ADD COLUMN `purpose` VARCHAR(5) NOT NULL DEFAULT 'BOTH',
    ADD COLUMN `sealNo` VARCHAR(30) NULL;

-- AlterTable
ALTER TABLE `Tray` ADD COLUMN `placeId` VARCHAR(40) NULL;

-- CreateTable
CREATE TABLE `PlaceMove` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(6) NOT NULL,
    `entityId` VARCHAR(40) NOT NULL,
    `fromId` VARCHAR(40) NULL,
    `toId` VARCHAR(40) NULL,
    `how` VARCHAR(12) NOT NULL,
    `byUserId` VARCHAR(40) NOT NULL,
    `note` VARCHAR(255) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PlaceMove_entityId_at_idx`(`entityId`, `at`),
    INDEX `PlaceMove_toId_at_idx`(`toId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `InventoryItem_placeId_idx` ON `InventoryItem`(`placeId`);

-- CreateIndex
CREATE UNIQUE INDEX `StorageLocation_code_key` ON `StorageLocation`(`code`);

-- CreateIndex
CREATE INDEX `StorageLocation_parentId_idx` ON `StorageLocation`(`parentId`);

-- CreateIndex
CREATE UNIQUE INDEX `Tray_placeId_key` ON `Tray`(`placeId`);

