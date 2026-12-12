import {
  Bell,
  BookOpen,
  Boxes,
  ClipboardList,
  FolderKanban,
  Home,
  Landmark,
  Package,
  PlusCircle,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react'

import type { LucideIcon } from 'lucide-react'

import type { UserRole } from '@/types/auth'

export interface NavItem {
  label: string
  path: string
  icon: LucideIcon
  inactivePaths?: string[]
}

export const NAV_ITEMS: Record<UserRole, NavItem[]> = {
  // Super admins use the admin workspace and add the security monitor there.
  SUPER_ADMIN: [
    { label: 'Dashboard', path: '/admin/dashboard', icon: Home },
    { label: 'Users', path: '/admin/users', icon: Users },
    { label: 'Products', path: '/admin/products', icon: Package },
    { label: 'Inventory Grid', path: '/admin/inventory-grid', icon: Boxes },
    { label: 'Projects', path: '/admin/projects', icon: FolderKanban },
    { label: 'New Request', path: '/admin/requests/new', icon: PlusCircle },
    { label: 'Requests', path: '/admin/requests', icon: ClipboardList, inactivePaths: ['/admin/requests/new'] },
    { label: 'Orders', path: '/admin/orders', icon: Receipt },
    { label: 'Accounts', path: '/accounts', icon: Landmark },
    { label: 'Audit Log', path: '/admin/audit', icon: ShieldCheck },
  ],
  ADMIN: [
    { label: 'Dashboard', path: '/admin/dashboard', icon: Home },
    { label: 'Users', path: '/admin/users', icon: Users },
    { label: 'Products', path: '/admin/products', icon: Package },
    { label: 'Inventory Grid', path: '/admin/inventory-grid', icon: Boxes },
    { label: 'Projects', path: '/admin/projects', icon: FolderKanban },
    { label: 'New Request', path: '/admin/requests/new', icon: PlusCircle },
    { label: 'Requests', path: '/admin/requests', icon: ClipboardList, inactivePaths: ['/admin/requests/new'] },
    { label: 'Orders', path: '/admin/orders', icon: Receipt },
    { label: 'Accounts', path: '/accounts', icon: Landmark },
    { label: 'Audit Log', path: '/admin/audit', icon: ShieldCheck },
  ],
  STORE_KEEPER: [
    { label: 'Dashboard', path: '/store-keeper/dashboard', icon: Home },
    { label: 'Projects', path: '/store-keeper/projects', icon: FolderKanban },
    { label: 'Requests', path: '/store-keeper/requests', icon: ClipboardList },
    { label: 'Products', path: '/store-keeper/inventory', icon: Package },
    { label: 'Inventory Grid', path: '/store-keeper/inventory-grid', icon: Boxes },
    { label: 'Orders', path: '/store-keeper/orders', icon: Receipt },
  ],
  EMPLOYEE: [
    { label: 'Dashboard', path: '/employee/dashboard', icon: Home },
    { label: 'Projects', path: '/employee/projects', icon: FolderKanban },
    { label: 'New Request', path: '/employee/requests/new', icon: PlusCircle },
    { label: 'My Requests', path: '/employee/requests', icon: ClipboardList, inactivePaths: ['/employee/requests/new'] },
    { label: 'Orders', path: '/employee/orders', icon: Receipt },
  ],
  ACCOUNTANT: [
    { label: 'Projects', path: '/accountant/projects', icon: FolderKanban },
    { label: 'Accounts', path: '/accounts', icon: Landmark },
    { label: 'Chart of Accounts', path: '/accounts/chart', icon: BookOpen },
    { label: 'Journal', path: '/accounts/journal', icon: ClipboardList },
    { label: 'Ledger', path: '/accounts/ledger', icon: BookOpen },
    { label: 'Invoices', path: '/accounts/invoices', icon: Receipt },
    { label: 'Payments', path: '/accounts/payments', icon: Wallet },
    { label: 'Reports', path: '/accounts/reports', icon: Landmark },
  ],
}

export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PENDING: { bg: 'bg-pending-bg', text: 'text-pending-text' },
  APPROVED: { bg: 'bg-approved-bg', text: 'text-approved-text' },
  REJECTED: { bg: 'bg-rejected-bg', text: 'text-rejected-text' },
  COMPLETED: { bg: 'bg-completed-bg', text: 'text-completed-text' },
  PICKED_UP: { bg: 'bg-picked-up-bg', text: 'text-picked-up-text' },
  PROCESSING: { bg: 'bg-processing-bg', text: 'text-processing-text' },
  SHIPPED: { bg: 'bg-shipped-bg', text: 'text-shipped-text' },
  CANCELED: { bg: 'bg-cancelled-bg', text: 'text-cancelled-text' },
  CANCELLED: { bg: 'bg-rejected-bg', text: 'text-cancelled-text' },
  // Accounts module statuses
  DRAFT: { bg: 'bg-pending-bg', text: 'text-pending-text' },
  ISSUED: { bg: 'bg-processing-bg', text: 'text-processing-text' },
  PARTIALLY_PAID: { bg: 'bg-picked-up-bg', text: 'text-picked-up-text' },
  PAID: { bg: 'bg-approved-bg', text: 'text-approved-text' },
  OVERDUE: { bg: 'bg-pending-bg', text: 'text-pending-text' },
  VOID: { bg: 'bg-cancelled-bg', text: 'text-cancelled-text' },
  REVERSED: { bg: 'bg-rejected-bg', text: 'text-rejected-text' },
}

export const EVENT_ICON = {
  'new-request': Bell,
  'stock-updated': Boxes,
  'request-status-changed': ClipboardList,
  'website-order-created': ShoppingBag,
} as const
