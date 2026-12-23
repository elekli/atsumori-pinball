import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// 盤面標註工具的存檔端：POST /__feedback → .plans/feedback/<時間>-<版面>-<區塊>/
// 只存在於 dev server（apply: 'serve'）。

const MAX_BYTES = 24 * 1024 * 1024;
const PNG = 'data:image/png;base64,';

class BadRequest extends Error {}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_BYTES) throw new BadRequest('too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const slug = (s: unknown): string => String(s).replace(/[^\w-]/g, '').slice(0, 40) || 'x';

const stamp = (d: Date): string => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export function feedbackPlugin(): Plugin {
  return {
    name: 'table-feedback',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      const git = (...args: string[]): string => {
        try {
          return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
        } catch {
          return '';
        }
      };
      server.middlewares.use('/__feedback', async (req, res) => {
        const reply = (status: number, body: object) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        // 限定 application/json：別的網站跨來源送這種請求會先被瀏覽器的 preflight 擋下
        if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return reply(405, { error: 'POST application/json only' });
        try {
          const raw = await readBody(req);
          let body: { report?: { table?: string; zone?: string }; markdown?: string; image?: string };
          try {
            body = JSON.parse(raw);
          } catch {
            throw new BadRequest('invalid JSON');
          }
          const { report, markdown, image } = body ?? {};
          if (!report || typeof markdown !== 'string' || typeof image !== 'string' || !image.startsWith(PNG)) throw new BadRequest('bad payload');
          const commit = git('rev-parse', '--short', 'HEAD') || 'unknown';
          const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
          const dirty = git('status', '--porcelain', '--', 'src') !== '';
          const dir = join(root, '.plans', 'feedback', `${stamp(new Date())}-${slug(report.table)}-${slug(report.zone)}`);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'board.png'), Buffer.from(image.slice(PNG.length), 'base64'));
          writeFileSync(join(dir, 'feedback.json'), JSON.stringify({ commit, branch, dirty, ...report }, null, 1));
          const base = `\`${commit}\`（${branch}${dirty ? '，src 有未 commit 的修改' : ''}）`;
          writeFileSync(join(dir, 'feedback.md'), markdown.replace('{{commit}}', () => base));
          reply(200, { dir });
        } catch (e) {
          if (!(e instanceof BadRequest)) server.config.logger.error(`[feedback] ${String(e)}`);
          reply(e instanceof BadRequest ? 400 : 500, { error: e instanceof Error ? e.message : String(e) });
        }
      });
    },
  };
}
