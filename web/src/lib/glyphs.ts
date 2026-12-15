// 24×24 glyph paths used by GlassIcon. `fill` glyphs are solid, `stroke` glyphs are drawn as lines,
// `duo` glyphs get a light fill plus an outline. `evenodd` cuts holes (e.g. the "!" in alert).
export type Glyph = { d: string; mode: 'fill' | 'stroke' | 'duo'; evenodd?: boolean }

export const GLYPHS = {
  bot: { d: 'M2 12h4l3-8 4 16 3-8h6', mode: 'stroke' },
  nba: { d: 'M12 3a9 9 0 1 0 0.01 0z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18', mode: 'duo' },
  shield: { d: 'M12 2.5l8 3v6.2c0 5.1-3.4 8.8-8 9.8-4.6-1-8-4.7-8-9.8V5.5z M8.5 12l2.5 2.5 4.5-5', mode: 'duo' },
  saved: { d: 'M6 3h12v18l-6-4-6 4z', mode: 'fill' },
  alert: { d: 'M12 2.5L22.5 20.5H1.5Z M11 9h2v6h-2z M11 16.5h2v2h-2z', mode: 'fill', evenodd: true },
  bolt: { d: 'M13.5 2L4.5 13.5h6l-1 8.5 9-11.5h-6z', mode: 'fill' },
  lock: {
    d: 'M7 10V7a5 5 0 0110 0v3h1.5A1.5 1.5 0 0120 11.5v8A1.5 1.5 0 0118.5 21h-13A1.5 1.5 0 014 19.5v-8A1.5 1.5 0 015.5 10z M9 10h6V7a3 3 0 00-6 0z',
    mode: 'fill',
    evenodd: true,
  },
  radar: { d: 'M12 3a9 9 0 1 0 0.01 0z M12 7.5a4.5 4.5 0 1 0 0.01 0z M12 12l5-5', mode: 'duo' },
  bug: { d: 'M8 8a4 4 0 018 0v8a4 4 0 01-8 0z M4 12h4 M16 12h4 M5 7l3 2 M19 7l-3 2 M5 17l3-2 M19 17l-3-2', mode: 'duo' },
  hook: { d: 'M4 6h16v12H4z M4 7l8 6 8-6', mode: 'duo' },
  check: { d: 'M5 12.5l4.5 4.5L19 7', mode: 'stroke' },
  key: { d: 'M14.5 4a5.5 5.5 0 11-4.9 8L4 17.6V20h3v-2h2v-2h2l.6-.6A5.5 5.5 0 0114.5 4z M16 8.5h.01', mode: 'duo' },
  gavel: { d: 'M13 4l5 5 M10.5 6.5l5 5 M11.8 5.2l-4.6 4.6 5 5 4.6-4.6 M9.5 12.5L3 19', mode: 'stroke' },
  spark: { d: 'M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z M18 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z', mode: 'fill' },
  doc: { d: 'M6 3h9l4 4v14H6z M9 12h7 M9 16h7', mode: 'duo' },
  trade: { d: 'M4 8h14l-3.5-3.5 M20 16H6l3.5 3.5', mode: 'stroke' },
  plus: { d: 'M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z', mode: 'fill' },
  star: { d: 'M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z', mode: 'fill' },
  search: { d: 'M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13z M20 20l-4.6-4.6', mode: 'duo' },
} satisfies Record<string, Glyph>

export type GlyphName = keyof typeof GLYPHS
