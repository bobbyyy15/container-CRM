import { useState, useCallback, useEffect, Suspense, lazy } from 'react'
import { flushSync } from 'react-dom'
import { api } from '../lib/api'
import { ToastHost, ConfirmHost } from '../lib/notify'
import Sidebar from '../components/layout/Sidebar'
import TopBar from '../components/layout/TopBar'
import { PageSkeleton } from '../components/ui/SkeletonLoader'
import type { Screen, NavIntent } from './types'
import { pathFor, screenFromPath, titleFor } from './route'
import Dashboard from '../features/dashboard/Dashboard'
import OutreachDashboard from '../features/outreach/OutreachDashboard'
import InquiryDashboard from '../features/inquiries/InquiryDashboard'
import ProspectSheet from '../features/prospects/ProspectSheet'
import InquiryList from '../features/inquiries/InquiryList'
import QuotationList from '../features/quotations/QuotationList'
import SalesTracker from '../features/sales/SalesTracker'
import CustomerAccounts from '../features/customers/CustomerAccounts'
import ActiveClientsDashboard from '../features/customers/ActiveClientsDashboard'
import ContactOutreach from '../features/outreach/ContactOutreach'
import DailyTasks from '../features/outreach/DailyTasks'
import RemovedSheet from '../features/outreach/RemovedSheet'
import CompanyDirectory from '../features/directory/CompanyDirectory'
import ContactDirectory from '../features/directory/ContactDirectory'
import Deliverability from '../features/outreach/Deliverability'
import Contracts from '../features/contracts/Contracts'
import Pickups from '../features/pickups/Pickups'
import Masterpay from '../features/masterpay/Masterpay'
import ContainerCatalog from '../features/catalog/ContainerCatalog'
import PICPerformance from '../features/analytics/PICPerformance'
import ProfitAnalytics from '../features/analytics/ProfitAnalytics'
import BestClients from '../features/analytics/BestClients'
import StateAnalytics from '../features/analytics/StateAnalytics'
import InquiryFunnel from '../features/analytics/InquiryFunnel'
import InquiryValidation from '../features/procurement/InquiryValidation'
import InventoryManagement from '../features/inventory/InventoryManagement'
import MonthlyReport from '../features/reports/MonthlyReport'
import DailyTargets from '../features/targets/DailyTargets'
import ServiceTerritories from '../features/territories/ServiceTerritories'
import SystemSettings from '../features/settings/SystemSettings'

// Rarely reached admin screens stay lazy so they keep their own chunks.
const UserProfileSettings = lazy(() => import('../features/settings/UserProfileSettings').then(m => ({ default: m.UserProfileSettings })))
const UserManagement = lazy(() => import('../features/settings/UserManagement').then(m => ({ default: m.UserManagement })))

type AppShellProps = {
  session: any
  currentProfile: { role?: string } | null
}

// Owns screen selection and the surrounding chrome. Session and profile are
// resolved by App and passed in, so this component never touches auth.
export default function AppShell({ session, currentProfile }: AppShellProps) {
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
  // Remembered between visits; first visit follows the OS setting.
  const [isDark, setIsDarkState] = useState<boolean>(() => {
    const stored = localStorage.getItem('theme')
    return stored ? stored === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  })
  const setIsDark = (update: (d: boolean) => boolean) => {
    const apply = () => flushSync(() => setIsDarkState(d => {
      const next = update(d)
      localStorage.setItem('theme', next ? 'dark' : 'light')
      return next
    }))
    // Crossfade the whole frame instead of an abrupt brightness jump.
    // The view-transition styles in index.css skip it under reduced motion.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(apply)
    else apply()
  }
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
      case 'profile-settings':    return <UserProfileSettings session={session} />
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
          <TopBar isDark={isDark} onToggleDark={() => setIsDark(d => !d)} session={session} onNav={handleNav} role={currentProfile?.role} screen={screen} onMenu={() => setMobileNavOpen(true)} />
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
