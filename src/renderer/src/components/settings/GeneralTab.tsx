import { useEffect, useState } from 'react';
import type { Dispatch, JSX, SetStateAction } from 'react';
import { CornerDownLeft, Download, Maximize2, RefreshCw } from 'lucide-react';
import type {
  AccentTheme,
  BackdropMaterial,
  Corner,
  LastUpdateStatus,
  Settings,
  ThemeMode,
  UpdateInfo,
  UpdateProgress,
  WidgetSection,
} from '../../../../shared/types';
import { ACCENT_THEMES, CORNERS, WIDGET_SECTIONS } from '../../../../shared/types';
import {
  ACCENT_THEME_META,
  CORNER_LABELS,
  DEFAULT_DND_SETTINGS,
  DEFAULT_UI_SCALE,
  HOTKEY,
  MAX_UI_SCALE,
  MIN_UI_SCALE,
  SECTION_LABELS,
} from '../../../../shared/defaults';
import { formatHotkey, formatIpcError } from '../../utils/format';
import { SectionTitle } from './ui/SectionTitle';
import { Slider } from './ui/Slider';
import { Toggle } from './ui/Toggle';

const LATEST_PORTABLE_ZIP_URL =
  'https://github.com/ShockArtur/Pulse-Overlay/releases/latest/download/Pulse-Overlay-portable.zip';

interface GeneralTabProps {
  draft: Settings;
  setDraft: Dispatch<SetStateAction<Settings>>;
  onPreviewAccent?: (accent: AccentTheme | null) => void;
  onOpenOnboarding?: () => void;
  onError: (message: string | null) => void;
}

export function GeneralTab({
  draft,
  setDraft,
  onPreviewAccent,
  onOpenOnboarding,
  onError,
}: GeneralTabProps): JSX.Element {
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [autoLaunchBusy, setAutoLaunchBusy] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateInfo | null>(null);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [lastUpdateStatus, setLastUpdateStatus] = useState<LastUpdateStatus | null>(null);

  useEffect(() => {
    let alive = true;
    window.widgetApi.app
      .getAutoLaunch()
      .then((enabled) => {
        if (alive) setAutoLaunch(enabled);
      })
      .catch(() => undefined);
    window.widgetApi.app
      .getInfo()
      .then((info) => {
        if (alive) setAppVersion(info.version);
      })
      .catch(() => undefined);
    window.widgetApi.app
      .getUpdateProgress()
      .then((progress) => {
        if (!alive) return;
        setUpdateProgress(progress);
        if (progress.active) setUpdateInstalling(true);
      })
      .catch(() => undefined);
    window.widgetApi.app
      .getLastUpdateStatus()
      .then((status) => {
        if (alive && status?.status === 'error') {
          setLastUpdateStatus(status);
        }
      })
      .catch(() => undefined);
    const unsubscribeProgress = window.widgetApi.app.onUpdateProgress((progress) => {
      if (!alive) return;
      setUpdateProgress(progress);
      setUpdateInstalling(progress.active);
      if (progress.stage === 'error' && progress.message) {
        setUpdateError(progress.message);
      }
    });
    return () => {
      alive = false;
      unsubscribeProgress();
    };
  }, []);

  const hiddenSections = draft.hiddenSections ?? [];
  const dnd = draft.dnd ?? DEFAULT_DND_SETTINGS;

  const toggleSection = (section: WidgetSection): void => {
    const willHide = !hiddenSections.includes(section);
    const prevDetached = draft.detachedWindows?.[section];
    const currentOrder = draft.sectionOrder ?? [...WIDGET_SECTIONS];
    const nextOrder = willHide
      ? currentOrder
      : [...currentOrder.filter((value) => value !== section), section];
    setDraft({
      ...draft,
      hiddenSections: willHide
        ? [...hiddenSections, section]
        : hiddenSections.filter((value) => value !== section),
      sectionOrder: nextOrder,
      detachedWindows:
        willHide && prevDetached?.detached
          ? {
              ...(draft.detachedWindows ?? {}),
              [section]: { ...prevDetached, detached: false },
            }
          : draft.detachedWindows,
    });
  };

  const toggleDetachSection = (section: WidgetSection): void => {
    const prev = draft.detachedWindows?.[section];
    const nextDetached = !prev?.detached;
    setDraft({
      ...draft,
      hiddenSections: nextDetached
        ? hiddenSections.filter((value) => value !== section)
        : hiddenSections,
      detachedWindows: {
        ...(draft.detachedWindows ?? {}),
        [section]: {
          detached: nextDetached,
          bounds: prev?.bounds ?? null,
          manualHeight: prev?.manualHeight ?? false,
        },
      },
    });
  };

  const toggleAutoLaunch = async (): Promise<void> => {
    if (autoLaunchBusy) return;
    setAutoLaunchBusy(true);
    try {
      const next = await window.widgetApi.app.setAutoLaunch(!autoLaunch);
      setAutoLaunch(next);
    } catch (toggleError) {
      onError(formatIpcError(toggleError, 'Не удалось изменить автозапуск'));
    } finally {
      setAutoLaunchBusy(false);
    }
  };

  const isUpdating = updateInstalling || Boolean(updateProgress?.active);

  const checkUpdates = async (): Promise<void> => {
    if (checkingUpdates || isUpdating) return;
    setCheckingUpdates(true);
    setUpdateError(null);
    try {
      const info = await window.widgetApi.app.checkUpdates();
      setUpdateResult(info);
    } catch (checkError) {
      setUpdateError(formatIpcError(checkError, 'Не удалось проверить обновления'));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const runUpdate = async (force = false): Promise<void> => {
    if (isUpdating) return;
    const targetUrl = force
      ? (updateResult?.downloadUrl ?? LATEST_PORTABLE_ZIP_URL)
      : updateResult?.downloadUrl;
    if (!targetUrl) {
      if (updateResult?.releaseUrl) {
        void window.widgetApi.app.openExternal(updateResult.releaseUrl);
      }
      return;
    }
    setUpdateInstalling(true);
    setUpdateError(null);
    try {
      await window.widgetApi.app.installUpdate(targetUrl);
    } catch (installError) {
      setUpdateInstalling(false);
      setUpdateError(formatIpcError(installError, 'Не удалось установить обновление'));
    }
  };

  return (
    <>
      <section>
        <SectionTitle>Внешний вид и позиция</SectionTitle>
        <div
          className="glass-inset rounded-xl px-3 py-2.5"
          onMouseLeave={() => {
            void window.widgetApi.window.previewOpacity(null);
          }}
        >
          <Slider
            id="opacity-range"
            label="Прозрачность окна"
            valueLabel={`${Math.round(draft.opacity * 100)}%`}
            min={55}
            max={100}
            value={Math.round(draft.opacity * 100)}
            onChange={(val) => {
              const next = val / 100;
              setDraft({ ...draft, opacity: next });
              void window.widgetApi.window.previewOpacity(next);
            }}
            className="mt-2.5 w-full"
            labelClassName="text-[10px] text-slate-400"
            valueClassName="font-mono text-[10px] tabular-nums text-cyan-200/80"
          />
          <p className="mt-2 text-[8.5px] leading-snug text-slate-600">
            Применяется ко всему окну. 100% — полностью непрозрачный виджет.
          </p>
        </div>

        <div
          className="glass-inset mt-2 rounded-xl px-3 py-2.5"
          onMouseLeave={() => {
            void window.widgetApi.window.previewUiScale(null);
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400">Масштаб интерфейса</span>
            <div className="flex items-center gap-1.5">
              {(draft.uiScale ?? DEFAULT_UI_SCALE) !== DEFAULT_UI_SCALE ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, uiScale: DEFAULT_UI_SCALE });
                    void window.widgetApi.window.previewUiScale(DEFAULT_UI_SCALE);
                  }}
                  className="rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[8.5px] text-slate-300 transition hover:bg-white/[0.08]"
                  title="Сбросить масштаб до базовых 100%"
                >
                  100%
                </button>
              ) : null}
              <span className="font-mono text-[10px] tabular-nums text-cyan-200/80">
                {Math.round((draft.uiScale ?? DEFAULT_UI_SCALE) * 100)}%
              </span>
            </div>
          </div>
          <Slider
            id="ui-scale-range"
            label="Уменьшение / увеличение"
            valueLabel={`${Math.round((draft.uiScale ?? DEFAULT_UI_SCALE) * 100)}%`}
            min={Math.round(MIN_UI_SCALE * 100)}
            max={Math.round(MAX_UI_SCALE * 100)}
            step={5}
            value={Math.round((draft.uiScale ?? DEFAULT_UI_SCALE) * 100)}
            onChange={(val) => {
              const next = Math.round(val) / 100;
              setDraft({ ...draft, uiScale: next });
              void window.widgetApi.window.previewUiScale(next);
            }}
            className="mt-2 w-full"
            labelClassName="text-[9.5px] text-slate-500"
            valueClassName="font-mono text-[9.5px] tabular-nums text-slate-400"
          />
          <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
            100% — базовый размер (как в v0.2.32). Можно уменьшить до 75% или увеличить до 140%.
          </p>
        </div>

        <div className="mt-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
          <div>
            <p className="text-[10.5px] text-slate-300">Поверх всех окон</p>
            <p className="mt-0.5 text-[8.5px] text-slate-600">alwaysOnTop / screen-saver</p>
          </div>
          <Toggle
            checked={draft.alwaysOnTop}
            onChange={() => setDraft({ ...draft, alwaysOnTop: !draft.alwaysOnTop })}
          />
        </div>

        <div className="mt-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
          <div>
            <p className="text-[10.5px] text-slate-300">Запускать вместе с Windows</p>
            <p className="mt-0.5 text-[8.5px] text-slate-500">автозапуск при входе в систему</p>
          </div>
          <Toggle
            checked={autoLaunch}
            disabled={autoLaunchBusy}
            onChange={() => void toggleAutoLaunch()}
          />
        </div>

        <div className="mt-2">
          <p className="mb-1.5 text-[10px] text-slate-400">Положение при запуске</p>
          <div className="grid grid-cols-2 gap-1.5">
            {CORNERS.map((corner: Corner) => (
              <button
                key={corner}
                type="button"
                onClick={() => setDraft({ ...draft, corner })}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[9.5px] transition ${
                  draft.corner === corner
                    ? 'border-cyan-300/30 bg-cyan-300/[0.08] text-cyan-100'
                    : 'border-white/[0.07] bg-white/[0.02] text-slate-500 hover:bg-white/[0.04]'
                }`}
              >
                <span className="relative block h-6 w-8 shrink-0 rounded border border-white/15 bg-black/20">
                  <span className={`corner-dot ${corner}`} />
                </span>
                <span>{CORNER_LABELS[corner]}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[8.5px] leading-snug text-slate-600">
            Позиция применится после сохранения. Перетаскивание — за верхнюю панель.
          </p>
        </div>

        <div className="mt-2.5">
          <p className="mb-1.5 text-[10px] text-slate-400">Цветовой акцент</p>
          <div className="flex items-center gap-1.5">
            {ACCENT_THEMES.map((theme) => {
              const meta = ACCENT_THEME_META[theme];
              const selected = (draft.accentTheme ?? 'cyan') === theme;
              return (
                <button
                  key={theme}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, accentTheme: theme });
                    onPreviewAccent?.(theme);
                  }}
                  aria-pressed={selected}
                  title={meta.label}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[9px] transition ${
                    selected
                      ? 'border-white/25 bg-white/[0.08] text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                  }`}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2.5">
          <p className="mb-1.5 text-[10px] text-slate-400">Тема оформления</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'system', label: 'Как в Windows' },
                { id: 'dark', label: 'Тёмная' },
                { id: 'light', label: 'Светлая' },
              ] as Array<{ id: ThemeMode; label: string }>
            ).map((item) => {
              const selected = (draft.themeMode ?? 'system') === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, themeMode: item.id })}
                  className={`rounded-lg border px-2 py-1.5 text-[9.5px] transition ${
                    selected
                      ? 'border-cyan-300/30 bg-cyan-300/[0.08] font-medium text-cyan-100'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-[10px] text-slate-400">Эффект стекла (Windows 11)</p>
            <span className="text-[8px] text-slate-500">Mica / Acrylic</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'solid', label: 'Обычный' },
                { id: 'mica', label: 'Mica' },
                { id: 'acrylic', label: 'Acrylic' },
              ] as Array<{ id: BackdropMaterial; label: string }>
            ).map((item) => {
              const selected = (draft.backdropMaterial ?? 'solid') === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, backdropMaterial: item.id })}
                  className={`rounded-lg border px-2 py-1.5 text-[9.5px] transition ${
                    selected
                      ? 'border-cyan-300/30 bg-cyan-300/[0.08] font-medium text-cyan-100'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <SectionTitle className="">Блоки виджета</SectionTitle>
          <button
            type="button"
            onClick={() => {
              const currentOrder = draft.sectionOrder ?? [...WIDGET_SECTIONS];
              const restored = hiddenSections.filter((s) => !currentOrder.includes(s));
              setDraft({
                ...draft,
                hiddenSections: [],
                sectionOrder: [
                  ...currentOrder.filter((s) => !hiddenSections.includes(s)),
                  ...hiddenSections,
                  ...restored,
                ],
              });
            }}
            disabled={hiddenSections.length === 0}
            className="text-[8.5px] text-cyan-300/70 transition hover:text-cyan-200 disabled:text-slate-700"
          >
            Показать все
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {WIDGET_SECTIONS.map((section) => {
            const hidden = hiddenSections.includes(section);
            const detached = !hidden && Boolean(draft.detachedWindows?.[section]?.detached);
            return (
              <div
                key={section}
                className={`flex min-w-0 items-center justify-between gap-1 rounded-lg border px-2 py-1.5 transition ${
                  hidden
                    ? 'border-white/[0.06] bg-white/[0.015] text-slate-600'
                    : detached
                      ? 'border-cyan-300/25 bg-cyan-300/[0.06] text-slate-200'
                      : 'border-emerald-300/15 bg-emerald-300/[0.045] text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection(section)}
                  aria-pressed={!hidden}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
                      hidden
                        ? 'bg-slate-700'
                        : detached
                          ? 'bg-cyan-300/90'
                          : 'bg-emerald-300/80'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[9.5px]">{SECTION_LABELS[section]}</span>
                    <span className="block text-[8px] text-slate-500">
                      {hidden ? 'скрыт' : detached ? 'в отд. окне' : 'виден'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleDetachSection(section)}
                  title={
                    detached
                      ? `Вернуть «${SECTION_LABELS[section]}» в основное окно`
                      : `Вынести «${SECTION_LABELS[section]}» в отдельное окно`
                  }
                  aria-label={
                    detached
                      ? `Вернуть ${SECTION_LABELS[section]} в основное окно`
                      : `Вынести ${SECTION_LABELS[section]} в отдельное окно`
                  }
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md transition ${
                    detached
                      ? 'bg-cyan-300/15 text-cyan-200 hover:bg-cyan-300/25'
                      : 'text-slate-500 hover:bg-white/[0.06] hover:text-cyan-200'
                  }`}
                >
                  {detached ? <CornerDownLeft size={11} /> : <Maximize2 size={11} />}
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
          Кнопка справа на плитке или в заголовке блока выносит его в отдельное независимое окно.
          Порядок блоков меняется перетаскиванием карточек.
        </p>
        <p className="mt-2 text-[9.5px] leading-snug text-slate-400">
          Горячая клавиша: <span className="text-slate-200">{formatHotkey(HOTKEY)}</span>
        </p>
      </section>

      <section>
        <SectionTitle>Режим «Не беспокоить»</SectionTitle>
        <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/15 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10.5px] text-slate-200">Не беспокоить</p>
              <p className="mt-0.5 text-[8.5px] text-slate-500">
                Скрывает вспышки и поднятие прозрачности при новых событиях
              </p>
            </div>
            <Toggle
              checked={dnd.enabled}
              tone="amber"
              onChange={() =>
                setDraft({
                  ...draft,
                  dnd: {
                    ...dnd,
                    enabled: !dnd.enabled,
                    ...(dnd.enabled ? { until: null } : {}),
                  },
                })
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
            <button
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  dnd: {
                    ...dnd,
                    until: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                  },
                })
              }
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08]"
            >
              На 1 час
            </button>
            <button
              type="button"
              onClick={() => {
                const target = new Date();
                target.setHours(8, 0, 0, 0);
                if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
                setDraft({
                  ...draft,
                  dnd: { ...dnd, until: target.toISOString() },
                });
              }}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08]"
            >
              До утра (08:00)
            </button>
            {dnd.until && Date.parse(dnd.until) > Date.now() ? (
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    dnd: { ...dnd, until: null },
                  })
                }
                className="rounded-lg border border-amber-300/25 bg-amber-300/10 px-2 py-1 text-[9px] text-amber-200 transition hover:bg-amber-300/20"
              >
                Сбросить (до{' '}
                {new Date(dnd.until).toLocaleTimeString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                )
              </button>
            ) : null}
          </div>

          <div className="border-t border-white/[0.06] pt-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] text-slate-300">По расписанию</p>
                <p className="text-[8.5px] text-slate-500">Ежедневный ночной режим</p>
              </div>
              <Toggle
                checked={dnd.scheduleEnabled}
                onChange={() =>
                  setDraft({
                    ...draft,
                    dnd: { ...dnd, scheduleEnabled: !dnd.scheduleEnabled },
                  })
                }
              />
            </div>
            {dnd.scheduleEnabled ? (
              <div className="mt-2 flex items-center gap-2 text-[9.5px] text-slate-300">
                <span>с</span>
                <input
                  type="time"
                  value={dnd.scheduleStart}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      dnd: { ...dnd, scheduleStart: event.target.value },
                    })
                  }
                  className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-300/35"
                />
                <span>до</span>
                <input
                  type="time"
                  value={dnd.scheduleEnd}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      dnd: { ...dnd, scheduleEnd: event.target.value },
                    })
                  }
                  className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-300/35"
                />
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
            <div>
              <p className="text-[10px] text-slate-300">Авто в играх и полном экране</p>
              <p className="text-[8.5px] text-slate-500">
                Включать при полноэкранном приложении или игре
              </p>
            </div>
            <Toggle
              checked={dnd.fullscreenAuto}
              onChange={() =>
                setDraft({
                  ...draft,
                  dnd: { ...dnd, fullscreenAuto: !dnd.fullscreenAuto },
                })
              }
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10.5px] font-medium text-slate-200">
              Pulse Overlay {appVersion ? `v${appVersion}` : ''}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-400">
              {isUpdating
                ? updateProgress?.message || 'Установка обновления…'
                : updateResult
                  ? updateResult.available
                    ? `Доступна новая версия v${updateResult.latestVersion}`
                    : 'Установлена последняя версия'
                  : 'Проверка релизов на GitHub'}
            </p>
          </div>
          {updateResult?.available ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => void runUpdate(false)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/30 bg-cyan-300/15 px-2.5 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/25 disabled:opacity-50"
            >
              {isUpdating ? (
                <RefreshCw size={11} className="animate-spin" />
              ) : (
                <Download size={11} />
              )}
              {isUpdating
                ? updateProgress?.percent !== null && updateProgress?.percent !== undefined
                  ? `${updateProgress.percent}%`
                  : 'Обновляю…'
                : 'Обновить'}
            </button>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={checkingUpdates || isUpdating}
                onClick={() => void checkUpdates()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9.5px] text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
              >
                <RefreshCw size={11} className={checkingUpdates ? 'animate-spin' : ''} />
                {checkingUpdates ? 'Проверка…' : 'Проверить'}
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => void runUpdate(true)}
                title="Скачать и установить последнюю версию с GitHub принудительно"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
              >
                {isUpdating ? (
                  <RefreshCw size={11} className="animate-spin" />
                ) : (
                  <Download size={11} />
                )}
                {isUpdating
                  ? updateProgress?.percent !== null && updateProgress?.percent !== undefined
                    ? `${updateProgress.percent}%`
                    : 'Обновляю…'
                  : 'Принуд.'}
              </button>
            </div>
          )}
        </div>
        {isUpdating &&
        updateProgress?.percent !== null &&
        updateProgress?.percent !== undefined ? (
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-cyan-300 transition-[width] duration-150"
              style={{ width: `${Math.max(2, Math.min(100, updateProgress.percent))}%` }}
            />
          </div>
        ) : null}
        {updateError ? (
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[9px] text-amber-200/85">
            <span className="truncate" title={updateError}>
              {updateError}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void window.widgetApi.app.openUpdateLog().catch(() => undefined);
                }}
                className="shrink-0 underline decoration-amber-200/40 underline-offset-2 hover:text-amber-100"
              >
                Открыть лог
              </button>
              {updateResult ? (
                <button
                  type="button"
                  onClick={() => {
                    void window.widgetApi.app.openExternal(updateResult.releaseUrl);
                  }}
                  className="shrink-0 underline decoration-amber-200/40 underline-offset-2 hover:text-amber-100"
                >
                  Открыть релиз
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        {lastUpdateStatus?.status === 'error' ? (
          <div className="mt-2 rounded-lg border border-rose-300/25 bg-rose-500/10 px-2.5 py-1.5 text-[9px] text-rose-100">
            <div className="flex items-start justify-between gap-2">
              <span className="leading-snug">{lastUpdateStatus.message}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void window.widgetApi.app.openUpdateLog().catch(() => undefined);
                  }}
                  className="underline decoration-rose-200/50 underline-offset-2 hover:text-white"
                >
                  Открыть лог
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLastUpdateStatus(null);
                    void window.widgetApi.app.dismissLastUpdateStatus().catch(() => undefined);
                  }}
                  className="text-rose-200/70 hover:text-white"
                >
                  Скрыть
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {onOpenOnboarding ? (
          <div className="mt-2 border-t border-white/[0.06] pt-2">
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="text-[9.5px] text-cyan-200/80 transition hover:text-cyan-100"
            >
              Запустить мастер настройки (мессенджеры, город, ленты)…
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
