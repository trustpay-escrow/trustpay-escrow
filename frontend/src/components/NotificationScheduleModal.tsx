'use client';

import React, { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Project } from '@/types';
import { useNotifications } from '@/hooks/useNotifications';
import { AccessibleModal } from '@/components/a11y/AccessibleModal';
import { useI18n } from '@/lib/i18n';
import {
  NotificationChannelKey,
  NotificationIntervalKey,
  NotificationPreferences,
} from '@/types/notification';

const INTERVALS: Array<{
  key: NotificationIntervalKey;
  label: string;
  shortTag: string;
  description: string;
  badgeClass: string;
  ms: number;
}> = [
  {
    key: '7d',
    label: '7 days before',
    shortTag: '7d',
    description: 'Early preparation & scope check',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    ms: 7 * 24 * 60 * 60 * 1000,
  },
  {
    key: '3d',
    label: '3 days before',
    shortTag: '3d',
    description: 'Mid-window deliverable reminder',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    ms: 3 * 24 * 60 * 60 * 1000,
  },
  {
    key: '24h',
    label: '24 hours before',
    shortTag: '24h',
    description: 'Final day review & submission alert',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    ms: 24 * 60 * 60 * 1000,
  },
  {
    key: '2h',
    label: '2 hours before',
    shortTag: '2h',
    description: 'Urgent auto-release countdown alert',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    ms: 2 * 60 * 60 * 1000,
  },
];

const CHANNELS: Array<{
  key: NotificationChannelKey;
  label: string;
  icon: string;
  description: string;
}> = [
  {
    key: 'in_app',
    label: 'In-App',
    icon: '🔔',
    description: 'Live bell badge & notification drawer',
  },
  {
    key: 'browser_push',
    label: 'Browser Push',
    icon: '🖥️',
    description: 'Desktop alert even when tab is inactive',
  },
  {
    key: 'telegram',
    label: 'Telegram Bot',
    icon: '✈️',
    description: 'Instant DM webhook via Telegram bot',
  },
];

function formatDateTime(value: string | Date) {
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export interface NotificationScheduleModalProps {
  project: Project | null;
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationScheduleModal({ project, isOpen, onClose }: NotificationScheduleModalProps) {
  const { preferences, savePreferences, preferencesLoading } = useNotifications();
  const { t } = useI18n();
  const [draft, setDraft] = useState<NotificationPreferences>(preferences);
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const subtitleId = useId();
  const telegramInputId = useId();

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setDraft(preferences);
  }

  const activeIntervalCount = INTERVALS.filter((i) => draft.intervals[i.key]).length;
  const activeChannelCount = CHANNELS.filter((c) => draft.channels[c.key]).length;

  const hasUnsavedChanges = useMemo(() => {
    const intervalsChanged = INTERVALS.some(
      (i) => Boolean(draft.intervals[i.key]) !== Boolean(preferences.intervals[i.key])
    );
    const channelsChanged = CHANNELS.some(
      (c) => Boolean(draft.channels[c.key]) !== Boolean(preferences.channels[c.key])
    );
    const chatIdChanged = (draft.telegramChatId || '').trim() !== (preferences.telegramChatId || '').trim();
    return intervalsChanged || channelsChanged || chatIdChanged;
  }, [draft, preferences]);

  const browserPushPermission =
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : null;

  const timetable = useMemo(() => {
    const nowMs = Date.now();
    const rows: Array<{
      milestoneId: string;
      milestoneTitle: string;
      dueDate: string;
      intervalLabel: string;
      intervalTag: string;
      badgeClass: string;
      remindAt: string;
      isPast: boolean;
      channels: string[];
    }> = [];

    (project?.milestones || []).forEach((milestone) => {
      if (!milestone.due_date) return;
      const due = new Date(milestone.due_date);
      if (Number.isNaN(due.getTime())) return;

      INTERVALS.forEach((interval) => {
        if (!draft.intervals[interval.key]) return;
        const remindMs = due.getTime() - interval.ms;
        rows.push({
          milestoneId: milestone.id,
          milestoneTitle: milestone.title,
          dueDate: milestone.due_date as string,
          intervalLabel: interval.label,
          intervalTag: interval.shortTag,
          badgeClass: interval.badgeClass,
          remindAt: new Date(remindMs).toISOString(),
          isPast: remindMs < nowMs,
          channels: CHANNELS.filter((channel) => draft.channels[channel.key]).map((channel) => channel.label),
        });
      });
    });

    return rows.sort((a, b) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime());
  }, [draft, project]);

  if (!isOpen) return null;

  const toggleInterval = (key: NotificationIntervalKey) => {
    setDraft((prev) => ({
      ...prev,
      intervals: { ...prev.intervals, [key]: !prev.intervals[key] },
    }));
  };

  const setAllIntervals = (enabled: boolean) => {
    setDraft((prev) => ({
      ...prev,
      intervals: {
        '7d': enabled,
        '3d': enabled,
        '24h': enabled,
        '2h': enabled,
      },
    }));
  };

  const toggleChannel = async (key: NotificationChannelKey) => {
    const nextValue = !draft.channels[key];
    if (key === 'browser_push' && nextValue && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        await Notification.requestPermission();
      } catch {
        // Permission denial is handled by the browser; keep the preference selectable.
      }
    }
    setDraft((prev) => ({
      ...prev,
      channels: { ...prev.channels, [key]: nextValue },
    }));
  };

  const handleSave = async () => {
    if (draft.channels.telegram && !(draft.telegramChatId || '').trim()) {
      toast.error('Please enter your Telegram chat ID before enabling Telegram Bot alerts.');
      return;
    }
    setSaving(true);
    try {
      const ok = await savePreferences({
        ...draft,
        telegramChatId: (draft.telegramChatId || '').trim(),
      });
      if (ok) {
        toast.success('Notification schedule saved');
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabelledBy={titleId}
      ariaDescribedBy={subtitleId}
      backdropClassName="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
      dialogClassName="bg-[#121217] border border-white/[0.1] rounded-2xl max-w-2xl w-full shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden"
    >
      {/* Sticky Header */}
      <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08] bg-[#16161c] flex items-start justify-between gap-4 shrink-0">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-lg shrink-0 shadow-inner"
            aria-hidden="true"
          >
            ⏰
          </div>
          <div className="min-w-0">
            <h3 id={titleId} className="text-base sm:text-lg font-extrabold text-white tracking-tight">
              {t('notifications.scheduleTitle')}
            </h3>
            <p id={subtitleId} className="text-xs text-[#a1a1aa] mt-0.5 truncate">
              {project
                ? project.title
                : t('notifications.scheduleSubtitle')}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/25">
                {t('notifications.intervalsActive', { active: activeIntervalCount, total: INTERVALS.length })}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                {t('notifications.channelsOn', { active: activeChannelCount, total: CHANNELS.length })}
              </span>
              {project && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/[0.05] text-[#d4d4d8] border border-white/[0.08]">
                  {timetable.length} scheduled alert{timetable.length === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#a1a1aa] hover:text-white inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          aria-label="Close reminder scheduler"
        >
          <span aria-hidden="true" className="text-sm">✕</span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left Column: Reminder Intervals */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#d4d4d8]">
                Reminder intervals
              </h4>
              <button
                type="button"
                onClick={() => setAllIntervals(activeIntervalCount < INTERVALS.length)}
                className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
              >
                {activeIntervalCount < INTERVALS.length ? 'Enable all' : 'Clear all'}
              </button>
            </div>

            <div className="space-y-2">
              {INTERVALS.map((interval) => {
                const enabled = Boolean(draft.intervals[interval.key]);
                return (
                  <label
                    key={interval.key}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 cursor-pointer transition-all ${
                      enabled
                        ? 'border-blue-500/40 bg-blue-500/[0.07] hover:bg-blue-500/[0.1]'
                        : 'border-white/[0.07] bg-[#18181f] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border shrink-0 ${interval.badgeClass}`}
                      >
                        {interval.shortTag}
                      </span>
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm text-white font-semibold block">
                          {interval.label}
                        </span>
                        <span className="text-[11px] text-[#a1a1aa] block leading-snug">
                          {interval.description}
                        </span>
                      </div>
                    </div>

                    <div className="relative inline-flex items-center shrink-0">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleInterval(interval.key)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 ${
                          enabled ? 'bg-blue-600' : 'bg-[#2e2e38]'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Right Column: Delivery Channels */}
          <div className="space-y-3">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#d4d4d8]">
              Delivery channels
            </h4>

            <div className="space-y-2">
              {CHANNELS.map((channel) => {
                const enabled = Boolean(draft.channels[channel.key]);
                return (
                  <label
                    key={channel.key}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 cursor-pointer transition-all ${
                      enabled
                        ? 'border-emerald-500/35 bg-emerald-500/[0.06] hover:bg-emerald-500/[0.1]'
                        : 'border-white/[0.07] bg-[#18181f] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sm shrink-0 mt-0.5"
                        aria-hidden="true"
                      >
                        {channel.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs sm:text-sm text-white font-semibold">
                            {channel.label}
                          </span>
                          {channel.key === 'browser_push' && browserPushPermission === 'denied' && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-500/15 text-red-300 border border-red-500/30">
                              Blocked in browser
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#a1a1aa] block leading-snug">
                          {channel.description}
                        </span>
                      </div>
                    </div>

                    <div className="relative inline-flex items-center shrink-0">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => void toggleChannel(channel.key)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 ${
                          enabled ? 'bg-emerald-600' : 'bg-[#2e2e38]'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </div>
                  </label>
                );
              })}

              {draft.channels.telegram && (
                <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3.5 space-y-1.5">
                  <label htmlFor={telegramInputId} className="block text-xs font-semibold text-white">
                    Telegram chat ID
                  </label>
                  <input
                    id={telegramInputId}
                    value={draft.telegramChatId || ''}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, telegramChatId: event.target.value }))
                    }
                    placeholder="e.g. 123456789"
                    className="w-full px-3.5 py-2 bg-[#121217] border border-white/[0.12] rounded-xl text-sm text-white placeholder-[#71717a] focus:outline-none focus:border-sky-400 transition-colors"
                  />
                  <p className="text-[11px] text-[#a1a1aa]">
                    Message your TrustPay Telegram bot with <code className="text-sky-300 font-mono">/start</code> to obtain your numeric chat ID.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scheduled Alert Timetable */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#d4d4d8]">
              Scheduled alert timetable
            </h4>
            {project && timetable.length > 0 && (
              <span className="text-[11px] text-[#a1a1aa]">
                Sorted chronologically by trigger time
              </span>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#16161d] max-h-60 overflow-y-auto divide-y divide-white/[0.06]">
            {!project ? (
              <div className="p-6 text-center space-y-1.5">
                <div className="text-xl" aria-hidden="true">📅</div>
                <p className="text-xs font-semibold text-white">Global Default Schedule</p>
                <p className="text-xs text-[#a1a1aa] max-w-md mx-auto">
                  These intervals and channels apply across all your escrows. Open a specific project&apos;s <span className="text-amber-300 font-semibold">Reminders</span> button to preview its milestone alert timetable.
                </p>
              </div>
            ) : timetable.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <div className="text-xl" aria-hidden="true">🔕</div>
                <p className="text-xs font-semibold text-white">No reminders scheduled</p>
                <p className="text-xs text-[#a1a1aa]">
                  No milestone reminders scheduled. Enable an interval and ensure milestones have due dates.
                </p>
              </div>
            ) : (
              timetable.map((row, index) => (
                <div
                  key={`${row.milestoneId}-${row.intervalLabel}-${index}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${row.badgeClass}`}
                      >
                        {row.intervalTag}
                      </span>
                      <p className="text-xs font-bold text-white truncate">{row.milestoneTitle}</p>
                      {row.isPast && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-white/[0.06] text-[#a1a1aa] shrink-0">
                          Elapsed
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#a1a1aa]">
                      Due {formatDateTime(row.dueDate)} • {row.intervalLabel}
                    </p>
                  </div>

                  <div className="flex flex-wrap sm:flex-col sm:items-end gap-1 shrink-0">
                    <span className="text-[11px] text-blue-300 font-semibold">
                      {formatDateTime(row.remindAt)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {row.channels.length > 0 ? (
                        row.channels.map((ch) => (
                          <span
                            key={ch}
                            className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] text-[#d4d4d8] font-medium"
                          >
                            {ch}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-amber-400 font-medium">No channels selected</span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Sticky Footer */}
      <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#16161c] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
        <div className="text-[11px] text-[#a1a1aa] flex items-center gap-1.5">
          {hasUnsavedChanges ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
              <span className="text-amber-300 font-medium">Unsaved schedule changes</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>Preferences synced</span>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#e4e4e7] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || preferencesLoading}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-600/25 transition-all active:scale-95 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save schedule'}
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
