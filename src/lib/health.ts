export type HealthReport = {
  status: 'ok' | 'degraded';
  checks: { database: 'up' | 'down' };
  time: string;
};

/** Point de santé : `ping` interroge la base ; une erreur la déclare indisponible sans faire échouer la route. */
export async function checkHealth(
  ping: () => Promise<unknown>,
  now: () => Date = () => new Date(),
): Promise<HealthReport> {
  let database: 'up' | 'down' = 'up';
  try {
    await ping();
  } catch {
    database = 'down';
  }
  return {
    status: database === 'up' ? 'ok' : 'degraded',
    checks: { database },
    time: now().toISOString(),
  };
}
