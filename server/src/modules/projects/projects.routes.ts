import { FastifyInstance } from 'fastify';
import { isOrgAdmin } from '@gradualhq/contracts/server';
import { prisma } from '../../shared/prisma';
import { applyProjectSnapshot } from '../../shared/projects';
import { services } from '../../shared/services';

const SYNC_TTL_MS = 5 * 60 * 1000;
const lastSync = new Map<string, number>();

export function resetProjectSync(): void {
  lastSync.clear();
}

/**
 * Proyectos de la organización que el usuario puede ver (para asignarlos a un área de vida). La copia local se alimenta
 * con eventos, pero los proyectos anteriores a la instalación de esta app no emitieron ninguno: se sincroniza con el host.
 */
export async function projectRoutes(fastify: FastifyInstance) {
  const { authenticate, requireOrg, projects, access } = services().kit;
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireOrg);

  fastify.get('/projects', async (request, reply) => {
    const orgId = request.organization!.Id;
    const userId = request.user!.id;
    const admin = isOrgAdmin(request.membership?.Role);

    const stale = (lastSync.get(orgId) ?? 0) < Date.now() - SYNC_TTL_MS;
    if (stale || (await prisma.projectRef.count({ where: { OrgId: orgId, DeletedAt: null } })) === 0) {
      try {
        for (const project of await projects.list(orgId)) await applyProjectSnapshot(project, orgId);
        lastSync.set(orgId, Date.now());
      } catch {
        // Sin host se trabaja con la copia local
      }
    }

    const refs = await prisma.projectRef.findMany({ where: { OrgId: orgId, DeletedAt: null, IsArchived: false }, orderBy: { Name: 'asc' } });
    const levels = admin ? null : await access.resolveMany(orgId, userId, refs.map((r) => `project:${r.Id}`));
    const visible = refs.filter((r) => !levels || levels[`project:${r.Id}`] !== 'none');
    return reply.send({ success: true, data: visible.map((r) => ({ Id: r.Id, Name: r.Name, Slug: r.Slug, Color: r.Color, Icon: r.Icon })) });
  });
}
