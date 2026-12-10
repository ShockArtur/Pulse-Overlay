import { useEffect, useState } from 'react';
import type { Dispatch, JSX, SetStateAction } from 'react';
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  MessengerSource,
  NotificationCapabilities,
  Settings,
  WebServiceId,
} from '../../../../shared/types';
import { WEB_SERVICES } from '../../../../shared/types';
import {
  DEFAULT_MESSENGER_FEED_LIMIT,
  DEFAULT_MESSENGER_TAB_LIMIT,
  MAX_MESSENGER_LIMIT,
  MIN_MESSENGER_LIMIT,
  WEB_SERVICE_META,
} from '../../../../shared/defaults';
import { formatIpcError } from '../../utils/format';
import { WebConnections } from '../WebConnections';
import { SectionTitle } from './ui/SectionTitle';
import { Slider } from './ui/Slider';
import { integrationLabel } from './utils';

const SOURCE_OPTIONS: Array<{ value: MessengerSource; title: string; hint: string }> = [
  { value: 'demo', title: 'Демо-данные', hint: 'Мок-сообщения, работают сразу' },
  { value: 'web', title: 'Web-сессии', hint: 'MAX, Telegram, VK, WhatsApp — вход в окне' },
  {
    value: 'system',
    title: 'Система (Windows)',
    hint: 'Telegram, WhatsApp, VK, MAX и браузеры (WinRT)',
  },
  { value: 'matrix', title: 'Matrix / mautrix', hint: 'Единый API мостов или GramJS' },
];

interface MessengersTabProps {
  draft: Settings;
  setDraft: Dispatch<SetStateAction<Settings>>;
  onError: (message: string | null) => void;
}

export function MessengersTab({ draft, setDraft, onError }: MessengersTabProps): JSX.Element {
  const [capabilities, setCapabilities] = useState<NotificationCapabilities | null>(null);
  const [probingSystemAccess, setProbingSystemAccess] = useState(false);

  useEffect(() => {
    let alive = true;
    window.widgetApi.integrations
      .getNotificationCapabilities()
      .then((value) => {
        if (alive) setCapabilities(value);
      })
      .catch(() => {
        if (alive) setCapabilities(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  const selectedCapability =
    draft.messengerSource === 'system'
      ? capabilities?.system
      : draft.messengerSource === 'matrix'
        ? capabilities?.matrix
        : undefined;
  const selectedStatus = integrationLabel(selectedCapability);

  const activeMessengerView = draft.messengerView ?? 'tabs';
  const messengerLimit =
    activeMessengerView === 'feed'
      ? (draft.messengerFeedLimit ?? DEFAULT_MESSENGER_FEED_LIMIT)
      : (draft.messengerTabLimit ?? DEFAULT_MESSENGER_TAB_LIMIT);
  const hiddenMessengers = draft.hiddenMessengers ?? [];

  const toggleMessenger = (id: WebServiceId): void => {
    setDraft({
      ...draft,
      hiddenMessengers: hiddenMessengers.includes(id)
        ? hiddenMessengers.filter((value) => value !== id)
        : [...hiddenMessengers, id],
    });
  };

  const checkSystemAccess = async (): Promise<void> => {
    if (probingSystemAccess) return;
    setProbingSystemAccess(true);
    try {
      const next = await window.widgetApi.integrations.requestSystemNotificationAccess();
      setCapabilities(next);
    } catch (probeError) {
      onError(formatIpcError(probeError, 'Не удалось проверить доступ к уведомлениям Windows'));
    } finally {
      setProbingSystemAccess(false);
    }
  };

  const openSystemPrivacySettings = (): void => {
    void window.widgetApi.integrations.openSystemNotificationSettings();
  };

  return (
    <>
      <section>
        <SectionTitle>Формат отображения</SectionTitle>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'tabs', label: 'Вкладки', hint: 'Отдельно по каждому' },
              { id: 'feed', label: 'Единая лента', hint: 'Все сообщения вместе' },
            ] as const
          ).map((option) => {
            const selected = activeMessengerView === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setDraft({ ...draft, messengerView: option.id })}
                className={`rounded-lg border px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-cyan-300/30 bg-cyan-300/[0.08] text-cyan-100'
                    : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                }`}
              >
                <span className="block text-[10px] font-medium">{option.label}</span>
                <span className="block text-[8.5px] text-slate-500">{option.hint}</span>
              </button>
            );
          })}
        </div>
        <div className="glass-inset mt-2 rounded-xl px-3 py-2.5">
          <Slider
            id="messenger-limit-range"
            label="Количество сообщений"
            valueLabel={messengerLimit}
            min={MIN_MESSENGER_LIMIT}
            max={MAX_MESSENGER_LIMIT}
            value={messengerLimit}
            onChange={(val) =>
              setDraft(
                activeMessengerView === 'feed'
                  ? { ...draft, messengerFeedLimit: val }
                  : { ...draft, messengerTabLimit: val }
              )
            }
          />
          <p className="mt-1.5 text-[8.5px] text-slate-500">
            {activeMessengerView === 'feed'
              ? 'Для режима «Единая лента» в основном окне.'
              : 'Для режима «Вкладки» в основном окне.'}
          </p>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <SectionTitle className="">Видимые мессенджеры</SectionTitle>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, hiddenMessengers: [] })}
            disabled={hiddenMessengers.length === 0}
            className="text-[8.5px] text-cyan-300/70 transition hover:text-cyan-200 disabled:text-slate-700"
          >
            Показать все
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {WEB_SERVICES.map((id) => {
            const hidden = hiddenMessengers.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleMessenger(id)}
                aria-pressed={!hidden}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                  hidden
                    ? 'border-white/[0.06] bg-white/[0.015] text-slate-600'
                    : 'border-emerald-300/15 bg-emerald-300/[0.045] text-slate-300'
                }`}
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full ${
                    hidden ? 'bg-slate-700' : 'bg-emerald-300/80'
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[10px]">{WEB_SERVICE_META[id].name}</span>
                  <span className="block text-[8px] text-slate-600">
                    {hidden ? 'скрыт' : 'показан'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
          Скрытые мессенджеры не отображаются ни во вкладках, ни в единой ленте. Вкладки автоматически
          растягиваются на доступную ширину, а web-сессии продолжают работать.
        </p>
      </section>

      <section>
        <SectionTitle>Источник сообщений</SectionTitle>
        <div className="space-y-1.5">
          {SOURCE_OPTIONS.map((option) => {
            const selected = draft.messengerSource === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setDraft({ ...draft, messengerSource: option.value })}
                className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-cyan-300/25 bg-cyan-300/[0.07]'
                    : 'border-white/[0.07] bg-white/[0.015] hover:bg-white/[0.035]'
                }`}
              >
                <span
                  className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${
                    selected ? 'border-cyan-300 bg-cyan-300/15' : 'border-white/20'
                  }`}
                >
                  {selected ? <span className="size-1.5 rounded-full bg-cyan-300" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10.5px] font-medium text-slate-300">
                    {option.title}
                  </span>
                  <span className="block text-[8.5px] text-slate-600">{option.hint}</span>
                </span>
                {option.value === 'web' ? (
                  <span className="shrink-0 text-[8px] text-cyan-300/70">локально</span>
                ) : option.value !== 'demo' ? (
                  <span
                    className={`shrink-0 text-[8px] ${
                      selected ? selectedStatus.className : 'text-slate-600'
                    }`}
                  >
                    {integrationLabel(
                      option.value === 'system' ? capabilities?.system : capabilities?.matrix
                    ).text}
                  </span>
                ) : (
                  <span className="shrink-0 text-[8px] text-emerald-300/70">готово</span>
                )}
              </button>
            );
          })}
        </div>

        {draft.messengerSource === 'matrix' && selectedCapability ? (
          <p
            className={`mt-2 rounded-lg border px-2.5 py-2 text-[8.5px] leading-relaxed ${
              selectedCapability.available
                ? 'border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-100/80'
                : 'border-amber-300/15 bg-amber-300/[0.055] text-amber-100/65'
            }`}
          >
            {selectedCapability.reason}
          </p>
        ) : null}

        {draft.messengerSource === 'system' ? (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-white/[0.08] bg-black/20 p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <ShieldCheck
                  size={14}
                  className={`mt-0.5 shrink-0 ${
                    capabilities?.system.access === 'allowed'
                      ? 'text-emerald-300'
                      : capabilities?.system.access === 'denied'
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                  }`}
                />
                <div>
                  <p className="text-[10px] font-medium text-slate-200">
                    Доступ к уведомлениям Windows:{' '}
                    <span className={selectedStatus.className}>
                      {capabilities?.system.access === 'allowed'
                        ? 'разрешён'
                        : capabilities?.system.access === 'denied'
                          ? 'запрещён'
                          : capabilities?.system.access === 'unspecified'
                            ? 'ожидает запроса'
                            : capabilities
                              ? 'недоступен'
                              : 'проверка…'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[8.5px] leading-relaxed text-slate-400">
                    {capabilities?.system.reason ??
                      'Проверяю статус WinRT UserNotificationListener…'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={probingSystemAccess}
                onClick={() => void checkSystemAccess()}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1 text-[9px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
              >
                <RefreshCw size={10} className={probingSystemAccess ? 'animate-spin' : ''} />
                {probingSystemAccess ? 'Проверяю…' : 'Проверить доступ'}
              </button>
              <button
                type="button"
                onClick={openSystemPrivacySettings}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <ExternalLink size={10} />
                Параметры Windows
              </button>
            </div>

            <div className="border-t border-white/[0.06] pt-2">
              <p className="mb-1.5 text-[9.5px] font-medium text-slate-400">
                Фильтр перехватываемых приложений
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'messengers',
                      label: 'Только мессенджеры',
                      hint: 'Telegram, WhatsApp, VK, MAX',
                    },
                    {
                      id: 'all',
                      label: 'Все приложения',
                      hint: 'Любые уведомления Windows',
                    },
                  ] as const
                ).map((mode) => {
                  const active = (draft.systemNotificationFilter ?? 'messengers') === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, systemNotificationFilter: mode.id })}
                      className={`rounded-lg border px-2 py-1.5 text-left transition ${
                        active
                          ? 'border-cyan-300/30 bg-cyan-300/[0.09] text-cyan-100'
                          : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="block text-[9.5px] font-medium">{mode.label}</span>
                      <span className="block text-[8px] text-slate-500">{mode.hint}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[8px] leading-snug text-slate-500">
                Если доступ запрещён, откройте «Параметры Windows → Конфиденциальность и защита →
                Уведомления» и включите «Доступ к уведомлениям».
              </p>
            </div>
          </div>
        ) : null}

        {draft.messengerSource === 'web' ? (
          <section>
            <SectionTitle className="mb-1">Web-сессии</SectionTitle>
            <WebConnections />
          </section>
        ) : null}
      </section>
    </>
  );
}
