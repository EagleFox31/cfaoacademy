/**
 * La modification sur place d'une page du rapport (etape 5, v115
 * « En modification ») : ce qui s'y modifie, et l'enregistrement d'un
 * brouillon local sans rien ecraser d'une autre page.
 */

/** Ce qui se modifie sur la page elle-meme ; le reste passe par l'etape source. */
export function champsSurPlace(cle = '') {
  if (cle === 'couverture') return 'sousTitre'
  if (cle === 'participants') return 'participants'
  if (/^jour-\d+$/.test(cle)) return 'photos'
  if (cle === 'resultats') return 'remarques'
  if (cle === 'bilan') return 'bilan'
  if (cle.startsWith('fiche-')) return 'appreciation'
  return null
}

const estObjet = v => v != null && typeof v === 'object' && !Array.isArray(v)

/**
 * Les objets du compte rendu ranges par page (une sous-cle par page ou par
 * rubrique) : on n'y pose que les sous-cles changees. Les autres
 * (`photoGroupe`, `formateurs`…) sont une seule valeur, remplacee entiere.
 */
const PAR_SOUS_CLE = new Set(['textes', 'empreintes', 'photos', 'legendes', 'dispositions', 'modesLegende'])

/**
 * Le patch a envoyer pour enregistrer `edite` (copie de `original` modifiee
 * dans le formulaire) sur l'etat `courant` du compte rendu. Seules les cles
 * changees partent ; dans un objet range par page (`PAR_SOUS_CLE`), seules
 * les sous-cles changees ou retirees, posees sur la valeur courante.
 */
export function fusionEdition(courant = {}, original = {}, edite = {}) {
  const patch = {}
  for (const k of Object.keys(edite)) {
    const avant = original[k]
    const apres = edite[k]
    if (apres === avant) continue
    if (PAR_SOUS_CLE.has(k) && estObjet(avant) && estObjet(apres)) {
      const base = estObjet(courant[k]) ? { ...courant[k] } : {}
      let change = false
      for (const s of new Set([...Object.keys(avant), ...Object.keys(apres)])) {
        if (apres[s] === avant[s]) continue
        change = true
        if (s in apres) base[s] = apres[s]
        else delete base[s]
      }
      if (change) patch[k] = base
    } else {
      patch[k] = apres
    }
  }
  return patch
}

/** Le formulaire a-t-il change quelque chose ? */
export function editionModifiee(original, edite) {
  return Object.keys(fusionEdition(original, original, edite)).length > 0
}

/** Les apercus locaux (`blob:`) que montre un etat du compte rendu. */
export function apercusLocaux(b = {}) {
  const urls = new Set()
  const noter = v => { if (typeof v === 'string' && v.startsWith('blob:')) urls.add(v) }
  Object.values(b.photos || {}).forEach(l => (l || []).forEach(p => noter(p?.apercu)))
  ;(b.formateurs || []).forEach(f => noter(f?.portrait?.apercu))
  noter(b.photoGroupe?.apercu)
  return urls
}

/**
 * La sortie du formulaire. `vus` : tous les apercus locaux passes par le
 * brouillon local (ajoutes, remplaces, retires). Enregistrer envoie un
 * patch (`null` sans changement) et libere ce que le compte rendu ne montre
 * plus ; fermer sans enregistrer n'ecrit rien et ne libere que ce que le
 * formulaire a cree : l'original, encore affiche, garde ses apercus.
 */
export function issueEdition({ original = {}, edite = {}, vus = [], enregistrer }) {
  const avant = apercusLocaux(original)
  if (!enregistrer) return { patch: null, liberer: [...vus].filter(u => !avant.has(u)) }
  const gardes = apercusLocaux(edite)
  const liberer = [...new Set([...vus, ...avant])].filter(u => !gardes.has(u))
  return {
    patch: editionModifiee(original, edite) ? v => fusionEdition(v, original, edite) : null,
    liberer,
  }
}
