import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  xpForGoalType,
  splitMilestoneAmounts,
  newlyReachedMilestones,
  rankForArea,
  DEFAULT_GOAL_TYPE_XP,
  DEFAULT_RANK_TIERS,
  RANK_PACKS,
} from './xp-rules';

describe('xpForGoalType — XP fijo por tipo de objetivo', () => {
  test('usa los valores por defecto', () => {
    assert.equal(xpForGoalType('semanal'), 10);
    assert.equal(xpForGoalType('trimestral_90d'), 40);
    assert.equal(xpForGoalType('anual'), 100);
  });

  test('tipo desconocido da 0 XP', () => {
    assert.equal(xpForGoalType('otro'), 0);
  });

  test('usa la tabla pasada, no la escribe a fuego', () => {
    const customTable = { semanal: 999 };
    assert.equal(xpForGoalType('semanal', customTable), 999);
    assert.equal(DEFAULT_GOAL_TYPE_XP.semanal, 10);
  });
});

describe('splitMilestoneAmounts — reparto con redondeo exacto', () => {
  test('50 XP se reparte 12/12/13/13 y suma exacto', () => {
    const amounts = splitMilestoneAmounts(50);
    assert.deepEqual(amounts, { 25: 12, 50: 12, 75: 13, 100: 13 });
    assert.equal(amounts[25] + amounts[50] + amounts[75] + amounts[100], 50);
  });

  test('20 XP (divisible entre 4) se reparte igual', () => {
    const amounts = splitMilestoneAmounts(20);
    assert.deepEqual(amounts, { 25: 5, 50: 5, 75: 5, 100: 5 });
  });

  test('100 XP se reparte igual (25 c/u)', () => {
    const amounts = splitMilestoneAmounts(100);
    assert.deepEqual(amounts, { 25: 25, 50: 25, 75: 25, 100: 25 });
  });

  test('cualquier XP total cuadra exacto', () => {
    for (let xp = 1; xp <= 200; xp++) {
      const amounts = splitMilestoneAmounts(xp);
      const sum = amounts[25] + amounts[50] + amounts[75] + amounts[100];
      assert.equal(sum, xp, `la suma para xp=${xp} debe ser exacta`);
    }
  });
});

describe('newlyReachedMilestones — un hito se cobra una sola vez', () => {
  test('progreso de 0 a 30% cobra solo el hito 25', () => {
    assert.deepEqual(newlyReachedMilestones([], 30), [25]);
  });

  test('progreso que salta directo a 80% cobra 25, 50 y 75 de golpe', () => {
    assert.deepEqual(newlyReachedMilestones([], 80), [25, 50, 75]);
  });

  test('un hito ya pagado no se vuelve a pagar aunque el progreso lo siga superando', () => {
    assert.deepEqual(newlyReachedMilestones([25], 60), [50]);
    assert.deepEqual(newlyReachedMilestones([25, 50], 60), []);
  });

  test('progreso que baja y vuelve a subir no repite el cobro ni lo retira', () => {
    const paidAt60 = newlyReachedMilestones([], 60); // [25, 50]
    const paidSoFar = [...paidAt60];
    const afterDrop = newlyReachedMilestones(paidSoFar, 30);
    assert.deepEqual(afterDrop, []);
    const afterRecover = newlyReachedMilestones(paidSoFar, 60);
    assert.deepEqual(afterRecover, []);
    const afterFurther = newlyReachedMilestones(paidSoFar, 80);
    assert.deepEqual(afterFurther, [75]);
  });

  test('objetivo sin tarjetas (0%) no cobra ningún hito', () => {
    assert.deepEqual(newlyReachedMilestones([], 0), []);
  });

  test('objetivo manual completado de golpe (100%) cobra los 4 hitos si ninguno estaba pagado', () => {
    assert.deepEqual(newlyReachedMilestones([], 100), [25, 50, 75, 100]);
  });
});

describe('rankForArea — rango por XP total del área con requisito de diversidad', () => {
  test('0 XP es RANK_01', () => {
    assert.equal(rankForArea(0, 0).rankCode, 'RANK_01');
  });

  test('umbral exacto sube de rango (sin requisito de diversidad)', () => {
    assert.equal(rankForArea(50, 0).rankCode, 'RANK_02');
    assert.equal(rankForArea(49, 0).rankCode, 'RANK_01');
  });

  test('nextRankAt indica cuánto falta (dentro del ciclo) para el siguiente rango', () => {
    assert.equal(rankForArea(0, 0).nextRankAt, 50);
  });

  test('2 objetivos anuales (200 XP con el valor por defecto) se quedan muy lejos del rango máximo', () => {
    const result = rankForArea(200, 0);
    assert.equal(result.rankCode, 'RANK_03');
    assert.ok(result.xpInCycle < 3000 / 2, 'sigue muy lejos del rango máximo del ciclo (3000)');
  });

  test('sin cumplir la diversidad del rango máximo, no hay prestigio aunque sobre XP', () => {
    const result = rankForArea(20000, 1);
    assert.equal(result.prestigeCount, 0);
    assert.equal(result.rankCode, 'RANK_05');
    assert.equal(result.heldByDiversity, 'RANK_06');
  });

  test('XP suficiente pero diversidad insuficiente retiene el rango', () => {
    const result = rankForArea(800, 1); // RANK_06 pide 700xp + 2 proyectos
    assert.equal(result.rankCode, 'RANK_05');
    assert.equal(result.heldByDiversity, 'RANK_06');
    assert.equal(result.nextRankCode, 'RANK_06');
  });

  test('cumplida la diversidad, el rango avanza con normalidad', () => {
    const result = rankForArea(800, 2);
    assert.equal(result.rankCode, 'RANK_06');
    assert.equal(result.heldByDiversity, null);
  });

  test('el requisito de 3 proyectos aplica desde RANK_09', () => {
    const result = rankForArea(1900, 2);
    assert.equal(result.rankCode, 'RANK_08');
    assert.equal(result.heldByDiversity, 'RANK_09');
  });

  test('completar el ciclo exacto (3000 XP, diversidad cumplida) da RANK_11 sin prestigiar aún', () => {
    const result = rankForArea(3000, 3);
    assert.equal(result.prestigeCount, 0);
    assert.equal(result.rankCode, 'RANK_11');
    assert.equal(result.nextRankCode, null);
  });

  test('superar el ciclo con diversidad cumplida prestigia y reinicia en RANK_01', () => {
    const result = rankForArea(3050, 3); // 3000 (1 ciclo) + 50 de vuelta
    assert.equal(result.prestigeCount, 1);
    assert.equal(result.xpInCycle, 50);
    assert.equal(result.rankCode, 'RANK_02');
  });

  test('varios ciclos completos acumulan prestigio correctamente', () => {
    const result = rankForArea(3000 * 3 + 130, 3); // 3 vueltas completas + RANK_03 de la 4ª
    assert.equal(result.prestigeCount, 3);
    assert.equal(result.rankCode, 'RANK_03');
  });

  test('en ciclos posteriores al primero no se vuelve a exigir diversidad (es acumulativa)', () => {
    const result = rankForArea(3000 + 700, 3); // ya cumplió diversidad una vez
    assert.equal(result.prestigeCount, 1);
    assert.equal(result.rankCode, 'RANK_06');
    assert.equal(result.heldByDiversity, null);
  });
});

describe('RANK_PACKS — los 4 packs cubren los 11 rangos', () => {
  test('cada pack tiene una etiqueta para cada RankTier definido', () => {
    for (const pack of Object.values(RANK_PACKS)) {
      for (const tier of DEFAULT_RANK_TIERS) {
        assert.ok(pack[tier.code], `falta ${tier.code} en el pack`);
      }
    }
  });
});
