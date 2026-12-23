import { describe, expect, test } from 'bun:test'
import { type ForgeTypeInfo, loadForgeConfigs } from './config'

const TYPES: Record<string, ForgeTypeInfo> = {
  github: { displayName: 'GitHub', defaultUrl: 'https://github.com' },
  forgejo: { displayName: 'Forgejo' },
}

function load(env: Record<string, string | undefined>) {
  return loadForgeConfigs(env, TYPES)
}

describe('loadForgeConfigs - default instance', () => {
  test('a token alone configures a type that has a default URL', () => {
    expect(load({ GITHUB_TOKEN: 'github_pat_1' })).toEqual([
      {
        name: 'github',
        type: 'github',
        displayName: 'GitHub',
        url: 'https://github.com',
        token: 'github_pat_1',
      },
    ])
  })

  test('the URL replaces the default URL and works without a token', () => {
    expect(load({ GITHUB_URL: 'https://github.acme.com' })).toEqual([
      {
        name: 'github',
        type: 'github',
        displayName: 'GitHub',
        url: 'https://github.acme.com',
      },
    ])
  })

  test('a type without a default URL exists only when its URL is set', () => {
    expect(
      load({ GITHUB_TOKEN: 't', FORGEJO_URL: 'https://codeberg.org' }).map(
        (c) => c.name,
      ),
    ).toEqual(['github', 'forgejo'])
    expect(load({ GITHUB_TOKEN: 't' }).map((c) => c.name)).toEqual(['github'])
  })

  test('throws for a token of a type without a default URL and without its URL', () => {
    expect(() => load({ FORGEJO_TOKEN: 't' })).toThrow(
      'Invalid forge configuration:\n- FORGEJO_TOKEN is set, but FORGEJO_URL is missing',
    )
  })

  test('ignores other variables with the prefix of a type', () => {
    expect(
      load({
        GITHUB_TOKEN: 't',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_API_URL: 'https://api.github.com',
        GITHUB_URLS: 'x',
      }).map((c) => c.name),
    ).toEqual(['github'])
  })
})

describe('loadForgeConfigs - extra instances', () => {
  test('the name is the suffix in lowercase, with dashes for underscores', () => {
    expect(
      load({
        GITHUB_URL_MY_COMPANY: 'https://github.acme.com',
        GITHUB_TOKEN_MY_COMPANY: 'ghp_1',
        FORGEJO_URL_DEUXFLEURS: 'https://git.deuxfleurs.fr',
      }),
    ).toEqual([
      {
        name: 'my-company',
        type: 'github',
        displayName: 'GitHub `my-company`',
        url: 'https://github.acme.com',
        token: 'ghp_1',
      },
      {
        name: 'deuxfleurs',
        type: 'forgejo',
        displayName: 'Forgejo `deuxfleurs`',
        url: 'https://git.deuxfleurs.fr',
      },
    ])
  })

  test('an extra instance does not create the default instance of its type', () => {
    expect(
      load({ GITHUB_URL_ACME: 'https://github.acme.com' }).map((c) => c.name),
    ).toEqual(['acme'])
  })

  test('removes trailing slashes from the URL', () => {
    expect(load({ GITHUB_URL_ACME: 'https://acme.com/git//' })[0]?.url).toBe(
      'https://acme.com/git',
    )
  })

  test('counts an empty variable as not set', () => {
    expect(
      load({ GITHUB_TOKEN: 't', GITHUB_URL: '', GITHUB_TOKEN_ACME: '' }),
    ).toEqual([
      {
        name: 'github',
        type: 'github',
        displayName: 'GitHub',
        url: 'https://github.com',
        token: 't',
      },
    ])
  })
})

describe('loadForgeConfigs - invalid configuration', () => {
  test('throws when no forge is configured', () => {
    expect(() => load({})).toThrow('No forge is configured.')
  })

  test('throws for a token without its URL', () => {
    expect(() => load({ GITHUB_TOKEN_ACME: 't' })).toThrow(
      '- GITHUB_TOKEN_ACME is set, but GITHUB_URL_ACME is missing',
    )
  })

  for (const suffix of ['_X', 'X_', 'A__B', 'acme', 'A-B']) {
    test(`throws for the name suffix "${suffix}"`, () => {
      expect(() =>
        load({ [`GITHUB_URL_${suffix}`]: 'https://github.acme.com' }),
      ).toThrow(
        `- GITHUB_URL_${suffix}: the forge name "${suffix}" must be uppercase letters and digits, in groups separated by single underscores`,
      )
    })
  }

  test('throws for a name that two types use', () => {
    expect(() =>
      load({
        GITHUB_URL_ACME: 'https://github.acme.com',
        FORGEJO_URL_ACME: 'https://git.acme.com',
      }),
    ).toThrow(
      '- FORGEJO_URL_ACME: the forge name "acme" is used more than once',
    )
  })

  test('throws for an extra instance with the name of a forge type', () => {
    expect(() => load({ GITHUB_URL_FORGEJO: 'https://git.acme.com' })).toThrow(
      '- GITHUB_URL_FORGEJO: "forgejo" is the name of a forge type. Its instance is configured with FORGEJO_URL and FORGEJO_TOKEN',
    )
  })

  for (const [url, reason] of [
    ['github.acme.com', 'must be an http or https URL'],
    ['ftp://github.acme.com', 'must be an http or https URL'],
    [
      'https://user:pass@github.acme.com',
      'must not contain credentials, a query or a fragment',
    ],
    [
      'https://github.acme.com/?a=1',
      'must not contain credentials, a query or a fragment',
    ],
  ] as const) {
    test(`throws for the URL "${url}"`, () => {
      expect(() => load({ GITHUB_URL_ACME: url })).toThrow(
        `- GITHUB_URL_ACME ${reason}`,
      )
    })
  }

  test('names every problem in one error', () => {
    expect(() =>
      load({ GITHUB_TOKEN_ACME: 't', FORGEJO_URL_BAD: 'nope' }),
    ).toThrow(
      'Invalid forge configuration:\n' +
        '- GITHUB_TOKEN_ACME is set, but GITHUB_URL_ACME is missing\n' +
        '- FORGEJO_URL_BAD must be an http or https URL',
    )
  })
})
