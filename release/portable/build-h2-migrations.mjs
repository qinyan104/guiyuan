#!/usr/bin/env node
/**
 * 归源 · H2 迁移生成器
 *
 * 便携版不内置 MySQL（Windows 中文路径下 mysqld 会截断路径而无法启动），改用嵌入式 H2。
 * 本脚本把 MySQL 迁移机械改写成 H2(MODE=MySQL) 可执行的版本：
 *
 *   1. 多表 UPDATE ... LEFT JOIN  →  两条可移植语句
 *   2. 一条 ALTER TABLE 里多个 ADD COLUMN  →  拆成多条
 *   3. MODIFY COLUMN ... NULL  →  ALTER COLUMN ... SET NULL
 *   4. TINYINT  →  BOOLEAN（Hibernate validate 要求 boolean 对应真实布尔列）
 *   5. MySQL 生成列 + 内联 UNIQUE INDEX  →  生成列 + 独立 CREATE UNIQUE INDEX
 *
 * 输出：backend/src/main/resources/db/migration-h2/（与 db/migration 同版本号、同顺序）
 * 校验：node release/portable/build-h2-migrations.mjs --check 只比对不写入
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', '..')
const SRC = join(ROOT, 'backend', 'src', 'main', 'resources', 'db', 'migration')
const DST = join(ROOT, 'backend', 'src', 'main', 'resources', 'db', 'migration-h2')
const CHECK = process.argv.includes('--check')

/** 生成列 + 内联唯一索引需要整体改写（H2 不支持 STORED 与 ALTER 内联 ADD UNIQUE INDEX）。 */
const HAND_WRITTEN = {
  'V24__add_concurrency_unique_constraints.sql': `-- H2 变体：MySQL 生成列 + 内联 UNIQUE INDEX 改写为独立索引语句
ALTER TABLE person_claims
    ADD COLUMN active_person_db_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'ACTIVE' THEN person_db_id ELSE NULL END);
ALTER TABLE person_claims
    ADD COLUMN pending_claim_user_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN user_id ELSE NULL END);

CREATE UNIQUE INDEX uk_person_claims_active_person ON person_claims (publication_id, active_person_db_id);
CREATE UNIQUE INDEX uk_person_claims_pending_user ON person_claims (publication_id, person_db_id, pending_claim_user_id);

ALTER TABLE branch_sync_requests
    ADD COLUMN pending_target_revision BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN target_revision ELSE NULL END);

CREATE UNIQUE INDEX uk_bsr_pending ON branch_sync_requests (branch_publication_id, master_publication_id, mount_person_id, pending_target_revision);

DELETE FROM photos
WHERE person_db_id IS NOT NULL
  AND person_db_id NOT IN (SELECT id FROM persons);
`,
}

function toH2(name, sql) {
  if (HAND_WRITTEN[name]) return HAND_WRITTEN[name]

  let out = sql

  // 1. MySQL 多表 UPDATE（V16 的角色补齐）
  if (/UPDATE\s+users\s+u\s+LEFT JOIN/i.test(out)) {
    out = out.replace(
      /UPDATE users u[\s\S]*?WHERE u\.role IS NULL OR u\.role = '';/i,
      `UPDATE users
SET role = 'SUPER_ADMIN'
WHERE (role IS NULL OR role = '')
  AND id = (SELECT MIN(id) FROM users WHERE role IS NULL OR role = '' OR role = 'ADMIN');

UPDATE users
SET role = 'ADMIN'
WHERE role IS NULL OR role = '';`,
    )
  }

  // 2. 拆分多列 ALTER TABLE
  for (const block of [...out.matchAll(/ALTER TABLE\s+(\w+)\s+([\s\S]*?);/g)]) {
    const [whole, table, body] = block
    if (!/ADD COLUMN/i.test(body)) continue
    const parts = body
      .split(/,\s*(?=ADD COLUMN)/i)
      .map(part => part.trim())
      .filter(Boolean)
    if (parts.length < 2) continue
    out = out.replace(whole, parts.map(part => `ALTER TABLE ${table}\n    ${part};`).join('\n'))
  }

  // 3. MODIFY COLUMN（本仓库只用于放宽 NULL）
  out = out.replace(
    /ALTER TABLE\s+(\w+)\s+MODIFY COLUMN\s+(\w+)\s+[^;]*\bNULL\s*;/gi,
    'ALTER TABLE $1 ALTER COLUMN $2 SET NULL;',
  )

  // 4. 布尔列（MySQL 的 TINYINT / TINYINT(1) → H2 BOOLEAN）
  out = out.replace(/\bTINYINT\b(\s*\(\s*\d+\s*\))?/gi, 'BOOLEAN')

  return out
}

function build() {
  const files = readdirSync(SRC).filter(name => name.endsWith('.sql')).sort()
  const generated = files.map(name => [name, toH2(name, readFileSync(join(SRC, name), 'utf8'))])

  if (CHECK) {
    let drifted = 0
    for (const [name, content] of generated) {
      let existing = ''
      try {
        existing = readFileSync(join(DST, name), 'utf8')
      } catch {
        existing = ''
      }
      if (existing !== content) {
        console.log(`· 需要重新生成：${name}`)
        drifted += 1
      }
    }
    if (drifted > 0) {
      console.error(`H2 迁移与 MySQL 迁移不同步（${drifted} 个文件），请运行：node release/portable/build-h2-migrations.mjs`)
      process.exit(1)
    }
    console.log(`✓ H2 迁移与 MySQL 迁移同步（${generated.length} 个文件）`)
    return
  }

  rmSync(DST, { recursive: true, force: true })
  mkdirSync(DST, { recursive: true })
  for (const [name, content] of generated) {
    writeFileSync(join(DST, name), content)
  }
  console.log(`已生成 ${generated.length} 个 H2 迁移 → ${DST}`)
}

build()
