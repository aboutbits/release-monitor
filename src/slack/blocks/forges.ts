import type { Forge } from '@forges/types'
import type { KnownBlock, RichTextSection } from '@slack/types'

type ForgeRow = Pick<Forge, 'name' | 'type' | 'url' | 'authenticated'> & {
  /** Name of the forge type, e.g. "GitHub". */
  typeName: string
}

function buildItem(forge: ForgeRow): RichTextSection {
  return {
    type: 'rich_text_section',
    elements: [
      { type: 'text', text: forge.name, style: { code: true } },
      { type: 'text', text: `  |  ${forge.typeName}  |  ` },
      { type: 'link', url: forge.url },
      // Without a token, a private repository looks like one that does not exist.
      ...(forge.authenticated
        ? []
        : [{ type: 'text' as const, text: '  |  no access token' }]),
    ],
  }
}

export function buildForgesBlocks(forges: ForgeRow[]): KnownBlock[] {
  return [
    {
      type: 'header',
      text: { type: 'plain_text', text: 'Configured forges' },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: 'Use the name as `<forge>`, for example `/releases add <forge> owner/repo`.',
        },
      ],
    },
    {
      type: 'rich_text',
      elements: [
        {
          type: 'rich_text_list',
          style: 'bullet',
          elements: forges.map(buildItem),
        },
      ],
    },
  ]
}
