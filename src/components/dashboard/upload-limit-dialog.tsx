"use client";

import { useEffect, useId, useRef, useState } from "react";

export function UploadLimitDialog({ error, loading, retry }: { error: string; loading: boolean; retry: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  function dismiss() {
    dialog.current?.close();
    setDismissed(true);
  }

  if (dismissed) return null;

  return <dialog ref={dialog} className="upload-limit-dialog" aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={dismiss}>
    <button type="button" className="modal-close-button" aria-label="Close notice" onClick={dismiss}>×</button>
    <h2 id={titleId}>Please try again later</h2>
    <p id={descriptionId}>{error}</p>
    <div className="upload-limit-dialog-actions">
      <button type="button" className="billing-outline-button" onClick={dismiss}>Close</button>
      <button type="button" className="add-product-button" disabled={loading} onClick={retry}>{loading ? "Retrying…" : "Retry"}</button>
    </div>
  </dialog>;
}
