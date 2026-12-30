"use client";

export default function GrowthError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="dashboard">
      <section className="content">
        <p className="eyebrow">LEADSCOPE AI · GROWTH CENTER</p>
        <section className="setup-card" role="alert">
          <h1>Growth Center is temporarily unavailable</h1>
          <p className="muted">
            Your workspace data has not been changed. Retry loading the page. If the problem continues,
            share the reference code below with LeadScope support.
          </p>
          {error.digest ? <p className="fineprint">Reference: {error.digest}</p> : null}
          <button type="button" className="primary" onClick={() => reset()}>
            Try again
          </button>
        </section>
      </section>
    </main>
  );
}
