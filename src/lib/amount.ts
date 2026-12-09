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

/** Número para exibir num campo de valor: 600.5 → "600,5". */
export const amountToInput = (n: number) => String(n).replace('.', ',')
