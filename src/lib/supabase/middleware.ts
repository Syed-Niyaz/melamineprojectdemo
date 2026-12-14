import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const PUBLIC_PATHS = ['/', '/login', '/forgot-password', '/reset-password', '/auth/callback', '/auth/confirm']
const ADMIN_PATHS = ['/admin']

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  const isPublicRoute = PUBLIC_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))
  const isAuthCallback = pathname.startsWith('/auth/')
  const isApiRoute = pathname.startsWith('/api/')

  if (isApiRoute) {
    return NextResponse.next({ request })
  }

  if (!url || !key) {
    if (!isPublicRoute) {
      const loginUrl = new URL('/login', request.url)
      loginUrl.searchParams.set('redirectTo', pathname)
      return NextResponse.redirect(loginUrl)
    }
    return NextResponse.next({ request })
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  let user: any = null
  let supabase: any = null
  try {
    supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    })

    const userRes = await Promise.race([
      supabase.auth.getUser(),
      new Promise<{ data: { user: null } }>((resolve) =>
        setTimeout(() => resolve({ data: { user: null } }), 3500)
      ),
    ])
    user = userRes?.data?.user ?? null
  } catch {
    user = null
  }

  // Redirect unauthenticated users to /login for all protected routes
  if (!user && !isPublicRoute && !isAuthCallback) {
    const redirectUrl = new URL('/login', request.url)
    redirectUrl.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(redirectUrl)
  }

  // Redirect authenticated users away from /login or /forgot-password
  if (user && (pathname === '/login' || pathname === '/forgot-password')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const role = profile?.role || (user.user_metadata?.role === 'admin' ? 'admin' : 'salesperson')
    return NextResponse.redirect(new URL(role === 'admin' ? '/admin' : '/dashboard', request.url))
  }

  // Enforce role-based access to Admin routes
  if (user && ADMIN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`))) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const role = profile?.role || (user.user_metadata?.role === 'admin' ? 'admin' : 'salesperson')
    if (role !== 'admin') {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
  }

  return response
}
