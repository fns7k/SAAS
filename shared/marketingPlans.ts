export const marketingPlanSlugs = ['profissional', 'enterprise'] as const;
export type MarketingPlanSlug = typeof marketingPlanSlugs[number];

export const marketingPlans: Record<MarketingPlanSlug, {
  title: string;
  leadLabel: string;
  monthlyPriceCents: number;
  startingAt: boolean;
}> = {
  profissional: {
    title: 'Profissional',
    leadLabel: 'Profissional (R$ 400/mês)',
    monthlyPriceCents: 40000,
    startingAt: false,
  },
  enterprise: {
    title: 'Enterprise / White-Label',
    leadLabel: 'Enterprise / White-Label (R$ 999+/mês)',
    monthlyPriceCents: 99900,
    startingAt: true,
  },
};

function normalize(value: string) {
  return value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function resolveMarketingPlanSlug(value: string) {
  const input = normalize(value);
  const slug = marketingPlanSlugs.find(item =>
    item === input || normalize(marketingPlans[item].title) === input || normalize(marketingPlans[item].leadLabel) === input);
  return slug ?? value.trim();
}

export function marketingPlanLabel(slug: string) {
  const plan = marketingPlanSlugs.find(item => item === slug);
  return plan ? marketingPlans[plan].leadLabel : slug;
}
