# 00 · 源文件职责表

> **一句话**
> **工程里 11 个 `.c` 分成四类：CubeMX 生成的 4 个、自己写的 2 个（其中 `jy61p_stub.c` 只是个 17 行空壳）、从 six_robot 移植的 5 个。**
> 这篇告诉你每个文件干什么、能不能改、改了会怎样。

> **什么时候翻开**
> - Keil 的 Project 窗口看着一堆文件不知道哪个是哪个
> - 想改某个行为，但不知道改哪个文件
> - CubeMX 重新 Generate 之后，不确定哪些文件被覆盖了

---

## 0. 全景图：一次步态循环，代码是怎么流的

```
┌──────────────────────────────────────────────────────────────┐
│ main.c                                                       │
│   main() → SystemClock_Config() → MX_GPIO/I2C1/USART2_Init() │
│          ↓                                                   │
│   ★ 现在停在这里：扫角自检 + while(1) 翻转 LED                  │
│   待接：gait_init(gait_list) / leg_gait(...)                  │
└───────────────────────────┬──────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ leg_gait.c —— 步态层                                          │
│   leg_gait() 每帧：算相位 → GaitTraj(轨迹) → GaitPose(姿态)     │
│                              ↓                               │
│                    算出 18 个关节角度                          │
└───────────────────────────┬──────────────────────────────────┘
                            │ 需要「脚落在这个坐标，关节该多少度」
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ leg_angle.c —— 逆运动学                                       │
│   Leg_IK() 三段腿解析解 → alpha / beta / gamma                 │
│   Body_To_Leg() 身体坐标 → 腿坐标                              │
└───────────────────────────┬──────────────────────────────────┘
                            │ 18 个角度（度）
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ leg_pca.c —— 驱动层                                           │
│   Servo_SyncDeg(list, 18, 110ms)                             │
│     → 角度转 tick(184~430) → 软件分步插值 → I2C 写 2 块 PCA9685 │
└───────────────────────────┬──────────────────────────────────┘
                            │ I2C (PB6/PB7)
                            ▼
                    2 × PCA9685 → 18 × MG996R

旁路（当前不参与主流程）：
  PID.c       转向闭环（需要 Yaw 反馈 → 现在恒 0 → 输出恒 0）
  balance.c   姿态补偿（需要 Pitch/Roll → 现在恒 0 → 不做旋转）
  odom.c      里程计（只累加，没人读）
  jy61p_stub.c 给上面三个提供 Yaw/Pitch/Roll 的「假值 0」
```

---

## 1. 四类分组

| 类 | 文件 | 数量 | 谁负责 | 能不能改 |
|---|---|---|---|---|
| **① CubeMX 生成** | `main.c`、`stm32f4xx_it.c`、`stm32f4xx_hal_msp.c`、`system_stm32f4xx.c` | 4 | CubeMX | ⚠️ 只能在 `USER CODE` 区改 |
| **② 自己写的驱动** | `leg_pca.c`、`jy61p_stub.c` | 2 | 你 | ✅ 随便改 |
| **③ six_robot 移植** | `leg_gait.c`、`leg_angle.c`、`PID.c`、`balance.c`、`odom.c` | 5 | 原作者 | ✅ 能改，但要懂原理 |
| **④ 库** | `stm32f4xx_hal_*.c`（17 个）、`startup_stm32f407xx.s` | 18 | ST | ❌ 别碰 |

**为什么这样分很重要：CubeMX 重新 Generate Code 时，只保留 `USER CODE BEGIN/END` 之间的内容，其余全删重写。**

---

## 2. 逐个文件

### ① CubeMX 生成（4 个）

#### `main.c` —— 502 行

**这是唯一有手写内容的部分，也是你现在唯一要动的地方。**

```c
// 第 65~132 行：手写的 PCA9685 驱动（static，只在 main.c 内可见）
static void PCA_Write(uint8_t reg, uint8_t val);
static void PCA_Init(void);              // 五步初始化，含 0xA0 清 RESTART
static void PCA_SetAngle(uint8_t ch, uint8_t deg);
static uint8_t PCA_Read(uint8_t reg, HAL_StatusTypeDef *st);
static void UART_Printf_Byte(const char *label, uint8_t v);   // 打印 0xNN

// 第 168~296 行：第 ⑤ 关的扫角自检
//   串口打招呼 → 初始化 GPIO → 写 PCA → 读回验证 →
//   阶段 1: ±60° (30/90/150 ×2 轮)
//   阶段 2: 全程 (0/90/180 ×2 轮) → 回中位

// 第 300~320 行：while(1)
//   翻转 LED + 串口吐 "tick" + 软件延时
```

> **这里有重复代码**
> **`main.c` 第 65~132 行有一份 PCA 驱动，`leg_pca.c` 里是完整版（339 行）。**
> 因为 `main.c` 里的是 `static`，链接时不会和 `leg_pca.c` 冲突，所以能编译过。
> **接上步态之后，这段就该删掉** —— 留着会让人分不清哪份是真正在跑的。

**待办三处：**

```c
/* USER CODE BEGIN PV */
static GaitServo gait_list[SERVO_NUM];   // ★ SERVO_NUM = 18，不是 9

/* USER CODE BEGIN 2 */
gait_init(gait_list);

/* while(1) 里 */
static float vx = 0, vy = 0, omega = 0;
leg_gait(gait_list, &vx, &vy, &omega, &mode);
```

---

#### `stm32f4xx_it.c` —— 203 行

**中断服务函数表。** `NMI_Handler`、`HardFault_Handler`、`SysTick_Handler`、`USART2_IRQHandler` 等。

**目前几乎全是空的：**

```c
void SysTick_Handler(void) { HAL_IncTick(); }        // HAL 的时基
void USART2_IRQHandler(void) { /* 空 */ }             // 串口收中断没用上
void HardFault_Handler(void) { while (1) {} }        // 死在这里说明跑飞了
```

**不能改整体结构**，要加逻辑写在 `USER CODE BEGIN` 区。

---

#### `stm32f4xx_hal_msp.c` —— 225 行

**MSP = MCU Support Package，负责底层引脚和时钟。**

**你的引脚全在这里配的：**

```c
HAL_I2C_MspInit()   → 开 GPIOB 时钟
                    → PB6 = SCL, PB7 = SDA（复用开漏 + 上拉）
                    → 开 I2C1 时钟 + 中断

HAL_UART_MspInit()  → PA2 = USART2_TX, PA3 = USART2_RX（复用推挽）
                    → 开 USART2 时钟
```

> **我记得的教训**
> **I2C 一开始接在 PD6/PD7 上扫不到设备，改到 PB6/PB7 才 `FOUND 040`。**
> 如果哪天 I2C 又扫不到，第一个看的就是这个文件的 `PB6/PB7` 有没有被 CubeMX 改回去。

---

#### `system_stm32f4xx.c` —— 747 行

**CMSIS 提供的系统时钟初始化。** `SystemInit()` 在进 `main()` 之前由启动文件调用。

**一行都不用改。** 时钟是靠 `SystemClock_Config()`（在 `main.c`）配的，不在这里。

---

### ② 自己写的驱动（2 个）

#### `leg_pca.c` —— 339 行 ⭐ 这是你写的核心

**作用：把「18 个关节角度」变成「2 块 PCA9685 上的 18 路 PWM」。**

**替换的是 `six_robot/User/leg.c`（只有 75 行，走 UART5 发给总线舵机板）。**

**核心差异（写在这个文件的头注释里）：**

```
原版   Servo_MoveDeg(id, deg, ms) → 拼 "#000P1500T0800!" 发串口
       舵机板「自己」在 ms 内做梯形速度规划

本版   PCA9685 没有"过渡时间"这种寄存器，只有"这条通道现在输出多少 tick"
       所以 ms 必须由软件分步插值实现
       否则 18 个舵机会同时「啪」地跳到目标 → 电流冲击 + 齿面冲击
```

**函数一览：**

| 函数 | 干什么 |
|---|---|
| `PCA_WriteReg` | 写一个 8 位寄存器 |
| `PCA_InitOne(addr)` | 初始化一块板（五步 + `0xA0` 清 RESTART） |
| `Servo_DegToTick(deg)` | 角度 → tick，`184 + deg*(430-184)/180` |
| `Servo_SetTickNow(id, tick)` | 立即写一路 |
| `Servo_SetDegNow(id, deg)` | 立即写一路（角度） |
| `Servo_Init()` | 初始化两块板 0x40 / 0x41 |
| `Servo_AllCenter()` | 18 路全回 90° |
| **`Servo_SyncDeg(list, n, ms)`** | **★ 上层唯一入口：18 路一起插值走** |
| `Servo_MoveDeg(id, deg, ms)` | 单路插值（调试用） |

**改这里会怎样：**
- 改 `Servo_DegToTick` 的 184/430 → 改所有舵机的行程范围（**改大就烧舵机**）
- 改插值步长 → 改步态平滑度和帧时间

---

#### `jy61p_stub.c` —— 17 行

**作用：给 `PID.c` 和 `balance.c` 提供 `Yaw` / `vYaw` / `Pitch` / `Roll` 四个全局变量，全部置 0。**

```c
volatile float Yaw = 0.0f, vYaw = 0.0f, Pitch = 0.0f, Roll = 0.0f;
void JY61P_Stub_Init(void) { 全部清零 }
```

**为什么需要它：** `six_robot` 原版要接 JY61P 陀螺仪（走 I2C），你手上没有这个模块。如果不提供这四个符号，链接会报 `undefined reference to Yaw`。

**置 0 为什么安全：**

```
Yaw = 0
  → PID.target - Yaw = 0 - 0 = 0
  → error 恒 0 → PID 输出恒 0 → 等价开环（不纠偏，但也不乱动）

Pitch = Roll = 0
  → Level_Rotate() 拿 0 做旋转 = 恒等变换
  → 不做姿态补偿（但也不会把坐标算歪）
```

**以后接了真陀螺仪，把这个文件从工程里移除、加上 `JY61P.c` 就行。**

---

### ③ six_robot 移植（5 个）

#### `leg_gait.c` —— 351 行 ⭐ 步态层

**作用：三角步态。决定「什么时候抬哪条腿、抬多高、往前挪多少」。**

**里面最关键的是这张表：**

```c
static const GaitLeg leg_cfg[6] = {
    { &LEG1, { 1,  2,  3},   18.0f,  18.0f,  LEFT_LEG , 0 },/* 前左 A 组 */
    { &LEG2, { 4,  5,  6},    0.0f,  25.5f,  LEFT_LEG , 1 },/* 中左 B 组 */
    { &LEG3, { 7,  8,  9},  -18.0f,  18.0f,  LEFT_LEG , 0 },/* 后左 A 组 */
    { &LEG4, {10, 11, 12},   18.0f, -18.0f,  RIGHT_LEG, 1 },/* 前右 B 组 */
    { &LEG5, {13, 14, 15},    0.0f, -25.5f,  RIGHT_LEG, 0 },/* 中右 A 组 */
    { &LEG6, {16, 17, 18},  -18.0f, -18.0f,  RIGHT_LEG, 1 } /* 后右 B 组 */
};
```

**四列分别是：舵机编号 → 安装偏移 `(x,y)` → 左右 → 相位组。**

**A 组和 B 组交替着地，这就是三角步态。** 前左 / 后左 / 中右 一组，另外三条一组。

> **这 6 组数字必须按你的机体重测**
> `18.0f / 25.5f / -18.0f` 是**作者那台机器的**腿部安装位置。你的结构件如果腿长或安装点不同，这组数错了 → 走起来腿互相打架。
> 而且这是「站立时的中立位置」，也是腿摆动的基准。

**函数：**

| 函数 | 干什么 |
|---|---|
| `GaitTraj(s, *d, *Z)` | 单腿足端轨迹：支撑相匀速、摆动相椭圆弧 |
| `GaitSend(...)` | 把 18 个角度一起发出去（走 `Servo_SyncDeg`） |
| `YawPid(...)` | 航向闭环（现在因为 Yaw 恒 0 输出恒 0） |
| `GaitPose(list, base, ...)` | 一次算 3 条腿；`base=0` 前三条，`base=9` 后三条 |
| **`gait_init(list)`** | 初始化，18 路回中位 |
| **`leg_gait(list, &vx, &vy, &omega, &mode)`** | **主循环每帧调一次** |

> **一个坑**
> `GaitPose(list, base, ...)` 内部**只写 `list[base..base+8]`**。所以第二组必须传 `list + 9`。
> 对应地，`gait_list` 数组**必须声明 18 个元素**，声明成 9 个就是越界写 RAM，症状是「跑到第 N 帧莫名复位」。

---

#### `leg_angle.c` —— 240 行 ⭐ 逆运动学

**作用：给一个脚的目标坐标 `(x, y, z)`，算出三个关节该转多少度。**

**三段腿：**

```
髋 coxa  → 股 femur → 胫 tibia → 脚尖
  水平摆      抬落        伸展
```

**这里同时定义了 `LEG1`~`LEG6`（`LegMount` 结构体），`leg_gait.c` 靠 `extern` 引用它们：**

```c
extern LegMount LEG1, LEG2, LEG3, LEG4, LEG5, LEG6;
```

> **这是「编译能过」的关键依赖**
> 只拷 `leg_gait.c` 不拷 `leg_angle.c` → 链接报 `undefined reference to LEG1`。
> **`extern` 符号不进 include 图，这是当年踩过的坑。**

**函数：**

| 函数 | 干什么 |
|---|---|
| `LEG_Init()` | 按腿长初始化 6 条腿的参数 |
| `rad_to_deg` / `deg_to_rad` | 角度换算 |
| **`Leg_IK(...)`** | **三段腿解析逆运动学（核心算法）** |
| `Body_To_Leg(...)` | 身体平移/旋转时，身体坐标 → 腿坐标 |
| `Leg_Solve(...)` | 打包调用上两个 |

---

#### `PID.c` —— 54 行

**作用：转向闭环。让机器人保持一个目标航向角。**

```c
PID Zhuanwan_PID;      // 全局：转向环

void PID_Init(void) {
    Kp = 0.1;  Ki = 0.005;  Kd = 0.066;
}

float AnglePID_Realise(PID *pid, float Actual_val, float gyro) {
    pid->Error = Actual_val - pid->Target_Val;
    while (pid->Error >  180.0f) pid->Error -= 360.0f;   // 归一化到 ±180
    ...
}
```

**那个 `while` 归一化很重要：** 目标 179°、当前 -179°，直接相减得 358°（会往反方向转一圈）。归一化后得 -2°，走最近的路。

**当前状态：`Yaw` 恒 0 → 误差恒 0 → 输出恒 0。** 等于没在跑，但也不会捣乱。

---

#### `balance.c` —— 98 行

**作用：身体姿态补偿。根据俯仰/横滚角，把落脚点坐标反向旋转，让机身保持水平。**

```c
void Level_Rotate(float *X, float *Y, float *Z) {
    // 绕 Y 轴转 alpha（俯仰）
    // 再绕 X 轴转 beta（横滚）
}
void Level_Update(void) {
    // 从 Pitch/Roll 算出 alpha/beta，带积分项
}
void Level_Reset(void);
```

**这是「上坡时自动把腿调长、下坡调短」那套逻辑的基础。**

**当前状态：`Pitch=Roll=0` → `Level_Rotate` 是恒等变换 → 不做补偿。**

---

#### `odom.c` —— 70 行

**作用：里程计。累加走过的位移，给上位机做 SLAM / 导航用。**

```c
volatile float odom_ds = 0.0f;   // 带符号：前进正、后退负

void Odom_Add(float ds) {
    uint32_t pm = __get_PRIMASK();
    __disable_irq();          // ★ 临界区
    odom_ds += ds;
    __set_PRIMASK(pm);
}
```

**为什么必须关中断：** `odom_ds += ds` 编译出来是「读 → 加 → 写回」三条指令。如果发送任务在中间把它清零，写回时会把已经过期的旧值又写回去，那段位移就被重复计算了。

**当前状态：只累加，没人读。** 不做导航的话这个文件可以先不管。

---

## 3. 建议的 Keil 分组

**现在 11 个文件全堆在 `Application/User/Core` 一个组里，混着 CubeMX 的和你自己的。**

**建议分成这样（4 个业务组 + 3 个库组）：**

```
hexapod_robot
├── Application/MDK-ARM              启动文件
│   └── startup_stm32f407xx.s
│
├── Application/User/Core            ← ① CubeMX 管，Generate 会重写
│   ├── main.c
│   ├── stm32f4xx_it.c
│   └── stm32f4xx_hal_msp.c
│
├── App/Gait                         ← ③ 移植：步态与运动学
│   ├── leg_gait.c
│   ├── leg_angle.c
│   └── PID.c
│
├── App/Driver                       ← ② 自写：硬件驱动
│   ├── leg_pca.c
│   └── jy61p_stub.c
│
├── App/Attitude                     ← ③ 移植：姿态与里程
│   ├── balance.c
│   └── odom.c
│
├── Drivers/STM32F4xx_HAL_Driver     ← ④ 库，17 个
├── Drivers/CMSIS                    ← ④ system_stm32f4xx.c
└── ::CMSIS
```

### 3.1 为什么这么分

**最重要的一条：CubeMX 重新 Generate Code 时，只认 `Application/User/Core`。**

```
CubeMX 生成的分组 → Generate 时会被重写（你加的组可能被删、文件被塞回去）
自己新建的分组     → 不受影响
```

所以**把你自己的文件挪出 `Application/User/Core`，是防止被 CubeMX 打乱的唯一办法。**

### 3.2 在 Keil 里怎么点

```
① 右键工程名 hexapod_robot → Manage Project Items...
② 左侧 Groups 列 → 点 New (Insert) → 输入 App/Gait → 回车
③ 选中 App/Gait → 右侧 Files 列 → Add Files... 
   → 到 Core/Src 里选 leg_gait.c、leg_angle.c、PID.c → Add → Close
④ 回到 Application/User/Core → 选中刚加的那三个 → 点 Delete
   ★ Delete 只是从分组里移除，不删磁盘文件
⑤ 重复 ②~④ 建 App/Driver、App/Attitude
⑥ OK → Ctrl+S 保存工程
```

> **三个必须知道的事**
> **① 分组只是显示用的虚拟文件夹，不改磁盘路径。** 文件还在 `Core/Src` 里，一个都没动。
> **② 分组不影响编译。** Keil 编译的是所有分组里的文件总和，放哪组都编。
> **③ `Delete` 按钮只是从分组移除，不删磁盘。** 但删错了要重新 Add 回来。

---

## 4. 当前工程的两个问题

### 问题 A：磁盘上的工程只挂了 5 个文件

**2026-11-21 09:43 的截图里 Keil 显示 11 个 `.c`，但磁盘上的 `.uvprojx` 只有 5 个业务文件：**

```
有：main.c / stm32f4xx_it.c / stm32f4xx_hal_msp.c / leg_pca.c / leg_gait.c
缺：leg_angle.c / PID.c / balance.c / odom.c / jy61p_stub.c
```

**说明那 5 个是在 Keil 内存里加的，还没保存到磁盘。**

> **现在就要做**
> **在 Keil 里按 `Ctrl+S` 保存工程。**
> 不保存的话，一旦 Keil 崩溃或被关掉不保存，这 5 个文件就从工程里消失了 —— 表现是「编译报一堆 undefined reference」，而你明明记得加过。

**验证方法（保存后）：**

```bash
grep -o "<FileName>[a-zA-Z0-9_]*\.c</FileName>" \
  /d/project/hexapod_robot/MDK-ARM/hexapod_robot.uvprojx | wc -l
# 应该是 22~23（17 个 HAL + 5 个业务 + system）
```

### 问题 B：`main.c` 里有一份重复的 PCA 驱动

**`main.c` 第 65~132 行是第 ⑤ 关扫角时手写的驱动，`leg_pca.c` 里是完整版。**

两份都存在，`static` 保护着不冲突，但**接上步态之后应该删掉 main.c 那份**，否则以后调试时分不清哪份在跑。

---

## 5. 速查：我想改 X，该改哪个文件

| 想改什么 | 改哪个 |
|---|---|
| 步态相位/抬腿高度/步幅 | `leg_gait.c` 的 `GaitTraj` 和 `leg_cfg[]` |
| 六条腿朝哪边、装在哪 | `leg_gait.c` 的 `leg_cfg[]` 偏移列 |
| 腿长（股/胫/髋尺寸） | `leg_angle.c` 的几何常数 |
| 舵机行程范围（角度→脉宽） | `leg_pca.c` 的 `Servo_DegToTick`（184/430） |
| I2C 地址（0x40/0x41） | `leg_pca.c` 的 `PCA1_ADDR`/`PCA2_ADDR` |
| 插值速度（走多快） | `leg_gait.c` 的 `GAIT_T_FRAME` |
| 转向 Kp/Ki/Kd | `PID.c` 的 `PID_Init` |
| 姿态补偿强度 | `balance.c` 的 `Level_Update` |
| I2C 引脚（PB6/PB7） | `stm32f4xx_hal_msp.c`（CubeMX 生成，改 `.ioc`） |
| 串口波特率 | `.ioc` → 重新 Generate |
| 主循环调用顺序 | `main.c` 的 `USER CODE` 区 |

---

## 6. 依赖关系（改一个会不会崩一片）

```
main.c
  ├─→ leg_pca.c        （Servo_Init / Servo_SyncDeg）
  └─→ leg_gait.c       （gait_init / leg_gait）
        ├─→ leg_pca.c      发 18 路角度
        ├─→ leg_angle.c    Leg_IK 算角度 + LEG1~LEG6 定义
        ├─→ PID.c          YawPid
        ├─→ balance.c      Level_Rotate 姿态补偿
        └─→ odom.c         Odom_Add 里程

PID.c / balance.c 都需要 Yaw / Pitch / Roll
  └─→ jy61p_stub.c   （提供这 4 个全局，全 0）
```

**关键：`leg_gait.c` 依赖其他 6 个文件全部存在。少任何一个都会链接失败。**

---

## 7. 相关文档

- 01-项目历程与决策记录 —— 为什么选 six_robot、为什么换驱动层
- [05_1-供电与分电-18舵机电源方案](/projects/hexapod/step-7) —— 18 个舵机的电源怎么接
- [06-STM32移植](/projects/hexapod/ref-06) —— 移植过程的完整记录
- [05-逆运动学-leg_IK](/projects/hexapod/ref-05) —— `leg_angle.c` 的算法推导
- `代码\leg_pca_port\README.md` —— `leg_pca.c` 的接口说明和接入片段

## 8. 参考资料

| 内容 | 位置 |
|---|---|
| six_robot 原版 `leg.c`（75 行） | `leg.c` |
| six_robot 原版全部业务代码 | `` |
| 你的工程源码 | `Core\Src\` |
| 编译日志 | `MDK-ARM\build_gait.log` |

---

> **一句话收尾**
> **CubeMX 管那 4 个，你管 `leg_pca.c` 和 `jy61p_stub.c`，原作者管那 5 个。改之前先确认自己在改谁的地盘。**
