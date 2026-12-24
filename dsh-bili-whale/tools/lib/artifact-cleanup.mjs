import fs from 'node:fs'
import path from 'node:path'

const TARGETS = Object.freeze([
  { rel: ['shots', 'covers'], exts: new Set(['.jpg', '.jpeg', '.png', '.webp']), tempDirs: false },
  { rel: ['shots', 'video'], exts: new Set(['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.flv']), tempDirs: true },
  { rel: ['shots', 'subs'], exts: new Set(['.txt', '.json', '.srt']), tempDirs: false },
  { rel: ['whale-work', 'rounds'], exts: new Set(['.json', '.txt', '.md']), tempDirs: false },
])

function safeLstat(targetPath) {
  try { return fs.lstatSync(targetPath) } catch (err) {
    if (err?.code === 'ENOENT') return null
    throw err
  }
}

/**
 * Remove stale cached media artifacts (`shots/*` and `whale-work/rounds/*`) older than `maxAgeDays`,
 * plus abandoned `.frames-*` temp directories older than `tempAgeMinutes`. Never follows symlinks.
 */
export function cleanupArtifacts({
  dshHome,
  maxAgeDays = 3,
  tempAgeMinutes = 60,
  dryRun = false,
  now = Date.now,
} = {}) {
  if (!dshHome) throw new Error('cleanupArtifacts requires dshHome')
  const days = Number(maxAgeDays)
  if (!Number.isFinite(days) || days < 1 || days > 365) throw new Error('maxAgeDays 须为 1–365 之间的数字')
  const tempMin = Number(tempAgeMinutes)
  if (!Number.isFinite(tempMin) || tempMin < 1 || tempMin > 10080) throw new Error('tempAgeMinutes 须为 1–10080 之间的数字')

  const ts = now()
  const fileCutoffMs = ts - days * 86_400_000
  const tempCutoffMs = ts - tempMin * 60_000
  const summary = {
    dryRun: Boolean(dryRun),
    maxAgeDays: days,
    deletedFiles: 0,
    deletedDirs: 0,
    freedBytes: 0,
    byDir: {},
    errors: [],
  }

  const rootStat = safeLstat(dshHome)
  if (!rootStat || rootStat.isSymbolicLink() || !rootStat.isDirectory()) return summary

  for (const spec of TARGETS) {
    const label = spec.rel.join('/')
    const dir = path.join(dshHome, ...spec.rel)
    const bucket = { deletedFiles: 0, deletedDirs: 0, freedBytes: 0 }
    summary.byDir[label] = bucket

    // Walk segments individually so no intermediate directory symlink is followed.
    let walk = dshHome
    let safeDir = true
    for (const seg of spec.rel) {
      walk = path.join(walk, seg)
      const st = safeLstat(walk)
      if (!st || st.isSymbolicLink() || !st.isDirectory()) { safeDir = false; break }
    }
    if (!safeDir) continue

    let entries
    try { entries = fs.readdirSync(dir) } catch (err) {
      summary.errors.push(`${label}: ${err?.message ?? err}`)
      continue
    }

    for (const name of entries) {
      const full = path.join(dir, name)
      const st = safeLstat(full)
      if (!st || st.isSymbolicLink()) continue

      if (st.isDirectory()) {
        if (!spec.tempDirs || !name.startsWith('.frames-') || st.mtimeMs >= tempCutoffMs) continue
        try {
          if (!dryRun) fs.rmSync(full, { recursive: true, force: true })
          bucket.deletedDirs += 1
          summary.deletedDirs += 1
        } catch (err) {
          summary.errors.push(`${label}/${name}: ${err?.message ?? err}`)
        }
        continue
      }

      if (!st.isFile()) continue
      const ext = path.extname(name).toLowerCase()
      if (!spec.exts.has(ext) || st.mtimeMs >= fileCutoffMs) continue
      try {
        if (!dryRun) fs.unlinkSync(full)
        bucket.deletedFiles += 1
        bucket.freedBytes += st.size
        summary.deletedFiles += 1
        summary.freedBytes += st.size
      } catch (err) {
        summary.errors.push(`${label}/${name}: ${err?.message ?? err}`)
      }
    }
  }

  return summary
}
