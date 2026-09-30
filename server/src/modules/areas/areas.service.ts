import { prisma } from '../../shared/database/prisma';
import { NotFoundError } from '../../shared/errors/custom-errors';
import { projectsByIds, requireProject } from '../../shared/projects';
import { z } from 'zod';
import { createAreaSchema, updateAreaSchema } from './areas.validation';

type CreateAreaInput = z.infer<typeof createAreaSchema>;
type UpdateAreaInput = z.infer<typeof updateAreaSchema>;

export class AreaService {
  /** Áreas con sus proyectos: la relación vive aquí (AreaProject) y los datos del proyecto vienen de la copia local. */
  public static async list(orgId: string, userId: string) {
    const areas = await prisma.area.findMany({
      where: { OrgId: orgId, DeletedAt: null },
      include: { Projects: true },
      orderBy: { CreatedAt: 'asc' }
    });
    const refs = await projectsByIds(areas.flatMap((a) => a.Projects.map((p) => p.ProjectId)));

    return areas.map(({ Projects, ...area }) => {
      const visible = Projects.map((p) => refs.get(p.ProjectId))
        .filter((ref): ref is NonNullable<typeof ref> => !!ref && !ref.IsArchived)
        .map((ref) => ({ Id: ref.Id, Name: ref.Name, Color: ref.Color, Icon: ref.Icon, Slug: ref.Slug }));
      return { ...area, Projects: visible, _count: { Projects: visible.length } };
    });
  }

  public static async getById(orgId: string, userId: string, areaId: string) {
    const area = await prisma.area.findFirst({
      where: { Id: areaId, OrgId: orgId, DeletedAt: null },
      include: { Projects: true }
    });
    if (!area) throw new NotFoundError('Área no encontrada');

    const refs = await projectsByIds(area.Projects.map((p) => p.ProjectId));
    const projects = area.Projects.map((p) => refs.get(p.ProjectId))
      .filter((ref): ref is NonNullable<typeof ref> => !!ref)
      .map((ref) => ({ Id: ref.Id, Name: ref.Name, Color: ref.Color, Icon: ref.Icon, Slug: ref.Slug, IsArchived: ref.IsArchived }));
    return { ...area, Projects: projects };
  }

  public static async create(orgId: string, userId: string, input: CreateAreaInput) {
    return prisma.area.create({
      data: {
        OrgId: orgId,
        CreatedById: userId,
        Name: input.name,
        Icon: input.icon,
        Color: input.color ?? '#6C5CE7',
        Purpose: input.purpose,
        Weight: input.weight ?? 1,
        RankPack: input.rankPack ?? 'expedition',
      }
    });
  }

  public static async update(orgId: string, userId: string, areaId: string, input: UpdateAreaInput) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');

    const data: any = {};
    if (input.name !== undefined) data.Name = input.name;
    if (input.icon !== undefined) data.Icon = input.icon;
    if (input.color !== undefined) data.Color = input.color;
    if (input.purpose !== undefined) data.Purpose = input.purpose;
    if (input.weight !== undefined) data.Weight = input.weight;
    if (input.rankPack !== undefined) data.RankPack = input.rankPack;

    return prisma.area.update({ where: { Id: areaId }, data });
  }

  public static async delete(orgId: string, userId: string, areaId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    // Al eliminar el área sus proyectos quedan libres para asignarse a otra.
    const [deleted] = await prisma.$transaction([
      prisma.area.update({ where: { Id: areaId }, data: { DeletedAt: new Date() } }),
      prisma.areaProject.deleteMany({ where: { AreaId: areaId } })
    ]);
    return deleted;
  }

  /** Un proyecto pertenece como máximo a un área: asignarlo a otra lo MUEVE. */
  public static async assignProject(orgId: string, userId: string, areaId: string, projectId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    await requireProject(orgId, projectId);

    await prisma.$transaction([
      prisma.areaProject.deleteMany({ where: { ProjectId: projectId } }),
      prisma.areaProject.create({ data: { AreaId: areaId, ProjectId: projectId } })
    ]);
    return { ProjectId: projectId, AreaId: areaId };
  }

  public static async unassignProject(orgId: string, userId: string, areaId: string, projectId: string) {
    const area = await prisma.area.findFirst({ where: { Id: areaId, OrgId: orgId, DeletedAt: null } });
    if (!area) throw new NotFoundError('Área no encontrada');
    const link = await prisma.areaProject.findFirst({ where: { AreaId: areaId, ProjectId: projectId } });
    if (!link) throw new NotFoundError('Proyecto no encontrado en esta área');

    await prisma.areaProject.delete({ where: { AreaId_ProjectId: { AreaId: areaId, ProjectId: projectId } } });
    return { ProjectId: projectId, AreaId: null };
  }
}
