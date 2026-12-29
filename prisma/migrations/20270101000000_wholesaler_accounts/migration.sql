-- AlterTable
ALTER TABLE `InventoryItem` ADD COLUMN `supplierBillLineId` VARCHAR(40) NULL;

-- AlterTable
ALTER TABLE `SaleItem` ADD COLUMN `costPaise` BIGINT NULL;

-- AlterTable
ALTER TABLE `Payment` MODIFY `refType` ENUM('SALE', 'CREDIT', 'GIRVI', 'OLD_GOLD', 'EXPENSE', 'CASHBOOK', 'TRANSFER', 'OPENING', 'REPLEDGE', 'SUPPLIER') NOT NULL;

-- CreateTable
CREATE TABLE `SupplierBill` (
    `id` VARCHAR(191) NOT NULL,
    `billNo` VARCHAR(24) NOT NULL,
    `vendorId` VARCHAR(40) NOT NULL,
    `vendorBillNo` VARCHAR(40) NULL,
    `businessDate` DATE NOT NULL,
    `makingPaise` BIGINT NOT NULL DEFAULT 0,
    `gstPaise` BIGINT NOT NULL DEFAULT 0,
    `rateFixed` BOOLEAN NOT NULL DEFAULT false,
    `note` VARCHAR(255) NULL,
    `createdById` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupplierBill_billNo_key`(`billNo`),
    INDEX `SupplierBill_vendorId_businessDate_idx`(`vendorId`, `businessDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplierBillLine` (
    `id` VARCHAR(191) NOT NULL,
    `billId` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(40) NOT NULL,
    `tagNo` VARCHAR(30) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `metal` ENUM('GOLD', 'SILVER') NOT NULL,
    `purityPpt` INTEGER NOT NULL,
    `pieces` INTEGER NOT NULL,
    `grossMg` INTEGER NOT NULL,
    `netMg` INTEGER NOT NULL,
    `touchPpt` INTEGER NOT NULL,
    `owedFineMg` INTEGER NOT NULL,
    `rateDayPaise` BIGINT NOT NULL,
    `makingPaise` BIGINT NOT NULL DEFAULT 0,
    `costPaise` BIGINT NOT NULL,

    INDEX `SupplierBillLine_billId_idx`(`billId`),
    INDEX `SupplierBillLine_itemId_idx`(`itemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplierEntry` (
    `id` VARCHAR(191) NOT NULL,
    `vendorId` VARCHAR(40) NOT NULL,
    `businessDate` DATE NOT NULL,
    `type` VARCHAR(12) NOT NULL,
    `metal` VARCHAR(10) NULL,
    `fineMg` INTEGER NOT NULL DEFAULT 0,
    `paise` BIGINT NOT NULL DEFAULT 0,
    `ratePaise` BIGINT NULL,
    `billId` VARCHAR(40) NULL,
    `paymentId` VARCHAR(40) NULL,
    `source` VARCHAR(12) NULL,
    `givenMg` INTEGER NOT NULL DEFAULT 0,
    `note` VARCHAR(255) NULL,
    `reversedOfId` VARCHAR(40) NULL,
    `createdById` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupplierEntry_reversedOfId_key`(`reversedOfId`),
    INDEX `SupplierEntry_vendorId_businessDate_idx`(`vendorId`, `businessDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplierLot` (
    `id` VARCHAR(191) NOT NULL,
    `vendorId` VARCHAR(40) NOT NULL,
    `metal` VARCHAR(10) NOT NULL,
    `side` VARCHAR(8) NOT NULL,
    `fineMg` INTEGER NOT NULL,
    `valuePaise` BIGINT NOT NULL,
    `billLineId` VARCHAR(40) NULL,
    `entryId` VARCHAR(40) NOT NULL,
    `lotDate` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SupplierLot_vendorId_metal_side_idx`(`vendorId`, `metal`, `side`),
    INDEX `SupplierLot_entryId_idx`(`entryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplierLotUse` (
    `id` VARCHAR(191) NOT NULL,
    `entryId` VARCHAR(40) NOT NULL,
    `lotId` VARCHAR(40) NOT NULL,
    `fineMg` INTEGER NOT NULL,
    `valuePaise` BIGINT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SupplierLotUse_lotId_idx`(`lotId`),
    INDEX `SupplierLotUse_entryId_idx`(`entryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SupplierBillLine` ADD CONSTRAINT `SupplierBillLine_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `SupplierBill`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

