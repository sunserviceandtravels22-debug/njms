// Implements: FR-POS-07 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §2
// Print one document and nothing else. The element marked data-print-area is copied into a
// print-only holder, so menus, buttons and the rest of the screen stay off the paper.

export type PaperSize = 'A4' | 'A5' | 'THERMAL';

const PAGE: Record<PaperSize, string> = {
  A4: '@page { size: A4; margin: 0; } .print-root { padding: 10mm; }',
  A5: '@page { size: A5; margin: 0; } .print-root { padding: 8mm; }',
  THERMAL: '@page { size: 80mm auto; margin: 0; } .print-root { padding: 2mm; width: 80mm; }',
};

export function printDocument(title: string, paper: PaperSize = 'A4') {
  const areas = document.querySelectorAll<HTMLElement>('[data-print-area]');
  const area = areas[areas.length - 1];
  if (!area) return window.print();

  const root = document.createElement('div');
  root.className = 'print-root';
  root.appendChild(area.cloneNode(true));
  const style = document.createElement('style');
  style.textContent = `@media print { ${PAGE[paper]} }`;

  // The browser shows the page title on the paper and in the PDF file name
  const was = document.title;
  document.title = title;
  document.head.appendChild(style);
  document.body.appendChild(root);

  const done = () => {
    root.remove();
    style.remove();
    document.title = was;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}
