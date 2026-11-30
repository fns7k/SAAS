import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getAIConfig } from './db.js';
import { HttpError } from './auth.js';
import { ragService } from './rag.js';
import { handoffEngine } from './handoff.js';
import { chargeAIRequest } from './ai-credits.js';
import { getBranding } from './tenancy.js';
import type { AIConfiguration, Message } from './types.js';

const responseSchema = z.object({ replyText: z.string().trim().min(1).max(8000), detectedIntent: z.string().trim().min(1).max(100), confidenceScore: z.number().min(0).max(1), sourceNumbers: z.array(z.number().int().min(1).max(5)), requestsHuman: z.boolean(), requiresSources: z.boolean(), resolved: z.boolean() });

export function withinBusinessHours(config: AIConfiguration, now = new Date()) {
  const { timezone, days, start, end } = config.businessHours;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(part('weekday') ?? '');
  const time = `${part('hour')}:${part('minute')}`;
  return days.includes(day) && time >= start && time < end;
}

export const geminiService = {
  async generateReply(message: string, history: Message[],
    billing: { tenantId: string; requestId: string; conversationId?: string }, config?: AIConfiguration) {
    const settings = config ?? await getAIConfig();
    const apiKey = process.env.GEMINI_API_KEY;
    if (!settings.enabled) throw new HttpError(503, 'IA indisponível. Configure o modelo e GEMINI_API_KEY.');
    const previous = history.filter(item => !item.isInternal && item.senderType !== 'SYSTEM').slice(-10);
    const rag = await ragService.searchContext(message, settings.toolsEnabled);
    const prompt = JSON.stringify({ fontes: rag.contextText, historico: previous.map(({ senderType, content }) => ({ senderType, content })), pergunta: message });
    const instruction = `${settings.systemInstruction}\nTom: ${settings.toneOfVoice}\nUse somente as fontes numeradas para afirmações sobre ${(await getBranding()).name}. Marque requiresSources quando faltar fonte e requestsHuman quando precisar de decisão humana.`;
    try {
      // Use the stable generateContent endpoint for every Gemini model. The
      // Interactions API has a different response contract and is not
      // available for all keys/models, which previously caused valid models
      // to fail before producing a reply.
      const {result,tokensUsed,creditsUsed} = await chargeAIRequest({ ...billing, model: settings.model }, () => {
        if (!apiKey) throw new HttpError(503, 'IA indisponível. Configure o modelo e GEMINI_API_KEY.');
        const client = new GoogleGenAI({ apiKey, httpOptions: { timeout: 15_000, retryOptions: { attempts: 1 } } });
        return client.models.generateContent({
          model: settings.model,
          contents: prompt,
          config: {
            temperature: settings.temperature,
            systemInstruction: instruction,
            responseMimeType: 'application/json',
            responseJsonSchema: z.toJSONSchema(responseSchema, { target: 'openapi-3.0' }),
          },
        });
      });
      const reply = responseSchema.parse(JSON.parse(result.text ?? ''));
      const sourcesCited = [...new Set(reply.sourceNumbers)].map(index => rag.citations[index - 1]).filter(Boolean);
      const handoff = reply.requiresSources && sourcesCited.length === 0 ? { reason: 'OUT_OF_SCOPE' as const, department: 'Atendimento Geral', priority: 'NORMAL' as const } : handoffEngine.evaluate(message, settings, reply.confidenceScore, reply.requestsHuman);
      return { ...reply, sourcesCited, tokensUsed, creditsUsed, model: settings.model, shouldHandoff: Boolean(handoff), handoffReason: handoff?.reason, handoff };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const detail = error instanceof Error ? error.message.replace(/AIza[\w-]+/g, '[redacted]').slice(0, 240) : 'erro desconhecido';
      throw new HttpError(502, `Gemini indisponível: ${detail}`);
    }
  },
};

