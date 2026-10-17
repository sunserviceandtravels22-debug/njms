import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db } from '@/server/db';

const BACKUP_DIR = path.join(process.cwd(), 'storage', 'backups', 'daily');
const ALGORITHM = 'aes-256-gcm';
const DEFAULT_SECRET = process.env.BACKUP_SECRET || 'NJMS_SARAFA_SECURE_ZERO_DATA_LOSS_KEY_32B';

// Derive 32-byte key
function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(DEFAULT_SECRET).digest();
}

/**
 * Encrypts buffer with AES-256-GCM
 */
export function encryptData(buffer: Buffer): { encrypted: Buffer; iv: Buffer; tag: Buffer } {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { encrypted, iv, tag };
}

/**
 * Decrypts AES-256-GCM encrypted payload
 */
export function decryptData(encrypted: Buffer, iv: Buffer, tag: Buffer): Buffer {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

/**
 * Executes a full local server snapshot and records audit log
 */
export async function createLocalDatabaseSnapshot(userId: string = 'system') {
  // Ensure backup directory exists
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  // Fetch all primary domain tables
  const [
    customers,
    sales,
    saleItems,
    girviLoans,
    girviItems,
    payments,
    inventoryItems,
    oldGoldVouchers,
    oldGoldItems,
    customerCredits,
    creditPayments,
    jangadVouchers,
    jangadItems,
  ] = await Promise.all([
    db.customer.findMany(),
    db.sale.findMany(),
    db.saleItem.findMany(),
    db.girviLoan.findMany(),
    db.girviItem.findMany(),
    db.payment.findMany(),
    db.inventoryItem.findMany(),
    db.oldGoldVoucher.findMany(),
    db.oldGoldItem.findMany(),
    db.customerCredit.findMany(),
    db.creditPayment.findMany(),
    db.jangadVoucher.findMany(),
    db.jangadItem.findMany(),
  ]);

  const databaseSnapshot = {
    exportedAt: new Date().toISOString(),
    system: 'NJMS Sarafa ERP',
    version: '2.0.0',
    recordCounts: {
      customers: customers.length,
      sales: sales.length,
      saleItems: saleItems.length,
      girviLoans: girviLoans.length,
      girviItems: girviItems.length,
      payments: payments.length,
      inventoryItems: inventoryItems.length,
      oldGoldVouchers: oldGoldVouchers.length,
      oldGoldItems: oldGoldItems.length,
      customerCredits: customerCredits.length,
      creditPayments: creditPayments.length,
      jangadVouchers: jangadVouchers.length,
      jangadItems: jangadItems.length,
    },
    data: {
      customers,
      sales,
      saleItems,
      girviLoans,
      girviItems,
      payments,
      inventoryItems,
      oldGoldVouchers,
      oldGoldItems,
      customerCredits,
      creditPayments,
      jangadVouchers,
      jangadItems,
    },
  };

  // Convert BigInt to string safely for JSON serialization
  const jsonString = JSON.stringify(databaseSnapshot, (_, val) =>
    typeof val === 'bigint' ? val.toString() : val
  );

  const rawBuffer = Buffer.from(jsonString, 'utf-8');
  const checksumSha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  // AES-256-GCM encryption
  const { encrypted, iv, tag } = encryptData(rawBuffer);
  const packagePayload = Buffer.concat([iv, tag, encrypted]);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `njms_backup_${timestamp}.enc`;
  const filePath = path.join(BACKUP_DIR, fileName);

  fs.writeFileSync(filePath, packagePayload);

  const totalRecords = Object.values(databaseSnapshot.recordCounts).reduce((a, b) => a + b, 0);

  // Write BackupAuditLog to database
  const log = await db.backupAuditLog.create({
    data: {
      backupType: 'DAILY_SERVER_DUMP',
      destination: 'LOCAL_SERVER_STORAGE',
      fileName,
      fileSizeBytes: BigInt(packagePayload.length),
      checksumSha256,
      encryptionAlgo: 'AES-256-GCM',
      status: 'SUCCESS',
      recordsCount: totalRecords,
      verifiedAt: new Date(),
      createdById: userId,
    },
  });

  return {
    logId: log.id,
    fileName,
    filePath,
    fileSizeBytes: packagePayload.length,
    checksumSha256,
    totalRecords,
    snapshotData: databaseSnapshot,
  };
}
