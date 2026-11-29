'use client';

import { useActionState, useState, useTransition } from 'react';
import {
  changerMonMotDePasse,
  commencer,
  confirmer,
  desactiver,
  type EtatSecurite,
} from './actions';

const champ = { display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 280 } as const;

export function ActivationMfa() {
  const [config, setConfig] = useState<EtatSecurite>({});
  const [, demarrer] = useTransition();
  const [etat, action, enCours] = useActionState(confirmer, {} as EtatSecurite);

  if (etat.codesSecours) {
    return (
      <div role="status">
        <p>
          <strong>Double facteur activé.</strong> Notez ces codes de secours : chacun ne sert qu’une
          fois, et ils ne seront plus affichés.
        </p>
        <pre style={{ fontSize: 16 }}>{etat.codesSecours.join('\n')}</pre>
        <a href="/connexion">Se reconnecter</a>
      </div>
    );
  }
  if (!config.secret) {
    return (
      <div>
        <button
          type="button"
          onClick={() => demarrer(async () => setConfig(await commencer()))}
          style={{ minHeight: 44 }}
        >
          Activer le double facteur
        </button>
        {config.erreur ? <p role="alert">{config.erreur}</p> : null}
      </div>
    );
  }
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p>
        1. Dans votre application d’authentification, ajoutez un compte : scannez ce QR code, ou
        saisissez la clé ci-dessous.
      </p>
      {config.qrSvg ? (
        // eslint-disable-next-line @next/next/no-img-element -- image locale générée côté serveur, rien à optimiser
        <img
          src={`data:image/svg+xml;utf8,${encodeURIComponent(config.qrSvg)}`}
          alt="QR code d’activation du double facteur"
          width={200}
          height={200}
        />
      ) : null}
      <code style={{ fontSize: 18, overflowWrap: 'anywhere' }}>{config.secret}</code>
      <small>Type de clé : basée sur le temps, 6 chiffres, 30 secondes.</small>
      <p>2. Saisissez le code affiché par l’application pour confirmer.</p>
      {etat.erreur ? <p role="alert">{etat.erreur}</p> : null}
      <label style={champ}>
        Code à 6 chiffres
        <input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </label>
      <button type="submit" disabled={enCours} style={{ minHeight: 44, maxWidth: 280 }}>
        Confirmer
      </button>
    </form>
  );
}

export function DesactivationMfa() {
  const [etat, action] = useActionState(desactiver, {} as EtatSecurite);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {etat.erreur ? <p role="alert">{etat.erreur}</p> : null}
      <label style={champ}>
        Code actuel (ou code de secours)
        <input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </label>
      <button type="submit" style={{ minHeight: 44, maxWidth: 280 }}>
        Désactiver le double facteur
      </button>
    </form>
  );
}

export function ChangementMotDePasse() {
  const [etat, action, enCours] = useActionState(changerMonMotDePasse, {} as EtatSecurite);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {etat.erreur ? <p role="alert">{etat.erreur}</p> : null}
      {etat.ok ? <p role="status">{etat.ok}</p> : null}
      <label style={champ}>
        Mot de passe actuel
        <input name="actuel" type="password" autoComplete="current-password" required />
      </label>
      <label style={champ}>
        Nouveau mot de passe (12 caractères minimum)
        <input name="nouveau" type="password" autoComplete="new-password" minLength={12} required />
      </label>
      <label style={champ}>
        Confirmer le nouveau mot de passe
        <input
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </label>
      <button type="submit" disabled={enCours} style={{ minHeight: 44, maxWidth: 280 }}>
        Changer mon mot de passe
      </button>
    </form>
  );
}
