// @vitest-environment jsdom
import {describe, expect, it} from 'vitest'
import {cancelInPage, runInPage} from '../../src/lib/executor'

const opts = {dryRun: false, timeoutMs: 2000, scriptName: 't'}

describe('runInPage', () => {
  it('returns JSON-safe results and logs', async () => {
    const r = await runInPage('LandCat.log("hi", {a: 1}); return {n: 1, d: new Date(0)}', 'r1', opts)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.result).toEqual({n: 1, d: '1970-01-01T00:00:00.000Z'})
      expect(r.logs.map((l) => l.message)).toEqual(['hi {"a":1}'])
    }
  })

  it('reports thrown errors and syntax errors', async () => {
    const r = await runInPage('throw new Error("nope")', 'r2', opts)
    expect(r).toMatchObject({ok: false, code: 'SCRIPT_ERROR'})
    const s = await runInPage('this is not js', 'r3', opts)
    expect(s).toMatchObject({ok: false, code: 'SCRIPT_ERROR'})
  })

  it('isolates logs of concurrent runs', async () => {
    const code = (tag: string, ms: number) => `for (let i = 0; i < 3; i++) { LandCat.log('${tag}' + i); await LandCat.wait(${ms}) } return '${tag}'`
    const [a, b] = await Promise.all([runInPage(code('a', 7), 'ra', opts), runInPage(code('b', 3), 'rb', opts)])
    expect(a.logs.map((l) => l.message)).toEqual(['a0', 'a1', 'a2'])
    expect(b.logs.map((l) => l.message)).toEqual(['b0', 'b1', 'b2'])
    expect((window as unknown as {__landcatRuns: object}).__landcatRuns).toEqual({})
  })

  it('times out and stops cooperative helpers', async () => {
    const r = await runInPage('LandCat.log("start"); while (true) { await LandCat.wait(10) }', 'rt', {...opts, timeoutMs: 50})
    expect(r).toMatchObject({ok: false, code: 'TIMEOUT'})
    expect(r.logs[0].message).toBe('start')
  })

  it('can be cancelled from outside', async () => {
    const p = runInPage('await LandCat.wait(5000); return 1', 'rc', opts)
    await new Promise((r) => setTimeout(r, 10))
    expect(cancelInPage('rc')).toBe(true)
    expect(await p).toMatchObject({ok: false, code: 'CANCELLED'})
    expect(cancelInPage('rc')).toBe(false)
  })

  it('dry-run skips mutations and clicks but still reads', async () => {
    document.body.innerHTML = '<h1>Title</h1><button id="b">x</button>'
    let clicked = false
    document.getElementById('b')!.addEventListener('click', () => (clicked = true))
    const r = await runInPage(
      `const t = LandCat.getData('h1')
       const res = await LandCat.mutate('POST something', () => 'done')
       LandCat.click('#b')
       return {t, res, dry: LandCat.dryRun}`,
      'rd',
      {...opts, dryRun: true}
    )
    expect(r).toMatchObject({ok: true, result: {t: 'Title', res: null, dry: true}})
    expect(clicked).toBe(false)
    expect(r.logs.map((l) => l.message)).toEqual(['[dry-run] would: POST something', '[dry-run] would click #b'])
  })
})
