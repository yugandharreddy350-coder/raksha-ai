import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n, { SUPPORTED_LANGUAGES, setAppLanguage } from '../i18n';
import { SafetyGuidePage } from '../pages/citizen/SafetyGuidePage';
import { LandingPage } from '../pages/public/LandingPage';

describe('RAKSHA AI Frontend Multilingual & Core UI', () => {
  it('loads all 13 required Indian languages and translates UI keys across languages', () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(13);

    setAppLanguage('te');
    expect(i18n.t('nav.dashboard')).toBe('డ్యాష్‌బోర్డ్');

    setAppLanguage('hi');
    expect(i18n.t('nav.dashboard')).toBe('डैशबोर्ड');

    setAppLanguage('ur');
    expect(document.documentElement.dir).toBe('rtl');

    setAppLanguage('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(i18n.t('nav.dashboard')).toBe('Dashboard');
  });

  it('renders LandingPage and switches language dynamically', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/112 India Emergency/i)).toBeInTheDocument();
    const langSelect = screen.getByLabelText('Language');
    fireEvent.change(langSelect, { target: { value: 'hi' } });
    expect(screen.getByText(/भारत का स्वायत्त आपदा/i)).toBeInTheDocument();
    setAppLanguage('en');
  });

  it('renders offline-ready SafetyGuidePage with India 112 helplines', () => {
    render(
      <MemoryRouter>
        <SafetyGuidePage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Offline Available/i)).toBeInTheDocument();
    expect(screen.getByText(/Flood & Waterlogging Safety/i)).toBeInTheDocument();
    expect(screen.getByText('112')).toBeInTheDocument();
  });
});
