/**
 * Zugangsdaten für Supabase (Synchronisation iPhone ↔ iPad).
 * Der Publishable Key ist für den Einsatz im Browser gedacht und darf öffentlich sein –
 * geschützt werden die Daten durch Login + Row Level Security in der Datenbank.
 * Für Tests können die Werte per VITE_SUPABASE_URL / VITE_SUPABASE_KEY überschrieben werden.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || 'https://ptwaegwpdohkeesurhhl.supabase.co'
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_LWfMpGUy_NvBVsBENwsd2A_PYTCRVAL'

export const syncConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY
