const sections = [
  ['inicio', 'Abertura'],
  ['historia', 'Visão'],
  ['vitrine', 'Plataforma'],
  ['galeria', 'Galeria'],
] as const;

export function SectionRail({ active, dimmed }: { active: string; dimmed?: boolean }) {
  return <nav className={`signal-rail${dimmed ? ' is-dimmed' : ''}`} aria-label="Seções da experiência">
    <ol>{sections.map(([id, label]) => <li key={id}>
      <a href={`#${id}`} aria-current={active === id ? 'location' : undefined}>
        <i /><em>{label}</em>
      </a>
    </li>)}</ol>
  </nav>;
}
