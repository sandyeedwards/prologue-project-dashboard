"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireRole } from "@/lib/auth/session";
import { parseAllHandsSettings } from "@/lib/all-hands/settings";
import { getAllHandsSettings, saveAllHandsSettings } from "@/lib/all-hands/settings-data";

function values(form: FormData, name: string): string[] {
  return form
    .getAll(name)
    .map((value) => String(value))
    .filter(Boolean);
}

/** The save itself. Lists are sent as "all" + "checked" so unchecking is saved too. */
async function applyAllHandsSettings(form: FormData, actorUserId: string): Promise<void> {
  const current = await getAllHandsSettings();

  let excludedStageIds = current.excludedStageIds;
  if (form.get("resetStages") === "1") {
    excludedStageIds = null;
  } else if (form.get("stagesEditable") === "1") {
    const open = new Set(values(form, "openStage"));
    excludedStageIds = values(form, "stage").filter((id) => !open.has(id));
  }

  let nonBillablePersonIds = current.nonBillablePersonIds;
  if (form.get("peopleEditable") === "1") {
    const billable = new Set(values(form, "billable"));
    nonBillablePersonIds = values(form, "person").filter((id) => !billable.has(id));
  }

  const targetRaw = String(form.get("targetBillablePercent") ?? "").trim();
  const target = targetRaw === "" ? null : Number(targetRaw);

  const categories = String(form.get("calendarCategories") ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const personInitials: Record<string, string> = {};
  for (const id of values(form, "person")) {
    const initials = String(form.get(`initials:${id}`) ?? "")
      .trim()
      .toUpperCase();
    if (initials) personInitials[id] = initials.slice(0, 6);
  }

  const next = parseAllHandsSettings({
    excludedStageIds,
    nonBillablePersonIds,
    targetBillablePercent: target !== null && Number.isFinite(target) ? target : null,
    calendarCategories: [...new Set(categories)],
    personInitials,
    outlookEnabled: form.get("outlookEnabled") === "1",
  });
  await saveAllHandsSettings(next, actorUserId);
  revalidatePath("/all-hands");
  revalidatePath("/admin/all-hands");
}

export type AllHandsSettingsFormState =
  { status: "idle" } | { status: "saved"; message: string } | { status: "error"; message: string };

/**
 * Form version: the same save, but the outcome comes back beside the Save button and a failure
 * keeps everything the admin entered.
 */
export async function saveAllHandsSettingsForm(
  _previous: AllHandsSettingsFormState,
  form: FormData,
): Promise<AllHandsSettingsFormState> {
  const session = await requireRole("ADMIN", "/admin/all-hands");
  try {
    await applyAllHandsSettings(form, session.user.id);
    return {
      status: "saved",
      message: "Saved. The All-Hands page uses these settings from now on.",
    };
  } catch (error) {
    console.error("All-Hands settings save failed", error);
    return {
      status: "error",
      message:
        error instanceof ZodError
          ? "Not saved: check the target billable % (0 to 100, or blank) and the initials, then save again."
          : "Not saved: something went wrong. Your changes are still here; try again.",
    };
  }
}
