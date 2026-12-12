import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-[var(--strong)] text-[var(--on-strong)] hover:bg-[var(--strong-hover)]",
  secondary: "border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--canvas)]",
  quiet: "bg-transparent text-[var(--ink)] hover:bg-[var(--canvas)]",
  danger: "bg-[var(--pale-red)] text-[var(--pale-red-ink)] hover:opacity-90",
};

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] px-4 text-[15px] font-medium transition-transform duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function Badge({ tone, children }: { tone: "red" | "blue" | "green" | "yellow"; children: ReactNode }) {
  const tones = {
    red: "bg-[var(--pale-red)] text-[var(--pale-red-ink)]",
    blue: "bg-[var(--pale-blue)] text-[var(--pale-blue-ink)]",
    green: "bg-[var(--pale-green)] text-[var(--pale-green-ink)]",
    yellow: "bg-[var(--pale-yellow)] text-[var(--pale-yellow-ink)]",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.05em] ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (open) cancelRef.current?.focus();
  }, [open]);

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="confirm-title">
      <form
        className="grid gap-4 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        <h2 id="confirm-title" className="font-serif text-3xl leading-[1.1] tracking-[-0.03em]">
          {title}
        </h2>
        <p className="max-w-prose text-[var(--muted)]">{body}</p>
        <div className="flex justify-end gap-2">
          <Button ref={cancelRef} variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
