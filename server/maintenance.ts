import { applyAutomation } from './company.js';
import { applyRetention } from './operations.js';
import { one, rows, transaction, withTenant } from './db.js';
import { dispatchScheduledCampaigns } from './campaigns.js';
import { deliverPendingWebhooks } from './webhooks.js';

export async function runMaintenance() {
  const tenants = await rows<{id:string}>('SELECT id FROM tenants WHERE active ORDER BY id');
  const jobs: Array<{key:string;interval:number;work:() => Promise<unknown>}> = [
    {key:'automation',interval:15,work:applyAutomation},
    {key:'campaigns',interval:1,work:dispatchScheduledCampaigns},
    {key:'webhooks',interval:1,work:deliverPendingWebhooks},
  ];
  if (process.env.RETENTION_AUTO_APPLY === 'true') jobs.push({
    key:'retention',interval:24*60,work:applyRetention,
  });
  let completed = 0;
  let failed = 0;
  for (const tenant of tenants) {
    for (const job of jobs) {
      try {
        const ran = await withTenant(tenant.id,async () => {
          const claimed = await transaction(async () => {
          const claim = await one(`INSERT INTO tenant_maintenance(job,last_run_at) VALUES($1,now())
            ON CONFLICT(tenant_id,job) DO UPDATE SET last_run_at=excluded.last_run_at
              WHERE tenant_maintenance.last_run_at<=now()-make_interval(mins=>$2)
            RETURNING job`,[job.key,job.interval]);
            return Boolean(claim);
          });
          if (!claimed) return false;
          await job.work();
          return true;
        });
        if (ran) completed++;
      } catch (error) {
        failed++;
        console.error('Falha na rotina PostgreSQL',job.key,'da empresa',tenant.id,
          error instanceof Error ? error.message : 'Falha inesperada');
      }
    }
  }
  return {completed,failed};
}
