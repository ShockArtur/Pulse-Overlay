import { useEffect, useState } from 'react';
import type { Dispatch, JSX, SetStateAction } from 'react';
import { FolderPlus, Loader2, MapPin, Search, Trash2 } from 'lucide-react';
import type { NewsGroup, NewsPriority, Settings, WeatherCity } from '../../../../shared/types';
import { ZODIAC_SIGNS } from '../../../../shared/types';
import {
  DEFAULT_NEWS_LIMIT,
  DEFAULT_NEWS_REFRESH_SEC,
  DEFAULT_TRAFFIC_LOCATION,
  DEFAULT_WEATHER_LOCATION,
  MAX_NEWS_LIMIT,
  MIN_NEWS_LIMIT,
  NEWS_REFRESH_OPTIONS_SEC,
  ZODIAC_META,
} from '../../../../shared/defaults';
import { formatIpcError, formatRefreshInterval } from '../../utils/format';
import { SectionTitle } from './ui/SectionTitle';
import { Slider } from './ui/Slider';
import { parseFeeds } from './utils';

interface ContentTabProps {
  draft: Settings;
  setDraft: Dispatch<SetStateAction<Settings>>;
  feedsText: string;
  setFeedsText: Dispatch<SetStateAction<string>>;
}

export function ContentTab({
  draft,
  setDraft,
  feedsText,
  setFeedsText,
}: ContentTabProps): JSX.Element {
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<WeatherCity[]>([]);
  const [citySearching, setCitySearching] = useState(false);
  const [cityError, setCityError] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [feedDiscoverInput, setFeedDiscoverInput] = useState('');
  const [feedDiscovering, setFeedDiscovering] = useState(false);
  const [feedDiscoverMessage, setFeedDiscoverMessage] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const query = cityQuery.trim();
    if (query.length < 2) {
      setCityResults([]);
      setCitySearching(false);
      setCityError(null);
      return;
    }

    let alive = true;
    setCitySearching(true);
    setCityError(null);
    const timer = window.setTimeout(() => {
      window.widgetApi.weather
        .searchCities(query)
        .then((results) => {
          if (!alive) return;
          setCityResults(results);
          setCitySearching(false);
        })
        .catch((searchError: unknown) => {
          if (!alive) return;
          setCityResults([]);
          setCitySearching(false);
          setCityError(formatIpcError(searchError, 'Не удалось найти город'));
        });
    }, 300);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [cityQuery]);

  const runDiscoverFeed = (): void => {
    if (feedDiscovering || !feedDiscoverInput.trim()) return;
    setFeedDiscovering(true);
    setFeedDiscoverMessage(null);
    void window.widgetApi.news
      .discover(feedDiscoverInput)
      .then((res) => {
        const existing = parseFeeds(feedsText).feeds;
        if (existing.includes(res.url)) {
          setFeedDiscoverMessage({ type: 'ok', text: `Уже в списке: ${res.title}` });
        } else {
          setFeedsText((prev) => (prev.trim() ? `${prev.trim()}\n${res.url}` : res.url));
          setFeedDiscoverInput('');
          setFeedDiscoverMessage({ type: 'ok', text: `Добавлено: ${res.title}` });
        }
      })
      .catch((err: unknown) => {
        const raw = formatIpcError(err, 'Не удалось найти ленту');
        setFeedDiscoverMessage({
          type: 'error',
          text: `${raw}. Попробуйте подключить публичный Telegram-канал этого издания (@канал или https://t.me/…).`,
        });
      })
      .finally(() => setFeedDiscovering(false));
  };

  const weatherLocation = draft.weatherLocation ?? DEFAULT_WEATHER_LOCATION;
  const trafficLocation = draft.trafficLocation ?? DEFAULT_TRAFFIC_LOCATION;
  const newsLimit = draft.newsLimit ?? DEFAULT_NEWS_LIMIT;
  const newsRefreshSec = draft.newsRefreshSec ?? DEFAULT_NEWS_REFRESH_SEC;
  const newsRefreshIndex = NEWS_REFRESH_OPTIONS_SEC.reduce(
    (bestIdx, value, idx) =>
      Math.abs(value - newsRefreshSec) <
      Math.abs(NEWS_REFRESH_OPTIONS_SEC[bestIdx] - newsRefreshSec)
        ? idx
        : bestIdx,
    0
  );
  const feedCount = feedsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
  const newsGroups = draft.newsGroups ?? [];
  const activeFeeds = parseFeeds(feedsText).feeds;

  const createGroup = (): void => {
    const name = newGroupName.trim();
    if (!name) return;
    const id = `grp-${Date.now().toString(36)}`;
    const nextGroup: NewsGroup = { id, name: name.slice(0, 80), feeds: [] };
    setDraft((prev) => ({
      ...prev,
      newsGroups: [...(prev.newsGroups ?? []), nextGroup],
    }));
    setNewGroupName('');
  };

  const removeGroup = (groupId: string): void => {
    setDraft((prev) => ({
      ...prev,
      newsGroups: (prev.newsGroups ?? []).filter((g) => g.id !== groupId),
      activeNewsGroupId: prev.activeNewsGroupId === groupId ? null : prev.activeNewsGroupId,
    }));
  };

  const toggleFeedInGroup = (groupId: string, feedUrl: string): void => {
    setDraft((prev) => ({
      ...prev,
      newsGroups: (prev.newsGroups ?? []).map((g) => {
        if (g.id !== groupId) return g;
        const exists = g.feeds.includes(feedUrl);
        return {
          ...g,
          feeds: exists ? g.feeds.filter((url) => url !== feedUrl) : [...g.feeds, feedUrl],
        };
      }),
    }));
  };

  const nextPriority: Record<NewsPriority, NewsPriority> = {
    normal: 'high',
    high: 'low',
    low: 'normal',
  };
  const priorityLabel: Record<NewsPriority, string> = {
    high: 'Высокий',
    normal: 'Обычный',
    low: 'Низкий',
  };
  const priorityClass: Record<NewsPriority, string> = {
    high: 'border-amber-400/35 bg-amber-400/15 text-amber-200',
    normal: 'border-white/10 bg-white/5 text-slate-300',
    low: 'border-white/5 bg-black/25 text-slate-500',
  };

  return (
    <>
      <section>
        <SectionTitle>Гороскоп</SectionTitle>
        <label className="block text-[10px] text-slate-400" htmlFor="zodiac-select">
          Знак зодиака
        </label>
        <div className="relative mt-1.5">
          <select
            id="zodiac-select"
            value={draft.zodiacSign}
            onChange={(event) =>
              setDraft({
                ...draft,
                zodiacSign: event.target.value as Settings['zodiacSign'],
              })
            }
            className="w-full appearance-none rounded-xl border border-white/10 bg-black/25 py-2 pl-3 pr-9 text-[11.5px] text-slate-200 outline-none transition focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
          >
            {ZODIAC_SIGNS.map((sign) => (
              <option key={sign} value={sign}>
                {ZODIAC_META[sign].label} · {ZODIAC_META[sign].dates}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-slate-500">
            ▾
          </span>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <SectionTitle className="">Город (Погода и Пробки)</SectionTitle>
          <span className="text-[8px] text-cyan-300/60">Open-Meteo · Пробки</span>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.018] p-2.5">
          <div className="flex items-start gap-2">
            <MapPin size={13} className="mt-0.5 shrink-0 text-cyan-300/80" />
            <div className="min-w-0">
              <p className="truncate text-[10.5px] font-medium text-slate-200">
                {weatherLocation.name}
              </p>
              <p className="truncate text-[8.5px] text-slate-500">
                {[weatherLocation.admin1, weatherLocation.country].filter(Boolean).join(', ') ||
                  'Текущий город'}
                {trafficLocation.name && trafficLocation.name !== weatherLocation.name
                  ? ` · Пробки: ${trafficLocation.name}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="relative mt-2">
            <Search
              size={12}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600"
            />
            <input
              type="search"
              value={cityQuery}
              onChange={(event) => setCityQuery(event.target.value)}
              placeholder="Найти город или населённый пункт…"
              className="w-full rounded-lg border border-white/10 bg-black/25 py-1.5 pl-7 pr-8 text-[10px] text-slate-300 outline-none transition placeholder:text-slate-700 focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
            />
            {citySearching ? (
              <Loader2
                size={12}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-cyan-300/60"
              />
            ) : null}
          </div>

          {cityQuery.trim().length >= 2 ? (
            <div className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0b111e]">
              {cityResults.length > 0 ? (
                cityResults.map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => {
                      const nextWeather = {
                        name: city.name,
                        latitude: city.latitude,
                        longitude: city.longitude,
                        ...(city.country ? { country: city.country } : {}),
                        ...(city.admin1 ? { admin1: city.admin1 } : {}),
                        ...(city.timezone ? { timezone: city.timezone } : {}),
                      };
                      setDraft((prev) => ({
                        ...prev,
                        weatherLocation: nextWeather,
                      }));
                      setCityQuery('');
                      setCityResults([]);
                      void window.widgetApi.traffic
                        .searchCities(city.name)
                        .then((matches) => {
                          if (matches.length === 0) return;
                          const best = matches[0];
                          setDraft((prev) => ({
                            ...prev,
                            trafficLocation: {
                              name: best.name,
                              regionId: best.id,
                              ...(best.subtitle ? { subtitle: best.subtitle } : {}),
                              ...(best.latitude !== undefined ? { latitude: best.latitude } : {}),
                              ...(best.longitude !== undefined
                                ? { longitude: best.longitude }
                                : {}),
                            },
                          }));
                        })
                        .catch(() => undefined);
                    }}
                    className="flex w-full items-center justify-between gap-2 border-b border-white/[0.04] px-2.5 py-1.5 text-left transition last:border-0 hover:bg-white/[0.055]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[10px] text-slate-300">{city.name}</span>
                      <span className="block truncate text-[8px] text-slate-600">
                        {[city.admin1, city.country].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[8px] text-slate-700">
                      {city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
                    </span>
                  </button>
                ))
              ) : !citySearching && !cityError ? (
                <p className="px-2.5 py-2 text-[9px] text-slate-600">Ничего не найдено</p>
              ) : null}
            </div>
          ) : null}

          {cityError ? (
            <p className="mt-1.5 text-[8.5px] leading-snug text-rose-300/80">{cityError}</p>
          ) : null}
        </div>
        <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
          Выбранный город используется сразу для прогноза погоды и загруженности дорог.
        </p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <SectionTitle className="">Ленты новостей и Telegram</SectionTitle>
          <span className="text-[8.5px] text-slate-500">{feedCount} источников</span>
        </div>
        <div className="glass-inset mb-2.5 rounded-xl px-3 py-2.5">
          <Slider
            id="news-limit-range"
            label="Количество строчек новостей"
            valueLabel={newsLimit}
            min={MIN_NEWS_LIMIT}
            max={MAX_NEWS_LIMIT}
            value={newsLimit}
            onChange={(val) => setDraft({ ...draft, newsLimit: val })}
          />

          <div className="mt-3 border-t border-white/[0.06] pt-2.5">
            <Slider
              id="news-refresh-range"
              label="Обновление новостей"
              valueLabel={formatRefreshInterval(newsRefreshSec)}
              min={0}
              max={NEWS_REFRESH_OPTIONS_SEC.length - 1}
              value={newsRefreshIndex}
              onChange={(idx) =>
                setDraft({
                  ...draft,
                  newsRefreshSec: NEWS_REFRESH_OPTIONS_SEC[idx],
                })
              }
            />
            <div className="mt-1 flex justify-between text-[8.5px] text-slate-500">
              <span>5 сек</span>
              <span>30 сек</span>
              <span>5 мин</span>
              <span>10 мин</span>
            </div>
          </div>
        </div>

        <textarea
          value={feedsText}
          onChange={(event) => setFeedsText(event.target.value)}
          rows={5}
          spellCheck={false}
          placeholder="https://t.me/if_market_news"
          className="w-full resize-none rounded-xl border border-white/10 bg-black/25 px-3 py-2 font-mono text-[9.5px] leading-relaxed text-slate-300 outline-none transition placeholder:text-slate-700 focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
        />

        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            value={feedDiscoverInput}
            onChange={(event) => {
              setFeedDiscoverInput(event.target.value);
              if (feedDiscoverMessage) setFeedDiscoverMessage(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                runDiscoverFeed();
              }
            }}
            placeholder="Вставьте сайт, @канал или RSS — найдём автоматически…"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[10px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/30"
          />
          <button
            type="button"
            disabled={feedDiscovering || !feedDiscoverInput.trim()}
            onClick={runDiscoverFeed}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-40"
          >
            {feedDiscovering ? <Loader2 size={11} className="animate-spin" /> : <Search size={11} />}
            {feedDiscovering ? 'Поиск…' : 'Найти'}
          </button>
        </div>

        {feedDiscoverMessage ? (
          <p
            className={`mt-1 text-[9px] ${
              feedDiscoverMessage.type === 'error' ? 'text-rose-300/85' : 'text-emerald-300/85'
            }`}
          >
            {feedDiscoverMessage.text}
          </p>
        ) : null}

        <p className="mt-1.5 text-[9px] leading-snug text-slate-400">
          По одному URL на строку (без ограничения количества): поддерживаются RSS/Atom и публичные
          каналы <span className="text-slate-300">https://t.me/...</span>.
        </p>

        <div className="mt-2.5 space-y-2 rounded-xl border border-white/[0.07] bg-black/15 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-medium text-slate-300">Папки / группы лент</span>
            <span className="text-[8.5px] text-slate-500">{newsGroups.length} папок</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  createGroup();
                }
              }}
              placeholder="Название папки (напр. Финансы, IT)…"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1 text-[10px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/30"
            />
            <button
              type="button"
              onClick={createGroup}
              disabled={!newGroupName.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-40"
            >
              <FolderPlus size={11} />
              Создать
            </button>
          </div>
          {newsGroups.length > 0 ? (
            <div className="space-y-2">
              {newsGroups.map((group) => (
                <div
                  key={group.id}
                  className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] font-medium text-slate-200">
                      {group.name}{' '}
                      <span className="text-[8.5px] text-slate-500">({group.feeds.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeGroup(group.id)}
                      className="text-slate-500 transition hover:text-rose-300"
                      title="Удалить папку"
                      aria-label={`Удалить папку ${group.name}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                  {activeFeeds.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {activeFeeds.map((feedUrl) => {
                        const included = group.feeds.includes(feedUrl);
                        const shortLabel = feedUrl
                          .replace(/^https?:\/\/(www\.)?/i, '')
                          .replace(/^t\.me\//i, '@');
                        return (
                          <button
                            key={feedUrl}
                            type="button"
                            onClick={() => toggleFeedInGroup(group.id, feedUrl)}
                            className={`max-w-[160px] truncate rounded border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
                              included
                                ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100'
                                : 'border-white/[0.06] bg-black/20 text-slate-500 hover:text-slate-300'
                            }`}
                            title={feedUrl}
                          >
                            {shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {activeFeeds.length > 0 ? (
          <div className="mt-2.5 space-y-1">
            <div className="text-[9.5px] font-medium text-slate-400">Приоритет источников</div>
            {activeFeeds.map((feedUrl) => {
              const current: NewsPriority = draft.newsFeedPriorities?.[feedUrl] ?? 'normal';
              const displayUrl = feedUrl.replace(/^https?:\/\/(www\.)?/i, '');
              return (
                <div
                  key={feedUrl}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/20 px-2.5 py-1"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-slate-300">
                    {displayUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        newsFeedPriorities: {
                          ...(prev.newsFeedPriorities ?? {}),
                          [feedUrl]: nextPriority[current],
                        },
                      }))
                    }
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[9px] font-medium transition hover:brightness-110 ${priorityClass[current]}`}
                  >
                    {priorityLabel[current]}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    </>
  );
}
