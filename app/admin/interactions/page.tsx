import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminInteractions } from "@/components/admin-interactions";
import { SiteShell } from "@/components/site-shell";
import { getAdminSession } from "@/lib/auth";
import { getSiteProfile } from "@/lib/content";

export const metadata: Metadata = { title: "Visitor interactions · Admin", robots: { index: false, follow: false } };

export default async function AdminInteractionsPage() {
  if (!(await getAdminSession())) redirect("/admin/login");
  const profile = await getSiteProfile();
  return <SiteShell profile={profile} adminPage><AdminInteractions /></SiteShell>;
}
