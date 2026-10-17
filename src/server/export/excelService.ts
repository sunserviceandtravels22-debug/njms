import ExcelJS from 'exceljs';

/**
 * NJMS Enterprise Multi-Sheet Excel Export Service
 * Formatted with bold navy headers (#1E3A8A), Indian currency formatting,
 * and 3-decimal gram weights.
 */

// Colors & Styling
const NAVY_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A8A' }, // Deep Navy
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 11,
  bold: true,
  color: { argb: 'FFFFFFFF' },
};

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 26;
  row.eachCell((cell) => {
    cell.fill = NAVY_HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = BORDER_THIN;
  });
}

function autoFitColumns(worksheet: ExcelJS.Worksheet) {
  worksheet.columns.forEach((col) => {
    let maxLen = 12;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const val = cell.value ? cell.value.toString() : '';
      if (val.length > maxLen) maxLen = Math.min(val.length + 3, 40);
    });
    col.width = maxLen;
  });
}

/**
 * Generates Inventory Master Stock Sheet
 */
export async function generateInventoryExcel(items: any[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Narayan Jewellers ERP';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Inventory Stock Master');

  ws.columns = [
    { header: 'Tag / Barcode', key: 'tagNo', width: 16 },
    { header: 'SKU', key: 'sku', width: 18 },
    { header: 'Ornament Name', key: 'name', width: 28 },
    { header: 'Metal', key: 'metal', width: 12 },
    { header: 'Purity (ppt)', key: 'purityPpt', width: 14 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Gross Wt (g)', key: 'grossWeightGrams', width: 15 },
    { header: 'Stone Wt (g)', key: 'stoneWeightGrams', width: 15 },
    { header: 'Net Wt (g)', key: 'netWeightGrams', width: 15 },
    { header: 'Fine Wt (g)', key: 'fineWeightGrams', width: 15 },
    { header: 'Labour Type', key: 'makingType', width: 14 },
    { header: 'Making Rate (₹)', key: 'makingValueRupees', width: 16 },
    { header: 'Cost (₹)', key: 'costRupees', width: 16 },
    { header: 'HUID', key: 'huid', width: 14 },
    { header: 'Status', key: 'status', width: 15 },
  ];

  styleHeaderRow(ws.getRow(1));

  let rowIndex = 2;
  for (const it of items) {
    const grossG = (it.grossWeightMg ?? (it.grossWeightGrams ? it.grossWeightGrams * 1000 : 0)) / 1000;
    const stoneG = (it.stoneWeightMg ?? (it.stoneWeightGrams ? it.stoneWeightGrams * 1000 : 0)) / 1000;
    const netG = (it.netWeightMg ?? (it.netWeightGrams ? it.netWeightGrams * 1000 : 0)) / 1000;
    const purity = it.purityPpt ?? 916;
    const fineG = Number(((netG * purity) / 1000).toFixed(3));

    const row = ws.addRow({
      tagNo: it.tagNo,
      sku: it.sku || '',
      name: it.name,
      metal: it.metal,
      purityPpt: purity,
      category: it.category || 'Jewelry',
      grossWeightGrams: grossG,
      stoneWeightGrams: stoneG,
      netWeightGrams: netG,
      fineWeightGrams: fineG,
      makingType: it.makingType || 'PER_GRAM',
      makingValueRupees: it.makingValueRupees ?? (it.makingValuePaise ? Number(it.makingValuePaise) / 100 : 0),
      costRupees: it.costRupees ?? (it.costPaise ? Number(it.costPaise) / 100 : 0),
      huid: it.huid || '—',
      status: it.status,
    });

    row.getCell('grossWeightGrams').numFmt = '0.000';
    row.getCell('stoneWeightGrams').numFmt = '0.000';
    row.getCell('netWeightGrams').numFmt = '0.000';
    row.getCell('fineWeightGrams').numFmt = '0.000';
    row.getCell('makingValueRupees').numFmt = '₹#,##,##0.00';
    row.getCell('costRupees').numFmt = '₹#,##,##0.00';

    row.eachCell((cell) => {
      cell.border = BORDER_THIN;
    });

    rowIndex++;
  }

  // Summary Row with Excel formulas
  if (items.length > 0) {
    const sumRow = ws.addRow({
      tagNo: 'TOTAL',
      grossWeightGrams: { formula: `SUM(G2:G${rowIndex - 1})` },
      stoneWeightGrams: { formula: `SUM(H2:H${rowIndex - 1})` },
      netWeightGrams: { formula: `SUM(I2:I${rowIndex - 1})` },
      fineWeightGrams: { formula: `SUM(J2:J${rowIndex - 1})` },
      costRupees: { formula: `SUM(M2:M${rowIndex - 1})` },
    });
    sumRow.font = { bold: true };
    sumRow.getCell('grossWeightGrams').numFmt = '0.000';
    sumRow.getCell('stoneWeightGrams').numFmt = '0.000';
    sumRow.getCell('netWeightGrams').numFmt = '0.000';
    sumRow.getCell('fineWeightGrams').numFmt = '0.000';
    sumRow.getCell('costRupees').numFmt = '₹#,##,##0.00';
  }

  autoFitColumns(ws);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Generates Sales Register Workbook
 */
export async function generateSalesRegisterExcel(sales: any[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Narayan Jewellers ERP';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Sales Register');

  ws.columns = [
    { header: 'Invoice #', key: 'invoiceNo', width: 16 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Customer', key: 'customerName', width: 22 },
    { header: 'Phone', key: 'customerPhone', width: 16 },
    { header: 'Subtotal (₹)', key: 'subtotalRupees', width: 16 },
    { header: 'Discount (₹)', key: 'discountRupees', width: 14 },
    { header: 'Taxable (₹)', key: 'taxableRupees', width: 16 },
    { header: 'GST Total (₹)', key: 'gstRupees', width: 15 },
    { header: 'Old Gold Adj (₹)', key: 'oldGoldAdjRupees', width: 16 },
    { header: 'Net Total (₹)', key: 'totalRupees', width: 16 },
    { header: 'Paid Amount (₹)', key: 'paidRupees', width: 16 },
    { header: 'Udhar Credit (₹)', key: 'creditRupees', width: 16 },
    { header: 'GST Regime', key: 'gstMode', width: 18 },
  ];

  styleHeaderRow(ws.getRow(1));

  let rowIndex = 2;
  for (const s of sales) {
    const subtotal = Number(s.subtotalPaise ?? 0) / 100;
    const discount = Number(s.discountPaise ?? 0) / 100;
    const taxable = Number(s.taxablePaise ?? 0) / 100;
    const gst = Number(s.gstPaise ?? 0) / 100;
    const oldGold = Number(s.oldGoldAdjPaise ?? 0) / 100;
    const total = Number(s.totalPaise ?? 0) / 100;
    const paid = Number(s.paidPaise ?? 0) / 100;
    const credit = Number(s.promissoryCreditPaise ?? 0) / 100;

    const row = ws.addRow({
      invoiceNo: s.invoiceNo,
      date: typeof s.date === 'string' ? s.date.slice(0, 10) : new Date(s.date).toISOString().slice(0, 10),
      customerName: s.customer?.name || 'Walk-in Customer',
      customerPhone: s.customer?.phone || '—',
      subtotalRupees: subtotal,
      discountRupees: discount,
      taxableRupees: taxable,
      gstRupees: gst,
      oldGoldAdjRupees: oldGold,
      totalRupees: total,
      paidRupees: paid,
      creditRupees: credit,
      gstMode: s.gstMode || 'STANDARD_3PCT',
    });

    ['subtotalRupees', 'discountRupees', 'taxableRupees', 'gstRupees', 'oldGoldAdjRupees', 'totalRupees', 'paidRupees', 'creditRupees'].forEach((col) => {
      row.getCell(col).numFmt = '₹#,##,##0.00';
    });

    row.eachCell((cell) => {
      cell.border = BORDER_THIN;
    });

    rowIndex++;
  }

  // Summary Row with Excel formulas
  if (sales.length > 0) {
    const sumRow = ws.addRow({
      invoiceNo: 'TOTAL',
      subtotalRupees: { formula: `SUM(E2:E${rowIndex - 1})` },
      discountRupees: { formula: `SUM(F2:F${rowIndex - 1})` },
      taxableRupees: { formula: `SUM(G2:G${rowIndex - 1})` },
      gstRupees: { formula: `SUM(H2:H${rowIndex - 1})` },
      oldGoldAdjRupees: { formula: `SUM(I2:I${rowIndex - 1})` },
      totalRupees: { formula: `SUM(J2:J${rowIndex - 1})` },
      paidRupees: { formula: `SUM(K2:K${rowIndex - 1})` },
      creditRupees: { formula: `SUM(L2:L${rowIndex - 1})` },
    });
    sumRow.font = { bold: true };
    ['subtotalRupees', 'discountRupees', 'taxableRupees', 'gstRupees', 'oldGoldAdjRupees', 'totalRupees', 'paidRupees', 'creditRupees'].forEach((col) => {
      sumRow.getCell(col).numFmt = '₹#,##,##0.00';
    });
  }

  autoFitColumns(ws);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Generates Complete Master Multi-Sheet Excel Workbook for EOD Backup & Executive Audit
 */
export async function generateMasterAuditWorkbook(data: {
  inventory: any[];
  sales: any[];
  girvi: any[];
  credits: any[];
  pureMetalSummary?: any;
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Narayan Jewellers ERP Master';
  workbook.created = new Date();

  // Sheet 1: Sales
  const wsSales = workbook.addWorksheet('Sales Register');
  wsSales.columns = [
    { header: 'Invoice #', key: 'invoiceNo', width: 16 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Customer', key: 'customerName', width: 22 },
    { header: 'Total (₹)', key: 'totalRupees', width: 16 },
    { header: 'Paid (₹)', key: 'paidRupees', width: 16 },
    { header: 'Udhar Credit (₹)', key: 'creditRupees', width: 16 },
  ];
  styleHeaderRow(wsSales.getRow(1));
  for (const s of data.sales) {
    const row = wsSales.addRow({
      invoiceNo: s.invoiceNo,
      date: typeof s.date === 'string' ? s.date.slice(0, 10) : new Date(s.date).toISOString().slice(0, 10),
      customerName: s.customer?.name || 'Walk-in',
      totalRupees: Number(s.totalPaise ?? 0) / 100,
      paidRupees: Number(s.paidPaise ?? 0) / 100,
      creditRupees: Number(s.promissoryCreditPaise ?? 0) / 100,
    });
    ['totalRupees', 'paidRupees', 'creditRupees'].forEach((c) => {
      row.getCell(c).numFmt = '₹#,##,##0.00';
      row.getCell(c).border = BORDER_THIN;
    });
  }
  autoFitColumns(wsSales);

  // Sheet 2: Inventory
  const wsInv = workbook.addWorksheet('Vault Stock');
  wsInv.columns = [
    { header: 'Tag #', key: 'tagNo', width: 16 },
    { header: 'Name', key: 'name', width: 26 },
    { header: 'Metal', key: 'metal', width: 12 },
    { header: 'Gross Wt (g)', key: 'grossG', width: 15 },
    { header: 'Net Wt (g)', key: 'netG', width: 15 },
    { header: 'Status', key: 'status', width: 15 },
  ];
  styleHeaderRow(wsInv.getRow(1));
  for (const it of data.inventory) {
    const row = wsInv.addRow({
      tagNo: it.tagNo,
      name: it.name,
      metal: it.metal,
      grossG: (it.grossWeightMg ?? 0) / 1000,
      netG: (it.netWeightMg ?? 0) / 1000,
      status: it.status,
    });
    row.getCell('grossG').numFmt = '0.000';
    row.getCell('netG').numFmt = '0.000';
    row.eachCell((c) => (c.border = BORDER_THIN));
  }
  autoFitColumns(wsInv);

  // Sheet 3: Girvi
  const wsGirvi = workbook.addWorksheet('Girvi Loans');
  wsGirvi.columns = [
    { header: 'Loan #', key: 'loanNo', width: 16 },
    { header: 'Pledge Date', key: 'date', width: 14 },
    { header: 'Customer', key: 'customer', width: 22 },
    { header: 'Principal (₹)', key: 'principalRupees', width: 16 },
    { header: 'Rate (%/mo)', key: 'rate', width: 14 },
    { header: 'Status', key: 'status', width: 15 },
  ];
  styleHeaderRow(wsGirvi.getRow(1));
  for (const g of data.girvi) {
    const row = wsGirvi.addRow({
      loanNo: g.loanNo,
      date: typeof g.startDate === 'string' ? g.startDate.slice(0, 10) : new Date(g.startDate).toISOString().slice(0, 10),
      customer: g.customer?.name || 'Customer',
      principalRupees: Number(g.principalPaise ?? 0) / 100,
      rate: Number(g.monthlyRatePct ?? 1.5),
      status: g.status,
    });
    row.getCell('principalRupees').numFmt = '₹#,##,##0.00';
    row.eachCell((c) => (c.border = BORDER_THIN));
  }
  autoFitColumns(wsGirvi);

  // Sheet 4: Udhar Khata
  const wsCredit = workbook.addWorksheet('Udhar Khata Register');
  wsCredit.columns = [
    { header: 'Credit #', key: 'creditNo', width: 16 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Customer', key: 'customer', width: 22 },
    { header: 'Principal (₹)', key: 'principalRupees', width: 16 },
    { header: 'Outstanding (₹)', key: 'outstandingRupees', width: 16 },
    { header: 'Promise Date', key: 'promiseDate', width: 14 },
    { header: 'Status', key: 'status', width: 14 },
  ];
  styleHeaderRow(wsCredit.getRow(1));
  for (const c of data.credits) {
    const row = wsCredit.addRow({
      creditNo: c.creditNo,
      date: typeof c.agreementDate === 'string' ? c.agreementDate.slice(0, 10) : new Date(c.agreementDate).toISOString().slice(0, 10),
      customer: c.customer?.name || 'Customer',
      principalRupees: Number(c.principalPaise ?? 0) / 100,
      outstandingRupees: Number(c.outstandingPrincipalPaise ?? 0) / 100,
      promiseDate: typeof c.promiseDate === 'string' ? c.promiseDate.slice(0, 10) : new Date(c.promiseDate).toISOString().slice(0, 10),
      status: c.status,
    });
    row.getCell('principalRupees').numFmt = '₹#,##,##0.00';
    row.getCell('outstandingRupees').numFmt = '₹#,##,##0.00';
    row.eachCell((cell) => (cell.border = BORDER_THIN));
  }
  autoFitColumns(wsCredit);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
