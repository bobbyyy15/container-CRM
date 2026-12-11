import { useState, useCallback, useEffect, Suspense, lazy } from 'react'
import { api } from '../lib/api'
import { ToastHost, ConfirmHost } from '../lib/notify'
import Sidebar from '../components/layout/Sidebar'
import TopBar from '../components/layout/TopBar'
import { PageSkeleton } from '../components/ui/SkeletonLoader'
import type { Screen, NavIntent } from './types'
import { pathFor, screenFromPath, titleFor } from './route'
import { supabase } from '../config/supabase'
import { adoptAccountTheme, setThemePref, useIsDark } from '../lib/theme'
import { adoptAccountCurrency } from '../lib/money'
import { loadMyProfile } from '../lib/myProfile'
import { saveAccountPref } from '../lib/accountPrefs'

// Every screen is its own file, downloaded the first time it's opened (the Suspense
// skeleton below covers the wait). Shortly after the workspace loads, the rest are
// fetched in the background so moving between screens stays instant.
const SCREEN_LOADERS = {
  Dashboard: () => import('../features/dashboard/Dashboard'),
  OutreachDashboard: () => import('../features/outreach/OutreachDashboard'),
  InquiryDashboard: () => import('../features/inquiries/InquiryDashboard'),
  ProspectSheet: () => import('../features/prospects/ProspectSheet'),
  InquiryList: () => import('../features/inquiries/InquiryList'),
  QuotationList: () => import('../features/quotations/QuotationList'),
  SalesTracker: () => import('../features/sales/SalesTracker'),
  CustomerAccounts: () => import('../features/customers/CustomerAccounts'),
  ActiveClientsDashboard: () => import('../features/customers/ActiveClientsDashboard'),
  ContactOutreach: () => import('../features/outreach/ContactOutreach'),
  DailyTasks: () => import('../features/outreach/DailyTasks'),
  RemovedSheet: () => import('../features/outreach/RemovedSheet'),
  CompanyDirectory: () => import('../features/directory/CompanyDirectory'),
  ContactDirectory: () => import('../features/directory/ContactDirectory'),
  Deliverability: () => import('../features/outreach/Deliverability'),
  Contracts: () => import('../features/contracts/Contracts'),
  Pickups: () => import('../features/pickups/Pickups'),
  Masterpay: () => import('../features/masterpay/Masterpay'),
  ContainerCatalog: () => import('../features/catalog/ContainerCatalog'),
  PICPerformance: () => import('../features/analytics/PICPerformance'),
  ProfitAnalytics: () => import('../features/analytics/ProfitAnalytics'),
  BestClients: () => import('../features/analytics/BestClients'),
  StateAnalytics: () => import('../features/analytics/StateAnalytics'),
  InquiryFunnel: () => import('../features/analytics/InquiryFunnel'),
  InquiryValidation: () => import('../features/procurement/InquiryValidation'),
  InventoryManagement: () => import('../features/inventory/InventoryManagement'),
  MonthlyReport: () => import('../features/reports/MonthlyReport'),
  DailyTargets: () => import('../features/targets/DailyTargets'),
  ServiceTerritories: () => import('../features/territories/ServiceTerritories'),
  SystemSettings: () => import('../features/settings/SystemSettings'),
} as const

const Dashboard = lazy(SCREEN_LOADERS.Dashboard)
const OutreachDashboard = lazy(SCREEN_LOADERS.OutreachDashboard)
const InquiryDashboard = lazy(SCREEN_LOADERS.InquiryDashboard)
const ProspectSheet = lazy(SCREEN_LOADERS.ProspectSheet)
const InquiryList = lazy(SCREEN_LOADERS.InquiryList)
const QuotationList = lazy(SCREEN_LOADERS.QuotationList)
const SalesTracker = lazy(SCREEN_LOADERS.SalesTracker)
const CustomerAccounts = lazy(SCREEN_LOADERS.CustomerAccounts)
const ActiveClientsDashboard = lazy(SCREEN_LOADERS.ActiveClientsDashboard)
const ContactOutreach = lazy(SCREEN_LOADERS.ContactOutreach)
const DailyTasks = lazy(SCREEN_LOADERS.DailyTasks)
const RemovedSheet = lazy(SCREEN_LOADERS.RemovedSheet)
const CompanyDirectory = lazy(SCREEN_LOADERS.CompanyDirectory)
const ContactDirectory = lazy(SCREEN_LOADERS.ContactDirectory)
const Deliverability = lazy(SCREEN_LOADERS.Deliverability)
const Contracts = lazy(SCREEN_LOADERS.Contracts)
const Pickups = lazy(SCREEN_LOADERS.Pickups)
const Masterpay = lazy(SCREEN_LOADERS.Masterpay)
const ContainerCatalog = lazy(SCREEN_LOADERS.ContainerCatalog)
const PICPerformance = lazy(SCREEN_LOADERS.PICPerformance)
const ProfitAnalytics = lazy(SCREEN_LOADERS.ProfitAnalytics)
const BestClients = lazy(SCREEN_LOADERS.BestClients)
const StateAnalytics = lazy(SCREEN_LOADERS.StateAnalytics)
const InquiryFunnel = lazy(SCREEN_LOADERS.InquiryFunnel)
const InquiryValidation = lazy(SCREEN_LOADERS.InquiryValidation)
const InventoryManagement = lazy(SCREEN_LOADERS.InventoryManagement)
const MonthlyReport = lazy(SCREEN_LOADERS.MonthlyReport)
const DailyTargets = lazy(SCREEN_LOADERS.DailyTargets)
const ServiceTerritories = lazy(SCREEN_LOADERS.ServiceTerritories)
const SystemSettings = lazy(SCREEN_LOADERS.SystemSettings)

/** Fetch every screen's file once the browser is idle, without rendering anything. */
const prefetchScreens = () => {
  const run = () => Object.values(SCREEN_LOADERS).forEach(load => { load().catch(() => {}) })
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 1500)
}

// Rarely reached admin screens stay lazy so they keep their own chunks.
const UserProfileSettings = lazy(() => import('../features/settings/UserProfileSettings').then(m => ({ default: m.UserProfileSettings })))
const UserManagement = lazy(() => import('../features/settings/UserManagement').then(m => ({ default: m.UserManagement })))

type AppShellProps = {
  session: any
  currentProfile: { role?: string; pic_name?: string | null } | null
}

// Owns screen selection and the surrounding chrome. Session and profile are
// resolved by App and passed in, so this component never touches auth.
export default function AppShell({ session, currentProfile }: AppShellProps) {
  useEffect(() => { const t = setTimeout(prefetchScreens, 1200); return () => clearTimeout(t) }, [])
  // The address picks the first screen, so a shared or bookmarked link opens where it points.
  // The Google sign-in callback returns to the root with ?google_sync, for System Settings.
  const [screen, setScreen] = useState<Screen>(() =>
    new URLSearchParams(window.location.search).has('google_sync')
      ? 'system-settings'
      : screenFromPath(window.location.pathname) ?? 'dashboard'
  )
  const [sidebarPinned, setSidebarPinnedState] = useState<boolean>(() => {
    const stored = localStorage.getItem('sidebarMode')
    return stored ? stored === 'expanded' : true
  })
  const setSidebarPinned = (pinned: boolean) => {
    localStorage.setItem('sidebarMode', pinned ? 'expanded' : 'collapsed')
    setSidebarPinnedState(pinned)
  }
  const [isHoveringSidebar, setIsHoveringSidebar] = useState(false)
  // Light / dark / match device: lib/theme.ts, shared with Account settings.
  const isDark = useIsDark()
  const toggleDark = () => {
    const next = isDark ? 'light' : 'dark'
    setThemePref(next)
    saveAccountPref({ theme: next })
  }
  // Adopt the theme saved on the account (e.g. first sign-in on this device), and load
  // the profile fields the top bar shows.
  useEffect(() => {
    adoptAccountTheme(session?.user?.user_metadata?.theme)
    adoptAccountCurrency(session?.user?.user_metadata?.currency)
    if (session?.user?.id) loadMyProfile(session.user.id).catch(() => {})
  }, [session?.user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Phone: the sidebar is an off-canvas drawer opened from the top bar.
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // The intent is consumed by the screen it was aimed at and then dropped, so navigating
  // back later does not silently re-apply an old filter.
  const [navIntent, setNavIntent] = useState<NavIntent | null>(null)
  const handleNav = useCallback((s: Screen, intent?: NavIntent) => {
    setNavIntent(intent ?? null)
    setScreen(s)
    setMobileNavOpen(false)
    // A new history entry per screen, so Back returns to the previous one.
    if (window.location.pathname !== pathFor(s)) window.history.pushState({ screen: s }, '', pathFor(s))
  }, [])

  // Back / Forward: show the screen the address now names. A filter handed over by the
  // screen that navigated here is not replayed.
  useEffect(() => {
    const onPop = () => {
      setNavIntent(null)
      setScreen(screenFromPath(window.location.pathname) ?? 'dashboard')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Keep the address and tab title in step when the screen changes without a click --
  // the first load, or a role sent to its own home screen -- without adding history.
  useEffect(() => {
    document.title = titleFor(screen)
    const path = pathFor(screen)
    if (window.location.pathname !== path) window.history.replaceState({ screen }, '', path + window.location.search)
  }, [screen])

  // Roles without a dashboard land on their own home screen instead.
  useEffect(() => {
    const role = currentProfile?.role
    if (role === 'operations') setScreen(s => s === 'dashboard' ? 'pickups' : s)
    else if (role === 'procurement') setScreen(s => s === 'dashboard' ? 'inquiry-validation' : s)
  }, [currentProfile])

  const renderScreen = () => {
    switch (screen) {
      case 'dashboard':           return <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
      case 'outreach-dashboard':  return <OutreachDashboard role={currentProfile?.role} />
      case 'inquiry-dashboard':   return <InquiryDashboard role={currentProfile?.role} />
      case 'prospects':           return <ProspectSheet mode="prospect" onNav={handleNav} role={currentProfile?.role} />
      case 'warm-leads':          return <ProspectSheet mode="warm" onNav={handleNav} role={currentProfile?.role} />
      case 'inquiries':           return <InquiryList role={currentProfile?.role} intent={navIntent} onIntentApplied={() => setNavIntent(null)} />
      case 'quotations':          return <QuotationList />
      case 'sales-tracker':       return <SalesTracker role={currentProfile?.role} />
      case 'active-clients':      return <ActiveClientsDashboard role={currentProfile?.role} onNav={handleNav} />
      case 'customers':           return <CustomerAccounts role={currentProfile?.role} onNav={handleNav} />
      case 'contact-outreach':    return <ContactOutreach intent={navIntent} onIntentApplied={() => setNavIntent(null)} />
      // Operations works from Masterpay in place of Customer Contracts.
      case 'contracts':           return currentProfile?.role === 'operations' ? <Masterpay role={currentProfile?.role} /> : <Contracts role={currentProfile?.role} />
      case 'daily-tasks':         return <DailyTasks />
      case 'removed':             return <RemovedSheet />
      case 'companies':           return <CompanyDirectory onNav={handleNav} />
      case 'contacts':            return <ContactDirectory isAdmin={currentProfile?.role === 'admin'} />
      case 'deliverability':      return <Deliverability />
      case 'container-catalog':   return <ContainerCatalog role={currentProfile?.role} />
      case 'pic-performance':     return currentProfile?.role === 'admin' ? <PICPerformance /> : <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
      case 'profit-analytics':    return <ProfitAnalytics />
      case 'daily-targets':       return <DailyTargets />
      case 'service-territories': return <ServiceTerritories />
      case 'system-settings':     return <SystemSettings onNav={handleNav} />
      case 'profile-settings':    return <UserProfileSettings session={session} onNav={handleNav} role={currentProfile?.role} picName={currentProfile?.pic_name} />
      case 'user-management':     return currentProfile?.role === 'admin' ? <UserManagement /> : <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
      case 'inquiry-validation':  return ['admin', 'procurement'].includes(currentProfile?.role ?? '') ? <InquiryValidation onNav={handleNav} /> : <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
      case 'inventory-management': return <InventoryManagement role={currentProfile?.role} />
      case 'pickups':             return <Pickups role={currentProfile?.role} />
      case 'masterpay':           return ['admin', 'operations'].includes(currentProfile?.role ?? '') ? <Masterpay role={currentProfile?.role} /> : <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
      case 'best-clients':        return <BestClients />
      case 'state-analytics':     return <StateAnalytics role={currentProfile?.role} />
      case 'inquiry-funnel':      return <InquiryFunnel role={currentProfile?.role} />
      case 'monthly-report':     return <MonthlyReport />
      default:                    return <Dashboard onNav={handleNav} session={session} role={currentProfile?.role} />
    }
  }

  // Pinned = always expanded. Unpinned = collapsed rail that peeks open on hover,
  // so users still get quick access without needing a click every time.
  const isSidebarExpanded = sidebarPinned || isHoveringSidebar

  return (
    <div data-theme={isDark ? 'dark' : undefined} className="app-frame">

      {/* Physical spacer for layout so it doesn't push when hovering */}
      <div className="app-spacer" style={{
        width: sidebarPinned ? 248 : 64,
        minWidth: sidebarPinned ? 248 : 64,
        flexShrink: 0,
        transition: 'width 0.2s cubic-bezier(0.22, 1, 0.36, 1), min-width 0.2s cubic-bezier(0.22, 1, 0.36, 1)'
      }} />
      {mobileNavOpen && <div className="overlay" style={{ zIndex: 80 }} onClick={() => setMobileNavOpen(false)} />}

      {/* Floating Sidebar */}
      <div
        className={`sidebar-host${mobileNavOpen ? ' open' : ''}`}
        onMouseEnter={() => setIsHoveringSidebar(true)}
        onMouseLeave={() => setIsHoveringSidebar(false)}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 90, display: 'flex' }}
      >
        <Sidebar
          active={screen}
          onNav={handleNav}
          expanded={isSidebarExpanded}
          pinned={sidebarPinned}
          onTogglePin={() => setSidebarPinned(!sidebarPinned)}
          role={currentProfile?.role}
          floating={!sidebarPinned && isHoveringSidebar}
        />
      </div>

      <div className="workspace" style={{ flex: 1, minWidth: 0 }}>
        <div className="ws-card">
          <TopBar isDark={isDark} onToggleDark={toggleDark} session={session} onNav={handleNav} role={currentProfile?.role} screen={screen} onMenu={() => setMobileNavOpen(true)} />
          <div key={screen} className="screen-transition">
            <Suspense fallback={<PageSkeleton />}>
              {renderScreen()}
            </Suspense>
          </div>
        </div>
      </div>
      <ToastHost />
      <ConfirmHost />
    </div>
  )
}
