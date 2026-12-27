// Writes dist/version.json: the commit the site was built from and the han-compose commit it draws with.
// The Worker answers it at /api/version.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const site = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const engine = read('../node_modules/@han-compose/composer/package.json').gitHead
const pinned = read('../package.json').dependencies['@han-compose/composer'].split('#')[1]
if (!/^[0-9a-f]{40}$/.test(engine ?? '')) throw new Error('The installed han-compose names no commit')
writeFileSync(new URL('../dist/version.json', import.meta.url),
  JSON.stringify({ site, han_compose: engine, han_compose_package: pinned, built: new Date().toISOString() }) + '\n')
