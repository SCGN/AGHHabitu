import { Injectable, inject } from '@angular/core';
import { FailoverApi } from './failover-api';
import { HABITU_SESSION } from './session';

export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type GoalType = 'anual' | 'trimestral_90d' | 'semanal';
export type GoalStatus = 'activo' | 'completado' | 'archivado';

export interface AreaRef {
  Id: string;
  Name: string;
  Color: string;
  Icon: string | null;
}

export interface ProjectRef {
  Id: string;
  Name: string;
  Slug: string;
  Color: string | null;
  Icon: string | null;
}

export interface Area extends AreaRef {
  Purpose: string | null;
  Weight: number;
  RankPack: string;
  Projects: ProjectRef[];
}

export interface AreaXp {
  totalXp: number;
  xpInCycle: number;
  prestigeCount: number;
  distinctProjects: number;
  byProject: { projectId: string | null; projectName: string | null; projectColor: string | null; xp: number }[];
  rankName: string;
  nextRankName: string | null;
  nextRankAt: number | null;
  heldByDiversityName: string | null;
  isDormant: boolean;
}

export interface KeyResult {
  Id: string;
  Title: string;
  Unit: string | null;
  TargetValue: number;
  CurrentValue: number;
  IsDone: boolean;
}

export interface Goal {
  Id: string;
  Title: string;
  Description: string | null;
  Type: GoalType;
  AreaId: string;
  ProjectId: string | null;
  Progress: number;
  ProgressMode: 'manual' | 'automatic';
  PointsTarget: number | null;
  PointsEarned: number;
  XpEarned: number;
  XpTotal: number;
  Priority: Priority;
  Status: GoalStatus;
  Color: string | null;
  StartDate: string | null;
  EndDate: string | null;
  Area?: AreaRef;
  KeyResults: KeyResult[];
}

export interface GoalInput {
  title: string;
  type: GoalType;
  areaId: string;
  description?: string;
  projectId?: string | null;
  progressMode?: 'manual' | 'automatic';
  pointsTarget?: number | null;
  priority?: Priority;
  endDate?: string | null;
}

export interface Habit {
  Id: string;
  Title: string;
  Color: string;
  Icon: string | null;
  Frequency: 'daily' | 'weekly';
  TargetPerWeek: number;
  Area: AreaRef;
  Checkins: { Date: string }[];
}

export interface JournalEntry {
  Id: string;
  Content: string;
  AreaId: string | null;
  GoalId: string | null;
  CreatedAt: string;
}

export interface Win {
  Id: string;
  CardTitle: string;
  CompletedAt: string;
  ReflectionNote: string | null;
  Area?: AreaRef | null;
}

export interface WeeklyAction {
  Id: string;
  AreaId: string;
  Title: string;
  IsCompleted: boolean;
  WeekNumber: number;
  Year: number;
  ProjectName: string | null;
  Subtasks: { id: string; title: string; isCompleted: boolean; cardId?: string | null }[] | null;
  Area: AreaRef;
}

export interface Leaderboard {
  enabled: boolean;
  entries: { userId: string; userName: string; avatarUrl: string | null; totalXp: number }[];
}

/** Manual de la API (solo lo sirve el servidor al propietario de la organización). */
export interface ApiManual {
  title: string;
  summary: string;
  sections: { id: string; title: string; paragraphs?: string[]; steps?: string[]; table?: { headers: string[]; rows: string[][] }; code?: { label: string; language: string; content: string }[] }[];
  endpoints: {
    group: string;
    method: string;
    path: string;
    auth: 'token' | 'firma-v2' | 'ninguna';
    capability: string | null;
    ownerOnly: boolean;
    summary: string;
    query: string[];
    body: unknown;
    response: unknown;
    notes: string[];
    curl: string;
  }[];
  errors: { status: number; code: string; meaning: string }[];
  glossary: { term: string; definition: string }[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/**
 * API de AGHHabitu. Cada petición lleva el token acotado (aud = gradualhq-habitu) que entrega la sesión;
 * una respuesta 401 fuerza una renovación y se reintenta una vez.
 */
@Injectable()
export class HabituApi {
  private readonly session = inject(HABITU_SESSION);
  private readonly failover = inject(FailoverApi);

  /** Llamada a la organización activa: con AGHFailover pasa al siguiente backend candidato si el activo no responde. */
  private fetchOrganization(path: string, init: RequestInit): Promise<Response> {
    const url = (root: string) => `${root.replace(/\/+$/, '')}/organizations/${this.session.orgSlug}${path}`;
    return this.failover.enabled ? this.failover.fetch(url, init) : fetch(url(this.session.apiBaseUrl), init);
  }

  private async request(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const options: RequestInit = {
      ...init,
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers, authorization: `Bearer ${await this.session.getToken()}` },
    };
    const response = await this.fetchOrganization(path, options);
    if (response.status === 401 && retry) return this.request(path, init, false);
    return response;
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.request(path, init);
    const body = (await response.json().catch(() => null)) as { data?: T; error?: { message?: string; code?: string } } | null;
    if (!response.ok) throw new ApiError(body?.error?.message ?? `Error ${response.status}`, response.status, body?.error?.code);
    return body?.data as T;
  }

  private send = <T>(method: string, path: string, body?: unknown) => this.json<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

  // Áreas y proyectos
  listProjects = () => this.json<ProjectRef[]>('/projects');
  listAreas = () => this.json<Area[]>('/areas');
  getArea = (areaId: string) => this.json<Area>(`/areas/${areaId}`);
  createArea = (input: { name: string; color?: string; purpose?: string | null; icon?: string | null }) => this.send<Area>('POST', '/areas', input);
  updateArea = (areaId: string, patch: Partial<{ name: string; color: string; purpose: string | null; icon: string | null; weight: number; rankPack: string }>) =>
    this.send<Area>('PUT', `/areas/${areaId}`, patch);
  deleteArea = (areaId: string) => this.send<unknown>('DELETE', `/areas/${areaId}`);
  assignProject = (areaId: string, projectId: string) => this.send<unknown>('POST', `/areas/${areaId}/projects`, { projectId });
  unassignProject = (areaId: string, projectId: string) => this.send<unknown>('DELETE', `/areas/${areaId}/projects/${projectId}`);
  areaXp = (areaId: string) => this.json<AreaXp>(`/areas/${areaId}/xp`);

  // Objetivos
  listGoals = (query: { areaId?: string; status?: string } = {}) => {
    const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]);
    return this.json<{ goals: Goal[]; total: number }>(`/goals?limit=100&${params}`);
  };
  createGoal = (input: GoalInput) => this.send<Goal>('POST', '/goals', input);
  updateGoal = (goalId: string, patch: Partial<{ title: string; status: GoalStatus; progress: number; priority: Priority; description: string | null }>) =>
    this.send<Goal>('PATCH', `/goals/${goalId}`, patch);
  deleteGoal = (goalId: string) => this.send<unknown>('DELETE', `/goals/${goalId}`);
  addKeyResult = (goalId: string, input: { title: string; targetValue?: number; unit?: string | null }) => this.send<KeyResult>('POST', `/goals/${goalId}/key-results`, input);
  updateKeyResult = (goalId: string, krId: string, patch: Partial<{ currentValue: number; isDone: boolean; title: string }>) =>
    this.send<KeyResult>('PATCH', `/goals/${goalId}/key-results/${krId}`, patch);
  deleteKeyResult = (goalId: string, krId: string) => this.send<unknown>('DELETE', `/goals/${goalId}/key-results/${krId}`);

  // Hábitos, diario y logros
  listHabits = () => this.json<Habit[]>('/habits');
  createHabit = (input: { areaId: string; title: string; frequency?: 'daily' | 'weekly'; targetPerWeek?: number }) => this.send<Habit>('POST', '/habits', input);
  deleteHabit = (habitId: string) => this.send<unknown>('DELETE', `/habits/${habitId}`);
  toggleCheckin = (habitId: string, date: string) => this.send<Habit>('POST', `/habits/${habitId}/checkins`, { date });
  listJournal = () => this.json<{ entries: JournalEntry[]; total: number }>('/journal?limit=100');
  createJournal = (input: { content: string; areaId?: string | null }) => this.send<JournalEntry>('POST', '/journal', input);
  deleteJournal = (id: string) => this.send<unknown>('DELETE', `/journal/${id}`);
  listWins = () => this.json<{ wins: Win[]; total: number }>('/wins?limit=100');
  updateWin = (winId: string, patch: { reflectionNote: string | null }) => this.send<Win>('PUT', `/wins/${winId}`, patch);
  deleteWin = (winId: string) => this.send<unknown>('DELETE', `/wins/${winId}`);

  // Acciones semanales
  listWeeklyActions = (weekNumber: number, year: number) => this.json<WeeklyAction[]>(`/weekly-actions?weekNumber=${weekNumber}&year=${year}`);
  createWeeklyAction = (input: { areaId: string; title: string; weekNumber: number; year: number }) => this.send<WeeklyAction>('POST', '/weekly-actions', input);
  updateWeeklyAction = (id: string, patch: Partial<{ title: string; isCompleted: boolean }>) => this.send<WeeklyAction>('PUT', `/weekly-actions/${id}`, patch);
  deleteWeeklyAction = (id: string) => this.send<unknown>('DELETE', `/weekly-actions/${id}`);
  archiveWeek = (weekNumber: number, year: number) => this.send<{ archived: number }>('POST', '/weekly-actions/archive', { weekNumber, year });

  // Ajustes
  apiManual = () => this.json<ApiManual>('/api-manual');

  // XP
  leaderboard = () => this.json<Leaderboard>('/xp/leaderboard');
  rankConfig = () => this.json<{ Enabled: boolean }>('/rank-config');
  setXpEnabled = (enabled: boolean) => this.send<{ Enabled: boolean }>('PUT', '/rank-config', { enabled });
}
