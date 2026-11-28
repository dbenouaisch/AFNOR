import Link from 'next/link';

export default function HomePage() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '64px 24px' }}>
      <h1 style={{ fontSize: 36 }}>Cockpit Qualité NF518</h1>
      <p>Application en construction (lot 0 : fondations).</p>
      <p>
        <Link href="/demo">Voir le kit d&apos;interface</Link>
      </p>
    </main>
  );
}
