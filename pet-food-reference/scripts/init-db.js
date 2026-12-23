#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT, 'database');
const IS_DRY_RUN = process.argv.includes('--dry-run');

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function runValidation() {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'validate-data.js')], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitImport(database, jobId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const status = await database.migrateStatus(jobId);
    if (status.Status === 'success') return status;
    if (status.Status === 'fail') {
      throw new Error(status.ErrorMsg || '数据导入失败');
    }
    await wait(1000);
  }
  throw new Error('数据导入超时，请到云开发控制台查看导入任务状态');
}

async function main() {
  runValidation();

  const collections = loadJson(path.join(DB_DIR, 'schema', 'collections.json')).collections;
  const seedFiles = collections
    .map((item) => ({
      name: item.name,
      file: path.join(DB_DIR, 'seed', `${item.name}.jsonl`),
    }))
    .filter((item) => fs.existsSync(item.file));

  if (IS_DRY_RUN) {
    const indexCount = collections.reduce((sum, item) => sum + item.indexes.length, 0);
    console.log('\n[dry-run] 环境与数据结构检查');
    console.log(`  - 集合：${collections.length} 个`);
    console.log(`  - 索引：${indexCount} 个`);
    console.log(`  - 种子文件：${seedFiles.length} 个（${seedFiles.map((item) => item.name).join('、')}）`);
    console.log('  - 未连接云端，未做任何写入');
    return;
  }

  const envId = process.env.TCB_ENV_ID;
  const secretId = process.env.TENCENTCLOUD_SECRETID;
  const secretKey = process.env.TENCENTCLOUD_SECRETKEY;

  if (!envId || !secretId || !secretKey) {
    console.error('缺少环境变量：请设置 TCB_ENV_ID、TENCENTCLOUD_SECRETID、TENCENTCLOUD_SECRETKEY');
    process.exit(1);
  }

  let CloudBase;
  try {
    const mod = require('@cloudbase/manager-node');
    CloudBase = mod.default || mod;
  } catch (err) {
    console.error('未安装 @cloudbase/manager-node，请先在项目根目录执行 npm install');
    process.exit(1);
  }

  const app = typeof CloudBase.init === 'function'
    ? CloudBase.init({ secretId, secretKey, envId })
    : new CloudBase({ secretId, secretKey, envId });
  const { database } = app;

  console.log(`连接环境：${envId}`);

  for (const def of collections) {
    const exists = await database.checkCollectionExists(def.name);
    if (!exists.Exists) {
      await database.createCollection(def.name);
      console.log(`创建集合：${def.name}`);
    } else {
      console.log(`集合已存在：${def.name}`);
    }

    if (Array.isArray(def.indexes) && def.indexes.length > 0) {
      const CreateIndexes = def.indexes.map((index) => ({
        IndexName: index.name,
        MgoKeySchema: {
          MgoIsUnique: !!index.unique,
          MgoIndexKeys: index.keys.map((key) => ({
            Name: key.field,
            Direction: String(key.direction),
          })),
        },
      }));
      await database.updateCollection(def.name, { CreateIndexes });
      console.log(`  索引已同步：${def.indexes.map((index) => index.name).join('、')}`);
    }
  }

  for (const item of seedFiles) {
    const res = await database.import(
      item.name,
      { FilePath: item.file },
      { FileType: 'json', StopOnError: true, ConflictMode: 'upsert' }
    );
    const jobId = res.JobId;
    if (jobId === undefined) {
      throw new Error(`${item.name} 导入未返回 JobId，请到控制台检查`);
    }
    const status = await waitImport(database, jobId);
    console.log(`导入 ${item.name}：成功 ${status.RecordSuccess} 条，失败 ${status.RecordFail} 条`);
    if (status.RecordFail > 0) {
      throw new Error(`${item.name} 存在 ${status.RecordFail} 条导入失败`);
    }
  }

  console.log('\n数据库初始化完成。');
  console.log('还需在云开发控制台为每个集合配置安全规则：');
  console.log('  - database/rules/public-read.json 用于 config、brands、products、price_stats、recall_records、product_recalls');
  console.log('  - database/rules/admin-only.json 用于 price_samples、feedback、change_logs');
}

main().catch((err) => {
  console.error('\n初始化失败：', err && err.message ? err.message : err);
  process.exit(1);
});
