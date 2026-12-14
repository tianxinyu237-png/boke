"use client";

import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import type { Project, ProjectPage } from "@/lib/projects";

type MiniProject = { slug: string; name: string };

/**
 * 项目详情页 / 子页共用的左侧栏。
 * - 项目配了 pages → 渲染项目内导航（概览 / 材料清单 / 步骤 / 演示视频 …）
 * - 没配 → 退回全局项目列表（其他项目照旧）
 * 「全部项目」永远留一个回退入口，放最底部。
 */
export default function ProjectSidebar({
  project,
  allProjects = [],
  activePage = null,
}: {
  project: Project;
  allProjects?: MiniProject[];
  activePage?: string | null;
}) {
  const pages = project.pages ?? [];

  if (pages.length > 0) {
    const base = `/projects/${project.slug}`;
    // 按 group 聚成分组（保持 pages 原顺序）
    const groups: { title: string; items: ProjectPage[] }[] = [];
    for (const p of pages) {
      const title = p.group ?? "";
      const last = groups[groups.length - 1];
      if (last && last.title === title) last.items.push(p);
      else groups.push({ title, items: [p] });
    }
    return (
      <aside className="hidden w-[220px] shrink-0 xl:block">
        <div className="sticky top-20 max-h-[calc(100vh-7rem)] overflow-y-auto pr-1 thin-scroll">
          <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            项目导航
          </div>

          <nav className="flex flex-col gap-0.5">
            <Link
              href={base}
              className={`relative block rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors ${
                activePage === null
                  ? "bg-accent/10 font-medium text-accent"
                  : "text-text-secondary hover:bg-bg-soft hover:text-text-primary"
              }`}
            >
              {activePage === null && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" />
              )}
              概览
            </Link>

            {groups.map((g, gi) => (
              <div key={gi} className={g.title ? "mt-3" : ""}>
                {g.title && (
                  <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    {g.title}
                  </div>
                )}
                <div className="flex flex-col gap-0.5">
                  {g.items.map((p) => {
                    const active = activePage === p.slug;
                    return (
                      <Link
                        key={p.slug}
                        href={`${base}/${p.slug}`}
                        className={`relative block rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors ${
                          active
                            ? "bg-accent/10 font-medium text-accent"
                            : "text-text-secondary hover:bg-bg-soft hover:text-text-primary"
                        }`}
                      >
                        {active && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" />
                        )}
                        <span className="line-clamp-2">{p.title}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="my-3 border-t border-border" />

          <Link
            href="/projects"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] text-text-muted transition-colors hover:bg-bg-soft hover:text-text-primary"
          >
            <ArrowLeft className="h-3 w-3" />
            全部项目
          </Link>
        </div>
      </aside>
    );
  }

  return (
    <aside className="hidden w-[220px] shrink-0 xl:block">
      <div className="sticky top-20 max-h-[calc(100vh-7rem)] overflow-y-auto pr-1 thin-scroll">
        <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          项目导航
        </div>
        <Link
          href="/projects"
          className="mb-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] text-text-secondary transition-colors hover:bg-bg-soft hover:text-text-primary"
        >
          <ArrowLeft className="h-3 w-3" />
          全部 {allProjects.length} 个
        </Link>
        <nav className="flex flex-col gap-0.5">
          {allProjects.map((p) => {
            const active = p.slug === project.slug;
            return (
              <Link
                key={p.slug}
                href={`/projects/${p.slug}`}
                className={`relative rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors ${
                  active
                    ? "bg-accent/10 font-medium text-accent"
                    : "text-text-secondary hover:bg-bg-soft hover:text-text-primary"
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" />
                )}
                <span className="line-clamp-2">{p.name}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
