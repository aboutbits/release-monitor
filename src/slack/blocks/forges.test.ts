import { describe, expect, test } from 'bun:test'
import { buildForgesBlocks } from './forges'

describe('buildForgesBlocks', () => {
  test('writes one line per forge with its name, type and URL', () => {
    const blocks = buildForgesBlocks([
      {
        name: 'github',
        type: 'github',
        typeName: 'GitHub',
        url: 'https://github.com',
        authenticated: true,
      },
      {
        name: 'my-company',
        type: 'github',
        typeName: 'GitHub',
        url: 'https://github.acme.com',
        authenticated: false,
      },
    ])

    expect(blocks[2]).toEqual({
      type: 'rich_text',
      elements: [
        {
          type: 'rich_text_list',
          style: 'bullet',
          elements: [
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: 'github', style: { code: true } },
                { type: 'text', text: '  |  GitHub  |  ' },
                { type: 'link', url: 'https://github.com' },
              ],
            },
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: 'my-company', style: { code: true } },
                { type: 'text', text: '  |  GitHub  |  ' },
                { type: 'link', url: 'https://github.acme.com' },
                { type: 'text', text: '  |  no access token' },
              ],
            },
          ],
        },
      ],
    })
  })
})
