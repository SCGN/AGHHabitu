/**
 * Contenido del manual de la API de Habitu. Vive SOLO en el servidor: el cliente lo pide a
 * GET /organizations/:orgSlug/api-manual, que únicamente sirve el propietario de la organización.
 * Sin secretos: todo lo sensible son marcadores (<...>). Las capacidades de cada ruta no se escriben aquí: se leen de la política real.
 */

export interface ManualSection {
  id: string;
  title: string;
  paragraphs?: string[];
  steps?: string[];
  table?: { headers: string[]; rows: string[][] };
  code?: { label: string; language: string; content: string }[];
}

export interface EndpointDoc {
  group: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Ruta relativa a /api/v1/organizations/:orgSlug, o ruta completa si `root` es true. */
  path: string;
  root?: boolean;
  auth: 'token' | 'firma-v2' | 'ninguna';
  summary: string;
  ownerOnly?: boolean;
  query?: string[];
  body?: unknown;
  response: unknown;
  notes?: string[];
}

const AREA = '6f1c2c1e-0000-4000-8000-0000000000a1';
const GOAL = '6f1c2c1e-0000-4000-8000-0000000000b1';
const PROJECT = '6f1c2c1e-0000-4000-8000-0000000000c1';
const USER = 'u-1234';
const ORG = 'org-1234';
const STAMP = '2026-11-02T10:00:00.000Z';

const areaRow = { Id: AREA, OrgId: ORG, CreatedById: USER, Name: 'Salud', Icon: null, Color: '#6C5CE7', Purpose: 'Cuidar el cuerpo', Weight: 1, RankPack: 'expedition', CreatedAt: STAMP, UpdatedAt: STAMP, DeletedAt: null };
const krRow = { Id: 'kr-1', GoalId: GOAL, Title: 'Kilómetros corridos', Unit: 'km', TargetValue: 100, CurrentValue: 20, IsDone: false, Position: 1 };
const goalRow = { Id: GOAL, OrgId: ORG, AreaId: AREA, ProjectId: null, Title: 'Correr 10k', Description: null, Type: 'anual', Status: 'activo', Progress: 20, ProgressMode: 'manual', PointsTarget: null, Priority: 'medium', Color: null, StartDate: null, EndDate: null, KeyResults: [krRow], PointsEarned: 0, XpEarned: 0, XpTotal: 100 };
const habitRow = { Id: 'h-1', OrgId: ORG, UserId: USER, AreaId: AREA, Title: 'Correr', Icon: null, Color: '#6C5CE7', Frequency: 'daily', TargetPerWeek: 7, IsArchived: false, Checkins: [{ Id: 'c-1', Date: '2026-11-01T00:00:00.000Z' }] };
const journalRow = { Id: 'j-1', OrgId: ORG, UserId: USER, AreaId: AREA, GoalId: null, Content: 'Hoy salí a correr', CreatedAt: STAMP };
const winRow = { Id: 'w-1', OrgId: ORG, UserId: USER, CardTitle: 'Primera carrera', AreaId: AREA, GoalId: null, ReflectionNote: null, CompletedAt: STAMP };
const actionRow = { Id: 'wa-1', AreaId: AREA, Title: 'Entrenar', IsCompleted: false, Position: 1024, WeekNumber: 45, Year: 2026, ProjectId: null, ParentCardId: null };
const ok = { success: true };
const page = (key: string, row: unknown) => ({ [key]: [row], total: 1, page: 1, limit: 20 });
const noEnvelope = 'Esta ruta no envuelve la respuesta en `success`/`data`.';

export const ENDPOINTS: EndpointDoc[] = [
  { group: 'Sistema', method: 'GET', path: '/health', root: true, auth: 'ninguna', summary: 'Comprobación de vida (sin autenticación).', response: { status: 'ok', app: 'AGHHabitu', key: 'gradualhq-habitu' } },
  { group: 'Sistema', method: 'GET', path: '/health/ready', root: true, auth: 'ninguna', summary: 'Salud profunda: consulta la base de datos. 200 si responde, 503 si no (la usa AGHFailover como HealthUrl).', response: { status: 'ok', app: 'AGHHabitu', key: 'gradualhq-habitu', database: 'connected' } },
  { group: 'Sistema', method: 'GET', path: '/api/v1/admin/failover-status', root: true, auth: 'token', summary: 'Qué servidor de aplicación y de base de datos usa AGHFailover ahora mismo. Solo el owner de la app.', response: { data: { enabled: true, node: { name: 'NAS', appKey: 'gradualhq-habitu' }, connected: { host: '10.0.0.5', port: 5434, database: 'agh_habitu', readOnly: false } } } },
  { group: 'Sistema', method: 'GET', path: '/api/health', root: true, auth: 'ninguna', summary: 'Comprobación de vida con estado de la base de datos propia.', response: { status: 'UP', database: 'CONNECTED', timestamp: STAMP } },

  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/register', root: true, auth: 'ninguna', summary: 'Alta de usuario: crea su cuenta propia (administrador y titular) y envía el correo de confirmación. Responde igual exista o no el correo. (Pública, 10 por minuto y IP).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/verify-email', root: true, auth: 'ninguna', summary: 'Confirma el correo con el token del mensaje (un solo uso, 24 h). (Pública).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/login', root: true, auth: 'ninguna', summary: 'Inicio de sesión: token de acceso (15 min) y cookie HttpOnly de refresh. Si hay segundo factor devuelve un desafío. (Pública, 10 por minuto y IP).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/login/mfa', root: true, auth: 'ninguna', summary: 'Completa el inicio de sesión con el código TOTP o de recuperación. (Pública).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/google/config', root: true, auth: 'ninguna', summary: 'Indica si el acceso con Google está configurado y su identificador público de cliente. (Pública).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/google', root: true, auth: 'ninguna', summary: 'Acceso con Google (código OAuth del flujo popup). Se vincula por el sub de Google y solo con correo confirmado. (Pública, 10 por minuto y IP).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/host-handoff', root: true, auth: 'ninguna', summary: 'Traspaso de sesión desde GradualHQ: canjea el código de un solo uso (60 s) que el host entregó al navegador, vincula o crea la cuenta con los ids del host y abre sesión en la organización indicada. (Pública, 20 por minuto y IP).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/refresh', root: true, auth: 'ninguna', summary: 'Renueva la sesión con la cookie de refresh (rotada en cada uso; reutilizar una rotada revoca la familia). (Cookie de refresh).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/switch-account', root: true, auth: 'ninguna', summary: 'Cambia la cuenta activa (solo una de la que se es miembro) y devuelve un token para ella. (Cookie de refresh).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/logout', root: true, auth: 'ninguna', summary: 'Cierra la sesión y borra la cookie. (Cookie de refresh).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/forgot-password', root: true, auth: 'ninguna', summary: 'Envía el enlace de recuperación. Responde igual exista o no el correo. (Pública).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/reset-password', root: true, auth: 'ninguna', summary: 'Cambia la contraseña con el token del correo y cierra todas las sesiones. (Pública).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/change-password', root: true, auth: 'token', summary: 'Cambia la contraseña conociendo la actual y cierra las demás sesiones. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/me', root: true, auth: 'token', summary: 'Perfil del usuario y sus cuentas. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/preferences', root: true, auth: 'token', summary: 'Preferencias de apariencia (idioma, tema, tamaño y posición del menú). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'PUT', path: '/api/v1/auth/preferences', root: true, auth: 'token', summary: 'Guarda las preferencias (parcial, listas cerradas). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'PATCH', path: '/api/v1/auth/profile', root: true, auth: 'token', summary: 'Cambia el nombre visible. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/mfa', root: true, auth: 'token', summary: 'Estado de la verificación en dos pasos. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/mfa/setup', root: true, auth: 'token', summary: 'Inicia el alta del segundo factor (pide la contraseña). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/mfa/enable', root: true, auth: 'token', summary: 'Activa el segundo factor con un código y devuelve los códigos de recuperación. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/mfa/disable', root: true, auth: 'token', summary: 'Desactiva el segundo factor (contraseña y código). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/mfa/recovery-codes', root: true, auth: 'token', summary: 'Regenera los códigos de recuperación (contraseña y código). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/activity', root: true, auth: 'token', summary: 'Actividad reciente de la cuenta de identidad (sin IP). (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/auth/export', root: true, auth: 'token', summary: 'Exportación de los datos personales en JSON, sin secretos. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/delete-account', root: true, auth: 'token', summary: 'Baja en dos fases: recuperable 14 días iniciando sesión; después borrado definitivo. (Token de acceso y contraseña).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/auth/invitations/accept', root: true, auth: 'token', summary: 'Acepta una invitación: siempre como observador y solo con el correo invitado. (Token de acceso).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/accounts/:accountId/leave', root: true, auth: 'token', summary: 'Salir de una cuenta ajena. (Miembro de la cuenta).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/accounts/:accountId/members', root: true, auth: 'token', summary: 'Miembros de la cuenta. (Miembro de la cuenta).', response: ok },
  { group: 'Identidad', method: 'PATCH', path: '/api/v1/accounts/:accountId', root: true, auth: 'token', summary: 'Renombra la cuenta. (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'PUT', path: '/api/v1/accounts/:accountId/members/:userId', root: true, auth: 'token', summary: 'Cambia el rol de un miembro (exige contraseña; el titular y el último administrador son intocables). (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'DELETE', path: '/api/v1/accounts/:accountId/members/:userId', root: true, auth: 'token', summary: 'Expulsa a un miembro (exige contraseña). (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/api/v1/accounts/:accountId/invitations', root: true, auth: 'token', summary: 'Invitaciones pendientes. (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'POST', path: '/api/v1/accounts/:accountId/invitations', root: true, auth: 'token', summary: 'Invita por correo (siempre como observador). (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'DELETE', path: '/api/v1/accounts/:accountId/invitations/:invitationId', root: true, auth: 'token', summary: 'Revoca una invitación. (Administrador de la cuenta).', response: ok },
  { group: 'Identidad', method: 'GET', path: '/.well-known/jwks.json', root: true, auth: 'ninguna', summary: 'Claves públicas (RS256) con las que se verifican los tokens de acceso.', response: { keys: [] } },
  { group: 'Proyectos', method: 'GET', path: '/projects', auth: 'token', summary: 'Proyectos de la organización que el usuario puede ver (copia local sincronizada con GradualHQ), para vincularlos a un área.', response: { success: true, data: [{ Id: PROJECT, Name: 'Web', Slug: 'web', Color: '#00B894', Icon: null }] } },
  { group: 'Áreas', method: 'GET', path: '/areas', auth: 'token', summary: 'Lista las áreas de vida visibles para el usuario, con sus proyectos.', response: { success: true, data: [{ ...areaRow, Projects: [], _count: { Projects: 0 } }] } },
  { group: 'Áreas', method: 'POST', path: '/areas', auth: 'token', summary: 'Crea un área de vida. Quien la crea queda como su dueño.', body: { name: 'Salud', color: '#6C5CE7', purpose: 'Cuidar el cuerpo', weight: 1, rankPack: 'expedition' }, response: { success: true, data: areaRow }, notes: ['`rankPack`: expedition, military, nautical o corporate. `weight`: entre 0.1 y 5.'] },
  { group: 'Áreas', method: 'GET', path: '/areas/:areaId', auth: 'token', summary: 'Detalle de un área con sus proyectos visibles.', response: { success: true, data: { ...areaRow, Projects: [] } } },
  { group: 'Áreas', method: 'PUT', path: '/areas/:areaId', auth: 'token', summary: 'Modifica un área. Solo su creador, un administrador de la organización o quien tenga una regla `edit` explícita.', body: { name: 'Salud y deporte' }, response: { success: true, data: { ...areaRow, Name: 'Salud y deporte' } } },
  { group: 'Áreas', method: 'DELETE', path: '/areas/:areaId', auth: 'token', summary: 'Elimina (borrado lógico) un área y libera sus proyectos. Mismas reglas de autoría que PUT.', response: ok },
  { group: 'Áreas', method: 'POST', path: '/areas/:areaId/projects', auth: 'token', summary: 'Vincula un proyecto al área (un proyecto solo está en un área: asignarlo a otra lo mueve). Exige acción `edit` sobre el proyecto.', body: { projectId: PROJECT }, response: { success: true, data: { ProjectId: PROJECT, AreaId: AREA } } },
  { group: 'Áreas', method: 'DELETE', path: '/areas/:areaId/projects/:projectId', auth: 'token', summary: 'Desvincula un proyecto del área.', response: { success: true, data: { ProjectId: PROJECT, AreaId: null } } },
  { group: 'Áreas', method: 'GET', path: '/areas/:areaId/xp', auth: 'token', summary: 'Resumen de experiencia (XP) y rango del área.', response: { success: true, data: { totalXp: 40, xpInCycle: 40, prestigeCount: 0, distinctProjects: 1, byProject: [], rankName: 'Explorador', nextRankName: 'Guía', nextRankAt: 130, heldByDiversityName: null, isDormant: false } } },
  { group: 'Áreas', method: 'GET', path: '/areas/:areaId/rank-history', auth: 'token', summary: 'Historial de rangos alcanzados por el área.', response: { success: true, data: [{ rankCode: 'R1', prestigeCount: 0, rankName: 'Explorador', reachedAt: STAMP }] } },
  { group: 'Áreas', method: 'GET', path: '/areas/:areaId/snapshots', auth: 'token', summary: 'Instantáneas semanales del área (progreso, salud, logros).', response: { success: true, data: [{ Id: 's-1', AreaId: AREA, WeekKey: '2026-W45', ProgressPct: 15, Health: 'active', WinsCount: 3 }] } },
  { group: 'Áreas', method: 'POST', path: '/areas/snapshots/generate', auth: 'token', summary: 'Genera las instantáneas de la semana en curso para toda la organización.', response: ok },

  { group: 'Objetivos', method: 'GET', path: '/goals', auth: 'token', summary: 'Lista objetivos visibles (paginado).', query: ['areaId', 'projectId', 'tipo=anual|trimestral_90d', 'status', 'priority=low|medium|high|urgent', 'page', 'limit (máx. 100)'], response: { success: true, data: page('goals', goalRow) } },
  { group: 'Objetivos', method: 'GET', path: '/goals/:id', auth: 'token', summary: 'Detalle de un objetivo con resultados clave, puntos y XP.', response: { success: true, data: goalRow } },
  { group: 'Objetivos', method: 'POST', path: '/goals', auth: 'token', summary: 'Crea un objetivo en un área que puedas gestionar. Si lleva `projectId` exige la acción `create` en ese proyecto.', body: { title: 'Correr 10k', type: 'anual', areaId: AREA, priority: 'medium', startDate: '2026-01-01', endDate: '2026-12-31' }, response: { success: true, data: goalRow }, notes: ['`type`: anual, trimestral_90d o semanal. `progressMode: "automatic"` exige `pointsTarget`.', 'Las fechas deben ser válidas (ISO 8601 o AAAA-MM-DD); si no, 400.'] },
  { group: 'Objetivos', method: 'PATCH', path: '/goals/:id', auth: 'token', summary: 'Modifica un objetivo (acción `edit` si tiene proyecto). Marcarlo `completado` crea un logro y cobra XP.', body: { progress: 50, status: 'activo' }, response: { success: true, data: { ...goalRow, Progress: 50 } } },
  { group: 'Objetivos', method: 'DELETE', path: '/goals/:id', auth: 'token', summary: 'Elimina un objetivo (acción `delete` si tiene proyecto) y avisa a Kanban.', response: ok },
  { group: 'Objetivos', method: 'POST', path: '/goals/:id/key-results', auth: 'token', summary: 'Añade un resultado clave.', body: { title: 'Kilómetros corridos', unit: 'km', targetValue: 100 }, response: { success: true, data: krRow } },
  { group: 'Objetivos', method: 'PATCH', path: '/goals/:id/key-results/:krId', auth: 'token', summary: 'Actualiza un resultado clave.', body: { currentValue: 35, isDone: false }, response: { success: true, data: { ...krRow, CurrentValue: 35 } } },
  { group: 'Objetivos', method: 'DELETE', path: '/goals/:id/key-results/:krId', auth: 'token', summary: 'Elimina un resultado clave.', response: ok },

  { group: 'Hábitos', method: 'GET', path: '/habits', auth: 'token', summary: 'Tus hábitos con los check-ins de los últimos 90 días. Son personales: nadie más los ve.', query: ['areaId'], response: { success: true, data: [habitRow] } },
  { group: 'Hábitos', method: 'POST', path: '/habits', auth: 'token', summary: 'Crea un hábito propio en un área visible.', body: { areaId: AREA, title: 'Correr', frequency: 'daily', targetPerWeek: 7 }, response: { success: true, data: habitRow } },
  { group: 'Hábitos', method: 'PATCH', path: '/habits/:habitId', auth: 'token', summary: 'Modifica o archiva un hábito propio.', body: { isArchived: true }, response: { success: true, data: { ...habitRow, IsArchived: true } } },
  { group: 'Hábitos', method: 'DELETE', path: '/habits/:habitId', auth: 'token', summary: 'Elimina un hábito propio.', response: ok },
  { group: 'Hábitos', method: 'POST', path: '/habits/:habitId/checkins', auth: 'token', summary: 'Marca o desmarca (alterna) el check-in de un día y acredita o revoca XP.', body: { date: '2026-11-02' }, response: { success: true, data: habitRow } },

  { group: 'Diario', method: 'GET', path: '/journal', auth: 'token', summary: 'Tus entradas de diario (personales, paginadas).', query: ['areaId', 'goalId', 'page', 'limit (máx. 200)'], response: { success: true, data: page('entries', journalRow) } },
  { group: 'Diario', method: 'POST', path: '/journal', auth: 'token', summary: 'Crea una entrada de diario propia (máx. 5000 caracteres).', body: { content: 'Hoy salí a correr', areaId: AREA }, response: { success: true, data: journalRow } },
  { group: 'Diario', method: 'PATCH', path: '/journal/:id', auth: 'token', summary: 'Edita una entrada propia.', body: { content: 'Texto corregido' }, response: { success: true, data: { ...journalRow, Content: 'Texto corregido' } } },
  { group: 'Diario', method: 'DELETE', path: '/journal/:id', auth: 'token', summary: 'Elimina (borrado lógico) una entrada propia.', response: ok },

  { group: 'Logros', method: 'GET', path: '/wins', auth: 'token', summary: 'Logros propios y automáticos (los que llegan de Kanban) de las áreas visibles.', query: ['areaId', 'page', 'limit (máx. 500)'], response: { success: true, data: page('wins', winRow) } },
  { group: 'Logros', method: 'POST', path: '/wins', auth: 'token', summary: 'Registra un logro propio.', body: { cardTitle: 'Primera carrera', areaId: AREA }, response: { success: true, data: winRow } },
  { group: 'Logros', method: 'PUT', path: '/wins/:winId', auth: 'token', summary: 'Edita la nota o el área de un logro propio.', body: { reflectionNote: 'Me costó pero lo logré' }, response: { success: true, data: { ...winRow, ReflectionNote: 'Me costó pero lo logré' } } },
  { group: 'Logros', method: 'DELETE', path: '/wins/:winId', auth: 'token', summary: 'Elimina un logro propio (si completó un objetivo, lo reactiva).', response: ok },

  { group: 'Semana', method: 'GET', path: '/weekly-actions', auth: 'token', summary: 'Acciones semanales de una semana ISO.', query: ['weekNumber (1-53, obligatorio)', 'year (obligatorio)', 'areaId'], response: { success: true, data: [actionRow] } },
  { group: 'Semana', method: 'POST', path: '/weekly-actions', auth: 'token', summary: 'Crea una acción semanal (opcionalmente enlazada a una tarjeta de Kanban).', body: { areaId: AREA, title: 'Entrenar', weekNumber: 45, year: 2026 }, response: { success: true, data: actionRow } },
  { group: 'Semana', method: 'PUT', path: '/weekly-actions/:actionId', auth: 'token', summary: 'Edita o completa una acción; si está enlazada a una tarjeta se sincroniza con Kanban. Completar una acción de proyecto exige la acción `execute`.', body: { isCompleted: true }, response: { success: true, data: { ...actionRow, IsCompleted: true } } },
  { group: 'Semana', method: 'DELETE', path: '/weekly-actions/:actionId', auth: 'token', summary: 'Elimina una acción semanal.', response: ok },
  { group: 'Semana', method: 'POST', path: '/weekly-actions/archive', auth: 'token', summary: 'Archiva todas las acciones de una semana de la organización.', body: { weekNumber: 44, year: 2026 }, response: { success: true, data: { archived: 3 } } },

  { group: 'XP y ranking', method: 'GET', path: '/rank-config', auth: 'token', summary: 'Configuración del sistema de XP de la organización.', response: { success: true, data: { Id: 'rc-1', OrgId: ORG, Enabled: true, XpHabitCheckin: 3, XpJournalEntry: 5 } } },
  { group: 'XP y ranking', method: 'PUT', path: '/rank-config', auth: 'token', summary: 'Activa o desactiva el sistema de XP (los valores de XP no son editables).', body: { enabled: true }, response: { success: true, data: { Id: 'rc-1', OrgId: ORG, Enabled: true } } },
  { group: 'XP y ranking', method: 'GET', path: '/xp/leaderboard', auth: 'token', summary: 'Ranking de XP por usuario de la organización.', response: { success: true, data: { enabled: true, entries: [{ userId: USER, userName: 'Ana', avatarUrl: null, totalXp: 120 }] } } },

  { group: 'Datos', method: 'GET', path: '/growth/export', auth: 'token', summary: 'Exporta tus datos: tus hábitos y diario y las áreas/objetivos que puedes ver. Un administrador recibe además las filas heredadas sin dueño.', response: { success: true, data: { exportedAt: STAMP, version: 1, areas: [], goals: [], wins: [], habits: [], journalEntries: [] } } },
  { group: 'Datos', method: 'GET', path: '/search', auth: 'token', summary: 'Búsqueda federada que usa GradualHQ: objetivos visibles y tus hábitos.', query: ['q (obligatorio, máx. 200)'], response: { hits: [{ app: 'gradualhq-habitu', type: 'goal', id: GOAL, title: 'Correr 10k' }] }, notes: [noEnvelope] },
  { group: 'Datos', method: 'GET', path: '/metrics/summary', auth: 'token', summary: 'Contadores para el panel de GradualHQ.', query: ['projectId'], response: { app: 'gradualhq-habitu', counters: { totalGoals: 4, completedGoals: 1, areas: 3, habits: 5 } }, notes: [noEnvelope] },
  { group: 'Datos', method: 'GET', path: '/trash', auth: 'token', summary: 'Papelera federada: Habitu no tiene elementos restaurables, siempre vacía.', response: { items: [] }, notes: [noEnvelope] },

  { group: 'Manual', method: 'GET', path: '/api-manual', auth: 'token', ownerOnly: true, summary: 'Este manual, en forma estructurada. Solo el propietario (owner) de la organización; cualquier otro rol recibe 403 `OWNER_REQUIRED`.', response: { success: true, data: { title: 'Manual de la API de AGHHabitu', sections: ['...'], endpoints: ['...'] } } },

  { group: 'Rutas internas', method: 'POST', path: '/api/v1/internal/goals/lookup', root: true, auth: 'firma-v2', summary: 'Kanban consulta (a través del host) los objetivos que enlaza a sus tarjetas. Solo acepta la firma v2 del host.', body: { orgId: ORG, goalIds: [GOAL] }, response: { goals: [{ id: GOAL, projectId: null, title: 'Correr 10k', color: null, status: 'activo', isDeleted: false }] } },
  { group: 'Rutas internas', method: 'POST', path: '/api/v1/internal/events', root: true, auth: 'firma-v2', summary: 'Entrada del bus de eventos del host (idempotente por `id`). Solo acepta la firma v2 del host.', body: { id: 'evt-0001', type: 'card.progress_changed', orgId: ORG, occurredAt: STAMP, payload: { cardId: 'card-1', goalId: GOAL, archivedCount: 2 } }, response: { status: 'processed' }, notes: ['Estados: `processed`, `duplicate` (ya procesado) o `ignored` (tipo sin manejador, HTTP 202).'] },
];

export const SECTIONS: ManualSection[] = [
  {
    id: 'que-es',
    title: '1. Qué es Habitu y para qué sirve su API',
    paragraphs: [
      'AGHHabitu es la aplicación de crecimiento personal de la plataforma GradualHQ: organiza la vida en áreas, con objetivos (OKR), hábitos con check-ins, diario, logros, acciones semanales y un sistema de experiencia (XP) y rangos.',
      'Habitu es una aplicación satélite: tiene su propia base de datos y su propio servidor. La identidad (usuarios, organizaciones, proyectos y roles) pertenece a GradualHQ, el «host». Habitu solo guarda copias mínimas (usuarios y proyectos) y se comunica con el host y con otras aplicaciones únicamente por HTTP.',
      'La API sirve para que otra aplicación anexa lea o cree áreas, objetivos, hábitos, diario, logros y acciones semanales en nombre de un usuario, con exactamente los mismos permisos que tendría ese usuario en la interfaz.',
    ],
  },
  {
    id: 'autenticacion',
    title: '2. Cómo autenticarse',
    paragraphs: [
      'Habitu no tiene login propio. Acepta un token de aplicación («app-token») que emite GradualHQ: un JWT firmado con RS256, con emisor `gradualhq` y audiencia `gradualhq-habitu`. Un token pedido para otra aplicación (por ejemplo Kanban) es rechazado.',
      'Habitu verifica la firma con las claves públicas del host, publicadas en `<HOST>/.well-known/jwks.json` (JWKS). No consulta ninguna base de datos para autenticar. Tú nunca necesitas esas claves: solo pides el token.',
      'El token vale 15 minutos. Al caducar, Habitu responde 401 con código `TOKEN_EXPIRED`: pide un token nuevo a GradualHQ y repite la petición. No existe «refresco» del token de app: se emite uno nuevo con tu sesión de GradualHQ.',
      'Claims que usa Habitu: `sub` (id del usuario), `email`, `org` y `orgSlug` (organización), `role` (rol en la organización: owner, admin, member…), `caps` (capacidades del usuario en Habitu), `aud`, `iss`, `iat`, `exp`. Un token sin `caps` no concede ninguna capacidad.',
    ],
    steps: [
      'Inicia sesión en GradualHQ: POST <HOST>/api/v1/auth/login con email y contraseña (guarda las cookies de sesión).',
      'Pide el token de app: POST <HOST>/api/v1/auth/app-token con {"appKey":"gradualhq-habitu","orgSlug":"<SLUG_ORG>"} y las cookies de la sesión.',
      'Lee `data.token` y `data.expiresAt` de la respuesta.',
      'Envía el token en cada petición a Habitu: cabecera `Authorization: Bearer <TOKEN>`.',
    ],
  },
  {
    id: 'url-cabeceras',
    title: '3. URL base y cabeceras',
    paragraphs: [
      'URL base de la API: `<URL_BASE>/api/v1` (en desarrollo, http://localhost:3003/api/v1). Todas las rutas de datos cuelgan de `/organizations/<SLUG_ORG>`; el slug de la URL debe coincidir con el del token, si no se responde 403.',
      'Las respuestas correctas son JSON `{"success": true, "data": ...}`; los errores, `{"success": false, "error": {...}}`. Las fechas viajan en ISO 8601 (UTC). Los campos de los datos guardados van en PascalCase (`Name`, `CreatedAt`) y los de entrada en camelCase (`name`, `areaId`).',
    ],
    table: {
      headers: ['Cabecera', 'Cuándo', 'Valor'],
      rows: [
        ['Authorization', 'Siempre (rutas con token)', 'Bearer <TOKEN>'],
        ['Content-Type', 'Peticiones con cuerpo', 'application/json'],
        ['x-gradualhq-app-id, -key-version, -timestamp, -nonce, -signature', 'Solo rutas /internal', 'Ver la sección 6'],
      ],
    },
  },
  {
    id: 'permisos',
    title: '4. Permisos: rol, capacidades y reglas extra',
    paragraphs: [
      'Cada ruta exige una capacidad del usuario en Habitu (campo «Capacidad» de cada ruta). Si falta, 403 `CAPABILITY_REQUIRED`. Además, el servidor aplica reglas por recurso que NO dependen del rol:',
      'Aislamiento por organización: un recurso de otra organización responde 404, igual que uno inexistente. Datos personales: el diario, los hábitos con sus check-ins y los logros propios solo los ve y modifica su dueño (ni siquiera un administrador). ACL del host: si el administrador ha puesto un nivel `none` sobre un proyecto, área u objetivo, el recurso es invisible (404). Autoría: editar o borrar un área u objetivo ajeno exige ser su creador, administrador, admin del proyecto o tener una regla `edit` explícita (403 `OWNERSHIP_REQUIRED`). Acciones de proyecto: si el recurso cuelga de un proyecto, también se exige la acción `create`, `edit`, `delete` o `execute` sobre él (403 `PROJECT_ACTION_REQUIRED`). Si el host de permisos no responde, se deniega con 503: nunca se concede por defecto.',
    ],
    table: {
      headers: ['Capacidad', 'Permite'],
      rows: [
        ['growth.view', 'Leer (todas las rutas GET)'],
        ['area.manage', 'Crear, editar y borrar áreas y vincular proyectos'],
        ['goal.manage', 'Crear, editar y borrar objetivos y resultados clave'],
        ['habit.manage', 'Hábitos y check-ins'],
        ['journal.write', 'Diario y acciones semanales'],
        ['win.create', 'Logros'],
        ['xp.configure', 'Activar o desactivar el sistema de XP'],
      ],
    },
  },
  {
    id: 'receta',
    title: '5. Receta: de cero a la primera llamada',
    steps: [
      'Pide a un administrador de GradualHQ un usuario que pertenezca a la organización y tenga acceso a Habitu.',
      'Define las variables: HOST=<URL_HOST>, BASE_URL=<URL_BASE>/api/v1, ORG_SLUG=<SLUG_ORG>.',
      'Inicia sesión y guarda las cookies: curl -c cookies.txt -X POST "$HOST/api/v1/auth/login" -H "Content-Type: application/json" -d \'{"email":"<EMAIL>","password":"<CONTRASEÑA>"}\'',
      'Pide el token: curl -b cookies.txt -X POST "$HOST/api/v1/auth/app-token" -H "Content-Type: application/json" -d \'{"appKey":"gradualhq-habitu","orgSlug":"<SLUG_ORG>"}\' y copia `data.token` en la variable TOKEN.',
      'Primera llamada: curl "$BASE_URL/organizations/$ORG_SLUG/areas" -H "Authorization: Bearer $TOKEN". Debe responder 200 con `{"success":true,"data":[...]}`.',
      'Crea tu primer dato con POST /areas y vuelve a listar. Si recibes 401, el token caducó o es de otra aplicación; si recibes 403, mira el código de error.',
    ],
  },
  {
    id: 'internas',
    title: '6. Rutas internas /internal: firma v2 y eventos',
    paragraphs: [
      'Las rutas bajo `/api/v1/internal` no son para usuarios ni aceptan tokens: son llamadas entre servicios. Solo las acepta si vienen firmadas por el host (`x-gradualhq-app-id: gradualhq`) con el secreto propio de Habitu. Una aplicación anexa NO firma directamente contra Habitu: llama al host (firmando con su propio secreto) y el host reenvía la petición a Habitu (relay) tras comprobar permisos. Esta sección explica el mecanismo para que sepas implementar el mismo esquema en tu servicio.',
      'Qué es un evento: un aviso `{id, type, orgId, occurredAt, payload}` que el host entrega a Habitu en POST /api/v1/internal/events («al menos una vez»). Habitu procesa cada `id` una sola vez; si el manejador falla libera el `id` y el host reintenta. Tipos que consume: card.progress_changed, card.updated, card.deleted, project.upserted, project.purged, user.updated. Tipos que publica: goal.upserted y goal.deleted.',
      'Seguridad de la firma: la cadena firmada incluye método, ruta (con la query ordenada) y hash SHA-256 del cuerpo, por lo que no se puede reutilizar para otra ruta o cuerpo; el `nonce` evita repeticiones y el `timestamp` admite una tolerancia de ±5 minutos.',
    ],
    steps: [
      'Obtén el secreto de la aplicación (marcador <SECRETO_APP>): lo deriva el host para cada app; nunca lo pongas en código ni en el repositorio.',
      'Serializa el cuerpo JSON UNA sola vez (cadena exacta que enviarás).',
      'Genera `timestamp` (milisegundos desde 1970 como texto) y `nonce` (UUID o texto de 16-64 caracteres A-Z a-z 0-9 -).',
      'Construye la cadena canónica uniendo con saltos de línea: "v2", appId, keyVersion, timestamp, nonce, MÉTODO en mayúsculas, ruta canónica (sin host) y sha256-hex del cuerpo.',
      'Calcula la firma: HMAC-SHA256 de esa cadena con el secreto, en hexadecimal.',
      'Envía las cabeceras x-gradualhq-app-id, x-gradualhq-key-version, x-gradualhq-timestamp, x-gradualhq-nonce, x-gradualhq-signature junto con Content-Type: application/json y el cuerpo exacto.',
    ],
    code: [
      {
        label: 'Firma v2 en Node.js',
        language: 'javascript',
        content: `import { createHash, createHmac, randomUUID } from 'node:crypto';

const secret = process.env.APP_SECRET; // <SECRETO_APP>
const body = JSON.stringify({ orgId: '<ID_ORG>', goalIds: ['<ID_OBJETIVO>'] });
const path = '/api/v1/internal/goals/lookup';
const timestamp = String(Date.now());
const nonce = randomUUID();
const bodyHash = createHash('sha256').update(body).digest('hex');
const canonical = ['v2', '<APP_ID>', 1, timestamp, nonce, 'POST', path, bodyHash].join('\\n');
const signature = createHmac('sha256', secret).update(canonical).digest('hex');
const headers = {
  'content-type': 'application/json',
  'x-gradualhq-app-id': '<APP_ID>',
  'x-gradualhq-key-version': '1',
  'x-gradualhq-timestamp': timestamp,
  'x-gradualhq-nonce': nonce,
  'x-gradualhq-signature': signature,
};`,
      },
    ],
  },
];

export const ERRORS: { status: number; code: string; meaning: string }[] = [
  { status: 400, code: 'VALIDATION_ERROR', meaning: 'El cuerpo o la query no cumplen el esquema. `error.details` lista cada campo (`field`, `message`).' },
  { status: 400, code: 'BAD_REQUEST', meaning: 'Solicitud incorrecta (p. ej. un objetivo padre que no es anual).' },
  { status: 401, code: 'UNAUTHORIZED', meaning: 'Falta la cabecera Authorization o no es Bearer.' },
  { status: 401, code: 'TOKEN_EXPIRED', meaning: 'El token caducó (vale 15 min). Pide uno nuevo a GradualHQ.' },
  { status: 401, code: 'TOKEN_WRONG_AUDIENCE', meaning: 'El token se emitió para otra aplicación: pídelo con appKey gradualhq-habitu.' },
  { status: 401, code: 'TOKEN_INVALID', meaning: 'Token mal formado, firma no válida o claims incompletos.' },
  { status: 401, code: 'INTERNAL_SIGNATURE_INVALID', meaning: 'Firma v2 inválida, app o versión de clave distintas, o fuera de tolerancia.' },
  { status: 401, code: 'INTERNAL_REPLAY', meaning: 'Nonce ya utilizado: genera uno nuevo en cada petición.' },
  { status: 403, code: 'NO_ORGANIZATION', meaning: 'El token no está asociado a ninguna organización.' },
  { status: 403, code: 'FORBIDDEN', meaning: 'El slug de la URL no coincide con la organización del token.' },
  { status: 403, code: 'CAPABILITY_REQUIRED', meaning: 'Tu rol en Habitu no incluye la capacidad que exige la ruta.' },
  { status: 403, code: 'OWNER_REQUIRED', meaning: 'Solo el propietario (owner) de la organización puede usar esta ruta.' },
  { status: 403, code: 'OWNERSHIP_REQUIRED', meaning: 'Solo el creador, un administrador o quien tenga una regla `edit` puede modificar este recurso.' },
  { status: 403, code: 'PROJECT_ACTION_REQUIRED', meaning: 'Falta la acción (create/edit/delete/execute) sobre el proyecto del recurso.' },
  { status: 404, code: 'NOT_FOUND', meaning: 'No existe, es de otra organización o no tienes visibilidad sobre él (se responde igual a propósito).' },
  { status: 409, code: 'CONFLICT', meaning: 'Conflicto con el estado actual del recurso.' },
  { status: 429, code: '(sin código fijo)', meaning: 'Demasiadas peticiones (límite por IP: 500 por minuto). Espera y reintenta.' },
  { status: 500, code: 'INTERNAL_SERVER_ERROR', meaning: 'Error inesperado del servidor; el detalle solo está en su registro.' },
  { status: 503, code: 'ACCESS_HOST_UNAVAILABLE', meaning: 'No se pudo consultar los permisos a GradualHQ: se deniega por seguridad. Reintenta más tarde.' },
];

export const GLOSSARY: { term: string; definition: string }[] = [
  { term: 'Host', definition: 'GradualHQ: la aplicación principal que gestiona usuarios, organizaciones, proyectos, roles y emite los tokens.' },
  { term: 'Satélite', definition: 'Aplicación con servidor y base de datos propios que se conecta al host solo por HTTP (Habitu, Kanban, Document).' },
  { term: 'Organización (org)', definition: 'Espacio de trabajo. Todo dato pertenece a una; se identifica en la URL por su slug.' },
  { term: 'Owner', definition: 'Propietario de la organización: el rol con control total y el único que ve este manual.' },
  { term: 'Token de app (app-token)', definition: 'JWT RS256 de 15 minutos emitido por el host para una app concreta (audiencia).' },
  { term: 'Audiencia (aud)', definition: 'La aplicación para la que sirve el token. Habitu exige gradualhq-habitu.' },
  { term: 'JWKS', definition: 'Conjunto de claves públicas del host con las que se verifica la firma del token.' },
  { term: 'Capacidad', definition: 'Permiso concreto dentro de una app (por ejemplo goal.manage). Los roles agrupan capacidades.' },
  { term: 'ACL', definition: 'Lista de permisos por usuario sobre un recurso (proyecto, área, objetivo) definida en el host.' },
  { term: 'Firma v2', definition: 'HMAC-SHA256 que identifica a la app emisora y cubre método, ruta, nonce y cuerpo en las llamadas entre servicios.' },
  { term: 'Nonce', definition: 'Valor de un solo uso que impide repetir una petición firmada.' },
  { term: 'Relay', definition: 'Reenvío firmado por el host de una llamada de una app a otra, tras comprobar permisos.' },
  { term: 'XP', definition: 'Puntos de experiencia que dan los hitos, hábitos y diario y que determinan el rango de un área.' },
  { term: 'OKR', definition: 'Objetivo con resultados clave medibles.' },
];
