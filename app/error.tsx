"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page"><div className="card flex flex-col items-center gap-3 py-12 text-center">
      <h1 className="text-xl">Something went wrong on our side</h1>
      <p className="text-muted">Nothing was charged because of this. Please try again.</p>
      <button onClick={reset} className="btn">Try again</button>
    </div></div>
  );
}
