/** What the build wrote (`scripts/build-version.mjs`): the site's commit and the han-compose commit it draws with. */

/** @typedef {{ ASSETS: { fetch: (request: Request | string) => Promise<Response> } }} Env */

/** @param {Env} env */
const stored = env => env.ASSETS.fetch('https://assets/version.json')

/** The answer of /api/version, which any site may read and nothing keeps.
 *  @param {Env} env */
export async function versionResponse(env) {
  const file = await stored(env)
  return new Response(file.ok ? await file.text() : JSON.stringify({ error: 'This build names no version.' }), {
    status: file.ok ? 200 : 503,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
  })
}

/** The han-compose commit this deployment draws with, or null where the build names none.
 *  @param {Env} env @returns {Promise<string | null>} */
export async function engineCommit(env) {
  try {
    const file = await stored(env)
    return file.ok ? (await file.json()).han_compose ?? null : null
  } catch { return null }
}
