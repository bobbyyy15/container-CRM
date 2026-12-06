import React from 'react'
import { Ic, I } from '../ui/icons'
import LogoSymbol from '../ui/Logo'
import { NAV } from '../../app/navigation'
import type { Screen } from '../../app/types'

export { LogoSymbol }

const Sidebar = ({ active, onNav, expanded, pinned, onTogglePin, role, floating }: {
  active: Screen; onNav: (s: Screen) => void; expanded: boolean;
  pinned: boolean; onTogglePin: () => void;
  role?: string; floating?: boolean;
}) => {
  // Administration (User Management) and individual items with a `roles` allowlist (e.g.
  // Inquiry Validation, Procurement-only) are access-controlled; everything else is visible
  // to any authenticated role, see docs/CUSTOMERS_MODULE.md §5 for why that's a known,
  // not-yet-addressed gap for the rest of the app.
  const visibleGroups = NAV
    .filter(group => group.label !== 'Administration' || role === 'admin')
    .map(group => ({ ...group, items: group.items.filter(item => !item.roles || (role && item.roles.includes(role))) }))
    .filter(group => group.items.length > 0)

  return (
    <aside className={`sidebar${expanded ? ' expanded' : ''}${floating ? ' floating' : ''}`} aria-label="Main navigation">
      <div className="sb-logo">
        {/* One horizontal lockup (brand/logo-kit) in both states. Its symbol never
            moves; collapsing clips the wordmark away and expanding reveals it, on the
            same curve and duration as the sidebar width. The signed-in role is shown
            on the account button in the top bar. */}
        <img className="sb-lockup" src="/brand/containercrm-horizontal.svg" alt="Container CRM" width={122} height={29} />
        <img className="sb-lockup reversed" src="/brand/containercrm-horizontal-reversed.svg" alt="" aria-hidden="true" width={122} height={29} />
      </div>

      <nav className="sb-nav">
        {visibleGroups.map(group => (
          <div key={group.label}>
            <div className="sb-group-label">{group.label === 'Administration' ? 'Admin' : group.label}</div>
            {group.items.map(item => (
              <button
                type="button"
                key={item.id}
                className={`sb-item${active === item.id ? ' active' : ''}`}
                onClick={() => onNav(item.id)}
                data-tooltip={item.label}
                aria-current={active === item.id ? 'page' : undefined}
                aria-label={expanded ? undefined : item.label}
              >
                <span className="sb-icon-wrap"><Ic n={item.icon} size={16} /></span>
                <span className="sb-item-label">{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sb-bottom">
        <button
          type="button"
          className="sb-item"
          data-tooltip={pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
          aria-label={pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
          aria-pressed={pinned}
          onClick={onTogglePin}
        >
          <span className="sb-icon-wrap"><Ic n={pinned ? I.chevLeft : I.chevRight} size={16} /></span>
          <span className="sb-item-label">{pinned ? 'Collapse' : 'Keep open'}</span>
        </button>
      </div>
    </aside>
  )
}

export default Sidebar
