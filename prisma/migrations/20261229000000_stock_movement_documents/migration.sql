-- Adds only: two new tables and opening stock entries. No existing data is changed.
-- CreateTable
CREATE TABLE IF NOT EXISTS `StockMovement` (
    `id` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(40) NOT NULL,
    `tagNo` VARCHAR(30) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `metal` ENUM('GOLD', 'SILVER') NOT NULL,
    `purityPpt` INTEGER NOT NULL,
    `category` VARCHAR(60) NOT NULL,
    `ownership` ENUM('OWNED', 'MEMO_IN') NOT NULL DEFAULT 'OWNED',
    `type` VARCHAR(20) NOT NULL,
    `pieces` INTEGER NOT NULL,
    `grossMg` INTEGER NOT NULL,
    `netMg` INTEGER NOT NULL,
    `fineMg` INTEGER NOT NULL,
    `refType` VARCHAR(30) NULL,
    `refId` VARCHAR(40) NULL,
    `reason` VARCHAR(255) NULL,
    `businessDate` DATE NOT NULL,
    `byUserId` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StockMovement_itemId_idx`(`itemId`),
    INDEX `StockMovement_businessDate_metal_idx`(`businessDate`, `metal`),
    INDEX `StockMovement_refType_refId_idx`(`refType`, `refId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `DocumentSnapshot` (
    `id` VARCHAR(191) NOT NULL,
    `docType` VARCHAR(30) NOT NULL,
    `refId` VARCHAR(40) NOT NULL,
    `docNo` VARCHAR(40) NOT NULL,
    `data` JSON NOT NULL,
    `printCount` INTEGER NOT NULL DEFAULT 0,
    `createdById` VARCHAR(40) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `DocumentSnapshot_docNo_idx`(`docNo`),
    UNIQUE INDEX `DocumentSnapshot_docType_refId_key`(`docType`, `refId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Opening entry for every piece already in stock, so the ledger starts from today's figures
INSERT INTO `StockMovement` (id,itemId,tagNo,name,metal,purityPpt,category,ownership,type,pieces,grossMg,netMg,fineMg,refType,reason,businessDate,byUserId)
SELECT UUID(), i.id, i.tagNo, i.name, i.metal, i.purityPpt, i.category, i.ownership, 'OPENING',
       GREATEST(i.quantity,0), i.grossWeightMg, i.netWeightMg, ROUND(i.netWeightMg*i.purityPpt/1000), 'MIGRATION', 'Stock on hand when the ledger started', CURDATE(), i.createdById
FROM `InventoryItem` i
WHERE i.status NOT IN ('SOLD','LOST','RETURNED','RETURNED_TO_VENDOR','MELTED')
  AND (i.quantity > 0 OR i.netWeightMg > 0)
  AND NOT EXISTS (SELECT 1 FROM `StockMovement` m WHERE m.itemId = i.id);
