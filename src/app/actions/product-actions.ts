'use server'

import { createClient } from '@supabase/supabase-js'
import { INITIAL_PRODUCTS, Product, ProductVariant } from '@/lib/initial-products'

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key)
}

function isUuid(val: string | undefined | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))
}

/**
 * Fetch all products and their variants from Supabase using the service role key,
 * so both Admin and Sales see the latest products and images regardless of auth mode.
 */
export async function fetchProductsFromDB(): Promise<{ success: boolean; products?: Product[]; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    let { data: dbProducts, error } = await supabase
      .from('products')
      .select(`
        id,
        item_no,
        description,
        arabic_description,
        category,
        unit_price,
        image_url,
        created_at,
        product_variants (
          id,
          color,
          stock_quantity,
          image_url
        )
      `)
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, error: error.message }
    }

    if (!dbProducts || dbProducts.length === 0) {
      return { success: true, products: [] }
    }

    // Aggregate total sold quantity per variant from Completed quotations
    const salesByVariantId: Record<string, number> = {}
    try {
      const { data: soldItems } = await supabase
        .from('quotation_items')
        .select('product_variant_id, quantity, quotations!inner(status)')
        .eq('quotations.status', 'Completed')

      if (soldItems) {
        for (const row of soldItems as any[]) {
          if (row.product_variant_id) {
            salesByVariantId[row.product_variant_id] =
              (salesByVariantId[row.product_variant_id] || 0) + (Number(row.quantity) || 0)
          }
        }
      }
    } catch {}

    const formatted: Product[] = dbProducts.map((p: any) => {
      const initMatch = INITIAL_PRODUCTS.find(ip => ip.sku === p.item_no || ip.name_en === p.description)
      const firstVariantImg = p.product_variants?.find((v: any) => v.image_url)?.image_url
      const resolvedImage = p.image_url || firstVariantImg || initMatch?.image_url || '/images/cup_saucer.png'

      return {
        id: p.id,
        sku: p.item_no,
        name_en: p.description,
        name_ar: p.arabic_description || p.description,
        category: p.category || 'General',
        price_bw: Number(p.unit_price) || 10,
        price_colored: Number((Number(p.unit_price) * 1.15).toFixed(2)),
        image_color: initMatch?.image_color || 'bg-slate-100',
        base_image_url: resolvedImage,
        image_url: resolvedImage,
        variants: p.product_variants && p.product_variants.length > 0
          ? p.product_variants.map((v: any) => ({
              id: v.id,
              color: v.color,
              stock: Number(v.stock_quantity) || 0,
              sales: salesByVariantId[v.id] || 0,
              image_url: v.image_url || undefined,
            }))
          : (initMatch?.variants || [
              { color: 'WHITE', stock: 50, sales: 0 },
              { color: 'BLACK', stock: 30, sales: 0 },
            ]),
      }
    })

    return { success: true, products: formatted }
  } catch (err: any) {
    console.error('fetchProductsFromDB error:', err)
    return { success: false, error: err?.message || 'Failed to fetch products' }
  }
}

/**
 * Save (upsert) a product and its variants to Supabase.
 */
export async function saveProductToDB(product: Product): Promise<{ success: boolean; id?: string; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    const imageUrl = product.image_url || product.base_image_url || null
    const { data: productData, error: productError } = await supabase
      .from('products')
      .upsert(
        {
          item_no: product.sku,
          description: product.name_en,
          arabic_description: product.name_ar || product.name_en,
          category: product.category || 'General',
          unit_price: Number(product.price_bw) || 0,
          image_url: imageUrl,
        },
        { onConflict: 'item_no' }
      )
      .select('id')
      .single()

    if (productError || !productData) {
      return { success: false, error: productError?.message || 'Failed to upsert product' }
    }

    if (product.variants && product.variants.length > 0) {
      for (const v of product.variants) {
        const { data: existingVar } = await supabase
          .from('product_variants')
          .select('id')
          .eq('product_id', productData.id)
          .ilike('color', v.color)
          .maybeSingle()

        const variantImg = v.image_url || imageUrl || null

        if (existingVar) {
          await supabase
            .from('product_variants')
            .update({
              stock_quantity: Number(v.stock) || 0,
              image_url: variantImg,
            })
            .eq('id', existingVar.id)
        } else {
          await supabase
            .from('product_variants')
            .insert({
              product_id: productData.id,
              color: v.color,
              stock_quantity: Number(v.stock) || 0,
              image_url: variantImg,
            })
        }
      }
    }

    return { success: true, id: productData.id }
  } catch (err: any) {
    console.error('saveProductToDB error:', err)
    return { success: false, error: err?.message || 'Failed to save product' }
  }
}

/**
 * Update an existing product and its variant stocks/images in Supabase.
 */
export async function updateProductInDB(product: Product): Promise<{ success: boolean; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    let productId = isUuid(product.id) ? product.id : null
    if (!productId && product.sku) {
      const { data: found } = await supabase
        .from('products')
        .select('id')
        .eq('item_no', product.sku)
        .maybeSingle()
      productId = found?.id || null
    }

    if (!productId) {
      // Product wasn't in Supabase yet — upsert it now
      const saved = await saveProductToDB(product)
      return { success: saved.success, error: saved.error }
    }

    const { error: updateErr } = await supabase
      .from('products')
      .update({
        description: product.name_en,
        arabic_description: product.name_ar || product.name_en,
        category: product.category || 'General',
        unit_price: Number(product.price_bw) || 0,
        image_url: product.image_url || product.base_image_url || null,
      })
      .eq('id', productId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    if (product.variants && product.variants.length > 0) {
      for (const v of product.variants) {
        const { data: existingVar } = await supabase
          .from('product_variants')
          .select('id')
          .eq('product_id', productId)
          .ilike('color', v.color)
          .maybeSingle()

        if (existingVar) {
          await supabase
            .from('product_variants')
            .update({
              stock_quantity: Number(v.stock) || 0,
              ...(v.image_url ? { image_url: v.image_url } : {}),
            })
            .eq('id', existingVar.id)
        } else {
          await supabase
            .from('product_variants')
            .insert({
              product_id: productId,
              color: v.color,
              stock_quantity: Number(v.stock) || 0,
              image_url: v.image_url || null,
            })
        }
      }
    }

    return { success: true }
  } catch (err: any) {
    console.error('updateProductInDB error:', err)
    return { success: false, error: err?.message || 'Failed to update product' }
  }
}

/**
 * Add or update a single color variant (with optional image) for a product in Supabase.
 */
export async function addVariantToDB(
  productIdOrSku: string,
  sku: string | undefined,
  variant: ProductVariant
): Promise<{ success: boolean; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    let productId = isUuid(productIdOrSku) ? productIdOrSku : null
    if (!productId && sku) {
      const { data: found } = await supabase
        .from('products')
        .select('id')
        .eq('item_no', sku)
        .maybeSingle()
      productId = found?.id || null
    }

    if (!productId) {
      return { success: false, error: 'Product not found in Supabase' }
    }

    const { data: existingVar } = await supabase
      .from('product_variants')
      .select('id')
      .eq('product_id', productId)
      .ilike('color', variant.color)
      .maybeSingle()

    if (existingVar) {
      const { error } = await supabase
        .from('product_variants')
        .update({
          stock_quantity: Number(variant.stock) || 0,
          ...(variant.image_url ? { image_url: variant.image_url } : {}),
        })
        .eq('id', existingVar.id)
      if (error) return { success: false, error: error.message }
      return { success: true }
    }

    const { error } = await supabase
      .from('product_variants')
      .insert({
        product_id: productId,
        color: variant.color,
        stock_quantity: Number(variant.stock) || 0,
        image_url: variant.image_url || null,
      })

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    console.error('addVariantToDB error:', err)
    return { success: false, error: err?.message || 'Failed to add variant' }
  }
}

/**
 * Delete a product from Supabase by UUID or SKU.
 */
export async function deleteProductInDB(productId: string, sku?: string): Promise<{ success: boolean; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    if (isUuid(productId)) {
      await supabase.from('products').delete().eq('id', productId)
    } else if (sku) {
      await supabase.from('products').delete().eq('item_no', sku)
    }
    return { success: true }
  } catch (err: any) {
    console.error('deleteProductInDB error:', err)
    return { success: false, error: err?.message || 'Failed to delete product' }
  }
}

/**
 * Deduct stock for a specific product variant in Supabase.
 */
export async function deductStockInDB(
  productIdOrSku: string,
  color: string,
  qty: number
): Promise<{ success: boolean; error?: string }> {
  const supabase = getAdminClient()
  if (!supabase) return { success: false, error: 'Missing Supabase configuration' }

  try {
    let productId = isUuid(productIdOrSku) ? productIdOrSku : null
    if (!productId) {
      const { data: found } = await supabase
        .from('products')
        .select('id')
        .eq('item_no', productIdOrSku)
        .maybeSingle()
      productId = found?.id || null
    }
    if (!productId) return { success: false, error: 'Product not found' }

    const { data: variant } = await supabase
      .from('product_variants')
      .select('id, stock_quantity')
      .eq('product_id', productId)
      .ilike('color', color)
      .maybeSingle()

    if (!variant) return { success: false, error: 'Variant not found' }

    const newStock = Math.max(0, (Number(variant.stock_quantity) || 0) - Number(qty))
    const { error } = await supabase
      .from('product_variants')
      .update({ stock_quantity: newStock })
      .eq('id', variant.id)

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to deduct stock' }
  }
}
