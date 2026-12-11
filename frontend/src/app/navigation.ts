import { I } from '../components/ui/icons'
import type { NavGroup, Screen } from './types'

// Grouped by the job each role does; ids are unchanged so every screen and workflow stays
// where it was. Labels use the team's own words rather than the old sheet names.
export const NAV: NavGroup[] = [
  {
    label: 'Today',
    items: [
      { id: 'dashboard', label: 'Overview', icon: I.dashboard, roles: ['admin', 'sales_manager'] },
      { id: 'outreach-dashboard', label: 'Outreach progress', icon: I.target, roles: ['admin', 'sales_manager'] },
      { id: 'inquiry-dashboard', label: 'Inquiry board', icon: I.board, roles: ['admin', 'sales_manager', 'procurement'] },
      { id: 'daily-tasks', label: 'Daily log', icon: I.tasks, roles: ['admin', 'sales_manager'] },
    ],
  },
  {
    label: 'Sales',
    items: [
      { id: 'prospects', label: 'Prospects', icon: I.prospect, roles: ['admin', 'sales_manager'] },
      { id: 'warm-leads', label: 'Warm leads', icon: I.lead, roles: ['admin', 'sales_manager'] },
      { id: 'inquiries', label: 'Inquiries', icon: I.inquiry, roles: ['admin', 'sales_manager'] },
      { id: 'quotations', label: 'Quotations', icon: I.quote, roles: ['admin', 'sales_manager'] },
      { id: 'sales-tracker', label: 'Sales', icon: I.sales, roles: ['admin', 'sales_manager'] },
      // Contracts are raised against Won sales and still feed Pickup Tracking and stock
      // allocation, so they stay -- with Sales, now that Masterpay replaces them in Operations.
      { id: 'contracts', label: 'Contracts', icon: I.contract, roles: ['admin', 'sales_manager'] },
      { id: 'active-clients', label: 'Active clients', icon: I.customer, roles: ['admin', 'sales_manager'] },
      { id: 'contact-outreach', label: 'Outreach', icon: I.outreach, roles: ['admin', 'sales_manager'] },
    ],
  },
  {
    label: 'Procurement',
    items: [
      { id: 'inquiry-validation', label: 'Validation queue', icon: I.check, roles: ['admin', 'procurement'] },
      { id: 'inventory-management', label: 'Stock', icon: I.stock, roles: ['admin', 'operations', 'procurement', 'sales_manager'] },
      { id: 'container-catalog', label: 'Container catalog', icon: I.container, roles: ['admin', 'operations', 'procurement', 'sales_manager'] },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'pickups', label: 'Pickups', icon: I.pickup, roles: ['admin', 'operations', 'sales_manager'] },
      { id: 'masterpay', label: 'Masterpay', icon: I.profit, roles: ['admin', 'operations'] },
      { id: 'customers', label: 'Customer accounts', icon: I.building, roles: ['admin', 'operations', 'sales_manager'] },
    ],
  },
  {
    label: 'Lists',
    items: [
      { id: 'companies', label: 'Companies', icon: I.building, roles: ['admin', 'sales_manager'] },
      { id: 'contacts', label: 'Contacts', icon: I.customer, roles: ['admin', 'sales_manager'] },
      { id: 'removed', label: 'Opt-outs', icon: I.removed, roles: ['admin', 'sales_manager'] },
      { id: 'deliverability', label: 'Deliverability', icon: I.deliverabil, roles: ['admin', 'sales_manager'] },
    ],
  },
  {
    label: 'Reports',
    items: [
      // A leaderboard comparing salespeople is management's view. Admin only, matching
      // the Executive Overview, which no longer shows that card to anyone else.
      { id: 'pic-performance', label: 'PIC performance', icon: I.analytics, roles: ['admin'] },
      { id: 'best-clients', label: 'Best clients', icon: I.flag, roles: ['admin', 'sales_manager'] },
      { id: 'profit-analytics', label: 'Profit', icon: I.profit, roles: ['admin', 'sales_manager'] },
      { id: 'inquiry-funnel', label: 'Inquiry funnel', icon: I.filter, roles: ['admin', 'sales_manager'] },
      { id: 'state-analytics', label: 'State / province', icon: I.map, roles: ['admin', 'sales_manager'] },
      { id: 'monthly-report', label: 'Monthly report', icon: I.calendar, roles: ['admin', 'sales_manager'] },
    ],
  },
  {
    label: 'Settings',
    items: [
      { id: 'service-territories', label: 'Territories', icon: I.map, roles: ['admin'] },
      { id: 'daily-targets', label: 'Daily targets', icon: I.sliders, roles: ['admin'] },
      { id: 'system-settings', label: 'System settings', icon: I.config, roles: ['admin'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'user-management', label: 'Users', icon: I.key, roles: ['admin'] },
    ],
  },
]

/** The sidebar group a screen sits in, for the top bar's breadcrumb. */
export const groupOf = (screen: Screen) => NAV.find(g => g.items.some(i => i.id === screen))?.label

export const SCREEN_LABELS: Record<Screen, string> = {
  'dashboard': 'Overview',
  'outreach-dashboard': 'Outreach progress',
  'inquiry-dashboard': 'Inquiry board',
  'prospects': 'Prospect clients',
  'warm-leads': 'Warm leads',
  'inquiries': 'Inquiries',
  'quotations': 'Quotations',
  'sales-tracker': 'Sales',
  'active-clients': 'Active clients',
  'customers': 'Customer accounts',
  'contact-outreach': 'Outreach',
  'contracts': 'Contracts',
  'pickups': 'Pickups',
  'masterpay': 'Masterpay',
  'daily-tasks': 'Daily log',
  'removed': 'Opt-outs',
  'deliverability': 'Deliverability',
  'companies': 'Companies',
  'contacts': 'Contacts',
  'container-catalog': 'Container catalog',
  'pic-performance': 'PIC performance',
  'best-clients': 'Best clients',
  'profit-analytics': 'Profit',
  'inquiry-funnel': 'Inquiry funnel',
  'state-analytics': 'State / province',
  'monthly-report': 'Monthly report',
  'service-territories': 'Territories',
  'daily-targets': 'Daily targets',
  'system-settings': 'System settings',
  'profile-settings': 'Account settings',
  'user-management': 'Users',
  'inquiry-validation': 'Validation queue',
  'inventory-management': 'Stock',
}

