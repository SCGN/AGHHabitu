import type { CardActionSyncRequest, CardState } from '@gradualhq/contracts/schemas';
import { prisma } from './prisma';
import { services } from './services';

/**
 * Enlaces con las tarjetas de GradualHQ Kanban. NINGUNA función lanza: si Kanban no está instalado o no responde, Habitu
 * degrada (usa el último valor conocido) en vez de fallar. Las tarjetas se consultan por la ruta interna firmada de Kanban.
 */

/** Nº de tarjetas archivadas por objetivo: se pregunta a Kanban y se cachea; sin Kanban, se usa la última cifra conocida. */
export async function archivedCounts(orgId: string, goalIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (goalIds.length === 0) return result;

  const cached = await prisma.goal.findMany({ where: { Id: { in: goalIds } }, select: { Id: true, ArchivedCards: true } });
  for (const goal of cached) result.set(goal.Id, goal.ArchivedCards);

  const kanban = services().kanban;
  if (!kanban) return result;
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

export async function cardStates(orgId: string, cardIds: string[]): Promise<Map<string, CardState>> {
  const kanban = services().kanban;
  if (!kanban || cardIds.length === 0) return new Map();
  try {
    return new Map((await kanban.cardStates({ orgId, cardIds })).cards.map((card) => [card.id, card]));
  } catch {
    return new Map();
  }
}

/** Habitu → Kanban: refleja una acción semanal en su tarjeta. Devuelve null si Kanban no está disponible. */
export async function syncActionToCard(request: CardActionSyncRequest) {
  const kanban = services().kanban;
  if (!kanban) return null;
  try {
    return await kanban.actionSync(request);
  } catch {
    return null;
  }
}
