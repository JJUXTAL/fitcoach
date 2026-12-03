import { NavLink } from 'react-router-dom'
import { LayoutDashboard, ChartColumn, Dumbbell, ListChecks, Settings } from 'lucide-react'
import { cx } from './ui'

const tabs = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard },
  { to: '/daten', label: 'Analytics', icon: ChartColumn },
  { to: '/trainer', label: 'Trainer', icon: Dumbbell },
  { to: '/checklisten', label: 'Checklisten', icon: ListChecks },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
]

export default function TabBar() {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-3xl">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cx('flex flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[10px] font-medium', isActive ? 'text-accent' : 'text-ink3')
            }
          >
            <Icon size={24} strokeWidth={1.9} />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
