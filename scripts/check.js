#!/usr/bin/env bun
// Run tsrs and svelte-check concurrently.
import path from 'node:path'

const cwd = path.resolve(import.meta.dir, '..')
const checks = [
  { name: 'tsrs (app)', cmd: ['bunx', 'tsrs', '-p', 'tsconfig.json', '--noEmit'] },
  { name: 'tsrs (worker)', cmd: ['bunx', 'tsrs', '-p', 'tsconfig.worker.json', '--noEmit'] },
  { name: 'svelte-check', cmd: ['bunx', 'svelte-check', '--tsconfig', './tsconfig.svelte.json', '--threshold', 'warning'] },
]

const started = performance.now()
let failed = false

await Promise.all(checks.map(async ({ name, cmd }) => {
  const proc = Bun.spawn(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (code !== 0) {
    failed = true
    console.error(`--- ${name} failed (exit ${code}) ---`)
    if (out) process.stderr.write(out)
    if (err) process.stderr.write(err)
  }
}))

const elapsed = ((performance.now() - started) / 1000).toFixed(2)
if (failed) process.exit(1)
console.log(`OK: tsrs (app + worker) + svelte-check in ${elapsed}s`)
