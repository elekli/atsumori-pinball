import { getStore } from '@netlify/blobs';
import { handle, type BoardStore } from '../../src/leaderboard/server';

// 跨玩家排行榜：GET 取前 20 名，POST {name, score, ending} 登錄。資料放 Netlify Blobs。

export default async (req: Request, context: { ip?: string }) => {
  const store = getStore({ name: 'leaderboard', consistency: 'strong' }) as unknown as BoardStore;
  // 雜湊 IP 用的鹽：沒設環境變數就用站台 ID（只用來分辨同一來源，不需保密到底）
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
  const salt = env.LEADERBOARD_SALT ?? env.SITE_ID ?? 'pinball';
  return handle(req, store, context.ip ?? req.headers.get('x-nf-client-connection-ip') ?? 'unknown', { salt });
};

// Netlify 靜態解析 config，必須寫字面值（與 src/leaderboard/shared.ts 的 API_PATH 相同）
export const config = { path: '/api/scores' };
