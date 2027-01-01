'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useNotifications } from '@/hooks/useNotifications';
import { useNotificationSounds } from '@/hooks/useNotificationSounds';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useRovingTabIndex } from '@/hooks/useRovingTabIndex';
import { NotificationCategory, NotificationItem, getNotificationCategory } from '@/types/notification';
import { useI18n } from '@/lib/i18n';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSchedule?: () => void;
}

export function NotificationCenter({ isOpen, onClose, onOpenSchedule }: NotificationCenterProps) {
  const {
    filteredNotifications,
    unreadCountsByCategory,
    activeTab,
    setActiveTab,
    loading,
    markAsRead,
    markAllAsRead,
    removeNotification,
    refresh,
  } = useNotifications();

  const { isMuted, toggleMute, volume, setNotificationVolume } = useNotificationSounds();
  const { t } = useI18n();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useFocusTrap(drawerRef, {
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const tabs: { key: NotificationCategory; label: string; icon: string }[] = [
    { key: 'all', label: t('notifications.all'), icon: '🔔' },
    { key: 'escrow', label: t('notifications.escrow'), icon: '💰' },
    { key: 'proposals', label: t('notifications.proposals'), icon: '📬' },
    { key: 'disputes', label: t('notifications.disputes'), icon: '⚠️' },
    { key: 'system', label: t('notifications.system'), icon: '⚙️' },
  ];

  const activeTabIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === activeTab)
  );
  const { getItemProps: getTabProps } = useRovingTabIndex({
    count: tabs.length,
    activeIndex: activeTabIndex,
    onSelect: (index) => setActiveTab(tabs[index].key),
    orientation: 'horizontal',
  });

  const displayedNotifications = useMemo(
    () => (unreadOnly ? filteredNotifications.filter((n) => !n.is_read) : filteredNotifications),
    [filteredNotifications, unreadOnly]
  );

  const totalUnread = unreadCountsByCategory.all || 0;

  const formatTimestamp = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMs / 3600000);
      const diffDays = Math.floor(diffMs / 86400000);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      return `${diffDays}d ago`;
    } catch {
      return '';
    }
  };

  const getCategoryStyle = (item: NotificationItem) => {
    const cat = getNotificationCategory(item);
    switch (cat) {
      case 'proposals':
        return { icon: '📬', box: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300' };
      case 'disputes':
        return { icon: '⚖️', box: 'bg-amber-500/15 border-amber-500/30 text-amber-300' };
      case 'escrow':
        return { icon: '💰', box: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' };
      default:
        return { icon: '🔔', box: 'bg-blue-500/15 border-blue-500/30 text-blue-300' };
    }
  };

  const getTargetLink = (item: NotificationItem): string => {
    if (item.link) return item.link;
    if (item.project_id) return `/projects/${item.project_id}`;
    return '/projects';
  };

  if (!isOpen) return null;

  const drawerContent = (
    <div className="fixed inset-0 z-[100] flex justify-end">
      {/* Backdrop overlay */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Responsive Slide-over Drawer */}
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative w-full sm:max-w-[440px] h-[100dvh] bg-[#101015] border-l border-white/[0.1] shadow-2xl flex flex-col z-10 focus:outline-none overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08] bg-[#15151c] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 text-base shrink-0 shadow-inner"
              aria-hidden="true"
            >
              🔔
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id={titleId} className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
                  {t('notifications.title')}
                </h2>
                {totalUnread > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-600 text-[10px] font-bold text-white shrink-0">
                    {t('notifications.newBadge', { count: totalUnread })}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#a1a1aa] truncate">
                {totalUnread > 0 ? t('notifications.subtitleUnread') : t('notifications.subtitleCaughtUp')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSchedule && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSchedule();
                }}
                aria-label="Open milestone reminder schedule"
                className="w-8 h-8 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                title="Reminder schedule"
              >
                <span aria-hidden="true" className="text-sm">⏰</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => refresh()}
              aria-label="Refresh notifications"
              className="w-8 h-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#a1a1aa] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              title="Refresh"
            >
              <span aria-hidden="true" className={loading ? 'inline-block animate-spin' : ''}>🔄</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notification center"
              className="w-8 h-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#a1a1aa] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              title="Close Drawer"
            >
              <span aria-hidden="true" className="text-sm">✕</span>
            </button>
          </div>
        </div>

        {/* Sound Settings Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-[#181820] border-b border-white/[0.07] flex items-center justify-between gap-3 text-xs text-[#a1a1aa] shrink-0">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="text-sm">{isMuted ? '🔇' : '🔊'}</span>
            <span className="text-[11px] font-semibold text-[#d4d4d8]">{t('notifications.soundSettings')}</span>
          </div>
          <div className="flex items-center gap-2.5">
            {!isMuted && (
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  aria-label="Notification alert volume"
                  onChange={(e) => setNotificationVolume(Number(e.target.value))}
                  className="w-20 h-1.5 accent-blue-500 cursor-pointer"
                  title={`Volume: ${volume}%`}
                />
                <span className="text-[10px] font-mono text-[#a1a1aa] w-7 text-right">{volume}%</span>
              </div>
            )}
            <button
              type="button"
              onClick={toggleMute}
              aria-label="Mute sound alerts"
              aria-pressed={isMuted}
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                isMuted
                  ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20'
                  : 'bg-blue-500/10 border-blue-500/30 text-blue-300 hover:bg-blue-500/20'
              }`}
            >
              {isMuted ? t('notifications.unmute') : t('notifications.mute')}
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label="Notification categories"
          className="flex items-center gap-1 px-3 sm:px-4 py-2.5 bg-[#121218] border-b border-white/[0.07] overflow-x-auto no-scrollbar shrink-0"
        >
          {tabs.map((tab, index) => {
            const isActive = activeTab === tab.key;
            const count = unreadCountsByCategory[tab.key] || 0;
            const tabProps = getTabProps(index);
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                ref={tabProps.ref}
                tabIndex={tabProps.tabIndex}
                onKeyDown={tabProps.onKeyDown}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                    : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <span aria-hidden="true" className="text-[11px]">{tab.icon}</span>
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      isActive ? 'bg-white/20 text-white' : 'bg-blue-500/20 text-blue-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Filter & Bulk Action Sub-bar */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.07] bg-[#131319] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[#a1a1aa] font-medium" role="status" aria-live="polite">
              {displayedNotifications.length} notification{displayedNotifications.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => setUnreadOnly((v) => !v)}
              aria-pressed={unreadOnly}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                unreadOnly
                  ? 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                  : 'bg-white/[0.04] border-white/[0.08] text-[#a1a1aa] hover:text-white'
              }`}
            >
              Unread only
            </button>
          </div>

          {unreadCountsByCategory[activeTab] > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
            >
              <span aria-hidden="true">✓ </span>Mark all as read
            </button>
          )}
        </div>

        {/* Scrollable Notifications List */}
        <div
          className="flex-1 overflow-y-auto divide-y divide-white/[0.06]"
          role="region"
          aria-label="Notifications"
          aria-live="polite"
        >
          {loading && displayedNotifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#a1a1aa] space-y-2.5" role="status">
              <div
                className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"
                aria-hidden="true"
              />
              <p>Loading notifications...</p>
            </div>
          ) : displayedNotifications.length === 0 ? (
            <div className="p-10 sm:p-12 text-center space-y-3">
              <div
                className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-2xl mx-auto"
                aria-hidden="true"
              >
                🔕
              </div>
              <p className="text-sm font-bold text-white">
                {unreadOnly ? 'No unread notifications' : 'No notifications in this tab'}
              </p>
              <p className="text-xs text-[#a1a1aa] max-w-xs mx-auto leading-relaxed">
                {unreadOnly
                  ? 'You have read all alerts in this category. Turn off the Unread only filter to view earlier activity.'
                  : 'Any updates regarding your escrows, proposals, milestones, or dispute events will show up here.'}
              </p>
            </div>
          ) : (
            displayedNotifications.map((item) => {
              const deepLink = getTargetLink(item);
              const style = getCategoryStyle(item);
              return (
                <div
                  key={item.id}
                  className={`p-4 transition-colors flex items-start gap-3.5 relative group ${
                    !item.is_read
                      ? 'bg-blue-500/[0.07] hover:bg-blue-500/[0.11] border-l-2 border-l-blue-500'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center text-base shrink-0 shadow-inner ${style.box}`}
                    aria-hidden="true"
                  >
                    {style.icon}
                  </div>

                  <div className="flex-1 min-w-0 pr-5">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-xs font-bold leading-snug ${!item.is_read ? 'text-white' : 'text-[#d4d4d8]'}`}>
                        {item.title}
                      </p>
                      <span className="text-[10px] text-[#a1a1aa] shrink-0 font-medium whitespace-nowrap">
                        {formatTimestamp(item.created_at)}
                      </span>
                    </div>

                    <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed line-clamp-3">
                      {item.message}
                    </p>

                    {/* 1-Click Deep Link & Read Action */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      <Link
                        href={deepLink}
                        onClick={() => {
                          if (!item.is_read) markAsRead(item.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 text-[11px] font-bold text-blue-300 transition-colors"
                      >
                        <span>View Details</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => markAsRead(item.id)}
                          className="text-[11px] font-medium text-[#a1a1aa] hover:text-white transition-colors cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Unread indicator dot */}
                  {!item.is_read && (
                    <span
                      className="w-2 h-2 rounded-full bg-blue-400 shrink-0 mt-1.5"
                      aria-hidden="true"
                    />
                  )}

                  {/* Dismiss button (visible on touch devices, hover-enhanced on desktop) */}
                  <button
                    type="button"
                    onClick={() => removeNotification(item.id)}
                    aria-label={`Dismiss notification: ${item.title}`}
                    className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 text-[#a1a1aa] hover:text-red-400 text-xs transition-opacity absolute right-2.5 top-2.5 p-1 rounded-lg hover:bg-white/[0.06] cursor-pointer"
                    title="Dismiss"
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(drawerContent, document.body);
  }

  return drawerContent;
}

export default NotificationCenter;
