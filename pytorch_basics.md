# PyTorch 基础知识入门

> 适合刚学完 Python 基础、准备进入深度学习的读者。配套脚本：[first_pytorch.py](./first_pytorch.py)

## 目录

1. [PyTorch 是什么](#1-pytorch-是什么)
2. [安装与检查](#2-安装与检查)
3. [张量 Tensor](#3-张量-tensor)
4. [自动求导 autograd](#4-自动求导-autograd)
5. [CPU 与 GPU](#5-cpu-与-gpu)
6. [用 nn.Module 搭模型](#6-用-nnmodule-搭模型)
7. [数据加载 Dataset 与 DataLoader](#7-数据加载-dataset-与-dataloader)
8. [损失函数与优化器](#8-损失函数与优化器)
9. [完整训练循环](#9-完整训练循环)
10. [模型保存与加载](#10-模型保存与加载)
11. [常见坑](#11-常见坑)
12. [下一步学什么](#12-下一步学什么)

---

## 1. PyTorch 是什么

PyTorch 是一个开源的深度学习框架，核心提供三样东西：

- **张量（Tensor）**：类似 NumPy 数组，但可以放到 GPU 上高速计算。
- **自动求导（autograd）**：自动记录计算过程并计算梯度，不用手推反向传播公式。
- **神经网络模块（`torch.nn`）**：现成的层、损失函数、优化器，方便搭模型和训练。

一句话理解：**用张量写计算，PyTorch 帮你自动求梯度，再用优化器更新参数。**

---

## 2. 安装与检查

```bash
# CPU 版本（入门够用）
pip install torch

# 需要 GPU 时，按官网选择对应 CUDA 版本的安装命令
# https://pytorch.org/get-started/locally/
```

安装后检查：

```python
import torch
print(torch.__version__)                    # 版本号
print(torch.cuda.is_available())            # 是否有可用的 NVIDIA GPU
```

---

## 3. 张量 Tensor

### 3.1 创建张量

```python
import torch

a = torch.tensor([1.0, 2.0, 3.0])      # 从 Python 列表创建
b = torch.zeros(2, 3)                  # 全 0，形状 (2, 3)
c = torch.ones(2, 3)                   # 全 1
d = torch.rand(2, 3)                   # [0, 1) 均匀分布
e = torch.randn(2, 3)                  # 标准正态分布
f = torch.arange(0, 10, 2)             # 0, 2, 4, 6, 8
g = torch.linspace(0, 1, 5)            # 0, 0.25, 0.5, 0.75, 1
```

### 3.2 三个重要属性

```python
x = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
print(x.shape)        # torch.Size([2, 2])   形状
print(x.dtype)        # torch.float32         数据类型
print(x.device)       # cpu                   所在设备
```

常见 dtype：`torch.float32`（默认浮点）、`torch.float16`/`bfloat16`（混合精度）、`torch.int64`（索引常用）、`torch.bool`。

### 3.3 运算与广播

```python
x = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
y = torch.tensor([[5.0, 6.0], [7.0, 8.0]])

x + y          # 逐元素加
x * y          # 逐元素乘（不是矩阵乘！）
x @ y          # 矩阵乘法
x.sum()        # 所有元素求和
x.mean()       # 平均值
x.sum(dim=0)   # 按列求和（消掉第 0 维）
x.sum(dim=1)   # 按行求和（消掉第 1 维）

# 广播：形状不同也能算，从右往左对齐，某维为 1 就自动扩展
col = torch.tensor([[10.0], [20.0]])   # (2, 1)
x + col                                # (2, 2) + (2, 1) -> (2, 2)
```

### 3.4 变形与索引

```python
x = torch.arange(12)            # [0, 1, ..., 11]，形状 (12,)
x.reshape(3, 4)                 # 变成 (3, 4)
x.view(3, 4)                    # 类似 reshape，要求内存连续
x.reshape(3, 4).T               # 转置，变成 (4, 3)
x.reshape(3, 4)[0]              # 第 0 行
x.reshape(3, 4)[:, 1]           # 第 1 列
x.reshape(3, 4)[0, 0]           # 单个元素（仍是 0 维张量）
x.reshape(3, 4)[0, 0].item()    # 转成 Python 数字
```

> 小技巧：不确定维度大小时用 `-1`，如 `x.reshape(3, -1)` 自动推算。

### 3.5 与 NumPy 互转

```python
import numpy as np

arr = np.array([1.0, 2.0, 3.0])
t = torch.from_numpy(arr)       # NumPy -> Tensor（共享内存）
back = t.numpy()                # Tensor -> NumPy
```

---

## 4. 自动求导 autograd

autograd 是 PyTorch 的灵魂。核心规则：

1. 给张量设置 `requires_grad=True`，PyTorch 会记录它参与的所有计算。
2. 对最终结果调用 `.backward()`，自动反向求出梯度。
3. 梯度存放在各张量的 `.grad` 属性里。
4. 梯度默认会**累加**，每次反向传播前要清零。

```python
w = torch.tensor(2.0, requires_grad=True)
b = torch.tensor(1.0, requires_grad=True)
x = torch.tensor(3.0)

y = w * x + b              # 前向：2*3 + 1 = 7
loss = (y - 10.0) ** 2     # loss = (7-10)^2 = 9

loss.backward()            # 反向传播

print(w.grad)              # dL/dw = 2*(7-10)*3 = -18
print(b.grad)              # dL/db = 2*(7-10)   = -6
```

**为什么梯度是负数？** 因为当前 loss 比目标大，参数需要往增大的方向调整（减去负数）才能降低 loss。

**推理时关闭求导**（省内存、提速）：

```python
with torch.no_grad():
    y = w * x + b
```

**清零梯度**（训练循环里每步必做）：

```python
w.grad.zero_()   # 原地清零
```

---

## 5. CPU 与 GPU

```python
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

x = torch.rand(2, 3).to(device)     # 张量搬到设备
# 模型也可以 .to(device)
```

注意：**参与运算的张量必须在同一设备上**，否则会报错。常见做法是：开头定义 `device`，模型和数据都 `.to(device)`。

---

## 6. 用 nn.Module 搭模型

`torch.nn` 提供现成的层（`Linear`、`Conv2d`、`ReLU` 等）。自定义模型继承 `nn.Module`，在 `__init__` 里定义层，在 `forward` 里写计算过程：

```python
import torch.nn as nn

class LinearRegression(nn.Module):
    def __init__(self):
        super().__init__()
        self.linear = nn.Linear(1, 1)   # 输入 1 维，输出 1 维

    def forward(self, x):
        return self.linear(x)

model = LinearRegression()
print(model)                             # 打印网络结构
print(list(model.parameters()))          # 可训练参数（权重和偏置）
```

多层示例：

```python
class MLP(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(10, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
        )

    def forward(self, x):
        return self.net(x)
```

---

## 7. 数据加载 Dataset 与 DataLoader

- `Dataset`：告诉 PyTorch 一条数据长什么样、一共有多少条。
- `DataLoader`：负责分批（batch）、打乱（shuffle）、并行加载。

```python
from torch.utils.data import TensorDataset, DataLoader

x = torch.rand(1000, 1)
y = 3 * x + 2

dataset = TensorDataset(x, y)                    # 最简单的 Dataset
loader = DataLoader(dataset, batch_size=64, shuffle=True)

for batch_x, batch_y in loader:
    print(batch_x.shape, batch_y.shape)          # (64, 1) (64, 1)
    break
```

自定义 Dataset（处理图片、文本等真实数据时用）：

```python
from torch.utils.data import Dataset

class MyDataset(Dataset):
    def __init__(self, xs, ys):
        self.xs = xs
        self.ys = ys

    def __len__(self):
        return len(self.xs)

    def __getitem__(self, idx):
        return self.xs[idx], self.ys[idx]
```

---

## 8. 损失函数与优化器

**损失函数**衡量预测值和真实值的差距：

| 任务 | 常用损失 | 代码 |
|---|---|---|
| 回归 | 均方误差 | `nn.MSELoss()` |
| 二分类 | 二元交叉熵 | `nn.BCEWithLogitsLoss()` |
| 多分类 | 交叉熵 | `nn.CrossEntropyLoss()` |

**优化器**根据梯度更新参数：

```python
loss_fn = nn.MSELoss()
optimizer = torch.optim.SGD(model.parameters(), lr=0.01)
# 也常用 torch.optim.Adam(model.parameters(), lr=1e-3)
```

---

## 9. 完整训练循环

训练循环的固定四步，背下来：

```python
optimizer.zero_grad()     # 1. 清空上一步的梯度
loss.backward()           # 2. 反向传播算梯度
optimizer.step()          # 3. 用梯度更新参数
```

完整示例（线性回归拟合 `y = 3x + 2`）：

```python
import torch
import torch.nn as nn
from torch.utils.data import TensorDataset, DataLoader

torch.manual_seed(42)

# 1. 造数据
x = torch.rand(1000, 1) * 10
y = 3 * x + 2 + torch.randn(1000, 1) * 0.5

loader = DataLoader(TensorDataset(x, y), batch_size=64, shuffle=True)

# 2. 定义模型、损失、优化器
class LinearRegression(nn.Module):
    def __init__(self):
        super().__init__()
        self.linear = nn.Linear(1, 1)

    def forward(self, x):
        return self.linear(x)

model = LinearRegression()
loss_fn = nn.MSELoss()
optimizer = torch.optim.SGD(model.parameters(), lr=0.01)

# 3. 训练
for epoch in range(20):
    for batch_x, batch_y in loader:
        pred = model(batch_x)              # 前向预测
        loss = loss_fn(pred, batch_y)      # 计算损失

        optimizer.zero_grad()              # 清梯度
        loss.backward()                    # 反向传播
        optimizer.step()                   # 更新参数

    if (epoch + 1) % 5 == 0:
        print(f"epoch {epoch + 1:2d} | loss = {loss.item():.4f}")

# 4. 查看学到的参数（应接近 w=3, b=2）
print("w =", model.linear.weight.item())
print("b =", model.linear.bias.item())
```

一个 epoch 表示把训练数据完整看一遍；`batch_size` 表示每次喂给模型多少条数据。

---

## 10. 模型保存与加载

推荐只保存参数（`state_dict`），加载时先建同结构模型：

```python
# 保存
torch.save(model.state_dict(), "linear.pt")

# 加载
model2 = LinearRegression()
model2.load_state_dict(torch.load("linear.pt"))
model2.eval()                          # 切到推理模式
```

推理时：

```python
with torch.no_grad():
    pred = model2(torch.tensor([[5.0]]))
print(pred)
```

---

## 11. 常见坑

| 现象 | 原因 | 解决 |
|---|---|---|
| loss 不下降或震荡 | 学习率太大/太小 | 调 `lr`，或换 Adam |
| 梯度越来越大 | 忘记 `zero_grad()`，梯度累加 | 每步先 `optimizer.zero_grad()` |
| 报错 device 不一致 | 模型和数据不在同一设备 | 模型和数据都 `.to(device)` |
| 推理结果和训练不一致 | 忘记 `model.eval()` / 没用 `no_grad()` | 推理前 `model.eval()` + `torch.no_grad()` |
| 形状对不上 | 广播规则或维度写错 | 打印 `.shape` 排查 |
| 对叶子张量做原地操作报错 | 如 `w += 1` 且 `requires_grad=True` | 用 `w = w + 1` 或 `with torch.no_grad()` |

---

## 12. 下一步学什么

1. **张量与 autograd**（本文第 3、4 节 + `first_pytorch.py`）——先吃透
2. **`nn.Module` + 训练循环**（本文第 6–9 节）——自己跑通线性回归
3. **分类任务**——用 `CrossEntropyLoss` 跑通 MNIST 手写数字识别
4. **`torchvision` / `transformers`**——加载真实数据集和预训练模型
5. **模型导出与部署**——ONNX、TorchScript

> 建议：每看完一节就动手敲一遍代码，报错比看懂更有价值。
