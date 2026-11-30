import type { Prisma } from '@/generated/prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * À l'acceptation d'une invitation GERANT : lie la fiche (par son e-mail d'invitation) au compte et aligne les
 * accès GERANT sur les possessions actuelles. L'invitation peut dater d'avant un rattachement ou un détachement :
 * ce sont les possessions qui font foi. Sans fiche pour cette adresse, ne fait rien.
 */
export async function lierFicheALaConnexion(
  tx: Tx,
  utilisateurId: string,
  email: string,
  centresInvites: string[],
): Promise<void> {
  const f = await tx.franchise.findFirst({ where: { emailInvite: email } });
  if (!f) return;
  await tx.franchise.update({
    where: { id: f.id },
    data: { utilisateurId, emailInvite: null, nomProvisoire: null, prenomProvisoire: null },
  });
  const possedes = (await tx.possession.findMany({ where: { franchiseId: f.id, fin: null } })).map(
    (p) => p.centreId,
  );
  for (const centreId of possedes)
    await tx.affectation.upsert({
      where: { utilisateurId_centreId: { utilisateurId, centreId } },
      update: { role: 'GERANT' },
      create: { utilisateurId, centreId, role: 'GERANT' },
    });
  for (const centreId of centresInvites.filter((c) => !possedes.includes(c))) {
    await tx.affectation.deleteMany({ where: { utilisateurId, centreId, role: 'GERANT' } });
  }
}
