import { Employee } from '../types/hr';
import {
  buildMergedEmployeesForExport,
  buildPrintableDateGroupsFromBlocks,
  DEFAULT_OVERTIME_DEPARTMENT,
  formatOvertimeDepartmentHeaderLabel,
  formatOvertimeFormCodeDisplay,
  isOvertimeTimeBold,
  OvertimeBlockInput,
  OvertimeFormWithItems,
  PrintableOvertimeDateGroup,
  reconstructBlocksFromItems,
  resolveOvertimeMainDepartment,
} from './overtimeFormsService';

export const OVERTIME_CANVAS_FONT_FAMILY =
  "'Times New Roman', Times, serif";

export const OVERTIME_ZALO_COPY_SUCCESS_MESSAGE =
  'Đã copy ảnh phiếu tăng ca! Bạn chỉ cần mở Zalo và bấm Ctrl + V để gửi lên nhóm.';

export interface OvertimeImageCaptureResult {
  blob: Blob;
  width: number;
  height: number;
}

export interface ClipboardWriteOutcome {
  ok: boolean;
  reason?: 'unsupported' | 'denied' | 'error';
  message: string;
}

export interface RenderOvertimeFormToPngParams {
  form: OvertimeFormWithItems;
  employees: Employee[];
  knownSubGroups?: string[];
  preserveBlockOrder?: boolean;
}

export interface OvertimeTvPsgc2022RenderModel {
  departmentHeaderLabel: string;
  fallbackFormattedDate: string;
  mergedEmployees: Employee[];
  blocks: OvertimeBlockInput[];
  dateGroups: PrintableOvertimeDateGroup[];
}

function makeCanvasFont(
  weight: 'normal' | 'bold' | '600' | '700',
  sizePx: number
): string {
  return `${weight} ${sizePx}px ${OVERTIME_CANVAS_FONT_FAMILY}`;
}

function formatDateToFormStyle(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Chuẩn hóa tên file ảnh PNG xuất phiếu tăng ca: Phieu_Tang_Ca_TC-YYYYMMDD.png
 */
export function buildOvertimeImageFilename(
  formCode?: string | null,
  overtimeDate?: string | null
): string {
  const canonicalCode = formatOvertimeFormCodeDisplay(formCode || '').trim();
  const safeCode = canonicalCode
    ? canonicalCode.replace(/[^A-Za-z0-9_-]+/g, '_')
    : overtimeDate && /^\d{4}-\d{2}-\d{2}/.test(overtimeDate.trim())
      ? `TC-${overtimeDate.trim().slice(0, 10).replace(/-/g, '')}`
      : 'TC-PhieuTangCa';

  return `Phieu_Tang_Ca_${safeCode}.png`;
}

/**
 * Chuẩn hóa 1 nguồn dữ liệu duy nhất (Preview/In, Ảnh PNG, Xuất Excel)
 * đi qua reconstructBlocksFromItems -> buildMergedEmployeesForExport -> buildPrintableDateGroupsFromItems.
 */
export function buildOvertimeTvPsgc2022RenderModel({
  form,
  employees,
  knownSubGroups = [],
  preserveBlockOrder = false,
}: RenderOvertimeFormToPngParams): OvertimeTvPsgc2022RenderModel {
  const mainDepartment = resolveOvertimeMainDepartment(
    form.department || DEFAULT_OVERTIME_DEPARTMENT,
    knownSubGroups
  );
  const departmentHeaderLabel = formatOvertimeDepartmentHeaderLabel(
    mainDepartment,
    knownSubGroups
  );
  const activeItems = (form.items || []).filter((item) => !item.deleted_at);
  const blocks = reconstructBlocksFromItems(activeItems, employees);
  const mergedEmployees = buildMergedEmployeesForExport(
    activeItems,
    employees,
    mainDepartment
  );

  const fallbackParticipantsById = new Map<
    string,
    { fullName?: string; employeeCode?: string }
  >();
  for (const item of activeItems) {
    if (item.employee_id && !fallbackParticipantsById.has(item.employee_id)) {
      fallbackParticipantsById.set(item.employee_id, {
        fullName: item.employee_name || 'Nhân sự',
        employeeCode: item.employee_code || '',
      });
    }
  }

  const dateGroups = buildPrintableDateGroupsFromBlocks(blocks, {
    employees: mergedEmployees,
    shellOvertimeDate: form.overtime_date,
    autoSortStandardOrder: !preserveBlockOrder,
    fallbackParticipantsById,
  });

  return {
    departmentHeaderLabel,
    fallbackFormattedDate: formatDateToFormStyle(form.overtime_date),
    mergedEmployees,
    blocks,
    dateGroups,
  };
}

/**
 * Pure helper: ngắt dòng văn bản tiếng Việt / tiếng Hàn theo độ rộng tối đa (maxWidth).
 */
export function wrapCanvasTextLines(
  measureWidth: (text: string) => number,
  text: string,
  maxWidth: number
): string[] {
  const safeMax = Math.max(20, maxWidth);
  const rawParagraphs = (text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length === 0) lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureWidth(candidate) <= safeMax) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }

      if (measureWidth(word) <= safeMax) {
        currentLine = word;
      } else {
        // Từ đơn quá dài (VD mã sản phẩm / cụm tiếng Hàn không có khoảng trắng): cắt theo ký tự
        let chunk = '';
        for (const ch of Array.from(word)) {
          const nextChunk = chunk + ch;
          if (chunk && measureWidth(nextChunk) > safeMax) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function fitSingleLineFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: 'normal' | 'bold' | '600' | '700',
  preferredSize: number,
  minSize: number,
  maxWidth: number
): string {
  for (let size = preferredSize; size >= minSize; size -= 0.5) {
    const font = makeCanvasFont(weight, size);
    ctx.font = font;
    if (ctx.measureText(text).width <= maxWidth) {
      return font;
    }
  }
  return makeCanvasFont(weight, minSize);
}

function snapHalf(coord: number): number {
  return Math.round(coord) + 0.5;
}

function drawCrispLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): void {
  ctx.beginPath();
  ctx.moveTo(x1 === x2 ? snapHalf(x1) : Math.round(x1), y1 === y2 ? snapHalf(y1) : Math.round(y1));
  ctx.lineTo(x1 === x2 ? snapHalf(x2) : Math.round(x2), y1 === y2 ? snapHalf(y2) : Math.round(y2));
  ctx.stroke();
}

function drawCrispRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const rx = snapHalf(x);
  const ry = snapHalf(y);
  const rw = Math.round(x + w) - Math.round(x);
  const rh = Math.round(y + h) - Math.round(y);
  ctx.strokeRect(rx, ry, rw, rh);
}

export interface MeasuredPrintableRow {
  no: number;
  fullName: string;
  isFirstInBlock: boolean;
  rowSpan: number;
  wrappedReasonLines: string[];
  startTimeFormatted: string;
  endTimeFormatted: string;
  rowHeight: number;
  mergedRunHeight: number;
}

export interface MeasuredDateGroupSection {
  formattedDate: string;
  rows: MeasuredPrintableRow[];
}

export interface OvertimePngLayoutPlan {
  logicalWidth: number;
  logicalHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  scale: number;
  paddingX: number;
  paddingTop: number;
  paddingBottom: number;
  contentWidth: number;
  colWidths: number[];
  colX: number[];
  reasonColInnerWidth: number;
  reasonLineHeight: number;
  tableHeaderRowH: number;
  sigCols: number[];
  sigWidth: number;
  sigRow1H: number;
  sigRow2H: number;
  sigRow3H: number;
  sigTotalH: number;
  totalRowCount: number;
  baseRowHeight: number;
  measuredSections: MeasuredDateGroupSection[];
}

/**
 * Pure helper: computes exact dynamic Canvas PNG dimensions & section row heights
 * from `OvertimeTvPsgc2022RenderModel` so large tables (30–50+ employees) expand cleanly
 * without clipping any trailing rows or the bottom `Ghi chú 비고` footer.
 */
export function computeOvertimePngLayoutPlan(
  model: Pick<
    OvertimeTvPsgc2022RenderModel,
    'dateGroups' | 'fallbackFormattedDate'
  >,
  measureReasonWidth: (text: string) => number
): OvertimePngLayoutPlan {
  const LOGICAL_WIDTH = 794;
  const SCALE = 2;
  const PADDING_X = 24;
  const PADDING_TOP = 24;
  const PADDING_BOTTOM = 24;
  const CONTENT_W = LOGICAL_WIDTH - PADDING_X * 2; // 746px

  const RAW_COLS = [38, 165, 255, 78, 78, 90, 90];
  const RAW_SUM = RAW_COLS.reduce((a, b) => a + b, 0);
  const COL_WIDTHS = RAW_COLS.map((w, idx) =>
    idx < RAW_COLS.length - 1 ? Math.round((w * CONTENT_W) / RAW_SUM) : 0
  );
  COL_WIDTHS[COL_WIDTHS.length - 1] =
    CONTENT_W - COL_WIDTHS.slice(0, -1).reduce((a, b) => a + b, 0);

  const COL_X: number[] = [];
  let accX = PADDING_X;
  for (const w of COL_WIDTHS) {
    COL_X.push(accX);
    accX += w;
  }

  const REASON_COL_INNER_W = COL_WIDTHS[2] - 12;
  const REASON_LINE_HEIGHT = 15;
  const TABLE_HEADER_ROW_H = 22;
  const SIG_COLS = [40, 60, 60, 60, 60, 60];
  const SIG_W = SIG_COLS.reduce((a, b) => a + b, 0); // 340px
  const SIG_ROW_1_H = 20;
  const SIG_ROW_2_H = 20;
  const SIG_ROW_3_H = 42;
  const SIG_TOTAL_H = SIG_ROW_1_H + SIG_ROW_2_H + SIG_ROW_3_H; // 82px

  const totalRowCount = model.dateGroups.reduce(
    (sum, dg) => sum + dg.blocks.reduce((bSum, b) => bSum + b.rows.length, 0),
    0
  );
  const baseRowHeight = totalRowCount <= 12 ? 26 : totalRowCount <= 22 ? 24 : 22;

  const measuredSections: MeasuredDateGroupSection[] = [];

  if (model.dateGroups.length === 0) {
    measuredSections.push({
      formattedDate: model.fallbackFormattedDate,
      rows: [],
    });
  } else {
    for (const dg of model.dateGroups) {
      const flatRows = dg.blocks.flatMap((b) => b.rows);
      const measuredRows: MeasuredPrintableRow[] = new Array(flatRows.length);

      let idx = 0;
      while (idx < flatRows.length) {
        const cur = flatRows[idx];
        const rawSpan = cur.isFirstInBlock ? Math.max(1, cur.rowSpan) : 1;
        const effectiveSpan = Math.min(rawSpan, flatRows.length - idx);
        const wrappedReasonLines = cur.isFirstInBlock
          ? wrapCanvasTextLines(
              measureReasonWidth,
              cur.combinedReason,
              REASON_COL_INNER_W
            )
          : [];
        const requiredReasonHeight =
          wrappedReasonLines.length * REASON_LINE_HEIGHT + 10;
        const perRowH = Math.max(
          baseRowHeight,
          Math.ceil(requiredReasonHeight / effectiveSpan)
        );
        const mergedRunHeight = perRowH * effectiveSpan;

        for (let offset = 0; offset < effectiveSpan; offset += 1) {
          const r = flatRows[idx + offset];
          measuredRows[idx + offset] = {
            no: r.no,
            fullName: r.fullName,
            isFirstInBlock: r.isFirstInBlock,
            rowSpan: r.rowSpan,
            wrappedReasonLines: offset === 0 ? wrappedReasonLines : [],
            startTimeFormatted: r.startTimeFormatted,
            endTimeFormatted: r.endTimeFormatted,
            rowHeight: perRowH,
            mergedRunHeight: offset === 0 ? mergedRunHeight : 0,
          };
        }
        idx += effectiveSpan;
      }

      measuredSections.push({
        formattedDate: dg.formattedDate,
        rows: measuredRows,
      });
    }
  }

  let calcY = PADDING_TOP;
  calcY += 20; // Top meta row
  calcY += SIG_TOTAL_H + 14; // Title + Signature block

  for (let sIdx = 0; sIdx < measuredSections.length; sIdx += 1) {
    const sec = measuredSections[sIdx];
    calcY += 22; // Department + Date line
    calcY += TABLE_HEADER_ROW_H * 2; // 2 header rows
    if (sec.rows.length === 0) {
      calcY += 38;
    } else {
      for (const r of sec.rows) {
        calcY += r.rowHeight;
      }
    }
    if (sIdx < measuredSections.length - 1) {
      calcY += 14;
    }
  }

  calcY += 14; // Gap before footer notes
  calcY += 54; // 3 footer note lines (curY+8, curY+24, curY+40 + bottom clearance)
  const logicalHeight = Math.ceil(calcY + PADDING_BOTTOM);

  return {
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight,
    canvasWidth: LOGICAL_WIDTH * SCALE,
    canvasHeight: logicalHeight * SCALE,
    scale: SCALE,
    paddingX: PADDING_X,
    paddingTop: PADDING_TOP,
    paddingBottom: PADDING_BOTTOM,
    contentWidth: CONTENT_W,
    colWidths: COL_WIDTHS,
    colX: COL_X,
    reasonColInnerWidth: REASON_COL_INNER_W,
    reasonLineHeight: REASON_LINE_HEIGHT,
    tableHeaderRowH: TABLE_HEADER_ROW_H,
    sigCols: SIG_COLS,
    sigWidth: SIG_W,
    sigRow1H: SIG_ROW_1_H,
    sigRow2H: SIG_ROW_2_H,
    sigRow3H: SIG_ROW_3_H,
    sigTotalH: SIG_TOTAL_H,
    totalRowCount,
    baseRowHeight,
    measuredSections,
  };
}

/**
 * Vẽ trực tiếp biểu mẫu TV-PSGC2022 lên HTML5 <canvas> độ phân giải cao (scale 2x, 1588px),
 * tự động mở rộng chiều cao theo toàn bộ số dòng thực tế (30–50+ nhân sự), không cắt đáy.
 */
export async function renderOvertimeFormToPngBlob(
  params: RenderOvertimeFormToPngParams
): Promise<OvertimeImageCaptureResult> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Bỏ qua nếu trình duyệt không hỗ trợ document.fonts
    }
  }

  const model = buildOvertimeTvPsgc2022RenderModel(params);

  // Canvas nháp để đo chữ chính xác trước khi chốt chiều cao tổng của canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) {
    throw new Error('Không thể khởi tạo ngữ cảnh vẽ HTML5 Canvas.');
  }

  const measureReasonWidth = (txt: string): number => {
    measureCtx.font = makeCanvasFont('normal', 11);
    return measureCtx.measureText(txt).width;
  };

  const plan = computeOvertimePngLayoutPlan(model, measureReasonWidth);
  const {
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    scale: SCALE,
    paddingX: PADDING_X,
    paddingTop: PADDING_TOP,
    contentWidth: CONTENT_W,
    colWidths: COL_WIDTHS,
    colX: COL_X,
    reasonLineHeight: REASON_LINE_HEIGHT,
    tableHeaderRowH: TABLE_HEADER_ROW_H,
    sigCols: SIG_COLS,
    sigWidth: SIG_W,
    sigRow1H: SIG_ROW_1_H,
    sigRow2H: SIG_ROW_2_H,
    sigTotalH: SIG_TOTAL_H,
    measuredSections,
  } = plan;

  const canvas = document.createElement('canvas');
  canvas.width = plan.canvasWidth;
  canvas.height = plan.canvasHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo HTML5 Canvas 2D để xuất ảnh.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.textBaseline = 'middle';

  let curY = PADDING_TOP;

  // 1. Top Meta Row
  ctx.font = makeCanvasFont('normal', 11);
  ctx.textAlign = 'left';
  ctx.fillText('Transon Viet nam Co., Ltd', PADDING_X, curY + 9);

  ctx.font = makeCanvasFont('normal', 11);
  ctx.textAlign = 'right';
  ctx.fillText('Biểu mẫu số: TV-PSGC2022', PADDING_X + CONTENT_W - 20, curY + 9);

  curY += 20;

  // 2. Title Block (Left) + 6-Column Signature Block (Right)
  const sigStartX = PADDING_X + CONTENT_W - SIG_W;

  ctx.textAlign = 'left';
  ctx.font = makeCanvasFont('bold', 20);
  ctx.fillText('PHIẾU ĐỀ NGHỊ LÀM THÊM', PADDING_X, curY + 26);
  ctx.font = makeCanvasFont('bold', 16);
  ctx.fillText('잔업. 특근 신청서', PADDING_X, curY + 52);

  // Vẽ khung ngoài bảng ký duyệt
  drawCrispRect(ctx, sigStartX, curY, SIG_W, SIG_TOTAL_H);

  // Tầng 1 -> Tầng 2 (cột 2..6): đường kẻ ngang NÉT ĐỨT (1px dashed #000000)
  ctx.save();
  ctx.setLineDash([2, 2]);
  drawCrispLine(
    ctx,
    sigStartX + SIG_COLS[0],
    curY + SIG_ROW_1_H,
    sigStartX + SIG_W,
    curY + SIG_ROW_1_H
  );
  ctx.restore();
  ctx.setLineDash([]);

  // Tầng 2 -> Tầng 3 (cột 2..6): đường kẻ ngang NÉT LIỀN (1px solid #000000)
  // Cột 1 (결/xác/nhận/재) gộp dọc nguyên khối 3 tầng nên tuyệt đối không vẽ đường ngang cắt qua
  drawCrispLine(
    ctx,
    sigStartX + SIG_COLS[0],
    curY + SIG_ROW_1_H + SIG_ROW_2_H,
    sigStartX + SIG_W,
    curY + SIG_ROW_1_H + SIG_ROW_2_H
  );

  // Đường kẻ dọc phân tách 6 cột bảng ký duyệt
  let sx = sigStartX;
  for (let c = 0; c < SIG_COLS.length - 1; c += 1) {
    sx += SIG_COLS[c];
    drawCrispLine(ctx, sx, curY, sx, curY + SIG_TOTAL_H);
  }

  // Nội dung Cột 1 ("결 / xác / nhận / 재" căn giữa ngang & dọc trong ô rowSpan=3)
  const col0CenterX = sigStartX + SIG_COLS[0] / 2;
  const col0Lines = ['결', 'xác', 'nhận', '재'];
  const col0LineH = 16;
  const col0BlockH = col0Lines.length * col0LineH;
  const col0FirstY = curY + (SIG_TOTAL_H - col0BlockH) / 2 + col0LineH / 2;
  ctx.textAlign = 'center';
  ctx.font = makeCanvasFont('normal', 11);
  for (let li = 0; li < col0Lines.length; li += 1) {
    ctx.fillText(col0Lines[li], col0CenterX, col0FirstY + li * col0LineH);
  }

  // Nội dung 5 cột còn lại (Tầng 1 tiếng Hàn, Tầng 2 tiếng Việt, Tầng 3 ô ký 42px)
  const sigKrHeaders = ['작성', '검사', '검사', '검사', '승인'];
  const sigViHeaders = [
    'Người lập',
    'Kiểm tra',
    'Kiểm tra',
    'Kiểm tra',
    'Phê duyệt',
  ];

  let sigColX = sigStartX + SIG_COLS[0];
  for (let i = 0; i < 5; i += 1) {
    const w = SIG_COLS[i + 1];
    const cx = sigColX + w / 2;

    ctx.font = makeCanvasFont('normal', 11);
    ctx.fillText(sigKrHeaders[i], cx, curY + SIG_ROW_1_H / 2);

    ctx.font = fitSingleLineFontSize(
      ctx,
      sigViHeaders[i],
      'normal',
      11,
      9.5,
      w - 4
    );
    ctx.fillText(
      sigViHeaders[i],
      cx,
      curY + SIG_ROW_1_H + SIG_ROW_2_H / 2
    );

    sigColX += w;
  }

  curY += SIG_TOTAL_H + 14;

  // 3. Multi-Date Main 7-Column Tables
  const colHeadersVi = [
    'No',
    'Danh sách làm thêm',
    'Lý do làm thêm',
    'Giờ bắt đầu',
    'Giờ kết thúc',
    'Tổng thời gian',
    'Ký nhận',
  ];
  const colHeadersKr = [
    '',
    '명단',
    '잔업. 특근사유',
    '시작',
    '종료',
    '총 시간',
    '싸인',
  ];

  for (let sIdx = 0; sIdx < measuredSections.length; sIdx += 1) {
    const sec = measuredSections[sIdx];

    // Dòng Bộ phận + Ngày
    ctx.font = makeCanvasFont('bold', 12);
    ctx.textAlign = 'left';
    ctx.fillText(model.departmentHeaderLabel, PADDING_X, curY + 10);

    const dateCenterX = COL_X[5] + (COL_WIDTHS[5] + COL_WIDTHS[6]) / 2;
    ctx.textAlign = 'center';
    ctx.fillText(sec.formattedDate, dateCenterX, curY + 10);

    curY += 22;

    const tableTopY = curY;
    const bodyHeight =
      sec.rows.length === 0
        ? 38
        : sec.rows.reduce((sum, r) => sum + r.rowHeight, 0);
    const headerTotalH = TABLE_HEADER_ROW_H * 2;
    const tableTotalH = headerTotalH + bodyHeight;

    // Viền ngoài bảng chính
    drawCrispRect(ctx, PADDING_X, tableTopY, CONTENT_W, tableTotalH);

    // Đường kẻ ngang 2 hàng header
    drawCrispLine(
      ctx,
      PADDING_X,
      tableTopY + TABLE_HEADER_ROW_H,
      PADDING_X + CONTENT_W,
      tableTopY + TABLE_HEADER_ROW_H
    );
    drawCrispLine(
      ctx,
      PADDING_X,
      tableTopY + headerTotalH,
      PADDING_X + CONTENT_W,
      tableTopY + headerTotalH
    );

    // Đường kẻ dọc xuyên suốt bảng chính
    for (let c = 1; c < COL_X.length; c += 1) {
      drawCrispLine(ctx, COL_X[c], tableTopY, COL_X[c], tableTopY + tableTotalH);
    }

    // Chữ header 2 dòng (căn giữa tuyệt đối)
    ctx.textAlign = 'center';
    for (let c = 0; c < COL_WIDTHS.length; c += 1) {
      const cx = COL_X[c] + COL_WIDTHS[c] / 2;
      ctx.font = fitSingleLineFontSize(
        ctx,
        colHeadersVi[c],
        'normal',
        11,
        8.5,
        COL_WIDTHS[c] - 6
      );
      ctx.fillText(colHeadersVi[c], cx, tableTopY + TABLE_HEADER_ROW_H / 2);

      if (colHeadersKr[c]) {
        ctx.font = fitSingleLineFontSize(
          ctx,
          colHeadersKr[c],
          'normal',
          11,
          8.5,
          COL_WIDTHS[c] - 6
        );
        ctx.fillText(
          colHeadersKr[c],
          cx,
          tableTopY + TABLE_HEADER_ROW_H + TABLE_HEADER_ROW_H / 2
        );
      }
    }

    // Thân bảng
    let rowY = tableTopY + headerTotalH;

    if (sec.rows.length === 0) {
      ctx.font = makeCanvasFont('normal', 11);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.fillText(
        'Chưa có nhóm tăng ca nào — bấm nút (+) hoặc Camera ở cột trái để thêm nhóm.',
        PADDING_X + CONTENT_W / 2,
        rowY + 19
      );
      ctx.fillStyle = '#000000';
      rowY += 38;
    } else {
      for (let rIdx = 0; rIdx < sec.rows.length; rIdx += 1) {
        const r = sec.rows[rIdx];
        const midY = rowY + r.rowHeight / 2;

        // Vẽ đường kẻ ngang dưới hàng (nếu không phải hàng cuối cùng)
        if (rIdx < sec.rows.length - 1) {
          const bottomY = rowY + r.rowHeight;
          const nextRow = sec.rows[rIdx + 1];
          if (nextRow.isFirstInBlock) {
            // Vẽ liền mạch toàn bộ chiều ngang bảng
            drawCrispLine(
              ctx,
              PADDING_X,
              bottomY,
              PADDING_X + CONTENT_W,
              bottomY
            );
          } else {
            // Đang trong cụm gộp ô cột Lý do (cột 2): bỏ qua đường kẻ ngang bên trong cột 2
            drawCrispLine(ctx, PADDING_X, bottomY, COL_X[2], bottomY);
            drawCrispLine(
              ctx,
              COL_X[3],
              bottomY,
              PADDING_X + CONTENT_W,
              bottomY
            );
          }
        }

        // Cột 0: No
        ctx.textAlign = 'center';
        ctx.font = makeCanvasFont('normal', 11);
        ctx.fillText(String(r.no), COL_X[0] + COL_WIDTHS[0] / 2, midY);

        // Cột 1: Danh sách làm thêm (căn trái)
        ctx.textAlign = 'left';
        ctx.font = fitSingleLineFontSize(
          ctx,
          r.fullName,
          'normal',
          11,
          9,
          COL_WIDTHS[1] - 12
        );
        ctx.fillText(r.fullName, COL_X[1] + 6, midY);

        // Cột 2: Lý do làm thêm (gộp ô rowSpan, căn trái, căn giữa chiều dọc cả khối gộp)
        if (r.isFirstInBlock && r.wrappedReasonLines.length > 0) {
          ctx.textAlign = 'left';
          ctx.font = makeCanvasFont('normal', 11);
          const blockH = r.wrappedReasonLines.length * REASON_LINE_HEIGHT;
          const firstLineCenterY =
            rowY +
            (r.mergedRunHeight - blockH) / 2 +
            REASON_LINE_HEIGHT / 2;
          for (let li = 0; li < r.wrappedReasonLines.length; li += 1) {
            ctx.fillText(
              r.wrappedReasonLines[li],
              COL_X[2] + 6,
              firstLineCenterY + li * REASON_LINE_HEIGHT
            );
          }
        }

        // Cột 3: Giờ bắt đầu
        ctx.textAlign = 'center';
        ctx.font = makeCanvasFont(
          isOvertimeTimeBold(r.startTimeFormatted) ? 'bold' : 'normal',
          11
        );
        ctx.fillText(
          r.startTimeFormatted,
          COL_X[3] + COL_WIDTHS[3] / 2,
          midY
        );

        // Cột 4: Giờ kết thúc (tô đậm nếu >= 20:10)
        ctx.font = makeCanvasFont(
          isOvertimeTimeBold(r.endTimeFormatted) ? 'bold' : 'normal',
          11
        );
        ctx.fillText(
          r.endTimeFormatted,
          COL_X[4] + COL_WIDTHS[4] / 2,
          midY
        );

        rowY += r.rowHeight;
      }
    }

    curY = tableTopY + tableTotalH;
    if (sIdx < measuredSections.length - 1) {
      curY += 14;
    }
  }

  // 4. Phần chân phiếu: Ghi chú 비고
  curY += 14;
  ctx.textAlign = 'left';
  ctx.font = makeCanvasFont('normal', 11);
  ctx.fillText('Ghi chú 비고', PADDING_X, curY + 8);
  ctx.fillText(
    '1) Nếu phát sinh dài hạn ghi rõ vào đây: từ năm 2022/........./............~ 2022/........./ ............',
    PADDING_X,
    curY + 24
  );
  ctx.fillText(
    'Phát sinh giờ ghi ở biểu trên/ 긴시간 발생할 경우 는 여기서 기록할것',
    PADDING_X,
    curY + 40
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (generatedBlob) => {
        if (generatedBlob) {
          resolve(generatedBlob);
        } else {
          reject(new Error('Không thể tạo dữ liệu ảnh PNG từ phiếu tăng ca.'));
        }
      },
      'image/png',
      1.0
    );
  });

  return {
    blob,
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Ghi trực tiếp PNG Blob vào Clipboard để người dùng mở Zalo bấm Ctrl + V.
 */
export async function copyPngBlobToClipboard(
  blob: Blob
): Promise<ClipboardWriteOutcome> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return {
      ok: false,
      reason: 'unsupported',
      message:
        'Trình duyệt hiện tại không hỗ trợ copy ảnh trực tiếp vào Clipboard. Vui lòng bấm "Tải ảnh (.png)" để lưu file và gửi lên Zalo.',
    };
  }

  try {
    const item = new ClipboardItem({ 'image/png': blob });
    await navigator.clipboard.write([item]);
    return {
      ok: true,
      message: OVERTIME_ZALO_COPY_SUCCESS_MESSAGE,
    };
  } catch (error: unknown) {
    const errName = error instanceof Error ? error.name : '';
    const isPermissionError =
      errName === 'NotAllowedError' || errName === 'SecurityError';
    return {
      ok: false,
      reason: isPermissionError ? 'denied' : 'error',
      message: isPermissionError
        ? 'Trình duyệt đang chặn quyền ghi ảnh vào Clipboard. Vui lòng cấp quyền Clipboard hoặc bấm "Tải ảnh (.png)" để gửi lên Zalo.'
        : 'Không thể copy ảnh vào Clipboard trên trình duyệt này. Vui lòng bấm "Tải ảnh (.png)" để lưu ảnh và gửi lên Zalo.',
    };
  }
}

/**
 * Tải trực tiếp ảnh PNG xuống máy với tên file chuẩn Phieu_Tang_Ca_TC-YYYYMMDD.png.
 */
export function downloadPngBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}
