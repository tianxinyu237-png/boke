# 01 · WiFi 无线控制：把那条 USB 线砍掉

> **一句话**
> ESP32 已经在跑 WiFi（摄像头推流就是走它），再给它加一个 **TCP → UART 桥**，就能把手柄那条 USB 线换成无线。**硬件一根线都不用动，两端各加一段代码。**

> **定位**
> 这是**施工清单**，不是教学篇。你自己敲，按顺序做，每步都有判据。
> 卡住先翻 §7 坑表，再翻 §8 自测。

---

## 0 全景：现在 vs 目标

### 现在（有线）

```
   冰原狼4 手柄
        │  USB
        ▼
      PC ── pc_pad_bridge.py ── 16字节包 ──USB──┐
                                                │
                                          CH340 (COM19)
                                                │
                                          USART2 (PA2/PA3)
                                                │
                                            STM32F407
                                                │ I2C
                                           2×PCA9685 ── 18 舵机
                                                │
                                          USART1 (PA9/PA10)
                                                │  ← 线接着，但没人用
                                          ESP32-S3 ──WiFi──> 摄像头 UDP 7777 ──> PC 看画面
```

**问题**：控制链路绑死在 USB 上，机器人一动就得拖线。

### 目标（无线）

```
   冰原狼4 手柄
        │  USB
        ▼
      PC ── pc_pad_bridge.py ── 16字节包 ──WiFi TCP──┐
                                                     │
                                              192.168.137.153:3333
                                                     │
                                                ESP32-S3
                                                     │ UART1 (GPIO41/42)
                                                     │ 115200 8N1
                                                USART1 (PA9/PA10)
                                                     │
                                                STM32F407
                                                     │ I2C
                                                2×PCA9685 ── 18 舵机
```

**关键设计：两路并存，共用同一个解析状态机。**
插着 USB 调试的同时，无线也能开——互不打架。

---

## 1 现状盘点：你到底缺什么

| 项 | 状态 | 证据 |
|---|---|---|
| ESP32 连 WiFi | ✅ **已经在跑** | `192.168.137.153`，摄像头 UDP 推流正常，`Clients: 1` |
| ESP32 的蓝牙 | 🟡 硬件有（BLE 5.0），**代码没有** | `espproject/main/` 里没有任何蓝牙代码 |
| ESP32 ↔ STM32 串口 | ✅ **线已接好** | GPIO41/42 → PA10/PA9 |
| ESP32 的 UART 输出 | ❌ **一行都没有** | `grep UART_NUM espproject/main/*.c` 无结果 |
| STM32 的 USART1 | ❌ **`.ioc` 里压根没启用** | `Mcu.IP0=I2C1 / IP1=NVIC / IP2=RCC / IP3=SYS / IP4=USART2` |
| STM32 的手柄解析 | ✅ 完整跑通 | `app_pad.c` 的 `Pad_FeedByte()` 状态机 |

**结论：不是「能不能」，是「两端都还是空的」。**

> **一个常见误解**
> 「ESP32 只能做视频」是错的。它就一颗通用 MCU + WiFi/BLE 射频，摄像头只是它当前跑的那个任务。
> **WiFi 这条路早就通了**——你看到的画面就是证据。缺的只是「让这条 WiFi 顺便捎带控制指令」的代码。

---

## 2 两条路，选一条

| | **A · PC 无线控制** | **B · 手柄直连（Bluepad32）** |
|---|---|---|
| 链路 | 手柄→PC→WiFi→ESP32→STM32 | 手柄→蓝牙→ESP32→STM32 |
| 要不要 PC | **要** | 不要 |
| 改动量 | 小（约 150 行，三端） | 大（ESP32 固件重构） |
| 和摄像头共存 | ✅ 天然共存 | ⚠️ 抢 ESP32 算力，要排任务优先级 |
| 调试方便度 | ✅ 网页界面就能看状态 | 只能在板子上看串口 |
| 风险 | 低 | 中高 |

**推荐先做 A。** 理由三条：

1. **PC 端和网页几乎不用动**——协议包原样复用（`HX` + 异或校验那套已经跑通了）
2. **A 做完再叠 B，不冲突**。B 只是在 ESP32 里多一个「手柄输入源」，向上仍然走同一个 UART 出口
3. **B 会跟摄像头抢资源**。一个 S3 同时跑蓝牙主机 + 摄像头推流 + UDP，得仔细排任务，坑多

> 本文档只写 **A 方案**。B 的规划见 [04-蓝牙路线-Bluepad32](/projects/hexapod/pad-05)。

---

## 3 STM32 侧改造（4 处）

### 3.0 改动范围

| # | 文件 | 改什么 | 行数 |
|---|---|---|---|
| 1 | `Core/Src/main.c` | 加 `MX_USART1_UART_Init()` + 调用 | +25 |
| 2 | `Core/Src/stm32f4xx_hal_msp.c` | `HAL_UART_MspInit` 加 USART1 分支 | +15 |
| 3 | `Core/Src/stm32f4xx_it.c` | 加 `USART1_IRQHandler` | +5 |
| 4 | `Core/Src/app_pad.c` | 接收上下文拆成两份，双路挂中断 | +40 |
| 5 | `Core/Inc/app_pad.h` | 无改动（`Pad_Start()` 签名不变） | 0 |

**先不做什么**：不改 `.ioc`。手写初始化比让 CubeMX 重新生成安全得多——重新生成会覆盖你在 `USER CODE` 区外写的所有东西。

---

### 3.1 `main.c` · 加 USART1 句柄和初始化

**① 句柄声明**（在 `huart2` 那一行旁边，`/* USER CODE BEGIN PV */` 区内）

找到约 **68 行**：

```c
UART_HandleTypeDef huart2;
```

改成：

```c
UART_HandleTypeDef huart2;   /* 有线：CH340 → 手柄包 */
UART_HandleTypeDef huart1;   /* 无线：ESP32 → 手柄包 */
```

**② 函数原型**（约 **86 行**，`static void MX_USART2_UART_Init(void);` 后面）

```c
static void MX_USART2_UART_Init(void);
static void MX_USART1_UART_Init(void);   /* ← 新增 */
```

**③ 初始化函数体**（放在 `MX_USART2_UART_Init()` 函数**后面**，整个函数复制粘贴）

```c
/* ============================================================================
 * USART1：无线手柄链路（ESP32-S3 桥接）
 *
 * 参数和 USART2 完全一致，原因：
 *   - ESP32 侧 UART 也配 115200 8N1，两边必须对齐
 *   - 包格式是同一套 16 字节手柄包，不需要不同速率
 *
 * ★ PA9 = TX（发往 ESP32 GPIO42）
 *   PA10 = RX（收自 ESP32 GPIO41）
 *   交叉接线！TX 接 RX，RX 接 TX，别直连。
 * ==========================================================================*/
static void MX_USART1_UART_Init(void)
{
  huart1.Instance = USART1;
  huart1.Init.BaudRate = 115200;
  huart1.Init.WordLength = UART_WORDLENGTH_8B;
  huart1.Init.StopBits = UART_STOPBITS_1;
  huart1.Init.Parity = UART_PARITY_NONE;
  huart1.Init.Mode = UART_MODE_TX_RX;
  huart1.Init.HwFlowCtl = UART_HWCONTROL_NONE;
  huart1.Init.OverSampling = UART_OVERSAMPLING_16;
  if (HAL_UART_Init(&huart1) != HAL_OK)
  {
    Error_Handler();
  }
  /* USER CODE BEGIN USART1_Init 2 */
  /* 中断优先级 5：和 USART2 同级。
   * 同级不会互相抢占，但都能打断主循环 —— 手柄包要的就是这个响应速度。 */
  HAL_NVIC_SetPriority(USART1_IRQn, 5, 0);
  HAL_NVIC_EnableIRQ(USART1_IRQn);
  /* 注意：这里不挂 HAL_UART_Receive_IT。
   * 统一在 Pad_Start() 里挂，两路一起挂，避免初始化和接收逻辑分家。 */
  /* USER CODE END USART1_Init 2 */
}
```

**④ 调用它**（约 **162 行**，`MX_USART2_UART_Init();` 之后）

```c
  MX_USART2_UART_Init();
  MX_USART1_UART_Init();   /* ← 新增：无线链路 */
```

> **`Pad_Start()` 现在会被调用两次**
> `MX_USART2_UART_Init()` 的末尾已经有 `Pad_Start();`。
> 改完之后 `Pad_Start()` 内部会同时挂两路，所以**不要**在 `MX_USART1_UART_Init()` 里再调一次。
> 保持「只在 USART2 初始化末尾调一次」——两路中断一起挂上。

**Build 判据**：编译 0 Error。此时还没接板子，`huart1` 初始化会跑，但没中断进来，**机器人行为应该完全不变**。这一步别省，先确认「改了但没反应」是正常的。

---

### 3.2 `stm32f4xx_hal_msp.c` · 配 PA9/PA10

找到 `HAL_UART_MspInit()`（约 **164 行**），里面现在只有 `if(huart->Instance==USART2) {...}`。

在它的**右大括号后面**加一个 `else if` 分支：

```c
  if(huart->Instance==USART2)
  {
    /* ... 原有的，一个字都别动 ... */
  }
  else if(huart->Instance==USART1)
  {
    /* USER CODE BEGIN USART1_MspInit 0 */

    /* USER CODE END USART1_MspInit 0 */
    /* Peripheral clock enable */
    __HAL_RCC_USART1_CLK_ENABLE();

    __HAL_RCC_GPIOA_CLK_ENABLE();
    /**USART1 GPIO Configuration
    PA9     ------> USART1_TX
    PA10    ------> USART1_RX
    */
    GPIO_InitStruct.Pin = GPIO_PIN_9|GPIO_PIN_10;
    GPIO_InitStruct.Mode = GPIO_MODE_AF_PP;          /* 复用推挽：串口必须用这个 */
    GPIO_InitStruct.Pull = GPIO_NOPULL;
    GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_VERY_HIGH;
    GPIO_InitStruct.Alternate = GPIO_AF7_USART1;     /* ★ AF7。USART2 也是 AF7，别写成 AF8 */
    HAL_GPIO_Init(GPIOA, &GPIO_InitStruct);

    /* USER CODE BEGIN USART1_MspInit 1 */

    /* USER CODE END USART1_MspInit 1 */
  }
```

> **这个 `GPIO_AF7_USART1` 写错，编译器不报错**
> 复用编号写错（比如写成 `AF8`）的表现是：**初始化全 OK、编译 0 错误、但一个字节都收不到**。
> 你会以为是 ESP32 没发、线接错了、波特率不对，查一晚上。
> 判据：`USART1` 和 `USART2` 在 F407 上都挂在 **AF7**。参见 `stm32f407xx.h` 里的 `GPIO_AF7_USART1`。

**Build 判据**：0 Error。烧进去之后**行为仍然不变**（还没挂中断）。

---

### 3.3 `stm32f4xx_it.c` · 加中断服务函数

找到约 **244 行** 的 `USART2_IRQHandler()`，在**它后面**加：

```c
/**
  * @brief USART1 全局中断 —— 无线手柄链路（ESP32）
  *        解析逻辑和 USART2 共用，在 app_pad.c 的回调里分流。
  */
void USART1_IRQHandler(void)
{
    HAL_UART_IRQHandler(&huart1);
}
```

> **少了这个函数，编译能过、链接能过、板子不响应**
> `startup_stm32f407xx.s` 的向量表里 `USART1_IRQHandler` 是一个**默认死循环**（`B .`）。
> 你没实现它 → 中断一进来就卡死在 `B .` → 主循环再也不跑 → 板子「还亮着灯但什么都不做」。
> 这个症状和 HardFault 很像，但用调试器看 PC 会停在 `startup` 文件里。

**Build 判据**：0 Error。

---

### 3.4 `app_pad.c` · ★ 核心改动（双路接收）

这一节是整个改造的**唯一设计难点**。

#### 问题：现有状态机是「单例」的

现在的 `Pad_FeedByte()` 直接操作三个 `static` 变量（**27-29 行 + 49 行**）：

```c
static uint8_t  rx_byte;                    /* 第 27 行 */
static uint8_t  rx_buf[PAD_PKT_SIZE];       /* 第 28 行 */
static uint8_t  rx_len;                     /* 第 29 行 */
static uint8_t  rx_target;                  /* 第 49 行 */
```

**如果两路直接共用这四个变量，会出什么事？**

| 时刻  | USART2（有线） | USART1（无线） | `rx_len` | 结果               |
| --- | ---------- | ---------- | -------- | ---------------- |
| T0  | 收到 `H`     | —          | 1        | 正常               |
| T1  | 收到 `X`     | —          | 2        | 正常               |
| T2  | —          | 收到 `H`     | 3        | **无线把有线的半截包续上了** |
| T3  | —          | 收到 `X`     | 4        | 校验必失败，**两路一起丢掉** |

**症状**：两路同时开的时候，丢包率暴涨，但你单独测哪一路都是好的。

#### 解法：给每路一份独立的接收上下文

**① 新增结构体和两份实例**（替换掉原来 28-29 行和 49 行的三个变量）

把 **27-29 行** 和 **49 行** 的声明改成这样：

```c
/* ---- 手柄链路：每路一份接收上下文 ----
 * ★ 必须分开：两路同时接收时，共享 rx_buf/rx_len 会互相「续包」，
 *   导致校验必失败、两路一起丢。详见 §7 坑表第一条。 */
typedef struct
{
    uint8_t buf[PAD_PKT_SIZE];   /* 组包缓冲 */
    uint8_t len;                 /* 已收字节数 */
    uint8_t target;              /* 本包应凑满的长度（16 或 8） */
} PadRxCtx;

static uint8_t  rx_byte;                     /* USART2 落地的字节 */
static uint8_t  rx_byte1;                    /* USART1 落地的字节 */
static PadRxCtx ctx_wire;                    /* 有线：CH340 */
static PadRxCtx ctx_wifi;                    /* 无线：ESP32 */
```

> 原来那三个 `static uint8_t rx_buf/rx_len/rx_target` 和 `rx_byte` 里的三个，全部删掉。
> `rx_byte` 保留（USART2 用），另外加 `rx_byte1`（USART1 用）。

**② 改函数签名**（第 **52 行**）

```c
static void Pad_FeedByte(uint8_t b)          /* ← 旧 */
```

改成：

```c
static void Pad_FeedByte(PadRxCtx *c, uint8_t b)   /* ← 新，多一个上下文指针 */
```

**③ 函数体内部：所有 `rx_buf` → `c->buf`，`rx_len` → `c->len`，`rx_target` → `c->target`**

逐行替换（**52-135 行**范围内）。改完是这样：

```c
static void Pad_FeedByte(PadRxCtx *c, uint8_t b)
{
    uint8_t i, chk;
    int16_t v;

    /* 第 0 字节：必须是 'H' */
    if (c->len == 0u)
    {
        if (b == (uint8_t)'H') { c->buf[c->len++] = b; }
        return;
    }

    /* 第 1 字节：必须是 'X'；如果是 'H' 就当成新帧头再来 */
    if (c->len == 1u)
    {
        if (b == (uint8_t)'X')      { c->buf[c->len++] = b; }
        else if (b != (uint8_t)'H') { c->len = 0u; }
        return;
    }

    c->buf[c->len++] = b;

    /* 第 3 字节（version）到了才知道这包多长：
     *   0x01 = 手柄包 16 字节
     *   0x02 = 调试包  8 字节 */
    if (c->len == 3u)
    {
        if      (c->buf[2] == 0x01u) { c->target = PAD_PKT_SIZE; }
        else if (c->buf[2] == 0x02u) { c->target = DBG_PKT_SIZE; }
        else                         { c->len = 0u; return; }   /* 不认识的版本，丢 */
    }
    if (c->len < c->target) { return; }

    /* 凑满，校验 */
    chk = 0u;
    for (i = 0u; i < (uint8_t)(c->target - 1u); i++) { chk ^= c->buf[i]; }

    if (chk == c->buf[c->target - 1u])
    {
        if (c->buf[2] == 0x01u)
        {
            /* ---------- 手柄包 ---------- */
            v = (int16_t)((uint16_t)c->buf[5] | ((uint16_t)c->buf[6] << 8));
            pad_nx = PAD_DZ((float)v / 32767.0f);      /* 带死区 */

            v = (int16_t)((uint16_t)c->buf[9] | ((uint16_t)c->buf[10] << 8));
            pad_nw = PAD_DZ((float)v / 32767.0f);      /* 带死区 */

            v = (int16_t)((uint16_t)c->buf[7] | ((uint16_t)c->buf[8] << 8));
            pad_ny = PAD_DZ((float)v / 32767.0f);      /* 横移，带死区 */

            v = (int16_t)((uint16_t)c->buf[11] | ((uint16_t)c->buf[12] << 8));
            pad_bh = PAD_DZ((float)v / 32767.0f);      /* 机身升降，带死区 */

            pad_spd   = (float)c->buf[13] / 255.0f;
            pad_stop  = ((c->buf[4] & 0x01u) != 0u) ? 1u : 0u;   /* bit0 A  急停 */
            pad_stand = ((c->buf[4] & 0x08u) != 0u) ? 1u : 0u;   /* bit3 X  站立撑起 */

            pad_tick = HAL_GetTick();
            pad_link = 1u;

            /* ---- 以下全部原样保留（这段没有 rx_buf 引用）----
             * 原文件 130~137 行：抢控制权判断 + 开总闸 */
            if ((pad_nx != 0.0f) || (pad_nw != 0.0f) || (pad_ny != 0.0f))
            {
                dbg_mode  = 0u;
                dbg_dirty = 0u;
                dbg_hold  = 0u;
            }
            Servo_Arm();
        }
        else
        {
            /* ========== 调试包 0x02（原文件 139~232 行，整块粘过来）==========
             * 这 94 行是舵机调试命令分发（急停 / 全 90 / 单舵机 / 标定 / 心跳）。
             * 不需要逐行理解它——它跟你这次改造无关。只做「机械替换」：
             *
             *   原写法          →  改成
             *   rx_buf[N]       →  c->buf[N]         （共 11 行 / 13 处引用）
             *   rx_len = 0u     →  c->len = 0u       （共 2 处：第 171、235 行）
             *
             * 精确位置（按原文件行号）：
             *   146  rx_buf[3]              → c->buf[3]
             *   152  rx_buf[3]              → c->buf[3]
             *   153  rx_buf[3]              → c->buf[3]
             *   154  rx_buf[3]              → c->buf[3]
             *   155  rx_buf[3]              → c->buf[3]
             *   168  rx_buf[3]              → c->buf[3]
             *   171  rx_len = 0u            → c->len = 0u
             *   181  rx_buf[3]              → c->buf[3]
             *   182  rx_buf[4]              → c->buf[4]
             *   185  rx_buf[5] rx_buf[6]    → c->buf[5] c->buf[6]
             *   211  rx_buf[3]              → c->buf[3]
             *   212  rx_buf[5] rx_buf[6]    → c->buf[5] c->buf[6]
             *   235  rx_len = 0u            → c->len = 0u
             *
             * ⚠ 146 行那处要注意：它前面有 `if (rx_buf[3] == DBG_HB)` 判断心跳，
             *   改成 c->buf[3] 就行，逻辑不动。
             *
             * 🔴 实测翻车点 2：原文件 211~212 行有个局部变量就叫 c
             *     uint8_t  c = rx_buf[3];
             *     uint16_t a = (uint16_t)rx_buf[5] | ((uint16_t)rx_buf[6] << 8);
             *   机械替换成 c->buf[3] 之后变成
             *     uint8_t  c = c->buf[3];        ← 编译报
             *   报错原文：member reference type 'uint8_t' (aka 'unsigned char') is not a pointer
             *   因为此时 c 既是函数参数（指针）又是刚声明的 uint8_t。
             *
             *   正确做法：局部变量改名，参数不动
             *     uint8_t  cmd = c->buf[3];
             *     uint16_t ang = (uint16_t)c->buf[5] | ((uint16_t)c->buf[6] << 8);
             *   同块内后面 4 处 c == / a == 也要跟着改成 cmd / ang。
             */
        }
    }
    else
    {
        /* 校验失败：丢掉整包，重新找帧头（原有逻辑） */
    }

    c->len = 0u;   /* 原第 235 行：不管校验过没过都重新对齐 */
}
```

> **怎么确认没改漏**
> 改完编译，如果报 `use of undeclared identifier 'rx_buf'`，编译器会指到具体行号——那就是漏的一处。
> **全部替换干净后，这个错误会消失**，这是最可靠的自检方式，比人眼扫一遍准。

> **这一步别用「查找替换」全局改**
> `rx_buf` 在别的函数里可能也有同名字段。**只在这个函数体内改**。
> 改完编译，看有没有 `use of undeclared identifier 'rx_buf'` —— 有就说明漏改了一处。

**④ `Pad_Start()` 挂两路**（第 **242 行**）

> **实测翻车点 1：`Pad_Start()` 的调用位置必须挪**
> 原工程在 `MX_USART2_UART_Init()` 末尾调 `Pad_Start()`。
> 改成双路之后，那里调会**先挂 `huart1`、后初始化 `huart1`**——
> 顺序是 `MX_USART2_UART_Init()`（内含 Pad_Start）→ `MX_USART1_UART_Init()`。
> 此时 `huart1.Instance` 还是 NULL，`HAL_UART_Receive_IT` 静默失败，**编译 0 错误、运行不收数据**。
>
> **正确做法**：
> 1. 删掉 `MX_USART2_UART_Init()` 末尾那行 `Pad_Start();`
> 2. 在 `main()` 里两个 UART 都初始化完之后单独调一次：
>
> ```c
>   MX_USART2_UART_Init();
>   MX_USART1_UART_Init();
>
>   /* ★ 两路 UART 都初始化完，再统一挂接收中断 */
>   Pad_Start();
> ```

```c
void Pad_Start(void)
{
    /* 上下文清零。上电时 static 本来就是 0，但这里显式写一遍：
     * 万一以后加了「重新挂中断」的调用（比如掉线重连），不清零会带着半截包继续。 */
    ctx_wire.len = 0u;
    ctx_wifi.len = 0u;

    (void)HAL_UART_Receive_IT(&huart2, &rx_byte, 1);    /* 有线 */
    (void)HAL_UART_Receive_IT(&huart1, &rx_byte1, 1);   /* 无线 */
}
```

**⑤ 回调分流**（第 **249 行**）

```c
/* ---- HAL 弱函数覆盖 ---- */
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart)
{
    if (huart->Instance == USART2)
    {
        Pad_FeedByte(&ctx_wire, rx_byte);
        HAL_UART_Receive_IT(&huart2, &rx_byte, 1);      /* 立刻重新挂上 */
    }
    else if (huart->Instance == USART1)
    {
        Pad_FeedByte(&ctx_wifi, rx_byte1);
        HAL_UART_Receive_IT(&huart1, &rx_byte1, 1);     /* 立刻重新挂上 */
    }
}
```

**⑥ 错误回调也要分流**（第 **266 行**）

```c
void HAL_UART_ErrorCallback(UART_HandleTypeDef *huart)
{
    if (huart->Instance == USART2)
    {
        g_uart_err++;
        __HAL_UART_CLEAR_OREFLAG(huart);
        huart->ErrorCode = HAL_UART_ERROR_NONE;
        huart->RxState   = HAL_UART_STATE_READY;
        ctx_wire.len = 0u;                              /* 丢掉半截帧 */
        (void)HAL_UART_Receive_IT(&huart2, &rx_byte, 1);
    }
    else if (huart->Instance == USART1)
    {
        g_uart_err++;
        __HAL_UART_CLEAR_OREFLAG(huart);
        huart->ErrorCode = HAL_UART_ERROR_NONE;
        huart->RxState   = HAL_UART_STATE_READY;
        ctx_wifi.len = 0u;
        (void)HAL_UART_Receive_IT(&huart1, &rx_byte1, 1);
    }
}
```

> **错误回调不实现 = 一条线出过错之后就永久失联**
> 这是原工程已经踩过的坑（`app_pad.c` 第 258-265 行的注释）。
> HAL 的规矩：UART 一出错（ORE/FE/NE/PE），内部会把 `RxState` 置成 STOP 并**停止接收**。
> 你不在 `ErrorCallback` 里重新挂，这条链路就死透了——**但板子还在跑，灯还亮着，只是不认指令**。
> 双路之后这个坑翻倍：两路各有一份状态要清。

**Build 判据**：0 Error、0 Warning。`Code` 大小应该比改之前**大 200~400 字节**（多了一份上下文和分支）。

---

## 4 ESP32 侧改造（3 处）

### 4.0 改动范围

| #   | 文件                          | 改什么                                                 |
| --- | --------------------------- | --------------------------------------------------- |
| 1   | `main/main.c`               | 加 `uart_bridge_init()` 调用 + 创建 TCP 任务               |
| 2   | **新建** `main/uart_bridge.c` | UART1 初始化 + TCP server + 转发逻辑                       |
| 3   | **新建** `main/uart_bridge.h` | 对外两个函数：`uart_bridge_init()` / `uart_bridge_start()` |
| 4   | `main/CMakeLists.txt`       | 加新源文件（如果是 `main` 组件自动收集则不用）                         |

**先不做什么**：不动 `CAMERA.h` / `WIFISTA.h`。摄像头和 WiFi 那块已经跑通了，别碰。

> **实测翻车点 0：ESP32 的文件千万别放进 STM32 工程**
> `uart_bridge.c` / `uart_bridge.h` 是 **ESP32 侧**的（用 `esp_err.h`、`driver/uart.h`、`lwip/sockets.h`，全是 ESP-IDF 的东西）。
> 放进 `Core/Inc/` + `Core/Src/` 里，STM32 的 armclang 立刻报：
> ```
> Core/Inc/uart_bridge.h(4): error: 'esp_err.h' file not found
> ```
> 而且如果顺手在 `main.c` 里 `#include "uart_bridge.h"` + 调 `uart_bridge_init()`，
> 会把 ESP32 的 `app_main` 逻辑混进 STM32 的 `main()`，报一堆未定义。
>
> **两个工程物理隔离**：
> - STM32 这边：`Core\Src\` + `Core\Inc\` —— 只放 STM32 的
> - ESP32 这边：`espproject\main\` —— 只放 ESP32 的
>
> 判据：STM32 工程里 `grep -r "esp_" Core/` 应该 **一条都搜不到**。

---

### 4.1 `uart_bridge.h`

```c
#ifndef UART_BRIDGE_H
#define UART_BRIDGE_H

#include "esp_err.h"

/* UART1 引脚：和 STM32 交叉接线
 *   GPIO41 (TX)  →  STM32 PA10 (RX)
 *   GPIO42 (RX)  ←  STM32 PA9  (TX)
 *   GND          ──  GND          （必须共地） */
#define BRIDGE_UART_NUM     1
#define BRIDGE_UART_TX      41
#define BRIDGE_UART_RX      42
#define BRIDGE_UART_BAUD    115200

/* TCP 服务端口。PC 连 192.168.137.153:3333 */
#define BRIDGE_TCP_PORT     3333

/* 上电调用一次：初始化 UART1 */
esp_err_t uart_bridge_init(void);

/* 创建 TCP server 任务（WiFi 连上之后调） */
void uart_bridge_start(void);

#endif
```

---

### 4.2 `uart_bridge.c`

```c
#include "uart_bridge.h"
#include <string.h>
#include <errno.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/uart.h"
#include "esp_log.h"
#include "esp_check.h"          /* ★ ESP_RETURN_ON_ERROR 在这个头里，不加编译不过 */
#include "lwip/sockets.h"
#include "lwip/inet.h"          /* ★ inet_ntoa 在这里，只引 sockets.h 可能报隐式声明 */

static const char *TAG = "BRIDGE";

/* ============================================================================
 * 初始化 UART1
 * ==========================================================================*/
esp_err_t uart_bridge_init(void)
{
    const uart_config_t cfg = {
        .baud_rate  = BRIDGE_UART_BAUD,
        .data_bits  = UART_DATA_8_BITS,
        .parity     = UART_PARITY_DISABLE,
        .stop_bits  = UART_STOP_BITS_1,
        .flow_ctrl  = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };

    ESP_RETURN_ON_ERROR(uart_driver_install(BRIDGE_UART_NUM, 2048, 2048, 0, NULL, 0),
                        TAG, "uart driver install failed");
    ESP_RETURN_ON_ERROR(uart_param_config(BRIDGE_UART_NUM, &cfg),
                        TAG, "uart param config failed");
    ESP_RETURN_ON_ERROR(uart_set_pin(BRIDGE_UART_NUM,
                                     BRIDGE_UART_TX, BRIDGE_UART_RX,
                                     UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE),
                        TAG, "uart set pin failed");

    ESP_LOGI(TAG, "UART%d ready: TX=%d RX=%d %d bps",
             BRIDGE_UART_NUM, BRIDGE_UART_TX, BRIDGE_UART_RX, BRIDGE_UART_BAUD);
    return ESP_OK;
}

/* ============================================================================
 * TCP server 任务：等 PC 连上来，把收到的字节原样发给 STM32
 *
 * ★ 只做单向（PC → STM32）。STM32 回传目前没有需求，先不加，
 *   免得双向都转发时把调试串口的打印也灌进去。
 * ==========================================================================*/
static void tcp_server_task(void *arg)
{
    int listen_fd = socket(AF_INET, SOCK_STREAM, 0);
    if (listen_fd < 0) {
        ESP_LOGE(TAG, "socket() failed: errno=%d", errno);
        vTaskDelete(NULL);
        return;
    }

    /* SO_REUSEADDR：重启 ESP32 后端口能立刻复用，不用等 TIME_WAIT 超时 */
    int opt = 1;
    setsockopt(listen_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    struct sockaddr_in addr = {
        .sin_family      = AF_INET,
        .sin_addr.s_addr = htonl(INADDR_ANY),
        .sin_port        = htons(BRIDGE_TCP_PORT),
    };

    if (bind(listen_fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        ESP_LOGE(TAG, "bind failed: errno=%d", errno);
        close(listen_fd);
        vTaskDelete(NULL);
        return;
    }

    if (listen(listen_fd, 1) < 0) {
        ESP_LOGE(TAG, "listen failed: errno=%d", errno);
        close(listen_fd);
        vTaskDelete(NULL);
        return;
    }

    ESP_LOGI(TAG, "TCP server listening on port %d", BRIDGE_TCP_PORT);

    uint8_t buf[128];
    while (1)
    {
        struct sockaddr_in peer;
        socklen_t peer_len = sizeof(peer);

        ESP_LOGI(TAG, "waiting for client...");
        int fd = accept(listen_fd, (struct sockaddr *)&peer, &peer_len);
        if (fd < 0) {
            ESP_LOGE(TAG, "accept failed: errno=%d", errno);
            vTaskDelay(pdMS_TO_TICKS(500));
            continue;
        }
        ESP_LOGI(TAG, "client connected: %s", inet_ntoa(peer.sin_addr));

        while (1)
        {
            int n = recv(fd, buf, sizeof(buf), 0);
            if (n <= 0) {
                ESP_LOGW(TAG, "client disconnected (n=%d)", n);
                break;                       /* 回外层，等下一个连接 */
            }
            /* 原样转发给 STM32。不用加包、不用改字节 —— 
             * PC 端本来发的就是 16 字节手柄包，STM32 那头的状态机认识。 */
            uart_write_bytes(BRIDGE_UART_NUM, (const char *)buf, n);
        }
        close(fd);
    }
}

void uart_bridge_start(void)
{
    xTaskCreate(tcp_server_task, "tcp_bridge", 4 * 1024, NULL, 6, NULL);
}
```

> **为什么原样转发，不在 ESP32 上解析**
> 你可能会想「ESP32 能不能顺便解析一下包、做点校验」。
> **不要。** 解析逻辑只该有一份（在 STM32 的 `Pad_FeedByte()` 里）。
> ESP32 一旦也开始解析，两边规则一不一致，就会出现「PC 觉得发了、ESP32 觉得合法、STM32 觉得非法」这种三方扯皮。
> **ESP32 的角色是管子，不是裁判。**

> **TCP 是字节流，不保证包边界——这正是原样转发能成立的关键**
> `recv()` 返回的可能是 8 个字节（半个 16 字节包），也可能一次给你 32 字节（两个包粘一起）。
> **这不需要处理。** STM32 的状态机靠 `'H'` `'X'` 两个字节自己找对齐：
> - 收到半截包 → 攒着，等下半截来了继续
> - 收到两个包粘一起 → 第一个校验通过后 `c->len = 0`，第二个自然从帧头开始重新对
>
> 判据：**只要字节顺序不乱、不丢字节，STM32 就能正确还原。** TCP 恰好保证了这两点（有序、可靠）。
> 这也解释了为什么控制走 TCP 不走 UDP——UDP 丢一个字节，整个包就废了。摄像头走 UDP 是因为丢一帧无所谓，控制丢一个包机器人就顿一下。

---

### 4.3 `main.c` 接入

在 `app_main()` 里，**摄像头初始化之后**、`while(1)` 之前（约 **43 行** 后面）：

```c
    /* 6. 无线控制桥（UART1 + TCP 3333） */
    ESP_ERROR_CHECK(uart_bridge_init());
    uart_bridge_start();
```

并在文件顶部加：

```c
#include "uart_bridge.h"
```

**Build 判据**：`idf.py build` 0 Error。串口日志里应该看到：

```
I (xxxx) BRIDGE: UART1 ready: TX=41 RX=42 115200 bps
I (xxxx) BRIDGE: TCP server listening on port 3333
```

---

## 5 PC 侧改造

现在的 `pc_pad_bridge.py` 把包写进串口。加一个 `--tcp` 模式，改成写 socket。

**最小改动**：在打开设备的地方分支

```python
# 伪代码，找 pc_pad_bridge.py 里打开串口那段
if args.tcp:
    import socket
    sock = socket.create_connection(("192.168.137.153", 3333))
    def write_pkt(data: bytes):
        sock.sendall(data)
else:
    ser = serial.Serial(args.port, 115200)
    def write_pkt(data: bytes):
        ser.write(data)
```

后面所有 `ser.write(pkt)` 换成 `write_pkt(pkt)`。

> **也可以不改 Python**
> 用 `socat` / `com0com` 造一个虚拟串口对，把 TCP 桥到虚拟串口，
> `pc_pad_bridge.py` 一行不改。但 Windows 上这套配置麻烦，**优先改 Python**。

**验证**：跑 `python pc_pad_bridge.py --tcp`，看 ESP32 串口日志有没有 `client connected: 192.168.137.xxx`。

---

## 6 分步验收（按这个顺序，每步单独可见）

| 步 | 做什么 | 判据 | 不通过查哪 |
|---|---|---|---|
| **1** | STM32 改完 3.1~3.3，**不挂中断**，烧录 | 机器人行为**完全不变**，有线手柄照常能开 | 编译错 / 烧录错 |
| **2** | 3.4 改完（双路上下文），烧录 | 有线手柄**仍然照常**，`pad_link` 正常 | §7 坑 1、2 |
| **3** | ESP32 烧完，串口看日志 | 看到 `TCP server listening on port 3333` | WiFi 没连上 / 端口被占 |
| **4** | PC 连上去（`telnet` 或 Python） | ESP32 日志出 `client connected` | 防火墙 / IP 不对 |
| **5** | PC 发**一个**16 字节包 | STM32 收到、机器人动一下 | §7 坑 3、4 |
| **6** | 跑 `pc_pad_bridge.py --tcp` 连续发 | 手柄无线控制流畅，50Hz 不卡 | 丢包 / 延迟 |

> **第 5 步之前别急着跑手柄桥**
> 先用 `telnet` 手发一个包，确认「PC→ESP32→STM32」这条链路通。
> 一上来就跑 50Hz 数据流，出问题时你分不清是链路不通还是数据不对。

**手发一个包的 Python 片段**（居中 + 无双击，只验链路）：

```python
import socket, struct

def make_pkt(vx=0, vy=0, omega=0, body=0, flags=0, spd=128, seq=0):
    b = b'HX' + bytes([0x01, seq, flags])
    b += struct.pack('<hhhh', vx, vy, omega, body)
    b += bytes([spd])
    chk = 0
    for x in b:
        chk ^= x
    return b + bytes([chk])

s = socket.create_connection(("192.168.137.153", 3333))
s.sendall(make_pkt(vx=8000))     # 前进
```

---

## 7 坑（症状 → 机制 → 正确做法）

### 坑 1 · 两路同时开时丢包率暴涨

- **症状**：单独测有线好、单独测无线好，两路一起开就大量丢包，`pad_link` 频繁掉。
- **机制**：两路共用一个 `rx_buf` / `rx_len`，A 路的半截包被 B 路的字节续上，校验必失败。
- **正确做法**：每路一份 `PadRxCtx`（§3.4 ①）。**不要**图省事共用。

### 坑 2 · 一条线出过错之后永久失联

- **症状**：跑一段时间突然不认指令，板子还在跑、灯还亮，复位就好。
- **机制**：UART 出错后 HAL 内部停止接收，你没在 `ErrorCallback` 里重新挂。
- **正确做法**：`ErrorCallback` 里清标志 + `RxState=READY` + 重新 `HAL_UART_Receive_IT`。**两路都要写**。

### 坑 3 · 编译过了但一个字节都收不到

- **症状**：ESP32 说发了、STM32 说没收到，串口两边都正常。
- **机制**：三种可能——① `GPIO_AF7_USART1` 写错；② TX/RX 没交叉（接成 TX-TX）；③ 没共地。
- **正确做法**：按顺序查。AF 编号看 `stm32f407xx.h`；接线必须 **TX↔RX**；**GND 必须连**（不共地时电平没有参考，读到的是噪声）。

### 坑 4 · 板子「卡死」但灯还亮

- **症状**：烧完就不动了，复位也没用，调试器看 PC 停在 `startup_*.s`。
- **机制**：`USART1_IRQHandler` 没实现，中断进到向量表里的默认死循环 `B .`。
- **正确做法**：`stm32f4xx_it.c` 里补上那个函数，转交 `HAL_UART_IRQHandler(&huart1)`。

### 坑 5 · 无线延迟感觉比有线大一大截

- **症状**：推杆之后机器人反应慢，明显能感觉到滞后。
- **机制**：正常。TCP + WiFi 单程约 **10~30ms**，加上原有 50Hz 发包周期（20ms），总延迟 30~50ms。
- **正确做法**：**这是物理限制，不是 bug**。要更快就把发包率提到 100Hz（bridge 里改），但收益有限——人的反应时间本身就 200ms+。

### 坑 6 · ESP32 报 `bind failed: errno=98`

- **症状**：重启 ESP32 后 TCP server 起不来。
- **机制**：上个连接的端口还在 `TIME_WAIT`。
- **正确做法**：`setsockopt(SO_REUSEADDR)` 已经加了（§4.2），还报就等 30 秒，或者改端口号。

---

## 8 自测（答案折叠）

**Q1** 为什么 STM32 侧要给两路各一份 `PadRxCtx`，而不是共用一份？
<details><summary>答案</summary>
因为两路是**异步**收字节的。共用一个 `rx_len` 时，A 路收到一半、B 路插进来，B 的字节会被当成 A 的续包，导致两路都校验失败。
本质上这是一个「状态机实例化」问题——状态机不能是单例的，如果它会被多个输入源驱动。
</details>

**Q2** `GPIO_AF7_USART1` 写成 `AF8` 会怎样？能不能被编译器抓到？
<details><summary>答案</summary>
抓不到。`GPIO_AF8_USART1` 这个宏压根不存在，所以你写 `AF8` 时编译器会报「undeclared identifier」——**这个能抓到**。
但如果你写的是 `GPIO_AF8_USART6`（存在但是错的），编译器完全不管，结果是初始化成功但**收不到任何字节**。
F407 上 USART1/2/3 都是 AF7，USART4/5/6 是 AF8。
</details>

**Q3** ESP32 收到 TCP 数据后为什么不解析，直接转发？
<details><summary>答案</summary>
解析逻辑只该有一份。ESP32 再解析一遍，就会出现「PC 认为合法 / ESP32 认为合法 / STM32 认为非法」这种三方扯皮，排查成本翻几倍。
ESP32 的定位是**传输管道**，不是协议裁判。
</details>

**Q4** 为什么 `MX_USART1_UART_Init()` 里不调用 `Pad_Start()`？
<details><summary>答案</summary>
因为 `Pad_Start()` 内部已经会挂两路。在 USART1 初始化里再调一次，会让 USART2 的接收被重复挂载（HAL 会返回 `HAL_BUSY`，但逻辑上已经乱了）。
正确位置是：`MX_USART2_UART_Init()` 末尾调一次，此时两个 `huart` 都已经初始化完毕。
</details>

**Q5** 如果我想同时用「USB 有线」和「无线」两个手柄，会怎样？
<details><summary>答案</summary>
能跑，但**后到的包会覆盖先到的控制量**——`pad_nx` / `pad_nw` 这些是全局变量，谁最后写谁生效。
实际上这等于「两个手柄抢一个机器人」。要真做双人协作，得在 `Pad_FeedByte` 里加「来源标记」和仲裁逻辑。**当前需求用不上，别提前做。**
</details>

**Q6** 烧录顺序为什么是「先 STM32 后 ESP32」？
<details><summary>答案</summary>
因为 STM32 侧改完、不挂中断时，行为应该**完全不变**——这是一个安全的中间态，可以单独验证「改动没搞坏原有功能」。
如果先改 ESP32，它开始往 USART1 发数据，而 STM32 的 USART1 还没配好，数据全丢，你会误以为 ESP32 有问题。
**先让接收方准备好，再让发送方开始发。**
</details>

---

## 9 口诀

```
ESP32 当管子，STM32 当裁判 —— 解析只写一份
两路各一份上下文，共用 buf 必互相续包
AF7 写错不报错，收不到字节先查复用号
TX 接 RX、GND 必须共，三根线少一根全白搭
先接收后发送，先有线验证再切无线
```

**三条最容易忘的**：

1. `USART1_IRQHandler` 不实现 → 板子卡在 `B .`，灯亮但不动
2. `ErrorCallback` 不清标志 → 出一次错就永久失联（两路各要写一遍）
3. 两路共用一个 `rx_buf` → 同时开的时候丢包率暴涨，单独测却都是好的

---

## 相关

- [六足机器人](/projects/hexapod) —— 项目主索引
- [手柄的连接](/projects/hexapod/pad-00) —— 16 字节协议每个字段干什么（本文档的前提）
- [01-协议层-protocol](/projects/hexapod/pad-02) —— 协议定义
- [02-手柄桥-pc_pad_bridge](/projects/hexapod/pad-03) —— PC 侧桥接程序（§5 要改的那个）
- [04-蓝牙路线-Bluepad32](/projects/hexapod/pad-05) —— B 方案（手柄直连，甩开 PC）
- [05_1-供电与分电-18舵机电源方案](/projects/hexapod/step-7) —— 供电别忘：ESP32 单独一路 5V，必须共地

## 代码位置

| 内容 | 路径 |
|---|---|
| STM32 固件 | `` |
| 手柄解析 | `Core/Src/app_pad.c`（`Pad_FeedByte` / `Pad_Start` / 两个回调） |
| 中断服务 | `Core/Src/stm32f4xx_it.c` |
| GPIO 复用配置 | `Core/Src/stm32f4xx_hal_msp.c` |
| ESP32 工程 | `espproject\` |
| ESP32 主程序 | `espproject/main/main.c` |
| 摄像头推流 | `espproject/main/CAMERA.h`（**别碰**） |
| WiFi 配置 | `espproject/main/WIFISTA.h`（**别碰**） |
| PC 手柄桥 | `pc_pad_bridge.py` |
