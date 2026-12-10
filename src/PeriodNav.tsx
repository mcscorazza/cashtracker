type Props = {
  label: string
  /** Quantos períodos atrás está a tela; 0 é o atual, e não há como avançar além dele. */
  offset: number
  currentLabel: string
  /** Texto do atalho de volta, ex.: "voltar para o mês atual". */
  backLabel: string
  onChange: (offset: number) => void
}

const arrowStyle = { padding: '0.7rem 1.1rem', borderRadius: '8px', fontSize: '1rem' }

/** Seletor "← período →" dos relatórios. */
export default function PeriodNav({ label, offset, currentLabel, backLabel, onChange }: Props) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.75rem', background: 'var(--surface-color)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
      <button type="button" aria-label="Anterior" onClick={() => onChange(offset - 1)} style={arrowStyle}>←</button>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 'bold', fontSize: '1.05rem' }}>{label}</div>
        {offset === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{currentLabel}</div>
        ) : (
          <button type="button" onClick={() => onChange(0)} style={{ background: 'transparent', border: 'none', padding: '0.2rem 0.5rem', fontSize: '0.8rem', color: 'var(--accent-color)' }}>
            {backLabel}
          </button>
        )}
      </div>
      <button type="button" aria-label="Próximo" onClick={() => onChange(offset + 1)} disabled={offset >= 0} style={arrowStyle}>→</button>
    </div>
  )
}
