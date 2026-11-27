import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://qdmkiejfvqrbfyusgjxy.supabase.co';

// Публічний (anon) ключ проєкту Shop. Його безпечно використовувати в браузері:
// доступ до даних обмежується RLS-політиками, а не самим ключем.
const ANON_KEY = 'sb_publishable_H3mGTZ14oQBGxdDzLGXneA_C3GdQOiF';

export const supabase = createClient(SUPABASE_URL, ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
