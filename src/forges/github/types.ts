import * as z from 'zod'

/** A release as the GitHub API returns it. Only the fields in use; internal to this forge implementation. */
export const githubApiReleaseSchema = z.object({
  id: z.number(),
  tag_name: z.string(),
  name: z.string().nullish(),
  html_url: z.string(),
  /** null for drafts, which GitHub returns only to tokens with write access. */
  published_at: z.string().nullable(),
  updated_at: z.string().nullish(),
  body: z.string().nullish(),
  draft: z.boolean(),
  prerelease: z.boolean(),
})

export type GithubApiRelease = z.output<typeof githubApiReleaseSchema>
