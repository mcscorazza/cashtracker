/**
 * Converte o valor digitado em número.
 * Aceita vírgula ou ponto como decimal ("12,50", "12.50") e ponto como
 * separador de milhar ("1.234,56", "1.234"). Retorna null se o texto
 * estiver vazio ou não for um número.
 */
export function parseAmount(text: string): number | null {
  let s = text.replace(/\s|R\$/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const n = Number(s)
  // o EPSILON evita que 12,345 vire 12,34 por imprecisão do ponto flutuante
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : null
}

/** Maior valor aceito nos campos de valor: R$ 9.999.999,99. */
export const MAX_CENTS = 999_999_999

/**
 * Texto digitado → centavos, como nos apps de banco: só os dígitos contam,
 * então "1234" e "R$ 12,345" (um dígito a mais) viram 1234 e 12345.
 * Retorna null se passar de MAX_CENTS.
 */
export function centsFromDigits(text: string): number | null {
  const cents = Number(text.replace(/\D/g, '') || '0')
  return cents <= MAX_CENTS ? cents : null
}

/** Reais → centavos inteiros: 12.34 → 1234. */
export const toCents = (amount: number) => Math.round(amount * 100)

/** Centavos → "R$ 12,34". */
export const formatCents = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
