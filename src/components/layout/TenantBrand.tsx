import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Branding } from '../../api/client';
import defaultFavicon from '../../assets/vitazza-symbol-green.png';

const BrandContext = createContext<{ brand: Branding; updateBrand: (brand: Branding) => void } | null>(null);

export function useBrand() {
  const context = useContext(BrandContext);
  if (!context) throw new Error('Identidade visual indisponível.');
  return context;
}

export function TenantBrand({ children, embedded }: { children: ReactNode; embedded: boolean }) {
  const [brand, updateBrand] = useState<Branding>();
  const [error, setError] = useState('');

  useEffect(() => {
    const centralLogin = !embedded && location.pathname === '/login' && (location.hostname.includes('vercel.app') || location.hostname === 'localhost');
    const generic: Branding = { id: 'platform', slug: 'circle-desk', name: 'Circle Desk', logoUrl: null, faviconUrl: null, primaryColor: '#2563eb', secondaryColor: '#1d4ed8', privacyUrl: null, theme: 'light' };
    const result = centralLogin ? Promise.resolve(generic) : embedded ? api.getWidgetConfig().then(config => config.branding) : api.getBranding();
    result.then(updateBrand).catch((failure: Error) => setError(failure.message));
  }, [embedded]);

  useEffect(() => {
    if (!brand) return;
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', brand.primaryColor);
    root.style.setProperty('--brand-secondary', brand.secondaryColor);
    root.classList.toggle('dark', brand.theme === 'dark');
    root.dataset.brandTheme = brand.theme;
    document.title = (embedded ? 'Atendimento ' : 'Circle Desk | ') + brand.name;
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) {
      favicon.removeAttribute('type');
      favicon.href = brand.faviconUrl || (brand.slug === 'vitazza' ? defaultFavicon : '/platform-icon.svg');
    }
  }, [brand,embedded]);

  if (!brand) return <main className="vz-session-loading" role={error ? 'alert' : 'status'}>
    {error || 'Carregando atendimento…'}
  </main>;
  return <BrandContext.Provider value={{brand,updateBrand}}>{children}</BrandContext.Provider>;
}
