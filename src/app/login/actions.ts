'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export async function login(formData: FormData) {
  const email = (formData.get('email') as string)?.trim()
  const password = formData.get('password') as string

  if (!email || !password) {
    return { error: 'Please enter both email and password.' }
  }

  // Ensure any stale demo_role cookie is removed
  try {
    const cookieStore = await cookies()
    cookieStore.delete('demo_role')
  } catch {}

  const supabase = await createClient()
  if (!supabase) {
    return { error: 'Authentication service is not configured. Please check Supabase environment variables.' }
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      if (
        error.message.toLowerCase().includes('invalid login credentials') ||
        error.message.toLowerCase().includes('invalid password')
      ) {
        return { error: 'Invalid email or password. Please check your credentials.' }
      }
      if (error.message.toLowerCase().includes('email not confirmed')) {
        return { error: 'Your email address has not been confirmed yet.' }
      }
      return { error: error.message }
    }

    if (!data?.user) {
      return { error: 'Sign-in failed. Please try again.' }
    }

    // Retrieve real role from public.profiles
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle()

    const role = profile?.role || (data.user.user_metadata?.role === 'admin' ? 'admin' : 'salesperson')

    if (role === 'admin') {
      redirect('/admin')
    } else {
      redirect('/dashboard')
    }
  } catch (err: any) {
    if (err?.message === 'NEXT_REDIRECT' || err?.digest?.startsWith('NEXT_REDIRECT')) {
      throw err
    }
    return { error: err?.message || 'An unexpected error occurred during sign-in.' }
  }
}
