export const aiCreditPackages = {
  'credits-3000': {credits:3000,priceCents:4900},
  'credits-10000': {credits:10000,priceCents:12900},
} as const;

export type AICreditPackageCode = keyof typeof aiCreditPackages;
