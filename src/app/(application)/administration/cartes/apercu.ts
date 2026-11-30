// Aperçu des en-têtes From / Reply-To, calculé dans le navigateur à la saisie. Même échappement que `entetes`
// (src/lib/reglages/messagerie.ts), qui ne peut pas être importé côté client (nodemailer, base).

export function apercuEntetes(r: {
  nomExpediteur: string;
  adresseExpediteur: string;
  adresseReponse: string | null;
}): { from: string; replyTo: string | null } {
  const nom = r.nomExpediteur.replace(/[\\"]/g, '\\$&');
  return { from: `"${nom}" <${r.adresseExpediteur}>`, replyTo: r.adresseReponse || null };
}
