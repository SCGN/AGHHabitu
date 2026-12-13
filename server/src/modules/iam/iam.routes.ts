import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { ServiceUnavailableError, UnauthorizedError } from '../../platform/errors';
import { LOCALES, MEMBER_ROLES, NAV_POSITIONS, THEMES, UI_SCALES, type AccountsService } from './accounts.service';
import type { GoogleAuthService } from './google-auth.service';
import type { HostHandoffService } from './host-handoff.service';
import { isMfaRequired, type IamService, type RequestContext, type SessionTokens } from './iam.service';
import type { MfaService } from './mfa.service';
import type { PrivacyService } from './privacy.service';
import type { AccessTokenSigner } from './tokens';

export const REFRESH_COOKIE = 'aghhabitu_refresh';
const COOKIE_PATH = '/api/v1/auth';
const CURRENT_TERMS_VERSION = '2026-11';

const email = z.string().trim().email().max(254);
const password = z.string().min(1).max(128);
const registerBody = z.object({
  email,
  password,
  displayName: z.string().trim().max(100).default(''),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Debes aceptar las condiciones' }) }),
});
/** El cliente pide el refresh también en el cuerpo (solo con «recordarme»): respaldo cuando el navegador no conserva la cookie (cookies de terceros bloqueadas, cambio de backend). */
const refreshInBody = z.boolean().default(false);
const refreshBody = z.object({ refreshToken: z.string().min(20).max(200).optional(), refreshInBody }).partial().default({});
const loginBody = z.object({ email, password, remember: z.boolean().default(true), refreshInBody });
const tokenBody = z.object({ token: z.string().min(20).max(200) });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(20).max(200), password });
const switchBody = z.object({ accountId: z.string().uuid() });
const preferencesBody = z
  .object({
    locale: z.enum(LOCALES).nullable(),
    theme: z.enum(THEMES).nullable(),
    uiScale: z.enum(UI_SCALES).nullable(),
    navPosition: z.enum(NAV_POSITIONS).nullable(),
  })
  .partial()
  .strict();
const profileBody = z.object({ displayName: z.string().trim().max(100) });
const accountParams = z.object({ accountId: z.string().uuid() });
const memberParams = accountParams.extend({ userId: z.string().uuid() });
const invitationParams = accountParams.extend({ invitationId: z.string().uuid() });
const handoffBody = z.object({ code: z.string().min(20).max(200), remember: z.boolean().default(true) });
const googleBody = z.object({ code: z.string().min(10).max(2000), nonce: z.string().max(200).optional(), remember: z.boolean().default(true), refreshInBody });
const reauthBody = z.object({ password });
const roleBody = reauthBody.extend({ role: z.enum(MEMBER_ROLES) });
const inviteBody = z.object({ email });
const renameBody = z.object({ name: z.string().trim().min(1).max(120) });
const mfaChallengeBody = z.object({ challenge: z.string().min(20).max(500), code: z.string().trim().min(6).max(20), refreshInBody });
const mfaCodeBody = z.object({ code: z.string().trim().min(6).max(20) });
const mfaPasswordBody = z.object({ password });
const mfaPasswordCodeBody = z.object({ password, code: z.string().trim().min(6).max(20) });
const changePasswordBody = z.object({ currentPassword: password, newPassword: password });

export interface IamRoutesOptions {
  service: IamService;
  accounts: AccountsService;
  mfa: MfaService;
  privacy: PrivacyService;
  signer: AccessTokenSigner;
  audience: string;
  secureCookies: boolean;
  /** Login con Google; sin él (no configurado) las rutas responden 503 GOOGLE_DISABLED. */
  google?: { clientId: string; service: GoogleAuthService };
  /** Traspaso de sesión desde GradualHQ; sin host configurado las rutas responden 503 HANDOFF_DISABLED. */
  hostHandoff?: HostHandoffService;
  /** Multiplica los límites por IP (los tests entran todos desde la misma). */
  rateLimitFactor?: number;
}

export async function iamRoutes(app: FastifyInstance, options: IamRoutesOptions): Promise<void> {
  const { service, signer, accounts, mfa, privacy } = options;
  /** Límite por IP: frena la fuerza bruta y el abuso del correo. */
  const strict = (max: number) => ({ config: { rateLimit: { max: max * (options.rateLimitFactor ?? 1), timeWindow: '1 minute' } } });
  const context = (request: FastifyRequest): RequestContext => ({ ip: request.ip, userAgent: request.headers['user-agent'] });

  function setRefreshCookie(reply: FastifyReply, session: SessionTokens): void {
    reply.setCookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      secure: options.secureCookies,
      sameSite: 'strict',
      path: COOKIE_PATH,
      ...(session.refreshMaxAgeMs !== null ? { maxAge: Math.floor(session.refreshMaxAgeMs / 1000) } : {}),
    });
  }
  /** El refresh viaja en el cuerpo solo si el cliente lo pidió y la sesión es «recordada»; por defecto solo va en la cookie HttpOnly. */
  const sessionBody = (session: SessionTokens, includeRefresh = false) => ({
    data: {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      activeAccountId: session.activeAccountId,
      user: session.user,
      ...(includeRefresh && session.refreshMaxAgeMs !== null ? { refreshToken: session.refreshToken } : {}),
    },
  });
  const refreshTokenOf = (request: FastifyRequest): string | undefined => request.cookies[REFRESH_COOKIE] ?? refreshBody.parse(request.body ?? {}).refreshToken;

  async function requireUserId(request: FastifyRequest): Promise<string> {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedError('Se requiere un token de autenticación');
    let userId: string;
    try {
      const { payload } = await jwtVerify(header.substring(7), signer.keys, { issuer: signer.issuer, audience: options.audience, algorithms: ['RS256'] });
      if (!payload.sub) throw new Error('sin sub');
      userId = payload.sub;
    } catch {
      throw new UnauthorizedError('Token inválido o caducado', 'TOKEN_INVALID');
    }
    await service.assertActive(userId);
    return userId;
  }

  app.post('/auth/register', strict(10), async (request, reply) => {
    const body = registerBody.parse(request.body);
    await service.register({ email: body.email, password: body.password, displayName: body.displayName, termsVersion: CURRENT_TERMS_VERSION }, context(request));
    return reply.status(202).send({ data: { message: 'Si el correo es válido, recibirás un mensaje para confirmar tu cuenta' } });
  });

  app.post('/auth/verify-email', strict(20), async (request) => {
    await service.verifyEmail(tokenBody.parse(request.body).token, context(request));
    return { data: { verified: true } };
  });

  app.post('/auth/login', strict(10), async (request, reply) => {
    const body = loginBody.parse(request.body);
    const result = await service.login(body, context(request));
    if (isMfaRequired(result)) return { data: { mfaRequired: true, challenge: result.challenge } };
    setRefreshCookie(reply, result);
    return sessionBody(result, body.refreshInBody);
  });

  app.get('/auth/google/config', async () => ({ data: { enabled: options.google !== undefined, clientId: options.google?.clientId ?? null } }));

  app.post('/auth/google', strict(10), async (request, reply) => {
    if (!options.google) throw new ServiceUnavailableError('El acceso con Google no está configurado', 'GOOGLE_DISABLED');
    const body = googleBody.parse(request.body);
    const session = await options.google.service.login(body, context(request));
    setRefreshCookie(reply, session);
    return sessionBody(session, body.refreshInBody);
  });

  app.post('/auth/host-handoff', strict(20), async (request, reply) => {
    if (!options.hostHandoff) throw new ServiceUnavailableError('Esta aplicación no está conectada a GradualHQ', 'HANDOFF_DISABLED');
    const body = handoffBody.parse(request.body);
    const { session, params, orgId } = await options.hostHandoff.login(body, context(request));
    setRefreshCookie(reply, session);
    return { data: { ...sessionBody(session).data, params, orgId } };
  });

  app.post('/auth/login/mfa', strict(10), async (request, reply) => {
    const body = mfaChallengeBody.parse(request.body);
    const session = await service.completeMfaLogin(body.challenge, body.code, context(request));
    setRefreshCookie(reply, session);
    return sessionBody(session, body.refreshInBody);
  });

  app.post('/auth/refresh', strict(60), async (request, reply) => {
    const token = refreshTokenOf(request);
    if (!token) throw new UnauthorizedError('Sin sesión', 'SESSION_INVALID');
    try {
      const session = await service.refresh(token, context(request));
      setRefreshCookie(reply, session);
      return sessionBody(session, refreshBody.parse(request.body ?? {}).refreshInBody);
    } catch (error) {
      if (error instanceof UnauthorizedError) reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
      throw error;
    }
  });

  app.post('/auth/switch-account', strict(60), async (request) => {
    const token = refreshTokenOf(request);
    if (!token) throw new UnauthorizedError('Sin sesión', 'SESSION_INVALID');
    return { data: await service.switchAccount(token, switchBody.parse(request.body).accountId) };
  });

  app.post('/auth/logout', strict(60), async (request, reply) => {
    await service.logout(refreshTokenOf(request), context(request));
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return reply.status(204).send();
  });

  app.post('/auth/forgot-password', strict(5), async (request, reply) => {
    await service.forgotPassword(forgotBody.parse(request.body).email, context(request));
    return reply.status(202).send({ data: { message: 'Si el correo existe, recibirás un mensaje con instrucciones' } });
  });

  app.post('/auth/reset-password', strict(10), async (request) => {
    const body = resetBody.parse(request.body);
    await service.resetPassword(body.token, body.password, context(request));
    return { data: { reset: true } };
  });

  app.get('/auth/me', async (request) => ({ data: await service.me(await requireUserId(request)) }));

  const protectedRoute = <T>(handler: (userId: string, request: FastifyRequest) => Promise<T>) => async (request: FastifyRequest) => ({ data: await handler(await requireUserId(request), request) });

  app.get('/auth/preferences', protectedRoute((userId) => accounts.getPreferences(userId)));
  app.put('/auth/preferences', protectedRoute((userId, request) => accounts.updatePreferences(userId, preferencesBody.parse(request.body))));
  app.patch('/auth/profile', protectedRoute(async (userId, request) => {
    await accounts.updateProfile(userId, profileBody.parse(request.body).displayName);
    return service.me(userId);
  }));
  app.get('/auth/mfa', protectedRoute((userId) => mfa.status(userId)));
  app.post('/auth/mfa/setup', strict(10), protectedRoute((userId, request) => mfa.beginSetup(userId, mfaPasswordBody.parse(request.body).password)));
  app.post('/auth/mfa/enable', strict(10), protectedRoute((userId, request) => mfa.enable(userId, mfaCodeBody.parse(request.body).code)));
  app.post('/auth/mfa/disable', strict(10), protectedRoute(async (userId, request) => {
    const body = mfaPasswordCodeBody.parse(request.body);
    await mfa.disable(userId, body.password, body.code);
    return { disabled: true };
  }));
  app.post('/auth/mfa/recovery-codes', strict(10), protectedRoute(async (userId, request) => {
    const body = mfaPasswordCodeBody.parse(request.body);
    return { recoveryCodes: await mfa.regenerateRecoveryCodes(userId, body.password, body.code) };
  }));
  app.get('/auth/activity', protectedRoute((userId) => privacy.activity(userId)));
  app.get('/auth/export', async (request, reply) => {
    const data = await privacy.exportData(await requireUserId(request));
    return reply.header('content-disposition', 'attachment; filename="aghhabitu-mis-datos.json"').type('application/json').send(JSON.stringify(data, null, 2));
  });
  app.post('/auth/delete-account', strict(5), async (request, reply) => {
    const result = await privacy.requestDeletion(await requireUserId(request), mfaPasswordBody.parse(request.body).password);
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return { data: result };
  });
  app.post('/accounts/:accountId/leave', protectedRoute(async (userId, request) => {
    await accounts.leaveAccount(accountParams.parse(request.params).accountId, userId);
    return { left: true };
  }));
  app.post('/auth/invitations/accept', protectedRoute((userId, request) => accounts.acceptInvitation(userId, tokenBody.parse(request.body).token)));

  app.get('/accounts/:accountId/members', protectedRoute((userId, request) => accounts.listMembers(accountParams.parse(request.params).accountId, userId)));
  app.patch('/accounts/:accountId', protectedRoute(async (userId, request) => {
    await accounts.renameAccount(accountParams.parse(request.params).accountId, userId, renameBody.parse(request.body).name);
    return { renamed: true };
  }));
  app.put('/accounts/:accountId/members/:userId', protectedRoute(async (userId, request) => {
    const params = memberParams.parse(request.params);
    const body = roleBody.parse(request.body);
    await accounts.changeRole(params.accountId, userId, params.userId, body.role, body.password);
    return { updated: true };
  }));
  app.delete('/accounts/:accountId/members/:userId', protectedRoute(async (userId, request) => {
    const params = memberParams.parse(request.params);
    await accounts.removeMember(params.accountId, userId, params.userId, reauthBody.parse(request.body).password);
    return { removed: true };
  }));
  app.get('/accounts/:accountId/invitations', protectedRoute((userId, request) => accounts.listInvitations(accountParams.parse(request.params).accountId, userId)));
  app.post('/accounts/:accountId/invitations', strict(20), async (request, reply) => {
    await accounts.invite(accountParams.parse(request.params).accountId, await requireUserId(request), inviteBody.parse(request.body).email);
    return reply.status(202).send({ data: { invited: true } });
  });
  app.delete('/accounts/:accountId/invitations/:invitationId', protectedRoute(async (userId, request) => {
    const params = invitationParams.parse(request.params);
    await accounts.revokeInvitation(params.accountId, userId, params.invitationId);
    return { revoked: true };
  }));

  app.post('/auth/change-password', strict(10), async (request, reply) => {
    const userId = await requireUserId(request);
    const body = changePasswordBody.parse(request.body);
    await service.changePassword(userId, body.currentPassword, body.newPassword, context(request));
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return reply.status(204).send();
  });
}
