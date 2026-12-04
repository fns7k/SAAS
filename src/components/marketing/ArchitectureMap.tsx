type ArchitectureMapProps = {
  activeIndex: number;
};

const tenantRows = [
  { name: 'Empresa A', initial: 'A', tenant: 'tenant_01', tint: '#2458df' },
  { name: 'Empresa B', initial: 'B', tenant: 'tenant_02', tint: '#0284c7' },
  { name: 'Empresa C', initial: 'C', tenant: 'tenant_03', tint: '#5b7190' },
] as const;

export function ArchitectureMap({ activeIndex }: ArchitectureMapProps) {
  return (
    <div className="matrix-map" data-active={activeIndex} aria-hidden="true">
      <svg
        className="matrix-map-svg matrix-map-desktop"
        viewBox="0 118 1000 384"
        role="presentation"
        focusable="false"
      >
        <g className="map-guides">
          <path className="map-guide" d="M40 140V490M960 140V490" />
          <path className="map-guide" d="M40 490H960" />
        </g>

        <ellipse className="map-orbit" cx="500" cy="300" rx="228" ry="130" />

        <g className="map-links">
          <path className="map-link map-link-0" d="M418 268H400V215H382" />
          <path className="map-link map-link-1" d="M582 268H600V215H618" />
          <path className="map-link map-link-2" d="M470 362V409H382" />
          <path className="map-link map-link-3" d="M530 362V409H618" />
          <circle className="map-node-dot" cx="382" cy="215" r="2.6" />
          <circle className="map-node-dot" cx="618" cy="215" r="2.6" />
          <circle className="map-node-dot" cx="382" cy="409" r="2.6" />
          <circle className="map-node-dot" cx="618" cy="409" r="2.6" />
        </g>

        {/* 01 — Motor multi-tenant */}
        <g className="map-module map-module-0">
          <g className="map-caption">
            <rect x="150" y="130" width="20" height="16" rx="5" />
            <text className="map-caption-number" x="160" y="142" textAnchor="middle">01</text>
            <text className="map-micro" x="180" y="142">ESPAÇOS ISOLADOS</text>
          </g>
          <rect className="map-card" x="150" y="162" width="232" height="104" rx="16" />
          {tenantRows.map((row, index) => {
            const y = 176 + index * 28;
            return (
              <g key={row.tenant}>
                <rect className="map-row" x="164" y={y} width="204" height="24" rx="7" />
                <rect x="171" y={y + 4} width="16" height="16" rx="5" fill={row.tint} />
                <text className="map-avatar" x="179" y={y + 15.5} textAnchor="middle">{row.initial}</text>
                <text className="map-row-label" x="194" y={y + 15.5}>{row.name}</text>
                <text className="map-mono" x="360" y={y + 15.5} textAnchor="end">{row.tenant}</text>
              </g>
            );
          })}
        </g>

        {/* 02 — White-label */}
        <g className="map-module map-module-1">
          <g className="map-caption">
            <rect x="618" y="130" width="20" height="16" rx="5" />
            <text className="map-caption-number" x="628" y="142" textAnchor="middle">02</text>
            <text className="map-micro" x="648" y="142">SUA MARCA, SEU ENDEREÇO</text>
          </g>
          <rect className="map-card" x="618" y="162" width="232" height="104" rx="16" />
          <rect className="map-row" x="632" y="176" width="204" height="30" rx="8" />
          <circle cx="646" cy="191" r="2.4" fill="#c3d4ea" />
          <circle cx="656" cy="191" r="2.4" fill="#c3d4ea" />
          <circle cx="666" cy="191" r="2.4" fill="#c3d4ea" />
          <text className="map-domain" x="678" y="194.5">atendimento.suaempresa.com.br</text>
          <g>
            <rect className="map-chip" x="632" y="216" width="48" height="22" rx="11" />
            <text className="map-chip-text" x="656" y="230.5" textAnchor="middle">logo</text>
            <rect className="map-chip" x="688" y="216" width="52" height="22" rx="11" />
            <text className="map-chip-text" x="714" y="230.5" textAnchor="middle">cores</text>
            <rect className="map-chip" x="748" y="216" width="72" height="22" rx="11" />
            <text className="map-chip-text" x="784" y="230.5" textAnchor="middle">saudação</text>
          </g>
        </g>

        {/* 03 — IA com fallback humano */}
        <g className="map-module map-module-2">
          <g className="map-caption">
            <rect x="150" y="324" width="20" height="16" rx="5" />
            <text className="map-caption-number" x="160" y="336" textAnchor="middle">03</text>
            <text className="map-micro" x="180" y="336">IA + CENTRAL HUMANA</text>
          </g>
          <rect className="map-card" x="150" y="356" width="232" height="106" rx="16" />
          <rect className="map-chip" x="164" y="372" width="92" height="28" rx="14" />
          <text className="map-chip-text" x="210" y="389.5" textAnchor="middle">IA · RAG</text>
          <path className="map-inline-link" d="M264 386H280" />
          <path className="map-inline-arrow" d="M276 382l5 4-5 4" />
          <rect className="map-chip" x="288" y="372" width="80" height="28" rx="14" />
          <text className="map-chip-text" x="328" y="389.5" textAnchor="middle">Humano</text>
          <text className="map-note" x="164" y="424">créditos por empresa</text>
          <text className="map-note" x="164" y="440">histórico no handoff</text>
        </g>

        {/* 04 — Integrações e API */}
        <g className="map-module map-module-3">
          <g className="map-caption">
            <rect x="618" y="324" width="20" height="16" rx="5" />
            <text className="map-caption-number" x="628" y="336" textAnchor="middle">04</text>
            <text className="map-micro" x="648" y="336">SEUS SISTEMAS CONECTADOS</text>
          </g>
          <rect className="map-card" x="618" y="356" width="232" height="106" rx="16" />
          <rect className="map-chip" x="632" y="372" width="48" height="28" rx="14" />
          <text className="map-chip-text" x="656" y="389.5" textAnchor="middle">API</text>
          <rect className="map-chip" x="686" y="372" width="70" height="28" rx="14" />
          <text className="map-chip-text" x="721" y="389.5" textAnchor="middle">Webhooks</text>
          <rect className="map-chip" x="762" y="372" width="74" height="28" rx="14" />
          <text className="map-chip-text" x="799" y="389.5" textAnchor="middle">WhatsApp</text>
          <text className="map-note" x="632" y="424">conecta o que você já usa</text>
          <text className="map-note" x="632" y="440">sem copiar nada à mão</text>
        </g>

        {/* Núcleo */}
        <g className="map-core">
          <rect x="418" y="238" width="164" height="124" rx="22" className="map-core-card" />
          <circle cx="500" cy="259" r="3" fill="#0284c7" />
          <text className="map-core-micro" x="500" y="271" textAnchor="middle">NÚCLEO MULTI-TENANT</text>
          <text className="map-serif" x="500" y="299" textAnchor="middle">Circle</text>
          <rect className="map-chip" x="460" y="309" width="80" height="20" rx="10" />
          <text className="map-mono map-mono-strong" x="500" y="322.5" textAnchor="middle">tenant_id</text>
        </g>
      </svg>

      <svg
        className="matrix-map-svg matrix-map-compact"
        viewBox="0 0 360 430"
        role="presentation"
        focusable="false"
      >
        <ellipse className="map-orbit" cx="180" cy="215" rx="128" ry="118" />

        <g className="map-links">
          <path className="map-link map-link-0" d="M130 215H95V60H160" />
          <path className="map-link map-link-1" d="M230 215H265V60H200" />
          <path className="map-link map-link-2" d="M150 257V300H85V324" />
          <path className="map-link map-link-3" d="M210 257V300H275V324" />
          <circle className="map-node-dot" cx="160" cy="60" r="2.2" />
          <circle className="map-node-dot" cx="200" cy="60" r="2.2" />
          <circle className="map-node-dot" cx="85" cy="324" r="2.2" />
          <circle className="map-node-dot" cx="275" cy="324" r="2.2" />
        </g>

        <g className="map-module map-module-0">
          <rect className="map-card" x="10" y="14" width="150" height="92" rx="14" />
          <text className="map-micro" x="24" y="36">01 · MOTOR</text>
          <text className="map-compact-title" x="24" y="60">Multi-tenant</text>
          <text className="map-note" x="24" y="82">3 espaços isolados</text>
        </g>

        <g className="map-module map-module-1">
          <rect className="map-card" x="200" y="14" width="150" height="92" rx="14" />
          <text className="map-micro" x="214" y="36">02 · MARCA</text>
          <text className="map-compact-title" x="214" y="60">White-label</text>
          <text className="map-note" x="214" y="82">seu domínio e logo</text>
        </g>

        <g className="map-module map-module-2">
          <rect className="map-card" x="10" y="324" width="150" height="92" rx="14" />
          <text className="map-micro" x="24" y="346">03 · IA</text>
          <text className="map-compact-title" x="24" y="370">IA + humano</text>
          <text className="map-note" x="24" y="392">handoff com histórico</text>
        </g>

        <g className="map-module map-module-3">
          <rect className="map-card" x="200" y="324" width="150" height="92" rx="14" />
          <text className="map-micro" x="214" y="346">04 · API</text>
          <text className="map-compact-title" x="214" y="370">Integrações</text>
          <text className="map-note" x="214" y="392">API e Webhooks</text>
        </g>

        <g className="map-core">
          <rect x="130" y="173" width="100" height="84" rx="18" className="map-core-card" />
          <circle cx="180" cy="188" r="2.4" fill="#0284c7" />
          <text className="map-core-micro" x="180" y="200" textAnchor="middle">NÚCLEO</text>
          <text className="map-serif map-serif-compact" x="180" y="224" textAnchor="middle">Circle</text>
          <rect className="map-chip" x="150" y="232" width="60" height="18" rx="9" />
          <text className="map-mono map-mono-strong" x="180" y="244" textAnchor="middle">tenant_id</text>
        </g>
      </svg>
    </div>
  );
}
