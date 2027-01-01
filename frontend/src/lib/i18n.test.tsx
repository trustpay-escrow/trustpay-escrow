import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import pt from '@/locales/pt.json';
import fr from '@/locales/fr.json';
import { useI18n, setGlobalLocale, STORAGE_KEY_LOCALE, translate } from '@/lib/i18n';

function flattenKeys(obj: Record<string, any>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return v && typeof v === 'object' ? flattenKeys(v, key) : [key];
  });
}

function SampleConsumer({ id }: { id: string }) {
  const { locale, t } = useI18n();
  return (
    <div data-testid={id} data-locale={locale}>
      {t('hero.titleHighlight')} | {t('dashboard.commandCenter')}
    </div>
  );
}

describe('Application-wide i18n', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY_LOCALE);
    setGlobalLocale('en');
  });

  it('maintains 100% translation key parity across EN, ES, PT, and FR', () => {
    const enKeys = flattenKeys(en).sort();
    expect(flattenKeys(es).sort()).toEqual(enKeys);
    expect(flattenKeys(pt).sort()).toEqual(enKeys);
    expect(flattenKeys(fr).sort()).toEqual(enKeys);
  });

  it('interpolates parameters cleanly across locales', () => {
    expect(translate('wizard.stepIndicator', 'en', { current: 2, total: 4 })).toBe('Step 2 of 4');
    expect(translate('wizard.stepIndicator', 'es', { current: 2, total: 4 })).toBe('Paso 2 de 4');
    expect(translate('wizard.stepIndicator', 'pt', { current: 2, total: 4 })).toBe('Passo 2 de 4');
    expect(translate('wizard.stepIndicator', 'fr', { current: 2, total: 4 })).toBe('Étape 2 sur 4');
  });

  it('synchronizes locale changes instantaneously across sibling components', () => {
    render(
      <>
        <SampleConsumer id="header-consumer" />
        <SampleConsumer id="dashboard-consumer" />
      </>
    );

    expect(screen.getByTestId('header-consumer').textContent).toContain('Milestone Contracts');
    expect(screen.getByTestId('dashboard-consumer').textContent).toContain('Escrow Command Center');

    act(() => {
      setGlobalLocale('es');
    });
    expect(screen.getByTestId('header-consumer').textContent).toContain('Contratos por Hitos');
    expect(screen.getByTestId('dashboard-consumer').textContent).toContain('Centro de Control de Fideicomisos');

    act(() => {
      setGlobalLocale('fr');
    });
    expect(screen.getByTestId('header-consumer').textContent).toContain('Contrats par Jalons');
    expect(screen.getByTestId('dashboard-consumer').textContent).toContain('Centre de Contrôle Séquestre');
  });
});
