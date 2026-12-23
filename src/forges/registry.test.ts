import { describe, expect, test } from 'bun:test'
import {
  getForge,
  initForges,
  listForges,
  normalizeForgeName,
  tryGetForge,
} from './registry'

describe('registry', () => {
  test('builds one forge per configured instance', () => {
    const forges = initForges({
      GITHUB_TOKEN: 'github_pat_1',
      GITHUB_URL_MY_COMPANY: 'https://github.acme.com',
    })

    expect(
      forges.map(({ name, type, displayName, url, authenticated }) => ({
        name,
        type,
        displayName,
        url,
        authenticated,
      })),
    ).toEqual([
      {
        name: 'github',
        type: 'github',
        displayName: 'GitHub',
        url: 'https://github.com',
        authenticated: true,
      },
      {
        name: 'my-company',
        type: 'github',
        displayName: 'GitHub `my-company`',
        url: 'https://github.acme.com',
        authenticated: false,
      },
    ])
    expect(listForges()).toEqual(forges)
  })

  test('builds the repository URL from the URL of the instance', () => {
    initForges({ GITHUB_URL_ACME: 'https://github.acme.com' })

    expect(getForge('acme').getRepositoryUrl('owner', 'repo')).toBe(
      'https://github.acme.com/owner/repo',
    )
  })

  test('builds Forgejo and Gitea instances, which need their URL', () => {
    const forges = initForges({
      FORGEJO_URL_EXAMPLE: 'https://forgejo.example.com',
      GITEA_URL: 'https://gitea.com',
      GITEA_TOKEN: 't',
    })

    expect(
      forges.map(({ name, type, displayName, authenticated }) => ({
        name,
        type,
        displayName,
        authenticated,
      })),
    ).toEqual([
      {
        name: 'example',
        type: 'forgejo',
        displayName: 'Forgejo `example`',
        authenticated: false,
      },
      {
        name: 'gitea',
        type: 'gitea',
        displayName: 'Gitea',
        authenticated: true,
      },
    ])
    expect(getForge('example').getRepositoryUrl('owner', 'repo')).toBe(
      'https://forgejo.example.com/owner/repo',
    )
    expect(() => initForges({ FORGEJO_TOKEN: 't' })).toThrow(
      'FORGEJO_TOKEN is set, but FORGEJO_URL is missing',
    )
  })

  test('finds a forge by the spelling of its variable', () => {
    initForges({ GITHUB_URL_MY_COMPANY: 'https://github.acme.com' })

    expect(tryGetForge('my-company')?.name).toBe('my-company')
    expect(tryGetForge('my_company')?.name).toBe('my-company')
    expect(tryGetForge('MY_COMPANY')?.name).toBe('my-company')
    expect(normalizeForgeName('My_Company')).toBe('my-company')
  })

  test('an unknown forge is null, or an error that lists the configured ones', () => {
    initForges({ GITHUB_TOKEN: 't', GITHUB_URL_ACME: 'https://acme.com' })

    expect(tryGetForge('gitlab')).toBeNull()
    expect(() => getForge('gitlab')).toThrow(
      'Forge "gitlab" is not configured. Configured forges: github, acme',
    )
  })

  test('throws for an invalid configuration', () => {
    expect(() => initForges({})).toThrow('No forge is configured.')
  })
})
