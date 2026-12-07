/**
 * Stable player identity for scorer notes.
 *
 * The fixture notes are display text, so the same player can appear as a full
 * name, a short form, or an initial + surname. This registry is the single
 * place to add an explicit alias when a new verified spelling appears.
 *
 * Rules:
 * - Only exact normalized aliases and unambiguous initial + surname matches
 *   resolve. Similar surnames are never merged.
 * - Canonical display names are kept separate from the raw source spelling.
 * - Do not add an alias from a guess; add it only when the source records
 *   confirm the identity.
 */

export type PlayerId = string

export interface PlayerRecord {
  id: PlayerId
  displayName: string
  aliases: readonly string[]
}

export type PlayerResolution =
  | { status: 'resolved'; player: PlayerRecord }
  | { status: 'ambiguous'; normalized: string; candidates: PlayerRecord[] }
  | { status: 'unresolved'; normalized: string }

/** Case, diacritic, punctuation and whitespace insensitive lookup form. */
export function normalizePlayerName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Players who appear as Persib scorers in the audited 2026/27 notes.
 * Keep this list sorted by id and add new aliases as `{ id, displayName,
 * aliases }` entries. `displayName` is what the UI shows.
 */
export const PLAYERS: readonly PlayerRecord[] = [
  {
    id: 'adam-alis-setyano',
    displayName: 'Adam Alis Setyano',
    aliases: ['Adam Alis', 'A. Alis'],
  },
  {
    id: 'athaya-zahran',
    displayName: 'Athaya Zahran',
    aliases: [],
  },
  {
    id: 'balsa-sekulic',
    displayName: 'Balša Sekulic',
    aliases: ['Balsa Sekulic', 'B. Sekulić', 'B. Sekulic'],
  },
  {
    id: 'beckham-putra-nugraha',
    displayName: 'Beckham Putra Nugraha',
    aliases: ['Beckham Putra'],
  },
  {
    id: 'berguinho',
    displayName: 'Berguinho',
    aliases: [],
  },
  {
    id: 'danijel-loncar',
    displayName: 'Danijel Loncar',
    aliases: [],
  },
  {
    id: 'dedi-kusnandar',
    displayName: 'Dedi Kusnandar',
    aliases: [],
  },
  {
    id: 'eliano-reijnders',
    displayName: 'Eliano Reijnders',
    aliases: [],
  },
  {
    // Scorer spelling recorded in sl-12 (Pekan 12) notes on 6 Dec 2026.
    id: 'gabriel-donatien-mutombo-kupa',
    displayName: 'Gabriel Donatien Mutombo Kupa',
    aliases: [],
  },
  {
    id: 'gakuto-notsuda',
    displayName: 'Gakuto Notsuda',
    aliases: [],
  },
  {
    id: 'ikhwan-tanamal',
    displayName: 'Ikhwan Tanamal',
    aliases: [],
  },
  {
    // Acl-01 (AFC) lists "Júlio César"; sl-05 (I-League) lists
    // "Julio Cesar De Freitas Filho". The existing sync merge rule in
    // lib/sync/notes.ts (`samePlayer`) already treats the short name as a
    // subsequence of the full name, and the club records confirm both goals
    // belong to the same Persib player.
    id: 'julio-cesar',
    displayName: 'Júlio César',
    aliases: ['Julio Cesar', 'Julio Cesar De Freitas Filho'],
  },
  {
    id: 'kakang-rudianto',
    displayName: 'Kakang Rudianto',
    aliases: [],
  },
  {
    id: 'luciano-guaycochea',
    displayName: 'Luciano Guaycochea',
    aliases: [],
  },
  {
    id: 'luka-menalo',
    displayName: 'Luka Menalo',
    aliases: ['L. Menalo'],
  },
  {
    id: 'marc-anthony-klok',
    displayName: 'Marc Anthony Klok',
    aliases: [],
  },
  {
    id: 'mariano-peralta',
    displayName: 'Mariano Peralta',
    aliases: ['Mariano Ezequiel Peralta Bauer', 'M. Peralta'],
  },
  {
    id: 'nazriel-alfaro',
    displayName: 'Nazriel Alfaro',
    aliases: [],
  },
  {
    id: 'patricio-martin-matricardi',
    displayName: 'Patricio Martin Matricardi',
    aliases: [],
  },
  {
    id: 'rafi-rasyiq',
    displayName: 'Rafi Rasyiq',
    aliases: [],
  },
  {
    id: 'ragnar-oratmangoen',
    displayName: 'Ragnar Oratmangoen',
    aliases: [],
  },
  {
    id: 'sandy-walsh',
    displayName: 'Sandy Walsh',
    aliases: [],
  },
  {
    id: 'thom-jan-marinus-haye',
    displayName: 'Thom Jan Marinus Haye',
    aliases: [],
  },
  {
    id: 'uilliam-barros-pereira',
    displayName: 'Uilliam Barros Pereira',
    aliases: ['Uilliam Barros'],
  },
]

/**
 * Build a resolver over a controlled registry. Exported so tests can cover
 * ambiguity and similar-surname behaviour without changing the real list.
 */
export function createPlayerResolver(players: readonly PlayerRecord[]) {
  const byAlias = new Map<string, PlayerRecord[]>()

  for (const player of players) {
    for (const alias of [player.displayName, ...player.aliases]) {
      const key = normalizePlayerName(alias)
      if (!key) continue
      const existing = byAlias.get(key) ?? []
      if (!existing.some((candidate) => candidate.id === player.id)) {
        existing.push(player)
      }
      byAlias.set(key, existing)
    }
  }

  return function resolvePlayerName(rawName: string): PlayerResolution {
    const normalized = normalizePlayerName(rawName)
    if (!normalized) return { status: 'unresolved', normalized }

    const exact = byAlias.get(normalized)
    if (exact) {
      if (exact.length === 1) return { status: 'resolved', player: exact[0] }
      return { status: 'ambiguous', normalized, candidates: exact }
    }

    const tokens = normalized.split(' ')
    if (tokens.length === 2 && tokens[0].length === 1) {
      const [initial, surname] = tokens
      const candidates: PlayerRecord[] = []

      for (const player of players) {
        const matches = [player.displayName, ...player.aliases].some((name) => {
          const parts = normalizePlayerName(name).split(' ').filter(Boolean)
          return (
            parts.length >= 2 &&
            parts[parts.length - 1] === surname &&
            parts[0][0] === initial
          )
        })
        if (matches && !candidates.some((candidate) => candidate.id === player.id)) {
          candidates.push(player)
        }
      }

      if (candidates.length === 1) return { status: 'resolved', player: candidates[0] }
      if (candidates.length > 1) return { status: 'ambiguous', normalized, candidates }
    }

    return { status: 'unresolved', normalized }
  }
}

export const resolvePlayerName = createPlayerResolver(PLAYERS)
