import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-session-persistence';
import type { SessionInspection } from '@deepseek-ai/dsh-session-persistence';

/**
 * Cold read of a Session's immutable header and validated event log.
 *
 * DSH 0.2.2 removed `SessionController.inspect`; the same read now goes through
 * the persistence service. The access bridge is preferred when installed because
 * it rechecks ownership; callers keep their own enterprise requirement that the
 * bridge exists for non-personal organizations.
 */
export async function inspectSession(ctx: Context, sessionId: string, signal?: AbortSignal): Promise<SessionInspection> {
  const protectedSessions = ctx.get('workdshSessionAccess') as
    { inspect(id: string, signal?: AbortSignal): Promise<SessionInspection> } | undefined;
  if (protectedSessions) return protectedSessions.inspect(sessionId, signal);
  const handle = await ctx.sessionPersistence.open(
    sessionId as never,
    'read',
    signal === undefined ? undefined : { signal },
  );
  try {
    const { events } = await handle.read(0, undefined, signal === undefined ? undefined : { signal });
    return { meta: handle.header, inheritedEventCount: handle.inheritedEventCount, events };
  } finally {
    await handle.close();
  }
}
