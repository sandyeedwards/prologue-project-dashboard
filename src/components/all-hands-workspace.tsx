"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { saveAgendaNotes } from "@/app/all-hands/actions";
import {
  hasItems,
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
}: {
  label: string;
  items: ListItem[];
  onChange: (items: ListItem[]) => void;
  placeholder: string;
}) {
  const { focusId, setFocusId } = useFocusNew();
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
}: {
  items: ActionItem[];
  onChange: (items: ActionItem[]) => void;
}) {
  const { focusId, setFocusId } = useFocusNew();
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

function NoteText({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.max(element.scrollHeight, 56)}px`;
  }, [value]);
  return (
    <label className={styles.note}>
      <span>{label}</span>
      <textarea
        ref={ref}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className={styles.printText} aria-hidden="true">
        {value.trim()}
      </div>
    </label>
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
  pipeline,
  utilization,
}: {
  weekStart: string;
  weekLabel: string;
  previousWeekHref: string;
  nextWeekHref: string;
  /** Admins only: link to All-Hands settings. */
  settingsHref: string | null;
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
  pipeline: ReactNode;
  utilization: ReactNode;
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
  const [sectionStarted, setSectionStarted] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  const change = <K extends keyof AllHandsNotes>(key: K, value: AllHandsNotes[K]) => {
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
      onChange={(items) => change(key, items)}
    />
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
      status: notes.calendar.trim() || notes.longRange.trim() ? "filled" : "auto",
      body: (
        <>
          <div className={styles.twoCol}>
            <NoteText
              label="WFH / PTO this week"
              value={notes.calendar}
              placeholder="e.g. Tue – AEE WFH"
              onChange={(value) => change("calendar", value)}
            />
            <NoteText
              label="Long range"
              value={notes.longRange}
              placeholder="e.g. CPS – Dec 2–4"
              onChange={(value) => change("longRange", value)}
            />
          </div>
          {weekAhead}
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

  const go = (index: number) => {
    setCurrent(Math.min(Math.max(index, 0), sections.length - 1));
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
      ? "Not saved yet this week · open items carried over from last meeting"
      : "Not saved yet this week";

  return (
    <div className={styles.workspace} data-presenting={presenting}>
      <header className={styles.pageHeader}>
        <div className={styles.pageTitle}>
          <p className={styles.eyebrow}>Monday all-hands · 10:00–11:00 · breakout 11:00–11:30</p>
          <h1>{weekLabel}</h1>
          <p className={styles.savedLine}>{savedLine}</p>
        </div>
        <div className={styles.pageActions}>
          <span className={styles.saveStatus} data-state={state.kind} role="status">
            {status}
          </span>
          <Link className={styles.ghostButton} href={previousWeekHref}>
            ← Previous week
          </Link>
          <Link className={styles.ghostButton} href={nextWeekHref}>
            Next week →
          </Link>
          <button type="button" className={styles.ghostButton} onClick={() => window.print()}>
            Print
          </button>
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
          {settingsHref ? (
            <Link className={styles.settingsLink} href={settingsHref}>
              Settings
            </Link>
          ) : null}
        </div>
      </header>

      <section className={styles.hero} aria-label="This week at a glance">
        <div className={styles.hostCard}>
          <small>Hosting this week</small>
          <strong>{host}</strong>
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
                  {section.status === "filled" ? "✓" : section.status === "empty" ? "empty" : ""}
                </small>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className={styles.agenda}>
        {sections.map((section, index) => (
          <section
            key={section.id}
            id={`section-${section.id}`}
            className={styles.block}
            data-active={!presenting || index === current}
            data-empty={section.status === "empty"}
          >
            <header className={styles.blockHeader}>
              <span className={styles.number}>{index + 1}</span>
              <h2>{section.title}</h2>
              <small>{section.minutes} min</small>
            </header>
            {section.body}
          </section>
        ))}
      </div>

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
            onClick={() =>
              current === sections.length - 1 ? setPresenting(false) : go(current + 1)
            }
          >
            {current === sections.length - 1 ? "Finish ✓" : "Next →"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
