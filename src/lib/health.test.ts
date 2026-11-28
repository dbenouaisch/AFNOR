import { describe, expect, it } from 'vitest';
import { checkHealth } from './health';

const fixedNow = () => new Date('2026-11-28T10:00:00.000Z');

describe('checkHealth', () => {
  it('déclare le service ok quand la base répond', async () => {
    const report = await checkHealth(async () => 1, fixedNow);
    expect(report).toEqual({
      status: 'ok',
      checks: { database: 'up' },
      time: '2026-11-28T10:00:00.000Z',
    });
  });

  it('déclare le service dégradé quand la base ne répond pas', async () => {
    const report = await checkHealth(async () => {
      throw new Error('connexion refusée');
    }, fixedNow);
    expect(report.status).toBe('degraded');
    expect(report.checks.database).toBe('down');
  });

  it("n'expose aucun détail de l'erreur", async () => {
    const report = await checkHealth(async () => {
      throw new Error('mot de passe incorrect pour cockpit');
    }, fixedNow);
    expect(JSON.stringify(report)).not.toContain('mot de passe');
  });
});
