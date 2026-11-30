# Outlook calendar on the All-Hands page (optional, read-only)

The All-Hands calendar works on its own with entries typed into the page. It can also read the
shared Outlook calendar **calendar@prologuesystems.com**. This is off by default and never
writes to Outlook.

## What IT needs to set up

1. In Microsoft Entra ID (Azure AD), create an **app registration**, e.g. "Prologue Reporting –
   All-Hands calendar (read-only)".
2. Add the Microsoft Graph **application** permission **`Calendars.Read`** and grant admin consent.
3. Limit the app to the one shared mailbox with an Exchange Online **application access policy**
   (or RBAC for Applications), so it can't read any other calendar:

   ```powershell
   New-DistributionGroup -Name "Reporting calendar access" -Type Security -Members calendar@prologuesystems.com
   New-ApplicationAccessPolicy -AppId <client-id> -PolicyScopeGroupId "Reporting calendar access" -AccessRight RestrictAccess -Description "All-Hands reads calendar@ only"
   Test-ApplicationAccessPolicy -Identity calendar@prologuesystems.com -AppId <client-id>
   ```

4. Create a **client secret** and note its expiry date (renew it before it expires).

## Settings (Render environment, never in code)

| Variable                   | Value                          |
| -------------------------- | ------------------------------ |
| `OUTLOOK_TENANT_ID`        | Directory (tenant) ID          |
| `OUTLOOK_CLIENT_ID`        | Application (client) ID        |
| `OUTLOOK_CLIENT_SECRET`    | The client secret value        |
| `OUTLOOK_CALENDAR_MAILBOX` | `calendar@prologuesystems.com` |

If any of these is missing, the page ignores Outlook and shows nothing about it.

## Turning it on

An admin ticks **"Also read the shared Outlook calendar"** under **All-Hands settings**
(`/admin/all-hands`). The box can only be ticked once all four settings are present.

## How events are read

- Busy / Out of office → **Confirmed**; Tentative → **Tentative**.
- Category: an Outlook category matching an All-Hands category, otherwise a keyword in the title
  (PTO, WFH, Holiday, Office closed, Travel, Client, Training).
- People: initials in the title (as set in All-Hands settings, e.g. AEE) or attendee email
  addresses. "Office closed" / "Holiday" events count as the whole office.
- Events whose category or people can't be worked out are listed under **Needs review** for
  admins instead of being guessed.
- Results are cached for 10 minutes. The app only signs in with the client secret and reads
  `calendarView`; it never creates, changes or deletes events.
