import institutionalLogo from '../../assets/vitazza-logo-institutional.png';
import whiteLogo from '../../assets/vitazza-logo-white.png';

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return <div className="vz-brand">
    <img src={inverse ? whiteLogo : institutionalLogo} alt="Vitazza" width={142} height={37} />
    <small>Smart Atendimento</small>
  </div>;
}
