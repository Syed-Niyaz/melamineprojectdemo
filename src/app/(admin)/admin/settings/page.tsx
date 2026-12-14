'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Bell, Shield, Database, Save, Trash2, AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { useLang } from '@/context/lang-context'
import { useProducts } from '@/context/product-context'
import { useQuotations } from '@/context/quotation-context'
import { useCustomers } from '@/context/customer-context'
import { resetAllDataInDB } from '@/app/actions/reset-actions'

export default function AdminSettingsPage() {
  const { isRtl } = useLang()
  const { refreshProducts } = useProducts()
  const { refreshQuotations } = useQuotations()
  const { refreshCustomers } = useCustomers()

  const [showResetModal, setShowResetModal] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [isResetting, setIsResetting] = useState(false)
  const [resetMessage, setResetMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleResetAll = async () => {
    if (confirmText.trim().toUpperCase() !== 'RESET' || isResetting) return
    setIsResetting(true)
    setResetMessage(null)

    try {
      const res = await resetAllDataInDB()
      if (!res.success) {
        setResetMessage({ type: 'error', text: res.error || 'Failed to reset all data.' })
        setIsResetting(false)
        return
      }

      // Clear client-side caches so UI immediately starts from zero
      try {
        const keysToRemove = [
          'global_products_v2',
          'global_products_v1',
          'global_quotations_v2',
          'global_customers',
          'global_notifications_v2',
          'notif_read_ids_v1',
          'notif_deleted_ids_v1',
        ]
        keysToRemove.forEach(k => localStorage.removeItem(k))
        sessionStorage.removeItem('quotation_data')
      } catch {}

      await Promise.all([
        refreshProducts(),
        refreshQuotations(),
        refreshCustomers(),
      ])

      setShowResetModal(false)
      setConfirmText('')
      setResetMessage({
        type: 'success',
        text: 'All products, variants, quotations, customers, and notifications have been reset to zero. Your login accounts are preserved.',
      })
    } catch (err: any) {
      setResetMessage({ type: 'error', text: err?.message || 'Unexpected error during reset.' })
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="space-y-6 pb-24 max-w-4xl" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Settings</h2>
        <p className="text-sm text-slate-500 mt-1">Manage your system preferences and configurations</p>
      </div>

      {/* Company Info */}
      <Card className="border-none shadow-sm shadow-slate-200/50 dark:shadow-none bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 pb-4">
          <CardTitle className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-500" /> Company Information
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Company Name</Label>
            <Input defaultValue="MELAMINE Pte Ltd" className="bg-white dark:bg-slate-900" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Tax ID / VAT Number</Label>
            <Input defaultValue="300001234567890" className="bg-white dark:bg-slate-900 font-mono" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Business Email</Label>
            <Input defaultValue="admin@melamine.com" className="bg-white dark:bg-slate-900" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Phone</Label>
            <Input defaultValue="+966 13 812 3456" className="bg-white dark:bg-slate-900" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Address</Label>
            <Input defaultValue="King Fahd Road, Al Khobar 31952, Saudi Arabia" className="bg-white dark:bg-slate-900" />
          </div>
          <div className="md:col-span-2">
            <Button className="bg-blue-600 hover:bg-blue-700 text-white">
              <Save className="w-4 h-4 mr-2" /> Save Changes
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Notification Settings */}
      <Card className="border-none shadow-sm shadow-slate-200/50 dark:shadow-none bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 pb-4">
          <CardTitle className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-500" /> Notification Preferences
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          {[
            { label: 'Discount Approval Requests', desc: 'Get notified when a salesperson requests a discount above the threshold' },
            { label: 'New Quotation Generated', desc: 'Get notified when any salesperson creates a new quotation' },
            { label: 'Customer Accepted Quotation', desc: 'Get notified when a customer accepts a quotation' },
            { label: 'Low Stock Alert', desc: 'Get notified when any product falls below 10 units' },
          ].map((item, i) => (
            <div key={i} className="flex items-start justify-between py-3 border-b border-slate-100 dark:border-slate-800 last:border-0">
              <div>
                <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">{item.label}</p>
                <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4 mt-0.5">
                <input type="checkbox" defaultChecked className="sr-only peer" />
                <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:bg-blue-600 transition-colors"></div>
                <div className="absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-full transition-transform peer-checked:translate-x-5 shadow-sm"></div>
              </label>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Security */}
      <Card className="border-none shadow-sm shadow-slate-200/50 dark:shadow-none bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 pb-4">
          <CardTitle className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" /> Security & Permissions
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Max Discount % (Salesperson)</Label>
            <Input defaultValue="10" type="number" className="bg-white dark:bg-slate-900 font-mono" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Auto-approve Discount Below (%)</Label>
            <Input defaultValue="5" type="number" className="bg-white dark:bg-slate-900 font-mono" />
          </div>
          <div className="md:col-span-2">
            <Button className="bg-blue-600 hover:bg-blue-700 text-white">
              <Save className="w-4 h-4 mr-2" /> Save Settings
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone — Reset All Data */}
      <Card className="border border-red-200 dark:border-red-900/60 shadow-sm bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
        <CardHeader className="border-b border-red-100 dark:border-red-900/40 bg-red-50/70 dark:bg-red-950/30 pb-4">
          <CardTitle className="text-base font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Danger Zone — Reset Project Data
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">Reset All Data to Zero</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Permanently deletes all products, color variants, uploaded product images, quotations, approvals, customers, and notifications. Admin and salesperson login accounts are kept.
              </p>
            </div>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmText('')
                setResetMessage(null)
                setShowResetModal(true)
              }}
              className="bg-red-600 hover:bg-red-700 text-white shrink-0 font-semibold"
            >
              <Trash2 className="w-4 h-4 mr-2" /> Reset All Data
            </Button>
          </div>

          {resetMessage && (
            <div
              className={`flex items-center gap-2 text-xs font-medium px-3.5 py-2.5 rounded-xl border ${
                resetMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900'
                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900'
              }`}
            >
              {resetMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{resetMessage.text}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" dir="ltr">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-800">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-red-50/70 dark:bg-red-950/30">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-bold text-base">Confirm Full Reset</h3>
              </div>
              <button
                disabled={isResetting}
                onClick={() => setShowResetModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                This will wipe <strong>all products, variants, images, quotations, approvals, and customers</strong> from Supabase so the app starts completely fresh from zero. This action cannot be undone.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm-input" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Type <span className="font-mono font-bold text-red-600">RESET</span> to confirm
                </Label>
                <Input
                  id="reset-confirm-input"
                  value={confirmText}
                  onChange={e => setConfirmText(e.target.value)}
                  placeholder="RESET"
                  disabled={isResetting}
                  className="font-mono"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 bg-slate-50 dark:bg-slate-800/50">
              <Button variant="outline" disabled={isResetting} onClick={() => setShowResetModal(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={confirmText.trim().toUpperCase() !== 'RESET' || isResetting}
                onClick={handleResetAll}
                className="bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {isResetting ? 'Resetting...' : 'Yes, Reset Everything'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
