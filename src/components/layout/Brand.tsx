import institutionalLogo from '../../assets/vitazza-logo-institutional.png';
import whiteLogo from '../../assets/vitazza-logo-white.png';
import { useBrand } from './TenantBrand';

export function Brand({ inverse = false, showSubtitle = true }: { inverse?: boolean; showSubtitle?: boolean }) {
  const { brand } = useBrand();
  const logo = brand.logoUrl || (brand.slug === 'vitazza' ? (inverse ? whiteLogo : institutionalLogo) : undefined);
  return <div className="vz-brand">
    {logo ? <img src={logo} alt={brand.name} width={142} height={37} referrerPolicy="no-referrer" /> : <strong>{brand.name}</strong>}
    {showSubtitle && <small>Circle Atendimento</small>}
  </div>;
}
