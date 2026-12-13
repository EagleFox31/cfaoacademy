import { telechargerCopie } from '../../utils/brouillonsCompteRendu'

/** Une heure a la francaise : « 10 h 12 ». */
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')

// Classes de l'assistant (`cr-*`) et des pages du module (`crm-*`, prop `module`).
const CLASSES = {
  assistant: {
    alerte: 'cr-alerte', info: 'cr-alerte cr-alerte--info', texte: 'cr-alerte-texte', actions: 'cr-alerte-actions',
    p: 'cr-btn cr-btn--primary', s: 'cr-btn cr-btn--ghost',
  },
  module: {
    alerte: 'crm-alerte', info: 'crm-alerte crm-alerte--info', texte: 'crm-alerte-texte', actions: 'crm-alerte-actions',
    // Le rouge reste a l'action unique de la page (DECISIONS 02/12, D) : bandeaux en secondaire.
    p: 'crm-btn crm-btn--s crm-btn--sm', s: 'crm-btn crm-btn--s crm-btn--sm',
  },
}

/**
 * Les bandeaux d'un compte rendu ouvert (`useCompteRendu`) : conflit,
 * consultation, verrou, connexion, adoption, refus, ouverture impossible.
 * Les memes sur l'assistant et sur les pages du module (`module`), a leurs
 * couleurs ; l'aperçu PowerPoint n'est annonce que sur l'assistant.
 */
export default function AlertesCompteRendu({ cr, module = false }) {
  const k = module ? CLASSES.module : CLASSES.assistant
  const {
    conflit, lectureSeule, lecteur, horsSession, partage, verrou, modifier, prise, connecte,
    adoption, setAdoption, refus, erreurOuverture, idCourant,
    reprendreLaPlusRecente, garderCetteVersion,
  } = cr
  return (
    <>
      {conflit && !lectureSeule && (
        <div className={k.alerte} role="alert">
          <p className={k.texte}>
            <strong>Ce compte rendu a été modifié ailleurs</strong>
            {conflit.modifieLe && ` à ${heure(new Date(conflit.modifieLe))}`}
            {' '}— dans un autre onglet ou sur un autre poste. Ce qui est affiché ici est
            une copie plus ancienne : rien ne s’enregistre tant que vous n’avez pas choisi.
          </p>
          <div className={k.actions}>
            <button type="button" className={k.p}
              onClick={reprendreLaPlusRecente}>
              Reprendre la version la plus récente
            </button>
            <button type="button" className={k.s}
              onClick={garderCetteVersion}>
              Garder celle de cet onglet
            </button>
          </div>
        </div>
      )}
      {horsSession && !lecteur && (
        <div className={k.info} role="status">
          <p className={k.texte}>
            <strong>Compte rendu hors session :</strong> consultation seule ;
            l’administration le rattachera à sa session de formation.
          </p>
        </div>
      )}
      {lecteur && (
        <div className={k.info} role="status">
          <p className={k.texte}>
            <strong>Consultation :</strong> vous lisez ce compte rendu sans pouvoir le modifier.
            {!module && ' L’aperçu et le téléchargement du PowerPoint restent disponibles.'}
          </p>
        </div>
      )}
      {partage && verrou?.mode === 'lecture' && (
        <div className={k.info} role="status">
          <p className={k.texte}>
            En cours de modification par <strong>{verrou.detenteurNom || 'un autre formateur'}</strong>
            {verrou.prisLe && !Number.isNaN(new Date(verrou.prisLe).getTime())
              && ` depuis ${heure(new Date(verrou.prisLe))}`}
            {' '}— vous le consultez en lecture seule.
          </p>
        </div>
      )}
      {partage && verrou?.mode === 'libre' && (
        <div className={k.info} role="status">
          <p className={k.texte}>Personne ne modifie ce compte rendu.</p>
          <div className={k.actions}>
            <button type="button" className={k.p} onClick={modifier} disabled={prise}>
              Modifier
            </button>
          </div>
        </div>
      )}
      {partage && verrou?.mode === 'perime' && (
        <div className={k.alerte} role="alert">
          <p className={k.texte}>
            {!verrou.distant ? (
              <>
                <strong>Le service ne répond pas pour le moment :</strong>
                {' '}ce compte rendu est en lecture seule. Votre saisie est gardée sur ce poste ;
                {' '}elle sera proposée au retour du service.
              </>
            ) : verrou.ailleurs ? (
              <>
                <strong>Ce compte rendu a été modifié ailleurs pendant votre absence :</strong>
                {' '}voici sa dernière version, en lecture seule. Votre saisie est gardée sur ce poste.
              </>
            ) : (
              <>
                <strong>{verrou.detenteurNom || 'Un collègue'} a pris la main pendant votre absence :</strong>
                {' '}ce compte rendu est en lecture seule. Votre saisie est gardée sur ce poste.
              </>
            )}
          </p>
          <div className={k.actions}>
            {verrou.copie && (
              <button type="button" className={k.s}
                onClick={() => telechargerCopie(verrou.copie, `compte-rendu-${idCourant}.json`)}>
                Télécharger ma copie
              </button>
            )}
            <button type="button" className={k.p} onClick={modifier} disabled={prise}>
              Modifier
            </button>
          </div>
        </div>
      )}
      {partage && verrou?.mode !== 'perime' && (verrou?.mode === 'horsLigne' || !connecte) && (
        <div className={k.alerte} role="alert">
          <p className={k.texte}>
            {lectureSeule
              ? 'Connexion perdue : vous consultez la dernière version reçue, en lecture seule.'
              : 'Connexion perdue : votre saisie est gardée sur ce poste.'}
          </p>
        </div>
      )}
      {adoption && (
        <div className={k.info} role="status">
          <p className={k.texte}>
            <strong>Un compte rendu existait déjà pour cette session.</strong>
            {' '}Vous travaillez maintenant sur celui-ci ; votre saisie est gardée sur ce poste.
          </p>
          <div className={k.actions}>
            {adoption.copie && (
              <button type="button" className={k.s}
                onClick={() => telechargerCopie(adoption.copie, `compte-rendu-${idCourant}.json`)}>
                Télécharger ma copie
              </button>
            )}
            <button type="button" className={k.s} onClick={() => setAdoption(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
      {refus && (
        <div className={k.alerte} role="alert">
          <p className={k.texte}>
            <strong>Ce compte rendu n’est pas enregistré sur le serveur.</strong> {refus}
          </p>
        </div>
      )}
      {erreurOuverture && (
        <div className={k.alerte} role="alert">
          <p className={k.texte}>{erreurOuverture}</p>
        </div>
      )}
    </>
  )
}
