'use client'

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'
import { fetchQuotationsFromDB } from '@/app/actions/quotation-actions'

export type NotificationType =
  | 'quotation_created'
  | 'pending_approval'
  | 'quotation_approved'
  | 'quotation_rejected'
  | 'quotation_completed'
  | 'general'

export type AppNotification = {
  id: string
  type: NotificationType
  targetRole: 'admin' | 'salesperson' | 'all'
  title: string
  message: string
  quotationId?: string
  customerName?: string
  salespersonName?: string
  link: string
  createdAt: string
  read: boolean
}

const READ_IDS_KEY = 'notif_read_ids_v1'
const DELETED_IDS_KEY = 'notif_deleted_ids_v1'
const CACHE_KEY = 'global_notifications_v2'

function readIdSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const arr = JSON.parse(raw)
      if (Array.isArray(arr)) return new Set(arr)
    }
  } catch {}
  return new Set()
}

function writeIdSet(storageKey: string, ids: Set<string>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(ids)))
  } catch {}
}

function mapQuotationToNotification(q: any): AppNotification | null {
  const status = String(q.status || '')
  const qId = q.id
  const customer = q.customerName || 'Customer'
  const salesperson = q.salesperson || 'Salesperson'
  const total = Number(q.grandTotal || 0).toFixed(2)
  const createdAt = q.created_at || new Date().toISOString()
  const statusSlug = status.toLowerCase().replace(/\s+/g, '_')

  if (status === 'Pending Approval') {
    return {
      id: `notif-db-${qId}-${statusSlug}`,
      type: 'pending_approval',
      targetRole: 'admin',
      title: 'Discount Approval Required',
      message: `${salesperson} requested approval (${q.discount || 0}% discount) on ${qId} for ${customer} (SAR ${total}).`,
      quotationId: qId,
      customerName: customer,
      salespersonName: salesperson,
      link: '/admin/approvals',
      createdAt,
      read: false,
    }
  }

  if (status === 'Quotation Generated') {
    return {
      id: `notif-db-${qId}-${statusSlug}`,
      type: 'quotation_created',
      targetRole: 'admin',
      title: 'New Quotation Generated',
      message: `${salesperson} generated quotation ${qId} for ${customer} (SAR ${total}).`,
      quotationId: qId,
      customerName: customer,
      salespersonName: salesperson,
      link: `/admin/quotations/${qId}`,
      createdAt,
      read: false,
    }
  }

  if (status === 'Admin Accepted' || status === 'Approved') {
    return {
      id: `notif-db-${qId}-${statusSlug}`,
      type: 'quotation_approved',
      targetRole: 'salesperson',
      title: 'Quotation Approved by Admin',
      message: `Admin approved quotation ${qId} for ${customer}. You can now send it to the client.`,
      quotationId: qId,
      customerName: customer,
      salespersonName: salesperson,
      link: '/quotations',
      createdAt,
      read: false,
    }
  }

  if (status === 'Rejected') {
    return {
      id: `notif-db-${qId}-${statusSlug}`,
      type: 'quotation_rejected',
      targetRole: 'salesperson',
      title: 'Quotation Rejected',
      message: `Admin rejected quotation ${qId} for ${customer}. Please review and adjust.`,
      quotationId: qId,
      customerName: customer,
      salespersonName: salesperson,
      link: '/quotations',
      createdAt,
      read: false,
    }
  }

  if (status === 'Completed') {
    return {
      id: `notif-db-${qId}-${statusSlug}`,
      type: 'quotation_completed',
      targetRole: 'all',
      title: 'Order Completed',
      message: `Quotation ${qId} for ${customer} (SAR ${total}) has been marked as Completed.`,
      quotationId: qId,
      customerName: customer,
      salespersonName: salesperson,
      link: '/quotations',
      createdAt,
      read: false,
    }
  }

  return null
}

type NotificationContextType = {
  notifications: AppNotification[]
  unreadCount: (role: 'admin' | 'salesperson') => number
  addNotification: (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => void
  markAsRead: (id: string) => void
  markAllAsRead: (role: 'admin' | 'salesperson') => void
  deleteNotification: (id: string) => void
  clearAll: (role: 'admin' | 'salesperson') => void
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [isLoaded, setIsLoaded] = useState(false)

  const syncNotifications = useCallback(async () => {
    const readIds = readIdSet(READ_IDS_KEY)
    const deletedIds = readIdSet(DELETED_IDS_KEY)
    const dbDerived: AppNotification[] = []

    // 1. Derive live cross-device notifications from Supabase quotations
    try {
      const dbRes = await fetchQuotationsFromDB()
      if (dbRes.success && Array.isArray(dbRes.quotations)) {
        for (const q of dbRes.quotations) {
          const mapped = mapQuotationToNotification(q)
          if (mapped && !deletedIds.has(mapped.id)) {
            dbDerived.push({
              ...mapped,
              read: readIds.has(mapped.id),
            })
          }
        }
      }
    } catch (err) {
      console.error('Error syncing notifications from Supabase:', err)
    }

    // 2. Also fetch any local/server API notifications and merge without duplicating
    let serverList: AppNotification[] = []
    try {
      const res = await fetch('/api/notifications')
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data?.notifications)) {
          serverList = data.notifications
        }
      }
    } catch {}

    const merged: AppNotification[] = [...dbDerived]
    for (const sn of serverList) {
      if (deletedIds.has(sn.id)) continue
      const isDuplicateOfDb =
        sn.quotationId &&
        dbDerived.some(dn => dn.quotationId === sn.quotationId && dn.type === sn.type)
      if (!isDuplicateOfDb && !merged.some(m => m.id === sn.id)) {
        merged.push({
          ...sn,
          read: sn.read || readIds.has(sn.id),
        })
      }
    }

    merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    setNotifications(merged)
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(merged))
    } catch {}
  }, [])

  // Initial load and polling
  useEffect(() => {
    try {
      const stored = localStorage.getItem(CACHE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setNotifications(parsed)
        }
      }
    } catch {}
    setIsLoaded(true)

    syncNotifications()

    // Poll every 5 seconds so Admin and Sales stay in sync across devices & Vercel
    const pollInterval = setInterval(() => {
      syncNotifications()
    }, 5000)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNotifications()
      }
    }
    window.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === CACHE_KEY && e.newValue) {
        try {
          setNotifications(JSON.parse(e.newValue))
        } catch {}
      }
    }
    window.addEventListener('storage', handleStorageChange)

    return () => {
      clearInterval(pollInterval)
      window.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [syncNotifications])

  useEffect(() => {
    if (isLoaded) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(notifications))
      } catch {}
    }
  }, [notifications, isLoaded])

  const addNotification = (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
    const newNotif: AppNotification = {
      ...n,
      id: 'notif-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString(),
      read: false,
    }
    setNotifications(prev => {
      const withoutDup = n.quotationId
        ? prev.filter(existing => !(existing.quotationId === n.quotationId && existing.type === n.type))
        : prev
      return [newNotif, ...withoutDup]
    })

    fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', notification: newNotif }),
    }).catch(() => {})
  }

  const markAsRead = (id: string) => {
    const readIds = readIdSet(READ_IDS_KEY)
    readIds.add(id)
    writeIdSet(READ_IDS_KEY, readIds)

    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, read: true } : n))
    )
    fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'markAsRead', id }),
    }).catch(() => {})
  }

  const markAllAsRead = (role: 'admin' | 'salesperson') => {
    const readIds = readIdSet(READ_IDS_KEY)
    setNotifications(prev =>
      prev.map(n => {
        if (n.targetRole === role || n.targetRole === 'all') {
          readIds.add(n.id)
          return { ...n, read: true }
        }
        return n
      })
    )
    writeIdSet(READ_IDS_KEY, readIds)

    fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'markAllAsRead', role }),
    }).catch(() => {})
  }

  const deleteNotification = (id: string) => {
    const deletedIds = readIdSet(DELETED_IDS_KEY)
    deletedIds.add(id)
    writeIdSet(DELETED_IDS_KEY, deletedIds)

    setNotifications(prev => prev.filter(n => n.id !== id))
    fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id }),
    }).catch(() => {})
  }

  const clearAll = (role: 'admin' | 'salesperson') => {
    const deletedIds = readIdSet(DELETED_IDS_KEY)
    setNotifications(prev => {
      const remaining: AppNotification[] = []
      for (const n of prev) {
        if (n.targetRole === role || n.targetRole === 'all') {
          deletedIds.add(n.id)
        } else {
          remaining.push(n)
        }
      }
      return remaining
    })
    writeIdSet(DELETED_IDS_KEY, deletedIds)

    fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clearAll', role }),
    }).catch(() => {})
  }

  const unreadCount = (role: 'admin' | 'salesperson') => {
    return notifications.filter(
      n => !n.read && (n.targetRole === role || n.targetRole === 'all')
    ).length
  }

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        addNotification,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearAll,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const context = useContext(NotificationContext)
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider')
  }
  return context
}
