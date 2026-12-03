const operational = ['ADMIN', 'SUPERVISOR', 'AGENT'] as const;
const management = ['ADMIN', 'SUPERVISOR'] as const;
const compliance = ['ADMIN', 'SUPERVISOR', 'AUDITOR'] as const;
const everyone = ['ADMIN', 'SUPERVISOR', 'AGENT', 'AUDITOR'] as const;
type Role = typeof everyone[number];
type Rule = { roles: readonly Role[]; permission?: string };

export const moduleRules = {
  inbox: { roles: operational },
  contacts: { roles: operational },
  tickets: { roles: operational },
  calls: { roles: operational },
  dashboard: { roles: compliance },
  widget: { roles: operational },
  webhooks: { roles: operational, permission: 'integrations.read' },
  'webhook-events': { roles: operational, permission: 'integrations.read' },
  'api-keys': { roles: operational, permission: 'integrations.read' },
  agents: { roles: operational },
  replies: { roles: operational },
  automations: { roles: operational },
  campaigns: { roles: operational },
  knowledge: { roles: everyone },
  catalog: { roles: everyone },
  'ai-config': { roles: management },
  integrations: { roles: management },
  funnels: { roles: management },
  monitor: { roles: management },
  analytics: { roles: management },
  company: { roles: everyone, permission: 'company.read' },
  finance: { roles: everyone, permission: 'billing.read' },
  privacy: { roles: compliance },
  audit: { roles: compliance },
  handover: { roles: operational },
} satisfies Record<string, Rule>;

export type WorkspaceModule = keyof typeof moduleRules;
export const workspaceModules = Object.keys(moduleRules) as WorkspaceModule[];
export const modulePermission = (module: WorkspaceModule) => `module.${module}` as const;

export function isManager(role: Role) {
  return management.some(manager => manager === role);
}

export function roleSupportsModule(role: Role, module: WorkspaceModule) {
  const rule: Rule = moduleRules[module];
  return rule.roles.includes(role);
}

export function canAccessModule(
  user: { role: Role; permissions?: Record<string, boolean> },
  module: WorkspaceModule,
) {
  const rule: Rule = moduleRules[module];
  return roleSupportsModule(user.role, module)
    && (user.role === 'ADMIN' || user.permissions?.[modulePermission(module)] !== false)
    && (!rule.permission || user.permissions?.[rule.permission] === true);
}
