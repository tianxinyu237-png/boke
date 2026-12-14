"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ListBullets } from "@phosphor-icons/react";
import type { Project } from "@/lib/projects";
import { extractToc, slugifyHeading, type TocItem } from "@/lib/toc";
import ProjectSidebar from "@/components/project-sidebar";

type MiniProject = { slug: string; name: string };

export default function ProjectDetailClient({
  project,
  html,
  allProjects = [],
}: {
  project: Project;
  html: string;
  allProjects?: MiniProject[];
}) {
  const reduce = useReducedMotion();
  const [body, setBody] = useState(html);
  const articleRef = useRef<HTMLElement | null>(null);
  const [activeId, setActiveId] = useState("");

  // Render the markdown body on the client when the server didn't provide it.
  useEffect(() => {
    if (body || !project.longDesc) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/render-markdown", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ md: project.longDesc }),
        });
        const data = await res.json();
        if (!cancelled && data.html) setBody(data.html);
      } catch {
        // keep basic info only
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [body, project.longDesc]);

  const isOnline = !!project.url && project.url.startsWith("http");
  const isWip = !isOnline && /进行中|规划|开发中|TODO/i.test(project.desc || "");
  const statusLabel = isOnline ? "线上" : isWip ? "进行中" : "项目";
  const statusClass = isOnline
    ? "bg-emerald-500/15 text-emerald-400"
    : isWip
    ? "bg-amber-500/15 text-amber-400"
    : "bg-accent/10 text-accent";

  const hasGallery = (project.screenshots || []).length > 0;
  const hasFeatures = (project.features || []).length > 0;
  const hasLinks = (project.links || []).length > 0;

  /* ───────────── 右侧目录（TOC）───────────── */
  const toc = useMemo<TocItem[]>(
    () => extractToc(project.longDesc || "", 2),
    [project.longDesc]
  );

  // 正文由 /render-markdown 注入，HTML 里的标题没有 id。
  // 关键：在字符串层面把 id 烘进去 —— 不能用「渲染后改 DOM」的 effect，
  // React 一重渲染（scroll spy 每次都 setState）就会把手工加的 id 冲掉。
  const htmlWithIds = useMemo(() => {
    if (!body) return "";
    if (typeof window === "undefined") return body;
    try {
      const doc = new DOMParser().parseFromString(body, "text/html");
      const seen = new Map<string, number>();
      doc.querySelectorAll("h2, h3").forEach((node) => {
        const h = node as HTMLElement;
        const text = (h.textContent || "").trim();
        if (!text) return;
        const base = slugifyHeading(text);
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        h.id = n === 0 ? base : `${base}-${n}`;
      });
      return doc.body.innerHTML;
    } catch {
      return body;
    }
  }, [body]);

  // 滚动高亮当前章节
  useEffect(() => {
    if (!toc.length) return;
    const compute = () => {
      let current = "";
      for (const t of toc) {
        const el = document.getElementById(t.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top - 120 <= 0) current = t.id;
        else break;
      }
      setActiveId(current || toc[0]?.id || "");
    };
    compute();
    window.addEventListener("scroll", compute, { passive: true });
    window.addEventListener("resize", compute);
    return () => {
      window.removeEventListener("scroll", compute);
      window.removeEventListener("resize", compute);
    };
  }, [toc, body]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 92;
    window.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] gap-8 px-4 pb-24 pt-10 sm:px-6 lg:px-8">
      {/* ───────── 左：项目导航（有 pages 走项目内导航，否则退回项目列表）───────── */}
      <ProjectSidebar project={project} allProjects={allProjects} activePage={null} />

      {/* ───────── 中：正文 ───────── */}
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[820px]">
          <motion.div
            initial={reduce ? {} : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-accent transition-colors mb-6 xl:hidden"
            >
              ← 全部项目
            </Link>

            {/* 标题区 */}
            <header className="mb-8">
              <div className="flex flex-wrap items-center gap-2.5 mb-3">
                <span className={`text-[10px] px-2.5 py-1 rounded-full ${statusClass}`}>{statusLabel}</span>
                {project.tags?.map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded-md text-[10px] bg-bg-mute text-text-muted">
                    {t}
                  </span>
                ))}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary mb-3 leading-[1.15]">
                {project.name}
              </h1>
              {project.desc && <p className="text-sm text-text-secondary leading-relaxed">{project.desc}</p>}
              {project.url && (
                <a
                  href={project.url}
                  target={isOnline ? "_blank" : undefined}
                  rel={isOnline ? "noopener noreferrer" : undefined}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
                >
                  访问项目
                  <span aria-hidden>↗</span>
                </a>
              )}
            </header>

            {/* 截图画廊 */}
            {hasGallery && (
              <section className="mb-8">
                <div className={`grid gap-3 ${(project.screenshots || []).length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {(project.screenshots || []).map((src, i) => (
                    <a
                      key={i}
                      href={src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-card overflow-hidden group"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        alt={`${project.name} 截图 ${i + 1}`}
                        className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        loading="lazy"
                        decoding="async"
                      />
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* 详细介绍 */}
            {project.longDesc && (
              <section className="mb-10">
                <article
                  ref={articleRef}
                  className="prose max-w-none text-text-secondary"
                  dangerouslySetInnerHTML={{ __html: htmlWithIds }}
                />
              </section>
            )}

            {/* 特性亮点 */}
            {hasFeatures && (
              <section className="mb-10">
                <h2 className="text-lg font-semibold text-text-primary mb-4">特性亮点</h2>
                <ul className="space-y-2.5">
                  {(project.features || []).map((f, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-text-secondary leading-relaxed">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-accent/10 text-accent flex items-center justify-center text-[10px] shrink-0">
                        ✓
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 链接组 */}
            {hasLinks && (
              <section className="mb-10">
                <h2 className="text-lg font-semibold text-text-primary mb-4">相关链接</h2>
                <div className="flex flex-wrap gap-2.5">
                  {(project.links || []).map((l, i) => (
                    <a
                      key={i}
                      href={l.url}
                      target={l.url.startsWith("http") ? "_blank" : undefined}
                      rel={l.url.startsWith("http") ? "noopener noreferrer" : undefined}
                      className="px-4 py-2 rounded-lg text-xs font-medium bg-bg-soft border border-border text-text-secondary hover:text-accent hover:border-accent/40 transition-colors"
                    >
                      {l.label} ↗
                    </a>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        </div>
      </div>

      {/* ───────── 右：本页目录 ───────── */}
      {toc.length > 1 && (
        <aside className="hidden w-[196px] shrink-0 xl:block">
          <div className="sticky top-20 max-h-[calc(100vh-7rem)] overflow-y-auto pr-1 thin-scroll">
            <div className="mb-2 flex items-center gap-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              <ListBullets className="h-3.5 w-3.5" />
              本页目录
            </div>
            <nav className="flex flex-col gap-0.5">
              {toc.map((t) => {
                const active = activeId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => jump(t.id)}
                    className={`relative rounded-md py-1.5 pl-2 pr-2 text-left text-[12.5px] leading-snug transition-colors ${
                      active
                        ? "bg-accent/10 font-medium text-accent"
                        : "text-text-muted hover:bg-bg-soft hover:text-text-primary"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" />
                    )}
                    <span className="line-clamp-2">{t.text}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>
      )}
    </div>
  );
}
