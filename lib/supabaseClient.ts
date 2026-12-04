import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "../types/supabase";

class FallbackQueryBuilder {
  constructor(private readonly message: string) {}
  select() { return this; }
  insert() { return this; }
  update() { return this; }
  delete() { return this; }
  eq() { return this; }
  in() { return this; }
  order() { return this; }
  single() { return Promise.resolve({ data: null, error: new Error(this.message) }); }
  maybeSingle() { return Promise.resolve({ data: null, error: new Error(this.message) }); }
  then(resolve: (value: any) => any) {
    return Promise.resolve({ data: [], error: new Error(this.message) }).then(resolve);
  }
}

const createFallbackClient = () => {
  const message = "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY).";
  return {
    from: () => new FallbackQueryBuilder(message),
    rpc: async () => ({ data: null, error: new Error(message) }),
    auth: {
      getUser: async () => ({ data: { user: null }, error: new Error(message) }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: new Error(message) }),
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({ error: new Error(message) }),
    },
  } as any;
};

export const getSupabaseClient = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return createFallbackClient();
  try {
    return createBrowserClient<Database>(url, key);
  } catch {
    return createFallbackClient();
  }
};
