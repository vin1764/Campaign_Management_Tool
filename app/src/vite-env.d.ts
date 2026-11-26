/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL. With the anon key set, the workspace is saved to Supabase; otherwise to this browser. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** which workspace row to use (default "default") */
  readonly VITE_WORKSPACE_ID?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
