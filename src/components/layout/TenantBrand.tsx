import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Branding } from '../../api/client';
import { StartupScreen } from './StartupScreen';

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
    const result = embedded ? api.getWidgetConfig().then(config => config.branding) : api.getBranding();
    result.then(updateBrand).catch((failure: Error) => setError(failure.message));
  }, [embedded]);

  useEffect(() => {
    if (!brand) return;
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', brand.primaryColor);
    root.style.setProperty('--brand-secondary', brand.secondaryColor);
    root.classList.toggle('dark', brand.theme === 'dark');
    root.dataset.brandTheme = brand.theme;
    document.title = (embedded ? 'Atendimento ' : 'Circle Atendimento | ') + brand.name;
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon && brand.faviconUrl) {
      favicon.removeAttribute('type');
      favicon.href = brand.faviconUrl;
    } else if (favicon) {
      favicon.type = 'image/svg+xml';
      favicon.href = '/studios-circle.svg';
    }
  }, [brand,embedded]);

  if (!brand) return <StartupScreen message={error || 'Carregando atendimento…'} error={Boolean(error)} />;
  return <BrandContext.Provider value={{brand,updateBrand}}>{children}</BrandContext.Provider>;
}
