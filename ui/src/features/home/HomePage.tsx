export function HomePage() {
  return (
    <section
      aria-labelledby="home-heading"
      className="rounded-xl border border-hairline/70 bg-surface p-6 md:p-8"
    >
      <h1 id="home-heading" className="font-display text-2xl font-semibold text-ink md:text-3xl">
        Inicio
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
        El resumen general llega en la siguiente etapa.
      </p>
    </section>
  );
}
