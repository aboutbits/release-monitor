import { and, eq } from 'drizzle-orm'
import { db } from '@db/client'
import { repositories, subscriptions } from '@db/schema'
import { tryGetForge } from '@forges/registry'
import { unknownForgeText } from './forge'
import { type ParsedArgs, parseRepo } from './parse'
import type { CommandContext } from './index'

export async function handleRemove(
  args: ParsedArgs,
  ctx: CommandContext,
): Promise<void> {
  const [forgeArg, repoArg] = args.positional

  if (!forgeArg || !repoArg) {
    await ctx.respond('Usage: `/releases remove <forge> owner/repo`')
    return
  }

  const forge = tryGetForge(forgeArg)
  if (!forge) {
    await ctx.respond(unknownForgeText(forgeArg))
    return
  }

  const forgeName = forge.name

  const parsed = parseRepo(repoArg)
  if (!parsed) {
    await ctx.respond('Invalid repo format. Use `owner/repo`.')
    return
  }

  const [repo] = await db
    .select()
    .from(repositories)
    .where(
      and(
        eq(repositories.forge, forgeName),
        eq(repositories.owner, parsed.owner),
        eq(repositories.repo, parsed.name),
      ),
    )
    .limit(1)

  if (!repo) {
    await ctx.respond(
      `\`${forgeName} ${parsed.owner}/${parsed.name}\` is not tracked.`,
    )
    return
  }

  const deleted = await db
    .delete(subscriptions)
    .where(
      and(
        eq(subscriptions.channelId, ctx.channelId),
        eq(subscriptions.repositoryId, repo.id),
      ),
    )
    .returning()

  if (deleted.length === 0) {
    await ctx.respond(
      `This channel is not subscribed to \`${forgeName} ${parsed.owner}/${parsed.name}\`.`,
    )
    return
  }

  await ctx.respond({
    response_type: 'in_channel',
    text: `<@${ctx.userId}> unsubscribed from \`${forgeName} ${parsed.owner}/${parsed.name}\`.`,
  })
}
