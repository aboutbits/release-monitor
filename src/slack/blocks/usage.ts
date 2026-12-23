import type { KnownBlock } from '@slack/types'

type Command = {
  title: string
  description: string
  usage: string
}

const MODES = 'digest|immediately|security-only'

const COMMANDS: Command[] = [
  {
    title: 'Add',
    description: 'Subscribe this channel to releases from a repository.',
    usage: `/releases add <forge> owner/repo [${MODES}]`,
  },
  {
    title: 'Remove',
    description: 'Unsubscribe this channel from a repository.',
    usage: '/releases remove <forge> owner/repo',
  },
  {
    title: 'List',
    description: 'List all repositories this channel is subscribed to.',
    usage: '/releases list',
  },
  {
    title: 'Modify',
    description: 'Change the notification mode for an existing subscription.',
    usage: `/releases modify mode <forge> owner/repo <${MODES}>`,
  },
  {
    title: 'Forges',
    description:
      'List the forges to use as `<forge>`, and where each one points to.',
    usage: '/releases forges',
  },
]

export function buildUsageBlocks(preamble?: string): KnownBlock[] {
  const blocks: KnownBlock[] = []

  if (preamble) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `:warning: ${preamble}` }],
    })
  }

  blocks.push({
    type: 'header',
    text: { type: 'plain_text', text: '/releases commands', emoji: true },
  })

  for (const cmd of COMMANDS) {
    blocks.push({ type: 'divider' })
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${cmd.title}*\n${cmd.description}\n\`${cmd.usage}\``,
      },
    })
  }

  return blocks
}
