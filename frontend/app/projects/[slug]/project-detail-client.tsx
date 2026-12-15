"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import type { Project } from "@/lib/projects";
import { extractToc, slugifyHeading, type TocItem } from "@/lib/toc";
import ProjectRail from "@/components/project-rail";

type MiniProject = { slug: string; name: string };

type NavItem = { id: string; label: string };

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

  const features = project.features || [];
  const attachments = project.attachments || [];
  const changelog = project.changelog || [];
  const links = project.links || [];
  const screenshots = project.screenshots || [];
  const cover = project.cover || screenshots[0] || "";
  // 没单独配封面时第一张截图被拿去当封面了，画廊里不再重复放它
  const gallery = project.cover ? screenshots : screenshots.slice(1);

  const hasFeatures = features.length > 0;
  const hasLinks = links.length > 0;
  const hasAttachments = attachments.length > 0;
  const hasChangelog = changelog.length > 0;

  /* ───────────── 分区导航（描述各 h2 + 定块）───────────── */
  const toc = useMemo<TocItem[]>(
    () => extractToc(project.longDesc || "", 2),
    [project.longDesc]
  );

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (toc.length) items.push(...toc.map((t) => ({ id: t.id, label: t.text })));
    else if (project.longDesc) items.push({ id: "desc", label: "描述" });
    if (hasFeatures) items.push({ id: "features", label: "特性亮点" });
    if (hasAttachments) items.push({ id: "attachments", label: "附件" });
    if (hasChangelog) items.push({ id: "changelog", label: "更新日志" });
    if (hasLinks) items.push({ id: "links", label: "相关链接" });
    return items;
  }, [toc, project.longDesc, hasFeatures, hasAttachments, hasChangelog, hasLinks]);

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

  // 滚动高亮当前分区
  useEffect(() => {
    if (!navItems.length) return;
    const compute = () => {
      let current = "";
      for (const t of navItems) {
        const el = document.getElementById(t.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top - 130 <= 0) current = t.id;
        else break;
      }
      setActiveId(current || navItems[0]?.id || "");
    };
    compute();
    window.addEventListener("scroll", compute, { passive: true });
    window.addEventListener("resize", compute);
    return () => {
      window.removeEventListener("scroll", compute);
      window.removeEventListener("resize", compute);
    };
  }, [navItems, body]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 118;
    window.scrollTo({ top, behavior: "smooth" });
  };

  const meta: { label: string; value: ReactNode }[] = [];
  if (project.cost)
    meta.push({
      label: "复刻成本",
      value: (
        <span className="text-red-500">
          ￥<span className="text-[16px] font-semibold">{project.cost}</span>
        </span>
      ),
    });
  if (project.license) meta.push({ label: "开源协议", value: project.license });
  if (project.created) meta.push({ label: "创建时间", value: project.created });
  if (project.updated) meta.push({ label: "更新时间", value: project.updated });

  return (
    <div className="mx-auto flex w-full max-w-[1260px] gap-10 px-4 pb-24 pt-10 sm:px-6 lg:px-8">
      {/* ───────── 主栏 ───────── */}
      <div className="min-w-0 flex-1">
        <div className="w-full max-w-[900px]">
          <motion.div
            initial={reduce ? {} : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-accent transition-colors mb-4"
            >
              ← 全部项目
            </Link>

            {/* ───────── 头部：标题 → 标签 → 简介 → 信息条 → 封面 ───────── */}
            <header className="mb-7">
              <h1 className="text-3xl sm:text-[34px] font-bold tracking-tight text-text-primary leading-[1.15]">
                {project.name}
              </h1>

              {project.tags && project.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {project.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-accent/25 bg-accent/10 px-2.5 py-[3px] text-[11.5px] leading-none text-accent"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {project.desc && (
                <p className="mt-3.5 text-[15px] text-text-secondary leading-relaxed">
                  {project.desc}
                </p>
              )}

              {meta.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-border pt-3.5 text-xs text-text-muted">
                  {meta.map((m) => (
                    <span key={m.label} className="inline-flex items-center gap-1.5">
                      <span>{m.label}：</span>
                      <span className="text-text-secondary">{m.value}</span>
                    </span>
                  ))}
                </div>
              )}

              {cover && (
                <div className="mt-5 overflow-hidden rounded-2xl border border-border bg-bg-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cover}
                    alt={project.name}
                    className="aspect-[21/9] w-full object-cover"
                  />
                </div>
              )}
            </header>

            {/* ───────── 分区导航（sticky）───────── */}
            {navItems.length > 0 && (
              <nav className="sticky top-14 z-40 -mx-4 mb-8 border-b border-border/70 bg-bg/85 px-4 py-2 backdrop-blur-md">
                <div className="flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {navItems.map((it) => {
                    const active = activeId === it.id;
                    return (
                      <button
                        key={it.id}
                        onClick={() => jump(it.id)}
                        className={`relative shrink-0 rounded-lg px-3 py-1.5 text-[13px] leading-snug transition-colors ${
                          active
                            ? "bg-accent/10 font-medium text-accent"
                            : "text-text-muted hover:bg-bg-soft hover:text-text-primary"
                        }`}
                      >
                        {it.label}
                      </button>
                    );
                  })}
                </div>
              </nav>
            )}

            {/* 截图画廊 */}
            {gallery.length > 0 && (
              <section className="mb-8">
                <div className={`grid gap-3 ${gallery.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {gallery.map((src, i) => (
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
              <section id="desc" className="mb-10 scroll-mt-28">
                <article
                  ref={articleRef}
                  className="prose max-w-none text-text-secondary"
                  dangerouslySetInnerHTML={{ __html: htmlWithIds }}
                />
              </section>
            )}

            {/* 特性亮点 */}
            {hasFeatures && (
              <section id="features" className="mb-10 scroll-mt-28">
                <h2 className="text-lg font-semibold text-text-primary mb-4">特性亮点</h2>
                <ul className="space-y-2.5">
                  {features.map((f, i) => (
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

            {/* 附件 */}
            {hasAttachments && (
              <section id="attachments" className="mb-10 scroll-mt-28">
                <h2 className="text-lg font-semibold text-text-primary mb-4">附件</h2>
                <div className="glass-card overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-text-muted">
                        <th className="w-16 px-4 py-2.5 font-medium">序号</th>
                        <th className="px-4 py-2.5 font-medium">文件名称</th>
                        <th className="w-24 px-4 py-2.5 font-medium text-right">下载</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attachments.map((a, i) => (
                        <tr key={`${a.name}-${i}`} className="border-b border-border/60 last:border-0">
                          <td className="px-4 py-2.5 text-text-muted tabular-nums">{i + 1}</td>
                          <td className="px-4 py-2.5 text-text-primary break-all">{a.name}</td>
                          <td className="px-4 py-2.5 text-right">
                            <a
                              href={a.url}
                              target={a.url.startsWith("http") ? "_blank" : undefined}
                              rel={a.url.startsWith("http") ? "noopener noreferrer" : undefined}
                              download={a.url.startsWith("http") ? undefined : true}
                              className="text-accent hover:underline"
                            >
                              下载 ↗
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 更新日志 */}
            {hasChangelog && (
              <section id="changelog" className="mb-10 scroll-mt-28">
                <h2 className="text-lg font-semibold text-text-primary mb-4">更新日志</h2>
                <ol className="relative ml-1.5 space-y-5 border-l border-border pl-5">
                  {changelog.map((c, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-accent/70 ring-4 ring-bg" />
                      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                        {c.date && <span className="tabular-nums">{c.date}</span>}
                        {c.tag && (
                          <span className="rounded px-1.5 py-0.5 text-[10px] bg-accent/10 text-accent">
                            {c.tag}
                          </span>
                        )}
                      </div>
                      {c.text && (
                        <p className="mt-1 text-sm text-text-secondary leading-relaxed">{c.text}</p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* 链接组 */}
            {hasLinks && (
              <section id="links" className="mb-10 scroll-mt-28">
                <h2 className="text-lg font-semibold text-text-primary mb-4">相关链接</h2>
                <div className="flex flex-wrap gap-2.5">
                  {links.map((l, i) => (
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

      {/* ───────── 右栏：关于本站 + 本页目录 + 项目文档 ───────── */}
      <ProjectRail
        project={project}
        allProjects={allProjects}
        activePage={null}
        toc={navItems}
        tocActive={activeId}
        onTocJump={jump}
      />
    </div>
  );
}
