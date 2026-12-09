import ExcelJS from 'exceljs';
import {
  computeQuoteWaitDays,
  countUniqueChangeRequestSheets,
  formatChangeRequestProcessedDateVN,
  formatNumberVN,
  formatStDateVN,
  getLocalIsoDateToday,
  isDateInRange,
  isQuoteCompleted,
  normalizeStCustomerQuoteStatus,
  StChangeRequest,
  StCustomerQuote,
  StProductWithStatus,
  StReportComparisonRow,
  StResolvedPeriodRange,
  toIsoDateOnly,
} from './stWorkLogic';
import {
  computeStPriceAdjustmentPeriodAnalytics,
  EnrichedStPriceAdjustmentRecord,
  formatAdjustmentDateVN,
  formatAdjustmentMonthNumber,
  formatAdjustmentPercentVN,
  roundAdjustmentPrice,
  roundAdjustmentRate,
  StPriceAdjustment,
  StPriceAdjustmentKpis,
  StPriceAdjustmentMatrixRow,
} from './stPriceAdjustmentsLogic';

export interface StWorkExcelExportPayload {
  periodRange: StResolvedPeriodRange;
  comparisonRows: StReportComparisonRow[];
  productsWithStatus: StProductWithStatus[];
  changeRequests: StChangeRequest[];
  customerQuotes: StCustomerQuote[];
  priceAdjustments?: StPriceAdjustment[];
  adjustmentCategories?: string[];
}

const FONT_NAME = 'Arial';
const BRAND_FILL_HEX = 'FF14539E';
const SUBHEADER_FILL_HEX = 'FFEFF6FF';
const TOTAL_FILL_HEX = 'FFF1F5F9';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function styleTitleBanner(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colCount: number
) {
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = {
    name: FONT_NAME,
    size: 13,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: BRAND_FILL_HEX },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(2, 1, 2, colCount);
  const subCell = sheet.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = {
    name: FONT_NAME,
    size: 10,
    italic: true,
    color: { argb: 'FF334155' },
  };
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: SUBHEADER_FILL_HEX },
  };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 20;
}

function styleHeaderRow(
  sheet: ExcelJS.Worksheet,
  headerRowIndex: number,
  headers: string[]
) {
  const row = sheet.getRow(headerRowIndex);
  row.height = 24;
  headers.forEach((label, idx) => {
    const cell = row.getCell(idx + 1);
    cell.value = label;
    cell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND_FILL_HEX },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
}

function applyDataRowBorderAndFont(
  row: ExcelJS.Row,
  colCount: number,
  numericCols: number[] = []
) {
  row.height = 21;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10, color: { argb: 'FF0F172A' } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: 'middle',
      horizontal: numericCols.includes(c) ? 'right' : 'left',
      wrapText: true,
    };
  }
}

function styleTotalRow(
  row: ExcelJS.Row,
  colCount: number,
  numericCols: number[] = []
) {
  row.height = 23;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: 'FF14539E' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: TOTAL_FILL_HEX },
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF14539E' } },
      bottom: { style: 'double', color: { argb: 'FF14539E' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: numericCols.includes(c) ? 'right' : 'left',
    };
  }
}

function extractCellDisplayLength(value: ExcelJS.CellValue): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'object') {
    if ('formula' in value) {
      return 14;
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join('').length;
    }
    return String(value).length;
  }
  const str = String(value);
  const lines = str.split(/\r?\n/);
  return lines.reduce((max, line) => Math.max(max, line.length), 0);
}

export function autoFitWorksheetColumns(
  sheet: ExcelJS.Worksheet,
  minWidth: number = 8,
  maxWidth: number = 48
): void {
  const colCount = sheet.columnCount;
  for (let colIdx = 1; colIdx <= colCount; colIdx++) {
    const col = sheet.getColumn(colIdx);
    let maxLen = typeof col.width === 'number' ? col.width - 3 : minWidth;
    for (let rowIdx = 3; rowIdx <= sheet.rowCount; rowIdx++) {
      const cellVal = sheet.getRow(rowIdx).getCell(colIdx).value;
      const len = extractCellDisplayLength(cellVal);
      if (len > maxLen) maxLen = len;
    }
    col.width = Math.min(maxWidth, Math.max(minWidth, maxLen + 4));
  }
}

export function buildStReportWorkbook(
  payload: StWorkExcelExportPayload
): ExcelJS.Workbook {
  const {
    periodRange,
    comparisonRows,
    productsWithStatus,
    changeRequests,
    customerQuotes,
  } = payload;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ST Work Management';
  workbook.created = new Date();

  const subtitle = `Kỳ báo cáo: ${periodRange.currentLabel} (${formatStDateVN(
    periodRange.currentStart
  )} – ${formatStDateVN(periodRange.currentEnd)}) | So sánh với: ${
    periodRange.prevLabel
  }`;

  // ==========================================
  // SHEET 1: Tổng hợp
  // ==========================================
  const summarySheet = workbook.addWorksheet('Tổng hợp', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  summarySheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'metric', width: 38 },
    { key: 'current', width: 16 },
    { key: 'previous', width: 16 },
    { key: 'delta', width: 16 },
    { key: 'unit', width: 12 },
    { key: 'note', width: 44 },
  ];
  styleTitleBanner(
    summarySheet,
    'BÁO CÁO TỔNG HỢP CÔNG VIỆC ST',
    subtitle,
    7
  );
  styleHeaderRow(summarySheet, 3, [
    'STT',
    'Hạng mục',
    'Kỳ này',
    'Kỳ trước',
    'Chênh lệch',
    'Đơn vị',
    'Ghi chú',
  ]);

  let summaryRowIdx = 4;
  comparisonRows.forEach((row, index) => {
    const excelRow = summarySheet.getRow(summaryRowIdx);
    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value = row.label;
    excelRow.getCell(3).value = row.currentValue;
    excelRow.getCell(4).value = row.previousValue;
    excelRow.getCell(5).value = row.delta;
    excelRow.getCell(6).value = row.unit;
    excelRow.getCell(7).value = row.note;
    applyDataRowBorderAndFont(excelRow, 7, [1, 3, 4, 5]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    summaryRowIdx += 1;
  });

  const summaryLastDataRow = Math.max(3, summaryRowIdx - 1);
  summarySheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: summaryLastDataRow, column: 7 },
  };

  const summaryTotalRow = summarySheet.getRow(summaryRowIdx);
  summaryTotalRow.getCell(1).value = '';
  summaryTotalRow.getCell(2).value = `Tổng cộng (${comparisonRows.length} chỉ tiêu)`;
  summaryTotalRow.getCell(3).value =
    comparisonRows.length > 0 ? { formula: `SUM(C4:C${summaryLastDataRow})` } : 0;
  summaryTotalRow.getCell(4).value =
    comparisonRows.length > 0 ? { formula: `SUM(D4:D${summaryLastDataRow})` } : 0;
  summaryTotalRow.getCell(5).value =
    comparisonRows.length > 0 ? { formula: `SUM(E4:E${summaryLastDataRow})` } : 0;
  summaryTotalRow.getCell(6).value = '—';
  summaryTotalRow.getCell(7).value = 'Dòng tổng cộng tự động';
  styleTotalRow(summaryTotalRow, 7, [3, 4, 5]);

  // Live 2-step breakdown block in Sheet 1
  const completedAllCount = productsWithStatus.filter((p) => p.isCompleted).length;
  const waitingProcessErpAllCount = productsWithStatus.filter(
    (p) => !p.isCompleted && p.currentWaitingStep === 'process_erp'
  ).length;
  const waitingStAllCount = productsWithStatus.filter(
    (p) => !p.isCompleted && p.currentWaitingStep === 'st'
  ).length;
  const inProgressAllCount = waitingProcessErpAllCount + waitingStAllCount;

  const breakdownHeaderIdx = summaryRowIdx + 2;
  styleHeaderRow(summarySheet, breakdownHeaderIdx, [
    'STT',
    'Phân loại tiến độ Đơn giá mới (Hiện tại)',
    'Số lượng',
    'Tỷ lệ (%)',
    'Nhóm hiện trạng',
    'Đơn vị',
    'Diễn giải',
  ]);

  const breakdownRows: Array<{
    label: string;
    count: number;
    group: string;
    note: string;
  }> = [
    {
      label: 'Hoàn thành',
      count: completedAllCount,
      group: 'Hoàn thành',
      note: 'Đã hoàn tất Quy trình ERP + ST và có Ngày áp dụng',
    },
    {
      label: 'Chưa tạo Quy trình ERP',
      count: waitingProcessErpAllCount,
      group: 'Đang làm',
      note: 'Đang chờ bộ phận tạo Quy trình ERP',
    },
    {
      label: 'Đã có Quy trình ERP – đang chờ ST',
      count: waitingStAllCount,
      group: 'Đang làm',
      note: 'Đã tạo Quy trình ERP, đang chờ ST & Ngày áp dụng',
    },
  ];

  const totalProductsAll = productsWithStatus.length;
  breakdownRows.forEach((item, idx) => {
    const r = summarySheet.getRow(breakdownHeaderIdx + 1 + idx);
    r.getCell(1).value = idx + 1;
    r.getCell(2).value = item.label;
    r.getCell(3).value = item.count;
    r.getCell(4).value =
      totalProductsAll > 0
        ? Number(((item.count / totalProductsAll) * 100).toFixed(1))
        : 0;
    r.getCell(5).value = item.group;
    r.getCell(6).value = 'mã';
    r.getCell(7).value = item.note;
    applyDataRowBorderAndFont(r, 7, [1, 3, 4]);
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const breakdownTotalRow = summarySheet.getRow(
    breakdownHeaderIdx + 1 + breakdownRows.length
  );
  breakdownTotalRow.getCell(1).value = '';
  breakdownTotalRow.getCell(2).value = 'Tổng mã hàng đang theo dõi';
  breakdownTotalRow.getCell(3).value = totalProductsAll;
  breakdownTotalRow.getCell(4).value = totalProductsAll > 0 ? 100 : 0;
  breakdownTotalRow.getCell(5).value = `Đang làm: ${inProgressAllCount}`;
  breakdownTotalRow.getCell(6).value = 'mã';
  breakdownTotalRow.getCell(7).value = `Chưa tạo QT ERP: ${waitingProcessErpAllCount} | Đang chờ ST: ${waitingStAllCount}`;
  styleTotalRow(breakdownTotalRow, 7, [3, 4]);

  // ==========================================
  // SHEET 2: Đơn giá mới
  // ==========================================
  const productsSheet = workbook.addWorksheet('Đơn giá mới', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  productsSheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'line', width: 14 },
    { key: 'customer', width: 16 },
    { key: 'code', width: 20 },
    { key: 'name', width: 26 },
    { key: 'spec', width: 22 },
    { key: 'registered', width: 14 },
    { key: 'processErp', width: 16 },
    { key: 'processErpDate', width: 14 },
    { key: 'st', width: 14 },
    { key: 'stDate', width: 14 },
    { key: 'status', width: 16 },
    { key: 'stage', width: 34 },
    { key: 'days', width: 18 },
    { key: 'notes', width: 28 },
  ];
  styleTitleBanner(
    productsSheet,
    'CHI TIẾT THEO DÕI ĐƠN GIÁ MỚI (QUY TRÌNH ERP → ST)',
    subtitle,
    15
  );
  styleHeaderRow(productsSheet, 3, [
    'STT',
    'Line',
    'Khách hàng',
    'Mã hàng',
    'Tên hàng',
    'Quy cách',
    'Ngày đăng ký',
    'Quy trình ERP',
    'Ngày tạo QT',
    'ST',
    'Ngày áp dụng',
    'Hiện trạng',
    'Phân loại tiến độ',
    'Số ngày hoàn thành',
    'Ghi chú',
  ]);

  const sortedProducts = [...productsWithStatus].sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? -1 : 1;
    return (b.product.created_at || '').localeCompare(a.product.created_at || '');
  });

  let productRowIdx = 4;
  sortedProducts.forEach((item, index) => {
    const excelRow = productsSheet.getRow(productRowIdx);
    const st = item.status;
    const hasProcessErp = Boolean(st?.has_process_erp);
    const hasStCompleted = Boolean(st?.has_st && toIsoDateOnly(st?.st_date));

    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value = item.product.line_name;
    excelRow.getCell(3).value = item.product.customer_short_name;
    excelRow.getCell(4).value = item.product.product_code;
    excelRow.getCell(5).value = item.product.product_name;
    excelRow.getCell(6).value = item.product.specification || '';
    excelRow.getCell(7).value = formatStDateVN(item.product.created_at);
    excelRow.getCell(8).value = hasProcessErp ? 'Đã có' : 'Chờ QT ERP';
    excelRow.getCell(9).value = formatStDateVN(st?.process_erp_date);
    excelRow.getCell(10).value = hasStCompleted
      ? 'Hoàn thành'
      : hasProcessErp
      ? 'Chờ ST'
      : '—';
    excelRow.getCell(11).value = formatStDateVN(st?.st_date);
    excelRow.getCell(12).value = item.isCompleted ? 'Hoàn thành' : 'Đang làm';
    excelRow.getCell(13).value = item.waitingLabel;
    excelRow.getCell(14).value =
      item.completionDays !== null ? item.completionDays : null;
    excelRow.getCell(15).value = st?.notes || '';

    applyDataRowBorderAndFont(excelRow, 15, [1, 14]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = 7; c <= 12; c++) {
      excelRow.getCell(c).alignment = {
        vertical: 'middle',
        horizontal: 'center',
      };
    }
    productRowIdx += 1;
  });

  const productLastDataRow = Math.max(3, productRowIdx - 1);
  productsSheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: productLastDataRow, column: 15 },
  };

  const completedTotal = sortedProducts.filter((p) => p.isCompleted).length;
  const waitingProcessErpCount = sortedProducts.filter(
    (p) => !p.isCompleted && p.currentWaitingStep === 'process_erp'
  ).length;
  const waitingStCount = sortedProducts.filter(
    (p) => !p.isCompleted && p.currentWaitingStep === 'st'
  ).length;
  const inProgressTotal = sortedProducts.length - completedTotal;
  const productTotalRow = productsSheet.getRow(productRowIdx);
  productTotalRow.getCell(1).value = '';
  productTotalRow.getCell(2).value = 'Tổng cộng';
  productTotalRow.getCell(4).value = `${sortedProducts.length} mã`;
  productTotalRow.getCell(12).value = `Hoàn thành: ${completedTotal} | Đang làm: ${inProgressTotal}`;
  productTotalRow.getCell(13).value = `Chưa QT ERP: ${waitingProcessErpCount} | Chờ ST: ${waitingStCount}`;
  productTotalRow.getCell(14).value =
    sortedProducts.length > 0
      ? { formula: `AVERAGE(N4:N${productLastDataRow})` }
      : 0;
  styleTotalRow(productTotalRow, 15, [14]);

  // ==========================================
  // SHEET 3: Phiếu yêu cầu
  // ==========================================
  const requestsSheet = workbook.addWorksheet('Phiếu yêu cầu', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  requestsSheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'requestCode', width: 18 },
    { key: 'received', width: 14 },
    { key: 'dept', width: 16 },
    { key: 'assignedGroup', width: 14 },
    { key: 'code', width: 18 },
    { key: 'spec', width: 20 },
    { key: 'stage', width: 16 },
    { key: 'content', width: 42 },
    { key: 'status', width: 16 },
    { key: 'processed', width: 18 },
    { key: 'version', width: 16 },
    { key: 'notes', width: 28 },
  ];
  styleTitleBanner(
    requestsSheet,
    'NHẬT KÝ PHIẾU YÊU CẦU THAY ĐỔI QUY TRÌNH, ST',
    subtitle,
    13
  );
  styleHeaderRow(requestsSheet, 3, [
    'STT',
    'Mã phiếu',
    'Ngày nhận YC',
    'Bộ phận YC',
    'Nhóm xử lý',
    'Mã hàng',
    'Quy cách',
    'Công đoạn',
    'Nội dung yêu cầu thay đổi',
    'Tình trạng',
    'Ngày áp dụng đơn giá thay đổi',
    'Phiên bản áp dụng',
    'Ghi chú',
  ]);

  const requestsForExport = changeRequests.filter((req) =>
    isDateInRange(req.received_at, periodRange.currentStart, periodRange.currentEnd)
  );
  const rowsToWrite =
    requestsForExport.length > 0 ? requestsForExport : changeRequests;

  let reqRowIdx = 4;
  rowsToWrite.forEach((req, index) => {
    const excelRow = requestsSheet.getRow(reqRowIdx);
    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value = req.request_code || '—';
    excelRow.getCell(3).value = formatStDateVN(req.received_at);
    excelRow.getCell(4).value = req.department;
    excelRow.getCell(5).value = req.assigned_group || 'ST';
    excelRow.getCell(6).value = req.product_code || '—';
    excelRow.getCell(7).value = req.specification || '—';
    excelRow.getCell(8).value = req.process_stage || '—';
    excelRow.getCell(9).value = req.content;
    excelRow.getCell(10).value = req.status;
    excelRow.getCell(11).value = formatChangeRequestProcessedDateVN(
      req.status,
      req.processed_at
    );
    excelRow.getCell(12).value = req.applied_version || '—';
    excelRow.getCell(13).value = req.notes || '';
    applyDataRowBorderAndFont(excelRow, 13, [1]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    reqRowIdx += 1;
  });

  const reqLastDataRow = Math.max(3, reqRowIdx - 1);
  requestsSheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: reqLastDataRow, column: 13 },
  };

  const uniqueSheetCount = countUniqueChangeRequestSheets(rowsToWrite);
  const reqTotalRow = requestsSheet.getRow(reqRowIdx);
  reqTotalRow.getCell(1).value = '';
  reqTotalRow.getCell(2).value = `${uniqueSheetCount} tờ phiếu`;
  reqTotalRow.getCell(4).value = 'Tổng cộng';
  reqTotalRow.getCell(9).value = `${rowsToWrite.length} hạng mục yêu cầu`;
  reqTotalRow.getCell(10).value = `Trong kỳ: ${requestsForExport.length} mục`;
  styleTotalRow(reqTotalRow, 13, []);

  // ==========================================
  // SHEET 4: Báo giá khách hàng
  // ==========================================
  const quotesSheet = workbook.addWorksheet('Báo giá khách hàng', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  quotesSheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'quoteCode', width: 18 },
    { key: 'sourceDept', width: 24 },
    { key: 'customer', width: 20 },
    { key: 'productQuery', width: 30 },
    { key: 'specInfo', width: 26 },
    { key: 'assignee', width: 20 },
    { key: 'receivedAt', width: 14 },
    { key: 'quotedAt', width: 16 },
    { key: 'status', width: 18 },
    { key: 'notes', width: 32 },
  ];
  styleTitleBanner(
    quotesSheet,
    'BÁO GIÁ KHÁCH HÀNG (ST)',
    subtitle,
    11
  );
  styleHeaderRow(quotesSheet, 3, [
    'STT',
    'Mã đợt / Email',
    'Nguồn / Bộ phận',
    'Khách hàng',
    'Mã hàng / Tên hàng khách hỏi',
    'Quy cách / Thông tin tạm',
    'Người phụ trách',
    'Ngày nhận',
    'Ngày gửi báo giá',
    'Trạng thái',
    'Ghi chú',
  ]);

  let quoteRowIdx = 4;
  customerQuotes.forEach((quote, index) => {
    const excelRow = quotesSheet.getRow(quoteRowIdx);
    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value = quote.quote_code || '—';
    excelRow.getCell(3).value = quote.source_department || '—';
    excelRow.getCell(4).value = quote.customer_short_name || '—';
    excelRow.getCell(5).value = quote.product_query || '—';
    excelRow.getCell(6).value = quote.spec_info || '—';
    excelRow.getCell(7).value = quote.assignee_name || '—';
    excelRow.getCell(8).value = formatStDateVN(
      quote.received_at || toIsoDateOnly(quote.created_at)
    );
    excelRow.getCell(9).value = formatStDateVN(quote.quoted_at);
    excelRow.getCell(10).value = normalizeStCustomerQuoteStatus(
      quote.status,
      quote.quoted_at
    );
    excelRow.getCell(11).value = quote.notes || '';
    applyDataRowBorderAndFont(excelRow, 11, [1]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    quoteRowIdx += 1;
  });

  const quoteLastDataRow = Math.max(3, quoteRowIdx - 1);
  quotesSheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: quoteLastDataRow, column: 11 },
  };

  const quotedCount = customerQuotes.filter(isQuoteCompleted).length;
  const quoteRemaining = Math.max(0, customerQuotes.length - quotedCount);
  const quoteTotalRow = quotesSheet.getRow(quoteRowIdx);
  quoteTotalRow.getCell(1).value = '';
  quoteTotalRow.getCell(2).value = 'Tổng cộng';
  quoteTotalRow.getCell(4).value = `${customerQuotes.length} hồ sơ`;
  quoteTotalRow.getCell(10).value = `Đã báo giá: ${quotedCount} | Còn lại: ${quoteRemaining}`;
  styleTotalRow(quoteTotalRow, 11, []);

  // ==========================================
  // SHEET 5 (tùy chọn): Điều chỉnh đơn giá (A2+)
  // ==========================================
  if (payload.priceAdjustments) {
    const adjustments = payload.priceAdjustments;
    const adjAnalytics = computeStPriceAdjustmentPeriodAnalytics({
      adjustments,
      currentStart: periodRange.currentStart,
      currentEnd: periodRange.currentEnd,
      prevStart: periodRange.prevStart,
      prevEnd: periodRange.prevEnd,
      configuredCategories: payload.adjustmentCategories,
    });
    const inPeriodRows = adjustments.filter(
      (r) =>
        r.version_num >= 2 &&
        r.applied_date >= periodRange.currentStart &&
        r.applied_date <= periodRange.currentEnd
    );
    const adjSheet = workbook.addWorksheet('Điều chỉnh đơn giá', {
      views: [{ state: 'frozen', ySplit: 3 }],
    });
    adjSheet.columns = [
      { key: 'stt', width: 7 },
      { key: 'month', width: 8 },
      { key: 'line', width: 10 },
      { key: 'customer', width: 16 },
      { key: 'productName', width: 24 },
      { key: 'productCode', width: 20 },
      { key: 'spec', width: 20 },
      { key: 'version', width: 11 },
      { key: 'category', width: 22 },
      { key: 'changeContent', width: 32 },
      { key: 'appliedDate', width: 14 },
      { key: 'oldPrice', width: 14 },
      { key: 'newPrice', width: 14 },
      { key: 'changeRate', width: 16 },
    ];
    styleTitleBanner(
      adjSheet,
      'CHI TIẾT ĐIỀU CHỈNH ĐƠN GIÁ ST (A2+)',
      `${subtitle} | Tổng kỳ này: ${adjAnalytics.totalCount} mã (${adjAnalytics.decreaseCount} giảm / ${adjAnalytics.increaseCount} tăng) | Biến động: ${formatAdjustmentPercentVN(adjAnalytics.totalChangeRatePercent, { signed: true })}`,
      14
    );
    styleHeaderRow(adjSheet, 3, [
      'STT',
      'Tháng',
      'Line',
      'Khách hàng',
      'Tên hàng',
      'Mã hàng',
      'Quy cách',
      'Phiên bản',
      'Hạng mục thay đổi',
      'Nội dung thay đổi',
      'Ngày áp dụng',
      'Đơn giá cũ',
      'Đơn giá mới',
      'Tỷ lệ % thay đổi',
    ]);

    let adjRowIdx = 4;
    inPeriodRows.forEach((item, index) => {
      const r = adjSheet.getRow(adjRowIdx);
      r.getCell(1).value = index + 1;
      r.getCell(2).value = item.report_month;
      r.getCell(3).value = item.line || '';
      r.getCell(4).value = item.customer || '';
      r.getCell(5).value = item.product_name || '';
      r.getCell(6).value = item.product_code;
      r.getCell(7).value = item.spec || '';
      r.getCell(8).value = item.version;
      r.getCell(9).value = item.change_category || 'Khác';
      r.getCell(10).value = item.change_content || '';
      r.getCell(11).value = formatAdjustmentDateVN(item.applied_date);
      r.getCell(12).value = roundAdjustmentPrice(item.old_price);
      r.getCell(13).value = roundAdjustmentPrice(item.new_price);
      r.getCell(14).value = roundAdjustmentRate(item.change_rate);
      applyDataRowBorderAndFont(r, 14, [1, 2, 12, 13, 14]);
      r.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(12).numFmt = '#,##0.00';
      r.getCell(13).numFmt = '#,##0.00';
      r.getCell(14).numFmt = '+0.0"%";-0.0"%";0.0"%"';
      adjRowIdx += 1;
    });

    const adjLastRow = Math.max(3, adjRowIdx - 1);
    adjSheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: adjLastRow, column: 14 },
    };

    const adjTotalRow = adjSheet.getRow(adjRowIdx);
    adjTotalRow.getCell(1).value = '';
    adjTotalRow.getCell(2).value = 'Tổng';
    adjTotalRow.getCell(6).value = `${adjAnalytics.totalCount} lần sửa (${adjAnalytics.uniqueProductCount} SP)`;
    adjTotalRow.getCell(9).value = `Giảm: ${adjAnalytics.decreaseCount} | Tăng: ${adjAnalytics.increaseCount}`;
    adjTotalRow.getCell(12).value = roundAdjustmentPrice(adjAnalytics.totalOldPrice);
    adjTotalRow.getCell(13).value = roundAdjustmentPrice(adjAnalytics.totalNewPrice);
    adjTotalRow.getCell(14).value = roundAdjustmentRate(
      adjAnalytics.totalChangeRatePercent
    );
    styleTotalRow(adjTotalRow, 14, [12, 13, 14]);
    adjTotalRow.getCell(12).numFmt = '#,##0.00';
    adjTotalRow.getCell(13).numFmt = '#,##0.00';
    adjTotalRow.getCell(14).numFmt = '+0.0"%";-0.0"%";0.0"%"';
    autoFitWorksheetColumns(adjSheet, 7, 46);
  }

  // Tự động căn độ rộng cột cho toàn bộ các sheet
  autoFitWorksheetColumns(summarySheet, 8, 52);
  autoFitWorksheetColumns(productsSheet, 8, 42);
  autoFitWorksheetColumns(requestsSheet, 8, 48);
  autoFitWorksheetColumns(quotesSheet, 8, 46);

  return workbook;
}

async function downloadWorkbookBlob(
  workbook: ExcelJS.Workbook,
  filename: string
): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const mod = (await import('file-saver')) as {
    saveAs?: (data: Blob, name?: string) => void;
    default?:
      | ((data: Blob, name?: string) => void)
      | { saveAs?: (data: Blob, name?: string) => void };
  };
  const saveFn =
    mod.saveAs ||
    (typeof mod.default === 'function' ? mod.default : mod.default?.saveAs);
  if (saveFn) {
    saveFn(blob, filename);
  } else {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }
}

export function buildCustomerQuotesWorkbook(
  quotes: ReadonlyArray<StCustomerQuote>,
  subtitleNote?: string
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro & ST Work System';
  workbook.created = new Date();

  const todayIso = getLocalIsoDateToday();
  const sheet = workbook.addWorksheet('Báo giá khách hàng', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  sheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'quoteCode', width: 18 },
    { key: 'sourceDept', width: 24 },
    { key: 'customer', width: 20 },
    { key: 'productQuery', width: 32 },
    { key: 'specInfo', width: 28 },
    { key: 'assignee', width: 20 },
    { key: 'receivedAt', width: 14 },
    { key: 'dueDate', width: 14 },
    { key: 'quotedAt', width: 16 },
    { key: 'waitDays', width: 14 },
    { key: 'status', width: 18 },
    { key: 'attachmentUrl', width: 34 },
    { key: 'notes', width: 32 },
  ];

  const subtitle =
    subtitleNote?.trim() ||
    `Ngày xuất: ${formatStDateVN(todayIso)} · Tổng số: ${formatNumberVN(
      quotes.length
    )} dòng báo giá`;

  styleTitleBanner(sheet, 'THEO DÕI BÁO GIÁ KHÁCH HÀNG (ST)', subtitle, 14);
  styleHeaderRow(sheet, 3, [
    'STT',
    'Mã đợt / Email',
    'Nguồn / Bộ phận',
    'Khách hàng',
    'Mã hàng / Tên hàng khách hỏi',
    'Quy cách / Thông tin tạm',
    'Người phụ trách',
    'Ngày nhận',
    'Hạn báo giá',
    'Ngày gửi báo giá',
    'Số ngày chờ',
    'Trạng thái',
    'Tài liệu / PDF',
    'Ghi chú',
  ]);

  let rowIdx = 4;
  let pendingCount = 0;
  let quotedCount = 0;

  quotes.forEach((quote, idx) => {
    const status = normalizeStCustomerQuoteStatus(quote.status, quote.quoted_at);
    if (status === 'Chờ báo giá') pendingCount += 1;
    else quotedCount += 1;

    const waitInfo = computeQuoteWaitDays(quote, todayIso);
    const excelRow = sheet.getRow(rowIdx);
    excelRow.getCell(1).value = idx + 1;
    excelRow.getCell(2).value = quote.quote_code || '—';
    excelRow.getCell(3).value = quote.source_department || '—';
    excelRow.getCell(4).value = quote.customer_short_name || '—';
    excelRow.getCell(5).value = quote.product_query || '—';
    excelRow.getCell(6).value = quote.spec_info || '—';
    excelRow.getCell(7).value = quote.assignee_name || '—';
    excelRow.getCell(8).value = formatStDateVN(
      quote.received_at || toIsoDateOnly(quote.created_at)
    );
    excelRow.getCell(9).value = formatStDateVN(quote.due_date);
    excelRow.getCell(10).value = formatStDateVN(quote.quoted_at);
    excelRow.getCell(11).value =
      waitInfo.days !== null ? `${formatNumberVN(waitInfo.days)} ngày` : '—';
    excelRow.getCell(12).value = status;
    excelRow.getCell(13).value = quote.attachment_url || '';
    excelRow.getCell(14).value = quote.notes || '';
    applyDataRowBorderAndFont(excelRow, 14, [1]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(9).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(10).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };
    rowIdx += 1;
  });

  const lastDataRow = Math.max(3, rowIdx - 1);
  sheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: 14 },
  };

  const totalRow = sheet.getRow(rowIdx);
  totalRow.getCell(1).value = '';
  totalRow.getCell(2).value = 'Tổng hợp';
  totalRow.getCell(4).value = `${formatNumberVN(quotes.length)} hồ sơ`;
  totalRow.getCell(5).value = `Đã báo giá: ${formatNumberVN(
    quotedCount
  )} | Chờ báo giá: ${formatNumberVN(pendingCount)}`;
  styleTotalRow(totalRow, 14, []);

  autoFitWorksheetColumns(sheet, 8, 46);
  return workbook;
}

export async function exportCustomerQuotesExcel(
  quotes: ReadonlyArray<StCustomerQuote>,
  subtitleNote?: string
): Promise<string> {
  const workbook = buildCustomerQuotesWorkbook(quotes, subtitleNote);
  const todayCompact = getLocalIsoDateToday().replace(/-/g, '');
  const filename = `Bao_gia_khach_hang_ST_${todayCompact}.xlsx`;
  await downloadWorkbookBlob(workbook, filename);
  return filename;
}

export async function exportStWorkReportExcel(
  payload: StWorkExcelExportPayload
): Promise<string> {
  const workbook = buildStReportWorkbook(payload);
  const safeLabel = payload.periodRange.currentLabel
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `Bao_cao_cong_viec_ST_${safeLabel || 'export'}.xlsx`;
  await downloadWorkbookBlob(workbook, filename);
  return filename;
}

export function buildPriceAdjustmentsDetailWorkbook(
  records: ReadonlyArray<EnrichedStPriceAdjustmentRecord>,
  kpis: StPriceAdjustmentKpis,
  yearLabel: string = 'ALL'
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro & ST Work System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Điều chỉnh đơn giá', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  sheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'month', width: 8 },
    { key: 'line', width: 10 },
    { key: 'customer', width: 16 },
    { key: 'productName', width: 24 },
    { key: 'productCode', width: 20 },
    { key: 'spec', width: 20 },
    { key: 'version', width: 11 },
    { key: 'category', width: 22 },
    { key: 'changeContent', width: 36 },
    { key: 'appliedDate', width: 14 },
    { key: 'oldPrice', width: 14 },
    { key: 'newPrice', width: 14 },
    { key: 'changeRate', width: 16 },
  ];

  const yearDisplay =
    yearLabel && yearLabel !== 'ALL' ? `Năm ${yearLabel}` : 'Tất cả các năm';
  const subtitle = `Phạm vi: ${yearDisplay} | Tổng mã sửa: ${formatNumberVN(
    kpis.totalChangedItems
  )} (${formatNumberVN(kpis.uniqueProductCount)} SP) | Giảm giá: ${formatNumberVN(
    kpis.decreaseCount
  )} | Tăng giá: ${formatNumberVN(
    kpis.increaseCount
  )} | Biến động tổng: ${formatAdjustmentPercentVN(kpis.totalChangeRatePercent, {
    signed: true,
  })}`;

  styleTitleBanner(
    sheet,
    'BẢNG THEO DÕI ĐIỀU CHỈNH ĐƠN GIÁ ST (A2+)',
    subtitle,
    14
  );
  styleHeaderRow(sheet, 3, [
    'STT',
    'Tháng',
    'Line',
    'Khách hàng',
    'Tên hàng',
    'Mã hàng',
    'Quy cách',
    'Phiên bản',
    'Hạng mục thay đổi',
    'Nội dung thay đổi',
    'Ngày áp dụng',
    'Đơn giá cũ',
    'Đơn giá mới',
    'Tỷ lệ % thay đổi',
  ]);

  let rowIdx = 4;
  records.forEach((item, index) => {
    const excelRow = sheet.getRow(rowIdx);
    const monthNum = Number(formatAdjustmentMonthNumber(item.appliedDate));
    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value =
      Number.isFinite(monthNum) && monthNum > 0
        ? monthNum
        : formatAdjustmentMonthNumber(item.appliedDate);
    excelRow.getCell(3).value = item.line === '—' ? '' : item.line;
    excelRow.getCell(4).value = item.customer === '—' ? '' : item.customer;
    excelRow.getCell(5).value = item.productName === '—' ? '' : item.productName;
    excelRow.getCell(6).value = item.productCode;
    excelRow.getCell(7).value = item.spec === '—' ? '' : item.spec;
    excelRow.getCell(8).value = item.version;
    excelRow.getCell(9).value = item.category;
    excelRow.getCell(10).value =
      item.changeContent === '—' ? '' : item.changeContent;
    excelRow.getCell(11).value = formatAdjustmentDateVN(item.appliedDate);
    excelRow.getCell(12).value = roundAdjustmentPrice(item.oldPrice);
    excelRow.getCell(13).value = roundAdjustmentPrice(item.newPrice);
    excelRow.getCell(14).value = roundAdjustmentRate(item.changeRate);

    applyDataRowBorderAndFont(excelRow, 14, [1, 2, 12, 13, 14]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };
    excelRow.getCell(12).numFmt = '#,##0.00';
    excelRow.getCell(13).numFmt = '#,##0.00';
    excelRow.getCell(14).numFmt = '+0.0"%";-0.0"%";0.0"%"';

    if (item.changeRate < -0.001) {
      excelRow.getCell(14).font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: 'FF047857' },
      };
    } else if (item.changeRate > 0.001) {
      excelRow.getCell(14).font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: 'FFDC2626' },
      };
    }

    rowIdx += 1;
  });

  const lastDataRow = Math.max(3, rowIdx - 1);
  sheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: 14 },
  };

  const totalRow = sheet.getRow(rowIdx);
  totalRow.getCell(1).value = '';
  totalRow.getCell(2).value = 'Tổng';
  totalRow.getCell(6).value = `${formatNumberVN(
    kpis.totalChangedItems
  )} mã sửa (${formatNumberVN(kpis.uniqueProductCount)} SP)`;
  totalRow.getCell(9).value = `Giảm: ${formatNumberVN(
    kpis.decreaseCount
  )} | Tăng: ${formatNumberVN(kpis.increaseCount)}`;
  totalRow.getCell(12).value = roundAdjustmentPrice(kpis.totalOldPrice);
  totalRow.getCell(13).value = roundAdjustmentPrice(kpis.totalNewPrice);
  totalRow.getCell(14).value = roundAdjustmentRate(kpis.totalChangeRatePercent);
  styleTotalRow(totalRow, 14, [12, 13, 14]);
  totalRow.getCell(12).numFmt = '#,##0.00';
  totalRow.getCell(13).numFmt = '#,##0.00';
  totalRow.getCell(14).numFmt = '+0.0"%";-0.0"%";0.0"%"';

  autoFitWorksheetColumns(sheet, 7, 46);
  return workbook;
}

export async function exportPriceAdjustmentsDetailExcel(
  records: ReadonlyArray<EnrichedStPriceAdjustmentRecord>,
  kpis: StPriceAdjustmentKpis,
  yearLabel: string = 'ALL'
): Promise<string> {
  const workbook = buildPriceAdjustmentsDetailWorkbook(
    records,
    kpis,
    yearLabel
  );
  const safeYear =
    yearLabel && yearLabel !== 'ALL'
      ? yearLabel.replace(/[^0-9A-Za-z_-]+/g, '')
      : 'ALL';
  const filename = `CHANGE_${safeYear || 'ALL'}.xlsx`;
  await downloadWorkbookBlob(workbook, filename);
  return filename;
}

export function buildPriceAdjustmentsMatrixWorkbook(
  matrixRows: ReadonlyArray<StPriceAdjustmentMatrixRow>,
  year: number
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro & ST Work System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`Ma trận ${year}`, {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 3 }],
  });

  const colCount = 19;
  sheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'line', width: 10 },
    { key: 'customer', width: 15 },
    { key: 'productCode', width: 20 },
    { key: 'productName', width: 24 },
    { key: 'spec', width: 20 },
    ...Array.from({ length: 12 }, (_, idx) => ({
      key: `m${idx + 1}`,
      width: 14,
    })),
    { key: 'total', width: 14 },
  ];

  const totalRevisions = matrixRows.reduce(
    (sum, r) => sum + r.totalAdjustments,
    0
  );
  const subtitle = `Năm ${year} | Tổng số mã hàng: ${formatNumberVN(
    matrixRows.length
  )} | Tổng lần điều chỉnh (A2+): ${formatNumberVN(totalRevisions)}`;

  styleTitleBanner(
    sheet,
    `MA TRẬN THEO DÕI ĐIỀU CHỈNH ĐƠN GIÁ ST NĂM ${year}`,
    subtitle,
    colCount
  );
  styleHeaderRow(sheet, 3, [
    'STT',
    'Line',
    'Khách hàng',
    'Mã hàng',
    'Tên hàng',
    'Quy cách',
    ...Array.from(
      { length: 12 },
      (_, idx) => `Tháng ${String(idx + 1).padStart(2, '0')}`
    ),
    'Tổng lần sửa',
  ]);

  let rowIdx = 4;
  matrixRows.forEach((row, index) => {
    const excelRow = sheet.getRow(rowIdx);
    excelRow.getCell(1).value = index + 1;
    excelRow.getCell(2).value = row.line === '—' ? '' : row.line;
    excelRow.getCell(3).value = row.customer === '—' ? '' : row.customer;
    excelRow.getCell(4).value = row.productCode;
    excelRow.getCell(5).value = row.productName === '—' ? '' : row.productName;
    excelRow.getCell(6).value = row.spec === '—' ? '' : row.spec;

    for (let m = 1; m <= 12; m++) {
      const list = row.months[m] || [];
      const cellText =
        list.length === 0
          ? '—'
          : list
              .map((ver) =>
                ver.versionNumber === 1
                  ? `${ver.version} (Gốc)`
                  : `${ver.version} (${formatAdjustmentPercentVN(ver.changeRate, {
                      signed: true,
                    })})`
              )
              .join(', ');
      excelRow.getCell(6 + m).value = cellText;
    }

    excelRow.getCell(19).value = row.totalAdjustments;
    applyDataRowBorderAndFont(excelRow, colCount, [1, 19]);
    excelRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    for (let m = 1; m <= 12; m++) {
      excelRow.getCell(6 + m).alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
    }
    excelRow.getCell(19).alignment = {
      vertical: 'middle',
      horizontal: 'center',
    };
    excelRow.getCell(19).font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: BRAND_FILL_HEX },
    };

    rowIdx += 1;
  });

  const lastDataRow = Math.max(3, rowIdx - 1);
  sheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: colCount },
  };

  const totalRow = sheet.getRow(rowIdx);
  totalRow.getCell(1).value = '';
  totalRow.getCell(2).value = 'Tổng';
  totalRow.getCell(4).value = `${formatNumberVN(matrixRows.length)} mã hàng`;
  totalRow.getCell(19).value =
    matrixRows.length > 0 ? { formula: `SUM(S4:S${lastDataRow})` } : 0;
  styleTotalRow(totalRow, colCount, [19]);
  totalRow.getCell(19).alignment = { vertical: 'middle', horizontal: 'center' };

  autoFitWorksheetColumns(sheet, 7, 36);
  return workbook;
}

export async function exportPriceAdjustmentsMatrixExcel(
  matrixRows: ReadonlyArray<StPriceAdjustmentMatrixRow>,
  year: number
): Promise<string> {
  const workbook = buildPriceAdjustmentsMatrixWorkbook(matrixRows, year);
  const filename = `CHANGE_MATRIX_${year}.xlsx`;
  await downloadWorkbookBlob(workbook, filename);
  return filename;
}
