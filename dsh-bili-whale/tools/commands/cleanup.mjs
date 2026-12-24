import { DSH_HOME } from '../lib/paths.mjs'
import { cleanupArtifacts } from '../lib/artifact-cleanup.mjs'

const args = process.argv.slice(2)
const flagValue = (name) => {
  const idx = args.indexOf(name)
  return idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : null
}

const dryRun = args.includes('--dry')
const asJson = args.includes('--json')
const daysRaw = flagValue('--days')
const maxAgeDays = daysRaw !== null ? Number(daysRaw) : 3

const result = cleanupArtifacts({ dshHome: DSH_HOME, maxAgeDays, dryRun })
if (asJson) {
  console.log(JSON.stringify(result, null, 2))
} else {
  const mb = (result.freedBytes / 1024 / 1024).toFixed(2)
  const tag = result.dryRun ? '[dry]' : '[已清理]'
  console.log(`${tag} 阈值=${result.maxAgeDays} 天：文件 ${result.deletedFiles} 个、临时目录 ${result.deletedDirs} 个，释放 ${mb} MB`)
  for (const [dir, info] of Object.entries(result.byDir)) {
    if (info.deletedFiles || info.deletedDirs) {
      console.log(`  - ${dir}: 文件 ${info.deletedFiles}、临时目录 ${info.deletedDirs}（${(info.freedBytes / 1024 / 1024).toFixed(2)} MB）`)
    }
  }
  if (result.errors.length) {
    console.error(`错误 (${result.errors.length}): ${result.errors.join('; ')}`)
    process.exit(1)
  }
}
