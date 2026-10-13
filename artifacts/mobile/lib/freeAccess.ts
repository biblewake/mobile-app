export function freeAccessCacheKey(subjectId: string): string {
  return `@bible_wake_free_access:${subjectId}`;
}

export function isCurrentFreeAccessRequest({
  requestId,
  latestRequestId,
  userId,
  currentUserId,
}: {
  requestId: number;
  latestRequestId: number;
  userId: string | null;
  currentUserId: string | null;
}): boolean {
  return requestId === latestRequestId && userId === currentUserId;
}

export function validatedFreeAccessEnd(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? value
    : null;
}

/** Keep unavailable access requests from leaving the app on a permanent spinner. */
export async function withFreeAccessTimeout<T>(
  request: PromiseLike<T>,
  timeoutMs = 10_000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(request),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The access check timed out. Please try again.")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * A cached, account-specific server date can be used offline, but an error
 * without any verified date must remain unresolved rather than grant access.
 */
export async function readFreeAccess({
  readRemote,
  readCached,
  writeCached,
}: {
  readRemote: () => Promise<string | null>;
  readCached: () => Promise<string | null>;
  writeCached: (endsAt: string) => Promise<void>;
}): Promise<{ endsAt: string | null; error: boolean }> {
  try {
    const remoteEnd = await readRemote();
    const endsAt = validatedFreeAccessEnd(remoteEnd);
    if (remoteEnd !== null && !endsAt) {
      throw new Error("The server returned an invalid free-access date.");
    }
    if (endsAt) {
      // Cache persistence must not turn a successful server check into a
      // failed access decision.
      await writeCached(endsAt).catch(() => {});
    }
    return { endsAt, error: false };
  } catch {
    const cached = await readCached().catch(() => null);
    return { endsAt: validatedFreeAccessEnd(cached), error: true };
  }
}
