# STM32CubeMX 卡在 New Project 转圈 —— 数据库损坏

> **一句话**
> **点 New Project 一直转圈进不去 MCU Selector** = `cube-finder-db.db` 损坏。
> **解法**：删掉 db 和 zip，重启 CubeMX 让它重下（41.6MB，2 分钟）。

---

## 症状

| 表现 | 细节 |
|---|---|
| 点 **New Project** | 一直转圈，进不去 |
| 点 **ACCESS TO MCU SELECTOR** | 一样转圈 |
| **Board Selector** | 有时能进，但里面点 MCU 也转圈 |
| 关了再开 | 还是转圈 |

**看着像"卡死"，其实是"读不出数据"。**

---

## 怎么确诊（三步）

### ① 看日志

**路径**：`<用户名>\.stm32cubemx\STM32CubeMX.log`

**拉到最后**，找这两行：

```
[ERROR] DbUtils:243 - com.st.microxplorer.db.DbException: SQL statement error:
        [SQLITE_CORRUPT] The database disk image is malformed
[INFO] DbMcus:218 - Found 0 MCUs, 0 are supported
```

**看到 `SQLITE_CORRUPT` + `Found 0 MCUs` = 确诊。**

### ② 直接验证 db 文件

**文件路径**：
```
<用户名>\.stmcufinder\plugins\mcufinder\mcu\cube-finder-db.db
```

**用 Python 查完整性**：

```python
import sqlite3, os
db = os.path.expanduser("~/.stmcufinder/plugins/mcufinder/mcu/cube-finder-db.db")
print(f"大小: {os.path.getsize(db)/1024/1024:.1f} MB")   # 正常约 79~83 MB
con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
print(con.execute("PRAGMA integrity_check").fetchone()[0])  # 正常返回 "ok"
```

**损坏时输出**：
```
*** in database main ***
Tree 26 page 78688: btreeInitPage() returns error code 11
Tree 26 page 78588: btreeInitPage() returns error code 11
...（上百行）
```

### ③ 验证 zip（关键）

**同目录下还有 `cube-finder-db.zip`**：

```python
import zipfile, os
z = os.path.expanduser("~/.stmcufinder/plugins/mcufinder/mcu/cube-finder-db.zip")
with zipfile.ZipFile(z) as zf:
    print(zf.testzip())   # None = 完好；返回文件名 = 那个成员坏了
```

> **实测遇到的坑**
> **zip 本身也可能是坏的**（下载中断）。`testzip()` 返回 `cube-finder-db.db` 说明**压缩包里那个 db 就已经损坏**。
> **这种情况重下才能解决**，手工修 zip 没用。

---

## 修复

```bash
# 1. 完全关闭 CubeMX（任务管理器确认 javaw.exe 没了）

# 2. 删掉损坏的 db 和 zip（两个都要删）
cd ~/.stmcufinder/plugins/mcufinder/mcu
rm -f cube-finder-db.db cube-finder-db.zip

# 3. 重启 STM32CubeMX
#    → 它检测到 db 缺失，自动重下（41.6MB / 约 2 分钟）
```

**验证修好了**：

```python
import sqlite3, os
db = os.path.expanduser("~/.stmcufinder/plugins/mcufinder/mcu/cube-finder-db.db")
con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
print(con.execute("PRAGMA integrity_check").fetchone()[0])     # ok
print(con.execute("SELECT COUNT(*) FROM cpn").fetchone()[0])  # 约 17027
print(con.execute("SELECT cpn FROM cpn WHERE cpn LIKE 'STM32F407VE%'").fetchall())
# [('STM32F407VET6',), ('STM32F407VET6TR',)]
```

---

## 为什么会出现

| 原因 | 说明 |
|---|---|
| **下载中断** | 41.6MB 从 ST 服务器拉，国内网络不稳，断了但客户端以为下完了 |
| **磁盘写入错误** | 少见 |
| **CubeMX 异常退出时写坏** | 下到一半强关 |

**注意**：`file` 命令看 db 会显示 "SQLite 3.x database"，**这个不代表文件是好的**——文件头正常、内部页损坏，只有 `PRAGMA integrity_check` 能查出来。

---

## 如果重下还是坏

**根因是网络**（连 ST 服务器不稳），按顺序试：

### ① 挂代理

```
CubeMX → Help → Updater Settings → Proxy Settings
填 htt127.0.0.1:7890   （Clash 默认端口）
```

### ② 换网络

**手机开热点**给电脑走流量。**ST 服务器对电信/联通/移动线路差异很大**，换网常能通。

### ③ 清更彻底

```
删整个 <用户名>\.stmcufinder\   （154MB，全部重下）
```

ST 官方社区建议同时删 `.stm32cubemx` 和 `.stm32cubefinder`，但**实际损坏的是 `.stmcufinder`**。

---

## 相关坑

### 固件包（1.2GB）也会卡

**Generate Code 时**要下 `STM32Cube_FW_F4`（约 1.2GB）：

```
弹窗 "Download STM32Cube FW_F4" → 点 Yes/Download
```

**下不动的话**，ST 官网手动下：

```
httpstm32cubef4.html
→ en.stm32cubef4-v1.28.0.zip
```

解压到：
```
<用户名>\STM32Cube\Repository\STM32Cube_FW_F4_V1.28.0\
```

**目录名要和 CubeMX 期望的完全一致**（版本号不能错）。

### `.stm32cubemx` vs `.stmcufinder` 别搞混

| 文件夹 | 装什么 | 大小 |
|---|---|---|
| `.stm32cubemx` | 配置、日志、插件 | ~9MB |
| **`.stmcufinder`** | **MCU 数据库 + 板卡图片** | **154MB** |

**日志在 `.stm32cubemx`，数据库在 `.stmcufinder`。**

---

## 相关

- [00-项目历程与决策记录](/projects/hexapod/ref-00) —— 六足项目主文档
- [06-STM32移植](/projects/hexapod/ref-06) —— CubeMX 配置清单
