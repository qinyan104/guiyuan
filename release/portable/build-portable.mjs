#!/usr/bin/env node
/**
 * 归源 · 便携版打包器
 *
 * 产出一个免安装的 Windows 便携包：精简 Java 运行时 + 嵌入式 H2 + 前端产物 + 启动脚本。
 * 用户拿到 zip 后：解压 → 双击「启动归源.bat」→ 浏览器自动打开。不需要 Java / MySQL / Docker。
 *
 * 用法：
 *   node release/portable/build-portable.mjs --build
 *   node release/portable/build-portable.mjs --jdk="D:/code_tools/JDK17" --out="C:/Users/HX/guiyuan-portable"
 *
 * 说明：
 *   - 不再内置 MySQL：Windows 中文路径下 mysqld 会把路径截断而无法启动（实测），
 *     因此便携版使用嵌入式 H2（迁移由 build-h2-migrations.mjs 生成并校验同步）。
 *   - 后端 jar 与 Docker 部署共用；H2 迁移与 portable 档配置随 jar 一起分发。
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = resolve(import.meta.dirname, '..', '..')
const args = new Map(
  process.argv.slice(2).map(arg => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
    return [key, value]
  }),
)

const JDK = args.get('jdk') ?? process.env.JDK17 ?? 'D:/code_tools/JDK17'
const OUT = resolve(args.get('out') ?? 'C:/Users/HX/guiyuan-portable')
const NAME = '归源-便携版'
const DIST = join(OUT, NAME)
const BUILD = args.has('build')

/** Spring Boot + H2 运行所需的最小模块集（已实测可启动并提供前端）。 */
const JLINK_MODULES = [
  'java.base,java.desktop,java.sql,java.naming,java.management,java.net.http',
  'java.xml,java.instrument,java.security.jgss,jdk.crypto.ec,jdk.crypto.cryptoki',
  'jdk.unsupported,jdk.zipfs',
].join(',')

function run(cmd, cmdArgs, cwd = ROOT) {
  // Windows 下 .cmd/.bat 必须过 shell，否则 spawnSync 直接 EINVAL。
  const needsShell = /\.(cmd|bat)$/i.test(cmd)
  execFileSync(cmd, cmdArgs, { cwd, stdio: 'inherit', shell: needsShell })
}

function log(message) {
  console.log(`· ${message}`)
}

function findJar() {
  const dir = join(ROOT, 'backend', 'target')
  const jars = readdirSync(dir).filter(name => name.endsWith('.jar') && !name.endsWith('-sources.jar'))
  if (jars.length === 0) throw new Error('backend/target 下没有 jar，请先构建后端')
  return join(dir, jars[0])
}

function sizeOf(target) {
  let total = 0
  for (const entry of readdirSync(target)) {
    const full = join(target, entry)
    const stat = statSync(full)
    total += stat.isDirectory() ? sizeOf(full) : stat.size
  }
  return total
}

const mb = bytes => `${Math.round(bytes / 1024 / 1024)}MB`

function main() {
  if (!existsSync(join(JDK, 'bin', 'jlink.exe'))) throw new Error(`找不到 JDK 17：${JDK}`)

  if (BUILD) {
    log('生成并校验 H2 迁移')
    run(process.execPath, [join(ROOT, 'release', 'portable', 'build-h2-migrations.mjs')])
    log('构建后端 jar')
    run(join(ROOT, 'backend', 'mvnw.cmd'), ['-B', '-q', '-DskipTests', 'package'], join(ROOT, 'backend'))
    log('构建前端产物')
    run('npm.cmd', ['run', 'build'], join(ROOT, 'frontend'))
  } else {
    run(process.execPath, [join(ROOT, 'release', 'portable', 'build-h2-migrations.mjs'), '--check'])
  }

  const jar = findJar()
  log(`使用后端 jar：${basename(jar)}`)

  rmSync(DIST, { recursive: true, force: true })
  mkdirSync(join(DIST, 'app'), { recursive: true })
  mkdirSync(join(DIST, 'data'), { recursive: true })

  // 1. 后端 jar + 前端产物（前端打进 jar 的 static，单进程即可提供页面）
  const stagedJar = join(DIST, 'app', 'app.jar')
  cpSync(jar, stagedJar)
  const injectDir = join(OUT, '.inject', 'BOOT-INF', 'classes', 'static')
  rmSync(join(OUT, '.inject'), { recursive: true, force: true })
  mkdirSync(injectDir, { recursive: true })
  cpSync(join(ROOT, 'frontend', 'dist'), injectDir, { recursive: true })
  run(join(JDK, 'bin', 'jar.exe'), ['uf', stagedJar, '-C', join(OUT, '.inject'), 'BOOT-INF/classes/static'])
  rmSync(join(OUT, '.inject'), { recursive: true, force: true })
  log(`前端产物已写入 jar（jar ${mb(statSync(stagedJar).size)}）`)

  // 2. 精简 Java 运行时
  const runtimeDir = join(DIST, 'app', 'runtime')
  log('生成精简 Java 运行时（jlink）')
  run(join(JDK, 'bin', 'jlink.exe'), [
    '--add-modules', JLINK_MODULES,
    '--strip-debug', '--no-man-pages', '--no-header-files',
    '--compress=2', '--output', runtimeDir,
  ])

  // 3. 启动脚本与说明
  const launcher = join(import.meta.dirname, 'launcher')
  for (const file of readdirSync(launcher)) {
    if (file.toLowerCase() === 'my.ini') continue
    cpSync(join(launcher, file), join(DIST, file))
  }

  const pkgJson = JSON.parse(readFileSync(join(ROOT, 'frontend', 'package.json'), 'utf8'))
  writeFileSync(
    join(DIST, '版本信息.txt'),
    [
      `归源便携版 · 版本 ${pkgJson.version}`,
      `打包时间：${new Date().toISOString()}`,
      `Java 运行时：jlink 精简（${JLINK_MODULES}）`,
      '数据库：嵌入式 H2（文件位于 data/db，无需安装 MySQL）',
      '监听：127.0.0.1:8088（仅本机）',
      '',
      '协议：AGPL-3.0（源码见仓库）',
    ].join('\n') + '\n',
  )

  console.log('')
  log(`目录：${DIST}（${mb(sizeOf(DIST))}）`)

  const zip = join(OUT, `${NAME}.zip`)
  rmSync(zip, { force: true })
  log('压缩为 zip（体积较大，请稍候）')
  run('tar.exe', ['-a', '-c', '-f', zip, '-C', OUT, NAME])
  log(`压缩包：${zip}（${mb(statSync(zip).size)}）`)
}

main()
