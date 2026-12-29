// Implements: FR-CRD-04 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §5
// How money received against udhari is divided. Every rupee is interest, principal or
// advance; interest taken or waived never exceeds what is due. The screen's preview and
// the saved entry both use this.

export type SplitChoice = 'INTEREST_FIRST' | 'PRINCIPAL_FIRST' | 'INTEREST_ONLY' | 'PRINCIPAL_ONLY' | 'CUSTOM_SPLIT';

export interface SplitInput {
  choice: SplitChoice;
  principalDuePaise: bigint;
  interestDuePaise: bigint;
  amountPaise?: bigint; // every choice except CUSTOM_SPLIT
  interestPaise?: bigint; // CUSTOM_SPLIT: agreed figures
  principalPaise?: bigint;
  waivePaise?: bigint;
}

export interface Split {
  receivedPaise: bigint;
  interestPaise: bigint;
  principalPaise: bigint;
  advancePaise: bigint;
  waivedPaise: bigint;
  principalLeftPaise: bigint;
  interestLeftPaise: bigint;
}

export type SplitResult = { ok: true; split: Split } | { ok: false; error: string };

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const rs = (p: bigint) => `₹${(Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const no = (error: string): SplitResult => ({ ok: false, error });

export function splitPayment(input: SplitInput): SplitResult {
  const { choice, principalDuePaise: principalDue, interestDuePaise: interestDue } = input;
  const waived = input.waivePaise ?? 0n;
  let interest = 0n;
  let principal = 0n;
  let received: bigint;

  if (choice === 'CUSTOM_SPLIT') {
    interest = input.interestPaise ?? 0n;
    const offered = input.principalPaise ?? 0n;
    if (interest < 0n || offered < 0n) return no('Amounts cannot be negative');
    if (interest > interestDue) return no(`Only ${rs(interestDue)} interest is due`);
    principal = min(offered, principalDue);
    received = interest + offered;
  } else {
    received = input.amountPaise ?? 0n;
    if (received < 0n) return no('Amounts cannot be negative');
    if (choice === 'INTEREST_ONLY') {
      if (received > 0n && interestDue === 0n) return no('No interest is due on this udhari');
      if (received > interestDue) return no(`Only ${rs(interestDue)} interest is due`);
      interest = received;
    } else if (choice === 'PRINCIPAL_ONLY' || choice === 'PRINCIPAL_FIRST') {
      principal = min(received, principalDue);
      interest = min(received - principal, interestDue);
    } else {
      interest = min(received, interestDue);
      principal = min(received - interest, principalDue);
    }
  }

  if (waived < 0n) return no('Amounts cannot be negative');
  if (waived > interestDue - interest) return no(`Only ${rs(interestDue - interest)} interest is left to waive`);
  if (received === 0n && waived === 0n) return no('Enter the amount received');

  return {
    ok: true,
    split: {
      receivedPaise: received,
      interestPaise: interest,
      principalPaise: principal,
      advancePaise: received - interest - principal,
      waivedPaise: waived,
      principalLeftPaise: principalDue - principal,
      interestLeftPaise: interestDue - interest - waived,
    },
  };
}
