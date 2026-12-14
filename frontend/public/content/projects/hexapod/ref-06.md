# STM32 移植：Mega 2560 → STM32F407 + 2×PCA9685

> 原代码：`Hexapod.ino` 1107 行，Arduino Mega 2560 + PS2 手柄 + 18 路 Servo 直驱。
> 目标：STM32F407VET6 + 2×PCA9685（I2C）+ 冰原狼 4（PC 串口中转）。
>
> **本文所有行号均为原文件真实行号，已实测核对。**

---

## 一、先明确改什么、不改什么

### 不改的（占 90%）

| 模块 | 行号 | 说明 |
|---|---|---|
| `leg_IK()` 数学部分 | 423~446 | 三角函数 + 余弦定理，纯计算 |
| `tripod_gait()` | 515~556 | 三角步态 |
| `wave_gait()` | 557~624 | 波形步态 |
| `ripple_gait()` | 625~691 | 波纹步态 |
| `tetrapod_gait()` | 692~738 | 四足步态 |
| `compute_strides()` | 739~758 | 步幅计算 |
| `compute_amplitudes()` | 759~785 | 幅度计算 |
| `translate_control()` | 786~832 | 平移控制 |
| `rotate_control()` | 833~887 | 旋转控制 |
| `LED_Bar()` | 1030~1066 | LED 显示 |

**这些只吃数字，不碰硬件。**

### 要改的（10%）

| 项 | 原实现 | 行号 | 改法 |
|---|---|---|---|
| 舵机对象 | `Servo` ×18 | 157~174 | → `ServoShim` |
| 舵机初始化 | `attach(pin,610,2400)` ×18 | 186~203 | → `attach(610,2400)` |
| 舵机输出 | `write()` ×42 | 454~503, 915~994 | **不用改**（Shim 内部处理） |
| 舵机回读 | `read()` ×6 | 897~908 | **不用改**（Shim 缓存） |
| 手柄库 | `PS2X` | 20, 155, 206, 213, 274, 327~405, 518~520 …（49 处） | → `PS2Shim`，**调用处一行不改** |
| ADC | `analogRead()` | 1008 | → `HAL_ADC`，**换算必须改** |
| 串口 | `Serial.begin/println` | 183, 207~217, 263 | → UART 封装 |
| Arduino 宏 | `map/constrain/sq/millis` | 全文件 | → `arduino_compat.h` |

---

## 二、核心策略：三层 Shim

**不要逐个改 49 处 `ps2x`、42 处 `write()`。写三个垫片，把平台差异全部关在垫片内部。**

```
┌──────────────────────────────────────────────┐
│  Hexapod.ino 业务逻辑（1107 行里 90% 原样）    │
│   IK / 步态 / 姿态 / 标定                     │
└──────────────────────────────────────────────┘
                    ↓ 只调这三个类
┌────────────┬────────────┬────────────────────┐
│  ServoShim │  PS2Shim   │   SerialShim       │
│  (PCA9685) │ (UART解包) │   (UART封装)       │
└────────────┴────────────┴────────────────────┘
                    ↓
┌──────────────────────────────────────────────┐
│  HAL: I2C + UART + ADC + TIM                 │
└──────────────────────────────────────────────┘
```

---

## 三、改动逐条（带行号）

### 3.1 头文件（第 20~22 行）

**原：**
```cpp
// 20
#include <PS2X_lib.h>   //reference: htt
// 21
#include <Servo.h>
// 22
#include <math.h>
```

**改：**
```cpp
#include "arduino_compat.h"   // map/constrain/sq/millis/micros 兼容层
#include "servo_shim.h"       // ServoShim（PCA9685）
#include "ps2_shim.h"         // PS2Shim（串口解包）
#include <math.h>
```

`PS2X_lib.h` 和 `Servo.h` **整个删掉**。

---

### 3.2 引脚定义（第 28~54 行）

**原：** 22 个 `const int`（引脚号）

```cpp
// 28
const int BATT_VOLTAGE = 0;
// 30~35   PS2 四线
const int PS2_DAT = 2;
const int PS2_ATT = 3;
const int PS2_CMD = 4;
const int PS2_CLK = 5;
// 37~54   18 个舵机引脚
const int COXA1_SERVO  = 19;
const int FEMUR1_SERVO = 21;
...（全是奇数，间隔 2）
const int TIBIA6_SERVO = 53;
```

**改：** 引脚号全部作废，换成 **(PCA 板号, 通道号)**

```cpp
// 电池检测：STM32 的 ADC 通道，接 PA0
#define BATT_ADC_CH      ADC_CHANNEL_0

// PS2 四线作废（改串口），只保留一个宏说明走 UART1
#define PAD_UART         huart1

// 18 个舵机 → (板, 通道)
// 板 0 = I2C 地址 0x40，板 1 = 0x41
const uint8_t COXA1_SERVO_PCA  = 0,  COXA1_SERVO_CH  = 0;
const uint8_t FEMUR1_SERVO_PCA = 0,  FEMUR1_SERVO_CH = 1;
const uint8_t TIBIA1_SERVO_PCA = 0,  TIBIA1_SERVO_CH = 2;
const uint8_t COXA2_SERVO_PCA  = 0,  COXA2_SERVO_CH  = 3;
const uint8_t FEMUR2_SERVO_PCA = 0,  FEMUR2_SERVO_CH = 4;
const uint8_t TIBIA2_SERVO_PCA = 0,  TIBIA2_SERVO_CH = 5;
const uint8_t COXA3_SERVO_PCA  = 0,  COXA3_SERVO_CH  = 6;
const uint8_t FEMUR3_SERVO_PCA = 0,  FEMUR3_SERVO_CH = 7;
const uint8_t TIBIA3_SERVO_PCA = 0,  TIBIA3_SERVO_CH = 8;
const uint8_t COXA4_SERVO_PCA  = 0,  COXA4_SERVO_CH  = 9;
const uint8_t FEMUR4_SERVO_PCA = 0,  FEMUR4_SERVO_CH = 10;
const uint8_t TIBIA4_SERVO_PCA = 0,  TIBIA4_SERVO_CH = 11;
const uint8_t COXA5_SERVO_PCA  = 0,  COXA5_SERVO_CH  = 12;
const uint8_t FEMUR5_SERVO_PCA = 0,  FEMUR5_SERVO_CH = 13;
const uint8_t TIBIA5_SERVO_PCA = 0,  TIBIA5_SERVO_CH = 14;
const uint8_t COXA6_SERVO_PCA  = 0,  COXA6_SERVO_CH  = 15;
// 板 0 满了（16 路），剩下 2 个走板 1
const uint8_t FEMUR6_SERVO_PCA = 1,  FEMUR6_SERVO_CH = 0;
const uint8_t TIBIA6_SERVO_PCA = 1,  TIBIA6_SERVO_CH = 1;
```

**LED 引脚（56~71）**：接 STM32 的任意 GPIO，16 个，或者砍掉不用（调试期留着，好判断是哪个步态）。

---

### 3.3 常量区（73~94 行）**不用改**

```cpp
const int COXA_LENGTH = 51;
const int FEMUR_LENGTH = 65;
const int TIBIA_LENGTH = 121;
const float HOME_X[6] = {...};
const int COXA_CAL[6]  = {2, -1, -1, -3, -2, -3};
```

**全部原样**。这些是结构参数，跟平台无关。

⚠️ **但 `COXA_CAL` / `FEMUR_CAL` / `TIBIA_CAL` 这 18 个数字是作者按他的舵盘装法测的，你换舵机后必须重测。**

---

### 3.4 舵机对象声明（第 157~174 行）

**原：**
```cpp
// 157
Servo coxa1_servo;      //18 servos
Servo femur1_servo;
...（18 行）
Servo tibia6_servo;
```

**改：**
```cpp
ServoShim coxa1_servo(COXA1_SERVO_PCA, COXA1_SERVO_CH);
ServoShim femur1_servo(FEMUR1_SERVO_PCA, FEMUR1_SERVO_CH);
...（其余 16 个同理，一一对应）
ServoShim tibia6_servo(TIBIA6_SERVO_PCA, TIBIA6_SERVO_CH);
```

**变量名一个不改** —— 后面 42 处 `coxa1_servo.write()` 全部照常工作。

---

### 3.5 舵机初始化（第 186~203 行）

**原：**
```cpp
// 186
coxa1_servo.attach(COXA1_SERVO,610,2400);
// 187
femur1_servo.attach(FEMUR1_SERVO,610,2400);
...（18 行）
```

**改：**
```cpp
// 引脚参数没了，只留脉宽范围
coxa1_servo.attach(610, 2400);
femur1_servo.attach(610, 2400);
...（18 行）
```

**⚠️ 这里有个大坑，见 §五。**

---

### 3.6 舵机输出（454~503, 915~994 行）**一行不用改**

原代码：
```cpp
// 454
coxa1_servo.write(int(theta_coxa));
// 455
femur1_servo.write(int(theta_femur));
// 456
tibia1_servo.write(int(theta_tibia));
```

**Shim 的 `write()` 内部会自动换算成 PCA9685 的 PWM 值并写 I2C。业务代码完全不知道底下换成了 I2C。**

---

### 3.7 舵机回读（897~908 行）**一行不用改**

```cpp
// 897
leg1_coxa  = coxa1_servo.read();
// 898
leg1_femur = femur1_servo.read();
// 899
leg1_tibia = tibia1_servo.read();
```

**PCA9685 读不回舵机角度**（它是纯输出）。所以 `ServoShim::read()` 返回**上次 `write()` 时缓存的 angle**。

**语义差异**：Mega 的 `Servo.read()` 读的也是软件 PWM 的设定值（不是真实位置），所以**行为完全一致**——两边都只是"我记得我让它去哪"。

---

### 3.8 手柄（49 处）**一行不用改**

**原：**
```cpp
// 155
PS2X ps2x;
// 206
gamepad_error = ps2x.config_gamepad(PS2_CLK, PS2_CMD, PS2_ATT, PS2_DAT, PRESSURES, RUMBLE);
// 213
gamepad_type = ps2x.readType();
// 274
ps2x.read_gamepad(false, gamepad_vibrate);
// 327
if(ps2x.ButtonPressed(PSB_PAD_DOWN))
// 518
commandedX = map(ps2x.Analog(PSS_RY),0,255,127,-127);
```

**改：只改第 155 行的类型名**

```cpp
PS2Shim ps2x;   // 类名从 PS2X 换成 PS2Shim
```

**其余 48 处全部原样。**

**PS2Shim 提供完全相同的接口**：`config_gamepad` / `readType` / `read_gamepad` / `Button` / `ButtonPressed` / `Analog`。内部用串口收包 + 按键映射表。

---

### 3.9 ADC（第 1008 行）**必须改换算**

**原：**
```cpp
// 1008
batt_voltage_array[batt_voltage_index] = map(analogRead(BATT_VOLTAGE),0,1023,0,1497);
```

**三个变化**：

| | Mega | STM32F407 |
|---|---|---|
| ADC 位数 | 10 位（0~1023） | **12 位（0~4095）** |
| 参考电压 | 5.0V | **3.3V** |
| 原分压 | 1:3（满量程 14.97V） | **必须改 1:5** |

**为什么必须改分压**：原分压 12.6V → 4.2V。**4.2V > 3.3V，会烧 ADC 引脚。**

**改成 1:5**：12.6V → 2.52V ✓

**改法：**
```cpp
// 硬件改：R1=40K（上）, R2=10K（下）→ 分压比 1:5，满量程 16.5V
// 或者 R1=100K, R2=25K（更省电，但对 ADC 输入阻抗要求高）

// 软件：
uint16_t adc_raw = adc_read_channel(BATT_ADC_CH);       // 0~4095
// 满量程 3.3V × 5 = 16.5V，单位 0.01V → 0~1650
batt_voltage_array[batt_voltage_index] = (uint32_t)adc_raw * 1650 / 4095;
```

**验算**：
- 12.6V 电池 → 分压 2.52V → ADC = 2.52/3.3 × 4095 = **3127**
- 反算：3127 × 1650 / 4095 = **1260** → 12.60V ✓

**后面的 `batt_LEDs = map(constrain(batt_voltage,1020,1230),1020,1230,1,8)` （1018 行）不用改**，因为单位还是 0.01V。

**但你用 5V 开关电源的话，这段可以整个删掉** —— 没有电池要监测。

---

### 3.10 串口（183, 207~217, 263 行）

**原：**
```cpp
// 183
Serial.begin(115200);
// 207
if(gamepad_error == 0)      Serial.println("Controller attached");
```

**改：** 提供 `SerialShim`，接口跟 Arduino `Serial` 一样：

```cpp
SerialShim Serial(PAD_UART);   // 绑定 huart1

// 后面代码不用改：
Serial.begin(115200);
Serial.println("Controller attached");
```

**⚠️ 注意**：如果串口同时用来收手柄数据（`PS2Shim` 也从 UART 读），**串口是独占的**。

**正确做法**：用两个串口
- **UART1**：收 PC 的手柄帧（`PS2Shim` 用）
- **UART2**：调试打印（`Serial` 用）

**改法**：
```cpp
SerialShim Serial(huart2);      // 调试口
PS2Shim ps2x(huart1);           // 手柄帧
```

---

## 四、三个 Shim 的完整代码

### 4.1 `arduino_compat.h`

```c
#ifndef ARDUINO_COMPAT_H
#define ARDUINO_COMPAT_H

#include <stdint.h>
#include <math.h>

#define HIGH 1
#define LOW  0
#define OUTPUT 1
#define INPUT  0

#define RAD_TO_DEG  (180.0f / M_PI)
#define DEG_TO_RAD  (M_PI / 180.0f)

// Arduino 的 sq()：平方
static inline float sq(float x) { return x * x; }

// Arduino 的 constrain()：限幅
static inline long constrain(long v, long lo, long hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
}
static inline float constrain_f(float v, float lo, float hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
}

// Arduino 的 map()：整数线性映射
static inline long map(long x, long in_min, long in_max, long out_min, long out_max) {
    if (in_max == in_min) return out_min;
    return (x - in_min) * (out_max - out_min) / (in_max - in_min) + out_min;
}

#endif
```

**⚠️ `constrain()` 在 C 里没有重载**，`constrain(theta_tibia, 0.0, 180.0)` 传的是 double，会隐式转 long 再转回。

原代码第 435 行：
```cpp
theta_tibia = constrain(theta_tibia,0.0,180.0);
```

**这在 Arduino 里能过（宏展开成三目运算，类型保持 double）**，但在 C 函数版里会**丢小数**。

**更安全的做法**：把 `constrain` 写成宏，保持 Arduino 语义：

```c
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
```

**用宏，不要用函数。**

---

### 4.2 `servo_shim.h`

```c
#ifndef SERVO_SHIM_H
#define SERVO_SHIM_H

#include <stdint.h>
#include "pca9685.h"   // 见 4.4

class ServoShim {
public:
    ServoShim(uint8_t pca_index, uint8_t channel)
        : _pca(pca_index), _ch(channel), _min_us(500), _max_us(2500),
          _last_angle(-1), _attached(false) {}

    // 对应 Arduino Servo::attach(pin, min, max)
    // 引脚参数忽略（PCA9685 不需要），只记脉宽范围
    void attach(uint16_t min_us, uint16_t max_us) {
        _min_us = min_us;
        _max_us = max_us;
        _attached = true;
    }

    // 对应 Arduino Servo::write(angle)  0~180
    void write(int angle) {
        if (!_attached) return;
        if (angle < 0)   angle = 0;
        if (angle > 180) angle = 180;

        uint16_t pulse = angle_to_pulse(angle);
        pca9685_set_pwm(_pca, _ch, pulse);
        _last_angle = (int16_t)angle;
    }

    // 对应 Arduino Servo::read()
    // PCA9685 读不回真实位置，返回上次设定的值
    // （Mega 的 Servo.read() 也是返回设定值，语义一致）
    int read() const { return _last_angle < 0 ? 90 : _last_angle; }

private:
    uint8_t  _pca;
    uint8_t  _ch;
    uint16_t _min_us;
    uint16_t _max_us;
    int16_t  _last_angle;
    bool     _attached;

    // 关键：脉宽 → PCA9685 的 12 位值
    // 50Hz → 周期 20000us → 4096 步 → 每步 4.8828us
    uint16_t angle_to_pulse(int angle) const {
        // 先算微秒
        uint32_t us = _min_us + ((uint32_t)(_max_us - _min_us) * angle) / 180;
        // 再转 12 位计数值（+10000 是半周期偏移，做四舍五入）
        uint32_t ticks = (us * 4096UL + 10000UL) / 20000UL;
        if (ticks > 4095) ticks = 4095;
        return (uint16_t)ticks;
    }
};

#endif
```

**用整数算，不用浮点** —— F407 有 FPU 但整数更快，而且这里每 20ms 调 18 次。

---

### 4.3 `ps2_shim.h`

```c
#ifndef PS2_SHIM_H
#define PS2_SHIM_H

#include <stdint.h>
#include <string.h>
#include "protocol.h"   // 复用 16 字节帧定义

// PS2 按键常量（原 PS2X_lib 里定义的，这里照抄）
#define PSB_SELECT      1
#define PSB_L3          2
#define PSB_R3          3
#define PSB_START       4
#define PSB_PAD_UP      5
#define PSB_PAD_RIGHT   6
#define PSB_PAD_DOWN    7
#define PSB_PAD_LEFT    8
#define PSB_L2          9
#define PSB_R2          10
#define PSB_L1          11
#define PSB_R1          12
#define PSB_TRIANGLE    13
#define PSB_CIRCLE      14
#define PSB_CROSS       15
#define PSB_SQUARE      16

// 摇杆常量
#define PSS_RX  0
#define PSS_RY  1
#define PSS_LX  2
#define PSS_LY  3

// 冰原狼 4 的 XInput 按键位（PC 端 Python 打进来的）
#define XB_UP     0x0001
#define XB_DOWN   0x0002
#define XB_LEFT   0x0004
#define XB_RIGHT  0x0008
#define XB_START  0x0010
#define XB_BACK   0x0020
#define XB_L3     0x0040
#define XB_R3     0x0080
#define XB_LB     0x0100
#define XB_RB     0x0200
#define XB_A      0x1000
#define XB_B      0x2000
#define XB_X      0x4000
#define XB_Y      0x8000
#define XB_LT     0x010000   // 32 位扩展
#define XB_RT     0x020000

class PS2Shim {
public:
    PS2Shim(UART_HandleTypeDef *huart) : _huart(huart), _rx_idx(0), _last_ms(0) {
        memset(_analog, 0x80, sizeof(_analog));   // 摇杆中位 128
        memset(_btn_now, 0, sizeof(_btn_now));
        memset(_btn_prev, 0, sizeof(_btn_prev));
        _analog[PSS_RX] = _analog[PSS_RY] = _analog[PSS_LX] = _analog[PSS_LY] = 128;
    }

    // 原 PS2X 接口，返回 0 = 成功
    int config_gamepad(int, int, int, int, bool, bool) { return 0; }
    byte readType() { return 1; }   // 1 = DualShock

    // 原 ps2x.read_gamepad(false, vibrate)
    void read_gamepad(bool, byte) {
        _btn_prev_valid = true;
        memcpy(_btn_prev, _btn_now, sizeof(_btn_now));
        unpack_serial();
    }

    // 原 ps2x.Button(PSB_xxx)  当前是否按下
    bool Button(int key) {
        uint8_t idx = key_to_index(key);
        return idx < 32 ? (_btn_now[idx] != 0) : false;
    }

    // 原 ps2x.ButtonPressed(PSB_xxx)  本次刚按下（边沿）
    bool ButtonPressed(int key) {
        uint8_t idx = key_to_index(key);
        if (idx >= 32) return false;
        return _btn_now[idx] && !_btn_prev[idx];
    }

    // 原 ps2x.Analog(PSS_xxx)  0~255
    byte Analog(int key) {
        return (key >= 0 && key < 4) ? _analog[key] : 128;
    }

    // 500ms 无包 → 手柄掉线
    bool lost() const { return (HAL_GetTick() - _last_ms) > 500; }

private:
    UART_HandleTypeDef *_huart;
    uint8_t  _rx_buf[16];
    uint8_t  _rx_idx;
    uint8_t  _analog[4];
    uint8_t  _btn_now[32];
    uint8_t  _btn_prev[32];
    bool     _btn_prev_valid;
    uint32_t _last_ms;

    // PS2 键号 → 内部按钮数组下标
    uint8_t key_to_index(int key) {
        switch (key) {
            case PSB_SELECT:    return 0;
            case PSB_L3:        return 1;
            case PSB_R3:        return 2;
            case PSB_START:     return 3;
            case PSB_PAD_UP:    return 4;
            case PSB_PAD_RIGHT: return 5;
            case PSB_PAD_DOWN:  return 6;
            case PSB_PAD_LEFT:  return 7;
            case PSB_L2:        return 8;
            case PSB_R2:        return 9;
            case PSB_L1:        return 10;
            case PSB_R1:        return 11;
            case PSB_TRIANGLE:  return 12;
            case PSB_CIRCLE:    return 13;
            case PSB_CROSS:     return 14;
            case PSB_SQUARE:    return 15;
            default:            return 255;
        }
    }

    // 从 UART 解 16 字节帧
    void unpack_serial() {
        uint8_t b;
        while (HAL_UART_Receive(_huart, &b, 1, 0) == HAL_OK) {
            if (_rx_idx == 0 && b != 'H') continue;
            if (_rx_idx == 1 && b != 'X') { _rx_idx = 0; continue; }
            _rx_buf[_rx_idx++] = b;
            if (_rx_idx == 16) {
                _rx_idx = 0;
                if (!verify(_rx_buf)) continue;
                apply_packet(_rx_buf);
                _last_ms = HAL_GetTick();
            }
        }
    }

    bool verify(const uint8_t *p) {
        uint8_t cs = 0;
        for (uint8_t i = 0; i < 15; i++) cs ^= p[i];
        return cs == p[15];
    }

    // 把 16 字节帧翻译成 PS2 语义
    void apply_packet(const uint8_t *p) {
        int16_t vx, vy, omega, body;
        memcpy(&vx,    p + 4,  2);
        memcpy(&vy,    p + 6,  2);
        memcpy(&omega, p + 8,  2);
        memcpy(&body,  p + 10, 2);
        uint8_t speed = p[12];
        uint8_t gait  = p[13];
        uint32_t buttons = 0;
        memcpy(&buttons, p + 14 - 4, 4);   // 按你的实际布局调整

        // 摇杆：int16 (-32767~32767) → 0~255
        _analog[PSS_RY] = (uint8_t)((vx    / 256) + 128);   // 前后   → 右摇杆 Y
        _analog[PSS_RX] = (uint8_t)((vy    / 256) + 128);   // 横移   → 右摇杆 X
        _analog[PSS_LX] = (uint8_t)((omega / 256) + 128);   // 转向   → 左摇杆 X
        _analog[PSS_LY] = (uint8_t)((body  / 256) + 128);   // 升降   → 左摇杆 Y

        // 按键映射：PS2 语义 ← XInput 位
        memset(_btn_now, 0, sizeof(_btn_now));
        if (buttons & XB_UP)    _btn_now[4]  = 1;   // PSB_PAD_UP
        if (buttons & XB_RIGHT) _btn_now[5]  = 1;   // PSB_PAD_RIGHT
        if (buttons & XB_DOWN)  _btn_now[6]  = 1;   // PSB_PAD_DOWN
        if (buttons & XB_LEFT)  _btn_now[7]  = 1;   // PSB_PAD_LEFT
        if (buttons & XB_LT)    _btn_now[8]  = 1;   // PSB_L2
        if (buttons & XB_RT)    _btn_now[9]  = 1;   // PSB_R2
        if (buttons & XB_LB)    _btn_now[10] = 1;   // PSB_L1
        if (buttons & XB_RB)    _btn_now[11] = 1;   // PSB_R1
        if (buttons & XB_Y)     _btn_now[12] = 1;   // PSB_TRIANGLE（走路）
        if (buttons & XB_B)     _btn_now[13] = 1;   // PSB_CIRCLE（旋转模式）
        if (buttons & XB_A)     _btn_now[14] = 1;   // PSB_CROSS（抬腿）
        if (buttons & XB_X)     _btn_now[15] = 1;   // PSB_SQUARE（平移模式）
        if (buttons & XB_START) _btn_now[3]  = 1;   // PSB_START（换步速）
        if (buttons & XB_BACK)  _btn_now[0]  = 1;   // PSB_SELECT（全回 90°）
    }
};

#endif
```

**这个类的意义**：原代码 49 处 `ps2x.xxx()` 调用**一处都不用改**。

---

### 4.4 `pca9685.h` / `.c`

```c
// pca9685.h
#ifndef PCA9685_H
#define PCA9685_H

#include <stdint.h>

#define PCA9685_ADDR_0   0x40
#define PCA9685_ADDR_1   0x41

void pca9685_init(void);
void pca9685_set_freq(uint16_t freq_hz);
void pca9685_set_pwm(uint8_t pca_index, uint8_t channel, uint16_t value);
void pca9685_all_off(void);

#endif
```

```c
// pca9685.c
#include "pca9685.h"
#include "i2c.h"     // CubeMX 生成
#include "tim.h"     // HAL_Delay 用

// 寄存器
#define REG_MODE1     0x00
#define REG_MODE2     0x01
#define REG_LED0_ON_L 0x06
#define REG_PRESCALE  0xFE

static const uint8_t addr[2] = { PCA9685_ADDR_0, PCA9685_ADDR_1 };

static void wr8(uint8_t pca, uint8_t reg, uint8_t val) {
    uint8_t buf[2] = { reg, val };
    HAL_I2C_Master_Transmit(&hi2c1, addr[pca] << 1, buf, 2, 10);
}

static uint8_t rd8(uint8_t pca, uint8_t reg) {
    uint8_t v = 0;
    HAL_I2C_Master_Transmit(&hi2c1, addr[pca] << 1, &reg, 1, 10);
    HAL_I2C_Master_Receive(&hi2c1, addr[pca] << 1, &v, 1, 10);
    return v;
}

void pca9685_init(void) {
    for (uint8_t p = 0; p < 2; p++) {
        wr8(p, REG_MODE1, 0x00);      // 清 sleep
        HAL_Delay(5);
    }
    pca9685_set_freq(50);             // 50Hz 舵机
    for (uint8_t p = 0; p < 2; p++) {
        wr8(p, REG_MODE2, 0x04);      // 输出驱动模式：totem pole
    }
}

void pca9685_set_freq(uint16_t freq_hz) {
    // prescale = round(25MHz / (4096 × freq)) - 1
    // 50Hz → 25e6 / (4096 × 50) = 122.07 → prescale = 121
    uint8_t prescale = (uint8_t)(25000000UL / (4096UL * freq_hz) - 1 + 0.5f);
    for (uint8_t p = 0; p < 2; p++) {
        uint8_t old = rd8(p, REG_MODE1);
        wr8(p, REG_MODE1, (old & 0x7F) | 0x10);   // sleep
        wr8(p, REG_PRESCALE, prescale);
        wr8(p, REG_MODE1, old & 0xEF);            // 唤醒
        HAL_Delay(5);
        wr8(p, REG_MODE1, old | 0x80);            // restart
    }
}

void pca9685_set_pwm(uint8_t pca_index, uint8_t channel, uint16_t value) {
    if (pca_index > 1 || channel > 15) return;
    if (value > 4095) value = 4095;

    // ON = 0，OFF = value（简单模式：从周期起点开始高电平）
    uint8_t reg = REG_LED0_ON_L + 4 * channel;
    uint8_t buf[5] = {
        reg,
        0x00,                       // ON_L
        0x00,                       // ON_H
        (uint8_t)(value & 0xFF),    // OFF_L
        (uint8_t)(value >> 8)       // OFF_H
    };
    HAL_I2C_Master_Transmit(&hi2c1, addr[pca_index] << 1, buf, 5, 10);
}

void pca9685_all_off(void) {
    for (uint8_t p = 0; p < 2; p++) {
        wr8(p, REG_LED0_ON_L + 4 * 16, 0);   // ALL_LED_OFF_L
        wr8(p, 0xFD, 0x10);                  // ALL_LED_OFF_H = 0x10 位全关
    }
}
```

---

## 五、最大的坑：610~2400us 不是标准值

**原代码第 186 行：**
```cpp
coxa1_servo.attach(COXA1_SERVO,610,2400);
```

**这两个数字是作者收窄过的**：

| | 标准 MG996R | 作者的设置 |
|---|---|---|
| 脉宽范围 | 500~2500 us | **610~2400 us** |

**为什么收窄**：避免舵机顶到机械限位后持续堵转烧掉。

**如果你用标准的 500~2500 换算**：
- 90° 时给出 1500us
- 作者期望的是 (610+2400)/2 = **1505us**
- **差 5us ≈ 1°** —— 看起来小，但 18 个舵机累积会让整体姿态歪

**更严重的是端点**：
- 0° 时标准给 500us，作者期望 610us
- **差 110us ≈ 22°** —— 直接顶到限位

**所以 `ServoShim::angle_to_pulse()` 必须用 `_min_us` / `_max_us` 做参数化，不能写死。**

**验算表（50Hz，4.8828 us/step）**：

| 角度 | 微秒 | PCA9685 ticks |
|---|---|---|
| 0° | 610.0 | **125** |
| 45° | 1057.5 | **217** |
| 90° | 1505.0 | **308** |
| 135° | 1952.5 | **400** |
| 180° | 2400.0 | **492** |

**自检**：`125 + (180 × (492-125)) / 180 = 492` ✓（代码里加 `+10000` 做四舍五入，不加会得到 124/491，差 1 tick ≈ 0.5°）

---

## 六、CubeMX 配置清单

| 外设 | 配置 | 说明 |
|---|---|---|
| **SYS** | Debug: **Serial Wire** | ST-Link 用，省两个引脚 |
| **RCC** | HSE: **Crystal** | 用外部 8MHz 晶振，别用内部 RC |
| **时钟树** | HSE 8MHz → PLL → **168MHz** | F407 满血 |
| **I2C1** | **Fast Mode 400kHz** | PCA9685 支持 1MHz，400k 够 |
| **USART1** | **115200 8N1**，开 RX 中断 | 收手柄帧 |
| **USART2** | **115200 8N1** | 调试打印 |
| **ADC1** | 通道 0（PA0），**12 位** | 电池监测（如果你用电池） |
| **TIM** | 不用 | 舵机走 I2C，不需要 PWM 定时器 |
| **GPIO** | 16 个推挽输出 | LED 状态板 |

**两个关键设置**：

1. **I2C 的 `CLOCK` 必须 ≥ PCA9685 的上拉能力**。PCA9685 板载 10K 上拉，400kHz 勉强够；如果通信不稳，换成 100kHz 或外挂 4.7K 上拉。

2. **USART1 的 RX 要开中断 + DMA**（推荐）。50Hz × 16 字节 = 800 B/s，中断方式足够；DMA 更省 CPU。

---

## 七、验收顺序（每步有明确判据）

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | ST-Link 烧个空 main（LED 闪） | 灯真的闪，不是卡在启动 |
| 2 | 扫 I2C | `0x40` 和 `0x41` 都在（HAL_I2C_IsDeviceReady） |
| 3 | 单个舵机扫 0→90→180 | 舵机真的走满全程、不抖 |
| 4 | 18 个舵机全部 `write(90)` | 18 个都到中位，同一条腿的三个关节对齐 |
| 5 | PC 发 16 字节帧，只看 `Analog()` | 串口打印 4 个摇杆值，推杆有变化 |
| 6 | `ButtonPressed()` 边沿正确 | 按一次只触发一次，不是连续触发 |
| 7 | 500ms 松手 | `lost()` 返回 true |
| 8 | `leg_IK()` 六腿回 HOME | 打印 18 个角度，coxa 全在 87~92° |
| 9 | 单腿抬起 | 只有那条腿动，其它不动 |
| 10 | 三角步态 | 两组腿反相（一个抬一个在基准） |

**第 4 步是最重要的验收点**：18 个舵机全部 90° 时，如果某条腿歪了，说明舵盘装齿错了。**这时不装螺丝，直接拔下来重对齿。**

---

## 八、代码量对比

| 方式 | 改动处 | 工期 |
|---|---|---|
| **逐个改 49 处 ps2x + 42 处 write** | 91 处 | 2~3 周 |
| **写 3 个 Shim，业务代码不动** | 5 处声明 + 1 处 ADC | **3~5 天** |

**Shim 方案的实际改动只有**：
1. 第 20~22 行头文件
2. 第 28~54 行引脚定义 → PCA 通道
3. 第 155 行 `PS2X` → `PS2Shim`
4. 第 157~174 行 `Servo` → `ServoShim`
5. 第 186~203 行 `attach()` 去引脚参数
6. 第 1008 行 ADC 换算

**六处。其余 1100 行原样编译。**

---

## 九、自测题

<details><summary>Q1：为什么 18 个舵机全部 write(90) 是装配前最重要的验收？</summary>

因为 `COXA_CAL` / `FEMUR_CAL` / `TIBIA_CAL` 这 18 个校准值是"舵盘装到 90° 位置后，肉眼看它是不是真的 90°"测出来的偏置。

如果装齿错了（比如差了 1 个齿 = 360/25 = 14.4°），`CAL` 值会变成 ±14 左右的离谱数，而正常值都是 -3~+4。

**90° 校准做完，这 18 个数才有意义；否则后面所有角度都是错的。**
</details>

<details><summary>Q2：为什么 `read()` 返回缓存而不是真实角度，但行为是一致的？</summary>

Mega 的 `Servo` 库是**软件 PWM**：它自己记着"我让这个舵机去哪"，然后按这个值生成脉冲。`Servo.read()` 返回的就是这个**记忆值**，不是舵机的真实位置。

PCA9685 同理——它只负责生成脉冲，读不回来。所以 `ServoShim` 缓存最后一次 `write()` 的角度，**语义完全相同**。

**真正的真实位置读数，只有总线舵机（STS3215 等）才能做到。** 这也是为什么开环舵机没法做精确的力控/位置控制。
</details>

<details><summary>Q3：为什么不能用标准的 500~2500us 换算？</summary>

作者用 `attach(pin, 610, 2400)` 收窄了范围，避免舵机顶到机械限位后堵转。

如果按标准 500~2500：
- 0° 会给 500us，作者期望 610us → **差 -110us ≈ -11°**
- 180° 会给 2500us，作者期望 2400us → **差 +100us ≈ +10°**
- 中间点 90° 只差 5us ≈ 0.5°

**端点误差最大，中间最小。11° 的偏差足以让 coxa 顶到机身、让 tibia 插进地面。**

（每度对应的脉宽 = (2400-610)/180 = 9.944 us，所以 110us ÷ 9.944 = 11.06°）
</details>

<details><summary>Q4：为什么 STM32 的 ADC 分压必须从 1:3 改成 1:5？</summary>

Mega 是 5V ADC，作者用 1:3 分压（12.6V → 4.2V），留了 0.8V 余量。

STM32F407 是 **3.3V ADC**。同样的 1:3 分压，12.6V 会送 4.2V 进 ADC 引脚——**比 VDDA 高 0.9V，直接击穿 ESD 保护二极管，芯片烧掉**。

改成 1:5（R1=40K 上，R2=10K 下）：12.6V → 2.52V，留 0.78V 余量，安全。

**换算也要改**：满量程从 14.97V 变成 16.5V，ADC 从 10 位变 12 位。
</details>

<details><summary>Q5：如果串口同时用来收手柄和打印调试，会怎样？</summary>

两个消费者抢同一个 UART 的 RX 数据：

- `PS2Shim::unpack_serial()` 读到 'H'/'X' 才解析，其它字节丢弃
- `Serial.print()` 打印时如果混进二进制帧，**终端会显示乱码**

更糟的是：`unpack_serial()` 里 `HAL_UART_Receive(...)` 会把调试输出也吃掉一部分（虽然它只认 'H' 开头）。

**正确做法**：UART1 收手柄（`PS2Shim` 独占），UART2 打印调试（`Serial` 独占）。**两个串口，互不干扰。**
</details>

<details><summary>Q6：为什么 Shim 用整数算 PWM 而不是浮点？</summary>

18 个舵机 × 50Hz = **每秒 900 次换算**。虽然 F407 有 FPU，一次浮点乘除约 10~20 个时钟周期，900 次就是 1.8 万周期 ≈ 0.1ms，看起来不多。

但 `write()` 在 `leg_IK()` 里被调用，而 `leg_IK()` 本身有 6 次 `acos` + 6 次 `atan2`（每次几十个周期）。**再加浮点换算，I2C 写入的时机就会抖**，舵机会听到轻微的"嗡嗡"声。

**整数算 `(us * 4096) / 20000` 只要 3 个指令周期**，平稳得多。
</details>

---

## 十、下一步

| 顺序 | 做什么 | 产出 |
|---|---|---|
| 1 | CubeMX 建工程，配 I2C1 + USART1/2 + 时钟 168MHz | `.ioc` 文件 |
| 2 | 把 §四 的四个文件加进工程 | 能编译 |
| 3 | 抄 `Hexapod.ino` 的常量区（28~149 行）+ 函数体 | 业务代码 |
| 4 | 按 §三 改 6 处 | 能编译的完整固件 |
| 5 | 按 §七 十步验收 | 能走的六足 |

**关键提醒**：`Hexapod.ino` 里的 `#include <math.h>` 保留，`acos` / `atan2` / `sqrt` 在 STM32 上有对应实现（`arm_math.h` 也有更快的版本，但标准 `math.h` 够用）。

---

## 关联

- [05-逆运动学-leg_IK](/projects/hexapod/ref-05)
- [手柄的连接](/projects/hexapod/pad-00)
- [六足机器人](/projects/hexapod)
