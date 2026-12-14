'use client'

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react'
import {
  fetchCustomersFromDB,
  saveCustomerToDB,
  updateCustomerInDB,
  deleteCustomerInDB,
} from '@/app/actions/customer-actions'

export type Customer = {
  id: string
  name: string
  nameAr?: string
  contact_person: string
  mobile_no: string
  email: string
  address?: string
  vat_no?: string
  cr_no?: string
  vat?: string
  cr?: string
  notes?: string
  orders: number
}

type CustomerContextType = {
  customers: Customer[]
  addCustomer: (c: Customer) => Promise<void>
  updateCustomer: (c: Customer) => Promise<void>
  deleteCustomer: (id: string) => Promise<void>
  refreshCustomers: () => Promise<void>
}

const CustomerContext = createContext<CustomerContextType | undefined>(undefined)

export function CustomerProvider({ children }: { children: ReactNode }) {
  const [customers, setCustomers] = useState<Customer[]>([])

  const fetchCustomersFromSupabase = useCallback(async () => {
    try {
      const dbRes = await fetchCustomersFromDB()
      if (dbRes.success && Array.isArray(dbRes.customers)) {
        setCustomers(dbRes.customers)
        try {
          localStorage.setItem('global_customers', JSON.stringify(dbRes.customers))
        } catch {}
      }
    } catch (err) {
      console.error('Error fetching customers from Supabase:', err)
    }
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('global_customers')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setCustomers(parsed)
      }
    } catch {}

    fetchCustomersFromSupabase()

    const pollInterval = setInterval(() => {
      fetchCustomersFromSupabase()
    }, 5000)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchCustomersFromSupabase()
      }
    }
    window.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    return () => {
      clearInterval(pollInterval)
      window.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
    }
  }, [fetchCustomersFromSupabase])

  const addCustomer = async (c: Customer) => {
    setCustomers(prev => [c, ...prev.filter(ex => ex.id !== c.id)])
    const res = await saveCustomerToDB(c)
    if (res.success) {
      await fetchCustomersFromSupabase()
    }
  }

  const updateCustomer = async (c: Customer) => {
    setCustomers(prev => prev.map(ex => (ex.id === c.id ? c : ex)))
    const res = await updateCustomerInDB(c)
    if (res.success) {
      await fetchCustomersFromSupabase()
    }
  }

  const deleteCustomer = async (id: string) => {
    setCustomers(prev => prev.filter(c => c.id !== id))
    const res = await deleteCustomerInDB(id)
    if (res.success) {
      await fetchCustomersFromSupabase()
    }
  }

  return (
    <CustomerContext.Provider
      value={{
        customers,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        refreshCustomers: fetchCustomersFromSupabase,
      }}
    >
      {children}
    </CustomerContext.Provider>
  )
}

export function useCustomers() {
  const context = useContext(CustomerContext)
  if (context === undefined) {
    throw new Error('useCustomers must be used within a CustomerProvider')
  }
  return context
}
