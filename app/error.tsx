"use client";

export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="dashboard">
      <section className="content" role="alert">
        <p className="eyebrow">LEADSCOPE AI</p>
        <section className="setup-card">
          <h1>Something went wrong</h1>
          <p className="muted">
            Your workspace data has not been changed by this error. Try loading the page again.
            If the problem continues, share the reference code with LeadScope support.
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
