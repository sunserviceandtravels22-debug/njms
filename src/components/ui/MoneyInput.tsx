// Implements: NFR-03 | Component: C-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §6
// A rupee box: commas as you type and the figure in words underneath, so one zero too
// many is seen before saving. The value is plain digits.
import React from 'react';
import { groupIndian, plainAmount, rupeesInWords } from '@/domain/inWords';

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onValue: (plain: string) => void;
  words?: boolean;
}

export function MoneyInput({ value, onValue, words = true, className = '', ...rest }: Props) {
  return (
    <span className="block">
      <span className="flex items-center gap-2 min-h-[48px] px-3 border border-hairline rounded-xl bg-canvas">
        <span className="text-muted" aria-hidden>₹</span>
        <input
          {...rest}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value ? groupIndian(value) : ''}
          onChange={(e) => onValue(plainAmount(e.target.value))}
          className={`w-full min-w-0 bg-transparent text-lg tabular-nums outline-none ${className}`}
        />
      </span>
      {words && value && <span className="block mt-1 text-xs text-muted">{rupeesInWords(value)}</span>}
    </span>
  );
}
