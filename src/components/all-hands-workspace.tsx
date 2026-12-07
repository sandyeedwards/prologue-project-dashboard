"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";
import { saveAgendaNotes } from "@/app/all-hands/actions";
import { markMeetingHeld, unlockMeeting } from "@/app/all-hands/meeting-actions";
import {
  hasItems,
  LIST_SECTIONS,
  type ActionItem,
  type AllHandsNotes,
  type ListItem,
  type ListSectionKey,
} from "@/lib/all-hands/agenda";
import styles from "@/app/all-hands/all-hands.module.css";

type SaveState =
  | { kind: "clean" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "error"; message: string; conflict: boolean };

/** Notes save themselves this long after the last keystroke. */
const AUTOSAVE_MS = 1500;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Keeps a list's focus on the row that was just added. */
function useFocusNew() {
  const [focusId, setFocusId] = useState<string | null>(null);
  return { focusId, setFocusId };
}

function CarriedTag({ onKeep, onDone }: { onKeep: () => void; onDone: () => void }) {
  return (
    <span className={styles.carried}>
      <em>from last week</em>
      <button type="button" onClick={onKeep}>
        Keep
      </button>
      <button type="button" onClick={onDone}>
        Done
      </button>
    </span>
  );
}

/** One item per line; Enter adds the next item, Backspace on an empty line removes it. */
function ListInput({
  label,
  items,
  onChange,
  placeholder,
  readOnly = false,
}: {
  label: string;
  items: ListItem[];
  onChange: (items: ListItem[]) => void;
  placeholder: string;
  /** Locked (meeting held): items shown, nothing editable. */
  readOnly?: boolean;
}) {
  const { focusId, setFocusId } = useFocusNew();
  if (readOnly) {
    const filled = items.filter((item) => item.text.trim());
    return filled.length ? (
      <ul className={styles.readOnlyList} aria-label={label}>
        {filled.map((item) => (
          <li key={item.id}>{item.text}</li>
        ))}
      </ul>
    ) : (
      <p className={styles.muted}>Nothing recorded.</p>
    );
  }
  // An empty list still shows one line with the hint, so it's obvious where to type. It only
  // becomes a saved item once something is typed (same id, so focus stays put).
  const rows = items.length ? items : [{ id: "first", text: "" }];
  const add = (afterIndex: number) => {
    const id = newId();
    setFocusId(id);
    const next = [...rows];
    next.splice(afterIndex + 1, 0, { id, text: "" });
    onChange(next);
  };
  const update = (id: string, change: Partial<ListItem>) =>
    onChange(rows.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const remove = (id: string) => onChange(rows.filter((item) => item.id !== id));
  return (
    <div className={styles.list} role="group" aria-label={label}>
      <ul>
        {rows.map((item, index) => (
          <li key={item.id} data-carried={Boolean(item.fromWeek)}>
            <span className={styles.bullet} aria-hidden="true">
              •
            </span>
            <input
              type="text"
              value={item.text}
              aria-label={`${label} item ${index + 1}`}
              autoFocus={item.id === focusId}
              placeholder={placeholder}
              onChange={(event) => update(item.id, { text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add(index);
                }
                if (event.key === "Backspace" && !item.text) {
                  event.preventDefault();
                  remove(item.id);
                }
              }}
            />
            <span className={styles.printText}>{item.text}</span>
            {item.fromWeek ? (
              <CarriedTag
                onKeep={() => update(item.id, { fromWeek: undefined })}
                onDone={() => remove(item.id)}
              />
            ) : items.length ? (
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove ${item.text || "item"}`}
                onClick={() => remove(item.id)}
              >
                ×
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <button type="button" className={styles.addButton} onClick={() => add(rows.length - 1)}>
        + Add {rows.length ? "another" : "an item"}
      </button>
    </div>
  );
}

function ActionItems({
  items,
  onChange,
  readOnly = false,
}: {
  items: ActionItem[];
  onChange: (items: ActionItem[]) => void;
  readOnly?: boolean;
}) {
  const { focusId, setFocusId } = useFocusNew();
  if (readOnly) {
    const filled = items.filter((item) => item.text.trim());
    return (
      <div className={styles.actionItems}>
        <h3>Action items</h3>
        {filled.length ? (
          <ul className={styles.readOnlyList}>
            {filled.map((item) => (
              <li key={item.id}>
                {item.done ? "Done: " : "Open: "}
                {item.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>No action items.</p>
        )}
      </div>
    );
  }
  const update = (id: string, change: Partial<ActionItem>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const add = () => {
    const id = newId();
    setFocusId(id);
    onChange([...items, { id, text: "", done: false }]);
  };
  const open = items.filter((item) => !item.done).length;
  return (
    <div className={styles.actionItems}>
      <h3>
        Action items <span className={styles.count}>{open} open</span>
      </h3>
      <ul>
        {items.map((item) => (
          <li key={item.id} data-done={item.done}>
            <input
              type="checkbox"
              checked={item.done}
              aria-label={`Done: ${item.text || "action item"}`}
              onChange={(event) => update(item.id, { done: event.target.checked })}
            />
            <input
              type="text"
              value={item.text}
              autoFocus={item.id === focusId}
              placeholder="e.g. St. Christophers – send proposal"
              aria-label="Action item"
              onChange={(event) => update(item.id, { text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                }
              }}
            />
            <span className={styles.printText}>
              {item.done ? "✓ " : "☐ "}
              {item.text}
            </span>
            {item.fromWeek ? (
              <CarriedTag
                onKeep={() => update(item.id, { fromWeek: undefined })}
                onDone={() => update(item.id, { done: true, fromWeek: undefined })}
              />
            ) : (
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove ${item.text || "action item"}`}
                onClick={() => onChange(items.filter((row) => row.id !== item.id))}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className={styles.addButton} onClick={add}>
        + Add action item
      </button>
    </div>
  );
}

/**
 * Colour says what needs doing: amber for a section still to fill in, green once the meeting has
 * covered it, neutral otherwise. Blue is kept for the confetti.
 */
type Tone = "neutral" | "todo" | "done" | "blue";

const CONFETTI_TONES: Tone[] = ["blue", "done"];

type ConfettiPiece = {
  id: number;
  left: number;
  delay: number;
  tone: Tone;
  drift: number;
  spin: number;
};

/**
 * A short burst of confetti for a finished meeting. Skipped for people who ask for reduced
 * motion; the pieces remove themselves.
 */
function Confetti({ burst }: { burst: number }) {
  const [pieces, setPieces] = useState<ConfettiPiece[]>([]);
  useEffect(() => {
    if (!burst) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = Array.from({ length: 70 }, (_, i) => ({
      id: burst * 1000 + i,
      left: Math.random() * 100,
      delay: Math.random() * 0.35,
      tone: CONFETTI_TONES[i % CONFETTI_TONES.length],
      drift: (Math.random() - 0.5) * 30,
      spin: 360 + Math.random() * 540,
    }));
    const start = window.setTimeout(() => setPieces(next), 0);
    const stop = window.setTimeout(() => setPieces([]), 2600);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(stop);
    };
  }, [burst]);
  if (!pieces.length) return null;
  return (
    <div className={styles.confetti} aria-hidden="true">
      {pieces.map((piece) => (
        <i
          key={piece.id}
          data-tone={piece.tone}
          style={
            {
              left: `${piece.left}%`,
              animationDelay: `${piece.delay}s`,
              "--drift": `${piece.drift}vw`,
              "--spin": `${piece.spin}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

type AgendaSection = {
  id: string;
  title: string;
  short: string;
  minutes: number;
  /** "filled" / "empty" for typed sections; "auto" for sections that fill themselves. */
  status: "filled" | "empty" | "auto";
  body: ReactNode;
};

export function AllHandsWorkspace({
  weekStart,
  weekLabel,
  previousWeekHref,
  nextWeekHref,
  thisWeekHref = null,
  autoHold = false,
  settingsHref,
  initialNotes,
  initialVersion,
  carriedFrom,
  lastSavedAt,
  lastSavedBy,
  scheduledHost,
  nextWeekHost,
  glance,
  wins,
  weekAhead,
  calendar,
  calendarFilled,
  pipeline,
  utilization,
  outstanding = null,
  archiveHref,
  historyHref,
  meeting,
  keyNumbers,
  emailSubject,
  emailBody,
}: {
  weekStart: string;
  weekLabel: string;
  previousWeekHref: string;
  nextWeekHref: string;
  /** Set when viewing another week (e.g. from the archive): a direct way back to this week. */
  thisWeekHref?: string | null;
  /** The week under way: pressing Finish while presenting marks the meeting held. */
  autoHold?: boolean;
  /** Admins only: link to All-Hands settings. */
  settingsHref: string | null;
  archiveHref: string;
  historyHref: string;
  /** Held = a snapshot exists; locked = notes read-only (admins can unlock). */
  meeting: { held: boolean; locked: boolean; snapshotLabel: string | null; canUnlock: boolean };
  /** Key numbers on one line, for the printed header. */
  keyNumbers: string;
  emailSubject: string;
  emailBody: string;
  initialNotes: AllHandsNotes;
  initialVersion: number;
  carriedFrom: string | null;
  lastSavedAt: string | null;
  lastSavedBy: string | null;
  scheduledHost: string;
  nextWeekHost: string;
  glance: ReactNode;
  wins: ReactNode;
  weekAhead: ReactNode;
  /** Quick add, Long range and earlier notes. */
  calendar: ReactNode;
  /** Whether this week or Long range has any calendar entries. */
  calendarFilled: boolean;
  pipeline: ReactNode;
  utilization: ReactNode;
  /** Outstanding work on active projects; null for past weeks. */
  outstanding?: ReactNode;
}) {
  const [notes, setNotes] = useState(initialNotes);
  const [version, setVersion] = useState(initialVersion);
  const [state, setState] = useState<SaveState>({ kind: "clean" });
  const [saved, setSaved] = useState<{ at: string; by: string | null } | null>(
    lastSavedAt ? { at: lastSavedAt, by: lastSavedBy } : null,
  );
  // The latest notes, read after a save to see whether anything changed while it ran.
  const latestNotes = useRef(notes);
  useEffect(() => {
    latestNotes.current = notes;
  }, [notes]);
  const [presenting, setPresenting] = useState(false);
  const [current, setCurrent] = useState(0);
  // The furthest section reached while presenting: every section before it has been covered.
  const [reached, setReached] = useState(0);
  const [sectionStarted, setSectionStarted] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  const router = useRouter();
  const locked = meeting.locked;
  const [meetingMessage, setMeetingMessage] = useState<string | null>(null);
  const [meetingPending, startMeetingTransition] = useTransition();
  const [printTip, setPrintTip] = useState(false);
  const [burst, setBurst] = useState(0);
  const [celebration, setCelebration] = useState<string | null>(null);

  const change = <K extends keyof AllHandsNotes>(key: K, value: AllHandsNotes[K]) => {
    if (locked) return;
    setNotes((latest) => ({ ...latest, [key]: value }));
    // A conflict stops autosave until the page is reloaded, so nobody is overwritten.
    setState((latest) => (latest.kind === "error" && latest.conflict ? latest : { kind: "dirty" }));
  };

  const save = useCallback(async () => {
    const notesAtStart = notes;
    setState({ kind: "saving" });
    let result: Awaited<ReturnType<typeof saveAgendaNotes>>;
    try {
      result = await saveAgendaNotes({ weekStart, version, notes });
    } catch {
      setState({
        kind: "error",
        conflict: false,
        message: "Couldn't save. Check your connection; your notes are still here.",
      });
      return;
    }
    if (result.ok) {
      setVersion(result.version);
      setSaved({ at: result.savedAt, by: "you" });
      // Typing during the save leaves the page dirty, so the next autosave picks it up.
      setState(latestNotes.current === notesAtStart ? { kind: "clean" } : { kind: "dirty" });
    } else {
      setState({ kind: "error", conflict: result.conflict, message: result.message });
    }
  }, [notes, version, weekStart]);

  // Autosave shortly after the last change.
  useEffect(() => {
    if (state.kind !== "dirty") return;
    const timer = window.setTimeout(() => void save(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [state, save, notes]);

  const unsaved = state.kind === "dirty" || state.kind === "saving" || state.kind === "error";
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (state.kind !== "saving" && !(state.kind === "error" && state.conflict)) void save();
      }
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (unsaved) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [unsaved, save, state]);

  const list = (key: ListSectionKey, label: string, placeholder: string) => (
    <ListInput
      label={label}
      items={notes[key]}
      placeholder={placeholder}
      readOnly={locked}
      onChange={(items) => change(key, items)}
    />
  );

  /**
   * Saves pending notes, then snapshots the week. The button locks it; finishing a presentation
   * leaves the notes open so they can still be corrected.
   */
  const markHeld = (lock = true) =>
    startMeetingTransition(async () => {
      if (state.kind === "dirty" || state.kind === "error") await save();
      const result = await markMeetingHeld(weekStart, { lock }).catch(
        () => ({ ok: false, message: "Couldn't mark the meeting held. Try again." }) as const,
      );
      setMeetingMessage(result.ok ? null : result.message);
      if (result.ok) {
        setBurst((value) => value + 1);
        setCelebration(
          lock
            ? "Meeting held. Nice work, everyone."
            : "Meeting held. Nice work, everyone. Notes stay open if anything needs correcting.",
        );
        router.refresh();
      }
    });
  const unlock = () =>
    startMeetingTransition(async () => {
      const result = await unlockMeeting(weekStart).catch(
        () => ({ ok: false, message: "Couldn't unlock. Try again." }) as const,
      );
      setMeetingMessage(result.ok ? null : result.message);
      if (result.ok) router.refresh();
    });
  const mailto = `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
  const emptyTitles = LIST_SECTIONS.filter((section) => !hasItems(notes[section.key])).map(
    (section) => section.title,
  );
  const filled = (key: ListSectionKey) => (hasItems(notes[key]) ? "filled" : "empty");
  const host = notes.hostOverride.trim() || scheduledHost;

  const sections: AgendaSection[] = [
    {
      id: "mission",
      title: "Mission Moment",
      short: "Mission",
      minutes: 5,
      status: filled("missionMoment"),
      body: list("missionMoment", "Mission Moment", "e.g. A thank-you from a client"),
    },
    {
      id: "wins",
      title: "Last week's wins",
      short: "Wins",
      minutes: 5,
      status: "auto",
      body: wins,
    },
    {
      id: "calendar",
      title: "Calendar & week ahead",
      short: "Week ahead",
      minutes: 5,
      status: calendarFilled ? "filled" : "auto",
      body: (
        <>
          {weekAhead}
          {calendar}
        </>
      ),
    },
    {
      id: "announcements",
      title: "Announcements & requests",
      short: "Announcements",
      minutes: 5,
      status: filled("announcements"),
      body: list("announcements", "Announcements & requests", "e.g. Office closed Friday"),
    },
    {
      id: "pipeline",
      title: "Pipeline",
      short: "Pipeline",
      minutes: 15,
      status: "auto",
      body: (
        <>
          {pipeline}
          <ActionItems
            items={notes.actionItems}
            readOnly={locked}
            onChange={(items) => change("actionItems", items)}
          />
        </>
      ),
    },
    {
      id: "projects",
      title: "Project updates & utilization",
      short: "Projects",
      minutes: 15,
      status: filled("projectUpdates"),
      body: (
        <>
          <h3>Project updates</h3>
          {list("projectUpdates", "Project updates", "e.g. Ritz Carlton – scan moved to Dec 8")}
          {outstanding ? <div className={styles.outstanding}>{outstanding}</div> : null}
          {utilization}
        </>
      ),
    },
    {
      id: "initiatives",
      title: "Special initiatives",
      short: "Initiatives",
      minutes: 5,
      status: filled("specialInitiatives"),
      body: list("specialInitiatives", "Special initiatives", "e.g. Client portal beta"),
    },
    {
      id: "technology",
      title: "Technology & equipment",
      short: "Tech",
      minutes: 3,
      status: filled("technology"),
      body: list("technology", "Technology & equipment", "e.g. New IVION release"),
    },
    {
      id: "breakouts",
      title: "Breakout sessions",
      short: "Breakouts",
      minutes: 2,
      status: filled("breakouts"),
      body: list("breakouts", "Breakout sessions", "e.g. Archiving data"),
    },
  ];
  const totalMinutes = sections.reduce((sum, section) => sum + section.minutes, 0);
  const ready = sections.filter((section) => section.status !== "empty").length;
  /** Covered: passed while presenting, or the whole agenda once the meeting is marked held. */
  const toneOf = (index: number): Tone => {
    if (meeting.held || index < reached) return "done";
    if (!presenting && !locked && sections[index].status === "empty") return "todo";
    return "neutral";
  };
  const statusLabel = (index: number): string => {
    const section = sections[index];
    if (meeting.held || index < reached) return "✓ Covered";
    if (section.status === "empty") return "To fill in";
    if (section.status === "filled") return "✓ Ready";
    return "Fills itself";
  };
  const firstEmpty = sections.find((section) => section.status === "empty") ?? null;
  const emptyCount = sections.filter((section) => section.status === "empty").length;

  const go = (index: number) => {
    const next = Math.min(Math.max(index, 0), sections.length - 1);
    setCurrent(next);
    setReached((furthest) => Math.max(furthest, next));
    setSectionStarted(Date.now());
    if (presenting) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Presenter mode: a one-second clock for the section timer.
  useEffect(() => {
    if (!presenting) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [presenting]);

  // Presenter mode: arrow keys move between sections (not while typing), Esc exits.
  useEffect(() => {
    if (!presenting) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, [contenteditable]");
      if (event.key === "Escape") setPresenting(false);
      if (typing) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") go(current + 1);
      if (event.key === "ArrowLeft" || event.key === "PageUp") go(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const elapsed = Math.max(0, Math.floor((now - sectionStarted) / 1000));
  const active = sections[current];
  const overTime = elapsed > active.minutes * 60;

  const status =
    state.kind === "saving"
      ? "Saving…"
      : state.kind === "error"
        ? state.message
        : state.kind === "dirty"
          ? "Editing…"
          : "Edits save automatically";
  const savedLine = saved
    ? `Last saved by ${saved.by ?? "someone"} at ${timeLabel(saved.at)}`
    : carriedFrom
      ? "Nothing entered for this week · open items carried over from last meeting"
      : "Nothing entered for this week";

  return (
    <div className={styles.workspace} data-presenting={presenting}>
      <Confetti burst={burst} />
      {/* Print only: compact header with the key numbers on one line. */}
      <div className={styles.printHeader}>
        <strong>Prologue All-Hands · {weekLabel}</strong>
        <span>
          Host: {host} · Next week: {nextWeekHost}
          {meeting.snapshotLabel ? ` · ${meeting.snapshotLabel}` : ""}
        </span>
        <span>{keyNumbers}</span>
      </div>
      <header className={styles.pageHeader}>
        <div className={styles.pageTitle}>
          <p className={styles.eyebrow}>Monday all-hands · 10:00–11:00 · breakout 11:00–11:30</p>
          <h1>{weekLabel}</h1>
          <p className={styles.savedLine}>{savedLine}</p>
          {meeting.snapshotLabel ? (
            <p className={styles.snapshotLine}>
              {meeting.snapshotLabel}
              {locked ? " · notes locked" : " · notes open for edits"}
            </p>
          ) : null}
        </div>
        <div className={styles.pageActions}>
          <span className={styles.saveStatus} data-state={state.kind} role="status">
            {locked ? "Read-only" : status}
          </span>
          {/* Grouped: week, meeting actions, then the quieter links. While presenting only the
              exit button stays, so the room sees the agenda rather than the toolbar. */}
          {presenting ? null : (
            <span className={styles.actionGroup}>
              <Link className={styles.ghostButton} href={previousWeekHref}>
                ← Previous week
              </Link>
              <Link className={styles.ghostButton} href={nextWeekHref}>
                Next week →
              </Link>
              {thisWeekHref ? (
                <Link className={styles.ghostButton} href={thisWeekHref}>
                  This week
                </Link>
              ) : null}
            </span>
          )}
          <span className={styles.actionGroup}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setPresenting((value) => !value);
                setSectionStarted(Date.now());
                setNow(Date.now());
              }}
            >
              {presenting ? "Exit presenting" : `▶ Present · ${totalMinutes} min`}
            </button>
            {presenting ? null : (
              <>
                {!meeting.held || !locked ? (
                  <button
                    type="button"
                    className={styles.ghostButton}
                    disabled={meetingPending}
                    onClick={() => markHeld(true)}
                    title="Saves this week's numbers and notes as shown, then locks the week"
                  >
                    {meetingPending
                      ? "Saving…"
                      : meeting.held
                        ? "Save and lock notes"
                        : "Mark meeting held"}
                  </button>
                ) : null}
                {meeting.held ? (
                  <a className={styles.ghostButton} href={mailto}>
                    Email summary to team
                  </a>
                ) : null}
                <button
                  type="button"
                  className={styles.ghostButton}
                  aria-expanded={printTip}
                  onClick={() => setPrintTip((value) => !value)}
                >
                  {meeting.held ? "Download PDF" : "Print"}
                </button>
              </>
            )}
          </span>
          {presenting ? null : (
            <span className={styles.actionGroup}>
              {meeting.held && locked && meeting.canUnlock ? (
                <button
                  type="button"
                  className={styles.settingsLink}
                  disabled={meetingPending}
                  onClick={unlock}
                >
                  Unlock
                </button>
              ) : null}
              <Link className={styles.settingsLink} href={archiveHref}>
                Archive
              </Link>
              <Link className={styles.settingsLink} href={historyHref}>
                History
              </Link>
              {settingsHref ? (
                <Link className={styles.settingsLink} href={settingsHref}>
                  Settings
                </Link>
              ) : null}
            </span>
          )}
        </div>
        {printTip ? (
          <div className={styles.printTip} role="note">
            <span>
              Tip: in the print dialog choose <b>Save as PDF</b> if you want a file, and turn off{" "}
              <b>Headers and footers</b> (under More settings). The page prints its own footer with
              page numbers.
            </span>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setPrintTip(false);
                window.setTimeout(() => window.print(), 50);
              }}
            >
              Print now
            </button>
          </div>
        ) : null}
        {meetingMessage ? (
          <p className={styles.meetingMessage} role="alert">
            {meetingMessage}
          </p>
        ) : null}
        <p className={styles.celebration} role="status">
          {celebration}
        </p>
      </header>

      {presenting || meeting.held || locked ? null : (
        <p className={styles.nextStep} data-ready={emptyCount === 0} role="status">
          {firstEmpty ? (
            <>
              <strong>
                {emptyCount} section{emptyCount === 1 ? "" : "s"} to fill in before the meeting.
              </strong>{" "}
              <a href={`#section-${firstEmpty.id}`}>Start with {firstEmpty.title} ↓</a>
            </>
          ) : (
            <>
              <strong>Everything is ready.</strong> Press <b>Present</b> to start the meeting.
            </>
          )}
        </p>
      )}

      <section className={styles.hero} aria-label="This week at a glance">
        <div className={styles.hostCard}>
          <small>Hosting this week</small>
          <strong className={styles.hostBadge}>{host}</strong>
          <span>
            {notes.hostOverride.trim() ? `Covering for ${scheduledHost} · ` : ""}
            Next week: {nextWeekHost}
          </span>
          <label className={styles.hostOverride}>
            <span>Someone covering?</span>
            <input
              type="text"
              value={notes.hostOverride}
              placeholder="e.g. KEK"
              maxLength={40}
              disabled={locked}
              onChange={(event) => change("hostOverride", event.target.value)}
            />
          </label>
        </div>
        {glance}
      </section>

      <nav className={styles.agendaBar} aria-label="Agenda">
        <ol>
          {sections.map((section, index) => (
            <li key={section.id}>
              <a
                data-tone={toneOf(index)}
                data-status={section.status}
                href={`#section-${section.id}`}
                aria-current={presenting && index === current ? "step" : undefined}
                onClick={(event) => {
                  if (presenting) {
                    event.preventDefault();
                    go(index);
                  }
                }}
              >
                <b>{index + 1}</b>
                <span className={styles.fullName}>{section.title}</span>
                <span className={styles.shortName}>{section.short}</span>
                <small data-status={section.status}>
                  {section.status === "filled"
                    ? "✓"
                    : section.status === "empty"
                      ? "to fill in"
                      : ""}
                </small>
              </a>
            </li>
          ))}
        </ol>
        <p className={styles.readyCount}>
          <strong>
            {ready} of {sections.length}
          </strong>{" "}
          ready
        </p>
      </nav>

      {presenting && current === 0 ? (
        <section className={styles.spotlight} aria-label="Today's host">
          <small>Good morning, Prologue. Hosting today</small>
          <strong>{host}</strong>
          <span>Next week: {nextWeekHost}</span>
        </section>
      ) : null}

      <div className={styles.agenda}>
        {sections.map((section, index) => (
          <section
            key={section.id}
            id={`section-${section.id}`}
            className={styles.block}
            data-tone={toneOf(index)}
            data-active={!presenting || index === current}
            data-empty={section.status === "empty"}
          >
            <header className={styles.blockHeader}>
              <span className={styles.number}>{index + 1}</span>
              <h2>{section.title}</h2>
              <span className={styles.blockStatus}>{statusLabel(index)}</span>
              <small>{section.minutes} min</small>
            </header>
            {section.body}
          </section>
        ))}
      </div>

      {emptyTitles.length ? (
        <p className={styles.printOnly}>Nothing this week: {emptyTitles.join(", ")}.</p>
      ) : null}

      {presenting ? (
        <div className={styles.presenter} role="region" aria-label="Presenter controls">
          <button type="button" onClick={() => go(current - 1)} disabled={current === 0}>
            ← Back
          </button>
          <div>
            <strong>
              {current + 1} / {sections.length} · {active.title}
            </strong>
            <span data-over={overTime}>
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")} of {active.minutes}
              :00
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (current === sections.length - 1) {
                setReached(sections.length);
                setPresenting(false);
                // The week under way is recorded as held; notes stay editable.
                if (autoHold && !locked) markHeld(false);
                else setBurst((value) => value + 1);
              } else go(current + 1);
            }}
          >
            {current === sections.length - 1 ? "Finish ✓" : "Next →"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
