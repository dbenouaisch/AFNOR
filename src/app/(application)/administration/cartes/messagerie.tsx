import type { EtatMessagerie } from '@/lib/reglages/messagerie';
import styles from '../../coquille.module.css';
import { Carte } from '@/ui/carte';
import { Pastille } from '@/ui/pastille';
import carte from '../carte.module.css';
import { FormulaireMessagerie, RevenirMessagerie, type ValeursMessagerie } from '../formulaires';

const jour = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

const SOURCE: Record<EtatMessagerie['source'], string> = {
  base: 'Réglages enregistrés dans l’application.',
  serveur: 'Réglages repris de la configuration du serveur (instance.env).',
  aucune: 'Aucune messagerie configurée : les e-mails ne partent pas.',
};

/**
 * Carte « E-mails et notifications » (composant serveur). Seuls des champs non secrets, un booléen et une date
 * sont transmis au formulaire client : le mot de passe ne quitte jamais le serveur.
 */
export function CarteMessagerie({ etat }: { etat: EtatMessagerie }) {
  const r = etat.reglages;
  const valeurs: ValeursMessagerie = {
    hote: r?.hote ?? '',
    port: r?.port ?? null,
    chiffrement: r?.chiffrement ?? 'STARTTLS',
    identifiant: r?.identifiant ?? '',
    adresseExpediteur: r?.adresseExpediteur ?? '',
    nomExpediteur: r?.nomExpediteur ?? '',
    adresseReponse: r?.adresseReponse ?? '',
  };
  // Le mot de passe de MAIL_SMTP_URL n'est jamais recopié en base : pour une configuration du serveur,
  // le champ est affiché d'emblée (et obligatoire dès qu'un identifiant est saisi).
  const defini = etat.source === 'base' && etat.motDePasseDefini && !etat.aRedefinir;
  return (
    <Carte
      id="messagerie"
      titre="E-mails et notifications"
      description="Serveur d’envoi et expéditeur de tous les e-mails du Cockpit (invitations, alertes, notifications)."
      statut={
        etat.aRedefinir ? (
          <Pastille variante="attention">À redéfinir</Pastille>
        ) : etat.source === 'aucune' ? (
          <Pastille variante="neutre">À configurer</Pastille>
        ) : (
          <Pastille variante="ok">Configuré</Pastille>
        )
      }
    >
      <p className={carte.etat}>
        {etat.aRedefinir ? (
          <span className={styles.erreur}>
            À redéfinir : les réglages enregistrés sont illisibles. Ressaisissez-les, mot de passe
            compris, ou revenez à la configuration du serveur.
          </span>
        ) : (
          <span>{SOURCE[etat.source]}</span>
        )}
      </p>
      {etat.source === 'serveur' ? (
        <p className={carte.aide}>
          Valeurs lues dans MAIL_SMTP_URL : vérifiez le chiffrement (une adresse smtp:// est lue
          comme STARTTLS). Le mot de passe du serveur n’est pas repris à l’enregistrement :
          saisissez-le (obligatoire avec un identifiant) pour enregistrer ces réglages dans
          l’application.
        </p>
      ) : null}
      <FormulaireMessagerie
        valeurs={valeurs}
        motDePasse={{
          defini,
          reglagesModifiesLe:
            etat.source === 'base' && etat.modifieLe ? jour(etat.modifieLe) : null,
        }}
      />
      {etat.source === 'base' ? <RevenirMessagerie /> : null}
    </Carte>
  );
}
