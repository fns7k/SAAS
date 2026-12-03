export const aiCreditPackageCodes = ['credits-3000', 'credits-10000'] as const;
export type AICreditPackageCode = typeof aiCreditPackageCodes[number];

export const aiCreditPackages: Record<AICreditPackageCode, { credits: number; priceCents: number }> = {
  'credits-3000': { credits: 3000, priceCents: 4900 },
  'credits-10000': { credits: 10000, priceCents: 12900 },
};

export function getAICreditPackage(code: string) {
  const packageCode = aiCreditPackageCodes.find(item => item === code);
  return packageCode ? { code: packageCode, ...aiCreditPackages[packageCode] } : undefined;
}
