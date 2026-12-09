type Props = {
  expense: { description: string; expense_date: string; amount: number }
  onClick: () => void
}

/** Linha de lançamento dos relatórios; tocar abre a edição. */
export default function ExpenseRow({ expense, onClick }: Props) {
  const [, mes, dia] = expense.expense_date.split('-')
  return (
    <li style={{ borderTop: '1px solid var(--border-color)' }}>
      <button
        type="button"
        onClick={onClick}
        style={{
          display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem',
          padding: '0.75rem 1rem', background: 'transparent', border: 'none', borderRadius: 0,
          font: 'inherit', color: 'inherit', textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: '0.9rem' }}>{expense.description || 'Sem descrição'}</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{dia}/{mes}</span>
        </span>
        <span style={{ fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
          R$ {Number(expense.amount).toFixed(2).replace('.', ',')}{' '}
          <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>›</span>
        </span>
      </button>
    </li>
  )
}
