"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import type { Project, ProjectPage } from "@/lib/projects";
import { useSiteConfig } from "@/components/site-config-provider";

type MiniProject = { slug: string; name: string };

export type RailTocItem = { id: string; label: string };

/** 个人卡顶部横幅（取自相册「沙丘」） */
const RAIL_BANNER = "/uploads/064c66b2-3a8b-47fe-9072-a4acbcf50c97.webp";

/* ───────────── 站点数据（文章数 / 标签数 / 运行天数）───────────── */
let statsCache: { posts: number; tags: number } | null = null;

function useBlogStats() {
  const [stats, setStats] = useState<{ posts: number; tags: number }>(
    statsCache ?? { posts: 0, tags: 0 }
  );
  useEffect(() => {
    if (statsCache) return;
    let cancelled = false;
    const base = process.env.NEXT_PUBLIC_API_URL || "/api";
    Promise.all([
      fetch(`${base}/posts?size=1`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${base}/tags`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([p, t]) => {
      if (cancelled) return;
      const next = {
        posts: typeof p?.totalElements === "number" ? p.totalElements : 0,
        tags: Array.isArray(t) ? t.length : 0,
      };
      statsCache = next;
      setStats(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return stats;
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex-1 text-center leading-tight">
      <div className="text-[15px] font-semibold tabular-nums text-text-primary">{value}</div>
      <div className="mt-0.5 text-[10.5px] text-text-muted">{label}</div>
    </div>
  );
}

/** 右栏顶部：关于本站（仿个人资料卡） */
function SiteProfileCard() {
  const { config } = useSiteConfig();
  const stats = useBlogStats();
  const [days, setDays] = useState(0);

  useEffect(() => {
    const f = Date.parse(config.founded || "");
    if (Number.isNaN(f)) return;
    setDays(Math.max(1, Math.floor((Date.now() - f) / 86_400_000)));
  }, [config.founded]);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-white/[0.03] shadow-[0_10px_26px_-18px_rgba(192,132,252,.55)]">
      <div className="relative h-24">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={RAIL_BANNER} alt="" className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-bg/60" />
      </div>
      <div className="relative px-3.5 pb-3">
        {config.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={config.avatarUrl}
            alt={config.name}
            className="-mt-7 block h-14 w-14 rounded-full border-[3px] border-bg bg-bg object-cover shadow-[0_6px_16px_-8px_rgba(0,0,0,.7)]"
          />
        ) : (
          <div className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full border-[3px] border-bg bg-bg-soft text-lg font-semibold text-accent">
            {(config.avatar || config.name || "田").slice(0, 1)}
          </div>
        )}
        <div className="mt-2 text-[15px] font-semibold leading-snug text-text-primary">
          {config.name}
        </div>
        {config.tagline && (
          <div className="mt-0.5 text-[11.5px] leading-relaxed text-text-muted">
            {config.tagline}
          </div>
        )}
        <div className="mt-3 flex items-center border-t border-border/60 pt-2.5">
          <Stat value={stats.posts} label="文章" />
          <i className="h-5 w-px bg-border" />
          <Stat value={stats.tags} label="标签" />
          <i className="h-5 w-px bg-border" />
          <Stat value={days} label="运行天数" />
        </div>
        <Link
          href="/about"
          className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2.5 text-[11.5px] text-text-muted transition-colors hover:text-text-primary"
        >
          <span className="text-accent">关于本站</span>
          <span>→</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * 项目详情页 / 子页共用的右侧栏（仿立创右侧栏位置）。
 * 上：关于本站个人卡 → 中：本页目录（仅概览页）→ 下：项目文档（分组目录 / 未挂文档提示）+ 全部项目。
 */
export default function ProjectRail({
  project,
  allProjects = [],
  activePage = null,
  toc = [],
  tocActive = "",
  onTocJump,
}: {
  project: Project;
  allProjects?: MiniProject[];
  activePage?: string | null;
  toc?: RailTocItem[];
  tocActive?: string;
  onTocJump?: (id: string) => void;
}) {
  const pages = project.pages ?? [];

  const groups: { title: string; items: ProjectPage[] }[] = [];
  for (const p of pages) {
    const title = p.group ?? "";
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.items.push(p);
    else groups.push({ title, items: [p] });
  }

  const base = `/projects/${project.slug}`;
  void allProjects;

  return (
    <aside className="hidden w-[292px] shrink-0 xl:block">
      <div className="thin-scroll sticky top-20 max-h-[calc(100vh-6rem)] space-y-3 overflow-y-auto pb-2 pr-0.5">
        <SiteProfileCard />

        {toc.length > 0 && (
          <div className="rounded-2xl border border-border bg-white/[0.03] p-3 pb-2 shadow-[0_10px_26px_-18px_rgba(192,132,252,.55)]">
            <div className="px-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              本页目录
            </div>
            <nav className="flex flex-col gap-0.5">
              {toc.map((it) => {
                const active = tocActive === it.id;
                return (
                  <button
                    key={it.id}
                    onClick={() => onTocJump?.(it.id)}
                    className={`rounded-lg border-l-2 px-2 py-1.5 text-left text-[13px] leading-snug transition-colors ${
                      active
                        ? "border-accent bg-accent/10 font-medium text-accent"
                        : "border-transparent text-text-muted hover:bg-bg-soft hover:text-text-primary"
                    }`}
                  >
                    {it.label}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        <div className="rounded-2xl border border-border bg-white/[0.03] p-3 pb-1.5 shadow-[0_10px_26px_-18px_rgba(192,132,252,.55)]">
          <div className="px-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
            项目文档
          </div>

          {pages.length > 0 ? (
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
                <div key={gi} className={g.title ? "mt-2.5" : ""}>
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
          ) : (
            <div className="mx-1 mb-1 rounded-xl border border-dashed border-border px-3 py-2.5 text-xs leading-relaxed text-text-muted">
              还没在这个项目下挂文档。
              <br />
              步骤 / 笔记以后放这里，按分组列出、当前篇高亮。
            </div>
          )}

          <div className="mt-2 border-t border-border/60">
            <Link
              href="/projects"
              className="mt-1 flex items-center gap-1.5 rounded-lg px-2 py-2 text-[12.5px] text-text-secondary transition-colors hover:bg-bg-soft hover:text-text-primary"
            >
              <ArrowLeft className="h-3 w-3" />
              全部项目
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
