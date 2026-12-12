import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLogin } from '@/hooks/useAuth'
import { usePublicSettings } from '@/hooks/useSettings'
import { getErrorMessage } from '@/lib/errors'
import { LOGIN_RETURN_PATH_KEY, loginReturnPath } from '@/lib/pwa/push'
import { loginSchema, type LoginFormValues } from '@/lib/validators'
import { roleRoutes } from '@/routes/roleRoutes'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const loginMutation = useLogin()
  const publicSettings = usePublicSettings()
  const [formError, setFormError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null)

    try {
      const response = await loginMutation.mutateAsync(values)
      const user = response.user

      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
      const redirectPath = loginReturnPath(from, window.location.origin)
        ?? loginReturnPath(sessionStorage.getItem(LOGIN_RETURN_PATH_KEY), window.location.origin)
      sessionStorage.removeItem(LOGIN_RETURN_PATH_KEY)
      navigate(redirectPath ?? roleRoutes[user.role], { replace: true })
    } catch (error) {
      setFormError(getErrorMessage(error, { context: 'login' }))
    }
  }

  const isSubmitting = loginMutation.isPending

  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-4">
      <div className="w-full max-w-sm">
        <div className="rounded-xl border border-border bg-surface-raised p-6 shadow-sm">
          <p className="text-caption font-medium uppercase tracking-wider text-text-secondary">Internal Access</p>
          <h1 className="mt-2 text-h1 text-text-primary">{publicSettings.data?.appName || 'Verde Support App'}</h1>
          <p className="mt-1 text-body-sm text-text-secondary">Sign in with your company account</p>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
            {formError ? (
              <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-body-sm text-error" role="alert">
                {formError}
              </p>
            ) : null}

            <div>
              <label className="mb-1.5 block text-body font-medium text-text-primary" htmlFor="email">
                Email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                {...register('email')}
              />
              {errors.email ? <p className="mt-1 text-body-sm text-error" role="alert">{errors.email.message}</p> : null}
            </div>

            <div>
              <label className="mb-1.5 block text-body font-medium text-text-primary" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-10"
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((isVisible) => !isVisible)}
                  className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {errors.password ? <p className="mt-1 text-body-sm text-error" role="alert">{errors.password.message}</p> : null}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
