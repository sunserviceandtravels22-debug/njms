import bcrypt from 'bcryptjs';
import { db } from '@/server/db';
import { User, Role } from '@prisma/client';

export type PinTier = 'STAFF' | 'MANAGER' | 'OWNER';

export interface PinGateResult {
  authorized: boolean;
  authorizedByUserId?: string;
  authorizedByName?: string;
  error?: string;
}

export const PinGate = {
  /**
   * Validates if the action is authorized, either by the user's own PIN or an elevated supervisor override PIN.
   */
  async authorize(params: {
    currentUser: User;
    requiredTier: PinTier;
    pin?: string;
  }): Promise<PinGateResult> {
    const { currentUser, requiredTier, pin } = params;

    if (!pin) {
      return { authorized: false, error: `${requiredTier} Authorization PIN is required for this operation.` };
    }

    const pepper = process.env.PIN_PEPPER || '';

    // If current user is already OWNER, their own PIN suffices for any tier
    if (currentUser.role === Role.OWNER && currentUser.pinHash) {
      const match = await bcrypt.compare(pin + pepper, currentUser.pinHash);
      if (match) {
        return {
          authorized: true,
          authorizedByUserId: currentUser.id,
          authorizedByName: currentUser.name,
        };
      }
    }

    // If current user is MANAGER and required tier is STAFF or MANAGER
    if (currentUser.role === Role.MANAGER && requiredTier !== 'OWNER' && currentUser.pinHash) {
      const match = await bcrypt.compare(pin + pepper, currentUser.pinHash);
      if (match) {
        return {
          authorized: true,
          authorizedByUserId: currentUser.id,
          authorizedByName: currentUser.name,
        };
      }
    }

    // If current user is STAFF and only STAFF tier is required
    if (currentUser.role === Role.STAFF && requiredTier === 'STAFF' && currentUser.pinHash) {
      const match = await bcrypt.compare(pin + pepper, currentUser.pinHash);
      if (match) {
        return {
          authorized: true,
          authorizedByUserId: currentUser.id,
          authorizedByName: currentUser.name,
        };
      }
    }

    // Otherwise, check for Supervisor Override PIN
    const eligibleRoles = requiredTier === 'OWNER' ? [Role.OWNER] : [Role.OWNER, Role.MANAGER];
    const supervisors = await db.user.findMany({
      where: {
        role: { in: eligibleRoles },
        active: true,
        pinHash: { not: null },
      },
    });

    for (const supervisor of supervisors) {
      if (supervisor.pinHash) {
        const match = await bcrypt.compare(pin + pepper, supervisor.pinHash);
        if (match) {
          return {
            authorized: true,
            authorizedByUserId: supervisor.id,
            authorizedByName: `${supervisor.name} (${supervisor.role} Override)`,
          };
        }
      }
    }

    return {
      authorized: false,
      error: `Invalid PIN. Requires valid authorization from an active ${requiredTier}.`,
    };
  },
};
