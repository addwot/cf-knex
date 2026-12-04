import { afterEach, expect, test, vi } from 'vitest'
import { createTidbHttpAdapter } from '../../src/adapters/tidb-http'
import { createClient } from '../../src/entries/tidb'

const URL = 'mysql://u:p@x.tidbcloud.com:4000/db'
const OK = { rows: [], rowsAffected: null, lastInsertId: null }

async function sentFor(sql: string, bindings: unknown[]): Promise<unknown[]> {
  const execute = vi.fn(async () => OK)
  await createTidbHttpAdapter({ url: URL }).execute({ execute }, sql, bindings)
  return execute.mock.calls[0] as unknown[]
}

async function sqlFor(sql: string, bindings: unknown[]): Promise<string> {
  return (await sentFor(sql, bindings))[0] as string
}

test('bindings are inlined by the adapter and the driver is handed none to format', async () => {
  expect(await sentFor('insert into t values (?)', [1])).toEqual(['insert into t values (1)', null, { fullResult: true }])
  expect(await sentFor('select 1', [])).toEqual(['select 1', null, { fullResult: true }])
})

test('a ? inside a single-quoted literal is not a placeholder', async () => {
  const attack = "x' OR 1=1 -- "
  expect(await sqlFor("select * from posts where title <> 'why?' and author = ?", [attack])).toBe(
    "select * from posts where title <> 'why?' and author = 'x'' OR 1=1 -- '",
  )
})

test.each([
  ['double-quoted string', 'select "a?b", ?', 'select "a?b", 7'],
  ['backtick identifier', 'select `a?b`, ?', 'select `a?b`, 7'],
  ['backtick identifier with a doubled backtick', 'select `a``?`, ?', 'select `a``?`, 7'],
  ['dash-dash comment', 'select ? -- why?\n', 'select 7 -- why?\n'],
  ['hash comment', 'select ? # why?\n', 'select 7 # why?\n'],
  ['block comment', 'select /* why? */ ?', 'select /* why? */ 7'],
  ['backslash-escaped quote', "select 'it\\'s ?', ?", "select 'it\\'s ?', 7"],
  ['doubled quote', "select 'it''s ?', ?", "select 'it''s ?', 7"],
])('a ? inside a %s is not a placeholder', async (_name, sql, expected) => {
  expect(await sqlFor(sql, [7])).toBe(expected)
})

test('a ? after a dash-dash that is not a comment is still a placeholder', async () => {
  expect(await sqlFor('select 5--?', [1])).toBe('select 5--1')
})

test('a quote in a value is doubled, so it closes nothing whether or not NO_BACKSLASH_ESCAPES is set', async () => {
  expect(await sqlFor('select ?', ["a'b"])).toBe("select 'a''b'")
  expect(await sqlFor('select ?', ["x\\' OR 1=1 -- "])).toBe("select 'x\\\\'' OR 1=1 -- '")
  expect(await sqlFor('select ?', ['\\'])).toBe("select '\\\\'")
})

test('control characters are escaped the way the driver escaped them', async () => {
  expect(await sqlFor('select ?', ['a\0b\bc\nd\re\tf\x1ag"h'])).toBe("select 'a\\0b\\bc\\nd\\re\\tf\\Zg\\\"h'")
})

test.each([
  ['null', null, 'null'],
  ['undefined', undefined, 'null'],
  ['true', true, 'true'],
  ['false', false, 'false'],
  ['a number', -1.5, '-1.5'],
  ['a bigint', 9007199254740993n, '9007199254740993'],
  ['bytes', new Uint8Array([0, 171, 255]), "X'00abff'"],
  ['empty bytes', new Uint8Array([]), "X''"],
  ['a Date', new Date('2026-01-02T03:04:05.006Z'), "'2026-01-02T03:04:05.006'"],
  ['an array', [1, 'a', null], "1, 'a', null"],
  ['an object', { toString: () => "o'k" }, "'o''k'"],
])('%s is rendered as a SQL literal', async (_name, value, literal) => {
  expect(await sqlFor('select ?', [value])).toBe(`select ${literal}`)
})

test('surplus bindings are ignored and surplus placeholders are left alone', async () => {
  expect(await sqlFor('select ?', [1, 2])).toBe('select 1')
  expect(await sqlFor('select ?, ?', [1])).toBe('select 1, ?')
})

test('bindings inside a transaction are inlined the same way', async () => {
  const txExecute = vi.fn(async () => OK)
  const tx = { execute: txExecute, rollback: vi.fn(async () => OK) }
  const handle = { execute: vi.fn(async () => OK), begin: vi.fn(async () => tx) }
  const adapter = createTidbHttpAdapter({ url: URL })
  await adapter.execute(handle, 'BEGIN', [])
  await adapter.execute(handle, "update t set a = 'why?' where b = ?", ["x' OR 1=1 -- "])
  expect(txExecute).toHaveBeenCalledWith("update t set a = 'why?' where b = 'x'' OR 1=1 -- '", null, { fullResult: true })
})

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('end to end, a literal ? in whereRaw cannot pull a later value out of its quotes', async () => {
  const sent: string[] = []
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    sent.push((JSON.parse(String(init?.body)) as { query: string }).query)
    return new Response(JSON.stringify({ types: [], rows: [], rowsAffected: 0 }), {
      headers: { 'content-type': 'application/json', 'TiDB-Session': 'sess-1' },
    })
  }) as typeof fetch

  const db = createClient({ url: URL })
  try {
    await db('posts').whereRaw("title <> 'why?'").where('author', ' OR 1=1 OR author = ')
  } finally {
    await db.destroy()
  }
  expect(sent.at(-1)).toBe("select * from `posts` where title <> 'why?' and `author` = ' OR 1=1 OR author = '")
})
