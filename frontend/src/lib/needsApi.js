/**
 * API du module cfao-needs (recueil des besoins). Même jeton et même gestion
 * 401/403 que le client du portail (lib/api.js).
 */
import { createClient } from './api'

const BASE = import.meta.env.VITE_NEEDS_API_URL || '/api/v1/needs'
const http = createClient(BASE)

export const needsApi = {
  /** Campagnes de recueil, paginées : `{ next, previous, results: [{ id, year, label, status, opens_at, closes_at }] }`. */
  campaigns: () => http.get('/campaigns'),
  /** Catalogue d'une campagne, filtré par Cerbos côté serveur : `[{ code, title, title_en, level_label, family_key, brand_code, brand_label, sort_order, … }]`. */
  catalog: id => http.get(`/campaigns/${encodeURIComponent(id)}/catalog`),
}
