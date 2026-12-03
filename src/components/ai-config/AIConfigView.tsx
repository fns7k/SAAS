import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Save,
  CheckCircle2,
  Bot,
  Play,
  Zap,
} from 'lucide-react';
import { api, type AICreditBalance, type AICreditHistory, type AICreditPackageRequest, type AIReply, type PublicPlan } from '../../api/client';
import { AIConfiguration } from '../../types';
import { ModuleState } from '../layout/ModuleState';
import { aiCreditPackageCodes, aiCreditPackages } from '../../../shared/aiCreditPackages';

const formatCreditNumber = new Intl.NumberFormat('pt-BR');
const formatBRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const recommendedSystemInstruction = 'Você é o assistente virtual da empresa. Responda em português do Brasil com clareza e cordialidade. Não invente informações de produtos, preços, disponibilidade, entregas ou políticas. Use as fontes cadastradas para fatos da empresa; quando não houver informação confirmada, explique isso e solicite ajuda humana.';
const nextCreditRenewal = (periodStart:string) => {
  const current=new Date(periodStart);
  return new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,1));
};

function AICreditSettings({ refreshKey }: { refreshKey: number }) {
  const [balance, setBalance] = useState<AICreditBalance | null>(null);
  const [history, setHistory] = useState<AICreditHistory | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PublicPlan | null>(null);
  const [planError, setPlanError] = useState('');
  const [planLoading, setPlanLoading] = useState(true);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [requestNotice, setRequestNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [requestingPackage, setRequestingPackage] = useState<AICreditPackageRequest['packageCode'] | null>(null);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const [nextBalance,nextHistory] = await Promise.all([api.getAICredits(),api.getAICreditHistory()]);
        if (active) { setBalance(nextBalance); setHistory(nextHistory); setError(''); }
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : 'Não foi possível carregar os créditos.');
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getPlan(), api.listPublicPlans()])
      .then(([access, plans]) => {
        if (active) {
          setCurrentPlan(access ? plans.find(plan => plan.slug === access.slug) ?? null : null);
          setPlanError('');
        }
      })
      .catch(failure => {
        if (active) setPlanError(failure instanceof Error ? failure.message : 'Não foi possível carregar o plano atual.');
      })
      .finally(() => { if (active) setPlanLoading(false); });
    return () => { active = false; };
  }, []);

  async function requestPackage(packageCode:AICreditPackageRequest['packageCode']) {
    if(requestingPackage)return;
    setRequestingPackage(packageCode);
    setError('');
    setRequestNotice('');
    try {
      await api.requestAICreditPackage(packageCode);
      setRequestNotice('Solicitação registrada. A equipe Circle Atendimento entrará em contato para confirmar o pagamento e ativar os créditos.');
      setHistory(await api.getAICreditHistory());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível solicitar o pacote.');
    } finally {
      setRequestingPackage(null);
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      setBalance(await api.saveAICreditFallback(draft));
      setDraft(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a mensagem.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="vz-module-card space-y-3" aria-labelledby="ai-credits-heading">
      <h2 className="vz-module-title" id="ai-credits-heading">Créditos de Atendimento IA</h2>
      {error && <p role="alert" className="vz-feedback">{error}</p>}
      {requestNotice && <p role="status" className="vz-feedback">{requestNotice}</p>}
      {planLoading && <p role="status" className="text-sm text-muted-foreground">Carregando plano vigente…</p>}
      {planError && <p role="alert" className="text-sm text-status-danger-foreground">{planError}</p>}
      {!planLoading && !planError && !currentPlan && <p role="status" className="text-sm text-muted-foreground">Nenhum plano ativo vinculado a esta empresa.</p>}
      {currentPlan && <p className="text-sm text-muted-foreground">
        Plano atual: <strong>{currentPlan.name}</strong> · {currentPlan.slug === 'enterprise' ? 'a partir de ' : ''}
        {formatBRL.format(currentPlan.monthlyPriceCents / 100)}/mês
        {currentPlan.setupFeeCents == null ? ' · implantação sob consulta' :
          ` · implantação única ${formatBRL.format(currentPlan.setupFeeCents / 100)}`}
      </p>}
      {!balance && !error && <p role="status">Carregando saldo…</p>}
      {balance && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="font-semibold">Franquia mensal</p>
            <p>{formatCreditNumber.format(balance.monthlyUsed)} de {formatCreditNumber.format(balance.monthlyAllowance)} créditos usados
              {balance.monthlyAllowance > 0 && ` (${formatCreditNumber.format(Math.round(100 * balance.monthlyUsed / balance.monthlyAllowance))}%)`}
            </p>
            {balance.monthlyAllowance > 0 && <progress className="w-full" aria-label="Créditos mensais usados"
              max={balance.monthlyAllowance} value={Math.min(balance.monthlyUsed, balance.monthlyAllowance)} />}
            <p className="mt-1 text-sm">Renovação no dia 1º do mês, às 00:00 UTC
              {balance.periodStart && <> (próxima: {new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'UTC'})
                .format(nextCreditRenewal(balance.periodStart))} UTC)</>}
            </p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="font-semibold">Créditos extras, sem expiração</p>
            <p>{formatCreditNumber.format(balance.extraRemaining)} disponíveis</p>
            <p className="mt-1 text-sm">O saldo extra começa a ser consumido automaticamente quando a franquia mensal termina.</p>
          </div>
        </div>
        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
          <h3 className="font-semibold">Solicitar créditos extras</h3>
          <p className="mt-1 text-sm">Os pacotes não expiram. Após a confirmação do pagamento, a equipe ativa os créditos na sua empresa.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {aiCreditPackageCodes.map(code => {
              const pack = aiCreditPackages[code];
              return <button key={code} type="button" className="rounded-lg border bg-card px-3 py-2 text-sm"
                disabled={requestingPackage!==null} onClick={()=>void requestPackage(code)}>
                {requestingPackage===code?'Enviando solicitação…':
                  `Solicitar ${formatCreditNumber.format(pack.credits)} por ${formatBRL.format(pack.priceCents/100)}`}
              </button>;
            })}
          </div>
        </div>
        {balance.enabled && balance.estimatedConversations !== null && balance.available > 0 &&
          <p>Saldo estimado para {formatCreditNumber.format(balance.estimatedConversations)} atendimentos, com base no histórico.</p>}
        {balance.exhausted && <p role="status" className="vz-feedback">Créditos esgotados. Os novos casos que precisarem de IA seguem para a Central Humana.</p>}
        {!balance.enabled && <p>A IA está indisponível no plano atual.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <h3 className="font-semibold">Histórico de créditos extras concedidos</h3>
            {!history?.grants.length && <p className="text-sm text-muted-foreground">Nenhuma concessão registrada.</p>}
            {history?.grants.map(grant=><p key={grant.id} className="text-sm">
              +{formatCreditNumber.format(grant.credits)} · {grant.reference} · {new Date(grant.grantedAt).toLocaleString('pt-BR')}
            </p>)}
          </div>
          <div>
            <h3 className="font-semibold">Solicitações de pacotes</h3>
            {!history?.requests.length && <p className="text-sm text-muted-foreground">Nenhuma solicitação registrada.</p>}
            {history?.requests.map(request=><p key={request.id} className="text-sm">
              {formatCreditNumber.format(request.credits)} créditos · {formatBRL.format(request.priceCents/100)} ·
              {' '}{request.status==='REQUESTED'?'Aguardando contato':request.status==='ACTIVATED'?'Ativado':'Recusado'}
              {' '}· {new Date(request.requestedAt).toLocaleDateString('pt-BR')}
            </p>)}
          </div>
        </div>
        <form onSubmit={save} className="space-y-2">
          <label className="block" htmlFor="ai-credits-fallback">Mensagem ao encaminhar por falta de créditos</label>
          <textarea id="ai-credits-fallback" className="vz-form-field w-full p-2" rows={2}
            required maxLength={500} disabled={saving} value={draft ?? balance.fallbackMessage}
            onChange={event => setDraft(event.target.value)} />
          <button className="rounded-lg border px-3 py-2" type="submit" disabled={saving || !draft?.trim()}>
            {saving ? 'Salvando…' : 'Salvar mensagem'}
          </button>
        </form>
      </>}
    </section>
  );
}

export const AIConfigView: React.FC<{ canManageCredits: boolean }> = ({ canManageCredits }) => {
  const [config, setConfig] = useState<AIConfiguration | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sandbox simulation state
  const [simPrompt, setSimPrompt] = useState('');
  const [error, setError] = useState('');
  const [simResult, setSimResult] = useState<AIReply | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [creditRefresh, setCreditRefresh] = useState(0);

  useEffect(() => {
    api.getAIConfig().then(setConfig).catch(err => setError(err.message));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || isSaving) return;

    setIsSaving(true);
    setError('');
    try {
      const updated = await api.updateAIConfig(config);
      setConfig(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSimulate = async () => {
    if (!simPrompt.trim() || isSimulating) return;
    setIsSimulating(true);
    setSimResult(null);
    setError('');
    try {
      const res = await api.simulateAI(simPrompt.trim());
      setSimResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSimulating(false);
      setCreditRefresh(previous => previous + 1);
    }
  };

  if (!config) {
    return <div className="vz-module-card">{error ? <p role="alert" className="vz-feedback">{error}</p> :
      <ModuleState icon={Bot} title="Carregando configurações da IA…" loading />}</div>;
  }

  return (
    <div className="space-y-5">
      {canManageCredits && <AICreditSettings refreshKey={creditRefresh} />}
      {error && <p role="alert" className="vz-feedback">{error}</p>}
      {savedSuccess && (
          <div role="status" className="px-3 py-2 bg-emerald-soft text-emerald border border-emerald/25 rounded-lg text-sm font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald" />
            Configurações salvas.
          </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Form */}
        <form onSubmit={handleSave} className="lg:col-span-2 space-y-5">
          {/* Section 1: System Instruction */}
          <div className="vz-module-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="vz-module-title" htmlFor="ai-system-instruction">
                <Sparkles size={18} aria-hidden="true" />
                Instruções do sistema
              </label>
              <span className="vz-module-tag" data-tone="green">OpenAI</span>
            </div>

            <p className="text-xs text-muted-foreground">As regras de precisão e uso de fontes são aplicadas pelo sistema mesmo quando esta instrução é personalizada.</p>
            <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
              onClick={() => setConfig({ ...config, systemInstruction: recommendedSystemInstruction })}>
              Usar instrução recomendada
            </button>
            <textarea
              id="ai-system-instruction"
              value={config.systemInstruction}
              onChange={(e) => setConfig({ ...config, systemInstruction: e.target.value })}
              rows={8}
              className="vz-form-field w-full p-3 text-sm border rounded-xl leading-relaxed"
            />
            <p className="text-xs text-muted-foreground">
              Define a persona corporativa, tom de voz, regras de não-alucinação e restrições éticas de atendimento.
            </p>
          </div>

          <fieldset className="vz-module-card space-y-3 text-sm">
            <legend className="px-2 font-semibold">Operação da IA e horário de atendimento</legend>
            <label className="flex items-center gap-2"><input type="checkbox" checked={config.enabled}
              onChange={e => setConfig({ ...config, enabled: e.target.checked })} />Habilitar automação</label>
            <label className="block">Fuso horário<input required className="w-full rounded-lg border p-2" value={config.businessHours.timezone}
              onChange={e => setConfig({ ...config, businessHours: { ...config.businessHours, timezone: e.target.value } })} /></label>
            <div className="flex flex-wrap gap-3">
              {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((day,index) => <label key={day} className="flex gap-1">
                <input type="checkbox" checked={config.businessHours.days.includes(index)} onChange={e => setConfig({ ...config, businessHours: {
                  ...config.businessHours, days: e.target.checked ? [...config.businessHours.days,index] : config.businessHours.days.filter(value => value !== index)
                } })} />{day}</label>)}
            </div>
            <div className="flex flex-wrap gap-3">{(['start','end'] as const).map(key => <label key={key}>
              {key === 'start' ? 'Início' : 'Fim'} <input type="time" required className="rounded-lg border p-2" value={config.businessHours[key]}
                onChange={e => setConfig({ ...config, businessHours: { ...config.businessHours, [key]: e.target.value } })} /></label>)}</div>
          </fieldset>

          {/* Section 2: Model & Hyperparameters */}
          <div className="vz-module-card space-y-4">
            <h3 className="vz-module-title">
              <Bot size={18} aria-hidden="true" /> Parâmetros do modelo
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-muted-foreground font-medium mb-1" htmlFor="ai-model-mode">Roteamento do modelo</label>
                <select id="ai-model-mode" value={config.modelMode}
                  onChange={e => setConfig({ ...config, modelMode: e.target.value === 'CUSTOM' ? 'CUSTOM' : 'PLAN' })}
                  className="w-full rounded-lg border border-input px-3 py-2">
                  <option value="PLAN">Automático pelo plano</option>
                  <option value="CUSTOM">Personalizar para esta empresa</option>
                </select>
                {config.modelMode === 'PLAN' ?
                  <p className="mt-1 text-muted-foreground">Modelo efetivo: {config.model}</p> :
                  <label className="mt-2 block text-muted-foreground font-medium">Modelo personalizado
                    <select value={config.model} onChange={e => setConfig({ ...config, model: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-input px-3 py-2">
                      <option value="gpt-5-nano">gpt-5-nano · US$ 0,05 entrada / US$ 0,40 saída por 1M tokens</option>
                      <option value="gpt-5-mini">gpt-5-mini · US$ 0,25 entrada / US$ 2,00 saída por 1M tokens</option>
                    </select>
                  </label>}
                <p className="mt-1 text-muted-foreground">O modo automático usa nano no Essencial e mini no Profissional/Enterprise.</p>
              </div>

              <div>
                <label className="block text-muted-foreground font-medium mb-1">Tom de Voz</label>
                <input
                  type="text"
                  value={config.toneOfVoice}
                  onChange={(e) => setConfig({ ...config, toneOfVoice: e.target.value })}
                  className="w-full px-3 py-2 border border-input rounded-lg focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label className="text-muted-foreground font-medium">
                    Limiar de Confiança para Handoff: {(config.confidenceThreshold * 100).toFixed(0)}%
                  </label>
                  <span className="text-muted-foreground text-[10px]">Abaixo disso transfere</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="0.95"
                  step="0.05"
                  value={config.confidenceThreshold}
                  onChange={(e) => setConfig({ ...config, confidenceThreshold: parseFloat(e.target.value) })}
                  className="w-full accent-amber-600"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Enabled Tools */}
          <div className="vz-module-card space-y-3">
            <h3 className="vz-module-title">
              <ShieldCheck size={18} aria-hidden="true" /> Ferramentas da IA
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-emerald-soft/50">
                <input
                  type="checkbox"
                  checked={config.toolsEnabled.catalogSearch}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      toolsEnabled: { ...config.toolsEnabled, catalogSearch: e.target.checked },
                    })
                  }
                  className="w-4 h-4 text-emerald rounded-md focus:ring-ring"
                />
                <div>
                  <span className="font-bold text-foreground block">consultarCatalogo</span>
                  <span className="text-[11px] text-muted-foreground">Busca produtos, SKUs e dimensões de vidro</span>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-emerald-soft/50">
                <input
                  type="checkbox"
                  checked={config.toolsEnabled.knowledgeRAG}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      toolsEnabled: { ...config.toolsEnabled, knowledgeRAG: e.target.checked },
                    })
                  }
                  className="w-4 h-4 text-emerald rounded-md focus:ring-ring"
                />
                <div>
                  <span className="font-bold text-foreground block">consultarBaseConhecimento</span>
                  <span className="text-[11px] text-muted-foreground">Recupera documentos de sustentabilidade e SAC</span>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-emerald-soft/50">
                <input
                  type="checkbox"
                  checked={config.toolsEnabled.humanHandoff}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      toolsEnabled: { ...config.toolsEnabled, humanHandoff: e.target.checked },
                    })
                  }
                  className="w-4 h-4 text-emerald rounded-md focus:ring-ring"
                />
                <div>
                  <span className="font-bold text-foreground block">solicitarAtendimentoHumano</span>
                  <span className="text-[11px] text-muted-foreground">Transfere para fila humana com motivo e resumo</span>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-emerald-soft/50">
                <input
                  type="checkbox"
                  checked={config.toolsEnabled.commercialLead}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      toolsEnabled: { ...config.toolsEnabled, commercialLead: e.target.checked },
                    })
                  }
                  className="w-4 h-4 text-emerald rounded-md focus:ring-ring"
                />
                <div>
                  <span className="font-bold text-foreground block">registrarLeadComercial</span>
                  <span className="text-[11px] text-muted-foreground">Captura CNPJ e volume para cotação B2B</span>
                </div>
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="vz-primary-button"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Salvando…' : 'Salvar configuração'}
            </button>
          </div>
        </form>

        {/* Right Col: Sandbox Prompt Tester */}
        <div className="vz-module-card self-start min-w-0 space-y-4">
          <div className="space-y-3">
            <h3 className="vz-module-title">
              <Zap size={18} aria-hidden="true" /> Teste de resposta
            </h3>
            <p className="text-xs text-muted-foreground">
              Envie uma pergunta para testar o comportamento da IA com a configuração salva.
            </p>

            <textarea
              aria-label="Pergunta de teste"
              value={simPrompt}
              onChange={(e) => setSimPrompt(e.target.value)}
              rows={3}
              className="vz-form-field w-full p-2.5 text-sm border rounded-xl"
              placeholder="Digite uma pergunta…"
            />

            <button
              type="button"
              onClick={handleSimulate}
              disabled={!simPrompt.trim() || isSimulating}
              className="vz-primary-button w-full"
            >
              <Play className="w-3.5 h-3.5" />
              {isSimulating ? 'Gerando resposta…' : 'Simular resposta'}
            </button>
          </div>

          {simResult && (
            <div className="p-3.5 bg-muted rounded-xl border border-border text-xs space-y-2.5 mt-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-emerald">
                  Intenção: {simResult.detectedIntent}
                </span>
                <span className="text-muted-foreground">
                  Confiança {Math.round(simResult.confidenceScore * 100)}% · Créditos {simResult.creditsUsed ?? '—'}
                </span>
              </div>

              <div className="text-foreground whitespace-pre-wrap leading-relaxed text-[11px]">
                {simResult.replyText}
              </div>
              <div className="border-t border-border pt-2">
                <p className="font-semibold text-foreground">Fontes usadas</p>
                {simResult.sourcesCited.length ? <ul className="mt-1 list-inside list-disc text-muted-foreground">
                  {simResult.sourcesCited.map(source => <li key={source.documentId}>
                    {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noreferrer" className="underline">{source.title}</a> : source.title}
                  </li>)}
                </ul> : <p className="mt-1 text-muted-foreground">Nenhuma fonte citada nesta resposta.</p>}
              </div>

              {simResult.shouldHandoff && (
                <div className="p-2 bg-status-warning/70 border border-status-warning-foreground/25 rounded-lg text-[10px] text-status-warning-foreground font-semibold">
                  ⚠️ Gatilho de Handoff Ativado: {simResult.handoffReason}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
