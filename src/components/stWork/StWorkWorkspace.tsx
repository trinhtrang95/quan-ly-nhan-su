import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  LayoutGrid,
  Package,
  PackageCheck,
} from 'lucide-react';
import { CompanyDepartment, DepartmentGroup } from '../../types/hr';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  applyRealtimeStRow,
  mergeProductsWithStatus,
  normalizeStChangeRequestRow,
  normalizeStCustomerQuoteRow,
  normalizeStCustomerRow,
  normalizeStLineRow,
  normalizeStNewProductStatusRow,
  normalizeStProductRow,
  StChangeRequest,
  StCustomer,
  StCustomerQuote,
  StLine,
  StNewProductStatus,
  StProduct,
  StWorkSubTab,
} from '../../utils/stWorkLogic';
import {
  DEFAULT_COMPANY_DEPARTMENTS,
  fetchAllStWorkData,
  fetchCompanyDepartments,
  subscribeToCompanyDepartmentsRealtime,
  subscribeToStWorkRealtime,
} from '../../services/stWorkService';
import { StChangeRequestsTab } from './StChangeRequestsTab';
import { StCustomerQuotesTab } from './StCustomerQuotesTab';
import { StNewProductsTab } from './StNewProductsTab';
import { StOverviewTab } from './StOverviewTab';
import { StProductCatalogTab } from './StProductCatalogTab';
import { StReportTab } from './StReportTab';
import {
  ViewModeSwitcherBar,
  ViewModeSwitcherItem,
} from '../common/ViewModeSwitcherBar';

export interface StWorkQuickActionRequest {
  type: 'new_product' | 'change_request';
  seq: number;
}

export interface StWorkWorkspaceProps {
  groups: DepartmentGroup[];
  activeSubTab?: StWorkSubTab;
  onSubTabChange?: (tab: StWorkSubTab) => void;
  quickAction?: StWorkQuickActionRequest | null;
  onShowToast?: (message: string) => void;
}

export const StWorkWorkspace: React.FC<StWorkWorkspaceProps> = ({
  groups,
  activeSubTab,
  onSubTabChange,
  quickAction = null,
  onShowToast,
}) => {
  const [internalTab, setInternalTab] = useState<StWorkSubTab>('overview');
  const activeTab = activeSubTab ?? internalTab;

  const [lines, setLines] = useState<StLine[]>([]);
  const [customers, setCustomers] = useState<StCustomer[]>([]);
  const [products, setProducts] = useState<StProduct[]>([]);
  const [newProductStatuses, setNewProductStatuses] = useState<
    StNewProductStatus[]
  >([]);
  const [changeRequests, setChangeRequests] = useState<StChangeRequest[]>([]);
  const [customerQuotes, setCustomerQuotes] = useState<StCustomerQuote[]>([]);
  const [companyDepartments, setCompanyDepartments] = useState<
    CompanyDepartment[]
  >(DEFAULT_COMPANY_DEPARTMENTS);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const loadSnapshot = useCallback(async (silent: boolean = false) => {
    if (!silent) setIsLoading(true);

    try {
      const snapshot = await fetchAllStWorkData();
      setLines(snapshot.lines);
      setCustomers(snapshot.customers);
      setProducts(snapshot.products);
      setNewProductStatuses(snapshot.newProductStatuses);
      setChangeRequests(snapshot.changeRequests);
      setCustomerQuotes(snapshot.customerQuotes);
      setLoadError(null);
    } catch (err) {
      setLoadError(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot(false);
    let active = true;
    void fetchCompanyDepartments().then((list) => {
      if (active) setCompanyDepartments(list);
    });
    const unsubDepts = subscribeToCompanyDepartmentsRealtime((latest) => {
      if (active) setCompanyDepartments(latest);
    });
    return () => {
      active = false;
      unsubDepts();
    };
  }, [loadSnapshot]);

  // Realtime sync across all 6 ST tables (zero localStorage)
  useEffect(() => {
    const unsubscribe = subscribeToStWorkRealtime((table, event) => {
      switch (table) {
        case 'st_lines':
          setLines((prev) =>
            applyRealtimeStRow(
              prev,
              event,
              normalizeStLineRow,
              (a, b) => a.sort_order - b.sort_order
            )
          );
          break;
        case 'st_customers':
          setCustomers((prev) =>
            applyRealtimeStRow(
              prev,
              event,
              normalizeStCustomerRow,
              (a, b) => a.short_name.localeCompare(b.short_name)
            )
          );
          break;
        case 'st_products':
          setProducts((prev) =>
            applyRealtimeStRow(prev, event, normalizeStProductRow, (a, b) =>
              b.created_at.localeCompare(a.created_at)
            )
          );
          break;
        case 'st_new_product_status':
          setNewProductStatuses((prev) =>
            applyRealtimeStRow(prev, event, normalizeStNewProductStatusRow)
          );
          break;
        case 'st_change_requests':
          setChangeRequests((prev) =>
            applyRealtimeStRow(
              prev,
              event,
              normalizeStChangeRequestRow,
              (a, b) => b.received_at.localeCompare(a.received_at)
            )
          );
          break;
        case 'st_customer_quotes':
          setCustomerQuotes((prev) =>
            applyRealtimeStRow(prev, event, normalizeStCustomerQuoteRow)
          );
          break;
      }

      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        void loadSnapshot(true);
      }, 650);
    });

    return () => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      unsubscribe();
    };
  }, [loadSnapshot]);

  const handleSelectTab = useCallback(
    (tab: StWorkSubTab) => {
      if (onSubTabChange) {
        onSubTabChange(tab);
      } else {
        setInternalTab(tab);
      }
      void loadSnapshot(true);
    },
    [onSubTabChange, loadSnapshot]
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

  const stTabs: ViewModeSwitcherItem<StWorkSubTab>[] = useMemo(
    () => [
      {
        id: 'overview',
        label: 'Tổng quan ST',
        icon: <LayoutGrid className="w-3.5 h-3.5" />,
        testId: 'st-subtab-overview',
      },
      {
        id: 'products_catalog',
        label: 'Danh mục sản phẩm',
        icon: <Package className="w-3.5 h-3.5" />,
        count: products.length,
        testId: 'st-subtab-products-catalog',
      },
      {
        id: 'new_products',
        label: 'Đơn giá mới',
        icon: <PackageCheck className="w-3.5 h-3.5" />,
        count: productsWithStatus.length,
        testId: 'st-subtab-new-products',
      },
      {
        id: 'change_requests',
        label: 'Phiếu yêu cầu',
        icon: <ClipboardList className="w-3.5 h-3.5" />,
        count: changeRequests.length,
        testId: 'st-subtab-change-requests',
      },
      {
        id: 'customer_quotes',
        label: 'Báo giá khách hàng',
        icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
        count: customerQuotes.length,
        testId: 'st-subtab-customer-quotes',
      },
      {
        id: 'reports',
        label: 'Báo cáo ST',
        icon: <BarChart3 className="w-3.5 h-3.5" />,
        testId: 'st-subtab-reports',
      },
    ],
    [products.length, productsWithStatus.length, changeRequests.length, customerQuotes.length]
  );

  return (
    <div className="flex-1 h-full min-h-0 flex flex-col bg-slate-50 overflow-hidden">
      {/* Main Sub-Tab Body */}
      <div className="flex-1 min-h-0 flex flex-col p-3 overflow-hidden">
        <ViewModeSwitcherBar
          items={stTabs}
          activeId={activeTab}
          onChange={handleSelectTab}
          ariaLabel="Phân hệ Quản lý công việc ST"
          dataTestId="st-work-subtabs-bar"
        />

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
            isLoading={isLoading}
            onRefresh={() => loadSnapshot(true)}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === 'new_products' && (
          <StNewProductsTab
            lines={lines}
            customers={customers}
            productsWithStatus={productsWithStatus}
            isLoading={isLoading}
            quickActionSeq={
              quickAction?.type === 'new_product' ? quickAction.seq : 0
            }
            onStatusUpdated={handleStatusUpdated}
            onProductAndStatusCreated={handleProductAndStatusCreated}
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
            products={products}
            isLoading={isLoading}
            onRefresh={() => loadSnapshot(true)}
          />
        )}

        {activeTab === 'reports' && (
          <StReportTab
            productsWithStatus={productsWithStatus}
            changeRequests={changeRequests}
            customerQuotes={customerQuotes}
            onShowToast={onShowToast}
          />
        )}
      </div>
    </div>
  );
};
