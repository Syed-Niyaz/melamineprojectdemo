'use client'

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { INITIAL_PRODUCTS, Product, ProductVariant } from '@/lib/initial-products'
import {
  fetchProductsFromDB,
  saveProductToDB,
  updateProductInDB,
  deleteProductInDB,
  addVariantToDB,
  deductStockInDB,
} from '@/app/actions/product-actions'

export type { Product, ProductVariant }

type ProductContextType = {
  products: Product[]
  deductStock: (productId: string, color: string, qty: number) => Promise<void>
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>
  refreshProducts: () => Promise<void>
  addProduct: (product: Product) => Promise<void>
  updateProduct: (product: Product) => Promise<void>
  deleteProduct: (productId: string) => Promise<void>
  addVariant: (productId: string, variant: ProductVariant) => Promise<void>
}

const ProductContext = createContext<ProductContextType | undefined>(undefined)

export function ProductProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS)
  const [isLoaded, setIsLoaded] = useState(false)

  // Fetch products from server-side persistent store (/api/products)
  const fetchProductsFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/products')
      if (res.ok) {
        const data = await res.json()
        if (data?.products && Array.isArray(data.products) && data.products.length > 0) {
          setProducts(data.products)
          try {
            localStorage.setItem('global_products_v2', JSON.stringify(data.products))
          } catch {}
        }
      }
    } catch (err) {
      console.error('Error fetching products from server API:', err)
    }
  }, [])

  // Fetch products from Supabase (cross-device source of truth), falling back to /api/products
  const fetchProductsFromSupabase = useCallback(async () => {
    try {
      const dbRes = await fetchProductsFromDB()
      if (dbRes.success && dbRes.products && dbRes.products.length > 0) {
        const formatted = dbRes.products
        // Merge with any local-only products; Supabase DB rows take precedence for images/prices/variants
        let merged = formatted
        try {
          const currentLocal = JSON.parse(localStorage.getItem('global_products_v2') || '[]')
          if (Array.isArray(currentLocal) && currentLocal.length > 0) {
            const extraLocal = currentLocal.filter((lp: Product) =>
              !formatted.some(fp => fp.id === lp.id || (fp.sku && lp.sku && fp.sku === lp.sku))
            )
            merged = [...formatted, ...extraLocal]
          }
        } catch {}

        setProducts(merged)
        try {
          localStorage.setItem('global_products_v2', JSON.stringify(merged))
        } catch {}
        return
      }
    } catch (err) {
      console.error('Error fetching products from Supabase:', err)
    }

    // Fallback: fetch from local server API (/api/products)
    await fetchProductsFromServer()
  }, [fetchProductsFromServer])

  useEffect(() => {
    // 1. Initial local cache load for instantaneous UI rendering
    try {
      const saved = localStorage.getItem('global_products_v2') || localStorage.getItem('global_products_v1')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setProducts(parsed)
        }
      }
    } catch {}
    setIsLoaded(true)

    // 2. Fetch fresh products from Supabase DB (with /api/products fallback)
    fetchProductsFromSupabase()

    // 3. Poll every 5 seconds so Admin product/image updates appear on Sales devices automatically
    const pollInterval = setInterval(() => {
      fetchProductsFromSupabase()
    }, 5000)

    // 4. Sync immediately when window is refocused or visible
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchProductsFromSupabase()
      }
    }
    window.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    // 5. Cross-tab sync in same browser
    const handleSync = () => {
      try {
        const saved = localStorage.getItem('global_products_v2')
        if (saved) {
          setProducts(JSON.parse(saved))
        }
      } catch {}
    }
    const handleRefreshEvent = () => {
      fetchProductsFromSupabase()
    }
    window.addEventListener('storage', handleSync)
    window.addEventListener('stock_updated', handleSync)
    window.addEventListener('refresh_products_from_db', handleRefreshEvent)

    return () => {
      clearInterval(pollInterval)
      window.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      window.removeEventListener('storage', handleSync)
      window.removeEventListener('stock_updated', handleSync)
      window.removeEventListener('refresh_products_from_db', handleRefreshEvent)
    }
  }, [fetchProductsFromSupabase])

  // Add a new product (updates state, localStorage, /api/products, and Supabase DB)
  const addProduct = async (product: Product) => {
    setProducts(prev => {
      const exists = prev.some(p => p.id === product.id || (product.sku && p.sku === product.sku))
      const updated = exists ? prev.map(p => (p.id === product.id || p.sku === product.sku) ? product : p) : [product, ...prev]
      try {
        localStorage.setItem('global_products_v2', JSON.stringify(updated))
        setTimeout(() => window.dispatchEvent(new Event('stock_updated')), 50)
      } catch {}
      return updated
    })

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', product }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.products) {
          setProducts(data.products)
          try {
            localStorage.setItem('global_products_v2', JSON.stringify(data.products))
          } catch {}
        }
      }
    } catch (e) {
      console.error('Failed to save product to server API:', e)
    }

    try {
      const dbRes = await saveProductToDB(product)
      if (dbRes.success) {
        setTimeout(() => fetchProductsFromSupabase(), 500)
      }
    } catch (e) {
      console.error('Failed to save product to Supabase DB:', e)
    }
  }

  // Update product details
  const updateProduct = async (product: Product) => {
    setProducts(prev => {
      const updated = prev.map(p => p.id === product.id ? product : p)
      try {
        localStorage.setItem('global_products_v2', JSON.stringify(updated))
        setTimeout(() => window.dispatchEvent(new Event('stock_updated')), 50)
      } catch {}
      return updated
    })

    try {
      await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', product }),
      })
    } catch (e) {
      console.error('Failed to update product on server API:', e)
    }

    try {
      await updateProductInDB(product)
    } catch (e) {
      console.error('Failed to update product in Supabase DB:', e)
    }
  }

  // Delete product
  const deleteProduct = async (productId: string) => {
    const target = products.find(p => p.id === productId)
    setProducts(prev => {
      const updated = prev.filter(p => p.id !== productId)
      try {
        localStorage.setItem('global_products_v2', JSON.stringify(updated))
        setTimeout(() => window.dispatchEvent(new Event('stock_updated')), 50)
      } catch {}
      return updated
    })

    try {
      await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: productId }),
      })
    } catch (e) {
      console.error('Failed to delete product on server API:', e)
    }

    try {
      await deleteProductInDB(productId, target?.sku)
    } catch (e) {
      console.error('Failed to delete product from Supabase DB:', e)
    }
  }

  // Add variant to product
  const addVariant = async (productId: string, variant: ProductVariant) => {
    const target = products.find(p => p.id === productId)
    setProducts(prev => {
      const updated = prev.map(p => {
        if (p.id !== productId) return p
        return {
          ...p,
          variants: [...p.variants.filter(v => v.color.toLowerCase() !== variant.color.toLowerCase()), variant],
        }
      })
      try {
        localStorage.setItem('global_products_v2', JSON.stringify(updated))
        setTimeout(() => window.dispatchEvent(new Event('stock_updated')), 50)
      } catch {}
      return updated
    })

    try {
      await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'addVariant', productId, variant }),
      })
    } catch (e) {
      console.error('Failed to add variant on server API:', e)
    }

    try {
      await addVariantToDB(productId, target?.sku, variant)
    } catch (e) {
      console.error('Failed to add variant to Supabase DB:', e)
    }
  }

  // Deduct stock
  const deductStock = async (productId: string, color: string, qty: number) => {
    setProducts(prevProducts => {
      const updated = prevProducts.map(p => {
        const isProductMatch = String(p.id).toLowerCase() === String(productId).toLowerCase() ||
                               String(p.sku).toLowerCase() === String(productId).toLowerCase() ||
                               String(p.name_en).toLowerCase() === String(productId).toLowerCase()
        if (!isProductMatch) return p
        return {
          ...p,
          variants: p.variants.map(v => {
            const isColorMatch = String(v.color).trim().toUpperCase() === String(color).trim().toUpperCase()
            if (!isColorMatch) return v
            const newStock = Math.max(0, v.stock - Number(qty))
            return {
              ...v,
              stock: newStock,
              sales: (v.sales || 0) + Number(qty)
            }
          })
        }
      })
      try {
        localStorage.setItem('global_products_v2', JSON.stringify(updated))
        setTimeout(() => window.dispatchEvent(new Event('stock_updated')), 50)
      } catch {}
      return updated
    })

    try {
      await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'deductStock', productId, color, qty }),
      })
    } catch (e) {
      console.error('Failed to deduct stock on server API:', e)
    }

    try {
      await deductStockInDB(productId, color, qty)
    } catch (e) {
      console.error('Failed to deduct stock in Supabase DB:', e)
    }
  }

  return (
    <ProductContext.Provider value={{
      products,
      deductStock,
      setProducts,
      refreshProducts: fetchProductsFromSupabase,
      addProduct,
      updateProduct,
      deleteProduct,
      addVariant,
    }}>
      {children}
    </ProductContext.Provider>
  )
}

export function useProducts() {
  const context = useContext(ProductContext)
  if (context === undefined) {
    throw new Error('useProducts must be used within a ProductProvider')
  }
  return context
}
