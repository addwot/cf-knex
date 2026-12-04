export type CfKnexErrorCode =
  | 'AMBIGUOUS_CONNECTION'
  | 'NO_CONNECTION'
  | 'UNKNOWN_DRIVER'
  | 'INVALID_ENGINE'
  | 'INVALID_ENGINE_DRIVER'
  | 'INVALID_URL'
  | 'MISSING_DRIVER'
  | 'UNSUPPORTED_CAPABILITY'
  | 'INCOMPATIBLE_KNEX'
  | 'MALFORMED_DRIVER_RESULT'
  | 'COMMIT_SILENTLY_ROLLED_BACK'
  | 'UNSUPPORTED_TRANSACTION_MODE'
  | 'TRANSACTION_ESCAPED'
  | 'REQUEST_TIMEOUT'

export class CfKnexError extends Error {
  readonly code: CfKnexErrorCode

  constructor(code: CfKnexErrorCode, message: string) {
    super(message)
    this.name = 'CfKnexError'
    this.code = code
  }

  static invalidEngine(): CfKnexError {
    return new CfKnexError(
      'INVALID_ENGINE',
      "engine must be 'mysql', 'postgres' or 'sqlite' — TiDB is engine 'mysql', and Turso and D1 are engine 'sqlite'",
    )
  }

  static invalidUrl(driver: string, reason: string): CfKnexError {
    return new CfKnexError(
      'INVALID_URL',
      `the ${driver} driver rejected the connection URL (${reason}). The URL is not repeated here because it can carry credentials; check its port, percent-encoding, query parameters and fragment.`,
    )
  }

  static missingDriver(pkg: string): CfKnexError {
    return new CfKnexError('MISSING_DRIVER', `driver package '${pkg}' is not installed — run: pnpm add ${pkg}`)
  }

  static unsupported(driver: string, capability: string, hint: string): CfKnexError {
    return new CfKnexError('UNSUPPORTED_CAPABILITY', `${capability} is not supported by the ${driver} driver. ${hint}`)
  }

  static malformedResult(detail: string): CfKnexError {
    return new CfKnexError('MALFORMED_DRIVER_RESULT', `driver returned a malformed result: ${detail}`)
  }

  static commitSilentlyRolledBack(detail: string): CfKnexError {
    return new CfKnexError(
      'COMMIT_SILENTLY_ROLLED_BACK',
      `COMMIT did not take effect: the connection's transaction was already aborted, so the database executed this COMMIT as a ROLLBACK instead. ${detail}`,
    )
  }

  static transactionEscaped(detail: string): CfKnexError {
    return new CfKnexError(
      'TRANSACTION_ESCAPED',
      `a statement escaped its transaction and was applied outside it — ROLLBACK will NOT undo it. ${detail}`,
    )
  }

  static transactionAlreadyEscaped(): CfKnexError {
    return new CfKnexError(
      'TRANSACTION_ESCAPED',
      'this transaction already lost its TiDB session, so this statement was not sent. A statement before it ran outside the transaction, where ROLLBACK cannot undo it; roll back and retry the whole transaction.',
    )
  }

  static requestTimedOut(driver: string, ms: number): CfKnexError {
    return new CfKnexError(
      'REQUEST_TIMEOUT',
      `the ${driver} request exceeded the ${ms}ms timeoutMs budget and was aborted. The server may still apply it, so treat a write as of unknown outcome rather than as failed.`,
    )
  }

  static unsupportedTransactionMode(detail: string): CfKnexError {
    return new CfKnexError('UNSUPPORTED_TRANSACTION_MODE', `unsupported transaction mode: ${detail}`)
  }
}

export function urlErrorReason(err: unknown): string | undefined {
  if (err instanceof URIError) return 'malformed percent-encoding'
  const code = (err as { code?: unknown } | null)?.code
  if (code === 'ERR_INVALID_URL') return 'not a valid URL'
  if (typeof code === 'string' && code.startsWith('URL_')) return code
  return undefined
}
