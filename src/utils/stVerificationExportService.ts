import ExcelJS from 'exceljs';
import {
  computeAutoVerificationConclusion,
  getLocalIsoDateToday,
  StLotResult,
  StVerification,
  StVerificationStatus,
  StVerificationWithProduct,
} from './stWorkLogic';

const FONT_NAME = 'Arial';
const BRAND_FILL_HEX = 'FF14539E';
const GROUP_HEADER_FILL_HEX = 'FF1E3A8A';
const SUB_HEADER_FILL_HEX = 'FF2563EB';
const ALT_ROW_FILL_HEX = 'FFF8FAFC';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

export function mapVerificationStatusToBilingual(
  status: StVerificationStatus
): string {
  switch (status) {
    case 'Đã kiểm tra':
      return 'Đã kiểm tra / 점검 완료';
    case 'Đang kiểm tra':
      return 'Đang kiểm tra / 점검 중';
    case 'Chưa kiểm tra':
    default:
      return 'Chưa kiểm tra / 미점검';
  }
}

export function mapLotResultToBilingual(
  result: StLotResult | null | undefined
): string {
  if (result === 'Đạt') return 'Đạt / 합격';
  if (result === 'Chưa đạt') return 'Chưa đạt / 불합격';
  return '';
}

const CONCLUSION_TRANSLATIONS: Record<string, string> = {
  'Cố định ST ở LOT 1': 'Cố định ST ở LOT 1 / LOT 1에서 ST를 확정함',
  'Cố định ST ở LOT 2': 'Cố định ST ở LOT 2 / LOT 2에서 ST를 확정함',
  'Cố định ST ở LOT 3': 'Cố định ST ở LOT 3 / LOT 3에서 ST를 확정함',
  'Chưa đạt — Tiếp tục đo và điều chỉnh ST':
    'Chưa đạt — Tiếp tục đo và điều chỉnh ST / 미달 — 계속 측정 및 조정',
};

export function mapVerificationConclusionToBilingual(
  v: Pick<
    StVerification,
    'lot1_result' | 'lot2_result' | 'lot3_result' | 'conclusion'
  >
): string {
  const computed = computeAutoVerificationConclusion(
    v.lot1_result,
    v.lot2_result,
    v.lot3_result
  );
  const raw = computed || (v.conclusion || '').trim();
  if (!raw) return '';
  if (CONCLUSION_TRANSLATIONS[raw]) {
    return CONCLUSION_TRANSLATIONS[raw];
  }
  return raw;
}

function getStatusCellStyle(status: StVerificationStatus): {
  fillArgb: string;
  fontArgb: string;
} {
  if (status === 'Đã kiểm tra') {
    return { fillArgb: 'FFDCFCE7', fontArgb: 'FF166534' };
  }
  if (status === 'Đang kiểm tra') {
    return { fillArgb: 'FFFEF3C7', fontArgb: 'FF92400E' };
  }
  return { fillArgb: 'FFF1F5F9', fontArgb: 'FF475569' };
}

function getLotCellStyle(result: StLotResult | null | undefined): {
  fillArgb: string;
  fontArgb: string;
} | null {
  if (result === 'Đạt') {
    return { fillArgb: 'FFDCFCE7', fontArgb: 'FF166534' };
  }
  if (result === 'Chưa đạt') {
    return { fillArgb: 'FFFEE2E2', fontArgb: 'FF991B1B' };
  }
  return null;
}

export function buildStVerificationWorkbook(
  items: StVerificationWithProduct[]
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ST Work Management';
  workbook.created = new Date();

  // ==========================================
  // SHEET 1: ST 검증현황
  // ==========================================
  const sheet = workbook.addWorksheet('ST 검증현황', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  const colWidths = [
    7,  // 1. No.
    24, // 2. MODEL
    18, // 3. CODE
    16, // 4. Customer
    26, // 5. ST Status
    18, // 6. Result LOT 1
    18, // 7. Result LOT 2
    18, // 8. Result LOT 3
    28, // 9. Note LOT 1
    28, // 10. Note LOT 2
    28, // 11. Note LOT 3
    20, // 12. ST tiêu chuẩn
    20, // 13. ST thực tế
    18, // 14. Số người ST
    18, // 15. Số người thực tế
    44, // 16. Kết luận
  ];
  colWidths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  // Row 1: Big horizontal merged title
  sheet.mergeCells(1, 1, 1, 16);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value =
    'ST 검증현황 / HIỆN TRẠNG KIỂM CHỨNG ST SẢN PHẨM SẢN XUẤT LẦN ĐẦU';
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
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 30;

  // Row 2 & Row 3: 2-tier bilingual header
  const singleHeaderDefs: Array<{ col: number; label: string }> = [
    { col: 1, label: 'No.' },
    { col: 2, label: 'MODEL' },
    { col: 3, label: 'CODE' },
    { col: 4, label: 'Customer' },
    { col: 5, label: 'ST Status' },
    { col: 12, label: 'ST tiêu chuẩn / 표준 ST (sec)' },
    { col: 13, label: 'ST thực tế / 실제 ST (sec)' },
    { col: 14, label: 'Số người ST / 기준 인원' },
    { col: 15, label: 'Số người thực tế / 실제 인원' },
    { col: 16, label: 'Kết luận / 결론' },
  ];

  sheet.getRow(2).height = 26;
  sheet.getRow(3).height = 22;

  for (const def of singleHeaderDefs) {
    sheet.mergeCells(2, def.col, 3, def.col);
    const topCell = sheet.getCell(2, def.col);
    topCell.value = def.label;
    topCell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    topCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: GROUP_HEADER_FILL_HEX },
    };
    topCell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    topCell.border = THIN_BORDER;
    sheet.getCell(3, def.col).border = THIN_BORDER;
  }

  // Group 1: Kết quả kiểm chứng sau 3 LOT / 3 LOT 검증 결과 (cols 6..8)
  sheet.mergeCells(2, 6, 2, 8);
  const resGroupCell = sheet.getCell(2, 6);
  resGroupCell.value = 'Kết quả kiểm chứng sau 3 LOT / 3 LOT 검증 결과';
  resGroupCell.font = {
    name: FONT_NAME,
    size: 10,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  resGroupCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: GROUP_HEADER_FILL_HEX },
  };
  resGroupCell.alignment = {
    vertical: 'middle',
    horizontal: 'center',
    wrapText: true,
  };

  // Group 2: Nội dung thay đổi / điều chỉnh / 변경 및 조정 내용 (cols 9..11)
  sheet.mergeCells(2, 9, 2, 11);
  const noteGroupCell = sheet.getCell(2, 9);
  noteGroupCell.value = 'Nội dung thay đổi / điều chỉnh / 변경 및 조정 내용';
  noteGroupCell.font = {
    name: FONT_NAME,
    size: 10,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  noteGroupCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: GROUP_HEADER_FILL_HEX },
  };
  noteGroupCell.alignment = {
    vertical: 'middle',
    horizontal: 'center',
    wrapText: true,
  };

  for (let c = 6; c <= 11; c++) {
    sheet.getCell(2, c).border = THIN_BORDER;
  }

  const subHeaders = ['LOT 1', 'LOT 2', 'LOT 3', 'LOT 1', 'LOT 2', 'LOT 3'];
  subHeaders.forEach((label, idx) => {
    const col = 6 + idx;
    const cell = sheet.getCell(3, col);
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
      fgColor: { argb: SUB_HEADER_FILL_HEX },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  // Data Rows (starting Row 4)
  items.forEach((item, index) => {
    const rowIdx = 4 + index;
    const row = sheet.getRow(rowIdx);
    const v = item.verification;

    row.getCell(1).value = index + 1;
    row.getCell(2).value = item.modelName || '';
    row.getCell(3).value = item.productCode || '';
    row.getCell(4).value = item.customerShortName || '';
    row.getCell(5).value = mapVerificationStatusToBilingual(v.st_status);
    row.getCell(6).value = mapLotResultToBilingual(v.lot1_result);
    row.getCell(7).value = mapLotResultToBilingual(v.lot2_result);
    row.getCell(8).value = mapLotResultToBilingual(v.lot3_result);
    row.getCell(9).value = v.lot1_note || '';
    row.getCell(10).value = v.lot2_note || '';
    row.getCell(11).value = v.lot3_note || '';
    row.getCell(12).value = v.standard_st !== null ? v.standard_st : '';
    row.getCell(13).value = v.actual_st !== null ? v.actual_st : '';
    row.getCell(14).value = v.standard_workers !== null ? v.standard_workers : '';
    row.getCell(15).value = v.actual_workers !== null ? v.actual_workers : '';
    row.getCell(16).value = mapVerificationConclusionToBilingual(v);

    row.height = 22;
    const isAltRow = index % 2 === 1;

    for (let c = 1; c <= 16; c++) {
      const cell = row.getCell(c);
      cell.font = { name: FONT_NAME, size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (isAltRow) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ALT_ROW_FILL_HEX },
        };
      }
      const isCentered = c === 1 || (c >= 4 && c <= 8);
      const isRight = c >= 12 && c <= 15;
      cell.alignment = {
        vertical: 'middle',
        horizontal: isCentered ? 'center' : isRight ? 'right' : 'left',
        wrapText: true,
      };
    }

    const stStyle = getStatusCellStyle(v.st_status);
    const statusCell = row.getCell(5);
    statusCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: stStyle.fillArgb },
    };
    statusCell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: stStyle.fontArgb },
    };

    const lotResults: Array<StLotResult | null> = [
      v.lot1_result,
      v.lot2_result,
      v.lot3_result,
    ];
    lotResults.forEach((lotRes, offset) => {
      const style = getLotCellStyle(lotRes);
      if (!style) return;
      const lotCell = row.getCell(6 + offset);
      lotCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: style.fillArgb },
      };
      lotCell.font = {
        name: FONT_NAME,
        size: 10,
        bold: true,
        color: { argb: style.fontArgb },
      };
    });
  });

  // ==========================================
  // SHEET 2: Hướng dẫn sử dụng
  // ==========================================
  const guideSheet = workbook.addWorksheet('Hướng dẫn sử dụng', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  guideSheet.getColumn(1).width = 30;
  guideSheet.getColumn(2).width = 56;
  guideSheet.getColumn(3).width = 56;

  guideSheet.mergeCells(1, 1, 1, 3);
  const guideTitle = guideSheet.getCell(1, 1);
  guideTitle.value =
    'HƯỚNG DẪN SỬ DỤNG BÁO CÁO KIỂM TRA ST / ST 점검 보고서 작성 안내';
  guideTitle.font = {
    name: FONT_NAME,
    size: 13,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  guideTitle.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: BRAND_FILL_HEX },
  };
  guideTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  guideSheet.getRow(1).height = 28;

  const guideHeaders = [
    'Hạng mục / 항목',
    'Ý nghĩa & Quy tắc (Tiếng Việt)',
    '의미 및 작성 기준 (한국어)',
  ];
  const guideHeaderRow = guideSheet.getRow(2);
  guideHeaderRow.height = 24;
  guideHeaders.forEach((label, idx) => {
    const cell = guideHeaderRow.getCell(idx + 1);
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
      fgColor: { argb: GROUP_HEADER_FILL_HEX },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const guideEntries: Array<[string, string, string]> = [
    [
      'ST Status',
      'Trạng thái kiểm tra ST tổng thể của mã hàng:\n• Chưa kiểm tra / 미점검: Mã hàng mới hoàn thành ST và được chuyển sang hàng đợi kiểm chứng, chưa ghi nhận kết quả LOT.\n• Đang kiểm tra / 점검 중: Đã có LOT Chưa đạt (불합격) và đang tiếp tục theo dõi / điều chỉnh ở các LOT kế tiếp.\n• Đã kiểm tra / 점검 완료: Đã có LOT đạt (합격) và xác nhận xong ST sản xuất.',
      '품목별 ST 검증 진행 상태:\n• 미점검: 신규 ST 완료 후 검증 대기 상태이며 아직 LOT 결과가 입력되지 않음.\n• 점검 중: LOT 결과 불합격이 발생하여 후속 LOT에서 조정 및 재검증을 진행 중인 상태.\n• 점검 완료: LOT 검증 합격이 확인되어 양산 ST 검증이 완료된 상태.',
    ],
    [
      'LOT 1',
      'Kết quả kiểm chứng ST ở lô sản xuất đầu tiên (LOT 1):\n• Đạt / 합격: Thời gian thao tác và số người thực tế phù hợp với ST tiêu chuẩn.\n• Chưa đạt / 불합격: Có sai lệch giữa ST tiêu chuẩn và thực tế sản xuất, cần ghi chú điều chỉnh.',
      '초도 양산 1차 LOT(LOT 1) ST 검증 결과:\n• 합격: 실제 작업 시간 및 인원이 표준 ST 기준에 부합함.\n• 불합격: 표준 ST와 실제 공정 간 차이가 발생하여 원인 및 조정 내용 기록 필요.',
    ],
    [
      'LOT 2',
      'Kết quả kiểm chứng ST ở lô sản xuất thứ hai (LOT 2) sau khi đánh giá hoặc áp dụng điều chỉnh từ LOT 1 (nếu có). Nếu LOT 1 đã Đạt và cố định ST thì có thể để trống LOT 2.',
      '2차 LOT(LOT 2) ST 검증 결과 (LOT 1 개선/조정 반영 후 재검증 결과 포함). LOT 1에서 합격 및 ST 고정 시 공란 유지 가능.',
    ],
    [
      'LOT 3',
      'Kết quả kiểm chứng ST ở lô sản xuất thứ ba (LOT 3) để xác nhận ổn định công đoạn trước khi chốt ST chính thức nếu LOT 1 hoặc LOT 2 chưa đạt.',
      '3차 LOT(LOT 3) ST 검증 결과. LOT 1·2 불합격 시 최종 공정 안정화 및 표준 ST 확정을 위한 검증 단계.',
    ],
    [
      'Nội dung thay đổi / 변경 내용',
      'Ghi chi tiết nguyên nhân chênh lệch ST, nội dung cải tiến thao tác, thay đổi đồ gá/bố trí nhân lực hoặc điều chỉnh thời gian tiêu chuẩn tương ứng cho từng LOT (LOT 1, LOT 2, LOT 3).',
      '각 LOT(LOT 1, LOT 2, LOT 3)별 ST 차이 원인, 작업 방법 개선, 지그/인원 배치 변경 및 표준 시간 조정 내역을 구체적으로 기록.',
    ],
    [
      'Kết luận / 결론',
      'Chốt phương án xử lý cuối cùng sau kiểm chứng (Ví dụ: Cố định ST ở LOT 2, ST OK / Cố định ST, Điều chỉnh ST từ 45s → 42s...).',
      '검증 후 최종 결론 기록 (예: LOT 2에서 ST 고정, ST OK / ST 확정, 표준 ST 45초 → 42초 조정 등).',
    ],
  ];

  guideEntries.forEach(([topic, viDesc, krDesc], idx) => {
    const row = guideSheet.getRow(3 + idx);
    row.getCell(1).value = topic;
    row.getCell(2).value = viDesc;
    row.getCell(3).value = krDesc;
    row.height = 54;

    for (let c = 1; c <= 3; c++) {
      const cell = row.getCell(c);
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: c === 1,
        color: { argb: c === 1 ? 'FF14539E' : 'FF0F172A' },
      };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ALT_ROW_FILL_HEX },
        };
      }
      cell.alignment = {
        vertical: 'top',
        horizontal: 'left',
        wrapText: true,
      };
    }
  });

  return workbook;
}

export async function exportStVerificationExcel(
  items: StVerificationWithProduct[]
): Promise<string> {
  const workbook = buildStVerificationWorkbook(items);
  const buffer = await workbook.xlsx.writeBuffer();
  const dateTag = getLocalIsoDateToday().replace(/-/g, '');
  const filename = `Kiem_chung_ST_${dateTag}.xlsx`;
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
  return filename;
}
