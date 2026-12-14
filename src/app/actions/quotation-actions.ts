'use server'

import { createClient } from '@supabase/supabase-js'

async function findQuotationById(supabase: any, id: string): Promise<{ id: string; status: string } | null> {
  if (/^QT-\d+$/.test(id)) {
    const qNum = parseInt(id.replace('QT-', '')) - 1000
    if (!isNaN(qNum) && qNum > 0) {
      const { data } = await supabase
        .from('quotations')
        .select('id, status')
        .eq('quotation_number', qNum)
        .maybeSingle()
      return data
    }
  } else if (id.length > 20) {
    const { data } = await supabase
      .from('quotations')
      .select('id, status')
      .eq('id', id)
      .maybeSingle()
    return data
  }
  return null
}

async function adjustQuotationVariantStock(supabase: any, quotationId: string, direction: 1 | -1) {
  const { data: items } = await supabase
    .from('quotation_items')
    .select('product_variant_id, quantity')
    .eq('quotation_id', quotationId)

  if (!items || items.length === 0) return

  for (const item of items) {
    if (!item.product_variant_id || !item.quantity) continue
    const { data: variant } = await supabase
      .from('product_variants')
      .select('id, stock_quantity')
      .eq('id', item.product_variant_id)
      .maybeSingle()

    if (variant) {
      const newStock = Math.max(0, (Number(variant.stock_quantity) || 0) + direction * Number(item.quantity))
      await supabase
        .from('product_variants')
        .update({ stock_quantity: newStock })
        .eq('id', variant.id)
    }
  }
}

export async function updateQuotationStatusInDB(id: string, status: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    console.error("Missing Supabase Service Role Key")
    return false
  }

  // Use service role key to bypass RLS policies that restrict updating non-Draft quotations
  const supabase = createClient(url, key)

  try {
    const existingQuotation = await findQuotationById(supabase, id)
    if (!existingQuotation) {
      return false
    }

    const { error } = await supabase
      .from('quotations')
      .update({ status })
      .eq('id', existingQuotation.id)

    if (error) {
      console.error('Error updating quotation status:', error)
      return false
    }

    // Deduct stock from product_variants when transitioning into Completed (prevent double deduction)
    if (status === 'Completed' && existingQuotation.status !== 'Completed') {
      await adjustQuotationVariantStock(supabase, existingQuotation.id, -1)
    }

    return true
  } catch (err) {
    console.error('Failed to update quotation status in Supabase:', err)
    return false
  }
}

export async function deleteQuotationInDB(id: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    console.error("Missing Supabase Service Role Key")
    return false
  }

  const supabase = createClient(url, key)

  try {
    const existingQuotation = await findQuotationById(supabase, id)
    if (!existingQuotation) {
      return true
    }

    // Restore deducted stock if the deleted quotation had been Completed
    if (existingQuotation.status === 'Completed') {
      await adjustQuotationVariantStock(supabase, existingQuotation.id, 1)
    }

    const { error } = await supabase.from('quotations').delete().eq('id', existingQuotation.id)
    if (error) {
      console.error('Error deleting quotation:', error)
      return false
    }

    return true
  } catch (err) {
    console.error('Failed to delete quotation from Supabase:', err)
    return false
  }
}

export async function saveQuotationToDB(q: any) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    console.error("Missing Supabase URL or Service Role Key in saveQuotationToDB")
    return { success: false, error: "Missing Supabase configuration" }
  }

  const supabase = createClient(url, key)

  try {
    const isUuid = (val: any) =>
      typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)

    // 1. Determine salesperson profile id
    let salespersonId = isUuid(q.salesperson_id) ? q.salesperson_id : null
    if (!salespersonId) {
      // Find a salesperson profile or fallback to any active profile
      const { data: salesProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('role', 'salesperson')
        .limit(1)
        .maybeSingle()
      
      if (salesProfile) {
        salespersonId = salesProfile.id
      } else {
        const { data: anyProfile } = await supabase.from('profiles').select('id').limit(1).maybeSingle()
        salespersonId = anyProfile?.id
      }
    }

    if (!salespersonId) {
      return { success: false, error: "No profile found in Supabase to link quotation" }
    }

    // 2. Resolve or create customer in Supabase (handles temporary IDs like "new-..." or "CUST-...")
    let customerUuid: string | null = isUuid(q.customer_id) ? q.customer_id : null
    const customerName = q.customerName || q.customer?.name || 'Walk-in Customer'

    if (!customerUuid) {
      const { data: foundCust } = await supabase
        .from('customers')
        .select('id')
        .ilike('name', customerName)
        .limit(1)
        .maybeSingle()

      if (foundCust) {
        customerUuid = foundCust.id
      } else {
        const { data: newCust, error: cErr } = await supabase.from('customers').insert({
          name: customerName,
          mobile_no: q.customer?.mobile_no || null,
          email: q.customer?.email || null,
          address: q.customer?.address || null,
          created_by: salespersonId,
        }).select('id').single()

        if (cErr) {
          console.error("Failed to create customer:", cErr)
        }
        customerUuid = newCust?.id || null
      }
    }

    if (!customerUuid) {
      return { success: false, error: "Could not resolve customer in Supabase" }
    }

    // 3. Map status to valid database enum
    let dbStatus = q.status || 'Draft'
    if (dbStatus === 'Approved') {
      dbStatus = 'Admin Accepted'
    }

    const subtotal = Number(q.subtotal) || Number(q.grandTotal) || 0
    const grandTotal = Number(q.grandTotal) || 0
    const discountSarAmount = Number(q.discount_total) || 0
    const vatAmount = Number(q.vat_amount) || (grandTotal - (grandTotal / 1.15))
    const netAmount = Number(q.netAmount) || (grandTotal / 1.15)

    // 4. Insert into quotations table
    const { data: insertedQuotation, error: qErr } = await supabase.from('quotations').insert({
      customer_id: customerUuid,
      salesperson_id: salespersonId,
      status: dbStatus,
      subtotal: subtotal,
      discount_total: discountSarAmount,
      net_amount: netAmount,
      vat_rate: 15.00,
      vat_amount: vatAmount,
      grand_total: grandTotal,
      payment_terms: q.paymentTerms || null,
      delivery_terms: q.deliveryTerms || null,
      remarks: q.remarks || null,
    }).select('id, quotation_number').single()

    if (qErr) {
      console.error("Error inserting quotation to Supabase:", qErr)
      return { success: false, error: qErr.message }
    }

    // 5. Insert quotation items if present
    if (insertedQuotation && q.items && Array.isArray(q.items) && q.items.length > 0) {
      for (const item of q.items) {
        try {
          const product = item.product || {}
          const color = (item.color || product.variants?.[0]?.color || 'WHITE').toUpperCase()
          const isBW = color === 'BLACK' || color === 'WHITE'
          const colorAwarePrice = isBW
            ? (Number(product.price_bw) || Number(product.price) || 0)
            : (Number(product.price_colored) || Number(product.price_bw) || Number(product.price) || 0)
          const unitPrice = Number(item.unitPrice) || Number(item.unit_price_snapshot) || Number(item.price) || colorAwarePrice
          const qty = Number(item.qty) || Number(item.quantity) || 1
          const discountPct = Number(item.discount) || Number(item.discount_percentage) || 0
          const discountAmt = unitPrice * qty * (discountPct / 100)
          const lineAmount = Number(item.line_amount) || (unitPrice * qty - discountAmt)

          let variantId: string | null = null
          const productSku = product.sku || product.item_no || ''

          if (productSku) {
            const { data: dbProduct } = await supabase
              .from('products')
              .select('id')
              .eq('item_no', productSku)
              .maybeSingle()

            if (dbProduct) {
              const { data: dbVariant } = await supabase
                .from('product_variants')
                .select('id')
                .eq('product_id', dbProduct.id)
                .ilike('color', color)
                .maybeSingle()

              variantId = dbVariant?.id || null
            }
          }

          if (variantId) {
            await supabase.from('quotation_items').insert({
              quotation_id: insertedQuotation.id,
              product_variant_id: variantId,
              quantity: qty,
              unit_price_snapshot: unitPrice,
              discount_percentage: discountPct,
              discount_amount: discountAmt,
              line_amount: lineAmount,
            })
          }
        } catch (itemErr) {
          console.error("Error inserting quotation item:", itemErr)
        }
      }
    }

    // 6. Insert discount approval if pending
    const maxDiscountPct = Number(q.discount) || 0
    if (dbStatus === 'Pending Approval' || maxDiscountPct > 25) {
      await supabase.from('discount_approvals').insert({
        quotation_id: insertedQuotation.id,
        status: 'Pending',
      })
    }

    return { 
      success: true, 
      id: insertedQuotation.id, 
      quotationNumber: insertedQuotation.quotation_number 
    }
  } catch (err: any) {
    console.error("saveQuotationToDB caught error:", err)
    return { success: false, error: err.message }
  }
}

/**
 * Fetch all quotations from Supabase using the service role key so Admin
 * sees every salesperson's quotations regardless of demo/auth cookie mode.
 */
export async function fetchQuotationsFromDB() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    return { success: false, error: "Missing Supabase configuration" }
  }

  const supabase = createClient(url, key)

  try {
    const { data: dbQuotations, error } = await supabase
      .from('quotations')
      .select(`
        id,
        quotation_number,
        customer_id,
        salesperson_id,
        status,
        subtotal,
        discount_total,
        net_amount,
        vat_amount,
        grand_total,
        payment_terms,
        delivery_terms,
        remarks,
        created_at,
        customers (
          id,
          name,
          mobile_no,
          email,
          address
        ),
        profiles (
          id,
          full_name,
          email
        ),
        quotation_items (
          id,
          product_variant_id,
          quantity,
          unit_price_snapshot,
          discount_percentage,
          discount_amount,
          line_amount,
          product_variants (
            id,
            color,
            image_url,
            products (
              id,
              item_no,
              description,
              arabic_description,
              image_url
            )
          )
        )
      `)
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, error: error.message }
    }

    const formatted = (dbQuotations || []).map((q: any) => {
      const qNumber = q.quotation_number ? `QT-${1000 + q.quotation_number}` : q.id.substring(0, 8).toUpperCase()
      const cust = q.customers || {}
      const customerObj = {
        id: cust.id || q.customer_id,
        name: cust.name || 'Customer',
        contact_person: cust.name || 'Customer',
        contact: cust.name || 'Customer',
        mobile_no: cust.mobile_no || '',
        email: cust.email || '',
        address: cust.address || '',
        vat_no: '',
        cr_no: '',
        orders: 0
      }

      const rawItems = q.quotation_items || []
      const mappedItems = rawItems.map((item: any) => {
        const variant = item.product_variants || {}
        const prod = variant.products || {}
        const unitPrice = Number(item.unit_price_snapshot) || Number(prod.unit_price) || 0
        const qty = Number(item.quantity) || 1
        const discPct = Number(item.discount_percentage) || 0
        const discAmt = Number(item.discount_amount) || (unitPrice * qty * (discPct / 100))
        const lineAmt = Number(item.line_amount) || (unitPrice * qty - discAmt)
        const colorName = variant.color || 'WHITE'
        const priceBw = unitPrice
        const priceCol = Number((unitPrice * 1.15).toFixed(2))
        const resolvedImg = variant.image_url || prod.image_url || '/images/cup_saucer.png'

        return {
          id: item.id,
          productId: prod.id || variant.id,
          productName: prod.description || 'Product',
          color: colorName,
          qty,
          quantity: qty,
          unitPrice: unitPrice,
          unit_price_snapshot: unitPrice,
          discount_percentage: discPct,
          discount_amount: discAmt,
          line_amount: lineAmt,
          product: {
            id: prod.id || variant.id,
            name_en: prod.description || 'Product',
            name_ar: prod.arabic_description || prod.description || 'منتج',
            sku: prod.item_no || 'SKU',
            category: 'General',
            price_bw: priceBw,
            price_colored: priceCol,
            image_color: 'bg-slate-100',
            base_image_url: resolvedImg,
            image_url: resolvedImg,
            variants: [
              { color: colorName, stock: 100, sales: 0, image_url: variant.image_url || undefined }
            ]
          }
        }
      })

      const maxItemDiscount = mappedItems.length > 0
        ? Math.max(...mappedItems.map((it: any) => Number(it.discount_percentage) || 0))
        : 0

      return {
        id: qNumber,
        customer_id: q.customer_id,
        customerName: cust.name || 'Customer',
        customer: customerObj,
        salesperson_id: q.salesperson_id,
        salesperson: q.profiles?.full_name || 'Ahmad Al Rashid',
        date: q.created_at ? new Date(q.created_at).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        discount: maxItemDiscount,
        discount_total: Number(q.discount_total) || 0,
        subtotal: Number(q.subtotal) || 0,
        vat_amount: Number(q.vat_amount) || 0,
        grandTotal: Number(q.grand_total) || 0,
        status: q.status || 'Draft',
        remarks: q.remarks || '',
        paymentTerms: q.payment_terms || 'Payment within 30 days',
        deliveryTerms: q.delivery_terms || 'Standard Delivery',
        created_at: q.created_at,
        items: mappedItems,
      }
    })

    return { success: true, quotations: formatted }
  } catch (err: any) {
    console.error("fetchQuotationsFromDB error:", err)
    return { success: false, error: err?.message || 'Failed to fetch quotations' }
  }
}
