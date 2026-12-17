import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/project/dynamic-resume-matcher", destination: "/project/ai-resume-matcher-platform", permanent: true }];
  }
};

export default withWorkflow(nextConfig);
