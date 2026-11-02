import { NotFoundError } from '../platform';
import { prisma } from './prisma';
import { services } from './services';

export interface ProjectSnapshot {
  projectId: string;
  orgId?: string;
  name: string;
  slug: string;
  color?: string | null;
  icon?: string | null;
  isArchived?: boolean;
  deletedAt?: string | null;
}

/** Aplica el estado de un proyecto del host a la copia local (evento project.upserted o consulta puntual). */
export async function applyProjectSnapshot(project: ProjectSnapshot, fallbackOrgId: string): Promise<void> {
  const data = {
    OrgId: project.orgId ?? fallbackOrgId,
    Name: project.name,
    Slug: project.slug,
    Color: project.color ?? null,
    Icon: project.icon ?? null,
    IsArchived: project.isArchived ?? false,
    DeletedAt: project.deletedAt ? new Date(project.deletedAt) : null,
  };
  await prisma.projectRef.upsert({ where: { Id: project.projectId }, create: { Id: project.projectId, ...data }, update: data });
}

/**
 * El proyecto debe existir, ser de la organización y no estar en la papelera. Si el evento project.upserted aún no ha
 * llegado se consulta al host. La respuesta es la misma para "no existe" y "es de otra organización".
 */
export async function requireProject(orgId: string, projectId: string) {
  let ref = await prisma.projectRef.findUnique({ where: { Id: projectId } });
  if (!ref) {
    try {
      const remote = await services().kit.projects.lookup(projectId);
      if (remote) await applyProjectSnapshot(remote, remote.orgId);
    } catch {
      // el host no responde: se tratará como no encontrado
    }
    ref = await prisma.projectRef.findUnique({ where: { Id: projectId } });
  }
  if (!ref || ref.OrgId !== orgId || ref.DeletedAt !== null) throw new NotFoundError('Proyecto no encontrado');
  return ref;
}

export async function projectsByIds(orgId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, { Id: string; Name: string; Color: string | null; Icon: string | null; Slug: string; IsArchived: boolean }>();
  const rows = await prisma.projectRef.findMany({ where: { Id: { in: ids }, OrgId: orgId, DeletedAt: null } });
  return new Map(rows.map((r) => [r.Id, r]));
}
