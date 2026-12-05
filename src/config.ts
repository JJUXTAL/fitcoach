/**
 * Adresse des eigenen FitCoach-Servers (Schnittstelle unter /api).
 * Leer = derselbe Server, der auch die App ausliefert (Normalfall auf dem VPS).
 * Für Entwicklung/Tests per VITE_API_URL überschreibbar, z. B. http://localhost:3000.
 */
export const API_URL: string = import.meta.env.VITE_API_URL || ''
