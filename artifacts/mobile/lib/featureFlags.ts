interface FeatureFlagResult {
  data: { value: unknown } | null;
  error: { code?: string; message: string } | null;
}

export type FeatureFlagQuery = (key: string) => Promise<FeatureFlagResult>;

export async function readFeatureFlag(
  query: FeatureFlagQuery,
  key: string,
): Promise<boolean> {
  const { data, error } = await query(key);

  if (error) {
    if (error.code !== "PGRST116") {
      console.warn(
        `[useFeatureFlag] Could not read flag "${key}" — possible RLS issue (anon SELECT policy required):`,
        error.message,
      );
    }
    return false;
  }

  if (typeof data?.value !== "boolean") {
    console.warn(
      `[useFeatureFlag] Flag "${key}" returned no boolean value — possible RLS issue (anon SELECT policy required)`,
    );
    return false;
  }

  return data.value;
}