import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCurrencyStore, FIAT_CURRENCIES, FALLBACK_RATES, createInitialRates } from './currencyStore';

describe('useCurrencyStore Zustand Store', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCurrencyStore.setState({
      displayCurrency: 'USD',
      fxRates: createInitialRates(),
      isConnected: false,
      lastError: null,
    });
  });

  it('initializes with USD as default display currency', () => {
    const state = useCurrencyStore.getState();
    expect(state.displayCurrency).toBe('USD');
  });

  it('supports all 16 fiat currencies', () => {
    expect(FIAT_CURRENCIES).toHaveLength(16);
    expect(FIAT_CURRENCIES).toContain('USD');
    expect(FIAT_CURRENCIES).toContain('EUR');
    expect(FIAT_CURRENCIES).toContain('GBP');
    expect(FIAT_CURRENCIES).toContain('JPY');
    expect(FIAT_CURRENCIES).toContain('CAD');
    expect(FIAT_CURRENCIES).toContain('AUD');
    expect(FIAT_CURRENCIES).toContain('CHF');
    expect(FIAT_CURRENCIES).toContain('CNY');
    expect(FIAT_CURRENCIES).toContain('INR');
    expect(FIAT_CURRENCIES).toContain('BRL');
    expect(FIAT_CURRENCIES).toContain('MXN');
    expect(FIAT_CURRENCIES).toContain('NGN');
    expect(FIAT_CURRENCIES).toContain('ZAR');
    expect(FIAT_CURRENCIES).toContain('SGD');
    expect(FIAT_CURRENCIES).toContain('HKD');
    expect(FIAT_CURRENCIES).toContain('KRW');
  });

  it('updates display currency and persists to localStorage', () => {
    useCurrencyStore.getState().setDisplayCurrency('EUR');
    expect(useCurrencyStore.getState().displayCurrency).toBe('EUR');

    // Check persistence
    const stored = JSON.parse(window.localStorage.getItem('trustpay-currency-storage') ?? '{}');
    expect(stored.state.displayCurrency).toBe('EUR');
  });

  it('converts crypto to fiat using fallback rates', () => {
    const state = useCurrencyStore.getState();
    
    // 100 USDC -> USD (rate 1.0)
    expect(state.convertCryptoToFiat(100, 'USDC', 'USD')).toBe(100);
    
    // 100 USDC -> EUR (fallback rate 0.92)
    expect(state.convertCryptoToFiat(100, 'USDC', 'EUR')).toBeCloseTo(92, 1);
    
    // 1000 XLM -> USD (fallback rate 0.11)
    expect(state.convertCryptoToFiat(1000, 'XLM', 'USD')).toBeCloseTo(110, 1);
  });

  it('falls back to fallback rates when live rates not available', () => {
    const state = useCurrencyStore.getState();
    
    // Should use fallback for unsupported pair
    const rate = state.getRate('USDC', 'XYZ' as any);
    expect(rate).toBeNull();
    
    // But fallback works for supported pairs
    const fallbackRate = state.getRate('USDC', 'EUR');
    expect(fallbackRate).toBe(FALLBACK_RATES.USDC.EUR);
  });

  it('formats fiat amounts with currency symbol', () => {
    const state = useCurrencyStore.getState();
    
    // USD
    state.setDisplayCurrency('USD');
    expect(state.formatFiat(1234.56)).toContain('$');
    expect(state.formatFiat(1234.56)).toContain('1,234.56');
    
    // EUR
    state.setDisplayCurrency('EUR');
    expect(state.formatFiat(1234.56)).toContain('€');
    
    // GBP
    state.setDisplayCurrency('GBP');
    expect(state.formatFiat(1234.56)).toContain('£');
    
    // JPY (no decimals)
    state.setDisplayCurrency('JPY');
    expect(state.formatFiat(123456)).toContain('¥');
  });

  it('updates FX rates and marks as connected', () => {
    const state = useCurrencyStore.getState();
    
    const newRates = [
      { base: 'USDC' as const, quote: 'USD' as const, rate: 1.01, timestamp: new Date().toISOString(), source: 'live' as const },
      { base: 'USDC' as const, quote: 'EUR' as const, rate: 0.93, timestamp: new Date().toISOString(), source: 'live' as const },
    ];
    
    state.updateFXRates(newRates);

    const updated = useCurrencyStore.getState();
    expect(updated.isConnected).toBe(true);
    expect(updated.lastError).toBeNull();
    expect(updated.fxRates.USDC.USD.rate).toBe(1.01);
    expect(updated.fxRates.USDC.USD.source).toBe('live');
    expect(updated.fxRates.USDC.EUR.rate).toBe(0.93);
  });

  it('handles conversion arithmetic with token decimals', () => {
    const state = useCurrencyStore.getState();
    state.setDisplayCurrency('USD');
    
    // USDC has 7 decimals on Stellar - test raw amount conversion
    const rawUSDC = 1_000_000_000; // 100 USDC in stroops (7 decimals)
    const humanUSDC = rawUSDC / 10_000_000; // 100
    
    const fiatValue = state.convertCryptoToFiat(humanUSDC, 'USDC', 'USD');
    expect(fiatValue).toBe(100);
    
    // XLM has 7 decimals
    const rawXLM = 1_000_000_000; // 100 XLM
    const humanXLM = rawXLM / 10_000_000; // 100
    const xlmFiat = state.convertCryptoToFiat(humanXLM, 'XLM', 'USD');
    expect(xlmFiat).toBeCloseTo(11, 0); // ~0.11 * 100
  });

  it('persists display currency across reloads', () => {
    useCurrencyStore.getState().setDisplayCurrency('GBP');
    expect(useCurrencyStore.getState().displayCurrency).toBe('GBP');
    
    // Simulate new store instance (in real app this would be a new browser tab)
    const persisted = JSON.parse(window.localStorage.getItem('trustpay-currency-storage') ?? '{}');
    expect(persisted.state.displayCurrency).toBe('GBP');
  });

  it('falls back to USD when network fails', () => {
    const state = useCurrencyStore.getState();
    state.setError('Network error');
    state.setConnected(false);
    
    // Should still be able to convert using fallback rates
    const value = state.convertCryptoToFiat(50, 'USDC', 'EUR');
    expect(value).toBeCloseTo(46, 1); // 50 * 0.92
    
    // Error state preserved
    const updated = useCurrencyStore.getState();
    expect(updated.lastError).toBe('Network error');
    expect(updated.isConnected).toBe(false);
  });
});

describe('fetchLiveFXRates', () => {
  // Fresh module per test so the cached USD table does not leak between them
  const load = async () => {
    vi.resetModules();
    return (await import('./currencyStore')).fetchLiveFXRates;
  };
  const mockRates = (rates: Record<string, number>) =>
    vi.fn(async () => new Response(JSON.stringify({ base: 'USD', rates })));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('multiplies the crypto/USD price by the USD/fiat rate', async () => {
    vi.stubGlobal('fetch', mockRates({ EUR: 0.8, JPY: 160 }));
    const rates = await (await load())();
    const find = (base: string, quote: string) => rates.find((r) => r.base === base && r.quote === quote);

    expect(find('USDC', 'JPY')).toMatchObject({ rate: 160, source: 'live' });
    expect(find('USDC', 'USD')).toMatchObject({ rate: 1, source: 'live' });
    expect(find('EURC', 'USD')?.rate).toBeCloseTo(1.25);
    expect(find('EURC', 'EUR')?.rate).toBeCloseTo(1);
    expect(find('XLM', 'JPY')?.rate).toBeCloseTo(0.11 * 160);
  });

  it('labels pairs that use a hardcoded number as fallback', async () => {
    vi.stubGlobal('fetch', mockRates({ EUR: 0.8 }));
    const rates = await (await load())();
    const find = (base: string, quote: string) => rates.find((r) => r.base === base && r.quote === quote);

    expect(find('USDC', 'NGN')).toMatchObject({ rate: FALLBACK_RATES.USDC.NGN, source: 'fallback' });
    expect(find('XLM', 'EUR')?.source).toBe('fallback');
  });

  it('reuses the daily table instead of requesting it on every poll', async () => {
    const fetchMock = mockRates({ EUR: 0.8 });
    vi.stubGlobal('fetch', fetchMock);
    const fetchLiveFXRates = await load();
    await fetchLiveFXRates();
    await fetchLiveFXRates();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns the fallback table when the API is unreachable', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const rates = await (await load())();
    expect(rates.every((r) => r.source === 'fallback')).toBe(true);
    expect(rates.find((r) => r.base === 'USDC' && r.quote === 'EUR')?.rate).toBe(FALLBACK_RATES.USDC.EUR);
  });
});
