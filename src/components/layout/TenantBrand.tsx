import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Branding } from '../../api/client';
import { StartupScreen } from './StartupScreen';

type Theme = 'light' | 'dark';
const preferenceKey = 'circle-panel-theme';

const BrandContext = createContext<{ brand: Branding; updateBrand: (brand: Branding) => void; panelTheme: Theme; togglePanelTheme: () => void } | null>(null);

export function useBrand() {
  const context = useContext(BrandContext);
  if (!context) throw new Error('Identidade visual indisponível.');
  return context;
}

export function TenantBrand({ children, embedded }: { children: ReactNode; embedded: boolean }) {
  const [brand, updateBrand] = useState<Branding>();
  const [panelTheme, setPanelTheme] = useState<Theme>(() => {
    try { return !embedded && sessionStorage.getItem(preferenceKey) === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });

  function togglePanelTheme() {
    const next = panelTheme === 'dark' ? 'light' : 'dark';
    setPanelTheme(next);
    try { sessionStorage.setItem(preferenceKey, next); } catch { /* The theme still applies to the open page. */ }
  }

  const [error, setError] = useState('');

  useEffect(() => {
    const result = embedded ? api.getWidgetConfig().then(config => config.branding) : api.getBranding();
    result.then(updateBrand).catch((failure: Error) => setError(failure.message));
  }, [embedded]);

  useEffect(() => {
    if (!brand) return;
    const root = document.documentElement;
    if (!embedded) root.dataset.workspaceTenant = brand.slug;
    root.style.setProperty('--brand-primary', brand.primaryColor);
    root.style.setProperty('--brand-secondary', brand.secondaryColor);


    document.title = (embedded ? 'Atendimento ' : 'Circle Atendimento | ') + brand.name;
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon && brand.faviconUrl) {
      favicon.removeAttribute('type');
      favicon.href = brand.faviconUrl;
    } else if (favicon) {
      favicon.type = 'image/svg+xml';
      favicon.href = '/studios-circle.svg';
    }
    return () => { delete root.dataset.workspaceTenant; };
  }, [brand,embedded]);

  const theme = embedded ? brand?.theme : panelTheme;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    return () => { root.classList.remove('dark'); };
  }, [theme]);

  if (!brand) return <StartupScreen message={error || 'Carregando atendimento…'} error={Boolean(error)} />;
  return <BrandContext.Provider value={{brand,updateBrand,panelTheme,togglePanelTheme}}>{children}</BrandContext.Provider>;
}
