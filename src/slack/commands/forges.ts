import { buildForgesBlocks } from '@bot/blocks/forges'
import { forgeTypes } from '@forges/forge-types'
import { listForges } from '@forges/registry'
import type { CommandContext } from './index'
import type { ParsedArgs } from './parse'

export async function handleForges(
  _args: ParsedArgs,
  ctx: CommandContext,
): Promise<void> {
  const forges = listForges().map((forge) => ({
    name: forge.name,
    type: forge.type,
    typeName: forgeTypes[forge.type]?.displayName ?? forge.type,
    url: forge.url,
    authenticated: forge.authenticated,
  }))

  await ctx.respond({
    text: `Configured forges: ${forges.map((f) => f.name).join(', ')}`,
    blocks: buildForgesBlocks(forges),
  })
}
