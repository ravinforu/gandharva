export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="card">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      <p className="text-sm text-studio-muted">This module is scaffolded and ready for phase-wise implementation.</p>
    </section>
  );
}
