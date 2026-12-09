"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";
import { saveAgendaNotes } from "@/app/all-hands/actions";
import { markMeetingHeld, unlockMeeting } from "@/app/all-hands/meeting-actions";
import {
  hasItems,
  LIST_SECTIONS,
  NOTHING_THIS_WEEK,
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

/** Items longer than this are hard to read on the meeting screen. */
const LONG_ITEM = 140;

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
      <em>From last week</em>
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
          <li key={item.id} data-carried={Boolean(item.fromWeek)}>
            {item.text}
            {item.fromWeek ? <small className={styles.carriedTag}> · from last week</small> : null}
          </li>
        ))}
      </ul>
    ) : (
      <p className={styles.muted}>Nothing this week.</p>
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
            {item.text.length > LONG_ITEM ? (
              <small className={styles.lengthHint}>
                Long for the screen: try to keep it under {LONG_ITEM} characters.
              </small>
            ) : null}
          </li>
        ))}
      </ul>
      <div className={styles.listActions}>
        <button type="button" className={styles.addButton} onClick={() => add(rows.length - 1)}>
          + Add {items.length ? "another" : "an item"}
        </button>
        {hasItems(items) ? null : (
          <button
            type="button"
            className={styles.nothingButton}
            onClick={() => onChange([{ id: newId(), text: NOTHING_THIS_WEEK }])}
          >
            Nothing this week
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Drafts from Teamwork for projects that need action. Add puts the line in the list to edit;
 * Dismiss hides it for now. Lines already in the list are not offered again.
 */
function Suggestions({
  suggestions,
  existing,
  onAdd,
}: {
  suggestions: string[];
  existing: ListItem[];
  onAdd: (text: string) => void;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const taken = new Set(existing.map((item) => item.text.trim()));
  const offered = suggestions.filter((text) => !taken.has(text) && !dismissed.includes(text));
  if (!offered.length) return null;
  return (
    <div className={styles.suggestions}>
      <p>Suggested from Teamwork (projects that need action):</p>
      <ul>
        {offered.map((text) => (
          <li key={text}>
            <span>{text}</span>
            <button type="button" onClick={() => onAdd(text)}>
              + Add
            </button>
            <button
              type="button"
              data-dismiss
              onClick={() => setDismissed((list) => [...list, text])}
            >
              Dismiss
            </button>
          </li>
        ))}
      </ul>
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
 * What a section needs, stated in words (shared design rules): to fill in, fills itself, ready,
 * or covered in the meeting.
 */
/** review: only last week's carried items so far; manual: fills itself but its data is down. */
type SectionState = "todo" | "review" | "manual" | "auto" | "ready" | "covered";

type Piece = "action" | "brand" | "navy";
const CONFETTI_PIECES: Piece[] = ["action", "brand", "navy"];

/** Lucide icons (pencil, refresh-cw, check) at 16px, drawn in the text colour. */
function ChevronDown() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function StateIcon({ state }: { state: SectionState }) {
  const paths =
    state === "todo"
      ? [
          "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
          "m15 5 4 4",
        ]
      : state === "review"
        ? ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2"]
        : state === "manual"
          ? ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"]
          : state === "auto"
            ? [
                "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
                "M21 3v5h-5",
                "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
                "M8 16H3v5",
              ]
            : ["M20 6 9 17l-5-5"];
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** Where each typed list lives on the page, for the review's Edit links. */
const SECTION_ID: Record<ListSectionKey, string> = {
  missionMoment: "mission",
  announcements: "announcements",
  projectUpdates: "projects",
  specialInitiatives: "initiatives",
  technology: "technology",
  breakouts: "breakouts",
};

const STATE_LABEL: Record<SectionState, string> = {
  todo: "To fill in",
  review: "Review carried items",
  manual: "Walk through by hand",
  auto: "Fills itself",
  ready: "Ready",
  covered: "Covered",
};

type ConfettiPiece = {
  id: number;
  left: number;
  delay: number;
  piece: Piece;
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
      piece: CONFETTI_PIECES[i % CONFETTI_PIECES.length],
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
          data-piece={piece.piece}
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
  /**
   * "filled" / "empty" for typed sections, "review" when only last week's carried items are there,
   * "auto" for sections that fill themselves and "manual" when that data could not load.
   */
  status: "filled" | "empty" | "review" | "auto" | "manual";
  /** What to write, shown under the title of a section people fill in. */
  hint?: string;
  body: ReactNode;
};

const PHONE_QUERY = "(max-width: 700px)";
const subscribePhone = (onChange: () => void) => {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isPhone = () => window.matchMedia(PHONE_QUERY).matches;
const notPhone = () => false;
/** The section named in the address (#section-projects → ["projects"]), if any. */
const hashSection = (): string[] => {
  if (typeof window === "undefined") return [];
  const match = /^#section-(.+)$/.exec(window.location.hash);
  return match ? [decodeURIComponent(match[1])] : [];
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
  projectSuggestions = [],
  archiveHref,
  historyHref,
  meeting,
  keyNumbers,
  emailSubject,
  emailBody,
  pipelineOk = true,
  freshness = null,
  hostNames = {},
}: {
  /** Initials to full names, so the host shows as a person. Missing names show initials only. */
  hostNames?: Record<string, string>;
  /** False when the HubSpot pipeline could not load: the section is walked through by hand. */
  pipelineOk?: boolean;
  /** When Teamwork last synced, for live weeks; stale when it is out of date. */
  freshness?: { text: string; stale: boolean } | null;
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
  /** One-line drafts for projects that need action, from Teamwork. */
  projectSuggestions?: string[];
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
  // Finishing records the meeting as held, so the last button asks once more before it does.
  // The end of the meeting: everyone reviews the notes, then Save and archive marks it held.
  const [reviewing, setReviewing] = useState(false);
  const pendingRecap = useRef<{ minutes: number; sections: number; actions: number } | null>(null);
  // When this presentation started, and what the room got through: shown once at Finish.
  const [meetingStarted, setMeetingStarted] = useState<number | null>(null);
  const [recap, setRecap] = useState<{ minutes: number; sections: number; actions: number } | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());
  // On a phone every section expanded makes a very long page, so sections start collapsed and
  // open with their title. The one named in the address (#section-…) opens by itself.
  const phone = useSyncExternalStore(subscribePhone, isPhone, notPhone);
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(hashSection()));
  // The section on screen while scrolling (not presenting), marked "you are here" in the bar.
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    const onHash = () => {
      const id = hashSection();
      if (id.length) setOpenSections((open) => new Set([...open, ...id]));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // The browser jumps to #section-… before the other sections collapse, so jump again after.
  useEffect(() => {
    if (!phone) return;
    const [id] = hashSection();
    if (id) document.getElementById(`section-${id}`)?.scrollIntoView();
  }, [phone]);
  const toggleSection = (id: string) =>
    setOpenSections((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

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
      // Presenting: the room reads the notes as text, not an editor. Action items stay editable,
      // because they are what the meeting decides.
      readOnly={locked || presenting}
      onChange={(items) => change(key, items)}
    />
  );

  /**
   * Saves pending notes, then snapshots the week. The button locks it; finishing a presentation
   * leaves the notes open so they can still be corrected.
   */
  /** Saves, marks the week held (snapshot) and, by default, locks it. Resolves true on success. */
  const markHeld = (lock = true) =>
    new Promise<boolean>((resolve) =>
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
        resolve(result.ok);
      }),
    );
  const unlock = () =>
    startMeetingTransition(async () => {
      const result = await unlockMeeting(weekStart).catch(
        () => ({ ok: false, message: "Couldn't unlock. Try again." }) as const,
      );
      setMeetingMessage(result.ok ? null : result.message);
      if (result.ok) router.refresh();
    });
  const mailto = `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
  const reviewCarried = LIST_SECTIONS.reduce(
    (sum, section) =>
      sum + notes[section.key].filter((item) => item.fromWeek && item.text.trim()).length,
    0,
  );
  const emptyTitles = LIST_SECTIONS.filter((section) => !hasItems(notes[section.key])).map(
    (section) => section.title,
  );
  // Ready means someone wrote or kept something this week: items carried from last week only
  // count once they are kept (or ticked done), so "8 of 9 ready" is never a leftover.
  const filled = (key: ListSectionKey): AgendaSection["status"] => {
    const items = notes[key];
    // Last week's items still waiting for Keep or Done keep the section in review, even when
    // something new was added, so nothing old reaches the room unreviewed.
    if (hasItems(items.filter((item) => item.fromWeek))) return "review";
    return hasItems(items) ? "filled" : "empty";
  };
  const host = notes.hostOverride.trim() || scheduledHost;

  const sections: AgendaSection[] = [
    {
      id: "mission",
      title: "Mission Moment",
      short: "Mission",
      minutes: 5,
      status: filled("missionMoment"),
      hint: "One short story: the client, what happened, and a quote if you have one.",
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
      hint: "Office news, closures and requests. One per line.",
      body: list("announcements", "Announcements & requests", "e.g. Office closed Friday"),
    },
    {
      id: "pipeline",
      title: "Pipeline",
      hint: "Deals to follow up this week, with who will do it.",
      short: "Pipeline",
      minutes: 15,
      status: pipelineOk ? "auto" : "manual",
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
      hint: "One line per project: what changed and what happens next.",
      short: "Projects",
      minutes: 15,
      status: filled("projectUpdates"),
      body: (
        <>
          <h3>Project updates</h3>
          {locked || presenting ? null : (
            <Suggestions
              suggestions={projectSuggestions}
              existing={notes.projectUpdates}
              onAdd={(text) =>
                change("projectUpdates", [
                  ...notes.projectUpdates.filter((item) => item.text.trim()),
                  { id: newId(), text },
                ])
              }
            />
          )}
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
      hint: "Internal projects and their next step.",
      body: list("specialInitiatives", "Special initiatives", "e.g. Client portal beta"),
    },
    {
      id: "technology",
      title: "Technology & equipment",
      short: "Tech",
      minutes: 3,
      status: filled("technology"),
      hint: "New tools, releases or equipment the team should know about.",
      body: list("technology", "Technology & equipment", "e.g. New IVION release"),
    },
    {
      id: "breakouts",
      title: "Breakout sessions",
      short: "Breakouts",
      minutes: 2,
      status: filled("breakouts"),
      hint: "Topics for the 11:00 breakout. One per line.",
      body: list("breakouts", "Breakout sessions", "e.g. Archiving data"),
    },
  ];
  const totalMinutes = sections.reduce((sum, section) => sum + section.minutes, 0);
  const ready = sections.filter(
    (section) => section.status !== "empty" && section.status !== "review",
  ).length;
  /**
   * One state per section, used by the agenda chip, the section header and Up next alike.
   * Covered: passed in this presentation, or the whole agenda once the meeting is marked held.
   */
  const stateOf = (index: number): SectionState => {
    if (meeting.held || (presenting && index < reached)) return "covered";
    const status = sections[index].status;
    if (!locked && status === "empty") return "todo";
    if (!locked && status === "review") return "review";
    if (status === "manual") return "manual";
    return status === "auto" ? "auto" : "ready";
  };
  const needsWork = sections.filter(
    (section) => section.status === "empty" || section.status === "review",
  );
  const emptyCount = sections.filter((section) => section.status === "empty").length;
  const reviewCount = needsWork.length - emptyCount;
  const firstToDo = needsWork[0] ?? null;

  const go = (index: number) => {
    const next = Math.min(Math.max(index, 0), sections.length - 1);
    const move = () => {
      setCurrent(next);
      setReached((furthest) => Math.max(furthest, next));
      setSectionStarted(Date.now());
    };
    // Presenting: a short crossfade between sections where the browser supports it (and motion
    // is welcome); otherwise the section simply changes.
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (presenting && !calm && next !== current && "startViewTransition" in document) {
      document.startViewTransition(() => flushSync(move));
    } else move();
    if (presenting) window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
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

  // The app header is sticky and its height changes with the width, so the agenda bar sticks
  // just below it instead of sliding underneath.
  const workspaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".app-header");
    const root = workspaceRef.current;
    if (!header || !root || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      const sticky = getComputedStyle(header).position === "sticky";
      root.style.setProperty("--ah-sticky-top", sticky ? `${header.offsetHeight}px` : "0px");
      const bar = root.querySelector<HTMLElement>('nav[aria-label="Agenda"]');
      root.style.setProperty("--ah-bar-height", `${bar?.offsetHeight ?? 0}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    const bar = root.querySelector<HTMLElement>('nav[aria-label="Agenda"]');
    if (bar) observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // Scrolling: you are in the last section whose top has passed the bottom of the agenda bar.
  const sectionIds = sections.map((section) => section.id).join(" ");
  useEffect(() => {
    if (presenting) return;
    const root = workspaceRef.current;
    const bar = root?.querySelector('nav[aria-label="Agenda"]');
    if (!root || !bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const ids = sectionIds.split(" ");
      // At the very bottom the last section is the one you are reading, even if it is short.
      const atBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setHere(ids.at(-1) ?? null);
        return;
      }
      // Otherwise: the last section whose top has passed a line a third of the way down the
      // screen (never above the agenda bar), so the marker moves as a section fills the view.
      const line = Math.max(bar.getBoundingClientRect().bottom + 24, window.innerHeight * 0.35);
      let found: string | null = null;
      for (const id of ids) {
        const element = document.getElementById(`section-${id}`);
        if (element && element.getBoundingClientRect().top <= line) found = id;
      }
      setHere(found);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [presenting, sectionIds]);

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
    <div className={styles.workspace} data-presenting={presenting} ref={workspaceRef}>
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
          {freshness ? (
            <p className={styles.freshness} data-stale={freshness.stale}>
              {freshness.text}
            </p>
          ) : null}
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
                setReviewing(false);
                setRecap(null);
                if (!presenting && meetingStarted === null) setMeetingStarted(Date.now());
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
                    aria-expanded={reviewing}
                    onClick={() => {
                      setReviewing(true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    title="Review the notes, then save and archive the meeting"
                  >
                    {meetingPending
                      ? "Saving…"
                      : meeting.held
                        ? "Review and lock notes"
                        : "Review and archive"}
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
        {recap && !presenting ? (
          <section className={styles.recap} aria-label="Meeting recap">
            <strong>That&apos;s a wrap.</strong>
            <span>
              {recap.sections} sections in {recap.minutes} min
              {recap.actions
                ? ` · ${recap.actions} action item${recap.actions === 1 ? "" : "s"} to follow up`
                : " · no open action items"}
              {` · next week: ${nextWeekHost}`}
            </span>
            <Link className={styles.recapNext} href={nextWeekHref}>
              Next week&apos;s agenda →
            </Link>
            <button type="button" onClick={() => setRecap(null)}>
              Close
            </button>
          </section>
        ) : null}
      </header>
      {reviewing && !presenting ? (
        <section className={styles.review} aria-labelledby="review-title">
          <div className={styles.reviewHead}>
            <h2 id="review-title">Review the notes, then archive the meeting</h2>
            <p>
              Saving marks this week held, keeps a snapshot of the numbers as they are now and locks
              the notes. An admin can unlock them later.
            </p>
          </div>
          <dl className={styles.reviewList}>
            <div>
              <dt>Host</dt>
              <dd>
                {host}
                {hostNames[host.toUpperCase()] ? ` · ${hostNames[host.toUpperCase()]}` : ""} · next
                week {nextWeekHost}
              </dd>
            </div>
            {LIST_SECTIONS.map((section) => {
              const items = notes[section.key].filter((item) => item.text.trim());
              return (
                <div key={section.key}>
                  <dt>
                    {section.title} <a href={`#section-${SECTION_ID[section.key]}`}>Edit</a>
                  </dt>
                  <dd>
                    {items.length ? (
                      <ul>
                        {items.map((item) => (
                          <li key={item.id} data-carried={Boolean(item.fromWeek)}>
                            {item.text}
                            {item.fromWeek ? (
                              <small> · from last week, not yet kept or closed</small>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className={styles.muted}>Nothing this week.</span>
                    )}
                  </dd>
                </div>
              );
            })}
            <div>
              <dt>
                Action items <a href="#section-pipeline">Edit</a>
              </dt>
              <dd>
                {notes.actionItems.some((item) => item.text.trim()) ? (
                  <ul>
                    {notes.actionItems
                      .filter((item) => item.text.trim())
                      .map((item) => (
                        <li key={item.id}>
                          {item.done ? "Done: " : "Open: "}
                          {item.text}
                        </li>
                      ))}
                  </ul>
                ) : (
                  <span className={styles.muted}>No action items.</span>
                )}
              </dd>
            </div>
          </dl>
          {reviewCarried ? (
            <p className={styles.reviewWarn}>
              {reviewCarried} item{reviewCarried === 1 ? " is" : "s are"} from last week and not yet
              kept or closed. {reviewCarried === 1 ? "It" : "They"} will be archived as{" "}
              {reviewCarried === 1 ? "it is" : "they are"}.
            </p>
          ) : null}
          <div className={styles.reviewActions}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={meetingPending}
              onClick={async () => {
                const ok = await markHeld(true);
                if (ok) {
                  setReviewing(false);
                  if (pendingRecap.current) setRecap(pendingRecap.current);
                  pendingRecap.current = null;
                }
              }}
            >
              {meetingPending ? "Saving…" : "Save and archive meeting"}
            </button>
            <button
              type="button"
              className={styles.ghostButton}
              disabled={meetingPending}
              onClick={() => {
                setReviewing(false);
                pendingRecap.current = null;
              }}
            >
              Back to the meeting
            </button>
          </div>
        </section>
      ) : null}

      {presenting || meeting.held || locked ? null : (
        <p className={styles.nextStep} data-ready={needsWork.length === 0} role="status">
          {firstToDo ? (
            <>
              <strong>
                {[
                  emptyCount
                    ? `${emptyCount} section${emptyCount === 1 ? "" : "s"} to fill in`
                    : null,
                  reviewCount ? `${reviewCount} with last week’s items to keep or close` : null,
                ]
                  .filter(Boolean)
                  .join(" and ")}{" "}
                before the meeting.
              </strong>{" "}
              <a href={`#section-${firstToDo.id}`}>
                {firstToDo.status === "review" ? "Review" : "Fill in"} {firstToDo.title} ↓
              </a>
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
          <span className={styles.hostIdentity}>
            <strong className={styles.hostBadge}>{host}</strong>
            {hostNames[host.toUpperCase()] ? (
              <span className={styles.hostName}>{hostNames[host.toUpperCase()]}</span>
            ) : null}
          </span>
          <span>
            {notes.hostOverride.trim() ? `Covering for ${scheduledHost} · ` : ""}
            Next week: {nextWeekHost}
            {hostNames[nextWeekHost] ? ` (${hostNames[nextWeekHost]})` : ""}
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
                data-state={stateOf(index)}
                data-status={section.status}
                href={`#section-${section.id}`}
                aria-current={
                  presenting
                    ? index === current
                      ? "step"
                      : undefined
                    : here === section.id
                      ? "location"
                      : undefined
                }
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
                <small data-state={stateOf(index)}>
                  {
                    {
                      todo: "to fill in",
                      review: "review",
                      manual: "by hand",
                      auto: "",
                      ready: section.status === "filled" ? "✓" : "",
                      covered: "✓",
                    }[stateOf(index)]
                  }
                </small>
              </a>
            </li>
          ))}
        </ol>
        <p className={styles.readyCount}>
          <span className={styles.readyMeter} aria-hidden="true">
            <span style={{ width: `${(ready / sections.length) * 100}%` }} />
          </span>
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
          {hostNames[host.toUpperCase()] ? (
            <span className={styles.spotlightName}>{hostNames[host.toUpperCase()]}</span>
          ) : null}
          <span>
            Next week: {nextWeekHost}
            {hostNames[nextWeekHost] ? ` (${hostNames[nextWeekHost]})` : ""}
          </span>
        </section>
      ) : null}

      <div className={styles.agenda}>
        {sections.map((section, index) => (
          <section
            key={section.id}
            id={`section-${section.id}`}
            className={styles.block}
            data-state={stateOf(index)}
            data-active={!presenting || index === current}
            data-empty={section.status === "empty"}
          >
            <header className={styles.blockHeader}>
              <span className={styles.number}>{index + 1}</span>
              <h2>
                {phone && !presenting ? (
                  <button
                    type="button"
                    className={styles.blockToggle}
                    aria-expanded={openSections.has(section.id)}
                    aria-controls={`section-body-${section.id}`}
                    onClick={() => toggleSection(section.id)}
                  >
                    {section.title}
                  </button>
                ) : (
                  section.title
                )}
              </h2>
              <span className={styles.blockStatus}>
                <StateIcon state={stateOf(index)} />
                {STATE_LABEL[stateOf(index)]}
              </span>
              <small>{section.minutes} min</small>
            </header>
            <div
              id={`section-body-${section.id}`}
              className={styles.blockBody}
              hidden={phone && !presenting && !openSections.has(section.id)}
            >
              {section.hint && !locked ? (
                <p className={styles.sectionHint}>{section.hint}</p>
              ) : null}
              {section.body}
              {sections[index + 1] ? (
                <a className={styles.upNext} href={`#section-${sections[index + 1].id}`}>
                  <span>Up next</span>
                  <b data-state={stateOf(index + 1)}>{index + 2}</b>
                  <strong>{sections[index + 1].title}</strong>
                  <small>{sections[index + 1].minutes} min</small>
                  <ChevronDown />
                </a>
              ) : null}
            </div>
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
            {/* Read out when the section changes; the ticking timer stays outside it. */}
            <strong aria-live="polite" aria-atomic="true">
              {current + 1} / {sections.length} · {active.title}
            </strong>
            <span data-over={overTime}>
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")} of {active.minutes}
              :00
            </span>
            {/* The section's minutes as a ribbon: fills as time passes, amber in the last fifth,
                hatched once over. The words above stay the source of truth. */}
            <span
              className={styles.timeRibbon}
              aria-hidden="true"
              data-phase={overTime ? "over" : elapsed > active.minutes * 60 * 0.8 ? "late" : "on"}
            >
              <span style={{ width: `${Math.min(elapsed / (active.minutes * 60), 1) * 100}%` }} />
            </span>
            <small className={styles.presenterNext}>
              {sections[current + 1] ? `Up next: ${sections[current + 1].title}` : "Last section"}
            </small>
          </div>
          {current === sections.length - 1 ? (
            <button
              type="button"
              className={styles.finishButton}
              onClick={() => {
                const summary = {
                  minutes: Math.max(
                    1,
                    Math.round((Date.now() - (meetingStarted ?? sectionStarted)) / 60000),
                  ),
                  sections: sections.length,
                  actions: notes.actionItems.filter((item) => item.text.trim() && !item.done)
                    .length,
                };
                setReached(sections.length);
                setPresenting(false);
                setMeetingStarted(null);
                window.scrollTo({ top: 0 });
                // The week under way ends with a review of the notes; Save and archive marks it
                // held. A rehearsal or another week just finishes.
                if (autoHold && !locked) {
                  pendingRecap.current = summary;
                  setReviewing(true);
                } else {
                  setRecap(summary);
                  setBurst((value) => value + 1);
                }
              }}
            >
              Finish meeting
            </button>
          ) : (
            <button type="button" onClick={() => go(current + 1)}>
              Next →
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
