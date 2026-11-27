import { useEffect, useState } from 'react';
import { Braces, Cable, Check, Clipboard, Globe2, MessageCircle, Network, Plug, Radio, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import type { Integration } from '../../types';
import { ModuleState } from '../layout/ModuleState';

const icons: Record<string, typeof Plug> = { widget: Globe2, whatsapp: MessageCircle, crm: Network, erp: Braces, webhook: Cable };
const webhookPath = '/api/v1/integrations/whatsapp/webhook';

export function IntegrationsView({ canConfigure }: { canConfigure: boolean }) {
  const [integrations, setIntegrations] = useState<Integration[]>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  useEffect(() => { api.getIntegrations().then(setIntegrations).catch(err => setError(err.message)); }, []);

  async function run(channel: Integration['channel'], action: () => Promise<Integration[]>) {
    setBusy(channel); setError('');
    try { setIntegrations(await action()); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(''); }
  }

  async function copySnippet(item: Integration) {
    if (!item.embedSnippet) return;
    try {
      await navigator.clipboard.writeText(item.embedSnippet);
      setCopied(item.channel);
    } catch { setError('Não foi possível copiar. Selecione e copie o código no campo.'); }
  }

  return <section className="vz-module-stack" aria-label="Conexões disponíveis">
    {error && <p role="alert" className="vz-feedback">{error}</p>}
    {!integrations && !error && <div className="vz-module-card"><ModuleState icon={Plug} title="Carregando conexões…" loading /></div>}
    {integrations?.length === 0 && <div className="vz-module-card"><ModuleState icon={Plug} title="Nenhuma integração disponível" /></div>}
    <div className="grid gap-4 sm:grid-cols-2">
      {integrations?.map(item => {
        const Icon = icons[item.channel] ?? Radio;
        return <article key={item.channel} className="vz-module-card vz-connection">
          <header>
            <span className="vz-module-icon"><Icon size={21} aria-hidden="true" /></span>
            <div><h2>{item.name}</h2><p>{item.configured ? 'Configuração presente' : 'Aguardando configuração'}</p></div>
            <span className="vz-module-tag" data-tone={item.enabled ? 'green' : undefined}>{item.enabled ? 'Habilitado' : 'Desabilitado'}</span>
          </header>
          {item.channel === 'whatsapp' && <div className="vz-code-box"><span>Endpoint do webhook</span><code>{webhookPath}</code></div>}
          {item.embedSnippet && <div className="vz-code-box">
            <div><label htmlFor={`embed-${item.channel}`}>Código de incorporação</label>
              <button type="button" className="vz-secondary-button" onClick={() => void copySnippet(item)}>
                {copied === item.channel ? <><Check size={14} aria-hidden="true" /> Copiado</> : <><Clipboard size={14} aria-hidden="true" /> Copiar</>}
              </button>
            </div>
            <textarea id={`embed-${item.channel}`} readOnly rows={2} value={item.embedSnippet} />
          </div>}
          {item.testedAt && <p className="vz-connection-result">Teste {item.testOk ? 'bem-sucedido' : 'com falha'} em {new Date(item.testedAt).toLocaleString('pt-BR')}</p>}
          {canConfigure && <footer>
            <button type="button" disabled={Boolean(busy)} className="vz-secondary-button" onClick={() => void run(item.channel, () => api.updateIntegration(item.channel, !item.enabled))}>
              {item.enabled ? 'Desabilitar' : 'Habilitar'}
            </button>
            <button type="button" disabled={Boolean(busy) || !item.configured} className="vz-secondary-button"
              onClick={() => void run(item.channel, () => api.testIntegration(item.channel))}><RefreshCw size={15} aria-hidden="true" /> Testar conexão</button>
            {busy === item.channel && <span role="status" className="vz-connection-result">Aguarde…</span>}
          </footer>}
        </article>;
      })}
    </div>
  </section>;
}
