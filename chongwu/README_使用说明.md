# 宠粮参考 · 项目资料包

本文件夹包含小程序全部代码、数据库结构、演示数据、初始化脚本，以及 PRD 和技术方案文档。

## 目录结构

```
chongwu/
├── pet-food-reference/          # 微信小程序项目（用微信开发者工具导入这个目录）
│   ├── project.config.json
│   ├── package.json
│   ├── miniprogram/             # 小程序前端代码
│   ├── cloudfunctions/          # 云函数代码
│   ├── database/                # 集合/索引定义、安全规则、种子数据
│   └── scripts/                 # 数据校验与数据库初始化脚本
├── docs/
│   ├── 宠粮参考_产品需求文档_PRD_V1.0.docx
│   └── 宠粮参考_小程序技术方案_微信云开发_V1.0.docx
└── README_使用说明.md
```

## 环境要求

- 微信开发者工具（最新稳定版）
- 微信小程序 AppID（个人主体即可，用于开通云开发）
- Node.js 18 及以上（运行校验与初始化脚本）
- 腾讯云 API 密钥（仅用于脚本创建集合与导入数据；也可以不用脚本，在控制台手动创建）

## 快速开始

1. 用微信开发者工具导入 `pet-food-reference` 目录，填入你的 AppID。
2. 在开发者工具中开通云开发并创建环境。
3. 把环境 ID 填入 `pet-food-reference/miniprogram/config/env.js` 的 `CLOUD_ENV_ID`。
4. 在 `pet-food-reference` 目录安装依赖并初始化数据库：

```bash
cd pet-food-reference
npm install

export TCB_ENV_ID=你的云环境ID
export TENCENTCLOUD_SECRETID=你的SecretId
export TENCENTCLOUD_SECRETKEY=你的SecretKey

npm run db:check   # 仅校验数据与结构，不连接云端
npm run db:init    # 创建集合、索引并导入演示数据
```

5. 在云开发控制台为集合配置安全规则：
   - 公开只读（`config`、`brands`、`products`、`price_stats`、`recall_records`、`product_recalls`）：粘贴 `database/rules/public-read.json`
   - 仅管理端（`price_samples`、`feedback`、`change_logs`）：粘贴 `database/rules/admin-only.json`
6. 在开发者工具中分别上传并部署 4 个云函数：
   - `getMeta`
   - `searchProducts`
   - `getCompare`
   - `submitFeedback`
7. 编译小程序，点击“检查云环境与数据库”，能看到 `dataVersion` 和四个类目即表示环境连通。

## 手动导入方式

如果不想运行初始化脚本，可以在云开发控制台：

1. 按 `database/schema/collections.json` 创建 9 个集合和索引；
2. 在对应集合中选择“导入”，导入 `database/seed/*.jsonl`，冲突模式选 `upsert`；
3. 按上面的说明配置安全规则。

## 说明

- `database/seed` 中是演示数据，产品和品牌均带“演示”标识，不是真实商品信息。
- 营养品只整理标签事实信息，不包含功效或治疗宣称，不收录兽药。
- 云开发套餐与计费以微信开发者工具/云开发控制台为准；腾讯云密钥请勿提交到代码仓库。
