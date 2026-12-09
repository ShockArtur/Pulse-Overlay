import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import { Activity, BellOff, Gamepad2, Minus, Moon, Pin, Settings2, Timer, X } from 'lucide-react'
import type { DndStatus } from '../../../shared/types'
import { formatClock } from '../utils/format'

interface HeaderProps {
  alwaysOnTop: boolean
  onToggleAlwaysOnTop: () => void
  onOpenSettings: () => void
  dndStatus: DndStatus
  onToggleDndManual: (enabled: boolean) => void
  onStartDndTimer: (preset: '1h' | 'morning') => void
  onClearDndTimer: () => void
}

export function Header({
  alwaysOnTop,
  onToggleAlwaysOnTop,
  onOpenSettings,
  dndStatus,
  onToggleDndManual,
  onStartDndTimer,
  onClearDndTimer
}: HeaderProps): JSX.Element {
  const [clock, setClock] = useState(() => formatClock())
  const [confirmQuit, setConfirmQuit] = useState(false)
  const [dndMenuOpen, setDndMenuOpen] = useState(false)
  const dndMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatClock()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!confirmQuit) return
    const timer = window.setTimeout(() => setConfirmQuit(false), 3000)
    return () => window.clearTimeout(timer)
  }, [confirmQuit])

  useEffect(() => {
    if (!dndMenuOpen) return
    const handlePointerDown = (event: globalThis.MouseEvent): void => {
      if (dndMenuRef.current && !dndMenuRef.current.contains(event.target as Node)) {
        setDndMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDndMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [dndMenuOpen])

  const formatUntilTime = (iso: string | null): string | null => {
    if (!iso) return null
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return null
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  }

  const untilLabel = formatUntilTime(dndStatus.until)
  const isManual = dndStatus.reasons.includes('manual')
  const isTimer = dndStatus.reasons.includes('timer')
  const isSchedule = dndStatus.reasons.includes('schedule')
  const isFullscreen = dndStatus.reasons.includes('fullscreen')

  const hideWindow = (): void => {
    void window.widgetApi.window.hide()
  }
  const quitApplication = (): void => {
    if (!confirmQuit) {
      setConfirmQuit(true)
      return
    }
    void window.widgetApi.app.quit()
  }

  return (
    <header
      data-tauri-drag-region
      className="drag-region relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.075] px-4"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/25 to-violet-500/20 shadow-[0_0_24px_rgba(34,211,238,0.12)]">
          <Activity size={17} className="text-cyan-200" strokeWidth={2.2} />
          <span className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-white">Pulse</h1>
            <span className="rounded border border-white/10 px-1 py-px text-[8px] font-medium uppercase tracking-[0.14em] text-slate-400">
              desk
            </span>
          </div>
          <p className="truncate text-[10px] text-slate-500">messages · news · weather</p>
        </div>
      </div>

      <div className="no-drag flex items-center gap-1">
        <span className="mr-1 font-mono text-[11px] tabular-nums text-slate-300">{clock}</span>
        <div ref={dndMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setDndMenuOpen((prev) => !prev)}
            aria-pressed={dndStatus.active}
            aria-expanded={dndMenuOpen}
            className={`relative flex size-7 items-center justify-center rounded-lg transition hover:bg-white/[0.07] active:scale-95 ${
              dndStatus.active ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
            }`}
            title={
              dndStatus.active
                ? `Не беспокоить (вкл${untilLabel ? ` до ${untilLabel}` : ''})`
                : 'Режим «Не беспокоить»'
            }
            aria-label="Режим «Не беспокоить»"
          >
            {dndStatus.active ? <BellOff size={13} /> : <Moon size={13} className="opacity-70" />}
            {dndStatus.active ? (
              <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]" />
            ) : null}
          </button>

          {dndMenuOpen ? (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-52 rounded-xl border border-white/12 bg-[#0c1322]/95 p-1.5 text-[10.5px] shadow-[0_18px_40px_rgba(0,0,0,0.65)] backdrop-blur-md">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="font-medium text-slate-200">Не беспокоить</span>
                {dndStatus.active ? (
                  <span className="rounded bg-amber-300/15 px-1.5 py-0.5 text-[9px] text-amber-200">
                    вкл
                  </span>
                ) : (
                  <span className="text-[9px] text-slate-500">выкл</span>
                )}
              </div>

              {isSchedule || isFullscreen || untilLabel ? (
                <div className="mx-1.5 mb-1 space-y-0.5 rounded-lg bg-white/[0.03] px-2 py-1 text-[9px] text-slate-400">
                  {untilLabel ? (
                    <div className="flex items-center gap-1 text-amber-200/90">
                      <Timer size={10} />
                      <span>Таймер до {untilLabel}</span>
                    </div>
                  ) : null}
                  {isSchedule ? <div>Активно по расписанию</div> : null}
                  {isFullscreen ? (
                    <div className="flex items-center gap-1 text-cyan-200/90">
                      <Gamepad2 size={10} />
                      <span>Полноэкранное приложение / игра</span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  onToggleDndManual(!isManual)
                  setDndMenuOpen(false)
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                <span>{isManual ? 'Выключить вручную' : 'Включить сейчас'}</span>
                <span
                  className={`size-2 rounded-full ${isManual ? 'bg-amber-300' : 'bg-white/15'}`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  onStartDndTimer('1h')
                  setDndMenuOpen(false)
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                <span>На 1 час</span>
                <span className="text-[9px] text-slate-500">+60 мин</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onStartDndTimer('morning')
                  setDndMenuOpen(false)
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                <span>До утра</span>
                <span className="text-[9px] text-slate-500">08:00</span>
              </button>

              {isTimer ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearDndTimer()
                    setDndMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-rose-200/85 transition hover:bg-rose-400/10"
                >
                  <span>Отменить таймер</span>
                </button>
              ) : null}

              <div className="my-1 border-t border-white/[0.07]" />
              <button
                type="button"
                onClick={() => {
                  setDndMenuOpen(false)
                  onOpenSettings()
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-[9.5px] text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
              >
                <span>Расписание и авторежим…</span>
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onToggleAlwaysOnTop}
          aria-pressed={alwaysOnTop}
          className={`flex size-7 items-center justify-center rounded-lg transition hover:bg-white/[0.07] active:scale-95 ${
            alwaysOnTop ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
          }`}
          title={alwaysOnTop ? 'Поверх всех окон (вкл)' : 'Поверх всех окон (выкл)'}
          aria-label="Переключить режим поверх всех окон"
        >
          <Pin size={13} className={alwaysOnTop ? 'fill-cyan-300/20' : 'opacity-60'} />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100 active:scale-95"
          title="Настройки"
          aria-label="Открыть настройки"
        >
          <Settings2 size={15} />
        </button>
        <button
          type="button"
          onClick={hideWindow}
          className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100 active:scale-95"
          title="Скрыть виджет"
          aria-label="Скрыть виджет"
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          onClick={quitApplication}
          className={`flex size-7 items-center justify-center rounded-lg transition active:scale-95 ${
            confirmQuit
              ? 'border border-rose-300/40 bg-rose-400/20 text-rose-100'
              : 'text-slate-400 hover:bg-rose-400/10 hover:text-rose-200'
          }`}
          title={confirmQuit ? 'Нажмите ещё раз для полного выхода' : 'Выйти полностью'}
          aria-label={confirmQuit ? 'Подтвердить выход из приложения' : 'Выйти из приложения'}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  )
}
