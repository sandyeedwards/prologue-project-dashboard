import { readOnlyFetch } from "@/lib/read-only-fetch";
import { DEFAULT_CALENDAR_CATEGORIES, type CalendarEntry, type CalendarPerson } from "./calendar";

/**
 * Optional, read-only Outlook calendar (Microsoft Graph, app-only access to one mailbox).
 * Off unless every setting is present AND an admin turns it on. Never writes to Outlook.
 */
export type OutlookConfig = {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  mailbox: string;
};

export function outlookConfig(env: Record<string, string | undefined>): OutlookConfig | null {
  const tenantId = env.OUTLOOK_TENANT_ID?.trim();
  const clientId = env.OUTLOOK_CLIENT_ID?.trim();
  const clientSecret = env.OUTLOOK_CLIENT_SECRET?.trim();
  const mailbox = env.OUTLOOK_CALENDAR_MAILBOX?.trim();
  if (!tenantId || !clientId || !clientSecret || !mailbox) return null;
  return { tenantId, clientId, clientSecret, mailbox };
}

export type OutlookEvent = {
  id: string;
  subject?: string | null;
  isAllDay?: boolean;
  showAs?: string | null;
  categories?: string[];
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  attendees?: Array<{ emailAddress?: { address?: string | null; name?: string | null } }>;
};

export type OutlookPerson = { personId: string; initials: string; email: string | null };

export type OutlookReviewItem = {
  id: string;
  subject: string;
  startDate: string;
  endDate: string;
  reason: string;
};

const KEYWORDS: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /\bpto\b|\bvacation\b|\bout of office\b|\booo\b/i, category: "PTO" },
  { pattern: /\bwfh\b|work(ing)? from home|\bremote\b/i, category: "WFH" },
  { pattern: /office closed|closed\b/i, category: "Office closed" },
  { pattern: /\bholiday\b/i, category: "Holiday" },
  {
    pattern: /\btravel\b|\bfield ?work\b|\bsite visit\b|\bscan(ning)?\b/i,
    category: "Travel / Fieldwork",
  },
  { pattern: /\bclient\b/i, category: "Client visit" },
  { pattern: /\btraining\b/i, category: "Training" },
];

function dateOnly(value: string | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function previousDay(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

/**
 * Turns one Outlook event into a calendar entry, or into a "Needs review" item when the
 * category or the people can't be worked out (never guessed).
 */
export function mapOutlookEvent(
  event: OutlookEvent,
  categories: readonly string[],
  people: readonly OutlookPerson[],
): { entry: CalendarEntry } | { review: OutlookReviewItem } {
  const subject = (event.subject ?? "").trim();
  const startDate = dateOnly(event.start?.dateTime);
  let endDate = dateOnly(event.end?.dateTime);
  if (!startDate || !endDate) {
    return {
      review: {
        id: event.id,
        subject,
        startDate: startDate ?? "",
        endDate: endDate ?? "",
        reason: "No dates",
      },
    };
  }
  // All-day events end at midnight of the next day.
  if (event.isAllDay && endDate > startDate) endDate = previousDay(endDate);

  const known = categories.length ? categories : DEFAULT_CALENDAR_CATEGORIES;
  const fromOutlook = (event.categories ?? []).find((name) =>
    known.some((category) => category.toLowerCase() === name.trim().toLowerCase()),
  );
  const category =
    (fromOutlook &&
      known.find((name) => name.toLowerCase() === fromOutlook.trim().toLowerCase())) ??
    KEYWORDS.find((keyword) => keyword.pattern.test(subject) && known.includes(keyword.category))
      ?.category ??
    null;

  const tokens = new Set(subject.toUpperCase().match(/\b[A-Z]{2,4}\b/g) ?? []);
  const emails = new Set(
    (event.attendees ?? [])
      .map((attendee) => attendee.emailAddress?.address?.toLowerCase())
      .filter((value): value is string => Boolean(value)),
  );
  const matched: CalendarPerson[] = people
    .filter(
      (person) =>
        tokens.has(person.initials.toUpperCase()) ||
        (person.email !== null && emails.has(person.email.toLowerCase())),
    )
    .map((person) => ({ personId: person.personId, label: person.initials }));
  const wholeOffice =
    /office closed|holiday/i.test(subject) ||
    category === "Office closed" ||
    category === "Holiday";

  if (!category || (!matched.length && !wholeOffice)) {
    return {
      review: {
        id: event.id,
        subject,
        startDate,
        endDate,
        reason: !category ? "Category unclear" : "People unclear",
      },
    };
  }
  const showAs = (event.showAs ?? "").toLowerCase();
  return {
    entry: {
      id: `outlook-${event.id}`,
      category,
      people: matched.length ? matched : [{ personId: null, label: "Whole office" }],
      startDate,
      endDate,
      halfDay: null,
      status: showAs === "tentative" ? "TENTATIVE" : "CONFIRMED",
      note: "From Outlook",
      source: "outlook",
    },
  };
}

type OutlookResult = { entries: CalendarEntry[]; review: OutlookReviewItem[] };
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: OutlookResult | null }>();

/**
 * Reads the shared calendar for [from, to]. Returns null when Outlook isn't configured or
 * can't be reached, so the page simply shows manual entries.
 */
export async function readOutlookCalendar(
  config: OutlookConfig | null,
  from: string,
  to: string,
  categories: readonly string[],
  people: readonly OutlookPerson[],
  now = new Date(),
): Promise<OutlookResult | null> {
  if (!config) return null;
  const key = `${from}:${to}`;
  const cached = cache.get(key);
  if (cached && now.getTime() - cached.at < CACHE_MS) return cached.value;
  let value: OutlookResult | null = null;
  try {
    const tokenResponse = await readOnlyFetch(
      `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          scope: "https://graph.microsoft.com/.default",
          grant_type: "client_credentials",
        }).toString(),
      },
    );
    if (!tokenResponse.ok) throw new Error(`Outlook sign-in failed (${tokenResponse.status})`);
    const { access_token: token } = (await tokenResponse.json()) as { access_token?: string };
    if (!token) throw new Error("Outlook sign-in returned no token");
    const url = new URL(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mailbox)}/calendarView`,
    );
    url.searchParams.set("startDateTime", `${from}T00:00:00`);
    url.searchParams.set("endDateTime", `${to}T23:59:59`);
    url.searchParams.set("$select", "subject,isAllDay,showAs,categories,start,end,attendees");
    url.searchParams.set("$top", "250");
    const response = await readOnlyFetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Prefer: 'outlook.timezone="Eastern Standard Time"',
      },
    });
    if (!response.ok) throw new Error(`Outlook calendar read failed (${response.status})`);
    const data = (await response.json()) as { value?: OutlookEvent[] };
    const result: OutlookResult = { entries: [], review: [] };
    for (const event of data.value ?? []) {
      const mapped = mapOutlookEvent(event, categories, people);
      if ("entry" in mapped) result.entries.push(mapped.entry);
      else result.review.push(mapped.review);
    }
    value = result;
  } catch (error) {
    console.error(
      "[all-hands] Outlook calendar unavailable:",
      error instanceof Error ? error.message : error,
    );
    value = null;
  }
  cache.set(key, { at: value ? now.getTime() : now.getTime() - CACHE_MS + 60_000, value });
  return value;
}
