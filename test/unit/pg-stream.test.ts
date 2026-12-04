import { expect, test } from 'vitest'
import { createPgAdapter } from '../../src/adapters/pg'

function fakeClient(fail: (sql: string, calls: string[]) => Error | undefined) {
  const calls: string[] = []
  const client = {
    calls,
    async query(sql: string) {
      calls.push(sql)
      const err = fail(sql, calls)
      if (err) throw err
      return { command: 'SELECT', rowCount: 0, rows: [] }
    },
  }
  return client
}

function pgError(code: string): Error {
  return Object.assign(new Error(code), { code })
}

test('a stream that opened its own transaction rolls it back when the SAVEPOINT after BEGIN fails', async () => {
  let savepoints = 0
  const client = fakeClient((sql) => {
    if (!sql.startsWith('SAVEPOINT')) return undefined
    savepoints += 1
    return savepoints === 1 ? pgError('25P01') : pgError('53200')
  })
  const adapter = createPgAdapter({ url: 'postgres://u:p@h/db' })

  const rows = adapter.stream!(client, 'select 1', [])[Symbol.asyncIterator]()
  await expect(rows.next()).rejects.toMatchObject({ code: '53200' })
  expect(client.calls.at(-1)).toBe('ROLLBACK')
  expect(client.calls.filter((sql) => sql === 'BEGIN')).toHaveLength(1)
})

test('a stream nested in a caller transaction leaves that transaction alone when its SAVEPOINT fails', async () => {
  const client = fakeClient((sql) => (sql.startsWith('SAVEPOINT') ? pgError('53200') : undefined))
  const adapter = createPgAdapter({ url: 'postgres://u:p@h/db' })

  await expect(adapter.stream!(client, 'select 1', [])[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: '53200' })
  expect(client.calls).not.toContain('ROLLBACK')
  expect(client.calls).not.toContain('BEGIN')
})
