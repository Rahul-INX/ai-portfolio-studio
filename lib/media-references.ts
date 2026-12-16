import { prisma } from "@/lib/prisma";

export async function mediaReferences(url: string, publicOnly = false) {
  const contains = { contains: url };
  const assetId = url.match(/^\/api\/media\/([^/]+)$/)?.[1];
  const [project, caseStudy, experiment, blog, dashboard, achievement, timeline, document, jobFitBrief, jobFitSource] = publicOnly ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] : await Promise.all([
    prisma.project.count({ where: { OR: [{ imageUrl: url }, { subtitle: contains }, { summary: contains }, { description: contains }, { businessImpact: contains }, { githubUrl: contains }, { demoUrl: contains }] } }),
    prisma.caseStudy.count({ where: { OR: [{ imageUrl: url }, { summary: contains }, { problem: contains }, { context: contains }, { approach: contains }, { businessValue: contains }] } }),
    prisma.experiment.count({ where: { OR: [{ imageUrl: url }, { summary: contains }, { hypothesis: contains }, { method: contains }, { findings: contains }, { nextStep: contains }] } }),
    prisma.blog.count({ where: { OR: [{ imageUrl: url }, { excerpt: contains }, { content: contains }, { seoTitle: contains }, { seoSummary: contains }] } }),
    prisma.dashboard.count({ where: { OR: [{ imageUrl: url }, { summary: contains }, { embedUrl: contains }] } }),
    prisma.achievement.count({ where: { OR: [{ imageUrl: url }, { summary: contains }, { proofUrl: contains }] } }),
    prisma.timelineEvent.count({ where: { description: contains } }),
    prisma.portfolioDocument.count({ where: { fileUrl: url } }),
    assetId ? prisma.jobFitInquiry.count({ where: { briefAssetId: assetId } }) : Promise.resolve(0),
    assetId ? prisma.jobFitInquiry.count({ where: { sourceAssetId: assetId } }) : Promise.resolve(0),
  ]);
  const [publicProject, publicCaseStudy, publicExperiment, publicBlog, publicDashboard, publicAchievement, publicTimeline, publicDocument, profile, markdown] = await Promise.all([
    prisma.project.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { subtitle: contains }, { summary: contains }, { description: contains }, { businessImpact: contains }, { githubUrl: contains }, { demoUrl: contains }] } }),
    prisma.caseStudy.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { summary: contains }, { problem: contains }, { context: contains }, { approach: contains }, { businessValue: contains }] } }),
    prisma.experiment.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { summary: contains }, { hypothesis: contains }, { method: contains }, { findings: contains }, { nextStep: contains }] } }),
    prisma.blog.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { excerpt: contains }, { content: contains }, { seoTitle: contains }, { seoSummary: contains }] } }),
    prisma.dashboard.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { summary: contains }, { embedUrl: contains }] } }),
    prisma.achievement.count({ where: { visibility: "PUBLISHED", OR: [{ imageUrl: url }, { summary: contains }, { proofUrl: contains }] } }),
    prisma.timelineEvent.count({ where: { description: contains } }),
    prisma.portfolioDocument.count({ where: { fileUrl: url, visibility: "PUBLISHED" } }),
    prisma.siteProfile.count({ where: { profileImageUrl: url } }), prisma.certification.count({ where: { url: contains } }),
  ]);
  return { total: project + caseStudy + experiment + blog + dashboard + achievement + timeline + document + profile + markdown + jobFitBrief + jobFitSource, public: publicProject + publicCaseStudy + publicExperiment + publicBlog + publicDashboard + publicAchievement + publicTimeline + publicDocument + profile + markdown };
}
