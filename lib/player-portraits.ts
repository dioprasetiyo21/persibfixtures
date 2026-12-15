/**
 * Local player portraits that already exist in `public/players/`.
 *
 * Keys are the stable player ids from `lib/players.ts`; values are the exact
 * filenames on disk (extensions may differ per player). The
 * `tests/player-portraits.test.ts` sync check keeps this map honest whenever a
 * portrait file is added, renamed or removed.
 */
export const PLAYER_PORTRAITS: Readonly<Record<string, string>> = {
  'adam-alis-setyano': '/players/adam-alis-setyano.png',
  'balsa-sekulic': '/players/balsa-sekulic.png',
  'beckham-putra-nugraha': '/players/beckham-putra-nugraha.png',
  'berguinho': '/players/berguinho.png',
  'danijel-loncar': '/players/danijel-loncar.png',
  'gabriel-donatien-mutombo-kupa': '/players/gabriel-donatien-mutombo-kupa.png',
  'gakuto-notsuda': '/players/gakuto-notsuda.png',
  'julio-cesar': '/players/julio-cesar.png',
  'luciano-guaycochea': '/players/luciano-guaycochea.png',
  'luka-menalo': '/players/luka-menalo.png',
  'marc-anthony-klok': '/players/marc-anthony-klok.png',
  'mariano-peralta': '/players/mariano-peralta.png',
  'patricio-martin-matricardi': '/players/patricio-martin-matricardi.png',
  'ragnar-oratmangoen': '/players/ragnar-oratmangoen.jpg',
  'sandy-walsh': '/players/sandy-walsh.jpg',
  'thom-jan-marinus-haye': '/players/thom-jan-marinus-haye.jpg',
  'uilliam-barros-pereira': '/players/uilliam-barros-pereira.png',
}

/** Portrait URL for a registered player id, or null when none exists. */
export function playerPortrait(playerId: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(PLAYER_PORTRAITS, playerId)) return null
  return PLAYER_PORTRAITS[playerId] ?? null
}
