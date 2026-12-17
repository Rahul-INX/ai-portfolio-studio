import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLogoutButton } from "@/components/admin-logout-button";
import { AdminSkillsEditor } from "@/components/admin-skills-editor";
import { SiteShell } from "@/components/site-shell";
import { getAdminSession } from "@/lib/auth";
import { getSiteProfile, getSkills } from "@/lib/content";

export const metadata: Metadata = {
  title: "Skills Editor",
  robots: { index: false, follow: false },
};

export default async function AdminSkillsPage({ searchParams }: { searchParams: Promise<{ record?: string }> }) {
  if (!(await getAdminSession())) redirect("/admin/login");
  const { record } = await searchParams;
  const profile = await getSiteProfile();
  const skills = await getSkills(false);

  return (
    <SiteShell profile={profile} adminPage>
      <main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12 2xl:px-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-sage-700 dark:text-sage-300">CMS · Skills</p>
            <h1 className="editorial-title mt-3 text-4xl">Skills editor</h1>
            <p className="mt-3 max-w-2xl leading-7 text-[var(--muted)]">Organize your skills by category and tune the proficiency and priority signals used by portfolio AI.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/timeline#skills" target="_blank" className="inline-flex h-11 items-center rounded-md border hairline px-4 text-sm font-medium transition hover:border-[var(--accent)]">View public Skills</Link>
            <AdminLogoutButton />
          </div>
        </header>
        <AdminSkillsEditor initialSkills={skills} initialSelected={record} initialCreate={record === "new"} />
      </main>
    </SiteShell>
  );
}
