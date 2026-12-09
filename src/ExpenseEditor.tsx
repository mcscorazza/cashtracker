import { useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import MoneyInput from './MoneyInput'
import { toast } from './Toast'
import { formatCents, toCents } from './lib/amount'
import { useCategories } from './lib/categories'
import { deleteExpense, updateExpense } from './lib/expenses'
import { useOnline } from './lib/offlineQueue'
import type { NewExpense, SavedExpense } from './lib/offlineQueue'
import { dateStr } from './dash/utils'

type Editable = Omit<NewExpense, 'category_id'> & { category_id: string | null }

type Props = {
  expense: Editable
  /** Aviso no topo da tela de edição. */
  notice?: string
  /** Desativa salvar e excluir. */
  blocked?: boolean
  /** Devolvem true quando a tela pode ser fechada. */
  onSave: (changes: NewExpense) => Promise<boolean>
  onDelete: () => Promise<boolean>
  onClose: () => void
}

// painel no alto da tela: no iPhone o teclado cobre o que estiver embaixo
const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 100, overflowY: 'auto',
  background: 'rgba(0, 0, 0, 0.65)', padding: 'calc(env(safe-area-inset-top) + 2rem) 0.75rem 2rem',
}

const panelStyle: CSSProperties = {
  maxWidth: '360px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.75rem',
  padding: '1rem', borderRadius: '12px', background: 'var(--bg-color)', border: '1px solid var(--border-color)',
}

const fieldStyle: CSSProperties = {
  width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.7rem', borderRadius: '8px', fontSize: '1rem',
  background: 'var(--surface-color)', color: 'var(--text-main)', border: '1px solid var(--border-color)',
}

const buttonStyle: CSSProperties = { flex: 1, padding: '0.8rem', borderRadius: '8px', fontSize: '1rem' }

export default function ExpenseEditor({ expense, notice, blocked, onSave, onDelete, onClose }: Props) {
  const categories = useCategories()
  const [cents, setCents] = useState(() => toCents(Number(expense.amount)))
  const [description, setDescription] = useState(expense.description ?? '')
  const [date, setDate] = useState(expense.expense_date)
  const [categoryId, setCategoryId] = useState(String(expense.category_id ?? ''))
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<boolean>) => {
    setBusy(true)
    const done = await action()
    if (done) onClose()
    else setBusy(false)
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (cents <= 0) return toast('Informe um valor maior que zero.', 'error')
    const category = categories.find((c) => String(c.id) === categoryId)
    if (!category) return toast('Escolha uma categoria.', 'error')
    run(() => onSave({ amount: cents / 100, description: description.trim(), category_id: category.id, expense_date: date }))
  }

  const remove = () => {
    if (window.confirm(`Excluir o gasto de ${formatCents(toCents(Number(expense.amount)))}?`)) run(onDelete)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Editar lançamento" style={overlayStyle}>
      <form onSubmit={save} style={panelStyle}>
        <h3 style={{ margin: 0 }}>Editar lançamento</h3>
        {notice && <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--warning-color)' }}>{notice}</p>}

        <MoneyInput
          aria-label="Valor do lançamento"
          cents={cents}
          onCentsChange={setCents}
          style={{ ...fieldStyle, fontSize: '1.8rem', textAlign: 'center' }}
        />
        <input
          type="text"
          aria-label="Descrição do lançamento"
          placeholder="Descrição (opcional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={fieldStyle}
        />
        <select aria-label="Categoria" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} style={fieldStyle}>
          {!categories.some((c) => String(c.id) === categoryId) && <option value={categoryId}>Escolha a categoria</option>}
          {categories.map((c) => <option key={c.id} value={String(c.id)}>{c.icon} {c.name}</option>)}
        </select>
        <input
          type="date"
          aria-label="Data do lançamento"
          value={date}
          max={dateStr(new Date())}
          onChange={(e) => setDate(e.target.value || expense.expense_date)}
          style={{ ...fieldStyle, display: 'block', colorScheme: 'dark' }}
        />

        <button type="submit" disabled={busy || blocked} style={{ ...buttonStyle, borderColor: 'var(--accent-color)', color: 'var(--accent-color)', fontWeight: 'bold' }}>
          {busy ? 'Aguarde...' : 'Salvar'}
        </button>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button type="button" onClick={remove} disabled={busy || blocked} style={{ ...buttonStyle, color: 'var(--danger-color)' }}>
            Excluir
          </button>
          <button type="button" onClick={onClose} disabled={busy} style={buttonStyle}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  )
}

type SavedProps = {
  expense: Editable & { id: string }
  /** Recebe o lançamento atualizado, ou null quando foi excluído. */
  onChanged: (saved: SavedExpense | null) => void
  onClose: () => void
}

/** Edição de um lançamento que já está no servidor. */
export function SavedExpenseEditor({ expense, onChanged, onClose }: SavedProps) {
  const online = useOnline()

  const save = async (changes: NewExpense) => {
    const result = await updateExpense(expense.id, changes)
    if ('error' in result) {
      toast('Não foi possível salvar: ' + result.error, 'error')
      return false
    }
    toast('Lançamento atualizado.')
    onChanged(result.saved)
    return true
  }

  const remove = async () => {
    const { error } = await deleteExpense(expense.id)
    if (error) {
      toast('Não foi possível excluir: ' + error, 'error')
      return false
    }
    toast('Lançamento excluído.')
    onChanged(null)
    return true
  }

  return (
    <ExpenseEditor
      expense={expense}
      blocked={!online}
      notice={online ? undefined : 'Sem internet: este lançamento já foi enviado, então só dá para alterar quando a conexão voltar.'}
      onSave={save}
      onDelete={remove}
      onClose={onClose}
    />
  )
}
