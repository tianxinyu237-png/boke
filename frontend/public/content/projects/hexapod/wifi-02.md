# 六足 WiFi 控制 —— 断点记录

> 2026-12-05 深夜，插排断电暂停。明天从这里接着干。

## 已完成（可复现）

| 项 | 状态 |
|---|---|
| ESP32 侧 `espproject/main/uart_bridge.c` | ✅ 写完，UDP 8888 → UART1 |
| ESP32 侧 `uart_bridge.h` | ✅ `GPIO41=TX / GPIO42=RX / 115200 / PORT 8888` |
| `main.c` 里 `uart_bridge_init()` | ✅ 放在 `camera_init()` 之前 |
| 编译 | ✅ `espproject.bin` = 0xddfe0 (909,792 B)，分区剩 13% |
| ESP32 烧录 | ✅ 用户自述已烧 |
| STM32 烧录 | ✅ 用户自述已烧（含 USART1 双路 PadRxCtx 改造） |
| PC ↔ ESP32 网络 | ✅ ping 6~9ms 通 |
| PC → ESP32 UDP | ✅ 已发 147 包到 `192.168.137.153:8888` |
| **ESP32 → STM32** | ❌ **腿完全没动** |

## 包格式（已逐字段核对两端一致）

```
偏移  字段     类型      值
 0    magic    2B       'HX'
 2    version  1B       0x01
 3    seq      1B       0-255
 4    flags    1B       bit0=STOP bit1=GAIT bit2=HOME bit3=STAND
 5    vx       2B int16  ±32767
 7    vy       2B int16  ±32767
 9    omega    2B int16  ±32767
11    body     2B int16  ±32767
13    speed    1B       0-255
14    gait     1B       0=三角 1=波纹
15    checksum 1B       前15字节异或
```

实测样本（vx=3000, speed=200）：
```
48 58 01 07 00 b8 0b 00 00 00 00 00 00 c8 00 6d
```

## 三个待查点（明天按顺序）

### ① STM32 有没有电 ← 最优先

扫串口只有 `COM16`（ESP32 的 CH340），**没有 COM17**（STM32 的 CH340）。

**5 秒判断**：手推一下腿
- 硬挺挺推不动 → 舵机有电，STM32 在跑 → 查数据链路
- 软绵绵垂下来 → 舵机没电 → 先解决供电

**背景**：STM32 核心板原本靠 CH340 那根 USB 供 5V。拔了 CH340 就没电。

### ② ESP32 到底收到 UDP 没有

`COM16` 被某进程占用，`PermissionError(13)` 读不到日志。

**要先关掉**：
- VS Code 的 ESP-IDF 串口监视器
- UartAssist

**判据**：串口出现这行才算收到
```
I (xxxxx) BRIDGE: first packet from 192.168.137.xxx (16 bytes)
```

### ③ UART 交叉接线有没有接反

```
ESP32 GPIO41 (TX)  ──→  STM32 PA10 (RX1)     ← 必须是 PA10
ESP32 GPIO42 (RX)  ←──  STM32 PA9  (TX1)
ESP32 GND          ────  STM32 GND
```

接成 `GPIO41 → PA9` 就是两个都在发、都在等对方，一个字节也过不去。

## 重要澄清：两条路完全独立

```
调试台（六足守护.vbs）  ──WS 8765──> bridge ──COM17──> STM32    【有线】
遥控（启动遥控.bat）    ──UDP 8888──> ESP32 ──UART1──> STM32   【无线】
```

**在网页调试台里怎么按按钮都进不了 WiFi。** 界面上那句「bridge 已选-串口没打开」就是这个意思。

测 WiFi 必须用：
```
启动遥控.bat
```
（已把乱码的中文提示改成英文 UTF-8，输入 `192.168.137.153` + 端口回车 8888）

## 顺手改过的东西

- `启动遥控.bat` — 原文件 GBK 编码配 `chcp 65001` 导致界面乱码，已重写为全英文 + UTF-8

## 恢复后第一件事

插回 STM32 的 CH340，扫串口确认 COM17 回来，然后推一下腿判断软硬。

