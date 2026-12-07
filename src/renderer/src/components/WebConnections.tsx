import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { ExternalLink, LogIn, LogOut, RefreshCw } from 'lucide-react'
import type { WebServiceId, WebSessionState } from '../../../shared/types'
import { WEB_SERVICES } from '../../../shared/types'
import { WEB_SERVICE_META } from '../../../shared/defaults'

function emptyState(id: WebServiceId): WebSessionState {
  const meta = WEB_SERVICE_META[id]
  return {
    id,
    name: meta.name,
    url: meta.url,
    opened: false,
    unread: 0,
    messages: [],
    lastNotificationAt: null
  }
}

export function WebConnections(): JSX.Element {
  const [sessions, setSessions] = useState<WebSessionState[]>([])
  const [busy, setBusy] = useState<WebServiceId | null>(null)
  const [confirmLogout, setConfirmLogout] = useState<WebServiceId | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!confirmLogout) return
    const timer = window.setTimeout(() => setConfirmLogout(null), 3500)
    return () => window.clearTimeout(timer)
  }, [confirmLogout])

  useEffect(() => {
    let alive = true
    window.widgetApi.webSessions
      .list()
      .then((next) => {
        if (alive) setSessions(next)
      })
      .catch((loadError: unknown) => {
        if (alive) {
          setError(loadError instanceof Error ? loadError.message : 'Не удалось получить web-сессии')
        }
      })
    const unsubscribe = window.widgetApi.webSessions.onUpdate((next) => {
      if (alive) setSessions(next)
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  const getState = (id: WebServiceId): WebSessionState =>
    sessions.find((state) => state.id === id) ?? emptyState(id)

  const open = async (id: WebServiceId): Promise<void> => {
    setBusy(id)
    setError(null)
    try {
      await window.widgetApi.webSessions.open(id)
      setSessions(await window.widgetApi.webSessions.list())
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'Не удалось открыть окно входа')
    } finally {
      setBusy(null)
    }
  }

  const logout = async (id: WebServiceId): Promise<void> => {
    if (confirmLogout !== id) {
      setConfirmLogout(id)
      return
    }
    setConfirmLogout(null)
    setBusy(id)
    setError(null)
    try {
      await window.widgetApi.webSessions.logout(id)
      setSessions(await window.widgetApi.webSessions.list())
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : 'Не удалось выйти из сессии')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-2 space-y-1.5">
      {WEB_SERVICES.map((id) => {
        const state = getState(id)
        const active = state.messages.length > 0
        return (
          <div
            key={id}
            className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/15 px-2.5 py-2"
          >
            <span
              className={`size-1.5 shrink-0 rounded-full ${
                active ? 'bg-emerald-300' : state.opened ? 'bg-amber-300' : 'bg-slate-600'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-medium text-slate-300">{state.name}</p>
              <p className="truncate text-[8.5px] text-slate-600">
                {state.opened
                  ? active
                    ? `${state.messages.length} уведомлений · ${state.unread} непрочитанных`
                    : 'Окно входа открыто — ожидаю уведомления'
                  : 'Не подключено'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void open(id)}
              disabled={busy !== null}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.07] px-2 py-1 text-[9px] text-cyan-100 transition hover:bg-cyan-300/[0.12] disabled:opacity-50"
            >
              {busy === id ? (
                <RefreshCw size={10} className="animate-spin" />
              ) : state.opened ? (
                <ExternalLink size={10} />
              ) : (
                <LogIn size={10} />
              )}
              {state.opened ? 'Открыть' : 'Войти'}
            </button>
            {state.opened ? (
              <button
                type="button"
                onClick={() => void logout(id)}
                disabled={busy !== null}
                className={`flex shrink-0 items-center justify-center rounded-lg transition disabled:opacity-50 ${
                  confirmLogout === id
                    ? 'border border-rose-300/35 bg-rose-400/20 px-2 py-1 text-[9.5px] font-medium text-rose-100'
                    : 'size-6 text-slate-400 hover:bg-rose-300/10 hover:text-rose-200'
                }`}
                title={
                  confirmLogout === id
                    ? 'Нажмите ещё раз, чтобы удалить cookies и выйти'
                    : 'Выйти и удалить данные сессии'
                }
                aria-label={`Выйти из ${state.name}`}
              >
                {confirmLogout === id ? 'Точно?' : <LogOut size={11} />}
              </button>
            ) : null}
          </div>
        )
      })}

      <p className="pt-1 text-[8.5px] leading-snug text-slate-600">
        Откроется официальная страница входа. Cookies сохраняются локально в профиле приложения.
        После входа окно можно свернуть — web-клиент продолжит работать в фоне и присылать
        уведомления. Кнопка «Выйти» удаляет cookies сессии.
      </p>
      {error ? (
        <p className="rounded-lg border border-rose-300/20 bg-rose-300/[0.07] px-2 py-1.5 text-[8.5px] leading-snug text-rose-200">
          {error}
        </p>
      ) : null}
    </div>
  )
}
