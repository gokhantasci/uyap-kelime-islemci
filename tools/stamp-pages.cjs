// Yalnız Pages kopyasında derleme numarasını göster. Çevrimdışı paketin sürümü sabit kalır.
const fs = require('node:fs');
const {version} = require('../package.json');

function stamp(html, run) {
  if (!/^[1-9][0-9]*$/.test(run)) throw new Error('Geçersiz Pages koşu numarası');
  const badge = 'id="app-version-badge"';
  const start = html.indexOf(badge);
  const text = '>v' + version + '</span>';
  const index = html.indexOf(text, start);
  if (start < 0 || index < 0 || html.indexOf('>', start) !== index) {
    throw new Error('Beklenen sürüm rozeti bulunamadı');
  }
  return html.slice(0, index) + '>v' + version + '+' + run + '</span>' + html.slice(index + text.length);
}

if (require.main === module) {
  const path = '_site/index.html';
  fs.writeFileSync(path, stamp(fs.readFileSync(path, 'utf8'), process.env.GITHUB_RUN_NUMBER));
}
module.exports = stamp;
