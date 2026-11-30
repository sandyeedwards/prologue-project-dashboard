"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { parseAllHandsSettings } from "@/lib/all-hands/settings";
import { getAllHandsSettings, saveAllHandsSettings } from "@/lib/all-hands/settings-data";

function values(form: FormData, name: string): string[] {
  return form
    .getAll(name)
    .map((value) => String(value))
    .filter(Boolean);
}

/** Saves All-Hands settings. Lists are sent as "all" + "checked" so unchecking is saved too. */
export async function updateAllHandsSettings(form: FormData): Promise<void> {
  const session = await requireRole("ADMIN", "/admin/all-hands");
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
  await saveAllHandsSettings(next, session.user.id);
  revalidatePath("/all-hands");
  revalidatePath("/admin/all-hands");
  redirect("/admin/all-hands?saved=1");
}
