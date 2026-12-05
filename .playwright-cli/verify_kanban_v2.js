async (page) => {
  const BASE_URL = 'http://localhost:3000/st-don-gia-moi?autostart=1';
  await page.setViewportSize({ width: 1440, height: 900 });

  // In-memory mock store for writes so production Supabase is NEVER mutated
  const createdProducts = [];
  const statusOverrides = new Map();
  const verificationOverrides = new Map();
  let mockSeq = 1;

  await page.route('**/rest/v1/st_products*', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    if (method === 'POST') {
      const raw = JSON.parse(req.postData() || '{}');
      const body = Array.isArray(raw) ? raw[0] : raw;
      const ts = new Date().toISOString();
      const seqHex = String(mockSeq++).padStart(12, '0');
      const row = {
        id: '99999999-9999-4999-8999-' + seqHex,
        line_name: body.line_name ?? '',
        customer_short_name: body.customer_short_name ?? '',
        product_name: body.product_name ?? 'Test Product',
        product_code: body.product_code ?? 'MOCK-001',
        specification: body.specification ?? '',
        image_url: body.image_url ?? null,
        created_at: ts,
        updated_at: ts,
      };
      createdProducts.push(row);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify([row]),
      });
      return;
    }
    if (method === 'GET') {
      const resp = await route.fetch();
      const json = await resp.json();
      const offsetMatch = url.match(/offset=(\d+)/);
      const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
      const merged =
        Array.isArray(json) && offset === 0 && !url.includes('product_code=eq.')
          ? [...createdProducts, ...json]
          : json;
      await route.fulfill({
        status: resp.status(),
        headers: resp.headers(),
        body: JSON.stringify(merged),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/rest/v1/st_new_product_status*', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    if (method === 'POST' || method === 'PATCH') {
      const raw = JSON.parse(req.postData() || '{}');
      const body = Array.isArray(raw) ? raw[0] : raw;
      const productId = body.product_id || url.match(/product_id=eq\.([^&]+)/)?.[1] || '';
      const existing = statusOverrides.get(productId) || {};
      const saved = {
        ...existing,
        ...body,
        id: body.id || existing.id || '88888888-8888-4888-8888-' + productId.slice(-12),
        product_id: productId,
        updated_at: new Date().toISOString(),
      };
      statusOverrides.set(productId, saved);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([saved]),
      });
      return;
    }
    if (method === 'GET') {
      const eqProd = url.match(/product_id=eq\.([^&]+)/)?.[1];
      if (eqProd && decodeURIComponent(eqProd).startsWith('99999999-')) {
        const ov = statusOverrides.get(decodeURIComponent(eqProd));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(ov ? [ov] : []),
        });
        return;
      }
      const resp = await route.fetch();
      const json = await resp.json();
      const offsetMatch = url.match(/offset=(\d+)/);
      const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
      if (Array.isArray(json) && !eqProd && offset === 0) {
        const map = new Map();
        for (const r of json) map.set(r.product_id, r);
        for (const [pid, ov] of statusOverrides.entries()) map.set(pid, ov);
        await route.fulfill({
          status: resp.status(),
          headers: resp.headers(),
          body: JSON.stringify(Array.from(map.values())),
        });
        return;
      }
      await route.fulfill({
        status: resp.status(),
        headers: resp.headers(),
        body: JSON.stringify(json),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/rest/v1/st_verification*', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    if (method === 'POST' || method === 'PATCH') {
      const raw = JSON.parse(req.postData() || '{}');
      const body = Array.isArray(raw) ? raw[0] : raw;
      const idFromUrl = url.match(/(?:^|[?&])id=eq\.([^&]+)/)?.[1];
      const existingById = idFromUrl
        ? Array.from(verificationOverrides.values()).find((v) => v.id === decodeURIComponent(idFromUrl))
        : undefined;
      const productId =
        body.product_id ||
        url.match(/product_id=eq\.([^&]+)/)?.[1] ||
        existingById?.product_id ||
        '';
      const existing = verificationOverrides.get(productId) || existingById || {};
      const saved = {
        id: body.id || existing.id || '77777777-7777-4777-8777-' + productId.slice(-12),
        product_id: productId,
        st_status: body.st_status || existing.st_status || 'Chưa kiểm tra',
        lot1_result: body.lot1_result ?? existing.lot1_result ?? null,
        lot2_result: body.lot2_result ?? existing.lot2_result ?? null,
        lot3_result: body.lot3_result ?? existing.lot3_result ?? null,
        lot1_note: body.lot1_note ?? existing.lot1_note ?? null,
        lot2_note: body.lot2_note ?? existing.lot2_note ?? null,
        lot3_note: body.lot3_note ?? existing.lot3_note ?? null,
        standard_st: body.standard_st ?? existing.standard_st ?? null,
        actual_st: body.actual_st ?? existing.actual_st ?? null,
        standard_workers: body.standard_workers ?? existing.standard_workers ?? null,
        actual_workers: body.actual_workers ?? existing.actual_workers ?? null,
        conclusion: body.conclusion ?? existing.conclusion ?? null,
        created_at: existing.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      verificationOverrides.set(productId, saved);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([saved]),
      });
      return;
    }
    if (method === 'GET') {
      const eqProd = url.match(/product_id=eq\.([^&]+)/)?.[1];
      if (eqProd && decodeURIComponent(eqProd).startsWith('99999999-')) {
        const ov = verificationOverrides.get(decodeURIComponent(eqProd));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(ov ? [ov] : []),
        });
        return;
      }
      const inMatch = url.match(/product_id=in\.\(([^)]+)\)/);
      if (inMatch) {
        const ids = decodeURIComponent(inMatch[1]).split(',');
        const matched = ids.map((id) => verificationOverrides.get(id)).filter(Boolean);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(matched),
        });
        return;
      }
      const resp = await route.fetch();
      const json = await resp.json();
      const offsetMatch = url.match(/offset=(\d+)/);
      const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
      if (Array.isArray(json) && !eqProd && offset === 0) {
        const map = new Map();
        for (const r of json) map.set(r.product_id, r);
        for (const [pid, ov] of verificationOverrides.entries()) map.set(pid, ov);
        await route.fulfill({
          status: resp.status(),
          headers: resp.headers(),
          body: JSON.stringify(Array.from(map.values())),
        });
        return;
      }
      await route.fulfill({
        status: resp.status(),
        headers: resp.headers(),
        body: JSON.stringify(json),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="st-new-products-table"]').waitFor({ state: 'visible', timeout: 25000 });

  const results = {};

  // 1. Check List mode toolbar
  results.hasLinePills = await page.locator('[data-testid="st-new-products-line-pills"]').isVisible();
  results.oldLineSelectCount = await page.locator('select[aria-label="Lọc theo Line"]').count();
  results.oldCustSelectCount = await page.locator('select[aria-label="Lọc theo Khách hàng"]').count();
  results.listHasSortBtn = await page.locator('[data-testid="st-new-products-sort-btn"]').isVisible();
  results.listHasExportBtn = await page.locator('[data-testid="st-verification-export-btn"]').isVisible();
  results.listHasAddBtn = await page.locator('[data-testid="st-new-products-add-btn"]').isVisible();

  // Switch to Kanban mode
  await page.locator('[data-testid="st-view-mode-kanban"]').click();
  await page.locator('[data-testid="st-new-products-kanban-board"]').waitFor({ state: 'visible', timeout: 10000 });

  results.kanbanSortBtnCount = await page.locator('[data-testid="st-new-products-sort-btn"]').count();
  results.kanbanExportBtnCount = await page.locator('[data-testid="st-verification-export-btn"]').count();
  results.kanbanAddBtnCount = await page.locator('[data-testid="st-new-products-add-btn"]').count();

  results.colAddButtons = {
    new_product: await page.locator('[data-testid="st-kanban-add-new_product"]').isVisible(),
    process_created: await page.locator('[data-testid="st-kanban-add-process_created"]').isVisible(),
    st_completed: await page.locator('[data-testid="st-kanban-add-st_completed"]').isVisible(),
    st_verifying: await page.locator('[data-testid="st-kanban-add-st_verifying"]').isVisible(),
  };

  const col1ListBox = await page.locator('[data-testid="st-kanban-col-list-new_product"]').boundingBox();
  results.col1ListHeight = col1ListBox ? Math.round(col1ListBox.height) : 0;

  // Test clicking + on st_completed -> both ERP and ST checked
  await page.locator('[data-testid="st-kanban-add-st_completed"]').click();
  await page.locator('[data-testid="st-quick-create-modal"]').waitFor({ state: 'visible' });
  results.presetStCompletedErpChecked = await page.locator('[data-testid="st-quick-create-erp-check"]').isChecked();
  results.presetStCompletedStChecked = await page.locator('[data-testid="st-quick-create-st-check"]').isChecked();
  await page.locator('[data-testid="st-quick-create-modal"] button[aria-label="Đóng cửa sổ thêm mã hàng mới"]').click();

  // Test clicking + on new_product -> both unchecked, create KB-TEST-001
  await page.locator('[data-testid="st-kanban-add-new_product"]').click();
  await page.locator('[data-testid="st-quick-create-modal"]').waitFor({ state: 'visible' });
  results.presetNewErpChecked = await page.locator('[data-testid="st-quick-create-erp-check"]').isChecked();
  results.presetNewStChecked = await page.locator('[data-testid="st-quick-create-st-check"]').isChecked();

  const lineOptions = await page.locator('[data-testid="st-quick-create-line"] option').allTextContents();
  const sOpt = lineOptions.find((t) => t.trim() === 'S' || t.includes('Line S')) || '';
  if (sOpt) {
    await page.locator('[data-testid="st-quick-create-line"]').selectOption({ label: sOpt });
  }
  const custOptions = await page.locator('[data-testid="st-quick-create-customer"] option').allTextContents();
  const firstCust = custOptions.find((t) => t && !t.includes('Chưa chọn')) || '';
  if (firstCust) {
    await page.locator('[data-testid="st-quick-create-customer"]').selectOption({ label: firstCust });
  }
  await page.locator('[data-testid="st-quick-create-code"]').fill('KB-TEST-001');
  await page.locator('[data-testid="st-quick-create-name"]').fill('San pham test Kanban');
  await page.locator('[data-testid="st-quick-create-spec"]').fill('SUS304 1.2T');
  await page.locator('[data-testid="st-quick-create-save-btn"]').click();

  await page.waitForTimeout(500);
  const quickCreateErr = await page.locator('[data-testid="st-quick-create-error"]').textContent().catch(() => null);
  if (quickCreateErr) {
    console.log('QUICK_CREATE_ERROR=' + quickCreateErr);
  }

  await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').waitFor({ state: 'visible', timeout: 15000 });
  results.card1Text = await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').innerText();
  results.cardInCol1 = await page.locator('[data-testid="st-kanban-col-new_product"] [data-testid="st-kanban-card-KB-TEST-001"]').count();

  // Capture clean Kanban screenshot with KB-TEST-001 at top of Col 1
  await page.screenshot({
    path: '.playwright-cli/kanban_board_v2.png',
    animations: 'disabled',
  });

  // Test Line pill filter
  if (sOpt) {
    await page.locator(`[data-testid="st-line-pill-${sOpt}"]`).click();
    results.cardVisibleUnderLinePill = await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').isVisible();
    await page.locator('[data-testid="st-line-pill-ALL"]').click();
  }

  // Move Col 1 -> Col 2
  await page.locator('[data-testid="st-kanban-advance-KB-TEST-001"]').click();
  await page.locator('[data-testid="st-kanban-col-process_created"] [data-testid="st-kanban-card-KB-TEST-001"]').waitFor({ state: 'visible', timeout: 10000 });
  results.cardInCol2 = 1;

  // Move Col 2 -> Col 3
  await page.locator('[data-testid="st-kanban-advance-KB-TEST-001"]').click();
  await page.locator('[data-testid="st-kanban-col-st_completed"] [data-testid="st-kanban-card-KB-TEST-001"]').waitFor({ state: 'visible', timeout: 10000 });
  results.cardInCol3 = 1;

  const stepLog = [];
  try {
    stepLog.push('col3->col4');
    // Move Col 3 -> Col 4 (opens StVerificationModal)
    await page.locator('[data-testid="st-kanban-verify-KB-TEST-001"]').click();
    await page.locator('[data-testid="st-verification-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="st-verification-modal"] button[aria-label="Đóng cửa sổ kiểm chứng ST"]').click();
    await page.locator('[data-testid="st-kanban-col-st_verifying"] [data-testid="st-kanban-card-KB-TEST-001"]').waitFor({ state: 'visible', timeout: 10000 });
    results.cardStaysInCol4 = 1;

    // Screenshot with card in Col 4
    await page.screenshot({
      path: '.playwright-cli/kanban_board_col4.png',
      animations: 'disabled',
    });

    stepLog.push('col4->col3');
    // Move Col 4 -> Col 3 via <- button
    await page.locator('[data-testid="st-kanban-col-st_verifying"] [data-testid="st-kanban-back-KB-TEST-001"]').click();
    await page.locator('[data-testid="st-kanban-col-st_completed"] [data-testid="st-kanban-card-KB-TEST-001"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="st-kanban-card-KB-TEST-001"] .animate-spin').waitFor({ state: 'detached', timeout: 10000 });
    results.cardBackToCol3 = 1;

    stepLog.push('dnd col3->col4');
    // Drag & Drop Col 3 -> Col 4
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').dispatchEvent('dragstart', { dataTransfer });
    await page.waitForTimeout(100);
    await page.locator('[data-testid="st-kanban-col-st_verifying"]').dispatchEvent('dragover', { dataTransfer });
    await page.locator('[data-testid="st-kanban-col-st_verifying"]').dispatchEvent('drop', { dataTransfer });
    await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').dispatchEvent('dragend', { dataTransfer });
    await page.locator('[data-testid="st-verification-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    results.dragCol3ToCol4OpenedModal = true;

    stepLog.push('save lot1=Đạt');
    await page.locator('[data-testid="st-verif-lot1-pass"]').click();
    await page.locator('[data-testid="st-verification-save-btn"]').click();
    await page.locator('[data-testid="st-verification-modal"]').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(400);
    results.cardCountInKanbanAfterVerified = await page.locator('[data-testid="st-kanban-card-KB-TEST-001"]').count();

    stepLog.push('check list badge');
    await page.locator('[data-testid="st-view-mode-list"]').click();
    await page.locator('[data-testid="st-new-products-table"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('input[aria-label="Tìm kiếm đơn giá mới"]').fill('KB-TEST-001');
    await page.waitForTimeout(300);
    results.listVerifBtnText = (
      await page.locator('[data-testid="st-row-verification-btn-KB-TEST-001"]').innerText()
    ).trim();

    const checks = [
      ['hasLinePills', results.hasLinePills === true],
      ['oldLineSelectCount === 0', results.oldLineSelectCount === 0],
      ['oldCustSelectCount === 0', results.oldCustSelectCount === 0],
      ['listHasSortBtn', results.listHasSortBtn === true],
      ['listHasExportBtn', results.listHasExportBtn === true],
      ['listHasAddBtn', results.listHasAddBtn === true],
      ['kanbanSortBtnCount === 0', results.kanbanSortBtnCount === 0],
      ['kanbanExportBtnCount === 0', results.kanbanExportBtnCount === 0],
      ['kanbanAddBtnCount === 0', results.kanbanAddBtnCount === 0],
      ['presetStCompletedErpChecked', results.presetStCompletedErpChecked === true],
      ['presetStCompletedStChecked', results.presetStCompletedStChecked === true],
      ['presetNewErpChecked === false', results.presetNewErpChecked === false],
      ['presetNewStChecked === false', results.presetNewStChecked === false],
      ['cardInCol1 === 1', results.cardInCol1 === 1],
      ['cardInCol2 === 1', results.cardInCol2 === 1],
      ['cardInCol3 === 1', results.cardInCol3 === 1],
      ['cardStaysInCol4 === 1', results.cardStaysInCol4 === 1],
      ['cardBackToCol3 === 1', results.cardBackToCol3 === 1],
      ['dragCol3ToCol4OpenedModal', results.dragCol3ToCol4OpenedModal === true],
      ['cardCountInKanbanAfterVerified === 0', results.cardCountInKanbanAfterVerified === 0],
      ['listVerifBtnText === Đã kiểm tra', results.listVerifBtnText === 'Đã kiểm tra'],
    ];
    const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);
    if (failed.length > 0) {
      throw new Error('Failed assertions: ' + failed.join(', ') + ' | results=' + JSON.stringify(results));
    }

    return { ok: true, stepLog, results };
  } catch (err) {
    const col3Count = await page.locator('[data-testid="st-kanban-col-st_completed"] [data-testid="st-kanban-card-KB-TEST-001"]').count();
    const col4Count = await page.locator('[data-testid="st-kanban-col-st_verifying"] [data-testid="st-kanban-card-KB-TEST-001"]').count();
    throw new Error('STEP_FAIL stepLog=' + JSON.stringify(stepLog) + ' col3=' + col3Count + ' col4=' + col4Count + ' err=' + (err instanceof Error ? err.message : String(err)));
  }
}
