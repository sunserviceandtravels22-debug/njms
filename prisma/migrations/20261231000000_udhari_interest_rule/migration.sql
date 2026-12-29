-- Accounts that already exist keep the rule they were opened under; new ones compound continuously
ALTER TABLE `CustomerCredit` ADD COLUMN `interestRule` VARCHAR(12) NOT NULL DEFAULT 'RESTART';
ALTER TABLE `CustomerCredit` ALTER COLUMN `interestRule` SET DEFAULT 'CONTINUOUS';
