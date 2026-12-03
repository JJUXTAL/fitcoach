/**
 * Zugangsdaten für Supabase (Synchronisation iPhone ↔ iPad).
 * Der „publishable/anon key“ ist für den Einsatz im Browser gedacht und darf öffentlich sein –
 * geschützt werden die Daten durch Login + Row Level Security in der Datenbank.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || ''
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || ''

export const syncConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY
