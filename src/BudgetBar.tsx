import { budgetColor } from './dash/utils'

type Props = {
  category: string
  /** Fração do planejado já gasta; sem planejamento, não mostra nada. */
  used: number | undefined
}

/** Barrinha do botão de categoria. O espaço fica reservado para os botões não pularem. */
export default function BudgetBar({ category, used }: Props) {
  const planned = used !== undefined
  return (
    <span
      role={planned ? 'progressbar' : undefined}
      aria-label={planned ? `Consumo do planejado em ${category}` : undefined}
      aria-valuenow={planned ? Math.round(used * 100) : undefined}
      style={{
        display: 'block', width: '100%', height: '5px', marginTop: '0.55rem', borderRadius: '99px', overflow: 'hidden',
        background: planned ? 'var(--border-color)' : 'transparent',
      }}
    >
      {planned && (
        <span
          style={{
            display: 'block', height: '100%', borderRadius: '99px', transition: 'width 0.4s',
            width: `${Math.min(used * 100, 100)}%`, minWidth: used > 0 ? '5px' : 0, background: budgetColor(used),
          }}
        />
      )}
    </span>
  )
}
