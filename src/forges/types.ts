/** Normalized release shape, independent of any forge's API response format. */
export type ForgeRelease = {
  id: string
  tagName: string
  name: string | null
  url: string
  publishedAt: string
  /** Last edit time on the forge, or null if the forge does not provide one. */
  updatedAt: string | null
  body: string
  isDraft: boolean
  isPrerelease: boolean
}

export type PollResult = {
  releases: ForgeRelease[]
  /**
   * Stable releases at or below `lastKnownId` that are still on the fetched
   * page. Used to re-classify releases whose notes were edited after publish.
   */
  knownReleases: ForgeRelease[]
  /** ETag, timestamp, or other forge-specific cache token for the next poll. */
  pollToken?: string
  notModified: boolean
  /**
   * Highest release ID seen this poll, used for deduplication on the next poll.
   * Echo the input `lastKnownId` when nothing changed; return `null` only when
   * the repo has no releases at all.
   */
  maxKnownId: string | null
}

export type ForgeErrorKind =
  | 'not-found'
  | 'token-rejected'
  | 'rate-limited'
  /** The forge answered with something that is not an API response, e.g. a bot protection page. */
  | 'unexpected-response'
  /** The forge did not answer within the time limit of a request. */
  | 'timeout'
  | 'unknown'

/** Thrown by forge implementations so callers can react without knowing the forge. */
export class ForgeError extends Error {
  readonly kind: ForgeErrorKind
  readonly status: number
  readonly forgeMessage: string | undefined
  /** Forge-specific next step for the user, e.g. a link to the relevant settings page. */
  readonly hint: string | undefined

  constructor(
    kind: ForgeErrorKind,
    status: number,
    message: string,
    details: { forgeMessage?: string; hint?: string } = {},
  ) {
    super(message)
    this.name = 'ForgeError'
    this.kind = kind
    this.status = status
    this.forgeMessage = details.forgeMessage
    this.hint = details.hint
  }
}

/** Contract every forge implementation must satisfy. */
export type Forge = {
  readonly name: string
  readonly displayName: string

  /** Returns the canonical web URL for the given repository. */
  getRepositoryUrl(owner: string, repo: string): string

  /** Throws a `ForgeError` if the repo doesn't exist or is inaccessible. */
  verifyRepository(owner: string, repo: string): Promise<void>

  /** Returns the latest stable release, or null if none found. */
  fetchLatestStableRelease(
    owner: string,
    repo: string,
  ): Promise<ForgeRelease | null>

  /** Returns new and already known stable releases, with an optional updated poll token. */
  pollReleases(
    owner: string,
    repo: string,
    opts: { lastKnownId?: string; pollToken?: string },
  ): Promise<PollResult>
}
