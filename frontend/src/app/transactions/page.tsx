'use client';

import React from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import { TransactionLedgerTable } from '@/components/TransactionLedgerTable';
import { useI18n } from '@/lib/i18n';

export default function TransactionsPage() {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-[#f4f4f5] flex flex-col">
      <Header />
      <main id="main-content" tabIndex={-1} className="flex-1 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div>
              <Link
                href="/projects"
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 transition inline-flex items-center gap-1 mb-2"
              >
                ← {t('transactions.backToDashboard')}
              </Link>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {t('transactions.title')}
              </h1>
              <p className="text-xs sm:text-sm text-[#a1a1aa] mt-1">
                {t('transactions.subtitle')}
              </p>
            </div>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-[#e4e4e7] transition-colors"
            >
              <span aria-hidden="true">📈</span> {t('transactions.viewAnalytics')}
            </Link>
          </div>

          <TransactionLedgerTable isTestnet={true} />
        </div>
      </main>
    </div>
  );
}
