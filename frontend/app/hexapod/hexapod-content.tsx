"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SceneAPI } from "@/lib/hexapod-scene";

/** 跟 lib/hexapod-scene.ts 的 CFG.legs 保持一致（.ino BODY_X/BODY_Y 顺序） */
const LEGS = [
  { idx: 0, name: "右前" },
  { idx: 1, name: "右中" },
  { idx: 2, name: "右后" },
  { idx: 3, name: "左后" },
  { idx: 4, name: "左中" },
  { idx: 5, name: "左前" },
];
const JOINTS = ["coxa", "femur", "tibia"] as const;
const JOINT_CN = ["髋", "大腿", "小腿"];

/** bridge 的 WebSocket 端口，和 pc_pad_bridge.py 的 --ws-port 对齐 */
const WS_URL = "ws://127.0.0.1:8765";

export default function HexapodContent() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<SceneAPI | null>(null);

  const [gait, setGait] = useState(0);
  const [speed, setSpeed] = useState(45);
  const [lift, setLift] = useState(50);
  const [stopped, setStopped] = useState(false);
  const [autoDemo, setAutoDemo] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  /* ───────── 调试台状态 ───────── */
  const [tab, setTab] = useState<"live" | "debug">("live");
  const [wsUp, setWsUp] = useState(false);
  const [dbgOn, setDbgOn] = useState(false);
  const [selLeg, setSelLeg] = useState(0);
  /** deg[leg][joint] —— 真实舵机角 0~180 */
  const [deg, setDeg] = useState<number[][]>(() =>
    Array.from({ length: 6 }, () => [90, 90, 90]),
  );
  const wsRef = useRef<WebSocket | null>(null);

  /* 支持用 /hexapod#debug 直接打开调试台（收藏夹方便） */
  useEffect(() => {
    if (window.location.hash === "#debug") setTab("debug");
  }, []);

  useEffect(() => {
    let cancelled = false;
    let api: SceneAPI | null = null;

    (async () => {
      try {
        // 动态引入：SSR 阶段完全不碰 three，避免 window 访问问题
        const mod = await import("@/lib/hexapod-scene");
        // isConnected 检查：StrictMode 下第一次挂载的容器可能已经脱离文档
        if (cancelled || !rootRef.current || !rootRef.current.isConnected) return;

        const inst = mod.initHexapod(rootRef.current);
        // 竞态兜底：init 期间组件被卸载了，立刻清理，别留下野 canvas
        if (cancelled) {
          inst.dispose();
          return;
        }
        api = inst;
        apiRef.current = inst;
      } catch (e: unknown) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      api?.dispose();
      apiRef.current = null;
    };
  }, []);

  /* ───────── WebSocket 连 bridge（断线每 2 秒重连）───────── */
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (closed) return;
      let w: WebSocket;
      try {
        w = new WebSocket(WS_URL);
      } catch {
        timer = setTimeout(connect, 2000);
        return;
      }
      wsRef.current = w;
      w.onopen = () => setWsUp(true);
      w.onclose = () => {
        setWsUp(false);
        setDbgOn(false);
        if (!closed) timer = setTimeout(connect, 2000);
      };
      w.onerror = () => {
        /* onclose 会跟着来，这里不用管 */
      };
      w.onmessage = (ev) => {
        try {
          const o = JSON.parse(ev.data) as { t?: string; dbg?: number };
          if (o.t === "state") setDbgOn(!!o.dbg);
          if (o.t === "bye") setDbgOn(false);
        } catch {
          /* 忽略非 JSON */
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      try {
        wsRef.current?.close();
      } catch {
        /* noop */
      }
      wsRef.current = null;
    };
  }, []);

  const send = useCallback((obj: Record<string, unknown>) => {
    const w = wsRef.current;
    if (w && w.readyState === WebSocket.OPEN) {
      w.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }, []);

  /* ───────── 调试动作 ───────── */
  const doAll90 = () => {
    setDeg(Array.from({ length: 6 }, () => [90, 90, 90]));
    setDbgOn(true);
    send({ t: "all90" });
    for (let i = 0; i < 6; i++) apiRef.current?.setLegManual(i, 90, 90, 90);
  };

  const setOne = (leg: number, joint: number, v: number) => {
    const next = deg.map((r) => [...r]);
    next[leg][joint] = v;
    setDeg(next);
    setDbgOn(true);
    apiRef.current?.setLegManual(leg, next[leg][0], next[leg][1], next[leg][2]);
    /* 舵机编号 = 腿号 × 3 + 关节号（和固件 gait_list[18] 的顺序一致）*/
    send({ t: "servo", id: leg * 3 + joint, deg: v });
  };

  const doExit = () => {
    send({ t: "exit" });
    setDbgOn(false);
    apiRef.current?.clearAllManual();
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-8 pb-14 sm:px-6">
      <header className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight">
          六足机器人 <span className="text-[rgb(var(--color-accent))]">本机调试台</span>
        </h1>
        <p className="mt-1.5 text-sm text-[rgb(var(--color-text-muted))]">
          手柄实时驱动 18 个舵机，三角步态。右侧角度可直接对照真机刻度 ——
          <span className="text-[rgb(var(--color-text))]">舵机角 = 90 + 关节偏角</span>。
        </p>
      </header>

      {err && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          3D 场景初始化失败：{err}
        </div>
      )}

      <div
        ref={rootRef}
        className="flex flex-col overflow-hidden rounded-xl border border-[rgb(var(--color-border))] lg:h-[78vh] lg:min-h-[620px] lg:flex-row"
      >
        {/* 3D 区 */}
        <div
          data-stage
          className="relative min-h-[420px] flex-1 overflow-hidden bg-[#0b0d12] lg:min-h-0"
        >
          <div className="pointer-events-none absolute left-4 top-4 text-[11px] tracking-wide text-white/35">
            HEXAPOD <span className="text-[#c084fc]">18 DOF</span> · GAIT SIMULATOR
          </div>
          <div
            data-padstate
            className="pointer-events-none absolute right-4 top-4 text-right text-[11px] leading-relaxed text-white/40"
          >
            正在初始化…
          </div>
          <div className="pointer-events-none absolute left-4 top-9 text-[11px] leading-relaxed text-white/25">
            拖拽旋转 · 滚轮缩放 · 右键平移
          </div>

          {/* 悬浮控制条 */}
          <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#111620]/90 px-4 py-2.5 backdrop-blur">
            <span className="text-[11px] text-white/45">步态</span>
            <button
              type="button"
              onClick={() => {
                const n = (gait + 1) % 2;
                setGait(n);
                apiRef.current?.setGait(n);
              }}
              className={`rounded-lg border px-3 py-1 text-xs transition ${
                gait === 0
                  ? "border-[#0ea5e9] bg-[#0ea5e9]/15 text-[#0ea5e9]"
                  : "border-white/10 bg-white/5 text-white/70 hover:border-[#0ea5e9]/60"
              }`}
            >
              {gait === 0 ? "三角步态" : "波纹步态"}
            </button>

            <span className="text-[11px] text-white/45">速度</span>
            <input
              type="range"
              min={0}
              max={100}
              value={speed}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSpeed(v);
                apiRef.current?.setSpeed(v / 100);
              }}
              className="h-1 w-28 cursor-pointer appearance-none rounded bg-white/15 accent-[#0ea5e9]"
            />
            <span className="w-9 text-[11px] tabular-nums text-white/50">{speed}%</span>

            <span className="text-[11px] text-white/45">抬腿</span>
            <input
              type="range"
              min={0}
              max={100}
              value={lift}
              onChange={(e) => {
                const v = Number(e.target.value);
                setLift(v);
                apiRef.current?.setLift(v / 100);
              }}
              className="h-1 w-24 cursor-pointer appearance-none rounded bg-white/15 accent-[#0ea5e9]"
            />

            <button
              type="button"
              onClick={() => {
                setStopped(!stopped);
                apiRef.current?.toggleStop();
              }}
              className={`rounded-lg border px-3 py-1 text-xs transition ${
                stopped
                  ? "border-[#ff6b6b] bg-[#ff6b6b]/15 text-[#ff6b6b]"
                  : "border-white/10 bg-white/5 text-white/70 hover:border-[#ff6b6b]/60"
              }`}
            >
              急停
            </button>

            <button
              type="button"
              onClick={() => {
                setAutoDemo(!autoDemo);
                apiRef.current?.toggleAuto();
              }}
              className={`rounded-lg border px-3 py-1 text-xs transition ${
                autoDemo
                  ? "border-[#2bd6a0] bg-[#2bd6a0]/15 text-[#2bd6a0]"
                  : "border-white/10 bg-white/5 text-white/70 hover:border-[#2bd6a0]/60"
              }`}
            >
              自动演示
            </button>

            <span className="ml-auto text-[11px] tabular-nums text-white/35" data-fps>
              —
            </span>
          </div>
        </div>

        {/* 18 舵机读数 */}
        <aside
          data-servos
          className="w-full flex-none overflow-y-auto border-t border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg-soft))] p-3.5 lg:w-[310px] lg:border-l lg:border-t-0"
        >
          {/* 标签切换 */}
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-[rgb(var(--color-bg-mute))] p-1">
            {(["live", "debug"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`rounded-md px-2 py-1 text-[12px] transition ${
                  tab === k
                    ? "bg-[rgb(var(--color-bg-soft))] font-medium text-[rgb(var(--color-text))] shadow-sm"
                    : "text-[rgb(var(--color-text-muted))] hover:text-[rgb(var(--color-text))]"
                }`}
              >
                {k === "live" ? "实时读数" : "调试台"}
                {k === "debug" && dbgOn && (
                  <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[#2bd6a0] align-middle" />
                )}
              </button>
            ))}
          </div>

          {tab === "live" ? (
            <>
          <div className="mb-2.5 px-1 text-[13px] font-medium">
            18 舵机角度 <span className="text-[rgb(var(--color-accent))]">· 实时</span>
          </div>

          {LEGS.map((leg) => (
            <div key={leg.idx} className="mb-3">
              <div className="mb-1 flex items-center justify-between px-1 text-[11px] text-[rgb(var(--color-text-muted))]">
                <span>{leg.name}腿</span>
                <em className="not-italic text-[rgb(var(--color-accent))]">#{leg.idx}</em>
              </div>
              {JOINTS.map((j) => (
                <div key={j} className="mb-1 flex items-center gap-2 px-1">
                  <span className="w-11 flex-none font-mono text-[10px] text-[rgb(var(--color-text-muted))]">
                    {j}
                  </span>
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[rgb(var(--color-bg-mute))]">
                    <span className="absolute left-1/2 top-0 h-full w-px bg-[rgb(var(--color-border-hover))]" />
                    <div
                      data-bar={`leg${leg.idx}-${j}`}
                      className="absolute top-0 h-full rounded-full bg-[rgb(var(--color-accent))]"
                      style={{ left: "50%", width: 0 }}
                    />
                  </div>
                  <span
                    data-val={`leg${leg.idx}-${j}`}
                    className="w-12 flex-none text-right font-mono text-[10px] tabular-nums text-[rgb(var(--color-text-muted))]"
                  >
                    90.0°
                  </span>
                </div>
              ))}
            </div>
          ))}

          <div className="mt-3 border-t border-[rgb(var(--color-border))] pt-2.5 px-1 text-[10px] leading-relaxed text-[rgb(var(--color-text-muted))]">
            <div>
              左摇杆 <b className="text-[rgb(var(--color-text))]">前后 / 横移</b>
            </div>
            <div>
              右摇杆 <b className="text-[rgb(var(--color-text))]">转向 / 升降</b>
            </div>
            <div>
              <b className="text-[rgb(var(--color-text))]">LB</b> 换步态 ·{" "}
              <b className="text-[rgb(var(--color-text))]">A</b> 急停 ·{" "}
              <b className="text-[rgb(var(--color-text))]">Back</b> 高度回中
            </div>
            <div className="mt-1 opacity-70">没手柄时：WASD 平移 · QE 转向 · R/F 升降</div>
          </div>
            </>
          ) : (
            <>
              {/* ── 连接状态 ── */}
              <div
                className={`mb-3 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                  wsUp
                    ? "border-[#2bd6a0]/40 bg-[#2bd6a0]/10 text-[#2bd6a0]"
                    : "border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg-mute))] text-[rgb(var(--color-text-muted))]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 flex-none rounded-full ${
                    wsUp ? "bg-[#2bd6a0]" : "bg-[rgb(var(--color-text-muted))]"
                  }`}
                />
                <span className="flex-1 truncate">
                  {wsUp ? "已连 bridge · 8765" : "未连接 127.0.0.1:8765"}
                </span>
                {dbgOn && (
                  <em className="not-italic rounded bg-[#2bd6a0]/20 px-1.5 py-0.5 text-[10px]">
                    调试中
                  </em>
                )}
              </div>

              {/* ── 全站起 ── */}
              <button
                type="button"
                onClick={doAll90}
                disabled={!wsUp}
                className="mb-3 w-full rounded-lg border border-[#c084fc]/50 bg-[#c084fc]/15 px-3 py-2.5 text-[12.5px] font-medium text-[#c084fc] transition hover:bg-[#c084fc]/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                全站起 · 18 路 → 90°
              </button>

              {/* ── 6 条腿 ── */}
              <div className="mb-1 px-1 text-[10px] text-[rgb(var(--color-text-muted))]">
                选一条腿（编号按固件 1~6，点了看哪条动）
              </div>
              <div className="mb-3 grid grid-cols-3 gap-1.5">
                {LEGS.map((leg) => (
                  <button
                    key={leg.idx}
                    type="button"
                    onClick={() => setSelLeg(leg.idx)}
                    className={`rounded-lg border px-1 py-1.5 text-[11px] transition ${
                      selLeg === leg.idx
                        ? "border-[rgb(var(--color-accent))] bg-[rgb(var(--color-accent))]/15 font-medium text-[rgb(var(--color-accent))]"
                        : "border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg-mute))] text-[rgb(var(--color-text-muted))] hover:border-[rgb(var(--color-border-hover))]"
                    }`}
                  >
                    腿{leg.idx + 1}
                    <span className="ml-0.5 opacity-60">{leg.name}</span>
                  </button>
                ))}
              </div>

              {/* ── 选中腿的三个舵机 ── */}
              <div className="mb-2 flex items-center justify-between px-1 text-[11px]">
                <span className="text-[rgb(var(--color-text-muted))]">
                  腿{selLeg + 1} · {LEGS[selLeg].name}
                </span>
                <span className="font-mono text-[10px] text-[rgb(var(--color-accent))]">
                  #{selLeg * 3}~{selLeg * 3 + 2}
                </span>
              </div>

              {JOINTS.map((j, ji) => (
                <div
                  key={j}
                  className="mb-2 rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg-mute))] px-2 py-1.5"
                >
                  <div className="mb-1 flex items-center justify-between text-[10px]">
                    <span className="font-mono text-[rgb(var(--color-text-muted))]">
                      {j} <span className="opacity-60">{JOINT_CN[ji]}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[rgb(var(--color-text))]">
                      {deg[selLeg][ji]}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    step={1}
                    value={deg[selLeg][ji]}
                    onChange={(e) => setOne(selLeg, ji, Number(e.target.value))}
                    className="h-1 w-full cursor-pointer appearance-none rounded bg-[rgb(var(--color-border))] accent-[rgb(var(--color-accent))]"
                  />
                  <div className="mt-1 flex gap-1">
                    {[0, 45, 90, 135, 180].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setOne(selLeg, ji, v)}
                        className={`flex-1 rounded border px-1 py-0.5 font-mono text-[9.5px] transition ${
                          deg[selLeg][ji] === v
                            ? "border-[rgb(var(--color-accent))] bg-[rgb(var(--color-accent))]/20 text-[rgb(var(--color-accent))]"
                            : "border-[rgb(var(--color-border))] text-[rgb(var(--color-text-muted))] hover:border-[rgb(var(--color-border-hover))]"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <div className="mt-3 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => [0, 1, 2].forEach((ji) => setOne(selLeg, ji, 90))}
                  className="flex-1 rounded-lg border border-[rgb(var(--color-border))] px-2 py-1.5 text-[11px] text-[rgb(var(--color-text-muted))] transition hover:border-[rgb(var(--color-border-hover))]"
                >
                  本腿归 90°
                </button>
                <button
                  type="button"
                  onClick={doExit}
                  disabled={!wsUp}
                  className="flex-1 rounded-lg border border-[#ff6b6b]/40 px-2 py-1.5 text-[11px] text-[#ff6b6b] transition hover:bg-[#ff6b6b]/10 disabled:opacity-40"
                >
                  退出调试
                </button>
              </div>

              <p className="mt-3 border-t border-[rgb(var(--color-border))] pt-2 px-1 text-[10px] leading-relaxed text-[rgb(var(--color-text-muted))]">
                调试时固件<span className="text-[rgb(var(--color-text))]">绕过 IK</span>
                直接写舵机角，步态和手柄自动停发。25 秒没新命令，串口自动还给手柄。
                <br />
                先跑一遍{" "}
                <code className="rounded bg-[rgb(var(--color-bg-mute))] px-1 font-mono">
                  python pc_pad_bridge.py --serial auto
                </code>
              </p>
            </>
          )}
        </aside>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-[rgb(var(--color-text-muted))]">
        腿长参数写在 <code className="rounded bg-[rgb(var(--color-bg-soft))] px-1 py-0.5 font-mono">lib/hexapod-scene.ts</code> 的
        <code className="mx-1 rounded bg-[rgb(var(--color-bg-soft))] px-1 py-0.5 font-mono">CFG</code>
        —— coxa 51 / femur 65 / tibia 121 mm，机身 188 × 104 mm，6 个髋关节坐标取自
        <code className="mx-1 rounded bg-[rgb(var(--color-bg-soft))] px-1 py-0.5 font-mono">Hexapod.ino</code>
        的 <code className="font-mono">COXA_LENGTH / FEMUR_LENGTH / TIBIA_LENGTH / BODY_X / BODY_Y</code>，
        外形尺寸来自 <code className="font-mono">*.stl</code> 实测。改一个数，模型和角度表全跟着变。
        当前步态是相位表 + 正弦抬腿的简化算法，不是解析 IK。
      </p>
    </div>
  );
}
