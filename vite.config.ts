import { defineConfig } from 'vite';
import { feedbackPlugin } from './tools/feedback-plugin.ts';

export default defineConfig({
  plugins: [feedbackPlugin()],
  server: { host: '127.0.0.1', allowedHosts: ['.ts.net'] },
  preview: { host: '127.0.0.1', allowedHosts: ['.ts.net'] },
  // .plans/ 是不進 git 的草稿模擬
  test: { exclude: ['**/node_modules/**', '.plans/**'] },
});
