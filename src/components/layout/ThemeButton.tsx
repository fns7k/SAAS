import { Moon, Sun } from 'lucide-react';
import { useBrand } from './TenantBrand';

export function ThemeButton() {
  const { panelTheme, togglePanelTheme } = useBrand();
  const dark = panelTheme === 'dark';
  const label = dark ? 'Ativar tema claro' : 'Ativar tema escuro';
  const Icon = dark ? Sun : Moon;

  return <button type="button" className="vz-icon-button vz-theme-toggle" onClick={togglePanelTheme}
    aria-label={label} title={label}>
    <Icon size={18} aria-hidden="true" />
  </button>;
}
