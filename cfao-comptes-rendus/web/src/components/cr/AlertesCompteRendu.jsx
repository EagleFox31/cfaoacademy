import { telechargerCopie } from '../../utils/brouillonsCompteRendu'

/** Une heure a la francaise : « 10 h 12 ». */
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')

/**
 * Les bandeaux d'un compte rendu ouvert (`useCompteRendu`) : conflit,
 * consultation, verrou, connexion, adoption, refus, ouverture impossible.
 * Les memes sur l'assistant et sur les pages du module.
 */
export default function AlertesCompteRendu({ cr }) {
  const {
    conflit, lectureSeule, lecteur, partage, verrou, modifier, prise, connecte,
    adoption, setAdoption, refus, erreurOuverture, idCourant,
    reprendreLaPlusRecente, garderCetteVersion,
  } = cr
  return (
    <>
      {conflit && !lectureSeule && (
        <div className="cr-alerte" role="alert">
          <p className="cr-alerte-texte">
            <strong>Ce compte rendu a été modifié ailleurs</strong>
            {conflit.modifieLe && ` à ${heure(new Date(conflit.modifieLe))}`}
            {' '}— dans un autre onglet ou sur un autre poste. Ce qui est affiché ici est
            une copie plus ancienne : rien ne s’enregistre tant que vous n’avez pas choisi.
          </p>
          <div className="cr-alerte-actions">
            <button type="button" className="cr-btn cr-btn--primary"
              onClick={reprendreLaPlusRecente}>
              Reprendre la version la plus récente
            </button>
            <button type="button" className="cr-btn cr-btn--ghost"
              onClick={garderCetteVersion}>
              Garder celle de cet onglet
            </button>
          </div>
        </div>
      )}
      {lecteur && (
        <div className="cr-alerte cr-alerte--info" role="status">
          <p className="cr-alerte-texte">
            <strong>Consultation :</strong> vous lisez ce compte rendu sans pouvoir le modifier.
            {' '}L’aperçu et le téléchargement du PowerPoint restent disponibles.
          </p>
        </div>
      )}
      {partage && verrou?.mode === 'lecture' && (
        <div className="cr-alerte cr-alerte--info" role="status">
          <p className="cr-alerte-texte">
            En cours de modification par <strong>{verrou.detenteurNom || 'un autre formateur'}</strong>
            {verrou.prisLe && !Number.isNaN(new Date(verrou.prisLe).getTime())
              && ` depuis ${heure(new Date(verrou.prisLe))}`}
            {' '}— vous le consultez en lecture seule.
          </p>
        </div>
      )}
      {partage && verrou?.mode === 'libre' && (
        <div className="cr-alerte cr-alerte--info" role="status">
          <p className="cr-alerte-texte">Personne ne modifie ce compte rendu.</p>
          <div className="cr-alerte-actions">
            <button type="button" className="cr-btn cr-btn--primary" onClick={modifier} disabled={prise}>
              Modifier
            </button>
          </div>
        </div>
      )}
      {partage && verrou?.mode === 'perime' && (
        <div className="cr-alerte" role="alert">
          <p className="cr-alerte-texte">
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
          <div className="cr-alerte-actions">
            {verrou.copie && (
              <button type="button" className="cr-btn cr-btn--ghost"
                onClick={() => telechargerCopie(verrou.copie, `compte-rendu-${idCourant}.json`)}>
                Télécharger ma copie
              </button>
            )}
            <button type="button" className="cr-btn cr-btn--primary" onClick={modifier} disabled={prise}>
              Modifier
            </button>
          </div>
        </div>
      )}
      {partage && verrou?.mode !== 'perime' && (verrou?.mode === 'horsLigne' || !connecte) && (
        <div className="cr-alerte" role="alert">
          <p className="cr-alerte-texte">
            {lectureSeule
              ? 'Connexion perdue : vous consultez la dernière version reçue, en lecture seule.'
              : 'Connexion perdue : votre saisie est gardée sur ce poste.'}
          </p>
        </div>
      )}
      {adoption && (
        <div className="cr-alerte cr-alerte--info" role="status">
          <p className="cr-alerte-texte">
            <strong>Un compte rendu existait déjà pour cette session.</strong>
            {' '}Vous travaillez maintenant sur celui-ci ; votre saisie est gardée sur ce poste.
          </p>
          <div className="cr-alerte-actions">
            {adoption.copie && (
              <button type="button" className="cr-btn cr-btn--ghost"
                onClick={() => telechargerCopie(adoption.copie, `compte-rendu-${idCourant}.json`)}>
                Télécharger ma copie
              </button>
            )}
            <button type="button" className="cr-btn cr-btn--ghost" onClick={() => setAdoption(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
      {refus && (
        <div className="cr-alerte" role="alert">
          <p className="cr-alerte-texte">
            <strong>Ce compte rendu n’est pas enregistré sur le serveur.</strong> {refus}
          </p>
        </div>
      )}
      {erreurOuverture && (
        <div className="cr-alerte" role="alert">
          <p className="cr-alerte-texte">{erreurOuverture}</p>
        </div>
      )}
    </>
  )
}
