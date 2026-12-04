import type { AIConfiguration, ConversationStatus, HandoffReasonType } from './types.js';

const transitions: Record<ConversationStatus, ConversationStatus[]> = {
  BOT_ACTIVE: ['WAITING_FOR_HUMAN','HUMAN_ACTIVE','RESOLVED','CLOSED'],
  WAITING_FOR_HUMAN: ['HUMAN_ACTIVE','BOT_ACTIVE','RESOLVED','CLOSED'],
  HUMAN_ACTIVE: ['WAITING_FOR_HUMAN','WAITING_FOR_CUSTOMER','BOT_ACTIVE','RESOLVED','CLOSED'],
  WAITING_FOR_CUSTOMER: ['WAITING_FOR_HUMAN','HUMAN_ACTIVE','BOT_ACTIVE','RESOLVED','CLOSED'],
  RESOLVED: ['BOT_ACTIVE','HUMAN_ACTIVE','CLOSED'],
  CLOSED: ['BOT_ACTIVE','HUMAN_ACTIVE'],
};

export interface Handoff {
  reason: HandoffReasonType;
  department: string;
  priority: 'NORMAL' | 'HIGH';
  automationName?: string;
}

export const handoffEngine = {
  evaluate(message: string, config: AIConfiguration, confidence?: number, modelRequestsHuman = false): Handoff | undefined {
    const normalized = message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/falar com (um |uma )?(atendente|humano|alguem|pessoa)|atendimento humano|atendente humano/.test(normalized))
      return { reason: 'EXPLICIT_REQUEST', department: 'Atendimento Geral', priority: 'NORMAL' };
    if (config.toolsEnabled.humanHandoff && /quebrad[oa]|\bquebrou\b|avariad[oa]|trincad[oa]|\btrincou\b|estilhad[oa]|estilhac|reclamacao/.test(normalized))
      return { reason: 'COMPLAINT_OR_DAMAGE', department: 'SAC & Qualidade', priority: 'HIGH' };
    if (config.toolsEnabled.commercialLead && /comprar.*atacado|cotacao.*atacado|faturamento.*cnpj|tabela de revenda/.test(normalized))
      return { reason: 'WHOLESALE_NEGOTIATION', department: 'Comercial', priority: 'NORMAL' };
    if (confidence !== undefined && config.autoHandoffOnLowConfidence && confidence < config.confidenceThreshold)
      return { reason: 'LOW_CONFIDENCE', department: 'Atendimento Geral', priority: 'NORMAL' };
    if (modelRequestsHuman && config.toolsEnabled.humanHandoff)
      return { reason: 'OUT_OF_SCOPE', department: 'Atendimento Geral', priority: 'NORMAL' };
  },
  isValidTransition(current: ConversationStatus, next: ConversationStatus) {
    return current === next || transitions[current].includes(next);
  },
};
