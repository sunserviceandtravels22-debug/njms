/**
 * ApprovalService — maker-checker protocol for NJMS (Blueprint §4.4).
 *
 * Every high-risk action (write-off, LTV exception, large cash payout,
 * sale void, karigar loss override) goes through this before execution.
 *
 * Auth tiers (enforced in Settings):
 *   STAFF  → no approval actions
 *   MANAGER → approve up to configured limits
 *   OWNER   → approve anything; required for write-offs & dual-control
 */

import { db } from '@/server/db';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ApprovalAction =
  | 'WRITE_OFF'
  | 'LTV_EXCEPTION'
  | 'LARGE_PAYOUT'
  | 'KARIGAR_LOSS_OVERRIDE'
  | 'RATE_OVERRIDE'
  | 'VOID_SALE'
  | 'DISCOUNT_OVERRIDE'
  | 'SETTLEMENT_QUEUE_OVERRIDE'
  | 'BACKDATED_ENTRY'
  | 'JANGAD_DEFAULT'
  | 'GIRVI_FORFEITURE'
  | 'KARIGAR_DISPUTE_LEGAL';

export interface CreateApprovalParams {
  action: ApprovalAction;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  reason: string;
  requestedByUserId: string;
  requiresDualControl?: boolean;
}

export interface ResolveApprovalParams {
  requestId: string;
  approverId: string;
  /** For dual-control actions, second approver ID */
  secondApproverId?: string;
}

// ─── Service ──────────────────────────────────────────────────────────────────

export const approvalService = {
  /**
   * Create an approval request for a high-risk action.
   * Returns the created ApprovalRequest row.
   */
  async request(params: CreateApprovalParams) {
    const isDual = params.requiresDualControl ?? false;

    const req = await (db as any).approvalRequest.create({
      data: {
        requestedByUserId: params.requestedByUserId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        payload: params.payload,
        reason: params.reason,
        status: 'PENDING',
        requiresDualControl: isDual,
      },
    });

    return req;
  },

  /**
   * Approve a pending request.
   * - Owner PIN validation happens at the API route layer (pinGate middleware).
   * - For dual-control actions, secondApproverId is required.
   */
  async approve(params: ResolveApprovalParams) {
    const existing = await (db as any).approvalRequest.findUniqueOrThrow({
      where: { id: params.requestId },
    });

    if (existing.status !== 'PENDING') {
      throw new Error(`ApprovalRequest ${params.requestId} is not PENDING (current: ${existing.status})`);
    }

    if (existing.requiresDualControl && !params.secondApproverId) {
      throw new Error('Dual control required: secondApproverId must be provided');
    }

    if (existing.requiresDualControl && params.secondApproverId === params.approverId) {
      throw new Error('Dual control: first and second approver must be different users');
    }

    if (params.approverId === existing.requestedByUserId) {
      throw new Error('Maker-checker violation: approver cannot be the same as requester');
    }

    const updated = await (db as any).approvalRequest.update({
      where: { id: params.requestId },
      data: {
        status: 'APPROVED',
        approvedByUserId: params.approverId,
        secondApproverId: params.secondApproverId,
        resolvedAt: new Date(),
      },
    });

    return updated;
  },

  /**
   * Reject a pending request with a reason.
   */
  async reject(params: ResolveApprovalParams & { reason: string }) {
    const existing = await (db as any).approvalRequest.findUniqueOrThrow({
      where: { id: params.requestId },
    });

    if (existing.status !== 'PENDING') {
      throw new Error(`ApprovalRequest ${params.requestId} is not PENDING`);
    }

    return (db as any).approvalRequest.update({
      where: { id: params.requestId },
      data: {
        status: 'REJECTED',
        rejectedByUserId: params.approverId,
        reason: params.reason,
        resolvedAt: new Date(),
      },
    });
  },

  /**
   * Check whether an action requires approval (reads from Settings).
   * Falls back to secure defaults if setting is missing.
   */
  async requiresApproval(
    action: ApprovalAction,
    amountPaise?: bigint,
  ): Promise<boolean> {
    // Actions that ALWAYS require approval regardless of settings
    const alwaysRequired: ApprovalAction[] = [
      'WRITE_OFF',
      'GIRVI_FORFEITURE',
      'JANGAD_DEFAULT',
      'KARIGAR_DISPUTE_LEGAL',
      'BACKDATED_ENTRY',
    ];
    if (alwaysRequired.includes(action)) return true;

    // Large payout threshold from settings
    if (action === 'LARGE_PAYOUT' && amountPaise !== undefined) {
      let thresholdPaise = BigInt(20_000_00); // default ₹20,000
      try {
        const setting = await db.setting.findFirst({
          where: { key: 'approval_large_payout_threshold_paise' },
        });
        if (setting?.value) {
          thresholdPaise = BigInt(setting.value as string);
        }
      } catch {
        // silently use default
      }
      return amountPaise >= thresholdPaise;
    }

    // Discount override threshold
    if (action === 'DISCOUNT_OVERRIDE') {
      let maxPct = 5; // default 5%
      try {
        const setting = await db.setting.findFirst({
          where: { key: 'approval_discount_override_max_pct' },
        });
        if (setting?.value) maxPct = Number(setting.value);
      } catch {
        // silently use default
      }
      // caller passes discount pct as amountPaise (repurposed field)
      return amountPaise !== undefined && Number(amountPaise) > maxPct;
    }

    // Void sale: always requires manager/owner
    if (action === 'VOID_SALE') return true;

    // Rate override: always requires manager/owner
    if (action === 'RATE_OVERRIDE') return true;

    return false;
  },

  /**
   * List pending approval requests for a given entity or action type.
   */
  async listPending(filter?: { action?: ApprovalAction; entityType?: string }) {
    return (db as any).approvalRequest.findMany({
      where: {
        status: 'PENDING',
        ...(filter?.action ? { action: filter.action } : {}),
        ...(filter?.entityType ? { entityType: filter.entityType } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  },
};
