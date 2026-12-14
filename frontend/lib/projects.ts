import { putSiteConfig, type SaveResult } from "./config-save";
export interface ProjectLink {
  label: string;
  url: string;
}

export interface BomItem {
  name: string;
  spec?: string;
  qty?: string;
  price?: string;
  link?: string;
  note?: string;
}

export interface ProjectAttachment {
  name: string;
  url: string;
}

export interface ProjectChangelog {
  date: string;
  tag?: string;
  text: string;
}

export type ProjectPageKind = "md" | "bom" | "video";

/** 项目内子页面：材料清单 / 步骤 / 演示视频 … */
export interface ProjectPage {
  slug: string;
  title: string;
  /** 侧栏分组标题（同为空的归到无标题一组） */
  group?: string;
  kind?: ProjectPageKind;
  /** 内联 md（短内容） */
  md?: string;
  /** 正文文件，相对 /content/projects/<slug>/ */
  file?: string;
  items?: BomItem[];
  url?: string;
}

export interface Project {
  name: string;
  url?: string;
  desc: string;
  tags: string[];
  stars?: string;
  // 详情页字段(均可选,兼容旧数据)
  slug?: string;
  longDesc?: string;
  features?: string[];
  screenshots?: string[];
  links?: ProjectLink[];
  // 立创式项目头部信息（均可选）
  cover?: string;
  cost?: string;
  license?: string;
  created?: string;
  updated?: string;
  attachments?: ProjectAttachment[];
  changelog?: ProjectChangelog[];
  // 项目内目录（有值则左侧栏改成项目导航）
  pages?: ProjectPage[];
}

export interface ProjectsConfig {
  projects: Project[];
}

export const DEFAULT_PROJECTS: ProjectsConfig = {
  projects: [
    {
      name: "六足机器人 · 18 DOF",
      slug: "hexapod",
      url: "https://github.com/tianxinyu237-png/Hexapod-Robot",
      desc: "18 自由度六足机器人全栈工程：STM32F407 实时步态 + ESP32-S3 摄像头推流 + 浏览器调试台，约 1.5 万行代码，已开源。",
      tags: ["STM32F407", "ESP32-S3", "PCA9685", "Three.js", "嵌入式"],
      stars: "开源",
      longDesc: [
        "## 这是什么",
        "",
        "一台 18 自由度（每条腿 3 个关节 × 6 条腿）的六足机器人，从舵机时序到浏览器界面是自己写的一整套：STM32F407 实时步态、ESP32-S3 摄像头推流、Web 调试台。约 1.5 万行代码，已开源。",
        "",
        "## 硬件",
        "",
        "- 主控 STM32F407VET6，舵机 18 × MG996R（20kg·cm 金属齿）",
        "- 两片 PCA9685 分左右三条腿（I2C 0x40 / 0x41），JY61P 串口 IMU",
        "- 摄像头 ESP32-S3 + OV5640，手柄冰原狼 4（XInput）",
        "- 12V 电池 + 5V/2A 降压，整机 BOM 约 ¥587",
        "",
        "## 已完成",
        "",
        "- **步态引擎**：三角步态相位 + 落足点规划，配合 IMU 做坡度补偿",
        "- **舵机驱动**：18 路角度映射与限幅，逐通道自检能揪出坏舵机、坏线",
        "- **调试协议**：16 字节定长包，带 seq / checksum / flags，500ms 丢包自动回站姿",
        "- **WiFi 链路**：多 WiFi 列表 + SoftAP 网页配网，凭据存 NVS 不留明文；DHCP 漂移根治，端口自愈 8765 → 8774",
        "- **网页调试台**：three.js 三层关节层级 + 相位表步态，18 个舵机角度实时输出，可对照真机刻度；PyInstaller 打包成单个 exe，一键拉起步桥和相机",
        "",
        "## 在推进",
        "",
        "升降机构、整机重心标定、摄像头画面并进调试台主界面",
      ].join("\n"),
      features: [
        "18 自由度，每条腿 coxa / femur / tibia 三关节",
        "三角步态：两组腿相位差 180°，任意瞬间 3 条腿撑地",
        "手柄 UDP 遥控，16 字节协议 @50Hz，丢包 500ms 自动回站姿",
        "两片 PCA9685 分左右三腿，避开单片的 16 路上限",
        "浏览器三维调试台：3D 姿态 + 舵机角度读数 + 在线调参",
      ],
      links: [
        { label: "GitHub 仓库", url: "https://github.com/tianxinyu237-png/Hexapod-Robot" },
        { label: "手柄遥控台", url: "/gamepad" },
        { label: "六足仿真台", url: "/hexapod" },
      ],
      pages: [
        {
          "slug": "materials",
          "title": "材料清单",
          "group": "",
          "kind": "bom",
          "file": "",
          "url": "",
          "md": "整机 BOM 约 **¥587**。零件图鉴见 [docs/img/parts](https://github.com/tianxinyu237-png/Hexapod-Robot/tree/master/docs/img/parts)。",
          "items": [
            {
              "name": "主控",
              "spec": "STM32F407VET6 核心板",
              "qty": "1",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "舵机",
              "spec": "MG996R（20kg·cm 金属齿）",
              "qty": "18",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "舵机驱动",
              "spec": "PCA9685 16 路 PWM（I2C 0x40 / 0x41）",
              "qty": "2",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "姿态传感器",
              "spec": "JY61P（串口 IMU）",
              "qty": "1",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "摄像头",
              "spec": "ESP32-S3 + OV5640",
              "qty": "1",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "手柄",
              "spec": "冰原狼 4（XInput）",
              "qty": "1",
              "price": "",
              "link": "",
              "note": ""
            },
            {
              "name": "供电",
              "spec": "12V 电池 + 5V/2A 降压",
              "qty": "1 套",
              "price": "",
              "link": "",
              "note": ""
            }
          ]
        },
        {
          "slug": "step-1",
          "title": "01 · 到货验货 → 烧录成功",
          "group": "步骤",
          "kind": "md",
          "file": "step-1.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-2",
          "title": "02 · CubeMX 配置原理",
          "group": "步骤",
          "kind": "md",
          "file": "step-2.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-3",
          "title": "03 · CubeMX 数据库损坏排错",
          "group": "步骤",
          "kind": "md",
          "file": "step-3.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-4",
          "title": "04 · I2C 扫描 PCA9685",
          "group": "步骤",
          "kind": "md",
          "file": "step-4.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-5",
          "title": "05 · 单舵机扫角",
          "group": "步骤",
          "kind": "md",
          "file": "step-5.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-6",
          "title": "06 · 装配前必读",
          "group": "步骤",
          "kind": "md",
          "file": "step-6.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "step-7",
          "title": "07 · 供电与分电",
          "group": "步骤",
          "kind": "md",
          "file": "step-7.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-00",
          "title": "00 · 源文件职责表",
          "group": "代码解读",
          "kind": "md",
          "file": "code-00.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-01",
          "title": "01 · 学习路径",
          "group": "代码解读",
          "kind": "md",
          "file": "code-01.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-02",
          "title": "02 · 架构地图与阅读计划",
          "group": "代码解读",
          "kind": "md",
          "file": "code-02.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-03",
          "title": "03 · 入门版：六课看懂步态",
          "group": "代码解读",
          "kind": "md",
          "file": "code-03.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-04",
          "title": "04 · 原厂参数提取",
          "group": "代码解读",
          "kind": "md",
          "file": "code-04.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-05",
          "title": "05 · 进阶版 leg_gait × leg_angle",
          "group": "代码解读",
          "kind": "md",
          "file": "code-05.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-06",
          "title": "06 · leg_pca 逐行读",
          "group": "代码解读",
          "kind": "md",
          "file": "code-06.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-07",
          "title": "07 · 舵机通道重映射",
          "group": "代码解读",
          "kind": "md",
          "file": "code-07.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "code-08",
          "title": "08 · leg_pca_port 移植",
          "group": "代码解读",
          "kind": "md",
          "file": "code-08.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-00",
          "title": "总览 · 手柄的连接",
          "group": "手柄",
          "kind": "md",
          "file": "pad-00.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-01",
          "title": "00 · 学习路径",
          "group": "手柄",
          "kind": "md",
          "file": "pad-01.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-02",
          "title": "01 · 协议层 protocol.py",
          "group": "手柄",
          "kind": "md",
          "file": "pad-02.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-03",
          "title": "02 · 手柄桥 pc_pad_bridge",
          "group": "手柄",
          "kind": "md",
          "file": "pad-03.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-04",
          "title": "03 · 测试端 test_receiver",
          "group": "手柄",
          "kind": "md",
          "file": "pad-04.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "pad-05",
          "title": "04 · 蓝牙路线 Bluepad32",
          "group": "手柄",
          "kind": "md",
          "file": "pad-05.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "wifi-01",
          "title": "01 · WiFi 无线控制",
          "group": "WiFi",
          "kind": "md",
          "file": "wifi-01.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "wifi-02",
          "title": "02 · WiFi 联调断点",
          "group": "WiFi",
          "kind": "md",
          "file": "wifi-02.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "ref-00",
          "title": "00 · 项目历程与决策记录",
          "group": "参考",
          "kind": "md",
          "file": "ref-00.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "ref-05",
          "title": "05 · 逆运动学 leg_IK",
          "group": "参考",
          "kind": "md",
          "file": "ref-05.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "ref-06",
          "title": "06 · STM32 移植",
          "group": "参考",
          "kind": "md",
          "file": "ref-06.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "ref-01",
          "title": "为什么 PCA 的 GND 必须共地",
          "group": "参考",
          "kind": "md",
          "file": "ref-01.md",
          "md": "",
          "url": "",
          "items": []
        },
        {
          "slug": "video",
          "title": "演示视频",
          "group": "",
          "kind": "video",
          "file": "",
          "md": "",
          "url": "",
          "items": []
        }
      ]
    },
    {
      name: "devlog 博客",
      url: "/",
      desc: "基于 Next.js 14 + Spring Boot 3.3 的自建技术博客，支持 Markdown 编辑、代码高亮、粒子动效。",
      tags: ["Next.js", "Spring Boot", "TypeScript"],
      stars: "自建",
    },
    {
      name: "Floating Particles",
      url: "https://github.com",
      desc: "Halo 博客浮动粒子插件，19种粒子效果+13种鼠标特效。",
      tags: ["JavaScript", "Canvas", "Halo"],
    },
  ],
};

const API_BASE = typeof window !== "undefined"
  ? (process.env.NEXT_PUBLIC_API_URL || "/api")
  : "/api";

function normalizePages(raw: any): ProjectPage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ProjectPage[] = raw
    .filter((x: any) => x && x.slug && x.title)
    .map((x: any) => ({
      slug: String(x.slug),
      title: String(x.title),
      group: x.group ?? "",
      kind: x.kind === "bom" || x.kind === "video" ? x.kind : "md",
      md: x.md ?? "",
      file: x.file ?? "",
      url: x.url ?? "",
      items: Array.isArray(x.items)
        ? x.items.map((it: any) => ({
            name: it.name ?? "",
            spec: it.spec ?? "",
            qty: it.qty != null ? String(it.qty) : "",
            price: it.price != null ? String(it.price) : "",
            link: it.link ?? "",
            note: it.note ?? "",
          }))
        : [],
    }));
  return out.length ? out : undefined;
}

function normalizeProject(p: any): Project {
  return {
    name: p.name ?? "",
    url: p.url ?? "",
    desc: p.desc ?? p.description ?? "",
    tags: Array.isArray(p.tags) ? p.tags : [],
    stars: p.stars ?? "",
    slug: p.slug ?? "",
    longDesc: p.longDesc ?? p.long_description ?? "",
    features: Array.isArray(p.features) ? p.features : [],
    screenshots: Array.isArray(p.screenshots) ? p.screenshots : [],
    links: Array.isArray(p.links)
      ? p.links.map((l: any) => ({ label: l.label ?? l.name ?? "", url: l.url ?? "" }))
      : [],
    cover: p.cover ?? "",
    cost: p.cost != null ? String(p.cost) : "",
    license: p.license ?? "",
    created: p.created ?? "",
    updated: p.updated ?? "",
    attachments: Array.isArray(p.attachments)
      ? p.attachments
          .map((a: any) => ({ name: a.name ?? "", url: a.url ?? "" }))
          .filter((a: ProjectAttachment) => a.name || a.url)
      : [],
    changelog: Array.isArray(p.changelog)
      ? p.changelog
          .map((c: any) => ({ date: c.date ?? "", tag: c.tag ?? "", text: c.text ?? "" }))
          .filter((c: ProjectChangelog) => c.date || c.text)
      : [],
    pages: normalizePages(p.pages),
  };
}

export async function loadProjectsConfig(): Promise<ProjectsConfig> {
  try {
    const res = await fetch(`${API_BASE}/site-config`);
    if (!res.ok) return DEFAULT_PROJECTS;
    const data = await res.json();
    if (data.projectsConfig) {
      const parsed = typeof data.projectsConfig === "string"
        ? JSON.parse(data.projectsConfig)
        : data.projectsConfig;
      // 兼容两种存储格式:
      //  1) 标准对象格式 { "projects": [...] }
      //  2) 旧版纯数组格式 [ {...}, {...} ] (数据库里遗留的历史数据)
      let list: any[] = [];
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && Array.isArray(parsed.projects)) {
        list = parsed.projects;
      }
      if (list.length) {
        return { projects: list.map(normalizeProject) };
      }
    }
  } catch {}
  return DEFAULT_PROJECTS;
}

export async function saveProjectsConfig(config: ProjectsConfig): Promise<SaveResult> {
  return putSiteConfig("projectsConfig", config);
}

/* ------------------------------------------------------------------ *
 * Server-side helpers (used by server components / sitemap).
 * Never import these from a "use client" module.
 * ------------------------------------------------------------------ */

const SERVER_API = "http://backend:8080/api";

export async function loadProjectsConfigServer(): Promise<ProjectsConfig> {
  try {
    // 项目配置是后台最常改的数据，必须改完立刻生效。
    // 原来这里是 { next: { revalidate: 300 } }，导致后台改完要等 5 分钟才看得到，
    // 容易被误判成"保存失败"。项目页本身已是 force-dynamic，这里 no-store 不会
    // 增加额外的渲染成本（个人博客流量下每次打一次后端完全可接受）。
    const res = await fetch(`${SERVER_API}/site-config`, { cache: "no-store" });
    if (!res.ok) return DEFAULT_PROJECTS;
    const data = await res.json();
    if (!data.projectsConfig) return DEFAULT_PROJECTS;
    const parsed =
      typeof data.projectsConfig === "string" ? JSON.parse(data.projectsConfig) : data.projectsConfig;
    if (Array.isArray(parsed.projects)) {
      parsed.projects = parsed.projects.map((p: Project & { description?: string }) => ({
        ...p,
        desc: p.desc ?? p.description ?? "",
        pages: normalizePages(p.pages),
      }));
    }
    return { ...DEFAULT_PROJECTS, ...parsed };
  } catch {
    return DEFAULT_PROJECTS;
  }
}

export async function getProjectBySlugServer(slug: string): Promise<Project | null> {
  const cfg = await loadProjectsConfigServer();
  return cfg.projects.find((p) => p.slug === slug) ?? null;
}
