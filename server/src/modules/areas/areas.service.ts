import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { projectsByIds, requireProject } from '../../shared/projects';
import type { Actor } from '../../shared/actor';
import { areaRef, assertAreaManage, assertProjectAction, assertVisible, filterVisible, projectRef } from '../../shared/resource-access';
import { services } from '../../shared/services';
import { z } from 'zod';
import { createAreaSchema, updateAreaSchema } from './areas.validation';

type CreateAreaInput = z.infer<typeof createAreaSchema>;
type UpdateAreaInput = z.infer<typeof updateAreaSchema>;

export class AreaService {
  private static async linkedProjectIds(areaId: string): Promise<string[]> {
    return (await prisma.areaProject.findMany({ where: { AreaId: areaId }, select: { ProjectId: true } })).map((l) => l.ProjectId);
  }

  /** Área de la organización que el usuario puede ver y, con `manage`, gestionar (creador, administrador o regla `edit` explícita). */
  public static async requireArea(actor: Actor, areaId: string, manage = false) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: actor.orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    await assertVisible(actor, [areaRef(area.Id)], 'Área no encontrada');
    if (manage) await assertAreaManage(actor, area, await this.linkedProjectIds(area.Id));
    return area;
  }

  /** Rastro en el ActivityLog del host de los cambios destructivos o de configuración (no bloquea la operación). */
  private static async audit(actor: Actor, areaId: string, action: string, changes?: Record<string, unknown>) {
    await services().kit.activity.log({ orgId: actor.orgId, actorId: actor.userId, entityType: 'AREA', entityId: areaId, action, changes: changes ?? null });
  }

  /** Áreas con sus proyectos: la relación vive aquí (AreaProject) y los datos del proyecto vienen de la copia local. */
  public static async list(actor: Actor) {
    const all = await prisma.area.findMany({
      where: { OrgId: actor.orgId, DeletedAt: null },
      include: { Projects: true },
      orderBy: { CreatedAt: 'asc' }
    });
    const areas = await filterVisible(actor, all, (a) => [areaRef(a.Id)]);
    const refs = await projectsByIds(actor.orgId, areas.flatMap((a) => a.Projects.map((p) => p.ProjectId)));
    const allowed = new Set((await filterVisible(actor, [...refs.values()], (r) => [projectRef(r.Id)])).map((r) => r.Id));

    return areas.map(({ Projects, ...area }) => {
      const visible = Projects.map((p) => refs.get(p.ProjectId))
        .filter((ref): ref is NonNullable<typeof ref> => !!ref && !ref.IsArchived && allowed.has(ref.Id))
        .map((ref) => ({ Id: ref.Id, Name: ref.Name, Color: ref.Color, Icon: ref.Icon, Slug: ref.Slug }));
      return { ...area, Projects: visible, _count: { Projects: visible.length } };
    });
  }

  public static async getById(actor: Actor, areaId: string) {
    const area = await prisma.area.findFirst({
      where: { Id: areaId, OrgId: actor.orgId, DeletedAt: null },
      include: { Projects: true }
    });
    if (!area) throw new NotFoundError('Área no encontrada');
    await assertVisible(actor, [areaRef(area.Id)], 'Área no encontrada');

    const refs = await projectsByIds(actor.orgId, area.Projects.map((p) => p.ProjectId));
    const allowed = new Set((await filterVisible(actor, [...refs.values()], (r) => [projectRef(r.Id)])).map((r) => r.Id));
    const projects = area.Projects.map((p) => refs.get(p.ProjectId))
      .filter((ref): ref is NonNullable<typeof ref> => !!ref && allowed.has(ref.Id))
      .map((ref) => ({ Id: ref.Id, Name: ref.Name, Color: ref.Color, Icon: ref.Icon, Slug: ref.Slug, IsArchived: ref.IsArchived }));
    return { ...area, Projects: projects };
  }

  public static async create(actor: Actor, input: CreateAreaInput) {
    return prisma.area.create({
      data: {
        OrgId: actor.orgId,
        CreatedById: actor.userId,
        Name: input.name,
        Icon: input.icon,
        Color: input.color ?? '#6C5CE7',
        Purpose: input.purpose,
        Weight: input.weight ?? 1,
        RankPack: input.rankPack ?? 'expedition',
      }
    });
  }

  public static async update(actor: Actor, areaId: string, input: UpdateAreaInput) {
    await this.requireArea(actor, areaId, true);
    await this.audit(actor, areaId, 'update', { fields: Object.keys(input) });

    const data: any = {};
    if (input.name !== undefined) data.Name = input.name;
    if (input.icon !== undefined) data.Icon = input.icon;
    if (input.color !== undefined) data.Color = input.color;
    if (input.purpose !== undefined) data.Purpose = input.purpose;
    if (input.weight !== undefined) data.Weight = input.weight;
    if (input.rankPack !== undefined) data.RankPack = input.rankPack;

    return prisma.area.update({ where: { Id: areaId }, data });
  }

  public static async delete(actor: Actor, areaId: string) {
    await this.requireArea(actor, areaId, true);
    await this.audit(actor, areaId, 'delete');
    // Al eliminar el área sus proyectos quedan libres para asignarse a otra.
    const [deleted] = await prisma.$transaction([
      prisma.area.update({ where: { Id: areaId }, data: { DeletedAt: new Date() } }),
      prisma.areaProject.deleteMany({ where: { AreaId: areaId } })
    ]);
    return deleted;
  }

  /** Un proyecto pertenece como máximo a un área: asignarlo a otra lo MUEVE (hay que poder gestionar también la de origen). */
  public static async assignProject(actor: Actor, areaId: string, projectId: string) {
    await this.requireArea(actor, areaId, true);
    await requireProject(actor.orgId, projectId);
    await assertProjectAction(actor, projectId, 'edit');
    const previous = await prisma.areaProject.findUnique({ where: { ProjectId: projectId }, include: { Area: true } });
    if (previous && previous.AreaId !== areaId) await assertAreaManage(actor, previous.Area, await this.linkedProjectIds(previous.AreaId));

    await prisma.$transaction([
      prisma.areaProject.deleteMany({ where: { ProjectId: projectId } }),
      prisma.areaProject.create({ data: { AreaId: areaId, ProjectId: projectId } })
    ]);
    return { ProjectId: projectId, AreaId: areaId };
  }

  public static async unassignProject(actor: Actor, areaId: string, projectId: string) {
    await this.requireArea(actor, areaId, true);
    const link = await prisma.areaProject.findFirst({ where: { AreaId: areaId, ProjectId: projectId } });
    if (!link) throw new NotFoundError('Proyecto no encontrado en esta área');

    await prisma.areaProject.delete({ where: { AreaId_ProjectId: { AreaId: areaId, ProjectId: projectId } } });
    return { ProjectId: projectId, AreaId: null };
  }
}
