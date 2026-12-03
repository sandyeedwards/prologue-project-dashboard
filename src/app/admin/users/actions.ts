"use server";

import { and, count, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { appSessions, appUsers, auditLog } from "@/db/schema";
import { dashboardRoles } from "@/lib/auth/authorization";
import { requireRole } from "@/lib/auth/session";

const updateSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(dashboardRoles),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

type AccessInput = z.infer<typeof updateSchema>;

/** A refusal the admin should read, as opposed to an unexpected failure. */
class AccessRefusal extends Error {}

const ROLE_LABEL: Record<AccessInput["role"], string> = {
  VIEWER: "Viewer",
  MANAGER: "Manager",
  ADMIN: "Admin",
};

/** The access change itself: one at a time (advisory lock), never the last active admin. */
async function applyUserAccess(input: AccessInput, actorUserId: string): Promise<string> {
  const db = getDb();
  return db.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dashboard_admin_access'))`,
    );

    const [target] = await transaction
      .select()
      .from(appUsers)
      .where(eq(appUsers.id, input.userId))
      .limit(1);
    if (!target) throw new AccessRefusal("This person was not found. Reload the page.");

    const removingAdmin =
      target.role === "ADMIN" && target.isActive && (input.role !== "ADMIN" || !input.isActive);
    if (removingAdmin) {
      const [adminCount] = await transaction
        .select({ value: count() })
        .from(appUsers)
        .where(and(eq(appUsers.role, "ADMIN"), eq(appUsers.isActive, true)));
      if (adminCount.value <= 1) {
        throw new AccessRefusal(
          `${target.displayName} is the only active Admin. Make someone else Admin first.`,
        );
      }
    }

    await transaction
      .update(appUsers)
      .set({ role: input.role, isActive: input.isActive, updatedAt: new Date() })
      .where(eq(appUsers.id, target.id));

    if (!input.isActive) {
      await transaction
        .update(appSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(appSessions.userId, target.id), isNull(appSessions.revokedAt)));
    }

    await transaction.insert(auditLog).values({
      actorUserId,
      action: "AUTH_USER_ACCESS_UPDATED",
      entityType: "app_user",
      entityId: target.id,
      before: { role: target.role, isActive: target.isActive },
      after: { role: input.role, isActive: input.isActive },
    });
    return target.displayName;
  });
}

function revalidateAccessPages() {
  revalidatePath("/admin/users");
  revalidatePath("/help");
  revalidatePath("/teamwork-issues");
}

export async function updateUserAccess(formData: FormData): Promise<void> {
  const session = await requireRole("ADMIN", "/admin/users");
  const input = updateSchema.parse({
    userId: formData.get("userId"),
    role: formData.get("role"),
    isActive: formData.get("isActive"),
  });
  await applyUserAccess(input, session.user.id);
  revalidateAccessPages();
  redirect("/admin/users?updated=1");
}

export type UserAccessFormState =
  { status: "idle" } | { status: "saved"; message: string } | { status: "error"; message: string };

/**
 * Form version for the permissions table: the same change and safeguards, but the outcome comes
 * back to the row ("Saved: … is now Admin" or why not) instead of an error page.
 */
export async function saveUserAccess(
  _previous: UserAccessFormState,
  formData: FormData,
): Promise<UserAccessFormState> {
  const session = await requireRole("ADMIN", "/admin/users");
  const parsed = updateSchema.safeParse({
    userId: formData.get("userId"),
    role: formData.get("role"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Choose a role and an access setting, then save." };
  }
  try {
    const name = await applyUserAccess(parsed.data, session.user.id);
    revalidateAccessPages();
    return {
      status: "saved",
      message: parsed.data.isActive
        ? `Saved: ${name} is now ${ROLE_LABEL[parsed.data.role]}.`
        : `Saved: ${name} is disabled and has been signed out.`,
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof AccessRefusal
          ? error.message
          : "This change could not be saved. Reload the page and try again.",
    };
  }
}
