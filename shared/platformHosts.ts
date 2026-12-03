export const platformHost = 'circleatendimento.vercel.app';
export const legacyPlatformHost = 'circledeskatendimento.vercel.app';

export function isHostedPlatform(host: string) {
  return host === platformHost || host === legacyPlatformHost;
}
