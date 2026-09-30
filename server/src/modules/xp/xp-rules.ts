export const DEFAULT_GOAL_TYPE_XP: Record<string, number> = {
  semanal: 10,
  trimestral_90d: 40,
  anual: 100,
};

export function xpForGoalType(type: string, table: Record<string, number> = DEFAULT_GOAL_TYPE_XP): number {
  return table[type] ?? 0;
}

export const XP_MILESTONES = [25, 50, 75, 100] as const;
export type XpMilestone = (typeof XP_MILESTONES)[number];

/**
 * Reparte la XP total en los 4 hitos (25/50/75/100) de forma que la suma
 * cuadre exacta. Los últimos tramos se llevan el sobrante del reparto entero.
 * Ej.: 50 XP -> 12 / 12 / 13 / 13.
 */
export function splitMilestoneAmounts(totalXp: number): Record<XpMilestone, number> {
  const base = Math.floor(totalXp / 4);
  const remainder = totalXp - base * 4;
  const amounts = {} as Record<XpMilestone, number>;
  XP_MILESTONES.forEach((milestone, index) => {
    const extra = index >= XP_MILESTONES.length - remainder ? 1 : 0;
    amounts[milestone] = base + extra;
  });
  return amounts;
}

/** Hitos que corresponde pagar ahora: los que newPercent alcanza y no estaban ya pagados. */
export function newlyReachedMilestones(paid: number[], newPercent: number): XpMilestone[] {
  return XP_MILESTONES.filter((m) => newPercent >= m && !paid.includes(m));
}

export interface RankTier {
  code: string;
  minXp: number;
  minDistinctProjects: number;
}

/**
 * 11 rangos por CICLO, umbrales suavizados para permitir prestigiar. Calibrados para que NO
 * se suban con 1-2 objetivos sueltos pero sí haya un primer ascenso rápido (días/semanas) que
 * enganche: con los valores de XP por defecto, un usuario activo en varias fuentes gana
 * ~1500-1800 XP/año en un área, así que un ciclo completo (0 a RANK_11 = 3000 XP) tarda
 * ~1,5-2 años en ritmo moderado. El requisito de diversidad de proyecto empieza en el rango 6.
 */
export const DEFAULT_RANK_TIERS: RankTier[] = [
  { code: 'RANK_01', minXp: 0, minDistinctProjects: 0 },
  { code: 'RANK_02', minXp: 50, minDistinctProjects: 0 },
  { code: 'RANK_03', minXp: 130, minDistinctProjects: 0 },
  { code: 'RANK_04', minXp: 260, minDistinctProjects: 0 },
  { code: 'RANK_05', minXp: 450, minDistinctProjects: 0 },
  { code: 'RANK_06', minXp: 700, minDistinctProjects: 2 },
  { code: 'RANK_07', minXp: 1000, minDistinctProjects: 2 },
  { code: 'RANK_08', minXp: 1400, minDistinctProjects: 2 },
  { code: 'RANK_09', minXp: 1900, minDistinctProjects: 3 },
  { code: 'RANK_10', minXp: 2450, minDistinctProjects: 3 },
  { code: 'RANK_11', minXp: 3000, minDistinctProjects: 3 },
];

export interface RankResult {
  rankCode: string;
  /** Nº de veces que se ha completado el ciclo completo (0 = primera vuelta, sin prestigiar aún). */
  prestigeCount: number;
  /** XP dentro del ciclo actual (no la XP total acumulada de por vida). */
  xpInCycle: number;
  nextRankCode: string | null;
  /** XP (dentro del ciclo) que hace falta para nextRankCode. */
  nextRankAt: number | null;
  /** Código del rango que se alcanzaría por XP si se cumpliera la diversidad de proyecto requerida. */
  heldByDiversity: string | null;
}

/**
 * Rango de un Área según su XP total (de por vida) y el nº de proyectos distintos que aportaron XP.
 * Si hay XP suficiente para un rango pero no la diversidad exigida, el rango queda "retenido" —
 * y esto también bloquea el prestigio: no se puede completar un ciclo (ni empezar el siguiente)
 * sin cumplir primero la diversidad del rango máximo, por mucha XP que se acumule.
 * Una vez cumplida esa diversidad (es acumulativa, no se "pierde"), los ciclos siguientes
 * avanzan solo por ritmo de XP, sin volver a pedir diversidad.
 */
export function rankForArea(totalXp: number, distinctProjects: number, tiers: RankTier[] = DEFAULT_RANK_TIERS): RankResult {
  const topTier = tiers[tiers.length - 1];
  const cycleXp = topTier.minXp;
  const meetsTopDiversity = distinctProjects >= topTier.minDistinctProjects;

  // floor((totalXp-1)/cycleXp), no floor(totalXp/cycleXp): llegar EXACTO al tope del ciclo (totalXp === cycleXp)
  // debe leerse como "acabas de alcanzar el rango máximo", no como "ya prestigiaste y estás en RANK_01".
  const prestigeCount = meetsTopDiversity && totalXp > 0 ? Math.floor((totalXp - 1) / cycleXp) : 0;
  const xpInCycle = meetsTopDiversity ? totalXp - prestigeCount * cycleXp : totalXp;

  let current = tiers[0];
  let next: RankTier | null = tiers[1] ?? null;
  let heldByDiversity: string | null = null;

  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i];
    if (xpInCycle < tier.minXp) break; // no llega ni por XP: el resto de tramos no aplica

    if (distinctProjects >= tier.minDistinctProjects) {
      current = tier;
      next = tiers[i + 1] ?? null;
    } else {
      heldByDiversity = tier.code; // primer tramo alcanzable por XP pero bloqueado por diversidad
      break;
    }
  }

  return {
    rankCode: current.code,
    prestigeCount,
    xpInCycle,
    nextRankCode: heldByDiversity ?? next?.code ?? null,
    nextRankAt: heldByDiversity ? (tiers.find((t) => t.code === heldByDiversity)?.minXp ?? null) : (next?.minXp ?? null),
    heldByDiversity,
  };
}

/** 4 packs temáticos seleccionables por Área — mismo código de rango, distinto nombre mostrado. */
export const RANK_PACKS: Record<string, Record<string, string>> = {
  expedition: {
    RANK_01: 'Base', RANK_02: 'Sendero', RANK_03: 'Campamento I', RANK_04: 'Campamento II', RANK_05: 'Campamento III',
    RANK_06: 'Arista', RANK_07: 'Glaciar', RANK_08: 'Cara Norte', RANK_09: 'Antecima', RANK_10: 'Cumbre', RANK_11: 'Corona',
  },
  military: {
    RANK_01: 'Recluta', RANK_02: 'Soldado', RANK_03: 'Cabo', RANK_04: 'Sargento', RANK_05: 'Sargento Primero',
    RANK_06: 'Subteniente', RANK_07: 'Teniente', RANK_08: 'Capitán', RANK_09: 'Comandante', RANK_10: 'Coronel', RANK_11: 'General',
  },
  nautical: {
    RANK_01: 'Grumete', RANK_02: 'Marinero', RANK_03: 'Timonel I', RANK_04: 'Timonel II', RANK_05: 'Timonel III',
    RANK_06: 'Oficial de Puente', RANK_07: 'Primer Oficial', RANK_08: 'Capitán de Corbeta', RANK_09: 'Capitán de Fragata', RANK_10: 'Capitán de Navío', RANK_11: 'Almirante',
  },
  corporate: {
    RANK_01: 'Becario', RANK_02: 'Junior', RANK_03: 'Analista', RANK_04: 'Senior', RANK_05: 'Especialista',
    RANK_06: 'Coordinador', RANK_07: 'Jefe de Equipo', RANK_08: 'Gerente', RANK_09: 'Director', RANK_10: 'Vicepresidente', RANK_11: 'Director General',
  },
};

export const RANK_PACK_CODES = Object.keys(RANK_PACKS);
