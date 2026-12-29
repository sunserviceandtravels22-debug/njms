-- A cost entered after the sale can be marked as an estimate.
ALTER TABLE `SaleItem` ADD COLUMN `costIsEstimate` BOOLEAN NOT NULL DEFAULT false;
