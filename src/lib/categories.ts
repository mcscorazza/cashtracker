import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { toast } from '../Toast'

export type Category = { id: string; name: string; icon: string }

// cópia das categorias no aparelho: sem elas não dá para lançar sem internet
const CATEGORIES_KEY = 'ct_categories'

function cachedCategories(): Category[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CATEGORIES_KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** Categorias em ordem de nome: primeiro a cópia do aparelho, depois a do servidor. */
export function useCategories(): Category[] {
  const [categories, setCategories] = useState(cachedCategories)

  useEffect(() => {
    async function fetchCategories() {
      const { data, error } = await supabase.from('cash_categories').select('*').order('name')
      if (data) {
        setCategories(data)
        try {
          localStorage.setItem(CATEGORIES_KEY, JSON.stringify(data))
        } catch {
          // sem espaço: a tela funciona, só não fica disponível sem internet
        }
      }
      // com a cópia na tela, a falha não atrapalha o lançamento
      if (error && cachedCategories().length === 0) toast('Erro ao carregar categorias: ' + error.message, 'error')
    }
    fetchCategories()
  }, [])

  return categories
}
