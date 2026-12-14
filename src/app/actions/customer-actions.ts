'use server'

import { createClient } from '@supabase/supabase-js'

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key)
}

function isUuid(val: string | undefined | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))
}

export async function fetchCustomersFromDB() {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    const { data: customers, error } = await supabase
      .from('customers')
      .select('id, name, address, mobile_no, email, account_dept_phone, account_dept_email, vat_no, cr_no, created_at')
      .order('created_at', { ascending: false })

    if (error) return { success: false, error: error.message }

    // Count real quotations per customer
    const orderCounts: Record<string, number> = {}
    const { data: qRows } = await supabase.from('quotations').select('customer_id')
    if (qRows) {
      for (const q of qRows) {
        if (q.customer_id) orderCounts[q.customer_id] = (orderCounts[q.customer_id] || 0) + 1
      }
    }

    const formatted = (customers || []).map((c: any) => ({
      id: c.id,
      name: c.name,
      contact_person: c.name,
      mobile_no: c.mobile_no || '',
      email: c.email || '',
      address: c.address || '',
      vat_no: c.vat_no || '',
      cr_no: c.cr_no || '',
      orders: orderCounts[c.id] || 0,
    }))

    return { success: true, customers: formatted }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to fetch customers' }
  }
}

export async function saveCustomerToDB(c: any) {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    const { data, error } = await supabase
      .from('customers')
      .insert({
        name: c.name,
        address: c.address || null,
        mobile_no: c.mobile_no || null,
        email: c.email || null,
        account_dept_phone: c.account_dept_phone || null,
        account_dept_email: c.account_dept_email || null,
        vat_no: c.vat_no || null,
        cr_no: c.cr_no || null,
      })
      .select('id')
      .single()

    if (error) return { success: false, error: error.message }
    return { success: true, id: data?.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save customer' }
  }
}

export async function updateCustomerInDB(c: any) {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }
  if (!isUuid(c.id)) return { success: false, error: 'Invalid customer ID' }

  try {
    const { error } = await supabase
      .from('customers')
      .update({
        name: c.name,
        address: c.address || null,
        mobile_no: c.mobile_no || null,
        email: c.email || null,
        vat_no: c.vat_no || null,
        cr_no: c.cr_no || null,
      })
      .eq('id', c.id)

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update customer' }
  }
}

export async function deleteCustomerInDB(id: string) {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }
  if (!isUuid(id)) return { success: false, error: 'Invalid customer ID' }

  try {
    const { error } = await supabase.from('customers').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete customer' }
  }
}
