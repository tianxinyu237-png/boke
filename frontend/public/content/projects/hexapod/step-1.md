# 01 · 从到货验货到烧录成功 —— 完整实录

> 记录时间段：第一批元件到货 → 程序烧进 Flash → Watch 窗口读出 GPIOE->ODR
>
> 这份文档的价值不在于「我做了什么」，而在于**每一个坑的报错原文和根因**。
> 下次换工程、换板子、换芯片，同样的坑还会出现。

---

## 目录

| 章 | 内容 |
|---|---|
| 0 | 这份文档怎么用 |
| 1 | 到货验货：8 项清点 |
| 2 | 工具链盘点：确认本机装了什么 |
| 3 | CubeMX 建工程：9 步配置 |
| 4 | 第一次编译失败：ARM Compiler 5 不可用 |
| 5 | 时钟配置的坑：`.ioc` 缺少字段 |
| 6 | ST-Link 接线：双排 10 针怎么认 |
| 7 | 烧录五大报错，逐个击破 |
| 8 | 烧录成功：那一刻的日志 |
| 9 | 烧录成功但 LED 不闪 |
| 10 | Watch 读寄存器：外设地址是怎么算出来的 |
| 11 | 全程速查表 |
| 12 | 如果重来一次，只做这 10 步 |

---

## 第 0 章 这份文档怎么用

**如果你卡在某一步**，直接跳到对应章节，看「症状 → 根因 → 解决」三段。

**如果你想从头来一遍**，看第 12 章的 10 步清单，两小时能干完。

**这份文档里所有报错都是原文粘贴**，不是凭记忆复述的。所有地址、寄存器值、编译尺寸都是实测输出。

---

## 第 1 章 到货验货：8 项清点

### 1.1 清单

| # | 项目 | 实付 | 关键规格 | 验货要点 |
|---|---|---|---|---|
| 1 | STM32F407VET6 开发板 | ¥53.50 | 8M + 32.768K 双晶振、SD 卡座、NRF2401/TFT 接口、RTC 电池座、Boot 选择、用户键、LED、USB-Slave、ISP 串口、SWD | 看丝印 `STM32F407VE`、找到 SWD 排针、确认 8M 晶振 |
| 2 | ST-Link V2（Telesky） | ¥12.42 | 蓝色外壳，双排 10 针 | 插 USB 后 Windows 能识别为 `STM32 STLink` |
| 3 | CH340G USB-TTL | ¥15.38 | 带高压/过流/反接保护，**有 3.3V 跳线** | 跳线帽必须在 3.3V 档 |
| 4 | PCA9685 16 路 | ¥10.17 | 蓝色 `V+` 螺丝端子，排针已焊 | 数清 0~15 共 16 组 |
| 5 | MG996R ×2（样品） | ¥20.40 | **180° 金属齿轮** | 见 1.2 五项验货 |
| 6 | 5V 2A 电源适配器 | ¥10.90 | DC 5.5×2.1，内正外负 | 万用表量极性 |
| 7 | DC 母座转接线端子 | ¥3.80 | 5.5×2.1 转 XH2.54-2P + 裸线 | 确认能插进螺丝端子 |
| 8 | 杜邦线 | ¥8 | 母对母 + 公对母各 20 | — |

**小计 ¥126.57，含杜邦线 ¥134.57。**

### 1.2 MG996R 五项验货（三项不过就退货）

```text
① 称重：55g ± 2g           —— 太轻是塑料齿冒充
② 堵转：手捏舵盘转不动      —— 能一直转 = 360° 版，买错了
③ 声音：齿轮清脆无沙沙声    —— 沙沙声 = 齿轮有毛刺
④ 刻字：Tower Pro MG996R 清晰
⑤ 回中：给 90° 信号后偏差 ≤ 2°
```

**⚠️ 手转超过 180° 不是买错。** MG996R 电气行程 180°、机械行程 200~210°。
**硬限位卡死**才是真 180° 版；**能连续转一圈**才是 360° 版。

### 1.3 PCA9685 检查

```text
① 蓝色 V+ 螺丝端子（不是绿色排针）
② A0~A5 地址跳线排针齐全
③ 6 针输入端（VCC / GND / SCL / SDA / OE / INT）
④ 16 组 3 针舵机接口，编号 0~15
```

**双板方案**：板 0 = `0x40`（A0~A5 全不焊）、板 1 = `0x41`（只焊 A0）。

---

## 第 2 章 工具链盘点：确认本机装了什么

**动手前先确认，别猜。**

### 2.1 三件套

| 软件 | 版本 | 路径 |
|---|---|---|
| Keil μVision5 | **MDK-ARM Plus 5.41.0.0**（完整授权，非 32KB Lite） | `UV4\UV4.exe` |
| STM32CubeMX | 最新版 | — |
| 编辑器 | Cursor | — |

### 2.2 ★ 关键发现：本机只有 AC6，没有 AC5

```bash
$ ls ARM/
ARMCLANG   ← 有（AC6.22）
ARMCC      ← 不存在（AC5 没装）
```

**后果**：CubeMX 生成的工程默认 `<uAC6>0</uAC6>`（要求 AC5），编译必报：

```text
*** Target 'hexapod_robot' uses ARM-Compiler 'Default Compiler Version 5' which is not available.
```

**不装 AC5。** 装 AC5 要注册 ARM 账号 + 下 200MB，纯浪费。AC6 编 HAL 库完全没问题还更快。

### 2.3 固件包

```text

  └── Drivers/
      ├── CMSIS/
      └── STM32F4xx_HAL_Driver/   95 个 .c + 100 个 .h
```

**下载渠道**：Gitee 镜像 `zhengqijun/STM32CubeF4` tag `v1.27.1`。

- ST 官网直链：`curl` exit 23，失败
- GitHub：`fatal: expected flush after ref listing`，失败
- **Gitee 镜像：成功**

---

## 第 3 章 CubeMX 建工程：9 步配置

### 3.1 九步清单

```text
① File → New Project → 搜 STM32F407VE → 选 STM32F407VET6
   → Start Project → 弹窗"Initialize all peripherals"选 No

② System Core → SYS → Debug = Serial Wire
   （.ioc 里体现为 PA13.Mode=Serial_Wire，不是 SYS.Debug！）

③ System Core → RCC → High Speed Clock (HSE) = Crystal/Ceramic Resonator

④ Clock Configuration → HSE 输入框填 8 → HCLK 填 168 回车
   红格改 APB1 为 /4

⑤ I2C1：PB6=SCL / PB7=SDA，Fast Mode，400000

⑥ USART2：Asynchronous，PA2=TX / PA3=RX，115200 8N1

⑦ GPIO：PE0 → GPIO_Output，User Label = LED

⑧ Project Manager：工程名 hexapod_robot，路径 project，
   Toolchain/IDE = MDK-ARM V5

⑨ Code Generator：✅ Copy only necessary library files
                  ✅ Generate .c/.h
                  ✅ Keep User Code

⑩ 右上角 GENERATE CODE
```

**路径不能带中文。** CubeMX + Keil + 编译器三层对中文路径都可能出问题，直接用 ``。

### 3.2 时钟树全链路（F407 @ 168MHz）

```text
HSE = 8 MHz                          板上真实晶振
VCO 输入 = HSE / PLLM = 8/8   = 1 MHz        硬约束 1~2 MHz
VCO 输出 = 1 × PLLN   = 1×336 = 336 MHz      硬约束 100~432 MHz
SYSCLK   = 336 / PLLP = 336/2 = 168 MHz
USB/SDIO = 336 / PLLQ = 336/7 = 48 MHz       必须精确 48 MHz
HCLK (AHB /1)  = 168 MHz
PCLK1 (APB1 /4) = 42 MHz                     硬上限 42 MHz
PCLK2 (APB2 /2) = 84 MHz                     上限 84 MHz
Flash 等待周期 = FLASH_LATENCY_5
```

**为什么非要 HSE 不要 HSI**：HSI 是内部 RC 振荡器，±1% 温漂。115200 串口和 400kHz I2C 都会累积误差，温度一变就通信失败。HSE 是外部晶振，精度 ±20ppm。

---

## 第 4 章 第一次编译失败：ARM Compiler 5 不可用

### 4.1 症状

```text
*** Target 'hexapod_robot' uses ARM-Compiler 'Default Compiler Version 5' which is not available.
```

### 4.2 根因

`hexapod_robot.uvprojx` 里 `<uAC6>0</uAC6>` 要求 AC5，本机没装。

### 4.3 解决

**方法 A（推荐，永久生效一次）**：Keil GUI → `Options for Target` → `Target` 标签 → `ARM Compiler` 下拉选 `armclang (Arm Compiler 6)`。

**方法 B（命令行法）**：改工程文件

```bash
# 先备份
cp hexapod_robot.uvprojx hexapod_robot.uvprojx.bak
# 改 uAC6: 0 → 1
```

```xml
<uAC6>1</uAC6>
```

### 4.4 编译结果（实测）

```text
*** Using Compiler 'V6.22', folder: 'ARM\ARMCLANG\Bin'
Program Size: Code=4496 RO-data=448 RW-data=12 ZI-data=1796
"hexapod_robot\hexapod_robot.axf" - 0 Error(s), 3 Warning(s).
Build Time Elapsed: 00:00:12
```

**3 个 warning 全是 HAL 库的 `unused parameter 'Banks'`**，不影响运行，不用管。

**产物**：
```text
hexapod_robot.axf   143 KB
hexapod_robot.hex    14 KB
```

### 4.5 ★ 技术债

**`uAC6=1` 不是永久的。** CubeMX 不知道本机装的是 AC6，每次 `GENERATE CODE` 都会重置为 0。
**下次编译报 AC5 不可用，就再改一次。**

---

## 第 5 章 时钟配置的坑：`.ioc` 缺少字段

### 5.1 症状

在 CubeMX 里把 HSE 频率填成 8MHz、点了 GENERATE，`main.c` 生成的仍然是 HSI：

```c
RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSI;
RCC_OscInitStruct.HSIState = RCC_HSI_ON;
RCC_OscInitStruct.PLL.PLLSource = RCC_PLLSOURCE_HSI;
RCC_OscInitStruct.PLL.PLLN = 168;
RCC_OscInitStruct.PLL.PLLQ = 4;
```

### 5.2 根因：填频率 ≠ 打开晶振

查 `.ioc` 原文：

```bash
$ grep -E "^RCC\.(HSE_VALUE|HSEState|PLLM|PLLN|PLLQ)" hexapod_robot.ioc
RCC.HSE_VALUE=8000000      ✓ 频率填了
RCC.PLLM=8                 ✓
RCC.PLLN=168               ✗ 这是 HSI 路径的值
RCC.HSEState               ← 根本不存在！
RCC.PLLSourceVirtual       ← 根本不存在！
```

**`HSE_VALUE` 和 `HSEState` 是完全两个独立开关**：
- `HSE_VALUE` = 晶振多少赫兹（填数字）
- `HSEState` = 要不要打开它（**RCC 下拉选 Crystal**）

**只填数字不选下拉，CubeMX 认为你没用外部晶振。**

### 5.3 ★★ 血的教训：不要手改 `.ioc`

我试过直接往 `.ioc` 里加 `RCC.HSEState=RCC_HSE_ON`：

```text
结果：CubeMX 不认手加的字段名 → PLLN 被拍成 50 → HCLK 变成 50 MHz
```

**CubeMX 的 `.ioc` 是它自己的数据库格式，字段顺序、字段组合都有约束。手加一行，它会重置别的字段。**

**正确做法**：所有配置必须在 CubeMX 界面里点。改错了就 `cp xxx.ioc.bak xxx.ioc` 回滚。

### 5.4 应急方案：手改 `main.c` 的 `SystemClock_Config()`

**注意：这是临时应急，不是永久方案。下次 GENERATE CODE 会被打回。**

```c
void SystemClock_Config(void)
{
  RCC_OscInitTypeDef RCC_OscInitStruct = {0};
  RCC_ClkInitTypeDef RCC_ClkInitStruct = {0};

  __HAL_RCC_PWR_CLK_ENABLE();
  __HAL_PWR_VOLTAGESCALING_CONFIG(PWR_REGULATOR_VOLTAGE_SCALE1);

  RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSE;
  RCC_OscInitStruct.HSEState       = RCC_HSE_ON;
  RCC_OscInitStruct.PLL.PLLState   = RCC_PLL_ON;
  RCC_OscInitStruct.PLL.PLLSource  = RCC_PLLSOURCE_HSE;
  RCC_OscInitStruct.PLL.PLLM       = 8;
  RCC_OscInitStruct.PLL.PLLN       = 336;
  RCC_OscInitStruct.PLL.PLLP       = RCC_PLLP_DIV2;
  RCC_OscInitStruct.PLL.PLLQ       = 7;
  if (HAL_RCC_OscConfig(&RCC_OscInitStruct) != HAL_OK)
  {
    Error_Handler();
  }

  RCC_ClkInitStruct.ClockType      = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK
                                   | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
  RCC_ClkInitStruct.SYSCLKSource   = RCC_SYSCLKSOURCE_PLLCLK;
  RCC_ClkInitStruct.AHBCLKDivider  = RCC_SYSCLK_DIV1;
  RCC_ClkInitStruct.APB1CLKDivider = RCC_HCLK_DIV4;
  RCC_ClkInitStruct.APB2CLKDivider = RCC_HCLK_DIV2;
  if (HAL_RCC_ClockConfig(&RCC_ClkInitStruct, FLASH_LATENCY_5) != HAL_OK)
  {
    Error_Handler();
  }
}
```

**同时确认** `Core/Inc/stm32f4xx_hal_conf.h` 里：

```c
#define HSE_VALUE    8000000U
```

### 5.5 ★ 三个数字的连带关系（记住这个）

| 错误配置 | 结果 |
|---|---|
| 只开 HSE 不改 PLLN（PLLN=168） | `8/8 × 168 / 2 = 84 MHz` ← 主频砍半 |
| PLLN=336 但 PLLQ=4 | `336/4 = 84 MHz` ← USB 废掉，需要 48MHz 的外设全挂 |
| HSE 输入框留空 | CubeMX 把 PLLN 拍成 50 → `HCLK = 50 MHz` |

**PLLN 和 HSE 是绑定的，改一个必须改另一个。**

---

## 第 6 章 ST-Link 接线：双排 10 针怎么认

### 6.1 ★ 先分清：ST-Link 不接 PCA9685

```text
ST-Link  = 烧录/调试器，走 SWD 协议（SWDIO + SWCLK）
PCA9685  = I2C 外设，走 I2C 协议（SCL + SDA）
两者之间没有任何关系，永远不直接相连
```

### 6.2 ST-Link 双排 10 针

```
左列（STM8 用，别碰）        右列（STM32 用，接这列）
  RST                          SWCLK
  SWIM                         SWDIO
  GND                          GND
  3.3V                         3.3V
  5.0V                         ← 不要接
```

**`SWIM` 是 STM8 的单线调试协议，和 STM32 完全无关。**
**`5.0V` 永远不接。** 板子已经 USB 供电了，再接 5V 就是双电源对顶。

### 6.3 ★★ 板子上找 SWD 排针：别接错成 USART1

板子上有两组容易混的排针：

```
❌ USART1 / TX / RX / GND     ← 这是串口！接 CH340 用的
✅ SWD / SWDIO / SWCLK / GND / VCC / 3.3V / RST   ← 这组才是 SWD
```

**判断标准：看有没有 `SWDIO` / `SWCLK` 字样。** 只有 `TX` / `RX` 的一定是串口。

### 6.4 四根线对应关系

```text
ST-Link 右列          板子 SWD 排针
  SWCLK    ────────→   SWCLK
  SWDIO    ────────→   SWDIO
  GND      ────────→   GND
  3.3V     ────────→   3.3V（推荐接，用于电压检测）
```

**接反 SWDIO / SWCLK 不会烧板**，但连不上或连接不稳。
**3.3V 和 GND 接反会烧板**，这两根必须绝对确认。

### 6.5 ★ 接上 3.3V 的理由

板子已 USB 自供电时，3.3V 这根是「目标电压参考线」。

**ST-Link 靠它判断目标板供电是否正常。读不准电压时，它会拒绝往芯片 RAM 写字**——正好就是第 7 章第 4 个报错的成因。

---

## 第 7 章 烧录五大报错，逐个击破

> 这一章是整份文档最值钱的部分。五个报错一路踩过来，每个都花了时间。

### 7.1 报错一：`Cannot enter Debug Mode`

```text
Cortex-M Target Driver Setup
  SW Device:  Cannot enter Debug Mode
  Port:       SW
  Max Clock:  1.800 MHz
```

**含义**：ST-Link 能被识别（说明 USB 正常），但芯片没应答。

**根因排查顺序**：

```text
① 物理连接：SWDIO / SWCLK / GND 有没有接错、接松
② 接错组了：是不是接到了 USART1 的 TX/RX/GND 上
③ SWDIO 和 SWCLK 对调
④ 芯片状态：勾 Connect under Reset
⑤ 速度太快：Max Clock 从 1.800 MHz 降到 500 kHz
⑥ BOOT0 位置不对
```

**本次根因**：接错了排针组（先接到了 USART1 那组）。

**解决标志**：SW Device 显示

```text
SWDIO: ARM CoreSight SW-DP
IDCODE: 0x2BA01477
```

**`0x2BA01477` 是 Cortex-M4 的标准 SW-DP ID**，看到这串就说明 SWD 通了、芯片没读保护。

### 7.2 报错二：`Cannot Load Flash Programming Algorithm!`

```text
Cannot Load Flash Programming Algorithm!
STM32F4xx_512.FLM
```

**含义**：Keil 找不到 Flash 烧写算法文件。

**根因**：`Utilities` 标签页里没配烧录器，算法列表是空的。

**★ 关键概念：Debug 和 Utilities 是两个独立标签页**

```
Debug 标签    → 管调试器（断点、单步、看变量）
Utilities 标签 → 管烧录器 + Flash 算法
```

**只改 Debug，Utilities 还是老的 ULINK，就必然报这个。**

**正确配置路径**：

```text
Options for Target (Alt+F7)
  → Utilities 标签
    → ☑ Use Target Driver for Flash Programming
    → 下拉选 ST-Link Debugger
    → 点右侧 Settings
      → Flash Download 标签
        → Programming Algorithm 区域点 Add
          → 选 STM32F4xx 512kB Flash（STM32F4xx_512.FLM）
            Start: 0x08000000
            Size:  0x00080000
        → RAM for Algorithm
            Start: 0x20000000
            Size:  0x00001000
        → ☑ Erase Full Chip
        → ☑ Program
        → ☑ Verify
        → ☑ Reset and Run
```

**本机算法文件实际位置**：

```text
packs\Keil\STM32F4xx_DFP\3.1.1\CMSIS\Flash\STM32F4xx_512.FLM
```

### 7.3 报错三：`Error: Flash Download failed - Target DLL has been cancelled`

```text
Load "hexapod_robot\hexapod_robot.axf"
Error: Flash Download failed - Target DLL has been cancelled
Flash Load finished at 09:12:26
```

**根因：Keil 配置有两层窗口，必须两层都点 OK。**

这是最隐蔽的坑，连续踩了三次：

```text
Options for Target 主窗口
  └→ Debug / Utilities 标签
       └→ Settings 弹窗     ← 改完点这里的 OK（第一层）
  └→ 回到主窗口，再点 OK     ← ★ 必须点（第二层）
  └→ Ctrl + S 保存
```

**漏掉第二层 OK，所有改动全部丢弃。**

**验证方法**：

```bash
# 错误做法：以为配置在 uvprojx 里
$ grep -c "STLink" hexapod_robot.uvprojx
0        ← 但烧录成功了，说明配置存在别处

# 正确做法：Keil 5 把调试配置存在 .uvoptx 里
$ grep -o "<Key>ST-LINKIII-KEIL_SWO</Key>" hexapod_robot.uvoptx
<Key>ST-LINKIII-KEIL_SWO</Key>        ✓
```

**★ 记住：Keil 5 分两个文件**

```
.uvprojx    工程结构（源文件、宏定义、器件型号）
.uvoptx     调试/优化选项（调试器、Flash 算法、优化等级）
```

### 7.4 报错四：`Cannot Write to RAM for Flash Algorithms !`

```text
Load "hexapod_robot\hexapod_robot.axf"
Cannot Write to RAM for Flash Algorithms !
Erase Failed!
Error: Flash Download failed  -  "Cortex-M4"
Flash Load finished at 09:14:47
```

**根因**：`RAM for Algorithm` 地址填错。

**F407VET6 的内存分区**：

| 区域 | 地址范围 | 能否放 Flash 算法 |
|---|---|---|
| SRAM1 | `0x20000000 - 0x2001BFFF` | ✅ 可以 |
| SRAM2 | `0x2001C000 - 0x2001FFFF` | ✅ 可以 |
| CCM RAM | `0x10000000 - 0x1000FFFF` | ❌ **调试器写不进去** |
| 片上 Flash | `0x08000000 - 0x0807FFFF` | 这是目标，不是算法运行区 |

**CCM RAM 是 CPU 专用区**，调试器通过 SWD 访问不到。填这个地址必然报 `Cannot Write to RAM`。

**正确值**：

```
RAM for Algorithm
  Start: 0x20000000
  Size:  0x00001000
```

**★ 两个地址别混**：

```
Programming Algorithm 的 Start = 0x08000000   ← 算法要操作的 Flash 在哪
RAM for Algorithm 的 Start    = 0x20000000   ← 算法自身跑在哪个 RAM
```

### 7.5 报错五：`Erase Failed` / `Verify Failed`

**现象组合**：

```text
Erase Done.
Programming Done.
Cannot Write to RAM for Flash Algorithms !
Verify Failed!
```

**含义**：擦除和数据写入都成功了，只有「读回来核对」这一步失败。

**★ 重要认知：`Programming Done` = 数据已经写进 Flash 了。**

Verify 只是核对，失败不影响程序运行。

**常见原因**：

```text
① SWD 速度太快（杜邦线飞线时 1.8MHz 常扛不住）→ 降到 500kHz 或 100kHz
② 供电不稳（USB 线接触氧化）→ 拔插 USB
③ 没接 ST-Link 的 3.3V 电压参考线
④ 芯片被锁（读保护 RDP）→ 需要全片擦除或解锁
```

**实测有效的组合**：

```text
拔插 ST-Link USB + 板子 USB
接上 ST-Link 的 3.3V
Max Clock 降到 500 kHz
☑ Connect under Reset
```

### 7.6 ★ 兜底方案：BOOT0 救砖法

**如果以上全都不行**：

```text
① 板子上找 BOOT0 跳线帽
② BOOT0 从 0 拨到 1
③ 按复位键
④ 烧录
⑤ 成功后把 BOOT0 拨回 0
⑥ 再按一次复位键
```

**原理**：BOOT0=1 时芯片从 ST 内置 Bootloader 启动，**SWD 一定连得上**，这时烧录最稳。

---

## 第 8 章 烧录成功：那一刻的日志

### 8.1 成功日志

```text
Load "hexapod_robot\hexapod_robot.axf"
Erase Done.
Programming Done.
Verify OK.
Flash Load finished at 09:37:42
```

**这三个词全绿 = 烧录链路彻底通了。**

### 8.2 这一刻证明了什么

```text
✅ ST-Link 与 STM32 的 SWD 物理连通
✅ 芯片识别成功（ARM CoreSight SW-DP, IDCODE 0x2BA01477）
✅ Flash 算法加载成功（STM32F4xx_512.FLM）
✅ RAM for Algorithm 地址正确（0x20000000 / 0x1000）
✅ 擦除 / 写入 / 校验三步全过
✅ 编译产物有效（Code=4496, RO=448, RW=12, ZI=1796）
```

### 8.3 ST-Link 硬件信息（备查）

```text
设备名:   STM32 STLink
VID/PID:  0483:3748
硬件版本: HW V2
固件版本: V2J29S7
序列号:   430223020400524D425A3836
```

### 8.4 ★ 两个弹窗，永远不要点「确定」

**① H: 盘格式化提示**

```text
"You need to format the disk in drive H: before you can use it"
```

**点「取消」。永远不要点「格式化」。**

`H:` / `I:` 是 ST-Link 插上后挂出的虚拟存储/固件区，Windows 读不懂分区才提示格式化。**格式化可能清空 ST-Link 固件，直接变砖。**

**每次插 ST-Link 都可能弹，每次都点取消。**

**② ST-Link Upgrade 提示**

```text
"ST-LINK firmware should be upgraded?"
```

**点「No」。**

ST-Link Upgrade 是 ST-Link **自身固件**升级工具，不是 STM32 烧录工具。**克隆版 ST-Link 升级有变砖风险，而且升级对烧录没有任何帮助。**

**只有连不上、固件损坏、Keil 报版本不兼容时才考虑。**

---

## 第 9 章 烧录成功但 LED 不闪

### 9.1 症状

烧录三绿全过，PC 也在跑，但板子上看不到任何灯在闪。

### 9.2 ★ 第一步：确认程序到底跑没跑（PC 判定法）

```text
① Keil 里 Ctrl + F5          进入调试
② Debug → Run                全速运行（别用 F5，笔记本 F5 常被系统占用）
③ 数 3 秒
④ Debug → Stop               停住
⑤ 看左下 Registers 窗口的 R15
```

**本次实测寄存器值**：

```text
R15 (PC) = 0x08000DE8     ← 落在 Flash 代码区
R13 (SP) = 0x20000678     ← 栈指针在 RAM，正常
R14 (LR) = 0x08000243
R10      = 0x08001000
xPSR     = 0x21000000     ← bit24 (T位) = 1，Thumb 模式正常
```

**判读方法**：

| R15 值 | 含义 |
|---|---|
| `0x08000000` ~ `0x0800FFFF` | ✅ 程序在 Flash 里跑 |
| `0xFFFFFFFE` | ❌ 启动失败 |
| `0x00000000` | ❌ 没跑起来 |
| 每次 Stop 都一样且不是主循环 | ❌ 卡在死循环 |

**本次编译 Code=3656 字节（0xE48），PC 在 0x0DE8，正好在代码段末尾 → 程序正在 `while(1)` 里循环。**

**结论：工具链全通，问题不在程序。**

### 9.3 第二步：扫所有可能的 LED 引脚

**把常见 LED 引脚全部初始化 + 全部翻转**：

```c
/* USER CODE BEGIN 2 */
{
  GPIO_InitTypeDef g = {0};
  __HAL_RCC_GPIOB_CLK_ENABLE();
  __HAL_RCC_GPIOC_CLK_ENABLE();
  __HAL_RCC_GPIOD_CLK_ENABLE();
  __HAL_RCC_GPIOE_CLK_ENABLE();
  __HAL_RCC_GPIOF_CLK_ENABLE();
  g.Mode  = GPIO_MODE_OUTPUT_PP;
  g.Pull  = GPIO_NOPULL;
  g.Speed = GPIO_SPEED_FREQ_LOW;

  g.Pin = GPIO_PIN_0;                                            HAL_GPIO_Init(GPIOE, &g);
  g.Pin = GPIO_PIN_9  | GPIO_PIN_10;                             HAL_GPIO_Init(GPIOF, &g);
  g.Pin = GPIO_PIN_12 | GPIO_PIN_13 | GPIO_PIN_14 | GPIO_PIN_15; HAL_GPIO_Init(GPIOD, &g);
  g.Pin = GPIO_PIN_0  | GPIO_PIN_1;                              HAL_GPIO_Init(GPIOB, &g);
  g.Pin = GPIO_PIN_13 | GPIO_PIN_14 | GPIO_PIN_15;               HAL_GPIO_Init(GPIOC, &g);
}
/* USER CODE END 2 */

/* 主循环 */
while (1)
{
  HAL_GPIO_TogglePin(GPIOE, GPIO_PIN_0);
  HAL_GPIO_TogglePin(GPIOF, GPIO_PIN_9  | GPIO_PIN_10);
  HAL_GPIO_TogglePin(GPIOD, GPIO_PIN_12 | GPIO_PIN_13 | GPIO_PIN_14 | GPIO_PIN_15);
  HAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0  | GPIO_PIN_1);
  HAL_GPIO_TogglePin(GPIOC, GPIO_PIN_13 | GPIO_PIN_14 | GPIO_PIN_15);

  /* 软件延时，不用 HAL_Delay，排除 SysTick 依赖 */
  for (volatile uint32_t i = 0; i < 800000UL; i++) { }
}
```

**★ 为什么用软件延时而不是 `HAL_Delay()`**：

`HAL_Delay()` 依赖 SysTick 中断。如果时钟配置失败（比如 HSE 起振失败导致 PLL 没锁），SysTick 的时基不递增，`HAL_Delay()` 会**永远等下去**，程序卡死在那一行。

**软件 `for` 循环不依赖任何硬件，一定能跑完。**

### 9.4 结论：这块板子可能没有 GPIO 控制的用户灯

**「New-TFT」这块板子的设计目标是 TFT 屏显示**，板载 LED 很可能只有：
- 电源指示灯（上电常亮，不受程序控制）
- 充电指示灯

**这两颗都不接 GPIO。**

所以扫了 11 个引脚都没扫到，**不是接线错了，是板子就没有那颗灯**。

### 9.5 最硬的验证：外接一颗 LED

```text
LED 长脚（正极） → 板子 PE0 排针
LED 短脚（负极） → 1kΩ 电阻 → 板子 GND
```

**没有 1kΩ 就用 470Ω ~ 2.2kΩ 任意值。**

**这颗灯闪起来 = 工具链彻底过关。**

---

## 第 10 章 Watch 读寄存器：外设地址是怎么算出来的

### 10.1 为什么 Watch 里写 `GPIOE->ODR` 会失败

```text
Watch 1:  GPIOE->ODR  →  cannot be evaluated
```

**根因：`GPIOE` 是宏，不是变量。**

```c
#define GPIOE  ((GPIO_TypeDef *) GPIOE_BASE)
```

**预处理器在编译之前就把它替换成一串地址计算**。编译器生成的调试信息里**只有真正的变量**（有内存分配的），**没有宏**。

Keil 的 Watch 去符号表里找 `GPIOE`，找不到，报 `cannot be evaluated`。

**外设寄存器不是变量，是硬件上的固定地址。**

### 10.2 解决：用绝对地址

```text
*(unsigned int *)0x40021014
```

**必须先点 ■ Stop 停住再读，运行中读不到。**

### 10.3 ★ 这个地址怎么来的：两个数相加

**第一步：端口基址**

从头文件 `stm32f407xx.h` 里读原文：

```c
#define PERIPH_BASE         0x40000000UL
#define AHB1PERIPH_BASE     (PERIPH_BASE + 0x00020000UL)   /* = 0x40020000 */
#define GPIOE_BASE          (AHB1PERIPH_BASE + 0x1000UL)   /* = 0x40021000 */
```

**第二步：寄存器偏移**

```c
typedef struct
{
  __IO uint32_t MODER;    /* Address offset: 0x00 */
  __IO uint32_t OTYPER;   /* Address offset: 0x04 */
  __IO uint32_t OSPEEDR;  /* Address offset: 0x08 */
  __IO uint32_t PUPDR;    /* Address offset: 0x0C */
  __IO uint32_t IDR;      /* Address offset: 0x10 */
  __IO uint32_t ODR;      /* Address offset: 0x14 */   ← 就找这一行
  __IO uint32_t BSRR;     /* Address offset: 0x18 */
  __IO uint32_t LCKR;     /* Address offset: 0x1C */
  __IO uint32_t AFR[2];   /* Address offset: 0x20-0x24 */
} GPIO_TypeDef;
```

**第三步：相加**

```text
GPIOE->ODR = GPIOE_BASE + offsetof(GPIO_TypeDef, ODR)
           = 0x40021000 + 0x14
           = 0x40021014
```

### 10.4 STM32 的地址空间布局

```text
0x40000000  ┌────────────────────┐
            │ APB1 外设           │  TIM2/3/4、USART2、I2C1...
0x40020000  ├────────────────────┤
            │ AHB1 外设           │  GPIO、DMA、RCC...
            │  GPIOA  0x40020000  │
            │  GPIOB  0x40020400  │
            │  GPIOC  0x40020800  │
            │  GPIOD  0x40020C00  │
            │  GPIOE  0x40021000  │  ← PE0 在这里
            │  GPIOF  0x40021400  │
            └────────────────────┘
```

**每个 GPIO 口之间隔 `0x400`（1KB）**，正好放下 9 个 32 位寄存器还有富余。

**每个寄存器占 4 字节**，所以第一个 `0x00`、第二个 `0x04`、第六个 `0x14`。

### 10.5 六个口的 ODR 地址（背下来）

| 端口 | 基址 | ODR 地址 |
|---|---|---|
| GPIOA | `0x40020000` | `0x40020014` |
| GPIOB | `0x40020400` | `0x40020414` |
| GPIOC | `0x40020800` | `0x40020814` |
| GPIOD | `0x40020C00` | `0x40020C14` |
| **GPIOE** | `0x40021000` | **`0x40021014`** |
| GPIOF | `0x40021400` | `0x40021414` |

**规律：基址 + `0x14`。**

### 10.6 GPIO 全部 9 个寄存器速查

| 寄存器 | 偏移 | 作用 |
|---|---|---|
| `MODER` | `0x00` | 引脚模式（输入/输出/复用/模拟），每脚 2 bit |
| `OTYPER` | `0x04` | 输出类型（推挽/开漏），每脚 1 bit |
| `OSPEEDR` | `0x08` | 输出速度，每脚 2 bit |
| `PUPDR` | `0x0C` | 上下拉，每脚 2 bit |
| `IDR` | `0x10` | **输入数据**，每脚 1 bit |
| `ODR` | `0x14` | **输出数据**，每脚 1 bit |
| `BSRR` | `0x18` | 原子置位/复位（写 1 生效，不需要读改写） |
| `LCKR` | `0x1C` | 配置锁定 |
| `AFR[2]` | `0x20-0x24` | 复用功能选择，每脚 4 bit |

### 10.7 三个权威出处

| 出处 | 查什么 | 在哪 |
|---|---|---|
| **`stm32f407xx.h`** | 外设基址 + 寄存器偏移 | 工程里就有：`Drivers/CMSIS/Device/ST/STM32F4xx/Include/` |
| **RM0090 参考手册** | 每个寄存器每一位的含义 | ST 官网 |
| **DS8626 数据手册** | 引脚复用、电气参数 | ST 官网 |

**日常顺序：先翻头文件（快），头文件不够再翻 RM0090。**

**头文件里那行注释 `Address offset: 0x14` 就是最直接的证据，不用自己数。**

### 10.8 为什么这个能力比「灯亮不亮」重要

后面要接 PCA9685 写 I2C 寄存器、调舵机写定时器寄存器，**全是同一套路：基址 + 偏移**。

**地址算错一个字节，寄存器写进去也不起作用，而且不报错。** 这种 bug 查一天都查不出来。

---

## 第 11 章 全程速查表

### 11.1 工具链配置

| 项 | 值 |
|---|---|
| Keil 版本 | MDK-ARM Plus 5.41.0.0 |
| 编译器 | Arm Compiler for Embedded 6.22（AC6） |
| `uvprojx` 关键项 | `<uAC6>1</uAC6>` |
| CubeMX Toolchain | MDK-ARM V5 |
| 工程路径 | ``（不能有中文） |

### 11.2 烧录配置

| 项 | 值 |
|---|---|
| Device | `STM32F407VETx` |
| IROM1 | `0x08000000 - 0x0807FFFF`（512KB） |
| IRAM1 | `0x20000000 - 0x2001FFFF`（128KB） |
| Debugger | ST-Link Debugger |
| Port | SW |
| Max Clock | 1.800 MHz（稳的话）→ 500 kHz（飞线不稳） |
| **SW Device** | `ARM CoreSight SW-DP` / `IDCODE 0x2BA01477` |
| **Programming Algorithm** | `STM32F4xx 512kB Flash` / `STM32F4xx_512.FLM` |
| Algorithm Start / Size | `0x08000000` / `0x80000` |
| **RAM for Algorithm** | `0x20000000` / `0x1000` |
| Download Function | Erase Full Chip + Program + Verify + Reset and Run |
| 配置文件位置 | `.uvprojx`（结构）+ **`.uvoptx`（调试/算法）** |

### 11.3 接线

| ST-Link 右列 | 板子 SWD 排针 |
|---|---|
| SWCLK | SWCLK |
| SWDIO | SWDIO |
| GND | GND |
| 3.3V | 3.3V（推荐） |
| 5.0V | **不接** |

### 11.4 CH340（下一步串口用）

| CH340 | STM32 |
|---|---|
| TXD | PA3（USART2_RX） |
| RXD | PA2（USART2_TX） |
| GND | GND |
| VCC | **不接** |
| 跳线帽 | **必须 3.3V**（5V 会烧引脚） |

### 11.5 时钟树（目标配置）

```text
HSE 8MHz / PLLM 8 = 1MHz
× PLLN 336 = 336MHz
/ PLLP 2 = 168MHz
/ PLLQ 7 = 48MHz
HCLK = 168MHz
PCLK1 = 42MHz   (APB1 /4)
PCLK2 = 84MHz   (APB2 /2)
Flash Latency = 5
```

### 11.6 引脚分配（F407VE，LQFP100）

| 用途 | 引脚 |
|---|---|
| I2C1（PCA9685） | PB6 = SCL / PB7 = SDA |
| USART2（调试打印） | PA2 = TX / PA3 = RX |
| USART1（预留手柄） | PA9 / PA10 |
| SWD | PA13 = SWDIO / PA14 = SWCLK |
| ADC（电池检测） | PA0 |

### 11.7 外设地址速查

| 外设 | 基址 | 常用寄存器 |
|---|---|---|
| GPIOA | `0x40020000` | ODR = `0x40020014` |
| GPIOB | `0x40020400` | ODR = `0x40020414` |
| GPIOC | `0x40020800` | ODR = `0x40020814` |
| GPIOD | `0x40020C00` | ODR = `0x40020C14` |
| GPIOE | `0x40021000` | ODR = `0x40021014` |
| GPIOF | `0x40021400` | ODR = `0x40021414` |

---

## 第 12 章 如果重来一次，只做这 10 步

**跳过所有坑，两小时干完。**

```text
① 板子到手先看丝印：确认 STM32F407VE、找到 SWD 排针（带 SWDIO/SWCLK 字样）
   不是 USART1 那组 TX/RX/GND

② ST-Link 插 USB，Windows 设备管理器看到 "STM32 STLink" (0483:3748)
   弹 H: 格式化 → 点取消
   弹 firmware upgrade → 点 No

③ 接 4 根线：SWCLK / SWDIO / GND / 3.3V
   5.0V 不接，RST 不接，SWIM 不接

④ 板子 USB 供电，确认电源灯亮

⑤ CubeMX 建工程（第 3 章九步），Toolchain 选 MDK-ARM V5

⑥ 打开 Keil 工程，Options for Target → Target 标签 → ARM Compiler 选 armclang (AC6)

⑦ Options for Target → Debug 标签 → Use 选 ST-Link Debugger → Settings → Port=SW

⑧ Options for Target → Utilities 标签 → Use Target Driver 选 ST-Link Debugger
   → Settings → Flash Download → Add → STM32F4xx 512kB Flash
   → RAM for Algorithm 填 0x20000000 / 0x1000
   → 勾 Erase Full Chip / Program / Verify / Reset and Run

⑨ ★ Settings 弹窗点 OK → 回到 Options 主窗口再点 OK → Ctrl+S

⑩ 编译（F7）→ 烧录（F8）→ 看到 Erase Done / Programming Done / Verify OK

验证：Ctrl+F5 进调试 → Debug → Run → 停 → 看 R15 在 0x0800xxxx
     Watch 里加 *(unsigned int *)0x40021014 看 ODR 有没有翻转
```

---

## 附录 A：踩坑清单

| # | 坑 | 后果 | 记法 |
|---|---|---|---|
| 1 | 手改 `.ioc` | PLLN 被重置，HCLK 变 50MHz | **只在 CubeMX 界面点** |
| 2 | 只改 `Debug` 不改 `Utilities` | `Cannot Load Flash Programming Algorithm` | **两个标签都要配** |
| 3 | 只点 Settings 的 OK | 配置全丢，白配三次 | **两层都要点 OK + Ctrl+S** |
| 4 | RAM for Algorithm 填 `0x10000000` | `Cannot Write to RAM` | **必须 `0x20000000`** |
| 5 | 算法列表加了两条（含 `0x20000000`） | `Cannot Write to RAM` | **只留 `0x08000000` 那条** |
| 6 | 把 USART1 排针当 SWD | `Cannot enter Debug Mode` | **认 SWDIO/SWCLK 字样** |
| 7 | H: 盘点了格式化 | ST-Link 可能变砖 | **永远点取消** |
| 8 | 点了 ST-Link firmware upgrade | 克隆版有变砖风险 | **永远点 No** |
| 9 | 以为配置在 `uvprojx` 里 | 查半天以为没保存 | **Keil5 在 `.uvoptx` 里** |
| 10 | Watch 里写 `GPIOE->ODR` | `cannot be evaluated` | **用 `*(unsigned int*)0x40021014`** |
| 11 | 用 `HAL_Delay()` 做闪烁 | 时钟错时死等，灯不闪 | **先用软件 for 循环** |
| 12 | 以为板上一定有用户 LED | 扫 11 脚都没找到 | **先确认板子设计，不行就外接** |

---

## 附录 B：本文档数据来源

所有数字的真实来源：

| 数据 | 来源 |
|---|---|
| 编译尺寸 Code=4496 / RO=448 / RW=12 / ZI=1796 | Keil Build Output 实测 |
| axf 143KB / hex 14KB | `ls -l` 实测 |
| 烧录成功时间 09:37:42 | flash.log / Build Output |
| IDCODE 0x2BA01477 | Cortex-M Target Driver Setup 截图 |
| ST-Link SN 430223020400524D425A3836 | 同上 |
| 寄存器 R15=0x08000DE8 等 | Keil Registers 窗口截图 |
| GPIOE_BASE / ODR 偏移 | `stm32f407xx.h` 原文 |
| 各错误报错文本 | Keil Build Output 原文粘贴 |

**没有一条是凭记忆复述的。**
