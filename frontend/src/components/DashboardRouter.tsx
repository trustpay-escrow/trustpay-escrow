'use client';

import React from 'react';
import Link from 'next/link';
import { useWalletStore, useActiveWalletAddress } from '@/store/walletStore';
import { ClientDashboard } from './ClientDashboard';
import { FreelancerDashboard } from './FreelancerDashboard';
import WalletConnect, { WalletAddressCopy } from './WalletConnect';
import { ArbiterDashboard } from './ArbiterDashboard';
import { RoleSwitcher } from './RoleSwitcher';
import { OrgWalletSwitcher } from './OrgWalletSwitcher';
import NotificationBell from './NotificationBell';
import LanguageSelector from './LanguageSelector';
import { useI18n } from '@/lib/i18n';

export function DashboardRouter() {
  const { address, activeRole, disconnect } = useWalletStore();
  const { t } = useI18n();
  const activeWalletAddress = useActiveWalletAddress() || address;

  // AUTH GUARD: If user has not connected wallet, block dashboard and require wallet connect
  if (!address) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-screen bg-[#09090b] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
        {/* Ambient Glows */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-gradient-to-b from-blue-600/15 to-purple-600/10 rounded-full blur-3xl pointer-events-none" aria-hidden="true"></div>

        <div className="relative z-10 max-w-lg w-full text-center space-y-6">
          <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-[#18181b] border border-[#27272a] text-xs font-semibold text-[#a1a1aa] shadow-xl">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true"></span>
            <span>{t('wallet.authRequired')}</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              {t('wallet.connectHeading')}
            </h1>
            <p className="text-sm text-[#a1a1aa] leading-relaxed max-w-md mx-auto">
              {t('wallet.connectSubheading')}
            </p>
          </div>

          <div className="pt-2">
            <WalletConnect />
          </div>
        </div>
      </main>
    );
  }

  const displayedAddress = activeWalletAddress || address;

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-white selection:bg-blue-500/30">
      {/* Sticky Global Navigation & Capability Switcher Bar */}
      <header className="sticky top-0 z-40 w-full border-b border-white/[0.08]">
        {/* Separate blur backdrop layer so fixed/dropdown descendants are never trapped in a backdrop-filter containing block */}
        <div
          className="absolute inset-0 -z-10 bg-[#0d0d11]/90 backdrop-blur-xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs sm:text-sm">
          {/* Left: Brand & Connected Wallet Pill */}
          <div className="flex flex-wrap items-center justify-between lg:justify-start gap-2.5 sm:gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 rounded-lg"
            >
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-black text-white shadow-md shadow-blue-500/25"
                aria-hidden="true"
              >
                T
              </span>
              <span className="font-extrabold text-white tracking-wider text-xs sm:text-sm group-hover:text-blue-400 transition-colors">
                TRUSTPAY <span className="text-blue-400">ESCROW</span>
              </span>
            </Link>

            <span className="hidden sm:inline text-white/15" aria-hidden="true">|</span>

            <div className="inline-flex items-center flex-wrap gap-2 rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-1.5">
              <span className="text-[#a1a1aa] text-xs font-medium">{t('wallet.walletLabel')}</span>
              <WalletAddressCopy key={displayedAddress} address={displayedAddress} header />
              <span className="text-white/15" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={disconnect}
                className="text-[11px] text-[#a1a1aa] hover:text-red-400 font-semibold transition-colors cursor-pointer"
              >
                {t('wallet.disconnect')}
              </button>
            </div>
          </div>

          {/* Right: Analytics, Language, Org Switcher, Notifications & Role Switcher */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 pt-2 lg:pt-0 border-t border-white/[0.06] lg:border-t-0">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <Link
                href="/analytics"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-blue-300 hover:text-blue-200 transition-colors whitespace-nowrap"
              >
                <span aria-hidden="true">📈</span>
                <span>{t('nav.analytics')}</span>
              </Link>
              <LanguageSelector />
              <OrgWalletSwitcher />
              <NotificationBell />
            </div>

            <div className="flex items-center gap-2 pl-0 sm:pl-2 sm:border-l sm:border-white/[0.08]">
              <span className="text-[#a1a1aa] font-medium text-xs hidden sm:inline whitespace-nowrap">{t('wallet.viewingAs')}</span>
              <RoleSwitcher />
            </div>
          </div>
        </div>
      </header>

      {/* Render Active View matching Capability */}
      <main id="main-content" tabIndex={-1} className="relative">
        {activeRole === 'client' && <ClientDashboard />}
        {activeRole === 'freelancer' && <FreelancerDashboard />}
        {activeRole === 'arbiter' && <ArbiterDashboard />}
      </main>
    </div>
  );
}

export default DashboardRouter;
