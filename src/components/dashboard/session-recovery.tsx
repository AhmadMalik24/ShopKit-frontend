"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function SessionRecovery({ message, retryAt, retry }: { message: string; retryAt: number; retry: () => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));

  return <main className="session-recovery">
    <section className="session-recovery-card" role="alert" aria-labelledby="session-recovery-title">
      <h1 id="session-recovery-title">{retryAt ? "Please wait before trying again" : "Unable to restore your session"}</h1>
      <p>{message}</p>
      {seconds > 0 && <p>Try again in {seconds >= 60 ? `${Math.ceil(seconds / 60)} minute${seconds > 60 ? "s" : ""}` : `${seconds} second${seconds === 1 ? "" : "s"}`}. Reloading will not shorten this wait.</p>}
      <div className="upload-limit-dialog-actions">
        <Link className="billing-outline-button" href="/login" prefetch={false}>Back to sign in</Link>
        <button type="button" className="add-product-button" disabled={seconds > 0} onClick={retry}>Retry</button>
      </div>
    </section>
  </main>;
}
