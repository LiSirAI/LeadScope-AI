export default function Loading() {
  return (
    <main className="dashboard" aria-busy="true">
      <section className="content" role="status" aria-live="polite">
        <p className="eyebrow">LEADSCOPE AI</p>
        <h1>Loading your workspace</h1>
        <p className="muted">Please wait while your workspace data is prepared.</p>
        <section className="setup-card" aria-hidden="true">
          <div className="loading-placeholder" />
          <div className="loading-placeholder loading-placeholder-short" />
          <div className="loading-placeholder loading-placeholder-wide" />
        </section>
      </section>
    </main>
  );
}
