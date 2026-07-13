import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/hooks/useAuth'
import { api } from '@/lib/api'

function LoadingScreen() {
  return (
    <div className="grid min-h-svh place-items-center">
      <div className="border-primary size-6 animate-spin rounded-full border-2 border-t-transparent" />
    </div>
  )
}

export function RequireAuth() {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()

  // Provisionne Institution + Profile au premier login (idempotent) —
  // sans ça, toutes les routes /api/* renvoient 403 (voir backend/app/api/deps.py).
  const bootstrapQuery = useQuery({
    queryKey: ['auth', 'bootstrap'],
    queryFn: () => api.post('/api/auth/bootstrap', {}),
    enabled: isAuthenticated,
    staleTime: Infinity,
    retry: 1,
  })

  if (loading) return <LoadingScreen />

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (bootstrapQuery.isPending) return <LoadingScreen />

  return <Outlet />
}
