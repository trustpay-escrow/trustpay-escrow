'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import NotificationBell from '@/components/NotificationBell';
import LanguageSelector from '@/components/LanguageSelector';
import { useI18n } from '@/lib/i18n';
import { useSep10Session } from '@/hooks/useSep10Session';
import { OPEN_COMMAND_PALETTE_EVENT, isMacPlatform } from '@/hooks/useKeyboardShortcuts';

interface HeaderProps {
  showDashboardLink?: boolean;
}

export function Header({ showDashboardLink = true }: HeaderProps) {
  const { t } = useI18n();
  useSep10Session();
  const [shortcutLabel, setShortcutLabel] = useState('Ctrl K');
  useEffect(() => setShortcutLabel(isMacPlatform() ? '⌘K' : 'Ctrl K'), []);

  return (
    <header className="w-full border-b border-white/[0.08] sticky top-0 z-40 transition-all">
      {/* Separate blur backdrop layer so fixed/dropdown descendants are never trapped in a backdrop-filter containing block */}
      <div
        className="absolute inset-0 -z-10 bg-[#0b0b0e]/85 backdrop-blur-xl pointer-events-none"
        aria-hidden="true"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 group-hover:scale-105 transition-transform font-black text-lg sm:text-xl">
            T
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-base sm:text-lg text-white tracking-tight group-hover:text-blue-400 transition-colors leading-tight">
              TRUSTPAY
            </span>
            <span className="text-[10px] text-[#a1a1aa] font-medium tracking-wider uppercase leading-tight">
              Stellar Escrow
            </span>
          </div>
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#052e16] text-[#22c55e] border border-[#14532d] ml-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse" aria-hidden="true"></span>
            Stellar Testnet
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#a1a1aa]">
          <Link href="/#how-it-works" className="hover:text-white transition-colors">
            {t('nav.howItWorks')}
          </Link>
          <Link href="/#features" className="hover:text-white transition-colors">
            {t('nav.features')}
          </Link>
          <Link href="/#testimonials" className="hover:text-white transition-colors">
            {t('nav.testimonials')}
          </Link>
          <Link href="/#wallet" className="hover:text-white transition-colors">
            {t('nav.connectWallet')}
          </Link>
          <Link href="/#faq" className="hover:text-white transition-colors">
            {t('nav.faq')}
          </Link>
          <Link href="/analytics" className="hover:text-white transition-colors">
            Analytics
          </Link>
          <Link href="/transactions" className="hover:text-white transition-colors">
            Ledger
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
            className="hidden sm:inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#a1a1aa] hover:text-white text-xs transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/50 cursor-pointer"
            aria-label="Open command palette"
            title="Command palette"
          >
            <span>Search</span>
            <kbd className="text-[10px] border border-white/[0.15] rounded px-1.5 py-0.5">{shortcutLabel}</kbd>
          </button>
          <LanguageSelector />
          <NotificationBell />
          {showDashboardLink && (
            <Link
              href="/projects"
              className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-blue-600/20 border border-blue-500/30 transition-all hover:shadow-blue-600/30 hover:-translate-y-0.5 whitespace-nowrap"
            >
              {t('nav.launchDashboard')} <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
