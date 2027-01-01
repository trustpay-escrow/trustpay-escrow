'use client';

import React from 'react';
import Link from 'next/link';
import { CreateProjectWizard } from '@/components/CreateProjectWizard';
import Header from '@/components/Header';
import { useI18n } from '@/lib/i18n';

export default function CreateProjectPage() {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-[#09090b] text-[#f4f4f5] flex flex-col justify-between selection:bg-blue-500/30 selection:text-white">
      <Header />

      <main id="main-content" tabIndex={-1} className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/projects"
            className="inline-flex items-center text-xs font-semibold text-[#a1a1aa] hover:text-white space-x-1 transition-colors"
          >
            <span>← {t('createPage.backToDashboard')}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/projects/create/collaborative"
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-300 transition-colors hover:bg-blue-500/20"
            >
              <span aria-hidden="true">👥</span> {t('createPage.collaborativeSplit')}
            </Link>
            <Link
              href="/projects/create/retainer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-500/20"
            >
              <span aria-hidden="true">🔁</span> {t('createPage.recurringRetainer')}
            </Link>
          </div>
        </div>

        <CreateProjectWizard />
      </main>

      <footer className="w-full border-t border-[#27272a] py-6 text-center text-xs text-[#71717a]">
        {t('createPage.footerTagline')}
      </footer>
    </div>
  );
}
