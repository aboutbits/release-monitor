import * as z from 'zod'

/**
 * A release as the Gitea and Forgejo API returns it. Only the fields in use;
 * internal to this forge implementation. A release has no edit time here.
 */
export const giteaApiReleaseSchema = z.object({
  id: z.number(),
  tag_name: z.string(),
  name: z.string().nullish(),
  html_url: z.string(),
  /** Drafts have one too, so `draft` decides whether a release is published. */
  published_at: z.string().nullish(),
  body: z.string().nullish(),
  draft: z.boolean(),
  prerelease: z.boolean(),
})

export type GiteaApiRelease = z.output<typeof giteaApiReleaseSchema>
