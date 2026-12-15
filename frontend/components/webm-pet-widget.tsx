"use client";

/**
 * 大肥鱼（DeepSeek 蓝鲸）WebM 桌宠渲染器 (2026-11-01)
 *
 * 与 live2d-widget.tsx 的 Live2DRenderer 保持完全一致的对外契约：
 *   都是 return null，自己往 document.body 挂一个 position:fixed 的元素，
 *   再通过 onReady(el) 把元素交回 pet-cat.tsx —— 后者用 getBoundingClientRect()
 *   锚定气泡/操作条/飘字，因此这里只要给的是 HTMLElement 就能无缝复用整套交互。
 *
 * 素材出处：插件 dsh-pet 0.3.8（MIT License, Copyright (c) 2026 PC2005-cloud）。
 * 已用 libvpx-vp9 重编码为 400x226 / 15fps / CRF42，VP9 AlphaMode 逐帧复验保留。
 *
 * 兼容性：Safari（含 iOS 全部浏览器）不支持 VP9 的 alpha 通道，会渲染成黑底方块，
 * 因此直接 onError 让上层回退到 Live2D 猫，而不是丢一个黑块在页面上。
 */

import { useEffect, useRef } from "react";
import { PET_CANVAS_Z } from "@/components/live2d-widget";

export interface WebmPetRendererProps {
  modelPath: string;
  width: number;
  mobileScale: number;
  position: "left" | "right";
  bottomOffset: number;
  isTouch: boolean;
  onReady?: (el: HTMLElement) => void;
  onError?: () => void;
}

/** 素材原始 400x226 */
const ASPECT = 400 / 226;
/** 配置里的 width 是按 Live2D 猫（瘦高）调的，鱼是扁宽的，需要横向放大才不会太小 */
const W_SCALE = 1.6;
/** 与 public/pets/fatfish/ 下的文件名一一对应 */
const CLIP_ORDER = ["idle", "sleep", "summon"] as const;

function resolveSrc(modelPath: string): string {
  if (/^(https?:)?\/\//.test(modelPath) || modelPath.startsWith("/")) return modelPath;
  return `/pets/${modelPath.replace(/^pets\//, "")}`;
}

/**
 * 只有当前文件名属于内置动作集时才启用多动作轮换，
 * 否则（用户填了自定义 webm）只播那一个，避免拼出不存在的 404 路径。
 */
function clipList(baseSrc: string): string[] {
  const m = baseSrc.match(/^(.*\/)([^/]+)\.webm$/i);
  if (!m) return [baseSrc];
  const cur = m[2];
  if (!(CLIP_ORDER as readonly string[]).includes(cur)) return [baseSrc];
  return CLIP_ORDER.map((n) => `${m[1]}${n}.webm`);
}

export default function WebmPetRenderer({
  modelPath,
  width,
  mobileScale,
  position,
  bottomOffset,
  isTouch,
  onReady,
  onError,
}: WebmPetRendererProps) {
  const cbRef = useRef({ onReady, onError });
  cbRef.current = { onReady, onError };

  useEffect(() => {
    // Safari 不支持 VP9 alpha → 黑底方块，回退
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const isSafari = /^((?!chrome|chromium|edg|android).)*safari/i.test(ua);
    if (isSafari) {
      cbRef.current.onError?.();
      return;
    }

    const base = resolveSrc(modelPath);
    const clips = clipList(base);
    const cssW = Math.round(width * W_SCALE);
    const cssH = Math.round(cssW / ASPECT);

    // 系统开了「减少动态效果」时不自动循环：只显示静帧，用户主动点击才播一次
    const motionMq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let reduced = !!motionMq?.matches;
    /** 加载完成后是否应当播放：reduce 下默认 false，用户主动触发时置 true */
    let wantsPlay = !reduced;

    const v = document.createElement("video");
    v.muted = true;
    v.defaultMuted = true;
    v.loop = !reduced;
    v.autoplay = !reduced;
    v.playsInline = true;
    v.preload = reduced ? "metadata" : "auto";
    v.src = base;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");
    v.setAttribute("aria-hidden", "true");
    v.style.position = "fixed";
    v.style.zIndex = String(PET_CANVAS_Z);
    v.style.opacity = "1";
    v.style.transition = "opacity 0.4s ease";
    v.style.pointerEvents = "none";
    v.style.objectFit = "contain";
    v.style.background = "transparent";
    v.style.userSelect = "none";
    v.style.setProperty("-webkit-user-drag", "none");
    if (position === "left") v.style.left = "0px";
    else v.style.right = "0px";
    v.style.bottom = `${20 + bottomOffset}px`;
    if (isTouch && mobileScale !== 1) {
      v.style.width = `${Math.round(cssW * mobileScale)}px`;
      v.style.height = `${Math.round(cssH * mobileScale)}px`;
    } else {
      v.style.width = `${cssW}px`;
      v.style.height = `${cssH}px`;
    }

    // 动作入口：外层点击/摸头/喂食/生气都会调它。
    // 首次切到某个 clip 需要下载（130~155KB），之后走浏览器缓存基本瞬时。
    let idx = 0;
    (v as unknown as { __petMotion: () => boolean }).__petMotion = () => {
      try {
        // 用户主动触发不受 reduce 限制（WCAG 约束的是自动播放），但只播一遍
        wantsPlay = true;
        if (reduced) v.loop = false;
        if (clips.length < 2) {
          v.currentTime = 0;
          void v.play().catch(() => {});
          return true;
        }
        idx = (idx + 1) % clips.length;
        v.src = clips[idx];
        void v.play().catch(() => {});
        return true;
      } catch {
        return false;
      }
    };

    let failed = false;
    const onErr = () => {
      if (failed) return;
      failed = true;
      cbRef.current.onError?.();
    };
    // 静帧定格位置：避开开头可能的过渡帧
    const STILL_AT = 0.5;
    const onLoaded = () => {
      if (wantsPlay) {
        void v.play().catch(() => {});
      } else {
        try {
          v.pause();
          if (v.duration > STILL_AT) v.currentTime = STILL_AT;
        } catch {
          /* noop */
        }
      }
    };
    // reduce 下播完一遍就停住，不留最后一帧的抖动
    const onEnded = () => {
      if (reduced) {
        try {
          v.pause();
        } catch {
          /* noop */
        }
      }
    };
    // 用户在系统里中途切换开关时实时响应
    const onMotionPrefChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
      wantsPlay = !reduced;
      v.loop = !reduced;
      if (reduced) {
        try {
          v.pause();
        } catch {
          /* noop */
        }
      } else {
        void v.play().catch(() => {});
      }
    };
    v.addEventListener("error", onErr);
    v.addEventListener("loadeddata", onLoaded);
    v.addEventListener("ended", onEnded);
    motionMq?.addEventListener?.("change", onMotionPrefChange);

    document.body.appendChild(v);
    cbRef.current.onReady?.(v as unknown as HTMLElement);

    return () => {
      v.removeEventListener("error", onErr);
      v.removeEventListener("loadeddata", onLoaded);
      v.removeEventListener("ended", onEnded);
      motionMq?.removeEventListener?.("change", onMotionPrefChange);
      try {
        v.pause();
      } catch {
        /* noop */
      }
      v.removeAttribute("src");
      try {
        v.load();
      } catch {
        /* noop */
      }
      v.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelPath, width, mobileScale, position, bottomOffset, isTouch]);

  return null;
}
