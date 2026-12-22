import torch

# ---------- 1. 创建张量 ----------
a = torch.tensor([1.0, 2.0, 3.0])
print("a =", a, "| shape:", a.shape, "| dtype:", a.dtype)

zeros = torch.zeros(2, 3)
rand = torch.rand(2, 3)        # [0, 1) 均匀分布
seq = torch.arange(0, 10, 2)   # 0, 2, 4, 6, 8
print("zeros:\n", zeros)
print("rand:\n", rand)
print("arange:", seq)

# ---------- 2. 形状与运算 ----------
x = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
y = torch.tensor([[5.0, 6.0], [7.0, 8.0]])
print("x + y =\n", x + y)
print("x * y =\n", x * y)      # 逐元素相乘
print("x @ y =\n", x @ y)      # 矩阵乘法
print("x.T =\n", x.T)
print("x.reshape(4) =", x.reshape(4))

# 广播：形状不同的张量也能一起运算
col = torch.tensor([[10.0], [20.0]])  # shape (2, 1)
print("x + col =\n", x + col)         # (2, 2) + (2, 1) -> (2, 2)

# ---------- 3. 自动求导 autograd ----------
# requires_grad=True 表示：这个张量需要被记录计算过程、参与求导
w = torch.tensor(2.0, requires_grad=True)
b = torch.tensor(1.0, requires_grad=True)
x_in = torch.tensor(3.0)

y_hat = w * x_in + b          # 前向：2 * 3 + 1 = 7
loss = (y_hat - 10.0) ** 2    # 目标值是 10，loss = (7 - 10)^2 = 9
print("y_hat =", y_hat.item(), "| loss =", loss.item())

# 反向传播：自动算出 d(loss)/dw 和 d(loss)/db
loss.backward()
print("dL/dw =", w.grad.item(), "| dL/db =", b.grad.item())

# 手算验证：loss = (w * x + b - 10)^2
# dL/dw = 2 * (w*x + b - 10) * x = 2 * (7 - 10) * 3 = -18
# dL/db = 2 * (w*x + b - 10)     = 2 * (7 - 10)     = -6

# 梯度会累加，训练时每步开始前要清零（第 2 步会反复用到）
w.grad.zero_()
print("清零后 w.grad =", w.grad.item())
