import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';

// Temporary local map travel. Set to false and rebuild to remove the entry and button.
const CITY_TRAVEL = true;

const BUILD_ID = String(
  process.env.GITHUB_SHA ||
  process.env.VITE_BUILD_ID ||
  Date.now()
).slice(0, 40);

function buildSynchronizationPlugin() {
  return {
    name: 'mn-build-synchronization',
    transformIndexHtml(html) {
      // Keep the window property name intact, even for numeric build IDs.
      return html.replace("'__MN_BUILD_ID__'", () => JSON.stringify(BUILD_ID).replaceAll('<', '\\u003c'));
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'mn-build.json',
        source: JSON.stringify({ buildId: BUILD_ID }),
      });

      // Рабочие PNG добавляются владельцем проекта в корень репозитория.
      // Сборка не падает, пока файла ещё нет, а после добавления кладёт его рядом с index.html.
      ['grabl.png', 'benzopila.png', 'brus.png'].forEach((fileName) => {
        if (!existsSync(fileName)) return;
        this.emitFile({
          type: 'asset',
          fileName,
          source: readFileSync(fileName),
        });
      });
    },
  };
}

export default defineConfig({
  root: '.',
  define: { __MN_CITY_TRAVEL__: JSON.stringify(CITY_TRAVEL) },
  base: '/Don/',
  plugins: [buildSynchronizationPlugin()],
  build: {
    rollupOptions: { input: CITY_TRAVEL ? ['index.html', 'travel.html'] : ['index.html'] },
    outDir: 'dist',
    emptyOutDir: true,
  },
});

