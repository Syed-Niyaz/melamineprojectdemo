'use client'

import { useState } from 'react'
import { login } from './actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  Package,
  FileText,
  Sparkles,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const router = useRouter()

  async function handleSubmit(formData: FormData) {
    setIsLoading(true)
    setError(null)

    try {
      const result = await login(formData)
      if (result?.error) {
        setError(result.error)
        setIsLoading(false)
        return
      }
    } catch (err: any) {
      if (err?.message === 'NEXT_REDIRECT' || err?.digest?.startsWith('NEXT_REDIRECT')) {
        router.refresh()
        return
      }
      setError(err?.message || 'Sign-in failed. Please try again.')
      setIsLoading(false)
      return
    }
  }

  return (
    <div
      className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-slate-950"
      style={{ fontFamily: 'var(--font-geist-sans), Inter, system-ui, -apple-system, sans-serif' }}
    >
      {/* ── Left Brand Showcase Panel (Desktop) ── */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 text-white p-12 xl:p-16 flex-col justify-between">
        {/* Ambient background glow */}
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full blur-[120px] opacity-30 bg-blue-500" />
        <div className="absolute -bottom-32 -right-24 w-[460px] h-[460px] rounded-full blur-[120px] opacity-25 bg-indigo-500" />
        {/* Subtle architectural grid overlay */}
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Top Brand Logo */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl overflow-hidden shadow-xl shadow-blue-950/60 ring-1 ring-white/20 shrink-0 bg-slate-900">
            <img
              src="/images/orderflow-logo.jpg"
              alt="MELAMINE OrderFlow"
              className="w-full h-full object-cover scale-[1.08]"
            />
          </div>
          <div>
            <div className="text-xl font-black tracking-tight leading-none">
              MELAMINE <span className="font-semibold text-blue-400">OrderFlow</span>
            </div>
            <p className="text-[11px] text-slate-400 tracking-wide mt-1 uppercase">
              Enterprise Quotation &amp; Inventory Suite
            </p>
          </div>
        </div>

        {/* Center Hero Copy */}
        <div className="relative z-10 max-w-xl my-auto py-12 space-y-8">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-xs font-medium text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            Live Supabase Sync • Role-Based Workspace
          </div>

          <div className="space-y-4">
            <h1 className="text-4xl xl:text-5xl font-bold tracking-tight leading-[1.12] text-white">
              Streamline quotations.{' '}
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-300 via-sky-200 to-indigo-300">
                Close deals faster.
              </span>
            </h1>
            <p className="text-slate-300/90 text-base leading-relaxed">
              Manage your complete product catalog, color variants, instant discount approvals, PDF quotations, and live inventory deduction from one unified platform.
            </p>
          </div>

          {/* Glassmorphic Feature Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            {[
              { icon: Package, title: 'Live Stock', desc: 'Auto-deduct & restore' },
              { icon: FileText, title: 'Instant PDF', desc: 'Share via WhatsApp' },
              { icon: ShieldCheck, title: 'Approvals', desc: 'Real-time notifications' },
            ].map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md p-4 hover:bg-white/[0.09] transition-colors"
              >
                <div className="w-8 h-8 rounded-xl flex items-center justify-center mb-3 bg-blue-500/20 text-blue-300">
                  <item.icon className="w-4 h-4" />
                </div>
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Copyright / Holding Label */}
        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-6">
          <span>Waleed Mohammed Alsuwat Company Holding</span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            All Systems Operational
          </span>
        </div>
      </div>

      {/* ── Right Sign-In Form Panel ── */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col items-center justify-center p-6 sm:p-10 lg:p-12 relative">
        <div className="lg:hidden fixed top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500" />

        <div className="w-full max-w-[400px] space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden flex-col items-center text-center gap-2.5 mb-2">
            <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-lg shadow-blue-600/25 ring-1 ring-slate-200/80 dark:ring-slate-700 bg-slate-900">
              <img
                src="/images/orderflow-logo.jpg"
                alt="MELAMINE OrderFlow"
                className="w-full h-full object-cover scale-[1.08]"
              />
            </div>
            <div className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              MELAMINE <span className="text-blue-600">OrderFlow</span>
            </div>
          </div>

          {/* Floating Form Card */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.14)] dark:shadow-none p-8 sm:p-10 space-y-7">
            {/* Heading */}
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Welcome back
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Sign in with your authorized email to continue.
              </p>
            </div>

            {/* Form */}
            <form action={handleSubmit} className="space-y-5">
              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="email" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address
                </Label>
                <div className="relative group">
                  <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-blue-600 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="h-11 pl-10 rounded-xl bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 focus-visible:bg-white dark:focus-visible:bg-slate-900 focus-visible:border-blue-500 focus-visible:ring-blue-500/20 transition-all"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                  </Label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative group">
                  <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-blue-600 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-11 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 focus-visible:bg-white dark:focus-visible:bg-slate-900 focus-visible:border-blue-500 focus-visible:ring-blue-500/20 transition-all"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 focus:outline-none transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 mt-1 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/25 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 transition-all duration-200 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Protected by role-based access control</span>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <span>Internal Enterprise System • Authorized Personnel Only</span>
            <button
              type="button"
              className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] shadow-sm"
              title="Deployment version indicator"
            >
              1
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
