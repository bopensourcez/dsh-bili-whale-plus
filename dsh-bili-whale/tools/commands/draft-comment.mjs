// draft-comment.mjs — 调用外部高网感写作模型（默认火山方舟豆包）生成 B 站公开评论。
// 用法：
//   node tools/bili.mjs draft-comment --bvid <BV...> [--report <round.json>] [--angle "<切入点>"] [--context "<补充>"] [--dry|--preview] [--json]
//   node tools/bili.mjs draft-comment --status [--json]
import { config } from '../lib/config.mjs'
import { createHealthStore } from '../lib/account-health.mjs'
import {
  generatePublicComment,
  loadWriterSecret,
  writerConfig,
  WRITER_SECRET_PATH,
} from '../lib/comment-writer.mjs'

const args = new Map()
const positionals = []
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i]
  if (a.startsWith('--')) {
    const key = a.slice(2)
    const next = process.argv[i + 1]
    if (next === undefined || next.startsWith('--')) args.set(key, true)
    else { args.set(key, next); i += 1 }
  } else {
    positionals.push(a)
  }
}

const JSON_OUT = args.has('json')
const DRY = args.has('dry')
const STATUS = args.has('status')
const cfg = config({ fresh: true })

// 现在不能发就不写，省得白花模型额度。--preview 只写给人看，不受这道闸限制。
if (!STATUS && !DRY && !args.has('preview')) {
  const gate = createHealthStore({ cfg }).gate()
  if (!gate.ok && !gate.wait) {
    if (JSON_OUT) console.log(JSON.stringify({ ok: false, skipped: true, reason: 'gate-' + gate.state, message: gate.reason }))
    else console.error(`现在不能发评论：${gate.reason}。本轮继续看片和点赞，不用再试写评。`)
    process.exit(3)
  }
}

if (STATUS) {
  const w = writerConfig(cfg.commentWriter)
  const s = loadWriterSecret()
  const info = {
    enabled: w.enabled,
    enforce: w.enforce,
    baseUrl: s.baseUrlOverride || w.baseUrl,
    model: s.modelOverride || w.model || '',
    thinking: w.thinking,
    temperature: w.temperature,
    maxTokens: w.maxTokens,
    apiKeyConfigured: Boolean(s.apiKey),
    apiKeySource: s.source,
    secretPath: WRITER_SECRET_PATH,
  }
  if (JSON_OUT) {
    console.log(JSON.stringify(info, null, 2))
  } else {
    console.log('=== 外部写作模型状态（commentWriter） ===')
    console.log(`  enabled  : ${info.enabled}`)
    console.log(`  enforce  : ${info.enforce}`)
    console.log(`  baseUrl  : ${info.baseUrl}`)
    console.log(`  model    : ${info.model || '(未填写)'}`)
    console.log(`  thinking : ${info.thinking || '(omitted)'}`)
    console.log(`  apiKey   : ${info.apiKeyConfigured ? '已配置 (' + info.apiKeySource + ')' : '未配置（请写入 ' + WRITER_SECRET_PATH + '）'}`)
  }
  process.exit(0)
}

const bvid = String(args.get('bvid') ?? positionals[0] ?? '').trim()
const reportPath = String(args.get('report') ?? '').trim()
const context = String(args.get('context') ?? '').trim()
const angle = String(args.get('angle') ?? '').trim()

if (!bvid && !context) {
  console.error('用法: node tools/bili.mjs draft-comment --bvid <BV...> [--report <round.json>] [--angle "<切入点>"] [--context "<补充>"] [--dry] [--json]')
  console.error('      node tools/bili.mjs draft-comment --status')
  process.exit(2)
}

try {
  const res = await generatePublicComment({
    bvid,
    reportPath,
    context,
    angle,
    cfg,
    dry: DRY,
  })
  if (JSON_OUT) {
    console.log(JSON.stringify(res, null, 2))
  } else if (DRY) {
    console.log('=== [dry] 外部写作模型输入预检（未发起 API 请求） ===')
    console.log(`  目标    : ${res.bvid || '(无BV)'} · ${res.title || '(无标题)'}`)
    console.log(`  素材来源: ${res.sourceFile || '(仅 --context)'}（含字幕: ${res.hasSubtitles ? '是' : '否'}，含画面拼图: ${res.hasFrameSheet ? '是' : '否'}）`)
    console.log(`  模型    : ${res.config.model} @ ${res.config.baseUrl}（thinking=${res.config.thinking}）`)
    console.log(`  密钥    : ${res.config.apiKeyConfigured ? '已配置 (' + res.config.apiKeySource + ')' : '未配置'}`)
    console.log(`  总字数  : ${res.promptChars} 字`)
  } else if (res.ok) {
    console.log(`[writer:${res.model}] draftId=${res.draftId} bucket=${res.bucket ?? '-'} attempt=${res.attempt}` + (res.usage ? ` tokens=${res.usage.prompt_tokens ?? '?'}+${res.usage.completion_tokens ?? '?'}` : ''))
    console.log(`挑中：${res.angle || '-'} · ${res.score} 分 · ${res.why}`)
    console.log(`COMMENT: ${res.text}`)
  } else if (res.skipped) {
    console.error(`[writer:${res.model}] SKIP（不适合评论，请换下一条视频）：${res.skipReason}`)
    process.exit(5)
  }
  process.exit(res.ok ? 0 : 4)
} catch (e) {
  if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: e.message }, null, 2))
  else console.error('draft-comment 失败：' + e.message)
  process.exit(1)
}
