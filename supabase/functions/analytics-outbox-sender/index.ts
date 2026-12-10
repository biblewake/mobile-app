import { createOutboxSender } from "./handler.ts";

// Deployed with verify_jwt off: the scheduler authenticates with ANALYTICS_SENDER_TOKEN instead.
// Secrets the founder sets in the dashboard (never in code): MIXPANEL_PROJECT_SECRET,
// ANALYTICS_SENDER_TOKEN; optional MIXPANEL_PROJECT_ID and MIXPANEL_API_HOST.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
Deno.serve(createOutboxSender({
  supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  mixpanelSecret: Deno.env.get("MIXPANEL_PROJECT_SECRET") ?? "",
  mixpanelProjectId: Deno.env.get("MIXPANEL_PROJECT_ID") ?? undefined,
  mixpanelHost: Deno.env.get("MIXPANEL_API_HOST") ?? undefined,
  senderToken: Deno.env.get("ANALYTICS_SENDER_TOKEN") ?? "",
}));
