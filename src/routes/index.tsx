import { createBrowserRouter, Navigate } from 'react-router-dom'

import { SettingsPage } from '@/pages/admin/settings/SettingsPage'
import { AdminAuditLogPage } from '@/pages/admin/AuditLogPage'
import { AdminDashboardPage } from '@/pages/admin/DashboardPage'
import { AdminNewRequestPage } from '@/pages/admin/NewRequestPage'
import { AdminOrdersPage } from '@/pages/admin/OrdersPage'
import { WebsiteOrderDetailPage } from '@/pages/shared/WebsiteOrderDetailPage'
import { AdminProductDetailPage } from '@/pages/admin/ProductDetailPage'
import { AdminProjectDetailPage } from '@/pages/admin/ProjectDetailPage'
import { AdminProductsPage } from '@/pages/admin/ProductsPage'
import { AdminRequestDetailPage } from '@/pages/admin/RequestDetailPage'
import { AdminProjectsPage } from '@/pages/admin/ProjectsPage'
import { AdminRequestsPage } from '@/pages/admin/RequestsPage'
import { AdminUserDetailPage } from '@/pages/admin/UserDetailPage'
import { AdminUsersPage } from '@/pages/admin/UsersPage'
import { EmployeeDashboardPage } from '@/pages/employee/DashboardPage'
import { EmployeeOrdersPage } from '@/pages/employee/OrdersPage'
import { EmployeeNewRequestPage } from '@/pages/employee/NewRequestPage'
import { EmployeeProductDetailPage } from '@/pages/employee/ProductDetailPage'
import { EmployeeProjectDetailPage } from '@/pages/employee/ProjectDetailPage'
import { EmployeeProjectsPage } from '@/pages/employee/ProjectsPage'
import { EmployeeRequestDetailPage } from '@/pages/employee/RequestDetailPage'
import { AccountantProjectDetailPage } from '@/pages/accountant/ProjectDetailPage'
import { AccountantProjectsPage } from '@/pages/accountant/ProjectsPage'
import { EmployeeRequestsPage } from '@/pages/employee/RequestsPage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { RouteErrorFallback } from '@/components/shared/RouteErrorFallback'
import { StoreKeeperDashboardPage } from '@/pages/store-keeper/DashboardPage'
import { StoreKeeperInventoryPage } from '@/pages/store-keeper/InventoryPage'
import { StoreKeeperOrdersPage } from '@/pages/store-keeper/OrdersPage'
import { StoreKeeperProductDetailPage } from '@/pages/store-keeper/ProductDetailPage'
import { StoreKeeperProjectDetailPage } from '@/pages/store-keeper/ProjectDetailPage'
import { StoreKeeperProjectsPage } from '@/pages/store-keeper/ProjectsPage'
import { StoreKeeperRequestDetailPage } from '@/pages/store-keeper/RequestDetailPage'
import { StoreKeeperRequestsPage } from '@/pages/store-keeper/RequestsPage'

import { AppShellErrorBoundaryRoute, LazyInventoryGridRoute, LazyInventoryImportRoute } from './LazyRoutes'
import { ProtectedRoute } from './ProtectedRoute'
import { AccountsChartOfAccountsPage } from '@/pages/accounts/ChartOfAccountsPage'
import { AccountsGeneralLedgerPage } from '@/pages/accounts/GeneralLedgerPage'
import { AccountsInvoiceDetailPage } from '@/pages/accounts/InvoiceDetailPage'
import { AccountsInvoicesPage } from '@/pages/accounts/InvoicesPage'
import { AccountsJournalPage } from '@/pages/accounts/JournalPage'
import { AccountsOverviewPage } from '@/pages/accounts/AccountsOverviewPage'
import { AccountsLayout } from '@/pages/accounts/AccountsLayout'
import { AccountsPaymentsPage } from '@/pages/accounts/PaymentsPage'
import { AccountsReportsPage } from '@/pages/accounts/ReportsPage'

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
    errorElement: <RouteErrorFallback />,
  },
  {
    element: <ProtectedRoute allowRoles={['ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT']} />,
    errorElement: <RouteErrorFallback />,
    children: [
      {
        element: <AppShellErrorBoundaryRoute />,
        errorElement: <RouteErrorFallback />,
        children: [
          {
            // Accounts workspace: full access for ADMIN/ACCOUNTANT; the API remains the source of truth.
            element: <ProtectedRoute allowRoles={['ADMIN', 'ACCOUNTANT']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              {
                element: <AccountsLayout />,
                children: [
                  { path: '/accounts', element: <AccountsOverviewPage /> },
                  { path: '/accounts/chart', element: <AccountsChartOfAccountsPage /> },
                  { path: '/accounts/journal', element: <AccountsJournalPage /> },
                  { path: '/accounts/journal/:id', element: <AccountsJournalPage /> },
                  { path: '/accounts/ledger', element: <AccountsGeneralLedgerPage /> },
                  { path: '/accounts/invoices', element: <AccountsInvoicesPage /> },
                  { path: '/accounts/invoices/:id', element: <AccountsInvoiceDetailPage /> },
                  { path: '/accounts/payments', element: <AccountsPaymentsPage /> },
                  { path: '/accounts/reports', element: <AccountsReportsPage /> },
                ],
              },
            ],
          },
          {
            element: <ProtectedRoute allowRoles={['ADMIN']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              { path: '/admin/dashboard', element: <AdminDashboardPage /> },
              { path: '/admin/users', element: <AdminUsersPage /> },
              { path: '/admin/users/:id', element: <AdminUserDetailPage /> },
              { path: '/admin/products', element: <AdminProductsPage /> },
              { path: '/admin/inventory-grid', element: <LazyInventoryGridRoute /> },
              { path: '/admin/inventory-import', element: <LazyInventoryImportRoute /> },
              { path: '/admin/products/:id', element: <AdminProductDetailPage /> },
              { path: '/admin/projects', element: <AdminProjectsPage /> },
              { path: '/admin/projects/:id', element: <AdminProjectDetailPage /> },
              { path: '/admin/requests/new', element: <AdminNewRequestPage /> },
              { path: '/admin/requests', element: <AdminRequestsPage /> },
              { path: '/admin/requests/:id', element: <AdminRequestDetailPage /> },
              { path: '/admin/orders', element: <AdminOrdersPage /> },
              { path: '/admin/orders/:id', element: <WebsiteOrderDetailPage /> },
              { path: '/admin/audit', element: <AdminAuditLogPage /> },
            ],
          },
          {
            // Settings are SUPER_ADMIN only; ADMIN keeps ordinary admin rights without them.
            element: <ProtectedRoute allowRoles={['SUPER_ADMIN']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              { path: '/admin/settings', element: <Navigate to="/admin/settings/general" replace /> },
              { path: '/admin/settings/:section', element: <SettingsPage /> },
            ],
          },
          {
            element: <ProtectedRoute allowRoles={['STORE_KEEPER']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              { path: '/store-keeper/dashboard', element: <StoreKeeperDashboardPage /> },
              { path: '/store-keeper/requests', element: <StoreKeeperRequestsPage /> },
              { path: '/store-keeper/requests/:id', element: <StoreKeeperRequestDetailPage /> },
              { path: '/store-keeper/projects', element: <StoreKeeperProjectsPage /> },
              { path: '/store-keeper/projects/:id', element: <StoreKeeperProjectDetailPage /> },
              { path: '/store-keeper/inventory', element: <StoreKeeperInventoryPage /> },
              { path: '/store-keeper/inventory-grid', element: <LazyInventoryGridRoute /> },
              { path: '/store-keeper/products/:id', element: <StoreKeeperProductDetailPage /> },
              { path: '/store-keeper/inventory/:id', element: <StoreKeeperProductDetailPage /> },
              { path: '/store-keeper/orders', element: <StoreKeeperOrdersPage /> },
              { path: '/store-keeper/orders/:id', element: <WebsiteOrderDetailPage /> },
            ],
          },
          {
            element: <ProtectedRoute allowRoles={['EMPLOYEE']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              { path: '/employee/dashboard', element: <EmployeeDashboardPage /> },
              { path: '/employee/projects', element: <EmployeeProjectsPage /> },
              { path: '/employee/projects/:id', element: <EmployeeProjectDetailPage /> },
              { path: '/employee/requests/new', element: <EmployeeNewRequestPage /> },
              { path: '/employee/products/:id', element: <EmployeeProductDetailPage /> },
              { path: '/employee/requests', element: <EmployeeRequestsPage /> },
              { path: '/employee/requests/:id', element: <EmployeeRequestDetailPage /> },
              { path: '/employee/orders', element: <EmployeeOrdersPage /> },
            ],
          },
          {
            // Read-only project workspace for ACCOUNTANT; the API enforces the boundaries.
            element: <ProtectedRoute allowRoles={['ACCOUNTANT']} />,
            errorElement: <RouteErrorFallback />,
            children: [
              { path: '/accountant/projects', element: <AccountantProjectsPage /> },
              { path: '/accountant/projects/:id', element: <AccountantProjectDetailPage /> },
            ],
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/login" replace />,
  },
])
