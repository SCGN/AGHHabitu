import type { CapabilityPolicyOptions } from '@gradualhq/contracts/server';

const areas = 'area.manage';
const goals = 'goal.manage';
const habits = 'habit.manage';
const journal = 'journal.write';
const wins = 'win.create';

/** Qué capacidad del rol exige cada ruta de escritura (las lecturas exigen `growth.view`). */
export const habituCapabilityRules: CapabilityPolicyOptions['rules'] = {
  'POST /areas': areas,
  'PUT /areas/:areaId': areas,
  'DELETE /areas/:areaId': areas,
  'POST /areas/:areaId/projects': areas,
  'DELETE /areas/:areaId/projects/:projectId': areas,
  'POST /areas/snapshots/generate': areas,
  'PUT /rank-config': 'xp.configure',

  'POST /goals': goals,
  'PATCH /goals/:id': goals,
  'DELETE /goals/:id': goals,
  'POST /goals/:id/key-results': goals,
  'PATCH /goals/:id/key-results/:krId': goals,
  'DELETE /goals/:id/key-results/:krId': goals,

  'POST /habits': habits,
  'PATCH /habits/:habitId': habits,
  'DELETE /habits/:habitId': habits,
  'POST /habits/:habitId/checkins': habits,

  'POST /journal': journal,
  'PATCH /journal/:id': journal,
  'DELETE /journal/:id': journal,
  'POST /weekly-actions': journal,
  'PUT /weekly-actions/:actionId': journal,
  'DELETE /weekly-actions/:actionId': journal,
  'POST /weekly-actions/archive': journal,

  'POST /wins': wins,
  'PUT /wins/:winId': wins,
  'DELETE /wins/:winId': wins,
};
