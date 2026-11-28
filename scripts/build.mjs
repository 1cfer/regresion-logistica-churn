import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'logic.mjs', 'favicon.svg']) {
  await copyFile(`public/${file}`, `dist/${file}`);
}
console.log('Static frontend ready. NumPy-only model runtime; pandas, SciPy and sklearn are not bundled.');
