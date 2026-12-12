import { useEffect, useState } from "react";

interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: number;
  text: string;
  action?: ToastAction;
}

let host: ((toast: Toast) => void) | null = null;

export function pushToast(text: string, action?: ToastAction) {
  host?.({ id: Date.now() + Math.random(), text, action });
}

export function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    host = (toast) => {
      setToasts((current) => [...current, toast].slice(-3));
      window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== toast.id));
      }, toast.action ? 8000 : 4000);
    };
    return () => {
      host = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(360px,calc(100%-32px))] flex-col gap-2" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto flex items-center justify-between gap-3 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
          <p>{toast.text}</p>
          {toast.action ? (
            <button type="button" className="min-h-11 px-2 font-medium" onClick={toast.action.run}>
              {toast.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
