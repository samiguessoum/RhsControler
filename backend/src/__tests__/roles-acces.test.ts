import { describe, it, expect, vi } from 'vitest';
vi.mock('../config/database.js', () => ({ prisma: {} }));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-solide-pour-les-tests-uniquement';
const { refusParRole } = await import('../middleware/auth.middleware.js');

describe('garde-fous par rôle', () => {
  it('bloque les ventes et la finance pour les équipes terrain', () => {
    expect(refusParRole('EQUIPE', 'GET', '/api/commerce/factures?limit=5')).toBeTruthy();
    expect(refusParRole('SUPER_CHEF_EQUIPE', 'GET', '/api/facturation/tva/g50')).toBeTruthy();
    expect(refusParRole('EQUIPE', 'GET', '/api/messagerie/threads/abc')).toBeTruthy();
    expect(refusParRole('EQUIPE', 'POST', '/api/email/send/facture/x')).toBeTruthy();
  });
  it('laisse passer ce dont les équipes ont besoin', () => {
    expect(refusParRole('EQUIPE', 'GET', '/api/interventions?limit=5')).toBeNull();
    expect(refusParRole('EQUIPE', 'PUT', '/api/field-interventions/x/controls')).toBeNull();
    expect(refusParRole('EQUIPE', 'GET', '/api/messagerie/unread-count')).toBeNull();
    expect(refusParRole('EQUIPE', 'GET', '/api/commerce/commandes?clientId=x')).toBeNull();
    expect(refusParRole('EQUIPE', 'GET', '/api/facturationX')).toBeNull();
  });
  it('LECTURE ne peut rien modifier', () => {
    expect(refusParRole('LECTURE', 'POST', '/api/field-interventions')).toBeTruthy();
    expect(refusParRole('LECTURE', 'GET', '/api/field-interventions')).toBeNull();
    expect(refusParRole('LECTURE', 'POST', '/api/auth/change-password')).toBeNull();
  });
  it('ne change rien pour la direction', () => {
    expect(refusParRole('DIRECTION', 'DELETE', '/api/commerce/factures/x')).toBeNull();
    expect(refusParRole('SUPER_ADMIN', 'GET', '/api/messagerie/threads')).toBeNull();
  });
});
