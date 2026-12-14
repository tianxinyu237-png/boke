# 08 · CubeMX 配置原理：每个选项到底在配什么

> **这篇讲什么**：`..\..\嵌入式\10_外设与内核\01_环境搭建.md` 讲"装什么软件"，这篇讲"CubeMX 里那堆选项**为什么**这么点"。
> **不讲怎么点**（照着点就行），**只讲点下去背后动了哪个寄存器、不点会出什么事**。
> **位置说明**：这份原本排在 `嵌入式\10_外设与内核\` 的 01.1，因为紧贴六足项目，挪到项目栏当 08。
> **记录于**：2026-11-01 ｜ **对应工程**：`hexapod_fw`（六足主控 STM32F407VET6）
> **数据来源**：所有频率/时序由 `execute_code` 现算，所有结构体字段抄自本机固件包
> ``

---

## 怎么读

| 你要什么 | 翻哪章 |
|---|---|
| **CubeMX 到底生成了什么**（为什么它不能编译） | **第 0 章** |
| **SYS 那个 Debug 为什么必须选 Serial Wire** | **第 2 章** ⭐ |
| **168MHz 是算出来的还是拍的** | **第 3 章** ⭐ |
| **APB1 为什么只能 42MHz，超了会怎样** | **第 3.3 节** |
| **I2C 400kHz 够不够 18 个舵机用** | **第 4.3 节** |
| **115200 波特率是怎么落到寄存器里的** | **第 5.2 节** |
| **那 1.2GB 固件包到底装了什么** | **第 8 章** |
| **点完 GENERATE 代码为什么不动** | **第 9 章** |
| 我已经配好了，只想查坑 | 第 10 章 |

---

## 0 全景：CubeMX 不是 IDE，它是"代码生成器"

**先把这件事掰清楚，不然后面每一章都会理解错。**

```
你点的每一个选项
      ↓
CubeMX 把它翻译成 C 代码（HAL 库的函数调用）
      ↓
生成 main.c / stm32f4xx_hal_msp.c / 各个外设的 .c/.h
      ↓
你自己用 Keil 编译 → 编译出来的是"那些代码"，不是"CubeMX"
```

| 工具 | 它干什么 | 它**不**干什么 |
|---|---|---|
| **STM32CubeMX** | 图形化配引脚/时钟/外设 → **生成初始化代码** | ❌ 不编译、不烧录、不能调试 |
| **Keil MDK** | 编译那些代码 → 烧录 → 单步调试 | ❌ 不会自己配引脚，全靠 CubeMX 生成的 |
| **ST-Link** | 把编译出来的 `.hex` 灌进芯片 | ❌ 不管代码对不对 |

**一句话**：**CubeMX 是"翻译官"，Keil 是"施工队"，ST-Link 是"运输车"。** 翻译官给你图纸，施工队照图盖楼，运输车把楼搬到芯片里。

### CubeMX 生成的到底是什么

打个比方：你告诉 CubeMX"我要 168MHz 主频、I2C1 用 PB6/PB7"，它生成的代码长这样（**这就是真实的 `SystemClock_Config()` 骨架**）：

```c
/* CubeMX 生成在 main.c 里的函数，你一行都不用改 */
void SystemClock_Config(void)
{
  RCC_OscInitTypeDef RCC_OscInitStruct = {0};   // 振荡器配置结构体
  RCC_ClkInitTypeDef RCC_ClkInitStruct = {0};   // 系统时钟配置结构体

  /* ── 第一步：配 PLL（锁相环），把 8MHz 倍频到 168MHz ── */
  RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSE;  // 用外部晶振
  RCC_OscInitStruct.HSEState       = RCC_HSE_ON;              // 打开 8MHz
  RCC_OscInitStruct.PLL.PLLState   = RCC_PLL_ON;              // 打开 PLL
  RCC_OscInitStruct.PLL.PLLSource  = RCC_PLLSOURCE_HSE;       // PLL 输入取 HSE
  RCC_OscInitStruct.PLL.PLLM       = 8;    // 先 8 分频 → 8/8 = 1MHz
  RCC_OscInitStruct.PLL.PLLN       = 336;  // 再 336 倍频 → 1×336 = 336MHz
  RCC_OscInitStruct.PLL.PLLP       = RCC_PLLP_DIV2;  // 再 2 分频 → 336/2 = 168MHz
  RCC_OscInitStruct.PLL.PLLQ       = 7;    // USB/SDIO 用 → 336/7 = 48MHz
  if (HAL_RCC_OscConfig(&RCC_OscInitStruct) != HAL_OK)
  {
    Error_Handler();     // 配不上就死循环 → 说明晶振没起振
  }

  /* ── 第二步：把 SYSCLK 切到 PLL 输出，并设各总线分频 ── */
  RCC_ClkInitStruct.ClockType      = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK
                                   | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
  RCC_ClkInitStruct.SYSCLKSource   = RCC_SYSCLKSOURCE_PLLCLK;   // 主频源 = PLL
  RCC_ClkInitStruct.AHBCLKDivider  = RCC_SYSCLK_DIV1;           // HCLK = 168/1 = 168MHz
  RCC_ClkInitStruct.APB1CLKDivider = RCC_HCLK_DIV4;             // PCLK1 = 168/4 = 42MHz ★
  RCC_ClkInitStruct.APB2CLKDivider = RCC_HCLK_DIV2;             // PCLK2 = 168/2 = 84MHz
  if (HAL_RCC_ClockConfig(&RCC_ClkInitStruct, FLASH_LATENCY_5) != HAL_OK)
  {
    Error_Handler();
  }
}
```

**看到没有**：你在界面上拖的那几个格子，最后全变成了 `RCC_OscInitStruct.PLL.PLLM = 8` 这种赋值。**知道这个，后面每一章就都是"这个数为什么是 8"了。**

### 这些结构体字段强制能填什么（抄自 HAL 源码）

**`RCC_PLLInitTypeDef`（定义在 `stm32f4xx_hal_rcc_ex.h`）**：

| 字段 | 取值范围（源码注释原文） | 我们填的 | 含义 |
|---|---|---|---|
| **PLLM** | `Min_Data = 0 and Max_Data = 63` | **8** | VCO 输入分频（HSE 先除这个） |
| **PLLN** | `Min_Data = 50 and Max_Data = 432`<br>（F411 例外，最小 192） | **336** | VCO 倍频 |
| **PLLP** | 只能是 2 / 4 / 6 / 8 | **2** | 主频输出分频 |
| **PLLQ** | `Min_Data = 2 and Max_Data = 15` | **7** | USB/SDIO/RNG 时钟分频 |

**⬆ 记住这张表**：**PLLN 最小 50**，所以你想"低功耗跑慢点"不能靠把 PLLN 设成 10，那样 HAL 直接报错。

---

## 1 芯片选型：`STM32F407VET6` 每个字母什么意思

**库里搜 `STM32F407VE` 会出来一堆，为什么必须选 `VET6`？**

```
STM32 F407 V E T 6
  │     │   │ │ │ └─ 温度范围 6 = -40°C ~ +85°C（工业级）
  │     │   │ │ └─── 封装 T = LQFP（四边引脚）
  │     │   │ └───── Flash 容量 E = 512 KB
  │     │   └─────── 引脚数 V = 100 脚
  │     └─────────── 子系列 407 = 高性能 + 以太网 + FPU
  └───────────────── 家族 STM32
```

| 字母 | 你板子上的实际值 | 差一个会怎样 |
|---|---|---|
| **F407** | Cortex-M4 + **硬件 FPU** + 168MHz | 换成 F103（M3 无 FPU）→ IK 里 `acosf/atan2f` 软件模拟，慢 30~50 倍 |
| **V** = 100 脚 | 82 个可用 IO | 换成 **R**（64 脚）只有 51 个 IO，18 舵机 + 2 路 I2C + 串口 + 手柄就快占满了 |
| **E** = 512KB | 程序空间 | 换成 **C**（256KB）→ 以后加蓝牙/日志不够用 |
| **T** = LQFP | 引脚间距 0.5mm | 换成 **H**（BGA）手焊不了 |
| **6** = -40~85°C | 工业级 | 换成 **7**（-40~105°C）贵 ¥5，你也用不上 |

**为什么 CubeMX 里有的显示 `STM32F407VETx`（带 x）**：
`x` = **通配符**，表示"温度等级不限"。选 `VETx` 或 `VET6` 生成的配置**完全一样**（引脚/内存/外设都同）。**你这个板子丝印是 `VET6`，选完全匹配的最省心。**

---

## 2 ⭐ SYS → Serial Wire：为什么这一步能救命

**这一章是全文最重要的。点错这一步，你的 ST-Link 会"死"一次。**

### 2.1 SWD 到底是什么

STM32 有两套调试口：

| 调试口 | 占几根线 | 引脚 | 现在还用吗 |
|---|---|---|---|
| **JTAG** | **5 根**（TCK/TMS/TDI/TDO/nTRST） | PA13/PA14/PA15/PB3/PB4 | ❌ 老，占脚太多 |
| **SWD** | **2 根**（SWDIO/SWCLK） | **PA13 / PA14** | ✅ 主流，省脚 |

**SWD = Serial Wire Debug**，两根线搞定"读内存、写 Flash、下断点、单步"。

### 2.2 引脚复用表（这是坑的根源）

**STM32 每个引脚都不是固定的，一个脚能干好几件事，靠"复用功能"切换。**

**PA13 / PA14 的复用表**（数据手册/参考手册里有）：

| 引脚 | 复位后默认功能 | 可切换成 |
|---|---|---|
| **PA13** | **JTMS/SWDIO**（调试口） | GPIO、TIM、USART... 一大堆 |
| **PA14** | **JTCK/SWCLK**（调试口） | GPIO、TIM、USART... 一大堆 |

**关键**：**芯片刚上电复位时，PA13/PA14 默认就是 SWD 功能**（芯片厂出厂设定"调试优先"）。

**但是**：**如果你的程序里把 PA13 配成了 `GPIO_Output`，芯片一跑起来，这个脚就不再是 SWDIO 了。**

### 2.3 烧一次就"死"的完整过程

```
时间线：
────────────────────────────────────────────────────────────
① 你第一次烧录
   芯片里还是空的 → PA13/PA14 处于默认 SWD 模式
   → ST-Link 握手成功 → 烧进去 ✓

② 烧进去的固件启动
   固件里 MX_GPIO_Init() 执行 → PA13 被配成 GPIO_Output
   → 芯片运行时 PA13 不再响应 SWD 协议

③ 你想再烧一次
   ST-Link 发 SWD 握手 → 芯片 PA13 只当普通 IO → 无人应答
   → Keil 报 "Cannot access target. Shutting down debug session."
   → 或者 "No target connected"

④ 此时你已经进不去芯片了
   改代码也没用（改不了，烧不进去）→ 死锁
```

**这就是"烧一次就再也连不上"。**

### 2.4 两种救法

| 救法 | 操作 | 可靠度 |
|---|---|---|
| **① BOOT0 拉高 + 复位** | 把 BOOT0 跳到 1（3.3V）→ 按复位 → 芯片从**系统存储器**启动（内置 ST bootloader）→ 此时 SWD 是好的 → 烧正确的固件 → BOOT0 跳回 0 | ⭐⭐⭐⭐ 标准救法 |
| **② 接 RST 用 connect under reset** | ST-Link 的 RST 接芯片 NRST → Keil 里 Debug 设置选 `Connect under Reset` | ⭐⭐⭐ 有时灵 |

**你的板子有 BOOT0 跳线帽**（买的时候配置单里有"Boot 选择"），**救得回来，但要折腾十分钟。**

### 2.5 正确做法

```
CubeMX → 左侧 System Core → SYS
→ Debug 下拉框选 【Serial Wire】
```

**选完之后 CubeMX 会做什么**：

1. **生成的 `MX_GPIO_Init()` 里不会碰 PA13/PA14**
2. **生成的 `HAL_MspInit()` 里会有**：
   ```c
   /* CubeMX 自动生成的节选 —— 这是它"保护"调试口的动作 */
   void HAL_MspInit(void)
   {
     __HAL_RCC_SYSCFG_CLK_ENABLE();   // 打开系统配置时钟
     __HAL_RCC_PWR_CLK_ENABLE();      // 打开电源控制时钟
     // 选 Serial Wire 后，这里会保留 SWD 相关设置
     // 选 Disable 后，这里什么都不做 → PA13/PA14 变成普通脚
   }
   ```

**为什么不选 `Disable`**：省那两个脚不值钱（82 个 IO 你只用 20 个），**但代价是每次烧错都要救芯片**。

> **⚠️ 一句话记住**：**SYS 里 Debug 选 Serial Wire，这是唯一一个"选错了要拆板子救"的选项。**

### 2.6 怎么验证配对了

**生成代码后 grep 一下**：

```bash
# 在 CubeMX 生成的工程目录跑
grep -rn "PA13\|PA14\|GPIO_PIN_13\|GPIO_PIN_14" Core/Src/gpio.c
```

**期望结果**：**什么都不输出**（说明 CubeMX 没动这两个脚）。

**如果输出了** → Debug 选成了 Disable，**改配置重新生成**。

---

## 3 ⭐ 时钟树：8MHz 怎么变成 168MHz

**这一章解决"168 是哪来的，能不能填 200"。**

### 3.1 整条链路（ASCII 版，先看这个）

```
外部晶振 HSE                                            
  8 MHz                                                  
    │                                                    
    ├── /PLLM (=8) ──────────→ VCO 输入 = 1 MHz          
    │                          【硬件要求 1~2 MHz】       
    │                                                    
    ├── ×PLLN (=336) ────────→ VCO 输出 = 336 MHz        
    │                          【硬件要求 100~432 MHz】   
    │                                                    
    └── /PLLP (=2) ──────────→ SYSCLK = 168 MHz ★        
                               【F407 上限 168 MHz】      
                                    │                    
                              ┌─────┴─────┐              
                              │  AHB      │              
                              │  /1       │              
                              ↓           ↓              
                        HCLK = 168    (CPU 主频)         
                              │                           
                  ┌───────────┴───────────┐               
                  │                       │               
              APB1 /4                 APB2 /2             
                  │                       │               
                  ↓                       ↓               
          PCLK1 = 42 MHz          PCLK2 = 84 MHz          
        【上限 42 ★硬限制】      【上限 84】              
             │                       │                    
         I2C1/I2C2                USART1/USART2/SPI1      
         USART3~6                 TIM1/TIM8/TIM9~11       
         TIM2~7/TIM12~14          
```

**每个数字都由 `execute_code` 现算**：

```
HSE            = 8.0 MHz  (外部晶振)
VCO 输入       = HSE / PLLM = 8.0/8 = 1.0 MHz       ← 必须 1~2MHz  ✓
VCO 输出       = 1.0 × PLLN = 1.0×336 = 336.0 MHz   ← 必须 100~432MHz ✓
SYSCLK         = 336.0 / PLLP = 336.0/2 = 168.0 MHz ← F407 上限 ✓
USB/SDIO/RNG   = 336.0 / PLLQ = 336.0/7 = 48.0 MHz  ← 必须正好 48MHz ✓

HCLK  (AHB)  = 168 MHz  (分频 /1)   ← CPU 主频, F407 上限 168
PCLK1 (APB1) = 42 MHz   (分频 /4)   ← 上限 42MHz ★硬限制
PCLK2 (APB2) = 84 MHz   (分频 /2)   ← 上限 84MHz

APB1 定时器时钟 = PCLK1×2 = 84 MHz   ← 分频≠1 时定时器时钟自动翻倍
APB2 定时器时钟 = PCLK2×2 = 168 MHz
```

### 3.2 三个硬约束（超了就不工作，不是"慢一点"）

| 量 | 允许范围 | 违反的后果 |
|---|---|---|
| **VCO 输入** | **1 ~ 2 MHz** | 太低 PLL 锁不住（起振失败、`HAL_RCC_OscConfig` 返回 `HAL_ERROR`）；太高 VCO 振荡器失锁 |
| **VCO 输出** | **100 ~ 432 MHz** | 超出直接锁不住 |
| **PCLK1 (APB1)** | **≤ 42 MHz** | I2C 时序乱、USART 波特率偏、定时器不准、外设挂死 |
| **PCLK2 (APB2)** | **≤ 84 MHz** | 同上 |
| **USB/SDIO 时钟** | **必须正好 48 MHz** | 差一点 USB 枚举失败 |

**VCO 输入必须是 1~2MHz 的原因**：PLL 里是个压控振荡器 + 分频器反馈。**输入频率太低**（比如 8MHz 直接进）→ 分频链算不出合适的倍率；**太高**（比如 8MHz 不分频）→ VCO 无法在 100~432 范围内锁相。

**所以 PLLM 必须让 8/8=1 落在 1~2MHz**：`PLLM = 4` → 2MHz（也行），`PLLM = 8` → 1MHz（也行），`PLLM = 2` → 4MHz（**不行**）。

### 3.3 ⭐ 为什么 APB1 只能 42MHz（本章最关键的一条）

**这是 F407 数据手册的硬限制，不是"建议值"。**

**如果你在 CubeMX 的时钟树里把 APB1 分频改成 `/2`**：

```
APB1=/2 → PCLK1 = 168/2 = 84 MHz > 42 MHz 上限 ❌ 超限！
```

**CubeMX 会怎么做**：
- **红色高亮那个格子**（提示"超出范围"）
- **但如果你强行生成**（有的版本允许），代码照样生成，**编译 0 错误，跑起来各种诡异**

**具体会坏什么**：

| 外设 | 症状 | 机制 |
|---|---|---|
| **I2C1/I2C2** | 通信时好时坏、从机没响应 | I2C 的 `CCR` 寄存器按 42MHz 算的时序，实际跑 84MHz → SCL 实际是 800kHz，超过器件支持 |
| **USART3~6** | 波特率偏差变大（可能 >3%） | BRR 计算依赖 PCLK1 |
| **TIM2~7/12~14** | 定时不准、PWM 频率翻倍 | 定时器时钟 = PCLK1×2 = 168MHz（超了） |
| **整体** | 偶发 HardFault、外设初始化失败 | 时钟抖动导致寄存器写入时序不满足 |

**⬆ 记住**：**CubeMX 的时钟树，红色格子绝对不能放过。** 它红了一定是超了某个硬限制。

### 3.4 填空对照表（算出来的数 → 界面哪一格 → 哪个结构体字段）

| 算出的数 | CubeMX 里填哪个格 | 落到哪个寄存器 | HAL 里写哪个字段 |
|---|---|---|---|
| **8 MHz** | `Input frequency`（HSE 框） | RCC_PLLCFGR 的 PLLM 基准 | `RCC_OscInitStruct.HSEState = RCC_HSE_ON` |
| **PLLM = 8** | 时钟树 `PLLM` 下拉选 `/8` | `RCC_PLLCFGR[5:0]` | `RCC_OscInitStruct.PLL.PLLM = 8` |
| **PLLN = 336** | `PLLN` 输入框 336 | `RCC_PLLCFGR[14:6]` | `...PLL.PLLN = 336` |
| **PLLP = 2** | `PLLP` 下拉选 `/2` | `RCC_PLLCFGR[17:16]` | `...PLL.PLLP = RCC_PLLP_DIV2` |
| **PLLQ = 7** | `PLLQ` 输入框 7 | `RCC_PLLCFGR[27:24]` | `...PLL.PLLQ = 7` |
| **HCLK = 168** | `HCLK (MHz)` 框敲 168 | AHB 预分频 | `RCC_ClkInitStruct.AHBCLKDivider = RCC_SYSCLK_DIV1` |
| **PCLK1 = 42** | `APB1 Prescaler` 选 `/4` | RCC_CFGR[12:10] | `...APB1CLKDivider = RCC_HCLK_DIV4` |
| **PCLK2 = 84** | `APB2 Prescaler` 选 `/2` | RCC_CFGR[15:13] | `...APB2CLKDivider = RCC_HCLK_DIV2` |

**为什么 PLLN 填 336 而不是 168**：因为后面还有 `/PLLP = 2`。**`168 × 2 = 336`**。有人填 168 然后 PLLP 选 `/1`（不存在这个选项），结果只能是 84MHz。

### 3.5 为什么偏偏要 168MHz（不用 100/150）

| 频率 | 能不能跑 | 为什么不用 |
|---|---|---|
| **168 MHz** | ✅ | F407 标称最高，**用满性能** |
| 180 ~ 200 MHz | ⚠️ | **能跑但超频**，某些芯片不稳定；Flash 延迟要对上，官方的 `FLASH_LATENCY_5` 只保证到 168 |
| 84 MHz | ✅ 但浪费 | IK 算 900 次/秒，**慢了要掉帧** |
| 100/150 MHz | ✅ | 无意义，**没有外设需要这个频率**，而且 PLL 配不出整数 |

**关键**：`FLASH_LATENCY_5`（5 个等待周期）是 **168MHz 对应的 Flash 读延迟**。如果你超频到 180 但还写 5，**取指会取到错数据 → 随机 HardFault**。

### 3.6 怎么验证时钟真的跑在 168MHz（三段代码）

**配完不能只看界面对不对，要让芯片自己报出来。**

#### 验证一：读 RCC 寄存器，反算实际频率

```c
/* 放在 main.c 的 USER CODE BEGIN 2 区，上电打印一次 */
#include <stdio.h>

void PrintClockInfo(void)
{
    /* ── 1. 从 RCC_PLLCFGR 寄存器反读 PLL 配置 ── */
    uint32_t pllcfgr = RCC->PLLCFGR;
    uint32_t PLLM = (pllcfgr & RCC_PLLCFGR_PLLM)  >> RCC_PLLCFGR_PLLM_Pos;   // 位 [5:0]
    uint32_t PLLN = (pllcfgr & RCC_PLLCFGR_PLLN)  >> RCC_PLLCFGR_PLLN_Pos;   // 位 [14:6]
    uint32_t PLLP_raw = (pllcfgr & RCC_PLLCFGR_PLLP) >> RCC_PLLCFGR_PLLP_Pos; // 位 [17:16]
    uint32_t PLLQ = (pllcfgr & RCC_PLLCFGR_PLLQ)  >> RCC_PLLCFGR_PLLQ_Pos;   // 位 [27:24]

    /* PLLP 的编码是 0→/2, 1→/4, 2→/6, 3→/8，不是直接写 2/4/6/8 */
    uint32_t PLLP = (PLLP_raw + 1) * 2;

    /* ── 2. 从 RCC_CFGR 反读 AHB/APB 分频 ── */
    uint32_t cfgr     = RCC->CFGR;
    uint32_t ahb_bits = (cfgr & RCC_CFGR_HPRE)  >> RCC_CFGR_HPRE_Pos;   // 位 [7:4]
    uint32_t apb1_bits= (cfgr & RCC_CFGR_PPRE1) >> RCC_CFGR_PPRE1_Pos;  // 位 [12:10]
    uint32_t apb2_bits= (cfgr & RCC_CFGR_PPRE2) >> RCC_CFGR_PPRE2_Pos;  // 位 [15:13]

    /* 分频字段编码：0xxx = /1；1000=/2, 1001=/4, 1010=/8, 1011=/16 ...（bit3 是标志） */
    uint32_t ahb_div  = (ahb_bits  < 8) ? 1 : (1u << (ahb_bits  - 8 + 1));
    uint32_t apb1_div = (apb1_bits < 4) ? 1 : (1u << (apb1_bits - 4 + 1));
    uint32_t apb2_div = (apb2_bits < 4) ? 1 : (1u << (apb2_bits - 4 + 1));

    /* ── 3. 反算实际频率 ── */
    uint32_t hse_hz  = 8000000UL;                       // 板上晶振 8MHz（你亲眼确认过丝印）
    uint32_t vco_in  = hse_hz / PLLM;
    uint32_t vco_out = vco_in * PLLN;
    uint32_t sysclk  = vco_out / PLLP;
    uint32_t hclk    = sysclk / ahb_div;
    uint32_t pclk1   = hclk   / apb1_div;
    uint32_t pclk2   = hclk   / apb2_div;

    printf("PLLM=%lu PLLN=%lu PLLP=%lu PLLQ=%lu\r\n",
           (unsigned long)PLLM, (unsigned long)PLLN,
           (unsigned long)PLLP, (unsigned long)PLLQ);
    printf("VCO_IN  = %lu Hz   (要求 1~2 MHz)\r\n", (unsigned long)vco_in);
    printf("VCO_OUT = %lu Hz   (要求 100~432 MHz)\r\n", (unsigned long)vco_out);
    printf("SYSCLK  = %lu Hz   (要求 = 168 MHz)\r\n", (unsigned long)sysclk);
    printf("HCLK    = %lu Hz   (CPU 主频)\r\n", (unsigned long)hclk);
    printf("PCLK1   = %lu Hz   (APB1, 要求 <= 42 MHz)\r\n", (unsigned long)pclk1);
    printf("PCLK2   = %lu Hz   (APB2, 要求 <= 84 MHz)\r\n", (unsigned long)pclk2);
}
```

**期望串口输出**（这就是"配对了"的唯一硬证据）：

```
PLLM=8 PLLN=336 PLLP=2 PLLQ=7
VCO_IN  = 1000000 Hz
VCO_OUT = 336000000 Hz
SYSCLK  = 168000000 Hz
HCLK    = 168000000 Hz
PCLK1   = 42000000 Hz
PCLK2   = 84000000 Hz
```

**只要 `PCLK1` 那行不是 `42000000`** → 时钟树配错了 → **回去改 CubeMX**。

#### 验证二：用 SysTick 数 1 秒（证明"标称 168MHz"和"实际跑 168MHz"一致）

```c
/* HAL_Delay(1000) 依赖 SysTick，它按 168MHz 倒数
   如果实际主频不是 168MHz（比如晶振没起振退到 HSI 16MHz），
   HAL_Delay(1000) 会变成 10.5 秒 —— 一眼看出来 */

/* USER CODE BEGIN 2 */
uint32_t t0 = HAL_GetTick();
HAL_Delay(1000);
uint32_t elapsed = HAL_GetTick() - t0;
printf("HAL_Delay(1000) 实际耗时 %lu ms\r\n", (unsigned long)elapsed);
/* 期望 1000 ± 2。如果打印 10500，说明主频只有 16MHz（晶振没起来，跑了 HSI）*/
```

**这是最实用的一招**：**不用串口也能测**——让 LED 每 500ms 闪一次，**拿手机秒表数 10 次**，总时长应该是 5 秒。如果是 52 秒，主频掉到 16MHz 了。

#### 验证三：用 MCO 引脚把时钟"导出来"用示波器看（最硬）

```c
/* F407 可以把 SYSCLK 输出到 PA8（MCO1），拿示波器直接量频率
   这一步要手动改寄存器，CubeMX 里的 RCC → MCO1 也能配 */
__HAL_RCC_GPIOA_CLK_ENABLE();

GPIO_InitTypeDef g = {0};
g.Pin       = GPIO_PIN_8;
g.Mode      = GPIO_MODE_AF_PP;          // 复用推挽（输出方波要推挽）
g.Pull      = GPIO_NOPULL;
g.Speed     = GPIO_SPEED_FREQ_VERY_HIGH; // 168MHz 方波必须最高速档
g.Alternate = GPIO_AF0_MCO;             // AF0 = MCO 功能
HAL_GPIO_Init(GPIOA, &g);

/* MCO1 源选 PLLCLK(=SYSCLK)，再 /5 → 168/5 = 33.6MHz
   （MCO1 最高 100MHz，168 直接输出超了，所以分频） */
MODIFY_REG(RCC->CFGR,
           RCC_CFGR_MCO1 | RCC_CFGR_MCO1PRE,
           RCC_CFGR_MCO1_0 | RCC_CFGR_MCO1PRE_2);   // MCO1=PLL, /5
```

**示波器测 PA8**：
- **量到 33.6 MHz** → SYSCLK = 168MHz ✅
- **量到 3.2 MHz** → SYSCLK = 16MHz（**HSI，晶振没起来**）❌
- **量到 0** → MCO 没配成功

**⚠️ 注意**：`RCC_CFGR_MCO1PRE` 的编码要查参考手册，别凭记忆写。**这个验证只在你怀疑晶振有问题时才用**，平时验证一就够。

### 3.7 填空对照表（接第 3.4 节）

| 你看到的现象 | 说明什么 | 怎么修 |
|---|---|---|
| 串口打印 `SYSCLK = 16000000` | **HSE 没起振，自动退到 HSI 内部 RC** | 查晶振焊没焊、`RCC_OscInitStruct.HSEState` 是不是 `RCC_HSE_ON` |
| `HAL_RCC_OscConfig` 返回 `HAL_ERROR`，卡在 `Error_Handler()` | **PLL 锁不住**（VCO 输入不在 1~2MHz，或 PLLN 超范围） | 查 `HSE / PLLM` 是不是 1~2，`PLLN` 是不是 50~432 |
| `HAL_Delay(1000)` 实际跑了 10 秒 | 同上（跑到 16MHz 的 HSI 上了） | 同上 |
| `PCLK1` 打印出来是 `84000000` | **APB1 分频写成了 /2** | CubeMX 里改回 `/4` |
| 主频对了，但 I2C 时好时坏 | PCLK1 对了但**外部上拉不够**（杜邦线太长） | 缩短线，或在 PCA9685 端并联 2.2k 上拉 |


---

## 4 I2C1：为什么 PB6/PB7 + 400kHz

### 4.1 I2C 是什么（一句话 + 一张图）

**I2C = 两根线连一堆设备**：`SCL`（时钟，主设备发）+ `SDA`（数据，双向）。

```
STM32 (主机)                 PCA9685 (从机 0x40)
    PB6 ──── SCL ─────────────── SCL
    PB7 ──── SDA ─────────────── SDA
    GND ──── GND ─────────────── GND
                ↑
          4.7k 上拉到 3.3V
       （PCA9685 板上自带）
```

**为什么必须上拉**：I2C 的引脚是**开漏输出**（只能拉低，不能拉高）。高电平靠上拉电阻"拉"上去。**没有上拉 = 永远是低电平 = 通信不通。**

> 这个"开漏"在后面 IWDG 那篇有详细讲，见 `..\..\嵌入式\10_外设与内核\04_推挽与开漏.md`。

### 4.2 为什么是 PB6/PB7

**F407 的 I2C1 引脚映射**（参考手册 Table 9 复用表）：

| 引脚 | 复用功能 AF | 说明 |
|---|---|---|
| **PB6** | **AF4 = I2C1_SCL** | 默认选择 |
| **PB7** | **AF4 = I2C1_SDA** | 默认选择 |
| PB8 | AF4 = I2C1_SCL | 备选 |
| PB9 | AF4 = I2C1_SDA | 备选 |

**为什么选 PB6/PB7 而不是 PB8/PB9**：

1. **CubeMX 自动分配就是 PB6/PB7**（引脚图上点 I2C1 就自动落这两个）
2. **你的板子这两个脚没被占用**（PB8/PB9 有些板子给 SD 卡或 CAN 用了）
3. **不需要额外改配置**

**怎么在 CubeMX 里确认**：

```
左侧 Connectivity → I2C1
→ 中间芯片图上 PB6 / PB7 会变成绿色（已分配）
```

**⚠️ 引脚只是"分配"，还得配"复用功能"** —— 这部分 CubeMX 在 `HAL_I2C_MspInit()` 里自动生成，**不用你管**：

```c
/* CubeMX 自动生成在 stm32f4xx_hal_msp.c 里 */
void HAL_I2C_MspInit(I2C_HandleTypeDef* hi2c)
{
  GPIO_InitTypeDef GPIO_InitStruct = {0};
  if(hi2c->Instance == I2C1)
  {
    __HAL_RCC_GPIOB_CLK_ENABLE();     // 打开 GPIOB 时钟（不开就配不了引脚）
    __HAL_RCC_I2C1_CLK_ENABLE();      // 打开 I2C1 外设时钟

    GPIO_InitStruct.Pin       = GPIO_PIN_6 | GPIO_PIN_7;   // 两个脚一起配
    GPIO_InitStruct.Mode      = GPIO_MODE_AF_OD;           // ★ 复用 + 开漏
    GPIO_InitStruct.Pull      = GPIO_PULLUP;               // 内部上拉（弱，外部还要 4.7k）
    GPIO_InitStruct.Speed     = GPIO_SPEED_FREQ_VERY_HIGH; // 400kHz 要高速档
    GPIO_InitStruct.Alternate = GPIO_AF4_I2C1;             // ★ AF4 = I2C1
    HAL_GPIO_Init(GPIOB, &GPIO_InitStruct);
  }
}
```

**注意 `GPIO_MODE_AF_OD`**：`AF` = Alternate Function（复用），`OD` = Open Drain（开漏）。**I2C 必须开漏，配成推挽会烧引脚**（两个设备同时输出高/低会短路）。

### 4.3 ⭐ 400kHz 够不够 18 个舵机用（算给你看）

**先看 HAL 源码怎么说的**（`stm32f4xx_hal_i2c.h` 里 `I2C_InitTypeDef.ClockSpeed` 的注释原文）：

```c
uint32_t ClockSpeed;  /*!< Specifies the clock frequency.
                           This parameter must be set to a value lower than 400kHz */
```

**注意**：注释说 **"lower than 400kHz"**（低于 400kHz）。**写 `400000` 是边界值**，实践上都这么写，F407 的 I2C 能跑到 400k。

**时序账（用 `execute_code` 现算）**：

```
I2C 速率        = 400 kHz (快速模式)
单比特时间      = 2.500 µs
单个字节(9bit)  = 22.50 µs  (8 数据 + 1 ACK)

单通道 SetPWM 写 4 字节(ON_L/ON_H/OFF_L/OFF_H):
  1(起始) + 9×(设备地址1B + 寄存器地址1B + 数据4B) + 1(停止)
  = 56 bit × 2.5µs = 140.0 µs

18 个舵机全刷一遍 = 18 × 140.0 µs = 2.52 ms
50Hz 控制周期 = 20 ms → 占用率 12.6%
```

**结论**：**400kHz 下 18 个舵机全刷一遍只要 2.52ms，20ms 周期还有 87% 余量。完全够。**

**那我能不能降到 100kHz（标准模式）省事**：

```
100kHz 下：单通道 = 56 bit × 10µs = 560 µs
18 个舵机 = 18 × 560 = 10.08 ms
20ms 周期 → 占用率 50.4%
```

**也能跑，但只剩一半余量**。**将来要加 IMU（每帧读 14 字节）或电流检测，就挤了。所以 400kHz。**

**为什么不用 1MHz（快速模式+）**：

| 因素 | 400kHz | 1MHz |
|---|---|---|
| PCA9685 支持 | ✅（手册写 1MHz max） | ✅ 边界 |
| 杜邦线长度 | 20cm 内 OK | >10cm 容易误码 |
| 上拉电阻 | 4.7k 够 | 要 1k~2.2k（板载是 4.7k，**不够**） |
| 抗干扰 | 好 | 差，旁边 18 个舵机在动 |

**所以 400kHz 是"够用 + 稳"的平衡点。**

### 4.4 填空对照表

| 算出的数 | CubeMX 填哪 | 寄存器 | HAL 字段 |
|---|---|---|---|
| **400 kHz** | `I2C Clock Speed (Hz)` 框填 `400000` | `I2C_CCR` | `hi2c1.Init.ClockSpeed = 400000` |
| **快速模式** | `I2C Speed Mode` 选 `Fast Mode` | `I2C_CCR.F/S = 1` | `hi2c1.Init.DutyCycle = I2C_DUTYCYCLE_2` |
| **7 位地址** | `Addressing Mode` 默认 7-bit | `I2C_OAR1.ADDMODE = 0` | `hi2c1.Init.AddressingMode = I2C_ADDRESSINGMODE_7BIT` |

**`I2C_InitTypeDef` 完整字段**（抄自 `stm32f4xx_hal_i2c.h`）：

```c
typedef struct
{
  uint32_t ClockSpeed;       // ★ 400000
  uint32_t DutyCycle;        // 快速模式占空比 2:1 或 16:9
  uint32_t OwnAddress1;      // 主机自己的地址（做从机时才用）
  uint32_t AddressingMode;   // 7 位 / 10 位
  uint32_t DualAddressMode;  // 双地址（不用）
  uint32_t OwnAddress2;      // 第二地址（不用）
  uint32_t GeneralCallMode;  // 广播地址（不用）
  uint32_t NoStretchMode;    // 时钟拉伸禁用（不用）
} I2C_InitTypeDef;
```

**你只用管 `ClockSpeed`，其余用 CubeMX 默认值。**

---

## 5 USART2：为什么 PA2/PA3 + 115200

### 5.1 为什么用 USART2 而不是 USART1

**F407 有 6 个串口**：

| 串口 | 默认引脚 | 分配给你 |
|---|---|---|
| **USART1** | PA9(TX) / PA10(RX) | **留给手柄/外部通信** |
| **USART2** | **PA2(TX) / PA3(RX)** | ✅ **调试打印（printf）** |
| USART3 | PB10/PB11 | 备用 |
| UART4/5 | PC10/PC11 等 | 备用 |
| USART6 | PC6/PC7 | 备用 |

**为什么分开**：**调试打印会频繁输出**（`printf("i=%d\n", i)`），如果和手柄共用一条线，**手柄数据会被你的打印冲掉**。分开的代价只是多两根线。

### 5.2 ⭐ 115200 是怎么落到寄存器里的（HAL 源码原文）

**`stm32f4xx_hal_uart.h` 里 `BaudRate` 字段的注释**给了计算公式原文：

```c
uint32_t BaudRate;  /*!< The baud rate is computed using the following formula:
                        - IntegerDivider = ((PCLKx) / (8 * (OVR8+1) * (huart->Init.BaudRate)))
                        - FractionalDivider = ((IntegerDivider - ((uint32_t) IntegerDivider)) * 8 * (OVR8+1)) + 0.5
                        Where OVR8 is the "oversampling by 8 mode" configuration bit in the CR1 register. */
```

**用我们实际的数算**（PCLK1 = 42MHz，115200，16 倍过采样 → OVR8 = 0）：

```
IntegerDivider  = 42000000 / (8 × 1 × 115200) = 45.5729
  整数部分 = 45

FractionalDivider = (0.5729 × 8) + 0.5 = 5.0833
  小数部分 = 5

实际波特率 = 42000000 / (8 × (45 + 5/8))
          = 42000000 / 364
          = 115068.49 Hz
误差 = (115068.49 - 115200) / 115200 = -0.114%   ✅ 可接受（<3%）
```

**为什么 -0.114% 没问题**：串口是异步的（没有时钟线），**靠双方波特率"差不多"来对齐**。UART 一帧 10 bit，**误差累积到半个 bit 就错**，即容差约 **±2.5%**（保守算 ±3%）。**0.114% 远低于这个。**

**⬆ 这就是为什么"波特率必须两边一致"** —— 一边 115200 一边 9600，误差 1100%，收到的全是乱码。

### 5.3 为什么不选更高的 921600

| 波特率 | 每字节时间（10bit） | CH340 支持 | 杜邦线能跑 |
|---|---|---|---|
| 9600 | 1.04 ms | ✅ | ✅ |
| **115200** | **86.8 µs** | ✅ | ✅ |
| 460800 | 21.7 µs | ⚠️ 个别型号 | ⚠️ 线长受限 |
| 921600 | 10.8 µs | ❌ 常丢字节 | ❌ 杜邦线跑不了 |

**115200 是 CH340 最稳的上限**。再高，**CH340 内部缓冲跟不上，会丢字节**（你以为打印正常，实际吞了几个字符）。

**为什么不用 9600**：**慢 12 倍**。打一行 `i=123, err=45\n`（15 字符）要 15.6ms，如果调试时每 10ms 打一次，**串口直接堵死**。

### 5.4 接线：TX/RX 必须交叉

**这是新手第一个坑**：

```
STM32 PA2 (TX) ────→ CH340 RXD     ← 我的"发"进你的"收"
STM32 PA3 (RX) ←──── CH340 TXD     ← 你的"发"进我的"收"
STM32 GND     ────  CH340 GND      ← 必须共地
```

**为什么必须交叉**：TX 是"输出/说话"，RX 是"输入/听"。**你想让 STM32 说话被 CH340 听到，就得接到 CH340 的"耳朵"（RXD）上。**

**接错了会怎样**：**完全不报错，串口助手一片空白**。这是最难查的一类——代码没错、配置没错、就是没输出。

**⬆ 判据**：**串口没输出，第一个查 TX/RX 有没有交叉。**

### 5.5 ⚠️ CH340 的跳线帽必须在 3.3V

**你的 CH340 模块上有 5V/3.3V 跳线帽**：

| 跳线帽位置 | CH340 的 TX 输出电平 | 接 STM32 会怎样 |
|---|---|---|
| **3.3V** | 3.3V | ✅ 安全 |
| **5V** | **5V** | ❌ **ST 引脚不是 5V 容忍的，长期会烧** |

**F407 的 USART 引脚大部分是 FT（5V tolerant）的**，短时间接 5V 不死，**但 PA2/PA3 官方标注要查数据手册**（有些脚不是 FT）。**保险起见，一律拨 3.3V。**

### 5.6 填空对照表

| 算出的数 | CubeMX 填哪 | 寄存器 | HAL 字段 |
|---|---|---|---|
| **115200** | `Baud Rate` 框填 `115200` | `USART_BRR` = 45 + 5/8 → `0x2D5` | `huart2.Init.BaudRate = 115200` |
| **8 数据位** | `Word Length = 8 Bits` | `CR1.M = 0` | `huart2.Init.WordLength = UART_WORDLENGTH_8B` |
| **1 停止位** | `Stop Bits = 1` | `CR2.STOP = 00` | `huart2.Init.StopBits = UART_STOPBITS_1` |
| **无校验** | `Parity = None` | `CR1.PCE = 0` | `huart2.Init.Parity = UART_PARITY_NONE` |
| **异步模式** | `Mode = Asynchronous` | `CR1.TE/RE = 1` | `huart2.Init.Mode = UART_MODE_TX_RX` |

**`UART_InitTypeDef` 字段**（抄自 `stm32f4xx_hal_uart.h`）：

```c
typedef struct
{
  uint32_t BaudRate;        // ★ 115200
  uint32_t WordLength;      // 8 位数据
  uint32_t StopBits;        // 1 位停止
  uint32_t Parity;          // 无校验
  uint32_t Mode;            // TX + RX
  uint32_t HwFlowCtl;       // 硬件流控（不用）
  uint32_t OverSampling;    // 16 倍过采样（默认）
} UART_InitTypeDef;
```

---

## 6 GPIO：推挽输出为什么能点灯

### 6.1 三种输出模式（这里只讲用的那个）

| 模式 | 能做什么 | 典型用途 |
|---|---|---|
| **推挽 Push-Pull** | **主动输出高（3.3V）或低（0V）** | ✅ **点 LED、驱动继电器** |
| **开漏 Open-Drain** | 只能主动拉低，高电平靠外部上拉 | I2C、共享总线 |
| **复用推挽 AF-PP** | 交给外设控制 | USART TX、SPI MOSI |

**点 LED 必须推挽**：因为要**主动输出 3.3V** 让电流流过 LED。

```c
/* CubeMX 自动生成 */
GPIO_InitStruct.Pin   = GPIO_PIN_0;
GPIO_InitStruct.Mode  = GPIO_MODE_OUTPUT_PP;   // ★ 推挽输出
GPIO_InitStruct.Pull  = GPIO_NOPULL;           // 不用上下拉（输出模式用不上）
GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;   // 低速（点灯不需要快）
HAL_GPIO_Init(GPIOE, &GPIO_InitStruct);
```

### 6.2 LED 是"高电平点亮"还是"低电平点亮"

**两种接法都有**：

```
接法 A（灌电流 / 低电平点亮）        接法 B（拉电流 / 高电平点亮）
                                    
  3.3V                               PB0 ──── 电阻 ──── LED ──── GND
    │                                
  电阻                              HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_SET);
    │                                 → 输出 3.3V → 点亮
   LED                              
    │                              ⚠️ STM32 单个 IO 最大灌/拉电流 25mA，
  PB0 ── 输出低 → 点亮              推荐 8mA 以内
                                    → 3.3V/330Ω ≈ 10mA，合适
  HAL_GPIO_WritePin(GPIOB, GPIO_PIN_0, GPIO_PIN_RESET);
```

**多数的开发板是"低电平点亮"**（因为 STM32 灌电流能力比拉电流强）。**你的板子不确定，所以点错了就反过来试。**

### 6.3 为什么 LED 引脚是"试"出来的

**因为核心板的 LED 接法各家不同**：

| 常见引脚 | 出自哪类板子 |
|---|---|
| **PE0** | 很多 F407 核心板 |
| PF9 / PF10 | ST 官方 Discovery |
| PD12 / PD13 | 部分国产板 |

**怎么"试"最省事**：

```c
/* 在 while(1) 里逐个试，哪个闪了就是哪个 */
HAL_GPIO_TogglePin(GPIOE, GPIO_PIN_0);   // 试 PE0
HAL_Delay(500);
```

**或者更聪明**：**看板子丝印**。核心板通常在 LED 旁边印 `LED1` / `D1` / `LED`，**丝印名不等于引脚名**，但你可以查板子的原理图（买的时候给的 PDF）。

**看不到丝印也不给原理图** → **万用表测**：板子通电，黑表笔接地，红表笔点每个引脚，**哪个脚有 3.3V 左右且旁边有 LED 就是它**。

### 6.4 `User Label` 为什么要填 `LED`

**CubeMX 里给引脚起名（`User Label`），会生成宏**：

```c
/* CubeMX 生成在 main.h 里 */
#define LED_Pin       GPIO_PIN_0
#define LED_GPIO_Port GPIOE
```

**然后你可以写**：

```c
HAL_GPIO_TogglePin(LED_GPIO_Port, LED_Pin);   // ← 好读
// 而不是
HAL_GPIO_TogglePin(GPIOE, GPIO_PIN_0);        // ← 也行但不好读
```

**不填 `User Label` 也能工作**，只是代码里没法用 `LED_Pin` 这个别名。**习惯上一定填。**

---

## 7 Toolchain = MDK-ARM：为什么 CubeMX 不自己编译

**回到第 0 章那个概念：CubeMX 只生成代码，不编译。**

**`Toolchain / IDE` 这个选项决定"生成什么格式的工程文件"**：

| 选项 | 生成什么 | 用什么打开 |
|---|---|---|
| **MDK-ARM V5** | `.uvprojx`（Keil 工程文件） | **Keil uVision5** ← 你 |
| STM32CubeIDE | `.project` + `.cproject`（Eclipse 格式） | STM32CubeIDE |
| Makefile | `Makefile` + `startup_stm32f407xx.s` | `make` + arm-none-eabi-gcc |
| IAR | `.ewp` | IAR Embedded Workbench |

**选错会怎样**：

```
选成 STM32CubeIDE → 生成 .project/.cproject
→ 用 Keil 打开 → 打不开（不是 .uvprojx）
→ 手动新建 Keil 工程 → 要把几十个 .c 加进去 → 一小时白干
```

**⬆ 一句话：你用 Keil，就一直选 `MDK-ARM`，别动。**

### 7.1 为什么你的 Keil 能编译（MDK-ARM Plus）

**你在 `Help → About` 里看到的**：

```
MDK-ARM Plus version 5.41.0.0
```

**`Plus` = 完整版**，**无 32KB 代码限制**。

**如果是 `MDK-Lite` / `MDK-Community`**：

```
*** Error: L6050U: The code size of this image (38.2KB) exceeds
    the maximum allowed for this version of the linker.
```

**限制 32KB**。**六足完整固件会超**（HAL + IK 浮点库 + 四步态），但**你今天要烧的 LED 测试程序只有 20~25KB，够。**

---

## 8 固件包：那 1.2GB 里到底装了什么

### 8.1 实测的目录构成

**本机这份 `STM32Cube_FW_F4_V1.27.1` 的文件统计**（`os.walk` 现数）：

| 目录 | 文件数 | 里面是什么 | 你用到吗 |
|---|---|---|---|
| **Drivers** | **5,746** | HAL 驱动 + CMSIS 内核 + BSP | ✅ 用 8 个 .c |
| **Middlewares** | **3,383** | USB 协议栈、FatFs 文件系统、FreeRTOS、TouchGFX、STemWin、mbedTLS | ❌ 一个都不用 |
| **Projects** | **29,864** | **所有官方板子的示例工程**（Nucleo/Discovery/EVAL × 每个外设 × 每个工具链） | ❌ 一个都不用 |
| **Utilities** | 108 | CPU 负载统计等小工具 | ❌ |
| **Documentation** | 1 | 索引 | ❌ |

**⬆ 结论：1.2GB 里，你实际用的不到 1%。** `Projects` 那 3 万个文件全是 ST 给自家开发板写的示例。

### 8.2 HAL 驱动：95 个 .c，你只用 6~8 个

```
Drivers/STM32F4xx_HAL_Driver/Src/  共 95 个 .c
Drivers/STM32F4xx_HAL_Driver/Inc/  共 100 个 .h
```

**你实际会编进工程的**：

| 文件 | 干什么 | 什么时候被拉进来 |
|---|---|---|
| `stm32f4xx_hal.c` | HAL 总初始化、`HAL_Init()`、`HAL_Delay()` | **永远需要** |
| `stm32f4xx_hal_cortex.c` | NVIC 中断控制、SysTick | **永远需要** |
| `stm32f4xx_hal_rcc.c` | 时钟配置（`HAL_RCC_OscConfig`） | **永远需要** |
| `stm32f4xx_hal_gpio.c` | GPIO 读写 | **永远需要** |
| `stm32f4xx_hal_pwr.c` | 电源控制（低功耗/电压调节器） | **永远需要** |
| `stm32f4xx_hal_dma.c` | DMA 搬运 | 一旦用 DMA 就要 |
| **`stm32f4xx_hal_i2c.c`** | **I2C 通信** | **接 PCA9685 就要** |
| **`stm32f4xx_hal_uart.c`** | **串口通信** | **printf 调试就要** |

**其余 87 个**（ADC、CAN、SPI、SD、USB、RTC、CRC、HASH、FLASH、I2S...）**你不配就不编进来**（CubeMX 在 `stm32f4xx_hal_conf.h` 里用 `#define HAL_XXX_MODULE_ENABLED` 控制）。

**`stm32f4xx_hal_conf.h` 里长这样**：

```c
/* CubeMX 生成，只打开你配过的外设 */
#define HAL_MODULE_ENABLED
#define HAL_CORTEX_MODULE_ENABLED
#define HAL_RCC_MODULE_ENABLED
#define HAL_GPIO_MODULE_ENABLED
#define HAL_DMA_MODULE_ENABLED
#define HAL_I2C_MODULE_ENABLED      // ← 你配了 I2C1
#define HAL_UART_MODULE_ENABLED     // ← 你配了 USART2
// #define HAL_ADC_MODULE_ENABLED   // ← 没配，注释掉了
// #define HAL_CAN_MODULE_ENABLED   // ← 没配
```

**这就是为什么程序只有 20~25KB 而不是 500KB**：**没配的外设，驱动根本不参与编译。**

### 8.3 HAL 是什么（一句话）

**HAL = Hardware Abstraction Layer（硬件抽象层）**。

**没有 HAL 时**你写寄存器：

```c
// 纯寄存器写法：把 PA5 配成输出
RCC->AHB1ENR |= (1 << 0);           // 打开 GPIOA 时钟（bit0 = GPIOA）
GPIOA->MODER &= ~(3 << 10);          // 清 PA5 的模式位
GPIOA->MODER |=  (1 << 10);          // 设成输出模式
GPIOA->OTYPER &= ~(1 << 5);          // 推挽
GPIOA->OSPEEDR |= (1 << 10);         // 中速
```

**有 HAL 时**：

```c
__HAL_RCC_GPIOA_CLK_ENABLE();        // 打开时钟
GPIO_InitStruct.Pin = GPIO_PIN_5;
GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
HAL_GPIO_Init(GPIOA, &GPIO_InitStruct);   // 一行搞定上面四行
```

**代价**：HAL 多一层函数调用，**慢一点点（几十 ns）**，代码大一点点。**换 STM32 系列不用重写**（F1→F4→H7 的 HAL API 基本一样）。

**⬆ 对你这个项目**：**用 HAL 是对的**。IK 算 900 次/秒那个开销在**浮点运算**上，不在 GPIO 上。

---

## 9 生成后必须自己补的 N 步

**CubeMX 只生成"初始化骨架"**，下面这些**它不管**：

| # | 要补什么 | 放哪个 `USER CODE` 区 | 不补的后果 |
|---|---|---|---|
| 1 | **`#include "pca9685.h"`** | `/* USER CODE BEGIN Includes */` | 编译报 `unknown type name` |
| 2 | **把 `pca9685.c` 加入 Keil 工程** | Keil 里右键 Source Group → Add Existing Files | **编译 0 错误，但链接报 `undefined reference to PCA9685_Init`** |
| 3 | **调 `PCA9685_Init(&hi2c1)`** | `/* USER CODE BEGIN 2 */` | 舵机不动（PCA9685 还在 SLEEP 模式） |
| 4 | **`printf` 重定向** | `/* USER CODE BEGIN 0 */` 写 `__io_putchar` | 串口一片空白 |
| 5 | **主循环里写业务逻辑** | `/* USER CODE BEGIN WHILE */` 和 `/* USER CODE END WHILE */` 之间 | 什么都不发生 |

**`USER CODE` 区是什么**：

```c
/* USER CODE BEGIN 2 */
/* 你写在这里的代码，重新 Generate Code 时不会被覆盖 */
/* USER CODE END 2 */

/* 区外面的代码，下次 Generate 会被 CubeMX 重写掉 */
```

**⬆ 铁律：所有自己写的代码，必须在 `USER CODE BEGIN` / `END` 之间。** 写在区外，**下次改配置重新生成就没了。**

**⚠️ 一个代码块只能属于一个区**：函数定义放 `USER CODE 0`（或 4），调用放 `USER CODE 2`。**整块贴进 `while(1)` 会报 `function definition is not allowed here`。**

（完整的"五个区怎么分"见 `keil-stm32-build-debugging` skill 的「整块误贴的完整形态」一节。）

---

## 10 坑表（三行式：症状 → 机制 → 正确做法）

| # | 症状 | 机制（一句话） | 正确做法 |
|---|---|---|---|
| 1 | 烧一次后再也连不上 ST-Link | PA13/PA14 被配成 GPIO，SWD 功能丢失 | **SYS → Debug 必须选 Serial Wire** |
| 2 | 时钟树有红格子，但生成后跑起来"偶尔不正常" | PCLK1 超 42MHz，I2C 时序/定时器全偏 | **红格子必须消掉，APB1 分 ≤42MHz** |
| 3 | I2C 扫不到 PCA9685（0x40 无响应） | 忘记共地，或 SCL/SDA 接反 | **PB6→SCL、PB7→SDA、必须共地** |
| 4 | 串口一片空白，代码没错 | TX/RX 没交叉（TX 接 TX 了） | **TX→对方 RXD，RX→对方 TXD** |
| 5 | 串口收到乱码 | 波特率两边不一致，或 CH340 跳线在 5V 导致电平畸变 | **两边都 115200，CH340 拨 3.3V** |
| 6 | 编译报 `undefined reference to XXX` | `.c` 没加进 Keil 工程（只拷了文件） | **右键 Source Group → Add Existing Files** |
| 7 | 重新 Generate Code 后自己写的代码没了 | 写在 `USER CODE` 区外面 | **所有自写代码放 `/* USER CODE BEGIN */` 之间** |
| 8 | LED 不亮，但代码逻辑对 | 引脚选错（不是 PE0），或"低电平点亮"板子给了高 | **换 PF9/PF10/PD12 试；或把 `SET/RESET` 反过来** |
| 9 | Keil 报 `L6050U: code size ... exceeds` | 用的是 MDK-Lite（32KB 限制） | **换 MDK-ARM Plus，或换 STM32CubeIDE（GCC 无限制）** |
| 10 | CubeMX 点 New Project 一直转圈 | MCU 数据库 `cube-finder-db.db` 损坏 | **见 `07-CubeMX数据库损坏排错.md`** |
| 11 | Generate Code 卡在下载固件包 | 从 ST 服务器拉 1.2GB 超时 | **手动下 `STM32Cube_FW_F4` 放进 `~/STM32Cube/Repository/`** |
| 12 | 报错 `Problem during Download and/or Unzip ... crdb.zip` | 元件关系库版本检查连不上服务器 | **点 OK 忽略，只影响"兼容型号推荐"功能** |

---

## 11 自测（答案折叠）

**Q1**：为什么 PLLM 填 8 而不是 4？
<details><summary>答案</summary>

PLLM=8 → VCO 输入 = 8/8 = **1 MHz**，落在"1~2 MHz"这个要求里。
PLLM=4 → VCO 输入 = 8/4 = **2 MHz**，**也在范围内**（所以填 4 也能跑）。
PLLM=2 → VCO 输入 = 8/2 = **4 MHz**，**超出 1~2 MHz，PLL 锁不住** → `HAL_RCC_OscConfig` 返回 `HAL_ERROR` → 死循环在 `Error_Handler()`。

**判据**：`8 / PLLM` 必须在 1~2 之间。**8 和 4 都行，CubeMX 默认给 8。**
</details>

**Q2**：为什么 PLLN 填 336，而不是 168？
<details><summary>答案</summary>

因为后面还有 `/PLLP = 2`：
```
SYSCLK = HSE / PLLM × PLLN / PLLP
168 = 8 / 8 × 336 / 2
```
**336 是"VCO 输出"（还没除 PLLP）**。如果填 168，`168/2 = 84MHz`，只有一半性能。
</details>

**Q3**：CubeMX 时钟树里 APB1 那个格子变红了，能不能不管它直接生成？
<details><summary>答案</summary>

**不能。**

红色 = 超了硬限制（PCLK1 > 42MHz）。**生成代码照样能编译，0 错误**，但跑起来：
- I2C 实际 SCL 频率 = 请求的 × (实际PCLK/标称PCLK)，**超速 → 从机不响应**
- 定时器频率翻倍 → PWM 输出错
- 波特率偏差变大

**这类"能编译但外设飘"的 bug 最难查**，因为它时好时坏。
</details>

**Q4**：I2C 400kHz 下，18 个舵机全刷一遍要多久？够 50Hz 控制吗？
<details><summary>答案</summary>

单通道 `SetPWM` 写 4 字节 = `1 + 9×(1+1+4) + 1 = 56 bit`
56 bit × 2.5µs（400kHz 的比特时间）= **140 µs**

18 个 = 18 × 140 = **2.52 ms**

50Hz 周期 = 20 ms → **占用 12.6%，余量 87%**，完全够。
</details>

**Q5**：115200 波特率，PCLK1 = 42MHz，实际波特率误差多少？
<details><summary>答案</summary>

按 HAL 注释的公式：
```
IntegerDivider = 42000000 / (8 × 1 × 115200) = 45.5729 → 整数 45
FractionalDivider = (0.5729 × 8) + 0.5 = 5.0833 → 整数 5
实际 = 42000000 / (8 × (45 + 5/8)) = 42000000/364 = 115068.49 Hz
误差 = -0.114%
```
**串口容差约 ±3%，-0.114% 远低于，安全。**
</details>

**Q6**：你只配了 I2C1 和 USART2，为什么程序只有 20~25KB，而固件包有 1.2GB？
<details><summary>答案</summary>

因为 **`stm32f4xx_hal_conf.h` 用 `#define` 控制哪些模块参与编译**：
```c
#define HAL_I2C_MODULE_ENABLED     // 配了 → 编进来
// #define HAL_CAN_MODULE_ENABLED  // 没配 → 不编
```

**95 个 HAL 驱动 .c 里，你只编 6~8 个。** 加上 1.2GB 里 `Projects` 那 3 万个文件是 ST 给自家板子写的示例，**一个都不进你的工程**。
</details>

**Q7**：为什么 `USER CODE BEGIN / END` 区这么重要？
<details><summary>答案</summary>

**因为 CubeMX 重新 Generate Code 时会重写区外的所有代码。**

你在 `while(1)` 里（区外）写的逻辑，**下次改一个引脚重新生成，全部变回 `/* USER CODE BEGIN WHILE */`**。

**所有自写代码必须在 `/* USER CODE BEGIN N */` 和 `/* USER CODE END N */` 之间。** 这是 CubeMX 唯一"承诺不覆盖"的地方。
</details>

**Q8**：CH340 的跳线帽在 5V 档，接 PA3(RX) 会怎样？
<details><summary>答案</summary>

**CH340 的 TX 输出 5V 电平进 STM32 的 RX 脚。**

**F407 部分 USART 引脚是 FT（5V 容忍），但不是全部。** 
- 短时间：可能不死（FT 脚能扛）
- 长期：**过压 → 引脚漏电流增大 → 慢慢坏**

**正确做法：跳线帽拨 3.3V，一劳永逸。** 你的板子上这个跳线帽就是为这个准备的。
</details>

---

## 12 口诀

```
① Serial Wire 是保命绳    —— SYS 里不选它，芯片烧一次就锁
② VCO 输入要 1~2M        —— PLLM 让 HSE 除以它落进这个区间
③ APB1 死守 42M           —— 红格子绝不能放过，超了外设全飘
④ I2C 开漏 + 上拉         —— 推挽会烧脚，没上拉永远是低电平
⑤ TX/RX 必须交叉          —— 串口不响先查这个，比查代码快
⑥ USER CODE 区是保险箱    —— 区外写的代码，重新生成就没了
⑦ 固件包 1.2G 只用 1%     —— 剩的都是 ST 自家板子的示例
```

**三条最容易忘的**：

1. **SYS → Debug = Serial Wire**（每一次新建工程都要点）
2. **时钟树红格子必须消掉**（"能编译"不等于"能跑"）
3. **`.c` 文件要手动加进 Keil 工程**（拷进目录 ≠ 参与编译）

---

## 相关文件

| 文件 | 讲什么 |
|---|---|
| `..\..\嵌入式\10_外设与内核\01_环境搭建.md` | 装哪些软件、为什么装、坑在哪 |
| `..\..\嵌入式\10_外设与内核\02_时钟.md` / `..\..\嵌入式\10_外设与内核\02.1_时钟系统全解-时钟树·TIM2·PWM·状态机.md` | 时钟系统的完整版（本篇只讲 PLL 一段） |
| `..\..\嵌入式\10_外设与内核\04_推挽与开漏.md` | 为什么 I2C 必须开漏、LED 必须推挽 |
| `..\..\嵌入式\10_外设与内核\05_UART通信.md` | 串口的完整版 |
| `..\..\嵌入式\10_外设与内核\06_I2C.md` | I2C 的完整版 |
| `..\..\嵌入式\10_外设与内核\03_GPIO基础.md` | GPIO 八种模式的完整版 |
| `07-CubeMX数据库损坏排错.md` | CubeMX 数据库损坏怎么救 |
| `06-STM32移植.md` | 六足项目具体怎么配 |
| `keil-stm32-build-debugging`（skill） | Keil 编译报错怎么读、五个 `USER CODE` 区怎么分 |
