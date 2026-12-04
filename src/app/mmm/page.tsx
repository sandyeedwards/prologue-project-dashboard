import { redirect } from "next/navigation";

// The Monday meeting list now lives in All-Hands (Project updates). Old links and bookmarks
// land there.
export default function MondayMeetingPage() {
  redirect("/all-hands#section-projects");
}
