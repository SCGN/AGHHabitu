import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { ZodTypeAny } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import * as contracts from '.';

/**
 * Sin paquete compartido, los contratos de esta app son una copia local. Este test los compara con la especificación
 * que publica el host (copia fijada en openapi/platform.json; se actualiza con GET {host}/api/v1/platform/spec).
 * Si falla, la copia local ha divergido del host: hay que alinearla, no relajar el test.
 */
const SPEC_PATH = path.join(__dirname, '../../../openapi/platform.json');
const spec = JSON.parse(readFileSync(SPEC_PATH, 'utf8')) as {
  components: { schemas: Record<string, object> };
  'x-gradualhq-events': Record<string, { publishers: string[]; subscribers: string[] | 'all' }>;
  'x-gradualhq-relay': { caller: string; target: string; paths: string[] }[];
};

const APP_KEY = 'gradualhq-habitu';
/** Llamadas que esta app hace a otras a través del relay (shared/services.ts). */
const RELAY_CALLS: [target: string, path: string][] = [
  ['gradualhq-kanban', 'internal/cards/state'],
  ['gradualhq-kanban', 'internal/cards/action-sync'],
  ['gradualhq-kanban', 'internal/goals/card-stats'],
];
/** Eventos que esta app publica en el bus. */
const PUBLISHED_EVENTS: string[] = [contracts.EVENT_TYPES.goalUpserted, contracts.EVENT_TYPES.goalDeleted];

const local = contracts as unknown as Record<string, unknown>;
const isZod = (value: unknown): value is ZodTypeAny => typeof value === 'object' && value !== null && '_def' in value;

function toJsonSchema(schema: ZodTypeAny): object {
  const { $schema: _ignored, ...rest } = zodToJsonSchema(schema, { $refStrategy: 'none', target: 'openApi3' }) as Record<string, unknown>;
  return rest;
}

const shared = Object.keys(spec.components.schemas).filter((name) => isZod(local[`${name}Schema`]));

test('cada contrato local con homólogo en la especificación del host es idéntico a él', () => {
  assert.ok(shared.length >= 20, `solo ${shared.length} contratos en común: ¿la especificación fijada está vacía?`);
  for (const name of shared) {
    assert.deepEqual(toJsonSchema(local[`${name}Schema`] as ZodTypeAny), spec.components.schemas[name], name);
  }
});

test('los tipos de evento que la app conoce existen en el bus del host', () => {
  for (const type of Object.values(contracts.EVENT_TYPES)) assert.ok(spec['x-gradualhq-events'][type], type);
});

test('las llamadas a otras apps que hace esta app están permitidas en el relay del host', () => {
  for (const [target, routePath] of RELAY_CALLS) {
    const allowed = spec['x-gradualhq-relay'].some((route) => route.caller === APP_KEY && route.target === target && route.paths.includes(routePath));
    assert.ok(allowed, `${target}/${routePath}`);
  }
});

test('los eventos que esta app publica le pertenecen en el bus del host', () => {
  for (const type of PUBLISHED_EVENTS) {
    assert.ok(spec['x-gradualhq-events'][type].publishers.includes(APP_KEY), type);
  }
});
