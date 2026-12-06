'use client'

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react'
import {
  updateQuotationStatusInDB,
  deleteQuotationInDB,
  saveQuotationToDB,
  fetchQuotationsFromDB,
} from '@/app/actions/quotation-actions'

export type QuotationItem = {
  id?: string
  productId?: string
  item_no?: string
  productName?: string
  color?: string
  quantity: number
  unitPrice: number
  unit_price_snapshot?: number
  discount_percentage?: number
  discount_amount?: number
  line_amount: number
}

export type Quotation = {
  id: string
  customer_id?: string
  customerName: string
  salesperson_id?: string
  salesperson: string
  date: string
  discount: number
  discount_total?: number
  subtotal?: number
  vat_amount?: number
  grandTotal: number
  status: string // 'Draft', 'Pending Approval', 'Approved', 'Rejected', 'Sent', 'Customer Accepted', 'Completed', 'Cancelled'
  items?: any[]
  remarks?: string
  paymentTerms?: string
  deliveryTerms?: string
  created_at?: string
}

const INITIAL_QUOTATIONS: Quotation[] = [
  {
    id: 'QT-1001',
    customerName: 'Al Muhaidib Kitchens',
    salesperson: 'Ahmad Al Rashid',
    date: '2026-09-10',
    discount: 5,
    grandTotal: 14500.00,
    status: 'Completed',
  },
  {
    id: 'QT-1002',
    customerName: 'Raha Kitchen Solutions',
    salesperson: 'Ahmad Al Rashid',
    date: '2026-09-11',
    discount: 8,
    grandTotal: 8900.00,
    status: 'Pending Approval',
  },
  {
    id: 'QT-1003',
    customerName: 'Eastern Kitchens Factory',
    salesperson: 'Abdul Khabeer',
    date: '2026-09-12',
    discount: 0,
    grandTotal: 22300.00,
    status: 'Approved',
  },
]

type QuotationContextType = {
  quotations: Quotation[]
  addQuotation: (q: Quotation) => Promise<void>
  updateStatus: (id: string, status: string) => Promise<void>
  deleteQuotation: (id: string) => Promise<void>
  refreshQuotations: () => Promise<void>
}

const QuotationContext = createContext<QuotationContextType | undefined>(undefined)

export function QuotationProvider({ children }: { children: ReactNode }) {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoaded, setIsLoaded] = useState(false)

  // Fetch quotations from server persistent store (/api/quotations)
  const fetchQuotationsFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/quotations')
      if (res.ok) {
        const data = await res.json()
        if (data?.quotations && Array.isArray(data.quotations) && data.quotations.length > 0) {
          setQuotations(data.quotations)
          try {
            localStorage.setItem('global_quotations_v2', JSON.stringify(data.quotations))
          } catch {}
        }
      }
    } catch (err) {
      console.error('Error fetching quotations from server API:', err)
    }
  }, [])

  const fetchQuotationsFromSupabase = useCallback(async () => {
    // Always fetch from Supabase DB via Server Action — works cross-device & in demo mode
    try {
      const dbRes = await fetchQuotationsFromDB()
      if (dbRes.success && dbRes.quotations && dbRes.quotations.length > 0) {
        const formatted = dbRes.quotations as Quotation[]
        let merged = formatted
        try {
          const currentLocal = JSON.parse(localStorage.getItem('global_quotations_v2') || '[]')
          if (Array.isArray(currentLocal) && currentLocal.length > 0) {
            const extraLocal = currentLocal.filter((lq: Quotation) =>
              !formatted.some(fq => fq.id === lq.id)
            )
            merged = [...formatted, ...extraLocal]
          }
        } catch {}

        setQuotations(merged)
        try {
          localStorage.setItem('global_quotations_v2', JSON.stringify(merged))
        } catch {}
        return
      }
    } catch (err) {
      console.error('Error fetching quotations from Supabase:', err)
    }

    // Fallback: fetch from local server JSON (when Supabase has 0 rows or is unreachable)
    await fetchQuotationsFromServer()
  }, [fetchQuotationsFromServer])

  useEffect(() => {
    // 1. Initial load from local storage (instant render)
    try {
      const stored = localStorage.getItem('global_quotations_v2')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setQuotations(parsed)
        }
      }
    } catch {}
    setIsLoaded(true)

    // 2. Immediately fetch from BOTH server JSON and Supabase DB on mount
    fetchQuotationsFromSupabase()

    // 3. Poll Supabase DB every 5 seconds so Admin always sees Salesperson quotations
    //    (Supabase is the source of truth — works across devices, tabs, and Vercel deployments)
    const pollInterval = setInterval(() => {
      fetchQuotationsFromSupabase()
    }, 5000)

    // 4. Sync immediately when window is refocused or visible
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchQuotationsFromSupabase()
      }
    }
    window.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    // 5. Cross-tab sync in same browser
    const handleSync = () => {
      try {
        const saved = localStorage.getItem('global_quotations_v2')
        if (saved) {
          setQuotations(JSON.parse(saved))
        }
      } catch {}
    }
    window.addEventListener('storage', handleSync)

    return () => {
      clearInterval(pollInterval)
      window.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      window.removeEventListener('storage', handleSync)
    }
  }, [fetchQuotationsFromSupabase])

  const addQuotation = async (q: Quotation) => {
    // 1. Optimistic UI state update
    setQuotations(prev => {
      const filtered = prev.filter(existing => existing.id !== q.id)
      const updated = [q, ...filtered]
      try {
        localStorage.setItem('global_quotations_v2', JSON.stringify(updated))
      } catch {}
      return updated
    })

    // 2. Save directly to server persistent JSON store (/api/quotations)
    try {
      const res = await fetch('/api/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', quotation: q }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.quotations) {
          setQuotations(data.quotations)
          try {
            localStorage.setItem('global_quotations_v2', JSON.stringify(data.quotations))
          } catch {}
        }
      }
    } catch (e) {
      console.error('Failed to save quotation to server API:', e)
    }

    // 3. Reliable Server Action Sync to Supabase
    // Uses service role to ensure all quotations are immediately saved and visible to Admin,
    // regardless of whether the user signed in with demo cookie or Supabase auth.
    try {
      const dbResult = await saveQuotationToDB(q)
      if (dbResult?.success) {
        // Re-fetch so Supabase quotation number and UUID are reflected
        setTimeout(() => fetchQuotationsFromSupabase(), 800)
      } else {
        console.warn('saveQuotationToDB note:', dbResult?.error)
      }
    } catch (dbErr) {
      console.error('Failed to sync quotation to Supabase via server action:', dbErr)
    }
  }

  const updateStatus = async (id: string, status: string) => {
    const previousStatus = quotations.find(q => q.id === id)?.status

    // 1. Optimistic UI update
    setQuotations(prev => {
      const updated = prev.map(q => q.id === id ? { ...q, status } : q)
      try {
        localStorage.setItem('global_quotations_v2', JSON.stringify(updated))
      } catch {}
      return updated
    })

    // 2. Persist to server API (/api/quotations)
    try {
      await fetch('/api/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'updateStatus', id, status }),
      })
    } catch (e) {
      console.error('Failed to update quotation status on server API:', e)
    }

    // 3. Call server action for Supabase DB, then refresh quotations & live product stock
    try {
      await updateQuotationStatusInDB(id, status)
      setTimeout(() => fetchQuotationsFromSupabase(), 500)
      if (status === 'Completed') {
        setTimeout(() => window.dispatchEvent(new Event('refresh_products_from_db')), 600)
      }
    } catch {}

    // 4. Deduct stock in local server API when Quotation is Completed (skip if already Completed)
    if ((status === 'Completed' || status === 'Customer Accepted') && previousStatus !== status) {
      const quotation = quotations.find(q => q.id === id)
      if (quotation?.items && quotation.items.length > 0) {
        for (const item of quotation.items) {
          const product = item.product || {}
          const color = String(item.color || '').trim().toUpperCase()
          const qty = Number(item.qty || item.quantity || 0)
          const pId = product.id || product.sku
          if (pId && color && qty > 0) {
            try {
              await fetch('/api/products', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'deductStock', productId: pId, color, qty }),
              })
            } catch {}
          }
        }
      }
    }

    // 5. Broadcast notification on status change so all connected devices are notified
    try {
      const targetQ = quotations.find(q => q.id === id)
      let notifPayload: any = null
      if (status === 'Admin Accepted' || status === 'Approved') {
        notifPayload = {
          type: 'quotation_approved',
          targetRole: 'salesperson',
          title: 'Quotation Approved',
          message: `Admin approved quotation ${id} for ${targetQ?.customerName || 'Customer'}.`,
          quotationId: id,
          customerName: targetQ?.customerName,
          salespersonName: targetQ?.salesperson,
          link: '/quotations',
        }
      } else if (status === 'Rejected') {
        notifPayload = {
          type: 'quotation_rejected',
          targetRole: 'salesperson',
          title: 'Quotation Rejected',
          message: `Admin rejected quotation ${id} for ${targetQ?.customerName || 'Customer'}.`,
          quotationId: id,
          customerName: targetQ?.customerName,
          salespersonName: targetQ?.salesperson,
          link: '/quotations',
        }
      } else if (status === 'Completed') {
        notifPayload = {
          type: 'quotation_completed',
          targetRole: 'all',
          title: 'Order Completed',
          message: `Quotation ${id} for ${targetQ?.customerName || 'Customer'} was marked as Completed.`,
          quotationId: id,
          customerName: targetQ?.customerName,
          salespersonName: targetQ?.salesperson,
          link: '/quotations',
        }
      }

      if (notifPayload) {
        fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'add', notification: notifPayload }),
        }).catch(() => {})
      }
    } catch {}
  }

  const deleteQuotation = async (id: string) => {
    const targetQ = quotations.find(q => q.id === id)

    setQuotations(prev => {
      const updated = prev.filter(q => q.id !== id)
      try {
        localStorage.setItem('global_quotations_v2', JSON.stringify(updated))
      } catch {}
      return updated
    })

    try {
      await fetch('/api/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id }),
      })
    } catch (e) {
      console.error('Failed to delete quotation on server API:', e)
    }

    try {
      await deleteQuotationInDB(id)
      if (targetQ?.status === 'Completed') {
        setTimeout(() => window.dispatchEvent(new Event('refresh_products_from_db')), 500)
      }
    } catch {}
  }

  return (
    <QuotationContext.Provider
      value={{
        quotations,
        addQuotation,
        updateStatus,
        deleteQuotation,
        refreshQuotations: fetchQuotationsFromSupabase,
      }}
    >
      {children}
    </QuotationContext.Provider>
  )
}

export function useQuotations() {
  const context = useContext(QuotationContext)
  if (context === undefined) {
    throw new Error('useQuotations must be used within a QuotationProvider')
  }
  return context
}
