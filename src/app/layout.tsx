import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Dosis, Open_Sans } from 'next/font/google';
import { titreApplication } from '@/lib/instance';
import './globals.css';

const heading = Dosis({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-heading',
  display: 'swap',
});
const body = Open_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

/** Lu à l'exécution : le nom du client vient de la configuration, jamais du build. */
export async function generateMetadata(): Promise<Metadata> {
  await connection(); // rendu à la requête : jamais d'identité figée au build
  const titre = titreApplication();
  return {
    title: { default: titre, template: `%s · ${titre}` },
    description: 'Cockpit Qualité NF518',
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${heading.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
