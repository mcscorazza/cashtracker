import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'

const LINKS = [
  { to: '/', label: 'Início', icon: '🏠' },
  { to: '/relatorio', label: 'Relatório', icon: '📊' },
  { to: '/planejamento', label: 'Planejar', icon: '🎯' },
  { to: '/configuracoes', label: 'Configurações', icon: '⚙️' },
]

/** Título e menu numa linha só, para sobrar altura para a tela. */
export default function AppHeader() {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <header className="app-header" style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
      <Link to="/" onClick={close} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 'bold', fontSize: '1.05rem' }}>
        💱 Corazza CashTracker
      </Link>
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ width: '2.75rem', height: '2.25rem', borderRadius: '8px', fontSize: '1.25rem', lineHeight: 1, padding: 0 }}
      >
        ☰
      </button>

      {open && (
        <>
          {/* tocar fora fecha; o cursor é o que faz o iPhone registrar o toque numa div */}
          <div aria-hidden="true" onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 40, cursor: 'pointer', background: 'rgba(0, 0, 0, 0.4)' }} />
          <nav style={{
            position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 41, minWidth: '13rem',
            display: 'flex', flexDirection: 'column', padding: '0.35rem', borderRadius: '12px',
            background: 'var(--surface-color)', border: '1px solid var(--border-color)', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
          }}>
            {LINKS.map(({ to, label, icon }) => (
              <NavLink key={to} to={to} end={to === '/'} onClick={close} style={({ isActive }) => ({
                display: 'flex', gap: '0.75rem', alignItems: 'center', padding: '0.85rem 0.9rem', borderRadius: '8px',
                textDecoration: 'none', fontWeight: 'bold', background: isActive ? 'var(--hover-color)' : 'transparent',
              })}>
                <span aria-hidden="true">{icon}</span>
                {label}
              </NavLink>
            ))}
          </nav>
        </>
      )}
    </header>
  )
}
