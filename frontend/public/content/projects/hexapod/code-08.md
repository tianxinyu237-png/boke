# 六足步态模块（six_robot → 你的工程）

**状态：已进你的 Keil 工程并编译通过 —— `0 Error(s), 0 Warning(s)`，Code=13364 / RO=528 / RW=12 / ZI=1796**

来源：`luozhenyefly-wq/six_robot`（MIT）。
选它的理由：**STM32F407VET6 同款芯片 + HSI 16M→168MHz 同款时钟 + USART2 PA2/PA3 同款引脚**，
板级配置和你的工程一模一样，不像 `mojooz2/hexapod-robot`（F429ZI，IK 里硬编码 `-5°`/`-60°` 装配偏角）。

---

## 1. 已经放进你工程的文件

### Core/Inc

| 文件 | 作用 | 改动 |
|---|---|---|
| `leg_gait.h` | 步态宏 + `GaitServo`/`GaitLeg` + 函数声明 | **加了 `osDelay` 兼容**（裸机 → `HAL_Delay`） |
| `leg_angle.h` | `LegMount`/`LegAngle`/`Leg_IK`/`Leg_Solve` | **删了 `#include "tim.h"` 和 `"gpio.h"`**（`leg_angle.c` 里根本没用 TIM/GPIO） |
| `PID.h` | 增量式 PID | 原样 |
| `balance.h` | `Level_Rotate()` / `Level_Update()` | 原样 |
| `odom.h` | 里程计 | 原样 |
| `jy61p_stub.h` | 姿态传感器占位 | **新建** |
| `leg_pca.h` | PCA9685 驱动 | 之前已放 |

### Core/Src

| 文件 | 作用 | 备注 |
|---|---|---|
| `leg_gait.c` | 三角步态核心 | 已改三处（见 §3） |
| `leg_angle.c` | **IK + `LEG1~LEG6` 几何参数** | 原样 |
| `PID.c` | PID，定义 `Zhuanwan_PID` | `pid.h` → `PID.h` 大小写统一 |
| `balance.c` | 姿态补偿 | 原样 |
| `odom.c` | 里程计 | 原样 |
| `jy61p_stub.c` | `Yaw/vYaw/Pitch/Roll = 0` | **新建** |
| `leg_pca.c` | PCA9685 驱动 + 插值 | 之前已放 |

**`hexapod_robot.uvprojx` 已改**：新加 5 个 `.c`（`leg_angle.c` `PID.c` `balance.c` `odom.c` `jy61p_stub.c`）。
备份：`MDK-ARM/hexapod_robot.uvprojx.bak_before_gait_modules`。

---

## 2. 为什么需要 `jy61p_stub`

原工程依赖 JY61P（UART4 姿态传感器）提供四个全局量：

| 变量 | 谁用 | 影响 |
|---|---|---|
| `Yaw` | `leg_gait.c` 的 `YawPid()` + 闭环停步判断 | 航向闭环 |
| `vYaw` | 同上 | 航向角速度 |
| `Pitch` / `Roll` | `balance.c` 的 `Level_Update()` | 俯仰/横滚补偿 |

**你没有这个传感器，所以全给 0。已验证这是安全降级：**

- `Yaw = 0` 且 `gait_yaw_target = 0`（默认值）→ `YawPid()` 里 `Target_Val=0`、`error = 0 - 0 = 0` → **输出恒 0**，等价开环
- `Pitch = Roll = 0` → `Level_Rotate()` 是**恒等变换**，不做姿态补偿

以后接上传感器，删掉 stub、换真 `JY61P.c` 即可。

---

## 3. `leg_gait.c` 改了三处

### 3.1 `GaitSend()` —— 串口字符串 → 结构体数组

```c
// 原版
len += sprintf(&GaitBuf[len], "#%03uP%04uT%04u!", id, pwm, ms);
Servo_SendCmd(GaitBuf);

// 新版
Servo_SyncDeg(ids, degs, k, ms);
```

### 3.2 ★ 主循环：两批发送 → 一批（唯一动业务逻辑的地方）

```c
// 原版
GaitPose(list, 0, s, *mode);
GaitSend(list, 9, GAIT_T_FRAME-15);
osDelay(20);                    // ← 给总线舵机串口缓冲区分压
GaitPose(list, 3, s, *mode);    // ← 又覆盖 list[0..8]
GaitSend(list, 9, GAIT_T_FRAME-15);

// 新版
GaitPose(list,     0, s, *mode);   // 腿 0/2/4 → list[0..8]
GaitPose(list + 9, 3, s, *mode);   // 腿 1/3/5 → list[9..17]
GaitSend(list, 18, GAIT_T_FRAME - GAIT_FRAME_GAP);
```

**三个理由**：
1. PCA9685 一次 I2C 写一路，9 路约 1ms（400k）/ 4ms（100k），不需要分压间隔
2. 分批意味着两组腿**相差 20ms 起跳**，三角步态相位肉眼可见地歪
3. `GaitPose(list, base, ...)` 内部**总是写 `list[0..8]`**，所以第二组必须传 `list + 9`

### 3.3 `osDelay(GAIT_DWELL)` → `osDelay(GAIT_FRAME_GAP)`

```
原版：24(串口两次) + 20(批间隔) + 86(dwell) = 130ms ≈ 125ms 帧
新版：110(插值) + 15(让出) = 125ms
```

**那个 86ms 是扣掉串口耗时算出来的。插值接管耗时后必须换回 15ms**，否则一帧变 196ms，步态慢 1.6 倍。

---

## 4. ★ `list` 必须是 18 个元素

**`leg_gait()` 会写 `list[0..17]`。** 在 `main.c` 里：

```c
static GaitServo gait_list[SERVO_NUM];      /* SERVO_NUM = 18 */
```

**写成 `list[9]` 会在 `leg_gait()` 里越界写**，RAM 里随机踩别的变量，症状是"跑到第 N 帧莫名其妙复位"。

`gait_init()` 只用 `list[0..8]`（分批归位），但同一个数组要能装 18 个。

---

## 5. 接入 main.c（还没接，需要你加）

现在 `main.c` 里**没有** `gait_init()` / `leg_gait()` 的调用。
编译能过，但步态不会跑。加这几行：

```c
#include "leg_pca.h"
#include "leg_gait.h"

static GaitServo gait_list[SERVO_NUM];

int main(void)
{
    HAL_Init();
    SystemClock_Config();
    MX_GPIO_Init();
    MX_I2C1_Init();
    MX_USART2_UART_Init();

    Servo_Init();           /* 两块 PCA9685 → 50Hz + 清 RESTART */
    Servo_AllCenter();      /* ★ 18 路先全部 90° */
    HAL_Delay(500);         /* 让舵机到位，肉眼确认 */

    JY61P_Stub_Init();

    volatile uint8_t mode      = STAND;
    volatile uint8_t want_mode = STAND;

    gait_init(gait_list, &want_mode);   /* 六腿归中位，600ms/批 */
    HAL_Delay(500);
    mode = STAND;

    while (1)
    {
        leg_gait(gait_list, &mode, &want_mode);   /* 内部阻塞 125ms/帧 */
    }
}
```

**然后改这两个全局量就能走：**

```c
gait_v    = 8.0f;    /* 前进步幅 cm，负 = 后退 */
gait_turn = 0.0f;    /* 转弯步幅 cm，正 = 右转 */
```

---

## 6. ★ 上机前必须做的三件事

| 步 | 做什么 | 为什么 |
|---|---|---|
| **1** | `Servo_AllCenter()` 后**悬空上电** | 18 个同时往 90° 拉，放地上会砸地崩 PLA 件 |
| **2** | 逐条腿验 `Leg_Solve()` 输出 | `leg_angle.c` 里 `LEG1~LEG6` 是**作者那台**的（L1=4.3 / L2=7.4 / L3=12.3 cm），和你的打印件不一致 |
| **3** | `leg_cfg[]` 的 X0/Y0 重测 | 原作者是 ±18 / 0 / ±25.5，按你的机体重新量 |

**第 2、3 步不做，跑起来腿是歪的或者直接撞限位被钳死在 184/430 tick。**

---

## 7. 接线（第二块 PCA9685）

第一块已接好（0x40）。第二块改地址：

```
PCA 板 A0~A5 六个焊盘，默认全拉低 = 0x40
第二块：A0 焊到 VCC → 0x41
```

```
STM32 PB6(SCL) ──┬── PCA#1 SCL
                 └── PCA#2 SCL
STM32 PB7(SDA) ──┬── PCA#1 SDA
                 └── PCA#2 SDA
GND ────────────── 两块板必须共地
```

**电源**：两块 `V+` 都接舵机电源正极。18 个 MG996R 堵转合计约 25A，
`5V 2A` 只能测单舵机，**装整机必须换 30A**。

---

## 8. 上机顺序（别跳步）

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | 只接 PCA9685，**不接舵机** | I2C 扫到 0x40 + 0x41 |
| 2 | 接 **1 个**舵机到 PCA#1 ch0 | `Servo_AllCenter()` 后停在 90° |
| 3 | 接 **3 个**（PCA#1 ch0-2 + PCA#2 ch0） | 三个都到 90° → 双板寻址对 |
| 4 | 接满 18 个，**机器举空中** | 18 个同时到 90°，没有「啪」声 |
| 5 | 放地上，跑 `STAND` | 六脚着地，不下沉 |
| 6 | 跑 `MOVE`，`gait_v = 5` | 腿按 A/B 组交替，不打架 |

---

## 9. 已知未验证

| 项 | 状态 |
|---|---|
| 编译 | ✅ **0 Error 0 Warning，Code=13364** |
| 双板寻址 0x40/0x41 | ⚠️ 代码写了，**没上真板** |
| `SERVO_STEP_MS = 10ms` | ⚠️ 估的，抖就调 5 |
| I2C 速度 | ⚠️ 100kHz 下写 18 路约 8ms/帧，占 7%。嫌慢改 `ClockSpeed = 400000` |
| **`LEG1~LEG6` 几何** | ❌ **必须按你的机体重测**（`leg_angle.c` 第 12~62 行） |
| **`leg_cfg[]` 站立位** | ❌ 必须重测（`leg_gait.c` 第 28~33 行） |
| 姿态补偿 / 航向闭环 | ⚠️ stub 成 0，等价不做 |

---

## 10. 出问题先看这五条

**① 编译过但舵机不动**
→ `main.c` 还没调 `Servo_Init()` / `Servo_AllCenter()`。

**② 一上电就复位**
→ `gait_list` 声明成 9 个了，`leg_gait()` 越界写。改成 `SERVO_NUM`。

**③ 腿在抖 / 抽筋**
→ `SERVO_STEP_MS` 太大改 5ms；或 I2C 100kHz 太慢，改 400000。

**④ 走起来方向反了**
→ `leg_angle.c` 的 `LEGx.psi`（安装方位角）或 `leg_cfg[]` 的 `lr`（LEFT/RIGHT）配反。

**⑤ 某条腿总撞限位**
→ `LEGx` 的 L1/L2/L3 不对，IK 角度超出 184~430 tick 被钳死。

---

## 11. 来源

- 步态 / IK / 几何参数：`luozhenyefly-wq/six_robot`（MIT）
- 三点标定 / 全轨迹预验证：`mojooz2/hexapod-robot`（MIT，思路参考，未采用代码）
- PCA9685 初始化序列 + 脉宽安全范围：本项目 `03_1` 实测版（含 RESTART 坑、898~2100us 安全区）
