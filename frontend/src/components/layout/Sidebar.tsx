import React from 'react'
import { Ic, I } from '../ui/icons'
import { NAV } from '../../app/navigation'
import type { Screen } from '../../app/types'

/** Stack C symbol from brand/logo-kit (small-size cut), in Container Blue. */
export const LogoSymbol = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
    <path fill="#315EF6" d="M96 40H212A10 10 0 0 1 222 50V80A10 10 0 0 1 212 90H46V90A50 50 0 0 1 96 40ZM46 108H84A2 2 0 0 1 86 110V146A2 2 0 0 1 84 148H46ZM46 166H212A10 10 0 0 1 222 176V206A10 10 0 0 1 212 216H96A50 50 0 0 1 46 166Z" />
  </svg>
)

const ROLE_WORKSPACE: Record<string, string> = {
  admin: 'Admin workspace',
  sales_manager: 'Sales workspace',
  procurement: 'Procurement workspace',
  operations: 'Operations workspace',
}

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
        <span className="sb-logo-icon"><LogoSymbol /></span>
        <span className="sb-logo-text">
          <b>Container CRM</b>
          <small>{ROLE_WORKSPACE[role ?? ''] ?? 'Workspace'}</small>
        </span>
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
