import os from 'node:os'
import path from 'node:path'

export const HOME = process.env.HOME || os.homedir()
export const DSH_HOME = process.env.DSH_HOME || path.join(HOME, '.dsh')
export const CFG_FILE = process.env.BILI_WHALE_CONFIG || path.join(DSH_HOME, 'bili-whale.config.json')
export const CRED_FILE = path.join(HOME, '.bili-ai', 'credentials.json')
export const WRITER_SECRET_FILE = path.join(HOME, '.bili-ai', 'comment-writer.json')
export const TRAFFIC_FILE = path.join(HOME, '.bili-ai', 'traffic-state.json')
export const ENGINE_DIR = path.join(DSH_HOME, 'plugins', 'dsh-bili-whale')
export const DESKTOP_PATCH_FILE = path.join(DSH_HOME, 'profiles', 'desktop', 'cordis.patch.yml')
