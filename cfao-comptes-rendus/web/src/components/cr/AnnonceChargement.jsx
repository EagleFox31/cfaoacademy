import { useEffect, useState } from 'react'

/**
 * L'annonce d'un chargement au lecteur d'ecran : la zone `status` existe des
 * le montage et son texte n'est pose qu'ensuite (sinon il n'est pas lu), puis
 * efface une fois le contenu arrive. Une seule par page.
 */
export default function AnnonceChargement({ enCours, texte }) {
  const [dit, setDit] = useState('')
  useEffect(() => { setDit(enCours ? texte : '') }, [enCours, texte])
  return <span className="crm-vh" role="status">{dit}</span>
}
