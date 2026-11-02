import type { CardActionSyncRequest, CardState } from '../platform/contracts';
import { prisma } from './prisma';
import { services } from './services';
import type { Actor } from './actor';
import { filterVisible, projectRef } from './resource-access';

/**
 * Enlaces con las tarjetas de GradualHQ Kanban. NINGUNA función lanza: si Kanban no está instalado o no responde, Habitu
 * degrada (usa el último valor conocido) en vez de fallar. Las tarjetas se consultan por la ruta interna firmada de Kanban.
 */

/** Nº de tarjetas archivadas por objetivo: se pregunta a Kanban y se cachea; sin Kanban, se usa la última cifra conocida. */
export async function archivedCounts(orgId: string, goalIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (goalIds.length === 0) return result;

  const cached = await prisma.goal.findMany({ where: { OrgId: orgId, Id: { in: goalIds } }, select: { Id: true, ArchivedCards: true } });
  for (const goal of cached) result.set(goal.Id, goal.ArchivedCards);

  const kanban = services().kanban;
  try {
    const { stats } = await kanban.goalCardStats({ orgId, goalIds });
    for (const goal of cached) {
      const archived = stats[goal.Id]?.archived ?? 0;
      result.set(goal.Id, archived);
      if (archived !== goal.ArchivedCards) await prisma.goal.update({ where: { Id: goal.Id }, data: { ArchivedCards: archived } });
    }
  } catch {
    // Kanban no responde: se conserva la cifra en caché
  }
  return result;
}

/**
 * Estado de tarjetas de Kanban. Con `viewer`, quien no es administrador solo recibe las de proyectos que puede ver: los ids
 * de tarjeta los aporta el cliente y Kanban responde sin usuario, así que el filtro se hace aquí con la ACL del host.
 */
export async function cardStates(orgId: string, cardIds: string[], viewer?: Actor): Promise<Map<string, CardState>> {
  const kanban = services().kanban;
  if (cardIds.length === 0) return new Map();
  let cards: CardState[];
  try {
    cards = (await kanban.cardStates({ orgId, cardIds })).cards;
  } catch {
    return new Map();
  }
  const visible = viewer ? await filterVisible(viewer, cards, (card) => (card.projectId ? [projectRef(card.projectId)] : [])) : cards;
  return new Map(visible.map((card) => [card.id, card]));
}

/** Habitu → Kanban: refleja una acción semanal en su tarjeta. Devuelve null si Kanban no está disponible. */
export async function syncActionToCard(request: CardActionSyncRequest) {
  const kanban = services().kanban;
  try {
    return await kanban.actionSync(request);
  } catch {
    return null;
  }
}
