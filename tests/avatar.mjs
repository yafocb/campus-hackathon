import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'vite'
import { Vector3 } from 'three'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { resolve } = await server.ssrLoadModule('/src/scene/wardrobe.ts')
  const { Rig } = await server.ssrLoadModule('/src/scene/rig.ts')
  const c = JSON.parse(readFileSync('public/wardrobe/catalog.json', 'utf8'))
  assert.equal(new Set(c.parts.map((p) => p.id)).size, 194)
  assert.equal(c.presets.length, 10)
  for (const p of c.parts) assert.ok(existsSync('public/wardrobe/' + p.file))
  for (const p of c.presets) assert.equal(resolve(c, p.layers).length, p.layers.length)
  function slots(...names) {
    return resolve(
      c,
      names.map((s) => c.parts.find((p) => p.slot === s).id),
    ).map((p) => p.slot)
  }
  assert.deepEqual(slots('eyes', 'brows', 'mouth', 'expression'), ['expression'])
  assert.deepEqual(slots('expression', 'eyes'), ['eyes'])
  assert.deepEqual(slots('hair', 'dye'), ['dye'])
  assert.deepEqual(slots('top', 'bottom', 'shoes', 'hands', 'body'), ['body'])
  assert.deepEqual(slots('body', 'top'), ['top'])
  assert.equal(resolve(c, ['campus-bunny-headwear-amber-glasses', 'accessory-01-round-dark']).length, 1)
  const rig = new Rig()
  assert.equal(rig.joints.grip.parent, rig.joints.hand1)
  for (const motion of ['idle', 'walk', 'run', 'wave', 'work', 'complete']) {
    for (let i = 0; i < 120; i++) {
      rig.update(1 / 60, motion, Math.PI)
      const soles = [-1, 1].map((s) => rig.joints['foot' + s].localToWorld(new Vector3(0, -40, 0)).y)
      assert.ok(Math.abs(Math.min(...soles)) < 1e-6, motion + ' sole ' + soles)
    }
  }
  assert.ok(Math.abs(rig.root.rotation.y - Math.PI) < 1e-5)
  console.log('194 assets, 10 presets, conflicts, grip, yaw and 720 stance samples passed')
} finally {
  await server.close()
}
