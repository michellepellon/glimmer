import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { demoId } from '../database/index.js';

const uuid = z.uuid().toLowerCase();

export function identity(env: NodeJS.ProcessEnv) {
  const mode = z.enum(['demo', 'entra']).parse(env.APP_MODE);
  if (mode === 'demo') {
    if (env.ENTRA_CLIENT_SECRET || env.ENTRA_TENANT_ID || env.ENTRA_CLIENT_ID || env.ADMIN_OBJECT_IDS)
      throw new Error('Remove Entra configuration for demo mode or set APP_MODE=entra.');
    return {
      tenant: 'demo',
      verify: async () => ({ id: demoId, admin: true, name: 'Alex Morgan' }),
      directory: null,
    };
  }

  const tenant = uuid.parse(env.ENTRA_TENANT_ID);
  const audience = uuid.parse(env.ENTRA_CLIENT_ID);
  const secret = z.string().min(1).parse(env.ENTRA_CLIENT_SECRET);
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

  async function directory() {
    const response = await fetch(authority + '/oauth2/v2.0/token', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: audience, client_secret: secret,
        grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' }),
    });
    if (!response.ok) throw new Error('Graph authentication failed: ' + response.status);
    const token = z.object({ access_token: z.string() }).parse(await response.json()).access_token;
    const page = z.object({
      value: z.array(z.object({ id: uuid, displayName: z.string(), accountEnabled: z.boolean(), userType: z.string().nullable() })),
      '@odata.nextLink': z.string().optional(),
    });
    const users = [];
    let url: string | undefined = 'https://graph.microsoft.com/v1.0/users?$select=id,displayName,accountEnabled,userType&$top=999';
    while (url) {
      if (new URL(url).origin !== 'https://graph.microsoft.com') throw new Error('Invalid directory page');
      const result = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + token } });
      if (!result.ok) throw new Error('Graph request failed: ' + result.status);
      const data = page.parse(await result.json());
      for (const user of data.value) {
        if (user.accountEnabled && user.userType !== 'Guest')
          users.push({ id: user.id, name: user.displayName });
      }
      url = data['@odata.nextLink'];
    }
    return users;
  }
  return { tenant, verify, directory };
}
