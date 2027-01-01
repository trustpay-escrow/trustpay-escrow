'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Header from '@/components/Header';
import { EscrowVolumeChart } from '@/components/EscrowVolumeChart';
import { fetchEscrowAnalytics, type EscrowAnalytics } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AnalyticsPage() {
  const { t } = useI18n();
  const [analytics, setAnalytics] = useState<EscrowAnalytics>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchEscrowAnalytics(controller.signal).then(
      (result) => { if (!controller.signal.aborted) setAnalytics(result); },
      () => { if (!controller.signal.aborted) setFailed(true); },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-white flex flex-col">
      <Header />
      <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-6 lg:px-8 py-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div>
              <Link href="/projects" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors">
                ← {t('analytics.backToProjects')}
              </Link>
              <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                {t('analytics.title')}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#a1a1aa]">
                {t('analytics.subtitle')}
              </p>
            </div>
            <Link
              href="/transactions"
              className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-[#e4e4e7] transition-colors"
            >
              <span aria-hidden="true">🧾</span> {t('analytics.viewLedger')}
            </Link>
          </div>

          {analytics ? (
            <EscrowVolumeChart analytics={analytics} />
          ) : failed ? (
            <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-red-200">{t('analytics.loadError')}</p>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white transition-colors cursor-pointer"
                onClick={() => {
                  setFailed(false);
                  setAttempt((previous) => previous + 1);
                }}
              >
                {t('analytics.tryAgain')}
              </button>
            </div>
          ) : (
            <div role="status" className="rounded-2xl border border-white/[0.08] bg-[#141418] p-12 text-center space-y-3">
              <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" aria-hidden="true" />
              <p className="text-sm text-[#a1a1aa]">{t('analytics.loading')}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
