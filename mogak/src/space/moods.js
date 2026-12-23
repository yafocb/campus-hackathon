import { Color } from 'three'

export const mix = (n, e, t) => `#${new Color(n).lerp(new Color(e), t).getHexString()}`

export const MOODS = {
  fantasy: {
    mood: ([n, e, t, i, , s, r, a]) => ({
      sky: n,
      fog: [26, 60],
      air: ['#ffe3dc', mix(n, t, 0.35), 1.7],
      sun: ['#ffe2c0', 1.9, [6, 14, 8]],
      core: [r, 46],
      lamp: a,
      room: { floor: [t, i], wall: mix(e, t, 0.35), trim: r, pane: s },
    }),
  },
  modern: {
    mood: ([, n, e, t, , i, , s]) => ({
      sky: '#cfe0f7',
      fog: [34, 80],
      air: ['#eef3ff', '#cfa9b8', 1.75],
      sun: ['#fff1d8', 1.75, [9, 15, 7]],
      core: ['#fff3dc', 6],
      lamp: s,
      room: { floor: [t, mix(t, e, 0.6)], wall: mix(s, i, 0.25), trim: n, pane: '#cfe0f7' },
    }),
  },
  steam: {
    mood: ([n, e, t, i, s, , r, a]) => ({
      sky: n,
      fog: [28, 64],
      air: ['#ffe2bd', mix(n, e, 0.4), 1.75],
      sun: [a, 1.7, [-5, 13, 5]],
      core: [r, 60],
      lamp: r,
      room: { floor: [t, mix(t, e, 0.45)], wall: s, trim: i, pane: a },
    }),
  },
  cyber: {
    mood: ([n, e, t, , , i, s]) => ({
      sky: n,
      fog: [30, 74],
      air: ['#a48cff', '#5a2470', 2.6],
      sun: ['#a98bff', 1.3, [5, 14, 6]],
      core: [s, 120],
      lamp: i,
      room: { floor: [t, mix(t, n, 0.4)], wall: e, trim: i, pane: s },
    }),
  },
  sf: {
    mood: ([n, , e, t, i, s, , r]) => ({
      sky: mix(n, i, 0.18),
      fog: [40, 110],
      air: ['#eef0ff', '#8f86ad', 1.6],
      sun: [r, 1.6, [7, 15, 8]],
      core: [r, 10],
      lamp: r,
      room: { floor: [t, mix(t, e, 0.35)], wall: e, trim: s, pane: i },
    }),
  },
  cafe: {
    mood: ([n, e, t, i, , , s, r]) => ({
      sky: n,
      fog: [26, 66],
      air: ['#b9b4e6', '#6a3a28', 1.7],
      sun: ['#ffcf96', 1.3, [5, 13, 7]],
      core: [s, 150],
      lamp: r,
      room: { floor: [t, mix(t, e, 0.4)], wall: mix(e, t, 0.45), trim: i, pane: r },
    }),
  },
}

export const moodOf = (n) => MOODS[n.id].mood(n.colors)
