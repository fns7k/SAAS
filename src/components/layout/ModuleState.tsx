import type { LucideIcon } from 'lucide-react';
import { LoaderCircle } from 'lucide-react';

export function ModuleState({ icon: Icon, title, description, loading }: {
  icon: LucideIcon;
  title: string;
  description?: string;
  loading?: boolean;
}) {
  return <div className="vz-module-empty" role={loading ? 'status' : undefined}>
    <span>{loading ? <LoaderCircle size={23} className="animate-spin" aria-hidden="true" /> : <Icon size={23} aria-hidden="true" />}</span>
    <strong>{title}</strong>
    {description && <p>{description}</p>}
  </div>;
}
