import { createPhotoVerifier } from "./handler.ts";

Deno.serve(createPhotoVerifier({
  supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
  supabaseAnonKey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
  openAiKey: Deno.env.get("OPENAI_API_KEY") ?? "",
}));
