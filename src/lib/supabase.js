import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://zxpfxnhsyqjvzozpsqrl.supabase.co";
const supabasePublishableKey = "sb_publishable_fYhBuJhTWE9QEYuRi8hhrg_1Wfv47jn";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const supabase = createClient(supabaseUrl, supabasePublishableKey);
