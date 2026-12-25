import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Circle
from matplotlib.path import Path
import matplotlib.patches as patches

plt.rcParams["font.sans-serif"] = ["Noto Sans CJK SC", "WenQuanYi Micro Hei"]
plt.rcParams["axes.unicode_minus"] = False

INK = "#171717"
MUTED = "#52525B"
BORDER = "#D4D4D8"
SURFACE = "#F7F7F8"
SURFACE2 = "#EFEFF2"
BRAND = "#4B3FE3"
BRAND_SOFT = "#F2F7FF"
BRAND_TEXT = "#1A1759"
DANGER = "#E8463A"
DANGER_SOFT = "#FDECEC"
TEAL = "#0F766E"
TEAL_SOFT = "#EAFBF8"
AMBER = "#B45309"
AMBER_SOFT = "#FFF7E6"


def canvas(w, h, title=None, subtitle=None):
    fig = plt.figure(figsize=(w / 100, h / 100), dpi=150)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.invert_yaxis()
    ax.axis("off")
    fig.patch.set_facecolor("white")
    if title:
        ax.text(40, 36, title, ha="left", va="top", fontsize=20,
                fontweight="bold", color=INK)
    if subtitle:
        ax.text(40, 66, subtitle, ha="left", va="top", fontsize=11.5, color=MUTED)
    return fig, ax


def box(ax, x, y, w, h, title="", sub="", fill=SURFACE, ec=BORDER,
        tc=INK, sc=MUTED, lw=1.5, r=12, ts=15, ss=11.5, bold=True,
        title_dy=-10, sub_dy=14, dashed=False, ha="center"):
    ls = (0, (5, 4)) if dashed else "-"
    ax.add_patch(FancyBboxPatch((x, y), w, h,
                                boxstyle=f"round,pad=0,rounding_size={r}",
                                fc=fill, ec=ec, lw=lw, linestyle=ls))
    cx = x + w / 2 if ha == "center" else x + 20
    if sub:
        ax.text(cx, y + h / 2 + title_dy, title, ha=ha, va="center",
                fontsize=ts, color=tc, fontweight="bold" if bold else "normal")
        ax.text(cx, y + h / 2 + sub_dy, sub, ha=ha, va="center",
                fontsize=ss, color=sc, linespacing=1.45)
    else:
        ax.text(cx, y + h / 2, title, ha=ha, va="center",
                fontsize=ts, color=tc, fontweight="bold" if bold else "normal")


def pill(ax, x, y, w, h, text, fill=BRAND, tc="white", ec=BRAND, fs=15):
    ax.add_patch(FancyBboxPatch((x, y), w, h,
                                boxstyle=f"round,pad=0,rounding_size={h/2}",
                                fc=fill, ec=ec, lw=1.5))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center",
            fontsize=fs, color=tc, fontweight="bold")


def arrow(ax, x1, y1, x2, y2, color=MUTED, lw=1.7, rad=0.0, ls="-",
          ms=12, style="-|>"):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style,
                                 mutation_scale=ms, color=color, lw=lw,
                                 linestyle=ls,
                                 connectionstyle=f"arc3,rad={rad}",
                                 shrinkA=0, shrinkB=0))


def elbow(ax, pts, color=MUTED, lw=1.7, ls="-", ms=12):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    ax.plot(xs[:-1] + [xs[-1]], ys[:-1] + [ys[-1]], color=color, lw=lw,
            linestyle=ls, solid_capstyle="round", solid_joinstyle="round")
    x1, y1 = pts[-2]
    x2, y2 = pts[-1]
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>",
                                 mutation_scale=ms, color=color, lw=lw,
                                 linestyle=ls, shrinkA=0, shrinkB=0))


def label(ax, x, y, text, color=MUTED, fs=10.5, ha="center", va="center",
          weight="normal", bg=None):
    kw = dict(ha=ha, va=va, fontsize=fs, color=color, fontweight=weight)
    if bg:
        ax.text(x, y, text, bbox=dict(boxstyle="round,pad=0.25", fc=bg,
                                      ec="none"), **kw)
    else:
        ax.text(x, y, text, **kw)


def save(fig, name):
    path = f"/workspace/diagrams/{name}.png"
    fig.savefig(path, dpi=150, facecolor="white")
    plt.close(fig)
    print("saved", path)


# ---------------------------------------------------------------- 图 1 总体架构
def fig_architecture():
    W, H = 1200, 840
    fig, ax = canvas(W, H, "移动端 AI Agent 总体架构",
                     "模型负责决策，Runtime 负责权限、状态与执行；端云协同 + 工具执行 + 安全与可观测")
    # 侧栏
    box(ax, 40, 130, 180, 480, "", fill=SURFACE2, ec=BORDER, dashed=True, lw=1.2)
    ax.text(60, 160, "安全与合规", fontsize=14, fontweight="bold", color=INK, va="top")
    ax.text(60, 196, "• 输入/输出护栏\n• 四道门与白名单\n• 风险分级与确认\n• 沙箱与审计\n• 隐私脱敏\n• 注入防护", fontsize=11, color=MUTED, va="top", linespacing=1.75)

    box(ax, 980, 130, 180, 480, "", fill=SURFACE2, ec=BORDER, dashed=True, lw=1.2)
    ax.text(1000, 160, "数据与记忆", fontsize=14, fontweight="bold", color=INK, va="top")
    ax.text(1000, 196, "• Action Manifest\n• 工具注册表\n• 会话/长期记忆\n• RAG 知识库\n• 模型权重\n• 标注与评测集", fontsize=11, color=MUTED, va="top", linespacing=1.75)

    # 主链路
    box(ax, 300, 80, 600, 66, "交互入口", "文本 / 语音 ASR / 通知 / DeepLink / 系统助手 / 快捷指令", fill=SURFACE)
    box(ax, 300, 180, 600, 84, "策略路由器 Router", "规则 · 意图分类 · 置信度 · 隐私 · 网络 · 电量 · 成本", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, sc=BRAND, lw=2)

    box(ax, 265, 310, 205, 78, "直接执行工具", "显式命令 / 注册 Action", fill=SURFACE)
    box(ax, 497, 310, 205, 78, "端侧小模型 SLM", "隐私 / 离线 / 简单任务", fill=SURFACE)
    box(ax, 729, 310, 205, 78, "云端大模型 LLM", "复杂规划 / 长上下文", fill=SURFACE)

    box(ax, 300, 440, 600, 84, "Agent Runtime", "规划 · 记忆 · 工具注册表 · 参数校验 · 权限确认 · 重试升级 · 预算", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, sc=BRAND, lw=2)
    box(ax, 300, 570, 600, 84, "执行面", "MCP · Android Intent/DeepLink/SDK/AIDL · 系统 API · 无障碍 · 厂商意图 · 桌面 App Actions", fill=SURFACE)
    box(ax, 300, 700, 600, 84, "观察与验证", "结果回填模型 · 判断是否完成 · Trace / Eval / 线上失败回流", fill=SURFACE)

    # 箭头
    arrow(ax, 600, 146, 600, 180)
    arrow(ax, 600, 264, 367, 310, rad=-0.12)
    arrow(ax, 600, 264, 600, 310)
    arrow(ax, 600, 264, 832, 310, rad=0.12)
    arrow(ax, 367, 388, 520, 440, rad=-0.1)
    arrow(ax, 600, 388, 600, 440)
    arrow(ax, 832, 388, 680, 440, rad=0.1)
    arrow(ax, 600, 524, 600, 570)
    arrow(ax, 600, 654, 600, 700)
    # 侧栏虚线关系
    arrow(ax, 220, 370, 300, 370, color=BORDER, ls=(0, (4, 4)), lw=1.2, style="-|>")
    arrow(ax, 900, 370, 980, 370, color=BORDER, ls=(0, (4, 4)), lw=1.2, style="-|>")
    # 循环标注
    label(ax, 930, 745, "未完成 → 继续循环\n触顶 → 降级 / 追问 / 熔断", color=MUTED, fs=10.5, ha="left", va="center")
    save(fig, "fig01_architecture")


# ---------------------------------------------------------------- 图 2 请求时序
def fig_sequence():
    W, H = 1200, 800
    fig, ax = canvas(W, H, "一次请求的处理时序（Agent Loop）",
                     "Router 先决策，模型产生 tool_call，Runtime 校验执行并回填；③–⑧ 可循环多次")
    actors = [
        (90, "用户 / 入口"),
        (290, "策略路由器"),
        (500, "模型 LLM"),
        (710, "Agent Runtime"),
        (920, "执行面 / 系统"),
        (1120, "Trace / 评测"),
    ]
    top, bottom = 100, 710
    for x, name in actors:
        box(ax, x - 75, top, 150, 46, name, fill=BRAND_SOFT if name == "策略路由器" else SURFACE,
            ec=BRAND if name == "策略路由器" else BORDER, tc=BRAND_TEXT if name == "策略路由器" else INK,
            ts=13.5, r=10)
        ax.plot([x, x], [top + 46, bottom], color=BORDER, lw=1.1, linestyle=(0, (4, 4)))

    def msg(y, x1, x2, text, color=MUTED, ls="-", lw=1.6):
        arrow(ax, x1, y, x2, y, color=color, lw=lw, ls=ls)
        label(ax, (x1 + x2) / 2, y - 11, text, color=INK if color == MUTED else color, fs=10.5, bg="white")

    msg(175, 90, 290, "① 请求 + 上下文（文本 / 语音 / 附件）")
    msg(230, 290, 500, "② 路由决策（local / cloud / tool / clarify）", color=BRAND)
    msg(285, 500, 710, "③ tool_call（工具名 + JSON 参数）")
    msg(340, 710, 920, "④ 校验 / 权限 / 确认 → 执行")
    msg(395, 920, 710, "⑤ 结果 / 错误", ls=(0, (5, 4)))
    msg(450, 710, 500, "⑥ role=tool 回填结果", ls=(0, (5, 4)))
    msg(505, 500, 710, "⑦ 未完成 → 继续 / 升级", color=BRAND)
    msg(560, 710, 500, "⑧ 下一轮上下文", ls=(0, (5, 4)))
    msg(615, 500, 90, "⑨ final answer（经输出护栏）", color=TEAL)
    msg(670, 710, 1120, "⑩ trace / 指标 / 失败样本回流", color=MUTED, ls=(0, (5, 4)))

    label(ax, 600, 755, "停止条件：自然结束 + 最大步数 / 超时 / 成本上限；任一触发即收敛或降级",
          color=MUTED, fs=11)
    save(fig, "fig02_sequence")


# ---------------------------------------------------------------- 图 3 路由决策
def fig_routing():
    W, H = 1200, 1110
    OFF = 70
    fig, ax = canvas(W, H, "路由决策流程：端侧 / 工具 / 云端 / 追问",
                     "按优先级匹配：安全红线 → 用户约束 → 确定性 → 硬门控 → 打分 → 级联升级")

    # 决策框列 x=330..790
    dx, dw = 330, 460
    ox, ow = 850, 300

    def Y(v):
        return v + OFF

    pill(ax, 450, Y(40), 220, 46, "用户请求 + 上下文", fs=14.5)
    decisions = [
        (105, "P0 命中安全红线？", "refuse 拒答", DANGER_SOFT, DANGER),
        (185, "P1 用户指定离线 / 本地？", "local（仅本地工具）", SURFACE, BORDER),
        (265, "P2 显式命令 / Action 且参数齐全？", "direct 直接执行工具", SURFACE, BORDER),
        (345, "P3 硬门控触发？", "按条件 → local / cloud / 确认 / clarify", SURFACE, BORDER),
    ]
    for y, q, out, ofill, oec in decisions:
        box(ax, dx, Y(y), dw, 52, q, fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, ts=13.5, r=10)
        box(ax, ox, Y(y), ow, 52, out, fill=ofill, ec=oec, ts=12, r=10,
            tc=DANGER if ofill == DANGER_SOFT else INK)
        arrow(ax, dx + dw, Y(y) + 26, ox, Y(y) + 26, color=BRAND if ofill != DANGER_SOFT else DANGER)
        label(ax, dx + dw + 30, Y(y) + 16, "是" if y < 300 else "命中", color=MUTED, fs=10)

    # P4 打分
    box(ax, dx, Y(425), dw, 72, "P4 打分", "complexity · local_fit · tool_match · confidence", fill=SURFACE2, ec=BORDER, ts=13.5)
    # 决策 5-7
    dec2 = [
        (525, "工具匹配 ≥ 0.8 且参数齐全？", "模型直接调该工具"),
        (605, "complexity ≤ 0.35 且 local_fit ≥ 0.6 且 conf ≥ 0.8？", "端侧 SLM"),
        (685, "complexity ≥ 0.65 或 local_fit < 0.4 或 conf < 0.6？", "云端 LLM"),
    ]
    for y, q, out in dec2:
        box(ax, dx, Y(y), dw, 52, q, fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, ts=12.5, r=10)
        box(ax, ox, Y(y), ow, 52, out, fill=SURFACE, ec=BORDER, ts=12, r=10)
        arrow(ax, dx + dw, Y(y) + 26, ox, Y(y) + 26, color=BRAND)
        label(ax, dx + dw + 30, Y(y) + 16, "是", color=MUTED, fs=10)

    # 默认路径
    box(ax, dx, Y(765), dw, 52, "端侧先试（local_then_escalate）", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, ts=13, r=10)
    box(ax, dx, Y(850), dw, 56, "执行 → 观察：成功？", fill=SURFACE2, ec=BORDER, ts=13.5, r=10)
    box(ax, ox, Y(850), ow, 56, "成功 → 返回结果", fill=TEAL_SOFT, ec=TEAL, tc=TEAL, ts=12, r=10)
    box(ax, dx, Y(940), dw, 56, "失败：重试（限次）→ 升级云端 → 追问 / 熔断", fill=DANGER_SOFT, ec=DANGER, tc=DANGER, ts=12, r=10)

    # 主链箭头
    chain = [(86, 105), (157, 185), (237, 265), (317, 345), (397, 425), (497, 525), (577, 605), (657, 685), (737, 765), (817, 850), (906, 940)]
    for (y1, y2) in chain:
        arrow(ax, dx + dw / 2, Y(y1), dx + dw / 2, Y(y2))
    # 否 标签
    for y1, y2 in [(86, 105), (157, 185), (237, 265), (317, 345), (577, 605), (657, 685), (737, 765)]:
        label(ax, dx + dw / 2 - 16, Y((y1 + y2) / 2) + 2, "否", color=MUTED, fs=10, bg="white")
    # 执行→成功/失败
    arrow(ax, dx + dw, Y(878), ox, Y(878), color=TEAL)
    label(ax, dx + dw + 28, Y(878) - 10, "是", color=MUTED, fs=10)
    arrow(ax, dx + dw / 2, Y(906), dx + dw / 2, Y(940), color=DANGER)
    label(ax, dx + dw / 2 - 16, Y(922), "否", color=MUTED, fs=10, bg="white")

    # 级联升级旁注
    label(ax, 850, Y(790), "升级触发：非法 JSON ×2 / 低置信度\n工具不可重试失败 / 超步数 / 用户纠正",
          color=MUTED, fs=10.5, ha="left", va="center")
    save(fig, "fig03_routing")


# ---------------------------------------------------------------- 图 4 Agent Loop
def fig_agent_loop():
    W, H = 1200, 640
    fig, ax = canvas(W, H, "Agent Loop 与 Tool Calling 循环",
                     "模型只产生调用意图；运行时校验、确认、执行，并把结果回填上下文")
    box(ax, 210, 90, 330, 86, "模型 LLM", "输出 tool_call（工具名 + JSON 参数）", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, sc=BRAND, lw=2)
    box(ax, 660, 90, 360, 86, "运行时 Runtime", "解析 · 校验 · 权限确认 · 重试 · 预算", fill=SURFACE)
    box(ax, 660, 400, 360, 86, "工具 / 系统能力", "MCP · Intent · SDK · API · CLI", fill=SURFACE)
    box(ax, 210, 400, 330, 86, "观测结果", "结果 / 错误 / 页面状态", fill=SURFACE)

    arrow(ax, 540, 133, 660, 133, color=BRAND, lw=2)
    label(ax, 600, 114, "tool_call", color=BRAND, fs=11, weight="bold")
    arrow(ax, 840, 176, 840, 400, color=BRAND, lw=2)
    label(ax, 856, 288, "校验 · 确认\n执行", color=BRAND, fs=10.5, ha="left")
    arrow(ax, 660, 443, 540, 443, color=BRAND, lw=2)
    label(ax, 600, 424, "结果 / 错误", color=BRAND, fs=11, weight="bold")
    arrow(ax, 375, 400, 375, 176, color=BRAND, lw=2)
    label(ax, 360, 288, "role=tool\n回填上下文", color=BRAND, fs=10.5, ha="right")

    # 中心约束
    ax.add_patch(FancyBboxPatch((540, 250), 120, 90, boxstyle="round,pad=0,rounding_size=12",
                                fc=SURFACE2, ec=BORDER, lw=1.2, linestyle=(0, (4, 4))))
    ax.text(600, 282, "有界循环", ha="center", va="center", fontsize=12, color=INK, fontweight="bold")
    ax.text(600, 306, "步数 / 超时 / 预算", ha="center", va="center", fontsize=10, color=MUTED)

    # 出口
    box(ax, 30, 108, 130, 52, "最终回答", fill=TEAL_SOFT, ec=TEAL, tc=TEAL, ts=12, r=10)
    arrow(ax, 210, 133, 160, 133, color=TEAL)
    label(ax, 185, 116, "final", color=TEAL, fs=10)
    label(ax, 600, 560, "工具结果视为不可信输入；高风险动作必须人工确认；写操作幂等",
          color=MUTED, fs=10.5)
    save(fig, "fig04_agent_loop")


# ---------------------------------------------------------------- 图 5 MCP 架构
def fig_mcp():
    W, H = 1200, 790
    fig, ax = canvas(W, H, "MCP 架构与调用链",
                     "Host 管理模型与 MCP Client；Server 暴露 Tools / Resources / Prompts；工具结果不可信")
    # Host boundary
    ax.add_patch(FancyBboxPatch((40, 110), 720, 580, boxstyle="round,pad=0,rounding_size=16",
                                fc="white", ec=BRAND, lw=1.6, linestyle=(0, (6, 5))))
    label(ax, 62, 134, "Host（AI 应用 / Agent Runtime）", color=BRAND, fs=12.5, ha="left", weight="bold")

    box(ax, 80, 160, 640, 76, "Agent Runtime", "发现服务器 · 装配 Schema · 调用模型 · 权限与审计", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, sc=BRAND, lw=1.8)
    box(ax, 80, 290, 280, 84, "模型 LLM", "tools schema / tool_call", fill=SURFACE)
    box(ax, 420, 290, 300, 78, "MCP Client A", "JSON-RPC 2.0", fill=SURFACE)
    box(ax, 420, 390, 300, 78, "MCP Client B", "JSON-RPC 2.0", fill=SURFACE)
    box(ax, 80, 420, 280, 84, "工具注册表 / 安全治理", "白名单 · 权限 · 审计 · 版本", fill=SURFACE)

    # Servers
    box(ax, 840, 160, 310, 100, "本地 MCP Server", "设备能力：日历 / 文件 / 通知\nTools · Resources · Prompts", fill=SURFACE, ts=14, title_dy=-16, sub_dy=16)
    box(ax, 840, 330, 310, 100, "远程 MCP Server", "搜索 / 地图 / 企业知识库\nHTTPS + 鉴权", fill=SURFACE, ts=14, title_dy=-16, sub_dy=16)
    box(ax, 840, 510, 310, 100, "第三方 MCP Server", "按需连接 · 版本固定 · 审计", fill=SURFACE2, ec=BORDER, dashed=True, ts=14)

    # arrows inside host
    arrow(ax, 220, 290, 220, 236, color=BRAND)
    label(ax, 236, 262, "tool_call / 回填", color=BRAND, fs=10, ha="left")
    arrow(ax, 360, 328, 420, 328, color=MUTED)
    arrow(ax, 360, 345, 420, 400, color=MUTED)
    label(ax, 390, 310, "调用", color=MUTED, fs=9.5)
    arrow(ax, 570, 236, 570, 290, color=MUTED)
    arrow(ax, 640, 236, 640, 390, color=MUTED)
    label(ax, 655, 265, "tools/call", color=MUTED, fs=10, ha="left")

    # arrows to servers
    arrow(ax, 720, 328, 840, 208, color=BRAND, lw=1.8)
    label(ax, 790, 282, "本地连接", color=BRAND, fs=10, ha="center", bg="white")
    arrow(ax, 720, 429, 840, 378, color=BRAND, lw=1.8)
    label(ax, 792, 392, "HTTPS", color=BRAND, fs=10, ha="center", bg="white")
    arrow(ax, 760, 600, 840, 560, color=MUTED, ls=(0, (5, 4)))
    label(ax, 790, 592, "按需", color=MUTED, fs=10, ha="center", bg="white")

    label(ax, 600, 750, "MCP 负责发现 / 认证 / 传输；Function Calling 负责模型决策；二者是上下游关系",
          color=MUTED, fs=10.5)
    save(fig, "fig05_mcp")


# ---------------------------------------------------------------- 图 6 RAG
def fig_rag():
    W, H = 1200, 720
    fig, ax = canvas(W, H, "RAG 双流水线：离线索引与在线问答",
                     "离线建库决定召回上限；在线检索 + 重排 + 引用生成；评估驱动迭代")
    pill(ax, 40, 110, 120, 50, "离线索引", fill=SURFACE2, tc=INK, ec=BORDER, fs=13)
    offline = [
        (200, 130, "文档 / 数据"),
        (370, 170, "解析 · 清洗 · 脱敏"),
        (580, 120, "分块"),
        (740, 150, "Embedding"),
        (930, 210, "向量库 + 元数据"),
    ]
    for x, w, t in offline:
        box(ax, x, 110, w, 52, t, fill=SURFACE, ts=12.5, r=10)
    for i in range(len(offline) - 1):
        x1 = offline[i][0] + offline[i][1]
        x2 = offline[i + 1][0]
        arrow(ax, x1, 136, x2, 136)
    label(ax, 1090, 180, "ACL / 版本 / 来源", color=MUTED, fs=10)

    pill(ax, 40, 400, 120, 50, "在线问答", fill=BRAND, tc="white", ec=BRAND, fs=13)
    online = [
        (200, 130, "用户问题"),
        (370, 170, "查询改写 / 扩展"),
        (580, 190, "混合检索 + 重排"),
        (810, 140, "增强 Prompt"),
        (990, 150, "LLM 生成 + 引用"),
    ]
    for x, w, t in online:
        box(ax, x, 400, w, 52, t, fill=BRAND_SOFT if t in ("混合检索 + 重排", "LLM 生成 + 引用") else SURFACE,
            ec=BRAND if t in ("混合检索 + 重排", "LLM 生成 + 引用") else BORDER,
            tc=BRAND_TEXT if t in ("混合检索 + 重排", "LLM 生成 + 引用") else INK,
            ts=12.5, r=10)
    for i in range(len(online) - 1):
        x1 = online[i][0] + online[i][1]
        x2 = online[i + 1][0]
        arrow(ax, x1, 426, x2, 426, color=BRAND if i >= 1 else MUTED)

    # 跨层检索
    arrow(ax, 1035, 162, 675, 400, color=BRAND, ls=(0, (5, 4)), rad=0.0)
    label(ax, 880, 275, "top-k 检索（向量 + BM25）", color=BRAND, fs=10.5, bg="white")

    # 评估
    box(ax, 420, 560, 660, 86, "评估与迭代", "检索：Recall@k · MRR · nDCG    生成：RAGAS 四指标 · 引用准确 · 拒答正确", fill=SURFACE2, ec=BORDER, ts=13.5)
    arrow(ax, 675, 452, 675, 560, color=MUTED, ls=(0, (4, 4)))
    arrow(ax, 1065, 452, 960, 560, color=MUTED, ls=(0, (4, 4)))
    label(ax, 655, 505, "检索指标", color=MUTED, fs=10, ha="right")
    label(ax, 1035, 505, "生成指标", color=MUTED, fs=10, ha="left")

    label(ax, 600, 690, "失败诊断顺序：证据没进候选（解析/分块/召回）→ 进了但靠后（重排）→ 证据够却答错（生成约束）",
          color=MUTED, fs=10.5)
    save(fig, "fig06_rag")


# ---------------------------------------------------------------- 图 7 Android 进程架构
def fig_android():
    W, H = 1200, 850
    fig, ax = canvas(W, H, "Android 端工程进程与模块架构",
                     "主进程与推理进程隔离；平台适配与工具安全解耦；模型分档下载、本地存储、云端兜底")
    # boundaries
    ax.add_patch(FancyBboxPatch((40, 120), 600, 670, boxstyle="round,pad=0,rounding_size=16",
                                fc="white", ec=BRAND, lw=1.6, linestyle=(0, (6, 5))))
    label(ax, 62, 146, "主进程（UI / 业务 / Agent Runtime）", color=BRAND, fs=12.5, ha="left", weight="bold")
    ax.add_patch(FancyBboxPatch((680, 120), 480, 300, boxstyle="round,pad=0,rounding_size=16",
                                fc="white", ec=TEAL, lw=1.6, linestyle=(0, (6, 5))))
    label(ax, 702, 146, "推理进程（可独立重启）", color=TEAL, fs=12.5, ha="left", weight="bold")
    ax.add_patch(FancyBboxPatch((680, 460), 480, 330, boxstyle="round,pad=0,rounding_size=16",
                                fc="white", ec=BORDER, lw=1.4, linestyle=(0, (6, 5))))
    label(ax, 702, 486, "云端（可选 / 兜底）", color=MUTED, fs=12.5, ha="left", weight="bold")

    box(ax, 80, 180, 520, 70, "UI / 会话层", "聊天 · 语音 · 步骤进度 · 确认与接管 · 取消", fill=SURFACE, ts=14)
    box(ax, 80, 285, 520, 92, "Router + Agent Runtime", "规则 · 状态机 · 工具注册表 · 参数校验 · 预算 · 检查点", fill=BRAND_SOFT, ec=BRAND, tc=BRAND_TEXT, sc=BRAND, lw=1.8, ts=14)
    box(ax, 80, 415, 245, 104, "平台适配层", "Intent / DeepLink / SDK\nAIDL / 无障碍 / 系统 API", fill=SURFACE, ts=13.5, title_dy=-20, sub_dy=16)
    box(ax, 355, 415, 245, 104, "工具与安全", "白名单 · 确认 · 审计\n脱敏 · 注入防护", fill=SURFACE, ts=13.5, title_dy=-20, sub_dy=16)
    box(ax, 80, 555, 520, 78, "本地存储", "会话 / 检查点 · 记忆 · 向量库 · 模型元数据 · 审计日志", fill=SURFACE, ts=14)
    box(ax, 80, 670, 520, 78, "前台服务 / 后台调度", "前台服务类型 · 通知 · WorkManager · Doze 适配", fill=SURFACE, ts=14)

    box(ax, 720, 180, 400, 74, "推理服务（Binder / AIDL）", "加载 · 推理 · 取消 · 超时 · 内存上限", fill=TEAL_SOFT, ec=TEAL, tc=TEAL, ts=13.5)
    box(ax, 720, 300, 190, 86, "llama.cpp / MNN", "GGUF / int4 · JNI", fill=SURFACE, ts=13)
    box(ax, 930, 300, 190, 86, "模型文件", "分档下载 · 校验\n回滚 · 加密", fill=SURFACE, ts=13, title_dy=-16, sub_dy=16)

    box(ax, 720, 530, 400, 86, "云端 LLM · RAG · MCP", "复杂规划 / 长上下文 / 多模态", fill=SURFACE, ts=14)
    box(ax, 720, 655, 400, 86, "云端工具 / 知识库", "搜索 · 地图 · 企业知识 · 远程 MCP", fill=SURFACE, ts=14)

    # arrows
    arrow(ax, 340, 250, 340, 285, color=BRAND)
    arrow(ax, 202, 377, 202, 415)
    arrow(ax, 478, 377, 478, 415)
    arrow(ax, 202, 519, 202, 555)
    arrow(ax, 478, 519, 478, 555)
    arrow(ax, 340, 633, 340, 670)
    # main -> inference (elbow)
    elbow(ax, [(600, 330), (650, 330), (650, 217), (720, 217)], color=TEAL)
    label(ax, 625, 300, "IPC", color=TEAL, fs=10, ha="center", bg="white")
    arrow(ax, 920, 254, 815, 300, color=TEAL)
    label(ax, 870, 265, "JNI", color=TEAL, fs=10, bg="white")
    arrow(ax, 920, 254, 1025, 300, color=TEAL)
    label(ax, 990, 265, "加载", color=TEAL, fs=10, bg="white")
    # main -> cloud (elbow)
    elbow(ax, [(600, 350), (665, 350), (665, 573), (720, 573)], color=MUTED, ls=(0, (5, 4)))
    label(ax, 640, 500, "HTTPS", color=MUTED, fs=10, ha="center", bg="white")
    arrow(ax, 920, 616, 920, 655, color=MUTED, ls=(0, (4, 4)))
    save(fig, "fig07_android")


# ---------------------------------------------------------------- 图 8 数据飞轮
def fig_flywheel():
    W, H = 1200, 720
    fig, ax = canvas(W, H, "数据飞轮与评测闭环",
                     "线上失败 → 归因 → 标注 → 训练 → 离线评测 → 发布灰度 → 回到线上")
    nodes = [
        (450, 80, 300, 76, "线上运行与反馈", "用户接管 · 点踩 · 任务中断 · 工具报错", BRAND_SOFT, BRAND, BRAND_TEXT),
        (840, 220, 320, 76, "失败归因与难例挖掘", "输入/决策/执行/编排四层归因", SURFACE, BORDER, INK),
        (840, 440, 320, 76, "定向标注与合成", "预标注 + 主动学习 + 分层数据", SURFACE, BORDER, INK),
        (450, 580, 300, 76, "训练 / 蒸馏 / 偏好优化", "SFT · LoRA · DPO · 蒸馏", SURFACE, BORDER, INK),
        (90, 440, 300, 76, "离线评测与回归", "固定集 · rubric · 置信区间", SURFACE, BORDER, INK),
        (90, 220, 300, 76, "发布 / 灰度 / 回滚", "评测门 · 可观测门 · 版本可追溯", SURFACE, BORDER, INK),
    ]
    for x, y, w, h, t, s, fill, ec, tc in nodes:
        box(ax, x, y, w, h, t, s, fill=fill, ec=ec, tc=tc, ts=13.5, ss=10.5, sc=MUTED)

    # arrows clockwise
    arrow(ax, 750, 118, 840, 240, color=BRAND, rad=-0.12, lw=1.8)
    arrow(ax, 1000, 296, 1000, 440, color=BRAND, lw=1.8)
    arrow(ax, 900, 516, 750, 600, color=BRAND, rad=-0.12, lw=1.8)
    arrow(ax, 450, 618, 390, 500, color=BRAND, rad=-0.12, lw=1.8)
    arrow(ax, 240, 440, 240, 296, color=BRAND, lw=1.8)
    arrow(ax, 390, 258, 450, 130, color=BRAND, rad=-0.12, lw=1.8)

    # center
    ax.add_patch(FancyBboxPatch((470, 310), 260, 110, boxstyle="round,pad=0,rounding_size=16",
                                fc="white", ec=BRAND, lw=1.4, linestyle=(0, (5, 4))))
    ax.text(600, 345, "数据飞轮", ha="center", va="center", fontsize=17, fontweight="bold", color=BRAND_TEXT)
    ax.text(600, 378, "评测驱动 · 失败回流\n版本可回滚", ha="center", va="center", fontsize=10.5, color=MUTED, linespacing=1.4)

    label(ax, 600, 690, "关键指标：任务成功率 · P95 时延 · 单任务成本 · 人工接管率 · 副作用率",
          color=MUTED, fs=10.5)
    save(fig, "fig08_flywheel")


if __name__ == "__main__":
    fig_architecture()
    fig_sequence()
    fig_routing()
    fig_agent_loop()
    fig_mcp()
    fig_rag()
    fig_android()
    fig_flywheel()
