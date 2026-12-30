// Implements: FR-GIR-16 | Screen: S-53 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §6
// The sum of a buy-back: the price pays the loans, and only the difference changes hands.
// Whole paise throughout.

export const fineMg = (netMg: number, purityPct: number) => Math.round((netMg * purityPct) / 100);

export const priceOf = (netMg: number, purityPct: number, ratePaisePerFineGram: number) => Math.round(((netMg / 1000) * purityPct * ratePaisePerFineGram) / 100);

export interface Due {
  loanId: string;
  principalPaise: number;
  interestPaise: number;
}

export interface LoanShare extends Due {
  fromPrice: { interestPaise: number; principalPaise: number };
  short: { interestPaise: number; principalPaise: number };
}

/** The price is shared over the tickets in order, interest before principal on each. */
export function shareOut(pricePaise: number, dues: Due[]) {
  let left = pricePaise;
  const loans: LoanShare[] = dues.map((due) => {
    const interest = Math.min(left, due.interestPaise);
    left -= interest;
    const principal = Math.min(left, due.principalPaise);
    left -= principal;
    return {
      ...due,
      fromPrice: { interestPaise: interest, principalPaise: principal },
      short: { interestPaise: due.interestPaise - interest, principalPaise: due.principalPaise - principal },
    };
  });
  const duesPaise = dues.reduce((n, d) => n + d.principalPaise + d.interestPaise, 0);
  return { loans, duesPaise, excessPaise: Math.max(0, pricePaise - duesPaise), shortPaise: Math.max(0, duesPaise - pricePaise) };
}
