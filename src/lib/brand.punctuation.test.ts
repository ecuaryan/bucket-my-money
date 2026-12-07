import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// docs/BRAND.md § Voice: curly apostrophes (’), spaced em dashes ( — ), and
// the single-character ellipsis (…) in every user-facing string.

const brandDir = join(dirname(fileURLToPath(import.meta.url)), 'brand')
const files = readdirSync(brandDir).filter(
  (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
)

/** Source without comments, so notes to developers can say anything. */
function code(file: string): string {
  return readFileSync(join(brandDir, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

/** Lines of the comment-free source that match `re`. */
function offending(src: string, re: RegExp): string[] {
  return src
    .split('\n')
    .filter((line) => re.test(line))
    .map((line) => line.trim())
}

describe.each(files)('brand/%s punctuation', (file) => {
  const src = code(file)

  it('uses ’ for apostrophes, never a straight quote', () => {
    // Letter'letter (can't), }'s (${name}'s), and an escaped \' all mean a
    // straight apostrophe inside copy. Quotes that delimit code don't match.
    expect(offending(src, /[A-Za-z}]'[A-Za-z]|\\'/)).toEqual([])
  })

  it('spaces em dashes', () => {
    expect(offending(src, /[^\s'"`]—|—[^\s'"`]/)).toEqual([])
  })

  it('uses … rather than three dots', () => {
    expect(offending(src, /\.\.\.(?![A-Za-z_$({[])/)).toEqual([])
  })
})
