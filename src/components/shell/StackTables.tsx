'use client';
// Implements: NFR-RSP | Component: C-02 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §1
// Every data table becomes cards on a phone. This puts each column's heading on its cells;
// the look is in globals.css. Mark a table data-nostack to keep it a table (printed slips).
import { useEffect } from 'react';

export function labelTables(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>('table:not([data-nostack])').forEach((table) => {
    const head = table.tHead?.rows[table.tHead.rows.length - 1];
    if (!head) return;
    table.setAttribute('data-stack', '');
    const labels: string[] = [];
    for (const th of Array.from(head.cells)) for (let i = 0; i < th.colSpan; i++) labels.push(th.textContent?.trim() ?? '');
    const rows = Array.from(table.rows).filter((r) => r.parentElement !== table.tHead);
    for (const row of rows) {
      let column = 0;
      for (const cell of Array.from(row.cells)) {
        const label = cell.colSpan === 1 ? labels[column] : '';
        if (label && cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
        column += cell.colSpan;
      }
    }
  });
}

export function StackTables() {
  useEffect(() => {
    const root = document.querySelector('main');
    if (!root) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelTables(root));
    };
    run();
    // Rows arrive after the data loads; only additions matter, so our own labels do not loop
    const watch = new MutationObserver(run);
    watch.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
