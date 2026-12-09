import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  CompanyDepartment,
  DepartmentGroup,
  Employee,
  UserAccount,
} from '../../types/hr';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  mergeProductsWithStatus,
  StChangeRequest,
  StCustomer,
  StCustomerQuote,
  StLine,
  StNewProductStatus,
  StProduct,
  StVerification,
  StWorkSubTab,
} from '../../utils/stWorkLogic';
import {
  DEFAULT_COMPANY_DEPARTMENTS,
  fetchAllStWorkData,
  fetchCompanyDepartments,
  fetchStCustomers,
  fetchStLines,
  fetchStPriceAdjustmentCategories,
  fetchStPriceAdjustments,
  fetchStVerifications,
  getCachedStChangeRequests,
  getCachedStCustomerQuotes,
  getCachedStCustomers,
  getCachedStLines,
  getCachedStNewProductStatuses,
  getCachedStPriceAdjustmentCategories,
  getCachedStPriceAdjustments,
  getCachedStProducts,
  getCachedStVerifications,
  ST_CACHE_KEYS,
  StPriceAdjustment,
  subscribeStWorkCache,
} from '../../services/stWorkService';
import { ST_PRICE_ADJUSTMENT_CATEGORIES } from '../../utils/stPriceAdjustmentsLogic';
import { subscribeToSyncDomain } from '../../hooks/useGlobalRealtimeSync';
import { StChangeRequestsTab } from './StChangeRequestsTab';
import { StCustomerQuotesTab } from './StCustomerQuotesTab';
import { StNewProductsTab } from './StNewProductsTab';
import { StPriceAdjustmentsTab } from './StPriceAdjustmentsTab';
import { StOverviewTab } from './StOverviewTab';
import { StProductCatalogTab } from './StProductCatalogTab';
import { StReportTab } from './StReportTab';

function haveEntityListsChanged<T>(
  prev: ReadonlyArray<T>,
  next: ReadonlyArray<T>,
  getStamp: (item: T) => string
): boolean {
  if (prev === next) return false;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    if (getStamp(prev[i]) !== getStamp(next[i])) return true;
  }
  return false;
}

const lineStamp = (l: StLine) => `${l.id}|${l.name}|${l.description || ''}|${l.sort_order ?? 0}`;
const customerStamp = (c: StCustomer) => `${c.id}|${c.short_name}|${c.full_name || ''}`;
const productStamp = (p: StProduct) =>
  `${p.id}|${p.product_code}|${p.line_name}|${p.customer_short_name}|${p.product_name}|${p.specification}|${p.updated_at || ''}`;
const statusStamp = (s: StNewProductStatus) =>
  `${s.id}|${s.product_id}|${s.has_process_erp ? 1 : 0}|${s.process_erp_date || ''}|${s.has_st ? 1 : 0}|${s.st_date || ''}|${s.unit_price ?? ''}|${s.updated_at || ''}`;
const changeRequestStamp = (r: StChangeRequest) =>
  `${r.id}|${r.request_code}|${r.product_code}|${r.status}|${r.processed_at || ''}|${r.updated_at || ''}`;
const quoteStamp = (q: StCustomerQuote) =>
  `${q.id}|${q.quote_code || ''}|${q.product_query}|${q.status}|${q.quoted_at || ''}|${q.assignee_name || ''}|${q.updated_at || ''}`;
const verificationStamp = (v: StVerification) =>
  `${v.id}|${v.product_id}|${v.st_status}|${v.lot1_result || ''}|${v.lot2_result || ''}|${v.lot3_result || ''}|${v.updated_at || ''}`;
const adjustmentStamp = (a: StPriceAdjustment) =>
  `${a.id}|${a.product_code}|${a.version}|${a.change_category}|${a.change_content}|${a.applied_date || ''}|${a.old_price ?? ''}|${a.new_price ?? ''}|${a.updated_at || ''}`;
const stringListStamp = (s: string) => s;

export interface StWorkQuickActionRequest {
  type: 'new_product' | 'change_request';
  seq: number;
}

export interface StWorkWorkspaceProps {
  groups: DepartmentGroup[];
  employees?: Employee[];
  currentUser?: UserAccount | null;
  activeSubTab?: StWorkSubTab;
  onSubTabChange?: (tab: StWorkSubTab) => void;
  quickAction?: StWorkQuickActionRequest | null;
  onShowToast?: (message: string) => void;
}

export const StWorkWorkspace: React.FC<StWorkWorkspaceProps> = ({
  groups,
  employees = [],
  currentUser = null,
  activeSubTab,
  onSubTabChange,
  quickAction = null,
  onShowToast,
}) => {
  const [internalTab, setInternalTab] = useState<StWorkSubTab>('overview');
  const activeTab = activeSubTab ?? internalTab;

  // Hydrate tức thì 0ms từ Shared SWR Cache (Memory + localStorage) cho cả 7 tab
  const [lines, setLines] = useState<StLine[]>(() => getCachedStLines() ?? []);
  const [customers, setCustomers] = useState<StCustomer[]>(
    () => getCachedStCustomers() ?? []
  );
  const [products, setProducts] = useState<StProduct[]>(
    () =>
      getCachedStProducts('full') ?? getCachedStProducts('summary') ?? []
  );
  const [newProductStatuses, setNewProductStatuses] = useState<
    StNewProductStatus[]
  >(
    () =>
      getCachedStNewProductStatuses('full') ??
      getCachedStNewProductStatuses('price_summary') ??
      []
  );
  const [changeRequests, setChangeRequests] = useState<StChangeRequest[]>(
    () => getCachedStChangeRequests() ?? []
  );
  const [customerQuotes, setCustomerQuotes] = useState<StCustomerQuote[]>(
    () => getCachedStCustomerQuotes() ?? []
  );
  const [stVerifications, setStVerifications] = useState<StVerification[]>(
    () => getCachedStVerifications() ?? []
  );
  const [priceAdjustments, setPriceAdjustments] = useState<StPriceAdjustment[]>(
    () => getCachedStPriceAdjustments() ?? []
  );
  const [priceAdjustmentCategories, setPriceAdjustmentCategories] = useState<
    string[]
  >(() => {
    const cached = getCachedStPriceAdjustmentCategories();
    return cached.length > 0 ? cached : [...ST_PRICE_ADJUSTMENT_CATEGORIES];
  });
  const [companyDepartments, setCompanyDepartments] = useState<
    CompanyDepartment[]
  >(DEFAULT_COMPANY_DEPARTMENTS);
  const [priceAdjustmentRealtimeTick, setPriceAdjustmentRealtimeTick] =
    useState<number>(0);

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    const hasAnyCachedData =
      getCachedStLines() !== null ||
      getCachedStCustomers() !== null ||
      getCachedStProducts('full') !== null ||
      getCachedStProducts('summary') !== null ||
      getCachedStNewProductStatuses('full') !== null ||
      getCachedStChangeRequests() !== null ||
      getCachedStCustomerQuotes() !== null ||
      getCachedStVerifications() !== null ||
      getCachedStPriceAdjustments() !== null;
    return !hasAnyCachedData;
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async (silent: boolean = false) => {
    if (!silent) setIsLoading(true);

    try {
      const snapshot = await fetchAllStWorkData();
      setLines((prev) =>
        haveEntityListsChanged(prev, snapshot.lines, lineStamp)
          ? snapshot.lines
          : prev
      );
      setCustomers((prev) =>
        haveEntityListsChanged(prev, snapshot.customers, customerStamp)
          ? snapshot.customers
          : prev
      );
      setProducts((prev) =>
        haveEntityListsChanged(prev, snapshot.products, productStamp)
          ? snapshot.products
          : prev
      );
      setNewProductStatuses((prev) =>
        haveEntityListsChanged(prev, snapshot.newProductStatuses, statusStamp)
          ? snapshot.newProductStatuses
          : prev
      );
      setChangeRequests((prev) =>
        haveEntityListsChanged(prev, snapshot.changeRequests, changeRequestStamp)
          ? snapshot.changeRequests
          : prev
      );
      setCustomerQuotes((prev) =>
        haveEntityListsChanged(prev, snapshot.customerQuotes, quoteStamp)
          ? snapshot.customerQuotes
          : prev
      );
      setStVerifications((prev) =>
        haveEntityListsChanged(prev, snapshot.stVerifications, verificationStamp)
          ? snapshot.stVerifications
          : prev
      );
      setPriceAdjustments((prev) =>
        haveEntityListsChanged(prev, snapshot.priceAdjustments, adjustmentStamp)
          ? snapshot.priceAdjustments
          : prev
      );
      setPriceAdjustmentCategories((prev) =>
        haveEntityListsChanged(
          prev,
          snapshot.priceAdjustmentCategories,
          stringListStamp
        )
          ? snapshot.priceAdjustmentCategories
          : prev
      );
      setLoadError(null);
    } catch (err) {
      setLoadError(getFriendlyErrorMessage(err));
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, []);

  const refreshLinesAndCustomersSilent = useCallback(async () => {
    try {
      const [freshLines, freshCustomers] = await Promise.all([
        fetchStLines(),
        fetchStCustomers(),
      ]);
      setLines((prev) =>
        haveEntityListsChanged(prev, freshLines, lineStamp) ? freshLines : prev
      );
      setCustomers((prev) =>
        haveEntityListsChanged(prev, freshCustomers, customerStamp)
          ? freshCustomers
          : prev
      );
    } catch {
      // Non-fatal background sync
    }
  }, []);

  const refreshVerificationsSilent = useCallback(async () => {
    try {
      const freshVerifications = await fetchStVerifications();
      setStVerifications((prev) =>
        haveEntityListsChanged(prev, freshVerifications, verificationStamp)
          ? freshVerifications
          : prev
      );
    } catch {
      // Non-fatal background sync
    }
  }, []);

  const refreshPriceAdjustmentsSilent = useCallback(async () => {
    try {
      const rows = await fetchStPriceAdjustments();
      setPriceAdjustments((prev) =>
        haveEntityListsChanged(prev, rows, adjustmentStamp) ? rows : prev
      );
    } catch {
      // Non-fatal background sync
    }
  }, []);

  const refreshAdjustmentCategoriesSilent = useCallback(async () => {
    try {
      const cats = await fetchStPriceAdjustmentCategories();
      setPriceAdjustmentCategories((prev) =>
        haveEntityListsChanged(prev, cats, stringListStamp) ? cats : prev
      );
    } catch {
      // Non-fatal background sync
    }
  }, []);

  useEffect(() => {
    const hasInitialCache =
      getCachedStLines() !== null ||
      getCachedStCustomers() !== null ||
      getCachedStProducts('full') !== null ||
      getCachedStProducts('summary') !== null ||
      getCachedStNewProductStatuses('full') !== null ||
      getCachedStChangeRequests() !== null ||
      getCachedStCustomerQuotes() !== null ||
      getCachedStVerifications() !== null ||
      getCachedStPriceAdjustments() !== null;
    void loadSnapshot(hasInitialCache);
    let active = true;
    void fetchCompanyDepartments().then((list) => {
      if (active) setCompanyDepartments(list);
    });

    const unsubCacheListeners = [
      subscribeStWorkCache<StLine[]>(ST_CACHE_KEYS.LINES, (data) => {
        if (!data) return;
        setLines((prev) =>
          haveEntityListsChanged(prev, data, lineStamp) ? data : prev
        );
      }),
      subscribeStWorkCache<StCustomer[]>(ST_CACHE_KEYS.CUSTOMERS, (data) => {
        if (!data) return;
        setCustomers((prev) =>
          haveEntityListsChanged(prev, data, customerStamp) ? data : prev
        );
      }),
      subscribeStWorkCache<StProduct[]>(ST_CACHE_KEYS.PRODUCTS_FULL, (data) => {
        if (!data) return;
        setProducts((prev) =>
          haveEntityListsChanged(prev, data, productStamp) ? data : prev
        );
      }),
      subscribeStWorkCache<StNewProductStatus[]>(
        ST_CACHE_KEYS.STATUSES_FULL,
        (data) => {
          if (!data) return;
          setNewProductStatuses((prev) =>
            haveEntityListsChanged(prev, data, statusStamp) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<StChangeRequest[]>(
        ST_CACHE_KEYS.CHANGE_REQUESTS_ALL,
        (data) => {
          if (!data) return;
          setChangeRequests((prev) =>
            haveEntityListsChanged(prev, data, changeRequestStamp) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<StCustomerQuote[]>(
        ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL,
        (data) => {
          if (!data) return;
          setCustomerQuotes((prev) =>
            haveEntityListsChanged(prev, data, quoteStamp) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<StVerification[]>(
        ST_CACHE_KEYS.VERIFICATIONS,
        (data) => {
          if (!data) return;
          setStVerifications((prev) =>
            haveEntityListsChanged(prev, data, verificationStamp) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<StPriceAdjustment[]>(
        ST_CACHE_KEYS.PRICE_ADJUSTMENTS_ALL,
        (data) => {
          if (!data) return;
          setPriceAdjustments((prev) =>
            haveEntityListsChanged(prev, data, adjustmentStamp) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<string[]>(
        ST_CACHE_KEYS.PRICE_CATEGORIES,
        (data) => {
          if (!data || data.length === 0) return;
          setPriceAdjustmentCategories((prev) =>
            haveEntityListsChanged(prev, data, stringListStamp) ? data : prev
          );
        }
      ),
    ];

    const unsub = subscribeToSyncDomain(
      ['st_work', 'company_departments'],
      (event) => {
        if (event.domain === 'st_work') {
          const isLineCustomerOnly =
            event.events.length > 0 &&
            event.events.every(
              (ev) => ev.table === 'st_lines' || ev.table === 'st_customers'
            );
          const isVerificationOnly =
            event.events.length > 0 &&
            event.events.every((ev) => ev.table === 'st_verification');
          const isPriceAdjustmentOnly =
            event.events.length > 0 &&
            event.events.every((ev) => ev.table === 'st_price_adjustments');
          const isSettingsOnly =
            event.events.length > 0 &&
            event.events.every((ev) => ev.table === 'app_settings');
          if (isLineCustomerOnly) {
            void refreshLinesAndCustomersSilent();
          } else if (isVerificationOnly) {
            void refreshVerificationsSilent();
          } else if (isPriceAdjustmentOnly) {
            setPriceAdjustmentRealtimeTick((t) => t + 1);
            void refreshPriceAdjustmentsSilent();
          } else if (isSettingsOnly) {
            void refreshAdjustmentCategoriesSilent();
          } else {
            if (
              event.events.some((ev) => ev.table === 'st_price_adjustments')
            ) {
              setPriceAdjustmentRealtimeTick((t) => t + 1);
            }
            void loadSnapshot(true);
          }
        } else if (event.domain === 'company_departments') {
          void fetchCompanyDepartments().then((list) => {
            if (active) setCompanyDepartments(list);
          });
        }
      }
    );

    return () => {
      active = false;
      unsub();
      unsubCacheListeners.forEach((off) => off());
    };
  }, [
    loadSnapshot,
    refreshAdjustmentCategoriesSilent,
    refreshLinesAndCustomersSilent,
    refreshPriceAdjustmentsSilent,
    refreshVerificationsSilent,
  ]);

  const handleSelectTab = useCallback(
    (tab: StWorkSubTab) => {
      if (onSubTabChange) {
        onSubTabChange(tab);
      } else {
        setInternalTab(tab);
      }
    },
    [onSubTabChange]
  );

  const productsWithStatus = useMemo(
    () => mergeProductsWithStatus(products, newProductStatuses),
    [products, newProductStatuses]
  );

  const handleStatusUpdated = useCallback((saved: StNewProductStatus) => {
    setNewProductStatuses((prev) => {
      const exists = prev.some(
        (s) => s.id === saved.id || s.product_id === saved.product_id
      );
      if (!exists) return [saved, ...prev];
      return prev.map((s) =>
        s.id === saved.id || s.product_id === saved.product_id ? saved : s
      );
    });
  }, []);

  const handleLinesAndCustomersSynced = useCallback(
    (payload: { lines?: StLine[]; customers?: StCustomer[] }) => {
      if (payload.lines && payload.lines.length > 0) {
        setLines((prev) => {
          const seen = new Set(prev.map((l) => l.name.trim().toLowerCase()));
          const additions = payload.lines!.filter(
            (l) => !seen.has(l.name.trim().toLowerCase())
          );
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }

      if (payload.customers && payload.customers.length > 0) {
        setCustomers((prev) => {
          const seen = new Set(
            prev.map((c) => c.short_name.trim().toLowerCase())
          );
          const additions = payload.customers!.filter(
            (c) => !seen.has(c.short_name.trim().toLowerCase())
          );
          return additions.length > 0
            ? [...prev, ...additions].sort((a, b) =>
                a.short_name.localeCompare(b.short_name, 'vi')
              )
            : prev;
        });
      }
    },
    []
  );

  const handleProductAndStatusCreated = useCallback(
    (product: StProduct, status: StNewProductStatus) => {
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === product.id);
        return exists
          ? prev.map((p) => (p.id === product.id ? product : p))
          : [product, ...prev];
      });
      handleStatusUpdated(status);
    },
    [handleStatusUpdated]
  );

  const handleProductUpdated = useCallback((updated: StProduct) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  }, []);

  const handleProductsBatchSaved = useCallback(
    (payload: {
      insertedProducts: StProduct[];
      updatedProducts: StProduct[];
      savedStatuses?: StNewProductStatus[];
      createdVerifications?: StVerification[];
    }) => {
      const updatedMap = new Map(
        payload.updatedProducts.map((item) => [item.id, item])
      );
      setProducts((prev) => {
        const nextExisting = prev.map((p) => updatedMap.get(p.id) || p);
        const existingIds = new Set(nextExisting.map((p) => p.id));
        const additions = payload.insertedProducts.filter(
          (p) => p.id && !existingIds.has(p.id)
        );
        return additions.length > 0
          ? [...additions, ...nextExisting]
          : nextExisting;
      });

      if (payload.savedStatuses && payload.savedStatuses.length > 0) {
        setNewProductStatuses((prev) => {
          const savedByProductId = new Map(
            payload.savedStatuses!.map((s) => [s.product_id, s])
          );
          const nextExisting = prev.map(
            (s) => savedByProductId.get(s.product_id) || s
          );
          const seenProductIds = new Set(
            nextExisting.map((s) => s.product_id).filter(Boolean)
          );
          const additions = payload.savedStatuses!.filter(
            (s) => s.product_id && !seenProductIds.has(s.product_id)
          );
          return additions.length > 0
            ? [...additions, ...nextExisting]
            : nextExisting;
        });
      }

      if (
        payload.createdVerifications &&
        payload.createdVerifications.length > 0
      ) {
        setStVerifications((prev) => {
          const seen = new Set(prev.map((v) => v.product_id));
          const additions = payload.createdVerifications!.filter(
            (v) => v.product_id && !seen.has(v.product_id)
          );
          return additions.length > 0 ? [...additions, ...prev] : prev;
        });
      }
    },
    []
  );

  const handleVerificationUpdated = useCallback((saved: StVerification) => {
    setStVerifications((prev) => {
      const exists = prev.some(
        (v) => v.id === saved.id || v.product_id === saved.product_id
      );
      if (!exists) return [saved, ...prev];
      return prev.map((v) =>
        v.id === saved.id || v.product_id === saved.product_id ? saved : v
      );
    });
  }, []);

  const handleVerificationsCreated = useCallback(
    (createdList: StVerification[]) => {
      if (createdList.length === 0) return;
      setStVerifications((prev) => {
        const seen = new Set(prev.map((v) => v.product_id));
        const additions = createdList.filter((v) => !seen.has(v.product_id));
        return additions.length > 0 ? [...additions, ...prev] : prev;
      });
    },
    []
  );

  const handleQuotesCreated = useCallback((createdList: StCustomerQuote[]) => {
    if (createdList.length === 0) return;
    setCustomerQuotes((prev) => {
      const seen = new Set(prev.map((q) => q.id));
      const additions = createdList.filter((q) => !seen.has(q.id));
      return additions.length > 0 ? [...additions, ...prev] : prev;
    });
  }, []);

  const handleQuoteUpdated = useCallback((saved: StCustomerQuote) => {
    setCustomerQuotes((prev) => {
      const exists = prev.some((q) => q.id === saved.id);
      if (!exists) return [saved, ...prev];
      return prev.map((q) => (q.id === saved.id ? saved : q));
    });
  }, []);

  const handleQuoteDeleted = useCallback((deletedId: string) => {
    setCustomerQuotes((prev) => prev.filter((q) => q.id !== deletedId));
  }, []);

  const handleQuotesDeleted = useCallback((deletedIds: string[]) => {
    if (deletedIds.length === 0) return;
    const deletedSet = new Set(deletedIds);
    setCustomerQuotes((prev) => prev.filter((q) => !deletedSet.has(q.id)));
  }, []);

  const handleQuoteBatchSaved = useCallback(
    (result: { updated: StCustomerQuote[]; created: StCustomerQuote[] }) => {
      setCustomerQuotes((prev) => {
        const updatedMap = new Map(result.updated.map((u) => [u.id, u]));
        const nextExisting = prev.map((q) => updatedMap.get(q.id) || q);
        const existingIds = new Set(nextExisting.map((q) => q.id));
        const additions = result.created.filter((c) => !existingIds.has(c.id));
        return additions.length > 0
          ? [...additions, ...nextExisting]
          : nextExisting;
      });
    },
    []
  );

  return (
    <div className="flex-1 h-full min-h-0 flex flex-col bg-slate-50 overflow-hidden">
      {/* Main Sub-Tab Body */}
      <div className="flex-1 min-h-0 flex flex-col p-3 overflow-hidden">

        {loadError && (
          <div className="mb-2.5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadSnapshot(false)}
              className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
            <StOverviewTab
              productsWithStatus={productsWithStatus}
              changeRequests={changeRequests}
              customerQuotes={customerQuotes}
              priceAdjustments={priceAdjustments}
              priceAdjustmentCategories={priceAdjustmentCategories}
              companyDepartments={companyDepartments}
              groups={groups}
              isLoading={isLoading}
              onNavigateTab={handleSelectTab}
            />
          </div>
        )}

        {activeTab === 'products_catalog' && (
          <StProductCatalogTab
            lines={lines}
            customers={customers}
            products={products}
            priceAdjustmentCategories={priceAdjustmentCategories}
            isLoading={isLoading}
            onLinesAndCustomersSynced={handleLinesAndCustomersSynced}
            onProductsBatchSaved={handleProductsBatchSaved}
            onCategoriesChanged={setPriceAdjustmentCategories}
            onRefresh={() => loadSnapshot(true)}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'price_adjustments' && (
          <StPriceAdjustmentsTab
            products={products}
            newProductStatuses={newProductStatuses}
            initialPriceAdjustments={priceAdjustments}
            categories={priceAdjustmentCategories}
            isCatalogLoading={isLoading}
            currentUserName={
              currentUser?.fullName || currentUser?.username || null
            }
            realtimeTick={priceAdjustmentRealtimeTick}
            onAdjustmentsChanged={setPriceAdjustments}
            onCategoriesChanged={setPriceAdjustmentCategories}
            onNavigateToCatalog={() => handleSelectTab('products_catalog')}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'new_products' && (
          <StNewProductsTab
            lines={lines}
            customers={customers}
            products={products}
            productsWithStatus={productsWithStatus}
            verifications={stVerifications}
            isLoading={isLoading}
            quickActionSeq={
              quickAction?.type === 'new_product' ? quickAction.seq : 0
            }
            onStatusUpdated={handleStatusUpdated}
            onProductAndStatusCreated={handleProductAndStatusCreated}
            onProductUpdated={handleProductUpdated}
            onVerificationUpdated={handleVerificationUpdated}
            onVerificationsCreated={handleVerificationsCreated}
            onLinesAndCustomersSynced={handleLinesAndCustomersSynced}
            onRefresh={() => loadSnapshot(true)}
            onNavigateToCatalog={() => handleSelectTab('products_catalog')}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'change_requests' && (
          <StChangeRequestsTab
            changeRequests={changeRequests}
            products={products}
            companyDepartments={companyDepartments}
            groups={groups}
            isLoading={isLoading}
            quickActionSeq={
              quickAction?.type === 'change_request' ? quickAction.seq : 0
            }
            onRefresh={() => loadSnapshot(true)}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'customer_quotes' && (
          <StCustomerQuotesTab
            customerQuotes={customerQuotes}
            customers={customers}
            companyDepartments={companyDepartments}
            employees={employees}
            currentUser={currentUser}
            isLoading={isLoading}
            onRefresh={() => loadSnapshot(true)}
            onQuotesCreated={handleQuotesCreated}
            onQuoteUpdated={handleQuoteUpdated}
            onBatchSaved={handleQuoteBatchSaved}
            onQuoteDeleted={handleQuoteDeleted}
            onQuotesDeleted={handleQuotesDeleted}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'reports' && (
          <StReportTab
            productsWithStatus={productsWithStatus}
            changeRequests={changeRequests}
            customerQuotes={customerQuotes}
            priceAdjustments={priceAdjustments}
            priceAdjustmentCategories={priceAdjustmentCategories}
            onShowToast={onShowToast}
          />
        )}
      </div>
    </div>
  );
};
