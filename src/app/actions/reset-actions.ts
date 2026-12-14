'use server'

import { createClient } from '@supabase/supabase-js'
import { getCurrentProfile } from '@/lib/supabase/auth'
import fs from 'fs'
import path from 'path'

export async function resetAllDataInDB(): Promise<{ success: boolean; error?: string }> {
  // 1. Verify caller is an authenticated admin
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== 'admin') {
    return { success: false, error: 'Unauthorized: only an admin can reset all data.' }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    return { success: false, error: 'Missing Supabase server configuration.' }
  }

  const supabase = createClient(url, key)
  const EMPTY_UUID = '00000000-0000-0000-0000-000000000000'

  try {
    // 2. Delete all rows in foreign-key-safe order (preserves auth.users & public.profiles)
    const tablesInOrder = [
      'discount_approvals',
      'quotation_items',
      'quotations',
      'product_variants',
      'products',
      'customers',
    ]

    for (const table of tablesInOrder) {
      const { error } = await supabase.from(table).delete().neq('id', EMPTY_UUID)
      if (error) {
        return { success: false, error: `Failed to clear ${table}: ${error.message}` }
      }
    }

    // 3. Best-effort clear product-images storage bucket files
    try {
      const { data: rootEntries } = await supabase.storage.from('product-images').list('', { limit: 1000 })
      if (rootEntries && rootEntries.length > 0) {
        const filesToRemove: string[] = []
        for (const entry of rootEntries) {
          if (entry.id) {
            filesToRemove.push(entry.name)
          } else {
            // Subfolder (e.g. products/)
            const { data: subFiles } = await supabase.storage.from('product-images').list(entry.name, { limit: 1000 })
            if (subFiles && subFiles.length > 0) {
              for (const f of subFiles) {
                if (f.id) filesToRemove.push(`${entry.name}/${f.name}`)
              }
            }
          }
        }
        if (filesToRemove.length > 0) {
          await supabase.storage.from('product-images').remove(filesToRemove)
        }
      }
    } catch {}

    // 4. Best-effort clear local JSON fallback files (no-op on read-only Vercel fs)
    try {
      const dataDir = path.join(process.cwd(), 'data')
      if (fs.existsSync(dataDir)) {
        for (const file of ['products.json', 'quotations.json', 'customers.json', 'notifications.json']) {
          const filePath = path.join(dataDir, file)
          if (fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, '[]', 'utf-8')
          }
        }
      }
    } catch {}

    return { success: true }
  } catch (err: any) {
    console.error('resetAllDataInDB error:', err)
    return { success: false, error: err?.message || 'Failed to reset project data.' }
  }
}
