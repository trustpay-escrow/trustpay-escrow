'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  const pathname = usePathname();
  useSep10Session();

  const [shortcutLabel, setShortcutLabel] = useState('Ctrl K');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setShortcutLabel(isMacPlatform() ? '⌘K' : 'Ctrl K');
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navItems = [
    { href: '/#how-it-works', label: t('nav.howItWorks'), active: false },
    { href: '/#features', label: t('nav.features'), active: false },
    { href: '/#faq', label: t('nav.faq'), active: false },
    { href: '/analytics', label: t('nav.analytics'), active: pathname === '/analytics' },
    { href: '/transactions', label: t('nav.ledger'), active: pathname === '/transactions' },
  ];

  return (
    <header className="w-full border-b border-white/[0.08] sticky top-0 z-40 transition-all">
      {/* Separate blur backdrop layer so fixed/dropdown descendants are never trapped in a backdrop-filter containing block */}
      <div
        className="absolute inset-0 -z-10 bg-[#09090d]/85 backdrop-blur-xl pointer-events-none"
        aria-hidden="true"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[70px] flex items-center justify-between gap-3">
        {/* Left: Brand Identity */}
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 ring-1 ring-white/15 group-hover:scale-105 transition-transform font-black text-lg">
            T
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-sm sm:text-base text-white tracking-tight group-hover:text-blue-400 transition-colors leading-none">
              TRUSTPAY
            </span>
            <span className="text-[10px] text-[#a1a1aa] font-medium tracking-wider uppercase leading-tight mt-0.5 whitespace-nowrap">
              {t('nav.brandSubtitle')}
            </span>
          </div>
          <span className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 ml-1.5 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            {t('nav.testnetBadge')}
          </span>
        </Link>

        {/* Center: Clean Single-Row Pill Navigation (Zero Wrapping) */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.07] shrink-0"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`px-3.5 py-1.5 rounded-full text-xs xl:text-[13px] font-medium whitespace-nowrap transition-all ${
                item.active
                  ? 'bg-blue-600/20 text-blue-300 font-semibold border border-blue-500/30'
                  : 'text-[#a1a1aa] hover:text-white hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Right: Utilities & Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
            className="hidden sm:inline-flex items-center gap-2 px-2.5 xl:px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#a1a1aa] hover:text-white text-xs transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/50 cursor-pointer whitespace-nowrap"
            aria-label="Open command palette"
            title={t('nav.search')}
          >
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
            </svg>
            <span className="hidden xl:inline">{t('nav.search')}</span>
            <kbd className="text-[10px] font-mono border border-white/[0.15] rounded px-1.5 py-0.5 leading-none">
              {shortcutLabel}
            </kbd>
          </button>

          <LanguageSelector />
          <NotificationBell />

          {showDashboardLink && (
            <Link
              href="/projects"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-blue-600/20 border border-blue-400/30 transition-all hover:shadow-blue-600/35 hover:-translate-y-0.5 whitespace-nowrap"
            >
              <span>{t('nav.launchDashboard')}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#d4d4d8] hover:text-white transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0b0b10]/95 backdrop-blur-xl px-4 py-4 space-y-2 shadow-2xl">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  item.active
                    ? 'bg-blue-600/20 border-blue-500/35 text-blue-300'
                    : 'bg-white/[0.03] border-white/[0.07] text-[#d4d4d8] hover:text-white hover:bg-white/[0.07]'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/#testimonials"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border bg-white/[0.03] border-white/[0.07] text-[#d4d4d8] hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              {t('nav.testimonials')}
            </Link>
          </div>
          {showDashboardLink && (
            <Link
              href="/projects"
              onClick={() => setMobileMenuOpen(false)}
              className="sm:hidden flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-xs shadow-lg"
            >
              <span>{t('nav.launchDashboard')}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
      )}
    </header>
  );
}

export default Header;
