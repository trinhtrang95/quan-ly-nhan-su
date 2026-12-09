-- ============================================================================
-- BẢNG QUẢN LÝ ĐIỀU CHỈNH ĐƠN GIÁ ST (HỖ TRỢ TỪ PHIÊN BẢN GỐC A1 ĐẾN A2+)
-- Chạy đoạn SQL này trong Supabase SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.st_price_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_month int NOT NULL CHECK (report_month BETWEEN 1 AND 12),
  report_year int NOT NULL CHECK (report_year >= 2000),
  line text DEFAULT '',
  customer text DEFAULT '',
  product_name text DEFAULT '',
  product_code text NOT NULL,
  spec text DEFAULT '',
  version text NOT NULL,
  version_num int NOT NULL CHECK (version_num >= 1),
  change_category text DEFAULT 'Khác',
  change_content text DEFAULT '',
  applied_date date NOT NULL,
  old_price numeric(18, 4) NOT NULL DEFAULT 0,
  new_price numeric(18, 4) NOT NULL DEFAULT 0,
  change_rate numeric(10, 4) NOT NULL DEFAULT 0,
  registered_by text DEFAULT NULL,
  confirmed_date date DEFAULT NULL,
  confirmed_by text DEFAULT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Đảm bảo mỗi cặp (Mã hàng, Phiên bản) là duy nhất
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_price_adj_code_version
  ON public.st_price_adjustments (product_code, version);

-- Index phục vụ lọc nhanh theo Năm & Tháng báo cáo
CREATE INDEX IF NOT EXISTS idx_st_price_adj_year_month
  ON public.st_price_adjustments (report_year, report_month);

-- Index hỗ trợ truy vấn lịch sử phiên bản theo mã hàng
CREATE INDEX IF NOT EXISTS idx_st_price_adj_code_ver_num
  ON public.st_price_adjustments (product_code, version_num DESC, applied_date DESC);

-- Bật RLS và đồng bộ policy + Realtime với các bảng st_* hiện có
ALTER TABLE public.st_price_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public full access on st_price_adjustments"
  ON public.st_price_adjustments;

CREATE POLICY "Allow public full access on st_price_adjustments"
  ON public.st_price_adjustments
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.st_price_adjustments REPLICA IDENTITY FULL;

-- Nếu bảng đã được tạo từ trước với CHECK (version_num >= 2), chạy 2 dòng dưới để cho phép lưu mốc gốc A1:
ALTER TABLE public.st_price_adjustments
  DROP CONSTRAINT IF EXISTS st_price_adjustments_version_num_check;
ALTER TABLE public.st_price_adjustments
  ADD CONSTRAINT st_price_adjustments_version_num_check CHECK (version_num >= 1);
