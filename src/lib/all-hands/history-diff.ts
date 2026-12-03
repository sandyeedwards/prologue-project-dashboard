import { LIST_SECTIONS, type AllHandsNotes, type ListSectionKey } from "./agenda";

/**
 * What one save changed against the save before it, for the notes history page. Items are
 * compared by their trimmed text: a reworded item reads as one removed and one added.
 */
export type ItemChange = "added" | "unchanged";

export type SectionDiff = {
  key: ListSectionKey;
  title: string;
  items: Array<{ id: string; text: string; change: ItemChange }>;
  removed: string[];
};

export type ActionItemDiff = {
  items: Array<{ id: string; text: string; done: boolean; change: ItemChange | "completed" }>;
  removed: string[];
};

export type NotesDiff = {
  sections: SectionDiff[];
  actionItems: ActionItemDiff;
  calendarChanged: boolean;
  longRangeChanged: boolean;
  added: number;
  removed: number;
  /** False for the oldest save, which has nothing to compare with. */
  compared: boolean;
};

function texts(items: readonly { text: string }[]): string[] {
  return items.map((item) => item.text.trim()).filter(Boolean);
}

export function diffNotes(current: AllHandsNotes, previous: AllHandsNotes | null): NotesDiff {
  let added = 0;
  let removed = 0;
  const sections = LIST_SECTIONS.map((section): SectionDiff => {
    const before = new Set(previous ? texts(previous[section.key]) : []);
    const now = current[section.key].filter((item) => item.text.trim());
    const nowTexts = new Set(texts(now));
    const items = now.map((item) => {
      const change: ItemChange = previous && !before.has(item.text.trim()) ? "added" : "unchanged";
      if (change === "added") added += 1;
      return { id: item.id, text: item.text.trim(), change };
    });
    const gone = previous ? [...before].filter((text) => !nowTexts.has(text)) : [];
    removed += gone.length;
    return { key: section.key, title: section.title, items, removed: gone };
  });

  const beforeActions = new Map(
    (previous?.actionItems ?? [])
      .filter((item) => item.text.trim())
      .map((item) => [item.text.trim(), item.done]),
  );
  const nowActions = current.actionItems.filter((item) => item.text.trim());
  const actionItems: ActionItemDiff = {
    items: nowActions.map((item) => {
      const text = item.text.trim();
      const wasDone = beforeActions.get(text);
      const change = !previous
        ? "unchanged"
        : wasDone === undefined
          ? "added"
          : item.done && !wasDone
            ? "completed"
            : "unchanged";
      if (change === "added") added += 1;
      return { id: item.id, text, done: item.done, change };
    }),
    removed: previous
      ? [...beforeActions.keys()].filter(
          (text) => !nowActions.some((item) => item.text.trim() === text),
        )
      : [],
  };
  removed += actionItems.removed.length;

  return {
    sections,
    actionItems,
    calendarChanged: previous !== null && previous.calendar.trim() !== current.calendar.trim(),
    longRangeChanged: previous !== null && previous.longRange.trim() !== current.longRange.trim(),
    added,
    removed,
    compared: previous !== null,
  };
}
