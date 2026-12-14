import { useEffect, useState } from 'react';
import type { JSX } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import type { AccentTheme, Settings } from '../../../../shared/types';
import {
  DEFAULT_MESSENGER_FEED_LIMIT,
  DEFAULT_MESSENGER_TAB_LIMIT,
  DEFAULT_UI_SCALE,
  WINDOW_WIDTH,
} from '../../../../shared/defaults';
import { ContentTab } from './ContentTab';
import { GeneralTab } from './GeneralTab';
import { MessengersTab } from './MessengersTab';
import { parseFeeds } from './utils';

export interface SettingsModalProps {
  settings: Settings;
  onPreviewAccent?: (accent: AccentTheme | null) => void;
  onOpenOnboarding?: () => void;
  onClose: () => void;
  onSaved: (settings: Settings) => void;
}

type SettingsTab = 'general' | 'messengers' | 'content';

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'general', label: 'Общие' },
  { id: 'messengers', label: 'Мессенджеры' },
  { id: 'content', label: 'Контент' },
];

export function SettingsModal({
  settings,
  onPreviewAccent,
  onOpenOnboarding,
  onClose,
  onSaved,
}: SettingsModalProps): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<Settings>(settings);
  const [feedsText, setFeedsText] = useState(settings.rssFeeds.join('\n'));
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      windowWidth: settings.windowWidth,
      windowHeight: settings.windowHeight,
    }));
  }, [settings.windowWidth, settings.windowHeight]);

  useEffect(() => {
    return () => {
      void window.widgetApi.window.previewOpacity(null);
      void window.widgetApi.window.previewUiScale(null);
    };
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const save = async (): Promise<void> => {
    const parsed = parseFeeds(feedsText);
    if (parsed.error) {
      setTab('content');
      setError(parsed.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const sectionsVisibilityChanged =
        JSON.stringify(draft.hiddenSections ?? []) !==
          JSON.stringify(settings.hiddenSections ?? []) ||
        JSON.stringify(draft.detachedWindows ?? {}) !==
          JSON.stringify(settings.detachedWindows ?? {});
      const resolvedWindowHeight =
        sectionsVisibilityChanged && draft.windowHeight === settings.windowHeight
          ? null
          : (draft.windowHeight ?? null);
      const saved = await window.widgetApi.settings.save({
        rssFeeds: parsed.feeds,
        newsGroups: draft.newsGroups ?? [],
        activeNewsGroupId: draft.activeNewsGroupId ?? null,
        newsFeedPriorities: draft.newsFeedPriorities,
        newsLimit: draft.newsLimit,
        newsRefreshSec: draft.newsRefreshSec,
        zodiacSign: draft.zodiacSign,
        opacity: draft.opacity,
        uiScale: draft.uiScale ?? DEFAULT_UI_SCALE,
        accentTheme: draft.accentTheme,
        themeMode: draft.themeMode ?? 'system',
        backdropMaterial: draft.backdropMaterial ?? 'solid',
        alwaysOnTop: draft.alwaysOnTop,
        corner: draft.corner,
        windowWidth: draft.windowWidth ?? WINDOW_WIDTH,
        windowHeight: resolvedWindowHeight,
        detachedWindows: draft.detachedWindows,
        messengerSource: draft.messengerSource,
        systemNotificationFilter: draft.systemNotificationFilter ?? 'messengers',
        messengerView: draft.messengerView,
        messengerTabLimit: draft.messengerTabLimit ?? DEFAULT_MESSENGER_TAB_LIMIT,
        messengerFeedLimit: draft.messengerFeedLimit ?? DEFAULT_MESSENGER_FEED_LIMIT,
        hiddenMessengers: draft.hiddenMessengers,
        hiddenSections: draft.hiddenSections,
        sectionOrder: draft.sectionOrder,
        weatherLocation: draft.weatherLocation,
        trafficLocation: draft.trafficLocation,
        dnd: draft.dnd,
      });
      setSaving(false);
      onSaved(saved);
      onClose();
    } catch (saveError) {
      setSaving(false);
      setError(saveError instanceof Error ? saveError.message : 'Не удалось сохранить настройки');
    }
  };

  const reset = async (): Promise<void> => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setSaving(true);
    setError(null);
    try {
      const next = await window.widgetApi.settings.reset();
      setSaving(false);
      onSaved(next);
      onClose();
    } catch (resetError) {
      setSaving(false);
      setError(resetError instanceof Error ? resetError.message : 'Не удалось сбросить настройки');
    }
  };

  return (
    <div
      className="animate-fade-in absolute inset-0 z-[90] flex items-center justify-center bg-[#04070d]/70 p-2.5 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="settings-panel animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="shrink-0 border-b border-white/[0.08] px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="settings-title" className="text-[14px] font-semibold text-white">
                Настройки
              </h2>
              <p className="mt-0.5 text-[9.5px] text-slate-400">Ваши настройки только для Вас</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40"
              aria-label="Закрыть настройки"
            >
              <X size={16} />
            </button>
          </div>
          <div
            role="tablist"
            aria-label="Разделы настроек"
            className="mt-2.5 flex gap-1 rounded-xl border border-white/[0.06] bg-black/25 p-1"
          >
            {SETTINGS_TABS.map((item) => {
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
                    selected
                      ? 'bg-cyan-300/15 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(103,232,249,0.28)]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="widget-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
          {tab === 'general' ? (
            <GeneralTab
              draft={draft}
              setDraft={setDraft}
              onPreviewAccent={onPreviewAccent}
              onOpenOnboarding={onOpenOnboarding}
              onError={setError}
            />
          ) : null}

          {tab === 'content' ? (
            <ContentTab
              draft={draft}
              setDraft={setDraft}
              feedsText={feedsText}
              setFeedsText={setFeedsText}
            />
          ) : null}

          {tab === 'messengers' ? (
            <MessengersTab draft={draft} setDraft={setDraft} onError={setError} />
          ) : null}

          {error ? (
            <p className="rounded-lg border border-rose-300/20 bg-rose-300/[0.07] px-2.5 py-2 text-[9.5px] leading-snug text-rose-200">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-black/20 px-4 py-3">
          <button
            type="button"
            onClick={() => void reset()}
            disabled={saving}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] transition disabled:opacity-40 ${
              confirmReset
                ? 'border border-rose-300/35 bg-rose-400/20 font-medium text-rose-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCcw size={11} />
            {confirmReset ? 'Точно сбросить?' : 'Сбросить'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[10px] text-slate-400 transition hover:bg-white/[0.05] hover:text-slate-200 disabled:opacity-40"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-300/15 px-3 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
            >
              <Check size={11} />
              {saving ? 'Сохраняю…' : 'Сохранить'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
