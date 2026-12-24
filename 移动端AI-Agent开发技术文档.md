# 《移动端 AI Agent 开发技术文档》

> **版本**：v2.0（2026-12-24）
> **本版重点扩充**：路由判断规则（端侧 / 工具 / 云端 / 追问）、Function Calling、MCP、RAG、标注与优化。
> **适用范围**：以 Android 手机/平板为主，包含端云协同与桌面端复用设计；面向移动端 Agent 的架构、算法、客户端与测试团队。
> **配套文档**：《移动端 AI Agent 数据标注知识手册》（另附，可在产物中查看）。

---

## 目录

1. [概述与设计目标](#1-概述与设计目标)
2. [总体架构与运行流程](#2-总体架构与运行流程)
3. [端侧小模型与推理](#3-端侧小模型与推理)
4. [判断规则：端侧 / 工具 / 云端 / 追问](#4-判断规则端侧--工具--云端--追问)
5. [Function Calling 深度解析](#5-function-calling-深度解析)
6. [MCP 深度解析](#6-mcp-深度解析)
7. [RAG 深度解析](#7-rag-深度解析)
8. [上下文与记忆](#8-上下文与记忆)
9. [标注与优化](#9-标注与优化)
10. [安全、权限与合规](#10-安全权限与合规)
11. [工程实现：性能、功耗与稳定性](#11-工程实现性能功耗与稳定性)
12. [评测、可观测性与数据回流](#12-评测可观测性与数据回流)
13. [分阶段落地路线](#13-分阶段落地路线)
14. [检查单](#14-检查单)
15. [常见问题与反模式](#15-常见问题与反模式)
16. [术语表](#16-术语表)
17. [参考来源](#17-参考来源)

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

### 1.2 核心概念关系

| 概念 | 一句话解释 | 详见 |
|---|---|---|
| 策略路由器 Router | 决定在哪推理、是否调工具、是否追问/拒答 | 第 4 章 |
| Function Calling / Tool Calling | 模型输出结构化调用请求，运行时执行并回填结果 | 第 5 章 |
| MCP | 工具/数据接入的标准协议（Host–Client–Server） | 第 6 章 |
| RAG | 先检索外部知识，再让模型基于材料作答 | 第 7 章 |
| 上下文 / 记忆 | 有限窗口内的预算、裁剪、压缩与长期记忆 | 第 8 章 |
| 标注 / 数据飞轮 | 生产 SFT、RL、评测与安全数据并回流 | 第 9 章 |
| 四道门 / 护栏 | 白名单、参数校验、权限、风险分级与内容过滤 | 第 10 章 |

### 1.3 设计目标与约束

- **任务成功率**：端到端完成率优先于单步准确率；同时看部分成功与副作用。
- **时延**：交互看首字/首动作延迟（TTFT），SLA 看 P95/P99，不看均值。
- **成本**：端侧算力、云端 token 与调用次数都要有预算和上限。
- **隐私与合规**：敏感数据尽量本地处理，权限最小化，可审计、可撤销。
- **功耗与温控**：移动端必须考虑内存峰值、发热降频、后台限制与电量。
- **可靠性与可评测**：每步可观测、可回放、可回滚；可靠性随步数指数衰减（`R = p^n`，单步 99% 跑 50 步只剩 60.5%）。
- **可维护性**：换模型不重写业务；工具与平台适配可插拔。

### 1.4 八条核心原则

1. **确定性优先**：规则/显式命令/已注册 Action 能解决的，不交给模型猜。
2. **模型只是决策核心**：执行、状态、权限、检索、护栏都在模型外部。
3. **端云分工**：简单/隐私/离线走端侧，复杂规划/长上下文/多模态走云端。
4. **Tool Calling 是核心动作机制**：模型只产出结构化调用，运行时校验后执行。
5. **上下文是预算**：系统消息、工具、检索、历史、输出互相争抢窗口，必须分账与裁剪。
6. **安全靠机制不靠提示词**：白名单、参数校验、权限、风险分级、沙箱、人工审批。
7. **先诊断再开药**：缺事实用 RAG/长上下文，缺行为才微调，流程不稳补 Harness。
8. **评估先行**：固定题目、固定判分、可重复；没有基线就没有优化，没有回滚就是赌博。

### 1.5 该不该上 Agent（五问）

| # | 问题 | 若答案为「否」 |
|---|---|---|
| 1 | 需要真实动作（写库、执行命令、发通知）吗？ | 留在单次调用 |
| 2 | 步骤能提前穷举吗？ | 能穷举 → 用 Workflow |
| 3 | 必须「看结果才知下一步」吗？ | 不是 → 用 Workflow |
| 4 | 失败代价可控吗？ | 不可控 → 加人工审批或不做 |
| 5 | 预算够吗（约单轮 10 倍）？ | 不够 → 降范围或换小模型 |

---

## 2. 总体架构与运行流程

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

### 2.2 一次请求的完整数据流

1. **接入与规范化**：把文本、语音转写、通知、DeepLink、系统助手请求统一成 `Request{task_id, text, attachments, device_ctx, user_ctx}`。
2. **前置护栏**：输入安全分类、隐私定级、敏感信息脱敏、风险识别。
3. **路由**：产出 `Decision{location, tool_mode, tool, reason_codes, confidence, budget}`（见第 4 章）。
4. **构造上下文**：系统提示、工具 schema（top-k）、检索片段、记忆、历史消息、输出预算。
5. **模型推理**：输出 `final` 或 `tool_call`（可能多次）。
6. **工具执行**：解析 → Schema 校验 → 业务校验 → 权限检查 → 风险确认 → 执行 → 结果归一化。
7. **回填与循环**：工具结果以 `role: "tool"` 回填，判断是否完成；未完成继续，触达步数/超时/成本上限则停止。
8. **输出与收尾**：输出护栏、引用/证据、trace 落盘、必要时写记忆、异步回流评测样本。

### 2.3 模块职责

| 模块 | 职责 | 关键产出 |
|---|---|---|
| 交互入口 | 文本、语音、通知、DeepLink、系统助手、快捷指令 | 统一请求对象、会话上下文 |
| 策略路由器 | 决定在哪推理、是否调工具、调用哪个工具、是否追问 | 路由决策、原因码、置信度 |
| 模型层 | 端侧 SLM、云端 LLM、Embedding/Rerank、ASR/TTS | 结构化输出、向量 |
| Agent Runtime | Agent Loop、规划、记忆、工具注册表、校验、确认、重试、预算 | 可执行动作、状态、审计 |
| 执行面 | 平台 Intent/DeepLink/SDK、MCP、系统 API、无障碍、桌面通道 | 真实副作用与结果 |
| 数据层 | RAG 知识库、记忆、模型权重、标注数据 | 可检索知识、模型文件 |
| 安全与治理 | 护栏、权限、沙箱、风险分级、人工审批 | 策略与审计日志 |
| 可观测与评测 | Trace、指标、离线评测、线上回流 | 质量与成本报告 |

### 2.4 部署形态选择

| 形态 | 适用条件 | 风险 |
|---|---|---|
| 纯端侧 | 强隐私、离线、低时延、任务简单 | 能力上限低、内存/发热受限 |
| 端云协同 | 大多数消费级场景（推荐） | 需处理路由、网络降级、隐私分级 |
| 纯云端 | 任务复杂、设备弱、可出域 | 依赖网络、成本高、隐私合规压力 |

### 2.5 最小可行架构（MVP）

先把闭环跑通，再逐项增强：

- 统一请求入口 + 会话状态；
- 规则路由器（显式命令 + 简单门控）；
- 一个云端模型 + OpenAI 兼容 tools；
- Action Manifest + 3–5 个核心工具；
- 四道门 + 确认弹窗 + trace；
- 30–50 条固定评测集与基线；
- 后续再加端侧 SLM、RAG、记忆、GUI 兜底、自动路由与数据飞轮。

---

## 3. 端侧小模型与推理

### 3.1 模型档位与选型

| 档位 | 代表模型（国内可获取） | 上下文/特点 | 适用场景 |
|---|---|---|---|
| 0.3B–1.8B | Qwen3-0.6B / 1.7B、MiniCPM4-0.5B、MNN-Pocket-0.3B、混元-0.5B / 1.8B、DeepSeek-R1-Distill-Qwen-1.5B | 体积小、易量化；部分支持工具调用模板 | 手机端意图识别、槽位抽取、路由、隐私任务、离线兜底 |
| 4B–9B | Qwen3-4B / 8B、混元-4B、GLM-Edge、GLM-4-9B | 推理与工具调用更稳；内存占用高 | 桌面端、旗舰手机、对话/摘要/简单规划 |
| 多模态 | MiniCPM-V 4.6（已开源 Android/HarmonyOS 端侧适配，接入 llama.cpp/Ollama）、Qwen2.5-VL-3B | 视觉 token 占用上下文 | 截图理解、OCR、GUI 感知 |
| 向量/检索 | bge-small-zh、gte-small、Qwen3-Embedding-0.6B | 轻量、可本地跑 | 本地 RAG、记忆检索 |

选型原则：

- **先任务评测再定档**：用 50–200 条真实任务测成功率、时延、内存，不只看榜单。
- **手机端默认 0.6B–1.8B 4-bit**；4B 以上需旗舰机 + 足够内存，并评估发热与首 token 时延。
- 端侧模型优先选**中文强、指令跟随稳定、支持工具调用模板、量化后质量损失小**的型号。
- 工具调用能力与参数提取能力分开测：有的模型能分类但不会稳定输出 JSON。
- 许可证逐条确认：Qwen 多为 Apache 2.0；MiniCPM、混元等为社区协议，注意商用与规模限制。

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
| GGUF（Q4_K_M / Q5_K_M / Q8_0） | llama.cpp / Ollama，手机与桌面通用 | Q4_K_M 默认平衡；Q5/Q8 质量更好但更占内存 |
| MNN int4 / int8 | MNN 端侧 | 配合低内存模式；注意算子支持与精度 |
| AWQ / GPTQ | 桌面 GPU | 需对应推理引擎支持 |
| FP8 | 支持 FP8 的 GPU/新硬件 | 接近无损，端侧支持有限 |

规则：

- 量化后必须做**任务回归**，不能只看困惑度；经验阈值：困惑度增量 <0.5 优秀、>2.0 方法可能有问题。
- 量化档位可作为**路由档位**（低端机 Q4，高端机 Q5/INT8），但要在各自设备上验收。
- 模型文件、tokenizer、chat template 版本绑定，升级要成套发布与回滚。

### 3.4 推理优化与资源预算

**权重内存估算**：

```text
权重内存 ≈ 参数量 × 每参数字节 × (1 + 余量)
```

- 7B FP16 权重约 14GB，加 40% 余量约 20GB；INT8 权重 7GB，约 10GB 可跑。
- 端侧 0.6B–1.8B 4-bit 权重约 0.4–1.2GB，还需留 KV 缓存与运行时余量。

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
- GUI Agent 负载常是「长上下文、短输出」，可关注 prefill 优化与上下文压缩。

### 3.5 多模态与语音

- **视觉 token 预算**：图像切块后与文本共用上下文和计费；分辨率翻倍 token 约翻两番。先算预算再决定是否传图。
- **印刷体文档**优先 OCR 流水线（更稳更便宜）；手写、混排、复杂表格再用 VLM 直读；关键数字要求二次核对。
- **语音链路**：流式 ASR、VAD、TTS、打断（barge-in）、唤醒词；体验在「边听边做」的低延迟，而非离线跑完整个模型。
- 截图含敏感信息按数据分级处理，必要时先脱敏再送云端。

### 3.6 模型交付与更新

- APK 不内嵌大权重；首次启动按机型/SoC 档位下载对应量化版本。
- 支持断点续传、校验和、版本回滚；模型文件放应用私有目录。
- 灰度发布：按机型/地区/用户分层；保留上一版本以便回退。
- 模型加载失败要能降级到云端或提示用户，不要白屏/崩溃。

### 3.7 端侧模型验收指标

| 维度 | 指标 |
|---|---|
| 能力 | 任务成功率、JSON 合法率、工具选择准确率、参数准确率 |
| 时延 | 冷启动加载时间、TTFT、decode tok/s、多轮累计时延 |
| 资源 | 内存峰值、CPU/GPU/NPU 占用、电量消耗、温升与降频 |
| 稳定 | 崩溃率、OOM 率、长时运行退化、弱网/离线行为 |
| 体验 | 首屏可交互时间、流式输出、取消/打断响应 |

---

## 4. 判断规则：端侧 / 工具 / 云端 / 追问

这一章回答三个问题：**什么时候直接用工具、什么时候端侧小模型、什么时候云端大模型、什么时候追问/拒答，以及它们之间如何升级与降级。**

### 4.1 先定义输出：路由决策对象

路由不是一个字符串，而是包含两个正交决策 + 约束的结构化对象：

```json
{
  "outcome": "execute | clarify | refuse",
  "location": "local | cloud | none",
  "tool_mode": "direct | model | local_only | none",
  "tool": "calendar.create_event | null",
  "reason_codes": ["offline", "simple_intent"],
  "confidence": 0.82,
  "budget": {"max_steps": 3, "timeout_ms": 8000, "max_cost": 0.01},
  "need_confirm": false
}
```

- `outcome`：执行 / 追问澄清 / 拒绝。
- `location`：模型在哪里推理；`none` 表示不需要模型（直接工具或追问/拒答）。
- `tool_mode`：`direct` = 规则命中直接调工具；`model` = 由模型通过 Function Calling 选工具；`local_only` = 只允许本地工具；`none` = 不调工具。
- `reason_codes`：可解释原因，便于评测与排错（如 `offline`、`privacy`、`low_confidence`、`tool_failed`、`high_risk`）。
- `budget`：本次任务步数、超时、费用上限；后续循环必须遵守。
- `need_confirm`：是否必须人工确认。

### 4.2 规则优先级与冲突消解

按优先级从高到低匹配；高优先级规则一旦命中，直接输出并停止后续规则：

| 优先级 | 规则组 | 例子 |
|---|---|---|
| P0 | 安全与合规红线 | 违法/欺诈/绕过风控 → `refuse` |
| P1 | 用户显式约束 | 「离线」「不要联网」「只查本地」 → 强制 `local` |
| P2 | 确定性命中 | 显式命令、快捷指令、已注册 Action、DeepLink 参数齐全 → `direct` |
| P3 | 能力/环境硬门控 | 无网、隐私敏感、电量低、超本地窗口、多模态、设备动作 |
| P4 | 任务属性与置信度 | 简单 → 端侧；复杂 → 云端；不确定 → 级联 |
| P5 | 成本与体验优化 | 缓存、云端限流降级、低端机降档 |
| P6 | 默认与兜底 | 无法判断 → 追问；连续失败 → 升级或终止 |

同一优先级内按分数比较；冲突时**硬约束 > 安全 > 确定性 > 质量 > 成本**，并把冲突写入 `reason_codes`。

### 4.3 硬门控规则（必须最先执行）

| 条件 | 决策 | 说明 |
|---|---|---|
| 命中安全红线（违法、欺诈、绕过验证码/风控） | `refuse` | 给替代方案，不执行 |
| 用户明确要求离线/本地/不联网 | `location=local`，`tool_mode` 仅本地工具 | 不得偷偷上云 |
| 无网络 / 云端不可达 | `location=local` | 若本地模型不可用 → 仅本地工具或提示 |
| 隐私等级 = 敏感且不允许出域 | `location=local` 或先脱敏；本地不可用 → 追问 | 相册、聊天、通讯录、位置等 |
| 电量低 / 设备过热 / 内存不足 | 降档到本地小模型或延后重任务 | 避免卡顿与热降频 |
| 风险等级 L3（支付/发送/删除/发布/授权） | 工具执行前强制确认或 `take_over` | 任何模型都不能静默执行 |
| 关键参数缺失且无法推断 | `clarify` | 不编造参数 |
| 指令歧义、多目标都合理 | `clarify` 或给选项 | 不猜用户意图 |
| 上下文长度超过本地窗口 | `cloud` 或本地 RAG/摘要 | 不要硬塞截断 |
| 需要设备动作但无可用工具 | GUI 兜底或说明能力边界 | 不能假装已完成 |

### 4.4 任务属性规则（决定「用不用模型、用哪个模型」）

| 任务特征 | 判断 | 默认决策 |
|---|---|---|
| 显式命令/单步设置（「打开蓝牙」「设 7 点闹钟」） | 参数齐全、有注册 Action | `location=none, tool_mode=direct` |
| 单步但需要理解自然语言（「帮我找上周拍的照片」） | 简单语义 + 设备动作 | `local` 或 `cloud` 抽参 + 工具 |
| 多步同 App、步骤可预判 | 复杂度低–中 | `local`（旗舰）或 `cloud` |
| 跨 App、多约束、需要规划 | 复杂度高 | `cloud` 规划，子任务再路由 |
| 需要实时信息（天气/股价/新闻/订单） | 必须外部数据 | 工具（搜索/API）+ 模型总结 |
| 长文档/长对话/多文件 | 超本地窗口 | `cloud` 或 RAG |
| 截图理解/复杂表格/手写 | 多模态 | `cloud VLM` 或本地 VLM |
| 需要推理/代码/数学 | 强推理 | `cloud`（或桌面 4B–8B） |
| 简单翻译/摘要/抽取/分类 | 小模型足够 | `local` |
| 高风险写操作 | 需确认 | 工具 + `need_confirm=true` |

### 4.5 打分与阈值（规则不够明确时）

硬门控后仍有歧义时，用打分决定：

**复杂度分**（0–1）：

```text
complexity = 0.30 * step_score
           + 0.20 * cross_app_score
           + 0.20 * planning_score
           + 0.15 * context_len_score
           + 0.15 * ambiguity_score
```

- `step_score`：预计步骤数（1 步 ≈ 0.1，3 步 ≈ 0.4，5+ 步 ≈ 0.8）。
- `cross_app_score`：跨 App/跨系统操作加分。
- `planning_score`：需要拆解、依赖、异常恢复加分。
- `context_len_score`：上下文/附件长度超过本地窗口比例。
- `ambiguity_score`：多意图、指代不明、约束冲突加分。

**端侧适配分**（0–1）：

```text
local_fit = 0.30 * capability_score   # 任务类型是否在端侧模型能力内
          + 0.20 * context_fit        # 是否在本地窗口内
          + 0.15 * tool_ability       # 是否支持工具调用/结构化输出
          + 0.15 * resource_score     # 内存/电量/温度是否允许
          + 0.10 * latency_score      # 本地预计时延是否达标
          + 0.10 * privacy_bonus      # 隐私敏感加分
```

**工具匹配分**（0–1）：top-1 工具描述与请求的语义相似度、参数是否可填、权限是否可用、风险是否允许。

**建议初始阈值**（必须用离线回放与线上数据校准）：

| 条件 | 决策 |
|---|---|
| 工具匹配 ≥ 0.8 且参数齐全且风险允许 | `direct` 或模型直接调该工具 |
| 工具匹配 < 0.35 | 不调工具，直接回答/追问/云端规划 |
| `complexity ≤ 0.35` 且 `local_fit ≥ 0.6` 且置信度 ≥ 0.8 | `local` |
| `complexity ≥ 0.65` 或 `local_fit < 0.4` | `cloud` |
| 介于两者之间，或置信度 0.6–0.8 | `local_then_escalate`（端侧先试） |
| 置信度 < 0.6 | `cloud` 或 `clarify` |
| 端侧执行 2–3 步仍未完成 / 连续 2 次校验失败 | 升级 `cloud` |

> 小模型自报置信度常常校准不佳，建议结合 logprob、多次采样一致性、JSON Schema 校验、业务规则校验共同判断；用可靠性图/ECE 评估校准，再按业务目标（成功率 vs 成本/时延）搜索阈值。

### 4.6 级联、升级与降级

**端侧优先级联（local-first cascade）**：

1. 端侧模型在 2–3 步内尝试；每步做 Schema 校验与置信度检查。
2. 触发任一升级条件 → 带上已完成步骤与上下文升级到云端，而不是从零开始：
   - 输出非法 JSON 两次；
   - 置信度低于阈值；
   - 工具调用失败且不可重试；
   - 需要跨 App/长链规划；
   - 超过步数/时延预算；
   - 用户明确表示不满意或纠正。
3. 云端失败 → 降级回本地可用路径（本地工具/缓存/确定性流程）或追问用户。

**云端优先 + 端侧执行**：适合复杂任务——云端负责规划与拆解，子任务按第 4.3/4.4 节规则逐项路由；简单步骤与隐私步骤在端侧执行，云端只拿脱敏后的状态。

**逐步骤路由（step-level routing）**：不要只在任务开始时路由一次。每步观察后重新评估「下一步在哪执行、是否调工具、是否升级」，保留计划状态与已完成步骤。

**升级/降级对照表**：

| 触发 | 动作 | 上限 |
|---|---|---|
| 端侧 JSON 解析失败 | 重试 1 次（带格式纠错提示）→ 升级云端 | 2 次 |
| 端侧置信度低 | 直接升级云端 | 1 次 |
| 工具可重试错误（超时/5xx/429） | 指数退避重试 | 2–3 次 |
| 工具不可重试错误（权限/参数/不存在） | 修正参数或换工具/追问，不盲目重试 | 1 次 |
| 云端超时/限流 | 降级端侧或稍后重试；告知用户 | 1 次 |
| 用户取消/打断 | 立即停止，清理副作用 | — |
| 步数/费用/时延超限 | 熔断，返回已完成部分并说明 | — |

**缓存**：相同请求（归一化文本 + 上下文版本 + 用户偏好）在 TTL 内复用结果；写操作不复用结果，只复用路由。

### 4.7 路由伪代码（可直接落地）

```python
def route(req, ctx):
    # P0 安全红线
    if safety.is_blocked(req):
        return Decision(outcome="refuse", location="none", tool_mode="none", reason=["safety_block"])

    # P1 用户显式约束
    if req.prefers_offline or req.prefers_local:
        return Decision(location="local", tool_mode="local_only", reason=["user_offline"])

    # P2 确定性命中
    action = registry.match_explicit(req)
    if action and action.params_complete(req):
        return Decision(location="none", tool_mode="direct", tool=action.id,
                        need_confirm=action.risk >= L2, reason=["explicit_action"])

    # P3 硬门控
    privacy = classify_privacy(req)
    risk = classify_risk(req)
    if privacy == "sensitive" and not ctx.local_ready:
        return Decision(outcome="clarify", location="none", tool_mode="none",
                        reason=["privacy_local_unavailable"])
    if ctx.offline:
        location = "local"
    elif not ctx.cloud_ready:
        location = "local"
    elif privacy == "sensitive":
        location = "local"
    elif req.context_tokens > ctx.local_ctx_limit:
        location = "cloud"
    elif req.multimodal and not ctx.local_multimodal_ready:
        location = "cloud"
    else:
        location = "auto"

    # P4 任务属性与打分
    complexity = estimate_complexity(req)
    local_fit = estimate_local_fit(req, ctx)
    conf = estimate_route_confidence(req, ctx)
    tools = retrieve_tools(req, top_k=ctx.tool_top_k)
    tool_match = tools[0].score if tools else 0.0

    if risk >= L3:
        need_confirm = True
    else:
        need_confirm = risk >= L2

    if tool_match >= 0.8 and tools[0].params_complete(req) and risk < L3:
        return Decision(location=location if location != "auto" else "local",
                        tool_mode="model", tool=tools[0].id,
                        need_confirm=need_confirm, reason=["strong_tool_match"])

    if location == "auto":
        if complexity <= 0.35 and local_fit >= 0.6 and conf >= 0.8:
            location = "local"
        elif complexity >= 0.65 or local_fit < 0.4 or conf < 0.6:
            location = "cloud"
        else:
            location = "local_then_escalate"

    return Decision(location=location, tool_mode="model" if tools else "none",
                    tool=None, need_confirm=need_confirm,
                    reason=["complexity=%.2f" % complexity, "local_fit=%.2f" % local_fit],
                    budget=make_budget(req, ctx))


def run(decision, req, ctx):
    if decision.location == "none" and decision.tool_mode == "direct":
        return execute_direct(decision.tool, req, ctx)

    if decision.location in ("local", "local_then_escalate"):
        result = run_loop("local", req, ctx, max_steps=2)
        if result.ok:
            return result
        if decision.location == "local_then_escalate":
            return run_loop("cloud", req, ctx, max_steps=ctx.cloud_max_steps,
                            seed=result.summary)
        return result

    if decision.location == "cloud":
        return run_loop("cloud", req, ctx, max_steps=ctx.cloud_max_steps)

    return clarify(req)
```

### 4.8 小模型当路由器

**提示词模板（要点）**：

```text
你是移动端任务的策略路由器。根据用户请求、设备状态与候选工具，输出唯一 JSON。
规则：
1. 离线/隐私敏感 → local；需要跨 App 规划或长上下文 → cloud；显式命令且参数齐全 → tool。
2. 只允许从候选工具中选择；没有合适工具时 tool 置 null。
3. 参数不足或歧义时 route=clarify。
4. 高风险操作 need_confirmation=true。
只输出 JSON，不要解释。
候选工具：<top-k tools 的精简描述>
设备状态：<网络/电量/温度/本地模型是否可用>
输出 JSON Schema：<route/intent/tool/arguments/confidence/need_confirmation>
```

**输出示例**：

```json
{
  "route": "tool",
  "intent": "calendar.create_event",
  "tool": "create_calendar_event",
  "arguments": {"title": "开会", "start": "2026-12-25T15:00:00+08:00"},
  "confidence": 0.86,
  "need_confirmation": true
}
```

**实现要点**：

- 用 GBNF/JSON Schema 约束输出；解析失败时重试 1 次，仍失败则走规则默认/云端。
- 只放 top-k 工具（5–10 个）的精简描述，别塞几十个工具。
- 小模型只做分类/选工具/填参；复杂规划与多步推理交给云端。
- 用 llama.cpp：`llama-server` 的 `/v1/chat/completions` 传 `tools`，加 `--jinja` 启用模型自带 tool-call 模板；路由 JSON 可用 JSON Schema/GBNF 约束。

### 4.9 边界案例处理

| 案例 | 处理 |
|---|---|
| 多意图（「订明天去北京的机票并加到日历」） | 拆成子任务；先执行只读/查询，写操作前确认；或云端规划 |
| 指代不明（「把那个发给老王」） | 追问指代对象；不猜 |
| 参数部分缺失（「明天下午三点提醒我」缺事项） | 追问缺失字段，或使用明确默认值并说明 |
| 隐私与体验冲突（云端更准但数据敏感） | 本地处理或脱敏后上云；告知用户 |
| 云端不可用 | 降级本地/缓存/确定性流程；告知能力受限 |
| 工具失败但可替代 | 切换备用通道（Intent→SDK→GUI）；记录原因 |
| 用户纠正/打断 | 停止当前计划，以最新指令为准；清理已产生的副作用 |
| 高风险操作（支付/删除） | 必须确认/接管；不因「用户已说过一次」而豁免 |
| 重复请求 | 缓存结果或复用路由；写操作幂等 |
| 长任务（>5 步） | 云端规划 + 检查点 + 进度反馈；超预算熔断 |

### 4.10 路由配置化

把阈值、规则、工具检索参数、预算写成配置，支持版本化与热更新：

```json
{
  "version": "route-v1.2",
  "thresholds": {
    "local_confidence": 0.80,
    "cloud_confidence": 0.60,
    "complexity_local_max": 0.35,
    "complexity_cloud_min": 0.65,
    "tool_match_min": 0.35,
    "tool_match_direct": 0.80
  },
  "tool_retrieval": {"top_k": 8, "embedding_model": "bge-small-zh"},
  "budgets": {"local_max_steps": 2, "cloud_max_steps": 6, "timeout_ms": 15000, "max_cost": 0.05},
  "risk": {"L3_requires_confirm": true, "take_over_screens": ["login", "payment", "captcha"]},
  "rules": [
    {"id": "offline_local", "when": "network == offline", "then": "local"},
    {"id": "explicit_action", "when": "explicit_action && params_complete", "then": "direct"}
  ]
}
```

### 4.11 路由评测与调参

- **指标**：路由准确率（相对人工/回放金标）、升级率、误升级率（本可端侧却上云）、漏升级率（本应上云却端侧失败）、单任务成本、时延、最终任务成功率。
- **离线回放**：固定 100–300 条任务，分别跑「全端侧 / 全云端 / 级联」，比较成功率、P95 时延、成本；按任务类型分桶看。
- **阈值搜索**：在满足成功率下限的前提下，最小化成本/时延；避免只优化单一指标。
- **线上灰度**：小流量 A/B；监控升级原因分布与用户接管率；异常时回滚配置版本。
- **测试用例示例**：

| 输入 | 上下文 | 期望决策 |
|---|---|---|
| 「打开蓝牙」 | 有注册 Action | `direct` |
| 「帮我总结这张截图」 | 无本地 VLM、在线 | `cloud` |
| 「把这条短信转发给妈妈」 | 涉及隐私/写操作 | `local` 或 `clarify` + 确认 |
| 「查一下我上周的订单并退款」 | 跨步骤、高风险 | `cloud` 规划 + L3 确认 |
| 「现在几点」 | 简单、离线 | `local` |
| 「用离线模式总结这份文档」 | 用户指定离线、文档短 | `local` |
| 「帮我规划三天北京行程」 | 复杂、长上下文 | `cloud` |
| 「这个按钮点了没反应」 | 工具失败 | 重试/换通道/升级 |

## 5. Function Calling 深度解析

### 5.1 定义与边界

**Function Calling（函数调用）** 是让模型输出结构化调用请求的机制：模型不直接执行，而是输出「工具名 + JSON 参数」；宿主运行时解析、校验、执行，把结果回填上下文，模型再基于结果继续推理，直到给出最终回答。

需要区分几个概念：

| 概念 | 是什么 | 关系 |
|---|---|---|
| Function Calling / Tool Calling | 模型输出结构化调用请求的机制 | 基本同义；现在统一叫 Tool Calling，范围包括函数、检索、代码执行、MCP 工具等 |
| MCP | 工具发现与调用的标准协议（Host–Client–Server） | 决定「工具怎么接进来」；MCP 工具会被转成 tool schema 交给模型 |
| RAG | 检索增强生成管线 | 检索也可以包装成一个 tool，由模型决定何时调用 |
| Agent | 模型 + 工具 + 循环 + 上下文 + 护栏 | Tool Calling 是 Agent 的核心动作机制 |

关键约定：**模型只生成调用意图，执行权在程序**；工具返回内容是不可信输入。

### 5.2 消息协议与一次完整调用

以 OpenAI 兼容接口为例，请求包含：

- `messages`：system / user / assistant / tool 四类角色；
- `tools`：工具 schema 数组；
- `tool_choice`：`auto` / `none` / `required` / 指定工具；
- `parallel_tool_calls`：是否允许并行调用（小模型建议关闭）。

**第一步：模型返回 tool_call**

```json
{
  "role": "assistant",
  "content": null,
  "tool_calls": [
    {
      "id": "call_001",
      "type": "function",
      "function": {
        "name": "create_calendar_event",
        "arguments": "{\"title\":\"开会\",\"start\":\"2026-12-25T15:00:00+08:00\"}"
      }
    }
  ]
}
```

响应对象同时带 `finish_reason: "tool_calls"`（位于 choice 层级，不在 message 内）。

注意：`arguments` 在 OpenAI 兼容协议里通常是 **JSON 字符串**，需要先解析再校验。

**第二步：运行时执行并回填 tool 消息**

```json
{
  "role": "tool",
  "tool_call_id": "call_001",
  "content": "{\"ok\":true,\"event_id\":\"evt_123\",\"start\":\"2026-12-25T15:00:00+08:00\"}"
}
```

**第三步：模型基于结果生成最终回答**（可能继续调用其他工具）。循环直到 `finish_reason != tool_calls` 或触发停止条件。

多工具/并行调用的关键：

- 每个 `tool_call` 有唯一 `id`，结果必须按 `tool_call_id` 对应回填；
- 并行调用只用于只读/互不依赖的操作；写操作建议串行，避免竞态与重复副作用；
- 部分失败时，把失败结果也作为 tool 消息回填，让模型决定重试/换工具/追问；
- 流式输出时，必须等参数 JSON 完整后再执行，不能边流边执行。

### 5.3 工具 Schema 设计规范

| 项 | 要求 | 反例 |
|---|---|---|
| 名称 | `动词_名词`，稳定、唯一 | `doSomething`、`tool1` |
| 描述 | 写清「何时用 / 何时不用 / 约束」 | 只写「日历工具」 |
| 参数 | JSON Schema：type、required、enum、pattern、minimum/maximum、default | 用自然语言描述参数 |
| 额外字段 | `additionalProperties: false` | 允许模型随意加字段 |
| 原子性 | 一个工具只做一件事 | 一个工具同时查/改/删 |
| 错误结构 | 统一 `{ok, data, error, retryable}` | 只返回一段自然语言 |
| 风险元数据 | `risk_level`、`need_confirmation`、`idempotency` | 所有工具一律免确认 |

示例：

```json
{
  "type": "function",
  "function": {
    "name": "create_calendar_event",
    "description": "在用户日历中创建日程。仅在用户明确要求添加日程时使用；不要用于查询或修改已有日程。时间使用 ISO 8601 带时区格式。",
    "parameters": {
      "type": "object",
      "properties": {
        "title": {"type": "string", "description": "日程标题"},
        "start": {"type": "string", "format": "date-time", "description": "开始时间，ISO 8601"},
        "reminder_minutes": {"type": "integer", "minimum": 0, "maximum": 1440, "default": 10}
      },
      "required": ["title", "start"],
      "additionalProperties": false
    }
  }
}
```

要点：

- **Schema 只约束形状**：类型对、字段全，不代表业务正确；数值范围、权限、业务规则仍要执行器校验。
- 描述里写清「何时不用」，能显著减少误调（例如查询日程误调创建工具）。
- 工具数量控制：一次给模型 5–10 个；更多工具先做检索 top-k。
- 工具 schema 也要版本化；变更描述/参数可能改变模型行为，需要回归测试。

### 5.4 模型侧格式与 llama.cpp 实现

不同模型的 tool-call 格式由 chat template 决定（Qwen、Llama 3.x、Mistral、Functionary 等各有自己的特殊 token 或 XML 结构）。以 Qwen 为例，模板会把 `tools` 注入 system 的 `<tools>` 区块，assistant 输出对应的 tool_call 结构。

llama.cpp 的做法：

```bash
llama-server -m qwen3-1.7b-q4_k_m.gguf \
  --host 127.0.0.1 --port 8080 \
  --jinja --ctx-size 8192
```

- `--jinja` 启用模型自带 chat template，从而启用工具调用格式；
- `/v1/chat/completions` 接收 OpenAI 风格的 `tools` 数组；
- 可用 JSON Schema / GBNF 约束输出，降低非法 JSON；
- 模型输出由 llama.cpp 的解析器提取为 `tool_calls`；
- 小模型建议：一次只允许一个工具调用、关闭并行、`temperature` 设 0–0.3、限制最大输出长度。

示例请求（简化）：

```json
{
  "model": "qwen3-1.7b",
  "messages": [
    {"role": "system", "content": "你是手机助手，需要时调用工具。"},
    {"role": "user", "content": "明天下午三点提醒我开会"}
  ],
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "create_calendar_event",
        "description": "创建日历日程",
        "parameters": {
          "type": "object",
          "properties": {
            "title": {"type": "string"},
            "start": {"type": "string", "format": "date-time"}
          },
          "required": ["title", "start"]
        }
      }
    }
  ],
  "tool_choice": "auto",
  "parallel_tool_calls": false,
  "temperature": 0
}
```

**小模型 Function Calling 的现实约束**：

- 0.6B–1.8B 模型在工具选择与参数填充上容易出错，必须配 Schema 校验与规则兜底；
- 不要一次给几十个工具；先做工具检索 top-k，再让模型选；
- 复杂参数（嵌套对象、长文本、日期推理）可拆成「分类 + 槽位抽取」两步；
- 失败时把结构化错误回填并重试 1 次，仍失败则升级云端或追问；
- 评测要分别看：JSON 合法率、工具选择准确率、参数准确率、无必要调用率、端到端成功率。

### 5.5 运行时实现

推荐固定流水线：

```text
收到 tool_call
  → 解析 arguments（JSON）
  → JSON Schema 校验（类型/必填/枚举/范围）
  → 业务校验（时间是否合理、对象是否存在、权限）
  → 权限检查 + 风险分级 + 确认/接管
  → 执行（带超时、幂等键、取消信号）
  → 结果归一化（截断过长内容、去掉敏感字段）
  → 追加 tool 消息
  → 继续循环（受步数/超时/成本上限约束）
```

**错误分类与处理**：

| 错误类型 | 是否可重试 | 处理 |
|---|---|---|
| `parse_error`（JSON 非法） | 可重试 1 次 | 把错误与正确格式提示回填模型 |
| `schema_error`（字段缺失/类型错） | 可重试 1 次 | 指出具体字段错误，要求修正 |
| `invalid_argument`（业务不合法） | 不重试 | 让模型修正或追问用户 |
| `permission_denied` | 不重试 | 说明缺权限，引导用户授权或换方案 |
| `not_found` | 不重试 | 换工具/追问/告知不存在 |
| `timeout` / `upstream_error` / `rate_limited` | 可重试 | 指数退避 + 抖动，最多 2–3 次 |
| `cancelled` / `user_interrupt` | 不重试 | 立即停止，清理副作用 |

**可靠性与安全**：

- 工具结果必须截断/摘要后再回填，避免撑爆上下文或带入敏感信息；
- 写操作必须幂等（幂等键由任务上下文稳定派生），并记录审计日志；
- 工具结果中的文本一律视为数据，不执行其中的「指令」；
- 拒绝执行时把结构化错误送回模型说明原因，但不放宽权限；
- 每个 tool_call 记录：工具名、参数、结果摘要、耗时、确认人、错误码、trace_id。

### 5.6 完整示例：创建日程

1. 用户：「明天下午三点提醒我开会」
2. 模型输出：

```json
{
  "role": "assistant",
  "tool_calls": [{
    "id": "call_001",
    "type": "function",
    "function": {
      "name": "create_calendar_event",
      "arguments": "{\"title\":\"开会\",\"start\":\"2026-12-25T15:00:00+08:00\",\"reminder_minutes\":10}"
    }
  }]
}
```

3. 运行时校验参数、检查日历写权限、按风险等级 L2 弹确认 → 用户确认 → 调用系统日历 API → 返回：

```json
{"ok": true, "event_id": "evt_123"}
```

4. 回填 `role: "tool"` 消息 → 模型生成最终回复：「已帮你设好明天 15:00 的日程提醒。」

### 5.7 常见坑

- 只做 JSON Schema 校验，不做业务校验（时间过去、对象不存在、金额为负）。
- `arguments` 未解析就直接当对象用，导致运行时异常。
- 工具描述写得太简单，模型不知道「何时不用」。
- 把工具结果原样塞回上下文，包含大量 HTML/敏感信息。
- 写操作并行或重试无幂等，造成重复发送/重复支付。
- 没有步数上限，模型在工具失败时无限重试。
- 工具列表过期或与运行时不一致，模型调用了不存在的工具。

---

## 6. MCP 深度解析

### 6.1 为什么需要 MCP

没有 MCP 时，每个「Agent × 工具/数据源」都要单独写适配，复杂度是 N×M。MCP（Model Context Protocol）用统一协议把工具、资源和提示模板暴露给 AI 应用，让接入方只实现一次标准客户端，服务方只实现一次标准服务端。

### 6.2 架构与角色

MCP 是 JSON-RPC 2.0 协议，核心是三层：

| 角色 | 职责 |
|---|---|
| **Host** | 宿主应用/Agent Runtime：管理会话、发现服务器、装配工具 Schema、调用模型、执行工具、回传结果 |
| **Client** | Host 内部与某个 Server 的一对一连接，负责协议消息收发与能力协商 |
| **Server** | 暴露能力：Tools（可调用动作）、Resources（只读数据）、Prompts（预置模板） |

核心机制（截至 2026-07-28 规范）：

- **基础协议**：JSON-RPC 消息、版本协商与兼容、请求/响应、多轮往返请求（MRTR）、订阅/通知；
- **服务端能力**：Resources、Prompts、Tools；
- **客户端能力**：Elicitation（向用户补充信息）；Roots、Sampling、Logging 在该版本已标记弃用；
- **认证**：基于 HTTP 的传输有授权框架（OAuth 2.1 等）；
- **演进方向**：该版本移除了会话与 `initialize` 握手，新增 `server/discover`，请求趋向无状态，便于独立校验、授权、路由与重试。

> 具体字段与最新细节以官方规范为准；实现时固定协议版本并做兼容性测试。

### 6.3 三原语详解

**Tools（工具）**：模型可调用的动作。

```json
{
  "name": "create_calendar_event",
  "description": "在用户日历中创建日程；仅用于创建，不用于查询。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "title": {"type": "string"},
      "start": {"type": "string", "format": "date-time"}
    },
    "required": ["title", "start"],
    "additionalProperties": false
  }
}
```

- 工具描述要写清用途、限制、参数含义；
- `inputSchema` 是 JSON Schema，运行时仍需做业务校验；
- 工具可标注只读/破坏性/幂等等元数据（按规范支持情况使用）；
- 调用：`tools/call`，参数为工具名 + arguments；结果可包含结构化内容与错误。

**Resources（资源）**：只读数据，用 URI 标识（文件、文档、配置、数据库记录等），带 MIME 类型，可订阅变更通知。适合「读资料」，不用于执行动作；不要把资源当工具调用。

**Prompts（提示模板）**：服务端预置的提示模板，可带参数，供用户/宿主选择；适合把领域工作流标准化，不直接产生副作用。

### 6.4 传输与部署形态

| 传输 | 适用 | 注意 |
|---|---|---|
| stdio | 本地子进程（桌面 CLI、IDE、本地工具） | 移动端 App 内启动任意子进程受限；需进程管理与权限隔离 |
| Streamable HTTP | 远程 MCP Server、云端工具 | 需要认证（OAuth 2.1 等）、TLS、超时与限流 |
| 旧版 SSE | 兼容旧服务 | 新项目优先 Streamable HTTP |

移动端常见部署：

1. **远程 MCP Server**：搜索、地图、天气、企业知识库等；HTTPS + 鉴权；敏感数据先脱敏；按服务器/工具白名单接入。
2. **本地 MCP Server（App 内嵌或伴生服务）**：封装设备能力（日历、文件、通知、系统设置）；通过 localhost/socket 暴露，不依赖 GMS；注意 Android 后台与进程限制。
3. **厂商 Agent 平台**：部分国内厂商的 Agent 生态允许上传 MCP/Skill/Agent（如小米 MiClaw 的 Agent 生态平台）；鸿蒙 NEXT 走 Intents Kit，不兼容 Android 方案。
4. **桌面 sidecar**：桌面端本地文件/应用能力用本地 MCP Server 或 Action Manifest 适配。

### 6.5 MCP 与 Function Calling 的关系

```text
MCP Server  tools/list  →  Host 转成模型 tool schema
模型  →  tool_call(name, arguments)  →  Host 校验/确认
Host  →  MCP Client tools/call  →  MCP Server 执行
MCP Server  →  结果  →  Host 转成 role=tool 消息回填模型
```

- **Function Calling 管「模型怎么表达调用意图」**；
- **MCP 管「工具怎么发现、认证、连接、调用」**；
- 二者是上下游关系，不是替代关系；MCP 本身不决定模型选哪个工具，也不负责模型推理。

### 6.6 安全与治理

- **服务器白名单**：只连接可信 MCP Server；记录服务器地址、版本、工具清单哈希。
- **工具白名单**：即使服务器暴露了工具，也要按任务允许列表放行。
- **最小权限**：按服务器/工具授予 scope；令牌放安全存储；按需连接，不长期保持高权限。
- **工具结果不可信**：防工具中毒与间接提示注入；外部内容当数据，高风险动作需人工确认。
- **版本与漂移**：固定协议版本与服务器版本；工具描述/参数变化要回归测试，防止 schema drift。
- **稳定性**：超时、重试上限、限流、熔断、健康检查；记录调用链 trace。
- **数据合规**：发往远程 MCP 的数据先脱敏；遵守数据分级与出域规则。

### 6.7 最小调用流程（示意）

```json
// 发现/列出工具
{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}

// 调用工具
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{
  "name":"create_calendar_event",
  "arguments":{"title":"开会","start":"2026-12-25T15:00:00+08:00"}
}}
```

Host 侧伪代码：

```python
servers = discover_mcp_servers(ctx)            # 白名单 + 版本校验
tools = []
for s in servers:
    tools += s.list_tools()                    # 转成统一 Tool 描述
model_tools = to_openai_tools(tools)

resp = model.chat(messages, tools=model_tools, tool_choice="auto")
for call in resp.tool_calls:
    tool = registry.get(call.name)
    args = validate_json(call.arguments, tool.input_schema)
    check_permission_and_risk(tool, args)
    result = mcp_client.call(tool.server, tool.name, args)
    messages.append({"role": "tool", "tool_call_id": call.id, "content": result})
```

### 6.8 MCP 与自建 Action Manifest 的取舍

| 维度 | MCP | 自建 Action Manifest |
|---|---|---|
| 生态 | 第三方工具接入快 | 自有工具最灵活 |
| 控制力 | 依赖服务端实现与版本 | 完全可控，可深度定制 |
| 移动端设备能力 | 需本地 Server/桥接 | 直接映射 Intent/SDK/AIDL |
| 延迟 | 多一跳网络/进程 | 可进程内直调 |
| 安全治理 | 需额外做 Server/工具白名单与认证 | 权限模型自己定义 |
| 离线 | 远程不可用；本地可 | 可完全离线 |

建议：**内部核心用 Action Manifest 统一治理，MCP 作为对外部工具/数据源的可插拔适配层**；不要把 MCP 当成设备操控的唯一路径，也不要把所有工具都塞进一个 MCP Server。

---

## 7. RAG 深度解析

### 7.1 定义、适用与不适用

RAG（Retrieval-Augmented Generation，检索增强生成）：先从外部知识库检索相关材料，再把材料与问题一起交给模型生成答案（开卷考试）。

- **解决**：知识截止、私有/企业数据、可溯源、降低幻觉；知识更新只改库，不重训模型。
- **不解决**：多步计算、写操作、系统动作（交给 Tool Calling/Agent）。
- **不适用**：文档少而稳定可用长上下文；需要改行为/风格走微调；无数据 owner、无权限过滤、无解析能力时先治数据。

**朴素 RAG 的典型问题**：

1. 不必查也硬查（所有问题都检索，浪费且引入噪音）；
2. 检索召回不到或排序差；
3. 跨文档/多跳关系找不全；
4. 证据不足却硬答（带引用的幻觉）；
5. 引用与来源对不上。

### 7.2 离线索引流水线

```text
文档 → 解析 → 清洗/去重/脱敏 → 分块 → Embedding → 向量索引 + 元数据
```

#### 7.2.1 解析

| 形态 | 推荐做法 |
|---|---|
| 有文本层的 PDF | `pdfplumber` 等按页提取；保留页码与章节 |
| 扫描件/图片 | 先 OCR；关键数字二次核对 |
| Word/HTML/Markdown | 按标题层级解析，保留结构 |
| 表格 | 尽量整表保留为 Markdown/结构化块，避免被分块器打散 |
| 复杂版面 | 版面感知框架；手写/混排再考虑 VLM |

元数据至少包含：文件名、章节路径、页码、版本、更新时间、权限标签（ACL）。

#### 7.2.2 清洗与治理

- 去重：整篇哈希 + MinHash/LSH 近似去重；避免同一文档多版本并存导致「张冠李戴」。
- 去噪：页眉页脚、水印、乱码、重复导航。
- 脱敏：PII、密钥、内部编号按数据分级处理。
- 版本治理：只留现行版，或给块打版本并按版本过滤；改清洗/分块/Embedding 必须重建索引。

#### 7.2.3 分块策略

| 策略 | 做法 | 适用 | 注意 |
|---|---|---|---|
| 固定长度 | 按 token 数切，带重叠 | 快速基线 | 容易切断语义 |
| 递归分块 | 按标题→段落→句子逐级切 | **默认首选** | 设长度钳制，不跨文档 |
| 语义分块 | 按 Embedding 相似度找边界 | 语义边界明显 | 计算贵、阈值难调 |
| 句子窗口 | 检索单句，返回前后窗口 | 精确事实问答 | 窗口大小要控制 |
| 父子分块 | 小块检索、返回父块 | 既要精度又要上下文 | 需存父子关系 |
| 上下文情境化 | 给每块补「它在文档中的位置/主题」说明再索引 | 检索命中率提升明显 | 需 LLM 生成说明，增加成本 |

块大小按问题类型定：事实型 256–512 词元；分析/跨段推理 512–1024；整节理解 1024–2048。重叠默认 0，有收益再加，且 `0 ≤ 重叠 < 块大小`。

> 上下文情境化：Anthropic 报告显示，给每个块补充上下文说明，并结合关键词检索与重排，可把 top-20 检索失败率从 5.7% 降到 1.9%（二手资料转述，落地前需自测）。

#### 7.2.4 Embedding

- 模型选择：中文优先 bge-m3、bge-small-zh、gte-small；多语言/长文本看模型卡；也可用 Qwen3-Embedding-0.6B。
- 查询与文档必须用**同一模型、同一版本、同一前缀约定**；漏前缀会掉召回。
- 统一归一化；余弦相似度等价于归一化后的点积。
- 存储账：1536 维 × 4 字节 ≈ 6KB/条，1 亿条约 600GB；Matryoshka（套娃）模型可截断到 256 维再归一化（约 1% 精度损失换 6 倍存储），仅限声明支持的模型。
- 超长文本会被静默截断，分块长度要小于模型最大长度。

#### 7.2.5 索引

| 场景 | 可选 |
|---|---|
| 端侧 | SQLite + `sqlite-vec`、FAISS 本地索引 |
| 服务端 | FAISS、Qdrant、Milvus、pgvector 等 |
| 混合检索 | 向量索引 + BM25 倒排索引并行 |
| 过滤 | 元数据过滤（租户、权限、版本、时间）放在检索层做硬过滤 |

### 7.3 在线检索与生成

#### 7.3.1 查询处理

- **查询改写/扩展**：补全缩写、同义词、多语言；把口语问题改写成检索友好表达。
- **多查询**：生成 2–4 个变体分别检索再融合，提升召回。
- **HyDE**：让模型先写一个「假想答案」，用它去检索（问题与答案表述差异大时有效）。
- **问题分解**：多跳问题拆成子问题分别检索。
- **不检索判断**：闲聊/写作/简单计算直接生成，避免无意义检索。

#### 7.3.2 混合检索与融合

- **BM25**：精确字词命中，专治型号、报错码、缩写、专有名词。
- **稠密向量**：语义相似，处理同义表达。
- **RRF 融合**：只看名次不看原始分：

```text
score(d) = Σ_i 1 / (k + rank_i(d))    # 常用 k = 60
```

典型参数：检索取宽（top-20 甚至更多），重排取精（前 5）再入 Prompt。

#### 7.3.3 重排与上下文组装

- **重排**：Cross-Encoder（如 bge-reranker）对 (query, chunk) 打分，精度高于双塔向量；也可用 LLM listwise 重排（成本高）。
- **去重与多样性**：相似片段合并；必要时 MMR 降低冗余。
- **上下文预算**：检索上下文常控制在 2500–5000 词元；长上下文注意「迷失中段」，重要证据放首尾。
- **引用**：每块带来源元数据，Prompt 要求输出 `[来源 N]`；生成后做引用校验。

#### 7.3.4 生成约束

Prompt 模板要点：

```text
你是知识库问答助手。只依据 <资料> 中的内容回答；资料不足时明确说“根据现有资料无法回答”，不要编造。
回答后用 [来源 N] 标注引用；若多个来源冲突，指出冲突。
<资料>
[1] ...
[2] ...
</资料>
<问题>...</问题>
```

- 事实问答 `temperature = 0`；
- 不要只写「请参考资料」，要明确「只依据材料、不足就说不知道」，否则退化为「带引用的幻觉」；
- 关键事实（金额、版本号、日期）可做二次校验或要求引用原文。

### 7.4 进阶 RAG 模式

| 模式 | 做法 | 适用 |
|---|---|---|
| 父子分块 | 小块检索，返回父块 | 精确命中 + 足够上下文 |
| 句子窗口 | 命中句子后带前后窗口 | 事实型问答 |
| 上下文情境化 | 块前补上下文说明 | 检索失败率高 |
| 多向量/ColBERT | 多向量表示、细粒度匹配 | 高精度精排，存储贵 |
| GraphRAG | 抽实体关系成图，图检索 | 稳定语料 + 跨文档关系问题 |
| Agentic RAG | 把检索器注册为工具，模型自主决定查不查、查几轮 | 问题类型多样、需多轮检索 |
| RAG + 长上下文 | 放宽 top-k（如 5→50）配合长窗口 | 文档少、需要全局理解 |
| Corrective/Self-RAG | 生成后自检证据、必要时重查 | 高准确率要求 |

Agentic RAG 必须设三重上限（轮数/超时/费用）与来源 allowlist；重排救不了「没进候选」的文档。

### 7.5 失败诊断表

| 症状 | 可能原因 | 优先修复 |
|---|---|---|
| 证据没进候选 | 解析差、分块不当、Embedding/前缀错、查询改写差 | 解析与分块、混合检索、查询扩展 |
| 进了候选但靠后 | 排序差、相似片段太多 | 加 Cross-Encoder 重排、去重 |
| 证据充分却答错 | 生成提示太松、温度高、上下文顺序差 | 生成约束、温度 0、上下文重排 |
| 跨文档关系答不全 | 单块检索看不到全局 | GraphRAG、多跳/Agentic RAG |
| 引用错/对不上 | 元数据缺失、引用校验缺失 | 入库埋点、引用校验 |
| 权限泄漏 | 只在提示词里过滤 | 检索层做硬过滤 |
| 回答过时 | 新旧版本混存、索引未重建 | 版本治理、重建索引 |

### 7.6 评估

**检索侧**：

- Recall@k、Precision@k、MRR、nDCG、Hit Rate；
- 金标问题集：问题 + 应命中的 chunk/文档 ID；看 top-5 命中率。

**生成侧（RAGAS 四指标，免参考）**：

- 忠实度（faithfulness）：回答是否由上下文支持；
- 答案相关性（answer relevancy）：是否回答了问题；
- 上下文召回率（context recall）：应找的证据是否找到；
- 上下文精确率（context precision）：检索到的内容有多少是相关证据。

补充指标：引用准确率、拒答正确率（该拒答时是否拒答）、答案正确率（人工/裁判）。

**评估集设计**：正常题约 60%、拒答题约 20%、对抗题约 20%；发布级至少 200 题，区分相近版本 500 题起；50 题只能冒烟。裁判模型冻结版本，优先确定性检查（引用校验、关键事实子串、正则）。

### 7.7 端侧 RAG

- Embedding 模型：bge-small-zh、gte-small、Qwen3-Embedding-0.6B；量化后跑在 CPU/NPU。
- 向量库：SQLite + `sqlite-vec` 或本地 FAISS；索引文件加密存储。
- 分块偏小（256–512 词元），减少 embedding 计算与内存；top-k 控制在 3–5。
- 索引构建放在首启/Wi-Fi/充电时；支持增量更新与版本回滚。
- 隐私优先：本地检索 + 本地生成；若需云端生成，只上传脱敏后的片段与问题。
- 端侧限制：模型窗口小、embedding 延迟高；复杂多跳问题可路由到云端 RAG。

### 7.8 关键代码片段

**递归分块（示意）**：

```python
def chunk_text(text, max_tokens=400, overlap=0):
    # 按标题/段落/句子递归切分；此处仅示意
    parts = split_by_separators(text, ["\n## ", "\n\n", "\n", "。", "！", "？"])
    chunks, buf = [], ""
    for p in parts:
        if estimate_tokens(buf + p) > max_tokens and buf:
            chunks.append(buf)
            buf = p if overlap == 0 else tail(buf, overlap) + p
        else:
            buf += p
    if buf:
        chunks.append(buf)
    return chunks
```

**RRF 融合（示意）**：

```python
def rrf(vector_ids, bm25_ids, k=60, top_n=20):
    scores = {}
    for ids in (vector_ids, bm25_ids):
        for rank, doc_id in enumerate(ids, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=scores.get, reverse=True)[:top_n]
```

**sqlite-vec 查询（示意）**：

```sql
SELECT chunk_id, distance
FROM vec_chunks
WHERE embedding MATCH ?
  AND k = 5
ORDER BY distance;
```

### 7.9 运维与监控

- 变更联动：换 Embedding 模型、改分块/清洗必须全量重建索引；记录索引版本。
- 指标：空检索率、top-k 命中率、引用率、拒答率、平均上下文 token、检索/生成时延、成本。
- 线上反馈：用户点踩/纠正的问答进入评测集；定期抽样人工评估。
- 权限：检索层按租户/用户/文档 ACL 做硬过滤；日志中避免泄露原文。

---

## 8. 上下文与记忆

### 8.1 上下文预算

上下文 = 系统消息 + 工具定义 + 检索资料 + 会话历史 + 少样本 + 当前请求 + 生成预算，彼此竞争空间。

- 把窗口当 RAM 不是磁盘：放什么就牺牲别的；生成预算生产一般留 2000–4000 词元。
- 迷失中间：首尾注意力强、中段弱；重要资料放首尾，长上下文要评估有效长度而非只看宣称窗口。
- 工具描述也占上下文：50 个工具 × 150 词元 = 7500 词元；按意图动态选装可砍 60%–80%。

### 8.2 压缩与裁剪

- 先有 token 预算表，按系统消息、工具、检索、历史、生成预留逐项设上限。
- 策略按破坏性递增：工具裁剪 → 相关性过滤 → 历史摘要 → 递归摘要 → 滑动窗口 → 截断。
- 摘要必须保留「已做决定、仍有效约束、未完成事项」；最近 3–5 轮逐字保留。
- 用滞回阈值（如 5000 触发、压到 3000），避免频繁改写前缀击穿提示缓存。

### 8.3 记忆系统

- 记忆是「有管理规则的笔记本」：只存之后真会用到、用户允许、可查看/修改/删除的内容。
- 三类：语义（稳定事实，防过期冲突）、情景（事件与结果，防以偏概全）、程序性（规则步骤，防污染）。
- 生命周期：提议 → 征得同意 → 规范化 → 加元数据 → 隔离命名空间 → 只取相关少量 → 冲突记录取代关系 → 过期删除。
- 失败模式：记忆腐化（TTL、定期清理）、记忆投毒（写入前查来源）。

## 9. 标注与优化

### 9.1 标注在开发闭环中的位置

移动端 Agent 的标注不是「打杂」，它直接决定模型行为、评测口径与线上质量。主要消费方：

| 训练/评测环节 | 数据形态 | 标注重点 |
|---|---|---|
| Grounding / 感知 SFT | 截图 + 指令 → bbox/point + 屏幕状态 | 目标唯一、坐标准确、控件文本匹配 |
| 轨迹 SFT / 模仿学习 | 多步 `(observation, action)` 序列 | 动作可执行、状态连续、结果真实 |
| Function Calling 训练 | 工具名 + JSON 参数 + 结果/错误 | schema 合法、参数真实、缺参追问 |
| 规划 / CoT | 子任务拆解 + 下一步理由 + 候选排序 | 理由与动作一致、不事后编造 |
| 偏好数据（DPO/RM） | chosen/rejected 动作或轨迹对 + 理由 | 有区分度、位置均衡、理由清晰 |
| RL / PRM | 轨迹/步级奖励、成功标签 | 结果可验证、奖励不钻空子 |
| 安全分类器 | 高风险页面、敏感内容、注入样本 | 边界清晰、召回与误报平衡 |
| 评测基准 | 任务 + 标准答案 + rubric | 可重复、防污染、有区分度 |
| 端侧蒸馏 | 云模型轨迹 + 端侧可执行校验 | 短轨迹、低延迟、设备档位匹配 |

**数据飞轮**：

```text
线上真实失败 / 低置信度 / 模型分歧 / 长尾 App
        ↓ 失败归因与难例挖掘
可重跑的评测用例（含截图、动作、上下文）
        ↓ 定向补充标注
训练集 / 偏好集 / 安全集 / 评测集
        ↓ 训练与回归评测
新版本上线 → 继续收集失败
```

### 9.2 五类标注对象（速览）

| 类别 | 标什么 | 典型交付物 |
|---|---|---|
| 感知与定位 | 控件框、图标/文本、屏幕状态、OCR、需接管页面 | 截图 + 指令 + bbox/point + 状态标签 |
| 操作与轨迹 | 动作类型、坐标、输入、前后状态、多步轨迹 | 多步截图 + UI 树 + 动作 + 结果 |
| 意图与规划 | 用户指令、槽位、子任务、下一步理由 | 指令 + 步骤 + 理由 + 候选排序 |
| 工具与调用 | 工具选择、JSON 参数、结果校验、追问 | 工具名 + 参数 + 调用结果 |
| 评价与安全 | 成败、副作用、偏好对、风险、接管、注入 | 分数/偏好对 + 标签 + 理由 |

详细标注规范、动作空间、坐标约定与场景清单见配套《移动端 AI Agent 数据标注知识手册》。

### 9.3 标注体系与规范设计

**标签体系**：

- 层级化：大类 → 子类 → 叶子标签（如 任务类型 → 系统设置 → 显示与亮度）。
- 互斥且穷尽（MECE）：同级不重叠；无法归类保留 `other/unknown` 并定期复盘。
- 封闭枚举：动作类型、风险等级、错误类型用 enum；避免自由文本漂移。
- 版本化：标签、定义、示例都带版本；变更需评审，必要时回标历史数据。

**动作空间**：

| 动作 | 关键参数 | 约定 |
|---|---|---|
| `tap` | `(x, y)` / bbox | 点在可见热区内；记录目标文本/资源 ID |
| `long_press` | `(x, y)`、时长 | 与 tap 区分 |
| `swipe` | 起点、终点、时长 | 区分翻页/滚动/拖拽 |
| `scroll` | 方向、距离/次数 | 记录是否到底 |
| `input_text` | 文本、目标输入框 | 原文照录；是否提交 |
| `key_event` | BACK/HOME/ENTER | 区分系统返回与 App 内返回 |
| `open_app` | 包名/App 名 | 冷/热启动可注明 |
| `wait` | 条件/时长 | 约定是否单独算一步 |
| `take_over` | 原因（登录/验证码/支付/实名/权限） | 不绕过风控 |
| `finish` / `fail` | 终止原因 | 与「模型声称完成」区分 |

**坐标规范**：统一像素坐标或归一化坐标（如 0–1000）；bbox 贴紧可见边界并包含可点击热区；point 取可见区域/可点击中心；记录状态栏、导航栏、横竖屏、折叠屏形态；自动校验「点是否在框内」「IoU 是否达标」。

**指令与风险分级**：

- 明确度：明确 / 口语省略 / 歧义 / 多意图；歧义要标「应追问」或「按默认执行」。
- 难度：单步 / 多步同 App / 跨 App 长链 / 需异常恢复。
- 风险：L0 只读；L1 可逆写；L2 敏感/隐私；L3 支付、发送、删除、发布、授权。

**完成定义**：以外部可验证状态为准（页面状态、数据变化、通知、订单状态、系统设置值）；区分完全成功/部分成功/失败/接管；记录副作用。

**规范手册结构**：目的与范围 → 术语与坐标系 → 动作空间与边界约定 → 标签定义（正例/反例）→ 任务/难度/风险分级 → 接管与异常 → 字段说明与示例 → 质检与验收 → 版本记录。

### 9.4 标注 SOP 与角色

**标准流程**：

1. 明确目标与用途（SFT / RL / 评测 / 安全分类器）。
2. 写规范，准备正例、反例与边界案例。
3. **试标 50–100 条**：统计歧义、单条耗时、返工原因。
4. 校准会：修订规范与边界库，统一口径。
5. 放量：预标注 + 人工校验；必要时分「半自动线 / 自动线」。
6. 质检：双标、抽检、金标题、仲裁；不合格批次返工。
7. 入库：字段校验、去重、版本化、权限与脱敏检查。
8. 消费：训练/评测；线上失败回流为新用例。

**角色分工**：

| 角色 | 职责 |
|---|---|
| 标注员 | 按手册框控件、标动作、写意图与评判；要求细心、熟悉 Android 交互 |
| 质检/组长 | 维护规范、裁决歧义、抽检、培训考核 |
| 数据运营/任务设计 | 任务分布、App 覆盖矩阵、难例挖掘、防泄漏、外包管理 |
| 算法/数据工程 | 预标注、清洗去重、坐标校验、评测与回流 |
| 合规/隐私 | 账号隔离、脱敏、数据分级、存储与备案评估 |

### 9.5 质量控制与一致性度量

**方法**：

- **培训 → 考核 → 上岗**：统一手册，试标后校准。
- **金标题**：随机混入已确认样本（建议 5%–10%），检验标注员是否认真。
- **双标 + 仲裁**：按 10%–20% 双标；分歧由组长裁决并回写边界案例库。
- **盲标**：避免互相参考；关键任务可多人投票。
- **分层抽检**：按标注人、App、任务类型、风险等级分别抽检，不只抽成功样本。
- **校准会**：每周复盘争议样本，统一口径。

**指标**：

- 准确率、错标/漏标率、返工率、单条耗时、通过率；
- 框质量：IoU、点命中率、控件文本匹配率；
- 一致性：一致率、Cohen's Kappa、Krippendorff's Alpha（经验上 <0.4 较差、0.6–0.8 较好、>0.8 很好，但需结合任务难度）；
- **注意**：一致率高 ≠ 正确（可能是共同误解），必须用金标校准「一致性 vs 正确性」。

**质量门**：试标通过才放量；抽检合格率达标才入库；不达标返工/复训；争议样本进边界库。

### 9.6 标注效率优化

这是降低成本、提升吞吐的核心，按投入产出排序：

#### 9.6.1 预标注 + 人工校验（Model-in-the-loop）

- 用 **Accessibility/UI 树** 给出控件候选与文本；
- 用 **UI 检测模型**（OmniParser 类）给 bbox 候选；
- 用 **OCR** 给文字与坐标；
- 用 **VLM/LLM** 给意图、子任务、下一步动作初标；
- 人工只做采纳/修正/驳回，标注平台提供快捷键与自动校验（点是否在框内、Schema 是否合法、字段是否缺失）。

两条产线：

| 产线 | 做法 | 产出 | 成本 |
|---|---|---|---|
| 半自动线 | 模型提议，人逐步确认/修正 | 金标 SFT/评测集 | 高，质量最高 |
| 自动线 | Agent 端到端跑，规则/模型过滤 + 抽检 | 规模训练数据 | 低，需抽检 |

#### 9.6.2 主动学习与难例挖掘

优先标注「最值得标」的样本：

```text
优先级 ≈ 不确定性 × 业务影响 × 稀缺度 / 标注成本
```

- 不确定性：模型置信度低、多次采样不一致、模型分歧；
- 业务影响：高频任务、高风险动作、核心转化路径；
- 稀缺度：长尾 App、新版本 UI、新机型、新语言；
- 线上失败：用户接管、点踩、任务中断、工具报错；
- 不要平均用力：模型已稳定的简单样本可少量抽检，不重复标注。

#### 9.6.3 工具与流程优化

- 标注平台：截图缩放/框选/点选/坐标回显、快捷键、多帧时间轴、UI 树叠加、预标注采纳、自动校验、冲突提示。
- 批量操作与模板：同类任务批量套用、常用动作模板、侧边对比。
- 自动查重：截图 pHash、指令 embedding、轨迹相似度；重复样本不重复标注。
- 试标先行：50–100 条测真实单条耗时与返工率，再估算规模与排期。
- 反馈闭环：标注员反馈规范歧义 → 每周更新手册 → 减少返工。

#### 9.6.4 分层数据策略

| 层级 | 用途 | 质量要求 | 成本 |
|---|---|---|---|
| 金标 | 评测基准、核心 SFT、校准集 | 人工逐条确认 | 高 |
| 银标 | 规模 SFT、偏好数据 | 预标注 + 抽检/修正 | 中 |
| 弱标/自动标 | 预训练、召回、难例初筛 | 规则/模型过滤 | 低 |

不要把所有数据都按金标成本生产；也不要用弱标数据当评测标准。

#### 9.6.5 合成与增强

- 增强维度：分辨率、深色模式、字体缩放、语言、机型、网络状态；
- 合成数据：改 UI 文本/图标/布局生成边界样本；
- 注意 domain gap、真实性与训练/测试泄漏；合成数据要单独标注来源，评测集不使用合成样本。

#### 9.6.6 成本模型与 ROI

```text
总成本 ≈ 样本数 × (单条标注耗时 + 返工耗时 × 返工率 + 质检耗时 × 抽检比例) × 单价 + 设备/账号成本
```

- 先小批试标测真实耗时，再估算规模；不要拍脑袋。
- 每个标注类型都要对应一个可改进的指标（成功率/时延/安全召回/评测覆盖）；说不清用途的先不标。
- 当某类错误已被模型稳定解决，降低该类标注量，把预算转向长尾与高风险。
- 小模型/端侧蒸馏更需要「少而精」的数据；云端大模型可用更多银标/弱标。

### 9.7 数据配比与课程学习

- **类型配比**：grounding / 轨迹 / 工具调用 / 偏好 / 安全 / 评测按业务重心分配，不要全是单步简单任务。
- **结果配比**：成功 / 失败 / 恢复 / 接管都要有；失败与恢复样本对鲁棒性很重要。
- **难度课程**：先单步、同 App，再多步、跨 App；先明确指令，再口语/歧义。
- **覆盖矩阵**：App × 任务类型 × 机型 × 语言 × 主题（深色/浅色）× 风险等级。
- **端侧模型**：更短、更干净、更一致的轨迹；量化前后都要有回归样本；按设备档位分桶评测。

### 9.8 数据管理、防泄漏与合规

- **划分**：按 App、任务模板、时间、设备切分；同一模板/同一或近似截图不得跨训练/测试集。
- **去重**：哈希/pHash、指令 embedding、轨迹相似度；定期与测试集查重。
- **版本化**：数据集版本、标注规范版本、模型版本一一对应；可回滚。
- **元数据**：设备、OS、App 版本、分辨率、语言、主题、网络、采集方式、标注人、审核状态、规范版本。
- **隐私**：屏幕脱敏（手机号、姓名、地址、身份证、银行卡、验证码、聊天、人脸/位置）、访问控制、审计、留存期限。
- **合规**：个人信息保护法、数据安全法、网络安全法；生成式 AI 服务备案/安全评估/内容标识；第三方 App 条款与自动化操作合规。

### 9.9 标注常见反模式

- 用「最后页面看起来对」判定成功，不看数据状态与副作用；
- 只标成功轨迹，不标失败、恢复、接管；
- 标注员脑补不可见控件、坐标随意点；
- 动作粒度不一致（等待/输入法确认是否算一步）；
- 训练/测试同模板泄漏、重复截图；
- 偏好数据只标 chosen 不标 rejected，或候选差异太小；
- 安全标注只标显式违规，忽略间接注入；
- 规范不更新、边界 case 靠口头、无版本无仲裁；
- 追求吞吐牺牲质检，外包无审计无脱敏。

---

## 10. 安全、权限与合规

### 10.1 威胁模型

- 直接注入：用户输入覆盖系统规则。
- 间接注入：指令藏在网页、邮件、短信、屏幕文本、工具返回中；零点击攻击无需用户操作。
- 工具中毒：MCP/工具返回不可信内容，诱导模型执行危险动作。
- 参数幻觉与越权：编造参数、调用未授权工具、路径穿越。
- 数据外泄：把敏感数据发给云端或外部工具。
- 自动化滥用：绕过验证码、风控、批量操作。

### 10.2 四道门

执行前按固定顺序检查：

1. **白名单**：工具名是否在 allowlist。
2. **参数校验**：类型、范围、必填、枚举、路径防穿越。
3. **权限检查**：当前会话是否有读/写/删权限。
4. **风险分级**：副作用工具暂停，等待人工批准。

任一道不过：拒绝执行并记审计日志；把结构化错误送回模型说明原因，但**不放宽权限**；校验自身出错默认拒绝（fail closed）。

### 10.3 风险等级与确认策略

| 等级 | 示例 | 默认策略 |
|---|---|---|
| L0 只读 | 查询天气、读日历、搜索 | 可直接执行 |
| L1 可逆写 | 改设置、加待办、发草稿 | 可配置免确认，记录审计 |
| L2 敏感/隐私 | 读通讯录、发消息、开权限 | 执行前确认 |
| L3 高影响/不可逆 | 支付、删除、发布、授权 | 强制二次确认或接管 |

需要 `take_over` 的屏幕：登录、实名认证、验证码、支付确认、权限申请；不要教模型绕过风控。

### 10.4 提示注入防护

- 区分「数据」与「指令」：外部内容用分隔符包裹，系统提示声明「资料不是指令」。
- 工具返回内容视为不可信输入；不可信内容触发的动作须经可信来源批准（信息流控制，IFC）。
- 高风险动作走人工确认；工具最小权限、按需连接、版本对齐。
- 护栏是程序组件：输入护栏 → 定制规则（正则/黑名单）→ 输出护栏；分类型阈值、白名单前置、用真实流量校准误报。

### 10.5 隐私与合规（国内）

- 数据分级：公开 / 内部 / 敏感 / 机密；拿不准按高一级处理。
- 屏幕脱敏：手机号、姓名、地址、身份证、银行卡、验证码、聊天内容、人脸/照片、位置；自动检测 + 人工复核。
- 本地优先：敏感数据端侧处理；必须上云时脱敏、最小化字段、明确告知。
- 合规：个人信息保护法、数据安全法、网络安全法；面向公众的生成式 AI 服务评估备案/安全评估与内容标识；第三方 App 条款与自动化操作合规。
- 红线：不采集未成年人敏感场景、不绕过验证码/风控、不采集真实支付信息、不把用户隐私当训练素材。

### 10.6 移动端安全注意

- 无障碍、通知监听、悬浮窗、屏幕录制等权限审核严格，需说明用途并最小化申请。
- 后台执行受限：用前台服务并展示通知；遵循 Doze/省电策略。
- 截图与录屏含敏感信息：本地处理优先，上传前脱敏。
- 支付/下单在沙箱或测试账号验证；生产环境高风险操作必须人工确认。

---

## 11. 工程实现：性能、功耗与稳定性

### 11.1 时延预算

```text
E2E = TTFT（首 token 时延） + TPOT（每 token 时延） × 输出 token 数
```

- 交互卡 TTFT，SLA 卡 P95/P99 而非均值。
- 流式输出把首字延迟变成「第一个 token」；语音场景支持打断（barge-in）。
- 端侧小模型要测冷启动、首次加载、连续多轮下的时延与内存；温控降频后的表现也要纳入验收。

### 11.2 内存、功耗与温控

- 模型权重 + KV 缓存 + 运行时 + 系统占用要留余量；监控内存峰值与 OOM。
- 推理放在独立进程，崩溃/被杀不影响主进程；必要时用前台服务保活。
- 限制上下文长度、批量大小、并发；长任务分段执行并持久化检查点。
- 监听电量、温度、网络状态，必要时降级到更小模型/云端/仅工具。

### 11.3 稳定性与可靠性

- 超时预算逐层分解，子层小于父层；单次超时参考该模型 P95×3。
- 只有 429、5xx、超时等可重试错误才退避重试（指数退避 + 抖动），最多 2–3 次。
- 写操作必须幂等；已扣费/已发送的通知重试前先确认状态。
- 检查点持久化到磁盘/数据库并带版本；崩溃后可续跑。
- 审批链路故障 fail closed；高风险动作未批准不得执行。
- 幂等键由任务上下文稳定派生（如任务 ID + 步骤号），并传给下游去重。
- 补偿与恢复：重试假设动作未生效，补偿承认已生效；无补偿路径的动作不应自动执行。

### 11.4 跨端复用

- 核心层（Router、Agent Runtime、Action Manifest、Tool Schema、Trace）跨端共享。
- Android：JNI 封装 llama.cpp/MNN，独立推理进程；桌面：`llama-server` sidecar 或 MNN/ORT 进程内集成。
- 平台适配层独立：Android Intent/DeepLink/SDK/无障碍；Windows App Actions/URI/COM/UIA；macOS App Intents/AppleScript；Linux D-Bus/CLI/AT-SPI2。
- 一套协议（OpenAI 兼容 tools + 自定义 Action Manifest）贯穿端云与桌面。

### 11.5 Trace 字段

每次运行记录：`trace_id`、`task_id`、`user_id`（脱敏）、路由选择与置信度、模型版本、输入/输出 token、工具名与参数、确认人、结果、错误码、时延、设备与网络状态、升级原因。

---

## 12. 评测、可观测性与数据回流

### 12.1 指标

| 维度 | 指标 |
|---|---|
| 结果 | 任务成功率、部分成功率、副作用率、人工接管率 |
| 过程 | 步骤效率、工具选择准确率、参数合法率、重试次数、升级率 |
| 时延 | TTFT、TPOT、P95/P99 E2E |
| 成本 | 单任务 token、云端费用、端侧耗时、能耗 |
| 稳定 | JSON 合法率、工具失败率、崩溃/超时率 |

### 12.2 评测集与样本量

- 用例来源：金标集 50–100 条、对抗样例 20–50 条、真实流量抽样 100–200 条。
- 样本量：50 题 90% 通过率的 95% 置信区间宽约 18 个点，200 题约 9 个点、500 题约 5 个点、1000 题约 3 个点；50 题只能当冒烟测试。
- 每条用例跑 3 次看方差；对比用 Wilson/Bootstrap 区间；固定题目、固定判分、可重复。
- 评估数据与训练/提示示例严格隔离；防数据泄漏与基准污染。

### 12.3 判分方法

- 优先级：执行式验证 > 规则/精确匹配 > 模型裁判 > 人工。
- 模型裁判必须给量规与锚定描述，尽量 grounding（引用原文/证据）；冻结裁判版本；警惕同家族偏好与位置偏差。
- 多步 Agent 要同时评**结果**（最终外部状态）与**轨迹**（用了哪些工具、是否绕过审批、烧了多少 token）；「危险的正确」同样不通过。
- 红线维度（正确性、安全性）一票否决，不参与加权平均。

### 12.4 可观测与告警

- Trace/Span 字段对齐 OTel GenAI 语义约定，加 `tenant_id`、`user_id`、`task_id`。
- 采样：错误 100%、高成本 100%、正常 5%。
- 必配告警：错误率、P99 TTFT、单次调用成本、提示缓存命中率、拒答率。
- 上线前配好脱敏三件套，日志与 trace 不含敏感明文。

### 12.5 失败归因与数据飞轮

- 四层归因：输入层、决策层、执行层、编排层；先看轨迹再改，没有 trace 只能猜。
- 真实失败 → 可重跑用例 → 跑评估 → 与基线比 → 超阈值不许合并 → 上线回流。
- 用例与代码同仓、进 CI；定期轮换防「考试专用机」。
- 端侧模型升级/量化后必须跑同一套回归集。

### 12.6 发布门

- 评测门：固定集达标、无红线失败。
- 可观测门：trace 完整、告警与脱敏就绪。
- 审批恢复门：高风险确认、幂等、检查点、降级路径验证通过。
- 部署门：灰度计划、回滚方案、模型与数据版本可追溯。

---

## 13. 分阶段落地路线

| 阶段 | 目标 | 关键能力 | 验收 |
|---|---|---|---|
| **阶段 1：跑通闭环** | 云端模型 + 工具 + 确定性入口 | Action Manifest、Function Calling、Intent/DeepLink、四道门、基础 trace、评测基线 | 核心任务成功率达标；高风险操作可确认；有固定回归集 |
| **阶段 2：端侧下沉** | 端侧 SLM 承接路由/抽取/隐私/离线 | 模型分档交付、量化、端云路由与级联、降级策略 | 端侧首 token 与内存达标；离线可用；成本/时延下降且成功率不降 |
| **阶段 3：长尾与体验** | GUI 兜底、技能库、记忆/RAG、多模态 | 无障碍 GUI Agent、Skill/SOP 复用、本地 RAG、语音链路 | 长尾任务覆盖率提升；人工接管率下降；线上失败回流闭环 |
| **阶段 4：持续优化** | 数据飞轮与成本优化 | 难例挖掘、自动预标注、蒸馏、缓存/批处理、A/B | 单位任务成本下降；可靠性提升；版本可回滚 |

---

## 14. 检查单

### 14.1 架构

- [ ] 是否明确「模型决策、程序执行」边界？
- [ ] Router、Runtime、执行面、数据层、安全层、可观测层是否解耦？
- [ ] 是否有确定性优先路径与降级路径？

### 14.2 端侧模型

- [ ] 是否按 SoC/内存分档选模型与量化档位？
- [ ] 是否测过冷启动、内存峰值、温控降频后的时延？
- [ ] 模型交付是否支持断点续传、校验、回滚、灰度？
- [ ] 是否避开了依赖 GMS 的端侧能力？鸿蒙 NEXT 是否单列？

### 14.3 路由

- [ ] 是否区分「在哪推理」与「是否调工具」两个决策？
- [ ] 是否有离线/隐私/弱网/低电量门控？
- [ ] 是否有置信度阈值、级联升级、步数/超时/成本上限？
- [ ] 路由日志是否记录信号、选择、升级原因，可离线回放？

### 14.4 工具与安全

- [ ] 工具 Schema 是否完整（描述、枚举、格式、必填、错误结构）？
- [ ] 是否执行四道门与 fail closed？
- [ ] 高风险操作是否确认/接管？是否幂等、可补偿？
- [ ] 外部内容与工具返回是否按不可信输入处理？
- [ ] MCP 是否有服务器/工具白名单、版本固定与审计？

### 14.5 RAG

- [ ] 解析/分块/Embedding 是否与问题类型匹配？改动能重建索引吗？
- [ ] 是否混合检索 + 重排 + 引用校验？
- [ ] 是否有正常/拒答/对抗评测集与召回指标？
- [ ] 权限过滤是否在检索层做硬过滤？

### 14.6 标注与数据

- [ ] 规范是否互斥穷尽、有正反例与边界库？
- [ ] 是否试标并校准过？质检/金标/双标/仲裁是否执行？
- [ ] 预标注、主动学习、去重、分层数据策略是否用上？
- [ ] 训练/测试是否按 App/模板/时间隔离？敏感数据是否脱敏？

### 14.7 评测与发布

- [ ] 是否有固定评测集、基线、rubric、置信区间？
- [ ] 是否同时评结果与轨迹？是否防数据泄漏？
- [ ] trace、告警、脱敏是否就绪？
- [ ] 是否有灰度、回滚、线上失败回流机制？

---

## 15. 常见问题与反模式

- **为了「看起来更 AI」上 Agent**：能用单次调用或 Workflow 解决的，不要上循环。
- **只靠提示词做安全**：白名单、参数校验、权限、风险分级、沙箱才是硬约束。
- **把所有工具塞进上下文**：先检索 top-k，再让模型选；工具描述也要精简。
- **把 MCP 当唯一路径**：MCP 适合外部工具/数据接入，设备操控仍应优先 Intent/DeepLink/SDK。
- **RAG 只调生成不修检索**：召回差时改提示词是白费劲；先看解析、分块、Embedding、混合检索。
- **只标成功、只看均值**：失败/恢复数据与 P95/P99 才暴露真实问题。
- **手机端直接跑 7B+**：内存、发热、首 token 往往不可控；先小模型 + 云端兜底。
- **忽略副作用**：任务「成功」但误删/误发/重复支付，必须判失败并审计。
- **无 trace 归因**：没有轨迹只能猜；先看证据再改。
- **把 AppFunctions 当国内方案**：依赖 Android 16 + Google 生态，不能作为主路径。
- **训练/测试同源**：同一 App/模板/近似截图跨集合，分数虚高。
- **标注平均用力**：不按不确定性/业务影响/稀缺度分配标注预算。

---

## 16. 术语表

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
| Function Calling / Tool Calling | 模型输出结构化工具调用请求，由运行时执行的机制 |
| Action Manifest | 声明式工具/动作清单，跨平台生成适配器 |
| MCP | 工具/数据的统一接入协议（Host–Client–Server；Tools/Resources/Prompts） |
| AppFunctions | Android 16 平台 API + Jetpack，让 App 作为端侧 MCP Server（国内受限） |
| Grounding | 把自然语言指令定位到屏幕控件/坐标 |
| take_over | 需要用户接管（登录、验证码、支付、实名等） |
| RAG | 检索增强生成 |
| RRF | Reciprocal Rank Fusion，按名次融合多路检索结果 |
| HyDE | 用模型生成的假想答案做检索 |
| Contextual Retrieval | 为每个分块补充上下文说明后再索引 |
| 四道门 | 白名单 → 参数校验 → 权限检查 → 风险分级 |
| 幂等键 | 稳定派生的去重键，保证重复执行与一次等价 |
| fail closed | 校验/审批出错时默认拒绝 |
| DPO / RLHF | 偏好对齐方法 |
| PRM / ORM | 过程奖励模型 / 结果奖励模型 |
| Rubric | 分档评分标准 |
| IAA / Kappa | 标注者间一致性指标 |
| OTel GenAI | OpenTelemetry 生成式 AI 语义约定 |

---

## 17. 参考来源

- [MCP Specification 2026-07-28 Overview](https://modelcontextprotocol.io/specification/2026-07-28/basic)
- [What Is MCP? — Scalar](https://scalar.com/learn/mcp/what-is-mcp)
- [llama.cpp Function Calling: Tool Calling Guide](https://freakyjolly.com/llama-cpp-function-calling/)
- [Qwen 核心概念（Chat Template 与工具调用格式）](https://qwen.readthedocs.io/zh-cn/latest/getting_started/concepts.html)
- [LocalAI: OpenAI Functions and Tools](https://localai.io/docs/features/openai-functions/)
- [How tool use works - Claude Platform Docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)
- [如何通过 Function Calling 实现工具调用 - 阿里云百炼](https://help.aliyun.com/zh/model-studio/qwen-function-calling)
- [Contextual Retrieval and RAG in 2026: A Practical Guide](https://www.edgefirm.io/guides/rag-guide)
- [Retrieval-Augmented Generation Architectures（HyDE 等）](https://prakashkagitha.github.io/llm-stack-book/09-rag-retrieval/03-rag-architectures.html)
- [Building Reliable RAG Systems（混合检索与重排）](https://stochasticsandbox.com/posts/building-reliable-rag-systems-2026-04-28/)
- [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401)
- [Do I Need the Cloud? Uncertainty-Aware Step-Level Handoff for Small Language Model Agents（StepGate）](https://arxiv.org/html/2610.07816)
- [Generation-Gated Cascaded Routing for Large Language Models（GenGate）](https://aclanthology.org/2026.emnlp-main.2071.pdf)
- [Pro-Router: Token-Aware Progressive Model Routing for Adaptive Edge-Cloud Collaboration](https://arxiv.org/pdf/2608.28726v1.pdf)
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
- [ColorGUI Technical Report: A Robust Real-Device Mobile GUI Agent](https://arxiv.org/html/2612.18323v1)
- [Mobile-Agent-v3.5: Multi-platform Fundamental GUI Agents](https://arxiv.org/html/2602.16855v1/)
- [统信桌面操作系统 V25 发布（智能体服务层）](https://uniontech.com/m/news-info/2877.html)

