import type { PrismaClient } from '@/generated/prisma/client';
import { PARAMETRES_PAR_DEFAUT } from './bareme';
import {
  CRITERE_COMPLEMENTAIRE,
  EXIGENCES_COMPLEMENTAIRES,
  LIBELLES_RENOMMES,
  LIBELLES_RETIRES,
} from './exigences-complementaires';
import { REFERENTIEL_NF518_R6 } from './nf518-r6';

export interface BilanReferentiel {
  criteres: number;
  engagements: number;
  engagementsAjoutes: number;
  engagementsRenommes: number;
  engagementsRetires: number;
  /** Intitulés retirés du référentiel mais gardés en base parce que des données y sont rattachées. */
  retraitsBloques: string[];
}

/**
 * Met le référentiel NF 518 r6, les exigences complémentaires et les paramètres par défaut en base. Idempotent : ne
 * crée que ce qui manque, met à jour libellés et ordre, renomme les intitulés corrigés (vérifications conservées),
 * ne supprime un intitulé retiré que s'il n'a aucune donnée rattachée, et ne touche ni aux valeurs déjà réglées
 * (paramètres, durées de validité) ni aux vérifications. Lancée par l'amorçage de démonstration et, au déploiement,
 * par `pnpm referentiel:maj` (conteneur migrate, après les migrations).
 */
export async function mettreAJourReferentiel(db: PrismaClient): Promise<BilanReferentiel> {
  const engagementsAvant = await db.engagement.count();
  const r = REFERENTIEL_NF518_R6;
  const referentiel = await db.referentiel.upsert({
    where: { code_revision: { code: r.code, revision: r.revision } },
    update: {},
    create: {
      code: r.code,
      revision: r.revision,
      miseAJourLe: new Date(r.miseAJourLe),
      applicableDepuis: new Date(r.applicableDepuis),
    },
  });
  for (const [i, c] of r.criteres.entries()) {
    const critere = await db.critere.upsert({
      where: { referentielId_code: { referentielId: referentiel.id, code: c.code } },
      update: { libelle: c.libelle, ordre: i + 1 },
      create: { referentielId: referentiel.id, code: c.code, libelle: c.libelle, ordre: i + 1 },
    });
    for (const [j, e] of c.engagements.entries()) {
      await db.engagement.upsert({
        where: { critereId_libelle: { critereId: critere.id, libelle: e.libelle } },
        update: { pagePdf: e.page, ordre: j + 1 },
        create: { critereId: critere.id, libelle: e.libelle, pagePdf: e.page, ordre: j + 1 },
      });
    }
  }
  // Exigences complémentaires (organisation et suivi), après les critères du tableau officiel.
  const complementaire = await db.critere.upsert({
    where: {
      referentielId_code: { referentielId: referentiel.id, code: CRITERE_COMPLEMENTAIRE.code },
    },
    update: { libelle: CRITERE_COMPLEMENTAIRE.libelle, ordre: r.criteres.length + 1 },
    create: {
      referentielId: referentiel.id,
      code: CRITERE_COMPLEMENTAIRE.code,
      libelle: CRITERE_COMPLEMENTAIRE.libelle,
      ordre: r.criteres.length + 1,
    },
  });
  let engagementsRenommes = 0;
  for (const [ancien, nouveau] of Object.entries(LIBELLES_RENOMMES)) {
    const existeDeja = await db.engagement.findUnique({
      where: { critereId_libelle: { critereId: complementaire.id, libelle: nouveau } },
    });
    if (existeDeja) continue;
    const r2 = await db.engagement.updateMany({
      where: { critereId: complementaire.id, libelle: ancien },
      data: { libelle: nouveau },
    });
    engagementsRenommes += r2.count;
  }
  for (const [j, e] of EXIGENCES_COMPLEMENTAIRES.entries()) {
    await db.engagement.upsert({
      where: { critereId_libelle: { critereId: complementaire.id, libelle: e.libelle } },
      update: { ordre: j + 1 },
      create: { critereId: complementaire.id, libelle: e.libelle, ordre: j + 1 },
    });
  }
  let engagementsRetires = 0;
  const retraitsBloques: string[] = [];
  for (const libelle of LIBELLES_RETIRES) {
    const e = await db.engagement.findUnique({
      where: { critereId_libelle: { critereId: complementaire.id, libelle } },
      include: {
        _count: {
          select: {
            verifications: true,
            applicabilites: true,
            documents: true,
            alertes: true,
            actions: true,
            scores: true,
            regles: true,
            pointsAudit: true,
            notesAudit: true,
          },
        },
      },
    });
    if (!e) continue;
    if (Object.values(e._count).some((n) => n > 0)) {
      retraitsBloques.push(libelle);
      continue;
    }
    await db.engagement.delete({ where: { id: e.id } });
    engagementsRetires += 1;
  }
  for (const [cle, p] of Object.entries(PARAMETRES_PAR_DEFAUT)) {
    await db.parametre.upsert({ where: { cle }, update: {}, create: { cle, ...p } });
  }
  await db.parametre.upsert({
    where: { cle: 'verification.seuilJours' },
    update: {},
    create: {
      cle: 'verification.seuilJours',
      valeur: '30',
      description: 'Jours avant échéance où une vérification passe en « bientôt échu »',
    },
  });
  const [criteres, engagements] = await Promise.all([
    db.critere.count({ where: { referentielId: referentiel.id } }),
    db.engagement.count({ where: { critere: { referentielId: referentiel.id } } }),
  ]);
  return {
    criteres,
    engagements,
    engagementsAjoutes: (await db.engagement.count()) - engagementsAvant + engagementsRetires,
    engagementsRenommes,
    engagementsRetires,
    retraitsBloques,
  };
}
