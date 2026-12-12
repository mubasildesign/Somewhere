import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../components/icons";
import { Button } from "../components/ui";
import { TEMPLATE_CHOICES, type TemplateId } from "../domain/templates";

const QUOTES = [
  "Put something somewhere once. Find it again the way you remember it.",
  "A reference stays a reference. The file does not move unless you move it.",
  "A missing file keeps its place, so you can relink it when the drive comes back.",
  "The filename can wait. The room is the index.",
];

const STACK = [
  {
    title: "The place stays put",
    body: "Somewhere does not tidy a desk while you are away. A layout changes only when you move it.",
  },
  {
    title: "Originals stay outside",
    body: "A dropped file is a reference. Removing a card removes the placement, not the PDF on disk.",
  },
  {
    title: "A list, when the map is wrong",
    body: "Every card is also a row. Arrow keys, search, and the side list reach the same things.",
  },
];

function Reveal({ children, index = 0 }: { children: ReactNode; index?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setVisible(true);
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={visible ? "reveal on" : "reveal"} style={{ transitionDelay: `${index * 80}ms` }}>
      {children}
    </div>
  );
}

export function Welcome({
  busy,
  error,
  onCreate,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (id: TemplateId) => void;
}) {
  const [open, setOpen] = useState<TemplateId>("sample");
  const [quote, setQuote] = useState(0);
  const wordsRef = useRef<HTMLParagraphElement>(null);
  const [wordsIn, setWordsIn] = useState(false);
  const sentence = "You will not remember the filename. You will remember that the tickets sat beside the passport, on the left side of the trip.";

  useEffect(() => {
    const element = wordsRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setWordsIn(true);
      },
      { threshold: 0.6 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative overflow-x-hidden">
      <div className="ambient" aria-hidden="true" />
      <section
        className="relative px-6 py-32 md:px-10 md:py-48"
        style={{
          backgroundImage:
            "radial-gradient(900px 420px at 50% 0%, rgba(232, 196, 140, 0.18), transparent 60%), linear-gradient(to right, var(--grid) 1px, transparent 1px), linear-gradient(to bottom, var(--grid) 1px, transparent 1px)",
          backgroundSize: "auto, 48px 48px, 48px 48px",
        }}
      >
        <h1 className="mx-auto w-full max-w-6xl text-center font-serif text-[clamp(2.6rem,5vw,5.5rem)] leading-[1.05] tracking-[-0.03em]">
          Everything has{" "}
          <span
            aria-hidden="true"
            className="mx-2 inline-block h-10 w-24 align-middle rounded-full border border-[var(--line)]"
            style={{ background: "linear-gradient(120deg, var(--pale-yellow), var(--pale-blue))" }}
          />{" "}
          its place.
        </h1>
        <p className="mx-auto mt-8 max-w-xl text-center text-[17px] leading-[1.6] text-[var(--muted)]">
          Put a file, a link, or a note in a place you will remember. Somewhere keeps the place. The original file stays put.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Button disabled={busy} onClick={() => onCreate("blank")}>
            {busy ? "Opening desk…" : "Open a blank desk"}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => onCreate("sample")}>
            Use the sample world
          </Button>
        </div>
        {error ? (
          <p role="alert" className="mx-auto mt-4 max-w-xl text-center text-[var(--pale-red-ink)]">
            {error}
          </p>
        ) : null}
      </section>

      <section className="px-6 py-32 md:px-10 md:py-40">
        <Reveal>
          <div className="mx-auto flex max-w-6xl flex-col gap-3 md:h-[460px] md:flex-row">
            {TEMPLATE_CHOICES.map((choice) => {
              const expanded = open === choice.id;
              return (
                <div
                  key={choice.id}
                  onMouseEnter={() => setOpen(choice.id)}
                  className={`slice flex min-h-44 flex-col justify-between overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-6 transition-[flex-grow] duration-300 ease-out md:min-h-0 ${expanded ? "md:flex-[2.4]" : "md:flex-1"}`}
                >
                  <div>
                    <h2 className="font-serif text-3xl leading-[1.1] tracking-[-0.03em]">{choice.name}</h2>
                    <p className="mt-3 max-w-xs text-[var(--muted)]">{expanded ? choice.body : choice.line}</p>
                  </div>
                  <Button className="mt-6 w-fit" variant={expanded ? "primary" : "secondary"} disabled={busy} onClick={() => onCreate(choice.id)}>
                    Use this desk
                  </Button>
                </div>
              );
            })}
          </div>
        </Reveal>
      </section>

      <section className="px-6 py-32 md:px-10 md:py-40">
        <div className="mx-auto grid max-w-6xl grid-flow-dense grid-cols-1 gap-4 md:grid-cols-2">
          {[
            ["References, not copies", "Dropping a file records its path. Somewhere never moves or duplicates the original as part of capture."],
            ["A layout that survives restart", "Rooms, cards, and the camera are written to a local database before the app considers the edit done."],
            ["Missing, not forgotten", "If the path disappears, the card stays as a ghost with its notes. You relink it by hand."],
            ["Useful with the network off", "Capture, arrangement, search, and export do not call a service. Links open only when you ask."],
          ].map(([title, body], index) => (
            <Reveal key={title} index={index}>
              <article className="h-full rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-8 transition-shadow duration-200 hover:shadow-[var(--shadow)] md:p-10">
                <h2 className="font-serif text-4xl leading-[1.1] tracking-[-0.03em]">{title}</h2>
                <p className="mt-4 max-w-prose text-[var(--muted)]">{body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="px-6 py-32 md:px-10 md:py-40">
        <p
          ref={wordsRef}
          className={`mx-auto max-w-4xl text-center font-serif text-4xl leading-[1.2] tracking-[-0.03em] md:text-5xl ${wordsIn ? "words-in" : ""}`}
        >
          {sentence.split(" ").map((word, index) => (
            <span key={`${word}-${index}`} className="word" style={{ transitionDelay: `${index * 40}ms` }}>
              {word}{" "}
            </span>
          ))}
        </p>
        <div className="mx-auto mt-16 flex max-w-3xl items-center justify-between gap-4">
          <blockquote className="font-serif text-2xl italic leading-[1.3] tracking-[-0.02em]">{QUOTES[quote]}</blockquote>
          <div className="flex gap-2">
            <Button variant="secondary" aria-label="Previous note" onClick={() => setQuote((index) => (index + QUOTES.length - 1) % QUOTES.length)}>
              <Icon name="back" />
            </Button>
            <Button variant="secondary" aria-label="Next note" onClick={() => setQuote((index) => (index + 1) % QUOTES.length)}>
              <Icon name="open" />
            </Button>
          </div>
        </div>
      </section>

      <section className="px-6 py-32 md:px-10 md:py-40">
        <div className="relative mx-auto max-w-3xl">
          {STACK.map((card, index) => (
            <article
              key={card.title}
              className="motion-safe:sticky mb-6 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-8 md:p-10"
              style={{ top: `${96 + index * 16}px` }}
            >
              <h2 className="font-serif text-4xl leading-[1.1] tracking-[-0.03em]">{card.title}</h2>
              <p className="mt-4 max-w-prose text-[var(--muted)]">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="px-6 py-32 md:px-10 md:py-48">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 border-t border-[var(--line)] pt-16">
          <h2 className="max-w-4xl font-serif text-[clamp(2.4rem,4vw,4.5rem)] leading-[1.05] tracking-[-0.03em]">
            Start from a desk, not a folder tree.
          </h2>
          <Button disabled={busy} onClick={() => onCreate("blank")}>
            {busy ? "Opening desk…" : "Open a blank desk"}
          </Button>
          <button type="button" className="min-h-11 text-[var(--muted)] underline-offset-4 hover:text-[var(--ink)] hover:underline" disabled={busy} onClick={() => onCreate("sample")}>
            or walk through the Lisbon sample
          </button>
          <p className="text-sm text-[var(--muted)]">Local on this computer. No account.</p>
        </div>
      </footer>
    </div>
  );
}
