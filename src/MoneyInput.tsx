import type { InputHTMLAttributes, SyntheticEvent } from 'react'
import { MAX_CENTS, centsFromDigits, formatCents, parseAmount, toCents } from './lib/amount'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'value' | 'onChange' | 'onPaste' | 'onSelect'> & {
  cents: number
  onCentsChange: (cents: number) => void
}

/**
 * Campo de valor em reais sem vírgula, como nos apps de banco: os dígitos
 * entram pela direita ("1234" vira "R$ 12,34") e o apagar tira o último.
 * Zero deixa o campo vazio, mostrando o placeholder.
 */
export default function MoneyInput({ cents, onCentsChange, ...rest }: Props) {
  // o cursor fica sempre no fim, onde os dígitos entram e saem; seleções continuam valendo
  const keepCaretAtEnd = (e: SyntheticEvent<HTMLInputElement>) => {
    const el = e.currentTarget
    const end = el.value.length
    if (el.selectionStart === el.selectionEnd && el.selectionEnd !== end) el.setSelectionRange(end, end)
  }

  return (
    <input
      autoComplete="off"
      placeholder="R$ 0,00"
      {...rest}
      type="text"
      inputMode="numeric"
      value={cents > 0 ? formatCents(cents) : ''}
      onChange={(e) => {
        const next = centsFromDigits(e.target.value)
        if (next !== null) onCentsChange(next)
      }}
      onPaste={(e) => {
        // valor colado é lido como reais ("45" é R$ 45,00), não como dígitos digitados
        const amount = parseAmount(e.clipboardData.getData('text'))
        if (amount === null || amount < 0) return
        e.preventDefault()
        const next = toCents(amount)
        if (next <= MAX_CENTS) onCentsChange(next)
      }}
      onSelect={keepCaretAtEnd}
    />
  )
}
