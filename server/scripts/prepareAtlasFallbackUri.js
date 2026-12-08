const dns = require('node:dns').promises;
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '../.env');

async function main() {
  if (!fs.existsSync(envPath)) throw new Error('server/.env was not found.');
  const source = fs.readFileSync(envPath, 'utf8');
  const env = dotenv.parse(source);
  const srvUri = env.MONGO_URI;
  if (!srvUri?.startsWith('mongodb+srv://')) throw new Error('MONGO_URI must be an Atlas mongodb+srv:// URI.');

  const parsed = new URL(srvUri);
  const [records, txtRecords] = await Promise.all([
    dns.resolveSrv(`_mongodb._tcp.${parsed.hostname}`),
    dns.resolveTxt(parsed.hostname)
  ]);
  if (!records.length) throw new Error('Atlas returned no SRV node records.');

  const authority = srvUri.slice('mongodb+srv://'.length).split('/')[0];
  const atIndex = authority.lastIndexOf('@');
  const credentials = atIndex >= 0 ? `${authority.slice(0, atIndex)}@` : '';
  const hosts = records.map(({ name, port }) => `${name.replace(/\.$/, '')}:${port}`);
  const options = new URLSearchParams(parsed.search);
  for (const record of txtRecords.map((chunks) => chunks.join(''))) {
    for (const [key, value] of new URLSearchParams(record)) if (!options.has(key)) options.set(key, value);
  }
  if (!options.has('tls') && !options.has('ssl')) options.set('tls', 'true');
  const standardUri = `mongodb://${credentials}${hosts.join(',')}${parsed.pathname || '/'}?${options.toString()}`;

  const lines = source.split(/\r?\n/);
  const existing = lines.findIndex((line) => /^\s*MONGO_URI_STANDARD\s*=/.test(line));
  const newLine = `MONGO_URI_STANDARD=${standardUri}`;
  if (existing >= 0) lines[existing] = newLine;
  else {
    const srvLine = lines.findIndex((line) => /^\s*MONGO_URI\s*=/.test(line));
    lines.splice(srvLine >= 0 ? srvLine + 1 : lines.length, 0, newLine);
  }
  fs.writeFileSync(envPath, `${lines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
  console.log(`Added MONGO_URI_STANDARD to server/.env using ${hosts.length} Atlas nodes. The URI and credentials were not printed.`);
}

main().catch((error) => {
  console.error(`Unable to prepare the Atlas fallback URI: ${error.message}`);
  process.exitCode = 1;
});
