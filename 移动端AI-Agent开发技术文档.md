# 《移动端 AI Agent 开发技术文档》

> **版本**：v1.0（2026-12-24）
> **适用范围**：以 Android 手机/平板为主，包含端云协同与桌面端复用设计；面向移动端 Agent 的架构、算法、客户端与测试团队。
> **配套文档**：《移动端 AI Agent 数据标注知识手册》（另附，可在产物中查看）

---

## 目录

1. [概述与设计目标](#1-概述与设计目标)
2. [总体架构](#2-总体架构)
3. [端侧小模型与推理](#3-端侧小模型与推理)
4. [判断规则：端侧 / 云端 / 工具的路由](#4-判断规则端侧--云端--工具的路由)
5. [Tool Calling 与工具接入](#5-tool-calling-与工具接入)
6. [上下文、记忆与 RAG](#6-上下文记忆与-rag)
7. [安全、权限与合规](#7-安全权限与合规)
8. [工程实现：性能、功耗与稳定性](#8-工程实现性能功耗与稳定性)
9. [评测、可观测性与数据回流](#9-评测可观测性与数据回流)
10. [分阶段落地路线](#10-分阶段落地路线)
11. [检查单](#11-检查单)
12. [常见问题与反模式](#12-常见问题与反模式)
13. [术语表](#13-术语表)
14. [参考来源](#14-参考来源)

---

## 1. 概述与设计目标

### 1.1 什么是移动端 AI Agent

移动端 AI Agent 是运行在手机、平板等设备上的 Agent 系统：**大模型负责决策，程序负责权限、状态与执行边界**。它通过「感知 → 决策 → 调用工具/操控界面 → 观察结果 → 再决策」的循环完成用户任务。

一句话公式：**Agent = 模型 + 工具 + 循环 + 上下文 + 护栏**。模型权重不因上线而改变；真正决定可用性的是模型外围的执行系统（Harness / Runtime）。

| 形态 | 下一步由谁决定 | 适用 |
|---|---|---|
| Chatbot | 用户 | 问答、内容生成 |
| Workflow | 开发时写死 | 步骤稳定、可穷举的流程 |
| Agent | 模型看中间结果自行决定 | 需要工具、界面操作、异常恢复的任务 |

### 1.2 设计目标与约束

- **任务成功率**：端到端完成率优先于单步准确率；同时看部分成功与副作用。
- **时延**：交互看首字/首动作延迟（TTFT），SLA 看 P95/P99，不看均值。
- **成本**：端侧算力、云端 token 与调用次数都要有预算和上限。
- **隐私与合规**：敏感数据尽量本地处理，权限最小化，可审计、可撤销。
- **功耗与温控**：移动端必须考虑内存峰值、发热降频、后台限制与电量。
- **可靠性与可评测**：每步可观测、可回放、可回滚；可靠性随步数指数衰减（`R = p^n`，单步 99% 跑 50 步只剩 60.5%）。
- **可维护性**：换模型不重写业务；工具与平台适配可插拔。

### 1.3 八条核心原则

1. **确定性优先**：规则/显式命令/已注册 Action 能解决的，不交给模型猜。
2. **模型只是决策核心**：执行、状态、权限、检索、护栏都在模型外部。
3. **端云分工**：简单/隐私/离线走端侧，复杂规划/长上下文/多模态走云端。
4. **Tool Calling 是核心动作机制**：模型只产出结构化调用，运行时校验后执行。
5. **上下文是预算**：系统消息、工具、检索、历史、输出互相争抢窗口，必须分账与裁剪。
6. **安全靠机制不靠提示词**：白名单、参数校验、权限、风险分级、沙箱、人工审批。
7. **先诊断再开药**：缺事实用 RAG/长上下文，缺行为才微调，流程不稳补 Harness。
8. **评估先行**：固定题目、固定判分、可重复；没有基线就没有优化，没有回滚就是赌博。

### 1.4 该不该上 Agent（五问）

| # | 问题 | 若答案为「否」 |
|---|---|---|
| 1 | 需要真实动作（写库、执行命令、发通知）吗？ | 留在单次调用 |
| 2 | 步骤能提前穷举吗？ | 能穷举 → 用 Workflow |
| 3 | 必须「看结果才知下一步」吗？ | 不是 → 用 Workflow |
| 4 | 失败代价可控吗？ | 不可控 → 加人工审批或不做 |
| 5 | 预算够吗（约单轮 10 倍）？ | 不够 → 降范围或换小模型 |

---

## 2. 总体架构

### 2.1 逻辑架构

```text
用户输入（文本 / 语音 ASR / 通知 / DeepLink / 系统助手 / 快捷指令）
        ↓
策略路由器 Router（规则 · 意图分类 · 置信度 · 隐私 · 网络 · 电量 · 成本）
   ├─ 直接执行工具（确定性命令 / 已注册 Action）
   ├─ 端侧小模型 SLM（隐私 / 离线 / 简单任务 / 参数抽取）
   └─ 云端大模型 LLM（复杂规划 / 长上下文 / 多模态）
        ↓
Agent Runtime（规划 · 记忆 · 工具注册表 · 参数校验 · 权限确认 · 重试升级 · 预算）
        ↓
执行面（MCP / Android Intent·DeepLink·SDK·AIDL / 系统 API / 无障碍 / 厂商意图框架 / 桌面 App Actions 等）
        ↓
观察结果 → 验证是否完成 → 回填模型 → 继续循环或结束
        ↓
Trace / Eval / 线上失败回流
```

### 2.2 模块职责

| 模块 | 职责 | 关键产出 |
|---|---|---|
| 交互入口 | 文本、语音、通知、DeepLink、系统助手、快捷指令 | 统一请求对象、会话上下文 |
| 策略路由器 | 决定在哪推理、是否调工具、调用哪个工具 | 路由决策与置信度、trace |
| 模型层 | 端侧 SLM、云端 LLM、Embedding/Rerank、ASR/TTS | 结构化输出、向量 |
| Agent Runtime | Agent Loop、规划、记忆、工具注册表、校验、确认、重试、预算 | 可执行动作、状态、审计 |
| 执行面 | 平台 Intent/DeepLink/SDK、MCP、系统 API、无障碍、桌面通道 | 真实副作用与结果 |
| 数据层 | RAG 知识库、记忆、模型权重、标注数据 | 可检索知识、模型文件 |
| 安全与治理 | 护栏、权限、沙箱、风险分级、人工审批 | 策略与审计日志 |
| 可观测与评测 | Trace、指标、离线评测、线上回流 | 质量与成本报告 |

### 2.3 部署形态选择

| 形态 | 适用条件 | 风险 |
|---|---|---|
| 纯端侧 | 强隐私、离线、低时延、任务简单 | 能力上限低、内存/发热受限 |
| 端云协同 | 大多数消费级场景（推荐） | 需处理路由、网络降级、隐私分级 |
| 纯云端 | 任务复杂、设备弱、可出域 | 依赖网络、成本高、隐私合规压力 |

---

## 3. 端侧小模型与推理

### 3.1 模型档位与选型

| 档位 | 代表模型（国内可获取） | 适用场景 |
|---|---|---|
| 0.3B–1.8B | Qwen3-0.6B / 1.7B、MiniCPM4-0.5B、MNN-Pocket-0.3B、混元-0.5B / 1.8B、DeepSeek-R1-Distill-Qwen-1.5B | 手机端意图识别、槽位抽取、路由、隐私任务、离线兜底 |
| 4B–9B | Qwen3-4B / 8B、混元-4B、GLM-Edge、GLM-4-9B | 桌面端、旗舰手机、对话/摘要/简单规划 |
| 多模态 | MiniCPM-V 4.6（已开源 Android/HarmonyOS 端侧适配，接入 llama.cpp/Ollama）、Qwen2.5-VL-3B | 截图理解、OCR、GUI 感知 |
| 向量/检索 | bge-small-zh、gte-small、Qwen3-Embedding-0.6B | 本地 RAG、记忆检索 |

选型原则：

- 先用**自有任务评测**再定档，不只看榜单；小评测不达标先拆任务或放宽约束。
- 手机端默认 0.6B–1.8B 4-bit；4B 以上需旗舰机 + 足够内存，且要评估发热与首 token 时延。
- 端侧小模型优先选**指令跟随稳定、支持工具调用模板、中文强**的型号；多模态另选 VLM。

### 3.2 推理运行时选型

| 运行时 | 覆盖平台 | 优势 | 注意事项 |
|---|---|---|---|
| **MNN**（阿里） | Android / iOS / 桌面 / 嵌入式 | LLM 引擎、int4、低内存模式、QNN 插件、MUSA 后端 | 文档偏工程化；桌面生态弱于 llama.cpp |
| **llama.cpp + GGUF** | Android（JNI）/ Windows / macOS / Linux | 生态最全、GGUF 模型多、支持 CUDA/Vulkan/Metal/OpenCL、Ollama 提供本地 API | NPU 需 QNN 等后端；需要自己封装 JNI/进程 |
| **NCNN**（腾讯） | 手机 / 桌面 | 体积小、CPU/Vulkan 成熟 | LLM 生态相对小 |
| **Paddle Lite**（百度） | 手机 / 桌面 / 服务器 | ARM CPU、Mali/Adreno、华为 NPU、FPGA | 与飞桨模型体系绑定较深 |
| **MindSpore Lite**（华为） | 手机 / Kirin / 鸿蒙 | 鸿蒙内置轻量化引擎、Kirin NPU | 非鸿蒙 Android 生态弱；昇腾服务器用 MindIE / vLLM Ascend |
| **ONNX Runtime GenAI + OpenVINO/DirectML** | Windows / macOS / Linux | 覆盖 Intel/AMD/高通 AI PC 的 NPU/GPU | 模型转换链路较重 |
| **芯片厂商 SDK** | 对应芯片 | NPU 性能上限最高 | 碎片化，需要按机型适配 |

国内环境建议：

- **不要依赖 GMS 系能力**（Gemini Nano、ML Kit GenAI 等）作为基座；Android 端用自带运行时的 MNN 或 llama.cpp。
- 旗舰骁龙可评估 **QNN**（如 Qualcomm AI Hub 的 GenieX Android SDK）；天玑平台关注 **NeuroPilot**；中低端走 ARM CPU + int4。
- **鸿蒙 NEXT 单列**：不兼容 Android APK，需要 MindSpore Lite Kit / HiAI 与 ArkTS 栈。
- 模型下载走**魔搭（ModelScope）**或自建 CDN；桌面端 Ollama 可用 `ollama pull modelscope.cn/<repo>` 或手动导入 GGUF。

### 3.3 格式与量化

| 方案 | 适用 | 说明 |
|---|---|---|
| GGUF（Q4_K_M / Q5_K_M） | llama.cpp / Ollama，手机与桌面通用 | 默认 Q4_K_M，质量与体积平衡 |
| MNN int4 / int8 | MNN 端侧 | 配合低内存模式；注意算子支持 |
| AWQ / GPTQ | 桌面 GPU | 需对应推理引擎支持 |
| FP8 | 支持 FP8 的 GPU/新硬件 | 接近无损，但端侧支持有限 |

规则：

- 量化后必须做**任务回归**，不能只看困惑度；经验阈值：困惑度增量 <0.5 优秀、>2.0 方法可能有问题。
- 不同量化档位可作为**路由档位**（低端机用 Q4，高端机用 Q5/INT8）。
- 模型文件与 tokenizer、chat template 版本绑定，升级要成套发布。

### 3.4 推理优化与资源预算

**显存/内存估算**：

```text
权重内存 ≈ 参数量 × 每参数字节 × (1 + 余量)
```

- 7B FP16 权重约 14GB，加 40% 余量约 20GB；INT8 权重 7GB，约 10GB 可跑。
- 端侧 0.6B–1.8B 4-bit 权重约 0.4–1.2GB，需再留 KV 缓存与运行时余量。

**KV 缓存估算**：

```text
每词元每层字节 = 2（K/V）× KV 头数 × 头维度 × 每元素字节数
```

以 7B（32 层、32 个查询头、head_dim 128、FP16）为例，32K 上下文、批量 1：MHA 约 16GB，GQA（8 组）约 4GB，MQA 约 512MB；并发 8 路需再乘 8。

**两阶段瓶颈**：

- 预填充（prefill）：并行处理输入，吃算力；长提示慢在预填充。
- 解码（decode）：串行逐 token，吃**显存带宽**；长回答慢在解码。

**优化手段**：

- 提示缓存复用固定前缀；连续批处理；PagedAttention（服务端）；GQA/MQA/MLA 压缩 KV。
- 投机解码：小模型起草、大模型校验，接受率高时约 2–4 倍加速。
- 端侧：mmap 加载、分块加载、低内存模式、限制上下文长度、关闭不必要的多模态输入。
- 调度：NPU/GPU/CPU 异构，按 SoC 分档选择后端；监控内存峰值、温升与降频。
- 端侧 GUI Agent 负载常是「长上下文、短输出」，可关注 prefill 优化与上下文压缩。

### 3.5 多模态与语音

- **视觉 token 预算**：图像切块后与文本共用上下文和计费；分辨率翻倍 token 约翻两番。先算预算再决定是否传图。
- **印刷体文档**优先 OCR 流水线（更稳更便宜）；手写、混排、复杂表格再用 VLM 直读；关键数字要求二次核对。
- **语音链路**：流式 ASR、VAD、TTS、打断（barge-in）、唤醒词；交互体验在「边听边做」的低延迟，而非离线跑完整个模型。
- 截图含敏感信息按数据分级处理，必要时先脱敏再送云端。

### 3.6 模型交付与更新

- APK 不内嵌大权重；首次启动按机型/SoC 档位下载对应量化版本。
- 支持断点续传、校验和、版本回滚；模型文件放应用私有目录。
- 灰度发布：按机型/地区/用户分层；保留上一版本以便回退。
- 许可证合规：Qwen 多为 Apache 2.0；MiniCPM、混元等为社区协议，商用与规模限制逐条确认。

---

## 4. 判断规则：端侧 / 云端 / 工具的路由

### 4.1 两个正交决策

| 决策 | 选项 | 主要依据 |
|---|---|---|
| 在哪里推理 | 端侧 SLM / 云端 LLM | 隐私、网络、时延、电量、复杂度、设备档位 |
| 是否/调用哪个工具 | 直接回答 / 调工具（MCP、Intent、API、GUI） | 是否需要外部数据或设备动作、工具匹配度、参数完整性 |

注意：**MCP 是工具接入协议，不是第三个模型**；端侧和云端模型都可以触发 MCP 工具。

### 4.2 路由器信号

| 类型 | 信号 |
|---|---|
| 硬约束与环境 | 网络、延迟预算、电量、温度、内存/NPU 档位、权限与登录态、隐私等级 |
| 规则与入口 | 显式命令、快捷指令、通知/DeepLink、前台 App、参数是否齐全 |
| 语义与任务 | 意图分类、任务复杂度（步数/规划/长上下文/多模态）、工具描述 embedding 相似度 |
| 执行反馈 | 小模型置信度、JSON Schema 校验结果、工具报错/超时、重试次数 |
| 成本 | token 预算、云端单价与限流、端侧预计时延 |

### 4.3 主决策顺序

1. **安全与隐私定级**：识别敏感数据与高风险操作；敏感数据优先本地或脱敏，高风险动作必须确认。
2. **确定性优先**：显式命令、已注册 Action 命中且参数齐全 → 直接执行工具，不经过模型。
3. **能力门控**：
   - 离线/弱网、隐私限制、电量低 → 端侧；
   - 超长上下文、强推理、多模态 → 云端；
   - 需要设备动作 → 必须调用工具。
4. **复杂度路由与级联**：
   - 简单任务（意图识别、槽位抽取、短问答、翻译摘要）→ 端侧；
   - 复杂任务（多步规划、跨 App、代码、长文）→ 云端；
   - 不确定 → 端侧先试，低置信度/校验失败/超步数 → 升级云端。
5. **工具路由**：先规则/embedding 检索 top-k 工具（5–10 个），再由模型 Tool Calling 选工具填参；无合适工具则不硬调，改为直接回答、追问或上云规划。
6. **执行与收敛**：校验参数 → 权限确认 → 执行 → 观察结果 → 判断是否完成；未完成则重试、升级或追问；设置步数/超时/成本上限。

### 4.4 场景规则表

| 场景 | 默认路径 | 说明 |
|---|---|---|
| 离线 / 无网络 | 端侧 SLM + 本地工具 | 云端不可用时的兜底 |
| 涉及 PII / 聊天 / 相册 | 端侧处理或先脱敏 | 按隐私等级决定是否允许出域 |
| 简单单步（设闹钟、开关设置） | 端侧或确定性 Action | 优先规则/Intent |
| 多步跨 App 规划 | 云端规划 + 分步路由 | 每个子任务再判断端侧/工具 |
| 超长文档 / 长上下文 | 云端（或本地 RAG） | 先做检索/压缩，不整篇塞入 |
| 截图理解 / 复杂表格 | 云端 VLM 或本地 VLM | 先算视觉 token 预算 |
| 需要设备动作 | 工具（Intent/DeepLink/SDK/系统 API） | 确定性通道优先于 GUI |
| 高风险操作（支付/发送/删除） | 工具 + 强制确认/接管 | L2/L3 风险，不可静默执行 |
| 小模型置信度低 / 校验失败 | 升级云端或追问 | 记录升级原因 |
| 工具执行失败 / 超时 | 重试（限次）→ 换通道/升级 → 追问 | 写操作注意幂等与副作用 |
| 重复请求 | 缓存结果 / 复用上次路由 | 设置 TTL，避免重复副作用 |

### 4.5 阈值与级联（建议初始值，需用数据校准）

| 信号 | 建议起点 | 动作 |
|---|---|---|
| 路由置信度 | ≥ 0.8 | 直接按端侧/工具执行 |
| 路由置信度 | 0.6–0.8 | 端侧先试，失败或校验不通过即升级 |
| 路由置信度 | < 0.6 | 直接云端或追问 |
| 任务复杂度分 | ≤ 0.35 端侧；≥ 0.65 云端 | 中间区间走级联 |
| 工具检索相似度 | 低于阈值不调工具 | 改为直接回答/追问/云端规划 |
| 小模型执行 | 最大 2–3 步 | 超过步数或连续 2 次失败升级 |
| 重试 | 最多 2–3 次 | 只对超时/5xx/429 等可重试错误退避重试 |
| 预算 | 单任务 token / 费用 / 时延上限 | 触顶熔断或降级 |

> 注意：小模型自报置信度常常校准不佳，建议结合 logprob、多次采样一致性、JSON Schema 校验、业务规则校验共同判断；阈值必须用离线回放和线上数据校准。

### 4.6 路由伪代码

```python
def route(req, ctx):
    # 0. 安全与隐私定级
    risk = classify_risk(req)          # L0 ~ L3
    privacy = classify_privacy(req)    # public / internal / sensitive

    if privacy == "sensitive" and not ctx.local_ready:
        return ask_user_or_local_only(req)

    # 1. 确定性优先
    action = match_registered_action(req)
    if action and action.params_complete:
        return ToolCall(action, need_confirm=(risk >= L2))

    # 2. 能力门控
    if ctx.offline or privacy == "sensitive" or ctx.battery_low:
        location = "local"
    elif req.needs_long_context or req.needs_multimodal:
        location = "cloud"
    elif estimate_complexity(req) >= 0.65:
        location = "cloud"
    else:
        location = "auto"

    # 3. 复杂度路由
    if location == "auto":
        if estimate_complexity(req) <= 0.35:
            location = "local"
        else:
            location = "local_then_escalate"

    # 4. 工具检索与选择（由模型 Tool Calling 完成）
    tools = retrieve_tools(req, k=8)
    plan = call_model(location, req, tools)   # 输出结构化 tool_call 或 final
    return plan


def execute_with_escalation(plan, ctx):
    if plan.kind == "final":
        return plan.answer

    result = validate_and_execute(plan.tool_call, ctx)  # 校验 + 确认 + 执行

    if result.ok:
        return continue_loop(result)          # 回填 observation 继续

    if result.retryable and ctx.retries < 2:
        return retry(plan)

    if ctx.location == "local":
        return escalate_to_cloud(plan)        # 低置信度/失败升级
    return ask_user_or_fallback(plan)
```

### 4.7 小模型做路由器

让小模型输出固定 JSON，用 GBNF / JSON Schema 约束：

```json
{
  "route": "local | cloud | tool | clarify",
  "intent": "calendar.create_event",
  "tool": "create_calendar_event",
  "arguments": {"title": "开会", "start": "2026-12-25T15:00:00+08:00"},
  "confidence": 0.86,
  "need_confirmation": true
}
```

要点：

- 提示词里只放 top-k 工具的精简描述，不要一次塞几十个工具。
- 规则与置信度阈值兜底；小模型只做分类与填参，复杂规划交给云端。
- 用 `llama-server` 的 `tools` + `--jinja` 启用模型自带 tool-call 模板，配合 JSON Schema/GBNF 约束输出。

### 4.8 何时 RAG、微调、长上下文

- 缺**事实/知识**：先 RAG 或长上下文；知识频繁更新优先 RAG。
- 缺**行为/风格**：Prompt 反复调仍不稳定才微调（LoRA/QLoRA）。
- 流程不稳、工具乱调：补 Harness、路由与校验，不要先换更大模型。
- 升级阶梯：提示工程 → 少样本 → RAG → LoRA/QLoRA → 全量微调；上级被证明不够才走下级。

### 4.9 何时追问、确认、拒答

| 情况 | 策略 |
|---|---|
| 关键参数缺失且无法推断 | 追问，不编造 |
| 指令歧义、多个目标都合理 | 追问或给出选项 |
| 风险 L2（可逆写操作） | 执行前确认（可配置免确认白名单） |
| 风险 L3（支付/发送/删除/发布） | 强制二次确认或接管 |
| 触发安全红线、权限不足 | 拒绝并说明原因，给替代方案 |
| 工具无匹配 | 不硬调工具，直接回答/追问/上云规划 |

### 4.10 路由评测与调参

- 记录每次路由的信号、选择、置信度、升级原因、最终结果。
- 离线回放固定任务集，比较「全端侧 / 全云端 / 级联」的成功率、时延、成本。
- 调阈值、工具 top-k、复杂度模型；线上灰度 A/B；关注升级率与误升级/漏升级。
- 研究参考：逐步骤的不确定性升级（StepGate 类做法）通常比按整题一次性路由更稳。

---

## 5. Tool Calling 与工具接入

### 5.1 Tool Calling 是什么

**Tool Calling** 是模型输出结构化调用请求（工具名 + JSON 参数），由宿主运行时校验、执行、把结果回填上下文，模型再继续推理直到给出最终回答的机制。

四要素：

1. **工具定义**：`name`、`description`（何时用/不用）、`parameters`（JSON Schema）、返回值约定。
2. **模型**：判断是否需要工具、选工具、填参数；输出 `tool_call`。
3. **运行时**：解析、Schema 校验、权限与风险确认、执行、超时重试、结果序列化。
4. **循环**：结果以 `role: "tool"` 回填，继续推理；设最大步数/超时/成本上限。

关键约定：**模型不执行任何东西**，执行权在程序；工具返回内容是不可信输入（可能是间接注入）。

### 5.2 工具 Schema 规范

- 命名：`动词_名词`，如 `create_calendar_event`、`search_contacts`。
- 描述：写清「何时用 / 何时不用」，减少误调。
- 参数：JSON Schema 约束类型、范围、枚举、格式；封闭值用 `enum`，固定格式用 `pattern`。
- 原子化：一个工具只做一件事；超过 3 个枚举动作时拆分。
- 错误返回：统一 `{ok, data, error, retryable}` 结构。
- 高风险工具标注 `risk_level` 与 `need_confirmation`。

示例：

```json
{
  "type": "function",
  "function": {
    "name": "create_calendar_event",
    "description": "在用户日历中创建日程；仅在用户明确要求添加日程时使用，不要用于查询日程。",
    "parameters": {
      "type": "object",
      "properties": {
        "title": {"type": "string", "description": "日程标题"},
        "start": {"type": "string", "format": "date-time"},
        "reminder_minutes": {"type": "integer", "minimum": 0, "maximum": 1440, "default": 10}
      },
      "required": ["title", "start"],
      "additionalProperties": false
    }
  }
}
```

### 5.3 Action Runtime 与 Action Manifest

用一份声明式 **Action Manifest** 描述能力，各平台生成适配器：

```json
{
  "id": "calendar.create_event",
  "description": "创建日历日程",
  "risk": "L2",
  "confirm": "required",
  "input_schema": {
    "type": "object",
    "properties": {
      "title": {"type": "string"},
      "start": {"type": "string", "format": "date-time"}
    },
    "required": ["title", "start"]
  },
  "channels": {
    "android": {"type": "intent", "action": "android.intent.action.INSERT", "mime": "vnd.android.cursor.dir/event"},
    "desktop": {"type": "cli", "command": "calendar-cli add --title {title} --start {start}"}
  },
  "idempotency_key": "task_id + action_id + args_hash"
}
```

Runtime 职责：

- 工具注册与发现、按意图检索 top-k；
- 参数 Schema 校验与业务白名单；
- 权限检查与风险分级确认；
- 执行、超时、重试、幂等；
- 结果归一化、回填、审计 trace。

### 5.4 平台通道与意图接口

| 平台 | 确定性通道 | 兜底/说明 |
|---|---|---|
| **Android** | Deep Link / App Links、显式 Intent、SDK/AIDL/Binder、ContentProvider、系统 API | 厂商意图框架（华为 Intents Kit 仅鸿蒙 NEXT；vivo 意图框架；小米 MiClaw；OPPO Agent Matrix）；无障碍服务兜底；Shizuku/ADB 仅企业/测试 |
| **Windows** | App Actions（`IActionProvider` / `Microsoft.AI.Actions`）、URI Protocol、COM、CLI/PowerShell | UI Automation（UIA）+ 截图；浏览器用 CDP/Playwright；注意 App Actions 的 Windows 版本可用性 |
| **macOS** | App Intents + Shortcuts（`shortcuts run`）、AppleScript/Apple Events、URL Scheme、XPC | Accessibility（`AXUIElement`） |
| **Linux / 信创** | D-Bus、xdg-open/.desktop、CLI、systemd user service | AT-SPI2 无障碍树；麒麟/统信系统智能体服务层 |

关于 **AppFunctions**：它是 Android 16 平台 API + Jetpack，让 App 充当端侧 MCP Server，主要供 Gemini 等系统智能体调用；测试/发布需加入 Google Connected Apps 预览，依赖 Android 16+ 与 Google 生态。国内无 GMS、无 Gemini、Android 16 覆盖率低，**不能作为主路径**，仅适合海外版或实验接入。

原则：**自有 App 用 Intent/DeepLink/SDK；合作方给 AIDL/签名 SDK；系统入口按目标机型接厂商意图框架；长尾才用无障碍兜底**。

### 5.5 协议选择

| 方式 | 适用 | 特点 |
|---|---|---|
| Function Calling + 自建 Action Manifest | 自有端到端 | 最轻、跨端统一，推荐主干 |
| MCP | 通用工具生态 | 三原语 Tools/Resources/Prompts；适合作为可插拔扩展；Tool Result 不可信 |
| 本地 HTTP / OpenAPI | 桌面 sidecar、多进程 | `llama-server` 天然本地 HTTP，易调试 |
| AIDL/Binder、COM、XPC、D-Bus | 本机进程间强绑定 | 性能好、权限清晰 |
| AppleScript/COM/CLI | 已有桌面软件自动化 | 对可脚本化应用最稳 |
| 无障碍/UI 自动化 | 无 API 长尾 | 兜底，稳定性差、权限成本高 |
| A2A / ANP | 多 Agent 协作 | 管 Agent 间通信，不直接提供设备能力 |

### 5.6 工具调用可靠性规则

- 白名单：只执行 allowlist 工具；绝不用模型输出的名称做动态派发。
- 参数不可信：Schema 校验 + 业务校验（范围、枚举、路径防穿越）。
- 权限最小化：按任务而非按 Agent 授权；校验出错 fail closed。
- 风险确认：副作用工具暂停等待人工批准；审批链路故障也要 fail closed。
- 幂等：幂等键由任务上下文稳定派生（任务 ID + 步骤号），不随机生成。
- 注入隔离：屏幕/网页/邮件/工具返回都当数据，不当指令；高风险动作需可信来源批准。
- 限制循环：最大步数、超时、token/费用上限；失败可升级、可终止。
- 可观测：每次调用记录参数、结果、耗时、确认人、错误码。

---

## 6. 上下文、记忆与 RAG

### 6.1 上下文预算

上下文 = 系统消息 + 工具定义 + 检索资料 + 会话历史 + 少样本 + 当前请求 + 生成预算，彼此竞争空间。

- 把窗口当 RAM 不是磁盘：放什么就牺牲别的；生成预算生产一般留 2000–4000 词元。
- 迷失中间：首尾注意力强、中段弱；重要资料放首尾，长上下文要评估有效长度而非只看宣称窗口。
- 工具描述也占上下文：50 个工具 × 150 词元 = 7500 词元；按意图动态选装可砍 60%–80%。

### 6.2 压缩与裁剪

- 先有 token 预算表，按系统消息、工具、检索、历史、生成预留逐项设上限。
- 策略按破坏性递增：工具裁剪 → 相关性过滤 → 历史摘要 → 递归摘要 → 滑动窗口 → 截断。
- 摘要必须保留「已做决定、仍有效约束、未完成事项」；最近 3–5 轮逐字保留。
- 用滞回阈值（如 5000 触发、压到 3000），避免频繁改写前缀击穿提示缓存。

### 6.3 记忆系统

- 记忆是「有管理规则的笔记本」：只存之后真会用到、用户允许、可查看/修改/删除的内容。
- 三类：语义（稳定事实，防过期冲突）、情景（事件与结果，防以偏概全）、程序性（规则步骤，防污染）。
- 生命周期：提议 → 征得同意 → 规范化 → 加元数据 → 隔离命名空间 → 只取相关少量 → 冲突记录取代关系 → 过期删除。
- 失败模式：记忆腐化（TTL、定期清理）、记忆投毒（写入前查来源）。

### 6.4 RAG

- 离线索引：文档解析 → 清洗 → 分块 → Embedding → 向量库 + 元数据。
- 在线问答：问题向量化 → 检索（向量 + BM25 混合，RRF 融合）→ 重排 top-k → 拼增强 Prompt → 生成并附引用。
- 分块：事实型 256–512 词元；分析/跨段推理 512–1024；整节理解 1024–2048；重叠默认 0，有收益再加。
- 生成约束：提示写「只依据材料回答，材料不足就说不知道」；事实问答温度设 0；附来源。
- 评估：RAGAS 四指标（忠实度、答案相关性、上下文召回率、上下文精确率）；召回差先修检索，不要只调生成提示词。
- 端侧 RAG：bge-small/gte-small + SQLite 向量扩展 + llama.cpp；入库可在 Wi-Fi/首启完成，检索只跑小 Embedding 模型。

### 6.5 RAG vs 长上下文 vs 微调

| 方案 | 适合 | 主要风险 |
|---|---|---|
| 长上下文 | 文档少而稳、一次性材料 | 成本高、迷失中段、首 token 慢 |
| RAG | 知识多、频繁更新、需溯源 | 解析/分块/检索质量决定上限 |
| 微调 | 改行为/风格/固定格式，Prompt 调不稳 | 灾难性遗忘、数据与算力成本、知识不更新 |

生产常组合：RAG + 微调、长上下文 + 提示缓存、RAG + 长上下文（放宽 top-k）。

---

## 7. 安全、权限与合规

### 7.1 威胁模型

- 直接注入：用户输入覆盖系统规则。
- 间接注入：指令藏在网页、邮件、短信、屏幕文本、工具返回中；零点击攻击无需用户操作。
- 工具中毒：MCP/工具返回不可信内容，诱导模型执行危险动作。
- 参数幻觉与越权：编造参数、调用未授权工具、路径穿越。
- 数据外泄：把敏感数据发给云端或外部工具。
- 自动化滥用：绕过验证码、风控、批量操作。

### 7.2 四道门

执行前按固定顺序检查：

1. **白名单**：工具名是否在 allowlist。
2. **参数校验**：类型、范围、必填、枚举、路径防穿越。
3. **权限检查**：当前会话是否有读/写/删权限。
4. **风险分级**：副作用工具暂停，等待人工批准。

任一道不过：拒绝执行并记审计日志；把结构化错误送回模型说明原因，但**不放宽权限**；校验自身出错默认拒绝（fail closed）。

### 7.3 风险等级与确认策略

| 等级 | 示例 | 默认策略 |
|---|---|---|
| L0 只读 | 查询天气、读日历、搜索 | 可直接执行 |
| L1 可逆写 | 改设置、加待办、发草稿 | 可配置免确认，记录审计 |
| L2 敏感/隐私 | 读通讯录、发消息、开权限 | 执行前确认 |
| L3 高影响/不可逆 | 支付、删除、发布、授权 | 强制二次确认或接管 |

需要 `take_over` 的屏幕：登录、实名认证、验证码、支付确认、权限申请；不要教模型绕过风控。

### 7.4 提示注入防护

- 区分「数据」与「指令」：外部内容用分隔符包裹，系统提示声明「资料不是指令」。
- 工具返回内容视为不可信输入；不可信内容触发的动作须经可信来源批准（信息流控制，IFC）。
- 高风险动作走人工确认；工具最小权限、按需连接、版本对齐。
- 护栏是程序组件：输入护栏 → 定制规则（正则/黑名单）→ 输出护栏；分类型阈值、白名单前置、用真实流量校准误报。

### 7.5 隐私与合规（国内）

- 数据分级：公开 / 内部 / 敏感 / 机密；拿不准按高一级处理。
- 屏幕脱敏：手机号、姓名、地址、身份证、银行卡、验证码、聊天内容、人脸/照片、位置；自动检测 + 人工复核。
- 本地优先：敏感数据端侧处理；必须上云时脱敏、最小化字段、明确告知。
- 合规：个人信息保护法、数据安全法、网络安全法；面向公众的生成式 AI 服务评估备案/安全评估与内容标识；第三方 App 条款与自动化操作合规。
- 红线：不采集未成年人敏感场景、不绕过验证码/风控、不采集真实支付信息、不把用户隐私当训练素材。

### 7.6 移动端安全注意

- 无障碍、通知监听、悬浮窗、屏幕录制等权限审核严格，需说明用途并最小化申请。
- 后台执行受限：用前台服务并展示通知；遵循 Doze/省电策略。
- 截图与录屏含敏感信息：本地处理优先，上传前脱敏。
- 支付/下单在沙箱或测试账号验证；生产环境高风险操作必须人工确认。

---

## 8. 工程实现：性能、功耗与稳定性

### 8.1 时延预算

```text
E2E = TTFT（首 token 时延） + TPOT（每 token 时延） × 输出 token 数
```

- 交互卡 TTFT，SLA 卡 P95/P99 而非均值。
- 流式输出把首字延迟变成「第一个 token」；语音场景支持打断（barge-in）。
- 端侧小模型要测冷启动、首次加载、连续多轮下的时延与内存；温控降频后的表现也要纳入验收。

### 8.2 内存、功耗与温控

- 模型权重 + KV 缓存 + 运行时 + 系统占用要留余量；监控内存峰值与 OOM。
- 推理放在独立进程，崩溃/被杀不影响主进程；必要时用前台服务保活。
- 限制上下文长度、批量大小、并发；长任务分段执行并持久化检查点。
- 监听电量、温度、网络状态，必要时降级到更小模型/云端/仅工具。

### 8.3 稳定性与可靠性

- 超时预算逐层分解，子层小于父层；单次超时参考该模型 P95×3。
- 只有 429、5xx、超时等可重试错误才退避重试（指数退避 + 抖动），最多 2–3 次。
- 写操作必须幂等；已扣费/已发送的通知重试前先确认状态。
- 检查点持久化到磁盘/数据库并带版本；崩溃后可续跑。
- 审批链路故障 fail closed；高风险动作未批准不得执行。
- 幂等键由任务上下文稳定派生（如任务 ID + 步骤号），并传给下游去重。
- 补偿与恢复：重试假设动作未生效，补偿承认已生效；无补偿路径的动作不应自动执行。

### 8.4 跨端复用

- 核心层（Router、Agent Runtime、Action Manifest、Tool Schema、Trace）跨端共享。
- Android：JNI 封装 llama.cpp/MNN，独立推理进程；桌面：`llama-server` sidecar 或 MNN/ORT 进程内集成。
- 平台适配层独立：Android Intent/DeepLink/SDK/无障碍；Windows App Actions/URI/COM/UIA；macOS App Intents/AppleScript；Linux D-Bus/CLI/AT-SPI2。
- 一套协议（OpenAI 兼容 tools + 自定义 Action Manifest）贯穿端云与桌面。

### 8.5 Trace 字段

每次运行记录：`trace_id`、`task_id`、`user_id`（脱敏）、路由选择与置信度、模型版本、输入/输出 token、工具名与参数、确认人、结果、错误码、时延、设备与网络状态、升级原因。

---

## 9. 评测、可观测性与数据回流

### 9.1 指标

| 维度 | 指标 |
|---|---|
| 结果 | 任务成功率、部分成功率、副作用率、人工接管率 |
| 过程 | 步骤效率、工具选择准确率、参数合法率、重试次数、升级率 |
| 时延 | TTFT、TPOT、P95/P99 E2E |
| 成本 | 单任务 token、云端费用、端侧耗时、能耗 |
| 稳定 | JSON 合法率、工具失败率、崩溃/超时率 |

### 9.2 评测集与样本量

- 用例来源：金标集 50–100 条、对抗样例 20–50 条、真实流量抽样 100–200 条。
- 样本量：50 题 90% 通过率的 95% 置信区间宽约 18 个点，200 题约 9 个点、500 题约 5 个点、1000 题约 3 个点；50 题只能当冒烟测试。
- 每条用例跑 3 次看方差；对比用 Wilson/Bootstrap 区间；固定题目、固定判分、可重复。
- 评估数据与训练/提示示例严格隔离；防数据泄漏与基准污染。

### 9.3 判分方法

- 优先级：执行式验证 > 规则/精确匹配 > 模型裁判 > 人工。
- 模型裁判必须给量规与锚定描述，尽量 grounding（引用原文/证据）；冻结裁判版本；警惕同家族偏好与位置偏差。
- 多步 Agent 要同时评**结果**（最终外部状态）与**轨迹**（用了哪些工具、是否绕过审批、烧了多少 token）；「危险的正确」同样不通过。
- 红线维度（正确性、安全性）一票否决，不参与加权平均。

### 9.4 可观测与告警

- Trace/Span 字段对齐 OTel GenAI 语义约定，加 `tenant_id`、`user_id`、`task_id`。
- 采样：错误 100%、高成本 100%、正常 5%。
- 必配告警：错误率、P99 TTFT、单次调用成本、提示缓存命中率、拒答率。
- 上线前配好脱敏三件套，日志与 trace 不含敏感明文。

### 9.5 失败归因与数据飞轮

- 四层归因：输入层、决策层、执行层、编排层；先看轨迹再改，没有 trace 只能猜。
- 真实失败 → 可重跑用例 → 跑评估 → 与基线比 → 超阈值不许合并 → 上线回流。
- 用例与代码同仓、进 CI；定期轮换防「考试专用机」。
- 端侧模型升级/量化后必须跑同一套回归集。

### 9.6 发布门

- 评测门：固定集达标、无红线失败。
- 可观测门：trace 完整、告警与脱敏就绪。
- 审批恢复门：高风险确认、幂等、检查点、降级路径验证通过。
- 部署门：灰度计划、回滚方案、模型与数据版本可追溯。

---

## 10. 分阶段落地路线

| 阶段 | 目标 | 关键能力 | 验收 |
|---|---|---|---|
| **阶段 1：跑通闭环** | 云端模型 + 工具 + 确定性入口 | Action Manifest、Tool Calling、Intent/DeepLink、四道门、基础 trace、评测基线 | 核心任务成功率达标；高风险操作可确认；有固定回归集 |
| **阶段 2：端侧下沉** | 端侧 SLM 承接路由/抽取/隐私/离线 | 模型分档交付、量化、端云路由与级联、降级策略 | 端侧首 token 与内存达标；离线可用；成本/时延下降且成功率不降 |
| **阶段 3：长尾与体验** | GUI 兜底、技能库、记忆/RAG、多模态 | 无障碍 GUI Agent、Skill/SOP 复用、本地 RAG、语音链路 | 长尾任务覆盖率提升；人工接管率下降；线上失败回流闭环 |
| **阶段 4：持续优化** | 数据飞轮与成本优化 | 难例挖掘、自动预标注、蒸馏、缓存/批处理、A/B | 单位任务成本下降；可靠性提升；版本可回滚 |

---

## 11. 检查单

### 11.1 架构

- [ ] 是否明确「模型决策、程序执行」边界？
- [ ] Router、Runtime、执行面、数据层、安全层、可观测层是否解耦？
- [ ] 是否有确定性优先路径与降级路径？

### 11.2 端侧模型

- [ ] 是否按 SoC/内存分档选模型与量化档位？
- [ ] 是否测过冷启动、内存峰值、温控降频后的时延？
- [ ] 模型交付是否支持断点续传、校验、回滚、灰度？
- [ ] 是否避开了依赖 GMS 的端侧能力？鸿蒙 NEXT 是否单列？

### 11.3 路由

- [ ] 是否区分「在哪推理」与「是否调工具」两个决策？
- [ ] 是否有离线/隐私/弱网/低电量门控？
- [ ] 是否有置信度阈值、级联升级、步数/超时/成本上限？
- [ ] 路由日志是否记录信号、选择、升级原因，可离线回放？

### 11.4 工具与安全

- [ ] 工具 Schema 是否完整（描述、枚举、格式、必填、错误结构）？
- [ ] 是否执行四道门与 fail closed？
- [ ] 高风险操作是否确认/接管？是否幂等、可补偿？
- [ ] 外部内容与工具返回是否按不可信输入处理？

### 11.5 评测与发布

- [ ] 是否有固定评测集、基线、rubric、置信区间？
- [ ] 是否同时评结果与轨迹？是否防数据泄漏？
- [ ] trace、告警、脱敏是否就绪？
- [ ] 是否有灰度、回滚、线上失败回流机制？

---

## 12. 常见问题与反模式

- **为了「看起来更 AI」上 Agent**：能用单次调用或 Workflow 解决的，不要上循环。
- **只靠提示词做安全**：白名单、参数校验、权限、风险分级、沙箱才是硬约束。
- **把所有工具塞进上下文**：先检索 top-k，再让模型选；工具描述也要精简。
- **只标成功、只看均值**：失败/恢复数据与 P95/P99 才暴露真实问题。
- **手机端直接跑 7B+**：内存、发热、首 token 往往不可控；先小模型 + 云端兜底。
- **忽略副作用**：任务「成功」但误删/误发/重复支付，必须判失败并审计。
- **无 trace 归因**：没有轨迹只能猜；先看证据再改。
- **把 AppFunctions 当国内方案**：依赖 Android 16 + Google 生态，不能作为主路径。
- **训练/测试同源**：同一 App/模板/近似截图跨集合，分数虚高。
- **只调生成不修检索**：RAG 召回差时，改提示词是白费劲。

---

## 13. 术语表

| 术语 | 说明 |
|---|---|
| Agent Loop | 模型 → 工具调用 → 执行 → 观察 → 再推理的有界循环 |
| Harness / Runtime | 围绕模型的执行系统：权限、状态、校验、重试、审批、观测、预算 |
| Router | 决定端侧/云端/工具/追问的策略组件 |
| SLM / LLM | 小语言模型 / 大语言模型 |
| GGUF | llama.cpp 使用的模型格式 |
| KV Cache | 缓存历史 K/V，避免每步重算；推理显存大头 |
| Prefill / Decode | 预填充（并行吃算力）/ 解码（串行吃带宽） |
| TTFT / TPOT | 首 token 时延 / 每 token 时延 |
| Tool Calling | 模型输出结构化工具调用请求，由运行时执行的机制 |
| Action Manifest | 声明式工具/动作清单，跨平台生成适配器 |
| MCP | 工具/数据的统一接入协议（Tools/Resources/Prompts） |
| AppFunctions | Android 16 平台 API + Jetpack，让 App 作为端侧 MCP Server（国内受限） |
| Grounding | 把自然语言指令定位到屏幕控件/坐标 |
| take_over | 需要用户接管（登录、验证码、支付、实名等） |
| RAG | 检索增强生成 |
| 四道门 | 白名单 → 参数校验 → 权限检查 → 风险分级 |
| 幂等键 | 稳定派生的去重键，保证重复执行与一次等价 |
| fail closed | 校验/审批出错时默认拒绝 |
| DPO / RLHF | 偏好对齐方法 |
| PRM / ORM | 过程奖励模型 / 结果奖励模型 |
| Rubric | 分档评分标准 |
| OTel GenAI | OpenTelemetry 生成式 AI 语义约定 |

---

## 14. 参考来源

- [AppFunctions 概览 | Android Developers](https://developer.android.google.cn/ai/appfunctions)
- [MNN 文档：大语言模型与 Android QNN](https://mnn-docs.readthedocs.io/en/latest/transformers/llm.html)
- [openbmb/minicpm-v4.6 - Ollama](https://ollama.com/openbmb/minicpm-v4.6)
- [Qualcomm AI Hub GenieX Android Quickstart](https://geniex.aihub.qualcomm.com/en/run/android/quickstart)
- [MediaTek 携手阿里通义千问完成 Qwen3 端侧部署](https://developer.mediatek.com/ai/681dc0083648cc23f27eae09.html)
- [MindSpore Lite 官网](https://www.mindspore.cn/lite/?version=r2.1)
- [Paddle Lite 移动端/嵌入式部署文档](https://www.paddlepaddle.org.cn/documentation/docs/zh/2.5/guides/infer/mobile/mobile_index_cn.html)
- [Intents Kit（意图框架服务）介绍 - HarmonyOS](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/intents-introduction)
- [小米 Agent 生态平台开启小范围公测（MiClaw）](https://dev.mi.com/xiaomihyperos/announcement/detail?id=41)
- [App Actions on Windows Overview - Microsoft Learn](https://learn.microsoft.com/en-us/windows/ai/app-actions/)
- [Develop for Shortcuts and Spotlight with App Intents - WWDC25](https://developer.apple.com/videos/play/wwdc2025/260/)
- [How tool use works - Claude Platform Docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)
- [如何通过 Function Calling 实现工具调用 - 阿里云百炼](https://help.aliyun.com/zh/model-studio/qwen-function-calling)
- [Do I Need the Cloud? Uncertainty-Aware Step-Level Handoff for Small Language Model Agents（StepGate）](https://arxiv.org/html/2610.07816)
- [Generation-Gated Cascaded Routing for Large Language Models（GenGate）](https://aclanthology.org/2026.emnlp-main.2071.pdf)
- [Pro-Router: Token-Aware Progressive Model Routing for Adaptive Edge-Cloud Collaboration](https://arxiv.org/pdf/2608.28726v1.pdf)
- [ColorGUI Technical Report: A Robust Real-Device Mobile GUI Agent](https://arxiv.org/html/2612.18323v1)
- [Mobile-Agent-v3.5: Multi-platform Fundamental GUI Agents](https://arxiv.org/html/2602.16855v1/)
- [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401)
- [统信桌面操作系统 V25 发布（智能体服务层）](https://uniontech.com/m/news-info/2877.html)
