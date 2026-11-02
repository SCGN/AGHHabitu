import { habituCapabilityRules } from '../../shared/capability-policy';
import { ENDPOINTS, ERRORS, GLOSSARY, SECTIONS, type EndpointDoc } from './api-manual.content';

const ORG_PREFIX = '/api/v1/organizations/:orgSlug';
const READ_CAPABILITY = 'growth.view';

export interface ManualEndpoint {
  group: string;
  method: string;
  /** Ruta completa tal como la registra el servidor. */
  path: string;
  auth: EndpointDoc['auth'];
  capability: string | null;
  ownerOnly: boolean;
  summary: string;
  query: string[];
  body: unknown;
  response: unknown;
  notes: string[];
  curl: string;
}

const fullPath = (doc: EndpointDoc) => (doc.root ? doc.path : `${ORG_PREFIX}${doc.path}`);

const capabilityOf = (doc: EndpointDoc): string | null => {
  if (doc.root || doc.auth !== 'token') return null;
  if (doc.method === 'GET') return READ_CAPABILITY;
  const rule = habituCapabilityRules[`${doc.method} ${doc.path}`];
  return typeof rule === 'string' ? rule : null;
};

/** `:areaId` → `$AREA_ID` para que el ejemplo se pueda copiar con variables de shell. */
const shellVariable = (param: string) => `$${param.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`;

function curlOf(doc: EndpointDoc): string {
  const route = doc.root ? `$HOST${doc.path}` : `$BASE_URL/organizations/$ORG_SLUG${doc.path}`;
  const url = route.replace(/:(\w+)/g, (_, name: string) => shellVariable(name));
  const query = doc.query?.length ? `?${doc.query.slice(0, 2).map((q) => `${q.split(/[ =(]/)[0]}=<valor>`).join('&')}` : '';
  const lines = [`curl -X ${doc.method} "${url}${query}"`];
  if (doc.auth === 'token') lines.push('  -H "Authorization: Bearer $TOKEN"');
  if (doc.auth === 'firma-v2') {
    lines.push(
      '  -H "x-gradualhq-app-id: gradualhq"',
      '  -H "x-gradualhq-key-version: 1"',
      '  -H "x-gradualhq-timestamp: $TIMESTAMP"',
      '  -H "x-gradualhq-nonce: $NONCE"',
      '  -H "x-gradualhq-signature: $SIGNATURE"',
    );
  }
  if (doc.body !== undefined) lines.push('  -H "Content-Type: application/json"', `  -d '${JSON.stringify(doc.body)}'`);
  return lines.join(' \\n');
}

export class ApiManualService {
  /** Rutas documentadas con su ruta completa (para comprobar que no falta ninguna registrada). */
  static documentedRoutes(): { method: string; path: string }[] {
    return ENDPOINTS.map((doc) => ({ method: doc.method, path: fullPath(doc) }));
  }

  static build() {
    const endpoints: ManualEndpoint[] = ENDPOINTS.map((doc) => ({
      group: doc.group,
      method: doc.method,
      path: fullPath(doc),
      auth: doc.auth,
      capability: capabilityOf(doc),
      ownerOnly: doc.ownerOnly ?? false,
      summary: doc.summary,
      query: doc.query ?? [],
      body: doc.body ?? null,
      response: doc.response,
      notes: doc.notes ?? [],
      curl: curlOf(doc),
    }));
    return {
      title: 'Manual de la API de GradualHQ Habitu',
      summary: 'Guía para programadores que integran una aplicación con Habitu. Sin secretos: todo lo sensible son marcadores entre < >.',
      sections: SECTIONS,
      endpoints,
      errors: ERRORS,
      glossary: GLOSSARY,
    };
  }
}
