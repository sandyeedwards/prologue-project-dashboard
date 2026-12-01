import { redirect } from "next/navigation";

// The Monday meeting list now lives on the Company Overview (Active projects). Old links and
// bookmarks land there.
export default function MondayMeetingPage() {
  redirect("/dashboard?scope=active#meeting");
}
