import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { demoId } from '../database/index.js';

const uuid = z.uuid().toLowerCase();

export function identity(env: NodeJS.ProcessEnv) {
  const mode = z.enum(['demo', 'entra']).parse(env.APP_MODE);
  if (mode === 'demo') {
    if (env.SCIM_TOKEN || env.ENTRA_TENANT_ID || env.ENTRA_CLIENT_ID || env.ADMIN_OBJECT_IDS)
      throw new Error('Remove Entra configuration for demo mode or set APP_MODE=entra.');
    return {
      tenant: 'demo',
      verify: async () => ({ id: demoId, admin: true, name: 'Alex Morgan' }),
      scimToken: null,
    };
  }

  const tenant = uuid.parse(env.ENTRA_TENANT_ID);
  const audience = uuid.parse(env.ENTRA_CLIENT_ID);
  const scimToken = z.string().min(43, 'Set SCIM_TOKEN to at least 43 random characters.').parse(env.SCIM_TOKEN ?? '');
  const admins = z.array(uuid).min(1).parse(env.ADMIN_OBJECT_IDS?.split(',').map(v => v.trim()));
  const authority = `https://login.microsoftonline.com/${tenant}`;
  const keys = createRemoteJWKSet(new URL(authority + '/discovery/v2.0/keys'));

  async function verify(header?: string) {
    if (!header?.startsWith('Bearer ')) throw new Error('Missing bearer token');
    const { payload } = await jwtVerify(header.slice(7), keys, {
      audience, issuer: authority + '/v2.0', algorithms: ['RS256'],
      requiredClaims: ['exp', 'oid', 'tid', 'scp'],
    });
    if (payload.tid !== tenant || !String(payload.scp).split(' ').includes('access_as_user'))
      throw new Error('Wrong tenant or permission');
    const id = uuid.parse(payload.oid);
    return { id, admin: admins.includes(id), name: String(payload.name || 'Administrator') };
  }
  return { tenant, verify, scimToken };
}
