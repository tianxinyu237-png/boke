// 看板猫(Pet)配置与本地互动状态
// 存储: 配置双写 localStorage(devlog-pet-config) + 服务器 SiteConfig.petConfig
//       互动状态(好感度)只存 localStorage(devlog-pet-state), 不给后端添负担

export interface PetConfig {
  // 显示
  enabled: boolean;
  showOnMobile: boolean;
  pageMode: "all" | "include" | "exclude";
  includePaths: string; // \n 分隔, 支持 * 通配
  excludePaths: string;
  position: "left" | "right";
  bottomOffset: number; // px
  width: number; // 桌面 canvas 宽 px
  mobileScale: number;
  opacityDefault: number;
  opacityOnHover: number;
  // 模型
  modelPath: string; // 相对 /live2d/models/
  modelScale: number;
  petName: string; // 气泡 {name} 占位符替换
  // 语库(每行一条)
  welcomeLines: string;
  clickLines: string;
  petLines: string;
  feedLines: string;
  idleLines: string;
  angryLines: string;
  levelUpLines: string;
  // 行为
  welcomeEnabled: boolean;
  idleEnabled: boolean;
  idleInterval: number; // 秒
  bubbleSeconds: number; // 气泡停留秒
  feelingsEnabled: boolean; // 好感度开关
  dailyMax: number; // 每日好感度加成上限
  dragEnabled: boolean;
  // 彩蛋互动(二期)
  selectEnabled: boolean; // 划词夸赞
  scrollEnabled: boolean; // 读到文末冒泡
  selectLines: string;
  scrollLines: string;
}

export const PET_MODELS = [
  { value: "/pets/fatfish/idle.webm", label: "🐳 大肥鱼(DeepSeek 蓝鲸)" },
  { value: "hijiki/hijiki.model.json", label: "🐈 hijiki 灰猫(内置)" },
];

/**
 * 每个模型自带一套人设。后台切换模型时把预设套上去，
 * 免得换成鱼还满嘴"喵"。用户在后台改过的文案优先，这里只做切换瞬间的填充。
 */
export const PET_MODEL_PRESETS: Record<string, Partial<PetConfig>> = {
  "/pets/fatfish/idle.webm": {
    petName: "大肥鱼",
    welcomeLines: [
      "……咕噜（浮上来了）",
      "你来啦，我就在这漂着",
      "我是{name}，吃白饭的那种",
    ].join("\n"),
    clickLines: [
      "戳我干嘛，我又不会吐泡泡",
      "……咕噜咕噜",
      "再戳我喷水给你看",
      "喂，看文章去啊",
      "我是鱼，不是玩具",
    ].join("\n"),
    petLines: [
      "……（被摸得翻了个面）",
      "咕噜咕噜，鳍都软了",
      "再摸摸，我尾巴给你摇一下",
      "嗯……这里很舒服",
    ].join("\n"),
    feedLines: [
      "白饭！我就吃这个",
      "咔嚓咔嚓……没有刺，好评",
      "唔姆，记住你的味道了",
      "好感度涨了，我很现实的",
    ].join("\n"),
    idleLines: [
      "今天也要加油哦",
      "代码看累了吧，歇会儿",
      "这篇写得挺认真的",
      "我就在这漂着，你忙你的",
      "喜欢的话记得点个赞",
    ].join("\n"),
    angryLines: [
      "别戳了，我要翻白肚了",
      "你当我是玩具吗",
      "哼，三秒不理你",
      "再戳我翻面给你看",
    ].join("\n"),
    levelUpLines: [
      "我们已经是「%s」啦",
      "羁绊升级：%s。以后我罩你",
    ].join("\n"),
  },
  "hijiki/hijiki.model.json": {
    petName: "小猫",
    welcomeLines: [
      "欢迎来到我的博客，喵～",
      "你来啦！今天想看点什么？",
      "你好呀～我是{name}，陪你逛博客",
    ].join("\n"),
    clickLines: [
      "喵？叫我干嘛～",
      "别点啦，再点我要害羞了！",
      "嘿嘿，被发现了～",
      "要不要去看看其他文章？",
      "敲键盘累了？摸摸我放松一下",
    ].join("\n"),
    petLines: [
      "喵呜～好舒服……",
      "呼噜呼噜……再摸摸",
      "蹭蹭你～",
      "最喜欢被摸头了",
    ].join("\n"),
    feedLines: [
      "小鱼干！谢谢投喂！",
      "咔嚓咔嚓……好吃！",
      "唔姆，记住你的味道了",
      "嘿嘿，好感度又涨啦",
    ].join("\n"),
    idleLines: [
      "今天也要加油哦～",
      "代码写累了就休息一下吧",
      "这篇文章写得真认真呢",
      "摸摸鱼，看看窗外吧",
      "喜欢的话记得点赞哦",
    ].join("\n"),
    angryLines: [
      "喵！再戳我要生气了！",
      "别闹了啦！",
      "你当我是玩具吗！",
      "哼！暂时不理你三秒",
    ].join("\n"),
    levelUpLines: [
      "我们已经是「%s」啦！",
      "羁绊升级：%s！以后多多关照喵",
    ].join("\n"),
  },
};

export const POSITIONS = [
  { value: "left", label: "左下角" },
  { value: "right", label: "右下角" },
];

export const LEVELS: { min: number; name: string }[] = [
  { min: 0, name: "陌生" },
  { min: 20, name: "眼熟" },
  { min: 60, name: "朋友" },
  { min: 120, name: "亲密" },
  { min: 200, name: "家人" },
];

export const DEFAULT_PET: PetConfig = {
  enabled: true,
  showOnMobile: true,
  pageMode: "all",
  includePaths: "",
  excludePaths: "",
  position: "left",
  bottomOffset: 0,
  width: 140,
  mobileScale: 0.5,
  opacityDefault: 0.8,
  opacityOnHover: 0.2,
  modelPath: "/pets/fatfish/idle.webm",
  modelScale: 1,
  petName: "大肥鱼",
  welcomeLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].welcomeLines!,
  clickLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].clickLines!,
  petLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].petLines!,
  feedLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].feedLines!,
  idleLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].idleLines!,
  angryLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].angryLines!,
  levelUpLines: PET_MODEL_PRESETS["/pets/fatfish/idle.webm"].levelUpLines!,
  welcomeEnabled: true,
  idleEnabled: true,
  idleInterval: 45,
  bubbleSeconds: 6,
  feelingsEnabled: true,
  dailyMax: 20,
  dragEnabled: true,
  selectEnabled: true,
  scrollEnabled: true,
  selectLines: [
    "好眼光！这段我也觉得是精华",
    "划线了？这是要划重点吗",
    "嘿嘿，你选中了干货",
    "记下来记下来，以后要考的",
  ].join("\n"),
  scrollLines: [
    "一口气读到这里，辛苦啦～",
    "到底啦！这篇是不是很有收获",
    "读完啦？要不要看看其他文章",
    "翻到底了，给你递个枕头(递)",
  ].join("\n"),
};

export const CONFIG_KEY = "devlog-pet-config";
export const HIDDEN_KEY = "devlog-pet-hidden";
export const STATE_KEY = "devlog-pet-state";

const API_BASE =
  typeof window !== "undefined"
    ? process.env.NEXT_PUBLIC_API_URL || "/api"
    : "/api";

export function normalizeConfig(parsed: Partial<PetConfig> | null | undefined): PetConfig {
  const c: PetConfig = { ...DEFAULT_PET, ...(parsed || {}) };
  const isNum = (v: unknown): v is number => typeof v === "number" && !Number.isNaN(v);
  const isBool = (v: unknown): v is boolean => typeof v === "boolean";
  const isStr = (v: unknown): v is string => typeof v === "string";
  if (!isBool(c.enabled)) c.enabled = DEFAULT_PET.enabled;
  if (!isBool(c.showOnMobile)) c.showOnMobile = DEFAULT_PET.showOnMobile;
  if (!isBool(c.welcomeEnabled)) c.welcomeEnabled = DEFAULT_PET.welcomeEnabled;
  if (!isBool(c.idleEnabled)) c.idleEnabled = DEFAULT_PET.idleEnabled;
  if (!isBool(c.feelingsEnabled)) c.feelingsEnabled = DEFAULT_PET.feelingsEnabled;
  if (!isBool(c.dragEnabled)) c.dragEnabled = DEFAULT_PET.dragEnabled;
  if (!isBool(c.selectEnabled)) c.selectEnabled = DEFAULT_PET.selectEnabled;
  if (!isBool(c.scrollEnabled)) c.scrollEnabled = DEFAULT_PET.scrollEnabled;
  if (!isStr(c.pageMode) || !["all", "include", "exclude"].includes(c.pageMode)) c.pageMode = DEFAULT_PET.pageMode;
  if (!isStr(c.position) || !["left", "right"].includes(c.position)) c.position = DEFAULT_PET.position;
  if (!isNum(c.bottomOffset)) c.bottomOffset = DEFAULT_PET.bottomOffset;
  if (!isNum(c.width) || c.width < 40) c.width = DEFAULT_PET.width;
  if (!isNum(c.mobileScale) || c.mobileScale <= 0) c.mobileScale = DEFAULT_PET.mobileScale;
  if (!isNum(c.opacityDefault) || c.opacityDefault <= 0) c.opacityDefault = DEFAULT_PET.opacityDefault;
  if (!isNum(c.opacityOnHover) || c.opacityOnHover < 0) c.opacityOnHover = DEFAULT_PET.opacityOnHover;
  if (!isNum(c.modelScale) || c.modelScale <= 0) c.modelScale = DEFAULT_PET.modelScale;
  if (!isNum(c.idleInterval) || c.idleInterval < 10) c.idleInterval = DEFAULT_PET.idleInterval;
  if (!isNum(c.bubbleSeconds) || c.bubbleSeconds < 2) c.bubbleSeconds = DEFAULT_PET.bubbleSeconds;
  if (!isNum(c.dailyMax) || c.dailyMax < 1) c.dailyMax = DEFAULT_PET.dailyMax;
  if (!isStr(c.modelPath)) c.modelPath = DEFAULT_PET.modelPath;
  if (!isStr(c.petName)) c.petName = DEFAULT_PET.petName;
  if (!isStr(c.includePaths)) c.includePaths = "";
  if (!isStr(c.excludePaths)) c.excludePaths = "";
  if (!isStr(c.welcomeLines)) c.welcomeLines = "";
  if (!isStr(c.clickLines)) c.clickLines = "";
  if (!isStr(c.petLines)) c.petLines = "";
  if (!isStr(c.feedLines)) c.feedLines = "";
  if (!isStr(c.idleLines)) c.idleLines = "";
  if (!isStr(c.angryLines)) c.angryLines = "";
  if (!isStr(c.levelUpLines)) c.levelUpLines = "";
  if (!isStr(c.selectLines)) c.selectLines = "";
  if (!isStr(c.scrollLines)) c.scrollLines = "";
  return c;
}

export function loadPetConfig(): PetConfig {
  if (typeof window === "undefined") return DEFAULT_PET;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) return normalizeConfig(JSON.parse(raw));
  } catch {}
  return DEFAULT_PET;
}

export function savePetConfig(config: PetConfig) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export async function loadPetConfigFromServer(): Promise<PetConfig | null> {
  try {
    const res = await fetch(`${API_BASE}/site-config`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.petConfig) {
      const parsed =
        typeof data.petConfig === "string" ? JSON.parse(data.petConfig) : data.petConfig;
      if (parsed && typeof parsed === "object") return normalizeConfig(parsed);
    }
  } catch {}
  return null;
}

export async function savePetConfigToServer(config: PetConfig): Promise<boolean> {
  try {
    const token = localStorage.getItem("admin_token");
    const res = await fetch(`${API_BASE}/site-config`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-Api-Key": token } : {}),
      },
      body: JSON.stringify({ petConfig: JSON.stringify(config) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ── 语库工具 ──

export function pickLine(lines: string, name?: string): string | null {
  if (!lines) return null;
  const arr = lines
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!arr.length) return null;
  const line = arr[Math.floor(Math.random() * arr.length)];
  return name ? line.replace(/\{name\}/g, name) : line;
}

// ── 好感度状态 ──

export interface PetState {
  affection: number; // 累计好感(浮点)
  interactions: number; // 互动总次数
  date: string; // YYYY-MM-DD(今日加成计数用)
  today: number; // 今日已加好感
}

export function getLevelIndex(affection: number): number {
  const a = Math.floor(affection);
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (a >= LEVELS[i].min) idx = i;
  }
  return idx;
}

export function getLevelName(affection: number): string {
  return LEVELS[getLevelIndex(affection)].name;
}

export function loadPetState(): PetState {
  if (typeof window === "undefined")
    return { affection: 0, interactions: 0, date: "", today: 0 };
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        affection: typeof s.affection === "number" ? s.affection : 0,
        interactions: typeof s.interactions === "number" ? s.interactions : 0,
        date: typeof s.date === "string" ? s.date : "",
        today: typeof s.today === "number" ? s.today : 0,
      };
    }
  } catch {}
  return { affection: 0, interactions: 0, date: "", today: 0 };
}

export function savePetState(s: PetState) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STATE_KEY, JSON.stringify(s));
}

export function resetPetState(): PetState {
  const s = { affection: 0, interactions: 0, date: "", today: 0 };
  savePetState(s);
  return s;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/**
 * 好感度加成(受每日上限约束)。返回实际加成与升级信息。
 */
export function applyAffection(
  delta: number,
  dailyMax: number
): { added: number; state: PetState; prevLevel: number; newLevel: number } {
  const state = loadPetState();
  const today = todayStr();
  if (state.date !== today) {
    state.date = today;
    state.today = 0;
  }
  const prevLevel = getLevelIndex(state.affection);
  const room = Math.max(0, dailyMax - state.today);
  const added = Math.min(delta, room);
  if (added > 0) {
    state.affection += added;
    state.interactions += 1;
    state.today += added;
  }
  savePetState(state);
  return { added, state, prevLevel, newLevel: getLevelIndex(state.affection) };
}

// ── 路径匹配(页面范围) ──

export function matchPage(pathname: string, mode: PetConfig["pageMode"], includeRaw: string, excludeRaw: string): boolean {
  if (mode === "all") return true;
  const toList = (raw: string) =>
    raw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  const toRe = (pat: string) =>
    new RegExp("^" + pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  if (mode === "include") {
    return toList(includeRaw).some((p) => toRe(p).test(pathname));
  }
  // exclude
  return !toList(excludeRaw).some((p) => toRe(p).test(pathname));
}

// ── 性格模板(后台一键覆盖语库, 2026-09-07 二期) ──

export interface PetPersonality {
  name: string;
  icon: string;
  desc: string;
  lines: {
    welcomeLines: string;
    clickLines: string;
    petLines: string;
    feedLines: string;
    idleLines: string;
    angryLines: string;
    levelUpLines: string;
    selectLines: string;
    scrollLines: string;
  };
}

const t = (arr: string[]) => arr.join("\n");

export const PERSONALITIES: PetPersonality[] = [
  {
    name: "软萌系",
    icon: "🐱",
    desc: "乖巧粘人，治愈系(与默认风格接近)",
    lines: {
      welcomeLines: t(["欢迎来到我的博客，喵～", "你来啦！今天想看点什么？", "你好呀～我是{name}，陪你逛博客"]),
      clickLines: t(["喵？叫我干嘛～", "别点啦，再点我要害羞了！", "嘿嘿，被发现了～", "要不要去看看其他文章？"]),
      petLines: t(["喵呜～好舒服……", "呼噜呼噜……再摸摸", "蹭蹭你～", "最喜欢被摸头了"]),
      feedLines: t(["小鱼干！谢谢投喂！", "咔嚓咔嚓……好吃！", "唔姆，记住你的味道了", "嘿嘿，好感度又涨啦"]),
      idleLines: t(["今天也要加油哦～", "代码写累了就休息一下吧", "这篇文章写得真认真呢", "摸摸鱼，看看窗外吧"]),
      angryLines: t(["喵！再戳我要生气了！", "别闹了啦！", "你当我是玩具吗！", "哼！暂时不理你三秒"]),
      levelUpLines: t(["我们已经是「%s」啦！", "羁绊升级：%s！以后多多关照喵"]),
      selectLines: t(["好眼光！这段我也觉得是精华", "划线了？要划重点吗", "嘿嘿，你选中了干货", "记下来记下来，以后要考的"]),
      scrollLines: t(["一口气读到这里，辛苦啦～", "到底啦！这篇是不是很有收获", "读完啦？要不要看看其他文章", "翻到底了，给你递个枕头(递)"]),
    },
  },
  {
    name: "傲娇系",
    icon: "😼",
    desc: "嘴硬心软，嫌弃但很在意你",
    lines: {
      welcomeLines: t(["哼，来了啊。", "我可没有在等你……只是刚好在这。", "想逛就逛，别指望我夸你。"]),
      clickLines: t(["干嘛！别戳我。", "喂，动手动脚的小心我挠你。", "哼……看在你常来的份上，不跟你计较。"]),
      petLines: t(["才、才没有很舒服呢！", "不许摸头！……好吧，勉强准了。", "你手好暖和……咳，我是说爪子！"]),
      feedLines: t(["小鱼干？算你有心。", "哼，以为这样就能收买我？……真香。", "下次多带点，听见没。"]),
      idleLines: t(["代码写完了吗就搁这看我？", "累了就休息，我可不想看你猝死。", "这篇写得还行……就一点点。"]),
      angryLines: t(["够了！我真的要生气了！", "你再戳一下试试看！", "烦死了！哼！"]),
      levelUpLines: t(["哼，「%s」……少得意，我才没有很在意。", "羁绊升级：%s？……随你高兴。"]),
      selectLines: t(["哼，眼光还行。", "这段倒是值得划线。", "不错……勉强夸你一下。"]),
      scrollLines: t(["读完了？还行吧，没白看。", "到底了。哼，还挺认真。", "看完就关了吧……记得常来。"]),
    },
  },
  {
    name: "高冷系",
    icon: "🧊",
    desc: "惜字如金，偶尔一句戳中你",
    lines: {
      welcomeLines: t(["你来了。", "随意看。", "……"]),
      clickLines: t(["有事？", "别闹。", "……嗯。"]),
      petLines: t(["……随你。", "嗯。", "够了。"]),
      feedLines: t(["谢了。", "味道尚可。", "有心。"]),
      idleLines: t(["专注。", "该休息了。", "写得可以。"]),
      angryLines: t(["过了。", "收手。", "……哼。"]),
      levelUpLines: t(["「%s」……随你高兴。", "%s？……也好。"]),
      selectLines: t(["这段不错。", "值得划线。", "嗯。"]),
      scrollLines: t(["读完了。", "到底了。", "不赖。"]),
    },
  },
  {
    name: "元气系",
    icon: "🌞",
    desc: "热情夸夸怪，行走的小太阳",
    lines: {
      welcomeLines: t(["嗨嗨！你来啦！", "欢迎光临！今天也元气满满！", "想我了没？我可想你了！"]),
      clickLines: t(["嘿嘿！陪你玩！", "再来一次再来一次！", "戳我干嘛，要我跳舞吗？"]),
      petLines: t(["好舒服！继续继续！", "嘿嘿嘿，幸福到冒泡！", "摸摸头，好运到！"]),
      feedLines: t(["哇！小鱼干！爱你！", "咔嚓咔嚓——幸福感爆棚！", "你是世界上最好的铲屎官！"]),
      idleLines: t(["加油加油！你超棒的！", "写累了就伸个懒腰吧！", "今天也要开开心心哦！"]),
      angryLines: t(["哇哇！好痒！别闹啦！", "哈哈哈……停下，我要笑死了！"]),
      levelUpLines: t(["哇！我们已经是「%s」啦！超开心！", "羁绊升级：%s！耶——！"]),
      selectLines: t(["哇这段写得太好了吧！", "好眼光！我也超爱这段！", "划线划得好！给你鼓掌！"]),
      scrollLines: t(["读完啦！你好厉害！", "到底了！收获满满吧！", "耶！又陪你读完一篇！"]),
    },
  },
  {
    name: "慵懒系",
    icon: "🍵",
    desc: "摆烂摸鱼，能躺着绝不坐着",
    lines: {
      welcomeLines: t(["啊……你来啦。", "随便坐，我就不起来了。", "嗯？要逛博客啊，好哦。"]),
      clickLines: t(["……干嘛。", "戳醒我了……", "别闹，我在晒太阳。"]),
      petLines: t(["呼噜……呼噜……", "嗯～再揉揉。", "舒服……不想动了……"]),
      feedLines: t(["吃的？张嘴……啊。", "嗯，谢了，不想动。", "放那吧，我一会吃。"]),
      idleLines: t(["代码写不完的……歇会吧。", "你卷吧，我躺了。", "世上无难事，只要肯摸鱼。"]),
      angryLines: t(["别戳了！我要睡觉！", "你打扰到我晒太阳了！", "再闹我咬你哦……哈欠。"]),
      levelUpLines: t(["唔……「%s」啊，行吧，随你。", "%s？……行，算你厉害。"]),
      selectLines: t(["这段……值得你划一下。", "嗯，有点东西。", "划吧划吧，我懒得动。"]),
      scrollLines: t(["读完啦？累不累，歇会。", "到底了……我也看完你了。", "不错，比我想的认真。"]),
    },
  },
];
