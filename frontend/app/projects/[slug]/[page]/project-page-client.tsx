"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import type { Project, ProjectPage } from "@/lib/projects";
import ProjectSidebar from "@/components/project-sidebar";

type MiniProject = { slug: string; name: string };

export default function ProjectPageClient({
  project,
  page,
  allProjects = [],
}: {
  project: Project;
  page: ProjectPage;
  allProjects?: MiniProject[];
}) {
  const reduce = useReducedMotion();
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(!!(page.md || page.file));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!page.md && !page.file) return;
    let cancelled = false;
    (async () => {
      try {
        let md = page.md ?? "";
        if (page.file) {
          const r = await fetch(`/content/projects/${project.slug}/${page.file}`);
          if (r.ok) md = await r.text();
        }
        if (!md.trim()) {
          if (!cancelled) setFailed(true);
          return;
        }
        const res = await fetch("/render-markdown", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ md }),
        });
        const data = await res.json();
        if (!cancelled && data.html) setHtml(data.html);
        else if (!cancelled) setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, project.slug]);

  const isVideo = page.kind === "video";
  const isBom = page.kind === "bom";
  const hasMd = !!(page.md || page.file);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] gap-8 px-4 pb-24 pt-10 sm:px-6 lg:px-8">
      {/* 左：项目内导航 */}
      <ProjectSidebar project={project} allProjects={allProjects} activePage={page.slug} />

      {/* 中：正文 */}
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[820px]">
          <motion.div
            initial={reduce ? {} : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <Link
              href={`/projects/${project.slug}`}
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-accent transition-colors mb-6"
            >
              ← {project.name}
            </Link>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary mb-6 leading-[1.15]">
              {page.title}
            </h1>

            {isBom && <BomTable page={page} />}

            {isVideo && <VideoBlock page={page} />}

            {hasMd && !isVideo && (
              <section className="mt-6">
                {loading ? (
                  <p className="text-sm text-text-muted">正在渲染文档…</p>
                ) : failed ? (
                  <p className="text-sm text-text-muted">文档读不出来，检查 /content/projects/{project.slug}/{page.file}</p>
                ) : (
                  <article
                    className="prose max-w-none text-text-secondary"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                )}
              </section>
            )}

            {!hasMd && !isBom && !isVideo && (
              <p className="text-sm text-text-muted">这一页还没写内容。</p>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function BomTable({ page }: { page: ProjectPage }) {
  const items = page.items ?? [];
  if (!items.length) {
    return <p className="text-sm text-text-muted">材料清单还没填。</p>;
  }
  return (
    <div className="glass-card overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-text-muted">
            <th className="px-4 py-2.5 font-medium">名称</th>
            <th className="px-4 py-2.5 font-medium">型号 / 规格</th>
            <th className="px-4 py-2.5 font-medium text-right">数量</th>
            <th className="px-4 py-2.5 font-medium text-right">单价</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i} className="border-b border-border/60 last:border-0">
              <td className="px-4 py-2.5 text-text-primary">{it.name}</td>
              <td className="px-4 py-2.5 text-text-secondary">{it.spec}</td>
              <td className="px-4 py-2.5 text-right text-text-secondary">{it.qty}</td>
              <td className="px-4 py-2.5 text-right text-text-secondary">{it.price}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VideoBlock({ page }: { page: ProjectPage }) {
  if (!page.url) {
    return (
      <div className="glass-card flex h-56 items-center justify-center text-sm text-text-muted">
        演示视频待上传
      </div>
    );
  }
  const isFile = /\.(mp4|webm|mov)(\?|$)/i.test(page.url);
  if (isFile) {
    return (
      <video
        src={page.url}
        controls
        playsInline
        className="w-full rounded-xl border border-border"
      />
    );
  }
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl border border-border">
      <iframe
        src={page.url}
        title={page.title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="h-full w-full"
      />
    </div>
  );
}
