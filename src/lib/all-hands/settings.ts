import { z } from "zod";
import { DEFAULT_CALENDAR_CATEGORIES } from "./calendar";

/** Settings key in app_settings for everything the All-Hands page can be tuned with. */
export const ALL_HANDS_SETTINGS_KEY = "all_hands";

/** Deal stages left out of open pipeline until an admin chooses otherwise. */
export const DEFAULT_EXCLUDED_STAGE_LABELS = ["Hosting - Terminated"];

export const allHandsSettingsSchema = z.object({
  /**
   * HubSpot stage ids that do NOT count as open pipeline. Null = never set: the default
   * (stages labelled "Hosting - Terminated") applies.
   */
  excludedStageIds: z.array(z.string().max(100)).max(500).nullable().catch(null),
  /** People (people.id) shown as non-billable roles and left out of the team billable %. */
  nonBillablePersonIds: z.array(z.string().max(64)).max(500).catch([]),
  /** Optional team billable target, 0–100. */
  targetBillablePercent: z.number().min(0).max(100).nullable().catch(null),
  /** Calendar categories offered in the quick-add row. Empty = the default list. */
  calendarCategories: z.array(z.string().trim().min(1).max(60)).max(40).catch([]),
  /** Initials shown on the calendar (as used in the host rotation), by people.id. */
  personInitials: z.record(z.string(), z.string().trim().max(6)).catch({}),
  /** Read the shared Outlook calendar too (also needs the OUTLOOK_* settings). Off by default. */
  outlookEnabled: z.boolean().catch(false),
});
export type AllHandsSettings = z.infer<typeof allHandsSettingsSchema>;

export function parseAllHandsSettings(value: unknown): AllHandsSettings {
  const record = typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
  return allHandsSettingsSchema.parse(record);
}

function normalizedLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether a deal stage counts as open pipeline under the saved (or default) settings. */
export function stageCountsAsOpen(
  stage: { id: string; label: string },
  settings: Pick<AllHandsSettings, "excludedStageIds">,
): boolean {
  if (settings.excludedStageIds !== null) return !settings.excludedStageIds.includes(stage.id);
  const label = normalizedLabel(stage.label);
  return !DEFAULT_EXCLUDED_STAGE_LABELS.some((excluded) => normalizedLabel(excluded) === label);
}

/**
 * The HubSpot deals board for the company account, or null when HUBSPOT_PORTAL_ID is not set
 * (or is not a plain account number).
 */
export function hubspotPipelineUrl(portalId: string | undefined | null): string | null {
  const id = (portalId ?? "").trim();
  if (!/^\d+$/.test(id)) return null;
  return `https://app.hubspot.com/contacts/${id}/objects/0-3/views/all/board`;
}

export function calendarCategories(
  settings: Pick<AllHandsSettings, "calendarCategories">,
): string[] {
  return settings.calendarCategories.length
    ? settings.calendarCategories
    : DEFAULT_CALENDAR_CATEGORIES;
}
