import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProjectBySlugServer, loadProjectsConfigServer } from "@/lib/projects";
import ProjectDetailClient from "./project-detail-client";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string } };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const project = await getProjectBySlugServer(params.slug).catch(() => null);
  if (!project) return { title: "项目未找到" };
  return {
    title: project.name,
    description: project.desc,
    openGraph: {
      title: project.name,
      description: project.desc,
      type: "article",
    },
  };
}

export default async function ProjectDetailPage({ params }: Params) {
  const [project, cfg] = await Promise.all([
    getProjectBySlugServer(params.slug),
    loadProjectsConfigServer().catch(() => null),
  ]);
  if (!project) notFound();

  // 左侧导航用的项目清单（只要 slug + name，别把整份配置塞进 RSC payload）
  const allProjects = (cfg?.projects ?? [])
    .map((p) => ({ slug: p.slug || "", name: p.name || "" }))
    .filter((p) => p.slug && p.name);

  // Markdown body is rendered on the client via /render-markdown
  // (keeps heavy shiki work out of the server render path).
  return <ProjectDetailClient project={project} html="" allProjects={allProjects} />;
}
