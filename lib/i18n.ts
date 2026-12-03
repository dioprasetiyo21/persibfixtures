import { en, id, su, type Dictionary, type Locale } from './i18n/dictionaries'

export type { Locale } from './i18n/dictionaries'

export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_STORAGE_KEY = 'persib-language'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function browserStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function normalizeLocale(value: unknown): Locale {
  if (typeof value !== 'string') return DEFAULT_LOCALE
  const normalized = value.trim().toLowerCase()
  if (normalized === 'id') return 'id'
  if (normalized === 'su') return 'su'
  return DEFAULT_LOCALE
}

export function readStoredLocale(storage?: StorageLike | null): Locale {
  const store = storage === undefined ? browserStorage() : storage
  if (!store) return DEFAULT_LOCALE
  try {
    return normalizeLocale(store.getItem(LOCALE_STORAGE_KEY))
  } catch {
    return DEFAULT_LOCALE
  }
}

export function writeStoredLocale(locale: Locale, storage?: StorageLike | null): void {
  const store = storage === undefined ? browserStorage() : storage
  if (!store) return
  try {
    store.setItem(LOCALE_STORAGE_KEY, normalizeLocale(locale))
  } catch {
    // Storage can be blocked; the in-memory preference still applies.
  }
}

const LOCALE_ORDER: Locale[] = ['en', 'id', 'su']

export function toggleLocale(locale: Locale): Locale {
  const index = LOCALE_ORDER.indexOf(locale)
  return LOCALE_ORDER[(index + 1) % LOCALE_ORDER.length] ?? DEFAULT_LOCALE
}

/** Keep the browser tab and document metadata in sync with the active language. */
export function applyLocaleToDocument(locale: Locale): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.lang = locale
  root.dataset.lang = locale
  document.title = getDictionary(locale).meta.documentTitle
}

export function getDictionary(locale: Locale): Dictionary {
  if (locale === 'id') return id
  if (locale === 'su') return su
  return en
}

function valueAtPath(dictionary: Dictionary, key: string): unknown {
  return key.split('.').reduce<unknown>((value, part) => {
    if (!value || typeof value !== 'object') return undefined
    return (value as Record<string, unknown>)[part]
  }, dictionary)
}

function humanizeKey(key: string): string {
  const last = key.split('.').at(-1) ?? key
  return last
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

/** Translate a key. Missing keys fall back to English, never to Indonesian. */
export function t(locale: Locale, key: string): string {
  const translated = valueAtPath(getDictionary(locale), key)
  if (typeof translated === 'string') return translated
  const fallback = valueAtPath(en, key)
  if (typeof fallback === 'string') return fallback
  return humanizeKey(key)
}

export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  )
}

export function translate(locale: Locale, key: string, values?: Record<string, string | number>): string {
  const message = t(locale, key)
  return values ? formatMessage(message, values) : message
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function phrasePattern(text: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(${escapeRegExp(text)})(?![\\p{L}\\p{N}])`, 'gu')
}

/** English first, Indonesian second. Only these explicitly known phrases are translated. */
const TRANSLATION_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['All candidates rejected for this fixture', 'Semua kandidat ditolak untuk pertandingan ini'],
  ['Existing manual highlight was kept', 'Cuplikan manual yang sudah ada dipertahankan'],
  ['Manual URL is invalid', 'URL manual tidak valid'],
  ['Manual highlight is locked from automatic updates', 'Cuplikan manual dikunci dari pembaruan otomatis'],
  ['A published highlight already exists', 'Cuplikan yang sudah tayang sudah ada'],
  ['Fixture is in search cooldown', 'Pertandingan sedang dalam masa tunggu pencarian'],
  ['Video id is invalid', 'ID video tidak valid'],
  ['Published or manual highlight was kept', 'Cuplikan tayang atau manual dipertahankan'],
  ['Manual highlight is locked', 'Cuplikan manual dikunci'],
  ['Highlight is already published', 'Cuplikan sudah tayang'],
  ['YouTube search is in quota cooldown', 'Pencarian YouTube sedang dalam masa tunggu kuota'],
  [
    'Automatic highlight search is disabled by YOUTUBE_HIGHLIGHTS_ENABLED. Manual URLs are still available.',
    'Pencarian cuplikan otomatis dinonaktifkan oleh YOUTUBE_HIGHLIGHTS_ENABLED. URL manual tetap tersedia.',
  ],
  [
    'YOUTUBE_API_KEY is not configured; automatic highlight search was skipped. Manual URLs are still available.',
    'YOUTUBE_API_KEY belum dikonfigurasi; pencarian cuplikan otomatis dilewati. URL manual tetap tersedia.',
  ],
  [
    'Search limit for this refresh reached; a manual URL can still be supplied',
    'Batas pencarian untuk pembaruan ini tercapai; URL manual tetap dapat diberikan',
  ],
  ['No suitable public highlight candidates were found for the checked matches.', 'Tidak ditemukan kandidat cuplikan publik yang cocok untuk pertandingan yang diperiksa.'],
  ['Automatic highlight search could not start', 'Pencarian cuplikan otomatis tidak dapat dimulai'],
  ['Automatic highlight search failed unexpectedly. Manual URLs are still available.', 'Pencarian cuplikan otomatis gagal. URL manual tetap tersedia.'],
  ['Video was not found', 'Video tidak ditemukan'],
  ['Video duration could not be verified', 'Durasi video tidak dapat diverifikasi'],
  ['Manual URL verification failed unexpectedly', 'Verifikasi URL manual gagal'],
  ['Invalid video id', 'ID video tidak valid'],
  ['Video is live or upcoming', 'Video sedang langsung atau akan datang'],
  ['Video is not processed', 'Video belum diproses'],
  ['Video is private', 'Video bersifat privat'],
  ['Embedding is disabled', 'Penyematan dinonaktifkan'],
  ['Duration is outside a plausible range', 'Durasi di luar rentang yang wajar'],
  ['Video has region restrictions', 'Video memiliki pembatasan wilayah'],
  ['Video is age restricted', 'Video memiliki batasan usia'],
  ['Video appears to be age restricted', 'Video tampak memiliki batasan usia'],
  ['Video details could not be verified', 'Detail video tidak dapat diverifikasi'],
  ['Relevance score', 'Skor relevansi'],
  ['score', 'skor'],
  ['duration', 'durasi'],
  ['reasons', 'alasan'],
  ['is below the', 'di bawah'],
  ['threshold', 'ambang'],
  ['Both teams mentioned', 'Kedua tim disebut'],
  ['Persib mentioned', 'Persib disebut'],
  ['Opponent mentioned', 'Lawan disebut'],
  ['Neither team could be matched', 'Tidak ada tim yang cocok'],
  ['Full opponent name found', 'Nama lengkap lawan ditemukan'],
  ['opponent keyword', 'kata kunci lawan'],
  ['Exact match date found', 'Tanggal pertandingan persis ditemukan'],
  ['Written match date found', 'Tanggal pertandingan tertulis ditemukan'],
  ['Match month found', 'Bulan pertandingan ditemukan'],
  ['Scoreline found', 'Skor ditemukan'],
  ['Competition context matched', 'Konteks kompetisi cocok'],
  ['Highlight keywords found', 'Kata kunci cuplikan ditemukan'],
  ['Channel looks official', 'Kanal tampak resmi'],
  ['Duration looks like a highlight package', 'Durasi tampak seperti paket cuplikan'],
  ['Published close to match date', 'Diterbitkan dekat tanggal pertandingan'],
  ['Title contains prediction/live/link wording', 'Judul memuat kata prediksi/live/link'],
  ['More than one stored fixture could match this source row', 'Lebih dari satu pertandingan tersimpan dapat cocok dengan baris sumber ini'],
  ['No stored fixture matches this source row', 'Tidak ada pertandingan tersimpan yang cocok dengan baris sumber ini'],
  ['Another source row already proposes a change for this fixture', 'Baris sumber lain sudah mengusulkan perubahan untuk pertandingan ini'],
  ['Fixture already exists', 'Pertandingan sudah ada'],
  ['Fixture no longer exists', 'Pertandingan tidak lagi ada'],
  ['Values already applied', 'Nilai sudah diterapkan'],
  ['Every official source failed. Existing fixture data was not modified.', 'Semua sumber resmi gagal. Data pertandingan yang ada tidak diubah.'],
  ['Source information changed after this preview was generated. Run the refresh again.', 'Informasi sumber berubah setelah pratinjau ini dibuat. Jalankan pembaruan lagi.'],
  ['Confirmation token is invalid. Run the refresh again.', 'Token konfirmasi tidak valid. Jalankan pembaruan lagi.'],
  ['Confirmation token expired. Run the refresh again.', 'Token konfirmasi kedaluwarsa. Jalankan pembaruan lagi.'],
  ['A confirmation token is required', 'Token konfirmasi diperlukan'],
  ['Cross-origin refresh requests are not allowed', 'Permintaan pembaruan lintas asal tidak diizinkan'],
  ['Admin sign-in required or session expired. Please sign in again.', 'Masuk admin diperlukan atau sesi kedaluwarsa. Silakan masuk lagi.'],
  ['Too many refresh requests. Try again shortly.', 'Terlalu banyak permintaan pembaruan. Coba lagi sebentar.'],
  ['Unexpected refresh failure', 'Kegagalan pembaruan tak terduga'],
  ['Remote fixture source failed', 'Sumber pertandingan jarak jauh gagal'],
  ['GitHub fixture source failed', 'Sumber pertandingan GitHub gagal'],
  ['Could not reach the scores source', 'Tidak dapat menjangkau sumber skor'],
  ['Failed to load fixtures', 'Gagal memuat pertandingan'],
  ['Failed to load statistics', 'Gagal memuat statistik'],
  ['Network request failed', 'Permintaan jaringan gagal'],
  ['Request failed with HTTP', 'Permintaan gagal dengan HTTP'],
  ['Sign-in failed with HTTP', 'Masuk gagal dengan HTTP'],
  ['GitHub reported a concurrent update (SHA conflict)', 'GitHub melaporkan pembaruan bersamaan (konflik SHA)'],
  ['GitHub update failed after a retry', 'Pembaruan GitHub gagal setelah percobaan ulang'],
  ['Highlight update failed after a retry', 'Pembaruan cuplikan gagal setelah percobaan ulang'],
  ['GitHub did not confirm the commit', 'GitHub tidak mengonfirmasi commit'],
  ['Every official source failed', 'Semua sumber resmi gagal'],
  ['No schedule differences found between the official source and GitHub.', 'Tidak ada perbedaan jadwal antara sumber resmi dan GitHub.'],
  ['No score differences found between the official source and GitHub.', 'Tidak ada perbedaan skor antara sumber resmi dan GitHub.'],
  ['Highlight changes successfully committed to GitHub.', 'Perubahan cuplikan berhasil disimpan ke GitHub.'],
  ['Some changes were committed, but not all files could be updated.', 'Sebagian perubahan tersimpan, tetapi tidak semua file dapat diperbarui.'],
  ['Changes successfully committed to GitHub.', 'Perubahan berhasil disimpan ke GitHub.'],
  ['All fixtures are already up to date. No commit required.', 'Semua pertandingan sudah mutakhir. Tidak perlu commit.'],
  ['Refresh failed. Existing fixture data remains unchanged.', 'Pembaruan gagal. Data pertandingan yang ada tetap tidak berubah.'],
  ['All fixtures are already up to date', 'Semua pertandingan sudah mutakhir'],
  ['No commit required', 'Tidak perlu commit'],
  ['Changes found. Review before applying.', 'Perubahan ditemukan. Tinjau sebelum menerapkan.'],
  ['Changes cancelled. GitHub data was not modified.', 'Perubahan dibatalkan. Data GitHub tidak diubah.'],
  ['Committing approved changes to GitHub…', 'Menyimpan perubahan yang disetujui ke GitHub…'],
  ['Checking official sources…', 'Memeriksa sumber resmi…'],
  ['Goals:', 'Gol:'],
  ['(pen)', '(penalti)'],
  ['(pen,', '(penalti,'],
  ['(OG,', '(gol bunuh diri,'],
  ['Awaiting official confirmation.', 'Menunggu konfirmasi resmi.'],
  ['Awaiting official confirmation', 'Menunggu konfirmasi resmi'],
  ['Only if Persib progress from the Round of 16.', 'Hanya jika Persib lolos dari babak 16 besar.'],
  ['Only if Persib reach the semi-finals.', 'Hanya jika Persib mencapai semifinal.'],
  ['Only if Persib win the quarter-final.', 'Hanya jika Persib menang di perempat final.'],
  ['Top four of each group advance.', 'Empat tim teratas tiap grup lolos.'],
  ['Persib have the bye on the final group matchday', 'Persib mendapat bye pada pekan terakhir grup'],
  ['Persib qualified as Group E leaders-elect.', 'Persib lolos sebagai calon pemuncak Grup E.'],
  ['Dates and opponent to be confirmed by the AFC.', 'Tanggal dan lawan akan dikonfirmasi oleh AFC.'],
  ['Return fixture not yet listed in the published second-round schedule.', 'Pertandingan putaran kedua belum terdaftar dalam jadwal resmi yang diterbitkan.'],
  ['Result secured Round of 16 qualification.', 'Hasil ini mengamankan lolos ke babak 16 besar.'],
  ['Secured top spot in Group E.', 'Mengamankan posisi teratas Grup E.'],
  ['Round of 16', 'Babak 16 besar'],
  ['Quarter-final', 'Perempat final'],
  ['Semi-final', 'Semifinal'],
  ['Matchday', 'Pekan'],
  ['Group', 'Grup'],
  ['Putaran', 'Round'],
  ['Fixtures researched from official club and competition channels and Indonesian sports media on 7 Nov 2026. Kickoff times marked provisional come from the user-supplied reference schedule and await official confirmation. Knockout fixtures depend on qualification and draws.', 'Pertandingan diteliti dari kanal resmi klub dan kompetisi serta media olahraga Indonesia pada 7 Nov 2026. Waktu kickoff bertanda sementara berasal dari jadwal referensi pengguna dan menunggu konfirmasi resmi. Pertandingan knockout bergantung pada kualifikasi dan undian.'],
  ['Statistik Pertandingan', 'Match Statistics'],
  ['Statistik pertandingan', 'Match statistics'],
  ['Statistik belum tersedia', 'Statistics are not available yet'],
  ['Statistik gagal dimuat', 'Statistics failed to load'],
  ['Gagal memuat statistik', 'Failed to load statistics'],
  ['Respons statistik tidak valid.', 'Invalid statistics response.'],
  ['Sumber resmi:', 'Official source:'],
  ['Statistik dikutip dari situs resmi kompetisi.', 'Statistics are quoted from the official competition website.'],
  ['Tidak dapat memuat arsip I.League', 'Unable to load the I.League archive'],
  ['Laga ini belum ada di arsip statistik resmi I.League.', 'This match is not yet in the official I.League statistics archive.'],
  ['Gagal membaca halaman statistik I.League', 'Failed to read the I.League statistics page'],
  ['Tidak dapat memuat daftar laga AFC', 'Unable to load the AFC match list'],
  ['Gagal membaca statistik AFC', 'Failed to read AFC statistics'],
  ['Tidak dapat memuat daftar laga ACC', 'Unable to load the ACC match list'],
  ['Laga ini belum ada di arsip statistik resmi ASEAN United FC.', 'This match is not yet in the official ASEAN United FC statistics archive.'],
  ['Gagal membaca statistik ACC', 'Failed to read ACC statistics'],
  ['Statistik belum tersedia untuk laga ini.', 'Statistics are not available for this match.'],
  ['Tidak dapat memverifikasi urutan tim kandang/tandang dari sumber statistik.', 'Could not verify the home/away team order from the statistics source.'],
  ['Statistik resmi belum tersedia untuk kompetisi ini.', 'Official statistics are not available for this competition.'],
  ['Terjadi kesalahan saat memuat statistik.', 'An error occurred while loading statistics.'],
  ['permintaan gagal', 'request failed'],
  ['Opponent differs from the database', 'Lawan berbeda dengan data tersimpan'],
  ['left unchanged', 'dibiarkan apa adanya'],
  ['Official source lists Persib on the other side (home/away reversed)', 'Sumber resmi mencantumkan Persib di sisi lain (kandang/tandang tertukar)'],
  ['Match is already marked finished; the date change should be reviewed', 'Pertandingan sudah ditandai selesai; perubahan tanggal perlu ditinjau'],
  ['Kickoff date moved', 'Tanggal kickoff berubah'],
  ['Previously confirmed kickoff time changed by the official source', 'Waktu kickoff yang sebelumnya dikonfirmasi diubah oleh sumber resmi'],
  ['Source reports the match as postponed', 'Sumber melaporkan pertandingan ditunda'],
  ['Source reports the match as cancelled', 'Sumber melaporkan pertandingan dibatalkan'],
  ['Result published', 'Hasil diterbitkan'],
  ['days from the stored date', 'hari dari tanggal tersimpan'],
  ['Score correction: stored', 'Koreksi skor: tersimpan'],
  ['Source does not publish a complete score', 'Sumber tidak mempublikasikan skor lengkap'],
  ['Fixture is marked cancelled in the database', 'Pertandingan ditandai dibatalkan di data tersimpan'],
  ['Result is', 'Hasil adalah'],
  ['days away from the stored date', 'hari dari tanggal tersimpan'],
  ['Fixture is postponed and the result date does not line up', 'Pertandingan ditunda dan tanggal hasil tidak sesuai'],
  ['Manual URL limit reached', 'Batas URL manual tercapai'],
  ['this match was not added to the manual list', 'pertandingan ini tidak ditambahkan ke daftar manual'],
  ['Fixture data:', 'Data pertandingan:'],
  ['Highlights:', 'Cuplikan:'],
  ['are not published yet', 'belum dipublikasikan'],
  ['Source status is "', 'Status sumber adalah "'],
  ['", not a final result', '", bukan hasil akhir'],
  ['Fixture', 'Pertandingan'],
  ['Highlight ', 'Cuplikan '],
  ['Could not reach GitHub:', 'Tidak dapat menjangkau GitHub:'],
  ['Automatic highlight preview failed:', 'Pratinjau cuplikan otomatis gagal:'],
  [
    'result detail page(s) had no scorer list matching the final score; scores were left unchanged.',
    'halaman detail hasil tidak memiliki daftar pencetak gol yang sesuai dengan skor akhir; skor dibiarkan tidak berubah.',
  ],
  [
    'kickoff(s) land on a different WIB calendar day than the source section date.',
    'kickoff jatuh pada tanggal WIB yang berbeda dari tanggal bagian sumber.',
  ],
  ['Timezone not resolvable for', 'Zona waktu tidak dapat ditentukan untuk'],
  ['left unconfirmed:', 'dibiarkan belum dikonfirmasi:'],
  ['weeks are not published yet', 'pekan belum diterbitkan'],
  ['Too many manual highlight URLs (maximum', 'Terlalu banyak URL cuplikan manual (maksimal'],
  ['Manual highlight URL for', 'URL cuplikan manual untuk'],
  ['is too long (maximum', 'terlalu panjang (maksimal'],
  ['characters)', 'karakter)'],
  ['Dipilih', 'Approved'],
  ['Pilih', 'Approve'],
  ['Belum diputuskan', 'Undecided'],
  ['Ditolak', 'Rejected'],
  ['Tolak Semua Kandidat', 'Reject all candidates'],
  ['Batalkan Penolakan', 'Undo rejection'],
  ['cooldown sampai', 'cooldown until'],
  ['cooldown yang tersimpan', 'stored cooldown'],
  ['Cooldown 14 hari akan dicatat saat commit', 'A 14-day cooldown will be recorded on commit'],
  ['Pertandingan ini masih dalam', 'This fixture is still in the'],
  ['video disetujui', 'videos approved'],
  ['fixture ditolak', 'fixtures rejected'],
  ['URL manual', 'manual URL'],
  ['GAGAL', 'FAILED'],
  ['Match Statistics', 'Statistik Pertandingan'],
  ['Match Center', 'Pusat Pertandingan'],
  ['Top Scorers', 'Pencetak Gol Terbanyak'],
  ['All Competitions', 'Semua Kompetisi'],
  ['Next match', 'Pertandingan berikutnya'],
  ['Next 5 fixtures', '5 pertandingan berikutnya'],
  ['No results found', 'Tidak ada hasil'],
  ['No upcoming match', 'Tidak ada pertandingan berikutnya'],
  ['Full time', 'Waktu penuh'],
  ['In progress', 'Sedang berlangsung'],
  ['Awaiting result', 'Menunggu hasil'],
  ['Home/away TBA', 'Kandang/tandang TBA'],
  ['To be announced', 'Akan diumumkan'],
  ['Date to be announced', 'Tanggal akan diumumkan'],
  ['Date TBA', 'Tanggal TBA'],
  ['Venue to be confirmed', 'Stadion belum dikonfirmasi'],
  ['Kickoff TBA', 'Kickoff TBA'],
  ['Opponent to be decided', 'Lawan belum ditentukan'],
  ['club crest placeholder', 'placeholder lambang klub'],
  ['Finished', 'Selesai'],
  ['Scheduled', 'Dijadwalkan'],
  ['Provisional', 'Sementara'],
  ['Postponed', 'Ditunda'],
  ['Cancelled', 'Dibatalkan'],
  ['Tentative', 'Sementara'],
  ['Competition', 'Kompetisi'],
  ['Opponent', 'Lawan'],
  ['Stadium', 'Stadion'],
  ['Venue', 'Stadion'],
  ['Date window', 'Rentang tanggal'],
  ['Kickoff confirmed', 'Kickoff dikonfirmasi'],
  ['Home / away', 'Kandang / tandang'],
  ['Verified at', 'Terverifikasi pada'],
  ['Source key', 'Kunci sumber'],
  ['Official match id', 'ID pertandingan resmi'],
  ['New fixture', 'Pertandingan baru'],
  ['Refresh Schedule', 'Perbarui Jadwal'],
  ['Refresh Scores', 'Perbarui Skor'],
  ['Refresh score', 'Perbarui skor'],
  ['Refresh', 'Perbarui'],
  ['Search', 'Cari'],
  ['Matches', 'Pertandingan'],
  ['Match', 'Pertandingan'],
  ['Upcoming', 'Mendatang'],
  ['Results', 'Hasil'],
  ['Highlights', 'Cuplikan'],
  ['Win', 'Menang'],
  ['Draw', 'Seri'],
  ['Loss', 'Kalah'],
  ['Home', 'Kandang'],
  ['Away', 'Tandang'],
  ['Neutral', 'Netral'],
  ['Score', 'Skor'],
  ['Source', 'Sumber'],
  ['Verified', 'Terverifikasi'],
  ['Notes', 'Catatan'],
  ['Status', 'Status'],
  ['Round', 'Babak'],
  ['Date', 'Tanggal'],
  ['City', 'Kota'],
  ['Yes', 'Ya'],
  ['No', 'Tidak'],
]

const SU_KNOWN: ReadonlyArray<readonly [string, string]> = [
  ['Match', 'Patandingan'],
  ['Matches', 'Patandingan'],
  ['Upcoming', 'Nu bakal datang'],
  ['Finished', 'Réngsé'],
  ['Home', 'Kandang'],
  ['Away', 'Tandang'],
  ['Win', 'Meunang'],
  ['Draw', 'Séri'],
  ['Loss', 'Élèh'],
  ['Search', 'Pilarian'],
  ['All Competitions', 'Sadaya Kompetisi'],
  ['Refresh Schedule', 'Apdet Jadwal'],
  ['Refresh Scores', 'Apdet Skor'],
  ['Next match', 'Patandingan salajengna'],
]
const EN_TO_SU = new Map<string, string>(SU_KNOWN)
const ID_TO_SU = new Map<string, string>()

const EN_TO_ID = new Map<string, string>()
const ID_TO_EN = new Map<string, string>()
for (const [english, indonesian] of TRANSLATION_PAIRS) {
  EN_TO_ID.set(english, indonesian)
  ID_TO_EN.set(indonesian, english)
}

/**
 * Translate only explicitly recognised phrases. Proper names and unknown text
 * are returned byte-for-byte unchanged. The source value is never mutated.
 */
export function localizeKnownText(locale: Locale, text: string): string {
  if (typeof text !== 'string' || text.length === 0) return text
  const exact = locale === 'id' ? EN_TO_ID.get(text) : locale === 'su' ? (EN_TO_SU.get(text) ?? ID_TO_SU.get(text)) : ID_TO_EN.get(text)
  if (exact) return exact

  if (locale === 'su') {
    let result = text
    for (const [from, to] of EN_TO_SU) {
      if (from === to) continue
      result = result.replace(phrasePattern(from), to)
    }
    for (const [from, to] of ID_TO_SU) {
      if (from === to || EN_TO_SU.has(from)) continue
      result = result.replace(phrasePattern(from), to)
    }
    return result
  }
  const fromIndex = locale === 'id' ? 0 : 1
  const toIndex = 1 - fromIndex
  let result = text
  for (const pair of TRANSLATION_PAIRS) {
    const from = pair[fromIndex]
    const to = pair[toIndex]
    if (from === to) continue
    result = result.replace(phrasePattern(from), to)
  }
  return result
}

export type ResultCode = 'W' | 'D' | 'L'

export function resultLetter(locale: Locale, outcome: ResultCode): string {
  if (outcome === 'W') return t(locale, 'common.winShort')
  if (outcome === 'D') return t(locale, 'common.drawShort')
  return t(locale, 'common.lossShort')
}

export function resultName(locale: Locale, outcome: ResultCode): string {
  if (outcome === 'W') return t(locale, 'common.win')
  if (outcome === 'D') return t(locale, 'common.draw')
  return t(locale, 'common.loss')
}

export function statisticRowLabel(
  locale: Locale,
  row: { key: string; label?: string },
): string {
  const key = `stats.rows.${row.key}`
  const translated = valueAtPath(getDictionary(locale), key)
  if (typeof translated === 'string') return translated
  const english = valueAtPath(en, key)
  if (typeof english === 'string') return english
  return row.label ?? humanizeKey(row.key)
}

export function statisticGroupLabel(locale: Locale, groupId: string): string {
  const translated = valueAtPath(getDictionary(locale), `stats.groups.${groupId}`)
  if (typeof translated === 'string') return translated
  const english = valueAtPath(en, `stats.groups.${groupId}`)
  if (typeof english === 'string') return english
  return humanizeKey(groupId)
}

export function flattenDictionary(
  value: unknown,
  prefix = '',
  output: Record<string, string> = {},
): Record<string, string> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flattenDictionary(child, prefix ? `${prefix}.${key}` : key, output)
    }
  } else if (typeof value === 'string') {
    output[prefix] = value
  }
  return output
}
