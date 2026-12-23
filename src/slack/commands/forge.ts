import { listForges } from '@forges/registry'

export function unknownForgeText(forgeName: string): string {
  const names = listForges()
    .map((f) => `\`${f.name}\``)
    .join(', ')

  return `Unknown forge \`${forgeName}\`. Configured: ${names}. \`/releases forges\` shows where each one points to.`
}
