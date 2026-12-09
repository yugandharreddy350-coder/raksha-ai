import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n, { SUPPORTED_LANGUAGES, setAppLanguage } from '../i18n';
import { SafetyGuidePage } from '../pages/citizen/SafetyGuidePage';
import { LandingPage } from '../pages/public/LandingPage';
import { AuthPage } from '../pages/public/AuthPage';
import { ToastProvider } from '../contexts/ToastContext';
import { AuthProvider } from '../contexts/AuthContext';
import { LocationProvider } from '../contexts/LocationContext';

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

  it('shows field-specific validation errors on AuthPage instead of generic Validation failed', () => {
    render(
      <MemoryRouter initialEntries={['/auth']}>
        <ToastProvider>
          <AuthProvider>
            <LocationProvider>
              <AuthPage />
            </LocationProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const submitBtn = screen
      .getAllByRole('button', { name: /sign in/i })
      .find((btn) => btn.getAttribute('type') === 'submit')!;
    fireEvent.click(submitBtn);
    expect(screen.getAllByText('Email address is required.').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(screen.queryByText('Validation failed')).not.toBeInTheDocument();

    // Verify semantic landmarks and accessible controls exist
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByLabelText('Toggle password visibility')).toBeInTheDocument();
  });
});
