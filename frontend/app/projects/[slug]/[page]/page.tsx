import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProjectBySlugServer, loadProjectsConfigServer } from "@/lib/projects";
import ProjectPageClient from "./project-page-client";

export const dynamic = "force-dynamic";

type Params = { params: { slug: string; page: string } };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const project = await getProjectBySlugServer(params.slug).catch(() => null);
  if (!project) return { title: "项目未找到" };
  const pg = (project.pages ?? []).find((p) => p.slug === params.page);
  if (!pg) return { title: project.name };
  return {
    title: `${pg.title} · ${project.name}`,
    description: project.desc,
  };
}

export default async function ProjectSubPage({ params }: Params) {
  const [project, cfg] = await Promise.all([
    getProjectBySlugServer(params.slug),
    loadProjectsConfigServer().catch(() => null),
  ]);
  if (!project) notFound();

  const page = (project.pages ?? []).find((p) => p.slug === params.page);
  if (!page) notFound();

  const allProjects = (cfg?.projects ?? [])
    .map((p) => ({ slug: p.slug || "", name: p.name || "" }))
    .filter((p) => p.slug && p.name);

  return <ProjectPageClient project={project} page={page} allProjects={allProjects} />;
}
